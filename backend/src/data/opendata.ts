// Owner: A (Data). Shared helpers for the /api/site/* endpoints:
// Socrata open-data queries (Austin + Texas) and Census geocoding, all cached on disk.
import type { LatLng, Source } from "../../../shared/types.js";
import { DAY_MS, cacheGet, cacheSet } from "../lib/cache.js";
import { HttpError } from "../lib/http.js";

export const today = () => new Date().toISOString().slice(0, 10);

export const AUSTIN = "https://data.austintexas.gov";
export const TEXAS = "https://data.texas.gov";

export function openDataSource(label: string, host: string, dataset: string): Source {
  return { label, url: `${host}/d/${dataset}`, kind: "open_data", retrievedAt: today() };
}

/** Escape a value for a SoQL string literal. */
export const soqlString = (s: string) => `'${s.replace(/'/g, "''")}'`;

/**
 * Run a SoQL query. `params` are $where, $select, $order, $limit, $group, etc.
 * Cached for a week by default (open data changes slowly).
 */
export async function soql<T = Record<string, string>>(
  host: string,
  dataset: string,
  params: Record<string, string | number>,
  maxAgeMs = 7 * DAY_MS,
): Promise<T[]> {
  const key = { host, dataset, params };
  const hit = await cacheGet<T[]>("soql", key, maxAgeMs);
  if (hit) return hit;
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const headers: Record<string, string> = { Accept: "application/json" };
  if (process.env.SOCRATA_APP_TOKEN) headers["X-App-Token"] = process.env.SOCRATA_APP_TOKEN;
  const res = await fetch(`${host}/resource/${dataset}.json?${qs}`, { headers, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Socrata ${dataset} ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const rows = (await res.json()) as T[];
  await cacheSet("soql", key, rows);
  return rows;
}

export interface Geocoded {
  input: string;
  address: string; // "1500 S LAMAR BLVD, AUSTIN, TX, 78704"
  street: string; // "1500 S LAMAR BLVD": number + street, uppercase, for matching open data
  houseNumber: string; // "1500"
  streetName: string; // "LAMAR"
  zip: string;
  location: LatLng;
  censusTract: string; // 11-digit GEOID
  blockGroup: string; // 12-digit GEOID
}

/** Census geocoder (free, no key). Throws 404 if the address can't be found. */
export async function geocode(input: string): Promise<Geocoded> {
  const q = /austin|tx|texas|\d{5}/i.test(input) ? input : `${input}, Austin, TX`;
  const key = q.trim().toUpperCase();
  const hit = await cacheGet<Geocoded>("geocode", key);
  if (hit) return { ...hit, input };

  const url =
    "https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress?" +
    new URLSearchParams({ address: q, benchmark: "Public_AR_Current", vintage: "Current_Current", layers: "8,10", format: "json" });
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new HttpError(502, `Geocoder error ${res.status}`);
  const data = (await res.json()) as {
    result: {
      addressMatches: {
        matchedAddress: string;
        coordinates: { x: number; y: number };
        addressComponents: { fromAddress: string; preDirection: string; streetName: string; suffixType: string; suffixDirection: string; zip: string };
        geographies: Record<string, { GEOID: string }[]>;
      }[];
    };
  };
  const m = data.result?.addressMatches?.[0];
  if (!m) throw new HttpError(404, `Couldn't find "${input}". Try a full street address in Austin.`);
  const [rawStreet, , , zip] = m.matchedAddress.split(",").map((s) => s.trim());
  // Census writes "1722 CONGRESS AVE S"; city data uses "1722 S CONGRESS AVE".
  const street = rawStreet.replace(/^(\S+) (.+) ([NSEW])$/, "$1 $3 $2");
  const g: Geocoded = {
    input,
    address: m.matchedAddress,
    street,
    houseNumber: street.split(" ")[0],
    streetName: m.addressComponents.streetName.toUpperCase(),
    zip: zip ?? m.addressComponents.zip,
    location: { lat: m.coordinates.y, lng: m.coordinates.x },
    censusTract: m.geographies["Census Tracts"]?.[0]?.GEOID ?? "",
    blockGroup: m.geographies["Census Block Groups"]?.[0]?.GEOID ?? "",
  };
  await cacheSet("geocode", key, g);
  return g;
}

/** Distance in metres between two points. */
export function distanceM(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/** SoQL clause for rows within `metres` of a point, for datasets with a location column. */
export const withinCircle = (column: string, p: LatLng, metres: number) => `within_circle(${column}, ${p.lat}, ${p.lng}, ${metres})`;

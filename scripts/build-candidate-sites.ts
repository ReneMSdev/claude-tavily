// Owner: A. Builds data/candidate-sites.json = { [tract GEOID]: CandidateSite[] }.
//
// "Recently vacated" storefronts: Austin business locations whose Texas sales tax
// permit closed recently, where no other business is currently open at the same
// address. Addresses are geocoded to census tracts with the Census batch geocoder.
//
// Vacated means a business closed there. It does NOT mean the space is for lease.
//
// Usage (from the repo root): npx tsx scripts/build-candidate-sites.ts [--since 2025-01-01]

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { BusinessType, CandidateSite } from "../shared/types.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data/candidate-sites.json");
const SALES_TAX = "https://data.texas.gov/resource/3kx8-uryv.json";
const GEOCODER = "https://geocoding.geo.census.gov/geocoder/geographies/addressbatch";
const PER_TRACT = 8;
const TRAVIS = "48453";

const args = process.argv.slice(2);
const SINCE = args[args.indexOf("--since") + 1] && args.includes("--since") ? args[args.indexOf("--since") + 1] : "2025-01-01";
const TODAY = new Date().toISOString().slice(0, 10);

interface Outlet {
  loc_name: string;
  address_number?: string;
  address_text?: string;
  loc_zip?: string;
  naics?: string;
  first_sale_date?: string;
  out_of_business_date?: string;
}

/** Storefront-type businesses only. Online sellers (454) and food trucks (722330) are left out. */
function businessType(naics = ""): BusinessType | null {
  if (naics.startsWith("454") || naics === "722330") return null;
  if (naics === "722410") return "bar";
  if (naics === "722515") return "cafe";
  if (naics.startsWith("7225")) return "restaurant";
  if (naics.startsWith("8121")) return "salon";
  if (naics.startsWith("71394")) return "fitness";
  if (naics.startsWith("44") || naics.startsWith("45")) return "retail";
  return null;
}

/** Home and mailbox addresses aren't storefronts. */
const NOT_STOREFRONT = /\b(APT|APARTMENT|LOT|TRLR|PMB|BOX)\b|#/;

const key = (o: Outlet) => `${(o.address_number ?? "").trim()}|${(o.address_text ?? "").trim().toUpperCase().replace(/\s+/g, " ")}`;

async function socrata(params: Record<string, string>): Promise<Outlet[]> {
  const url = `${SALES_TAX}?${new URLSearchParams(params)}`;
  const headers: Record<string, string> = {};
  if (process.env.SOCRATA_APP_TOKEN) headers["X-App-Token"] = process.env.SOCRATA_APP_TOKEN;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`Socrata ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return (await res.json()) as Outlet[];
}

/** Recent closures of storefront-type businesses in Austin. */
async function fetchClosures(): Promise<Outlet[]> {
  const out: Outlet[] = [];
  for (let offset = 0; ; offset += 50_000) {
    const page = await socrata({
      $select: "loc_name,address_number,address_text,loc_zip,naics,first_sale_date,out_of_business_date",
      $where: `loc_city='AUSTIN' AND out_of_business_date >= '${SINCE}' AND out_of_business_date <= '${TODAY}' AND (starts_with(naics,'72') OR starts_with(naics,'44') OR starts_with(naics,'45') OR starts_with(naics,'8121') OR starts_with(naics,'71394'))`,
      $order: "out_of_business_date DESC",
      $limit: "50000",
      $offset: String(offset),
    });
    out.push(...page);
    if (page.length < 50_000) return out;
  }
}

/** Addresses (keys) where some business is still open. */
async function occupiedKeys(candidates: Outlet[]): Promise<Set<string>> {
  const numbers = [...new Set(candidates.map((c) => c.address_number!.trim()))];
  const occupied = new Set<string>();
  for (let i = 0; i < numbers.length; i += 150) {
    const batch = numbers.slice(i, i + 150).map((n) => `'${n.replace(/'/g, "''")}'`).join(",");
    const open = await socrata({
      $select: "address_number,address_text",
      $where: `loc_city='AUSTIN' AND address_number in(${batch}) AND (out_of_business_date IS NULL OR out_of_business_date > '${TODAY}')`,
      $limit: "50000",
    });
    for (const o of open) occupied.add(key(o));
  }
  return occupied;
}

const ZONING = "https://data.austintexas.gov/resource/nbzi-qabm.json";
const RESIDENTIAL = /Single Family|Multi-Family|Townhouse|Rural Residence|Mobile Home|Lake Austin Residence|Urban Family|Agricultural|Development Reserve/i;
/** Zones that clearly allow storefronts. Planned unit developments can be housing, so they're not on this list. */
const COMMERCIAL = /Commercial|Business District|Office|Mixed Use|Transit-Oriented|Industr|Gateway|Corridor|Warehouse|Liquor|Research/i;

/** "1100 S LAMAR BLVD STE 1116" → "1100 S LAMAR BLVD": the form Austin's zoning-by-address data uses. */
const zoningStreet = (o: Outlet) =>
  `${o.address_number!.trim()} ${o.address_text!.toUpperCase().replace(/\s+(STE|SUITE|UNIT|BLDG|BUILDING|SPC|SPACE|RM|FL)\b.*$/, "").replace(/\s+/g, " ").trim()}`;

/** Zoning category per street address, from Austin's zoning-by-address data. Missing = no match. */
async function zoningCategories(streets: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(streets)];
  for (let i = 0; i < unique.length; i += 100) {
    const list = unique.slice(i, i + 100).map((s) => `'${s.replace(/'/g, "''")}'`).join(",");
    const url = `${ZONING}?${new URLSearchParams({ $select: "full_street_name,base_zone_category", $where: `upper(full_street_name) in(${list})`, $limit: "5000" })}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`Zoning ${res.status}: ${(await res.text()).slice(0, 300)}`);
    for (const r of (await res.json()) as { full_street_name: string; base_zone_category?: string }[]) {
      if (r.base_zone_category) out.set(r.full_street_name.toUpperCase(), r.base_zone_category);
    }
  }
  return out;
}

/** Minimal CSV line parser (quoted fields, commas inside quotes). */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') (cur += '"'), i++;
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") out.push(cur), (cur = "");
    else cur += c;
  }
  out.push(cur);
  return out;
}

interface Geo {
  lat: number;
  lng: number;
  tract: string;
  matched: string;
}

/** Census batch geocoder: address → coordinates and tract. Up to 10,000 per request. */
async function geocode(rows: { id: string; street: string; zip: string }[]): Promise<Map<string, Geo>> {
  const result = new Map<string, Geo>();
  for (let i = 0; i < rows.length; i += 9_000) {
    const csv = rows
      .slice(i, i + 9_000)
      .map((r) => [r.id, r.street, "Austin", "TX", r.zip].map((v) => `"${v.replace(/"/g, "")}"`).join(","))
      .join("\n");
    const form = new FormData();
    form.set("addressFile", new Blob([csv], { type: "text/csv" }), "addresses.csv");
    form.set("benchmark", "Public_AR_Current");
    form.set("vintage", "Current_Current");
    const res = await fetch(GEOCODER, { method: "POST", body: form, signal: AbortSignal.timeout(600_000) });
    if (!res.ok) throw new Error(`Geocoder ${res.status}: ${(await res.text()).slice(0, 300)}`);
    for (const line of (await res.text()).split(/\r?\n/)) {
      if (!line.trim()) continue;
      const f = parseCsvLine(line);
      // id, input, Match, Exact/Non_Exact, matched address, "lon,lat", tiger id, side, state, county, tract, block
      if (f[2] !== "Match" || !f[5]) continue;
      const [lon, lat] = f[5].split(",").map(Number);
      result.set(f[0], { lat, lng: lon, tract: `${f[8]}${f[9]}${f[10]}`, matched: f[4] });
    }
    console.log(`  geocoded ${Math.min(i + 9_000, rows.length)}/${rows.length}`);
  }
  return result;
}

const titleCase = (s: string) =>
  s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(Ste|Bldg)\b/g, (m) => m.toUpperCase());

async function main() {
  console.log(`Closures since ${SINCE} (through ${TODAY})…`);
  const closures = await fetchClosures();
  console.log(`  ${closures.length} storefront-type closures`);

  // Keep storefronts, newest closure per address.
  const byKey = new Map<string, Outlet & { type: BusinessType }>();
  for (const o of closures) {
    // Some rows repeat the number in the street text ("2440" + "2440 WICKERSHAM LN").
    if (o.address_number && o.address_text?.startsWith(o.address_number.trim() + " ")) {
      o.address_text = o.address_text.slice(o.address_number.trim().length + 1);
    }
    const type = businessType(o.naics);
    if (!type || !o.address_number || !o.address_text || NOT_STOREFRONT.test(o.address_text.toUpperCase())) continue;
    const k = key(o);
    const prev = byKey.get(k);
    if (!prev || (o.out_of_business_date ?? "") > (prev.out_of_business_date ?? "")) byKey.set(k, { ...o, type });
  }
  console.log(`  ${byKey.size} distinct storefront addresses`);

  const occupied = await occupiedKeys([...byKey.values()]);
  const unoccupied = [...byKey.entries()].filter(([k]) => !occupied.has(k));
  console.log(`  ${unoccupied.length} with no business open there now (${byKey.size - unoccupied.length} re-occupied, dropped)`);

  // Drop home businesses using Austin's zoning-by-address data.
  const zoning = await zoningCategories(unoccupied.map(([, o]) => zoningStreet(o)));
  const vacant = unoccupied.filter(([, o]) => {
    const cat = zoning.get(zoningStreet(o));
    // Retail: only clearly commercial zones, since most home sellers file as retail.
    if (o.type === "retail") return !!cat && COMMERCIAL.test(cat);
    // Restaurants, bars, cafés, salons, gyms: anything not residential (unknown zoning kept).
    return !cat || !RESIDENTIAL.test(cat);
  });
  console.log(`  ${vacant.length} after dropping residential zoning (${zoning.size} addresses matched zoning data)`);

  const rows = vacant.map(([, o], i) => ({
    id: String(i),
    street: `${o.address_number} ${o.address_text}`,
    zip: (o.loc_zip ?? "").slice(0, 5),
  }));
  console.log("Geocoding…");
  const geo = await geocode(rows);
  console.log(`  ${geo.size}/${rows.length} matched`);

  const retrievedAt = TODAY;
  const byTract: Record<string, CandidateSite[]> = {};
  vacant.forEach(([, o], i) => {
    const g = geo.get(String(i));
    if (!g || !g.tract.startsWith(TRAVIS)) return;
    const street = `${o.address_number} ${o.address_text}`;
    const where = `address_number='${o.address_number}' AND address_text='${o.address_text}' AND loc_city='AUSTIN'`;
    const site: CandidateSite = {
      address: `${titleCase(street)}, Austin, TX ${(o.loc_zip ?? "").slice(0, 5)}`.trim(),
      location: { lat: Number(g.lat.toFixed(6)), lng: Number(g.lng.toFixed(6)) },
      reason: "recently_vacated",
      lastBusiness: `${titleCase(o.loc_name)} (${o.type.replace("_", " ")})`,
      vacatedOn: (o.out_of_business_date ?? "").slice(0, 10),
      source: {
        label: "Texas Comptroller sales tax permits: location closed",
        url: `${SALES_TAX}?${new URLSearchParams({ $where: where })}`,
        kind: "open_data",
        retrievedAt,
      },
    };
    (byTract[g.tract] ??= []).push(site);
  });
  for (const t of Object.keys(byTract)) {
    byTract[t].sort((a, b) => (b.vacatedOn ?? "").localeCompare(a.vacatedOn ?? ""));
    byTract[t] = byTract[t].slice(0, PER_TRACT);
  }

  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(byTract, null, 1) + "\n");
  const total = Object.values(byTract).reduce((n, s) => n + s.length, 0);
  console.log(`Wrote ${total} sites across ${Object.keys(byTract).length} Travis County tracts → data/candidate-sites.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

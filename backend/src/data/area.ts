// Owner: A (Data). GET /api/site/area?address= : neighbourhood context around one address.
// Every section is fetched in parallel and fails independently (status "unavailable" + note).
import type { Request } from "express";
import type { AreaContext, CrimeStats, LatLng, Source, Sourced } from "../../../shared/types.js";
import { DAY_MS, cacheGet, cacheSet } from "../lib/cache.js";
import { requireQuery } from "../lib/http.js";
import { loadRent } from "../scoring/data.js";
import { AUSTIN, distanceM, geocode, openDataSource, soql, soqlString, today, withinCircle, type Geocoded } from "./opendata.js";

const RADIUS_M = 400;
const CITY_POPULATION = 980_000;

const DS = {
  crime: "i7fg-wrk5",
  complaints: "xwdj-i9he",
  code: "6wtj-zbtb",
  parkingZones: "2342-grqa",
  paystations: "trnj-jx6x",
  roadWork: "qyfh-gwei",
  counters: "4mh3-39w2",
  counts: "u4i6-pw3h",
};

const SRC = {
  crime: () => openDataSource("Austin Police NIBRS crime reports", AUSTIN, DS.crime),
  complaints: () => openDataSource("Austin 311 service requests", AUSTIN, DS.complaints),
  code: () => openDataSource("Austin Code Enforcement cases", AUSTIN, DS.code),
  parkingZones: () => openDataSource("Austin parking regulation zones", AUSTIN, DS.parkingZones),
  paystations: () => openDataSource("Austin parking pay stations", AUSTIN, DS.paystations),
  roadWork: () => openDataSource("Austin work zones (WZDx)", AUSTIN, DS.roadWork),
  counters: () => openDataSource("Austin bike and pedestrian counters", AUSTIN, DS.counters),
};

const unavailable = <T>(note: string, sources: Source[] = []): Sourced<T> => ({ value: null, status: "unavailable", sources, note });
const ok = <T>(value: T, sources: Source[], note?: string): Sourced<T> => ({ value, status: "ok", sources, ...(note ? { note } : {}) });

const isoDaysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 10);
const num = (s: string | undefined) => (s == null ? 0 : Number(s) || 0);

/** Run a section, converting any failure into an "unavailable" value. */
async function safe<T>(name: string, sources: Source[], fn: () => Promise<Sourced<T>>): Promise<Sourced<T>> {
  try {
    return await fn();
  } catch (err) {
    console.warn(`area.${name} failed: ${(err as Error).message}`);
    return unavailable<T>(`Couldn't reach the data source right now (${name}).`, sources);
  }
}

// ── Census (demographics + block group population for crime rates) ──────────

interface CensusData {
  tract: { population: number; medianIncome: number | null; medianAge: number | null } | null;
  bgPopulation: number | null;
  url: string;
}

async function census(g: Geocoded): Promise<CensusData> {
  const geos = [g.censusTract && `14000US${g.censusTract}`, g.blockGroup && `15000US${g.blockGroup}`].filter(Boolean).join(",");
  const url = `https://api.censusreporter.org/1.0/data/show/latest?table_ids=B01003,B19013,B01002&geo_ids=${geos}`;
  const key = { url };
  const hit = await cacheGet<CensusData>("censusreporter", key, 30 * DAY_MS);
  if (hit) return hit;
  // Census Reporter blocks generic user agents and asks for a project-specific one.
  const res = await fetch(url, { headers: { "User-Agent": "austin-site-recommender/0.1 (hackathon)" }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Census Reporter ${res.status}`);
  const body = (await res.json()) as { data?: Record<string, Record<string, { estimate: Record<string, number | null> }>> };
  if (!body.data) throw new Error("Census Reporter returned no data");
  const t = body.data[`14000US${g.censusTract}`];
  const bg = body.data[`15000US${g.blockGroup}`];
  const out: CensusData = {
    tract: t
      ? {
          population: t.B01003?.estimate?.B01003001 ?? 0,
          medianIncome: t.B19013?.estimate?.B19013001 ?? null,
          medianAge: t.B01002?.estimate?.B01002001 ?? null,
        }
      : null,
    bgPopulation: bg?.B01003?.estimate?.B01003001 ?? null,
    url: `https://censusreporter.org/profiles/14000US${g.censusTract}`,
  };
  await cacheSet("censusreporter", key, out);
  return out;
}

// ── Crime ──────────────────────────────────────────────────────────────────

type Cat = "persons" | "property" | "society";
const catOf = (s: string): Cat | null =>
  /persons/i.test(s) ? "persons" : /property/i.test(s) ? "property" : /society/i.test(s) ? "society" : null;

async function crime(g: Geocoded, bgPopulation: Promise<number | null>): Promise<Sourced<CrimeStats>> {
  const src = [SRC.crime()];
  const maxRow = await soql<{ m: string }>(AUSTIN, DS.crime, { $select: "max(occurred_date) as m" }, DAY_MS);
  const latest = maxRow[0]?.m ? new Date(maxRow[0].m) : new Date();
  // 12 full months ending with the latest month in the data.
  const since = new Date(Date.UTC(latest.getUTCFullYear(), latest.getUTCMonth() - 11, 1)).toISOString().slice(0, 10);
  const range = `occurred_date >= ${soqlString(since)}`;

  const useBg = Boolean(g.blockGroup);
  const unitId = useBg ? g.blockGroup : g.zip;
  // Austin stores block groups without the "48" state prefix.
  const where = useBg ? `census_block_group = ${soqlString(g.blockGroup.slice(2))}` : `zip_code = ${soqlString(g.zip)}`;

  const [local, city, pop] = await Promise.all([
    soql<{ c: string; m: string; n: string }>(AUSTIN, DS.crime, {
      $select: "nibrs_category as c, date_trunc_ym(occurred_date) as m, count(*) as n",
      $where: `${where} AND ${range}`,
      $group: "c, m",
      $limit: 5000,
    }),
    soql<{ c: string; n: string }>(AUSTIN, DS.crime, {
      $select: "nibrs_category as c, count(*) as n",
      $where: range,
      $group: "c",
    }),
    bgPopulation,
  ]);

  const last12mo = { persons: 0, property: 0, society: 0 };
  const months = new Map<string, number>();
  for (const r of local) {
    const n = num(r.n);
    const c = catOf(r.c ?? "");
    if (c) last12mo[c] += n;
    const m = (r.m ?? "").slice(0, 7);
    if (m) months.set(m, (months.get(m) ?? 0) + n);
  }
  // Fill empty months with 0 so the chart has a full year.
  const monthly: CrimeStats["monthly"] = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(latest.getUTCFullYear(), latest.getUTCMonth() - 11 + i, 1));
    const m = d.toISOString().slice(0, 7);
    monthly.push({ month: m, total: months.get(m) ?? 0 });
  }

  const cityTotals = { persons: 0, property: 0, society: 0 };
  for (const r of city) {
    const c = catOf(r.c ?? "");
    if (c) cityTotals[c] += num(r.n);
  }
  const per = (n: number, p: number) => Math.round((n / p) * 1000 * 10) / 10;
  const cityPer1k = {
    persons: per(cityTotals.persons, CITY_POPULATION),
    property: per(cityTotals.property, CITY_POPULATION),
    society: per(cityTotals.society, CITY_POPULATION),
  };
  const population = useBg ? pop : null;
  const per1k =
    population && population > 0
      ? { persons: per(last12mo.persons, population), property: per(last12mo.property, population), society: per(last12mo.society, population) }
      : null;

  const value: CrimeStats = { unit: useBg ? "block_group" : "zip", unitId, last12mo, per1k, cityPer1k, monthly };
  const unitLabel = useBg ? "Census block group" : "ZIP code";
  const notes = [
    `${unitLabel} level; crime reports have no exact locations. Reports from ${since} through ${latest.toISOString().slice(0, 10)}.`,
    per1k ? "" : "Per-resident rate not available for this area.",
    "City rate uses about 980,000 residents.",
  ].filter(Boolean);
  if (useBg && population) src.push({ label: "US Census ACS 5-year (block group population)", url: `https://censusreporter.org/profiles/15000US${g.blockGroup}`, kind: "api", retrievedAt: today() });
  return { value, status: "partial", sources: src, note: notes.join(" ") };
}

// ── 311 and code violations ─────────────────────────────────────────────────

async function complaints(p: LatLng): Promise<{ list: Sourced<{ type: string; count: number }[]>; total: number }> {
  const rows = await soql<{ t: string; n: string }>(AUSTIN, DS.complaints, {
    $select: "sr_type_desc as t, count(*) as n",
    $where: `${withinCircle("sr_location_lat_long", p, RADIUS_M)} AND sr_created_date >= ${soqlString(isoDaysAgo(365))}`,
    $group: "t",
    $order: "n DESC",
    $limit: 200,
  });
  const all = rows.map((r) => ({ type: r.t ?? "Other", count: num(r.n) }));
  const total = all.reduce((s, r) => s + r.count, 0);
  return { list: ok(all.slice(0, 8), [SRC.complaints()], `${total} requests within 400 m in the last 12 months.`), total };
}

async function codeViolations(g: Geocoded): Promise<Sourced<{ type: string; count: number }[]>> {
  // Code cases have no coordinates: match the same street within ~4 blocks (±400 house numbers).
  const house = parseInt(g.houseNumber, 10);
  const rows = await soql<{ d: string; h: string; n: string }>(AUSTIN, DS.code, {
    $select: "description as d, house_number as h, count(*) as n",
    $where: `upper(street_name) like ${soqlString(`%${g.streetName}%`)} AND opened_date >= '2024-01-01'`,
    $group: "d, h",
    $limit: 20000,
  });
  const counts = new Map<string, number>();
  for (const r of rows) {
    const h = parseInt(r.h ?? "", 10);
    if (!Number.isFinite(house) || !Number.isFinite(h) || Math.abs(h - house) > 400) continue;
    const t = (r.d ?? "Other").replace(/\(s\)/g, "").trim();
    counts.set(t, (counts.get(t) ?? 0) + num(r.n));
  }
  const list = [...counts].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count).slice(0, 8);
  return {
    value: list,
    status: "partial",
    sources: [SRC.code()],
    note: `Cases on ${g.streetName} within about 4 blocks of this address since 2024 (code cases have no map coordinates).`,
  };
}

// ── Parking ───────────────────────────────────────────────────────────────

async function parking(p: LatLng): Promise<Sourced<AreaContext["parking"] extends Sourced<infer V> ? V : never>> {
  const [zones, pays] = await Promise.all([
    soql<{ t: string; tl?: string; h?: string; rpp?: string }>(AUSTIN, DS.parkingZones, {
      $select: "parking_type as t, time_limit as tl, hours_of_operation as h, rpp_district as rpp",
      $where: withinCircle("_geometry", p, 200),
      $limit: 2000,
    }),
    soql<{ n: string }>(AUSTIN, DS.paystations, {
      $select: "count(*) as n",
      $where: `${withinCircle("_geometry", p, RADIUS_M)} AND status_type = 'Active'`,
    }),
  ]);
  const seen = new Map<string, { type: string; timeLimit: string | null; hours: string | null }>();
  for (const z of zones) {
    const v = { type: z.t ?? "Unknown", timeLimit: z.tl ?? null, hours: z.h ?? null };
    seen.set(`${v.type}|${v.timeLimit}|${v.hours}`, v);
  }
  return ok(
    {
      zones: [...seen.values()].slice(0, 12),
      paystations: num(pays[0]?.n),
      residentialPermitZone: zones.some((z) => Boolean(z.rpp) || /residential/i.test(z.t ?? "")),
    },
    [SRC.parkingZones(), SRC.paystations()],
    "Zones within 200 m; pay stations within 400 m.",
  );
}

// ── Road work ────────────────────────────────────────────────────────────

async function roadWork(p: LatLng): Promise<Sourced<{ name: string; impact: string; start: string; end: string }[]>> {
  const rows = await soql<{ road_names?: string; vehicle_impact?: string; start_date?: string; end_date?: string; description?: string }>(
    AUSTIN,
    DS.roadWork,
    {
      $select: "road_names, vehicle_impact, start_date, end_date",
      $where: `${withinCircle("geometry", p, RADIUS_M)} AND end_date >= ${soqlString(today())}`,
      $order: "start_date",
      $limit: 200,
    },
    DAY_MS,
  );
  const seen = new Map<string, { name: string; impact: string; start: string; end: string }>();
  for (const r of rows) {
    const v = {
      name: r.road_names ?? "Unnamed road",
      impact: (r.vehicle_impact ?? "unknown").replace(/-/g, " "),
      start: (r.start_date ?? "").slice(0, 10),
      end: (r.end_date ?? "").slice(0, 10),
    };
    seen.set(`${v.name}|${v.impact}|${v.start}|${v.end}`, v);
  }
  return ok([...seen.values()].slice(0, 10), [SRC.roadWork()], "Active or upcoming work zones within 400 m.");
}

// ── Foot traffic (our estimate) ───────────────────────────────────────────

async function nearestCounter(p: LatLng): Promise<{ name: string; distanceM: number; dailyAvg: number } | null> {
  const sites = await soql<{ id: string; site_name: string; location?: { coordinates: [number, number] } }>(
    AUSTIN,
    DS.counters,
    {
      $select: "id, site_name, location",
      $where: `travelmode = 'pedestrian' AND site_lastdata >= ${soqlString(isoDaysAgo(30))}`,
      $limit: 2000,
    },
    DAY_MS,
  );
  let best: { id: string; name: string; d: number } | null = null;
  for (const s of sites) {
    const c = s.location?.coordinates;
    if (!c) continue;
    const d = distanceM(p, { lat: c[1], lng: c[0] });
    if (!best || d < best.d) best = { id: s.id, name: s.site_name.replace(/\s*\[.*?\]\s*/g, " ").trim(), d };
  }
  if (!best || best.d > 3000) return null;
  const since = isoDaysAgo(28);
  const sum = await soql<{ s: string }>(
    AUSTIN,
    DS.counts,
    { $select: "sum(counts) as s", $where: `flowid = ${soqlString(best.id)} AND timestamp >= ${soqlString(since)}` },
    DAY_MS,
  );
  return { name: best.name, distanceM: best.d, dailyAvg: Math.round(num(sum[0]?.s) / 28) };
}

function footTrafficEstimate(
  counter: { name: string; distanceM: number; dailyAvg: number } | null,
  complaintsTotal: number | null,
  paystations: number | null,
  bgPopulation: number | null,
): Sourced<AreaContext["footTraffic"] extends Sourced<infer V> ? V : never> {
  let score = 0;
  const basis: string[] = [];
  if (complaintsTotal != null) {
    score += complaintsTotal >= 1500 ? 2 : complaintsTotal >= 500 ? 1 : 0;
    basis.push(`${complaintsTotal} 311 requests within 400 m in a year`);
  }
  if (paystations != null) {
    score += paystations >= 10 ? 2 : paystations >= 2 ? 1 : 0;
    basis.push(`${paystations} parking pay stations within 400 m`);
  }
  if (counter && counter.distanceM <= 800) {
    score += counter.dailyAvg >= 1000 ? 2 : counter.dailyAvg >= 200 ? 1 : 0;
    basis.push(`pedestrian counter "${counter.name}" ${counter.distanceM} m away averages ${counter.dailyAvg}/day`);
  } else if (counter) {
    basis.push(`nearest pedestrian counter is ${counter.distanceM} m away (too far to use)`);
  }
  if (bgPopulation != null) {
    score += bgPopulation >= 3000 ? 1 : 0;
    basis.push(`${bgPopulation} residents in the block group`);
  }
  if (!basis.length) return unavailable("Not enough nearby data to estimate foot traffic.", [estimateSource()]);
  const level = score >= 4 ? "high" : score >= 2 ? "medium" : "low";
  const sources = [estimateSource(), SRC.complaints(), SRC.paystations()];
  if (counter) sources.push(SRC.counters());
  return {
    value: { level, basis: `Our estimate from ${basis.join("; ")}.`, nearestCounter: counter },
    status: "partial",
    sources,
    note: "Estimate, not a measured count.",
  };
}

const estimateSource = (): Source => ({
  label: "Our estimate (311 density, pay stations, pedestrian counters)",
  url: `${AUSTIN}/d/${DS.counters}`,
  kind: "estimate",
  retrievedAt: today(),
});

// ── Rent ──────────────────────────────────────────────────────────────────

async function rent(zip: string): Promise<Sourced<{ avgPerSqftUSD: number; basis: string }>> {
  const data = await loadRent();
  if (!data) return unavailable("Rent data file is missing.");
  const z = data.byZip?.[zip];
  if (z) return ok({ avgPerSqftUSD: z.perSqftUSD, basis: z.basis }, z.sources);
  const mid = Math.round(((data.citywide.minPerSqftUSD + data.citywide.maxPerSqftUSD) / 2) * 100) / 100;
  return {
    value: { avgPerSqftUSD: mid, basis: data.citywide.basis },
    status: "partial",
    sources: data.citywide.sources,
    note: `Citywide average ($${data.citywide.minPerSqftUSD}–$${data.citywide.maxPerSqftUSD}/sq ft/yr); no figure for ZIP ${zip}.`,
  };
}

// ── Endpoint ──────────────────────────────────────────────────────────────

export async function getArea(req: Request): Promise<AreaContext> {
  const address = requireQuery(req, "address");
  const g = await geocode(address);
  const p = g.location;

  const censusP = census(g);
  const bgPop = censusP.then((c) => c.bgPopulation).catch(() => null);
  censusP.catch(() => undefined); // handled in the demographics section
  const complaintsP = complaints(p);
  complaintsP.catch(() => undefined); // handled in the complaints311 section
  const parkingP = safe("parking", [SRC.parkingZones(), SRC.paystations()], () => parking(p));
  const counterP = nearestCounter(p).catch(() => null);

  const censusSrc = (c?: CensusData): Source => ({
    label: "US Census ACS 5-year via Census Reporter",
    url: c?.url ?? "https://censusreporter.org",
    kind: "api",
    retrievedAt: today(),
  });

  const [demographics, crimeR, complaints311, codeR, parkingR, roadR, rentR] = await Promise.all([
    safe<{ population: number; medianIncomeUSD: number; medianAge: number }>("demographics", [censusSrc()], async () => {
      const c = await censusP;
      if (!c.tract || !c.tract.population) return unavailable("No census data for this tract.", [censusSrc(c)]);
      const { population, medianIncome, medianAge } = c.tract;
      if (medianIncome == null || medianAge == null) return unavailable("Census doesn't publish income or age for this tract.", [censusSrc(c)]);
      return ok({ population, medianIncomeUSD: medianIncome, medianAge }, [censusSrc(c)], `Census tract ${g.censusTract}.`);
    }),
    safe("crime", [SRC.crime()], () => crime(g, bgPop)),
    safe("complaints311", [SRC.complaints()], async () => (await complaintsP).list),
    safe("codeViolations", [SRC.code()], () => codeViolations(g)),
    parkingP,
    safe("roadWork", [SRC.roadWork()], () => roadWork(p)),
    safe("rent", [], () => rent(g.zip)),
  ]);

  const total = await complaintsP.then((c) => c.total).catch(() => null);
  const counter = await counterP;
  const pop = await bgPop;
  const footTraffic = footTrafficEstimate(counter, total, parkingR.value?.paystations ?? null, pop);

  return {
    demographics,
    daytimeWorkers: unavailable(
      "Daytime worker counts (Census LEHD) aren't available by API for this area yet.",
      [{ label: "US Census LEHD OnTheMap", url: "https://onthemap.ces.census.gov/", kind: "open_data", retrievedAt: today() }],
    ),
    crime: crimeR,
    complaints311,
    codeViolations: codeR,
    parking: parkingR,
    roadWork: roadR,
    footTraffic,
    transitStops: unavailable("CapMetro stop locations are only published as shapefile downloads, not a live API.", [
      { label: "CapMetro GTFS / shapefiles", url: "https://data.texas.gov/browse?q=capmetro", kind: "open_data", retrievedAt: today() },
    ]),
    rent: rentR,
  };
}

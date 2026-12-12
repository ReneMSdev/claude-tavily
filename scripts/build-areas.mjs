#!/usr/bin/env node
// Builds data/areas.json (AreaFeatures[], one per Travis County census tract in
// frontend/public/austin-tracts.geojson) from keyless public sources.
// Raw downloads are cached in backend/.cache/build-areas/ (delete to refresh).
//
// Sources:
//   - Census Reporter (ACS latest 5-yr): population, median income, median age
//   - Austin PD NIBRS (data.austintexas.gov i7fg-wrk5): crime by census block group
//   - Austin 311 (xwdj-i9he): service requests, point-in-polygon
//   - Austin food inspections (ecmv-9xxi): establishments, point-in-polygon
//   - data/rent.json: citywide retail rent midpoint (or byZip if present)
// Not filled (null): daytimeWorkers, populationGrowthPct, closures12mo,
// openings12mo, transitStops.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = join(ROOT, "backend/.cache/build-areas");
const OUT = join(ROOT, "data/areas.json");

const log = (...a) => console.log("[build-areas]", ...a);

async function cachedJson(name, url) {
  const file = join(CACHE, name);
  if (existsSync(file)) return JSON.parse(await readFile(file, "utf8"));
  log("GET", url.length > 160 ? url.slice(0, 160) + "…" : url);
  // Census Reporter asks for a project-specific User-Agent (it blocks the default one).
  const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "austin-site-recommender/0.1 (hackathon)" } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  const data = await res.json();
  await writeFile(file, JSON.stringify(data));
  return data;
}

/** Socrata pagination; returns all rows. */
async function socrataAll(name, base, params, pageSize = 50000) {
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const q = new URLSearchParams({ ...params, $limit: String(pageSize), $offset: String(offset) });
    const page = await cachedJson(`${name}-${offset}.json`, `${base}?${q}`);
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows;
}

// ── geometry ─────────────────────────────────────────────────────────────────
function polygonsOf(geom) {
  if (geom.type === "Polygon") return [geom.coordinates];
  if (geom.type === "MultiPolygon") return geom.coordinates;
  return [];
}
function ringContains(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function polysContain(polys, x, y) {
  for (const rings of polys) {
    if (!ringContains(rings[0], x, y)) continue;
    let inHole = false;
    for (let h = 1; h < rings.length; h++) if (ringContains(rings[h], x, y)) inHole = true;
    if (!inHole) return true;
  }
  return false;
}
/** Area-weighted centroid of the largest polygon's outer ring. */
function centroidOf(polys) {
  let best = null;
  for (const rings of polys) {
    const r = rings[0];
    let a = 0, cx = 0, cy = 0;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const f = r[j][0] * r[i][1] - r[i][0] * r[j][1];
      a += f;
      cx += (r[j][0] + r[i][0]) * f;
      cy += (r[j][1] + r[i][1]) * f;
    }
    if (!best || Math.abs(a) > Math.abs(best.a)) best = { a, cx, cy, r };
  }
  if (!best || best.a === 0) {
    const r = best.r;
    return { lat: r.reduce((s, p) => s + p[1], 0) / r.length, lng: r.reduce((s, p) => s + p[0], 0) / r.length };
  }
  return { lat: +(best.cy / (3 * best.a)).toFixed(5), lng: +(best.cx / (3 * best.a)).toFixed(5) };
}
function bboxOf(polys) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const rings of polys) for (const [x, y] of rings[0]) {
    if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y;
  }
  return b;
}
function makeLocator(tracts) {
  return (lng, lat) => {
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
    for (const t of tracts) {
      const b = t.bbox;
      if (lng < b[0] || lng > b[2] || lat < b[1] || lat > b[3]) continue;
      if (polysContain(t.polys, lng, lat)) return t.id;
    }
    return null;
  };
}

// ── neighborhoods for friendly names ─────────────────────────────────────────
const HOODS = [
  ["Downtown", 30.2672, -97.7431], ["East Austin", 30.2635, -97.7225], ["Hyde Park", 30.3058, -97.7275],
  ["West Campus", 30.2890, -97.7450], ["UT / North University", 30.2960, -97.7330], ["Bouldin", 30.2530, -97.7590],
  ["Zilker", 30.2610, -97.7720], ["South Congress", 30.2470, -97.7500], ["Mueller", 30.2985, -97.7050],
  ["North Loop", 30.3190, -97.7230], ["Crestview", 30.3460, -97.7330], ["Allandale", 30.3420, -97.7480],
  ["Rosedale", 30.3170, -97.7470], ["Clarksville", 30.2780, -97.7600], ["Holly", 30.2550, -97.7280],
  ["Montopolis", 30.2340, -97.6950], ["St. Johns", 30.3360, -97.6950], ["Windsor Park", 30.3140, -97.6900],
  ["Cherrywood", 30.2880, -97.7140], ["Travis Heights", 30.2460, -97.7400], ["South Lamar", 30.2420, -97.7810],
  ["Barton Hills", 30.2520, -97.7870], ["Riverside", 30.2380, -97.7240], ["Domain / North Burnet", 30.4000, -97.7250],
  ["Rundberg", 30.3600, -97.6900], ["Wells Branch", 30.4450, -97.6800], ["Oak Hill", 30.2350, -97.8600],
  ["Circle C", 30.1950, -97.8800], ["Pflugerville area", 30.4400, -97.6200], ["Del Valle", 30.1900, -97.6300],
  ["Westlake", 30.2950, -97.8100], ["Tarrytown", 30.2950, -97.7700], ["Brentwood", 30.3330, -97.7400],
  ["Highland", 30.3330, -97.7150], ["Govalle", 30.2600, -97.6990], ["Dove Springs", 30.1900, -97.7300],
  ["South Manchaca", 30.2100, -97.8000], ["Slaughter Lane", 30.1750, -97.8200], ["Southpark Meadows", 30.1650, -97.7900],
  ["East Riverside", 30.2290, -97.7070], ["Arboretum / Great Hills", 30.3950, -97.7500], ["Northwest Hills", 30.3600, -97.7700],
  ["Anderson Mill", 30.4500, -97.8100], ["Steiner Ranch", 30.3800, -97.8800], ["Lake Travis / Lakeway", 30.3600, -97.9800],
  ["Manor area", 30.3400, -97.5600], ["Bee Cave", 30.3080, -97.9450], ["Jollyville", 30.4300, -97.7600],
  ["Coronado Hills", 30.3330, -97.6750], ["Colony Park", 30.3050, -97.6350], ["Onion Creek", 30.1500, -97.7600],
  ["Garrison Park", 30.2150, -97.7850], ["Sunset Valley", 30.2270, -97.8150], ["Wooten", 30.3700, -97.7150],
  ["Hancock", 30.2970, -97.7210], ["Johnston Terrace", 30.2700, -97.6850], ["Pleasant Valley", 30.2200, -97.7250],
];
function nearestHood({ lat, lng }) {
  let best = null, bd = Infinity;
  const k = Math.cos((30.3 * Math.PI) / 180);
  for (const [n, la, lo] of HOODS) {
    const d = (la - lat) ** 2 + ((lo - lng) * k) ** 2;
    if (d < bd) { bd = d; best = n; }
  }
  return best;
}

// ── main ─────────────────────────────────────────────────────────────────────
async function main() {
  await mkdir(CACHE, { recursive: true });
  const geo = JSON.parse(await readFile(join(ROOT, "frontend/public/austin-tracts.geojson"), "utf8"));
  const tracts = geo.features.map((f) => {
    const polys = polygonsOf(f.geometry);
    return { id: String(f.properties.GEOID), label: f.properties.name, polys, bbox: bboxOf(polys), centroid: centroidOf(polys) };
  });
  const tractIds = new Set(tracts.map((t) => t.id));
  const locate = makeLocator(tracts);
  log(`${tracts.length} tracts`);

  // Census Reporter: population, income, age (one bulk call).
  let acs = { data: {} };
  try {
    acs = await cachedJson(
      "acs-latest.json",
      "https://api.censusreporter.org/1.0/data/show/latest?table_ids=B01003,B19013,B01002&geo_ids=140|05000US48453",
    );
    log("ACS release:", acs.release?.name);
  } catch (e) {
    log("WARN Census Reporter unavailable, demographics will be null:", e.message);
  }
  const demo = {};
  for (const [gid, t] of Object.entries(acs.data)) {
    const id = gid.replace(/^14000US/, "");
    const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    demo[id] = {
      population: num(t.B01003?.estimate?.B01003001),
      medianIncomeUSD: num(t.B19013?.estimate?.B19013001),
      medianAge: num(t.B01002?.estimate?.B01002001),
    };
  }

  // NIBRS crime, last 12 months of available data, grouped by block group.
  const maxRow = await cachedJson(
    "nibrs-max.json",
    "https://data.austintexas.gov/resource/i7fg-wrk5.json?$select=max(occurred_date)%20as%20m",
  );
  const crimeEnd = new Date(maxRow[0].m);
  const crimeStart = new Date(crimeEnd);
  crimeStart.setUTCFullYear(crimeStart.getUTCFullYear() - 1);
  const iso = (d) => d.toISOString().slice(0, 19);
  const crimeRows = await socrataAll("nibrs-bg", "https://data.austintexas.gov/resource/i7fg-wrk5.json", {
    $select: "census_block_group, nibrs_category, count(*) as n",
    $where: `occurred_date > '${iso(crimeStart)}' AND occurred_date <= '${iso(crimeEnd)}'`,
    $group: "census_block_group, nibrs_category",
  });
  const crime = {};
  for (const r of crimeRows) {
    const bg = String(r.census_block_group ?? "");
    if (!/^453\d{7}$/.test(bg)) continue;
    const id = "48" + bg.slice(0, 9);
    const c = (crime[id] ??= { persons: 0, property: 0, society: 0 });
    const cat = String(r.nibrs_category ?? "").toLowerCase();
    const key = cat.includes("person") ? "persons" : cat.includes("property") ? "property" : cat.includes("society") ? "society" : null;
    if (key) c[key] += Number(r.n) || 0;
  }
  log(`crime window ${iso(crimeStart)}..${iso(crimeEnd)}, ${Object.keys(crime).length} tracts with crimes`);

  // 311 requests, last 12 months → point in polygon.
  const now = new Date();
  const yearAgo = new Date(now); yearAgo.setUTCFullYear(now.getUTCFullYear() - 1);
  const stamp = now.toISOString().slice(0, 7); // cache key per month
  const sr = await socrataAll(`311-${stamp}`, "https://data.austintexas.gov/resource/xwdj-i9he.json", {
    $select: "sr_location_lat, sr_location_long",
    $where: `sr_created_date > '${iso(yearAgo)}' AND sr_location_lat IS NOT NULL`,
    $order: "sr_number",
  });
  const complaints = {};
  for (const r of sr) {
    const id = locate(Number(r.sr_location_long), Number(r.sr_location_lat));
    if (id) complaints[id] = (complaints[id] ?? 0) + 1;
  }
  log(`311: ${sr.length} requests, ${Object.values(complaints).reduce((a, b) => a + b, 0)} inside tracts`);

  // Food establishments inspected in the last 18 months → competitor counts.
  const m18 = new Date(now); m18.setUTCMonth(now.getUTCMonth() - 18);
  const food = await socrataAll(`food-${stamp}`, "https://data.austintexas.gov/resource/ecmv-9xxi.json", {
    $select: "facility_id, restaurant_name, lat, lng",
    $where: `inspection_date > '${iso(m18)}' AND lat IS NOT NULL`,
    $group: "facility_id, restaurant_name, lat, lng",
    $order: "facility_id",
  });
  const seen = new Set();
  const comp = {};
  const classify = (name) => {
    const n = ` ${name.toLowerCase()} `;
    if (/coffee|cafe|café|espresso|roaster|tea house|boba/.test(n)) return "cafe";
    if (/mobile|truck|trailer|\bmfu\b|food cart/.test(n)) return "food_truck";
    if (/\bbar\b|\bpub\b|tavern|lounge|saloon|brewery|brewing|taproom|icehouse|beer garden|cocktail|wine bar/.test(n)) return "bar";
    if (/elementary|middle school|high school|\bisd\b|daycare|child|hospital|nursing|church|correctional|jail/.test(n)) return null;
    return "restaurant";
  };
  for (const r of food) {
    if (seen.has(r.facility_id)) continue;
    seen.add(r.facility_id);
    const type = classify(String(r.restaurant_name ?? ""));
    if (!type) continue;
    const id = locate(Number(r.lng), Number(r.lat));
    if (!id) continue;
    const c = (comp[id] ??= {});
    c[type] = (c[type] ?? 0) + 1;
  }
  log(`food: ${seen.size} establishments`);

  // Rent.
  let rentMid = null;
  try {
    const rent = JSON.parse(await readFile(join(ROOT, "data/rent.json"), "utf8"));
    const c = rent.citywide;
    if (c?.minPerSqftUSD && c?.maxPerSqftUSD) rentMid = +((c.minPerSqftUSD + c.maxPerSqftUSD) / 2).toFixed(2);
    // byZip would need tract→ZIP mapping; not available here, so citywide midpoint for all.
  } catch {}

  const per1k = (n, pop) => (pop && pop > 0 ? +((n / pop) * 1000).toFixed(1) : null);
  const areas = tracts.map((t) => {
    const d = demo[t.id] ?? { population: null, medianIncomeUSD: null, medianAge: null };
    const pop = d.population;
    const c = crime[t.id];
    const short = t.label?.replace(/^Census Tract\s*/i, "").replace(/^Tract\s*/i, "") || t.id.slice(5);
    return {
      areaId: t.id,
      name: `${nearestHood(t.centroid)} (tract ${short})`,
      centroid: t.centroid,
      population: pop,
      medianIncomeUSD: d.medianIncomeUSD,
      medianAge: d.medianAge,
      daytimeWorkers: null,
      populationGrowthPct: null,
      crimePer1k:
        pop && pop >= 100
          ? {
              persons: per1k(c?.persons ?? 0, pop),
              property: per1k(c?.property ?? 0, pop),
              society: per1k(c?.society ?? 0, pop),
            }
          : null,
      closures12mo: null,
      openings12mo: null,
      complaints311Per1k: pop && pop >= 100 ? per1k(complaints[t.id] ?? 0, pop) : null,
      transitStops: null,
      competitorCounts: { cafe: 0, restaurant: 0, bar: 0, food_truck: 0, ...(comp[t.id] ?? {}) },
      avgRentPerSqftUSD: rentMid,
    };
  });
  const missing = [...tractIds].filter((id) => !demo[id]);
  if (missing.length) log(`no ACS row for ${missing.length} tracts`);

  // Austin police, 311 and health data only cover the City of Austin. Tracts outside it
  // (Pflugerville, Manor, Lakeway...) would look "crime-free with no competition", which is
  // missing data, not a good area. Keep tracts whose centroid is inside Austin city limits
  // (Census geocoder, Incorporated Places layer; Austin city = 4805000).
  const AUSTIN_PLACE = "4805000";
  const inAustin = new Map();
  for (let i = 0; i < areas.length; i += 10) {
    await Promise.all(
      areas.slice(i, i + 10).map(async (a) => {
        const url =
          "https://geocoding.geo.census.gov/geocoder/geographies/coordinates?" +
          `x=${a.centroid.lng}&y=${a.centroid.lat}&benchmark=Public_AR_Current&vintage=Current_Current&layers=28&format=json`;
        try {
          const d = await cachedJson(`place-${a.areaId}.json`, url);
          const places = d.result?.geographies?.["Incorporated Places"] ?? [];
          inAustin.set(a.areaId, places.some((p) => p.GEOID === AUSTIN_PLACE));
        } catch {
          inAustin.set(a.areaId, true); // lookup failed: keep it rather than lose a city tract
        }
      }),
    );
  }
  // Also drop near-empty tracts (airport, parks): per-resident rates are meaningless there.
  const covered = areas.filter((a) => inAustin.get(a.areaId) && (a.population ?? 0) >= 500);
  log(`dropped ${areas.length - covered.length} tracts outside Austin city limits or with under 500 residents`);

  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(covered, null, 1) + "\n");
  log(`wrote ${covered.length} areas → ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

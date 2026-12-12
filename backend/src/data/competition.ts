// Owner: A (Data). GET /api/site/competition?address=&type=
// Austin food inspections for who is open nearby, Texas mixed beverage receipts for
// alcohol revenue, plus Google Places ratings and hours when GOOGLE_PLACES_API_KEY is set.
import type { Request } from "express";
import type { BusinessType, Competitor, LatLng, SiteCompetition } from "../../../shared/types.js";
import { nearbyPlaces, placesSource } from "./places.js";
import { HttpError, requireQuery } from "../lib/http.js";
import { AUSTIN, TEXAS, distanceM, geocode, openDataSource, soql, soqlString, withinCircle } from "./opendata.js";

const MILE = 1609;
const TYPES: BusinessType[] = ["cafe", "restaurant", "bar", "food_truck", "salon", "retail", "fitness", "other"];
const LABEL: Record<BusinessType, [string, string]> = {
  cafe: ["café", "cafés"],
  restaurant: ["restaurant", "restaurants"],
  bar: ["bar", "bars"],
  food_truck: ["food truck", "food trucks"],
  salon: ["salon", "salons"],
  retail: ["shop", "shops"],
  fitness: ["gym", "gyms"],
  other: ["business", "businesses"],
};

interface Inspection {
  restaurant_name: string;
  address: string;
  zip_code?: string;
  facility_id: string;
  inspection_date: string;
  lat?: string;
  lng?: string;
}
interface Receipt {
  location_name: string;
  location_address: string;
  total_receipts: string;
  obligation_end_date_yyyymmdd: string;
}

/** Skip institutional kitchens that are not competition. */
const NOT_BUSINESS = /\b(school|elementary|middle|high sch|isd|church|hospital|daycare|day care|child|academy|university|college|nursing|senior|jail|hotel kitchen|commissary|catering|market #|grocery|h-e-b|heb\b|cvs|walgreens|7-eleven|7 eleven|chevron|shell|valero|exxon|dollar)/i;

function classify(name: string, hasLiquor: boolean): BusinessType {
  const n = name.toLowerCase();
  if (/\b(mobile|trailer|truck|cart|mmu)\b/.test(n)) return "food_truck";
  if (/\b(coffee|cafe|café|espresso|roaster|tea|bakery|donuts?|kolaches?|starbucks|matcha|juice|smoothie|boba)\b/.test(n)) return "cafe";
  if (/\b(bar|pub|lounge|tavern|saloon|brewery|brewing|taproom|icehouse|ice house|cocktail|wine|club)\b/.test(n)) return "bar";
  // Liquor licence + no food-sounding word: probably a bar.
  if (hasLiquor && /\b(club|room|social|hall)\b/.test(n)) return "bar";
  return "restaurant";
}

/** Normalise "1500 S Lamar Blvd Ste 100 Austin, TX 78704" to "1500 S LAMAR". */
function addrKey(a: string): string {
  const up = a.toUpperCase().replace(/[.,#]/g, " ").replace(/\s+/g, " ").trim();
  const m = up.match(/^(\d+)\s+((?:[NSEW]\s+)?\S+)/);
  return m ? `${m[1]} ${m[2]}` : up;
}

const normName = (s: string) => s.toUpperCase().replace(/[^A-Z0-9 ]/g, "").replace(/\s+/g, " ").trim();

export async function getCompetition(req: Request): Promise<SiteCompetition> {
  const address = requireQuery(req, "address");
  const type = requireQuery(req, "type") as BusinessType;
  if (!TYPES.includes(type)) throw new HttpError(400, `Unknown type '${type}'.`);
  const geo = await geocode(address);
  const p = geo.location;

  const since = new Date(Date.now() - 548 * 86_400_000).toISOString().slice(0, 10);
  const inspections = await soql<Inspection>(AUSTIN, "ecmv-9xxi", {
    $select: "restaurant_name,address,zip_code,facility_id,inspection_date,lat,lng",
    $where: `${withinCircle("georeferenct", p, MILE)} AND inspection_date >= '${since}'`,
    $order: "inspection_date DESC",
    $limit: 5000,
  });

  // Latest inspection per establishment.
  const latest = new Map<string, Inspection>();
  for (const r of inspections) if (r.lat && r.lng && !latest.has(r.facility_id)) latest.set(r.facility_id, r);
  const places = [...latest.values()].filter((r) => !NOT_BUSINESS.test(r.restaurant_name));

  // Mixed beverage receipts for the ZIPs involved, last 12 months.
  const zips = [...new Set(places.map((r) => (r.zip_code ?? "").slice(0, 5)).filter((z) => /^\d{5}$/.test(z)))];
  const yearAgo = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
  let receipts: Receipt[] = [];
  if (zips.length) {
    try {
      receipts = await soql<Receipt>(TEXAS, "naix-2893", {
        $select: "location_name,location_address,total_receipts,obligation_end_date_yyyymmdd",
        $where: `location_zip in (${zips.map(soqlString).join(",")}) AND obligation_end_date_yyyymmdd >= '${yearAgo}'`,
        $limit: 50000,
      });
    } catch (err) {
      console.warn("[competition] mixed beverage receipts failed:", (err as Error).message);
    }
  }
  const byAddr = new Map<string, { name: string; months: number[] }[]>();
  for (const r of receipts) {
    const k = addrKey(r.location_address);
    const list = byAddr.get(k) ?? [];
    let e = list.find((x) => x.name === normName(r.location_name));
    if (!e) list.push((e = { name: normName(r.location_name), months: [] }));
    e.months.push(Number(r.total_receipts) || 0);
    byAddr.set(k, list);
  }
  const liquorFor = (r: Inspection): number | null => {
    const list = byAddr.get(addrKey(r.address));
    if (!list?.length) return null;
    const n = normName(r.restaurant_name);
    const sig = (s: string) => s.split(" ").find((w) => w.length > 3 && !["THE", "CAFE", "RESTAURANT", "AUSTIN"].includes(w)) ?? s;
    const e = list.find((x) => x.name === n) ?? list.find((x) => sig(x.name) === sig(n));
    if (!e) return null;
    return Math.round(e.months.reduce((a, b) => a + b, 0) / e.months.length);
  };

  const inspSource = openDataSource("City of Austin food establishment inspections", AUSTIN, "ecmv-9xxi");
  const tabcSource = openDataSource("Texas Comptroller mixed beverage receipts + City of Austin inspections", TEXAS, "naix-2893");

  const all: Competitor[] = places.map((r) => {
    const loc: LatLng = { lat: Number(r.lat), lng: Number(r.lng) };
    const alcohol = liquorFor(r);
    const businessType = classify(r.restaurant_name, alcohol !== null && alcohol > 0);
    return {
      id: `austin-food-${r.facility_id}`,
      name: r.restaurant_name.trim(),
      businessType,
      location: loc,
      distanceM: distanceM(p, loc),
      rating: null,
      reviewCount: null,
      priceLevel: null,
      openLate: businessType === "bar" ? true : null,
      status: "open",
      alcoholRevenueMonthlyUSD: alcohol,
      reviewThemes: [],
      source: alcohol !== null ? tabcSource : inspSource,
    };
  });
  all.sort((a, b) => a.distanceM - b.distanceM);

  // Requested type plus close substitutes.
  const wanted: BusinessType[] =
    type === "restaurant" ? ["restaurant", "food_truck"] : type === "food_truck" ? ["food_truck", "restaurant"] : type === "cafe" ? ["cafe"] : type === "bar" ? ["bar"] : [type];
  const same = all.filter((c) => wanted.includes(c.businessType));
  const exact = all.filter((c) => c.businessType === type);
  const within = (list: Competitor[], m: number) => list.filter((c) => c.distanceM <= m).length;
  const counts = { quarterMile: within(same, MILE / 4), halfMile: within(same, MILE / 2), mile: within(same, MILE) };

  // Gaps, computed from the data.
  const [one, many] = LABEL[type];
  const gaps: string[] = [];
  const foodTypes = ["cafe", "restaurant", "bar", "food_truck"];
  if (foodTypes.includes(type)) {
    const half = within(exact, MILE / 2);
    const quarter = within(exact, MILE / 4);
    if (quarter === 0) gaps.push(`No ${one} within ¼ mile in city inspection records.`);
    if (half <= 3) gaps.push(`Only ${half} ${half === 1 ? one : many} within ½ mile.`);
    else gaps.push(`${half} ${many} already within ½ mile; the nearest is ${exact[0]?.name ?? "n/a"} (${exact[0]?.distanceM ?? 0} m).`);
    if (type === "cafe" || type === "restaurant") {
      const lateHalf = all.filter((c) => c.distanceM <= MILE / 2 && c.businessType === "bar").length;
      const foodHalf = all.filter((c) => c.distanceM <= MILE / 2 && c.businessType !== "bar").length;
      if (type === "cafe" && foodHalf > 0) gaps.push(`${foodHalf} food businesses within ½ mile but ${half} ${half === 1 ? "is a café" : "are cafés"}.`);
      if (type === "restaurant" && lateHalf > 0)
        gaps.push(`${lateHalf} ${lateHalf === 1 ? "bar" : "bars"} within ½ mile; late-night food demand may be underserved.`);
    }
    if (type === "bar") {
      const liquor = exact.filter((c) => c.distanceM <= MILE / 2 && c.alcoholRevenueMonthlyUSD);
      if (liquor.length) {
        const avg = Math.round(liquor.reduce((s, c) => s + (c.alcoholRevenueMonthlyUSD ?? 0), 0) / liquor.length);
        gaps.push(`Bars within ½ mile average $${avg.toLocaleString("en-US")}/month in mixed-drink sales.`);
      } else gaps.push("No bar within ½ mile reports mixed-drink sales to the state.");
    }
  } else {
    gaps.push(`Competition for ${many} isn't covered by city food inspection data; ${within(all, MILE / 2)} food businesses within ½ mile show foot traffic.`);
  }

  // Google Places: ratings, reviews, price level and hours (optional; [] without a key).
  let competitors = same.slice(0, 25);
  try {
    const places = await nearbyPlaces(p, type);
    if (places.length) {
      const words = (s: string) => new Set(normName(s).split(" ").filter((w) => w.length > 2 && !["THE", "AND", "CAFE", "BAR", "RESTAURANT", "AUSTIN", "LLC", "INC"].includes(w)));
      const sameName = (a: string, b: string) => {
        const wa = words(a);
        return [...words(b)].some((w) => wa.has(w));
      };
      const used = new Set<string>();
      competitors = competitors.map((c) => {
        const m = places.find((pl) => !used.has(pl.id) && distanceM(pl.location, c.location) < 200 && sameName(pl.name, c.name));
        if (!m) return c;
        used.add(m.id);
        return { ...c, rating: m.rating, reviewCount: m.reviewCount, priceLevel: m.priceLevel, openLate: m.openLate ?? c.openLate, status: m.status };
      });
      // Places the city data missed (e.g. bars without food permits) are competitors too.
      for (const pl of places) {
        if (used.has(pl.id)) continue;
        competitors.push({
          id: `google-${pl.id}`,
          name: pl.name,
          businessType: type,
          location: pl.location,
          distanceM: distanceM(p, pl.location),
          rating: pl.rating,
          reviewCount: pl.reviewCount,
          priceLevel: pl.priceLevel,
          openLate: pl.openLate,
          status: pl.status,
          alcoholRevenueMonthlyUSD: null,
          reviewThemes: [],
          source: { ...placesSource(), url: pl.mapsUrl },
        });
      }
      competitors = competitors.sort((a, b) => a.distanceM - b.distanceM).slice(0, 25);
      const known = competitors.filter((c) => c.distanceM <= MILE / 2 && c.openLate !== null);
      const late = known.filter((c) => c.openLate).length;
      if (known.length >= 3 && foodTypes.includes(type))
        gaps.unshift(late === 0 ? `None of the ${known.length} nearby ${many} with listed hours is open after 10pm.` : `${late} of ${known.length} nearby ${many} with listed hours stay open after 10pm.`);
    }
  } catch (err) {
    console.warn("Google Places skipped:", (err as Error).message);
  }

  return { competitors, counts, gaps: gaps.slice(0, 3) };
}

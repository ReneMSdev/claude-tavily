// Owner: A (Data). GET /api/site/history?address=
// Who occupied an address over time, from Texas + Austin open data.
import type { Request } from "express";
import type { BusinessType, EvidenceKind, SiteHistory, Source, Tenancy } from "../../../shared/types.js";
import { requireQuery } from "../lib/http.js";
import { AUSTIN, TEXAS, geocode, openDataSource, soql, soqlString } from "./opendata.js";

const SALES_TAX = "3kx8-uryv";
const TABC = "7hf9-qc9f";
const MIXED_BEV = "naix-2893";
const INSPECTIONS = "ecmv-9xxi";
const PERMITS = "3syk-w9eu";

const salesSrc = () => openDataSource("Texas Comptroller sales tax permit locations", TEXAS, SALES_TAX);
const tabcSrc = () => openDataSource("TABC license and permit records", TEXAS, TABC);
const mbSrc = () => openDataSource("Texas mixed beverage gross receipts", TEXAS, MIXED_BEV);
const inspSrc = () => openDataSource("Austin food establishment inspection scores", AUSTIN, INSPECTIONS);
const permitSrc = () => openDataSource("Austin issued construction permits", AUSTIN, PERMITS);

const day = (s: string | undefined | null) => (s ? s.slice(0, 10) : null);

/** "Melanie London Interiors, LLC" -> "MELANIE LONDON INTERIORS" */
function normName(s: string | undefined): string {
  return (s ?? "")
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/['’]/g, "")
    .replace(/[^A-Z0-9 ]/g, " ")
    .replace(/\b(LLC|L L C|INC|INCORPORATED|CORP|CORPORATION|CO|LTD|LP|L P|PLLC|COMPANY|DBA)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "S LAMAR BLVD STE 150" -> "150"; "" if no suite. */
function suiteOf(addr: string | undefined): string {
  const m = (addr ?? "").toUpperCase().match(/\b(?:STE|SUITE|UNIT|BLDG|#)\s*([A-Z0-9-]+)/);
  return m ? m[1] : "";
}

function typeFromNaics(naics: string | undefined): BusinessType | null {
  if (!naics) return null;
  if (naics.startsWith("722410")) return "bar";
  if (naics.startsWith("722515")) return "cafe";
  if (naics.startsWith("72233")) return "food_truck";
  if (naics.startsWith("7225")) return "restaurant";
  if (naics.startsWith("8121")) return "salon";
  if (naics.startsWith("71394")) return "fitness";
  if (/^4[45]/.test(naics)) return "retail";
  return "other";
}

function typeFromName(name: string): BusinessType | null {
  if (/\b(BAR|PUB|TAVERN|SALOON|LOUNGE|BREW|TAPROOM|CANTINA)\b/.test(name)) return "bar";
  if (/\b(CAFE|COFFEE|ESPRESSO|BAKERY|DONUT)\b/.test(name)) return "cafe";
  if (/\b(GRILL|KITCHEN|TACO|PIZZA|BBQ|SUSHI|CUCINA|RESTAURANT|DINER|BISTRO|TRATTORIA|BURGER)\b/.test(name)) return "restaurant";
  if (/\b(SALON|BARBER|SPA|NAILS|MASSAGE|LASH|SKIN)\b/.test(name)) return "salon";
  if (/\b(FITNESS|YOGA|GYM|PILATES|CROSSFIT|BARRE)\b/.test(name)) return "fitness";
  return null;
}

interface Draft {
  key: string;
  name: string;
  aliases: Set<string>;
  suite: string;
  start: string | null;
  end: string | null;
  endKnown: boolean; // end came from a source that actually says it closed
  openEvidence: boolean; // a source says it's still active
  type: BusinessType | null;
  evidence: Set<EvidenceKind>;
  sources: Map<string, Source>;
  alcohol: { totalUSD: number; months: number } | null;
}

const minDate = (a: string | null, b: string | null) => (!a ? b : !b ? a : a < b ? a : b);
const maxDate = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);

async function safe<T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    console.warn(`[history] ${label} failed:`, (e as Error).message);
    return fallback;
  }
}

export async function getHistory(req: Request): Promise<SiteHistory> {
  const g = await geocode(requireQuery(req, "address"));
  const num = g.houseNumber.replace(/'/g, "");
  const street = g.streetName.toUpperCase().replace(/'/g, "''");
  const addrLike = (col: string) => `upper(${col}) like '${num} %${street}%'`;

  const [sales, tabc, mb, insp, permits] = await Promise.all([
    safe("sales tax", () =>
      soql(TEXAS, SALES_TAX, {
        $select: "tp_name,loc_name,address_text,naics,first_sale_date,loc_zip",
        $where: `address_number=${soqlString(num)} AND upper(address_text) like '%${street}%' AND (loc_zip=${soqlString(g.zip)} OR upper(loc_city)='AUSTIN')`,
        $limit: 500,
      }), []),
    safe("tabc", () =>
      soql(TEXAS, TABC, {
        $select: "trade_name,owner,license_type,original_issue_date,expiration_date,primary_status,address",
        $where: `${addrLike("address")} AND upper(city)='AUSTIN'`,
        $limit: 500,
      }), []),
    safe("mixed beverage", () =>
      soql(TEXAS, MIXED_BEV, {
        $select: "location_name,taxpayer_name,location_address,count(*) as n,sum(total_receipts) as total,min(obligation_end_date_yyyymmdd) as first,max(obligation_end_date_yyyymmdd) as last",
        $where: `${addrLike("location_address")} AND upper(location_city)='AUSTIN'`,
        $group: "location_name,taxpayer_name,location_address",
        $limit: 500,
      }), []),
    safe("inspections", () =>
      soql(AUSTIN, INSPECTIONS, {
        $select: "restaurant_name,inspection_date,score",
        $where: addrLike("address"),
        $order: "inspection_date DESC",
        $limit: 200,
      }), []),
    safe("permits", () =>
      soql(AUSTIN, PERMITS, {
        $select: "permit_number,permit_type_desc,work_class,description,issue_date,applieddate,link",
        $where: `${addrLike("original_address1")} AND permit_type_desc='Building Permit' AND permit_class_mapped='Commercial'`,
        $order: "applieddate",
        $limit: 1000,
      }), []),
  ]);

  // ── Build tenancies, keyed by normalized business name (with legal-name aliases).
  const drafts = new Map<string, Draft>();
  const alias = new Map<string, string>(); // any normalized name -> draft key
  const lookup = (...names: (string | undefined)[]) => {
    for (const n of names.map(normName)) if (n && alias.has(n)) return drafts.get(alias.get(n)!)!;
    return undefined;
  };
  const upsert = (display: string, legal: string | undefined, suite: string): Draft => {
    let d = lookup(display, legal);
    if (!d) {
      const key = normName(display) || normName(legal);
      d = {
        key, name: key, aliases: new Set(), suite, start: null, end: null, endKnown: false, openEvidence: false,
        type: null, evidence: new Set(), sources: new Map(), alcohol: null,
      };
      drafts.set(key, d);
    }
    for (const n of [normName(display), normName(legal)]) if (n) { alias.set(n, d.key); d.aliases.add(n); }
    if (!d.suite && suite) d.suite = suite;
    return d;
  };
  const addSrc = (d: Draft, kind: EvidenceKind, s: Source) => { d.evidence.add(kind); d.sources.set(s.url, s); };

  for (const r of sales) {
    const addr = (r.address_text ?? "").toUpperCase();
    // Skip home-based businesses in apartments and the landlord itself.
    if (/\bAPT\b/.test(addr) || (r.naics ?? "").startsWith("531")) continue;
    const d = upsert(r.loc_name || r.tp_name, r.tp_name, suiteOf(addr));
    d.start = minDate(d.start, day(r.first_sale_date));
    d.type ??= typeFromNaics(r.naics);
    addSrc(d, "sales_tax", salesSrc());
  }
  for (const r of tabc) {
    const d = upsert(r.trade_name || r.owner, r.owner, suiteOf(r.address));
    d.start = minDate(d.start, day(r.original_issue_date));
    const status = (r.primary_status ?? "").toLowerCase();
    if (status.startsWith("active")) d.openEvidence = true;
    else if (r.expiration_date) { d.end = maxDate(d.end, day(r.expiration_date)); d.endKnown = true; }
    if (!d.type && /^(MB|BG|BE|BQ|N|NB|NE)$/.test(r.license_type ?? "")) d.type = "bar";
    addSrc(d, "tabc", tabcSrc());
  }
  const lastMb = mb.reduce((m, r) => maxDate(m, day(r.last)), null as string | null);
  for (const r of mb) {
    const d = upsert(r.location_name || r.taxpayer_name, r.taxpayer_name, suiteOf(r.location_address));
    const months = Number(r.n) || 0;
    const total = Math.round(Number(r.total) || 0);
    d.alcohol = { totalUSD: (d.alcohol?.totalUSD ?? 0) + total, months: (d.alcohol?.months ?? 0) + months };
    // First report covers the month the business opened.
    const first = day(r.first);
    d.start = minDate(d.start, first ? `${first.slice(0, 7)}-01` : null);
    const last = day(r.last);
    // Still reporting in the latest month in the data = still open.
    if (last && lastMb && last >= lastMb.slice(0, 7)) d.openEvidence = true;
    else if (last && !d.openEvidence) { d.end = maxDate(d.end, last); d.endKnown = true; }
    addSrc(d, "tabc", mbSrc());
  }
  for (const r of insp) {
    const d = lookup(r.restaurant_name);
    if (d) addSrc(d, "inspection", inspSrc());
  }

  let list = [...drafts.values()];
  // A later business in the same suite means the earlier one left.
  for (const d of list) {
    if (d.endKnown || d.openEvidence || !d.suite || !d.start) continue;
    const next = list
      .filter((o) => o !== d && o.suite === d.suite && o.start && o.start > d.start!)
      .sort((a, b) => a.start!.localeCompare(b.start!))[0];
    if (next) d.end = next.start;
  }
  list = list.filter((d) => d.start || d.end).sort((a, b) => (a.start ?? "9999").localeCompare(b.start ?? "9999"));

  const tenancies: Tenancy[] = list.map((d, i) => ({
    id: `t${i + 1}`,
    name: d.name,
    businessType: d.type ?? typeFromName(d.name),
    start: d.start,
    end: d.openEvidence ? null : d.end,
    evidence: [...d.evidence],
    alcoholRevenue: d.alcohol && d.alcohol.months > 0
      ? { ...d.alcohol, monthlyAvgUSD: Math.round(d.alcohol.totalUSD / d.alcohol.months) }
      : null,
    sources: [...d.sources.values()],
  }));

  const ended = tenancies.filter((t) => t.end);
  const tenures = ended
    .filter((t) => t.start)
    .map((t) => (Date.parse(t.end!) - Date.parse(t.start!)) / (365.25 * 86_400_000))
    .filter((y) => y >= 0);
  const avgTenureYears = tenures.length ? Math.round((tenures.reduce((a, b) => a + b, 0) / tenures.length) * 10) / 10 : null;

  // ── Use changes: commercial building permits about change of use / finish-out / remodels.
  const seen = new Set<string>();
  const useChanges: SiteHistory["useChanges"] = [];
  for (const p of permits) {
    const desc = (p.description ?? "").replace(/\s+/g, " ").trim();
    if (!/change of use|change of occupancy|\bc\.?o\.?u\b|finish[- ]?out|remodel|restaurant|bar\b|cafe|convert/i.test(desc)) continue;
    const date = day(p.issue_date) ?? day(p.applieddate);
    const k = desc.toUpperCase().slice(0, 80);
    if (!date || seen.has(k)) continue;
    seen.add(k);
    const link = (p as unknown as { link?: { url?: string } }).link?.url;
    const source = link ? { ...permitSrc(), label: `Austin building permit ${p.permit_number ?? ""}`.trim(), url: link } : permitSrc();
    useChanges.push({ date, description: desc.length > 200 ? desc.slice(0, 197) + "..." : desc, source });
  }
  useChanges.sort((a, b) => a.date.localeCompare(b.date));

  const inspections = insp
    .map((r) => ({ date: day(r.inspection_date)!, businessName: r.restaurant_name, score: Math.round(Number(r.score)) }))
    .filter((r) => r.date && Number.isFinite(r.score));

  return {
    tenancies,
    turnoverCount: ended.length,
    avgTenureYears,
    useChanges: useChanges.slice(-30),
    inspections,
    owner: {
      value: null,
      status: "unavailable",
      sources: [],
      note: "Travis Central Appraisal District has no open API, so the owner isn't looked up automatically. Search the address at traviscad.org.",
    },
    salePrice: {
      value: null,
      status: "unavailable",
      sources: [],
      note: "Texas is a non-disclosure state: sale prices aren't public.",
    },
  };
}

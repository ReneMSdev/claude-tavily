"use client";

import Link from "next/link";
import { useState } from "react";
import type {
  AreaContext,
  BusinessProfile,
  ClosureReason,
  Competitor,
  FitScore,
  Site,
  SiteClosures,
  SiteCompetition,
  SiteHistory,
  Sourced,
  Tenancy,
} from "../../../shared/types";
import AppHeader from "@/components/AppHeader";
import Section, { Note } from "@/components/Section";
import SourceBadge from "@/components/SourceBadge";
import { useApi, type ApiState } from "@/lib/api";
import { BUSINESS_TYPES, REASONS, miles, priceLabel, usdShort, year } from "@/lib/format";
import { appHref } from "@/lib/profile-url";

const DIR = { good: "▲", neutral: "●", bad: "▼" } as const;
const DIR_LABEL = { good: "helps", neutral: "neutral", bad: "hurts" } as const;

export default function SiteScreen({
  profile,
  address,
  notes,
}: {
  profile: BusinessProfile | null;
  address: string;
  notes: string[];
}) {
  const a = encodeURIComponent(address);
  const type = profile ? `&type=${profile.businessType}` : "";
  const has = !!address;

  // All six calls fire in parallel; each section renders as soon as its data arrives.
  const site = useApi<Site>(has ? `/api/site?address=${a}${type}` : null);
  const history = useApi<SiteHistory>(has ? `/api/site/history?address=${a}` : null);
  const area = useApi<AreaContext>(has ? `/api/site/area?address=${a}` : null);
  const competition = useApi<SiteCompetition>(has ? `/api/site/competition?address=${a}${type}` : null);
  const closures = useApi<SiteClosures>(has ? `/api/site/closures?address=${a}` : null);
  const fit = useApi<FitScore>(has && profile ? "/api/site/fit" : null, profile ? { profile, address } : undefined);

  if (!has) {
    return (
      <div className="app">
        <AppHeader current={3} profile={profile} />
        <section className="band">
          <div className="wrap stack">
            <h1>Which address?</h1>
            <p>
              Pick an area on the <Link href={appHref("/areas", profile, null, notes)}>map</Link>, or{" "}
              <Link href={appHref("/", profile)}>enter an address</Link>.
            </p>
          </div>
        </section>
      </div>
    );
  }

  const label = profile ? profile.businessLabel || BUSINESS_TYPES[profile.businessType].toLowerCase() : null;

  return (
    <div className="app">
      <AppHeader current={3} profile={profile} address={address} notes={notes} />

      {profile && (
        <div className="back-bar">
          <Link href={appHref("/site", profile, null, notes)}>‹ Top 5 sites</Link>
        </div>
      )}
      <section className="band mint">
        <div className="wrap stack" style={{ gap: 28 }}>
          <div className="row between" style={{ alignItems: "flex-end", gap: 24 }}>
            <div className="stack" style={{ gap: 8, flex: "1 1 480px" }}>
              <div style={{ fontWeight: 600 }}>{label ? `Site report for a ${label}` : "Site report"}</div>
              <h1 className="site-title">{site.status === "ok" ? titleCase(site.data.address) : address}</h1>
              <ZoningLine state={site} retry={site.retry} />
            </div>
            <FitHeadline state={fit} hasProfile={!!profile} />
          </div>

          <div className="card">
            <Section
              title="Who was here before"
              state={history}
              retry={history.retry}
              aside={<span className="small muted">Texas sales tax permits, TABC licenses, inspections, permits</span>}
            >
              {(h) => <HistoryTimeline history={h} closures={closures} />}
            </Section>
          </div>
        </div>
      </section>

      <section className="band">
        <div className="wrap grid-auto">
          <Section<FitScore | null>
            title="Fit breakdown"
            state={profile ? fit : okState(null)}
            retry={fit.retry}
            className="ruled"
          >
            {(f) =>
              f ? (
                <FitBreakdown fit={f} />
              ) : (
                <Note>
                  Describe your business to get a fit score for this address.{" "}
                  <Link href={appHref("/", null)}>Describe it</Link>.
                </Note>
              )
            }
          </Section>
          <Section
            title="Why places closed"
            state={closures}
            retry={closures.retry}
            className="ruled"
            loadingText="Reading local news for closure reasons. This can take up to 25 seconds the first time."
          >
            {(c) => <ClosuresPanel closures={c} />}
          </Section>
        </div>
      </section>

      <section className="band" style={{ paddingTop: 0 }}>
        <div className="wrap grid-auto">
          <Section title="Competition" state={competition} retry={competition.retry} className="ruled">
            {(c) => <CompetitionPanel data={c} />}
          </Section>
          <Section title="The area" state={area} retry={area.retry} className="ruled">
            {(d) => <AreaPanel data={d} />}
          </Section>
        </div>
      </section>

      <section className="band" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <Section title="Building and records" state={history} retry={history.retry} className="ruled">
            {(h) => <RecordsPanel history={h} />}
          </Section>
        </div>
      </section>

      <section className="band dark">
        <div className="wrap row between">
          <p className="small" style={{ margin: 0, color: "#ccc" }}>
            Every number links to its source. Foot traffic is always an estimate.
          </p>
          {profile ? (
            <Link href={appHref("/plan", profile, address, notes)} className="btn mint">
              Build my plan ›
            </Link>
          ) : (
            <Link href={appHref("/", null)} className="btn mint">
              Describe your business to build a plan ›
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}

const okState = <T,>(data: T): ApiState<T> => ({ status: "ok", data });

function titleCase(s: string) {
  return s
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase())
    .replace(/\b(Tx)\b/, "TX");
}

// ─── Header pieces ──────────────────────────────────────────────────────────

function ZoningLine({ state, retry }: { state: ApiState<Site>; retry: () => void }) {
  if (state.status === "loading") return <span className="muted">Looking up zoning…</span>;
  if (state.status === "error")
    return (
      <span>
        <span aria-hidden="true">⚠ </span>Zoning unavailable: {state.error}{" "}
        <button type="button" className="btn btn-small secondary" onClick={retry}>
          Retry
        </button>
      </span>
    );
  const z = state.data.zoning;
  if (!z.value) return <Note>Zoning: {z.note ?? "not available"}</Note>;
  const allow = z.value.allowsUse;
  const icon = allow === "yes" ? "✓" : allow === "conditional" ? "◐" : allow === "no" ? "✕" : "?";
  const text =
    allow === "yes"
      ? "Your business is allowed here."
      : allow === "conditional"
        ? "Allowed with conditions."
        : allow === "no"
          ? "Your business is not allowed under this zoning."
          : "Check whether your business is allowed.";
  return (
    <div className="row" style={{ gap: 8 }}>
      <span aria-hidden="true" style={{ fontWeight: 700 }}>
        {icon}
      </span>
      <span>
        Zoning <strong>{z.value.baseZone}</strong> ({z.value.baseZoneLabel}). {text}
        {z.value.note && <span className="muted"> {z.value.note}</span>}
        {z.note && <span className="muted"> {z.note}</span>}
      </span>
      <SourceBadge sources={z.sources} />
    </div>
  );
}

function FitHeadline({ state, hasProfile }: { state: ApiState<FitScore>; hasProfile: boolean }) {
  if (!hasProfile) return null;
  return (
    <div className="stack" style={{ alignItems: "flex-end", gap: 0 }}>
      <div style={{ fontWeight: 600 }}>Fit score</div>
      {state.status === "ok" ? (
        <div className="score-big" aria-label={`Fit score ${state.data.total} out of 100`}>
          {state.data.total}
          <small>/100</small>
        </div>
      ) : (
        <div className="score-big muted" aria-label="Fit score loading">
          {state.status === "error" ? "—" : "…"}
        </div>
      )}
    </div>
  );
}

// ─── History timeline ───────────────────────────────────────────────────────

const norm = (s: string) => s.trim().toUpperCase();

function HistoryTimeline({ history, closures }: { history: SiteHistory; closures: ApiState<SiteClosures> }) {
  const ts = history.tenancies;
  if (ts.length === 0) return <Note>No past businesses found at this address in state or city records.</Note>;

  const nowYear = new Date().getFullYear();
  const startYear = Math.min(...ts.map((t) => (t.start ? Number(t.start.slice(0, 4)) : nowYear)), nowYear - 10);
  const from = Math.floor(startYear / 2) * 2;
  const to = nowYear + 1;
  const span = to - from;
  const pos = (iso: string | null, fallback: number) => {
    const y = iso ? Number(iso.slice(0, 4)) + (Number(iso.slice(5, 7)) - 1) / 12 : fallback;
    return ((y - from) / span) * 100;
  };
  const ticks = Array.from({ length: 5 }, (_, i) => Math.round(from + (span * i) / 4));
  const reasonsFor = (t: Tenancy): ClosureReason[] | null =>
    closures.status === "ok"
      ? (closures.data.byBusiness.find((b) => norm(b.businessName) === norm(t.name))?.reasons ?? [])
      : null;

  return (
    <div className="stack">
      {/* Visual timeline (hidden from screen readers; the list below carries the same facts). */}
      <div aria-hidden="true" className="stack" style={{ gap: 8 }}>
        <div className="timeline-axis">
          {ticks.map((y) => (
            <span key={y}>{y}</span>
          ))}
        </div>
        {ts.map((t) => {
          const left = pos(t.start, from);
          const right = pos(t.end, nowYear + 0.95);
          return (
            <div key={t.id} className="timeline-row">
              <div
                className={`tenancy ${t.end ? "closed" : "open"}`}
                style={{ left: `${left}%`, width: `${Math.max(1.5, right - left)}%` }}
              >
                <strong>{t.name}</strong>
                <span>
                  {year(t.start)}–{year(t.end)}
                  {t.alcoholRevenue ? ` · ${usdShort(t.alcoholRevenue.totalUSD)} in alcohol sales` : ""}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <ul className="tenancy-list">
        {ts.map((t) => {
          const reasons = t.end ? reasonsFor(t) : [];
          return (
            <li key={t.id} className="tenancy-item">
              <strong>{t.name}</strong>
              <span>
                {t.start ? year(t.start) : "Unknown start"} to {t.end ? year(t.end) : "now"}
                {t.end ? " · closed" : " · open"}
              </span>
              {t.alcoholRevenue && (
                <span className="muted small">
                  {usdShort(t.alcoholRevenue.totalUSD)} alcohol sales over {t.alcoholRevenue.months} months
                </span>
              )}
              {t.end && reasons === null && closures.status === "error" && (
                <span className="muted small">Couldn&apos;t check why it closed. See the closures section below.</span>
              )}
              {t.end && reasons === null && closures.status !== "error" && (
                <span className="muted small">Looking for why it closed…</span>
              )}
              {reasons?.map((r, i) => <ReasonChip key={i} reason={r} />)}
              {t.end && reasons && reasons.length === 0 && <span className="muted small">No closure reason found</span>}
              <SourceBadge sources={t.sources} />
            </li>
          );
        })}
      </ul>
      <p className="small muted" style={{ margin: 0 }}>
        {history.turnoverCount} {history.turnoverCount === 1 ? "business has" : "businesses have"} closed here
        {history.avgTenureYears !== null ? `, staying ${history.avgTenureYears.toFixed(1)} years on average` : ""}.
      </p>
    </div>
  );
}

function ReasonChip({ reason }: { reason: ClosureReason }) {
  return (
    <button type="button" className="reason-chip" aria-label={`Closure reason: ${REASONS[reason.category]}. ${reason.evidence}`}>
      <span aria-hidden="true">💬</span> {REASONS[reason.category]}
      <span className="reason-pop" role="tooltip">
        {reason.evidence}
        <br />
        <span style={{ color: "#bbb" }}>
          {whoSaid(reason.whoSaid)} · {reason.confidence} · {reason.source.label}
        </span>
      </span>
    </button>
  );
}

const whoSaid = (w: ClosureReason["whoSaid"]) =>
  ({ owner: "The owner", news: "News report", customers: "Customers", city_data: "City data" })[w];

// ─── Fit ────────────────────────────────────────────────────────────────────

function FitBreakdown({ fit }: { fit: FitScore }) {
  return (
    <div className="stack">
      {fit.summary && <p style={{ margin: 0, fontSize: 18 }}>{fit.summary}</p>}
      {fit.redFlags.length > 0 && (
        <div className="warn-box" role="note">
          <strong>
            <span aria-hidden="true">⚠ </span>Red flags
          </strong>
          <ul>
            {fit.redFlags.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="stack" style={{ gap: 12 }}>
        {[...fit.factors]
          .sort((a, b) => b.weight - a.weight)
          .map((f) => (
            <div key={f.factor} className="bar-row">
              <span>
                {f.label} <span className="muted tiny">({Math.round(f.weight * 100)}%)</span>
              </span>
              <div className="bar-track" aria-hidden="true">
                <div className="bar-fill" style={{ width: `${f.score}%` }} />
              </div>
              <span>
                <strong>{f.score}</strong>{" "}
                <span className="dir" aria-label={DIR_LABEL[f.direction]}>
                  {DIR[f.direction]}
                </span>
              </span>
              <span className="bar-raw">
                {f.rawValue}
                <SourceBadge sources={f.sources} />
              </span>
            </div>
          ))}
      </div>
      <p className="tiny muted" style={{ margin: 0 }}>
        Percentages are each factor&apos;s weight for your business type. ▲ helps, ● neutral, ▼ hurts.
      </p>
    </div>
  );
}

// ─── Closures ───────────────────────────────────────────────────────────────

function ClosuresPanel({ closures }: { closures: SiteClosures }) {
  const quoted = closures.byBusiness.flatMap((b) => b.reasons.map((r) => ({ name: b.businessName, r })));
  const best = quoted.find((q) => q.r.confidence === "stated") ?? quoted[0];
  const max = Math.max(1, ...closures.areaPattern.map((p) => p.count));
  return (
    <div className="stack">
      {best ? (
        <div className="stack" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 8 }}>
            <strong>{best.name}</strong>
            <span className="reason-chip" style={{ cursor: "default" }}>
              {REASONS[best.r.category]}
            </span>
          </div>
          <blockquote className="quote">{best.r.evidence}</blockquote>
          <div className="small muted">
            {whoSaid(best.r.whoSaid)} · Confidence: {best.r.confidence}
            <SourceBadge sources={best.r.source} />
          </div>
        </div>
      ) : (
        <Note>No news article or record explains why businesses here closed.</Note>
      )}

      <h3>Why places close within ½ mile</h3>
      {closures.areaPattern.length === 0 ? (
        <Note>No nearby closures with a known reason.</Note>
      ) : (
        <>
          <div className="stack" style={{ gap: 8 }}>
            {closures.areaPattern.map((p) => (
              <div key={p.category} className="bar-row" style={{ gridTemplateColumns: "minmax(120px, 160px) 1fr 32px" }}>
                <span>{REASONS[p.category]}</span>
                <div className="bar-track" aria-hidden="true">
                  <div className="bar-fill" style={{ width: `${(p.count / max) * 100}%` }} />
                </div>
                <strong style={{ textAlign: "right" }}>{p.count}</strong>
              </div>
            ))}
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            From {closures.closuresConsidered} closures nearby, using sales tax records and local news.
          </p>
        </>
      )}
    </div>
  );
}

// ─── Competition ────────────────────────────────────────────────────────────

function CompetitionPanel({ data }: { data: SiteCompetition }) {
  const [sort, setSort] = useState<"distance" | "rating">("distance");
  const rows = [...data.competitors].sort((a, b) =>
    sort === "distance" ? a.distanceM - b.distanceM : (b.rating ?? -1) - (a.rating ?? -1),
  );
  return (
    <div className="stack">
      <p style={{ margin: 0 }}>
        <strong>{data.counts.quarterMile}</strong> within ¼ mile · <strong>{data.counts.halfMile}</strong> within ½
        mile · <strong>{data.counts.mile}</strong> within 1 mile
      </p>
      {data.gaps.map((g) => (
        <div key={g} className="gap-callout">
          <span aria-hidden="true">★ </span>
          {g}
        </div>
      ))}
      {rows.length === 0 ? (
        <Note>No similar businesses found within a mile.</Note>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Nearby competitors</caption>
            <thead>
              <tr>
                <th>Name</th>
                <th aria-sort={sort === "distance" ? "ascending" : "none"}>
                  <button type="button" onClick={() => setSort("distance")}>
                    Distance
                  </button>
                </th>
                <th aria-sort={sort === "rating" ? "descending" : "none"}>
                  <button type="button" onClick={() => setSort("rating")}>
                    Rating
                  </button>
                </th>
                <th>Price</th>
                <th>Open late</th>
                <th>Alcohol / mo</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <CompetitorRow key={c.id} c={c} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function CompetitorRow({ c }: { c: Competitor }) {
  const theme = c.reviewThemes[0];
  return (
    <tr>
      <td>
        {c.name}
        {c.status === "closed_permanently" && <span className="tag" style={{ marginLeft: 6 }}>Closed</span>}
        <SourceBadge sources={c.source} />
        {theme && (
          <div className="tiny muted">
            Reviews mention {theme.theme} ({theme.mentions}){theme.quote ? `: “${theme.quote}”` : ""}
          </div>
        )}
      </td>
      <td>{miles(c.distanceM)}</td>
      <td>{c.rating !== null ? `★ ${c.rating.toFixed(1)}${c.reviewCount ? ` (${c.reviewCount.toLocaleString("en-US")})` : ""}` : "No rating"}</td>
      <td>{priceLabel(c.priceLevel)}</td>
      <td>{c.openLate === null ? "Unknown" : c.openLate ? "Yes" : "No"}</td>
      <td>{c.alcoholRevenueMonthlyUSD !== null ? usdShort(c.alcoholRevenueMonthlyUSD) : "—"}</td>
    </tr>
  );
}

// ─── Area ───────────────────────────────────────────────────────────────────

/** Renders a Sourced value, or its note when it's missing. */
function Fact<T>({ label, s, render }: { label: string; s: Sourced<T>; render: (v: T) => React.ReactNode }) {
  return (
    <div className="stack" style={{ gap: 4 }}>
      <h3>{label}</h3>
      {s.value === null || s.status === "unavailable" ? (
        <Note>{s.note ?? "Not available."}</Note>
      ) : (
        <>
          <div>
            {render(s.value)}
            <SourceBadge sources={s.sources} />
          </div>
          {s.status === "partial" && s.note && <Note>{s.note}</Note>}
        </>
      )}
    </div>
  );
}

function AreaPanel({ data }: { data: AreaContext }) {
  return (
    <div className="stack" style={{ gap: 20 }}>
      <Fact
        label="Foot traffic"
        s={data.footTraffic}
        render={(f) => (
          <>
            <span className="tag estimate">Estimate</span> <strong style={{ textTransform: "capitalize" }}>{f.level}</strong>
            <div className="small muted">Based on {f.basis}</div>
            {f.nearestCounter && (
              <div className="small">
                Nearest counter: {f.nearestCounter.name}, {miles(f.nearestCounter.distanceM)} away,{" "}
                {f.nearestCounter.dailyAvg.toLocaleString("en-US")} a day
              </div>
            )}
          </>
        )}
      />
      <Fact
        label="Crime compared with the city"
        s={data.crime}
        render={(c) => (
          <div className="stack" style={{ gap: 8 }}>
            {c.per1k ? (
              (["persons", "property", "society"] as const).map((k) => {
                const here = c.per1k![k];
                const city = c.cityPer1k[k];
                const max = Math.max(here, city, 0.1);
                return (
                  <div key={k} className="crime-row">
                    <span>{{ persons: "Against people", property: "Property", society: "Society" }[k]}</span>
                    <div className="crime-bars" aria-hidden="true">
                      <div className="crime-bar here" style={{ width: `${(here / max) * 100}%` }} />
                      <div className="crime-bar city" style={{ width: `${(city / max) * 100}%` }} />
                    </div>
                    <span />
                    <span className="tiny">
                      Here {here.toFixed(1)} vs. city {city.toFixed(1)} per 1,000 people
                    </span>
                  </div>
                );
              })
            ) : (
              <div className="small">
                Last 12 months: {c.last12mo.persons} against people, {c.last12mo.property} property, {c.last12mo.society}{" "}
                society
              </div>
            )}
            <div className="tiny muted">
              Solid bar: here. Striped bar: city average. Counted by {c.unit === "zip" ? "ZIP code" : "census block group"}{" "}
              {c.unitId}.
            </div>
            {c.monthly.length > 1 && <Sparkline points={c.monthly.map((m) => m.total)} label="Crimes per month, last 12 months" />}
          </div>
        )}
      />
      <Fact
        label="Top 311 complaints within 400 m (12 months)"
        s={data.complaints311}
        render={(list) =>
          list.length === 0 ? (
            "None"
          ) : (
            <ol style={{ margin: 0, paddingLeft: 20 }}>
              {list.slice(0, 5).map((x) => (
                <li key={x.type}>
                  {x.type}: <strong>{x.count}</strong>
                </li>
              ))}
            </ol>
          )
        }
      />
      <Fact
        label="Parking"
        s={data.parking}
        render={(p) => (
          <>
            {p.zones.length === 0
              ? "No metered or time-limited zones nearby."
              : p.zones.map((z, i) => (
                  <div key={i}>
                    {z.type}
                    {z.timeLimit ? `, ${z.timeLimit}` : ""}
                    {z.hours ? ` (${z.hours})` : ""}
                  </div>
                ))}
            <div className="small">
              {p.paystations} paystations nearby{p.residentialPermitZone ? " · residential permit zone" : ""}
            </div>
          </>
        )}
      />
      <Fact
        label="Road work"
        s={data.roadWork}
        render={(list) =>
          list.length === 0
            ? "No current or planned road work nearby."
            : list.map((r) => (
                <div key={r.name}>
                  {r.name} ({r.impact.replace(/-/g, " ")}), {r.start} to {r.end}
                </div>
              ))
        }
      />
      <div className="fact-grid" style={{ gap: 16 }}>
        <Fact label="Residents (tract)" s={data.demographics} render={(d) => d.population.toLocaleString("en-US")} />
        <Fact label="Median income" s={data.demographics} render={(d) => `$${d.medianIncomeUSD.toLocaleString("en-US")}`} />
        <Fact label="Daytime workers" s={data.daytimeWorkers} render={(n) => n.toLocaleString("en-US")} />
        <Fact label="Transit stops (400 m)" s={data.transitStops} render={(n) => String(n)} />
        <Fact label="Rent" s={data.rent} render={(r) => `$${r.avgPerSqftUSD.toFixed(2)}/sq ft a year`} />
      </div>
      <Fact
        label="Code violations within 400 m"
        s={data.codeViolations}
        render={(list) => (list.length === 0 ? "None" : list.map((x) => `${x.type} (${x.count})`).join(" · "))}
      />
    </div>
  );
}

function Sparkline({ points, label }: { points: number[]; label: string }) {
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const w = 200;
  const h = 40;
  const d = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${((i / (points.length - 1)) * w).toFixed(1)},${(h - ((p - min) / (max - min || 1)) * h).toFixed(1)}`)
    .join(" ");
  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${w} ${h}`} className="sparkline" preserveAspectRatio="none" role="img" aria-label={`${label}: ${points.join(", ")}`}>
        <path d={d} fill="none" stroke="#111" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="tiny muted">{label}</figcaption>
    </figure>
  );
}

// ─── Records ────────────────────────────────────────────────────────────────

function RecordsPanel({ history }: { history: SiteHistory }) {
  return (
    <div className="grid-auto" style={{ gap: 24 }}>
      <div className="stack" style={{ gap: 6 }}>
        <h3>Changes of use</h3>
        {history.useChanges.length === 0 ? (
          <Note>No change-of-use permits on record.</Note>
        ) : (
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {history.useChanges.map((u) => (
              <li key={u.date + u.description}>
                {u.date}: {u.description}
                <SourceBadge sources={u.source} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="stack" style={{ gap: 6 }}>
        <h3>Health inspections</h3>
        {history.inspections.length === 0 ? (
          <Note>No food inspections on record (Austin&apos;s data starts December 2023).</Note>
        ) : (
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {history.inspections.slice(0, 6).map((i) => (
              <li key={i.date + i.businessName}>
                {i.date}: {i.businessName}, score <strong>{i.score}</strong>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Fact
        label="Owner"
        s={history.owner}
        render={(o) => (
          <>
            {o.name}
            {o.lastTransfer ? `, last sold ${o.lastTransfer}` : ""}
          </>
        )}
      />
      <Fact label="Sale price" s={history.salePrice} render={(n) => usdShort(n)} />
    </div>
  );
}

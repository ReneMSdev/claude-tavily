"use client";

import Link from "next/link";
import { useState } from "react";
import type { BusinessProfile, CostLine, Plan, PermitStep } from "../../../shared/types";
import AppHeader from "@/components/AppHeader";
import Section from "@/components/Section";
import SourceBadge from "@/components/SourceBadge";
import { useApi } from "@/lib/api";
import { BUSINESS_TYPES, numRange, usdRange } from "@/lib/format";
import { appHref } from "@/lib/profile-url";

const AGENCY = { city: "City", county: "County", state: "State", federal: "Federal" } as const;
const AGENCY_ICON = { city: "🏛", county: "⚖", state: "★", federal: "🦅" } as const;

export default function PlanScreen({
  profile,
  address,
  notes,
}: {
  profile: BusinessProfile | null;
  address: string | null;
  notes: string[];
}) {
  const plan = useApi<Plan>(profile ? "/api/plan" : null, profile ? { profile, ...(address ? { address } : {}) } : undefined);
  const [checklist, setChecklist] = useState(false);

  if (!profile) {
    return (
      <div className="app">
        <AppHeader current={4} profile={null} address={address} />
        <section className="band">
          <div className="wrap stack">
            <h1>First, describe your business</h1>
            <p>
              The plan depends on what you&apos;re opening. <Link href="/">Describe it</Link>.
            </p>
          </div>
        </section>
      </div>
    );
  }

  const label = profile.businessLabel || BUSINESS_TYPES[profile.businessType].toLowerCase();

  return (
    <div className="app">
      <AppHeader current={4} profile={profile} address={address} notes={notes} />

      <section className="band mint">
        <div className="wrap stack" style={{ gap: 24 }}>
          <div className="stack" style={{ gap: 6 }}>
            <div style={{ fontWeight: 600 }}>Opening plan</div>
            <h1 style={{ fontSize: "clamp(32px, 5vw, 48px)" }}>
              A {label}
              {address ? ` at ${address}` : " in Austin"}
            </h1>
            {!address && <p className="small" style={{ margin: 0 }}>General plan for this business type. Add an address for site-specific checks.</p>}
          </div>
          <div className="card">
            <Section
              title="Permit roadmap"
              state={plan}
              retry={plan.retry}
              loadingText="Reading city, county and state permit pages…"
              aside={
                plan.status === "ok" && (
                  <button type="button" className="btn btn-small secondary no-print" aria-pressed={checklist} onClick={() => setChecklist((c) => !c)}>
                    {checklist ? "Roadmap view" : "Checklist view"}
                  </button>
                )
              }
            >
              {(p) =>
                checklist ? (
                  <Checklist permits={p.permits} />
                ) : (
                  <Roadmap permits={p.permits} critical={new Set(p.timeline.criticalPath)} />
                )
              }
            </Section>
          </div>
        </div>
      </section>

      {plan.status === "ok" && (
        <>
          <section className="band">
            <div className="wrap grid-auto">
              <div className="section ruled">
                <div className="section-head">
                  <h2>Startup costs</h2>
                  <span className="display" style={{ fontSize: 30 }}>
                    {usdRange(plan.data.costs.startupTotal)}
                  </span>
                </div>
                <CostTable lines={plan.data.costs.startup} />
                <div className="section-head" style={{ marginTop: 12 }}>
                  <h2 style={{ fontSize: 20 }}>Monthly running costs</h2>
                  <span className="display" style={{ fontSize: 24 }}>
                    {usdRange(plan.data.costs.monthlyTotal)}
                  </span>
                </div>
                <CostTable lines={plan.data.costs.monthly} />
              </div>
              <div className="section ruled">
                <div className="section-head">
                  <h2>Timeline</h2>
                  <span className="display" style={{ fontSize: 30 }}>
                    {numRange(plan.data.timeline.totalWeeks)} weeks
                  </span>
                </div>
                <Timeline plan={plan.data} />
              </div>
            </div>
          </section>

          {plan.data.tips.length > 0 && (
            <section className="band dark">
              <div className="wrap stack">
                <h2 style={{ color: "var(--mint)" }}>How to win</h2>
                <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0, gap: 16 }}>
                  {plan.data.tips.map((t) => (
                    <li key={t.title} className="stack" style={{ gap: 4 }}>
                      <strong style={{ fontSize: 18 }}>
                        <span aria-hidden="true">★ </span>
                        {t.title}
                      </strong>
                      <span>{t.detail}</span>
                      <span className="small" style={{ color: "#ccc" }}>
                        Evidence: {t.evidence}
                        {t.source && <SourceBadge sources={t.source} />}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}
        </>
      )}

      <section className="band" style={{ paddingTop: 24 }}>
        <div className="wrap stack small" style={{ gap: 6 }}>
          <strong>
            {plan.status === "ok" ? plan.data.disclaimer : "Check fees and requirements with the city before you apply."}
          </strong>
          {address && (
            <Link href={appHref("/site", profile, address, notes)} className="no-print">
              ‹ Back to the site report
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}

function PermitCard({ s, critical }: { s: PermitStep; critical: boolean }) {
  return (
    <details className={`permit ${critical ? "critical" : ""}`}>
      <summary>
        <span className={`agency ${s.agency}`}>
          <span aria-hidden="true">{AGENCY_ICON[s.agency]} </span>
          {AGENCY[s.agency]}
        </span>
        <strong style={{ fontSize: 15 }}>{s.title}</strong>
        {s.appliesBecause && <span className="because">Because: {s.appliesBecause}</span>}
        <span className="tiny muted">
          {s.feeUSD ? usdRange(s.feeUSD) : "Fee unknown"} · {s.weeks ? `${numRange(s.weeks)} wk` : "Time unknown"}
          {!s.required && " · optional"}
          {critical && " · critical path"}
        </span>
      </summary>
      <div className="permit-body">
        <span className="tiny muted">{s.agencyName}</span>
        <p style={{ margin: 0 }}>{s.plainLanguage}</p>
        {s.documents.length > 0 && (
          <>
            <strong className="tiny">Documents</strong>
            <ul>
              {s.documents.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          </>
        )}
        <SourceBadge sources={s.source} />
      </div>
    </details>
  );
}

function Roadmap({ permits, critical }: { permits: PermitStep[]; critical: Set<string> }) {
  const phases = [1, 2, 3, 4] as const;
  const names = { 1: "Register the business", 2: "Space and licenses", 3: "Health and operations", 4: "Final inspections" };
  return (
    <div className="stack">
      <div className="phases">
        {phases.map((ph) => (
          <div key={ph} className="phase">
            <div className="small" style={{ fontWeight: 600, color: "var(--muted)" }}>
              Phase {ph}: {names[ph]}
            </div>
            {permits
              .filter((s) => s.phase === ph)
              .map((s) => (
                <PermitCard key={s.id} s={s} critical={critical.has(s.id)} />
              ))}
          </div>
        ))}
      </div>
      <p className="tiny muted" style={{ margin: 0 }}>
        Open a card for what it means, the documents you need and the source. Cards outlined in coral are on the critical
        path.
      </p>
    </div>
  );
}

function Checklist({ permits }: { permits: PermitStep[] }) {
  const sorted = [...permits].sort((a, b) => a.phase - b.phase);
  return (
    <ol className="checklist">
      {sorted.map((s) => (
        <li key={s.id}>
          <label className="row" style={{ gap: 8, alignItems: "flex-start" }}>
            <input type="checkbox" style={{ width: 18, height: 18, marginTop: 3 }} />
            <span>
              <strong>{s.title}</strong> ({AGENCY[s.agency]}: {s.agencyName}) · {s.feeUSD ? usdRange(s.feeUSD) : "fee unknown"} ·{" "}
              {s.weeks ? `${numRange(s.weeks)} weeks` : "time unknown"}
              {s.appliesBecause && ` · because: ${s.appliesBecause}`}
              <br />
              <span className="small">{s.plainLanguage}</span>
              <SourceBadge sources={s.source} />
            </span>
          </label>
        </li>
      ))}
    </ol>
  );
}

function CostTable({ lines }: { lines: CostLine[] }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Line</th>
            <th>Range</th>
            <th>Basis</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((c) => (
            <tr key={c.label}>
              <td>{c.label}</td>
              <td style={{ whiteSpace: "nowrap", fontWeight: 600 }}>{usdRange(c.amountUSD)}</td>
              <td>
                <span className={`tag ${c.kind === "estimate" ? "estimate" : ""}`}>{c.kind === "estimate" ? "Estimate" : "Data"}</span>{" "}
                {c.basis}
                {c.source && <SourceBadge sources={c.source} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One bar per phase, laid out by permit weeks; critical-path phases in coral. */
function Timeline({ plan }: { plan: Plan }) {
  const critical = new Set(plan.timeline.criticalPath);
  const total = Math.max(1, plan.timeline.totalWeeks.max);
  let cursor = 0;
  const rows = ([1, 2, 3, 4] as const)
    .map((ph) => {
      const steps = plan.permits.filter((s) => s.phase === ph);
      if (steps.length === 0) return null;
      const weeks = Math.max(...steps.map((s) => s.weeks?.max ?? 0), 1);
      const row = {
        ph,
        start: cursor,
        weeks,
        critical: steps.some((s) => critical.has(s.id)),
        names: steps.filter((s) => critical.has(s.id)).map((s) => s.title),
      };
      cursor += weeks;
      return row;
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);
  const scale = Math.max(total, cursor);
  return (
    <div className="stack" style={{ gap: 10 }}>
      {rows.map((r) => (
        <div key={r.ph} className="tl-row">
          <span>
            Phase {r.ph}
            {r.critical && <span className="tiny"> (critical)</span>}
          </span>
          <div className="tl-track" aria-hidden="true">
            <div
              className={`tl-fill ${r.critical ? "critical-fill" : ""}`}
              style={{ left: `${(r.start / scale) * 100}%`, width: `${(r.weeks / scale) * 100}%` }}
            />
          </div>
          <span className="sr-only">
            Weeks {r.start} to {r.start + r.weeks}
          </span>
        </div>
      ))}
      <div className="tl-row tiny muted">
        <span />
        <span className="row between">
          <span>Week 0</span>
          <span>Week {scale}</span>
        </span>
      </div>
      <p className="small" style={{ margin: 0 }}>
        <span className="swatch" style={{ background: "var(--coral)", borderColor: "#111", width: 12, height: 12, verticalAlign: -1 }} />{" "}
        Critical path:{" "}
        {plan.timeline.criticalPath.map((id) => plan.permits.find((p) => p.id === id)?.title ?? id).join(" → ") || "none"}
      </p>
    </div>
  );
}

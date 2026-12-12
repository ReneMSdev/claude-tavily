"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useState } from "react";
import type { AreasResponse, BusinessProfile, FactorScore } from "../../../shared/types";
import AppHeader from "@/components/AppHeader";
import Section, { Note } from "@/components/Section";
import SourceBadge from "@/components/SourceBadge";
import { useApi } from "@/lib/api";
import { BUSINESS_TYPES } from "@/lib/format";
import { appHref } from "@/lib/profile-url";

const SHADES = ["#effcf3", "#d2f7e0", "#7fd6a8", "#2f8f66", "#0f4a35"];

const AreasMap = dynamic(() => import("@/components/AreasMap"), {
  ssr: false,
  loading: () => <div className="map-box" aria-hidden="true" />,
});

const DIR = { good: "▲", neutral: "●", bad: "▼" } as const;

/** The 3 factors that matter most for this area: biggest weighted impact. */
function topFactors(factors: FactorScore[]): FactorScore[] {
  return [...factors].sort((a, b) => b.weight * Math.abs(b.score - 50) - a.weight * Math.abs(a.score - 50)).slice(0, 3);
}

export default function AreasScreen({ profile }: { profile: BusinessProfile | null }) {
  const state = useApi<AreasResponse>(profile ? "/api/areas" : null, profile ? { profile, limit: 5 } : undefined);
  const [tractsMissing, setTractsMissing] = useState(false);
  const onTractsMissing = useCallback((m: boolean) => setTractsMissing(m), []);
  const [openSites, setOpenSites] = useState<string | null>(null);

  if (!profile) {
    return (
      <div className="app">
        <AppHeader current={2} profile={null} />
        <section className="band">
          <div className="wrap stack">
            <h1>First, describe your business</h1>
            <p>
              We need to know what you&apos;re opening before we can rank areas. <Link href="/">Describe it</Link>.
            </p>
          </div>
        </section>
      </div>
    );
  }

  const label = profile.businessLabel || BUSINESS_TYPES[profile.businessType].toLowerCase();

  return (
    <div className="app">
      <AppHeader current={2} profile={profile} />
      <section className="band">
        <div className="wrap">
          <h1 style={{ fontSize: "clamp(28px, 4vw, 40px)" }}>Where in Austin should your {label} go?</h1>
        </div>
      </section>
      <section className="band mint">
        <div className="wrap">
          <Section title="Best areas" state={state} retry={state.retry} loadingText="Scoring every Austin area…">
            {(data) => (
              <div className="areas-layout">
                <figure className="map-col" style={{ margin: 0 }}>
                  <div
                    className="map-box"
                    role="img"
                    aria-label={`Map of Austin with the top ${data.top.length} areas numbered. The ranked list gives the same results as text.`}
                  >
                    <AreasMap top={data.top} scores={data.scores} onTractsMissing={onTractsMissing} />
                  </div>
                  <figcaption className="legend">
                    Fit: low
                    {SHADES.map((s, i) => (
                      <span key={s} className="swatch" style={{ background: s }} title={`${i * 20}–${i * 20 + 19}`} />
                    ))}
                    high
                  </figcaption>
                  {tractsMissing && (
                    <Note>
                      Area shapes aren&apos;t loaded yet, so the map shows circles at each top area&apos;s center.
                      Shading by census tract appears once <code>austin-tracts.geojson</code> is added.
                    </Note>
                  )}
                </figure>

                <div className="list-col">
                  <ol className="area-list" aria-label="Ranked areas">
                    {data.top.map((t) => (
                      <li key={t.area.areaId} className="area-card">
                        <div className="area-card-top">
                          <span className="rank" aria-hidden="true">
                            {t.rank}
                          </span>
                          <strong>
                            <span className="sr-only">Rank {t.rank}: </span>
                            {t.area.name}
                          </strong>
                          <span className="area-score" aria-label={`Fit score ${t.fit.total} out of 100`}>
                            {t.fit.total}
                          </span>
                        </div>
                        <ul className="factor-list">
                          {topFactors(t.fit.factors).map((f) => (
                            <li key={f.factor}>
                              <span className="dir" aria-label={f.direction === "good" ? "Helps" : f.direction === "bad" ? "Hurts" : "Neutral"}>
                                {DIR[f.direction]}
                              </span>{" "}
                              {f.label}: {f.rawValue}
                              <SourceBadge sources={f.sources} />
                            </li>
                          ))}
                        </ul>
                        {t.fit.summary && <p style={{ margin: 0 }}>{t.fit.summary}</p>}
                        {t.fit.redFlags.length > 0 && (
                          <p className="small" style={{ margin: 0 }}>
                            <span aria-hidden="true">⚠ </span>
                            {t.fit.redFlags.join(" · ")}
                          </p>
                        )}
                        {t.candidateSites.length > 0 ? (
                          <div>
                            <button
                              type="button"
                              className="btn btn-small secondary"
                              aria-expanded={openSites === t.area.areaId}
                              onClick={() => setOpenSites((o) => (o === t.area.areaId ? null : t.area.areaId))}
                            >
                              View sites ({t.candidateSites.length}) ›
                            </button>
                            {openSites === t.area.areaId && (
                              <ul className="sites-list" style={{ marginTop: 8 }}>
                                {t.candidateSites.map((s) => (
                                  <li key={s.address}>
                                    <Link href={appHref("/site", profile, s.address)}>{s.address}</Link>{" "}
                                    <span className="muted">
                                      {s.reason === "recently_vacated"
                                        ? `Recently vacated${s.lastBusiness ? ` (was ${s.lastBusiness})` : ""}`
                                        : "For lease"}
                                    </span>
                                    <SourceBadge sources={s.source} />
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ) : (
                          <p className="small muted" style={{ margin: 0 }}>
                            No specific sites listed for this area yet.
                          </p>
                        )}
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            )}
          </Section>
        </div>
      </section>
      <section className="band" style={{ paddingTop: 20 }}>
        <div className="wrap stack small muted">
          <p style={{ margin: 0 }}>
            Scores are computed from public data; Claude only writes the one-line summaries. ▲ helps the score, ▼ hurts it.
          </p>
          {state.status === "ok" && (
            <p style={{ margin: 0 }}>
              City average: median income{" "}
              {state.data.cityAverage.medianIncomeUSD ? `$${state.data.cityAverage.medianIncomeUSD.toLocaleString("en-US")}` : "not available"},
              rent{" "}
              {state.data.cityAverage.avgRentPerSqftUSD
                ? `$${state.data.cityAverage.avgRentPerSqftUSD.toFixed(2)}/sq ft a year`
                : "not available"}
              .
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

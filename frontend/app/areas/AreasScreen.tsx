"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import type { AreaRecommendation, AreasResponse, BusinessProfile, Factor } from "../../../shared/types";
import AppHeader from "@/components/AppHeader";
import type { RankedArea } from "@/components/AreasMap";
import { Note } from "@/components/Section";
import SourceBadge from "@/components/SourceBadge";
import { useApi } from "@/lib/api";
import { BUSINESS_TYPES } from "@/lib/format";
import { LAYERS, SHADES, combinedScore, shares, viewValue, type LayerState } from "@/lib/layers";
import { appHref } from "@/lib/profile-url";

const AreasMap = dynamic(() => import("@/components/AreasMap"), {
  ssr: false,
  loading: () => <div className="map-loading" aria-hidden="true" />,
});

const TOP_N = 5;

export default function AreasScreen({ profile, notes }: { profile: BusinessProfile | null; notes: string[] }) {
  const state = useApi<AreasResponse>(profile ? "/api/areas" : null, profile ? { profile, limit: TOP_N } : undefined);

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

  return (
    <div className="app map-app">
      <AppHeader current={2} profile={profile} notes={notes} />
      {state.status === "ok" ? (
        <MapPage data={state.data} profile={profile} notes={notes} />
      ) : (
        <div className="map-page">
          <div className="map-status" role={state.status === "error" ? "alert" : "status"}>
            {state.status === "loading" ? (
              <p>Scoring every Austin area for your business…</p>
            ) : (
              <div className="error-box">
                <p>Couldn&apos;t load areas: {state.error}</p>
                <button type="button" className="btn btn-small" onClick={state.retry}>
                  Retry
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Default layer state: every factor on, at the weights the scoring uses for this business. */
function initialLayers(data: AreasResponse, layers: Factor[]): LayerState {
  const w = new Map<Factor, number>();
  for (const t of data.top) for (const f of t.fit.factors) if (!w.has(f.factor)) w.set(f.factor, f.weight);
  return {
    on: Object.fromEntries(layers.map((f) => [f, true])),
    weight: Object.fromEntries(layers.map((f) => [f, Math.round((w.get(f) ?? 1 / layers.length) * 100)])),
    view: "combined",
  };
}

function MapPage({ data, profile, notes }: { data: AreasResponse; profile: BusinessProfile; notes: string[] }) {
  // Layers = every factor any tract has a score for, ordered by default weight.
  const layers = useMemo(() => {
    const seen = new Set<Factor>();
    for (const s of data.scores) for (const f of Object.keys(s.factors ?? {}) as Factor[]) seen.add(f);
    for (const t of data.top) for (const f of t.fit.factors) seen.add(f.factor);
    const order = new Map(data.top[0]?.fit.factors.map((f, i) => [f.factor, i]) ?? []);
    return [...seen].sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99));
  }, [data]);

  const defaults = useMemo(() => initialLayers(data, layers), [data, layers]);
  const [st, setSt] = useState<LayerState>(defaults);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const hasFactors = data.scores.some((s) => s.factors);

  const ranked: RankedArea[] = useMemo(
    () =>
      data.scores
        .map((s) => ({ s, v: combinedScore(s, st) }))
        .filter((x): x is { s: (typeof data.scores)[number]; v: number } => x.v !== null)
        .sort((a, b) => b.v - a.v)
        .slice(0, TOP_N)
        .map((x, i) => ({ rank: i + 1, score: x.s, value: x.v })),
    [data.scores, st],
  );
  const recById = useMemo(() => new Map(data.top.map((t) => [t.area.areaId, t])), [data.top]);
  const pct = shares(st, layers);
  const changed = JSON.stringify(st) !== JSON.stringify(defaults);
  const onHover = useCallback((id: string | null) => setHoverId(id), []);
  const onSelect = useCallback((id: string | null) => setSelectedId(id), []);
  const selected = selectedId ? data.scores.find((s) => s.areaId === selectedId) : undefined;

  const label = profile.businessLabel || BUSINESS_TYPES[profile.businessType].toLowerCase();
  const viewLabel = st.view === "combined" ? "Combined fit" : LAYERS[st.view].label;

  return (
    <div className="map-page">
      {/* Layers panel */}
      <aside className={`layers-panel ${panelOpen ? "" : "closed"}`} aria-label="Map layers">
        <div className="row between" style={{ gap: 8 }}>
          <h2 style={{ fontSize: 20 }}>Layers</h2>
          <button
            type="button"
            className="btn btn-small secondary layers-toggle"
            aria-expanded={panelOpen}
            onClick={() => setPanelOpen((o) => !o)}
          >
            {panelOpen ? "Hide" : "Show layers"}
          </button>
        </div>
        {panelOpen && (
          <>
            <p className="tiny muted" style={{ margin: 0 }}>
              Pick what matters to you. The map and the ranking update as you go.
            </p>
            {!hasFactors && <Note>This data has no per-layer scores, so only the combined fit can be shown.</Note>}
            <ul className="layer-list">
              {layers.map((f) => {
                const on = !!st.on[f];
                const viewing = st.view === f;
                return (
                  <li key={f} className={`layer ${on ? "" : "off"}`}>
                    <div className="layer-top">
                      <input
                        type="checkbox"
                        id={`layer-${f}`}
                        checked={on}
                        onChange={() =>
                          setSt((s) => ({ ...s, on: { ...s.on, [f]: !on }, view: s.view === f && on ? "combined" : s.view }))
                        }
                      />
                      <label htmlFor={`layer-${f}`}>
                        {LAYERS[f].label}
                        <span>{LAYERS[f].hint}</span>
                      </label>
                      <button
                        type="button"
                        className={`view-btn ${viewing ? "on" : ""}`}
                        aria-pressed={viewing}
                        disabled={!hasFactors}
                        onClick={() => setSt((s) => ({ ...s, view: viewing ? "combined" : f, on: { ...s.on, [f]: true } }))}
                      >
                        {viewing ? "Viewing" : "View"}
                      </button>
                    </div>
                    <div className="layer-weight">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={st.weight[f] ?? 0}
                        disabled={!on}
                        aria-label={`${LAYERS[f].label} weight`}
                        onChange={(e) => setSt((s) => ({ ...s, weight: { ...s.weight, [f]: Number(e.target.value) } }))}
                      />
                      <strong>{pct[f] ?? 0}%</strong>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn btn-small secondary" disabled={!changed} onClick={() => setSt(defaults)}>
                Reset to recommended
              </button>
              <button
                type="button"
                className="btn btn-small secondary"
                onClick={() => setSt((s) => ({ ...s, on: Object.fromEntries(layers.map((f) => [f, false])), view: "combined" }))}
              >
                Clear all
              </button>
            </div>
            <p className="tiny muted" style={{ margin: 0 }}>
              The percentage is each layer&apos;s share of the combined score. The code does the scoring; Claude only
              explains it.
            </p>
          </>
        )}
      </aside>

      {/* Map */}
      <div className="map-main">
        <div
          className="map-canvas"
          role="region"
          aria-label={`Map of Austin shaded by ${viewLabel.toLowerCase()}. The ranked list gives the same results as text.`}
        >
          <AreasMap
            scores={data.scores}
            layerState={st}
            ranked={ranked}
            hoverId={hoverId}
            selectedId={selectedId}
            onHover={onHover}
            onSelect={onSelect}
          />
        </div>
        <div className="map-legend" aria-hidden="true">
          <strong>{viewLabel}</strong>
          <span className="legend">
            Worse
            {SHADES.map((s) => (
              <span key={s} className="swatch" style={{ background: s }} />
            ))}
            Better
          </span>
          <span className="legend">
            <span className="swatch nodata" /> No data
          </span>
          {st.view !== "combined" && (
            <button type="button" className="link-btn" onClick={() => setSt((s) => ({ ...s, view: "combined" }))}>
              Show combined fit
            </button>
          )}
        </div>
        {selected && (
          <AreaPopup
            score={selected}
            rec={recById.get(selected.areaId)}
            st={st}
            layers={layers}
            profile={profile}
            notes={notes}
            onClose={() => setSelectedId(null)}
          />
        )}
      </div>

      {/* Ranked list */}
      <section className="results-panel" aria-label="Best areas">
        <div className="stack" style={{ gap: 2 }}>
          <h1 style={{ fontSize: 22 }}>Best areas for your {label}</h1>
          <p className="small muted" style={{ margin: 0 }}>
            {ranked.length} of {data.scores.length} scored areas
            {changed ? " · re-ranked by your layers" : ""}
          </p>
        </div>
        {ranked.length === 0 ? (
          <Note>Turn on at least one layer to rank areas.</Note>
        ) : (
          <ol className="result-list">
            {ranked.map((r) => (
              <ResultCard
                key={r.score.areaId}
                r={r}
                rec={recById.get(r.score.areaId)}
                st={st}
                layers={layers}
                active={r.score.areaId === hoverId || r.score.areaId === selectedId}
                onHover={onHover}
                onSelect={onSelect}
                profile={profile}
                notes={notes}
              />
            ))}
          </ol>
        )}
        <p className="tiny muted" style={{ margin: 0 }}>
          City average: median income{" "}
          {data.cityAverage.medianIncomeUSD ? `$${data.cityAverage.medianIncomeUSD.toLocaleString("en-US")}` : "not available"}
          , rent{" "}
          {data.cityAverage.avgRentPerSqftUSD ? `$${data.cityAverage.avgRentPerSqftUSD.toFixed(2)}/sq ft a year` : "not available"}.
        </p>
      </section>
    </div>
  );
}

/** Top layers for one area, as small bars. */
function LayerBars({ s, st, layers, max = 4 }: { s: RankedArea["score"]; st: LayerState; layers: Factor[]; max?: number }) {
  const rows = layers.filter((f) => st.on[f] && s.factors?.[f] !== undefined).slice(0, max);
  if (rows.length === 0) return null;
  return (
    <div className="mini-bars">
      {rows.map((f) => (
        <div key={f} className="mini-bar">
          <span>{LAYERS[f].label}</span>
          <div className="bar-track" aria-hidden="true">
            <div className="bar-fill" style={{ width: `${s.factors![f]}%` }} />
          </div>
          <span>{s.factors![f]}</span>
        </div>
      ))}
    </div>
  );
}

function ResultCard({
  r,
  rec,
  st,
  layers,
  active,
  onHover,
  onSelect,
  profile,
  notes,
}: {
  r: RankedArea;
  rec: AreaRecommendation | undefined;
  st: LayerState;
  layers: Factor[];
  active: boolean;
  onHover: (id: string | null) => void;
  onSelect: (id: string | null) => void;
  profile: BusinessProfile;
  notes: string[];
}) {
  const id = r.score.areaId;
  const site = rec?.candidateSites[0];
  return (
    <li
      className={`result-card ${active ? "active" : ""}`}
      onMouseEnter={() => onHover(id)}
      onMouseLeave={() => onHover(null)}
    >
      <button type="button" className="result-head" onClick={() => onSelect(id)} onFocus={() => onHover(id)} onBlur={() => onHover(null)}>
        <span className="rank" aria-hidden="true">
          {r.rank}
        </span>
        <span className="result-name">
          <span className="sr-only">Rank {r.rank}: </span>
          {r.score.name ?? `Tract ${id}`}
        </span>
        <span className="area-score" aria-label={`score ${r.value} out of 100`}>
          {r.value}
        </span>
      </button>
      <LayerBars s={r.score} st={st} layers={layers} />
      {rec?.fit.summary && <p className="small" style={{ margin: 0 }}>{rec.fit.summary}</p>}
      {site ? (
        <Link className="small" href={appHref("/site", profile, site.address, notes)}>
          Check {site.address} ›
        </Link>
      ) : (
        <span className="tiny muted">No specific sites listed yet.</span>
      )}
    </li>
  );
}

function AreaPopup({
  score,
  rec,
  st,
  layers,
  profile,
  notes,
  onClose,
}: {
  score: RankedArea["score"];
  rec: AreaRecommendation | undefined;
  st: LayerState;
  layers: Factor[];
  profile: BusinessProfile;
  notes: string[];
  onClose: () => void;
}) {
  const v = viewValue(score, st);
  return (
    <div className="area-popup" role="dialog" aria-label={`${score.name ?? score.areaId} details`}>
      <div className="row between" style={{ gap: 8, alignItems: "flex-start" }}>
        <div>
          <strong style={{ fontSize: 18 }}>{score.name ?? `Tract ${score.areaId}`}</strong>
          <div className="tiny muted">Census tract {score.areaId}</div>
        </div>
        <button type="button" className="close-btn" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="row" style={{ gap: 8, alignItems: "baseline" }}>
        <span className="area-score">{v ?? "—"}</span>
        <span className="small muted">{st.view === "combined" ? "combined fit" : LAYERS[st.view].label}</span>
      </div>
      <LayerBars s={score} st={st} layers={layers} max={11} />
      {rec && (
        <ul className="factor-list">
          {rec.fit.factors.slice(0, 3).map((f) => (
            <li key={f.factor}>
              {f.label}: {f.rawValue}
              <SourceBadge sources={f.sources} />
            </li>
          ))}
        </ul>
      )}
      {rec?.candidateSites.length ? (
        <ul className="sites-list">
          {rec.candidateSites.map((s) => (
            <li key={s.address}>
              <Link href={appHref("/site", profile, s.address, notes)}>{s.address}</Link>{" "}
              <span className="muted">{s.reason === "recently_vacated" ? "recently vacated" : "for lease"}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tiny muted" style={{ margin: 0 }}>
          No specific sites listed for this area yet.
        </p>
      )}
    </div>
  );
}

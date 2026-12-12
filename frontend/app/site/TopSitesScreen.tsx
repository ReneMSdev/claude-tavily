"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { AreaScore, AreasResponse, BusinessProfile, BusinessType, CandidateSite, Factor } from "../../../shared/types";
import AppHeader from "@/components/AppHeader";
import { Note } from "@/components/Section";
import SourceBadge from "@/components/SourceBadge";
import { callApi, useApi } from "@/lib/api";
import { BUSINESS_TYPES } from "@/lib/format";
import { LAYERS, combinedScore, decodeLayers, defaultLayers, layersOf } from "@/lib/layers";
import { appHref } from "@/lib/profile-url";

const TOP = 5;
const TRACTS_TO_SEARCH = 8;
const PER_AREA_FIRST_PASS = 2;
const FOOD: BusinessType[] = ["restaurant", "cafe", "bar", "food_truck"];

interface Pick {
  site: CandidateSite;
  area: AreaScore;
  areaScore: number;
  match: "same" | "similar" | null;
}

/** "Olamaie (restaurant)" → "restaurant" */
function lastType(site: CandidateSite): BusinessType | null {
  const m = site.lastBusiness?.match(/\(([a-z_ ]+)\)$/);
  const t = m?.[1].replace(" ", "_") as BusinessType | undefined;
  return t && t in BUSINESS_TYPES ? t : null;
}

function matchOf(site: CandidateSite, mine: BusinessType): Pick["match"] {
  const t = lastType(site);
  if (!t) return null;
  if (t === mine) return "same";
  if (FOOD.includes(t) && FOOD.includes(mine)) return "similar";
  return null;
}

/**
 * Best addresses overall: rank areas by the (possibly user-weighted) combined score,
 * take a couple of addresses from each of the best areas so the list isn't all one
 * block, then fill to 5. Within an area, spaces last used for the same kind of
 * business come first, then the most recently vacated.
 */
function pickTop(areas: AreaScore[], st: ReturnType<typeof decodeLayers>, sites: Map<string, CandidateSite[]>, mine: BusinessType): Pick[] {
  const ordered = areas
    .map((a) => ({ a, v: combinedScore(a, st) }))
    .filter((x): x is { a: AreaScore; v: number } => x.v !== null && (sites.get(x.a.areaId)?.length ?? 0) > 0)
    .sort((x, y) => y.v - x.v);
  const rank = { same: 0, similar: 1 } as const;
  const perArea = ordered.map(({ a, v }) =>
    (sites.get(a.areaId) ?? [])
      .map((site) => ({ site, area: a, areaScore: v, match: matchOf(site, mine) }))
      .sort(
        (p, q) =>
          (p.match ? rank[p.match] : 2) - (q.match ? rank[q.match] : 2) ||
          (q.site.vacatedOn ?? "").localeCompare(p.site.vacatedOn ?? ""),
      ),
  );
  const out: Pick[] = [];
  for (const list of perArea) out.push(...list.slice(0, PER_AREA_FIRST_PASS));
  out.splice(TOP);
  for (const list of perArea) for (const p of list.slice(PER_AREA_FIRST_PASS)) if (out.length < TOP) out.push(p);
  return out.slice(0, TOP).sort((p, q) => q.areaScore - p.areaScore || (p.match ? rank[p.match] : 2) - (q.match ? rank[q.match] : 2));
}

export default function TopSitesScreen({
  profile,
  notes,
  layersParam,
}: {
  profile: BusinessProfile | null;
  notes: string[];
  layersParam: string | null;
}) {
  const router = useRouter();
  const [own, setOwn] = useState("");
  const areas = useApi<AreasResponse>(profile ? "/api/areas" : null, profile ? { profile, limit: 5 } : undefined);
  const counts = useApi<Record<string, number>>("/api/site/candidates/counts");

  const st = useMemo(() => {
    if (areas.status !== "ok") return null;
    return decodeLayers(layersParam, defaultLayers(areas.data, layersOf(areas.data)));
  }, [areas, layersParam]);

  // Areas worth searching: best combined score among those that have addresses.
  const tractIds = useMemo(() => {
    if (areas.status !== "ok" || counts.status !== "ok" || !st) return null;
    return areas.data.scores
      .filter((s) => (counts.data[s.areaId] ?? 0) > 0)
      .map((s) => ({ id: s.areaId, v: combinedScore(s, st) ?? -1 }))
      .sort((a, b) => b.v - a.v)
      .slice(0, TRACTS_TO_SEARCH)
      .map((x) => x.id);
  }, [areas, counts, st]);

  const [sites, setSites] = useState<{ status: "loading" } | { status: "ok"; data: Map<string, CandidateSite[]> } | { status: "error"; error: string }>({
    status: "loading",
  });
  const tractKey = tractIds?.join(",") ?? "";
  useEffect(() => {
    if (!tractIds) return;
    let cancelled = false;
    setSites({ status: "loading" });
    Promise.all(tractIds.map((id) => callApi<CandidateSite[]>(`/api/site/candidates?area=${id}`).then((s) => [id, s] as const)))
      .then((pairs) => !cancelled && setSites({ status: "ok", data: new Map(pairs) }))
      .catch((err: unknown) => !cancelled && setSites({ status: "error", error: err instanceof Error ? err.message : String(err) }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tractKey]);

  if (!profile) {
    return (
      <div className="app">
        <AppHeader current={3} profile={null} />
        <section className="band">
          <div className="wrap stack">
            <h1>First, describe your business</h1>
            <p>
              We rank addresses for a specific business. <Link href="/">Describe it</Link>, or type an address there to check it
              directly.
            </p>
          </div>
        </section>
      </div>
    );
  }

  const label = profile.businessLabel || BUSINESS_TYPES[profile.businessType].toLowerCase();
  const error = areas.status === "error" ? areas.error : counts.status === "error" ? counts.error : sites.status === "error" ? sites.error : null;
  const ready = areas.status === "ok" && st && tractIds && sites.status === "ok";
  const picks = ready ? pickTop(areas.data.scores, st, sites.data, profile.businessType) : [];
  const recById = areas.status === "ok" ? new Map(areas.data.top.map((t) => [t.area.areaId, t])) : new Map();
  const month = (iso?: string) =>
    iso ? new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", year: "numeric" }) : "recently";

  /** Strongest two layers for an area, as plain words. */
  const strengths = (a: AreaScore): string[] => {
    if (!a.factors || !st) return [];
    return (Object.entries(a.factors) as [Factor, number][])
      .filter(([f]) => st.on[f])
      .sort((x, y) => y[1] - x[1])
      .slice(0, 2)
      .map(([f, v]) => `${LAYERS[f].label} ${v}`);
  };

  return (
    <div className="app">
      <AppHeader current={3} profile={profile} notes={notes} layers={layersParam} />
      <section className="band mint">
        <div className="wrap stack" style={{ gap: 8 }}>
          <div style={{ fontWeight: 600 }}>Step 3 of 4</div>
          <h1 style={{ fontSize: "clamp(30px, 4.5vw, 44px)" }}>Top {TOP} sites for your {label}</h1>
          <p style={{ margin: 0, maxWidth: 760 }}>
            Real Austin storefronts where a business closed recently and nothing has opened since, in the areas that score
            best for you. Pick one to get its full site report.
          </p>
        </div>
      </section>

      <section className="band">
        <div className="wrap stack" style={{ gap: 16 }}>
          {error && (
            <div className="error-box" role="alert">
              <p>Couldn&apos;t load sites: {error}</p>
              <button
                type="button"
                className="btn btn-small"
                onClick={() => {
                  areas.retry();
                  counts.retry();
                }}
              >
                Retry
              </button>
            </div>
          )}
          {!error && !ready && (
            <div className="skeleton" role="status">
              <span className="sr-only">Finding the best addresses…</span>
              <p className="muted">Finding the best addresses…</p>
              <div className="skeleton-line" />
              <div className="skeleton-line short" />
              <div className="skeleton-line" />
            </div>
          )}
          {ready && picks.length === 0 && (
            <Note>
              No vacated storefronts found in the scored areas yet. <Link href={appHref("/areas", profile, null, notes, layersParam)}>Go back to the map</Link>{" "}
              or check an address of your own below.
            </Note>
          )}
          {picks.length > 0 && (
            <ol className="top-sites">
              {picks.map((p, i) => {
                const rec = recById.get(p.area.areaId);
                return (
                  <li key={p.site.address} className="top-site">
                    <span className="rank top-site-rank" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div className="top-site-body">
                      <h2 className="top-site-addr">
                        <span className="sr-only">Site {i + 1}: </span>
                        {p.site.address.replace(/, Austin, TX.*$/, "")}
                      </h2>
                      <div className="small muted">{p.site.address.replace(/^[^,]+,\s*/, "")}</div>
                      <ul className="top-site-why">
                        <li>
                          In <strong>{p.area.name ?? `tract ${p.area.areaId}`}</strong>, area fit <strong>{p.areaScore}</strong>/100
                          {strengths(p.area).length > 0 && <span className="muted"> · strongest: {strengths(p.area).join(", ")}</span>}
                        </li>
                        {p.match === "same" && <li>★ Last used as a {lastType(p.site)?.replace("_", " ")}: same kind of business as yours</li>}
                        {p.match === "similar" && <li>★ Former food or drink space, so it may already have a kitchen or bar setup</li>}
                        <li>
                          Was {p.site.lastBusiness}, closed {month(p.site.vacatedOn)}
                          <SourceBadge sources={p.site.source} />
                        </li>
                        {rec?.fit.summary && <li className="muted">{rec.fit.summary}</li>}
                      </ul>
                    </div>
                    <Link className="btn top-site-go" href={appHref("/site", profile, p.site.address, notes)}>
                      Check this site ›
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
          <p className="tiny muted" style={{ margin: 0 }}>
            Ranked by the area&apos;s score under your map layers; spaces last used for the same kind of business come first.
            Vacated means a business closed there, not that the space is listed for lease. Sources: Texas sales tax permits,
            Austin zoning, Census.
          </p>
        </div>
      </section>

      <section className="band" style={{ paddingTop: 0 }}>
        <form
          className="wrap row ruled"
          style={{ alignItems: "end" }}
          onSubmit={(e) => {
            e.preventDefault();
            if (own.trim()) router.push(appHref("/site", profile, own.trim(), notes));
          }}
        >
          <label className="field" style={{ flex: "1 1 360px" }}>
            <span>Have a different address in mind?</span>
            <input className="input" value={own} onChange={(e) => setOwn(e.target.value)} placeholder="1500 S Lamar Blvd" autoComplete="street-address" />
          </label>
          <button type="submit" className="btn secondary" disabled={!own.trim()}>
            Check it
          </button>
          <Link href={appHref("/areas", profile, null, notes, layersParam)} style={{ alignSelf: "center" }}>
            ‹ Back to the map
          </Link>
        </form>
      </section>
    </div>
  );
}

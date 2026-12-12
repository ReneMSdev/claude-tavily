import type { AreasResponse, AreaScore, Factor } from "../../shared/types";
import { fromB64Url, toB64Url } from "./profile-url";

/** Map layers = scoring factors. Labels match backend/src/scoring/score.ts. */
export const LAYERS: Record<Factor, { label: string; hint: string }> = {
  rent_affordability: { label: "Rent vs. budget", hint: "Broker rent reports vs. your max rent" },
  foot_traffic_estimate: { label: "Foot traffic", hint: "Estimate from workers, transit and counters" },
  competition_gap: { label: "Room vs. competitors", hint: "Similar businesses nearby · fewer is better" },
  daytime_workers: { label: "Daytime workers", hint: "People who work here · Census LODES" },
  residents: { label: "Residents", hint: "People who live here · Census ACS" },
  income_fit: { label: "Income fit", hint: "Median income vs. your price point" },
  safety: { label: "Safety", hint: "Reported crime per 1,000 residents vs. city" },
  parking: { label: "Parking", hint: "Parking zones and meters" },
  closure_rate: { label: "Business survival", hint: "How often businesses here close" },
  growth: { label: "Growth", hint: "Population change over 5 years" },
  zoning: { label: "Zoning", hint: "Whether your business is allowed" },
};

export type View = "combined" | Factor;

export interface LayerState {
  on: Partial<Record<Factor, boolean>>;
  weight: Partial<Record<Factor, number>>; // 0–100 slider value
  view: View;
}

/** Combined score for one tract from the layers that are on, weighted, over the factors it has data for. */
export function combinedScore(s: AreaScore, st: LayerState): number | null {
  if (!s.factors) return s.total;
  let sum = 0;
  let w = 0;
  for (const [f, score] of Object.entries(s.factors) as [Factor, number][]) {
    const weight = st.on[f] ? (st.weight[f] ?? 0) : 0;
    if (weight > 0) {
      sum += score * weight;
      w += weight;
    }
  }
  return w > 0 ? Math.round(sum / w) : null;
}

/** The value a tract is shaded by in the current view. */
export function viewValue(s: AreaScore, st: LayerState): number | null {
  if (st.view === "combined") return combinedScore(s, st);
  return s.factors?.[st.view] ?? null;
}

/** Each enabled layer's share of the combined score, in percent. */
export function shares(st: LayerState, layers: Factor[]): Partial<Record<Factor, number>> {
  const total = layers.reduce((a, f) => a + (st.on[f] ? (st.weight[f] ?? 0) : 0), 0);
  return Object.fromEntries(layers.map((f) => [f, total && st.on[f] ? Math.round(((st.weight[f] ?? 0) / total) * 100) : 0]));
}

/** Single-hue sequential scale, light to dark (from the mockups). */
export const SHADES = ["#effcf3", "#c9f3da", "#86d9ad", "#2f8f66", "#0f4a35"];
export const shadeFor = (v: number) => SHADES[Math.min(4, Math.max(0, Math.floor(v / 20)))];

/** Every factor any tract has a score for, ordered by the scoring's default weight. */
export function layersOf(data: AreasResponse): Factor[] {
  const seen = new Set<Factor>();
  for (const s of data.scores) for (const f of Object.keys(s.factors ?? {}) as Factor[]) seen.add(f);
  for (const t of data.top) for (const f of t.fit.factors) seen.add(f.factor);
  const order = new Map(data.top[0]?.fit.factors.map((f, i) => [f.factor, i]) ?? []);
  return [...seen].sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99));
}

/** Default layer state: every factor on, at the weights the scoring uses for this business. */
export function defaultLayers(data: AreasResponse, layers: Factor[]): LayerState {
  const w = new Map<Factor, number>();
  for (const t of data.top) for (const f of t.fit.factors) if (!w.has(f.factor)) w.set(f.factor, f.weight);
  return {
    on: Object.fromEntries(layers.map((f) => [f, true])),
    weight: Object.fromEntries(layers.map((f) => [f, Math.round((w.get(f) ?? 1 / layers.length) * 100)])),
    view: "combined",
  };
}

/** Compact URL form of the layer choices (which are on, and their weights). */
export function encodeLayers(st: LayerState): string {
  const w: Record<string, number> = {};
  for (const [f, v] of Object.entries(st.weight)) if (st.on[f as Factor]) w[f] = v ?? 0;
  return toB64Url(w);
}

/** Applies URL layer choices on top of the defaults. Unknown or malformed input → defaults. */
export function decodeLayers(l: string | null | undefined, defaults: LayerState): LayerState {
  if (!l) return defaults;
  try {
    const w = fromB64Url(l) as Record<string, number>;
    if (!w || typeof w !== "object") return defaults;
    const on: LayerState["on"] = {};
    const weight: LayerState["weight"] = { ...defaults.weight };
    for (const f of Object.keys(defaults.on) as Factor[]) {
      const v = w[f];
      on[f] = typeof v === "number";
      if (typeof v === "number") weight[f] = Math.max(0, Math.min(100, v));
    }
    return { on, weight, view: "combined" };
  } catch {
    return defaults;
  }
}

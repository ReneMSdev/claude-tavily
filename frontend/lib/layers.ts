import type { AreaScore, Factor } from "../../shared/types";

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

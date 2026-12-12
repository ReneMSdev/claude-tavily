// Owner: B. Loads the prepared data files. Each one is optional so the app
// keeps working while the data person is still building them.
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { AreaFeatures, CandidateSite, Source } from "../../../shared/types.js";
import { REPO_ROOT } from "../lib/env.js";

async function readJson<T>(rel: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(path.join(REPO_ROOT, rel), "utf8")) as T;
  } catch {
    return null;
  }
}

/** data/areas.json (made by A's scripts/build-areas.ts), else the sample in shared/mocks. */
export async function loadAreas(): Promise<{ areas: AreaFeatures[]; sample: boolean }> {
  const real = await readJson<AreaFeatures[]>("data/areas.json");
  if (real?.length) return { areas: real, sample: false };
  const sample = await readJson<AreaFeatures[]>("shared/mocks/area-features.json");
  if (!sample?.length) throw new Error("No area data: data/areas.json and shared/mocks/area-features.json are both missing.");
  return { areas: sample, sample: true };
}

/** Optional: data/candidate-sites.json = { [areaId]: CandidateSite[] } (made by A). */
export async function loadCandidateSites(): Promise<Record<string, CandidateSite[]>> {
  return (await readJson<Record<string, CandidateSite[]>>("data/candidate-sites.json")) ?? {};
}

export interface RentData {
  updated: string;
  citywide: { minPerSqftUSD: number; maxPerSqftUSD: number; basis: string; sources: Source[] };
  /** Optional overrides by ZIP code. */
  byZip: Record<string, { perSqftUSD: number; basis: string; sources: Source[] }>;
}

export async function loadRent(): Promise<RentData | null> {
  return readJson<RentData>("data/rent.json");
}

/** data/permits/<type>.json, written by the plan route the first time a type is requested. */
export const permitsPath = (type: string) => path.join(REPO_ROOT, "data/permits", `${type}.json`);

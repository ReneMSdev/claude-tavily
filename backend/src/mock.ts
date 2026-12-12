import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RequestHandler } from "express";
import type { ApiError } from "../../shared/types.js";

// Works from both backend/src (tsx) and backend/dist (node).
const here = path.dirname(fileURLToPath(import.meta.url));
const MOCKS_DIR = path.join(here, "../../shared/mocks");

/**
 * MOCK=1 (or "all") mocks every endpoint. MOCK can also list mock names, e.g.
 * MOCK=site,site-history,site-area,site-competition, to mock only those and run
 * the rest for real. Functions, not constants: .env is loaded after imports are evaluated.
 */
const mockSetting = () => (process.env.MOCK ?? "").trim();
/** True if any endpoint is mocked. */
export const isMockMode = () => !["", "0"].includes(mockSetting());
/** True if this mock name should be served. */
export function isMocked(name: string): boolean {
  const v = mockSetting();
  if (v === "1" || v === "all") return true;
  if (v === "" || v === "0") return false;
  return v.split(",").map((x) => x.trim()).includes(name);
}

/** Mock name for each endpoint, as listed in docs/PLAN.md §5. */
export const MOCK_ROUTES: { method: "get" | "post"; path: string; mock: string }[] = [
  { method: "post", path: "/api/profile", mock: "profile" },
  { method: "post", path: "/api/areas", mock: "areas" },
  { method: "get", path: "/api/site", mock: "site" },
  { method: "get", path: "/api/site/history", mock: "site-history" },
  { method: "get", path: "/api/site/area", mock: "site-area" },
  { method: "get", path: "/api/site/competition", mock: "site-competition" },
  { method: "get", path: "/api/site/closures", mock: "site-closures" },
  { method: "post", path: "/api/site/fit", mock: "site-fit" },
  { method: "post", path: "/api/plan", mock: "plan" },
];

/** Serves shared/mocks/<name>.json. Used only for mocked endpoints. */
export function serveMock(name: string): RequestHandler {
  return async (_req, res) => {
    try {
      const body = await readFile(path.join(MOCKS_DIR, `${name}.json`), "utf8");
      res.type("application/json").send(body);
    } catch {
      const err: ApiError = { error: `Mock shared/mocks/${name}.json does not exist yet.` };
      res.status(501).json(err);
    }
  };
}

/** Placeholder handler until the owner builds the real endpoint. */
export function notImplemented(endpoint: string): RequestHandler {
  return (_req, res) => {
    const err: ApiError = { error: `${endpoint} is not implemented yet. Run with MOCK=1 for sample data.` };
    res.status(501).json(err);
  };
}

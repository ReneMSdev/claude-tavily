// Mock mode (step 0, shared file): serve shared/mocks/<name>.json for mocked endpoints.
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { NextFunction, Request, Response } from "express";
import { REPO_ROOT, isMocked } from "./env.js";

/** "METHOD path" → mock file name. Keep in sync with docs/PLAN.md §5. */
const ROUTES: Record<string, string> = {
  "POST /api/profile": "profile",
  "POST /api/areas": "areas",
  "GET /api/site": "site",
  "GET /api/site/history": "site-history",
  "GET /api/site/area": "site-area",
  "GET /api/site/competition": "site-competition",
  "GET /api/site/closures": "site-closures",
  "POST /api/site/fit": "site-fit",
  "POST /api/plan": "plan",
};

export function mockMiddleware(req: Request, res: Response, next: NextFunction): void {
  const name = ROUTES[`${req.method} ${req.path.replace(/\/$/, "")}`];
  if (!name || !isMocked(name)) return next();
  readFile(path.join(REPO_ROOT, "shared/mocks", `${name}.json`), "utf8")
    .then((text) => {
      res.setHeader("X-Mock", name);
      res.type("application/json").send(text);
    })
    .catch(() => res.status(500).json({ error: `Mock file shared/mocks/${name}.json is missing.` }));
}

export const MOCK_NAMES = Object.values(ROUTES);

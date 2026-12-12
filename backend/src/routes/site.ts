// Owner: A (Data). See docs/PLAN.md §3 and §5. Site report logic lives in src/data/*.
import { type Request, Router } from "express";
import type { CandidateSite } from "../../../shared/types.js";
import { HttpError, handle, requireQuery } from "../lib/http.js";
import { loadCandidateSites } from "../scoring/data.js";
import { getSite } from "../data/site.js";
import { getHistory } from "../data/history.js";
import { getArea } from "../data/area.js";
import { getCompetition } from "../data/competition.js";

export const siteRouter = Router();

const json = (fn: (req: Request) => Promise<unknown>) => handle(async (req, res) => res.json(await fn(req)));

// GET /api/site?address=&type=  → Site
siteRouter.get("/site", json(getSite));
// GET /api/site/history?address=  → SiteHistory
siteRouter.get("/site/history", json(getHistory));
// GET /api/site/area?address=  → AreaContext
siteRouter.get("/site/area", json(getArea));
// GET /api/site/competition?address=&type=  → SiteCompetition
siteRouter.get("/site/competition", json(getCompetition));

// GET /api/site/candidates/counts  → { [areaId]: number }
// How many candidate addresses each tract has (from data/candidate-sites.json).
siteRouter.get(
  "/site/candidates/counts",
  handle(async (_req, res) => {
    const all = await loadCandidateSites();
    res.json(Object.fromEntries(Object.entries(all).map(([id, sites]) => [id, sites.length])));
  }),
);

// GET /api/site/candidates?area=<tract GEOID>  → CandidateSite[]
// Recently vacated storefronts in one tract, newest first. Built by scripts/build-candidate-sites.ts.
siteRouter.get(
  "/site/candidates",
  handle(async (req, res) => {
    const area = requireQuery(req, "area", 20);
    if (!/^\d{11}$/.test(area)) throw new HttpError(400, "'area' must be an 11-digit census tract GEOID.");
    const sites: CandidateSite[] = (await loadCandidateSites())[area] ?? [];
    res.json(sites);
  }),
);

// Owner: A (data). Stubs from step 0. Replace each handler with the real lookup.
// Until then, run with MOCK=1 (or MOCK=site,site-history,site-area,site-competition).
import { Router } from "express";
import { HttpError, handle } from "../lib/http.js";

export const siteRouter = Router();

const notYet = (name: string) =>
  handle(async () => {
    throw new HttpError(501, `${name} is not implemented yet. Set MOCK=1 (or include it in MOCK=...) to use sample data.`);
  });

// GET /api/site?address=&type=        → Site
siteRouter.get("/api/site", notYet("/api/site"));
// GET /api/site/history?address=      → SiteHistory
siteRouter.get("/api/site/history", notYet("/api/site/history"));
// GET /api/site/area?address=         → AreaContext
siteRouter.get("/api/site/area", notYet("/api/site/area"));
// GET /api/site/competition?address=&type= → SiteCompetition
siteRouter.get("/api/site/competition", notYet("/api/site/competition"));

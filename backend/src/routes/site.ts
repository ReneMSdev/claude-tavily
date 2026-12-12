// Owner: A (Data). See docs/PLAN.md §3 and §5.
import { Router } from "express";
import { notImplemented } from "../mock.js";

export const siteRouter = Router();

// GET /api/site?address=&type=  → Site
siteRouter.get("/site", notImplemented("GET /api/site"));
// GET /api/site/history?address=  → SiteHistory
siteRouter.get("/site/history", notImplemented("GET /api/site/history"));
// GET /api/site/area?address=  → AreaContext
siteRouter.get("/site/area", notImplemented("GET /api/site/area"));
// GET /api/site/competition?address=&type=  → SiteCompetition
siteRouter.get("/site/competition", notImplemented("GET /api/site/competition"));

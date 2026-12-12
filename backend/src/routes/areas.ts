// Owner: B (Intelligence). See docs/PLAN.md §3 and §5.
// Also holds POST /api/site/fit, since it uses the same scoring weights as /api/areas.
import { Router } from "express";
import { notImplemented } from "../mock.js";

export const areasRouter = Router();

// POST /api/areas  AreasRequest → AreasResponse
areasRouter.post("/areas", notImplemented("POST /api/areas"));
// POST /api/site/fit  SiteFitRequest → SiteFitResponse
areasRouter.post("/site/fit", notImplemented("POST /api/site/fit"));

// Owner: B (Intelligence). See docs/PLAN.md §3 and §5.
import { Router } from "express";
import { notImplemented } from "../mock.js";

export const closuresRouter = Router();

// GET /api/site/closures?address=  → SiteClosures (slow: Tavily + Claude, cache it)
closuresRouter.get("/site/closures", notImplemented("GET /api/site/closures"));

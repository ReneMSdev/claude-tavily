// Owner: B (Intelligence). See docs/PLAN.md §3 and §5.
import { Router } from "express";
import { notImplemented } from "../mock.js";

export const planRouter = Router();

// POST /api/plan  PlanRequest → Plan
planRouter.post("/plan", notImplemented("POST /api/plan"));

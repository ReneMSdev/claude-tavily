// Owner: B (Intelligence). See docs/PLAN.md §3 and §5.
import { Router } from "express";
import { notImplemented } from "../mock.js";

export const profileRouter = Router();

// POST /api/profile  ProfileRequest → ProfileResponse
profileRouter.post("/profile", notImplemented("POST /api/profile"));

// Shared runtime settings (step 0, shared file). Read once at startup.
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const here = path.dirname(fileURLToPath(import.meta.url));

/** Repo root. Same depth from backend/src/lib (tsx) and backend/dist/lib (build). */
export const REPO_ROOT = path.resolve(here, "../../..");

// Root .env first; backend/.env (if present) wins.
dotenv.config({
  path: [path.join(REPO_ROOT, ".env"), path.join(REPO_ROOT, "backend/.env")],
  quiet: true,
});

/** Hosts like Railway and Render set PORT; BACKEND_PORT wins locally. */
export const PORT = Number(process.env.BACKEND_PORT ?? process.env.PORT ?? 8001);

/** Base URL for calling our own endpoints (used to compose sections). */
export const SELF_URL = `http://127.0.0.1:${PORT}`;

/**
 * AI_OFFLINE=1 makes every Claude and Tavily call fail fast without a network
 * request, so the code paths that don't need AI fall back to plain templates.
 * Use it to test without spending credits.
 */
export const AI_OFFLINE = process.env.AI_OFFLINE === "1";

export const TAVILY_API_KEY = process.env.TAVILY_API_KEY ?? "";

import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import express from "express";
import { tavily } from "@tavily/core";
import { seedCache } from "./lib/cache.js";
import { trackVisitor } from "./lib/limits.js";
import { isMockMode, isMocked, MOCK_ROUTES, serveMock } from "./mock.js";
import { areasRouter } from "./routes/areas.js";
import { closuresRouter } from "./routes/closures.js";
import { planRouter } from "./routes/plan.js";
import { profileRouter } from "./routes/profile.js";
import { siteRouter } from "./routes/site.js";

// Load the shared .env at the repo root (backend/.env, if present, wins).
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: [path.join(here, "../.env"), path.join(here, "../../.env")], quiet: true });

const PORT = Number(process.env.BACKEND_PORT ?? process.env.PORT ?? 8001);
const MOCK = isMockMode();
const apiKey = process.env.TAVILY_API_KEY;
if (!apiKey && !MOCK && process.env.AI_OFFLINE !== "1") {
  console.error("TAVILY_API_KEY is not set. Add it to the .env file at the repo root, or set MOCK=1.");
  process.exit(1);
}

const client = apiKey ? tavily({ apiKey }) : null;
const app = express();
// Behind Render/Vercel/tunnels, use the visitor's IP from X-Forwarded-For (for per-visitor limits).
app.set("trust proxy", true);
app.use(express.json({ limit: "100kb" }));
app.use(trackVisitor);

// MOCK=1: every app endpoint serves shared/mocks/<name>.json instead of calling real services.
// MOCK=<names>: only those endpoints do (see mock.ts).
if (MOCK) {
  const mocked = MOCK_ROUTES.filter((r) => isMocked(r.mock));
  for (const r of mocked) app[r.method](r.path, serveMock(r.mock));
  console.log(`MOCK: serving shared/mocks/*.json for ${mocked.map((r) => r.mock).join(", ")}`);
}

// Real endpoints. Each owner edits only their own route file (docs/PLAN.md §3).
app.use("/api", siteRouter, profileRouter, areasRouter, closuresRouter, planRouter);

export interface SearchResult {
  title: string;
  url: string;
  content: string;
  score: number;
  publishedDate?: string;
}

export interface SearchResponse {
  query: string;
  answer?: string;
  results: SearchResult[];
  responseTime: number;
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/search", async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (!q) {
    res.status(400).json({ error: "Missing query parameter 'q'." });
    return;
  }
  if (q.length > 400) {
    res.status(400).json({ error: "Query is too long (max 400 characters)." });
    return;
  }
  if (!client) {
    res.status(503).json({ error: "TAVILY_API_KEY is not set." });
    return;
  }
  const topic = req.query.topic === "news" ? "news" : "general";

  try {
    const data = await client.search(q, {
      maxResults: 10,
      topic,
      includeAnswer: "basic",
    });
    const body: SearchResponse = {
      query: data.query,
      answer: data.answer ?? undefined,
      results: data.results.map((r) => ({
        title: r.title,
        url: r.url,
        content: r.content,
        score: r.score,
        publishedDate: r.publishedDate || undefined,
      })),
      responseTime: data.responseTime,
    };
    res.json(body);
  } catch (err) {
    console.error("Tavily search failed:", err);
    res.status(502).json({ error: "Search failed. Check the backend logs." });
  }
});

await seedCache();
app.listen(PORT, () => {
  console.log(`Backend listening on http://localhost:${PORT}`);
});

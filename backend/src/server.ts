import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import express from "express";
import { tavily } from "@tavily/core";

// Load the shared .env at the repo root (backend/.env, if present, wins).
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: [path.join(here, "../.env"), path.join(here, "../../.env")], quiet: true });

const PORT = Number(process.env.BACKEND_PORT ?? 8001);
const apiKey = process.env.TAVILY_API_KEY;
if (!apiKey) {
  console.error("TAVILY_API_KEY is not set. Add it to the .env file at the repo root.");
  process.exit(1);
}

const client = tavily({ apiKey });
const app = express();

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

app.listen(PORT, () => {
  console.log(`Backend listening on http://localhost:${PORT}`);
});

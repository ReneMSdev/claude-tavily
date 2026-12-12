// Shared file (step 0). Owners add routes in their own routes/*.ts files, not here.
import { MOCK_ALL, PORT, TAVILY_API_KEY } from "./lib/env.js"; // first: loads .env
import express from "express";
import { tavily } from "@tavily/core";
import { mockMiddleware } from "./lib/mock.js";
// A (data)
import { siteRouter } from "./routes/site.js";
// B (intelligence)
import { profileRouter } from "./routes/profile.js";
import { areasRouter } from "./routes/areas.js";
import { closuresRouter } from "./routes/closures.js";
import { fitRouter } from "./routes/fit.js";
import { planRouter } from "./routes/plan.js";

if (!TAVILY_API_KEY && !MOCK_ALL) {
  console.warn("TAVILY_API_KEY is not set. Tavily features will fail. Set MOCK=1 to use sample data.");
}

const app = express();
app.use(express.json({ limit: "200kb" }));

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
  if (!TAVILY_API_KEY) {
    res.status(503).json({ error: "TAVILY_API_KEY is not set on the server." });
    return;
  }
  const topic = req.query.topic === "news" ? "news" : "general";

  try {
    const data = await tavily({ apiKey: TAVILY_API_KEY }).search(q, {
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

// Mocked endpoints answer here and never reach the routers below.
app.use(mockMiddleware);

app.use(siteRouter);
app.use(profileRouter);
app.use(areasRouter);
app.use(closuresRouter);
app.use(fitRouter);
app.use(planRouter);

app.listen(PORT, () => {
  console.log(`Backend listening on http://localhost:${PORT}`);
});

// Owner: B. Tavily search + extract for the intelligence layer, cached.
import { tavily } from "@tavily/core";
import { DAY_MS, cached } from "../lib/cache.js";
import { AI_OFFLINE, TAVILY_API_KEY } from "../lib/env.js";
import { chargeAiCall } from "../lib/limits.js";
import { AiUnavailable } from "./claude.js";

/** Local news sites that load without bot walls (tested, see docs/VARIABLES.md §10). */
export const NEWS_DOMAINS = [
  "austin.eater.com",
  "austinchronicle.com",
  "austin.culturemap.com",
  "communityimpact.com",
  "kxan.com",
  "statesman.com",
  "bizjournals.com",
];

/** Official sources for permits and licenses. */
export const OFFICIAL_DOMAINS = [
  "austintexas.gov",
  "traviscountytx.gov",
  "comptroller.texas.gov",
  "tabc.texas.gov",
  "sos.state.tx.us",
  "dshs.texas.gov",
  "irs.gov",
];

export interface WebHit {
  title: string;
  url: string;
  snippet: string;
  publishedDate?: string;
}

export interface WebPage {
  url: string;
  title: string;
  text: string;
}

function client() {
  if (AI_OFFLINE) throw new AiUnavailable("AI_OFFLINE=1");
  if (!TAVILY_API_KEY) throw new AiUnavailable("TAVILY_API_KEY is not set.");
  return tavily({ apiKey: TAVILY_API_KEY });
}

export async function webSearch(
  query: string,
  opts: { domains?: string[]; maxResults?: number; advanced?: boolean } = {},
): Promise<WebHit[]> {
  const params = { query, ...opts };
  return cached(
    "tavily-search",
    params,
    async () => {
      const tv = client();
      chargeAiCall();
      const res = await tv.search(query, {
        maxResults: opts.maxResults ?? 6,
        searchDepth: opts.advanced ? "advanced" : "basic",
        ...(opts.domains ? { includeDomains: opts.domains } : {}),
      });
      console.log(`[tavily:search] "${query}" → ${res.results.length} results`);
      return res.results.map((r) => ({
        title: r.title,
        url: r.url,
        snippet: r.content,
        publishedDate: r.publishedDate || undefined,
      }));
    },
    7 * DAY_MS,
  );
}

/** Extract page text. Pages that fail (bot walls, timeouts) are skipped, not errors. */
export async function webExtract(urls: string[], maxCharsPerPage = 6000): Promise<WebPage[]> {
  const unique = [...new Set(urls)].slice(0, 20);
  if (unique.length === 0) return [];
  return cached(
    "tavily-extract",
    { unique, maxCharsPerPage },
    async () => {
      const tv = client();
      chargeAiCall();
      const res = await tv.extract(unique, { extractDepth: "basic", format: "text" });
      if (res.failedResults.length) {
        console.log(`[tavily:extract] ${res.failedResults.length} failed: ${res.failedResults.map((f) => f.url).join(", ")}`);
      }
      return res.results.map((r) => ({
        url: r.url,
        title: r.title ?? r.url,
        text: r.rawContent.slice(0, maxCharsPerPage),
      }));
    },
    30 * DAY_MS,
  );
}

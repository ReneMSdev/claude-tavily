// Owner: B. The only place that calls Claude. Every call: structured output,
// cached, usage logged, and refusals/truncation surfaced as errors.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { cached } from "../lib/cache.js";
import { AI_OFFLINE } from "../lib/env.js";
import { LimitReached, chargeAiCall } from "../lib/limits.js";

export const MODEL = "claude-opus-5-5";

/** Thrown when Claude can't be used (offline mode, no credentials, refusal). Callers may fall back. */
export class AiUnavailable extends Error {}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  // Reads ANTHROPIC_API_KEY, or an `ant auth login` profile. Keys that aren't
  // scoped to one workspace also need ANTHROPIC_WORKSPACE_ID (wrkspc_...).
  const workspace = process.env.ANTHROPIC_WORKSPACE_ID?.trim();
  client ??= new Anthropic(workspace ? { defaultHeaders: { "anthropic-workspace-id": workspace } } : {});
  return client;
}

export interface AskOptions<S extends z.ZodType> {
  /** Cache namespace, e.g. "profile". */
  task: string;
  schema: S;
  system: string;
  prompt: string;
  /** "low" for parsing and classification, "medium" for writing and planning. */
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
  /** Cache lifetime; default forever (until backend/.cache is deleted). */
  maxAgeMs?: number;
}

/** Ask Claude for JSON matching `schema`. Results are cached by (model, task, system, prompt). */
export async function askStructured<S extends z.ZodType>(opts: AskOptions<S>): Promise<z.infer<S>> {
  if (AI_OFFLINE) throw new AiUnavailable("AI_OFFLINE=1");
  const key = { model: MODEL, task: opts.task, system: opts.system, prompt: opts.prompt };
  return cached(
    `claude-${opts.task}`,
    key,
    async () => {
      chargeAiCall(); // cache miss: this call costs money
      let response;
      try {
        response = await getClient().beta.messages.parse({
          model: MODEL,
          max_tokens: opts.maxTokens ?? 16000,
          system: opts.system,
          messages: [{ role: "user", content: opts.prompt }],
          output_config: { effort: opts.effort ?? "low", format: betaZodOutputFormat(opts.schema) },
          // If a request is declined by a safety classifier, retry on another model.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
        });
      } catch (err) {
        if (err instanceof Anthropic.AuthenticationError || /authentication|apiKey|credentials/i.test(String(err))) {
          throw new AiUnavailable("Claude credentials are not configured (ANTHROPIC_API_KEY or `ant auth login`).");
        }
        if (err instanceof Anthropic.RateLimitError) throw new AiUnavailable("Claude rate limit hit. Try again shortly.");
        throw err;
      }

      const u = response.usage;
      console.log(`[claude:${opts.task}] in=${u.input_tokens} out=${u.output_tokens} cache_read=${u.cache_read_input_tokens ?? 0}`);

      if (response.stop_reason === "refusal") throw new AiUnavailable(`Claude declined the ${opts.task} request.`);
      if (response.stop_reason === "max_tokens") throw new Error(`Claude output was cut off (${opts.task}); raise maxTokens.`);
      if (response.parsed_output == null) throw new Error(`Claude returned output that didn't match the ${opts.task} schema.`);
      return response.parsed_output as z.infer<S>;
    },
    opts.maxAgeMs,
  );
}

/** Run an AI step, returning `fallback()` if AI is unavailable or a spending limit is hit. Other errors still throw. */
export async function withFallback<T>(primary: () => Promise<T>, fallback: () => T): Promise<T> {
  try {
    return await primary();
  } catch (err) {
    if (err instanceof AiUnavailable || err instanceof LimitReached) {
      console.warn(`AI unavailable, using fallback: ${err.message}`);
      return fallback();
    }
    throw err;
  }
}

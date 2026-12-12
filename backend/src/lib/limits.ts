// Spending guard (shared file). Counts only real Claude and Tavily calls (cache
// misses), so cached demo results never use up anyone's allowance.
//
//   AI_LIMIT_PER_VISITOR_HOUR  default 30   per visitor (IP), per rolling hour
//   AI_LIMIT_PER_DAY           default 600  for the whole server, per rolling day
import { AsyncLocalStorage } from "node:async_hooks";
import type { NextFunction, Request, Response } from "express";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const perVisitor = () => Number(process.env.AI_LIMIT_PER_VISITOR_HOUR ?? 30);
const perDay = () => Number(process.env.AI_LIMIT_PER_DAY ?? 600);

/** Thrown when a limit is hit. Routes turn it into a 429. */
export class LimitReached extends Error {}

const visitor = new AsyncLocalStorage<string>();
const visitorCalls = new Map<string, number[]>();
let serverCalls: number[] = [];

/** Remember who's asking, for the rest of this request. */
export function trackVisitor(req: Request, _res: Response, next: NextFunction): void {
  visitor.run(req.ip ?? "unknown", next);
}

/** Call right before a paid API call. Throws LimitReached when over a limit. */
export function chargeAiCall(): void {
  const now = Date.now();
  serverCalls = serverCalls.filter((t) => now - t < DAY);
  if (serverCalls.length >= perDay()) {
    throw new LimitReached("The demo has reached today's AI limit. Results already looked up still work.");
  }
  const ip = visitor.getStore();
  if (ip) {
    const calls = (visitorCalls.get(ip) ?? []).filter((t) => now - t < HOUR);
    if (calls.length >= perVisitor()) {
      throw new LimitReached("You've reached the demo limit for new lookups this hour. Try one of the example searches, or come back later.");
    }
    calls.push(now);
    visitorCalls.set(ip, calls);
  }
  serverCalls.push(now);
}

// Small HTTP helpers (step 0, shared file).
import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ApiError } from "../../../shared/types.js";
import { SELF_URL } from "./env.js";
import { LimitReached } from "./limits.js";

/** Throw this to return a specific status and message. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Wrap an async handler so thrown errors become `ApiError` responses. */
export function handle(fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler {
  return (req: Request, res: Response, _next: NextFunction) => {
    fn(req, res).catch((err: unknown) => {
      const status = err instanceof HttpError ? err.status : err instanceof LimitReached ? 429 : 500;
      const message =
        err instanceof HttpError || err instanceof LimitReached ? err.message : "Internal error. Check the backend logs.";
      if (status >= 500) console.error(`${req.method} ${req.path} failed:`, err);
      const body: ApiError = { error: message };
      if (!res.headersSent) res.status(status).json(body);
    });
  };
}

export function requireQuery(req: Request, name: string, maxLength = 300): string {
  const value = typeof req.query[name] === "string" ? (req.query[name] as string).trim() : "";
  if (!value) throw new HttpError(400, `Missing query parameter '${name}'.`);
  if (value.length > maxLength) throw new HttpError(400, `'${name}' is too long (max ${maxLength} characters).`);
  return value;
}

/**
 * Call one of our own endpoints. Lets one section build on another (e.g. fit
 * uses history) without importing the other owner's code, so either side can be
 * swapped or mocked independently.
 */
export async function getInternal<T>(pathAndQuery: string, timeoutMs = 30_000): Promise<T> {
  const res = await fetch(`${SELF_URL}${pathAndQuery}`, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as Partial<ApiError>;
    throw new HttpError(res.status === 404 ? 404 : 502, `${pathAndQuery.split("?")[0]} failed: ${body.error ?? res.statusText}`);
  }
  return (await res.json()) as T;
}

/** Like getInternal, but returns null instead of throwing, for optional inputs. */
export async function tryGetInternal<T>(pathAndQuery: string, timeoutMs?: number): Promise<T | null> {
  try {
    return await getInternal<T>(pathAndQuery, timeoutMs);
  } catch (err) {
    console.warn(`Optional input unavailable: ${(err as Error).message}`);
    return null;
  }
}

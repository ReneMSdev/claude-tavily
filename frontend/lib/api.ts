"use client";

import { useCallback, useEffect, useState } from "react";

export type ApiState<T> =
  | { status: "loading" }
  | { status: "ok"; data: T }
  | { status: "error"; error: string };

/** Calls the backend. GET when `body` is undefined, otherwise POST with JSON. */
export async function callApi<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    // fall through to the status check
  }
  if (!res.ok) {
    const msg = (json as { error?: string } | null)?.error;
    throw new Error(msg || `Request failed (${res.status})`);
  }
  return json as T;
}

/**
 * Loads one endpoint and exposes a retry. `key` changes trigger a reload;
 * pass null to skip loading (e.g. when an input is missing).
 */
export function useApi<T>(path: string | null, body?: unknown): ApiState<T> & { retry: () => void } {
  const [state, setState] = useState<ApiState<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const bodyKey = body === undefined ? "" : JSON.stringify(body);

  useEffect(() => {
    if (!path) return;
    const ctrl = new AbortController();
    setState({ status: "loading" });
    callApi<T>(path, bodyKey === "" ? undefined : JSON.parse(bodyKey), ctrl.signal)
      .then((data) => setState({ status: "ok", data }))
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        setState({ status: "error", error: err instanceof Error ? err.message : String(err) });
      });
    return () => ctrl.abort();
  }, [path, bodyKey, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}

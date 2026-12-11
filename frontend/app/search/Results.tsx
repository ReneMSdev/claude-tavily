"use client";

import { useEffect, useState } from "react";
import type { SearchResponse } from "@/lib/types";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "done"; data: SearchResponse };

function displayUrl(url: string) {
  try {
    const u = new URL(url);
    const parts = u.pathname.split("/").filter(Boolean);
    return { host: u.hostname.replace(/^www\./, ""), crumbs: parts.slice(0, 3).map(decodeURIComponent) };
  } catch {
    return { host: url, crumbs: [] };
  }
}

export default function Results({ query }: { query: string }) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ status: "loading" });
    fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal: ctrl.signal })
      .then(async (r) => {
        const body = await r.json().catch(() => null);
        if (!r.ok) throw new Error(body?.error ?? `Request failed (${r.status})`);
        setState({ status: "done", data: body as SearchResponse });
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setState({ status: "error", message: e instanceof Error ? e.message : String(e) });
      });
    return () => ctrl.abort();
  }, [query]);

  if (state.status === "loading") return <p className="status">Searching…</p>;
  if (state.status === "error") return <p className="status error">{state.message}</p>;

  const { data } = state;
  return (
    <>
      <p className="stats">
        {data.results.length} results ({data.responseTime.toFixed(2)} seconds)
      </p>

      {data.answer && (
        <section className="answer-box">
          <h2>Quick answer</h2>
          <p>{data.answer}</p>
        </section>
      )}

      {data.results.length === 0 && (
        <p className="status">
          No results for <b>{query}</b>.
        </p>
      )}

      <ol className="results">
        {data.results.map((r) => {
          const { host, crumbs } = displayUrl(r.url);
          return (
            <li key={r.url} className="result">
              <a href={r.url} className="result-link" rel="noopener noreferrer">
                <div className="result-source">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    className="favicon"
                    src={`https://www.google.com/s2/favicons?domain=${host}&sz=32`}
                    alt=""
                    width={18}
                    height={18}
                  />
                  <div>
                    <div className="result-host">{host}</div>
                    <div className="result-crumbs">
                      {[host, ...crumbs].join(" › ")}
                    </div>
                  </div>
                </div>
                <h3>{r.title || r.url}</h3>
              </a>
              <p className="result-snippet">
                {r.publishedDate && (
                  <span className="result-date">
                    {new Date(r.publishedDate).toLocaleDateString()} —{" "}
                  </span>
                )}
                {r.content}
              </p>
            </li>
          );
        })}
      </ol>
    </>
  );
}

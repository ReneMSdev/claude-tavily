"use client";

import type { ReactNode } from "react";
import type { ApiState } from "@/lib/api";

/**
 * One wrapper for every data section, with four states (docs/PLAN.md §6.1):
 * loading (skeleton), loaded, partial (shows the note) and error (message + Retry).
 */
export default function Section<T>({
  title,
  state,
  retry,
  children,
  loadingText,
  className,
  aside,
}: {
  title: string;
  state: ApiState<T>;
  retry?: () => void;
  children: (data: T) => ReactNode;
  loadingText?: string;
  className?: string;
  aside?: ReactNode;
}) {
  return (
    <section className={`section ${className ?? ""}`} aria-busy={state.status === "loading"}>
      <div className="section-head">
        <h2>{title}</h2>
        {aside}
      </div>
      {state.status === "loading" && (
        <div className="skeleton" role="status">
          <span className="sr-only">{loadingText ?? `Loading ${title.toLowerCase()}…`}</span>
          {loadingText && <p className="muted">{loadingText}</p>}
          <div className="skeleton-line" />
          <div className="skeleton-line short" />
          <div className="skeleton-line" />
        </div>
      )}
      {state.status === "error" && (
        <div className="error-box" role="alert">
          <p>
            <span aria-hidden="true">⚠ </span>
            Couldn&apos;t load this section: {state.error}
          </p>
          {retry && (
            <button type="button" className="btn btn-small" onClick={retry}>
              Retry
            </button>
          )}
        </div>
      )}
      {state.status === "ok" && children(state.data)}
    </section>
  );
}

/** Shown in place of a value that's partial or unavailable. Never a blank or a 0. */
export function Note({ children }: { children: ReactNode }) {
  return (
    <p className="note">
      <span aria-hidden="true">ⓘ </span>
      {children}
    </p>
  );
}

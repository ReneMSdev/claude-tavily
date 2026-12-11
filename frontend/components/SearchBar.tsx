"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

interface Props {
  initialQuery?: string;
  autoFocus?: boolean;
  compact?: boolean;
}

export default function SearchBar({ initialQuery = "", autoFocus = false, compact = false }: Props) {
  const router = useRouter();
  const [value, setValue] = useState(initialQuery);
  const inputRef = useRef<HTMLInputElement>(null);

  // Keep the box in sync when navigating between searches (back/forward).
  useEffect(() => setValue(initialQuery), [initialQuery]);

  // "/" focuses the search box, like Google.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement !== inputRef.current) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = value.trim();
    if (!q) return;
    router.push(`/search?q=${encodeURIComponent(q)}`);
  };

  return (
    <form onSubmit={submit} className={`search-form ${compact ? "compact" : ""}`} role="search">
      <div className="search-box">
        <svg className="search-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" />
        </svg>
        <input
          ref={inputRef}
          type="text"
          name="q"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus={autoFocus}
          autoComplete="off"
          maxLength={400}
          aria-label="Search"
        />
        {value && (
          <button
            type="button"
            className="clear-btn"
            aria-label="Clear"
            onClick={() => {
              setValue("");
              inputRef.current?.focus();
            }}
          >
            ×
          </button>
        )}
      </div>
      {!compact && (
        <div className="search-buttons">
          <button type="submit">Tavily Search</button>
        </div>
      )}
    </form>
  );
}

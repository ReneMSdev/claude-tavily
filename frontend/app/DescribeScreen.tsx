"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { BusinessProfile, ProfileResponse } from "../../shared/types";
import AppHeader from "@/components/AppHeader";
import { callApi } from "@/lib/api";
import { appHref, looksLikeAddress } from "@/lib/profile-url";

const EXAMPLES = [
  "Late-night taco spot with beer, about 1,200 sq ft, under $8k a month rent, mostly students",
  "Quiet specialty coffee shop for remote workers, 900 sq ft, $5k a month max, open early",
  "Cocktail bar with live music on weekends, 2,000 sq ft, $15k a month",
  "1500 S Lamar Blvd",
];

/**
 * Screen 1: one box. A description goes straight to the map; an address goes
 * straight to the site report. Corrections happen later in the profile bar.
 */
export default function DescribeScreen({ initialProfile }: { initialProfile: BusinessProfile | null }) {
  const router = useRouter();
  const [text, setText] = useState(initialProfile?.description ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isAddress = looksLikeAddress(text);

  async function go(e?: React.FormEvent) {
    e?.preventDefault();
    const t = text.trim();
    if (!t || loading) return;
    if (looksLikeAddress(t)) {
      router.push(appHref("/site", initialProfile, t));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await callApi<ProfileResponse>("/api/profile", { description: t });
      router.push(appHref("/areas", res.profile, null, res.assumptions));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setLoading(false);
    }
  }

  return (
    <div className="app">
      <AppHeader current={1} profile={initialProfile} />
      <section className="band hero">
        <form className="wrap stack" style={{ gap: 18, maxWidth: 900 }} onSubmit={go}>
          <label htmlFor="biz" className="display describe-title">
            What business do you want to open in Austin?
          </label>
          <p className="muted" style={{ margin: 0 }}>
            Describe it in one sentence, or paste an address you&apos;re looking at.
          </p>
          <div className="one-box">
            <textarea
              id="biz"
              className="textarea"
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Late-night taco spot with beer, ~1,200 sq ft, under $8k a month, mostly students"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) go(e);
              }}
              aria-describedby="biz-hint"
            />
            <button type="submit" className="btn" disabled={loading || !text.trim()}>
              {loading ? "Reading…" : isAddress ? "Check address ›" : "Find the best areas ›"}
            </button>
          </div>
          <p id="biz-hint" className="small muted" style={{ margin: 0 }} aria-live="polite">
            {loading
              ? "Reading your description…"
              : isAddress
                ? "Looks like an address: we'll open its site report."
                : "Press Enter. You can fix anything we misread on the next screen."}
          </p>
          <ul className="examples" aria-label="Examples">
            {EXAMPLES.map((ex) => (
              <li key={ex}>
                <button type="button" className="example" onClick={() => setText(ex)}>
                  {ex}
                </button>
              </li>
            ))}
          </ul>
          {error && (
            <div className="error-box" role="alert">
              <p>Couldn&apos;t read that: {error}</p>
              <button type="button" className="btn btn-small" onClick={() => go()}>
                Retry
              </button>
            </div>
          )}
        </form>
      </section>
    </div>
  );
}

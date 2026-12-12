"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type {
  BusinessProfile,
  BusinessType,
  CustomerSegment,
  Hours,
  MustHave,
  ProfileResponse,
} from "../../shared/types";
import AppHeader from "@/components/AppHeader";
import { callApi } from "@/lib/api";
import { BUSINESS_TYPES, CUSTOMERS, HOURS, MUST_HAVES } from "@/lib/format";
import { appHref } from "@/lib/profile-url";

const EXAMPLES = [
  "Late-night taco spot with beer, about 1,200 sq ft, under $8k a month rent, mostly students",
  "Quiet specialty coffee shop for remote workers, 900 sq ft, $5k a month max, open early",
  "Cocktail bar with live music on weekends, 2,000 sq ft, $15k a month, $250k to start",
];

export default function DescribeScreen({ initialProfile }: { initialProfile: BusinessProfile | null }) {
  const router = useRouter();
  const [text, setText] = useState(initialProfile?.description ?? "");
  const [profile, setProfile] = useState<BusinessProfile | null>(initialProfile);
  const [assumptions, setAssumptions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAddress, setShowAddress] = useState(false);
  const [address, setAddress] = useState("");

  async function understand(e?: React.FormEvent) {
    e?.preventDefault();
    if (!text.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await callApi<ProfileResponse>("/api/profile", { description: text.trim() });
      setProfile(res.profile);
      setAssumptions(res.assumptions);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  const update = (patch: Partial<BusinessProfile>) => setProfile((p) => (p ? { ...p, ...patch } : p));
  const toggle = <T extends string>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const numOrNull = (v: string) => (v.trim() === "" ? null : Math.max(0, Number(v)));

  function goAddress(e: React.FormEvent) {
    e.preventDefault();
    if (address.trim()) router.push(appHref("/site", profile, address.trim()));
  }

  return (
    <div className="app">
      <AppHeader current={1} profile={profile} />

      <section className="band">
        <form className="wrap stack" onSubmit={understand}>
          <label htmlFor="biz" className="display describe-title">
            What business do you want to open in Austin?
          </label>
          <div className="row" style={{ alignItems: "stretch" }}>
            <textarea
              id="biz"
              className="textarea"
              rows={2}
              style={{ flex: "1 1 520px" }}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Describe it in one sentence: what it is, size, rent budget, who it's for"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) understand(e);
              }}
            />
            <button type="submit" className="btn" disabled={loading || !text.trim()}>
              {loading ? "Reading…" : profile ? "Read it again" : "Continue"}
            </button>
          </div>
          <div className="stack" style={{ gap: 6 }}>
            <span className="small muted">Or try an example:</span>
            <ul className="examples">
              {EXAMPLES.map((ex) => (
                <li key={ex}>
                  <button type="button" className="example" onClick={() => setText(ex)}>
                    {ex}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          {error && (
            <div className="error-box" role="alert">
              <p>Couldn&apos;t read that: {error}</p>
              <button type="button" className="btn btn-small" onClick={() => understand()}>
                Retry
              </button>
            </div>
          )}
          <p aria-live="polite" className="sr-only">
            {loading ? "Reading your description" : profile ? "Profile ready. Check the fields below." : ""}
          </p>
        </form>
      </section>

      {profile && (
        <section className="band mint">
          <div className="wrap stack">
            <h2>We understood</h2>
            <div className="card stack">
              <div className="profile-grid">
                <label className="field">
                  <span>Business type</span>
                  <select
                    className="select"
                    value={profile.businessType}
                    onChange={(e) => update({ businessType: e.target.value as BusinessType })}
                  >
                    {Object.entries(BUSINESS_TYPES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>In your words</span>
                  <input
                    className="input"
                    value={profile.businessLabel}
                    onChange={(e) => update({ businessLabel: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Price point</span>
                  <select
                    className="select"
                    value={profile.pricePoint}
                    onChange={(e) => update({ pricePoint: Number(e.target.value) as 1 | 2 | 3 })}
                  >
                    <option value={1}>$ (low)</option>
                    <option value={2}>$$ (mid)</option>
                    <option value={3}>$$$ (high)</option>
                  </select>
                </label>
                <label className="field">
                  <span>Space (sq ft)</span>
                  <input
                    className="input"
                    type="number"
                    min={100}
                    step={50}
                    value={profile.sqft}
                    onChange={(e) => update({ sqft: Math.max(0, Number(e.target.value)) })}
                  />
                </label>
                <label className="field">
                  <span>Max rent ($ a month)</span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    step={250}
                    value={profile.maxMonthlyRentUSD ?? ""}
                    placeholder="Not set"
                    onChange={(e) => update({ maxMonthlyRentUSD: numOrNull(e.target.value) })}
                  />
                </label>
                <label className="field">
                  <span>Startup budget ($)</span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    step={5000}
                    value={profile.startupBudgetUSD ?? ""}
                    placeholder="Not set"
                    onChange={(e) => update({ startupBudgetUSD: numOrNull(e.target.value) })}
                  />
                </label>
                <label className="field">
                  <span>Hours</span>
                  <select
                    className="select"
                    value={profile.hours}
                    onChange={(e) => update({ hours: e.target.value as Hours })}
                  >
                    {Object.entries(HOURS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="check" style={{ alignSelf: "end" }}>
                  <input
                    type="checkbox"
                    checked={profile.alcohol}
                    onChange={(e) => update({ alcohol: e.target.checked })}
                  />
                  Sells alcohol
                </label>
              </div>

              <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 8 }}>
                <legend className="small muted">Customers</legend>
                <div className="row" style={{ gap: 6 }}>
                  {(Object.entries(CUSTOMERS) as [CustomerSegment, string][]).map(([k, v]) => (
                    <label key={k} className="check">
                      <input
                        type="checkbox"
                        checked={profile.customers.includes(k)}
                        onChange={() => update({ customers: toggle(profile.customers, k) })}
                      />
                      {v}
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 8 }}>
                <legend className="small muted">Must-haves</legend>
                <div className="row" style={{ gap: 6 }}>
                  {(Object.entries(MUST_HAVES) as [MustHave, string][]).map(([k, v]) => (
                    <label key={k} className="check">
                      <input
                        type="checkbox"
                        checked={profile.mustHaves.includes(k)}
                        onChange={() => update({ mustHaves: toggle(profile.mustHaves, k) })}
                      />
                      {v}
                    </label>
                  ))}
                </div>
              </fieldset>

              {assumptions.length > 0 && (
                <div className="note">
                  <strong>We assumed:</strong>
                  <ul style={{ margin: "4px 0 0", paddingLeft: 20 }}>
                    {assumptions.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                  Change any field above if that&apos;s wrong.
                </div>
              )}
            </div>

            <div className="row">
              <button type="button" className="btn" onClick={() => router.push(appHref("/areas", profile))}>
                Find the best areas
              </button>
              <button
                type="button"
                className="btn secondary"
                aria-expanded={showAddress}
                onClick={() => setShowAddress((s) => !s)}
              >
                I have an address ▸
              </button>
            </div>
          </div>
        </section>
      )}

      {(showAddress || !profile) && (
        <section className="band">
          <form className="wrap row" onSubmit={goAddress} style={{ alignItems: "end" }}>
            <label className="field" style={{ flex: "1 1 360px" }}>
              <span>{profile ? "Address in Austin" : "Already have an address? Check it directly"}</span>
              <input
                className="input"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="1500 S Lamar Blvd"
                autoComplete="street-address"
              />
            </label>
            <button type="submit" className="btn" disabled={!address.trim()}>
              Check this address
            </button>
          </form>
        </section>
      )}
    </div>
  );
}

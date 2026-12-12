"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { BusinessProfile, BusinessType, CustomerSegment, Hours, MustHave } from "../../shared/types";
import { BUSINESS_TYPES, CUSTOMERS, HOURS, MUST_HAVES, usdShort } from "@/lib/format";
import { appHref, type AppPath } from "@/lib/profile-url";

type Key = "type" | "price" | "sqft" | "rent" | "alcohol" | "hours" | "customers" | "mustHaves";

/**
 * The profile as editable chips. Clicking a chip opens a small editor; applying
 * it puts the new profile in the URL, which reruns the current screen.
 */
export default function ProfileBar({
  profile,
  path,
  address,
  notes,
}: {
  profile: BusinessProfile;
  path: AppPath;
  address?: string | null;
  notes: string[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState<Key | null>(null);
  const [draft, setDraft] = useState<BusinessProfile>(profile);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => setDraft(profile), [profile]);

  // Close the editor on Escape or a click outside the bar.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    const onClick = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  const apply = (next: BusinessProfile) => {
    setOpen(null);
    router.push(appHref(path, next, address, notes));
  };
  const toggle = <T extends string>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const chips: { key: Key; text: string; editor: ReactNode }[] = [
    {
      key: "type",
      text: profile.businessLabel || BUSINESS_TYPES[profile.businessType],
      editor: (
        <>
          <label className="field">
            <span>Business type</span>
            <select
              className="select"
              value={draft.businessType}
              onChange={(e) => setDraft({ ...draft, businessType: e.target.value as BusinessType })}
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
            <input className="input" value={draft.businessLabel} onChange={(e) => setDraft({ ...draft, businessLabel: e.target.value })} />
          </label>
        </>
      ),
    },
    {
      key: "sqft",
      text: `${profile.sqft.toLocaleString("en-US")} sq ft`,
      editor: (
        <label className="field">
          <span>Space (sq ft)</span>
          <input
            className="input"
            type="number"
            min={100}
            step={50}
            value={draft.sqft}
            onChange={(e) => setDraft({ ...draft, sqft: Math.max(0, Number(e.target.value)) })}
          />
        </label>
      ),
    },
    {
      key: "rent",
      text: profile.maxMonthlyRentUSD ? `≤ ${usdShort(profile.maxMonthlyRentUSD)}/mo rent` : "Any rent",
      editor: (
        <label className="field">
          <span>Max rent ($ a month, empty for any)</span>
          <input
            className="input"
            type="number"
            min={0}
            step={250}
            value={draft.maxMonthlyRentUSD ?? ""}
            onChange={(e) =>
              setDraft({ ...draft, maxMonthlyRentUSD: e.target.value.trim() === "" ? null : Math.max(0, Number(e.target.value)) })
            }
          />
        </label>
      ),
    },
    {
      key: "price",
      text: "$".repeat(profile.pricePoint),
      editor: (
        <label className="field">
          <span>Price point</span>
          <select
            className="select"
            value={draft.pricePoint}
            onChange={(e) => setDraft({ ...draft, pricePoint: Number(e.target.value) as 1 | 2 | 3 })}
          >
            <option value={1}>$ (low)</option>
            <option value={2}>$$ (mid)</option>
            <option value={3}>$$$ (high)</option>
          </select>
        </label>
      ),
    },
    {
      key: "alcohol",
      text: profile.alcohol ? "Alcohol" : "No alcohol",
      editor: (
        <label className="check">
          <input type="checkbox" checked={draft.alcohol} onChange={(e) => setDraft({ ...draft, alcohol: e.target.checked })} />
          Sells alcohol
        </label>
      ),
    },
    {
      key: "hours",
      text: HOURS[profile.hours],
      editor: (
        <label className="field">
          <span>Hours</span>
          <select className="select" value={draft.hours} onChange={(e) => setDraft({ ...draft, hours: e.target.value as Hours })}>
            {Object.entries(HOURS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      ),
    },
    {
      key: "customers",
      text: profile.customers.length ? profile.customers.map((c) => CUSTOMERS[c]).join(", ") : "Any customers",
      editor: (
        <fieldset className="chip-fieldset">
          <legend>Customers</legend>
          {(Object.entries(CUSTOMERS) as [CustomerSegment, string][]).map(([k, v]) => (
            <label key={k} className="check">
              <input
                type="checkbox"
                checked={draft.customers.includes(k)}
                onChange={() => setDraft({ ...draft, customers: toggle(draft.customers, k) })}
              />
              {v}
            </label>
          ))}
        </fieldset>
      ),
    },
    {
      key: "mustHaves",
      text: profile.mustHaves.length ? profile.mustHaves.map((m) => MUST_HAVES[m]).join(", ") : "No must-haves",
      editor: (
        <fieldset className="chip-fieldset">
          <legend>Must-haves</legend>
          {(Object.entries(MUST_HAVES) as [MustHave, string][]).map(([k, v]) => (
            <label key={k} className="check">
              <input
                type="checkbox"
                checked={draft.mustHaves.includes(k)}
                onChange={() => setDraft({ ...draft, mustHaves: toggle(draft.mustHaves, k) })}
              />
              {v}
            </label>
          ))}
        </fieldset>
      ),
    },
  ];

  return (
    <div className="profile-bar" ref={barRef}>
      <span className="muted">Your business:</span>
      <ul className="chips" aria-label="Business profile. Select a chip to change it.">
        {chips.map((c) => (
          <li key={c.key} className="chip-wrap">
            <button
              type="button"
              className={`chip chip-btn ${open === c.key ? "active" : ""}`}
              aria-expanded={open === c.key}
              onClick={() => {
                setDraft(profile);
                setOpen((o) => (o === c.key ? null : c.key));
              }}
            >
              {c.text} <span aria-hidden="true">✎</span>
            </button>
            {open === c.key && (
              <form
                className="chip-pop"
                onSubmit={(e) => {
                  e.preventDefault();
                  apply(draft);
                }}
              >
                {c.editor}
                <div className="row" style={{ gap: 8 }}>
                  <button type="submit" className="btn btn-small">
                    Apply
                  </button>
                  <button type="button" className="btn btn-small secondary" onClick={() => setOpen(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </li>
        ))}
      </ul>
      {notes.length > 0 && (
        <details className="assumed">
          <summary>
            <span aria-hidden="true">ⓘ </span>
            {notes.length === 1 ? "1 thing we assumed" : `${notes.length} things we assumed`}
          </summary>
          <ul>
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          <span className="muted">Click a chip to change it.</span>
        </details>
      )}
    </div>
  );
}

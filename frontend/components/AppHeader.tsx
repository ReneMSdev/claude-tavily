import Link from "next/link";
import type { BusinessProfile } from "../../shared/types";
import { appHref } from "@/lib/profile-url";
import { profileChips } from "@/lib/format";

type Step = 1 | 2 | 3 | 4;

const STEPS: { n: Step; label: string; path: "/" | "/areas" | "/site" | "/plan" }[] = [
  { n: 1, label: "Describe", path: "/" },
  { n: 2, label: "Where", path: "/areas" },
  { n: 3, label: "Site", path: "/site" },
  { n: 4, label: "Plan", path: "/plan" },
];

/** Brand, the 1–4 stepper, and (on screens 2–4) the profile bar. */
export default function AppHeader({
  current,
  profile,
  address,
}: {
  current: Step;
  profile: BusinessProfile | null;
  address?: string | null;
}) {
  // A step is reachable once its inputs exist.
  const reachable = (n: Step) =>
    n === 1 || (n === 2 && !!profile) || (n === 3 && !!address) || (n === 4 && !!profile);

  return (
    <>
      <header className="app-header">
        <Link href={appHref("/", profile)} className="brand">
          Austin site check
        </Link>
        <nav aria-label="Steps">
          <ol className="stepper">
            {STEPS.map((s) => {
              const label = (
                <>
                  <span aria-hidden="true">{s.n}</span> {s.label}
                </>
              );
              if (s.n === current)
                return (
                  <li key={s.n} className="step current" aria-current="step">
                    {label}
                  </li>
                );
              return (
                <li key={s.n} className="step">
                  {reachable(s.n) ? (
                    <Link href={appHref(s.path, profile, s.n >= 3 ? address : null)}>{label}</Link>
                  ) : (
                    <span className="step-disabled">{label}</span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      </header>
      {current > 1 && profile && (
        <div className="profile-bar">
          <span className="muted">Your business:</span>
          <ul className="chips" aria-label="Business profile">
            {profileChips(profile).map((c) => (
              <li key={c} className="chip">
                {c}
              </li>
            ))}
          </ul>
          <Link href={appHref("/", profile)} className="edit-link">
            Edit ✎
          </Link>
        </div>
      )}
    </>
  );
}

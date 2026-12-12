import Link from "next/link";
import type { BusinessProfile } from "../../shared/types";
import { appHref, type AppPath } from "@/lib/profile-url";
import ProfileBar from "./ProfileBar";

type Step = 1 | 2 | 3 | 4;

const STEPS: { n: Step; label: string; path: AppPath }[] = [
  { n: 1, label: "Describe", path: "/" },
  { n: 2, label: "Where", path: "/areas" },
  { n: 3, label: "Site", path: "/site" },
  { n: 4, label: "Plan", path: "/plan" },
];

/** Brand, the 1–4 stepper, and (on screens 2–4) the editable profile bar. */
export default function AppHeader({
  current,
  profile,
  address,
  notes = [],
  layers = null,
}: {
  current: Step;
  profile: BusinessProfile | null;
  address?: string | null;
  notes?: string[];
  /** Encoded map layer choices, kept when moving between Where and Site. */
  layers?: string | null;
}) {
  // A step is reachable once its inputs exist.
  const reachable = (n: Step) =>
    n === 1 || (n === 2 && !!profile) || (n === 3 && (!!address || !!profile)) || (n === 4 && !!profile);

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
                    <Link href={appHref(s.path, profile, s.n >= 3 ? address : null, notes, s.n <= 3 ? layers : null)}>{label}</Link>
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
        <ProfileBar profile={profile} path={STEPS[current - 1].path} address={address} notes={notes} />
      )}
    </>
  );
}

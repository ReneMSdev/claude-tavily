import type { Source } from "../../shared/types";

/** Small "Source" link next to a fact. The label shows on hover and focus. */
export default function SourceBadge({ sources }: { sources: Source[] | Source | undefined | null }) {
  const list = !sources ? [] : Array.isArray(sources) ? sources : [sources];
  if (list.length === 0) return null;
  return (
    <span className="sources">
      {list.map((s, i) => (
        <a
          key={`${s.url}-${i}`}
          href={s.url}
          target="_blank"
          rel="noreferrer"
          className={`source-badge ${s.kind === "estimate" ? "estimate" : ""}`}
          data-label={s.label}
        >
          {s.kind === "estimate" ? "Estimate" : "Source"}
          {list.length > 1 ? ` ${i + 1}` : ""}
          <span className="sr-only">: {s.label}</span>
        </a>
      ))}
    </span>
  );
}

import Link from "next/link";

const letters = [
  { ch: "T", color: "#4285f4" },
  { ch: "a", color: "#ea4335" },
  { ch: "v", color: "#fbbc05" },
  { ch: "i", color: "#4285f4" },
  { ch: "l", color: "#34a853" },
  { ch: "y", color: "#ea4335" },
];

export default function Logo({ size = "large" }: { size?: "large" | "small" }) {
  return (
    <Link href="/" className={`logo logo-${size}`} aria-label="Home">
      {letters.map((l, i) => (
        <span key={i} style={{ color: l.color }}>
          {l.ch}
        </span>
      ))}
    </Link>
  );
}

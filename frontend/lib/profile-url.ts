import type { BusinessProfile } from "../../shared/types";

/** Encodes a profile as base64url JSON for the `p` query param (docs/PLAN.md §2). */
export function encodeProfile(profile: BusinessProfile): string {
  const bytes = new TextEncoder().encode(JSON.stringify(profile));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Decodes the `p` query param. Returns null if it's missing or malformed. */
export function decodeProfile(p: string | null | undefined): BusinessProfile | null {
  if (!p) return null;
  try {
    const b64 = p.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const obj = JSON.parse(new TextDecoder().decode(bytes));
    return obj && typeof obj.businessType === "string" ? (obj as BusinessProfile) : null;
  } catch {
    return null;
  }
}

/** Builds an app URL with the profile (and optional address) in the query string. */
export function appHref(
  path: "/" | "/areas" | "/site" | "/plan",
  profile: BusinessProfile | null,
  address?: string | null,
): string {
  const q = new URLSearchParams();
  if (address) q.set("address", address);
  if (profile) q.set("p", encodeProfile(profile));
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

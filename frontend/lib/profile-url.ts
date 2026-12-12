import type { BusinessProfile } from "../../shared/types";

export function toB64Url(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64Url(s: string): unknown {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
}

/** Encodes a profile as base64url JSON for the `p` query param (docs/PLAN.md §2). */
export const encodeProfile = (profile: BusinessProfile) => toB64Url(profile);

/** Decodes the `p` query param. Returns null if it's missing or malformed. */
export function decodeProfile(p: string | null | undefined): BusinessProfile | null {
  if (!p) return null;
  try {
    const obj = fromB64Url(p) as BusinessProfile | null;
    return obj && typeof obj.businessType === "string" ? obj : null;
  } catch {
    return null;
  }
}

/** Decodes the `n` query param: Claude's assumptions about the profile. */
export function decodeNotes(n: string | null | undefined): string[] {
  if (!n) return [];
  try {
    const v = fromB64Url(n);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export type AppPath = "/" | "/areas" | "/site" | "/plan";

/** Builds an app URL with the profile (and optional address and assumptions) in the query string. */
export function appHref(
  path: AppPath,
  profile: BusinessProfile | null,
  address?: string | null,
  notes?: string[] | null,
  /** Encoded map layer choices (lib/layers.ts encodeLayers), carried from the map to the site list. */
  layers?: string | null,
): string {
  const q = new URLSearchParams();
  if (address) q.set("address", address);
  if (profile) q.set("p", encodeProfile(profile));
  if (notes && notes.length) q.set("n", toB64Url(notes));
  if (layers) q.set("l", layers);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

/** True if the text looks like a street address rather than a business description. */
export function looksLikeAddress(text: string): boolean {
  const t = text.trim();
  return /^\d{1,6}[A-Za-z]?\s+[A-Za-z0-9.'-]+(\s+[A-Za-z0-9.'#-]+){0,6}(,.*)?$/.test(t) && t.split(/\s+/).length <= 9 && !/sq\s*ft|\$|rent/i.test(t);
}

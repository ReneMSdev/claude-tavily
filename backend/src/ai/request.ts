// Owner: B. Request parsing for the intelligence routes.
import type { Request } from "express";
import type { BusinessProfile } from "../../../shared/types.js";
import { HttpError } from "../lib/http.js";
import { BusinessProfileInput } from "./schemas.js";

export function readProfile(req: Request): BusinessProfile {
  const parsed = BusinessProfileInput.safeParse((req.body as { profile?: unknown } | undefined)?.profile);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpError(400, `Invalid profile: ${issue?.path.join(".") || "profile"} ${issue?.message ?? ""}`.trim());
  }
  return parsed.data;
}

export function readAddress(req: Request, required: boolean): string | undefined {
  const raw = (req.body as { address?: unknown } | undefined)?.address;
  if (raw === undefined || raw === null || raw === "") {
    if (required) throw new HttpError(400, "Missing 'address'.");
    return undefined;
  }
  if (typeof raw !== "string" || raw.trim().length > 300) throw new HttpError(400, "'address' must be a string under 300 characters.");
  return raw.trim();
}

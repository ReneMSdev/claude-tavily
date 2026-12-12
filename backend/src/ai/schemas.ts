// Owner: B. Zod schemas for (1) what Claude must return and (2) validating requests.
import { z } from "zod";
import type { BusinessProfile, ReasonCategory } from "../../../shared/types.js";

const businessType = z.enum(["cafe", "restaurant", "bar", "food_truck", "salon", "retail", "fitness", "other"]);
const hours = z.enum(["day", "evening", "late_night"]);
const customer = z.enum(["students", "families", "office_workers", "tourists", "nightlife", "residents"]);
const mustHave = z.enum(["parking", "kitchen_hood", "drive_thru", "patio", "ground_floor", "near_transit"]);

// ── Requests ────────────────────────────────────────────────────────────────

/** Validates a BusinessProfile coming from the browser. */
export const BusinessProfileInput = z.object({
  description: z.string().max(1000),
  businessType,
  businessLabel: z.string().max(120),
  pricePoint: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  sqft: z.number().positive().max(100_000),
  startupBudgetUSD: z.number().nonnegative().nullable(),
  maxMonthlyRentUSD: z.number().nonnegative().nullable(),
  alcohol: z.boolean(),
  hours,
  customers: z.array(customer).max(6),
  mustHaves: z.array(mustHave).max(6),
  preferredAreas: z.array(z.string().max(80)).max(10),
});
// Compile-time check that the validator matches the shared type.
const _profileMatches: BusinessProfile = {} as z.infer<typeof BusinessProfileInput>;
void _profileMatches;

// ── Claude outputs ──────────────────────────────────────────────────────────
// Kept simple (no min/max) so they work with structured outputs. Values are
// range-checked in code after parsing.

export const ProfileOutput = z.object({
  businessType,
  businessLabel: z.string().describe("Short human wording, e.g. 'late-night taco spot'"),
  pricePoint: z.number().int().describe("1 = $, 2 = $$, 3 = $$$"),
  sqft: z.number().describe("Square feet. If not stated, a typical size for this business"),
  startupBudgetUSD: z.number().nullable().describe("Null if not stated"),
  maxMonthlyRentUSD: z.number().nullable().describe("Null if not stated"),
  alcohol: z.boolean(),
  hours,
  customers: z.array(customer),
  mustHaves: z.array(mustHave),
  preferredAreas: z.array(z.string()),
  assumptions: z.array(z.string()).describe("Each value you guessed rather than read, in plain words"),
});

const reasonCategory = z.enum([
  "rent_or_lease",
  "safety",
  "parking_access",
  "foot_traffic",
  "competition",
  "construction",
  "health_violations",
  "owner_personal",
  "pandemic",
  "unknown",
]);
const _reasonMatches: ReasonCategory = "" as z.infer<typeof reasonCategory>;
void _reasonMatches;

const reason = z.object({
  category: reasonCategory,
  whoSaid: z.enum(["owner", "news", "customers", "city_data"]),
  evidence: z.string().describe("Exact quote from the source, under 40 words"),
  confidence: z.enum(["stated", "implied", "speculation"]),
  sourceUrl: z.string().describe("URL of the page the quote came from; must be one of the provided URLs"),
});

export const ClosureReasonsOutput = z.object({
  businesses: z.array(
    z.object({
      businessName: z.string(),
      foundCoverage: z.boolean().describe("False if none of the pages are about this business at this address"),
      reasons: z.array(reason),
    }),
  ),
});

export const AreaClosuresOutput = z.object({
  closures: z.array(
    z.object({
      businessName: z.string(),
      address: z.string().nullable(),
      reasons: z.array(reason),
    }),
  ),
});

export const PermitsOutput = z.object({
  steps: z.array(
    z.object({
      id: z.string().describe("kebab-case, unique, e.g. 'sales-tax-permit'"),
      title: z.string(),
      agency: z.enum(["city", "county", "state", "federal"]),
      agencyName: z.string(),
      phase: z.number().int().describe("1 register the business, 2 space and building, 3 operating permits, 4 final inspections"),
      feeMinUSD: z.number().nullable(),
      feeMaxUSD: z.number().nullable(),
      weeksMin: z.number().nullable(),
      weeksMax: z.number().nullable(),
      dependsOn: z.array(z.string()),
      documents: z.array(z.string()),
      plainLanguage: z.string().describe("8th-grade reading level, 1–2 sentences"),
      onlyIf: z
        .enum(["always", "alcohol", "food", "signage", "change_of_use", "construction", "music"])
        .describe("When this step applies"),
      sourceUrl: z.string().describe("Official page for this step; must be one of the provided URLs"),
    }),
  ),
});

export const CostEstimatesOutput = z.object({
  startup: z.array(z.object({ label: z.string(), minUSD: z.number(), maxUSD: z.number(), basis: z.string() })),
  monthly: z.array(z.object({ label: z.string(), minUSD: z.number(), maxUSD: z.number(), basis: z.string() })),
});

export const TipsOutput = z.object({
  tips: z.array(
    z.object({
      title: z.string(),
      detail: z.string(),
      evidence: z.string().describe("The specific fact from the input this tip rests on"),
    }),
  ),
});

export const SummariesOutput = z.object({
  summaries: z.array(z.object({ id: z.string(), summary: z.string() })),
});

export const WeekEstimatesOutput = z.object({
  estimates: z.array(
    z.object({
      id: z.string(),
      weeksMin: z.number().nullable().describe("Typical minimum, in weeks. Null if you don't know."),
      weeksMax: z.number().nullable().describe("Typical maximum, in weeks. Null if you don't know."),
    }),
  ),
});

export const PreferredAreasOutput = z.object({
  areaIds: z.array(z.string()).describe("Ids of the areas that match the user's preferred places; empty if none"),
});

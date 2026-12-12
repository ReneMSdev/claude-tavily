// Owner: A (Data). Google Places (New) nearby search, used to add ratings, review counts,
// price level and opening hours to competitors. Optional: without GOOGLE_PLACES_API_KEY
// (or with AI_OFFLINE=1) it returns [] and the competition section uses open data only.
import type { BusinessType, LatLng, Source } from "../../../shared/types.js";
import { DAY_MS, cacheGet, cacheSet } from "../lib/cache.js";
import { AI_OFFLINE } from "../lib/env.js";
import { chargeAiCall } from "../lib/limits.js";
import { today } from "./opendata.js";

export interface Place {
  id: string;
  name: string;
  location: LatLng;
  rating: number | null;
  reviewCount: number | null;
  priceLevel: 1 | 2 | 3 | 4 | null;
  openLate: boolean | null; // open after 10pm on any day
  status: "open" | "closed_permanently";
  mapsUrl: string;
}

const PLACE_TYPES: Partial<Record<BusinessType, string[]>> = {
  cafe: ["cafe", "coffee_shop"],
  restaurant: ["restaurant"],
  food_truck: ["restaurant"],
  bar: ["bar"],
  salon: ["beauty_salon", "hair_salon"],
  retail: ["store"],
  fitness: ["gym"],
};

const PRICE: Record<string, Place["priceLevel"]> = {
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

interface Period {
  open: { day: number; hour: number };
  close?: { day: number; hour: number };
}

/** True if any day closes at 10pm or later (or after midnight). Null when hours are unknown. */
function openLate(periods: Period[] | undefined): boolean | null {
  if (!periods?.length) return null;
  return periods.some((p) => !p.close || p.close.day !== p.open.day || p.close.hour >= 22);
}

export const placesSource = (): Source => ({
  label: "Google Places (ratings, reviews, hours)",
  url: "https://developers.google.com/maps/documentation/places/web-service",
  kind: "api",
  retrievedAt: today(),
});

export async function nearbyPlaces(center: LatLng, type: BusinessType, radiusM = 800): Promise<Place[]> {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  const includedTypes = PLACE_TYPES[type];
  if (!key || AI_OFFLINE || !includedTypes) return [];

  const cacheKey = { lat: center.lat.toFixed(5), lng: center.lng.toFixed(5), includedTypes, radiusM };
  const hit = await cacheGet<Place[]>("places-nearby", cacheKey, 30 * DAY_MS);
  if (hit) return hit;

  chargeAiCall(); // paid API: counts toward the same spending limits
  const res = await fetch("https://places.googleapis.com/v1/places:searchNearby", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask":
        "places.id,places.displayName,places.location,places.rating,places.userRatingCount,places.priceLevel,places.regularOpeningHours.periods,places.businessStatus,places.googleMapsUri",
    },
    body: JSON.stringify({
      includedTypes,
      maxResultCount: 20,
      rankPreference: "DISTANCE",
      locationRestriction: { circle: { center: { latitude: center.lat, longitude: center.lng }, radius: radiusM } },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Google Places ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as {
    places?: {
      id: string;
      displayName?: { text: string };
      location: { latitude: number; longitude: number };
      rating?: number;
      userRatingCount?: number;
      priceLevel?: string;
      regularOpeningHours?: { periods?: Period[] };
      businessStatus?: string;
      googleMapsUri?: string;
    }[];
  };
  const places: Place[] = (data.places ?? []).map((p) => ({
    id: p.id,
    name: p.displayName?.text ?? "Unnamed",
    location: { lat: p.location.latitude, lng: p.location.longitude },
    rating: p.rating ?? null,
    reviewCount: p.userRatingCount ?? null,
    priceLevel: (p.priceLevel && PRICE[p.priceLevel]) || null,
    openLate: openLate(p.regularOpeningHours?.periods),
    status: p.businessStatus === "CLOSED_PERMANENTLY" ? "closed_permanently" : "open",
    mapsUrl: p.googleMapsUri ?? `https://www.google.com/maps/place/?q=place_id:${p.id}`,
  }));
  await cacheSet("places-nearby", cacheKey, places);
  return places;
}

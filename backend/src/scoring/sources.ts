// Owner: B. Sources cited for factors computed from data/areas.json.
import type { Factor, Source } from "../../../shared/types.js";

const today = () => new Date().toISOString().slice(0, 10);

const src = (label: string, url: string, kind: Source["kind"] = "open_data"): Source => ({
  label,
  url,
  kind,
  retrievedAt: today(),
});

export const SOURCES = {
  census: () => src("US Census ACS 5-year (Census Reporter)", "https://censusreporter.org/"),
  lehd: () => src("US Census LEHD workplace data", "https://lehd.ces.census.gov/data/"),
  crime: () => src("Austin Police NIBRS offenses", "https://data.austintexas.gov/d/i7fg-wrk5"),
  inspections: () => src("Austin food establishment inspections", "https://data.austintexas.gov/d/ecmv-9xxi"),
  salesTax: () => src("Texas Comptroller sales tax locations", "https://data.texas.gov/d/3kx8-uryv"),
  places: () => src("Google Places", "https://developers.google.com/maps/documentation/places/web-service", "api"),
  transit: () => src("CapMetro GTFS", "https://www.capmetro.org/developertools"),
  rent: () => src("Austin retail broker reports (see data/rent.json)", "https://www.matthews.com/insights/austin-retail-q2-2026", "web"),
  estimate: () => src("Our estimate from the data above", "https://github.com/ReneMSdev/claude-tavily/blob/main/docs/VARIABLES.md", "estimate"),
  sample: () => src("Sample data, not real", "https://github.com/ReneMSdev/claude-tavily/blob/main/shared/mocks", "estimate"),
};

/** Sources for each factor when it's computed from area features. */
export const AREA_FACTOR_SOURCES: Partial<Record<Factor, () => Source[]>> = {
  daytime_workers: () => [SOURCES.lehd()],
  residents: () => [SOURCES.census()],
  income_fit: () => [SOURCES.census()],
  growth: () => [SOURCES.census()],
  foot_traffic_estimate: () => [SOURCES.estimate(), SOURCES.census()],
  competition_gap: () => [SOURCES.places()],
  safety: () => [SOURCES.crime()],
  closure_rate: () => [SOURCES.salesTax()],
  rent_affordability: () => [SOURCES.rent()],
};

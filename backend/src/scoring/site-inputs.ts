// Owner: B. Collects the site report sections for one address by calling our own
// /api/site/* endpoints. That keeps scoring independent of how A implements them:
// real, mocked, or partly missing all work.
import type { AreaContext, BusinessProfile, Site, SiteCompetition, SiteHistory } from "../../../shared/types.js";
import { tryGetInternal } from "../lib/http.js";
import { loadAreas } from "./data.js";
import { type SiteInputs, areaStats } from "./factors.js";

export async function loadSiteInputs(address: string, profile: BusinessProfile): Promise<SiteInputs> {
  const a = encodeURIComponent(address);
  const t = encodeURIComponent(profile.businessType);
  const [site, history, area, competition] = await Promise.all([
    tryGetInternal<Site>(`/api/site?address=${a}&type=${t}`),
    tryGetInternal<SiteHistory>(`/api/site/history?address=${a}`),
    tryGetInternal<AreaContext>(`/api/site/area?address=${a}`),
    tryGetInternal<SiteCompetition>(`/api/site/competition?address=${a}&type=${t}`),
  ]);

  let tract: SiteInputs["tract"] = null;
  if (site?.censusTract) {
    try {
      const { areas, sample } = await loadAreas();
      const features = areas.find((x) => x.areaId === site.censusTract);
      if (features) tract = { features, stats: areaStats(areas), sample };
    } catch {
      // No area data yet: site-level factors only.
    }
  }
  return { site, history, area, competition, tract };
}

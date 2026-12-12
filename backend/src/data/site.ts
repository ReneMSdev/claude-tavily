// Owner: A (Data). GET /api/site?address=&type= → Site (geocoding + zoning).
import type { Request } from "express";
import type { BusinessType, Site, Zoning } from "../../../shared/types.js";
import { requireQuery } from "../lib/http.js";
import { AUSTIN, geocode, openDataSource, soql, soqlString } from "./opendata.js";

const ZONING = "nbzi-qabm";

// Simplified use table from the Austin Land Development Code (Title 25-2).
// Good enough to flag obvious problems; the note tells users to confirm.
const COMMERCIAL = ["GR", "CS", "CS-1", "CBD", "DMU", "CH", "W/LO", "TOD", "PUD", "MU", "ERC"];
const LIGHT = ["LR", "GO", "NO", "LO"];
const BAR_OK = ["CS-1", "CBD", "DMU", "CH"];

function allowsUse(base: string, type: BusinessType | undefined): Zoning["allowsUse"] {
  if (!type || type === "other") return "unknown";
  const b = base.toUpperCase();
  if (/^(SF|MF|RR|LA|SF-\d|MH|P$|AG|DR)/.test(b)) return "no";
  if (type === "bar") return BAR_OK.includes(b) ? "yes" : COMMERCIAL.includes(b) ? "conditional" : "no";
  if (type === "food_truck") return COMMERCIAL.includes(b) || LIGHT.includes(b) || b.startsWith("LI") ? "conditional" : "unknown";
  if (COMMERCIAL.includes(b)) return "yes";
  if (LIGHT.includes(b)) return "conditional";
  if (b.startsWith("LI") || b.startsWith("MI") || b === "IP") return type === "retail" || type === "fitness" ? "conditional" : "no";
  return "unknown";
}

export async function getSite(req: Request): Promise<Site> {
  const input = requireQuery(req, "address");
  const type = (typeof req.query.type === "string" ? req.query.type : undefined) as BusinessType | undefined;
  const g = await geocode(input);
  const source = openDataSource("City of Austin zoning by address", AUSTIN, ZONING);

  let zoning: Site["zoning"];
  try {
    const rows = await soql<{ zoning_ztype: string; base_zone: string; base_zone_category: string }>(AUSTIN, ZONING, {
      $where: `full_street_name = ${soqlString(g.street)}`,
      $limit: 5,
    });
    const r = rows[0];
    if (r) {
      const use = allowsUse(r.base_zone, type);
      const overlays = r.zoning_ztype.split("-").length > r.base_zone.split("-").length;
      zoning = {
        value: {
          code: r.zoning_ztype,
          baseZone: r.base_zone,
          baseZoneLabel: r.base_zone_category,
          allowsUse: use,
          note:
            use === "conditional"
              ? "May need a conditional use permit. Confirm with Austin Development Services."
              : overlays
                ? "Has overlay districts that can add conditions. Check the zoning ordinance."
                : undefined,
        },
        status: "ok",
        sources: [source],
      };
    } else {
      zoning = { value: null, status: "unavailable", sources: [source], note: "No zoning record for this exact address in the city's data." };
    }
  } catch {
    zoning = { value: null, status: "unavailable", sources: [source], note: "City zoning data didn't respond. Try again shortly." };
  }

  return {
    input,
    address: g.address,
    location: g.location,
    censusTract: g.censusTract,
    blockGroup: g.blockGroup,
    zoning,
  };
}

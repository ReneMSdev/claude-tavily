"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { CircleMarker, GeoJSON, MapContainer, Marker, TileLayer, Tooltip, useMap } from "react-leaflet";
import type { Feature, FeatureCollection } from "geojson";
import type { AreaScore, CandidateSite } from "../../shared/types";
import { LAYERS, shadeFor, type LayerState, viewValue } from "@/lib/layers";

const AUSTIN: [number, number] = [30.29, -97.74];
/** Travis County plus a margin. The map can't be panned outside it. */
const TRAVIS_BOUNDS: [[number, number], [number, number]] = [
  [29.98, -98.25],
  [30.66, -97.3],
];

const geoidOf = (f: Feature | undefined) => String(f?.properties?.GEOID ?? "");

export interface RankedArea {
  rank: number;
  score: AreaScore;
  value: number;
}

/**
 * Full-size Austin map. Census tracts shaded by the current view (combined fit or
 * one layer), numbered markers for the top areas, hover and select like a listings map.
 * Browser only (Leaflet reads window).
 */
export default function AreasMap({
  scores,
  layerState,
  ranked,
  hoverId,
  selectedId,
  onHover,
  onSelect,
  siteCounts,
  sites,
  hoverSite,
  onHoverSite,
  onPickSite,
}: {
  scores: AreaScore[];
  layerState: LayerState;
  ranked: RankedArea[];
  hoverId: string | null;
  selectedId: string | null;
  onHover: (id: string | null) => void;
  onSelect: (id: string | null) => void;
  /** Candidate addresses per tract, so tracts without a score can still be opened. */
  siteCounts: Record<string, number>;
  /** Addresses in the selected tract, shown as pins. */
  sites: CandidateSite[];
  hoverSite: string | null;
  onHoverSite: (address: string | null) => void;
  onPickSite: (site: CandidateSite) => void;
}) {
  const [tracts, setTracts] = useState<FeatureCollection | null>(null);
  const [tractsError, setTractsError] = useState(false);
  const geoRef = useRef<L.GeoJSON | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/austin-tracts.geojson")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((g: FeatureCollection) => !cancelled && setTracts(g))
      .catch(() => !cancelled && setTractsError(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const byId = useMemo(() => new Map(scores.map((s) => [s.areaId, s])), [scores]);

  // Latest values for Leaflet event handlers, which are bound once.
  const live = useRef({ byId, layerState, onHover, onSelect, siteCounts });
  live.current = { byId, layerState, onHover, onSelect, siteCounts };
  const openable = (id: string) => live.current.byId.has(id) || (live.current.siteCounts[id] ?? 0) > 0;

  const styleFor = (f: Feature | undefined): L.PathOptions => {
    const id = geoidOf(f);
    const s = byId.get(id);
    const v = s ? viewValue(s, layerState) : null;
    const emphasized = id === hoverId || id === selectedId;
    return {
      color: emphasized ? "#111" : v === null ? "#9aa5a0" : "#0f4a35",
      weight: emphasized ? 3 : v === null ? 0.6 : 0.8,
      fillColor: v === null ? "#ffffff" : shadeFor(v),
      fillOpacity: v === null ? 0.15 : 0.72,
      dashArray: v === null ? "2 3" : undefined,
    };
  };

  // Restyle in place when the view, weights or highlight change.
  useEffect(() => {
    geoRef.current?.setStyle((f) => styleFor(f as Feature));
    if (hoverId || selectedId) {
      geoRef.current?.eachLayer((l) => {
        const id = geoidOf((l as L.Polygon).feature as Feature);
        if (id === hoverId || id === selectedId) (l as L.Polygon).bringToFront();
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layerState, hoverId, selectedId, byId]);

  // Marker icons must stay the same object across hovers: a new icon replaces the marker's
  // DOM element under the cursor, so `mouseout` never fires and its tooltip stays open.
  const markerRefs = useRef(new Map<string, L.Marker>());
  const icons = useRef(new Map<string, L.DivIcon>());
  const iconFor = (rank: number, value: number) => {
    const key = `${rank}:${value}`;
    let icon = icons.current.get(key);
    if (!icon) {
      icon = L.divIcon({ className: "map-marker", html: `<span>${rank}</span><b>${value}</b>`, iconSize: [58, 30], iconAnchor: [29, 15] });
      icons.current.set(key, icon);
    }
    return icon;
  };
  useEffect(() => {
    for (const [id, m] of markerRefs.current) m.getElement()?.classList.toggle("on", id === hoverId || id === selectedId);
  }, [hoverId, selectedId, ranked]);

  const tooltipHtml = (id: string, name: string) => {
    const { byId: m, layerState: st, siteCounts: counts } = live.current;
    const s = m.get(id);
    const n = counts[id] ?? 0;
    const addr = n ? `<br>${n} address${n === 1 ? "" : "es"} to check · click to see` : "";
    if (!s) return `<strong>${name}</strong><br><span>No score yet</span>${addr}`;
    const v = viewValue(s, st);
    const label = st.view === "combined" ? "Fit" : LAYERS[st.view].label;
    return `<strong>${s.name ?? name}</strong><br>${label}: <strong>${v ?? "no data"}</strong>${v !== null ? "/100" : ""}${addr}`;
  };

  return (
    <MapContainer
      center={AUSTIN}
      zoom={11}
      minZoom={10}
      maxZoom={17}
      maxBounds={TRAVIS_BOUNDS}
      maxBoundsViscosity={1}
      scrollWheelZoom
      style={{ height: "100%", width: "100%" }}
      zoomControl={false}
    >
      <ZoomControl />
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {tracts && (
        <GeoJSON
          ref={geoRef}
          data={tracts}
          style={(f) => styleFor(f)}
          onEachFeature={(f, layer) => {
            const id = geoidOf(f);
            const name = String(f.properties?.name ?? id);
            layer.bindTooltip(() => tooltipHtml(id, name), { sticky: true, className: "tract-tip" });
            layer.on({
              mouseover: () => live.current.onHover(openable(id) ? id : null),
              mouseout: () => live.current.onHover(null),
              click: () => live.current.onSelect(openable(id) ? id : null),
            });
          }}
        />
      )}
      {ranked.map((r) =>
        r.score.centroid ? (
          <Marker
            key={r.score.areaId}
            position={[r.score.centroid.lat, r.score.centroid.lng]}
            ref={(m) => {
              if (m) markerRefs.current.set(r.score.areaId, m);
              else markerRefs.current.delete(r.score.areaId);
            }}
            icon={iconFor(r.rank, r.value)}
            eventHandlers={{
              click: () => onSelect(r.score.areaId),
              mouseover: () => onHover(r.score.areaId),
              mouseout: () => onHover(null),
            }}
            alt={`${r.rank}. ${r.score.name ?? r.score.areaId}, score ${r.value}`}
            zIndexOffset={1000 - r.rank}
          >
            <Tooltip direction="top" offset={[0, -14]}>
              {r.rank}. {r.score.name}
            </Tooltip>
          </Marker>
        ) : null,
      )}
      {sites.map((site) => {
        const on = site.address === hoverSite;
        return (
          <CircleMarker
            key={site.address}
            center={[site.location.lat, site.location.lng]}
            radius={on ? 10 : 7}
            pathOptions={{ color: "#111", weight: 2, fillColor: on ? "#ffffff" : "#ff6f59", fillOpacity: 1 }}
            eventHandlers={{
              click: () => onPickSite(site),
              mouseover: () => onHoverSite(site.address),
              mouseout: () => onHoverSite(null),
            }}
          >
            <Tooltip direction="top" offset={[0, -8]}>
              <strong>{site.address.split(",")[0]}</strong>
              <br />
              Was {site.lastBusiness} · click to check
            </Tooltip>
          </CircleMarker>
        );
      })}
      <FitSelection
        key={selectedId ?? "none"}
        sites={sites}
        centroid={selectedId ? byId.get(selectedId)?.centroid : undefined}
      />
      {tractsError && <div className="map-overlay-note">Area shapes didn&apos;t load. Showing top areas only.</div>}
    </MapContainer>
  );
}

function ZoomControl() {
  const map = useMap();
  useEffect(() => {
    const c = L.control.zoom({ position: "topright" });
    c.addTo(map);
    // Hover tooltips can get stranded when the map moves under the cursor; clear them.
    const clear = () => map.eachLayer((l) => (l as L.Layer & { closeTooltip?: () => void }).closeTooltip?.());
    // Only one tooltip at a time. Restyling and bringToFront() on hover move SVG paths
    // under the cursor, so some `mouseout` events never fire and tooltips stack up.
    type WithTooltip = L.Layer & { getTooltip?: () => L.Tooltip | undefined; isTooltipOpen?: () => boolean };
    const onlyOne = (e: L.TooltipEvent) =>
      map.eachLayer((l) => {
        const w = l as WithTooltip;
        if (w.getTooltip?.() !== e.tooltip && w.isTooltipOpen?.()) w.closeTooltip();
      });
    map.on("movestart", clear);
    map.on("mouseout", clear);
    map.on("tooltipopen", onlyOne);
    return () => {
      c.remove();
      map.off("movestart", clear);
      map.off("mouseout", clear);
      map.off("tooltipopen", onlyOne);
    };
  }, [map]);
  return null;
}

/**
 * Brings the selected area into view: fits its address pins into the part of the
 * map not covered by the details popup (top-left), or pans to its center.
 */
function FitSelection({ sites, centroid }: { sites: CandidateSite[]; centroid?: { lat: number; lng: number } }) {
  const map = useMap();
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const sitesKey = sites.map((s) => s.address).join("|");
  useEffect(() => {
    const popupW = Math.min(360, map.getSize().x * 0.6);
    const opts = { paddingTopLeft: L.point(popupW + 24, 40), paddingBottomRight: L.point(24, 70), maxZoom: 15, animate: !reduce };
    if (sites.length) {
      map.fitBounds(L.latLngBounds(sites.map((s) => [s.location.lat, s.location.lng] as [number, number])).pad(0.1), opts);
    } else if (centroid) {
      map.fitBounds(L.latLng(centroid.lat, centroid.lng).toBounds(1500), opts);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sitesKey, centroid?.lat, centroid?.lng, map]);
  return null;
}

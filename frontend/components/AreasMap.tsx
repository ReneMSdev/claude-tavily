"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { GeoJSON, MapContainer, Marker, TileLayer, Tooltip, useMap } from "react-leaflet";
import type { Feature, FeatureCollection } from "geojson";
import type { AreaScore } from "../../shared/types";
import { LAYERS, shadeFor, type LayerState, viewValue } from "@/lib/layers";

const AUSTIN: [number, number] = [30.29, -97.74];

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
}: {
  scores: AreaScore[];
  layerState: LayerState;
  ranked: RankedArea[];
  hoverId: string | null;
  selectedId: string | null;
  onHover: (id: string | null) => void;
  onSelect: (id: string | null) => void;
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
  const live = useRef({ byId, layerState, onHover, onSelect });
  live.current = { byId, layerState, onHover, onSelect };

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

  const tooltipHtml = (id: string, name: string) => {
    const { byId: m, layerState: st } = live.current;
    const s = m.get(id);
    if (!s) return `<strong>${name}</strong><br><span>No data for this area yet</span>`;
    const v = viewValue(s, st);
    const label = st.view === "combined" ? "Fit" : LAYERS[st.view].label;
    return `<strong>${s.name ?? name}</strong><br>${label}: <strong>${v ?? "no data"}</strong>${v !== null ? "/100" : ""}`;
  };

  return (
    <MapContainer center={AUSTIN} zoom={11} scrollWheelZoom style={{ height: "100%", width: "100%" }} zoomControl={false}>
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
              mouseover: () => live.current.onHover(live.current.byId.has(id) ? id : null),
              mouseout: () => live.current.onHover(null),
              click: () => live.current.onSelect(live.current.byId.has(id) ? id : null),
            });
          }}
        />
      )}
      {ranked.map((r) =>
        r.score.centroid ? (
          <Marker
            key={r.score.areaId}
            position={[r.score.centroid.lat, r.score.centroid.lng]}
            icon={L.divIcon({
              className: `map-marker ${r.score.areaId === hoverId || r.score.areaId === selectedId ? "on" : ""}`,
              html: `<span>${r.rank}</span><b>${r.value}</b>`,
              iconSize: [58, 30],
              iconAnchor: [29, 15],
            })}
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
      <FlyTo target={selectedId ? byId.get(selectedId)?.centroid : undefined} />
      {tractsError && <div className="map-overlay-note">Area shapes didn&apos;t load. Showing top areas only.</div>}
    </MapContainer>
  );
}

function ZoomControl() {
  const map = useMap();
  useEffect(() => {
    const c = L.control.zoom({ position: "topright" });
    c.addTo(map);
    return () => {
      c.remove();
    };
  }, [map]);
  return null;
}

/** Pans to the selected area. */
function FlyTo({ target }: { target?: { lat: number; lng: number } }) {
  const map = useMap();
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    if (!target) return;
    const z = Math.max(map.getZoom(), 12);
    if (reduce) map.setView([target.lat, target.lng], z);
    else map.flyTo([target.lat, target.lng], z, { duration: 0.6 });
  }, [target, map, reduce]);
  return null;
}


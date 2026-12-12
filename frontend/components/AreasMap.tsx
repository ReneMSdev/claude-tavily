"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useState } from "react";
import { CircleMarker, GeoJSON, MapContainer, Marker, TileLayer, Tooltip } from "react-leaflet";
import type { Feature, FeatureCollection } from "geojson";
import type { AreaRecommendation } from "../../shared/types";

/** Single-hue sequential scale, light to dark (from the mockups). */
export const SHADES = ["#effcf3", "#d2f7e0", "#7fd6a8", "#2f8f66", "#0f4a35"];
export const shadeFor = (score: number) => SHADES[Math.min(4, Math.max(0, Math.floor(score / 20)))];

const AUSTIN: [number, number] = [30.2672, -97.7431];

/**
 * Austin map: tracts shaded by fit score (when frontend/public/austin-tracts.geojson
 * exists) plus numbered markers for the top areas. Browser only (Leaflet reads window).
 */
export default function AreasMap({
  top,
  scores,
  onTractsMissing,
}: {
  top: AreaRecommendation[];
  scores: { areaId: string; total: number }[];
  onTractsMissing?: (missing: boolean) => void;
}) {
  const [tracts, setTracts] = useState<FeatureCollection | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/austin-tracts.geojson")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((g: FeatureCollection) => {
        if (cancelled) return;
        setTracts(g);
        onTractsMissing?.(false);
      })
      .catch(() => !cancelled && onTractsMissing?.(true));
    return () => {
      cancelled = true;
    };
  }, [onTractsMissing]);

  const scoreById = new Map(scores.map((s) => [s.areaId, s.total]));
  const geoidOf = (f: Feature) => String(f.properties?.GEOID ?? f.properties?.geoid ?? "");

  return (
    <MapContainer center={AUSTIN} zoom={11} scrollWheelZoom={false} style={{ height: "100%", width: "100%" }}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {tracts && (
        <GeoJSON
          key={scores.map((s) => s.total).join(",")}
          data={tracts}
          style={(f) => {
            const s = f ? scoreById.get(geoidOf(f)) : undefined;
            return {
              color: "#0f4a35",
              weight: 0.5,
              fillColor: s === undefined ? "#ffffff" : shadeFor(s),
              fillOpacity: s === undefined ? 0.1 : 0.65,
            };
          }}
          onEachFeature={(f, layer) => {
            const s = scoreById.get(geoidOf(f));
            layer.bindTooltip(`Tract ${geoidOf(f)}: ${s === undefined ? "no score" : `fit ${s}`}`);
          }}
        />
      )}
      {/* Without tract shapes, show each top area as a shaded circle at its centroid. */}
      {!tracts &&
        top.map((t) => (
          <CircleMarker
            key={`c-${t.area.areaId}`}
            center={[t.area.centroid.lat, t.area.centroid.lng]}
            radius={28}
            pathOptions={{ color: "#0f4a35", weight: 1, fillColor: shadeFor(t.fit.total), fillOpacity: 0.7 }}
          />
        ))}
      {top.map((t) => (
        <Marker
          key={t.area.areaId}
          position={[t.area.centroid.lat, t.area.centroid.lng]}
          icon={L.divIcon({
            className: "map-marker",
            html: String(t.rank),
            iconSize: [32, 32],
          })}
          alt={`${t.rank}. ${t.area.name}`}
        >
          <Tooltip>
            {t.rank}. {t.area.name}: fit {t.fit.total}
          </Tooltip>
        </Marker>
      ))}
    </MapContainer>
  );
}

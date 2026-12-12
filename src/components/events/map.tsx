"use client";
import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";

export interface MapPoint { id: string; lat: number; lng: number; title: string; href?: string; label?: string }

/** OpenStreetMap via Leaflet. Loaded client-side only; no API key needed (swap the tile URL for a commercial provider at scale). */
export default function EventMap({ points, zoom = 14, className, interactive = true }: { points: MapPoint[]; zoom?: number; className?: string; interactive?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let map: import("leaflet").Map | undefined;
    let cancelled = false;
    (async () => {
      const L = await import("leaflet");
      if (cancelled || !ref.current || points.length === 0) return;
      map = L.map(ref.current, { zoomControl: interactive, dragging: interactive, scrollWheelZoom: false, attributionControl: true });
      // Standard OpenStreetMap tiles (no key), darkened with CSS to suit the app. Set NEXT_PUBLIC_MAP_TILE_URL to use a commercial provider.
      L.tileLayer(process.env.NEXT_PUBLIC_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        className: process.env.NEXT_PUBLIC_MAP_TILE_URL ? undefined : "tiles-dark",
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);
      const icon = (label?: string) => L.divIcon({
        className: "",
        html: `<div style="background:#d7ff3a;color:#0a0a0b;border-radius:999px;padding:${label ? "4px 10px" : "0"};width:${label ? "auto" : "18px"};height:${label ? "auto" : "18px"};font:600 12px system-ui;white-space:nowrap;box-shadow:0 0 0 4px rgba(215,255,58,.25)">${label ?? ""}</div>`,
        iconAnchor: label ? [20, 12] : [9, 9],
      });
      const markers = points.map((p) => {
        const m = L.marker([p.lat, p.lng], { icon: icon(p.label), title: p.title }).addTo(map!);
        if (p.href) m.bindPopup(`<a href="${p.href}" style="font-weight:600;color:#0a0a0b">${p.title.replace(/</g, "&lt;")}</a>`);
        return m;
      });
      if (points.length === 1) map.setView([points[0].lat, points[0].lng], zoom);
      else map.fitBounds(L.featureGroup(markers).getBounds().pad(0.2));
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [points, zoom, interactive]);
  return <div ref={ref} className={className} role="img" aria-label="Map" />;
}

import type { LayerGroup, Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import { LocateFixed } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { LatLng } from "@/lib/types";

export interface Pin extends LatLng { kind: "me" | "seeker" | "mate" | "ask" | "start"; label: string; stale?: boolean }
export interface Ring extends LatLng { miles: number }

const BAY_AREA: [[number, number], [number, number]] = [[37.25, -122.55], [38.05, -121.8]];
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function MapView({ pins, rings, me, onTap }: { pins: Pin[]; rings: Ring[]; me: LatLng | null; onTap?: (p: LatLng) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<{ L: typeof import("leaflet"); map: LeafletMap; layer: LayerGroup } | null>(null);
  const tap = useRef(onTap);
  tap.current = onTap;

  useEffect(() => {
    let stop: (() => void) | undefined;
    let canceled = false;
    import("leaflet").then((mod) => {
      if (canceled) return;
      const L = (mod as unknown as { default?: typeof mod }).default ?? mod;
      const m = L.map(box.current!, { zoomControl: false }).fitBounds(BAY_AREA);
      L.control.zoom({ position: "topright" }).addTo(m);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
      m.on("click", (e) => tap.current?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
      const resize = new ResizeObserver(() => m.invalidateSize());
      resize.observe(box.current!);
      setMap({ L, map: m, layer: L.layerGroup().addTo(m) });
      stop = () => (resize.disconnect(), m.remove());
    });
    return () => {
      canceled = true;
      stop?.();
    };
  }, []);

  const key = JSON.stringify([pins, rings]);
  useEffect(() => {
    if (!map) return;
    const { L, layer } = map;
    layer.clearLayers();
    for (const r of rings) L.circle([r.lat, r.lng], { radius: r.miles * 1609.344, color: "#cf6f3e", weight: 2, fillOpacity: 0.08, interactive: false }).addTo(layer);
    for (const p of pins) {
      const icon = L.divIcon({ className: `pin pin-${p.kind}${p.stale ? " stale" : ""}`, iconSize: [20, 20], html: `<i></i><span>${escape(p.label)}</span>` });
      L.marker([p.lat, p.lng], { icon, interactive: false, keyboard: false, zIndexOffset: p.kind === "seeker" || p.kind === "me" ? 500 : 0 }).addTo(layer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);

  return (
    <div className="map">
      <div ref={box} className="map-box" role="application" aria-label="Map of the Bay Area" />
      <button className="locate" disabled={!me} aria-label="Center on me" onClick={() => me && map?.map.setView([me.lat, me.lng], 15)}><LocateFixed /></button>
    </div>
  );
}

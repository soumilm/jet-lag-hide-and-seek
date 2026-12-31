import type { Coords, LayerGroup, Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import { LocateFixed } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { load } from "@/lib/geodata";
import { type Painted, paint } from "@/lib/ruled-out";
import type { LatLng } from "@/lib/types";

export interface Pin extends LatLng { kind: "me" | "seeker" | "mate" | "ask" | "start"; label: string; stale?: boolean }
export interface Ring extends LatLng { miles: number }

const BAY_AREA: [[number, number], [number, number]] = [[37.25, -122.55], [38.05, -121.8]];
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function MapView({ pins, rings, ruled, me, onTap }: { pins: Pin[]; rings: Ring[]; ruled?: Painted[]; me: LatLng | null; onTap?: (p: LatLng) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<{ L: typeof import("leaflet"); map: LeafletMap; layer: LayerGroup } | null>(null);
  const [outline, setOutline] = useState(false);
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
      let failed = 0;
      const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
      tiles.on("tileerror", () => ++failed >= 4 && setOutline(true));
      tiles.on("tileload", () => ((failed = 0), setOutline(false)));
      tiles.addTo(m);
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

  /** Without tiles, the shoreline, county lines and stations are enough to find your way. */
  useEffect(() => {
    if (!map || !outline) return;
    const { L } = map;
    const group = L.layerGroup().addTo(map.map);
    const points = (line: number[]) => Array.from({ length: line.length / 2 }, (_, i): [number, number] => [line[2 * i], line[2 * i + 1]]);
    const canvas = L.canvas();
    const line = (l: number[], color: string, dashArray?: string) => L.polyline(points(l), { color, weight: 1.5, dashArray, renderer: canvas, interactive: false }).addTo(group);
    load("water").then((w) => w.coast.forEach((l) => line(l, "#4488ad")), () => {});
    load("borders").then((b) => b.countyLines.forEach((l) => line(l, "#8b989f", "4 4")), () => {});
    load("places").then((p) => p.station.forEach(([name, lat, lng]) => L.circleMarker([lat, lng], { radius: 4, color: "#26343d", weight: 1, fillOpacity: 0.6, renderer: canvas }).bindTooltip(escape(name)).addTo(group)), () => {});
    return () => void group.remove();
  }, [map, outline]);

  useEffect(() => {
    if (!map || !ruled?.length) return;
    const { L } = map;
    class RuledTiles extends L.GridLayer {
      createTile(at: Coords) {
        const tile = document.createElement("canvas");
        tile.width = tile.height = 256 * Math.min(2, Math.ceil(window.devicePixelRatio || 1));
        paint(tile, ruled!, at, "#d3261c");
        return tile;
      }
    }
    const layer = new RuledTiles({ opacity: 0.38, zIndex: 5 }).addTo(map.map);
    return () => void layer.remove();
  }, [map, ruled]);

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
      {outline && <p className="map-note outline">The map isn&apos;t loading, so this is a basic outline. Tap a dot for the station&apos;s name.</p>}
      <button className="locate" disabled={!me} aria-label="Center on me" onClick={() => me && map?.map.setView([me.lat, me.lng], 15)}><LocateFixed /></button>
    </div>
  );
}

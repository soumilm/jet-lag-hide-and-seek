import { useEffect, useState } from "react";
import { type GeoData, type Suggestion, ruleFor, suggest } from "./suggest";
import type { Asked, LatLng } from "./types";

const loaded = new Map<string, Promise<unknown>>();
/** Remembers a download, unless it failed. */
function once<T>(key: string, get: () => Promise<T>): Promise<T> {
  if (!loaded.has(key)) {
    const p = get();
    loaded.set(key, p);
    p.catch(() => loaded.delete(key));
  }
  return loaded.get(key) as Promise<T>;
}
export const load = <K extends keyof GeoData>(name: K) =>
  once(name, async () => {
    const res = await fetch(`/geo/${name}.json`);
    if (!res.ok) throw new Error(`Couldn't load ${name}`);
    return (await res.json()) as GeoData[K];
  });

/** Fetches the map data early, in case the signal is bad when a question arrives. */
export function usePreload(on: boolean) {
  useEffect(() => {
    if (on) for (const name of ["places", "borders", "water"] as const) load(name).catch(() => {});
  }, [on]);
}

const ZOOM = 14;
/** Ground height from public terrain tiles. Like the map itself, this only asks for a whole tile. */
async function metresAt(p: LatLng) {
  const n = 2 ** ZOOM * 256;
  const sin = Math.sin((p.lat * Math.PI) / 180);
  const x = Math.floor(((p.lng + 180) / 360) * n);
  const y = Math.floor((0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * n);
  const path = `${ZOOM}/${Math.floor(x / 256)}/${Math.floor(y / 256)}`;
  const tile = await once(path, async () => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${path}.png`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    return ctx;
  });
  const [r, g, b] = tile.getImageData(x % 256, y % 256, 1, 1).data;
  return r * 256 + g + b / 256 - 32768;
}

async function workOut(a: Asked, me: LatLng) {
  const needs = ruleFor(a.qid)?.needs;
  if (needs === "elevation") {
    const [mine, pin] = await Promise.all([metresAt(me), metresAt(a.loc!)]);
    return suggest(a, me, {}, { me: mine, pin });
  }
  return suggest(a, me, needs ? { [needs]: await load(needs) } : {});
}

export type Suggested = { status: "off" | "loading" | "failed" } | { status: "ready"; suggestion: Suggestion };

/** Works out the answer on this phone, so a hider's position never leaves it. */
export function useSuggestion(a: Asked, me: LatLng | null, on: boolean): Suggested {
  const [state, setState] = useState<Suggested>({ status: "loading" });
  const possible = on && !!me && !!a.loc && !!ruleFor(a.qid);
  useEffect(() => {
    if (!possible) return;
    let live = true;
    let retry: ReturnType<typeof setTimeout>;
    const run = () =>
      workOut(a, me!).then(
        (suggestion) => live && setState(suggestion ? { status: "ready", suggestion } : { status: "off" }),
        () => {
          if (!live) return;
          setState({ status: "failed" });
          retry = setTimeout(run, 5000);
        },
      );
    run();
    return () => {
      live = false;
      clearTimeout(retry);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [possible, a.qid, a.loc?.lat, a.loc?.lng, me?.lat, me?.lng]);
  return possible ? state : { status: "off" };
}

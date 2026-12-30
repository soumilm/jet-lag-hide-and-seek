import type { LatLng } from "./types";

const rad = (d: number) => (d * Math.PI) / 180;

export function milesBetween(a: LatLng, b: LatLng) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(h));
}

/** The point with the smallest total distance to the others, so the result is always somewhere a seeker really is. */
export function medianPoint<T extends LatLng>(points: T[]): T | null {
  let best: T | null = null;
  let bestTotal = Infinity;
  for (const p of points) {
    const total = points.reduce((sum, q) => sum + milesBetween(p, q), 0);
    if (total < bestTotal) [best, bestTotal] = [p, total];
  }
  return best;
}

export const isLatLng = (v: unknown): v is LatLng => {
  const p = v as LatLng | null;
  return !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
};

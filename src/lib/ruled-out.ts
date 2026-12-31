import { milesBetween } from "./geo";
import { category, question } from "./questions";
import { type Area, type GeoData, type Line, type Needs, type Place, covers, inside, milesToLines, nearest, nearestBody, ruleFor } from "./suggest";
import type { Asked, LatLng } from "./types";

/** Somewhere on the map, as shapes to paint: filled outlines (each one even-odd), plus lines widened by some miles. */
export interface Shape { fills: Line[][]; lines: Line[]; miles: number }
/** The hiders are in the shape when `within` is true, and outside it when false. */
export interface Region { within: boolean; shape: Shape }
/** A string says why the answer doesn't shade anything. */
export type Outcome = Region | string;

const EARTH = 3958.8;
const RAD = Math.PI / 180;

// Gnomonic projection: on this flat plane, every line of equal distance between two points is straight.

type Vec = [number, number, number];
type Flat = [number, number];
const CENTER: LatLng = { lat: 37.75, lng: -122.2 };
const toVec = ({ lat, lng }: LatLng): Vec => [Math.cos(lat * RAD) * Math.cos(lng * RAD), Math.cos(lat * RAD) * Math.sin(lng * RAD), Math.sin(lat * RAD)];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const UP = toVec(CENTER);
const EAST: Vec = [-Math.sin(CENTER.lng * RAD), Math.cos(CENTER.lng * RAD), 0];
const NORTH = toVec({ lat: CENTER.lat + 90, lng: CENTER.lng });

const flatten = (p: LatLng): Flat => {
  const v = toVec(p);
  return [dot(v, EAST) / dot(v, UP), dot(v, NORTH) / dot(v, UP)];
};
const unflatten = ([a, b]: Flat): Flat => {
  const [x, y, z] = [0, 1, 2].map((i) => UP[i] + a * EAST[i] + b * NORTH[i]);
  return [Math.atan2(z, Math.hypot(x, y)) / RAD, Math.atan2(y, x) / RAD];
};

/** Keeps the part of a convex polygon that is closer to `near` than to `far`. */
function cut(poly: Flat[], near: Vec, far: Vec): Flat[] {
  const d: Vec = [near[0] - far[0], near[1] - far[1], near[2] - far[2]];
  const [c, a, b] = [dot(d, UP), dot(d, EAST), dot(d, NORTH)];
  const side = (p: Flat) => c + a * p[0] + b * p[1];
  const out: Flat[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const [s, t] = [side(p), side(q)];
    if (s >= 0) out.push(p);
    if (s >= 0 !== t >= 0) out.push([p[0] + ((q[0] - p[0]) * s) / (s - t), p[1] + ((q[1] - p[1]) * s) / (s - t)]);
  });
  return out;
}

/** Back to lat, lng, with extra points along long edges, which bend on a street map. */
function outline(poly: Flat[]): Line {
  const line: Line = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const steps = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.001));
    for (let s = 0; s < steps; s++) line.push(...unflatten([p[0] + ((q[0] - p[0]) * s) / steps, p[1] + ((q[1] - p[1]) * s) / steps]));
  });
  return line;
}

/** Big enough to run off the screen at any useful zoom. */
const FAR = 0.3;
const EVERYWHERE: Flat[] = [[-FAR, -FAR], [FAR, -FAR], [FAR, FAR], [-FAR, FAR]];

function circle(p: LatLng, miles: number, points = miles < 2 ? 60 : 240): Line {
  const line: Line = [];
  const r = miles / EARTH;
  const [sin, cos] = [Math.sin(p.lat * RAD), Math.cos(p.lat * RAD)];
  for (let i = 0; i < points; i++) {
    const turn = (2 * Math.PI * i) / points;
    const lat = Math.asin(sin * Math.cos(r) + cos * Math.sin(r) * Math.cos(turn));
    line.push(lat / RAD, p.lng + Math.atan2(Math.sin(turn) * Math.sin(r) * cos, Math.cos(r) - sin * Math.sin(lat)) / RAD);
  }
  return line;
}

const at = ([, lat, lng]: Place): LatLng => ({ lat, lng });
/** The part of `start` where `place` is the nearest of `places`. */
function cell(place: Place, places: Place[], start = EVERYWHERE): Line {
  const mine = toVec(at(place));
  return outline(places.reduce((poly, other) => (other === place || (other[1] === place[1] && other[2] === place[2]) ? poly : cut(poly, mine, toVec(at(other)))), start));
}

/** Joins an area's border pieces, end to end, into closed outlines. */
function rings({ lines }: Area): Line[] {
  const left = lines.map((l) => [...l]);
  const out: Line[] = [];
  while (left.length) {
    const ring = left.pop()!;
    for (;;) {
      const [lat, lng] = ring.slice(-2);
      if (lat === ring[0] && lng === ring[1]) break;
      const i = left.findIndex((l) => (l[0] === lat && l[1] === lng) || (l.at(-2) === lat && l.at(-1) === lng));
      if (i < 0) break;
      const [next] = left.splice(i, 1);
      if (next[0] === lat && next[1] === lng) ring.push(...next.slice(2));
      else for (let k = next.length - 4; k >= 0; k -= 2) ring.push(next[k], next[k + 1]);
    }
    out.push(ring);
  }
  return out;
}

const filled = (...fills: Line[][]): Shape => ({ fills, lines: [], miles: 0 });
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const NO_MAP = "The app has no map data for this question.";
const NO_USE = "This answer doesn't rule out any of the map.";
const TYPED = "The hiders typed their own answer.";

export const dataFor = (a: Asked): Needs | null => ruleFor(a.qid)?.needs ?? null;

/** What one answer says about where the hiders were. */
export function regionFor(a: Asked, data: Partial<GeoData>): Outcome {
  const q = question(a.qid);
  if (a.status === "vetoed") return "Vetoed, so there's no answer.";
  if (a.status !== "answered" || !a.loc || !a.answer) return "Not answered yet.";
  const rule = ruleFor(a.qid);
  if (!rule) return NO_MAP;
  const { loc: pin, answer } = a;
  const miles = a.miles ?? 0;
  const { options } = category(q.category);
  const [yes, no] = [same(answer, options[0]), !!options[1] && same(answer, options[1])];

  if (q.category === "radar") return yes || no ? { within: yes, shape: filled([circle(pin, miles)]) } : TYPED;
  if (q.category === "thermometer") {
    if (!(yes || no) || !a.startLoc) return yes || no ? NO_USE : TYPED;
    if (milesBetween(a.startLoc, pin) < 0.01) return NO_USE;
    return { within: yes, shape: filled([outline(cut(EVERYWHERE, toVec(pin), toVec(a.startLoc)))]) };
  }
  if (rule.needs === null) return NO_USE;
  if (rule.needs === "elevation") return "Elevation answers aren't shaded.";
  if (!covers(pin)) return "Asked outside the area the app has map data for.";

  if (q.category === "tentacles") {
    const disc = circle(pin, miles);
    if (yes) return { within: false, shape: filled([disc]) };
    const options = data.places![rule.kind!].filter((x) => milesBetween(pin, at(x)) <= miles);
    if (!options.length) return same(answer, "None in the circle") ? { within: true, shape: filled([disc]) } : TYPED;
    const named = options.filter((x) => same(x[0], answer));
    if (!named.length) return TYPED;
    const flat = Array.from({ length: disc.length / 2 }, (_, i) => flatten({ lat: disc[2 * i], lng: disc[2 * i + 1] }));
    return { within: true, shape: filled(...named.map((x) => [cell(x, options, flat)])) };
  }

  if (!yes && !no) return TYPED;
  if (q.category === "matching") {
    if (rule.kind) {
      const places = data.places![rule.kind];
      return { within: yes, shape: filled([cell(nearest(places, pin).place, places)]) };
    }
    if (q.id === "matching-station-name-length") {
      const places = data.places!.station;
      const { length } = nearest(places, pin).name;
      return { within: yes, shape: filled(...places.filter((x) => x[0].length === length).map((x) => [cell(x, places)])) };
    }
    const level = q.id === "matching-county" ? "county" : q.id === "matching-city" ? "city" : "island";
    const areas = data.borders![level];
    const home = areas.find((x) => inside(x, pin));
    if (home) return { within: yes, shape: filled(rings(home)) };
    if (level === "island") return { within: !yes, shape: filled(...areas.map(rings)) };
    return no && level === "city" ? { within: true, shape: filled(...areas.map(rings)) } : NO_USE;
  }

  if (rule.kind) {
    const places = data.places![rule.kind];
    const reach = nearest(places, pin).miles;
    return { within: yes, shape: filled(...places.map((x) => [circle(at(x), reach)])) };
  }
  if (q.id === "measuring-county-border") return { within: yes, shape: { fills: [], lines: data.borders!.countyLines, miles: milesToLines(data.borders!.countyLines, pin) } };
  const { coast, lakes } = data.water!;
  if (q.id === "measuring-coastline") return { within: yes, shape: { fills: [], lines: coast, miles: milesToLines(coast, pin) } };
  return { within: yes, shape: { fills: lakes.map(rings), lines: [...coast, ...lakes.flatMap((l) => l.lines)], miles: nearestBody(data as GeoData, pin) } };
}

/** Answers that shouldn't count unless a seeker says so, and why. */
export function doubt(a: Asked, index: number, beforeMove = 0): string | null {
  if (index < beforeMove) return "The hiders have moved since this answer.";
  return a.shaky ? "Asked under Trickster, so this could be a lie." : null;
}

// Painting

/** A shape in map units: the whole world is 1 wide, as on the street map. */
interface Traced { points: Float64Array; box: [number, number, number, number]; scale: number }
export interface Painted { within: boolean; fills: Traced[][]; lines: Traced[]; miles: number }

function trace(line: Line): Traced {
  const points = new Float64Array(line.length);
  const box: Traced["box"] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < line.length; i += 2) {
    const sin = Math.sin(line[i] * RAD);
    const x = (points[i] = (line[i + 1] + 180) / 360);
    const y = (points[i + 1] = 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI));
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  /** Map units per mile. */
  return { points, box, scale: 1 / (2 * Math.PI * EARTH * Math.cos(line[0] * RAD)) };
}
export const prepare = ({ within, shape }: Region): Painted => ({ within, fills: shape.fills.map((f) => f.map(trace)), lines: shape.lines.map(trace), miles: shape.miles });

/** Paints everything the regions rule out onto one square map tile, in solid color. */
export function paint(canvas: HTMLCanvasElement, regions: Painted[], tile: { x: number; y: number; z: number }, color: string) {
  const size = canvas.width;
  const n = 2 ** tile.z;
  const main = canvas.getContext("2d")!;
  const scratch = document.createElement("canvas");
  scratch.width = scratch.height = size;
  const ctx = scratch.getContext("2d")!;
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.lineCap = ctx.lineJoin = "round";
  const near = (t: Traced, margin: number) =>
    (t.box[2] + margin) * n >= tile.x && (t.box[0] - margin) * n <= tile.x + 1 && (t.box[3] + margin) * n >= tile.y && (t.box[1] - margin) * n <= tile.y + 1;
  const draw = ({ points }: Traced) => {
    for (let i = 0; i < points.length; i += 2) ctx[i ? "lineTo" : "moveTo"]((points[i] * n - tile.x) * size, (points[i + 1] * n - tile.y) * size);
  };
  for (const r of regions) {
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, size, size);
    if (r.within) {
      ctx.fillRect(0, 0, size, size);
      ctx.globalCompositeOperation = "destination-out";
    }
    for (const fill of r.fills) {
      if (!fill.some((t) => near(t, 0))) continue;
      ctx.beginPath();
      for (const t of fill) {
        draw(t);
        ctx.closePath();
      }
      ctx.fill("evenodd");
    }
    if (r.miles > 0)
      for (const t of r.lines) {
        if (!near(t, r.miles * t.scale)) continue;
        ctx.lineWidth = 2 * r.miles * t.scale * n * size;
        ctx.beginPath();
        draw(t);
        ctx.stroke();
      }
    main.drawImage(scratch, 0, 0);
  }
}

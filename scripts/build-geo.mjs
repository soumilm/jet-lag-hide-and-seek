// Downloads the places, borders and water used to work out answers, from OpenStreetMap into public/geo.
// Run with: node scripts/build-geo.mjs
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const BOX = { south: 37.1, west: -122.65, north: 38.35, east: -121.6 };
const bbox = [BOX.south, BOX.west, BOX.north, BOX.east].join(",");
const inBox = (p) => p.lat >= BOX.south && p.lat <= BOX.north && p.lon >= BOX.west && p.lon <= BOX.east;
const SERVERS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];

const CACHE = ".data/osm";
/** Responses are cached, so delete .data/osm to get fresh map data. */
async function overpass(query) {
  const file = `${CACHE}/${createHash("sha1").update(query).digest("hex")}.json`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  for (let i = 0; i < 12; i++) {
    const res = await fetch(SERVERS[i % 2], {
      method: "POST",
      headers: { "User-Agent": "hide-and-seek-map-data/1.0", Accept: "application/json" },
      body: new URLSearchParams({ data: `[out:json][timeout:180];${query}` }),
    }).catch((e) => ({ ok: false, status: e.message }));
    if (res.ok) {
      const { elements, remark } = await res.json();
      if (!remark) {
        mkdirSync(CACHE, { recursive: true });
        writeFileSync(file, JSON.stringify(elements));
        return elements;
      }
      console.log("  incomplete:", remark);
    } else console.log("  server said", res.status);
    await new Promise((r) => setTimeout(r, 5000 * (i + 1)));
  }
  throw new Error("OpenStreetMap download failed");
}

const round = (n) => Math.round(n * 1e5) / 1e5;
const M_LAT = 111_320;
const M_LNG = M_LAT * Math.cos((37.75 * Math.PI) / 180);
const xy = (p) => [p.lon * M_LNG, p.lat * M_LAT];
const metres = (a, b) => Math.hypot((a.lat - b.lat) * M_LAT, (a.lon - b.lon) * M_LNG);

function offLine(p, a, b) {
  const [[px, py], [ax, ay], [bx, by]] = [xy(p), xy(a), xy(b)];
  const [dx, dy] = [bx - ax, by - ay];
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
/** Douglas-Peucker. Endpoints stay put, so neighbouring lines still meet. */
function simplify(points, tolerance) {
  const keep = new Set([0, points.length - 1]);
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [from, to] = stack.pop();
    let [worst, at] = [tolerance, -1];
    for (let i = from + 1; i < to; i++) {
      const d = offLine(points[i], points[from], points[to]);
      if (d > worst) [worst, at] = [d, i];
    }
    if (at > 0) {
      keep.add(at);
      stack.push([from, at], [at, to]);
    }
  }
  return points.filter((_, i) => keep.has(i)).flatMap((p) => [round(p.lat), round(p.lon)]);
}
const lines = (el, tolerance) =>
  (el.type === "way" ? [el.geometry] : el.members.filter((m) => m.type === "way" && m.geometry).map((m) => m.geometry)).map((g) => simplify(g, tolerance));

/** Keeps the parts of a line inside the box. */
function clip(points) {
  const out = [];
  let run = [];
  for (const p of points) {
    if (inBox(p)) run.push(p);
    else if (run.length) (out.push(run), (run = []));
  }
  if (run.length) out.push(run);
  return out.filter((r) => r.length > 1);
}

const PLACES = {
  park: ["leisure", "park"],
  mountain: ["natural", "peak"],
  amusement: ["tourism", "theme_park"],
  zoo: ["tourism", "zoo"],
  aquarium: ["tourism", "aquarium"],
  golf: ["leisure", "golf_course"],
  museum: ["tourism", "museum"],
  cinema: ["amenity", "cinema"],
  hospital: ["amenity", "hospital"],
  library: ["amenity", "library"],
  consulate: ["office", "diplomatic"],
  // Cable cars and heritage streetcars are tagged tram_stop, so they stay out. Muni Metro stops are tagged station.
  station: ["railway", "station"],
};
/** Kinds where the map tags are too loose, so only these count. */
const ONLY = {
  amusement: ["California's Great America", "Children's Fairyland", "Pixieland Amusement Park", "Six Flags Discovery Kingdom"],
  zoo: ["Happy Hollow Park and Zoo", "Oakland Zoo", "San Francisco Zoo"],
  aquarium: ["Aquarium of the Bay", "Steinhart Aquarium"],
};
const NOT = ["Trade Commissioner Service office in Palo Alto, United States", "7D Experience", "College of Notre Dame Theater", "Lawrence Hall of Science 3D Theater", "Proxy Outdoor Theater"];
const CLOSED = ["disused", "abandoned", "demolished", "razed", "proposed", "construction"];

const places = {
  airport: [["San Francisco International", 37.6191, -122.3816], ["Oakland International", 37.7126, -122.2197], ["San José Mineta International", 37.3626, -121.9291]],
};
const skip = (kind, t) => (kind === "station" && (!t.network || t.network === "SFO AirTrain")) || (kind === "consulate" && t.consulate === "honorary_consul") || (kind === "golf" && t.golf === "driving_range");
for (const [kind, [key, value]] of Object.entries(PLACES)) {
  const found = (await overpass(`nwr["${key}"="${value}"]["name"](${bbox});out tags center;`))
    .filter((el) => !skip(kind, el.tags))
    .map((el) => ({ tags: el.tags, name: el.tags.name.split(";")[0].trim(), ...(el.center ?? { lat: el.lat, lon: el.lon }) }))
    .filter((p) => inBox(p) && !CLOSED.some((k) => p.tags[k] === "yes" || p.tags[`${k}:railway`]))
    .filter((p) => (!ONLY[kind] || ONLY[kind].includes(p.name)) && !NOT.includes(p.name));
  const kept = [];
  for (const p of found) if (!kept.some((q) => q.name === p.name && metres(p, q) < 400)) kept.push(p);
  places[kind] = kept.sort((a, b) => a.name.localeCompare(b.name) || a.lat - b.lat).map((p) => [p.name, round(p.lat), round(p.lon)]);
  console.log(kind, kept.length);
}

const counties = await overpass(`relation["boundary"="administrative"]["admin_level"="6"](${bbox});out geom;`);
// Marin maps its unincorporated communities at this level too. Los Ranchitos is the only one with a wikidata tag.
const cities = await overpass(`relation["boundary"="administrative"]["admin_level"="8"]["wikidata"]["name"!="Los Ranchitos"](${bbox});out geom;`);
const coast = await overpass(`way["natural"="coastline"](${bbox});out geom;`);

const same = (a, b) => a.lat === b.lat && a.lon === b.lon;
/** Joins coastline pieces end to end. Any that close up are islands. */
function closedLoops(pieces) {
  const byStart = new Map(pieces.map((p) => [`${p[0].lat},${p[0].lon}`, p]));
  const loops = [];
  while (byStart.size) {
    const [key, first] = byStart.entries().next().value;
    byStart.delete(key);
    const loop = [...first];
    for (let next; !same(loop[0], loop.at(-1)) && (next = byStart.get(`${loop.at(-1).lat},${loop.at(-1).lon}`)); ) {
      byStart.delete(`${next[0].lat},${next[0].lon}`);
      loop.push(...next.slice(1));
    }
    if (same(loop[0], loop.at(-1))) loops.push(loop);
  }
  return loops;
}
const ISLANDS = { Alameda: [37.765, -122.245], "Treasure Island and Yerba Buena Island": [37.825, -122.371], "Angel Island": [37.862, -122.43], "Alcatraz Island": [37.8267, -122.4228] };
const contains = (loop, [lat, lon]) =>
  loop.reduce((odd, a, i) => {
    const b = loop[(i + 1) % loop.length];
    return a.lat > lat !== b.lat > lat && lon < ((b.lon - a.lon) * (lat - a.lat)) / (b.lat - a.lat) + a.lon ? !odd : odd;
  }, false);
const islandName = (loop) => Object.keys(ISLANDS).find((n) => contains(loop, ISLANDS[n])) ?? "a small island";

const area = (tolerance) => (el) => ({ name: el.tags.name, lines: lines(el, tolerance) });
const uses = new Map();
for (const c of counties) for (const m of c.members) if (m.type === "way" && m.geometry) uses.set(m.ref, { n: (uses.get(m.ref)?.n ?? 0) + 1, geometry: m.geometry });
const borders = {
  county: counties.map(area(15)),
  city: [...cities, ...counties.filter((c) => c.tags.name === "San Francisco" && !cities.some((x) => x.tags.name === "San Francisco"))].map(area(15)),
  island: closedLoops(coast.map((w) => w.geometry)).map((g) => ({ name: islandName(g), lines: [simplify(g, 10)] })),
  countyLines: [...uses.values()].filter((u) => u.n > 1).flatMap((u) => clip(u.geometry)).map((g) => simplify(g, 10)),
};
for (const k of ["county", "city", "island"]) console.log(k, borders[k].length);

const lakes = await overpass(`(way["natural"="water"]["name"]["water"!="pool"](${bbox});relation["natural"="water"]["name"]["water"!="pool"](${bbox}););out geom;`);
const water = { coast: coast.flatMap((w) => clip(w.geometry)).map((g) => simplify(g, 10)), lakes: lakes.filter((l) => !/pool/i.test(l.tags.name)).map(area(8)) };
console.log("coast", water.coast.length, "lakes", water.lakes.length);

mkdirSync("public/geo", { recursive: true });
for (const [file, data] of Object.entries({ places, borders, water })) {
  const text = JSON.stringify(data);
  writeFileSync(`public/geo/${file}.json`, text);
  console.log(file, Math.round(text.length / 1024), "KB");
}

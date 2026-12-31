import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { QUESTIONS } from "./questions";
import { type GeoData, ruleFor, suggest } from "./suggest";
import type { LatLng } from "./types";

const read = (name: string) => JSON.parse(readFileSync(`public/geo/${name}.json`, "utf8"));
const data: GeoData = { places: read("places"), borders: read("borders"), water: read("water") };

const at = (lat: number, lng: number): LatLng => ({ lat, lng });
const FERRY = at(37.7955, -122.3937);
const DOLORES = at(37.7596, -122.4269);
const ROCKRIDGE = at(37.8447, -122.2514);
const OAKLAND = at(37.8044, -122.2712);
const BERKELEY = at(37.8701, -122.2681);
const ALAMEDA = at(37.7652, -122.2416);
const DIRIDON = at(37.3297, -121.9028);
const MILLBRAE = at(37.6003, -122.3867);
const REDDING = at(40.58, -122.39);

const run = (qid: string, me: LatLng, pin: LatLng, extra: { miles?: number; startLoc?: LatLng } = {}) => suggest({ qid, loc: pin, ...extra }, me, data)!;
const answer = (...args: Parameters<typeof run>) => run(...args).answer;

describe("suggested answers", () => {
  it("covers every question that a map can answer", () => {
    const manual = QUESTIONS.filter((q) => q.category !== "photo" && !ruleFor(q.id)).map((q) => q.title);
    expect(manual.sort()).toEqual(["District", "Metro lines", "Street or path", "Transit line"]);
  });
  it("answers radars from the pin, and flags near ties", () => {
    expect(answer("radar-5-miles", OAKLAND, BERKELEY, { miles: 5 })).toBe("Yes");
    expect(answer("radar-3-miles", OAKLAND, BERKELEY, { miles: 3 })).toBe("No");
    expect(run("radar-5-miles", OAKLAND, BERKELEY, { miles: 5 }).check).toBeUndefined();
    expect(run("radar-custom-distance", OAKLAND, BERKELEY, { miles: 4.55 }).check).toBeDefined();
  });
  it("answers thermometers from where the seekers started and stopped", () => {
    expect(answer("thermometer-3-miles", BERKELEY, ROCKRIDGE, { startLoc: OAKLAND })).toBe("Hotter");
    expect(answer("thermometer-3-miles", BERKELEY, OAKLAND, { startLoc: ROCKRIDGE })).toBe("Colder");
  });
  it("knows which airport is nearest", () => {
    expect(answer("matching-commercial-airport", DOLORES, MILLBRAE)).toBe("Yes");
    expect(answer("matching-commercial-airport", DOLORES, BERKELEY)).toBe("No");
    expect(answer("measuring-commercial-airport", MILLBRAE, DOLORES)).toBe("Closer");
    expect(answer("measuring-commercial-airport", DOLORES, MILLBRAE)).toBe("Farther");
  });
  it("knows counties and cities", () => {
    expect(answer("matching-county", OAKLAND, BERKELEY)).toBe("Yes");
    expect(answer("matching-city", OAKLAND, BERKELEY)).toBe("No");
    expect(answer("matching-city", OAKLAND, ROCKRIDGE)).toBe("Yes");
    expect(answer("matching-city", FERRY, DOLORES)).toBe("Yes");
    expect(answer("matching-county", FERRY, OAKLAND)).toBe("No");
    expect(run("matching-county", DIRIDON, OAKLAND).why).toBe("You're in Santa Clara County. They're in Alameda County.");
  });
  it("has every small Peninsula town", () => {
    expect(run("matching-city", at(37.4613, -122.1978), at(37.4299, -122.2539)).why).toBe("You're in Atherton. They're in Woodside.");
    expect(run("matching-city", at(37.6769, -122.4597), OAKLAND).why).toBe("You're in Colma. They're in Oakland.");
  });
  it("doesn't guess when both sides are outside any city", () => {
    const hills = at(37.3, -122.25);
    expect(answer("matching-city", hills, hills)).toBeUndefined();
    expect(answer("matching-city", hills, OAKLAND)).toBe("No");
  });
  it("treats islands as separate landmasses", () => {
    expect(answer("matching-landmass", FERRY, OAKLAND)).toBe("Yes");
    expect(answer("matching-landmass", ALAMEDA, OAKLAND)).toBe("No");
    expect(answer("matching-landmass", at(37.825, -122.371), at(37.8105, -122.3655))).toBe("Yes");
  });
  it("measures to lines and shores", () => {
    expect(answer("measuring-coastline", FERRY, DOLORES)).toBe("Closer");
    expect(answer("measuring-body-of-water", DOLORES, FERRY)).toBe("Farther");
    expect(answer("measuring-county-border", MILLBRAE, DIRIDON)).toBe("Closer");
    expect(answer("measuring-rail-station", ROCKRIDGE, at(37.87, -122.22))).toBe("Closer");
  });
  it("compares the size of the height, not its sign", () => {
    const sea = (me: number, pin: number) => suggest({ qid: "measuring-sea-level", loc: OAKLAND }, BERKELEY, {}, { me, pin })!.answer;
    expect(sea(10, 80)).toBe("Closer");
    expect(sea(-90, 80)).toBe("Farther");
  });
  it("says so when nothing on the map qualifies", () => {
    for (const id of ["measuring-state-border", "measuring-international-border", "measuring-high-speed-rail-line"]) expect(answer(id, OAKLAND, FERRY)).toBe("None on the map");
  });
  it("names the closest place in a tentacle's circle", () => {
    expect(answer("tentacles-museums", OAKLAND, BERKELEY, { miles: 1 })).toBe("Not within range");
    const name = answer("tentacles-zoos", ROCKRIDGE, OAKLAND, { miles: 15 });
    expect(name).toBe("Oakland Zoo");
  });
  it("only counts places inside the circle", () => {
    const zooSide = at(37.52, -122.27);
    expect(answer("tentacles-zoos", zooSide, OAKLAND, { miles: 25 })).not.toBe("Happy Hollow Park and Zoo");
  });
  it("leaves it to the hiders outside the covered area, except for plain distances", () => {
    expect(answer("matching-park", REDDING, OAKLAND)).toBeUndefined();
    expect(answer("radar-100-miles", REDDING, OAKLAND, { miles: 100 })).toBe("No");
  });
  it("gives an answer or a reason for every rule", () => {
    for (const q of QUESTIONS.filter((x) => ruleFor(x.id))) {
      const s = run(q.id, FERRY, DIRIDON, { miles: q.miles ?? 1, startLoc: OAKLAND });
      expect(s.why, q.id).toBeTruthy();
      expect(s.answer, q.id).toBeTruthy();
      expect(s.why.includes("undefined") || s.why.includes("NaN") || s.why.includes("Infinity"), q.id).toBe(false);
    }
  });
});

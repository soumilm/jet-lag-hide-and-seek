import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { milesBetween } from "./geo";
import { QUESTIONS, category } from "./questions";
import { type Region, doubt, regionFor } from "./ruled-out";
import { type GeoData, type Line, milesToLines, ruleFor, suggest } from "./suggest";
import type { Asked, LatLng } from "./types";

const read = (name: string) => JSON.parse(readFileSync(`public/geo/${name}.json`, "utf8"));
const data: GeoData = { places: read("places"), borders: read("borders"), water: read("water") };

function filledAt(lines: Line[], p: LatLng) {
  let odd = false;
  for (const l of lines)
    for (let i = 0; i < l.length; i += 2) {
      const j = (i + 2) % l.length;
      if (l[i] > p.lat !== l[j] > p.lat && p.lng < ((l[j + 1] - l[i + 1]) * (p.lat - l[i])) / (l[j] - l[i]) + l[i + 1]) odd = !odd;
    }
  return odd;
}
const ruledOut = ({ within, shape }: Region, p: LatLng) => (shape.fills.some((f) => filledAt(f, p)) || (shape.lines.length > 0 && milesToLines(shape.lines, p) <= shape.miles)) !== within;

/** Repeatable points spread over the Bay Area. */
let seed = 7;
const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const spot = (): LatLng => ({ lat: 37.2 + next(), lng: -122.55 + next() * 0.85 });
const asked = (over: Partial<Asked>): Asked => ({ id: "q1", qid: "radar-25-miles", by: "s", askedAt: 0, status: "answered", loc: { lat: 37.8, lng: -122.27 }, ...over });
const region = (a: Asked) => {
  const r = regionFor(a, data);
  if (typeof r === "string") throw new Error(`${a.qid}: ${r}`);
  return r;
};

const SF = { lat: 37.7793, lng: -122.4193 };
const SAN_JOSE = { lat: 37.3353, lng: -121.8938 };

describe("ruled out areas", () => {
  it("shades the circle after a radar miss, and everything else after a hit", () => {
    const miss = region(asked({ miles: 25, answer: "No" }));
    expect([ruledOut(miss, SF), ruledOut(miss, SAN_JOSE)]).toEqual([true, false]);
    const hit = region(asked({ miles: 25, answer: "Yes" }));
    expect([ruledOut(hit, SF), ruledOut(hit, SAN_JOSE)]).toEqual([false, true]);
  });

  const shaded = QUESTIONS.filter((q) => {
    const needs = ruleFor(q.id)?.needs;
    return ruleFor(q.id) && needs !== "elevation" && (needs || q.category === "radar" || q.category === "thermometer");
  });
  it.each(shaded.map((q) => q.id))("%s agrees with the answer hiders would be shown", (qid) => {
    const q = QUESTIONS.find((x) => x.id === qid)!;
    let checked = 0;
    let wrong = 0;
    for (let round = 0; round < 12; round++) {
      const a = asked({ qid, loc: spot(), startLoc: spot(), miles: q.miles ?? 4 });
      const truth = suggest(a, spot(), data)?.answer;
      if (!truth || truth === "None in the circle") continue;
      const r = regionFor({ ...a, answer: truth }, data);
      if (typeof r === "string") continue;
      for (let i = 0; i < 60; i++) {
        const p = spot();
        const s = suggest(a, p, data);
        if (!s?.answer || (s.check && ["almost", "right by", "edge"].some((w) => s.check!.includes(w)))) continue;
        checked++;
        if (ruledOut(r, p) !== (s.answer !== truth)) wrong++;
      }
    }
    expect(checked).toBeGreaterThan(100);
    expect(wrong / checked).toBeLessThan(0.004);
  });

  it("keeps a named place's own area and nothing past the circle", () => {
    const a = asked({ qid: "tentacles-museums", miles: 1, loc: SF });
    const answer = suggest(a, SF, data)!.answer!;
    const r = region({ ...a, answer });
    expect(ruledOut(r, SF)).toBe(false);
    expect(ruledOut(r, SAN_JOSE)).toBe(true);
  });
  it("explains answers it can't use", () => {
    const why = (over: Partial<Asked>) => typeof regionFor(asked(over), data);
    expect(why({ answer: "Not sure", miles: 25 })).toBe("string");
    expect(why({ status: "vetoed" })).toBe("string");
    for (const qid of ["photo-a-tree", "matching-street-or-path", "matching-state", "measuring-state-border", "measuring-sea-level"]) {
      const q = QUESTIONS.find((x) => x.id === qid)!;
      expect(why({ qid, answer: category(q.category).options[0] })).toBe("string");
    }
  });
  it("doubts answers from before a move or under Trickster", () => {
    expect(doubt(asked({}), 0, 1)).not.toBeNull();
    expect(doubt(asked({}), 1, 1)).toBeNull();
    expect(doubt(asked({ shaky: true }), 1, 1)).not.toBeNull();
  });
  it("draws a circle at the right distance", () => {
    const [ring] = region(asked({ miles: 25, answer: "No" })).shape.fills[0];
    for (let i = 0; i < ring.length; i += 2) expect(milesBetween({ lat: 37.8, lng: -122.27 }, { lat: ring[i], lng: ring[i + 1] })).toBeCloseTo(25, 3);
  });
});

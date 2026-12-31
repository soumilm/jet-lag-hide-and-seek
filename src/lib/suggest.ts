import { milesBetween } from "./geo";
import type { Asked, LatLng } from "./types";

export type Place = [name: string, lat: number, lng: number];
/** A line is a flat list of lat, lng, lat, lng. */
export type Line = number[];
export interface Area { name: string; lines: Line[] }
export interface GeoData {
  places: Record<string, Place[]>;
  borders: { county: Area[]; city: Area[]; island: Area[]; countyLines: Line[] };
  water: { coast: Line[]; lakes: Area[] };
}
export type Needs = keyof GeoData | "elevation";
/** No answer means the hiders have to judge this one, and `why` says so. */
export interface Suggestion { answer?: string; why: string; check?: string }

interface Input { me: LatLng; pin: LatLng; start?: LatLng; miles: number; data: GeoData; metres: { me: number; pin: number } }
/** `kind` names the list of places a question is about. */
interface Rule { needs: Needs | null; kind?: string; anywhere?: boolean; work: (i: Input) => Suggestion }

/** The area scripts/build-geo.mjs downloads. By the rules, places outside the map don't exist. */
export const covers = (p: LatLng) => p.lat >= 37.1 && p.lat <= 38.35 && p.lng >= -122.65 && p.lng <= -121.6;
/** Phones are often off by this much, in miles. */
const FUZZ = 0.03;
const mi = (d: number) => `${d.toFixed(2)} mi`;
const TIE = "This is almost a tie, so check it on your maps app.";

export function nearest(places: Place[], p: LatLng) {
  const sorted = places.map((x) => ({ place: x, name: x[0], miles: milesBetween(p, { lat: x[1], lng: x[2] }) })).sort((a, b) => a.miles - b.miles);
  return { ...sorted[0], second: sorted[1] };
}

const M_PER_MILE = 1609.344;
function milesToLine(line: Line, p: LatLng) {
  const kx = 111_320 * Math.cos((p.lat * Math.PI) / 180);
  let best = Infinity;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const [ax, ay] = [(line[i + 1] - p.lng) * kx, (line[i] - p.lat) * 111_320];
    const [dx, dy] = [(line[i + 3] - p.lng) * kx - ax, (line[i + 2] - p.lat) * 111_320 - ay];
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best / M_PER_MILE;
}
export const milesToLines = (lines: Line[], p: LatLng) => lines.reduce((best, l) => Math.min(best, milesToLine(l, p)), Infinity);

export function inside({ lines }: Area, p: LatLng) {
  let odd = false;
  for (const l of lines)
    for (let i = 0; i + 3 < l.length; i += 2)
      if (l[i] > p.lat !== l[i + 2] > p.lat && p.lng < ((l[i + 3] - l[i + 1]) * (p.lat - l[i])) / (l[i + 2] - l[i]) + l[i + 1]) odd = !odd;
  return odd;
}

const sameNearest = (kind: string, note?: string): Rule => ({
  needs: "places",
  kind,
  work({ me, pin, data }) {
    const [mine, theirs] = [nearest(data.places[kind], me), nearest(data.places[kind], pin)];
    const same = mine.place === theirs.place;
    const close = [mine, theirs].find((n) => n.second && n.second.miles - n.miles < FUZZ);
    return {
      answer: same ? "Yes" : "No",
      why: same ? `${mine.name} is nearest to both of you: ${mi(mine.miles)} from you, ${mi(theirs.miles)} from them.` : `Yours is ${mine.name}, ${mi(mine.miles)} away. Theirs is ${theirs.name}, ${mi(theirs.miles)} away.`,
      check: close ? `${close.second.name} is almost as close to ${close === mine ? "you" : "them"}, so check it on your maps app.` : note,
    };
  },
});

const compare = (mine: number, theirs: number, why: string, note?: string): Suggestion => ({
  answer: mine < theirs ? "Closer" : "Farther",
  why,
  check: Math.abs(mine - theirs) < FUZZ ? TIE : note,
});
const closerTo = (kind: string, note?: string): Rule => ({
  needs: "places",
  kind,
  work({ me, pin, data }) {
    const [mine, theirs] = [nearest(data.places[kind], me), nearest(data.places[kind], pin)];
    return compare(mine.miles, theirs.miles, `You're ${mi(mine.miles)} from ${mine.name}. They're ${mi(theirs.miles)} from ${theirs.name}.`, note);
  },
});
const closerToLine = (needs: Needs, thing: string, miles: (d: GeoData, p: LatLng) => number): Rule => ({
  needs,
  work({ me, pin, data }) {
    const [mine, theirs] = [miles(data, me), miles(data, pin)];
    return compare(mine, theirs, `You're ${mi(mine)} from ${thing}. They're ${mi(theirs)} away.`);
  },
});
const noneOnMap = (thing: string): Rule => ({
  needs: null,
  work: () => ({ answer: "None on the map", why: `There's no ${thing} in the Bay Area, and the rules ignore anything outside the map. You still draw cards.` }),
});

export const nearestBody = (d: GeoData, p: LatLng) =>
  d.water.lakes.reduce((best, l) => Math.min(best, inside(l, p) ? 0 : milesToLines(l.lines, p)), milesToLines(d.water.coast, p));

const tentacle = (kind: string): Rule => ({
  needs: "places",
  kind,
  work({ me, pin, miles, data }) {
    const away = milesBetween(me, pin);
    const edge = Math.abs(away - miles) < FUZZ ? "You're right on the edge of the circle, so check it on your maps app." : undefined;
    if (away > miles) return { answer: "Not within range", why: `You're ${mi(away)} from their pin.`, check: edge };
    const options = data.places[kind].filter(([, lat, lng]) => milesBetween(pin, { lat, lng }) <= miles);
    if (!options.length) return { answer: "None in the circle", why: `You're within range, but the map shows none within ${miles} mi of their pin.` };
    const mine = nearest(options, me);
    const close = mine.second && mine.second.miles - mine.miles < FUZZ;
    return { answer: mine.name, why: `It's ${mi(mine.miles)} from you, and there ${options.length === 1 ? "is 1 choice" : `are ${options.length} choices`} in the circle.`, check: edge ?? (close ? `${mine.second.name} is almost as close.` : undefined) };
  },
});

const radar: Rule = {
  needs: null,
  anywhere: true,
  work({ me, pin, miles }) {
    const away = milesBetween(me, pin);
    return { answer: away <= miles ? "Yes" : "No", why: `You're ${mi(away)} from their pin.`, check: Math.abs(away - miles) < FUZZ ? TIE : undefined };
  },
};
const thermometer: Rule = {
  needs: null,
  anywhere: true,
  work({ me, pin, start }) {
    if (!start) return { why: "Their starting point is missing, so you'll need to work this one out." };
    const [before, after] = [milesBetween(me, start), milesBetween(me, pin)];
    return { answer: after < before ? "Hotter" : "Colder", why: `They went from ${mi(before)} away to ${mi(after)} away.`, check: Math.abs(before - after) < FUZZ ? TIE : undefined };
  },
};

const BORDER = "One of you is right by the border, so check it on your maps app.";
const CONSULATES = "The map is missing some consulates, so check this one on your maps app.";

const RULES: Record<string, Rule> = {
  "matching-commercial-airport": sameNearest("airport"),
  "matching-station-name-length": {
    needs: "places",
    work({ me, pin, data }) {
      const [mine, theirs] = [nearest(data.places.station, me), nearest(data.places.station, pin)];
      return {
        answer: mine.name.length === theirs.name.length ? "Yes" : "No",
        why: `${mine.name} has ${mine.name.length} characters. ${theirs.name} has ${theirs.name.length}.`,
        check: "Check that these are the right stations, spelled the way your maps app spells them.",
      };
    },
  },
  "matching-state": { needs: null, work: () => ({ answer: "Yes", why: "You're both in California." }) },
  "matching-county": {
    needs: "borders",
    work({ me, pin, data: { borders } }) {
      const [mine, theirs] = [me, pin].map((p) => borders.county.find((c) => inside(c, p))?.name);
      if (!mine || !theirs) return { why: "The map can't tell which county one of you is in." };
      return {
        answer: mine === theirs ? "Yes" : "No",
        why: mine === theirs ? `You're both in ${mine}.` : `You're in ${mine}. They're in ${theirs}.`,
        check: [me, pin].some((p) => milesToLines(borders.countyLines, p) < FUZZ) ? BORDER : undefined,
      };
    },
  },
  "matching-city": {
    needs: "borders",
    work({ me, pin, data: { borders } }) {
      const [mine, theirs] = [me, pin].map((p) => borders.city.find((c) => inside(c, p)));
      if (!mine && !theirs) return { why: "You're both outside any city or town, so you'll need to judge this one." };
      const [a, b] = [mine, theirs].map((c) => c?.name ?? "no city or town");
      return {
        answer: mine === theirs ? "Yes" : "No",
        why: mine === theirs ? `You're both in ${a}.` : `You're in ${a}. They're in ${b}.`,
        check: [mine, theirs].some((c) => c && [me, pin].some((p) => milesToLines(c.lines, p) < FUZZ)) ? BORDER : undefined,
      };
    },
  },
  "matching-mountain": sameNearest("mountain"),
  "matching-landmass": {
    needs: "borders",
    work({ me, pin, data: { borders } }) {
      const [mine, theirs] = [me, pin].map((p) => borders.island.find((c) => inside(c, p)));
      const [a, b] = [mine, theirs].map((c) => c?.name ?? "the mainland");
      return { answer: mine === theirs ? "Yes" : "No", why: mine === theirs ? `You're both on ${a}.` : `You're on ${a}. They're on ${b}.` };
    },
  },
  "matching-park": sameNearest("park"),
  "matching-amusement-park": sameNearest("amusement"),
  "matching-zoo": sameNearest("zoo"),
  "matching-aquarium": sameNearest("aquarium"),
  "matching-golf-course": sameNearest("golf"),
  "matching-museum": sameNearest("museum"),
  "matching-movie-theater": sameNearest("cinema"),
  "matching-hospital": sameNearest("hospital"),
  "matching-library": sameNearest("library"),
  "matching-foreign-consulate": sameNearest("consulate", CONSULATES),

  "measuring-commercial-airport": closerTo("airport"),
  "measuring-high-speed-rail-line": noneOnMap("high-speed rail line"),
  "measuring-rail-station": closerTo("station", "Muni's smaller street stops aren't on this list, so check if either of you is near one."),
  "measuring-international-border": noneOnMap("international border"),
  "measuring-state-border": noneOnMap("state border"),
  "measuring-county-border": closerToLine("borders", "a county border", (d, p) => milesToLines(d.borders.countyLines, p)),
  "measuring-sea-level": {
    needs: "elevation",
    work({ metres }) {
      const [mine, theirs] = [metres.me, metres.pin].map((m) => Math.round(m * 3.28084));
      return { answer: Math.abs(mine) < Math.abs(theirs) ? "Closer" : "Farther", why: `The ground is at ${mine} ft where you are and ${theirs} ft at their pin.`, check: Math.abs(Math.abs(mine) - Math.abs(theirs)) < 15 ? "This is almost a tie, so compare it with your phone's compass app." : undefined };
    },
  },
  "measuring-body-of-water": closerToLine("water", "a named body of water", nearestBody),
  "measuring-coastline": closerToLine("water", "the coast, counting the bay shore", (d, p) => milesToLines(d.water.coast, p)),
  "measuring-mountain": closerTo("mountain"),
  "measuring-park": closerTo("park"),
  "measuring-amusement-park": closerTo("amusement"),
  "measuring-zoo": closerTo("zoo"),
  "measuring-aquarium": closerTo("aquarium"),
  "measuring-golf-course": closerTo("golf"),
  "measuring-museum": closerTo("museum"),
  "measuring-movie-theater": closerTo("cinema"),
  "measuring-hospital": closerTo("hospital"),
  "measuring-library": closerTo("library"),
  "measuring-foreign-consulate": closerTo("consulate", CONSULATES),

  "tentacles-museums": tentacle("museum"),
  "tentacles-libraries": tentacle("library"),
  "tentacles-movie-theaters": tentacle("cinema"),
  "tentacles-hospitals": tentacle("hospital"),
  "tentacles-zoos": tentacle("zoo"),
  "tentacles-aquariums": tentacle("aquarium"),
  "tentacles-amusement-parks": tentacle("amusement"),
};
export const ruleFor = (qid: string): Rule | undefined => (qid.startsWith("radar-") ? radar : qid.startsWith("thermometer-") ? thermometer : RULES[qid]);

export function suggest(a: Pick<Asked, "qid" | "loc" | "startLoc" | "miles">, me: LatLng, data: Partial<GeoData>, metres = { me: 0, pin: 0 }): Suggestion | null {
  const rule = ruleFor(a.qid);
  if (!rule || !a.loc) return null;
  if (!rule.anywhere && !(covers(me) && covers(a.loc))) return { why: "One of you is outside the area this app has map data for, so you'll need to work this one out." };
  return rule.work({ me, pin: a.loc, start: a.startLoc, miles: a.miles ?? 0, data: data as GeoData, metres });
}

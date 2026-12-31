import { type Category, type Size, type Triple, bySize } from "./types";

export interface CategoryDef { id: Category; name: string; letter: string; draw: number; keep: number; minutes: Triple; options: string[]; how: string }
export const CATEGORIES: CategoryDef[] = [
  { id: "matching", name: "Matching", letter: "M", draw: 3, keep: 1, minutes: [5, 5, 5], options: ["Yes", "No"], how: "Hiders compare their nearest one with the one nearest to your pin." },
  { id: "measuring", name: "Measuring", letter: "D", draw: 3, keep: 1, minutes: [5, 5, 5], options: ["Closer", "Farther"], how: "Hiders compare their distance with the distance from your pin." },
  { id: "thermometer", name: "Thermometer", letter: "T", draw: 2, keep: 1, minutes: [5, 5, 5], options: ["Hotter", "Colder"], how: "Start it, travel at least this far from there in a straight line, then end it to ask. Hotter means you ended up closer to the hiders." },
  { id: "radar", name: "Radar", letter: "R", draw: 2, keep: 1, minutes: [5, 5, 5], options: ["Yes", "No"], how: "Uses your pin and where the hiders are right now, not their station." },
  { id: "photo", name: "Photo", letter: "P", draw: 1, keep: 1, minutes: [10, 10, 20], options: ["Sent in group chat"], how: "Hiders send the photo to the group chat, then mark it as sent here." },
  { id: "tentacles", name: "Tentacles", letter: "X", draw: 4, keep: 2, minutes: [5, 5, 5], options: ["Not within range"], how: "If the hiders are within range of your pin, they name the one they are nearest to. Otherwise they say they're out of range." },
];
export const category = (id: Category) => CATEGORIES.find((c) => c.id === id)!;

export interface Question { id: string; category: Category; group?: string; title: string; text: string; miles?: number; sizes: Size[] }

const ALL: Size[] = ["small", "medium", "large"];
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const list = (cat: Category, group: string | undefined, sizes: Size[], rows: [title: string, text: string, miles?: number][]): Question[] =>
  rows.map(([title, text, miles]) => ({ id: `${cat}-${slug(title)}`, category: cat, group, title, text, miles, sizes }));

const near = (...names: string[]) => names.map((n): [string, string] => [n, `Is your nearest ${n.toLowerCase()} the same as mine?`]);
const than = (rows: [title: string, thing: string][]) => rows.map(([t, thing]): [string, string] => [t, `Are you closer to or farther from ${thing} than I am?`]);
const miles = (n: number) => (n === 1 ? "1 mile" : `${n} miles`);
const travel = (n: number): [string, string, number] => [miles(n), `I've traveled at least ${miles(n)}. Am I hotter or colder?`, n];
const within = (n: number): [string, string, number] => [miles(n), `Are you within ${miles(n)} of me?`, n];
const tentacle = (n: number) => (name: string): [string, string, number] => [name, `Of all the ${name.toLowerCase()} within ${miles(n)} of me, which are you closest to?`, n];

export const QUESTIONS: Question[] = [
  ...list("matching", "Transit", ALL, [
    ...near("Commercial airport"),
    ["Transit line", "Does the transit line I'm riding stop at your station? Ask while moving, and send the list of stops."],
    ["Station name length", "Is your station's name the same length as my nearest station's name? Spaces and hyphens count."],
    ...near("Street or path"),
  ]),
  ...list("matching", "Borders", ALL, [
    ["State", "Are you in the same state as me?"],
    ["County", "Are you in the same county as me?"],
    ["City", "Are you in the same city or town as me?"],
    ["District", "Are you in the same city district or borough as me?"],
  ]),
  ...list("matching", "Natural", ALL, [...near("Mountain"), ["Landmass", "Are you on the same landmass as me?"], ...near("Park")]),
  ...list("matching", "Places", ALL, near("Amusement park", "Zoo", "Aquarium", "Golf course", "Museum", "Movie theater")),
  ...list("matching", "Public services", ALL, near("Hospital", "Library", "Foreign consulate")),

  ...list("measuring", "Transit", ALL, than([["Commercial airport", "a commercial airport"], ["High-speed rail line", "a high-speed rail line"], ["Rail station", "a rail station"]])),
  ...list("measuring", "Borders", ALL, than([["International border", "an international border"], ["State border", "a state border"], ["County border", "a county border"]])),
  ...list("measuring", "Natural", ALL, [
    ["Sea level", "Is your elevation closer to or farther from sea level than mine?"],
    ...than([["Body of water", "a body of water"], ["Coastline", "a coastline"], ["Mountain", "a mountain"], ["Park", "a park"]]),
  ]),
  ...list("measuring", "Places", ALL, than([["Amusement park", "an amusement park"], ["Zoo", "a zoo"], ["Aquarium", "an aquarium"], ["Golf course", "a golf course"], ["Museum", "a museum"], ["Movie theater", "a movie theater"]])),
  ...list("measuring", "Public services", ALL, than([["Hospital", "a hospital"], ["Library", "a library"], ["Foreign consulate", "a foreign consulate"]])),

  ...list("thermometer", undefined, ALL, [travel(0.5), travel(3)]),
  ...list("thermometer", undefined, ["medium", "large"], [travel(10)]),
  ...list("thermometer", undefined, ["large"], [travel(50)]),

  ...list("radar", undefined, ALL, [...[0.25, 0.5, 1, 3, 5, 10, 25, 50, 100].map(within), ["Custom distance", "Are you within a distance of my choosing?"]]),

  ...list("photo", undefined, ALL, [
    ["A tree", "Send a photo of a tree, with the whole tree in frame."],
    ["The sky", "Set your phone on the ground and send a photo looking straight up."],
    ["You", "Send a selfie with your arm level and fully extended."],
    ["Widest street", "Send a photo of the widest street in your zone, showing both sides."],
    ["Tallest structure in sight", "Send a photo of the tallest structure you can see from where you are. Show both sides, with the top in the upper third."],
    ["Building from station", "Stand outside a station entrance and send a photo of any building you can see. Show both sides and the roof, with the top in the upper third."],
  ]),
  ...list("photo", undefined, ["medium", "large"], [
    ["Tallest building from station", "Stand outside a station entrance and send a photo of the tallest building you can see. Show both sides and the roof, with the top in the upper third."],
    ["Trace nearest street", "Trace the nearest mapped street or path from one intersection to the next, and send the shape."],
    ["Two buildings", "Send a photo of two buildings, including a 5 ft by 5 ft area with three distinct features."],
    ["Restaurant interior", "Send a photo of a restaurant's interior, taken through the window from outside with no zoom."],
    ["Train platform", "Send a photo of a train platform, including a 5 ft by 5 ft area with three distinct features."],
    ["Park", "Send a photo of a park with no zoom, your phone upright, and nothing within 5 ft of you."],
    ["Grocery store aisle", "Stand at the end of a grocery aisle and send a photo looking straight down it, with no zoom."],
    ["Place of worship", "Send a photo of a place of worship, including a 5 ft by 5 ft area with three distinct features."],
  ]),
  ...list("photo", undefined, ["large"], [
    ["Half mile of streets", "Trace a continuous half mile of mapped streets with five turns and no doubling back. Send the shape with north up."],
    ["Tallest mountain from station", "Send a photo at 3x zoom of the tallest mountain you can see from your station, with the peak in the upper third."],
    ["Biggest body of water", "Send a photo of the biggest body of water in your zone, showing both sides or the horizon, at up to 3x zoom."],
    ["Five buildings", "Send a photo of five buildings, showing their bases and up to four stories."],
  ]),

  ...list("tentacles", undefined, ["medium", "large"], ["Museums", "Libraries", "Movie theaters", "Hospitals"].map(tentacle(1))),
  ...list("tentacles", undefined, ["large"], ["Metro lines", "Zoos", "Aquariums", "Amusement parks"].map(tentacle(15))),
];

const BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));
export const question = (id: string): Question => {
  const q = BY_ID.get(id);
  if (!q) throw new Error(`Unknown question ${id}`);
  return q;
};
export const CUSTOM_RADAR = "radar-custom-distance";
export const answerMinutes = (q: Question, size: Size) => bySize(category(q.category).minutes, size);

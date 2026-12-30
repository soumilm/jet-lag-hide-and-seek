import { type Triple } from "./types";

export type CardFilter = "curse" | "time" | "powerup" | "veto" | "randomize" | "time-red";
export type Cost =
  | { kind: "text"; text: string }
  | { kind: "discard"; count: number; of?: CardFilter }
  | { kind: "hand" }
  | { kind: "minutes"; minutes: Triple }
  /** The curse only works if the roll is one of `ok`. */
  | { kind: "die"; ok: number[] };

interface Base { id: string; name: string; text: string; set: "base" | "vol1" }
export interface TimeCard extends Base { kind: "time"; copies: number; color: string; minutes?: Triple; percent?: number }
export interface PowerCard extends Base { kind: "powerup" | "trap" | "nothing"; copies: number; swap?: [discard: number, draw: number]; expand?: number }
export interface CurseCard extends Base {
  kind: "curse";
  cost: Cost;
  /** Seekers can't ask anything until they clear it. */
  blocks?: boolean;
  minutes?: Triple;
  /** Applies to this many upcoming questions, then clears itself. */
  questions?: number;
  /** Lasts for the rest of the round. */
  lasting?: boolean;
  /** Minutes the hiders can claim if the seekers break the curse. */
  bonus?: Triple;
  endgame?: "never" | "only";
  /** Asks hiders for details to send along with the curse. */
  note?: string;
}
export type CardDef = TimeCard | PowerCard | CurseCard;

const time = (id: string, color: string, copies: number, minutes: Triple, set: Base["set"] = "base"): TimeCard => ({
  id, kind: "time", set, copies, color, minutes, name: "Time bonus", text: "Adds {" + minutes.join("/") + "} minutes if it's still in your hand when you're found.",
});
const percent = (id: string, color: string, value: number): TimeCard => ({
  id, kind: "time", set: "vol1", copies: 4, color, percent: value, name: "Time bonus", text: `Adds ${value}% of your time hidden, not counting other bonuses, if it's still in your hand when you're found.`,
});
const swap = (discard: number, draw: number, set: Base["set"]): PowerCard => ({
  id: `swap-${discard}-${draw}`, kind: "powerup", set, copies: 4, swap: [discard, draw], name: `Discard ${discard}, draw ${draw}`, text: `Discard ${discard} other card${discard > 1 ? "s" : ""}, then draw ${draw} and keep them all.`,
});
const expand = (n: number, set: Base["set"]): PowerCard => ({
  id: `expand-${n}`, kind: "powerup", set, copies: 2, expand: n, name: `Draw ${n}, expand ${n}`, text: `Draw ${n} and keep. Your hand limit goes up by ${n} for the rest of the round.`,
});

const discard = (count: number, of?: CardFilter): Cost => ({ kind: "discard", count, of });
const pay = (text: string): Cost => ({ kind: "text", text });
const curse = (set: Base["set"]) => (id: string, name: string, cost: Cost, text: string, extra: Partial<CurseCard> = {}): CurseCard => ({ id, kind: "curse", set, name, cost, text, ...extra });
const base = curse("base");
const vol1 = curse("vol1");
const FIRST = { blocks: true } as const;

export const CARDS: CardDef[] = [
  time("time-red", "red", 25, [2, 3, 5]),
  time("time-orange", "orange", 15, [4, 6, 10]),
  time("time-yellow", "yellow", 10, [6, 9, 15]),
  time("time-green", "green", 3, [8, 12, 20]),
  time("time-blue", "blue", 2, [12, 18, 30]),
  time("time-black", "black", 4, [20, 36, 60], "vol1"),
  percent("percent-5", "red", 5),
  percent("percent-10", "orange", 10),
  { id: "veto", kind: "powerup", set: "base", copies: 4, name: "Veto", text: "Refuse the current question. Seekers get no answer, the question counts as used, and you draw nothing." },
  { id: "randomize", kind: "powerup", set: "base", copies: 4, name: "Randomize", text: "Swap the current question for a random unused one in the same category, then answer that instead." },
  { id: "duplicate", kind: "powerup", set: "base", copies: 2, name: "Duplicate", text: "Turns into a copy of another card in your hand. Left unplayed, it copies your best time bonus at the end." },
  swap(1, 2, "base"),
  swap(2, 3, "base"),
  swap(3, 4, "vol1"),
  expand(1, "base"),
  expand(2, "vol1"),
  { id: "move", kind: "powerup", set: "base", copies: 1, name: "Move", text: "Discard your whole hand and reveal your station. You get {10/20/60} minutes to set up a new hiding zone while seekers stay put and your clock pauses. Not in the endgame." },
  { id: "discard-me", kind: "powerup", set: "vol1", copies: 2, name: "Discard me", text: "Discard this to cover the full cost of a curse that is paid for with cards." },
  { id: "trap", kind: "trap", set: "vol1", copies: 5, name: "Time trap", text: "Place on a station and tell the seekers which one. It gains {4/6/10} minutes every {15/30/60} minutes. If seekers visit or pass through, you get that time." },
  { id: "nothing", kind: "nothing", set: "vol1", copies: 5, name: "Nothing", text: "Takes up space. It can't be played or used to pay for a curse." },

  base("zoologist", "Zoologist", pay("Photograph a wild animal."), "Photograph a wild animal. Seekers must photograph a wild animal of the same class (bird, mammal, fish, reptile, amphibian or bug).", { ...FIRST, note: "Which animal class?" }),
  base("unguided-tourist", "Unguided Tourist", pay("Seekers must be outside."), "Send an unzoomed, level Street View image from within 500 ft of the seekers, with a structure in it. They must find that spot without online research before asking or using transit, and send a photo as proof.", FIRST),
  base("endless-tumble", "Endless Tumble", { kind: "die", ok: [1, 2, 3, 4] }, "Seekers must throw a die at least 100 ft and have it land on 5 or 6. If they hit someone with it, claim {10/20/30} minutes.", { ...FIRST, bonus: [10, 20, 30] }),
  base("hidden-hangman", "Hidden Hangman", discard(2), "Seekers must beat you at hangman, with a five-letter word and seven wrong letters allowed, before asking or boarding transit. Reply within 30 seconds or the curse ends. They wait 10 minutes after a loss, and after {1/2/3} losses the curse ends following one last wait.", FIRST),
  base("overflowing-chalice", "Overflowing Chalice", discard(1), "For the next three questions, hiders draw one extra card to choose from.", { questions: 3 }),
  base("mediocre-travel-agent", "Mediocre Travel Agent", pay("The destination must be farther from you than the seekers are now, and they can't be on transit."), "Pick a public place within {0.25/0.25/0.5} miles of the seekers. They must spend {5/5/10} minutes there, send three photos and bring you a souvenir. If they lose it, claim {30/45/60} minutes.", { ...FIRST, bonus: [30, 45, 60], note: "Where are they going?" }),
  base("luxury-car", "Luxury Car", pay("Photograph a car you can identify."), "Seekers must photograph a car that costs more than yours did new.", { ...FIRST, note: "Make, model and price" }),
  base("u-turn", "U-Turn", pay("The seekers' next stop must be farther from you than they are."), "Seekers must get off at the next station, provided other transit serves it within {30/30/60} minutes."),
  base("bridge-troll", "Bridge Troll", pay("Seekers must be at least {1/5/30} miles away."), "Seekers must be under a bridge when they ask their next question.", { questions: 1 }),
  base("water-weight", "Water Weight", pay("Seekers must be within 1,000 ft of a body of water."), "Each seeker must get at least 2 liters of liquid and carry it for the rest of the round. If any is lost or abandoned, claim {30/30/60} minutes.", { ...FIRST, bonus: [30, 30, 60] }),
  base("jammed-door", "Jammed Door", discard(2), "To go through a doorway into a building or vehicle, seekers must roll 7 or more on two dice. After a miss, they wait {5/10/15} minutes to retry that doorway.", { minutes: [30, 60, 180] }),
  base("cairn", "Cairn", pay("Build a freestanding rock tower. You get one attempt."), "Seekers must stack found rocks in a freestanding tower as tall as yours. If it falls, they start over.", { ...FIRST, note: "How many rocks high?" }),
  base("urban-explorer", "Urban Explorer", discard(2), "Seekers can't ask questions while on transit or inside a station.", { lasting: true }),
  base("impressionable-consumer", "Impressionable Consumer", pay("The seekers' next question is free."), "Seekers must visit a place or buy a product they saw advertised in the real world, at least 100 ft from the ad.", FIRST),
  base("egg-partner", "Egg Partner", discard(2), "Seekers must get a real egg, which joins their team. If it cracks or gets left behind before the round ends, claim {30/45/60} minutes.", { ...FIRST, bonus: [30, 45, 60], endgame: "never" }),
  base("distant-cuisine", "Distant Cuisine", pay("Be at a restaurant in your zone that serves one foreign country's food."), "Seekers must visit a restaurant whose cuisine comes from a country at least as far away as yours.", { ...FIRST, note: "Restaurant and country" }),
  base("right-turn", "Right Turn", discard(1), "At intersections, seekers may only turn right. They may turn around at a dead end if there's no other option for 1,000 ft.", { minutes: [20, 40, 60] }),
  base("labyrinth", "Labyrinth", pay("Draw a solvable maze in up to {10/20/30} minutes, without looking up designs."), "Send your maze to the group chat. Seekers must solve it.", FIRST),
  base("bird-guide", "Bird Guide", pay("Film a bird. You get one attempt, up to {5/10/15} minutes."), "Seekers must film a bird without losing it from the frame for at least as long as you did.", { ...FIRST, note: "How long did you film?" }),
  base("spotty-memory", "Spotty Memory", discard(1, "time"), "One random question category is disabled. It changes at random after each question.", { lasting: true }),
  base("lemon-phylactery", "Lemon Phylactery", discard(1, "powerup"), "Each seeker must find a lemon and wear it on their skin or outer layer. If one stops touching its seeker, claim {30/45/60} minutes.", { ...FIRST, bonus: [30, 45, 60], endgame: "never" }),
  base("drained-brain", "Drained Brain", { kind: "hand" }, "Choose three questions from different categories. Seekers can't ask them for the rest of the round.", { lasting: true }),
  base("ransom-note", "Ransom Note", pay("Spell out \"ransom note\" in cut-out letters."), "The next question must be written with cut-out printed letters and words, using at least five words.", { questions: 1 }),
  base("gamblers-feet", "Gambler's Feet", { kind: "die", ok: [1, 3, 5] }, "Seekers must roll a die before walking and may take only that many steps before rolling again.", { minutes: [20, 40, 60] }),

  vol1("five-minute-king", "5-Minute King", discard(2, "time-red"), "All red time bonuses leave the deck for the rest of the round, and the deck is reshuffled.", { lasting: true }),
  vol1("anonymous-benefactor", "Anonymous Benefactor", pay("Do the same with your own money first."), "Seekers must leave a dollar in public and confirm that a stranger took it, without talking to anyone about it.", FIRST),
  vol1("archaeologist", "Archaeologist", pay("Photograph a structure you can date to a century."), "Seekers must find a structure from the same century or earlier.", { ...FIRST, note: "Structure and century" }),
  vol1("bargain-hunter", "Bargain Hunter", pay("Photograph a discounted price in a shop."), "Seekers must find an item with at least the same percentage off.", { ...FIRST, note: "What percentage off?" }),
  vol1("blind-wanderer", "Blind Wanderer", pay("Seekers must be at least {2/6/20} miles away."), "Seekers must ask their next question at least {1/3/10} miles from where they are now.", { questions: 1 }),
  vol1("chasm", "Chasm", discard(1, "randomize"), "For the next three questions, a die is rolled. On 1 to 4, the question is randomized.", { questions: 3 }),
  vol1("clone", "Clone", pay("Find a stranger to describe. No photos needed."), "Seekers must find a stranger who matches on sleeves, legwear length, glasses, hat and bag.", { ...FIRST, note: "Long or short sleeves and legs? Glasses, hat, bag?" }),
  vol1("curious-explorer", "Curious Explorer", pay("Seekers must be off transit, within half a mile of a museum open for another hour."), "Seekers must spend {10/20/30} minutes at a museum. If it charges, they can wait in the lobby or outside.", FIRST),
  vol1("data-leak", "Data Leak", { kind: "minutes", minutes: [4, 6, 10] }, "Whenever seekers board transit, they must tell you the route and destination, and stick to it unless forced off.", { lasting: true }),
  vol1("divine-blessing", "Divine Blessing", discard(3, "curse"), "Hiders keep every card they draw. The hand limit still applies.", { lasting: true }),
  vol1("empty-mind", "Empty Mind", pay("You can't draw any more cards this round."), "Play as soon as you draw it. Search the deck and take any three cards.", { lasting: true }),
  vol1("express-route", "Express Route", { kind: "minutes", minutes: [10, 15, 20] }, "Seekers can't get off transit unless they reach the end of the line.", { minutes: [10, 20, 30] }),
  vol1("featherless-flight", "Featherless Flight", pay("Throw a paper airplane once, measure it and pick it up."), "Seekers must fly a paper airplane at least as far as yours, then pick it up.", { ...FIRST, note: "How far did it fly?" }),
  vol1("freewheeler", "Freewheeler", pay("Seekers must be at least {2/5/50} miles away."), "Seekers must be on moving transit when they ask each of their next three questions.", { questions: 3 }),
  vol1("gilded-inquiry", "Gilded Inquiry", pay("The seekers' next question is free."), "Secretly choose a question. If seekers ask it, it is vetoed and you draw three cards.", { lasting: true }),
  vol1("grass-toucher", "Grass-Toucher", pay("You must be at least 250 ft from any named street."), "Seekers must be at least 250 ft from any named street when they ask their next question. No trespassing.", { questions: 1 }),
  vol1("hide-and-seek-ception", "Hide-and-Seek-Ception", pay("Seekers must be off transit, at least 1,000 ft from a station."), "One seeker hides at least 1,000 ft away and out of sight. The others must find them without asking for hints.", FIRST),
  vol1("impenetrable-fog", "Impenetrable Fog", { kind: "die", ok: [2, 4, 6] }, "At every intersection, seekers assign directions to die numbers and go where the roll says.", { minutes: [60, 60, 60] }),
  vol1("landline", "Landline", pay("Seekers must be at least {2/5/50} miles away."), "Seekers may use their phones for the game only while charging from a wall outlet.", { minutes: [120, 120, 120] }),
  vol1("long-shot", "Long Shot", pay("Seekers must be within {2/5/50} miles."), "Seekers have five minutes to guess your station once. If they're right, say so. If they're wrong, they're frozen for {18/27/45} minutes.", FIRST),
  vol1("mind-meld", "Mind Meld", discard(1), "Two seekers say a word at the same time and repeat until they match, aiming for the midpoint of the last two words. They wait {1/3/5} minutes between tries and can't reuse words.", FIRST),
  vol1("non-dominant-hand", "Non-Dominant Hand", discard(1), "Seekers can't use their dominant hand for anything in the game, including their phones.", { minutes: [30, 45, 60] }),
  vol1("okaihau-express", "Okaihau Express", discard(3, "time"), "Seekers must record themselves singing all of \"Okaihau Express\" from memory. It's on you to catch mistakes.", FIRST),
  vol1("open-mind", "Open Mind", { kind: "hand" }, "Hiders no longer have a hand limit.", { lasting: true }),
  vol1("oracle", "Oracle", discard(2), "Seekers must call a coin flip correctly three times in a row. They wait {1/3/5} minutes after each miss.", FIRST),
  vol1("passenger-princess", "Passenger Princess", discard(2), "One seeker you choose can't carry their things, research, hold maps or discuss the game, except to help clear curses. Needs at least two seekers.", { minutes: [30, 45, 60], note: "Which seeker?" }),
  vol1("plagued-word", "Plagued Word", pay("Seekers must be at least {1/3/25} miles away."), "Each question seekers ask creates a {0.25/1/5}-mile circle where they can't ask again until this ends.", { minutes: [60, 60, 120] }),
  vol1("planespotter", "Planespotter", pay("Seekers must be within 10 miles of a commercial airport."), "Seekers must send you a photo of an airplane.", FIRST),
  vol1("pomologist", "Pomologist", pay("Photograph a fruit and send its Wikipedia page."), "Seekers must find the same kind of fruit.", { ...FIRST, note: "Which fruit?" }),
  vol1("pong-champion", "Pong Champion", pay("Land a die in a cup up to 6 inches wide, within three tries."), "Seekers must make the same throw from the same distance, waiting {1/3/5} minutes between tries.", { ...FIRST, note: "From how far?" }),
  vol1("post-office", "Post Office", pay("Seekers must be within half a mile of a post office open for another hour. Give them your address privately."), "Seekers must mail you a letter containing their next question.", FIRST),
  vol1("prophet", "Prophet", discard(2), "Look at the top ten cards of the deck and put them in any order."),
  vol1("prosperous-home", "Prosperous Home", { kind: "minutes", minutes: [10, 15, 20] }, "Your hiding zone's radius grows by 50%.", { lasting: true }),
  vol1("queue", "Queue", pay("You must be waiting in a line."), "Seekers must wait in line for five minutes in total. Each line must have two people in it when they join, can be used once, and nobody may be let ahead.", FIRST),
  vol1("quill", "Quill", pay("Seekers must be at least 500 ft from any station."), "Seekers must spell the category they want to use by photographing handwritten letters made by strangers. Each photo counts for one letter.", FIRST),
  vol1("rewind", "Rewind", pay("The last question must have been asked in the endgame."), "Seekers must ask their next question from the exact place they asked the last one.", { questions: 1, endgame: "only" }),
  vol1("runner", "Runner", { kind: "minutes", minutes: [4, 6, 10] }, "Seekers must either run or stand still. Walking isn't allowed.", { minutes: [30, 45, 60] }),
  vol1("seabird", "Seabird", pay("Seekers must be off transit, within half a mile of a natural body of water."), "Seekers must photograph a bird within 10 ft of water. The curse ends by itself after {30/45/60} minutes.", { ...FIRST, minutes: [30, 45, 60] }),
  vol1("seventh-seal", "Seventh Seal", discard(6, "curse"), "Your time hidden so far is doubled."),
  vol1("shark", "Shark", discard(1, "powerup"), "Seekers must keep walking and can't stop for any reason.", { minutes: [30, 45, 60] }),
  vol1("shrewd-critic", "Shrewd Critic", pay("Seekers must be off transit, within 500 ft of a place rated 4.3 or higher on Google Maps."), "Seekers must visit a place they believe is rated 4.3 or higher, without checking online. They wait {2/5/10} minutes after a wrong guess.", FIRST),
  vol1("sniper", "Sniper", pay("Take a photo of the seekers and send it to them."), "Seekers have 60 seconds to photograph you, which ends the round. If they miss, you draw five cards and lose your hand limit.", { minutes: [1, 1, 1] }),
  vol1("soothsayer", "Soothsayer", discard(1, "curse"), "After each question, hiders may predict the next one. A right guess triples the cards earned, and a wrong guess earns none.", { lasting: true }),
  vol1("strider", "Strider", pay("Walk or run for up to 30 minutes and measure the distance."), "Seekers must cover the same distance together on foot.", { ...FIRST, note: "How far did you go?" }),
  vol1("strongman", "Strongman", pay("One hider does as many push-ups as they can in 15 minutes."), "Seekers must do the same number between them, in the same style.", { ...FIRST, note: "How many, and what style?" }),
  vol1("tiny-home", "Tiny Home", pay("Your hiding zone's radius is halved, and you must already be inside it."), "Time bonus cards in hand at the end are worth 50% more.", { lasting: true, endgame: "never" }),
  vol1("trickster", "Trickster", discard(1, "curse"), "Hiders may lie, or send a false photo, for one of the next three questions.", { questions: 3 }),
  vol1("untethered-spirit", "Untethered Spirit", pay("You must share your live location with the seekers in the group chat."), "Hiders can move around their zone during the endgame.", { lasting: true }),
  vol1("void", "Void", discard(1, "veto"), "For the next three questions, a die is rolled. On 1 to 4, the question is vetoed.", { questions: 3 }),
  vol1("zipped-lip", "Zipped Lip", discard(1, "powerup"), "Seekers can communicate with each other only through gestures and closed-mouth sounds.", { minutes: [10, 20, 30] }),
];

const BY_ID = new Map(CARDS.map((c) => [c.id, c]));
export const card = (id: string): CardDef => {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`Unknown card ${id}`);
  return def;
};
export const title = (def: CardDef) => (def.kind === "curse" ? `Curse: ${def.name}` : def.name);

export function matches(id: string, filter?: CardFilter) {
  const def = card(id);
  if (def.kind === "nothing") return false;
  if (!filter) return true;
  if (filter === "curse" || filter === "time") return def.kind === filter;
  if (filter === "powerup") return def.kind === "powerup" && def.id !== "discard-me";
  return def.id === filter;
}

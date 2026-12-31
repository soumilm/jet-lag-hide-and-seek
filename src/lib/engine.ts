import { CARDS, type CurseCard, card, matches, title } from "./cards";
import { activeQuestion, askBlock, gameNow, hiddenMs, questionBlock } from "./clock";
import { milesBetween } from "./geo";
import { CATEGORIES, CUSTOM_RADAR, QUESTIONS, answerMinutes, category, question } from "./questions";
import { type ActiveCurse, type Card, type Draw, type Game, type LatLng, type LogKind, type Role, type Size, bySize } from "./types";

export class RuleError extends Error {}
const must: (ok: unknown, message: string) => asserts ok = (ok, message) => {
  if (!ok) throw new RuleError(message);
};

export type Rng = () => number;
export const MIN = 60_000;
export const HIDE_MINUTES: Record<Size, number> = { small: 30, medium: 60, large: 180 };
const BASE_LIMIT = 6;

const die = (rng: Rng) => 1 + Math.floor(rng() * 6);
const pickOne = <T>(items: T[], rng: Rng) => items[Math.floor(rng() * items.length)];
function shuffle<T>(items: T[], rng: Rng) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function newGame(prev?: Game): Game {
  return {
    round: (prev?.round ?? 0) + 1, phase: "lobby", size: null, expansion: prev?.expansion ?? true, players: prev?.players ?? {},
    hideEndsAt: 0, seekAt: 0, pausedAt: null, endedAt: null, endedFrom: null, endedBy: null, excludedMs: 0, bonusMs: 0, endgame: false,
    deck: [], discard: [], hand: [], limitBonus: 0, unlimited: false, noDraws: false, draws: [], nextFree: false,
    active: null, history: [], banned: [], gilded: null, disabledCat: null, curses: [], traps: [], move: null, log: [], seq: prev?.seq ?? 0,
  };
}

export const handLimit = (g: Game) => (g.unlimited ? Infinity : BASE_LIMIT + g.limitBonus);
const curseDef = (c: ActiveCurse) => card(c.def) as CurseCard;
const hasCurse = (g: Game, id: string) => g.curses.some((c) => c.def === id && !c.clearedAt);
const nextId = (g: Game, prefix: string) => `${prefix}${++g.seq}`;

const names = (cards: Card[]) => cards.map((c) => title(card(c.def))).join(", ");

function log(g: Game, now: number, text: string, kind: LogKind = "game", to: "all" | Role = "all", detail?: string) {
  g.log.push({ id: ++g.seq, at: now, text, to, kind, detail: detail || undefined });
  if (g.log.length > 600) g.log.shift();
}

/** Credits a player with everything logged after `since`. */
export function credit(g: Game, since: number, name: string) {
  for (const entry of g.log) if (entry.id > since) entry.by = name;
}

// Lobby and admin

export function join(g: Game, id: string, name: string) {
  const clean = name.trim().replace(/\s+/g, " ").slice(0, 24);
  must(clean, "Enter your name.");
  const existing = Object.values(g.players).find((p) => p.name.toLowerCase() === clean.toLowerCase());
  if (existing) return existing;
  must(Object.keys(g.players).length < 40, "The game is full.");
  return (g.players[id] = { id, name: clean, role: null });
}

export function chooseRole(g: Game, id: string, role: Role, now: number) {
  const p = g.players[id];
  must(p, "Player not found.");
  must(g.phase === "lobby" || !p.role, "Sides are locked during a round. Ask the admin to switch you.");
  setRole(g, id, role, now);
}

export function setRole(g: Game, id: string, role: Role, now: number) {
  g.players[id].role = role;
  if (g.phase !== "lobby") log(g, now, `${g.players[id].name} joined the ${role}s.`);
}

export function start(g: Game, size: Size, expansion: boolean, now: number, rng: Rng) {
  must(g.phase === "lobby", "A round is already running.");
  const roles = Object.values(g.players).map((p) => p.role);
  must(roles.includes("hider"), "At least one player must be a hider.");
  must(roles.includes("seeker"), "At least one player must be a seeker.");
  g.size = size;
  g.expansion = expansion;
  g.phase = "hiding";
  g.hideEndsAt = now + HIDE_MINUTES[size] * MIN;
  g.deck = shuffle(
    CARDS.filter((c) => expansion || c.set === "base").flatMap((c) =>
      Array.from({ length: c.kind === "curse" ? 1 : c.copies }, (_, i): Card => ({ id: `${c.id}~${i}`, def: c.id })),
    ),
    rng,
  );
  log(g, now, "The round started. Hiders, go hide.");
}

export function pause(g: Game, now: number) {
  must((g.phase === "hiding" || g.phase === "seeking") && !g.pausedAt, "Nothing to pause.");
  g.pausedAt = now;
  log(g, now, "The game is paused.");
}

export function resume(g: Game, now: number) {
  must(g.pausedAt && !g.endedAt, "The game isn't paused.");
  const d = now - g.pausedAt;
  g.pausedAt = null;
  if (g.phase === "hiding") g.hideEndsAt += d;
  else g.seekAt += d;
  if (g.active) {
    g.active.askedAt += d;
    if (g.active.deadline) g.active.deadline += d;
  }
  if (g.move) {
    g.move.startedAt += d;
    g.move.endsAt += d;
  }
  for (const c of g.curses) if (!c.clearedAt && c.endsAt) c.endsAt += d;
  for (const t of g.traps) t.placedAt += d;
  log(g, now, "The game resumed.");
}

export function changeHideTime(g: Game, minutes: number, now: number) {
  must(g.phase === "hiding", "The hiding period is over.");
  must(Number.isFinite(minutes), "Enter a number of minutes.");
  g.hideEndsAt = Math.max(gameNow(g, now), g.hideEndsAt + minutes * MIN);
  log(g, now, `The admin ${minutes > 0 ? "added" : "removed"} ${Math.abs(minutes)} minutes of hiding time.`);
}

export function startSeeking(g: Game, now: number) {
  must(g.phase === "hiding", "The hiding period is over.");
  must(!g.pausedAt, "Resume the game first.");
  g.hideEndsAt = now;
}

export function end(g: Game, by: "hider" | "admin", now: number) {
  must(g.phase === "seeking" || (by === "admin" && g.phase === "hiding"), "There is no round to end.");
  g.endedFrom = g.phase as "hiding" | "seeking";
  g.endedAt = g.pausedAt ?? now;
  g.endedBy = by;
  g.phase = "ended";
  log(g, now, by === "hider" ? "The hiders were found." : "The admin ended the round.");
}

export function undoEnd(g: Game, by: "hider" | "admin", now: number) {
  must(g.phase === "ended" && g.endedFrom, "The round hasn't ended.");
  must(by === "admin" || g.endedBy === "hider", "Only the admin can reopen this round.");
  g.phase = g.endedFrom;
  g.endedAt = g.endedFrom = g.endedBy = null;
  log(g, now, "The round is back on. The clock kept running.");
}

// Time passing

/** Applies everything that happens by itself. Returns whether anything changed. */
export function settle(g: Game, now: number, rng: Rng): boolean {
  if (g.pausedAt || (g.phase !== "hiding" && g.phase !== "seeking")) return false;
  const before = g.seq;
  if (g.phase === "hiding") {
    if (now < g.hideEndsAt) return false;
    g.phase = "seeking";
    g.seekAt = g.hideEndsAt;
    log(g, g.hideEndsAt, "The hiding period is over. Seekers, go.");
  }
  if (g.move && now >= g.move.endsAt) {
    g.excludedMs += g.move.endsAt - g.move.startedAt;
    log(g, g.move.endsAt, "The move is over. Seekers can go again.");
    g.move = null;
  }
  const a = g.active;
  if (a?.status === "open" && a.auto && now >= a.deadline!) answer(g, a.auto.text, a.auto.prediction, a.deadline!, rng);
  for (const c of g.curses) {
    if (c.clearedAt || !c.endsAt || now < c.endsAt) continue;
    c.clearedAt = c.endsAt;
    log(g, c.endsAt, `${curseDef(c).name} ended.`, "curse");
    if (c.def === "sniper") {
      g.unlimited = true;
      queueDraw(g, 5, 5, "Sniper");
    }
  }
  openDraws(g, now, rng);
  return g.seq !== before;
}

// Drawing

function queueDraw(g: Game, draw: number, keep: number, reason: string) {
  if (g.noDraws) return;
  g.draws.push({ id: nextId(g, "d"), kind: "keep", draw, keep, reason });
}

function take(g: Game, count: number, rng: Rng) {
  const out: Card[] = [];
  while (out.length < count) {
    if (!g.deck.length) {
      if (!g.discard.length) break;
      g.deck = shuffle(g.discard, rng);
      g.discard = [];
    }
    out.push(g.deck.shift()!);
  }
  return out;
}

/** Deals waiting draws, one at a time, for as long as the hand is within its limit. */
function openDraws(g: Game, now: number, rng: Rng) {
  while (g.draws.length && !g.draws[0].cards && g.hand.length <= handLimit(g)) {
    const d = g.draws[0];
    const cards = take(g, d.draw, rng);
    const keep = hasCurse(g, "divine-blessing") ? cards.length : Math.min(d.keep, cards.length);
    if (keep < cards.length) {
      d.cards = cards;
      d.keep = keep;
      if (d.kind === "keep") log(g, now, `${d.reason}: drew ${names(cards)}.`, "card", "hider", `Choose ${keep} to keep.`);
      return;
    }
    g.draws.shift();
    g.hand.push(...cards);
    log(g, now, `${d.reason}: drew ${names(cards) || "nothing, the deck is empty"}.`, "card", "hider");
  }
}

export function pick(g: Game, drawId: string, ids: string[], now: number, rng: Rng) {
  must(g.phase === "seeking" && !g.pausedAt, "You can't pick cards right now.");
  const d = g.draws[0];
  must(d?.id === drawId && d.cards, "Another hider already made this choice.");
  const chosen = [...new Set(ids)].map((id) => d.cards!.find((c) => c.id === id));
  must(chosen.length === d.keep && chosen.every(Boolean), `Choose exactly ${d.keep}.`);
  const cards = chosen as Card[];
  const rest = d.cards.filter((c) => !cards.includes(c));
  g.draws.shift();
  if (d.kind === "order") {
    g.deck.unshift(...cards);
    log(g, now, "Reordered the top of the deck.", "card", "hider");
  } else {
    g.hand.push(...cards);
    if (d.kind === "search") g.deck = shuffle(rest, rng);
    else g.discard.push(...rest);
    log(g, now, `${d.reason}: kept ${names(cards)}.`, "card", "hider", d.kind === "keep" ? `Discarded ${names(rest)}.` : undefined);
  }
  openDraws(g, now, rng);
}

export function manualDraw(g: Game, draw: number, keep: number, now: number, rng: Rng) {
  must(g.phase === "seeking" && !g.pausedAt, "You can't draw right now.");
  must(Number.isInteger(draw) && Number.isInteger(keep) && draw >= 1 && draw <= 10 && keep >= 1 && keep <= draw, "Draw 1 to 10 cards and keep at least one.");
  must(!g.noDraws, "Empty Mind stops you from drawing.");
  queueDraw(g, draw, keep, "Manual draw");
  log(g, now, `Hiders made a manual draw: draw ${draw}, keep ${keep}.`, "card");
  openDraws(g, now, rng);
}

export function adjustTime(g: Game, minutes: number, now: number) {
  must(g.phase === "seeking" || g.phase === "ended", "There is no round to adjust.");
  must(Number.isFinite(minutes) && minutes !== 0 && Math.abs(minutes) <= 600, "Enter a number of minutes.");
  g.bonusMs += minutes * MIN;
  log(g, now, `Hiders changed their bonus time by ${minutes > 0 ? "+" : ""}${minutes} min.`);
}

// Questions

export function ask(g: Game, by: string, qid: string, loc: LatLng | undefined, customMiles: number | undefined, now: number, rng: Rng) {
  const blocked = askBlock(g);
  must(!blocked, blocked ?? "");
  const q = QUESTIONS.find((x) => x.id === qid);
  must(q, "Question not found.");
  const reason = questionBlock(g, q);
  must(!reason, reason ?? "");
  let miles = q.miles;
  if (qid === CUSTOM_RADAR) {
    must(customMiles && Number.isFinite(customMiles) && customMiles > 0 && customMiles <= 500, "Enter a distance in miles.");
    miles = customMiles;
  }
  must(loc, "Your location is needed to ask a question.");
  const base = { id: nextId(g, "q"), qid, by, miles, askedAt: now };
  if (q.category === "thermometer") {
    g.active = { ...base, status: "traveling", startLoc: loc };
    log(g, now, `Seekers started a ${q.miles}-mile thermometer.`, "question");
    return;
  }
  g.active = { ...base, status: "open", loc };
  openQuestion(g, now, rng);
}

/** `anyway` skips the distance check, for when a phone's location is wrong. Everyone sees that it was used. */
export function arrive(g: Game, loc: LatLng | undefined, anyway: boolean, now: number, rng: Rng) {
  must(g.phase === "seeking" && !g.pausedAt, "The game isn't running.");
  must(g.active?.status === "traveling", "No thermometer is in progress.");
  must(loc, "Your location is needed to ask a question.");
  const needed = g.active.miles ?? 0;
  const traveled = milesBetween(g.active.startLoc!, loc);
  const distance = `${floorMiles(traveled)} of ${needed} miles`;
  must(anyway || traveled >= needed, `You've only traveled ${distance}.`);
  g.active.loc = loc;
  log(g, now, "Seekers ended the thermometer.", "question", "all", traveled >= needed ? `Traveled ${floorMiles(traveled)} miles in a straight line.` : `Their location showed ${distance}. They said it was wrong and ended it anyway.`);
  openQuestion(g, now, rng);
}
/** Rounds down, so a trip never looks finished before it is. */
export const floorMiles = (miles: number) => (Math.floor(miles * 100) / 100).toFixed(2);

export function cancelTravel(g: Game, now: number) {
  must(!g.pausedAt && g.active?.status === "traveling", "No thermometer is in progress.");
  must(!g.active.processed, "This thermometer was set by a randomize and can't be canceled.");
  g.active = null;
  log(g, now, "Seekers canceled the thermometer.", "question");
}

function openQuestion(g: Game, now: number, rng: Rng) {
  const a = g.active!;
  a.status = "open";
  a.askedAt = now;
  a.deadline = now + answerMinutes(question(a.qid), g.size!) * MIN;
  log(g, now, `${g.players[a.by]?.name ?? "A seeker"} asked: ${questionLabel(a.qid, a.miles)}`, "question");
  if (a.processed) return;
  a.processed = true;
  a.free = g.nextFree;
  g.nextFree = false;

  const gilded = g.gilded === a.qid;
  const rolls: string[] = [];
  for (const c of g.curses) {
    if (c.clearedAt || c.left === undefined) continue;
    if (c.def === "trickster") a.shaky = true;
    if (c.def === "overflowing-chalice") a.extraDraw = (a.extraDraw ?? 0) + 1;
    if (c.def === "void" || c.def === "chasm") {
      const roll = die(rng);
      log(g, now, `${curseDef(c).name} rolled ${roll}${roll <= 4 ? "." : ", so nothing happens."}`, "curse");
      if (roll <= 4) rolls.push(c.def);
    }
    if (--c.left === 0) {
      c.clearedAt = now;
      log(g, now, `${curseDef(c).name} ended.`, "curse");
    }
  }
  if (g.disabledCat) {
    g.disabledCat = pickOne(CATEGORIES, rng).id;
    log(g, now, `Spotty Memory now disables ${category(g.disabledCat).name}.`, "curse");
  }
  if (gilded) {
    g.gilded = null;
    const c = g.curses.find((x) => x.def === "gilded-inquiry" && !x.clearedAt);
    if (c) c.clearedAt = now;
    log(g, now, "That was the Gilded Inquiry question.", "curse");
    vetoActive(g, now);
    queueDraw(g, 3, 3, "Gilded Inquiry");
    openDraws(g, now, rng);
    return;
  }
  if (rolls.includes("chasm")) randomizeActive(g, now, rng);
  if (rolls.includes("void")) vetoActive(g, now);
}

export const questionLabel = (qid: string, miles?: number) => {
  const q = question(qid);
  return qid === CUSTOM_RADAR && miles ? `Are you within ${miles} ${miles === 1 ? "mile" : "miles"} of me?` : q.text;
};

function vetoActive(g: Game, now: number) {
  g.history.push({ ...g.active!, status: "vetoed", auto: undefined });
  g.active = null;
  log(g, now, "The question was vetoed.", "answer");
}

const randomPool = (g: Game) => {
  const current = activeQuestion(g)!;
  return QUESTIONS.filter((q) => q.category === current.category && q.id !== current.id && q.id !== CUSTOM_RADAR && !["Already used.", "Not part of this game size.", "Banned by the Drained Brain curse."].includes(questionBlock(g, q) ?? ""));
};

function randomizeActive(g: Game, now: number, rng: Rng) {
  const next = pickOne(randomPool(g), rng);
  if (!next) return;
  const a = g.active!;
  a.qid = next.id;
  a.miles = next.miles;
  a.auto = undefined;
  a.askedAt = now;
  if (next.category === "thermometer" && a.startLoc && a.loc && milesBetween(a.startLoc, a.loc) < (next.miles ?? 0)) {
    a.status = "traveling";
    a.deadline = undefined;
  } else {
    a.deadline = now + answerMinutes(next, g.size!) * MIN;
  }
  log(g, now, `The question was randomized. New question: ${next.text}`, "question");
}

/** Saves an answer to send when the time is up. `qid` guards against a question that was swapped a moment ago. */
export function setAuto(g: Game, qid: string, text: string, prediction: "right" | "wrong" | undefined, now: number) {
  must(g.phase === "seeking" && !g.pausedAt, "The game isn't running.");
  const a = g.active;
  must(a?.status === "open" && a.qid === qid, "This question is no longer open.");
  must(now < a.deadline!, "Time is up, so send the answer now.");
  const clean = text.trim().slice(0, 200);
  must(clean, "Choose an answer.");
  a.auto = { text: clean, prediction };
  log(g, now, `"${clean}" will be sent when the time is up.`, "answer", "hider");
}

export function cancelAuto(g: Game, now: number) {
  must(g.active?.auto, "No answer is waiting to be sent.");
  g.active.auto = undefined;
  log(g, now, "The automatic answer was canceled.", "answer", "hider");
}

export function answer(g: Game, text: string, prediction: "right" | "wrong" | undefined, now: number, rng: Rng) {
  must(g.phase === "seeking" && !g.pausedAt, "The game isn't running.");
  const a = g.active;
  must(a?.status === "open" && a.deadline, "This question was already answered.");
  const clean = text.trim().slice(0, 200);
  must(clean, "Enter an answer.");
  const late = now > a.deadline;
  if (late) g.excludedMs += now - a.deadline;
  g.history.push({ ...a, status: "answered", answer: clean, late, auto: undefined });
  g.active = null;
  log(g, now, `Hiders answered: ${clean}${late ? " (late, so no cards)" : ""}`, "answer", "all", questionLabel(a.qid, a.miles));
  if (late || a.free) return;
  if (!hasCurse(g, "soothsayer")) prediction = undefined;
  const cat = category(question(a.qid).category);
  const times = prediction === "right" ? 3 : prediction === "wrong" ? 0 : 1;
  for (let i = 0; i < times; i++) queueDraw(g, cat.draw + (a.extraDraw ?? 0), cat.keep, `${cat.name} reward`);
  openDraws(g, now, rng);
}

// Playing cards

export interface PlayOptions { pay?: string[]; target?: string; note?: string; questions?: string[] }

const inPlay = (g: Game) => must(g.phase === "seeking" && !g.pausedAt && !g.move, "You can't play cards right now.");

function spend(g: Game, ids: string[]) {
  for (const id of ids) {
    const i = g.hand.findIndex((c) => c.id === id);
    must(i >= 0, "That card is no longer in your hand.");
    g.discard.push(...g.hand.splice(i, 1));
  }
}

export function discardCard(g: Game, id: string, now: number, rng: Rng) {
  inPlay(g);
  const c = g.hand.find((x) => x.id === id);
  must(c, "That card is no longer in your hand.");
  spend(g, [id]);
  log(g, now, `Discarded ${title(card(c.def))}.`, "card", "hider");
  openDraws(g, now, rng);
}

export function play(g: Game, id: string, opts: PlayOptions, now: number, rng: Rng) {
  inPlay(g);
  const held = g.hand.find((c) => c.id === id);
  must(held, "That card is no longer in your hand.");
  const def = card(held.def);
  const pay = [...new Set(opts.pay ?? [])];
  const payCards = pay.map((p) => g.hand.find((c) => c.id === p));
  must(!pay.includes(id) && payCards.every(Boolean), "Choose other cards from your hand.");

  if (def.kind === "curse") {
    castCurse(g, held, def, payCards as Card[], opts, now, rng);
  } else if (def.kind === "trap") {
    const station = opts.note?.trim().slice(0, 80);
    must(station, "Enter a station.");
    g.hand.splice(g.hand.indexOf(held), 1);
    g.traps.push({ id: held.id, station, placedAt: now });
    log(g, now, `Hiders placed a time trap at ${station}.`, "curse");
  } else if (def.id === "veto" || def.id === "randomize") {
    must(g.active?.status === "open", "Play this while a question is waiting for an answer.");
    must(now <= g.active.deadline!, "Time is up, so you have to answer this question.");
    must(def.id === "veto" || randomPool(g).length, "No unused questions are left in this category.");
    spend(g, [id]);
    log(g, now, `Played ${title(def)}.`, "card", "hider");
    if (def.id === "veto") vetoActive(g, now);
    else randomizeActive(g, now, rng);
  } else if (def.id === "duplicate") {
    const target = g.hand.find((c) => c.id === opts.target);
    must(target && target.id !== id && target.def !== "duplicate", "Choose a card to copy.");
    held.def = target.def;
    log(g, now, `Duplicate is now ${title(card(target.def))}.`, "card", "hider");
  } else if (def.id === "move") {
    must(!g.endgame, "Move can't be played in the endgame.");
    must(!g.active, "Answer the current question first.");
    const station = opts.note?.trim().slice(0, 80);
    must(station, "Enter the station you're leaving.");
    for (const d of g.draws) g.discard.push(...(d.cards ?? []));
    g.draws = [];
    const lost = g.hand.filter((c) => c !== held);
    spend(g, g.hand.map((c) => c.id));
    log(g, now, "Played Move.", "card", "hider", lost.length ? `Discarded ${names(lost)}.` : undefined);
    g.beforeMove = g.history.length;
    g.move = { startedAt: now, endsAt: now + bySize([10, 20, 60], g.size!) * MIN, station };
    log(g, now, `Hiders are moving. Their old station was ${station}. Seekers, stay where you are.`);
  } else if (def.kind === "powerup" && def.swap) {
    must(pay.length === def.swap[0], `Choose ${def.swap[0]} to discard.`);
    spend(g, [id, ...pay]);
    log(g, now, `Played ${title(def)}.`, "card", "hider", `Discarded ${names(payCards as Card[])}.`);
    queueDraw(g, def.swap[1], def.swap[1], def.name);
  } else if (def.kind === "powerup" && def.expand) {
    spend(g, [id]);
    g.limitBonus += def.expand;
    log(g, now, `Played ${title(def)}.`, "card", "hider", g.unlimited ? undefined : `You can now hold ${handLimit(g)} cards.`);
    queueDraw(g, def.expand, def.expand, def.name);
  } else {
    throw new RuleError("This card can't be played on its own.");
  }
  openDraws(g, now, rng);
}

function castCurse(g: Game, held: Card, def: CurseCard, payCards: Card[], opts: PlayOptions, now: number, rng: Rng) {
  const size = g.size!;
  must(!(def.endgame === "never" && g.endgame), "This curse can't be played in the endgame.");
  must(!(def.endgame === "only" && !g.endgame), "This curse can only be played in the endgame.");
  must(!def.blocks || !g.curses.some((c) => !c.clearedAt && curseDef(c).blocks), "Only one curse that stops questions can be active at a time.");
  const questions = [...new Set(opts.questions ?? [])];
  if (def.id === "drained-brain") {
    const qs = questions.map((q) => QUESTIONS.find((x) => x.id === q));
    must(qs.length === 3 && qs.every((q) => q && !questionBlock(g, q)) && new Set(qs.map((q) => q!.category)).size === 3, "Choose three unused questions from different categories.");
  }
  if (def.id === "gilded-inquiry") {
    const q = QUESTIONS.find((x) => x.id === questions[0]);
    must(questions.length === 1 && q && !questionBlock(g, q), "Choose one unused question.");
  }
  if (def.id === "passenger-princess") must(Object.values(g.players).filter((p) => p.role === "seeker").length > 1, "This needs at least two seekers.");

  const { cost } = def;
  const before = g.hand.filter((c) => c !== held);
  const covered = payCards.length === 1 && payCards[0].def === "discard-me";
  if (cost.kind === "hand") {
    const rest = g.hand.filter((c) => c.id !== held.id);
    spend(g, (covered ? payCards : rest).map((c) => c.id));
  } else if (cost.kind === "discard" || cost.kind === "minutes") {
    if (!covered && cost.kind === "discard") must(payCards.length === cost.count && payCards.every((c) => matches(c.def, cost.of)), "Choose the right cards to pay for this curse.");
    if (!covered && cost.kind === "minutes") {
      const minutes = payCards.map((c) => card(c.def)).map((d) => (d.kind === "time" && d.minutes ? bySize(d.minutes, size) : 0));
      must(minutes.every(Boolean) && minutes.reduce((a, b) => a + b, 0) >= bySize(cost.minutes, size), `Choose time bonuses worth at least ${bySize(cost.minutes, size)} minutes.`);
    }
    spend(g, payCards.map((c) => c.id));
  }
  spend(g, [held.id]);
  const paid = before.filter((c) => !g.hand.includes(c));
  const secret = def.id === "gilded-inquiry" ? `Secret question: ${question(questions[0]).text}` : "";
  log(g, now, `Played ${def.name}.`, "card", "hider", [paid.length ? `Paid with ${names(paid)}.` : "", secret].filter(Boolean).join(" "));

  if (cost.kind === "die") {
    const roll = die(rng);
    if (!cost.ok.includes(roll)) return log(g, now, `You rolled ${roll}, so ${def.name} had no effect.`, "card", "hider");
    log(g, now, `You rolled ${roll}. ${def.name} takes effect.`, "card", "hider");
  }

  const active: ActiveCurse = { id: nextId(g, "c"), def: def.id, note: opts.note?.trim().slice(0, 200) || undefined, castAt: now, left: def.questions };
  if (def.minutes) active.endsAt = now + bySize(def.minutes, size) * MIN;
  g.curses.push(active);
  const banned = def.id === "drained-brain" ? `Banned: ${questions.map((q) => question(q).text).join(" / ")}` : "";
  log(g, now, `Hiders cast ${def.name}.`, "curse", "all", [active.note, banned].filter(Boolean).join(" "));

  switch (def.id) {
    case "impressionable-consumer":
      g.nextFree = true;
      break;
    case "gilded-inquiry":
      g.nextFree = true;
      g.gilded = questions[0];
      break;
    case "drained-brain":
      g.banned.push(...questions);
      break;
    case "spotty-memory":
      g.disabledCat = pickOne(CATEGORIES, rng).id;
      log(g, now, `Spotty Memory disables ${category(g.disabledCat).name}.`, "curse");
      break;
    case "open-mind":
      g.unlimited = true;
      break;
    case "five-minute-king":
      g.deck = shuffle([...g.deck, ...g.discard].filter((c) => c.def !== "time-red"), rng);
      g.discard = [];
      break;
    case "seventh-seal":
      g.bonusMs += hiddenMs(g, now);
      active.clearedAt = now;
      break;
    case "empty-mind":
      g.deck.push(...g.draws.flatMap((d) => d.cards ?? []));
      g.draws = [{ id: nextId(g, "d"), kind: "search", draw: 0, keep: Math.min(3, g.deck.length), reason: "Empty Mind", cards: g.deck }];
      g.deck = [];
      g.noDraws = true;
      break;
    case "prophet": {
      const cards = take(g, 10, rng);
      const order: Draw = { id: nextId(g, "d"), kind: "order", draw: 0, keep: cards.length, reason: "Prophet", cards };
      g.draws.unshift(order);
      active.clearedAt = now;
      break;
    }
  }
}

export function clearCurse(g: Game, id: string, by: Role, now: number) {
  must(g.phase === "seeking" && !g.pausedAt, "The game isn't running.");
  const c = g.curses.find((x) => x.id === id && !x.clearedAt);
  must(c, "That curse is already cleared.");
  must(by === "hider" || !curseDef(c).lasting, "This curse lasts for the rest of the round.");
  must(!["divine-blessing", "open-mind", "empty-mind", "drained-brain", "five-minute-king", "gilded-inquiry"].includes(c.def), "This curse can't be cleared.");
  c.clearedAt = now;
  if (c.def === "spotty-memory") g.disabledCat = null;
  log(g, now, `${curseDef(c).name} was cleared by the ${by}s.`, "curse");
}

export function claimBonus(g: Game, id: string, now: number) {
  must(g.phase === "seeking" || g.phase === "ended", "There is no round to adjust.");
  const c = g.curses.find((x) => x.id === id);
  const bonus = c && curseDef(c).bonus;
  must(c && bonus && !c.awarded, "That bonus was already claimed.");
  c.awarded = true;
  g.bonusMs += bySize(bonus, g.size!) * MIN;
  log(g, now, `Hiders claimed ${bySize(bonus, g.size!)} minutes because ${curseDef(c).name} was broken.`, "curse");
}

export const trapMinutes = (g: Pick<Game, "pausedAt" | "endedAt" | "size">, placedAt: number, now: number) =>
  Math.floor((gameNow(g, now) - placedAt) / (bySize([15, 30, 60], g.size!) * MIN)) * bySize([4, 6, 10], g.size!);

export function springTrap(g: Game, id: string, now: number) {
  must(g.phase === "seeking" && !g.pausedAt, "The game isn't running.");
  const t = g.traps.find((x) => x.id === id);
  must(t, "That trap is already gone.");
  const minutes = trapMinutes(g, t.placedAt, now);
  g.traps = g.traps.filter((x) => x !== t);
  g.discard.push({ id: t.id, def: "trap" });
  g.bonusMs += minutes * MIN;
  log(g, now, `Seekers set off the time trap at ${t.station}. Hiders gained ${minutes} minutes.`, "curse");
}

export function setEndgame(g: Game, on: boolean, now: number) {
  must(g.phase === "seeking" && !g.pausedAt && !g.move, "The game isn't running.");
  must(g.endgame !== on, on ? "The endgame already started." : "The endgame hasn't started.");
  g.endgame = on;
  log(g, now, on ? "The endgame started. Hiders, stay in your final spot." : "The endgame was called off.");
}

// Scoring

export function score(g: Game, now: number) {
  const hidden = hiddenMs(g, now);
  const worth = (id: string) => {
    const def = card(id);
    if (def.kind !== "time") return 0;
    return def.percent ? (hidden * def.percent) / 100 : bySize(def.minutes!, g.size!) * MIN;
  };
  const values = g.hand.map((c) => worth(c.def));
  const best = Math.max(0, ...values);
  let cards = values.reduce((a, b) => a + b, 0) + best * g.hand.filter((c) => c.def === "duplicate").length;
  if (hasCurse(g, "tiny-home")) cards *= 1.5;
  return { hidden, cards, bonus: g.bonusMs, total: hidden + cards + g.bonusMs };
}

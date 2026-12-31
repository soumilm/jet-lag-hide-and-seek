import { describe, expect, it } from "vitest";
import { CARDS } from "./cards";
import { hiddenMs } from "./clock";
import * as e from "./engine";
import { medianPoint } from "./geo";
import { QUESTIONS } from "./questions";
import type { Game } from "./types";
import { viewFor } from "./view";

const T0 = 1_000_000_000;
const LOC = { lat: 37.8, lng: -122.27 };
const rng = () => 0.5;
const min = (n: number) => T0 + 60 * e.MIN + n * e.MIN;

/** A medium game at the start of the seeking phase. */
function game(hand: string[] = [], expansion = true): Game {
  const g = e.newGame();
  e.join(g, "h", "Hana");
  e.join(g, "s", "Sol");
  e.join(g, "s2", "Sam");
  e.chooseRole(g, "h", "hider", T0);
  e.chooseRole(g, "s", "seeker", T0);
  e.chooseRole(g, "s2", "seeker", T0);
  e.start(g, "medium", expansion, T0, rng);
  e.settle(g, min(0), rng);
  g.hand = hand.map((def, i) => ({ id: `x${i}`, def }));
  return g;
}
const ask = (g: Game, id: string, at: number) => e.ask(g, "s", id, LOC, undefined, at, rng);

describe("data", () => {
  it("matches the printed counts", () => {
    const count = (set: string) => CARDS.filter((c) => c.set === set).reduce((n, c) => n + (c.kind === "curse" ? 1 : c.copies), 0);
    expect([count("base"), count("vol1")]).toEqual([100, 80]);
    expect(CARDS.filter((c) => c.kind === "curse" && c.set === "base")).toHaveLength(24);
    expect(CARDS.filter((c) => c.kind === "curse" && c.set === "vol1")).toHaveLength(50);
    expect(QUESTIONS).toHaveLength(80);
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(80);
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(CARDS.length);
  });
});

describe("clocks", () => {
  it("starts seeking at the end of the hiding period, even if nobody was connected", () => {
    const g = game();
    expect(g.phase).toBe("seeking");
    expect(hiddenMs(g, min(10))).toBe(10 * e.MIN);
  });
  it("shifts every deadline by the length of a pause", () => {
    const g = game();
    ask(g, "radar-1-mile", min(1));
    e.pause(g, min(2));
    expect(hiddenMs(g, min(50))).toBe(2 * e.MIN);
    e.resume(g, min(32));
    expect(g.active!.deadline).toBe(min(36));
    expect(hiddenMs(g, min(33))).toBe(3 * e.MIN);
  });
  it("stops the clock while an answer is overdue and gives no cards", () => {
    const g = game();
    ask(g, "radar-1-mile", min(0));
    expect(hiddenMs(g, min(9))).toBe(5 * e.MIN);
    e.answer(g, "Yes", undefined, min(9), rng);
    expect(hiddenMs(g, min(10))).toBe(6 * e.MIN);
    expect(g.draws).toHaveLength(0);
  });
  it("lets hiders undo being found, with the clock still running", () => {
    const g = game();
    e.end(g, "hider", min(10));
    expect(e.score(g, min(30)).hidden).toBe(10 * e.MIN);
    e.undoEnd(g, "hider", min(12));
    expect(g.phase).toBe("seeking");
    expect(hiddenMs(g, min(12))).toBe(12 * e.MIN);
  });
  it("doesn't let hiders undo an admin ending", () => {
    const g = game();
    e.end(g, "admin", min(10));
    expect(() => e.undoEnd(g, "hider", min(11))).toThrow(e.RuleError);
  });
});

describe("hand", () => {
  it("draws three and keeps one after a matching answer", () => {
    const g = game();
    ask(g, "matching-park", min(0));
    e.answer(g, "Yes", undefined, min(1), rng);
    const d = g.draws[0];
    expect(d.cards).toHaveLength(3);
    expect(() => e.pick(g, d.id, d.cards!.slice(0, 2).map((c) => c.id), min(1), rng)).toThrow();
    e.pick(g, d.id, [d.cards![0].id], min(1), rng);
    expect(g.hand).toHaveLength(1);
    expect(g.discard).toHaveLength(2);
    expect(() => e.pick(g, d.id, [d.cards![1].id], min(1), rng)).toThrow();
  });
  it("holds the next draw until the hand is back within its limit", () => {
    const g = game(Array(6).fill("time-red"));
    e.manualDraw(g, 1, 1, min(1), rng);
    e.manualDraw(g, 1, 1, min(1), rng);
    expect(g.hand).toHaveLength(7);
    expect(g.draws).toHaveLength(1);
    e.discardCard(g, "x0", min(1), rng);
    expect(g.hand).toHaveLength(7);
    expect(g.draws).toHaveLength(0);
  });
  it("applies swap, expand and duplicate cards", () => {
    const g = game(["swap-2-3", "time-red", "veto", "expand-1", "duplicate", "time-blue"]);
    e.play(g, "x0", { pay: ["x1", "x2"] }, min(1), rng);
    expect(g.hand).toHaveLength(6);
    e.play(g, "x3", {}, min(1), rng);
    expect(e.handLimit(g)).toBe(7);
    e.play(g, "x4", { target: "x5" }, min(1), rng);
    expect(g.hand.filter((c) => c.def === "time-blue").length).toBeGreaterThanOrEqual(2);
  });
  it("never loses or invents cards", () => {
    const g = game();
    const total = () => g.deck.length + g.discard.length + g.hand.length + g.draws.flatMap((d) => d.cards ?? []).length;
    expect(total()).toBe(180);
    let t = 0;
    for (const q of QUESTIONS.filter((x) => x.sizes.includes("medium") && x.category !== "thermometer" && x.id !== "radar-custom-distance")) {
      ask(g, q.id, min(++t));
      e.answer(g, "Yes", undefined, min(t), rng);
      while (g.draws.length) {
        const d = g.draws[0];
        if (d.cards) e.pick(g, d.id, d.cards.slice(0, d.keep).map((c) => c.id), min(t), rng);
        else e.discardCard(g, g.hand[0].id, min(t), rng);
      }
      while (g.hand.length > 6) e.discardCard(g, g.hand[0].id, min(t), rng);
      expect(total()).toBe(180);
    }
  });
});

describe("questions", () => {
  it("can't be reused, and only one runs at a time", () => {
    const g = game();
    ask(g, "radar-1-mile", min(0));
    expect(() => ask(g, "radar-3-miles", min(0))).toThrow();
    e.answer(g, "No", undefined, min(1), rng);
    expect(() => ask(g, "radar-1-mile", min(2))).toThrow("Already used.");
  });
  it("veto uses the question up and randomize gives it back", () => {
    const g = game(["veto", "randomize"]);
    ask(g, "radar-1-mile", min(0));
    e.play(g, "x1", {}, min(1), rng);
    expect(g.active!.qid).not.toBe("radar-1-mile");
    const second = g.active!.qid;
    e.play(g, "x0", {}, min(1), rng);
    expect(g.history.map((a) => a.qid)).toEqual([second]);
    expect(g.draws).toHaveLength(0);
    expect(() => ask(g, "radar-1-mile", min(2))).not.toThrow();
  });
  it("starts the thermometer timer on arrival", () => {
    const g = game();
    ask(g, "thermometer-3-miles", min(0));
    expect(g.active!.deadline).toBeUndefined();
    e.arrive(g, { lat: 37.86, lng: -122.27 }, false, min(40), rng);
    expect(g.active!.deadline).toBe(min(45));
  });
});

describe("thermometer", () => {
  const near = { lat: 37.82, lng: -122.27 };
  it("can't be ended before the distance is covered", () => {
    const g = game();
    ask(g, "thermometer-3-miles", min(0));
    expect(() => e.arrive(g, near, false, min(10), rng)).toThrow("You've only traveled 1.38 of 3 miles.");
    expect(g.active!.status).toBe("traveling");
  });
  it("can be ended anyway if the location is wrong, and says so to everyone", () => {
    const g = game();
    ask(g, "thermometer-3-miles", min(0));
    e.arrive(g, near, true, min(10), rng);
    expect(g.active!.status).toBe("open");
    const seen = viewFor({ game: g, version: 1, positions: {} }, "h", min(10)).log;
    expect(seen.some((x) => x.detail?.includes("1.38 of 3 miles"))).toBe(true);
  });
});

describe("timeline", () => {
  const see = (g: Game, id: string) => viewFor({ game: g, version: 1, positions: {} }, id, min(9)).log;
  it("shows hiders every card, and seekers only what happened in the open", () => {
    const g = game(["veto", "time-blue", "egg-partner", "time-red", "time-red"]);
    ask(g, "matching-park", min(0));
    e.answer(g, "Yes", undefined, min(1), rng);
    const d = g.draws[0];
    e.pick(g, d.id, [d.cards![0].id], min(1), rng);
    e.discardCard(g, "x1", min(2), rng);
    e.play(g, "x2", { pay: ["x3", "x4"] }, min(3), rng);
    const cards = see(g, "h").filter((x) => x.kind === "card");
    expect(cards).toHaveLength(4);
    expect(cards.every((x) => x.to === "hider")).toBe(true);
    const seeker = see(g, "s");
    expect(seeker.some((x) => x.kind === "card")).toBe(false);
    expect(seeker.filter((x) => x.kind === "question" || x.kind === "answer")).toHaveLength(2);
    expect(seeker.filter((x) => x.kind === "curse")).toHaveLength(1);
  });
  it("credits whoever acted", () => {
    const g = game(["time-blue"]);
    const since = g.seq;
    e.discardCard(g, "x0", min(1), rng);
    e.credit(g, since, "Hana");
    expect(g.log.filter((x) => x.by === "Hana")).toHaveLength(1);
  });
  it("marks where old answers stop counting after a move, and answers that may be lies", () => {
    const g = game(["trickster", "divine-blessing", "move"]);
    ask(g, "radar-1-mile", min(0));
    e.answer(g, "No", undefined, min(9), rng);
    e.play(g, "x0", { pay: ["x1"] }, min(9), rng);
    ask(g, "radar-3-miles", min(9));
    e.answer(g, "No", undefined, min(20), rng);
    expect(g.history.map((a) => !!a.shaky)).toEqual([false, true]);
    e.play(g, "x2", { note: "Rockridge" }, min(20), rng);
    expect(viewFor({ game: g, version: 1, positions: {} }, "s", min(20)).beforeMove).toBe(2);
  });
});

describe("automatic answers", () => {
  const YES = "Yes";
  it("sends the saved answer on time, with cards, whenever the next check happens", () => {
    const g = game();
    ask(g, "radar-1-mile", min(0));
    e.setAuto(g, "radar-1-mile", YES, undefined, min(1));
    expect(e.settle(g, min(4), rng)).toBe(false);
    expect(g.active).not.toBeNull();
    expect(e.settle(g, min(20), rng)).toBe(true);
    expect(g.active).toBeNull();
    expect(g.history[0]).toMatchObject({ status: "answered", answer: YES, late: false });
    expect(g.draws[0].cards).toHaveLength(2);
    expect(hiddenMs(g, min(20))).toBe(20 * e.MIN);
  });
  it("can be canceled or replaced by a normal answer", () => {
    const g = game();
    ask(g, "radar-1-mile", min(0));
    e.setAuto(g, "radar-1-mile", YES, undefined, min(1));
    e.cancelAuto(g, min(2));
    e.settle(g, min(6), rng);
    expect(g.active!.status).toBe("open");
    e.answer(g, "No", undefined, min(6), rng);
    expect(g.history[0].answer).toBe("No");
  });
  it("waits out a pause", () => {
    const g = game();
    ask(g, "radar-1-mile", min(0));
    e.setAuto(g, "radar-1-mile", YES, undefined, min(1));
    e.pause(g, min(2));
    expect(e.settle(g, min(30), rng)).toBe(false);
    e.resume(g, min(32));
    e.settle(g, min(34), rng);
    expect(g.active).not.toBeNull();
    e.settle(g, min(35), rng);
    expect(g.history[0].answer).toBe(YES);
  });
  it("is dropped when the question is swapped or vetoed", () => {
    const g = game(["randomize", "veto"]);
    ask(g, "radar-1-mile", min(0));
    e.setAuto(g, "radar-1-mile", YES, undefined, min(1));
    e.play(g, "x0", {}, min(1), rng);
    expect(g.active!.auto).toBeUndefined();
    expect(() => e.setAuto(g, "radar-1-mile", YES, undefined, min(1))).toThrow(e.RuleError);
    e.setAuto(g, g.active!.qid, YES, undefined, min(1));
    e.play(g, "x1", {}, min(2), rng);
    expect(g.history[0].auto).toBeUndefined();
  });
  it("stays secret from seekers and the admin until it is sent", () => {
    const g = game();
    ask(g, "radar-1-mile", min(0));
    e.setAuto(g, "radar-1-mile", "SECRET", undefined, min(1));
    const see = (id: string | null) => JSON.stringify(viewFor({ game: g, version: 1, positions: {} }, id, min(1)));
    expect(see("h").includes("SECRET")).toBe(true);
    expect(see("s").includes("SECRET")).toBe(false);
    expect(see(null).includes("SECRET")).toBe(false);
  });
});

describe("curses", () => {
  it("charges the cost and stops questions until cleared", () => {
    const g = game(["egg-partner", "time-red", "time-red", "zoologist"]);
    expect(() => e.play(g, "x0", { pay: ["x1"] }, min(1), rng)).toThrow();
    e.play(g, "x0", { pay: ["x1", "x2"] }, min(1), rng);
    expect(g.hand).toHaveLength(1);
    expect(() => ask(g, "radar-1-mile", min(2))).toThrow();
    expect(() => e.play(g, "x3", {}, min(2), rng)).toThrow();
    e.clearCurse(g, g.curses[0].id, "seeker", min(3));
    e.claimBonus(g, g.curses[0].id, min(4));
    expect(g.bonusMs).toBe(45 * e.MIN);
    expect(() => e.claimBonus(g, g.curses[0].id, min(4))).toThrow();
    ask(g, "radar-1-mile", min(5));
  });
  it("accepts Discard Me as full payment, but never Nothing", () => {
    const g = game(["jammed-door", "discard-me", "nothing", "time-red"]);
    expect(() => e.play(g, "x0", { pay: ["x2", "x3"] }, min(1), rng)).toThrow();
    e.play(g, "x0", { pay: ["x1"] }, min(1), rng);
    expect(g.curses[0].endsAt).toBe(min(61));
    e.settle(g, min(61), rng);
    expect(g.curses[0].clearedAt).toBe(min(61));
  });
  it("adds a card to the next three draws with Overflowing Chalice", () => {
    const g = game(["overflowing-chalice", "time-red"]);
    e.play(g, "x0", { pay: ["x1"] }, min(1), rng);
    ask(g, "radar-1-mile", min(1));
    e.answer(g, "No", undefined, min(2), rng);
    expect(g.draws[0].cards).toHaveLength(3);
    expect(g.curses[0].left).toBe(2);
  });
  it("lets Empty Mind take any three cards and then stops draws", () => {
    const g = game(["empty-mind"]);
    e.play(g, "x0", {}, min(1), rng);
    const d = g.draws[0];
    e.pick(g, d.id, d.cards!.slice(-3).map((c) => c.id), min(1), rng);
    expect(g.hand).toHaveLength(3);
    ask(g, "radar-1-mile", min(2));
    e.answer(g, "No", undefined, min(3), rng);
    expect(g.draws).toHaveLength(0);
  });
  it("keeps the Gilded Inquiry question secret, then vetoes it", () => {
    const g = game(["gilded-inquiry"]);
    e.play(g, "x0", { questions: ["radar-5-miles"] }, min(1), rng);
    const seen = JSON.stringify(viewFor({ game: g, version: 1, positions: {} }, "s", min(1)));
    expect(seen).not.toContain("radar-5-miles");
    ask(g, "radar-5-miles", min(2));
    expect(g.history[0].status).toBe("vetoed");
    expect(g.hand).toHaveLength(3);
  });
});

describe("move and score", () => {
  it("empties the hand and pauses the clock", () => {
    const g = game(["move", "time-red"]);
    e.play(g, "x0", { note: "Rockridge" }, min(10), rng);
    expect(g.hand).toHaveLength(0);
    expect(() => ask(g, "radar-1-mile", min(11))).toThrow();
    expect(hiddenMs(g, min(25))).toBe(10 * e.MIN);
    e.settle(g, min(31), rng);
    expect(hiddenMs(g, min(31))).toBe(11 * e.MIN);
  });
  it("adds fixed, percentage and duplicated bonuses", () => {
    const g = game(["time-blue", "percent-10", "duplicate", "veto"]);
    e.end(g, "hider", min(100));
    expect(e.score(g, min(500))).toEqual({ hidden: 100 * e.MIN, cards: 46 * e.MIN, bonus: 0, total: 146 * e.MIN });
  });
});

describe("what each side sees", () => {
  const positions = { h: { ...LOC, at: min(5) }, s: { lat: 37.7, lng: -122.4, at: min(5) }, s2: { lat: 37.9, lng: -122.3, at: min(1) } };
  it("never sends hider cards or positions to seekers", () => {
    const g = game(["veto", "time-blue"]);
    const v = viewFor({ game: g, version: 1, positions }, "s", min(5));
    expect(v.hider).toBeUndefined();
    expect(v.teammates!.map((t) => t.id)).toEqual(["s2"]);
    expect(JSON.stringify(v)).not.toContain("time-blue");
  });
  it("shows hiders one live seeker, or the last known spot", () => {
    const g = game();
    const at = (now: number) => viewFor({ game: g, version: 1, positions }, "h", now).hider!.seeker!;
    expect(at(min(5))).toMatchObject({ lat: 37.7, live: true });
    expect(at(min(20))).toMatchObject({ lat: 37.7, live: false });
  });
  it("picks a median that is a real position", () => {
    const pts = [{ lat: 37.8, lng: -122.4 }, { lat: 37.78, lng: -122.35 }, { lat: 37.3, lng: -121.9 }];
    expect(medianPoint(pts)).toBe(pts[1]);
    expect(medianPoint([])).toBeNull();
  });
});

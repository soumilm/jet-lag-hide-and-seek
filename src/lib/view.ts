import { handLimit, score } from "./engine";
import { medianPoint } from "./geo";
import type { Positions, Snapshot } from "./store";
import type { Card, Draw, Game, LatLng, Role } from "./types";

const LIVE_MS = 45_000;

type Shared = Pick<Game, "round" | "phase" | "size" | "expansion" | "hideEndsAt" | "seekAt" | "pausedAt" | "endedAt" | "endedFrom" | "endedBy" | "excludedMs" | "bonusMs" | "endgame" | "active" | "history" | "beforeMove" | "banned" | "disabledCat" | "curses" | "traps" | "move" | "log">;

export interface View extends Shared {
  version: number;
  now: number;
  players: { id: string; name: string; role: Role | null; live: boolean }[];
  score: ReturnType<typeof score> | null;
  me: { id: string; name: string; role: Role | null } | null;
  hider?: { hand: Card[]; limit: number | null; draws: Draw[]; deckCount: number; gilded: string | null; noDraws: boolean; seeker: (LatLng & { at: number; live: boolean }) | null };
  teammates?: (LatLng & { id: string; name: string; live: boolean })[];
}

const live = (positions: Positions, id: string, now: number) => !!positions[id] && now - positions[id].at < LIVE_MS;

function shared(g: Game): Shared {
  const { round, phase, size, expansion, hideEndsAt, seekAt, pausedAt, endedAt, endedFrom, endedBy, excludedMs, bonusMs, endgame, active, history, beforeMove, banned, disabledCat, curses, traps, move, log } = g;
  return { round, phase, size, expansion, hideEndsAt, seekAt, pausedAt, endedAt, endedFrom, endedBy, excludedMs, bonusMs, endgame, active, history, beforeMove, banned, disabledCat, curses, traps, move, log };
}

/** What one person may see. Anything secret must be left out here, not hidden in the browser. */
export function viewFor({ game: g, version, positions }: Snapshot, playerId: string | null, now: number): View {
  const me = playerId ? (g.players[playerId] ?? null) : null;
  const role = me?.role ?? null;
  const seekers = Object.values(g.players).filter((p) => p.role === "seeker" && positions[p.id]);
  const view: View = {
    ...shared(g),
    active: g.active && role !== "hider" ? { ...g.active, auto: undefined } : g.active,
    log: g.log.filter((e) => e.to === "all" || e.to === role),
    version,
    now,
    me,
    players: Object.values(g.players).map((p) => ({ ...p, live: p.role === "seeker" && live(positions, p.id, now) })),
    score: g.phase === "ended" && g.size ? score(g, now) : null,
  };
  if (role === "hider") {
    const liveSeekers = seekers.filter((p) => live(positions, p.id, now)).map((p) => positions[p.id]);
    const latest = seekers.map((p) => positions[p.id]).sort((a, b) => b.at - a.at)[0];
    const dot = medianPoint(liveSeekers) ?? latest;
    const limit = handLimit(g);
    view.hider = {
      hand: g.hand,
      limit: Number.isFinite(limit) ? limit : null,
      draws: g.draws,
      deckCount: g.deck.length,
      gilded: g.gilded,
      noDraws: g.noDraws,
      seeker: dot ? { lat: dot.lat, lng: dot.lng, at: dot.at, live: liveSeekers.length > 0 } : null,
    };
  }
  if (role === "seeker") {
    view.teammates = seekers.filter((p) => p.id !== playerId).map((p) => ({ id: p.id, name: p.name, lat: positions[p.id].lat, lng: positions[p.id].lng, live: live(positions, p.id, now) }));
  }
  return view;
}

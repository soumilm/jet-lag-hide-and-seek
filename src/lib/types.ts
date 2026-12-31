export type Size = "small" | "medium" | "large";
export type Role = "hider" | "seeker";
export type Triple = readonly [number, number, number];
export type LatLng = { lat: number; lng: number };
export type Category = "matching" | "measuring" | "thermometer" | "radar" | "photo" | "tentacles";

export const SIZES: Size[] = ["small", "medium", "large"];
export const bySize = (t: Triple, size: Size) => t[SIZES.indexOf(size)];
/** Replaces {small/medium/large} number triples with the value for this game size. */
export const sized = (text: string, size: Size) =>
  text.replace(/\{([^/}]+)\/([^/}]+)\/([^}]+)\}/g, (_, ...v: string[]) => v[SIZES.indexOf(size)]);

export interface Player { id: string; name: string; role: Role | null }
export interface Card { id: string; def: string }
export interface Draw { id: string; reason: string; kind: "keep" | "search" | "order"; draw: number; keep: number; cards?: Card[] }
export interface Asked {
  id: string;
  qid: string;
  by: string;
  status: "traveling" | "open" | "answered" | "vetoed";
  startLoc?: LatLng;
  loc?: LatLng;
  miles?: number;
  askedAt: number;
  deadline?: number;
  /** Curses and one-off effects have already been applied to this question. */
  processed?: boolean;
  free?: boolean;
  extraDraw?: number;
  answer?: string;
  late?: boolean;
  /** An answer waiting to be sent when the time is up. Only hiders may see it. */
  auto?: { text: string; prediction?: "right" | "wrong" };
  /** Asked under Trickster, so the answer may be a lie. */
  shaky?: boolean;
}
export interface ActiveCurse {
  id: string;
  def: string;
  note?: string;
  castAt: number;
  endsAt?: number;
  /** Questions this curse still applies to. */
  left?: number;
  clearedAt?: number;
  awarded?: boolean;
}
export interface Trap { id: string; station: string; placedAt: number }
export type LogKind = "game" | "question" | "answer" | "card" | "curse";
export interface LogEntry { id: number; at: number; text: string; to: "all" | Role; kind?: LogKind; detail?: string; by?: string }

export interface Game {
  round: number;
  phase: "lobby" | "hiding" | "seeking" | "ended";
  size: Size | null;
  expansion: boolean;
  players: Record<string, Player>;
  hideEndsAt: number;
  seekAt: number;
  pausedAt: number | null;
  endedAt: number | null;
  endedFrom: "hiding" | "seeking" | null;
  endedBy: "hider" | "admin" | null;
  /** Finished stretches that don't count as hiding time: late answers and moves. */
  excludedMs: number;
  bonusMs: number;
  endgame: boolean;
  deck: Card[];
  discard: Card[];
  hand: Card[];
  limitBonus: number;
  unlimited: boolean;
  noDraws: boolean;
  draws: Draw[];
  nextFree: boolean;
  active: Asked | null;
  history: Asked[];
  /** How many questions were asked before the hiders last moved. Those answers no longer say where they are. */
  beforeMove?: number;
  banned: string[];
  gilded: string | null;
  disabledCat: Category | null;
  curses: ActiveCurse[];
  traps: Trap[];
  move: { startedAt: number; endsAt: number; station: string } | null;
  log: LogEntry[];
  seq: number;
}

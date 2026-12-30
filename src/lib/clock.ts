import { card } from "./cards";
import { question, type Question } from "./questions";
import type { Game } from "./types";

type ClockState = Pick<Game, "phase" | "seekAt" | "excludedMs" | "pausedAt" | "endedAt" | "endedFrom" | "active" | "move">;

/** The moment the game is at: frozen while paused or after the end. */
export const gameNow = (g: Pick<Game, "pausedAt" | "endedAt">, now: number) => g.endedAt ?? g.pausedAt ?? now;

/** How long the hiders have been hidden. Stops during a move and while an answer is overdue. */
export function hiddenMs(g: ClockState, now: number) {
  if (g.phase !== "seeking" && g.endedFrom !== "seeking") return 0;
  let t = gameNow(g, now);
  if (g.move) t = Math.min(t, g.move.startedAt);
  if (g.active?.status === "open" && g.active.deadline) t = Math.min(t, g.active.deadline);
  return Math.max(0, t - g.seekAt - g.excludedMs);
}

type AskState = Pick<Game, "phase" | "pausedAt" | "move" | "active" | "curses" | "history" | "banned" | "disabledCat" | "size">;

/** Why seekers can't ask anything right now, or null. */
export function askBlock(g: AskState): string | null {
  if (g.phase !== "seeking") return "Questions open when the hiding period ends.";
  if (g.pausedAt) return "The game is paused.";
  if (g.move) return "Hiders are moving. Stay where you are.";
  if (g.active) return "Finish the current question first.";
  const curse = g.curses.find((c) => !c.clearedAt && card(c.def).kind === "curse" && (card(c.def) as { blocks?: boolean }).blocks);
  return curse ? `Clear the ${card(curse.def).name} curse first.` : null;
}

export const isUsed = (g: Pick<Game, "history" | "active">, id: string) => g.active?.qid === id || g.history.some((a) => a.qid === id);

/** Why this particular question can't be asked, or null. */
export function questionBlock(g: AskState, q: Question): string | null {
  if (isUsed(g, q.id)) return "Already used.";
  if (g.size && !q.sizes.includes(g.size)) return "Not part of this game size.";
  if (g.banned.includes(q.id)) return "Banned by the Drained Brain curse.";
  if (g.disabledCat === q.category) return "This category is disabled by the Spotty Memory curse.";
  return null;
}

export const activeQuestion = (g: Pick<Game, "active">) => (g.active ? question(g.active.qid) : null);

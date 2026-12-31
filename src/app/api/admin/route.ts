import { HttpError, subjectOf } from "@/lib/auth";
import * as e from "@/lib/engine";
import { route } from "@/lib/http";
import { mutate } from "@/lib/store";
import { SIZES, type Game, type Size } from "@/lib/types";
import { viewFor } from "@/lib/view";

function apply(g: Game, b: Record<string, unknown>, now: number): Game | void {
  switch (b.type) {
    case "start":
      if (!SIZES.includes(b.size as Size)) throw new e.RuleError("Pick a game size first.");
      return e.start(g, b.size as Size, b.expansion !== false, now, Math.random);
    case "pause":
      return e.pause(g, now);
    case "resume":
      return e.resume(g, now);
    case "hideTime":
      return e.changeHideTime(g, Number(b.minutes), now);
    case "seek":
      e.startSeeking(g, now);
      return void e.settle(g, now, Math.random);
    case "end":
      return e.end(g, "admin", now);
    case "undoEnd":
      return e.undoEnd(g, "admin", now);
    case "newRound":
      if (g.phase !== "ended") throw new e.RuleError("End this round first.");
      return e.newGame(g);
    case "role": {
      const p = g.players[String(b.player)];
      if (!p || (b.role !== "hider" && b.role !== "seeker")) throw new e.RuleError("Player not found.");
      return e.setRole(g, p.id, b.role, now);
    }
    case "remove":
      delete g.players[String(b.player)];
      return;
    default:
      throw new e.RuleError("Unknown action.");
  }
}

export const POST = route(async (req, body) => {
  if (subjectOf(req) !== "admin") throw new HttpError(403, "Admins only.");
  const now = Date.now();
  const snap = await mutate((g) => {
    e.settle(g, now, Math.random);
    return apply(g, body, now);
  });
  return viewFor(snap, null, now);
});

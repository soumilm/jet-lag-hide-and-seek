import { HttpError, subjectOf } from "@/lib/auth";
import * as e from "@/lib/engine";
import { isLatLng } from "@/lib/geo";
import { route } from "@/lib/http";
import { mutate } from "@/lib/store";
import type { Game, LatLng, Role } from "@/lib/types";
import { viewFor } from "@/lib/view";

const str = (v: unknown) => (typeof v === "string" ? v : "");
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

type Body = Record<string, unknown>;
type Handler = (g: Game, b: Body, now: number, ctx: { id: string; loc?: LatLng; role: Role }) => void;
const rng = Math.random;

const guess = (v: unknown) => (v === "right" || v === "wrong" ? v : undefined);

const HIDER: Record<string, Handler> = {
  answer: (g, b, now) => e.answer(g, str(b.text), guess(b.prediction), now, rng),
  auto: (g, b, now) => e.setAuto(g, str(b.question), str(b.text), guess(b.prediction), now),
  cancelAuto: (g, _, now) => e.cancelAuto(g, now),
  pick: (g, b, now) => e.pick(g, str(b.draw), strs(b.cards), now, rng),
  play: (g, b, now) => e.play(g, str(b.card), { pay: strs(b.pay), target: str(b.target), note: str(b.note), questions: strs(b.questions) }, now, rng),
  discard: (g, b, now) => e.discardCard(g, str(b.card), now, rng),
  draw: (g, b, now) => e.manualDraw(g, Number(b.draw), Number(b.keep), now, rng),
  adjust: (g, b, now) => e.adjustTime(g, Number(b.minutes), now),
  bonus: (g, b, now) => e.claimBonus(g, str(b.curse), now),
  endgame: (g, b, now) => e.setEndgame(g, b.on === true, now),
  found: (g, _, now) => e.end(g, "hider", now),
  unfound: (g, _, now) => e.undoEnd(g, "hider", now),
};
const SEEKER: Record<string, Handler> = {
  ask: (g, b, now, { id, loc }) => e.ask(g, id, str(b.question), loc, b.miles === undefined ? undefined : Number(b.miles), now, rng),
  arrive: (g, b, now, { loc }) => e.arrive(g, loc, b.anyway === true, now, rng),
  cancel: (g, _, now) => e.cancelTravel(g, now),
};
const EITHER: Record<string, Handler> = {
  clear: (g, b, now, { role }) => e.clearCurse(g, str(b.curse), role, now),
  trap: (g, b, now) => e.springTrap(g, str(b.trap), now),
};

export const POST = route(async (req, body) => {
  const id = subjectOf(req);
  const type = str(body.type);
  const now = Date.now();
  const snap = await mutate((g) => {
    const player = g.players[id];
    if (!player) throw new HttpError(401, "You're no longer in this game.");
    e.settle(g, now, rng);
    if (type === "role") {
      if (body.role !== "hider" && body.role !== "seeker") throw new e.RuleError("Pick a side.");
      return e.chooseRole(g, id, body.role, now);
    }
    const { role } = player;
    if (!role) throw new e.RuleError("Pick a side first.");
    const allowed = { ...EITHER, ...(role === "hider" ? HIDER : SEEKER) };
    if (!Object.hasOwn(allowed, type)) throw new e.RuleError("Your side can't do that.");
    const since = g.seq;
    allowed[type](g, body, now, { id, role, loc: isLatLng(body.loc) ? { lat: body.loc.lat, lng: body.loc.lng } : undefined });
    e.credit(g, since, player.name);
  });
  return viewFor(snap, id, now);
});

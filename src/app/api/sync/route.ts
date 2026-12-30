import { HttpError, subjectOf } from "@/lib/auth";
import { settle } from "@/lib/engine";
import { isLatLng } from "@/lib/geo";
import { route } from "@/lib/http";
import { mutate, store } from "@/lib/store";
import { viewFor } from "@/lib/view";

export const POST = route(async (req, body) => {
  const subject = subjectOf(req);
  const now = Date.now();
  let snap = await store().read();
  const player = snap.game.players[subject];
  if (subject !== "admin" && !player) throw new HttpError(401, "You're no longer in this game.");
  if (player?.role === "seeker" && isLatLng(body.loc)) {
    const p = { lat: body.loc.lat, lng: body.loc.lng, at: now };
    await store().setPosition(subject, p);
    snap.positions[subject] = p;
  }
  if (settle(structuredClone(snap.game), now, Math.random)) {
    const { game, version } = await mutate((g) => void settle(g, now, Math.random));
    snap = { ...snap, game, version };
  }
  return viewFor(snap, subject === "admin" ? null : subject, now);
});

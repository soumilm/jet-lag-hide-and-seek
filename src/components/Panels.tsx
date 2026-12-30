import { useState } from "react";
import { type CurseCard, card } from "@/lib/cards";
import { type Act, clockText, countdown, timeOfDay } from "@/lib/client";
import { gameNow } from "@/lib/clock";
import { trapMinutes } from "@/lib/engine";
import { bySize, sized } from "@/lib/types";
import type { View } from "@/lib/view";
import { Confirm } from "./ui";

const PERMANENT = ["divine-blessing", "open-mind", "empty-mind", "drained-brain", "five-minute-king", "gilded-inquiry"];

export function Curses({ view, act, busy, now }: { view: View; act: Act; busy: boolean; now: number }) {
  const hider = view.me?.role === "hider";
  const t = gameNow(view, now);
  const rows = [...view.curses].reverse().map((c) => ({ c, def: card(c.def) as CurseCard }));
  const active = rows.filter((r) => !r.c.clearedAt);
  const cleared = rows.filter((r) => r.c.clearedAt);
  if (!rows.length && !view.traps.length) return <p className="empty">{hider ? "Curses and traps you play show up here." : "No curses. Enjoy it while it lasts."}</p>;
  const row = ({ c, def }: (typeof rows)[number]) => (
    <article key={c.id} className={c.clearedAt ? "curse done" : "curse"}>
      <h3>{def.name}{!c.clearedAt && c.endsAt && <time>{countdown(c.endsAt - t)}</time>}</h3>
      <p>{sized(def.text, view.size!)}</p>
      {c.note && <p><b>From the hiders:</b> {c.note}</p>}
      {!c.clearedAt && def.blocks && <p className="reason">No questions until this is cleared.</p>}
      {!c.clearedAt && c.left !== undefined && <p className="reason">Applies to {c.left} more {c.left === 1 ? "question" : "questions"}.</p>}
      {view.phase !== "lobby" && (
        <div className="row">
          {!c.clearedAt && !PERMANENT.includes(c.def) && (hider || !def.lasting) && <Confirm className="quiet" ask="Tap again to clear" disabled={busy} onConfirm={() => act("clear", { curse: c.id })}>{hider ? "Mark cleared" : "We cleared this"}</Confirm>}
          {hider && def.bonus && !c.awarded && <Confirm className="quiet" ask="Tap again to claim" disabled={busy} onConfirm={() => act("bonus", { curse: c.id })}>They broke it: +{bySize(def.bonus, view.size!)} min</Confirm>}
          {c.awarded && <span className="reason">Bonus claimed</span>}
        </div>
      )}
    </article>
  );
  return (
    <div className="panel">
      {active.map(row)}
      {view.traps.map((x) => (
        <article className="curse trap" key={x.id}>
          <h3>Time trap: {x.station}</h3>
          <p>Worth {trapMinutes(view, x.placedAt, now)} minutes to hiders if seekers visit or pass through.</p>
          <Confirm className="quiet" ask="Tap again to confirm" disabled={busy} onConfirm={() => act("trap", { trap: x.id })}>{hider ? "Seekers hit this trap" : "We passed through"}</Confirm>
        </article>
      ))}
      {cleared.length > 0 && <h2>Cleared</h2>}
      {cleared.map(row)}
    </div>
  );
}

function Numbers({ view, act, busy }: { view: View; act: Act; busy: boolean }) {
  const [draw, setDraw] = useState("1");
  const [keep, setKeep] = useState("1");
  const [minutes, setMinutes] = useState("");
  return (
    <details>
      <summary>Manual fixes</summary>
      <p>For rulings the app can't judge. Seekers see these in the log.</p>
      {view.phase === "seeking" && (
        <div className="row">
          <label>Draw<input inputMode="numeric" value={draw} onChange={(e) => setDraw(e.target.value)} /></label>
          <label>Keep<input inputMode="numeric" value={keep} onChange={(e) => setKeep(e.target.value)} /></label>
          <button className="quiet" disabled={busy} onClick={() => act("draw", { draw: Number(draw), keep: Number(keep) })}>Draw cards</button>
        </div>
      )}
      <div className="row">
        <label>Minutes to add (use - to subtract)<input value={minutes} onChange={(e) => setMinutes(e.target.value)} /></label>
        <button className="quiet" disabled={busy || !Number(minutes)} onClick={async () => { if (await act("adjust", { minutes: Number(minutes) })) setMinutes(""); }}>Change bonus time</button>
      </div>
    </details>
  );
}

export function Score({ view }: { view: View }) {
  const s = view.score;
  if (!s) return null;
  return (
    <dl className="score">
      <div><dt>Time hidden</dt><dd>{clockText(s.hidden)}</dd></div>
      <div><dt>Cards in hand</dt><dd>+{clockText(s.cards)}</dd></div>
      <div><dt>Other bonuses</dt><dd>{s.bonus < 0 ? "-" : "+"}{clockText(Math.abs(s.bonus))}</dd></div>
      <div className="total"><dt>Final time</dt><dd>{clockText(s.total)}</dd></div>
    </dl>
  );
}

export function Round({ view, act, busy, onSignOut }: { view: View; act: Act; busy: boolean; onSignOut: () => void }) {
  const hider = view.me?.role === "hider";
  return (
    <div className="panel">
      {view.phase === "ended" && (
        <section>
          <h2>{view.endedBy === "hider" ? "Hiders were found" : "The admin ended the round"}</h2>
          <Score view={view} />
          {hider && view.endedBy === "hider" && <Confirm className="primary" ask="Tap again to keep playing" disabled={busy} onConfirm={() => act("unfound")}>That was a mistake, keep playing</Confirm>}
        </section>
      )}
      {hider && view.phase === "seeking" && (
        <section className="stack">
          <Confirm className="primary" ask="Tap again to stop the clock" disabled={busy} onConfirm={() => act("found")}>We&apos;ve been found</Confirm>
          <button className="quiet" disabled={busy} onClick={() => act("endgame", { on: !view.endgame })}>{view.endgame ? "Call off the endgame" : "Seekers are in our zone: start endgame"}</button>
        </section>
      )}
      {hider && (view.phase === "seeking" || view.phase === "ended") && <Numbers view={view} act={act} busy={busy} />}
      <section>
        <h2>Players</h2>
        <PlayerList view={view} />
      </section>
      <section>
        <h2>Log</h2>
        <ol className="log">{[...view.log].reverse().map((e) => <li key={e.id}><time>{timeOfDay(e.at)}</time>{e.text}</li>)}</ol>
        {!view.log.length && <p className="reason">Nothing has happened yet.</p>}
      </section>
      <button className="quiet" onClick={onSignOut}>Sign out</button>
    </div>
  );
}

export function PlayerList({ view }: { view: View }) {
  return (
    <ul className="players">
      {view.players.map((p) => (
        <li key={p.id}><b>{p.name}{p.id === view.me?.id && " (you)"}</b><span className={`side ${p.role ?? ""}`}>{p.role === "hider" ? "Hider" : p.role === "seeker" ? "Seeker" : "Choosing"}</span></li>
      ))}
    </ul>
  );
}

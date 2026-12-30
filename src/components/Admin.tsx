"use client";

import { useState } from "react";
import { clockText, countdown, useGame, useNow, useSession } from "@/lib/client";
import { gameNow, hiddenMs } from "@/lib/clock";
import { HIDE_MINUTES } from "@/lib/engine";
import { SIZES, type Size } from "@/lib/types";
import { Login } from "./Login";
import { Score } from "./Panels";
import { Confirm, Toast } from "./ui";

export function Admin() {
  const [token, setToken] = useSession("hs:admin");
  if (token === undefined) return null;
  if (!token) return <Login admin onToken={setToken} />;
  return <Controls token={token} signOut={() => setToken(null)} />;
}

const ABOUT: Record<Size, string> = { small: "One city, a few hours", medium: "A metro area, about a day", large: "A whole region, several days" };

function Controls({ token, signOut }: { token: string; signOut: () => void }) {
  const { view, error, setError, busy, act, serverNow, online } = useGame(token, "admin", signOut);
  const now = useNow(serverNow);
  const [size, setSize] = useState<Size | null>(null);
  const [expansion, setExpansion] = useState(true);
  if (!view) return <main className="gate"><div><h1>Game admin</h1><p>{online ? "Loading." : "No connection. Trying again."}</p></div></main>;

  const { phase } = view;
  const has = (role: string) => view.players.some((p) => p.role === role);
  const missing = !has("hider") ? "At least one player must pick hider." : !has("seeker") ? "At least one player must pick seeker." : !size ? "Pick a game size." : null;
  const running = phase === "hiding" || phase === "seeking";
  return (
    <main className="admin">
      <h1>Round {view.round}</h1>
      {phase === "lobby" && (
        <section>
          <h2>Game size</h2>
          <div className="sizes" role="radiogroup" aria-label="Game size">
            {SIZES.map((s) => (
              <button key={s} role="radio" aria-checked={size === s} onClick={() => setSize(s)}><b>{s[0].toUpperCase() + s.slice(1)}</b>{HIDE_MINUTES[s]} min to hide<small>{ABOUT[s]}</small></button>
            ))}
          </div>
          <label className="check"><input type="checkbox" checked={expansion} onChange={(e) => setExpansion(e.target.checked)} />Include Expansion Pack Vol. 1 (80 more cards)</label>
          <button className="primary" disabled={busy || !!missing} onClick={async () => { if (await act("start", { size, expansion })) setSize(null); }}>Start the round</button>
          {missing && <p className="reason">{missing}</p>}
        </section>
      )}
      {running && (
        <section>
          <h2>{phase === "hiding" ? "Hiding ends in" : "Hidden for"}{view.pausedAt && " (paused)"}</h2>
          <p className="clock">{phase === "hiding" ? countdown(view.hideEndsAt - gameNow(view, now)) : clockText(hiddenMs(view, now))}</p>
          <div className="row">
            {view.pausedAt ? <button className="primary" disabled={busy} onClick={() => act("resume")}>Resume</button> : <button className="primary" disabled={busy} onClick={() => act("pause")}>Pause</button>}
            {phase === "hiding" && (
              <>
                <button className="quiet" disabled={busy} onClick={() => act("hideTime", { minutes: 5 })}>Add 5 min</button>
                <button className="quiet" disabled={busy} onClick={() => act("hideTime", { minutes: -5 })}>Remove 5 min</button>
                <Confirm className="quiet" ask="Tap again to start" disabled={busy || !!view.pausedAt} onConfirm={() => act("seek")}>Start seeking now</Confirm>
              </>
            )}
            <Confirm className="danger" ask="Tap again to end it" disabled={busy} onConfirm={() => act("end")}>End the round</Confirm>
          </div>
        </section>
      )}
      {phase === "ended" && (
        <section>
          <h2>{view.endedBy === "hider" ? "Hiders were found" : "You ended the round"}</h2>
          <Score view={view} />
          <div className="row">
            <Confirm className="primary" ask="Tap again: this clears the score" disabled={busy} onConfirm={() => act("newRound")}>Set up the next round</Confirm>
            <Confirm className="quiet" ask="Tap again to reopen" disabled={busy} onConfirm={() => act("undoEnd")}>Reopen this round</Confirm>
          </div>
        </section>
      )}
      <section>
        <h2>Players</h2>
        {!view.players.length && <p>Nobody has joined yet.</p>}
        <ul className="players">
          {view.players.map((p) => (
            <li key={p.id}>
              <b>{p.name}</b>
              <select aria-label={`${p.name}'s side`} value={p.role ?? ""} disabled={busy} onChange={(e) => act("role", { player: p.id, role: e.target.value })}><option value="" disabled>Choosing</option><option value="hider">Hider</option><option value="seeker">Seeker</option></select>
              <Confirm className="quiet" ask="Tap again" disabled={busy} onConfirm={() => act("remove", { player: p.id })}>Remove</Confirm>
            </li>
          ))}
        </ul>
      </section>
      <button className="quiet" onClick={signOut}>Sign out</button>
      {error && <Toast text={error} onDone={() => setError(null)} />}
    </main>
  );
}

"use client";

import { Footprints, Hand as HandIcon, LayoutGrid, Map as MapIcon, ScrollText, Skull } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { type Act, clockText, countdown, isLocal, useGame, useLocation, useNow, useSession, useWakeLock } from "@/lib/client";
import { gameNow, hiddenMs } from "@/lib/clock";
import { questionLabel } from "@/lib/engine";
import { milesBetween } from "@/lib/geo";
import { category, question } from "@/lib/questions";
import type { LatLng } from "@/lib/types";
import type { View } from "@/lib/view";
import { TONES } from "./Board";
import { Hand } from "./Hand";
import { Login } from "./Login";
import { MapView, type Pin } from "./MapView";
import { Curses, PlayerList, Round } from "./Panels";
import { Questions } from "./Seeker";
import { Toast } from "./ui";

export function GameApp() {
  const [token, setToken] = useSession("hs:player");
  if (token === undefined) return null;
  if (!token) return <Login onToken={setToken} />;
  return <Located token={token} signOut={() => setToken(null)} />;
}

function Located({ token, signOut }: { token: string; signOut: () => void }) {
  const place = useLocation(true);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (place.loc) setReady(true);
    if (place.status === "denied") setReady(false);
  }, [place.loc, place.status]);
  if (ready) return <Playing token={token} signOut={signOut} loc={place.loc} setFake={place.fake ? place.setFake : undefined} />;
  return (
    <main className="gate">
      <div>
        <h1>{place.status === "waiting" ? "Finding you" : "Location is needed"}</h1>
        {place.status === "waiting" && <p>Allow location when your phone asks. Seekers&apos; positions go to the hiders. Hiders&apos; positions stay on their own phones.</p>}
        {place.status === "denied" && <p>Location is blocked for this site. Allow it in your browser&apos;s site settings, then try again.</p>}
        {place.status === "unavailable" && <p>Your phone couldn&apos;t get a position. Check that location is on, and move near a window or outside.</p>}
        {place.status !== "waiting" && <button className="primary" onClick={place.retry}>Try again</button>}
        {isLocal() && <button className="quiet" onClick={() => place.setFake({ lat: 37.8044, lng: -122.2712 })}>Use a fake location (localhost only)</button>}
        <button className="quiet" onClick={signOut}>Sign out</button>
      </div>
    </main>
  );
}

type Tab = "questions" | "hand" | "map" | "curses" | "round";

function Playing({ token, signOut, loc, setFake }: { token: string; signOut: () => void; loc: LatLng | null; setFake?: (p: LatLng) => void }) {
  const { view, online, error, setError, busy, act, serverNow } = useGame(token, "action", signOut, loc);
  const now = useNow(serverNow);
  const [tab, setTab] = useState<Tab>("map");
  useWakeLock(true);

  const lastLog = useRef<number | null>(null);
  const [news, setNews] = useState<string | null>(null);
  useEffect(() => {
    if (!view) return;
    const newest = view.log.at(-1);
    if (lastLog.current !== null && newest && newest.id > lastLog.current) {
      setNews(newest.text);
      navigator.vibrate?.(200);
    }
    lastLog.current = newest?.id ?? 0;
  }, [view]);

  useEffect(() => {
    if (!news) return;
    const t = setTimeout(() => setNews(null), 5000);
    return () => clearTimeout(t);
  }, [news]);

  const phase = view?.phase;
  useEffect(() => {
    if (phase === "ended") setTab("round");
  }, [phase]);

  if (!view) return <main className="gate"><div><h1>Joining</h1><p>{online ? "Loading the game." : "No connection. Trying again."}</p></div></main>;
  const role = view.me?.role;
  if (!role || view.phase === "lobby") return <Lobby view={view} act={act} busy={busy} signOut={signOut} error={error} clearError={() => setError(null)} />;

  const hider = role === "hider";
  const curses = view.curses.filter((c) => !c.clearedAt).length + view.traps.length;
  const tabs: { id: Tab; label: string; Icon: typeof MapIcon; count?: number }[] = [
    { id: "map", label: "Map", Icon: MapIcon },
    hider ? { id: "hand", label: "Hand", Icon: HandIcon, count: view.hider!.draws[0]?.cards ? 1 : 0 } : { id: "questions", label: "Questions", Icon: LayoutGrid },
    { id: "curses", label: "Curses", Icon: Skull, count: curses },
    { id: "round", label: "Round", Icon: ScrollText },
  ];

  const pins: Pin[] = [];
  const a = view.active;
  if (a?.startLoc) pins.push({ ...a.startLoc, kind: "start", label: "Start" });
  if (a?.loc) pins.push({ ...a.loc, kind: "ask", label: "Asked here" });
  for (const m of view.teammates ?? []) pins.push({ lat: m.lat, lng: m.lng, kind: "mate", label: m.name, stale: !m.live });
  const s = view.hider?.seeker;
  const age = s ? Math.max(1, Math.round((now - s.at) / 60_000)) : 0;
  if (s) pins.push({ lat: s.lat, lng: s.lng, kind: "seeker", label: s.live ? "Seekers" : `Seekers, ${age} min ago`, stale: !s.live });
  if (loc) pins.push({ ...loc, kind: "me", label: "You" });
  const rings = a?.loc && a.miles && ["radar", "tentacles"].includes(question(a.qid).category) ? [{ ...a.loc, miles: a.miles }] : [];

  return (
    <div className={`app ${role}`}>
      <TopBar view={view} now={now} online={online} located={!!loc} />
      {a && view.phase === "seeking" && <ActiveQuestion key={a.id + a.qid + a.status} view={view} act={act} busy={busy} now={now} loc={loc} />}
      <main>
        <MapView pins={pins} rings={rings} me={loc} onTap={setFake} />
        {tab === "map" && hider && !s && <p className="map-note">No seeker has shared a location yet.</p>}
        {tab === "map" && setFake && <p className="map-note dev">Fake location: tap the map to move</p>}
        {tab !== "map" && (
          <div className="over">
            {tab === "questions" && <Questions view={view} act={act} busy={busy} loc={loc} />}
            {tab === "hand" && <Hand view={view} act={act} busy={busy} />}
            {tab === "curses" && <Curses view={view} act={act} busy={busy} now={now} />}
            {tab === "round" && <Round view={view} act={act} busy={busy} onSignOut={signOut} />}
          </div>
        )}
      </main>
      {news && <p className="news" role="status">{news}</p>}
      <nav>
        {tabs.map(({ id, label, Icon, count }) => (
          <button key={id} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}><Icon />{label}{!!count && <i>{count}</i>}</button>
        ))}
      </nav>
      {error && <Toast text={error} onDone={() => setError(null)} />}
    </div>
  );
}

function TopBar({ view, now, online, located }: { view: View; now: number; online: boolean; located: boolean }) {
  const t = gameNow(view, now);
  const overdue = view.phase === "seeking" && view.active?.status === "open" && t > (view.active.deadline ?? Infinity);
  const [label, time] =
    view.phase === "hiding" ? ["Hiding ends in", countdown(view.hideEndsAt - t)] : view.phase === "ended" ? ["Final time", clockText(view.score?.total ?? 0)] : [view.me?.role === "hider" ? "Hidden for" : "Seeking for", clockText(hiddenMs(view, now))];
  const status = !online ? "Reconnecting" : view.pausedAt && view.phase !== "ended" ? "Game paused" : view.move && view.phase === "seeking" ? `Hiders moving: ${countdown(view.move.endsAt - t)}` : overdue ? "Clock stopped: answer overdue" : view.endgame && view.phase === "seeking" ? "Endgame" : !located ? "Location lost" : null;
  return (
    <header className="top">
      <div><span>{label}</span><strong role="timer">{time}</strong></div>
      <div className="top-side"><span>{view.me?.name}, {view.me?.role}</span>{status && <b>{status}</b>}</div>
    </header>
  );
}

function ActiveQuestion({ view, act, busy, now, loc }: { view: View; act: Act; busy: boolean; now: number; loc: LatLng | null }) {
  const a = view.active!;
  const q = question(a.qid);
  const cat = category(q.category);
  const hider = view.me?.role === "hider";
  const [text, setText] = useState("");
  const [other, setOther] = useState(q.category === "tentacles");
  const [prediction, setPrediction] = useState("");
  const left = (a.deadline ?? 0) - gameNow(view, now);
  const soothsayer = view.curses.some((c) => c.def === "soothsayer" && !c.clearedAt);
  const send = (answer: string) => act("answer", { text: answer, prediction: prediction || undefined });
  const traveled = a.startLoc && loc ? milesBetween(a.startLoc, loc) : 0;
  return (
    <section className="active" style={{ "--tone": TONES[q.category] } as CSSProperties}>
      <div className="active-head">
        <h2>{a.status === "traveling" ? `${q.title} thermometer` : questionLabel(a.qid, a.miles)}</h2>
        {a.status === "open" && <time className={left <= 0 ? "late" : ""}>{left > 0 ? countdown(left) : `-${clockText(-left)}`}</time>}
      </div>
      {a.status === "traveling" && hider && <p>Seekers are traveling. Your timer starts when they arrive.</p>}
      {a.status === "traveling" && !hider && (
        <>
          <p><Footprints size={18} /> {traveled.toFixed(2)} of {q.miles} miles from your start, in a straight line.</p>
          <div className="row">
            <button className="primary" disabled={busy || !loc || traveled < (q.miles ?? 0)} onClick={() => act("arrive")}>Ask: hotter or colder?</button>
            {!a.processed && <button className="quiet" disabled={busy} onClick={() => act("cancel")}>Cancel</button>}
          </div>
        </>
      )}
      {a.status === "open" && !hider && <p>{left > 0 ? "Waiting for the hiders to answer." : "Time's up. The clock is stopped until they answer."}</p>}
      {a.status === "open" && hider && (
        <>
          {soothsayer && (
            <label>Did you predict this one?
              <select value={prediction} onChange={(e) => setPrediction(e.target.value)}><option value="">No prediction</option><option value="right">Yes, right</option><option value="wrong">Yes, wrong</option></select>
            </label>
          )}
          <div className="row">
            {cat.options.map((o) => <button key={o} className="primary" disabled={busy} onClick={() => send(o)}>{o}</button>)}
            {!other && <button className="quiet" onClick={() => setOther(true)}>Other answer</button>}
          </div>
          {other && (
            <form className="row" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send(text); }}>
              <label>{q.category === "tentacles" ? "Closest one" : "Your answer, or why there isn't one"}<input value={text} maxLength={200} onChange={(e) => setText(e.target.value)} /></label>
              <button className="primary" disabled={busy || !text.trim()}>Send</button>
            </form>
          )}
        </>
      )}
    </section>
  );
}

function Lobby({ view, act, busy, signOut, error, clearError }: { view: View; act: Act; busy: boolean; signOut: () => void; error: string | null; clearError: () => void }) {
  const role = view.me?.role;
  return (
    <main className="gate lobby">
      <div>
        <h1>Pick your side, {view.me?.name}</h1>
        <div className="sides">
          <button className="hider" aria-pressed={role === "hider"} disabled={busy} onClick={() => act("role", { role: "hider" })}><b>Hider</b>Share a hand of cards and stay hidden</button>
          <button className="seeker" aria-pressed={role === "seeker"} disabled={busy} onClick={() => act("role", { role: "seeker" })}><b>Seeker</b>Ask questions and track them down</button>
        </div>
        <PlayerList view={view} />
        <p>{view.phase === "lobby" ? "The admin starts the round once everyone has picked." : "A round is running. Pick a side to join it."}</p>
        <button className="quiet" onClick={signOut}>Sign out</button>
      </div>
      {error && <Toast text={error} onDone={clearError} />}
    </main>
  );
}

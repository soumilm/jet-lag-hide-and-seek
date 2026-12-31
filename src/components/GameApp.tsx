"use client";

import { Footprints, Hand as HandIcon, History, LayoutGrid, Map as MapIcon, ScrollText, Skull } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { type Act, clockText, countdown, isLocal, timeOfDay, useGame, useLocation, useNow, useSession, useWakeLock } from "@/lib/client";
import { gameNow, hiddenMs } from "@/lib/clock";
import { floorMiles, questionLabel } from "@/lib/engine";
import { milesBetween } from "@/lib/geo";
import { usePreload, useSuggestion } from "@/lib/geodata";
import { answerMinutes, category, question } from "@/lib/questions";
import type { LatLng } from "@/lib/types";
import { useRuledOut } from "@/lib/use-ruled-out";
import type { View } from "@/lib/view";
import { TONES } from "./Board";
import { Hand } from "./Hand";
import { Login } from "./Login";
import { MapView, type Pin } from "./MapView";
import { Curses, PlayerList, Round } from "./Panels";
import { RuledOut } from "./RuledOut";
import { Questions } from "./Seeker";
import { Timeline } from "./Timeline";
import { Confirm, Toast } from "./ui";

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
  if (ready) return <Playing token={token} signOut={signOut} loc={place.loc} lostAt={place.status === "lost" ? place.at : null} setFake={place.fake ? place.setFake : undefined} />;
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

type Tab = "questions" | "hand" | "map" | "curses" | "timeline" | "round";

function Playing({ token, signOut, loc, lostAt, setFake }: { token: string; signOut: () => void; loc: LatLng | null; lostAt: number | null; setFake?: (p: LatLng) => void }) {
  const { view, online, error, setError, busy, act, serverNow } = useGame(token, "action", signOut, loc, lostAt !== null);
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

  usePreload(!!view?.me?.role);
  const ruled = useRuledOut(view);

  if (!view) return <main className="gate"><div><h1>Joining</h1><p>{online ? "Loading the game." : "No connection. Trying again."}</p></div></main>;
  const role = view.me?.role;
  if (!role || view.phase === "lobby") return <Lobby view={view} act={act} busy={busy} signOut={signOut} error={error} clearError={() => setError(null)} />;

  const lost = lostAt !== null && loc ? `Your phone lost its location. This uses where you were ${Math.max(1, Math.round((Date.now() - lostAt) / 60_000))} min ago.` : null;
  const hider = role === "hider";
  const curses = view.curses.filter((c) => !c.clearedAt).length + view.traps.length;
  const tabs: { id: Tab; label: string; Icon: typeof MapIcon; count?: number }[] = [
    { id: "map", label: "Map", Icon: MapIcon },
    hider ? { id: "hand", label: "Hand", Icon: HandIcon, count: view.hider!.draws[0]?.cards ? 1 : 0 } : { id: "questions", label: "Questions", Icon: LayoutGrid },
    { id: "curses", label: "Curses", Icon: Skull, count: curses },
    { id: "timeline", label: "Timeline", Icon: History },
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
  if (loc) pins.push({ ...loc, kind: "me", label: lost ? "You, last known" : "You", stale: !!lost });
  const rings = a?.loc && a.miles && ["radar", "tentacles"].includes(question(a.qid).category) ? [{ ...a.loc, miles: a.miles }] : [];
  if (!hider && a?.status === "traveling" && a.startLoc && a.miles) rings.push({ ...a.startLoc, miles: a.miles });

  return (
    <div className={`app ${role}`}>
      <TopBar view={view} now={now} online={online} located={!!loc && !lost} />
      {a && view.phase === "seeking" && <ActiveQuestion key={a.id + a.qid + a.status} view={view} act={act} busy={busy} now={now} loc={loc} lost={lost} />}
      <main>
        <MapView pins={pins} rings={rings} ruled={hider || !ruled.shown ? undefined : ruled.painted} me={loc} onTap={setFake} />
        {tab === "map" && hider && !s && <p className="map-note">No seeker has shared a location yet.</p>}
        {tab === "map" && !hider && <RuledOut state={ruled} />}
        {tab === "map" && setFake && <p className="map-note dev">Fake location: tap the map to move</p>}
        {tab !== "map" && (
          <div className="over">
            {tab === "questions" && <Questions view={view} act={act} busy={busy} loc={loc} lost={lost} />}
            {tab === "hand" && <Hand view={view} act={act} busy={busy} />}
            {tab === "curses" && <Curses view={view} act={act} busy={busy} now={now} />}
            {tab === "timeline" && <Timeline view={view} />}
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
  const status = !online ? "Offline: showing the last update" : view.pausedAt && view.phase !== "ended" ? "Game paused" : view.move && view.phase === "seeking" ? `Hiders moving: ${countdown(view.move.endsAt - t)}` : overdue ? "Clock stopped: answer overdue" : view.endgame && view.phase === "seeking" ? "Endgame" : !located ? "Location lost" : null;
  return (
    <header className="top">
      <div><span>{label}</span><strong role="timer">{time}</strong></div>
      <div className="top-side"><span>{view.me?.name}, {view.me?.role}</span>{status && <b>{status}</b>}</div>
    </header>
  );
}

function ActiveQuestion({ view, act, busy, now, loc, lost }: { view: View; act: Act; busy: boolean; now: number; loc: LatLng | null; lost: string | null }) {
  const a = view.active!;
  const q = question(a.qid);
  const hider = view.me?.role === "hider";
  const left = (a.deadline ?? 0) - gameNow(view, now);
  const traveled = a.startLoc && loc ? milesBetween(a.startLoc, loc) : 0;
  const short = traveled < (q.miles ?? 0);
  const starter = view.players.find((p) => p.id === a.by)?.name;
  return (
    <section className="active" style={{ "--tone": TONES[q.category] } as CSSProperties}>
      <div className="active-head">
        <h2>{a.status === "traveling" ? `${q.miles}-mile thermometer` : questionLabel(a.qid, a.miles)}</h2>
        {a.status === "open" && <time className={left <= 0 ? "late" : ""}>{left > 0 ? countdown(left) : `-${clockText(-left)}`}</time>}
      </div>
      {a.status === "traveling" && hider && <p>Seekers started a thermometer and are traveling. Your timer starts when they end it.</p>}
      {a.status === "traveling" && !hider && (
        <>
          <p><Footprints size={18} /> {floorMiles(traveled)} of {q.miles} miles from the start, in a straight line.</p>
          <p className="reason">{starter ? `${starter} started` : "Started"} at {timeOfDay(a.askedAt)}. {short ? "Get outside the circle on the map, then end it." : "That's far enough. End it wherever you like."}</p>
          {lost && <p className="reason">{lost}</p>}
          <div className="row">
            <button className="primary" disabled={busy || !loc || short} onClick={() => act("arrive")}>End here and ask</button>
            {short && <Confirm className="quiet" ask="Tap again: hiders will see this" disabled={busy || !loc} onConfirm={() => act("arrive", { anyway: true })}>Location wrong? End anyway</Confirm>}
            {!a.processed && <button className="quiet" disabled={busy} onClick={() => act("cancel")}>Cancel</button>}
          </div>
        </>
      )}
      {a.status === "open" && !hider && <p>{left > 0 ? "Waiting for the hiders to answer." : "Time's up. The clock is stopped until they answer."}</p>}
      {a.status === "open" && hider && <Answer view={view} act={act} busy={busy} loc={loc} lost={lost} left={left} />}
    </section>
  );
}

function Answer({ view, act, busy, loc, lost, left }: { view: View; act: Act; busy: boolean; loc: LatLng | null; lost: string | null; left: number }) {
  const a = view.active!;
  const q = question(a.qid);
  const { options } = category(q.category);
  const photo = q.category === "photo";
  const minutes = answerMinutes(q, view.size!);
  const suggested = useSuggestion(a, loc, true);
  const suggestion = suggested.status === "ready" ? suggested.suggestion : null;
  const [picked, setPicked] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [prediction, setPrediction] = useState("");
  const soothsayer = view.curses.some((c) => c.def === "soothsayer" && !c.clearedAt);
  const choice = typing ? text.trim() : (picked ?? suggestion?.answer ?? (photo ? options[0] : ""));
  const choices = suggestion?.answer && !options.includes(suggestion.answer) ? [suggestion.answer, ...options] : options;
  const hint = (
    <>
      {suggested.status === "loading" && <p className="reason">Working out the answer from your location.</p>}
      {suggested.status === "failed" && <p className="reason">Couldn&apos;t load the data to work this out, so answer it yourself. Still trying.</p>}
      {suggestion && (
        <div className="hint">
          {suggestion.answer && <p><b>Your location says: {suggestion.answer}</b></p>}
          <p>{suggestion.why}</p>
          {suggestion.check && <p className="check">{suggestion.check}</p>}
          {lost && <p className="check">{lost}</p>}
        </div>
      )}
    </>
  );

  if (a.auto) {
    return (
      <>
        <p className="queued" role="status"><b>{left > 0 ? `Sending "${a.auto.text}" in ${countdown(left)}` : `Sending "${a.auto.text}"`}</b></p>
        {hint}
        <div className="row">
          <button className="primary" disabled={busy} onClick={() => act("answer", a.auto)}>Send it now</button>
          <button className="quiet" disabled={busy || left <= 0} onClick={() => act("cancelAuto")}>Change or cancel</button>
        </div>
      </>
    );
  }
  return (
    <>
      {hint}
      <div className="picks" role="group" aria-label="Answer">
        {choices.map((o) => <button key={o} aria-pressed={!typing && choice === o} onClick={() => { setPicked(o); setTyping(false); }}>{o}</button>)}
        <button aria-pressed={typing} onClick={() => setTyping(true)}>Something else</button>
      </div>
      {typing && <label>{q.category === "tentacles" ? "Closest one" : "Your answer, or why there isn't one"}<input value={text} maxLength={200} onChange={(e) => setText(e.target.value)} /></label>}
      {soothsayer && (
        <label>Did you predict this one?
          <select value={prediction} onChange={(e) => setPrediction(e.target.value)}><option value="">No prediction</option><option value="right">Yes, right</option><option value="wrong">Yes, wrong</option></select>
        </label>
      )}
      <div className="stack">
        <button className="primary" disabled={busy || !choice} onClick={() => act("answer", { text: choice, prediction: prediction || undefined })}>{choice ? `Send "${choice}" now` : "Choose an answer"}</button>
        {!photo && left > 0 && <button className="quiet" disabled={busy || !choice} onClick={() => act("auto", { question: a.qid, text: choice, prediction: prediction || undefined })}>Automatically send at end of {minutes} minute period</button>}
      </div>
    </>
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

import { useCallback, useEffect, useRef, useState } from "react";
import { milesBetween } from "./geo";
import type { LatLng } from "./types";
import type { View } from "./view";

export const isLocal = () => typeof location !== "undefined" && /^(localhost|127\.0\.0\.1|\[::1\]|.+\.localhost)$/.test(location.hostname);
/** On localhost every tab is its own player. Everywhere else, tabs share one session. */
const storage = () => (isLocal() ? sessionStorage : localStorage);

export function readSaved<T>(key: string): T | null {
  try {
    return JSON.parse(storage().getItem(key) ?? "null");
  } catch {
    return null;
  }
}
export function save(key: string, value: unknown) {
  try {
    storage().setItem(key, JSON.stringify(value));
  } catch {}
}

export function useSession(key: string) {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => setToken(storage().getItem(key)), [key]);
  const save = useCallback(
    (value: string | null) => {
      if (value) storage().setItem(key, value);
      else storage().removeItem(key);
      setToken(value);
    },
    [key],
  );
  return [token, save] as const;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T>(path: string, body: unknown, token?: string | null): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ApiError(0, "No connection. Trying again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "Something went wrong. Try again.");
  return data as T;
}

const POLL_MS = 3000;

/** `lost` means `loc` is only the last known spot, so it isn't shared as a live position. */
export function useGame(token: string, endpoint: "action" | "admin", onSignedOut: () => void, loc?: LatLng | null, lost = false) {
  const [view, setView] = useState<View | null>(null);
  const lastView = `hs:last-view:${endpoint}`;
  const [online, setOnline] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const offset = useRef(0);
  const locRef = useRef(loc);
  locRef.current = loc;
  const lostRef = useRef(lost);
  lostRef.current = lost;
  const signOut = useRef(onSignedOut);
  signOut.current = onSignedOut;

  const accept = useCallback((v: View) => {
    offset.current = v.now - Date.now();
    setOnline(true);
    try {
      storage().setItem(lastView, JSON.stringify({ token, offset: offset.current, view: v }));
    } catch {}
    setView((old) => (old && v.version < old.version && v.now - old.now < 10_000 ? old : v));
  }, [lastView, token]);

  /** If the server can't be reached after a refresh, the last thing it sent is better than nothing. */
  const recall = useCallback(() => {
    try {
      const saved = JSON.parse(storage().getItem(lastView) ?? "null");
      if (saved?.token !== token) return;
      setView((v) => {
        if (v) return v;
        offset.current = saved.offset;
        return saved.view;
      });
    } catch {}
  }, [lastView, token]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    let running = false;
    let sent: { loc: LatLng; at: number } | null = null;
    const tick = async () => {
      if (stopped || running || document.hidden) return;
      running = true;
      clearTimeout(timer);
      const here = lostRef.current ? null : locRef.current;
      const due = here && (!sent || Date.now() - sent.at > 15_000 || milesBetween(sent.loc, here) > 0.006);
      try {
        const v = await api<View>("sync", due ? { loc: here } : {}, token);
        if (stopped) return;
        if (due && v.me?.role === "seeker") sent = { loc: here, at: Date.now() };
        accept(v);
      } catch (e) {
        if (stopped) return;
        if (e instanceof ApiError && e.status === 401) return signOut.current();
        setOnline(false);
        recall();
      } finally {
        running = false;
        if (!stopped) timer = setTimeout(tick, POLL_MS);
      }
    };
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [token, accept, recall]);

  const act = useCallback(
    async (type: string, data: Record<string, unknown> = {}) => {
      setBusy(true);
      try {
        accept(await api<View>(endpoint, { ...data, type, loc: locRef.current ?? undefined }, token));
        setError(null);
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) signOut.current();
        else setError(e instanceof ApiError && (e.status === 0 || e.status >= 500) ? "Can't reach the game, so that may not have gone through. If it's urgent, use the group chat." : (e as Error).message);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [accept, endpoint, token],
  );

  return { view, online, error, setError, busy, act, serverNow: useCallback(() => Date.now() + offset.current, []) };
}
export type Act = ReturnType<typeof useGame>["act"];

/** Re-renders twice a second and returns the server's time. */
export function useNow(serverNow: () => number) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const t = setInterval(() => setNow(serverNow()), 500);
    return () => clearInterval(t);
  }, [serverNow]);
  return Math.max(now, 0);
}

/** `at` is when this phone last had a real position. "lost" keeps that position. */
export type LocationState = { status: "waiting" | "ok" | "lost" | "denied" | "unavailable"; loc: LatLng | null; at: number; fake: boolean };
const FAKE_KEY = "hs:fake-location";
const LAST_KEY = "hs:last-location";
const LAST_FOR_MS = 60 * 60_000;
const NOWHERE: LocationState = { status: "waiting", loc: null, at: 0, fake: false };

function lastLocation(): Pick<LocationState, "loc" | "at"> | null {
  try {
    const last = JSON.parse(storage().getItem(LAST_KEY) ?? "null");
    return last && Date.now() - last.at < LAST_FOR_MS ? last : null;
  } catch {
    return null;
  }
}

export function useLocation(enabled: boolean) {
  const [state, setState] = useState<LocationState>(NOWHERE);
  const [attempt, setAttempt] = useState(0);
  const fake = state.fake;

  const setFake = useCallback((loc: LatLng) => {
    if (!isLocal()) return;
    sessionStorage.setItem(FAKE_KEY, JSON.stringify(loc));
    setState({ status: "ok", loc, at: Date.now(), fake: true });
  }, []);

  useEffect(() => {
    if (!enabled || fake) return;
    const saved = isLocal() && sessionStorage.getItem(FAKE_KEY);
    if (saved) return setState({ status: "ok", loc: JSON.parse(saved), at: Date.now(), fake: true });
    const fall = (denied: boolean) =>
      setState((s) => {
        const last = s.loc ? s : lastLocation();
        return denied || !last ? { ...NOWHERE, status: denied ? "denied" : "unavailable" } : { status: "lost", loc: last.loc, at: last.at, fake: false };
      });
    if (!navigator.geolocation) return fall(false);
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const here = { loc: { lat: p.coords.latitude, lng: p.coords.longitude }, at: Date.now() };
        try {
          storage().setItem(LAST_KEY, JSON.stringify(here));
        } catch {}
        setState({ status: "ok", ...here, fake: false });
      },
      (e) => fall(e.code === e.PERMISSION_DENIED),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 30_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [enabled, fake, attempt]);

  const retry = useCallback(() => {
    setState(NOWHERE);
    setAttempt((n) => n + 1);
  }, []);
  return { ...state, setFake, retry };
}

/** Keeps the screen on, since phones stop sharing location once locked. */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let stopped = false;
    const request = async () => {
      if (document.hidden) return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (stopped) lock.release();
      } catch {}
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", request);
      lock?.release();
    };
  }, [on]);
}

export function clockText(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const [h, m, sec] = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60];
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}
/** Rounds up so a countdown reads 0:00 only when it is over. */
export const countdown = (ms: number) => clockText(Math.ceil(Math.max(0, ms) / 1000) * 1000);
export const timeOfDay = (at: number) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

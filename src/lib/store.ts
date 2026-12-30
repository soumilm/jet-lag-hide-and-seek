import { Redis } from "@upstash/redis";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { HttpError } from "./auth";
import { newGame } from "./engine";
import type { Game, LatLng } from "./types";

export type Position = LatLng & { at: number };
export type Positions = Record<string, Position>;
export interface Snapshot { version: number; game: Game; positions: Positions }

interface Store {
  read(): Promise<Snapshot>;
  /** Saves only if nobody else saved since `version`. */
  save(version: number, game: Game): Promise<boolean>;
  setPosition(id: string, p: Position): Promise<void>;
  /** Counts a failed login and returns the recent total for this key. */
  fail(key: string, count: boolean): Promise<number>;
}

const FAIL_WINDOW_S = 300;

function fileStore(): Store {
  const path = ".data/game.json";
  let state: Snapshot = { version: 0, game: newGame(), positions: {} };
  try {
    state = JSON.parse(readFileSync(path, "utf8"));
  } catch {}
  const fails = new Map<string, { n: number; until: number }>();
  const persist = () => {
    mkdirSync(".data", { recursive: true });
    writeFileSync(path + ".tmp", JSON.stringify(state));
    renameSync(path + ".tmp", path);
  };
  return {
    read: async () => structuredClone(state),
    async save(version, game) {
      if (version !== state.version) return false;
      state = { ...state, version: version + 1, game: structuredClone(game) };
      persist();
      return true;
    },
    async setPosition(id, p) {
      state.positions[id] = p;
    },
    async fail(key, count) {
      const now = Date.now();
      let f = fails.get(key);
      if (!f || f.until < now) f = { n: 0, until: now + FAIL_WINDOW_S * 1000 };
      if (count) f.n++;
      fails.set(key, f);
      return f.n;
    },
  };
}

/** With automatic deserialization off, the client returns hashes as [field, value, field, value, ...]. */
function fields(reply: unknown): Record<string, string> {
  if (!Array.isArray(reply)) return (reply ?? {}) as Record<string, string>;
  return Object.fromEntries(Array.from({ length: reply.length / 2 }, (_, i) => [reply[2 * i], reply[2 * i + 1]]));
}

function redisStore(url: string, token: string): Store {
  const redis = new Redis({ url, token, automaticDeserialization: false });
  const GAME = "hs:game";
  const POSITIONS = "hs:positions";
  const SAVE = `
    if (redis.call("HGET", KEYS[1], "version") or "0") ~= ARGV[1] then return 0 end
    redis.call("HSET", KEYS[1], "version", ARGV[2], "game", ARGV[3])
    return 1`;
  return {
    async read() {
      const [state, positions] = (await redis.pipeline().hgetall(GAME).hgetall(POSITIONS).exec<[unknown, unknown]>()).map(fields);
      return {
        version: Number(state.version ?? 0),
        game: state.game ? JSON.parse(state.game) : newGame(),
        positions: Object.fromEntries(Object.entries(positions).map(([id, p]) => [id, JSON.parse(p)])),
      };
    },
    async save(version, game) {
      return Number(await redis.eval(SAVE, [GAME], [String(version), String(version + 1), JSON.stringify(game)])) === 1;
    },
    async setPosition(id, p) {
      await redis.hset(POSITIONS, { [id]: JSON.stringify(p) });
    },
    async fail(key, count) {
      const k = `hs:fail:${key}`;
      if (!count) return Number((await redis.get(k)) ?? 0);
      const [n] = await redis.pipeline().incr(k).expire(k, FAIL_WINDOW_S).exec<[number, number]>();
      return Number(n);
    },
  };
}

const shared = globalThis as { __hideSeekStore?: Store };

export function store(): Store {
  if (shared.__hideSeekStore) return shared.__hideSeekStore;
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return (shared.__hideSeekStore = redisStore(url, token));
  if (process.env.VERCEL) throw new HttpError(503, "Connect an Upstash Redis database to this project.");
  return (shared.__hideSeekStore = fileStore());
}

/** Applies a change to the newest state, retrying if someone else saved first. */
export async function mutate(change: (game: Game) => Game | void): Promise<Snapshot> {
  for (let i = 0; i < 8; i++) {
    const snap = await store().read();
    const game = change(snap.game) ?? snap.game;
    if (await store().save(snap.version, game)) return { ...snap, version: snap.version + 1, game };
    await new Promise((r) => setTimeout(r, 20 + Math.random() * 80 * (i + 1)));
  }
  throw new HttpError(409, "Too many changes at once. Try again.");
}

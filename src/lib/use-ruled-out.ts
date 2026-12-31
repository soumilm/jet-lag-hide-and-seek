import { useEffect, useMemo, useState } from "react";
import { readSaved, save } from "./client";
import { load } from "./geodata";
import { type Outcome, type Painted, dataFor, doubt, prepare, regionFor } from "./ruled-out";
import type { GeoData } from "./suggest";
import type { Asked } from "./types";
import type { View } from "./view";

export interface RuledRow { a: Asked; outcome: Outcome | null; doubt: string | null; on: boolean }
export interface RuledOut { shown: boolean; show: (on: boolean) => void; rows: RuledRow[]; choose: (id: string, on: boolean) => void; painted: Painted[] }

const KEY = "hs:ruled-out";
interface Saved { round: number; shown: boolean; choices: Record<string, boolean> }

/** The areas past answers rule out, worked out on this phone. */
export function useRuledOut(view: View | null): RuledOut {
  const round = view?.round ?? 0;
  const [saved, setSaved] = useState<Saved | null>(() => readSaved<Saved>(KEY));
  const mine = saved?.round === round ? saved : { round, shown: false, choices: {} };
  const change = (next: Partial<Saved>) => {
    const value = { ...mine, ...next };
    setSaved(value);
    save(KEY, value);
  };

  const [data, setData] = useState<Partial<GeoData>>({});
  const [attempt, setAttempt] = useState(0);
  const history = mine.shown ? (view?.history ?? []) : [];
  const missing = (["places", "borders", "water"] as const).filter((n) => !data[n] && history.some((a) => dataFor(a) === n)).join();
  useEffect(() => {
    if (!missing) return;
    let live = true;
    let retry: ReturnType<typeof setTimeout>;
    for (const name of missing.split(",") as (keyof GeoData)[])
      load(name).then(
        (d) => live && setData((old) => ({ ...old, [name]: d })),
        () => live && (clearTimeout(retry), (retry = setTimeout(() => setAttempt((n) => n + 1), 5000))),
      );
    return () => {
      live = false;
      clearTimeout(retry);
    };
  }, [missing, attempt]);

  const before = view?.beforeMove;
  const key = JSON.stringify([history.map((a) => [a.id, a.status, a.answer]), before, mine.choices]);
  const { rows, painted } = useMemo(() => {
    const rows = history.map((a, i): RuledRow => {
      const needs = dataFor(a);
      const ready = !needs || needs === "elevation" || data[needs];
      const reason = doubt(a, i, before);
      return { a, outcome: ready ? regionFor(a, data) : null, doubt: reason, on: mine.choices[a.id] ?? !reason };
    });
    return { rows, painted: rows.flatMap(({ outcome, on }) => (on && outcome && typeof outcome !== "string" ? [prepare(outcome)] : [])) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, data]);

  return { shown: mine.shown, show: (shown) => change({ shown }), rows, choose: (id, on) => change({ choices: { ...mine.choices, [id]: on } }), painted };
}

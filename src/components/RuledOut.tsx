import { Layers } from "lucide-react";
import { useState } from "react";
import { questionLabel } from "@/lib/engine";
import type { RuledOut as State } from "@/lib/use-ruled-out";
import { Sheet } from "./ui";

export function RuledOut({ state }: { state: State }) {
  const [open, setOpen] = useState(false);
  const { shown, rows, painted } = state;
  const loading = rows.some((r) => !r.outcome);
  return (
    <>
      <div className="ruled">
        <button aria-pressed={shown} onClick={() => state.show(!shown)}><Layers size={18} />Ruled out</button>
        {shown && <button onClick={() => setOpen(true)}>{loading ? "Loading map data" : `${painted.length} of ${rows.length} answers`}</button>}
      </div>
      {open && (
        <Sheet title="Ruled out" onClose={() => setOpen(false)}>
          <p>Red is where the hiders weren&apos;t when they answered. They can walk around their zone between questions, so leave some room at the edges.</p>
          <p>If an answer looks wrong, untick it.</p>
          {!rows.length && <p className="reason">No answers yet.</p>}
          <ul className="ruled-list">
            {[...rows].reverse().map(({ a, outcome, doubt, on }) => {
              const usable = !!outcome && typeof outcome !== "string";
              return (
                <li key={a.id}>
                  <label className="check">
                    <input type="checkbox" checked={usable && on} disabled={!usable} onChange={(e) => state.choose(a.id, e.target.checked)} />
                    <span>
                      {questionLabel(a.qid, a.miles)}
                      {a.answer && <b>{a.answer}</b>}
                      {!usable && <small>{outcome ?? "Still loading the map data for this one."}</small>}
                      {usable && doubt && <small>{doubt}</small>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </Sheet>
      )}
    </>
  );
}

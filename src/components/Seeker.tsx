import { type CSSProperties, useState } from "react";
import type { Act } from "@/lib/client";
import { askBlock, isUsed, questionBlock } from "@/lib/clock";
import { questionLabel } from "@/lib/engine";
import { CUSTOM_RADAR, answerMinutes, category, question } from "@/lib/questions";
import type { LatLng } from "@/lib/types";
import type { View } from "@/lib/view";
import { Board, TONES, totalFor } from "./Board";

export function Questions({ view, act, busy, loc, lost }: { view: View; act: Act; busy: boolean; loc: LatLng | null; lost: string | null }) {
  const [id, setId] = useState<string | null>(null);
  const [miles, setMiles] = useState("");
  if (!view.size) return <p className="empty">Questions appear when the admin starts the round.</p>;
  const q = id ? question(id) : null;
  const past = q && (view.history.find((a) => a.qid === q.id) ?? (view.active?.qid === q.id ? view.active : null));
  const used = q && isUsed(view, q.id);
  const reason = q && !used ? (questionBlock(view, q) ?? askBlock(view) ?? (loc ? null : "Waiting for your location.")) : null;
  const reminders = view.curses.filter((c) => !c.clearedAt && c.left !== undefined && ["bridge-troll", "ransom-note", "blind-wanderer", "freewheeler", "grass-toucher", "rewind"].includes(c.def));
  const custom = q?.id === CUSTOM_RADAR && !used;

  return (
    <div className="questions">
      <p className="board-count">{view.history.length} of {totalFor(view)} questions used</p>
      <Board view={view} selected={id ? [id] : []} onSelect={(x) => setId(x.id === id ? null : x.id)} />
      {q && (
        <section className="ask" style={{ "--tone": TONES[q.category] } as CSSProperties} aria-live="polite">
          <h2>{questionLabel(q.id, past?.miles)}</h2>
          <div className="ask-body">
            {used && past ? (
              <p><b>{past.status === "vetoed" ? "Vetoed, so there's no answer." : past.answer ? `Answer: ${past.answer}` : "Waiting for the answer."}</b></p>
            ) : (
              <>
                <p>{category(q.category).how}</p>
                <p>Hiders have {answerMinutes(q, view.size)} minutes to answer, then draw {category(q.category).draw} cards and keep {category(q.category).keep}.</p>
                {reminders.length > 0 && <p><b>Check your curses first. This question has extra conditions.</b></p>}
                {lost && <p><b>{lost}</b></p>}
                {custom && <label>Distance in miles<input inputMode="decimal" value={miles} onChange={(e) => setMiles(e.target.value)} /></label>}
                <button className="primary" disabled={!!reason || busy || (custom && !(Number(miles) > 0))} onClick={() => act("ask", { question: q.id, miles: custom ? Number(miles) : undefined })}>
                  {q.category === "thermometer" ? "Start thermometer here" : "Use this question"}
                </button>
                {reason && <p className="reason">{reason}</p>}
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

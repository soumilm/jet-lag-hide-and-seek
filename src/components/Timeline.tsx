import { Flag, type LucideIcon, MessageCircleQuestionMark, MessageCircleReply, Skull, WalletCards } from "lucide-react";
import { useState } from "react";
import { timeOfDay } from "@/lib/client";
import type { LogKind } from "@/lib/types";
import type { View } from "@/lib/view";

const ICONS: Record<LogKind, LucideIcon> = { game: Flag, question: MessageCircleQuestionMark, answer: MessageCircleReply, card: WalletCards, curse: Skull };
const FILTERS: { label: string; kinds: LogKind[]; hiderOnly?: boolean }[] = [
  { label: "All", kinds: ["game", "question", "answer", "card", "curse"] },
  { label: "Questions", kinds: ["question", "answer"] },
  { label: "Cards", kinds: ["card"], hiderOnly: true },
  { label: "Curses", kinds: ["curse"] },
];
const day = (at: number) => new Date(at).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

export function Timeline({ view }: { view: View }) {
  const [filter, setFilter] = useState(FILTERS[0]);
  const entries = view.log.filter((e) => filter.kinds.includes(e.kind ?? "game")).reverse();
  const days = new Set(view.log.map((e) => day(e.at))).size > 1;
  return (
    <div className="panel">
      <div className="picks" role="group" aria-label="Show">
        {FILTERS.filter((f) => !f.hiderOnly || view.me?.role === "hider").map((f) => <button key={f.label} aria-pressed={f === filter} onClick={() => setFilter(f)}>{f.label}</button>)}
      </div>
      {!entries.length && <p className="empty">Nothing here yet.</p>}
      <ol className="timeline">
        {entries.map((e, i) => {
          const Icon = ICONS[e.kind ?? "game"];
          return (
            <li key={e.id} data-kind={e.kind ?? "game"}>
              {days && (!i || day(e.at) !== day(entries[i - 1].at)) && <h2>{day(e.at)}</h2>}
              <Icon aria-hidden />
              <div>
                <p>{e.text}</p>
                {e.detail && <p className="reason">{e.detail}</p>}
                <small>{timeOfDay(e.at)}{e.by && !e.text.startsWith(e.by) && `, ${e.by}`}{view.me?.role === "hider" && e.to === "hider" && ", only hiders see this"}</small>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

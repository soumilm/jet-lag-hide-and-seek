import { type CSSProperties, useState } from "react";
import { type CardDef, type CurseCard, card, matches, title } from "@/lib/cards";
import type { Act } from "@/lib/client";
import { questionBlock } from "@/lib/clock";
import { question } from "@/lib/questions";
import { type Card, type Draw, type Size, bySize, sized } from "@/lib/types";
import type { View } from "@/lib/view";
import { Board } from "./Board";
import { Confirm, Sheet } from "./ui";

const TIME_TONES: Record<string, string> = { red: "#b23a3a", orange: "#c25f1e", yellow: "#a27a08", green: "#3d7f4c", blue: "#2c6a9b", black: "#262a2e" };
const tone = (d: CardDef) => (d.kind === "time" ? TIME_TONES[d.color] : d.kind === "curse" ? "#4f3b78" : d.kind === "powerup" ? "#1f7a7a" : d.kind === "trap" ? "#8a4b1c" : "#767c82");
const KIND = { time: "Time bonus", powerup: "Power-up", trap: "Time trap", nothing: "Blank", curse: "Curse" } as const;

export function CardFace({ def, size, selected, badge, onClick }: { def: CardDef; size: Size; selected?: boolean; badge?: string; onClick: () => void }) {
  const big = def.kind === "time" ? (def.percent ? `+${def.percent}%` : `+${bySize(def.minutes!, size)}`) : null;
  return (
    <button className="card" style={{ "--tone": tone(def) } as CSSProperties} aria-pressed={selected} onClick={onClick}>
      <small>{KIND[def.kind]}</small>
      {big ? <strong className="big">{big}{def.kind === "time" && !def.percent && <em> min</em>}</strong> : <strong>{def.name}</strong>}
      {!big && <span>{sized(def.text, size)}</span>}
      {badge && <i>{badge}</i>}
    </button>
  );
}

const costText = (c: CurseCard, size: Size) => {
  const { cost } = c;
  const names = { curse: "curse", time: "time bonus", powerup: "power-up", veto: "veto", randomize: "randomize", "time-red": "red time bonus" };
  switch (cost.kind) {
    case "text": return sized(cost.text, size);
    case "hand": return "Discard your whole hand.";
    case "minutes": return `Discard time bonuses worth at least ${bySize(cost.minutes, size)} minutes.`;
    case "die": return `The app rolls a die. The curse only works on ${cost.ok.join(", ")}.`;
    case "discard": {
      const name = cost.of ? names[cost.of] : "card";
      return `Discard ${cost.count} ${name}${cost.count === 1 ? "" : name === "time bonus" || name === "red time bonus" ? "es" : "s"}.`;
    }
  }
};

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

function PlaySheet({ held, view, act, busy, onClose }: { held: Card; view: View; act: Act; busy: boolean; onClose: () => void }) {
  const size = view.size!;
  const def = card(held.def);
  const [pay, setPay] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [questions, setQuestions] = useState<string[]>([]);
  const others = view.hider!.hand.filter((c) => c.id !== held.id);
  const curse = def.kind === "curse" ? def : null;
  const swap = def.kind === "powerup" ? def.swap : undefined;
  const paysWithCards = curse && (curse.cost.kind === "discard" || curse.cost.kind === "minutes" || curse.cost.kind === "hand");
  const payable = !paysWithCards
    ? others
    : others.filter((c) => c.def === "discard-me" || (curse.cost.kind === "discard" && matches(c.def, curse.cost.of)) || (curse.cost.kind === "minutes" && (card(c.def) as { minutes?: unknown }).minutes));
  const copying = def.id === "duplicate";
  const choosing = copying || swap || (paysWithCards && (curse.cost.kind !== "hand" || payable.length > 0));
  const wantsQuestions = def.id === "drained-brain" ? 3 : def.id === "gilded-inquiry" ? 1 : 0;
  const noteLabel = def.kind === "trap" ? "Which station?" : def.id === "move" ? "Which station are you leaving?" : curse ? (curse.note ?? "Anything to tell the seekers? (optional)") : null;
  const noteRequired = def.kind === "trap" || def.id === "move" || !!curse?.note;
  const unplayable = def.kind === "time" || def.kind === "nothing" || def.id === "discard-me";
  const ready = (!noteRequired || note.trim()) && (!swap || pay.length === swap[0]) && (!copying || pay.length === 1) && questions.length === wantsQuestions;

  const send = async () => {
    const ok = await act("play", { card: held.id, pay: copying ? [] : pay, target: copying ? pay[0] : undefined, note, questions });
    if (ok) onClose();
  };
  return (
    <Sheet title={title(def)} onClose={onClose}>
      <p>{sized(def.text, size)}</p>
      {curse && <p><b>Cost:</b> {costText(curse, size)}</p>}
      {curse?.minutes && <p><b>Lasts:</b> {bySize(curse.minutes, size)} minutes</p>}
      {!unplayable && (
        <>
          {choosing && (
            <fieldset>
              <legend>{copying ? "Copy which card?" : swap ? `Choose ${swap[0]} to discard` : curse?.cost.kind === "hand" ? "Or pay with Discard Me" : "Pay with"}</legend>
              <div className="chips">
                {payable.filter((c) => !copying || c.def !== "duplicate").filter((c) => curse?.cost.kind !== "hand" || c.def === "discard-me").map((c) => {
                  const d = card(c.def);
                  return (
                    <button key={c.id} style={{ "--tone": tone(d) } as CSSProperties} aria-pressed={pay.includes(c.id)} onClick={() => setPay(copying ? [c.id] : toggle(pay, c.id))}>
                      {title(d)}{d.kind === "time" && ` ${d.percent ? `+${d.percent}%` : `+${bySize(d.minutes!, size)}`}`}
                    </button>
                  );
                })}
                {!payable.length && <p className="reason">None of your other cards can pay for this.</p>}
              </div>
            </fieldset>
          )}
          {wantsQuestions > 0 && (
            <fieldset>
              <legend>{wantsQuestions === 1 ? "Choose a secret question" : "Choose three, each from a different category"}</legend>
              <Board view={view} selected={questions} onSelect={(q) => !questionBlock(view, q) && setQuestions(wantsQuestions === 1 ? [q.id] : toggle(questions, q.id))} />
              <p className="reason">{questions.map((q) => question(q).text).join(" / ")}</p>
            </fieldset>
          )}
          {noteLabel && <label>{noteLabel}<input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></label>}
          <Confirm className="primary" ask="Tap again to play" disabled={busy || !ready} onConfirm={send}>Play card</Confirm>
        </>
      )}
      <Confirm className="quiet" ask="Tap again to discard" disabled={busy} onConfirm={async () => { if (await act("discard", { card: held.id })) onClose(); }}>Discard</Confirm>
    </Sheet>
  );
}

function Choose({ draw, size, act, busy }: { draw: Draw; size: Size; act: Act; busy: boolean }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const cards = draw.cards!;
  const order = draw.kind === "order";
  const tap = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : draw.keep === 1 ? [id] : c.length < draw.keep ? [...c, id] : c));
  const sorted = draw.kind === "search" ? [...cards].sort((a, b) => title(card(a.def)).localeCompare(title(card(b.def)))) : cards;
  return (
    <section className="choose">
      <h2>{draw.reason}: {order ? "tap cards in the order you want to draw them" : `choose ${draw.keep} of ${cards.length}`}</h2>
      <div className="cards">
        {sorted.map((c) => (
          <CardFace key={c.id} def={card(c.def)} size={size} selected={chosen.includes(c.id)} badge={chosen.includes(c.id) ? (order ? String(chosen.indexOf(c.id) + 1) : "✓") : undefined} onClick={() => tap(c.id)} />
        ))}
      </div>
      <button className="primary" disabled={busy || chosen.length !== draw.keep} onClick={() => act("pick", { draw: draw.id, cards: chosen })}>
        {order ? "Save this order" : `Keep ${draw.keep === 1 ? "this card" : `these ${draw.keep}`}`}
      </button>
    </section>
  );
}

export function Hand({ view, act, busy }: { view: View; act: Act; busy: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const { hand, limit, draws, deckCount } = view.hider!;
  if (!view.size) return <p className="empty">Your hand appears when the admin starts the round.</p>;
  const over = limit === null ? 0 : hand.length - limit;
  const held = hand.find((c) => c.id === open);
  const pending = draws[0];
  return (
    <div className="hand">
      {pending?.cards && <Choose key={pending.id} draw={pending} size={view.size} act={act} busy={busy} />}
      <div className="hand-head">
        <h2>Hand: {hand.length}{limit !== null && ` of ${limit}`}</h2>
        <span>{deckCount} cards in deck</span>
      </div>
      {over > 0 && <p className="warn">You're {over} over the limit. Play or discard {over === 1 ? "a card" : `${over} cards`}{draws.length > 0 && " to open your next draw"}.</p>}
      {hand.length ? (
        <div className="cards">{hand.map((c) => <CardFace key={c.id} def={card(c.def)} size={view.size!} onClick={() => setOpen(c.id)} />)}</div>
      ) : (
        <p className="empty">No cards yet. You draw when you answer a question.</p>
      )}
      {held && <PlaySheet key={held.id} held={held} view={view} act={act} busy={busy} onClose={() => setOpen(null)} />}
    </div>
  );
}

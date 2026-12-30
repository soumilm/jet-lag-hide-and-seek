import { Amphora, Aperture, BookOpen, Building, Building2, Camera, Church, Cloud, Earth, FerrisWheel, Film, Fish, Flag, Flower2, Footprints, Hospital, Hotel, Hourglass, Landmark, type LucideIcon, Map as MapIcon, MapPin, Mountain, MountainSnow, PawPrint, Plane, Radar, Road, Route, Ruler, ShoppingCart, Spline, SquareUser, TextCursorInput, Thermometer, TrainFront, TrainTrack, TreePalm, TreePine, Trees, Utensils, Waves, WavesLadder } from "lucide-react";
import { type CSSProperties } from "react";
import { isUsed, questionBlock } from "@/lib/clock";
import { CATEGORIES, QUESTIONS, type Question, category } from "@/lib/questions";
import type { Category } from "@/lib/types";
import type { View } from "@/lib/view";

export const TONES: Record<Category, string> = { matching: "#bf5a64", measuring: "#3f8b74", thermometer: "#b98612", radar: "#d0703f", photo: "#4488ad", tentacles: "#7d66ac" };
export const CATEGORY_ICONS: Record<Category, LucideIcon> = { matching: MapPin, measuring: Ruler, thermometer: Thermometer, radar: Radar, photo: Camera, tentacles: Spline };

const ICONS: Record<string, LucideIcon> = {
  "Commercial airport": Plane, "Transit line": TrainFront, "Station name length": TextCursorInput, "Street or path": Road, Mountain, Landmass: TreePalm, Park: Trees,
  "Amusement park": FerrisWheel, "Amusement parks": FerrisWheel, Zoo: PawPrint, Zoos: PawPrint, Aquarium: Fish, Aquariums: Fish, "Golf course": Flag, Museum: Landmark, Museums: Landmark,
  "Movie theater": Film, "Movie theaters": Film, Hospital, Hospitals: Hospital, Library: BookOpen, Libraries: BookOpen, "Foreign consulate": Hotel,
  "High-speed rail line": TrainTrack, "Rail station": TrainFront, "International border": Earth, "Sea level": WavesLadder, "Body of water": Waves, Coastline: TreePalm, "Metro lines": Route,
  "A tree": TreePine, "The sky": Cloud, You: SquareUser, "Widest street": Road, "Tallest structure in sight": Aperture, "Building from station": Building, "Tallest building from station": Building2,
  "Trace nearest street": Route, "Two buildings": Hotel, "Restaurant interior": Utensils, "Train platform": TrainTrack, "Grocery store aisle": ShoppingCart, "Place of worship": Church,
  "Half mile of streets": Footprints, "Tallest mountain from station": MountainSnow, "Biggest body of water": Waves, "Five buildings": Amphora,
};
/** Border questions share a map icon, numbered from the largest area down. */
const BORDER_LEVEL: Record<string, number> = { State: 1, County: 2, City: 3, District: 4, "State border": 1, "County border": 2 };
const FRACTIONS: Record<number, string> = { 0.25: "¼", 0.5: "½" };

function Face({ q }: { q: Question }) {
  if (q.category === "radar" || q.category === "thermometer") return <b>{q.miles ? `${FRACTIONS[q.miles] ?? q.miles} mi` : "? mi"}</b>;
  const level = BORDER_LEVEL[q.title];
  if (level) return <><MapIcon /><sub>{level}</sub></>;
  const Icon = ICONS[q.title] ?? (q.category === "photo" ? Flower2 : Hourglass);
  return <Icon />;
}

const PANELS: Category[][] = [["matching", "measuring"], ["radar", "thermometer"], ["photo"], ["tentacles"]];

type BoardView = Pick<View, "phase" | "pausedAt" | "move" | "active" | "curses" | "history" | "banned" | "disabledCat" | "size">;

export function Board({ view, selected, onSelect }: { view: BoardView; selected: string[]; onSelect: (q: Question) => void }) {
  return (
    <div className="board">
      {PANELS.map((cats) => {
        const shown = cats.filter((c) => QUESTIONS.some((q) => q.category === c && q.sizes.includes(view.size!)));
        if (!shown.length) return null;
        const reward = category(cats[0]);
        return (
          <section className="board-panel" key={cats[0]} style={{ "--tone": TONES[cats[0]] } as CSSProperties}>
            <p className="reward">Draw {reward.draw}, keep {reward.keep}</p>
            <div className="board-cats">
              {shown.map((id) => {
                const Icon = CATEGORY_ICONS[id];
                return (
                  <div key={id} className={`board-cat ${id}`} style={{ "--tone": TONES[id] } as CSSProperties}>
                    <h3><span className="tile"><Icon /></span>{category(id).name}</h3>
                    <div className="tiles">
                      {QUESTIONS.filter((q) => q.category === id && q.sizes.includes(view.size!)).map((q) => {
                        const used = isUsed(view, q.id);
                        const off = !used && !!questionBlock(view, q);
                        return (
                          <button key={q.id} className={`tile ${used ? "used" : ""} ${off ? "off" : ""}`} aria-pressed={selected.includes(q.id)} aria-label={`${category(id).name}: ${q.title}${used ? ", used" : off ? ", unavailable" : ""}`} title={q.title} onClick={() => onSelect(q)}>
                            <Face q={q} />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export const totalFor = (view: Pick<View, "size">) => QUESTIONS.filter((q) => q.sizes.includes(view.size!)).length;
export { CATEGORIES };

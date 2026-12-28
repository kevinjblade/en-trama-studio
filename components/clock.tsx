import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import type { Reference } from "@/lib/types";
import { Yarn, type Curves, type Spot } from "./cords";
import { Cover } from "./thumbs";
import { useLocale, type Language } from "./ui";

export const clocks = ["day", "written", "quipu", "net", "cards", "plain"] as const;
export type ClockStyle = (typeof clocks)[number];

export function useClockNames(): Record<ClockStyle, string> {
  const { L } = useLocale();
  return {
    day: L("Thread of the day", "Hilo del día"),
    written: L("Written thread", "Hilo escrito"),
    quipu: "Quipu",
    net: L("Net of the day", "Red del día"),
    cards: L("Linked cards", "Fichas unidas"),
    plain: L("Numbers only", "Solo números"),
  };
}

/** The time as each language writes it: 15:47 in Spanish, 3:47 PM in English. */
export function read(now: Date, lang: Language) {
  const es = lang === "es";
  const h = now.getHours();
  return { hour: String(es ? h : h % 12 || 12), minute: String(now.getMinutes()).padStart(2, "0"), half: es ? "" : h < 12 ? "AM" : "PM" };
}
type Time = ReturnType<typeof read>;
const say = (t: Time) => `${t.hour}:${t.minute}${t.half && ` ${t.half}`}`;
const hoursOf = (d: Date) => d.getHours() + d.getMinutes() / 60;

/** What was saved today, the earliest first. */
function savedToday(items: Reference[], now: Date) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return items
    .map((r) => ({ r, at: new Date(r.createdAt) }))
    .filter(({ at }) => at >= start && at <= now)
    .sort((a, b) => +a.at - +b.at);
}
function useWidth(box: RefObject<HTMLElement | null>, first: number) {
  const [width, measure] = useState(first);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => measure(Math.round(e.contentRect.width)));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return width;
}

type Props = { now: Date; items: Reference[]; standing: ReactNode; onOpen?: (r: Reference) => void };
/** The heading of Overview. Each design tells the same time, and the words under it stay real text. */
export function Clock({ design, ...props }: Props & { design: ClockStyle }) {
  const { lang } = useLocale();
  const Face = { day: Day, written: Written, quipu: Quipu, net: Net, cards: Cards, plain: Plain }[design];
  return (
    <div className="clock" data-clock={design}>
      <Face {...props} time={read(props.now, lang)} />
    </div>
  );
}
type Face = Props & { time: Time };
const Half = ({ time }: { time: Time }) => (time.half ? <small className="half"> {time.half}</small> : null);
const Numbers = ({ time }: { time: Time }) => (
  <h1>
    {time.hour}:{time.minute}
    <Half time={time} />
  </h1>
);

function Plain({ time, standing }: Face) {
  return (
    <>
      <Numbers time={time} />
      <p className="standing">{standing}</p>
    </>
  );
}

// Written thread. Each digit is one stroke of the hand, 100 tall, and says how wide it is.
const strokes: Record<string, [width: number, ...lines: string[]]> = {
  0: [58, "20 9 40 -3 56 18 55 48 54 78 42 98 27 98 10 98 2 78 3 52 4 24 18 5 38 2"],
  1: [38, "4 32 15 26 24 15 30 2 29 30 27 66 24 97", "4 99 14 95 28 95 42 97"],
  2: [58, "6 26 8 8 22 1 34 3 50 6 52 24 44 40 34 60 16 78 3 97 14 88 27 91 37 95 44 98 50 98 57 95"],
  3: [52, "7 14 18 -2 45 0 44 22 43 37 31 45 18 47 38 45 52 56 50 74 48 94 22 99 1 96"],
  4: [62, "43 34 42 56 40 78 37 99", "24 2 19 26 11 45 3 63 20 66 43 63 62 64"],
  5: [52, "51 3 39 7 27 7 15 5 13 18 11 31 9 45 21 35 48 36 49 62 50 87 24 98 1 96"],
  6: [52, "7 73 21 50 44 52 48 67 52 81 43 97 27 98 14 98 3 88 3 68 3 44 18 16 43 2"],
  7: [52, "2 8 18 11 35 9 53 4 40 34 28 65 21 99", "17 54 26 49 38 47 49 51"],
  8: [54, "44 16 35 -3 8 1 9 22 10 45 48 49 48 74 48 105 4 105 4 77 4 53 38 41 51 7"],
  9: [50, "46 24 42 3 22 0 12 12 0 28 6 51 22 51 36 51 45 37 47 14 48 44 44 74 29 99"],
};
const curves = (line: string, x: number): Curves => {
  const n = line.split(" ").map(Number);
  // Every letter leans the same way.
  return Array.from({ length: n.length / 2 }, (_, i): Spot => [x + n[i * 2] + (100 - n[i * 2 + 1]) * 0.16, n[i * 2 + 1]]);
};
const COLON = 24;
function Written({ time, standing }: Face) {
  const box = useRef<HTMLHeadingElement>(null);
  const [end, tie] = useState<Spot | null>(null);
  let x = 4;
  const lines: Curves[] = [];
  let colon = 0;
  for (const c of `${time.hour}:${time.minute}`) {
    if (c === ":") {
      colon = x + 6;
      x += COLON;
      continue;
    }
    const [width, ...parts] = strokes[c];
    lines.push(...parts.map((p) => curves(p, x)));
    x += width + 13;
  }
  // The thread goes on to the newest picture and ties itself there.
  useEffect(() => {
    const look = () => {
      const svg = box.current!.querySelector("svg")!;
      const here = svg.getBoundingClientRect();
      const print = svg.closest(".wall")?.querySelector(".newest .photo")?.getBoundingClientRect();
      const scale = here.height / 104;
      tie((was) => {
        const next: Spot | null = print && scale ? [(print.right - here.left) / scale - 44, (print.top - here.top) / scale + 5] : null;
        return was && next && Math.hypot(was[0] - next[0], was[1] - next[1]) < 0.6 ? was : next;
      });
    };
    look();
    const wall = box.current!.closest(".wall");
    const watch = new ResizeObserver(look);
    if (wall) [wall, ...wall.querySelectorAll(".prints, .page-heading")].forEach((e) => watch.observe(e));
    return () => watch.disconnect();
  }, [time.hour, time.minute]);
  const last = lines.at(-1)!;
  const [grip, from] = last.slice(-2);
  const long = Math.hypot(from[0] - grip[0], from[1] - grip[1]) || 1;
  const way: Spot = [(from[0] - grip[0]) / long, (from[1] - grip[1]) / long];
  const side = x + 104;
  const goal: Spot = end || [side - 50, 128];
  const [ex, ey] = from;
  // After the last digit the thread always dips, rises and turns back to the picture. How it gets to the dip depends on the way the hand was moving.
  const dip: Spot = [x + 40, 67];
  const start: Curves =
    way[0] < 0.3
      ? [from, [ex + way[0] * 30, ey + way[1] * 30], [ex - 6, 126], [x - 4, 113], [x + 14, 105], [x + 20, 73], dip] // down or back: under the digit
      : way[1] < -0.6
        ? [from, [ex + way[0] * 12, ey + way[1] * 12], [x + 12, -8], [x + 15, 14], [x + 18, 36], [x + 20, 72], dip] // up: over the top
        : [from, [ex + way[0] * 18, ey + way[1] * 18], [x + 20, 72], dip];
  const tail: Curves = [...start, [x + 58, 62.5], [x + 66, 47], [x + 82, 47], [x + 101, 47], [x + 107, 70], [x + 94, 86], [x + 84, 98], [goal[0] + 24, goal[1] - 18], goal];
  return (
    <>
      <h1 ref={box} style={{ width: side + 12 }}>
        <span className="sr">{say(time)}</span>
        <svg viewBox={`0 0 ${side + 12} 104`} aria-hidden="true">
          <circle className="bead" cx={colon + 9} cy={36} r={5.4} />
          <circle className="bead" cx={colon + 3} cy={76} r={5.4} />
          {lines.map((c, i) => (
            <Yarn key={i} curves={c} thick={8.6} />
          ))}
          <Yarn curves={tail} thick={6.4} />
          {end && <Bow at={goal} />}
          {time.half && (
            <text x={x + 32} y={24}>
              {time.half}
            </text>
          )}
        </svg>
      </h1>
      <p className="standing">{standing}</p>
    </>
  );
}
const Bow = ({ at: [x, y] }: { at: Spot }) => (
  <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
    <Yarn curves={[[0, 0], [-10, -14], [-27, -12], [-23, -3], [-20, 4], [-8, 3], [0, 0]]} thick={4.6} />
    <Yarn curves={[[0, 0], [10, -14], [27, -10], [22, -2], [18, 5], [8, 3], [0, 0]]} thick={4.6} />
    <Yarn curves={[[0, 0], [-3, 8], [-9, 12], [-12, 19]]} thick={4.6} />
    <Yarn curves={[[0, 0], [4, 7], [9, 10], [14, 17]]} thick={4.6} />
    <rect className="wrap" x={-5} y={-5.5} width={10} height={11} rx={4.5} />
  </g>
);

/** Knots counted the way a quipu does: one turn of the cord for each unit, and a bare cord for zero. */
function Quipu({ time, standing }: Face) {
  const digit = (d: string, i: number, tone: string) => (
    <span key={tone + i} className="pendant">
      <svg width="30" height="92" viewBox="-15 0 30 92" aria-hidden="true">
        <g className={tone}>
          <Yarn curves={[[0, 4], [0.8, 30], [-0.8, 60], [0, 90]]} thick={5.6} tone={tone} />
          <rect className="wrap" x={-6.5} y={-2} width={13} height={12} rx={4} />
          {Array.from({ length: +d }, (_, k) => (
            <g key={k} transform={`translate(0 ${19 + k * 7.6}) rotate(${k % 2 ? -9 : 9})`}>
              <rect className="wrap" x={-6.4} y={-4} width={12.8} height={8.2} rx={4} />
              <path className="lay" d="M-3.6 2L3.2-1.8" />
            </g>
          ))}
        </g>
      </svg>
      {d}
    </span>
  );
  return (
    <>
      <i className="rope" aria-hidden="true" />
      <h1 aria-label={say(time)}>
        {[...time.hour].map((d, i) => digit(d, i, "gold"))}
        <span className="colon">:</span>
        {[...time.minute].map((d, i) => digit(d, i, "blue"))}
        <Half time={time} />
      </h1>
      <p className="standing">{standing}</p>
    </>
  );
}

const pin = (n: number): Spot => {
  const turn = ((n % 12) * Math.PI) / 6;
  return [Math.sin(turn) * 62, -Math.cos(turn) * 62];
};
/** Twelve pins, a thread for each item saved today from its hour to its minute, and the present in yellow. */
function Net({ now, items, time, standing }: Face) {
  const { L } = useLocale();
  const pins = (d: Date) => [Math.round(hoursOf(d)) % 12, Math.round(d.getMinutes() / 5) % 12];
  const [hour, minute] = pins(now).map(pin);
  const threads = savedToday(items, now).map(({ r, at }) => {
    const [a, b] = pins(at);
    return { key: r.id, a: pin(a), b: pin(a === b ? b + 5 : b) };
  });
  return (
    <>
      <svg className="net" viewBox="-70 -70 140 140" role="img">
        <title>{L("Each thread is something you saved today", "Cada hilo es algo que guardaste hoy")}</title>
        {threads.map(({ key, a, b }) => (
          <path key={key} className="strand" d={`M${a}L${b}`} />
        ))}
        <Yarn curves={[minute, minute, [0, 0], [0, 0], [0, 0], hour, hour]} thick={4} />
        {Array.from({ length: 12 }, (_, i) => (
          <circle key={i} className="nail" cx={pin(i)[0]} cy={pin(i)[1]} r={3.6} />
        ))}
        <circle className="bead" cx={hour[0]} cy={hour[1]} r={5} />
      </svg>
      <div>
        <Numbers time={time} />
        <p className="standing">{standing}</p>
      </div>
    </>
  );
}

const KNOT = 15;
/** The day from midnight to midnight. A needle pulls the thread along, and what was saved today stays knotted in it. */
function Day({ now, items, time, standing, onOpen }: Face) {
  const { lang } = useLocale();
  const track = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const width = useWidth(track, 900);
  const room = useWidth(top, 720); // beside the buttons
  const at = (hours: number) => (hours / 24) * width;
  const here = at(hoursOf(now));
  const eye = Math.max(0, here - 34); // the needle reaches the present with its point
  // Knots keep their order and never touch. When they are too many to fit, the latest ones stay.
  const knots: { r: Reference; x: number }[] = [];
  let limit = eye - 8;
  for (const { r, at: when } of savedToday(items, now).reverse()) {
    const x = Math.min(at(hoursOf(when)), limit);
    if (x < 8) break;
    knots.unshift({ r, x });
    limit = x - KNOT;
  }
  let free = -Infinity;
  const hung = new Set(
    knots.filter(({ r, x }) => r.image && x >= free && ((free = x + 46), true)).map(({ r }) => r.id),
  );
  // The words go where there is more room beside the time, or above it.
  const half = time.half ? 118 : 80;
  const middle = Math.max(half - 24, Math.min(here, room - half));
  const [left, right] = [middle - half - 20, room - middle - half - 20];
  const side = Math.max(left, right) < 220 ? "above" : left > 390 || left > right ? "left" : "right";
  const rest = width - here;
  const wave = Math.min(1, rest / 420);
  return (
    <>
      <div className="day-top" ref={top} data-side={side} style={{ "--at": `${middle}px` } as CSSProperties}>
        <Numbers time={time} />
        <p className="standing" style={{ maxWidth: side === "above" ? undefined : side === "left" ? left : right }}>{standing}</p>
      </div>
      <div className="day" ref={track}>
        {[6, 12, 18].map((h) => (
          <span key={h} className="hour" style={{ left: at(h) }} hidden={knots.some(({ r, x }) => hung.has(r.id) && Math.abs(x - at(h)) < 42)}>
            {lang === "es" ? `${h}:00` : `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`}
          </span>
        ))}
        <i className="rope gold" style={{ width: eye + 3 }} />
        <svg width={width} height="60" viewBox={`0 0 ${width} 60`} aria-hidden="true">
          {rest > 8 && (
            <path
              className="ahead"
              d={
                rest < 90
                  ? `M${here - 26} 30Q${here + rest / 2} ${30 - rest / 8} ${width} 30`
                  : `M${here - 26} 30C${here + 20} 30 ${here + 26 * wave} 14 ${here + rest * 0.2} ${30 - 12 * wave}S${here + rest * 0.42} ${30 + 9 * wave} ${here + rest * 0.55} ${30 + 2 * wave}s${rest * 0.13} ${-22 * wave} ${rest * 0.1} ${8 * wave}s${-rest * 0.12} ${10 * wave} ${rest * 0.02} ${-4 * wave}S${here + rest * 0.9} 34 ${width} 30`
              }
            />
          )}
          <path className="needle" d={`M${eye} 30c5-4.4 12-3.6 18-2.6L${eye + 40} 30l-22 2.6c-6 1-13 1.8-18-2.6Z`} />
          <path className="slit" d={`M${eye + 4} 30h8`} />
        </svg>
        {knots.map(({ r, x }) => (
          <button key={r.id} type="button" className="kink" style={{ left: x }} title={r.title} aria-label={r.title} onClick={() => onOpen?.(r)}>
            <svg width="16" height="20" viewBox="-8 -10 16 20" aria-hidden="true">
              <rect className="wrap" x={-5} y={-8} width={6} height={16} rx={3} transform="rotate(-20)" />
              <rect className="wrap" x={-1} y={-8} width={6} height={16} rx={3} transform="rotate(20)" />
            </svg>
            {hung.has(r.id) && <Cover r={r} />}
          </button>
        ))}
      </div>
    </>
  );
}

function Cards({ time, standing }: Face) {
  return (
    <>
      <svg className="ties" width="620" height="96" viewBox="0 0 620 96" aria-hidden="true">
        <Yarn curves={[[98, 30], [122, 46], [158, 46], [188, 30]]} thick={5} tone="blue" />
        <g className="second">
          <Yarn curves={[[274, 36], [298, 56], [330, 62], [364, 56]]} thick={5} />
        </g>
      </svg>
      <h1 aria-label={say(time)}>
        <span className="note">{time.hour}</span>
        <span className="note">
          {time.minute}
          <Half time={time} />
        </span>
      </h1>
      <p className="standing note">{standing}</p>
      <svg className="pins" width="620" height="96" viewBox="0 0 620 96" aria-hidden="true">
        {[[98, 30], [188, 30]].map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r={4.5} />
        ))}
        <circle className="second" cx={274} cy={36} r={4.5} />
        <circle className="second" cx={364} cy={56} r={4.5} />
      </svg>
    </>
  );
}

/** Every design at once, each showing the present time. */
export function ClockChoices({ design, setDesign, light, ...props }: Omit<Props, "onOpen"> & { design: ClockStyle; setDesign: (c: ClockStyle) => void; light: CSSProperties }) {
  const names = useClockNames();
  return (
    <div className="clock-choices" style={light}>
      {clocks.map((c) => (
        <button key={c} type="button" data-choose={c} aria-pressed={design === c} onClick={() => setDesign(c)}>
          <span className="sample" aria-hidden="true" inert>
            <span className="page-heading">
              <Clock design={c} {...props} />
            </span>
          </span>
          {names[c]}
        </button>
      ))}
    </div>
  );
}

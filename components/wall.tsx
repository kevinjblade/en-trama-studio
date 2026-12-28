import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Reference } from "@/lib/types";
import { useShapes } from "./library";
import { Cover } from "./thumbs";
import { useLocale } from "./ui";

type Colour = [number, number, number];
/** Wall and shade at night, when the sun is low, and at noon. The second pair is for the dark theme. */
const tones: Record<"night" | "low" | "noon", Colour[]> = {
  night: [[226, 226, 226], [192, 197, 211], [46, 50, 59], [150, 156, 172]],
  low: [[243, 222, 182], [196, 184, 186], [64, 52, 40], [150, 146, 156]],
  noon: [[243, 236, 221], [212, 207, 206], [56, 51, 45], [160, 158, 160]],
};
const mix = (a: Colour, b: Colour, k: number) => a.map((v, i) => Math.round(v + (b[i] - v) * k)) as Colour;
const css = (c: Colour) => `rgb(${c.join(" ")})`;
const under = (wall: Colour, shade: Colour) => wall.map((v, i) => Math.round((v * shade[i]) / 255)) as Colour;

/** Where the light falls at an hour. On the equator the sun rises at six and sets at six all year. */
export function lightAt(now: Date) {
  const h = now.getHours() + now.getMinutes() / 60;
  const day = h >= 6 && h < 18;
  const way = ((h + 18) % 12) / 12; // 0 when the sun or the moon rises, 1 when it sets
  const angle = 164 - 148 * way;
  const height = Math.sin(way * Math.PI);
  // A quarter of an hour around six o'clock passes from night to day.
  const dusk = day ? Math.min(1, Math.min(h - 6, 18 - h) * 4) : 0;
  const colours = tones.night.map((c, i) => mix(c, mix(tones.low[i], tones.noon[i], Math.min(1, height * 1.25)), dusk));
  const long = 14 - 9 * height;
  const turn = (angle * Math.PI) / 180;
  return {
    angle,
    style: {
      "--wall-light": css(colours[0]),
      "--shade-light": css(colours[1]),
      "--wall-dark": css(colours[2]),
      "--shade-dark": css(colours[3]),
      "--lintel-light": css(under(colours[0], colours[1])),
      "--lintel-dark": css(under(colours[2], colours[3])),
      "--fall-x": `${(Math.cos(turn) * long).toFixed(1)}px`,
      "--fall-y": `${(Math.sin(turn) * long).toFixed(1)}px`,
    } as CSSProperties,
  };
}
const plain = lightAt(new Date(2000, 0, 1, 12));
/** The wall when the person turns the sunlight off: even light, no shade. */
export const noon = {
  ...plain,
  style: { ...plain.style, "--lintel-light": "var(--wall-light)", "--lintel-dark": "var(--wall-dark)" } as CSSProperties,
};
/** The current time, renewed as each minute begins. */
export function useMinute() {
  const [now, tick] = useState(() => new Date());
  useEffect(() => {
    const timer = setTimeout(() => tick(new Date()), 60_000 - (Date.now() % 60_000) + 20);
    return () => clearTimeout(timer);
  }, [now]);
  return now;
}

// The openings between the slats, from the middle of the largest one: where each starts and how tall it is.
const slats = [[-1240, 190], [-960, 150], [-700, 120], [-460, 170], [-190, 330], [230, 130], [450, 170], [760, 120], [980, 210], [1330, 150], [1580, 180]];
/** Sunlight through shutters. The largest opening stays on the newest item. */
export function Shutters({ angle }: { angle: number }) {
  const holes = slats.map(([y, h]) => `M-5000 ${y}V${y + h}H5000V${y}Z`).join("");
  return (
    <div className="shutters" aria-hidden="true">
      <svg>
        <svg x="25%" y="330" overflow="visible">
          <path transform={`rotate(${angle.toFixed(1)})`} fillRule="evenodd" d={`M-5000-5000H5000V5000H-5000Z${holes}`} />
        </svg>
      </svg>
    </div>
  );
}

const CAPTION = 62;
// How much of its column each print takes, and to which side it hangs.
const hang = [
  [[1, 0], [0.74, 1], [0.82, 0], [0.7, 1]],
  [[0.96, 0], [0.76, 0], [0.9, 1], [0.72, 0]],
  [[0.84, 1], [0.9, 0], [0.72, 1], [0.86, 0]],
];
/** The newest items as prints on the wall, the latest one large and in the sun. */
export function Wall({ items, onOpen, empty, children }: { items: Reference[]; onOpen: (r: Reference) => void; empty: ReactNode; children: ReactNode }) {
  const { t } = useLocale();
  const box = useRef<HTMLDivElement>(null);
  const shapeOf = useShapes(items);
  const [width, measure] = useState(1000);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => measure(e.contentRect.width));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const n = Math.min(items.length, width > 660 ? 3 : width > 400 ? 2 : 1);
  const wide = [1.62, 1, 1];
  const unit = width / wide.slice(0, n).reduce((a, b) => a + b, 0);
  const columns = Array.from({ length: n }, (_, i) => ({ height: i * 52, items: [] as Reference[] }));
  for (const r of items) {
    const to = columns.reduce((a, b) => (b.height < a.height ? b : a));
    const i = columns.indexOf(to);
    to.height += unit * wide[i] * hang[i][to.items.length % 4][0] * shapeOf(r) + CAPTION + 30;
    to.items.push(r);
  }
  return (
    <div className="hanging">
      <div className="prints" ref={box}>
        {!items.length && empty}
        {columns.map((c, i) => (
          <div key={i} style={{ flex: wide[i], paddingTop: i * 52 }}>
            {c.items.map((r, j) => {
              const [size, right] = hang[i][j % 4];
              return (
                <figure
                  key={r.id}
                  className={r === items[0] ? "newest" : undefined}
                  style={{ width: `${size * 100}%`, marginLeft: right ? "auto" : 0, "--shape": shapeOf(r) } as CSSProperties}
                >
                  <div className="photo">
                    <Cover r={r} onOpen={() => onOpen(r)} />
                  </div>
                  <figcaption>
                    <button data-clip={r.id} className="reference-title" onClick={() => onOpen(r)}>
                      {r.title}
                    </button>
                    <small>{t(r.source) || r.author || t(r.type)}</small>
                  </figcaption>
                </figure>
              );
            })}
          </div>
        ))}
      </div>
      <aside>{children}</aside>
    </div>
  );
}

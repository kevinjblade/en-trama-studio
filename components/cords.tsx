import { memo } from "react";

/** One end of a cord: where it is, and the way it leaves. */
export type End = { x: number; y: number; dx: number; dy: number };
export type Spot = [number, number];

/** Two ends that both start out in their own direction, joined by one smooth bend. */
function bend(a: End, b: End): [Spot, Spot, Spot, Spot] {
  const reach = (p: End, q: End) => {
    const ahead = (q.x - p.x) * p.dx + (q.y - p.y) * p.dy;
    return ahead > 0 ? Math.max(30, ahead / 2) : Math.min(190, 60 - ahead / 3);
  };
  const [m, n] = [reach(a, b), reach(b, a)];
  return [[a.x, a.y], [a.x + a.dx * m, a.y + a.dy * m], [b.x + b.dx * n, b.y + b.dy * n], [b.x, b.y]];
}
const along = ([a, b, c, d]: Spot[], t: number): Spot => {
  const s = 1 - t;
  const mix = (i: 0 | 1) => s * s * s * a[i] + 3 * s * s * t * b[i] + 3 * s * t * t * c[i] + t * t * t * d[i];
  return [mix(0), mix(1)];
};
export const middle = (a: End, b: End) => along(bend(a, b), 0.5);

const sample = (points: Spot[], steps = 48) => Array.from({ length: steps + 1 }, (_, i) => along(points, i / steps));

/** Short slanted strokes across a line, evenly spaced, which read as the twist of a cord. */
function twist(line: Spot[], half: number) {
  const gap = half * 1.7;
  let marks = "";
  let last = line[0];
  let left = gap / 2;
  for (const next of line.slice(1)) {
    const [vx, vy] = [next[0] - last[0], next[1] - last[1]];
    const long = Math.hypot(vx, vy);
    if (!long) continue;
    const [ux, uy] = [vx / long, vy / long];
    for (; left <= long; left += gap) {
      const [x, y] = [last[0] + ux * left, last[1] + uy * left];
      const [ax, ay] = [ux * half * 0.75 - uy * half * 0.85, uy * half * 0.75 + ux * half * 0.85];
      marks += `M${(x - ax).toFixed(1)} ${(y - ay).toFixed(1)}L${(x + ax).toFixed(1)} ${(y + ay).toFixed(1)}`;
    }
    left -= long;
    last = next;
  }
  return marks;
}

/** A run of curves: where it starts, then two handles and an end for each curve. */
export type Curves = Spot[];
/** A piece of soft yarn laid along any run of curves. */
export const Yarn = memo(function Yarn({ curves, thick, tone = "" }: { curves: Curves; thick: number; tone?: string }) {
  const line: Spot[] = [curves[0]];
  for (let i = 0; i + 3 < curves.length; i += 3) line.push(...sample(curves.slice(i, i + 4), 24).slice(1));
  const n = (p: Spot) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
  const d = `M${n(line[0])}L${line.slice(1).map(n).join(" ")}`;
  return (
    <g className={"yarn " + tone}>
      <path className="shade" d={d} strokeWidth={thick} />
      <path className="edge" d={d} strokeWidth={thick} />
      <path d={d} strokeWidth={thick * 0.76} />
      <path className="shine" d={d} strokeWidth={thick * 0.26} transform={`translate(${-thick * 0.13} ${-thick * 0.17})`} />
      <path className="twist" d={twist(line, thick / 2)} strokeWidth={thick / 6} />
    </g>
  );
});

/** A twisted cord. From far away it is drawn plain. */
export const Cord = memo(
  function Cord({ a, b, tone, thick = 7, plain }: { a: End; b: End; tone: string; thick?: number; plain?: boolean }) {
    const p = bend(a, b);
    const d = `M${p[0]}C${p[1]} ${p[2]} ${p[3]}`;
    return (
      <g className={"cord " + tone}>
        {!plain && <path className="shade" d={d} strokeWidth={thick} />}
        <path d={d} strokeWidth={thick} />
        {!plain && <path className="twist" d={twist(sample(p), thick / 2)} strokeWidth={thick / 5} />}
      </g>
    );
  },
  (was, is) =>
    was.tone === is.tone &&
    was.thick === is.thick &&
    was.plain === is.plain &&
    (["x", "y", "dx", "dy"] as const).every((k) => was.a[k] === is.a[k] && was.b[k] === is.b[k]),
);

/** The hitch that ties a cord to another cord, or to a card. */
export const Hitch = ({ x, y, tone }: { x: number; y: number; tone: string }) => (
  <g className={"hitch " + tone} transform={`translate(${x} ${y})`}>
    <rect x={-9.5} y={-8} width={10} height={17} rx={5} transform="rotate(-17)" />
    <rect x={-0.5} y={-8} width={10} height={17} rx={5} transform="rotate(17)" />
    <path d="M-6-3l5 4M-5 2l4 3M6-3l-5 4M5 2l-4 3" />
    <rect x={-8} y={3.5} width={16} height={7} rx={3.5} />
    <path d="M-3.5 9l3-4M1.5 9l3-4" />
  </g>
);

/** Where every cord that leads to a conclusion ends. It takes the colours of what was tied into it. */
export function Knot({ tones }: { tones: string[] }) {
  const strands = [
    [-14, 10, 38],
    [14, 10, -38],
    [-9, -2, -52],
    [9, -2, 52],
    [0, 4, 90],
    [0, -10, 90],
  ];
  return (
    <svg className="knot" viewBox="-30 -30 60 60" aria-hidden="true">
      {strands.map(([x, y, turn], i) => (
        <g key={i} className={"hitch " + (tones[i % tones.length] || "main")} transform={`translate(${x} ${y}) rotate(${turn})`}>
          <rect x={-6} y={-14} width={12} height={28} rx={6} />
          <path d="M-4-6l8-4M-5 0l10-5M-5 6l10-5M-3 11l7-4" />
        </g>
      ))}
    </svg>
  );
}

import { inside, referenceOf } from "./board";
import { shorten } from "./capture";
import { filmOf, watchable, type Film } from "./film";
import { sizeOf } from "./pictures";
import type { AppData, BoardNode, CanvasRecord, Piece, Reference } from "./types";

/** The sheet a piece is laid out on. What is seen on it is what the saved board shows. */
export const formats = { wide: { w: 1600, h: 1000 }, square: { w: 1200, h: 1200 }, tall: { w: 1000, h: 1400 } };
export const looks = ["cloth", "wall", "page", "darkroom"] as const;
export const blankPiece: Piece = { look: "cloth", format: "wide", medium: "", intent: "", palette: [] };
export const COLOURS = 8;

export type Shape = "picture" | "film" | "sound" | "words" | "slip";
/** Every item keeps its proportions, so making it larger also makes its words larger. */
const BASE = { picture: 360, film: 360, sound: 420, words: 300, slip: 260 };
const LARGEST = { picture: Infinity, film: 720, sound: 460, words: 400, slip: 320 };
const LEAST = 90;
const EDGE = 48;
const GAP = 34;

export type Item = {
  key: string;
  node: BoardNode;
  shape: Shape;
  reference?: Reference;
  text: string;
  /** Set when the item can be watched. `file:` stands for a video file of the person's own. */
  film?: Film;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Letter size in the sheet's own units. */
  em: number;
};

export const isPiece = (b: CanvasRecord): b is CanvasRecord & { piece: Piece } => !!b.piece;

function watchOf(r?: Reference): Film | null {
  if (!r || r.type === "passage" || r.type === "image") return null;
  if (r.type === "video" && watchable(r.file)) return { src: "file:", link: "", site: "Video", wide: true };
  return filmOf(r.url);
}
function shapeOf(r?: Reference): Shape {
  if (!r) return "slip";
  if (r.type === "audio" && r.file) return "sound";
  if (r.image) return "picture";
  if (watchOf(r)) return "film";
  return r.type === "passage" ? "words" : "slip";
}
export function wordsOf(n: BoardNode, r?: Reference) {
  if (r?.type === "passage") return shorten(r.notes || r.title, 360);
  return r ? shorten(r.title, 140) : shorten([n.title, n.body].filter(Boolean).join(". "), 360);
}

let pen: CanvasRenderingContext2D | null = null;
function lines(text: string, em: number, width: number) {
  if (typeof document === "undefined") return 1;
  pen ||= document.createElement("canvas").getContext("2d")!;
  pen.font = `${em}px "Schibsted Grotesk Variable", sans-serif`;
  let [count, line] = [1, ""];
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && pen.measureText(next).width > width) {
      count++;
      line = word;
    } else line = next;
  }
  return count;
}
/** Height for each unit of width. */
function ratioOf(shape: Shape, r: Reference | undefined, text: string) {
  if (shape === "picture") {
    const size = sizeOf(r!.image!);
    return size ? size[1] / size[0] : 0.72;
  }
  if (shape === "film") return 0.5625;
  if (shape === "sound") return 0.31;
  const [width, em] = [BASE[shape], emOf(shape, BASE[shape])];
  return ((lines(text, em, width - em * 2.4) + (r && shape === "slip" ? 1 : 0)) * em * 1.35 + em * 1.9) / width;
}
const emOf = (shape: Shape, w: number) => w / { picture: 18, film: 18, sound: 22, words: 13, slip: 13 }[shape];

const measured = (data: AppData, n: BoardNode) => {
  const reference = referenceOf(data, n);
  const shape = shapeOf(reference);
  const text = wordsOf(n, reference);
  return { reference, shape, text, ratio: ratioOf(shape, reference, text) };
};
export function itemsOf(data: AppData, board: CanvasRecord): Item[] {
  return inside(data, board.id).map((node) => {
    const { reference, shape, text, ratio } = measured(data, node);
    const w = node.w || BASE[shape];
    return { key: node.id, node, shape, reference, film: watchOf(reference) || undefined, text, x: node.x, y: node.y, w, h: w * ratio, em: emOf(shape, w) };
  });
}

const placed = (i: { x: number; y: number }) => !!(i.x || i.y);
const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, Math.max(low, high)));
/** Keeps an item on the sheet, whatever its size. */
export function confine(piece: Piece, i: { x: number; y: number; w: number; h: number }) {
  const sheet = formats[piece.format];
  const k = Math.min(1, (sheet.w - 2) / i.w, (sheet.h - 2) / i.h);
  const w = Math.max(Math.min(LEAST, i.w * k), i.w * k);
  const h = (i.h / i.w) * w;
  return { x: Math.round(between(1, i.x, sheet.w - w - 1)), y: Math.round(between(1, i.y, sheet.h - h - 1)), w: Math.round(w) };
}
export const smallest = LEAST;

/** Gives a place to items that have none, such as ones the browser just sent. */
export function settlePiece(data: AppData, id: string): AppData {
  const board = data.canvases?.find((b) => b.id === id);
  if (!board?.piece) return data;
  const { piece } = board;
  const sheet = formats[piece.format];
  const all = itemsOf(data, board);
  const spots = new Map<string, { x: number; y: number; w: number }>();
  const taken = all.filter(placed).map((i) => ({ ...i, ...confine(piece, i) }));
  for (const t of taken) if (t.x !== t.node.x || t.y !== t.node.y || t.w !== t.node.w) spots.set(t.key, { x: t.x, y: t.y, w: t.w });
  for (const i of all) {
    if (placed(i)) continue;
    let spot: { x: number; y: number; w: number; h: number } | undefined;
    for (let k = 1; k > 0.4 && !spot; k *= 0.82) {
      const [w, h] = [i.w * k, i.h * k];
      search: for (let y = EDGE; y + h <= sheet.h - EDGE; y += 30)
        for (let x = EDGE; x + w <= sheet.w - EDGE; x += 30)
          if (!taken.some((t) => x < t.x + t.w + 20 && t.x < x + w + 20 && y < t.y + t.h + 20 && t.y < y + h + 20)) {
            spot = { x, y, w, h };
            break search;
          }
    }
    // A full sheet: lay it on top, a little lower each time.
    const step = (spots.size % 8) * 36;
    spot ||= { x: sheet.w / 3 + step, y: sheet.h / 3 + step, w: i.w * 0.7, h: i.h * 0.7 };
    const { x, y, w } = confine(piece, spot);
    spots.set(i.key, { x, y, w });
    taken.push({ ...i, x, y, w, h: (i.h / i.w) * w });
  }
  if (!spots.size) return data;
  return { ...data, nodes: data.nodes.map((n) => (spots.has(n.id) ? { ...n, ...spots.get(n.id)! } : n)) };
}

export const tiesOf = (data: AppData, id: string) => data.edges.filter((e) => e.canvasId === id);
/** The sounds tied to an item. Touching it plays them. */
export function soundsOf(items: Item[], ties: { from: string; to: string }[], key: string) {
  const near = ties.filter((e) => e.from === key || e.to === key).map((e) => (e.from === key ? e.to : e.from));
  return items.filter((i) => i.shape === "sound" && near.includes(i.key)).map((i) => i.key);
}

/** Lays the sheet out in columns: one large picture, the rest around it, and sounds under what they are tied to. */
export function arrangePiece(data: AppData, id: string): AppData {
  const board = data.canvases?.find((b) => b.id === id);
  if (!board?.piece) return data;
  const sheet = formats[board.piece.format];
  const items = itemsOf(data, board);
  if (!items.length) return data;
  const ties = tiesOf(data, id);
  const used = new Set<string>();
  const stacks = items
    .filter((i) => i.shape !== "sound")
    .map((i) => {
      const under = soundsOf(items, ties, i.key).filter((k) => !used.has(k));
      under.forEach((k) => used.add(k));
      return [i, ...under.map((k) => items.find((x) => x.key === k)!)];
    });
  for (const i of items) if (i.shape === "sound" && !used.has(i.key)) stacks.push([i]);
  const lead = stacks.find(([i]) => i.shape === "picture") || stacks.find(([i]) => i.shape === "film");
  const rest = stacks.filter((s) => s !== lead);

  // Every number of columns is tried, and the one that leaves the least bare sheet wins.
  let best = { filled: 0, spots: new Map<string, Box>(), tall: 1 };
  const room = { w: sheet.w - EDGE * 2, h: sheet.h - EDGE * 2 };
  for (let n = 1; n <= 12; n++) {
    const spots = new Map<string, Box>();
    const col = (room.w - GAP * (n - 1)) / n;
    const bottom = Array<number>(n).fill(0);
    const put = (stack: Item[], at: number, span: number) => {
      const wide = col * span + GAP * (span - 1);
      let y = Math.max(...bottom.slice(at, at + span));
      for (const i of stack) {
        const w = Math.min(wide, LARGEST[i.shape]);
        const h = (i.h / i.w) * w;
        spots.set(i.key, { x: at * (col + GAP), y, w, h });
        y += h + GAP;
      }
      for (let c = at; c < at + span; c++) bottom[c] = y;
    };
    if (lead) put(lead, n > 3 ? 1 : 0, n > 2 ? 2 : 1);
    const tallness = (s: Item[]) => s.reduce((sum, i) => sum + (i.h / i.w) * Math.min(col, LARGEST[i.shape]) + GAP, 0);
    for (const s of [...rest].sort((a, b) => tallness(b) - tallness(a))) put(s, bottom.indexOf(Math.min(...bottom)), 1);
    const tall = Math.max(...bottom) - GAP;
    const scale = Math.min(1, room.h / tall) ** 2;
    const filled = Array.from(spots.values()).reduce((sum, s) => sum + s.w * s.h, 0) * scale;
    if (filled > best.filled) best = { filled, spots, tall };
  }
  const { spots, tall } = best;
  const k = Math.min(1, room.h / tall);
  const [wide, high] = [Math.max(...Array.from(spots.values(), (s) => s.x + s.w)) * k, tall * k];
  const [left, top] = [(sheet.w - wide) / 2, (sheet.h - high) / 2];
  return {
    ...data,
    nodes: data.nodes.map((n) => {
      const s = spots.get(n.id);
      return s ? { ...n, x: Math.round(left + s.x * k), y: Math.round(top + s.y * k), w: Math.floor(s.w * k) } : n;
    }),
  };
}

type Box = { x: number; y: number; w: number; h: number };
/** A sound is tied at its round button, or at the far end of its cord, so its name stays readable. */
function hold(i: Item, other: Item): Box {
  if (i.shape !== "sound") return i;
  const disc = 2.9 * i.em;
  if (other.x > i.x + i.w) return { x: i.x + i.w, y: i.y + 1.35 * i.em + (i.h - 1.35 * i.em) * 0.07, w: 0, h: 0 };
  return { x: i.x, y: i.y + (i.h - disc) / 2, w: disc, h: disc };
}
/** The two ends of a cord: straight down or across where the items face each other, otherwise between their middles. */
export function cordBetween(one: Item, other: Item): [Spot, Spot] {
  const [a, b] = [hold(one, other), hold(other, one)];
  const [left, right] = [Math.max(a.x, b.x), Math.min(a.x + a.w, b.x + b.w)];
  const [top, bottom] = [Math.max(a.y, b.y), Math.min(a.y + a.h, b.y + b.h)];
  if (left <= right && top > bottom) {
    const x = (left + right) / 2;
    return a.y < b.y ? [{ x, y: a.y + a.h }, { x, y: b.y }] : [{ x, y: a.y }, { x, y: b.y + b.h }];
  }
  if (top <= bottom && left > right) {
    const y = (top + bottom) / 2;
    return a.x < b.x ? [{ x: a.x + a.w, y }, { x: b.x, y }] : [{ x: a.x, y }, { x: b.x + b.w, y }];
  }
  const toward = (p: Box, q: Box) => {
    const [cx, cy] = [p.x + p.w / 2, p.y + p.h / 2];
    const [dx, dy] = [q.x + q.w / 2 - cx, q.y + q.h / 2 - cy];
    const k = Math.min(1, p.w / 2 / Math.max(1, Math.abs(dx)), p.h / 2 / Math.max(1, Math.abs(dy)));
    return { x: cx + dx * k, y: cy + dy * k };
  };
  return [toward(a, b), toward(b, a)];
}
type Spot = { x: number; y: number };

/** Sources worth naming: whoever made it, or where it was found. */
export const credited = (items: Item[]) =>
  Array.from(new Set(items.map((i) => i.reference))).filter((r): r is Reference => !!r && !!(r.author || r.source || /^https?:/i.test(r.url)));

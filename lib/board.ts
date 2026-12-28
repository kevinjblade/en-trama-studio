import type { AppData, BoardNode, CanvasRecord, Reference, Stance } from "./types";

export const CARD = 240; // card width
const PAD = 22;
export const CORD = 72; // distance from a frame's top to the cord its items hang from
const HEAD = CORD + 52;

export type Point = {
  key: string;
  owner: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  node?: BoardNode;
  frame?: CanvasRecord;
};
type Spot = { x: number; y: number };

export function referenceOf(data: AppData, n: BoardNode): Reference | undefined {
  if (n.kind !== "reference") return undefined;
  if (n.referenceId) return data.references.find((r) => r.id === n.referenceId);
  const matches = data.references.filter((r) => r.title === n.title && r.notes === n.body);
  return matches.length === 1 ? matches[0] : undefined;
}
/** Links get a thumbnail, so their card keeps room for it from the start. */
export const pictured = (r?: Reference) => !!r && !!(r.image || r.file || (/^https?:/i.test(r.url) && !r.noImage));
const heightOf = (data: AppData, n: BoardNode) =>
  n.kind === "conclusion" ? 148 : pictured(referenceOf(data, n)) ? 214 : 118;
const unplaced = (n: Spot) => !n.x && !n.y;

/** Finds free places for items that have none yet, such as ones the browser just sent. */
function settle(data: AppData, nodes: BoardNode[]): Map<string, Spot> {
  const spots = new Map<string, Spot>();
  const taken: (Spot & { h: number })[] = [];
  for (const n of nodes)
    if (!unplaced(n)) {
      spots.set(n.id, { x: n.x, y: n.y });
      taken.push({ x: n.x, y: n.y, h: heightOf(data, n) });
    }
  for (const n of nodes) {
    if (!unplaced(n)) continue;
    const h = heightOf(data, n);
    search: for (let y = 30; ; y += 30)
      for (let x = 30; x < 1000; x += 290)
        if (!taken.some((t) => x < t.x + CARD + 24 && t.x < x + CARD + 24 && y < t.y + t.h + 50 && t.y < y + h + 50)) {
          spots.set(n.id, { x, y });
          taken.push({ x, y, h });
          break search;
        }
  }
  return spots;
}

export const inside = (data: AppData, id: string) => data.nodes.filter((n) => n.canvasId === id);
/** The references on a canvas and on the canvases joined into it. */
export const referencesOn = (data: AppData, b: CanvasRecord) =>
  Array.from(
    new Set([b.id, ...(b.sources || [])].flatMap((id) => inside(data, id)).map((n) => referenceOf(data, n))),
  ).filter((r): r is Reference => !!r);

/** Where everything on a canvas is: its own items, and a frame for each canvas joined into it. */
export function plan(data: AppData, board: CanvasRecord): Point[] {
  const own = inside(data, board.id);
  const spots = settle(data, own);
  const cards: Point[] = own.map((n) => ({
    key: n.id,
    owner: board.id,
    label: referenceOf(data, n)?.title || n.title,
    ...spots.get(n.id)!,
    w: CARD,
    h: heightOf(data, n),
    node: n,
  }));
  const frames: Point[] = [];
  const held: Point[] = [];
  const joined = (board.sources || [])
    .map((s) => data.canvases?.find((b) => b.id === s))
    .filter((b): b is CanvasRecord => !!b);
  const sized = joined.map((b) => {
    const nodes = inside(data, b.id);
    const at = settle(data, nodes);
    const left = Math.min(...nodes.map((n) => at.get(n.id)!.x));
    const top = Math.min(...nodes.map((n) => at.get(n.id)!.y));
    const right = Math.max(...nodes.map((n) => at.get(n.id)!.x + CARD));
    const bottom = Math.max(...nodes.map((n) => at.get(n.id)!.y + heightOf(data, n)));
    return {
      b,
      nodes,
      at,
      left,
      top,
      w: (nodes.length ? right - left : CARD) + PAD * 2,
      h: HEAD + (nodes.length ? bottom - top : 40) + PAD,
    };
  });
  // New frames go to the right of what is there, or below it once the row is wide.
  const placed = [
    ...cards,
    ...sized.flatMap((s) => (board.layout?.[s.b.id] ? [{ ...board.layout[s.b.id], w: s.w, h: s.h }] : [])),
  ];
  const beside = (w: number): Spot => {
    if (!placed.length) return { x: 30, y: 30 };
    const right = Math.max(...placed.map((p) => p.x + p.w));
    const left = Math.min(...placed.map((p) => p.x));
    return right + 130 + w - left <= 2400
      ? { x: right + 130, y: Math.min(...placed.map((p) => p.y)) }
      : { x: left, y: Math.max(...placed.map((p) => p.y + p.h)) + 90 };
  };
  for (const s of sized) {
    const spot = board.layout?.[s.b.id] || beside(s.w);
    if (!board.layout?.[s.b.id]) placed.push({ ...spot, w: s.w, h: s.h });
    frames.push({ key: s.b.id, owner: s.b.id, label: s.b.name, ...spot, w: s.w, h: s.h, frame: s.b });
    for (const n of s.nodes)
      held.push({
        key: n.id,
        owner: s.b.id,
        label: referenceOf(data, n)?.title || n.title,
        x: spot.x + PAD + s.at.get(n.id)!.x - s.left,
        y: spot.y + HEAD + s.at.get(n.id)!.y - s.top,
        w: CARD,
        h: heightOf(data, n),
        node: n,
      });
  }
  return [...frames, ...held, ...cards];
}

/** Writes down places that `plan` had to make up, so later additions do not move them. */
export function pinDown(data: AppData, boardId: string): AppData {
  const board = data.canvases?.find((b) => b.id === boardId);
  if (!board) return data;
  const scope = [boardId, ...(board.sources || [])];
  const loose = data.nodes.some((n) => scope.includes(n.canvasId || "") && unplaced(n));
  const homeless = board.sources?.some((s) => !board.layout?.[s] && data.canvases?.some((b) => b.id === s));
  if (!loose && !homeless) return data;
  const points = plan(data, board);
  const spots = new Map<string, Spot>();
  for (const s of scope) for (const [k, v] of settle(data, inside(data, s))) spots.set(k, v);
  return {
    ...data,
    nodes: data.nodes.map((n) => (unplaced(n) && spots.has(n.id) ? { ...n, ...spots.get(n.id)! } : n)),
    canvases: data.canvases?.map((b) =>
      b.id === boardId && b.sources
        ? {
            ...b,
            layout: Object.fromEntries(points.filter((p) => p.frame).map((p) => [p.key, { x: p.x, y: p.y }])),
          }
        : b,
    ),
  };
}

export function move(data: AppData, boardId: string, key: string, dx: number, dy: number): AppData {
  const board = data.canvases?.find((b) => b.id === boardId);
  if (!board || (!dx && !dy)) return data;
  const before = plan(data, board);
  const point = before.find((p) => p.key === key);
  if (!point) return data;
  if (point.frame)
    return {
      ...data,
      canvases: data.canvases?.map((b) =>
        b.id === boardId ? { ...b, layout: { ...b.layout, [key]: { x: point.x + dx, y: point.y + dy } } } : b,
      ),
    };
  const next = {
    ...data,
    nodes: data.nodes.map((n) => (n.id === key ? { ...n, x: n.x + dx || 1, y: n.y + dy || 1 } : n)),
  };
  if (point.owner === boardId) return next;
  // A frame follows its leftmost and topmost items. Shift it so that only the dragged item appears to move.
  const after = plan(next, board).find((p) => p.key === key)!;
  const spot = board.layout?.[point.owner] || { x: 0, y: 0 };
  return {
    ...next,
    canvases: data.canvases?.map((b) =>
      b.id === boardId
        ? {
            ...b,
            layout: {
              ...b.layout,
              [point.owner]: { x: spot.x + point.x + dx - after.x, y: spot.y + point.y + dy - after.y },
            },
          }
        : b,
    ),
  };
}

/** Links that lead into a conclusion, in the order they were made. Their position is the citation number. */
export const evidenceFor = (data: AppData, conclusionId: string) =>
  data.edges.filter((e) => e.to === conclusionId);

/** Removes links. Citations such as [2] in a conclusion are renumbered to match. */
export function dropEdges(data: AppData, gone: (e: AppData["edges"][number]) => boolean): AppData {
  const nodes = data.nodes.map((n) => {
    if (n.kind !== "conclusion") return n;
    const list = evidenceFor(data, n.id);
    if (!list.some(gone)) return n;
    let left = 0;
    const renumber = list.map((e) => (gone(e) ? 0 : ++left));
    return {
      ...n,
      body: (n.body || "").replace(/ ?\[(\d+)\]/g, (all, d) => {
        const to = renumber[+d - 1];
        return to === undefined ? all : to ? all.replace(d, String(to)) : "";
      }),
    };
  });
  return { ...data, nodes, edges: data.edges.filter((e) => !gone(e)) };
}
export function dropNodes(data: AppData, gone: (n: BoardNode) => boolean): AppData {
  const ids = new Set(data.nodes.filter(gone).map((n) => n.id));
  if (!ids.size) return data;
  const next = dropEdges(data, (e) => ids.has(e.from) || ids.has(e.to));
  return { ...next, nodes: next.nodes.filter((n) => !ids.has(n.id)) };
}

/** Removes a canvas with its own notes, conclusions and links. Library references stay. */
export function dropBoard(data: AppData, key: string): AppData {
  const next = dropNodes(
    dropEdges(data, (e) => e.canvasId === key),
    (n) => n.canvasId === key,
  );
  return { ...next, canvases: next.canvases?.filter((b) => b.id !== key) };
}
/** Puts a removed canvas back where it was, with everything that left with it. */
export function returnBoard(data: AppData, before: AppData, key: string): AppData {
  const after = dropBoard(before, key);
  const lost = <T extends { id: string }>(was: T[], left: T[], now: T[]) => {
    const here = new Set([...left, ...now].map((x) => x.id));
    return was.filter((x) => !here.has(x.id));
  };
  const at = before.canvases!.findIndex((b) => b.id === key);
  return {
    ...data,
    canvases: (data.canvases || []).toSpliced(at, 0, before.canvases![at]),
    nodes: [...data.nodes, ...lost(before.nodes, after.nodes, data.nodes)],
    edges: [...data.edges, ...lost(before.edges, after.edges, data.edges)],
  };
}

export const stances: Stance[] = ["supports", "challenges", "context"];

// Narrowing a full canvas
export type Span = "" | "year" | "month" | "week" | "today";
export type Group = "image" | "video" | "document" | "article" | "website" | "passage" | "audio" | "idea" | "conclusion";
export const groups: Group[] = ["image", "video", "document", "article", "website", "passage", "audio", "idea", "conclusion"];

export function groupOf(data: AppData, n: BoardNode): Group {
  if (n.kind === "conclusion") return "conclusion";
  const type = referenceOf(data, n)?.type;
  if (!type) return "idea";
  return type === "pdf" || type === "publication" || type === "other" ? "document" : type;
}
/** The first moment of the current day, week (from Monday), month or year. */
export function since(span: Span, now = new Date()): number {
  if (!span) return -Infinity;
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
  if (span === "year") return +new Date(y, 0, 1);
  if (span === "month") return +new Date(y, m, 1);
  return +new Date(y, m, span === "week" ? d - ((now.getDay() + 6) % 7) : d);
}
/** When a reference was saved, or an idea written. Older ideas have no date and only show under all the time. */
export function within(data: AppData, n: BoardNode, from: number): boolean {
  return from === -Infinity || Date.parse(referenceOf(data, n)?.createdAt || n.createdAt || "") >= from;
}

/** Keeps the items that pass, where they are. A frame shrinks to the ones left inside it. */
export function sift(points: Point[], keep: (n: BoardNode) => boolean): Point[] {
  const left = points.filter((p) => p.node && keep(p.node));
  const frames = points.flatMap((f) => {
    const held = left.filter((p) => f.frame && p.owner === f.key);
    if (!held.length) return [];
    const x = Math.min(...held.map((p) => p.x)) - PAD;
    const y = Math.min(...held.map((p) => p.y)) - HEAD;
    return [
      {
        ...f,
        x,
        y,
        w: Math.max(...held.map((p) => p.x + p.w)) + PAD - x,
        h: Math.max(...held.map((p) => p.y + p.h)) + PAD - y,
      },
    ];
  });
  return [...frames, ...left];
}

/** Shows some joined canvases as one small sheet each. */
export function fold(points: Point[], folded: string[] = []): Point[] {
  return points
    .filter((p) => !p.node || !folded.includes(p.owner))
    .map((p) => (p.frame && folded.includes(p.key) ? { ...p, w: FOLDED.w, h: FOLDED.h } : p));
}
const FOLDED = { w: 284, h: 232 };

/** Lays a canvas out again: linked items from top to bottom, loose ones beside them with one cord for each type. */
export function arrange(data: AppData, boardId: string): AppData {
  const board = data.canvases?.find((b) => b.id === boardId);
  if (!board) return data;
  const all = plan(data, board);
  const things = fold(all, board.folded).filter((p) => p.owner === boardId || p.frame);
  const keys = new Set(things.map((p) => p.key));
  const outer = new Map(all.map((p) => [p.key, keys.has(p.key) ? p.key : p.owner]));
  const links = data.edges
    .map((e) => [outer.get(e.from), outer.get(e.to)])
    .filter(([a, b]) => a && b && a !== b) as [string, string][];
  const linked = new Set(links.flat());

  // Each item goes one row below the lowest item that leads to it. Loops are cut where they close.
  const depth = new Map<string, number>();
  const visit = (key: string, path: string[]): number => {
    const known = depth.get(key);
    if (known !== undefined) return known;
    const before = links.filter(([a, b]) => b === key && !path.includes(a)).map(([a]) => visit(a, [...path, key]) + 1);
    const row = Math.max(0, ...before);
    depth.set(key, row);
    return row;
  };
  const rows: Point[][] = [];
  for (const p of things) if (linked.has(p.key)) (rows[visit(p.key, [])] ||= []).push(p);

  const [GAP, DROP, WIDE] = [40, 96, 6 * (CARD + 40)];
  const spots = new Map<string, Spot & { w: number }>();
  let [y, right] = [40, 0];
  for (const row of rows.filter(Boolean)) {
    // Stay under what leads here, so that cords cross less.
    const pull = (p: Point) => {
      const above = links.filter(([a, b]) => b === p.key && spots.has(a)).map(([a]) => spots.get(a)!);
      return above.length ? above.reduce((sum, s) => sum + s.x + s.w / 2, 0) / above.length : p.x + p.w / 2;
    };
    const order = row.map((p) => ({ p, want: pull(p) })).sort((a, b) => a.want - b.want);
    while (order.length) {
      let [n, wide] = [0, 0];
      while (n < order.length && (!n || wide + order[n].p.w <= WIDE)) wide += order[n++].p.w + GAP;
      const line = order.splice(0, n);
      const centre = line.reduce((sum, o) => sum + o.want, 0) / n;
      let x = Math.max(40, y === 40 ? 40 : centre - (wide - GAP) / 2);
      for (const { p } of line) {
        spots.set(p.key, { x, y, w: p.w });
        x += p.w + GAP;
      }
      right = Math.max(right, x);
      y += Math.max(...line.map((o) => o.p.h)) + DROP;
    }
  }

  // Loose items hang in columns, and a new type starts a new column.
  const rank = (p: Point) => (p.frame ? -1 : groups.indexOf(groupOf(data, p.node!)));
  const loose = things.filter((p) => !linked.has(p.key)).sort((a, b) => rank(a) - rank(b));
  const deep = Math.max(y - DROP, 900, Math.sqrt(loose.reduce((sum, p) => sum + p.w * (p.h + 50), 0) / 1.6));
  let [x, top, wide, type] = [right ? right + 60 : 40, 40, 0, NaN];
  for (const p of loose) {
    if (top > 40 && (rank(p) !== type || top + p.h > deep)) [x, top, wide] = [x + wide + GAP, 40, 0];
    type = rank(p);
    spots.set(p.key, { x, y: top, w: p.w });
    top += p.h + 50;
    wide = Math.max(wide, p.w);
  }
  const at = (key: string) => ({ x: Math.round(spots.get(key)!.x), y: Math.round(spots.get(key)!.y) });
  return {
    ...data,
    nodes: data.nodes.map((n) => (n.canvasId === boardId && spots.has(n.id) ? { ...n, ...at(n.id) } : n)),
    canvases: data.canvases?.map((b) =>
      b.id === boardId && b.sources
        ? { ...b, layout: { ...b.layout, ...Object.fromEntries(b.sources.filter((s) => spots.has(s)).map((s) => [s, at(s)])) } }
        : b,
    ),
  };
}

/** A cord's colour says what hangs from it. Links into a conclusion are coloured by their role instead. */
export function toneOf(data: AppData, p: Point): string {
  if (p.frame) return "main";
  const group = groupOf(data, p.node!);
  if (group === "conclusion") return "ink";
  if (group === "idea") return "idea";
  return group === "image" || group === "video" || group === "audio" ? "media" : "reading";
}

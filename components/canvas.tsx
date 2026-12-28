"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import { ChevronsDownUp, ChevronsUpDown, Maximize, Minus, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import type { AppData, BoardEdge, BoardNode, CanvasRecord, Reference, Stance } from "@/lib/types";
import { ask } from "@/lib/ask";
import {
  arrange,
  CARD,
  CORD,
  dropBoard,
  dropEdges,
  dropNodes,
  evidenceFor,
  fold,
  groupOf,
  groups,
  inside,
  move,
  pictured,
  pinDown,
  plan,
  referenceOf,
  referencesOn,
  returnBoard,
  sift,
  since,
  stances,
  toneOf,
  within,
  type Group,
  type Point,
  type Span,
} from "@/lib/board";
import { repeats } from "@/lib/capture";
import { findCanvases } from "@/lib/find";
import { Cover, Mosaic } from "./thumbs";
import { Conclusion } from "./conclusion";
import { Cord, Hitch, Knot, middle, type End } from "./cords";
import { SpanSelect } from "./span";
import { id, Modal, Picks, useLocale } from "./ui";

type Change = (fn: (d: AppData) => AppData) => void;
/** Lets the window place dropped or pasted items on the open canvas. */
export type DropPoint = (at?: { x: number; y: number }) => { canvasId: string; x: number; y: number } | null;
type Props = {
  /** The open canvas, or "" for the list. */
  selected: string;
  select: (key: string) => void;
  /** What going back closes first: a conclusion, or a search. */
  first?: RefObject<(() => boolean) | null>;
  data: AppData;
  setData: Change;
  open: (r: Reference) => void;
  notify: (msg: string, undo?: () => void) => void;
  dropPoint?: RefObject<DropPoint | null>;
};

export const isJoined = (b: CanvasRecord) => !!b.sources && !b.projectId;

export function useStance() {
  const { L } = useLocale();
  return (s: Stance) =>
    s === "supports" ? L("supports", "apoya") : s === "challenges" ? L("challenges", "cuestiona") : L("gives context", "da contexto");
}

export function Canvas(props: Props) {
  const { data, setData, selected, select, notify } = props;
  const [trail, setTrail] = useState<string[]>([]);
  const [concluding, conclude] = useState("");
  const [dialog, setDialog] = useState<"" | "new" | "join">("");
  const [query, setQuery] = useState("");
  const { L } = useLocale();
  const board = data.canvases?.find((b) => b.id === selected);
  const conclusion = data.nodes.find((n) => n.id === concluding);
  const searching = !!query.trim();
  // Arriving at a canvas on the way here, by any road, shortens the trail to it.
  useEffect(() => setTrail((all) => (all.includes(selected) ? all.slice(0, all.indexOf(selected)) : selected ? all : [])), [selected]);
  useEffect(() => {
    if (!props.first) return;
    props.first.current = () => {
      if (board && conclusion) leave();
      else if (searching) setQuery("");
      else return false;
      return true;
    };
  });
  useEffect(() => () => void (props.first && (props.first.current = null)), []);

  function create(record: CanvasRecord, edge?: { from: string; to: string; label: string }) {
    setData((d) => ({
      ...d,
      canvases: [record, ...(d.canvases || [])],
      edges: edge ? [...d.edges, { id: id(), canvasId: record.id, ...edge }] : d.edges,
    }));
    setDialog("");
    setQuery("");
    select(record.id);
  }
  function back() {
    select(trail.at(-1) || "");
    setTrail(trail.slice(0, -1));
  }
  /** Opens a canvas from the list, so the way back is the list again. */
  function visit(key: string) {
    setQuery("");
    setTrail([]);
    select(key);
  }
  function remove(gone: CanvasRecord) {
    if (data.canvases?.some((b) => b.sources?.includes(gone.id)))
      return notify(L("Another canvas has joined this one. Remove it there first.", "Otro lienzo está unido a este. Quítalo de allí primero."));
    const open = selected === gone.id;
    if (open) back();
    setData((d) => dropBoard(d, gone.id));
    notify(L(`“${gone.name}” deleted. Its references stay in your library.`, `«${gone.name}» eliminado. Sus referencias siguen en tu biblioteca.`), () => {
      setData((d) => returnBoard(d, data, gone.id));
      if (open) select(gone.id);
    });
  }
  function leave() {
    const empty = !conclusion!.title.trim() && !conclusion!.body?.trim() && !evidenceFor(data, concluding).length;
    if (empty) setData((d) => dropNodes(d, (n) => n.id === concluding));
    conclude("");
  }
  if (board && conclusion)
    return <Conclusion data={data} setData={setData} board={board} node={conclusion} back={leave} notify={notify} />;
  return (
    <section className="maps">
      <div className="map-top">
        {board && !searching && (
          <button className="return" onClick={back}>
            {data.canvases?.find((b) => b.id === trail.at(-1))?.name || L("All canvases", "Todos los lienzos")}
          </button>
        )}
        {(data.canvases || []).length > 1 && (
          <label className="finder">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={query}
              aria-label={L("Find a canvas", "Buscar un lienzo")}
              placeholder={L("Find a canvas", "Buscar un lienzo")}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setQuery("");
                const first = e.key === "Enter" && searching && findCanvases(data, query)[0];
                if (first) visit(first.board.id);
              }}
            />
          </label>
        )}
      </div>
      {board && !searching ? (
        <Editor
          key={board.id}
          data={data}
          setData={setData}
          open={props.open}
          notify={notify}
          dropPoint={props.dropPoint}
          board={board}
          conclude={conclude}
          remove={() => remove(board)}
          enter={(key) => {
            setTrail([...trail, board.id]);
            select(key);
          }}
        />
      ) : (
        <Atlas data={data} setData={setData} query={query} clear={() => setQuery("")} select={visit} remove={remove} create={create} setDialog={setDialog} />
      )}
      {dialog && !board && <BoardForm joined={dialog === "join"} data={data} close={() => setDialog("")} save={create} />}
    </section>
  );
}

/** All canvases. Dragging one canvas's pointer to another joins the two. */
function Atlas({
  data,
  setData,
  query,
  clear,
  select,
  remove,
  create,
  setDialog,
}: {
  data: AppData;
  setData: Change;
  query: string;
  clear: () => void;
  select: (key: string) => void;
  remove: (b: CanvasRecord) => void;
  create: (record: CanvasRecord, edge?: { from: string; to: string; label: string }) => void;
  setDialog: (d: "new" | "join") => void;
}) {
  const { t, L } = useLocale();
  const boards = data.canvases || [];
  const searching = !!query.trim();
  const shown = findCanvases(data, query);
  const area = useRef<HTMLDivElement>(null);
  const [wire, setWire] = useState<{ from: string; a: number[]; b: number[]; over: string } | null>(null);
  function pull(e: React.PointerEvent, from: string) {
    if (e.button) return;
    e.preventDefault();
    const box = area.current!.getBoundingClientRect();
    const pin = e.currentTarget.getBoundingClientRect();
    const a = [pin.x + pin.width / 2 - box.x, pin.y + pin.height / 2 - box.y];
    const under = (ev: PointerEvent) =>
      (document.elementFromPoint(ev.clientX, ev.clientY)?.closest("[data-board]") as HTMLElement | null)?.dataset.board || "";
    const step = (ev: PointerEvent) => {
      const over = under(ev);
      setWire({ from, a, b: [ev.clientX - box.x, ev.clientY - box.y], over: over === from ? "" : over });
    };
    const stop = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", step);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      setWire(null);
      const to = ev.type === "pointerup" ? under(ev) : "";
      if (to && to !== from) join(from, to);
    };
    window.addEventListener("pointermove", step);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }
  function join(from: string, to: string) {
    const [a, b] = [from, to].map((k) => boards.find((x) => x.id === k)!);
    const host = [a, b].find(isJoined);
    if (host) {
      const other = host === a ? b : a;
      const added = isJoined(other) ? other.sources! : [other.id];
      const sources = Array.from(new Set([...host.sources!, ...added]));
      setData((d) => ({ ...d, canvases: d.canvases?.map((x) => (x.id === host.id ? { ...x, sources } : x)) }));
      return select(host.id);
    }
    create({ id: id(), name: `${a.name} + ${b.name}`, sources: [from, to] }, { from, to, label: t("related to") });
  }
  return (
    <>
      <div className="map-head">
        <h1>{t("Canvas")}</h1>
        <div className="map-actions">
          <button data-join className="button secondary" disabled={boards.filter((b) => !isJoined(b)).length < 2} onClick={() => setDialog("join")}>
            {L("Join canvases", "Unir lienzos")}
          </button>
          <button data-new-canvas className="button primary" onClick={() => setDialog("new")}>
            <Plus size={16} />
            {L("New canvas", "Nuevo lienzo")}
          </button>
        </div>
      </div>
      {searching && (
        <p role="status">
          {shown.length
            ? L(`${shown.length} of ${boards.length} canvases`, `${shown.length} de ${boards.length} lienzos`)
            : L(`No canvas matches “${query.trim()}”.`, `Ningún lienzo coincide con “${query.trim()}”.`)}{" "}
          <button className="text-button" onClick={clear}>
            {L("Clear search", "Borrar búsqueda")}
          </button>
        </p>
      )}
      {boards.length > 1 && !searching && (
        <p>
          {L(
            "Drag a canvas's pointer onto another canvas to join them.",
            "Arrastra el puntero de un lienzo hasta otro para unirlos.",
          )}
        </p>
      )}
      <div className="atlas" ref={area}>
        {shown.map(({ board: b, found }) => {
          const claim = data.nodes.find((n) => n.canvasId === b.id && n.kind === "conclusion" && n.title);
          const count = [b.id, ...(b.sources || [])].reduce((sum, key) => sum + inside(data, key).length, 0);
          return (
            <article key={b.id} data-board={b.id} className={wire?.over === b.id ? "over" : ""}>
              <button onClick={() => select(b.id)}>
                <Mosaic items={referencesOn(data, b)} />
                <strong>{b.name}</strong>
                <span>
                  {isJoined(b)
                    ? L("Joins ", "Une ") +
                      b
                        .sources!.map((s) => boards.find((x) => x.id === s)?.name)
                        .filter(Boolean)
                        .join(", ")
                    : data.projects.find((p) => p.id === b.projectId)?.name || L("No project", "Sin proyecto")}
                </span>
                {(count > 0 || !isJoined(b)) && (
                  <span>
                    {count} {count === 1 ? L("item", "elemento") : L("items", "elementos")}
                  </span>
                )}
                {found.length ? (
                  <em className="found">
                    {found.slice(0, 2).join(" · ")}
                    {found.length > 2 && L(` and ${found.length - 2} more`, ` y ${found.length - 2} más`)}
                  </em>
                ) : (
                  claim && <em>{claim.title}</em>
                )}
              </button>
              <div className="bin">
                <Bin board={b} remove={() => remove(b)} />
              </div>
              {shown.length > 1 && (
                <i
                  className="pin"
                  title={L("Drag to another canvas to join them", "Arrastra hasta otro lienzo para unirlos")}
                  onPointerDown={(e) => pull(e, b.id)}
                />
              )}
            </article>
          );
        })}
        {!boards.length && (
          <p>{L("Create a canvas to lay out references and ideas and link them.", "Crea un lienzo para ordenar referencias e ideas y enlazarlas.")}</p>
        )}
        {wire && (
          <svg aria-hidden="true">
            <Cord tone="live" a={{ x: wire.a[0], y: wire.a[1], dx: 1, dy: 0 }} b={{ x: wire.b[0], y: wire.b[1], dx: -1, dy: 0 }} />
          </svg>
        )}
      </div>
    </>
  );
}

function Bin({ board, remove }: { board: CanvasRecord; remove: () => void }) {
  const { L } = useLocale();
  return (
    <button
      type="button"
      data-delete-canvas
      className="icon-button danger"
      title={L("Delete this canvas", "Eliminar este lienzo")}
      aria-label={`${L("Delete canvas", "Eliminar lienzo")}: ${board.name}`}
      onClick={remove}
    >
      <Trash2 size={19} />
    </button>
  );
}

function BoardForm({
  joined,
  board,
  data,
  close,
  save,
  remove,
}: {
  joined: boolean;
  board?: CanvasRecord;
  data: AppData;
  close: () => void;
  save: (record: CanvasRecord) => void;
  remove?: () => void;
}) {
  const { t, L } = useLocale();
  const [picked, pick] = useState<string[]>(board?.sources || []);
  const available = (data.canvases || []).filter((b) => !isJoined(b) && b.id !== board?.id);
  const title = board ? t("Edit details") : joined ? L("Join canvases", "Unir lienzos") : L("New canvas", "Nuevo lienzo");
  return (
    <Modal title={title} onClose={close}>
      <form
        className="modal-form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const name = String(f.get("name")).trim();
          if (!name || (joined && picked.length < 2)) return;
          save({
            ...board,
            id: board?.id || id(),
            name,
            ...(joined ? { sources: picked } : { projectId: String(f.get("project")) || undefined }),
          });
        }}
      >
        <label>
          {t("Name")}
          <input name="name" required pattern=".*\S.*" defaultValue={board?.name} autoFocus />
        </label>
        {joined ? (
          <>
            <p>{L("Choose two or more. Each stays live: edits show in both places.", "Elige dos o más. Siguen vivos: los cambios se ven en ambos lugares.")}</p>
            {available.map((b) => (
              <label className="choice" key={b.id}>
                <input
                  type="checkbox"
                  checked={picked.includes(b.id)}
                  onChange={() => pick(picked.includes(b.id) ? picked.filter((k) => k !== b.id) : [...picked, b.id])}
                />
                <span>{[b.name, data.projects.find((p) => p.id === b.projectId)?.name].filter(Boolean).join(", ")}</span>
              </label>
            ))}
          </>
        ) : (
          <label>
            {t("Project")}
            <select name="project" defaultValue={board?.projectId || ""}>
              <option value="">{t("No project")}</option>
              {data.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="modal-actions">
          {remove && (
            <button type="button" className="delete-action" onClick={remove}>
              {t("Delete")}
            </button>
          )}
          <button className="button secondary" type="button" onClick={close}>
            {t("Cancel")}
          </button>
          <button className="button primary" disabled={joined && picked.length < 2}>
            {board ? t("Save changes") : title}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// Cards hang: cords come in at the top and leave at the bottom. A frame is tied at the ends of its own cord.
const out = (p: Point): End =>
  p.frame ? { x: p.x + p.w, y: p.y + CORD, dx: 1, dy: 0 } : { x: p.x + p.w / 2, y: p.y + p.h, dx: 0, dy: 1 };
const into = (p: Point): End =>
  p.frame
    ? { x: p.x, y: p.y + CORD, dx: -1, dy: 0 }
    : { x: p.x + p.w / 2, y: p.y - (p.node!.kind === "conclusion" ? 30 : 0), dx: 0, dy: -1 };

const LEAST = 0.15; // the furthest one can zoom out
/** A hand is not perfectly still in a click, so a drag begins a little further out. */
const SLIP = 8;

type View = { x: number; y: number; k: number };
type Wire = { from: string; reverse: boolean; x: number; y: number; over: string };

function Editor({
  board,
  data,
  setData,
  open,
  notify,
  dropPoint,
  remove,
  enter,
  conclude,
}: Omit<Props, "selected" | "select" | "first"> & {
  board: CanvasRecord;
  remove: () => void;
  enter: (key: string) => void;
  conclude: (key: string) => void;
}) {
  const { t, L } = useLocale();
  const stance = useStance();
  const joined = isJoined(board);
  const area = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const viewNow = useRef(view);
  viewNow.current = view;
  const [drag, setDrag] = useState<{ key: string; dx: number; dy: number } | null>(null);
  const [wire, setWire] = useState<Wire | null>(null);
  const [naming, name] = useState("");
  const [menu, setMenu] = useState<{ from: string; reverse: boolean; x: number; y: number } | null>(null);
  const [mode, dialog] = useState<"" | "settings" | "refs" | "join" | "node" | "link">("");
  const [editing, edit] = useState("");
  const [picked, pick] = useState<string[]>([]);
  const [from, start] = useState("");
  const [to, end] = useState("");

  const [span, setSpan] = useState<Span>("");
  const [group, setGroup] = useState<Group | "">("");
  const [before, setBefore] = useState<{ nodes: Map<string, { x: number; y: number }>; layout: CanvasRecord["layout"] } | null>(null);
  const narrowed = !!(span || group);

  const all = plan(data, board).map((p) =>
    drag && (p.key === drag.key || p.owner === drag.key) ? { ...p, x: p.x + drag.dx, y: p.y + drag.dy } : p,
  );
  const items = all.filter((p) => p.node).map((p) => p.node!);
  const cutoff = since(span);
  const fits = (n: BoardNode, s: number, g: string) => within(data, n, s) && (!g || groupOf(data, n) === g);
  const points = narrowed ? sift(all, (n) => fits(n, cutoff, group)) : fold(all, board.folded);
  const at = new Map(points.map((p) => [p.key, p]));
  const scope = new Set([board.id, ...(board.sources || [])]);
  const near = data.edges.filter((e) => scope.has(e.canvasId || ""));
  const edges = near.filter((e) => at.has(e.from) && at.has(e.to));
  // Links that end inside a folded canvas are tied to its sheet instead, as one cord.
  const owners = new Map(all.map((p) => [p.key, p.owner]));
  const bundles = new Map<string, { a: Point; b: Point; n: number }>();
  if (!narrowed)
    for (const e of near) {
      if (at.has(e.from) && at.has(e.to)) continue;
      const [a, b] = [e.from, e.to].map((k) => at.get(k) || at.get(owners.get(k) || ""));
      if (!a || !b || a === b) continue;
      const key = `${a.key} ${b.key}`;
      bundles.set(key, { a, b, n: (bundles.get(key)?.n || 0) + 1 });
    }
  const isFolded = (key: string) => !narrowed && !!board.folded?.includes(key);

  // What hangs from what
  const tied = new Set([...edges.map((e) => e.to), ...Array.from(bundles.values(), (b) => b.b.key)]);
  const strung = joined ? [] : points.filter((p) => p.node);
  const rail = strung.length
    ? {
        x: Math.min(...strung.map((p) => p.x)) - 14,
        X: Math.max(...strung.map((p) => p.x + p.w)) + 14,
        y: Math.min(...strung.map((p) => p.y)) - 58,
      }
    : null;
  const hangers = points
    .filter((p) => p.node && p.node.kind !== "conclusion" && !tied.has(p.key) && (rail || p.owner !== board.id))
    .map((p) => {
      const x = p.x + p.w / 2;
      const top = rail ? rail.y : at.get(p.owner)!.y + CORD;
      const above = points.filter((o) => o.node && o.key !== p.key && o.owner === p.owner && o.x < x && x < o.x + o.w && o.y + o.h <= p.y);
      const from = Math.max(top, ...above.map((o) => o.y + o.h));
      return { key: p.key, x, from, to: p.y, first: from === top, tone: toneOf(data, p) };
    });
  const active = data.nodes.find((n) => n.id === editing);
  const newest = data.nodes.length + (board.sources?.length || 0);
  useEffect(() => setData((d) => pinDown(d, board.id)), [newest, board.id]);

  function close() {
    dialog("");
    edit("");
    start("");
    end("");
    pick([]);
    setMenu(null);
  }

  // Moving around
  function toPlane(clientX: number, clientY: number) {
    const box = area.current!.getBoundingClientRect();
    const v = viewNow.current;
    return { x: (clientX - box.x - v.x) / v.k, y: (clientY - box.y - v.y) / v.k };
  }
  const edge = {
    x: Math.min(...points.map((p) => p.x), rail ? rail.x : Infinity),
    y: Math.min(...points.map((p) => p.y), rail ? rail.y : Infinity),
    X: Math.max(...points.map((p) => p.x + p.w), rail ? rail.X : -Infinity),
    Y: Math.max(...points.map((p) => p.y + p.h)),
  };
  function fit() {
    const box = area.current!.getBoundingClientRect();
    if (!points.length || !box.width) return setView({ x: 0, y: 0, k: 1 });
    const [w, h] = [edge.X - edge.x, edge.Y - edge.y];
    const k = Math.max(LEAST, Math.min(1, (box.width - 60) / w, (box.height - 70) / h));
    setView({ k, x: Math.max(30, (box.width - w * k) / 2) - edge.x * k, y: Math.max(30, (box.height - h * k) / 2) - edge.y * k });
  }
  function zoom(by: number, cx?: number, cy?: number) {
    const box = area.current!.getBoundingClientRect();
    setView((v) => {
      const k = Math.max(LEAST, Math.min(2, v.k * by));
      const px = cx === undefined ? box.width / 2 : cx - box.x,
        py = cy === undefined ? box.height / 2 : cy - box.y;
      return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
    });
  }
  const [asked, refit] = useState(0);
  useEffect(fit, [asked, board.sources?.length, span, group]);
  useEffect(() => {
    const el = area.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY / 300), e.clientX, e.clientY);
      else {
        const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
        setView((v) => ({ ...v, x: v.x - dx, y: v.y - dy }));
      }
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  function centre() {
    const box = area.current!.getBoundingClientRect();
    return toPlane(box.x + box.width / 2 - 120, box.y + box.height / 2 - 60);
  }
  useEffect(() => {
    if (!dropPoint) return;
    dropPoint.current = (p) => {
      const box = area.current?.getBoundingClientRect();
      if (!box) return null;
      if (!p) return { canvasId: board.id, x: 0, y: 0 };
      if (p.x < box.left || p.x > box.right || p.y < box.top || p.y > box.bottom) return null;
      const spot = toPlane(p.x, p.y);
      return { canvasId: board.id, x: Math.round(spot.x) || 1, y: Math.round(spot.y) || 1 };
    };
    return () => {
      dropPoint.current = null;
    };
  }, [board.id]);

  /** Follows one pointer until it is released. */
  function track(step: (e: PointerEvent) => void, stop: (e: PointerEvent, cancelled: boolean) => void) {
    const finish = (e: PointerEvent) => {
      window.removeEventListener("pointermove", step);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      stop(e, e.type !== "pointerup");
    };
    window.addEventListener("pointermove", step);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  }
  function pan(e: React.PointerEvent) {
    if (e.button > 1 || (e.button === 0 && e.target !== e.currentTarget && !(e.target as Element).classList.contains("plane"))) return;
    setMenu(null);
    name("");
    (document.activeElement as HTMLElement | null)?.blur?.();
    e.preventDefault();
    let [x, y] = [e.clientX, e.clientY];
    track(
      (ev) => {
        const [dx, dy] = [ev.clientX - x, ev.clientY - y];
        [x, y] = [ev.clientX, ev.clientY];
        setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
      },
      () => {},
    );
  }
  const moved = useRef(false);
  function lift(e: React.PointerEvent, key: string) {
    if (e.button || (e.target as Element).closest(".pin, .cut, input, select, textarea")) return;
    moved.current = false;
    const [x, y] = [e.clientX, e.clientY];
    const delta = (ev: PointerEvent) => ({
      dx: Math.round((ev.clientX - x) / viewNow.current.k),
      dy: Math.round((ev.clientY - y) / viewNow.current.k),
    });
    track(
      (ev) => {
        if (!moved.current && Math.hypot(ev.clientX - x, ev.clientY - y) < SLIP) return;
        moved.current = true;
        setDrag({ key, ...delta(ev) });
      },
      (ev, cancelled) => {
        setDrag(null);
        if (!moved.current || cancelled) return;
        const { dx, dy } = delta(ev);
        setBefore(null);
        setData((d) => move(d, board.id, key, dx, dy));
      },
    );
  }
  function nudge(e: React.KeyboardEvent, key: string) {
    const by = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key];
    if (!by || !e.altKey) return;
    e.preventDefault();
    setBefore(null);
    setData((d) => move(d, board.id, key, by[0], by[1]));
  }

  // Wires
  const under = (e: PointerEvent) =>
    (document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-point]") as HTMLElement | null)?.dataset.point || "";
  function pull(e: React.PointerEvent, key: string, reverse: boolean) {
    if (e.button) return;
    e.preventDefault();
    e.stopPropagation();
    setMenu(null);
    const begun = [e.clientX, e.clientY];
    track(
      (ev) => {
        const over = under(ev);
        setWire({ from: key, reverse, ...toPlane(ev.clientX, ev.clientY), over: canLink(key, over) ? over : "" });
      },
      (ev, cancelled) => {
        setWire(null);
        if (cancelled || Math.hypot(ev.clientX - begun[0], ev.clientY - begun[1]) < 6) return;
        const over = under(ev);
        if (over) {
          if (canLink(key, over)) reverse ? link(over, key) : link(key, over);
        } else if (area.current!.contains(ev.target as Node)) setMenu({ from: key, reverse, ...toPlane(ev.clientX, ev.clientY) });
      },
    );
  }
  /** Anything links to anything, except a frame to its own contents. */
  function canLink(a: string, b: string) {
    return !!b && a !== b && at.get(a)?.owner !== b && at.get(b)?.owner !== a;
  }
  const newEdge = (a: string, b: string, conclusion: boolean, label = ""): BoardEdge => ({
    id: id(),
    canvasId: board.id,
    from: a,
    to: b,
    label: conclusion ? stance("supports") : label || t("related to"),
    ...(conclusion ? { stance: "supports" as Stance } : {}),
  });
  function link(a: string, b: string, label = "") {
    if (edges.some((e) => e.from === a && e.to === b)) return notify(L("These are already linked.", "Ya están enlazados."));
    const edge = newEdge(a, b, at.get(b)?.node?.kind === "conclusion", label);
    setData((d) => ({ ...d, edges: [...d.edges, edge] }));
    if (!label && !edge.stance) name(edge.id);
  }

  // Items
  function add(node: Omit<BoardNode, "id" | "canvasId" | "x" | "y">, spot: { x: number; y: number }) {
    const made: BoardNode = { ...node, id: id(), canvasId: board.id, x: Math.round(spot.x) || 1, y: Math.round(spot.y) || 1, createdAt: new Date().toISOString() };
    const via = menu;
    if (group && group !== groupOf(data, made)) setGroup("");
    setData((d) => ({
      ...d,
      nodes: [...d.nodes, made],
      edges: via
        ? [...d.edges, via.reverse ? newEdge(made.id, via.from, at.get(via.from)?.node?.kind === "conclusion") : newEdge(via.from, made.id, made.kind === "conclusion")]
        : d.edges,
    }));
    close();
    return made.id;
  }
  function addReferences(ids: string[]) {
    setSpan("");
    setGroup("");
    setData((d) => ({
      ...d,
      references: board.projectId
        ? d.references.map((r) => (ids.includes(r.id) && !r.projectIds.includes(board.projectId!) ? { ...r, projectIds: [...r.projectIds, board.projectId!] } : r))
        : d.references,
      nodes: [
        ...d.nodes,
        ...ids.map((r) => ({
          id: id(),
          canvasId: board.id,
          kind: "reference" as const,
          referenceId: r,
          title: d.references.find((x) => x.id === r)?.title || "",
          createdAt: new Date().toISOString(),
          x: 0,
          y: 0,
        })),
      ],
    }));
    refit((n) => n + 1);
    close();
  }
  function startConclusion() {
    const existing = all.filter((p) => p.node?.kind === "conclusion" && p.owner === board.id);
    if (existing.length) return conclude(existing.at(-1)!.key);
    const [left, right] = [Math.min(...all.map((p) => p.x)), Math.max(...all.map((p) => p.x + p.w))];
    const below = Math.max(...all.map((p) => p.y + p.h)) + 130;
    conclude(add({ kind: "conclusion", title: "" }, all.length ? { x: (left + right) / 2 - CARD / 2, y: below } : { x: 60, y: 60 }));
  }
  function inspect(p: Point, e: React.MouseEvent) {
    if (e.detail && moved.current) return; // the end of a drag, not a click
    if (p.frame) return enter(p.key);
    if (p.node!.kind === "conclusion") return conclude(p.key);
    const r = referenceOf(data, p.node!);
    if (r) open(r);
    else {
      edit(p.key);
      dialog("node");
    }
  }
  async function removePoint(p: Point) {
    if (p.frame) {
      const held = new Set(all.filter((x) => x.owner === p.key).map((x) => x.key));
      setData((d) => {
        const next = dropEdges(d, (e) => e.canvasId === board.id && (held.has(e.from) || held.has(e.to) || e.from === p.key || e.to === p.key));
        return { ...next, canvases: next.canvases?.map((b) => (b.id === board.id ? { ...b, sources: b.sources?.filter((s) => s !== p.key) } : b)) };
      });
      return;
    }
    if (
      p.node!.kind !== "reference" &&
      !(await ask(L("Delete this item and its links?", "¿Eliminar este elemento y sus enlaces?"), t("Delete")))
    )
      return;
    setData((d) => dropNodes(d, (n) => n.id === p.key));
  }
  function tidy() {
    setBefore({ nodes: new Map(data.nodes.filter((n) => n.canvasId === board.id).map((n) => [n.id, { x: n.x, y: n.y }])), layout: board.layout });
    setData((d) => arrange(d, board.id));
    refit((n) => n + 1);
  }
  function putBack() {
    const { nodes, layout } = before!;
    setData((d) => ({
      ...d,
      nodes: d.nodes.map((n) => (nodes.has(n.id) ? { ...n, ...nodes.get(n.id)! } : n)),
      canvases: d.canvases?.map((b) => (b.id === board.id ? { ...b, layout } : b)),
    }));
    setBefore(null);
    refit((n) => n + 1);
  }
  const toggleFold = (key: string) => {
    setData((d) => ({
      ...d,
      canvases: d.canvases?.map((b) =>
        b.id === board.id ? { ...b, folded: b.folded?.includes(key) ? b.folded.filter((k) => k !== key) : [...(b.folded || []), key] } : b,
      ),
    }));
    refit((n) => n + 1);
  };

  const relabel = (key: string, label: string) =>
    setData((d) => ({ ...d, edges: d.edges.map((e) => (e.id === key ? { ...e, label: label.trim() || t("related to") } : e)) }));
  const choices = (exclude = "") => points.filter((p) => p.key !== exclude && (!exclude || canLink(exclude, p.key)));
  const incoming = (p: Point) => {
    const e = edges.find((x) => x.to === p.key);
    const source = e ? at.get(e.from) : Array.from(bundles.values()).find((b) => b.b.key === p.key)?.a;
    return e?.stance || (source ? toneOf(data, source) : "main");
  };
  const tallyOf = (n: number) => `${n} ${n === 1 ? L("item", "elemento") : L("items", "elementos")}`;
  const text = (p: Point) => {
    const r = referenceOf(data, p.node!);
    return (r ? r.notes || r.description : p.node!.body) || "";
  };
  const nameOf = (p: Point) => p.label || L("Untitled conclusion", "Conclusión sin título");
  const kinds: [BoardNode["kind"], string][] = [
    ["question", L("Question", "Pregunta")],
    ["note", L("Note", "Nota")],
    ["concept", L("Concept", "Concepto")],
  ];
  const own = new Set(all.filter((p) => p.owner === board.id).map((p) => p.node?.referenceId));
  const groupNames: Record<Group, string> = {
    image: L("Images", "Imágenes"),
    video: "Videos",
    document: L("Documents", "Documentos"),
    article: L("Articles", "Artículos"),
    website: L("Websites", "Sitios web"),
    passage: L("Passages", "Fragmentos"),
    audio: "Audio",
    idea: L("Ideas", "Ideas"),
    conclusion: L("Conclusions", "Conclusiones"),
  };
  const tally = (s: number, g: string) => items.filter((n) => fits(n, s, g)).length;
  const shown = points.filter((p) => p.node).length;
  const showAll = () => {
    setSpan("");
    setGroup("");
  };
  const far = view.k < 0.62;
  const refs = data.references
    .filter((r) => !own.has(r.id))
    .sort((a, b) => +b.projectIds.includes(board.projectId || "") - +a.projectIds.includes(board.projectId || ""));

  return (
    <>
      <div className="map-head">
        <div>
          <div className="map-title">
            <h1>
              <button className="jump" title={L("Rename or change", "Cambiar nombre o detalles")} onClick={() => dialog("settings")}>
                {board.name}
                <Pencil size={16} aria-hidden="true" />
              </button>
            </h1>
            <Bin board={board} remove={remove} />
          </div>
          {!!board.sources?.length && (
            <p className="parts">
              {L("Joins", "Une")}{" "}
              {(data.canvases || [])
                .filter((b) => board.sources!.includes(b.id))
                .map((b) => (
                  <button key={b.id} className="text-button" data-part={b.id} onClick={() => enter(b.id)}>
                    {b.name}
                  </button>
                ))}
            </p>
          )}
        </div>
        <div className="map-actions">
          <button data-add-reference className="button secondary" onClick={() => dialog("refs")}>
            {L("Add references", "Añadir referencias")}
          </button>
          <button data-add-item className="button secondary" onClick={() => dialog("node")}>
            {L("Add idea", "Añadir idea")}
          </button>
          <button className="button secondary" disabled={!(data.canvases || []).some((b) => b.id !== board.id && !isJoined(b) && !scope.has(b.id))} onClick={() => dialog("join")}>
            {L("Join canvas", "Unir lienzo")}
          </button>
          <button data-conclude className="button primary" onClick={startConclusion}>
            {L("Conclude", "Concluir")}
          </button>
        </div>
      </div>
      {!!items.length && (
        <div className="sieve">
          <label>
            {L("Time", "Tiempo")}
            <SpanSelect span={span} setSpan={setSpan} tally={(from) => tally(from, group)} />
          </label>
          <label>
            {L("Type", "Tipo")}
            <select data-group value={group} onChange={(e) => setGroup(e.target.value as Group | "")}>
              {[["", L("All", "Todos")] as const, ...groups.map((g) => [g, groupNames[g]] as const)].map(([k, label]) => (
                <option key={k} value={k} disabled={!!k && k !== group && !tally(cutoff, k)}>
                  {label} ({tally(cutoff, k)})
                </option>
              ))}
            </select>
          </label>
          {narrowed ? (
            <span role="status">
              {L(`${shown} of ${items.length} shown`, `${shown} de ${items.length} visibles`)}
              <button className="text-button" onClick={showAll}>
                {L("Show all", "Mostrar todo")}
              </button>
            </span>
          ) : (
            points.length > 1 && (
              <button data-arrange className="text-button" onClick={before ? putBack : tidy}>
                {before ? L("Undo arrange", "Deshacer orden") : L("Arrange", "Ordenar")}
              </button>
            )
          )}
        </div>
      )}
      <div
        className={"board" + (far ? " far" : "") + (view.k < 0.36 ? " farther" : "")}
        ref={area}
        onPointerDown={pan}
        style={{ "--k": view.k, backgroundPosition: `${view.x}px ${view.y}px` } as React.CSSProperties}
      >
        <div className="plane" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
          {points
            .filter((p) => p.frame)
            .map((p) => (
              <section
                key={p.key}
                data-point={p.key}
                className={"frame" + (wire?.over === p.key ? " over" : "") + (isFolded(p.key) ? " folded" : "")}
                style={{ left: p.x, top: p.y, width: p.w, height: p.h }}
                onPointerDown={(e) => (e.target as Element).closest("[data-point]") === e.currentTarget && lift(e, p.key)}
              >
                <button className="jump" title={`${L("Open", "Abrir")} ${p.label}`} onClick={(e) => inspect(p, e)} onKeyDown={(e) => nudge(e, p.key)}>
                  {p.label}
                </button>
                {isFolded(p.key) && (
                  <button className="gist" tabIndex={-1} onClick={(e) => inspect(p, e)}>
                    <Mosaic items={referencesOn(data, p.frame!)} />
                    <span>{tallyOf(inside(data, p.key).length)}</span>
                  </button>
                )}
                {!narrowed && (
                  <button
                    className="cut crease"
                    aria-expanded={!isFolded(p.key)}
                    aria-label={`${isFolded(p.key) ? L("Unfold", "Desplegar") : L("Fold", "Plegar")}: ${p.label}`}
                    title={isFolded(p.key) ? L("Unfold", "Desplegar") : L("Fold", "Plegar")}
                    onClick={() => toggleFold(p.key)}
                  >
                    {isFolded(p.key) ? <ChevronsUpDown size={15} /> : <ChevronsDownUp size={15} />}
                  </button>
                )}
                <Pins p={p} pull={pull} connect={() => (start(p.key), dialog("link"))} />
                <button className="cut" aria-label={`${L("Remove from this canvas", "Quitar de este lienzo")}: ${p.label}`} onClick={() => removePoint(p)}>
                  <X size={15} />
                </button>
              </section>
            ))}
          <svg className="wires" aria-hidden="true">
            {rail && <Cord tone="main" plain={far} a={{ x: rail.x, y: rail.y, dx: 1, dy: 0 }} b={{ x: rail.X, y: rail.y, dx: -1, dy: 0 }} thick={9} />}
            {points
              .filter((p) => p.frame)
              .map((p) => (
                <Cord key={p.key} tone="main" plain={far} a={{ ...into(p), dx: 1 }} b={{ ...out(p), dx: -1 }} thick={9} />
              ))}
            {hangers.map((h) => (
              <g key={h.key}>
                <Cord tone={h.tone} plain={far} thick={5} a={{ x: h.x, y: h.from, dx: 0, dy: 1 }} b={{ x: h.x, y: h.to, dx: 0, dy: -1 }} />
                {h.first && <Hitch x={h.x} y={h.from} tone={h.tone} />}
              </g>
            ))}
            {edges.map((e) => {
              const [a, b] = [at.get(e.from)!, at.get(e.to)!];
              return <Cord key={e.id} tone={e.stance || toneOf(data, a)} plain={far} a={out(a)} b={into(b)} />;
            })}
            {Array.from(bundles, ([key, { a, b }]) => (
              <Cord key={key} tone={toneOf(data, a)} plain={far} a={out(a)} b={into(b)} />
            ))}
          </svg>
          {points
            .filter((p) => p.node)
            .map((p) => {
              const n = p.node!;
              const r = referenceOf(data, n);
              return (
                <article
                  key={p.key}
                  data-point={p.key}
                  className={`card ${n.kind}` + (r && pictured(r) ? " print" : "") + (wire?.over === p.key ? " over" : "") + (drag?.key === p.key ? " lifted" : "")}
                  style={{ left: p.x, top: p.y, height: p.h }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    lift(e, p.key);
                  }}
                  onClick={(e) => !(e.target as Element).closest(".cut, .pin") && inspect(p, e)}
                >
                  <small>
                    {r ? [t(r.type), r.source].filter(Boolean).join(", ") : t(n.kind)}
                    {n.kind === "conclusion" && `, ${evidenceFor(data, n.id).length} ${L("linked", "enlaces")}`}
                  </small>
                  <button className="jump" title={nameOf(p)} onKeyDown={(e) => nudge(e, p.key)}>
                    {nameOf(p)}
                  </button>
                  {r && pictured(r) ? (
                    <Cover r={r} />
                  ) : (
                    !repeats(nameOf(p), text(p)) && <p>{text(p)}</p>
                  )}
                  {(tied.has(p.key) || hangers.some((h) => h.key === p.key)) &&
                    (n.kind === "conclusion" ? (
                      <Knot tones={edges.filter((e) => e.to === p.key).map((e) => e.stance || "context")} />
                    ) : (
                      <svg className="tie" viewBox="-14 -12 28 26" aria-hidden="true">
                        <Hitch x={0} y={0} tone={hangers.find((h) => h.key === p.key)?.tone || incoming(p)} />
                      </svg>
                    ))}
                  <Pins p={p} pull={pull} connect={() => (start(p.key), dialog("link"))} />
                  {p.owner === board.id && (
                    <button className="cut" aria-label={`${t("Remove from canvas")}: ${nameOf(p)}`} onClick={() => removePoint(p)}>
                      <X size={15} />
                    </button>
                  )}
                </article>
              );
            })}
          {edges.map((e) => {
            const [left, top] = middle(out(at.get(e.from)!), into(at.get(e.to)!));
            const style = { left, top };
            return naming === e.id ? (
              <form
                key={e.id}
                className="tag"
                data-link={`${e.from} ${e.to}`}
                style={style}
                onPointerDown={(ev) => ev.stopPropagation()}
                onSubmit={(ev) => {
                  ev.preventDefault();
                  if (!e.stance) relabel(e.id, String(new FormData(ev.currentTarget).get("label")));
                  name("");
                }}
              >
                {e.stance ? (
                  <select
                    autoFocus
                    aria-label={L("Relationship", "Relación")}
                    value={e.stance}
                    onChange={(ev) => {
                      const s = ev.target.value as Stance;
                      setData((d) => ({ ...d, edges: d.edges.map((x) => (x.id === e.id ? { ...x, stance: s, label: stance(s) } : x)) }));
                      name("");
                    }}
                  >
                    {stances.map((s) => (
                      <option key={s} value={s}>
                        {stance(s)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    autoFocus
                    name="label"
                    aria-label={L("Relationship", "Relación")}
                    defaultValue={e.label}
                    onFocus={(ev) => ev.target.select()}
                    onBlur={(ev) => {
                      relabel(e.id, ev.target.value);
                      name((now) => (now === e.id ? "" : now));
                    }}
                    onKeyDown={(ev) => ev.key === "Escape" && ev.currentTarget.blur()}
                  />
                )}
                <button
                  type="button"
                  className="cut"
                  aria-label={L("Remove link", "Quitar enlace")}
                  onPointerDown={(ev) => ev.preventDefault()}
                  onClick={() => {
                    name("");
                    setData((d) => dropEdges(d, (x) => x.id === e.id));
                  }}
                >
                  <X size={14} />
                </button>
              </form>
            ) : (
              <button key={e.id} data-link={`${e.from} ${e.to}`} className={"tag " + (e.stance || "")} style={style} onPointerDown={(ev) => ev.stopPropagation()} onClick={() => name(e.id)}>
                {e.stance ? stance(e.stance) : e.label}
              </button>
            );
          })}
          {Array.from(bundles, ([key, { a, b, n }]) => {
            const [left, top] = middle(out(a), into(b));
            return (
              <button
                key={key}
                className="tag"
                style={{ left, top }}
                title={L("Unfold", "Desplegar")}
                onPointerDown={(ev) => ev.stopPropagation()}
                onClick={() => [a, b].forEach((p) => isFolded(p.key) && toggleFold(p.key))}
              >
                {n} {n === 1 ? L("link", "enlace") : L("links", "enlaces")}
              </button>
            );
          })}
          {wire && at.has(wire.from) && (
            <svg className="wires" aria-hidden="true">
              {(() => {
                const a = (wire.reverse ? into : out)(at.get(wire.from)!);
                return <Cord tone="live" a={a} b={{ x: wire.x, y: wire.y, dx: -a.dx, dy: -a.dy }} />;
              })()}
            </svg>
          )}
        </div>
        {menu && (
          <div className="quick" style={{
              left: Math.max(4, Math.min(menu.x * view.k + view.x, area.current!.clientWidth - 160)),
              top: Math.max(4, Math.min(menu.y * view.k + view.y, area.current!.clientHeight - 172)),
            }} onPointerDown={(e) => e.stopPropagation()}>
            {kinds.map(([k, label]) => (
              <button
                key={k}
                onClick={() => {
                  const spot = { x: menu.x - CARD / 2, y: menu.reverse ? menu.y - 118 : menu.y };
                  edit(add({ kind: k, title: label }, spot));
                  dialog("node");
                }}
              >
                {label}
              </button>
            ))}
            {!menu.reverse && (
              <button onClick={() => conclude(add({ kind: "conclusion", title: "" }, { x: menu.x - CARD / 2, y: menu.y + 30 }))}>
                {L("Conclusion", "Conclusión")}
              </button>
            )}
          </div>
        )}
        {!points.length && narrowed && <p className="board-empty">{L("Nothing here matches.", "Nada coincide.")}</p>}
        {!all.length && (
          <p className="board-empty">
            {L("Add references and ideas, or drop links, text and files here.", "Añade referencias e ideas, o suelta aquí enlaces, texto y archivos.")}
          </p>
        )}
        <div className="zoom" onPointerDown={(e) => e.stopPropagation()}>
          <button aria-label={L("Zoom out", "Alejar")} onClick={() => zoom(0.8)}>
            <Minus size={16} />
          </button>
          <button aria-label={L("Zoom in", "Acercar")} onClick={() => zoom(1.25)}>
            <Plus size={16} />
          </button>
          <button aria-label={L("Show everything", "Ver todo")} title={L("Show everything", "Ver todo")} onClick={fit}>
            <Maximize size={15} />
          </button>
        </div>
        <Overview points={points} edge={edge} view={view} area={area.current} go={setView} />
      </div>
      <p className="board-note">
        {L(
          "Click an item to open it. Drag from the ring under it to another item to tie them together.",
          "Pulsa un elemento para abrirlo. Arrastra desde el aro que tiene debajo hasta otro para enlazarlos.",
        )}
        <span>
          <i className="idea" />
          {L("ideas", "ideas")}
          <i className="reading" />
          {L("readings", "lecturas")}
          <i className="media" />
          {L("images, video and sound", "imágenes, video y sonido")}
        </span>
      </p>
      {mode === "settings" && (
        <BoardForm
          joined={joined}
          board={board}
          data={data}
          close={close}
          remove={remove}
          save={(record) => {
            const lost = new Set((board.sources || []).filter((s) => !record.sources?.includes(s)));
            const held = new Set([...lost, ...data.nodes.filter((n) => lost.has(n.canvasId || "")).map((n) => n.id)]);
            setData((d) => {
              const next = dropEdges(d, (e) => e.canvasId === board.id && (held.has(e.from) || held.has(e.to)));
              return { ...next, canvases: next.canvases?.map((b) => (b.id === board.id ? record : b)) };
            });
            close();
          }}
        />
      )}
      {mode === "refs" && (
        <Modal title={L("Add references", "Añadir referencias")} onClose={close}>
          <div className="modal-form">
            <Picks items={refs} selected={picked} change={pick} />
            <div className="modal-actions">
              <button className="button secondary" onClick={close}>
                {t("Cancel")}
              </button>
              <button className="button primary" disabled={!picked.length} onClick={() => addReferences(picked)}>
                {t("Add")} ({picked.length})
              </button>
            </div>
          </div>
        </Modal>
      )}
      {mode === "join" && (
        <Modal title={L("Join canvas", "Unir lienzo")} onClose={close}>
          <div className="modal-form">
            <p>
              {L("It appears here as a frame, with its own items and pointers.", "Aparece aquí como un marco, con sus elementos y punteros.")}
            </p>
            {(data.canvases || [])
              .filter((b) => !isJoined(b) && !scope.has(b.id))
              .map((b) => (
                <button
                  key={b.id}
                  className="button secondary"
                  onClick={() => {
                    setData((d) => ({
                      ...d,
                      canvases: d.canvases?.map((x) => (x.id === board.id ? { ...x, sources: [...(x.sources || []), b.id] } : x)),
                    }));
                    close();
                  }}
                >
                  {b.name}
                </button>
              ))}
          </div>
        </Modal>
      )}
      {mode === "node" && (
        <Modal title={active ? t("Edit") : L("Add idea", "Añadir idea")} onClose={close}>
          <form
            className="modal-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const title = String(f.get("title")).trim(),
                body = String(f.get("body"));
              if (!title) return;
              if (!active) return void add({ kind: f.get("kind") as BoardNode["kind"], title, body }, freeSpot(points, centre()));
              setData((d) => ({ ...d, nodes: d.nodes.map((n) => (n.id === active.id ? { ...n, title, body } : n)) }));
              close();
            }}
          >
            {!active && (
              <label>
                {L("Type", "Tipo")}
                <select name="kind" defaultValue="note">
                  {kinds.map(([k, label]) => (
                    <option value={k} key={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              {t("Title")}
              <input name="title" required autoFocus defaultValue={active?.title} onFocus={(e) => e.target.select()} />
            </label>
            <label>
              {t("Notes")}
              <textarea name="body" rows={6} defaultValue={active?.body} />
            </label>
            <div className="modal-actions">
              <button className="button primary">{active ? t("Save changes") : t("Add")}</button>
            </div>
          </form>
        </Modal>
      )}
      {mode === "link" && (
        <Modal title={L("Link to", "Enlazar con")} onClose={close}>
          <form
            className="modal-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!to) return;
              link(from, to, String(new FormData(e.currentTarget).get("label")).trim() || t("related to"));
              close();
            }}
          >
            <p>{at.has(from) && nameOf(at.get(from)!)}</p>
            <label>
              {L("To", "Destino")}
              <select required autoFocus value={to} onChange={(e) => end(e.target.value)}>
                <option value="">{L("Choose", "Elegir")}</option>
                {choices(from).map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.owner !== board.id && p.node ? `${at.get(p.owner)?.label} / ` : ""}
                    {nameOf(p)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {L("Relationship", "Relación")}
              <input name="label" placeholder={t("related to")} />
            </label>
            <div className="modal-actions">
              <button className="button primary" disabled={!to}>
                {t("Connect")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

function freeSpot(points: Point[], wanted: { x: number; y: number }) {
  const spot = { ...wanted };
  while (points.some((p) => p.node && spot.x < p.x + p.w + 20 && p.x < spot.x + 260 && spot.y < p.y + p.h + 20 && p.y < spot.y + 138)) spot.y += 40;
  return spot;
}

/** The whole canvas in small, once it no longer fits. Click or drag in it to move there. */
function Overview({
  points,
  edge,
  view,
  area,
  go,
}: {
  points: Point[];
  edge: { x: number; y: number; X: number; Y: number };
  view: View;
  area: HTMLElement | null;
  go: (fn: (v: View) => View) => void;
}) {
  if (!area || !points.length) return null;
  const [w, h] = [area.clientWidth / view.k, area.clientHeight / view.k];
  const [x, y] = [-view.x / view.k, -view.y / view.k];
  if (edge.x >= x && edge.y >= y && edge.X <= x + w && edge.Y <= y + h) return null;
  const [W, H] = [edge.X - edge.x, edge.Y - edge.y];
  const scale = Math.min(180 / W, 120 / H);
  const jump = (e: React.PointerEvent) => {
    if (!e.buttons) return;
    const box = e.currentTarget.getBoundingClientRect();
    const [cx, cy] = [edge.x + (e.clientX - box.x) / scale, edge.y + (e.clientY - box.y) / scale];
    go((v) => ({ ...v, x: area.clientWidth / 2 - cx * v.k, y: area.clientHeight / 2 - cy * v.k }));
  };
  return (
    <svg
      className="overview"
      aria-hidden="true"
      width={W * scale}
      height={H * scale}
      viewBox={`${edge.x} ${edge.y} ${W} ${H}`}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        jump(e);
      }}
      onPointerMove={jump}
    >
      {points.map((p) => (
        <rect key={p.key} className={p.frame ? "part" : p.node!.kind} x={p.x} y={p.y} width={p.w} height={p.h} />
      ))}
      <rect className="here" x={x} y={y} width={w} height={h} />
    </svg>
  );
}

function Pins({ p, pull, connect }: { p: Point; pull: (e: React.PointerEvent, key: string, reverse: boolean) => void; connect: () => void }) {
  const { L } = useLocale();
  const style = p.frame ? { top: CORD } : undefined;
  return (
    <>
      <i className="pin in" style={style} onPointerDown={(e) => pull(e, p.key, true)} />
      <button
        className="pin out"
        data-pin={p.key}
        style={style}
        aria-label={`${L("Link", "Enlazar")}: ${p.label}`}
        title={L("Drag to another item to link them", "Arrastra hasta otro elemento para enlazarlos")}
        onPointerDown={(e) => pull(e, p.key, false)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          connect();
        }}
      />
    </>
  );
}

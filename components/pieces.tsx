"use client";
import { useEffect, useMemo, useReducer, useRef, useState, type RefObject } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import type { AppData, BoardNode, CanvasRecord, Piece, Reference } from "@/lib/types";
import { dropBoard, dropEdges, dropNodes, returnBoard } from "@/lib/board";
import { fileUrl } from "@/lib/capture";
import { coloursOf } from "@/lib/colours";
import { withExample } from "@/lib/example-piece";
import { measure, sizeOf } from "@/lib/pictures";
import {
  arrangePiece,
  blankPiece,
  COLOURS,
  confine,
  credited,
  cordBetween,
  formats,
  isPiece,
  itemsOf,
  looks,
  settlePiece,
  smallest,
  soundsOf,
  tiesOf,
  type Item,
} from "@/lib/piece";
import { pieceCss } from "@/lib/piece-css";
import { asPage, asPicture, keepBoard } from "@/lib/save-board";
import { clock, CORDS, heardOf, listen, playable } from "@/lib/sound";
import type { DropPoint } from "./canvas";
import { id, Modal, Picks, useLocale } from "./ui";

type Board = CanvasRecord & { piece: Piece };
type Change = (fn: (d: AppData) => AppData) => void;
type Props = {
  data: AppData;
  setData: Change;
  selected: string;
  select: (key: string) => void;
  open: (r: Reference) => void;
  notify: (msg: string, undo?: () => void) => void;
  dropPoint: RefObject<DropPoint | null>;
  addFiles: (files: File[]) => void;
  addLink: (url: string) => void;
};

/** Artworks in progress. Each has one sheet, which can be saved as a visual board. */
export function Pieces(props: Props) {
  const { data, setData, selected, select, notify } = props;
  const { lang, L, t } = useLocale();
  const [creating, create] = useState(false);
  const pieces = (data.canvases || []).filter(isPiece);
  const board = pieces.find((b) => b.id === selected);

  function remove(gone: Board) {
    const before = data;
    if (selected === gone.id) select("");
    setData((d) => dropBoard(d, gone.id));
    notify(L(`“${gone.name}” deleted. What it held stays in your library.`, `«${gone.name}» eliminada. Lo que contenía sigue en tu biblioteca.`), () =>
      setData((d) => returnBoard(d, before, gone.id)),
    );
  }
  function example() {
    const made = withExample(data, lang, L("Rising room (example)", "Sala que sube (ejemplo)"), id);
    // The pictures' sizes decide the layout, so they are read first.
    void measure(made.data.references.filter((r) => r.id.startsWith("example-") && r.image).map((r) => r.image!)).then(() => {
      setData((d) => arrangePiece(withExample(d, lang, L("Rising room (example)", "Sala que sube (ejemplo)"), idsFrom(made.board)).data, made.board));
      select(made.board);
    });
  }
  return (
    <section className="maps pieces">
      <style>{pieceCss}</style>
      {board ? (
        <Editor key={board.id} {...props} board={board} remove={() => remove(board)} />
      ) : (
        <>
          <div className="map-head">
            <h1>{t("Pieces")}</h1>
            <div className="map-actions">
              {!!pieces.length && (
                <button data-example className="button secondary" onClick={example}>
                  {L("Open an example", "Abrir un ejemplo")}
                </button>
              )}
              <button data-new-piece className="button primary" onClick={() => create(true)}>
                <Plus size={16} /> {L("New piece", "Nueva obra")}
              </button>
            </div>
          </div>
          {pieces.length ? (
            <div className="racks">
              {pieces.map((b) => (
                <article key={b.id} data-piece={b.id}>
                  <Small data={data} board={b} />
                  <button className="cover-all" onClick={() => select(b.id)} aria-label={b.name} />
                  <div>
                    <button className="jump" tabIndex={-1} onClick={() => select(b.id)}>
                      {b.name}
                    </button>
                    <button className="icon-button danger" aria-label={`${L("Delete piece", "Eliminar obra")}: ${b.name}`} title={L("Delete this piece", "Eliminar esta obra")} onClick={() => remove(b)}>
                      <Trash2 size={18} />
                    </button>
                  </div>
                  <span>{b.piece.medium}</span>
                </article>
              ))}
            </div>
          ) : (
            <div className="first-piece">
              <p>
                {L(
                  "Working on an artwork? Gather its pictures, sounds, words and colours on one sheet, tie sounds to pictures so that they play, and save it as a visual board to show others.",
                  "¿Trabajas en una obra? Reúne sus imágenes, sonidos, palabras y colores en una hoja, ata sonidos a las imágenes para que suenen, y guárdala como un tablero visual para mostrarla.",
                )}
              </p>
              <button data-example className="button secondary" onClick={example}>
                {L("Open an example", "Abrir un ejemplo")}
              </button>
            </div>
          )}
        </>
      )}
      {creating && (
        <PieceForm
          data={data}
          close={() => create(false)}
          save={(record) => {
            setData((d) => ({ ...d, canvases: [record, ...(d.canvases || [])] }));
            create(false);
            select(record.id);
          }}
        />
      )}
    </section>
  );
}
/** Gives one chosen id first, and new ones after it. React may run a change twice, and both runs must agree on the board. */
const idsFrom = (first: string) => {
  let used = false;
  return () => (used ? id() : ((used = true), first));
};

function PieceForm({ board, data, close, save }: { board?: Board; data: AppData; close: () => void; save: (b: Board) => void }) {
  const { t, L } = useLocale();
  const names = { wide: L("Wide", "Horizontal"), square: L("Square", "Cuadrada"), tall: L("Tall", "Vertical") };
  return (
    <Modal title={board ? t("Edit details") : L("New piece", "Nueva obra")} onClose={close}>
      <form
        className="modal-form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const get = (key: string) => String(f.get(key) || "").trim();
          if (!get("name")) return;
          save({
            ...board,
            id: board?.id || id(),
            name: get("name"),
            projectId: get("project") || undefined,
            piece: { ...(board?.piece || blankPiece), medium: get("medium"), intent: get("intent"), format: get("format") as Piece["format"] },
          });
        }}
      >
        <label>
          {L("Working title", "Título provisional")}
          <input name="name" required pattern=".*\S.*" defaultValue={board?.name} autoFocus />
        </label>
        <label>
          {L("Medium", "Técnica")}
          <input name="medium" defaultValue={board?.piece.medium} placeholder={L("Oil on canvas, dance, sound installation…", "Óleo sobre lienzo, danza, instalación sonora…")} />
        </label>
        <label>
          {L("What it is about", "De qué trata")}
          <textarea name="intent" rows={3} defaultValue={board?.piece.intent} />
        </label>
        <label>
          {L("Sheet", "Hoja")}
          <select name="format" defaultValue={board?.piece.format || "wide"}>
            {(Object.keys(formats) as Piece["format"][]).map((f) => (
              <option key={f} value={f}>
                {names[f]}
              </option>
            ))}
          </select>
        </label>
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
        <div className="modal-actions">
          <button className="button secondary" type="button" onClick={close}>
            {t("Cancel")}
          </button>
          <button className="button primary">{board ? t("Save changes") : L("New piece", "Nueva obra")}</button>
        </div>
      </form>
    </Modal>
  );
}

/** Reads the sizes of pictures and the loudness of sounds that are not known yet, then draws again. */
function useFacts(items: Item[]) {
  const [, again] = useReducer((n: number) => n + 1, 0);
  const pictures = items.filter((i) => i.shape === "picture" && !sizeOf(i.reference!.image!)).map((i) => i.reference!.image!);
  const sounds = items.filter((i) => i.shape === "sound" && !heardOf(i.reference!.file!)).map((i) => i.reference!.file!);
  const key = [...pictures, ...sounds].join("|");
  useEffect(() => {
    let here = true;
    const tell = () => here && again();
    if (pictures.length) void measure(pictures).then(tell);
    void (async () => {
      for (const s of sounds) await listen(s).then(tell, () => {});
    })();
    return () => void (here = false);
  }, [key]);
}

function Small({ data, board }: { data: AppData; board: Board }) {
  const items = itemsOf(data, board);
  useFacts(items);
  return (
    <div className="small-sheet" inert data-format={board.piece.format}>
      <Sheet data={data} board={board} items={items} zoom={300 / formats[board.piece.format].w} />
    </div>
  );
}

const grounds: Record<Piece["look"], string> = { cloth: "/art/cloth.jpg", wall: "/art/plaster.jpg", page: "", darkroom: "" };
/** Small, steady tilts for the taped look. */
const tilt = (n: number) => [-1.1, 0.8, -0.4, 1.3, -0.7, 0.5][n % 6];

function Sheet({
  data,
  board,
  items,
  zoom,
  box,
  each,
  handle,
  swatch,
  drop,
}: {
  data: AppData;
  board: Board;
  items: Item[];
  zoom: number;
  box?: RefObject<HTMLDivElement | null>;
  each?: (i: Item) => React.HTMLAttributes<HTMLElement> & Record<`data-${string}`, unknown>;
  handle?: (i: Item) => React.ReactNode;
  swatch?: (colour: string) => void;
  drop?: (colour: string) => React.ReactNode;
}) {
  const { t, L } = useLocale();
  const { piece } = board;
  const size = formats[piece.format];
  const at = new Map(items.map((i) => [i.key, i]));
  const ties = tiesOf(data, board.id).filter((e) => at.has(e.from) && at.has(e.to));
  const credits = credited(items);
  const ground = grounds[piece.look];
  return (
    <div
      ref={box}
      className="artboard"
      data-look={piece.look}
      data-format={piece.format}
      style={{ width: size.w, zoom, ...(ground ? { "--ground": `url("${ground}")` } : {}) } as React.CSSProperties}
    >
      <div className="field-of-work" style={{ height: size.h }}>
        {items.map((i, n) => {
          const number = i.reference ? credits.indexOf(i.reference) + 1 : 0;
          const tied = soundsOf(items, ties, i.key);
          const { style, ...rest } = each?.(i) || {};
          return (
            <article
              key={i.key}
              data-item={i.key}
              className={`item ${i.shape}${i.node.kind === "question" ? " question" : ""}`}
              data-sound={i.shape === "sound" ? i.key : undefined}
              style={{ left: i.x, top: i.y, width: i.w, height: i.h, fontSize: i.em, "--tilt": `${tilt(n)}deg`, ...style } as React.CSSProperties}
              {...rest}
            >
              {i.shape === "picture" && <img src={fileUrl(i.reference!.image!)} alt={i.reference!.title} draggable={false} />}
              {i.shape === "sound" && <Strung item={i} number={number} />}
              {(i.shape === "slip" || i.shape === "words") && (
                <>
                  <span>{i.shape === "words" ? `“${i.text}”` : i.text}</span>
                  {i.shape === "slip" && i.reference && <small>{i.reference.source || t(i.reference.type)}</small>}
                </>
              )}
              {i.shape === "film" && (
                <>
                  <span>{i.text}</span>
                  <small>{i.film!.site}</small>
                </>
              )}
              {i.film && <RollButton item={i} />}
              {number > 0 && i.shape !== "sound" && <i className="number">{number}</i>}
              {i.shape !== "sound" && !!tied.length && (
                <PlayButton ids={tied} label={`${L("Play the sound of", "Tocar el sonido de")} ${i.reference?.title || i.text}`} />
              )}
              {handle?.(i)}
            </article>
          );
        })}
        <svg className="ties" aria-hidden="true">
          {ties.map((e) => {
            const [a, b] = [at.get(e.from)!, at.get(e.to)!];
            const [p, q] = cordBetween(a, b);
            const sag = Math.min(60, Math.abs(p.x - q.x) * 0.22);
            return (
              <g key={e.id}>
                <path d={`M${p.x} ${p.y}Q${(p.x + q.x) / 2} ${(p.y + q.y) / 2 + sag} ${q.x} ${q.y}`} />
                <circle cx={p.x} cy={p.y} r="8" />
                <circle cx={q.x} cy={q.y} r="8" />
              </g>
            );
          })}
        </svg>
      </div>
      <footer className="plaque">
        <div>
          <h1>{board.name}</h1>
          {piece.medium && <p className="medium">{piece.medium}</p>}
          {piece.intent && <p className="intent">{piece.intent}</p>}
        </div>
        {!!credits.length && (
          <ol>
            {credits.map((r, n) => {
              const who = [r.author, r.source].filter(Boolean).join(", ");
              return (
                <li key={r.id}>
                  <b>{n + 1}</b>
                  {/^https?:/i.test(r.url) ? (
                    <a href={r.url} target="_blank" rel="noreferrer">
                      {r.title}
                    </a>
                  ) : (
                    r.title
                  )}
                  {who && `. ${who}`}
                </li>
              );
            })}
          </ol>
        )}
        {!!piece.palette.length && (
          <ul className="palette">
            {piece.palette.map((c) => (
              <li key={c}>
                <button className="swatch" style={{ background: c }} aria-label={`${L("Copy", "Copiar")} ${c}`} title={L("Copy", "Copiar")} onClick={() => swatch?.(c)} />
                <span>{c.toUpperCase()}</span>
                {drop?.(c)}
              </li>
            ))}
          </ul>
        )}
      </footer>
    </div>
  );
}

function PlayButton({ ids, label }: { ids: string[]; label: string }) {
  return (
    <button type="button" className="play" data-play={ids.join(" ")} aria-label={label}>
      <svg className="go" viewBox="0 0 20 20" aria-hidden="true">
        <path d="M5 2.5v15l12.5-7.5z" />
      </svg>
      <svg className="stop" viewBox="0 0 20 20" aria-hidden="true">
        <path d="M4 3h4.2v14H4zM11.8 3H16v14h-4.2z" />
      </svg>
    </button>
  );
}

function RollButton({ item }: { item: Item }) {
  const { L } = useLocale();
  const { src, link, site, wide } = item.film!;
  const title = item.reference!.title;
  return (
    <button
      type="button"
      className="play roll"
      data-film={src === "file:" ? src + item.key : src}
      data-link={link || undefined}
      data-wide={wide || undefined}
      data-title={title}
      data-away={L(`Open on ${site}`, `Abrir en ${site}`)}
      data-close={L("Close", "Cerrar")}
      aria-label={`${L("Watch", "Ver")} ${title}`}
    >
      <svg className="go" viewBox="0 0 20 20" aria-hidden="true">
        <path d="M5 2.5v15l12.5-7.5z" />
      </svg>
    </button>
  );
}

/** A sound drawn as a quipu: the longer a hanging cord, the louder that moment. */
function Strung({ item, number }: { item: Item; number: number }) {
  const { L } = useLocale();
  const heard = heardOf(item.reference!.file!);
  const title = item.reference!.title;
  const cords = useMemo(() => {
    const step = 400 / CORDS;
    const line = (n: number) => 5 + Math.sin(n / 9) * 2.2;
    const [hang, knots]: string[][] = [[], []];
    (heard?.peaks || Array<number>(CORDS).fill(0.08)).forEach((p, n) => {
      const x = +((n + 0.5) * step).toFixed(1);
      const end = +(line(n) + 5 + p * 58).toFixed(1);
      hang.push(`M${x} ${line(n).toFixed(1)}V${end}`);
      knots.push(`M${x} ${end}v.1`);
    });
    const top = Array.from({ length: CORDS + 1 }, (_, n) => `${n ? "L" : "M"}${(n * step).toFixed(1)} ${line(n - 0.5).toFixed(1)}`).join("");
    return { hang: hang.join(""), knots: knots.join(""), top };
  }, [heard]);
  const drawing = (past: boolean) => (
    <g className={"strung" + (past ? " past" : "")}>
      <path className="top" d={cords.top} />
      <path d={cords.hang} />
      <path className="knot" d={cords.knots} />
    </g>
  );
  return (
    <>
      <PlayButton ids={[item.key]} label={`${L("Play", "Tocar")} ${title}`} />
      <p>
        <span>
          {number > 0 && `${number}  `}
          {title}
        </span>
        <span>{heard && clock(heard.seconds)}</span>
      </p>
      <svg viewBox="0 0 400 74" preserveAspectRatio="none" aria-hidden="true">
        {drawing(false)}
        {drawing(true)}
      </svg>
    </>
  );
}

function Editor({ board, data, setData, open, notify, dropPoint, addFiles, addLink, remove }: Omit<Props, "select" | "selected"> & { board: Board; remove: () => void }) {
  const { t, lang, L } = useLocale();
  const { piece } = board;
  const size = formats[piece.format];
  const frame = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0.6);
  const zoomNow = useRef(zoom);
  zoomNow.current = zoom;
  const [chosen, choose] = useState("");
  const [tying, tie] = useState(false);
  const [dialog, show] = useState<"" | "details" | "refs" | "link" | "note" | "save">("");
  const [picked, pick] = useState<string[]>([]);
  const [saving, setSaving] = useState<"" | "png" | "html">("");
  const [live, setLive] = useState<{ key: string; x: number; y: number; w: number } | null>(null);
  const moved = useRef(false);

  const still = itemsOf(data, board);
  useFacts(still);
  const items = still.map((i) => (live?.key === i.key ? { ...i, ...live, h: (i.h / i.w) * live.w, em: (i.em / i.w) * live.w } : i));
  const active = items.find((i) => i.key === chosen);
  const ties = tiesOf(data, board.id);
  const nameOf = (i: Item) => i.reference?.title || i.text;

  useEffect(() => {
    const fit = () => {
      const width = frame.current?.clientWidth || 0;
      if (width) setZoom(Math.min(width / size.w, Math.max(0.42, (window.innerHeight - 250) / size.h)));
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(frame.current!);
    window.addEventListener("resize", fit);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [size.w, size.h]);
  // The height of a picture is only known once it is read, so places are checked again then.
  const facts = still.map((i) => `${i.key}:${Math.round(i.h)}`).join(" ");
  useEffect(() => setData((d) => settlePiece(d, board.id)), [facts, piece.format]);

  const files = useRef(new Map<string, string>());
  files.current = new Map(still.filter((i) => i.shape === "sound" || i.film?.src === "file:").map((i) => [i.key, fileUrl(i.reference!.file!)]));
  useEffect(() => playable(sheet.current!, (key) => files.current.get(key) || ""), []);

  const toSheet = (x: number, y: number) => {
    const from = sheet.current!.getBoundingClientRect();
    return { x: (x - from.x) / zoomNow.current, y: (y - from.y) / zoomNow.current };
  };
  useEffect(() => {
    dropPoint.current = (p) => {
      if (!p || !sheet.current) return { canvasId: board.id, x: 0, y: 0 };
      const spot = toSheet(p.x, p.y);
      const on = spot.x > 0 && spot.x < size.w && spot.y > 0 && spot.y < size.h;
      return { canvasId: board.id, x: on ? Math.round(spot.x) || 1 : 0, y: on ? Math.round(spot.y) || 1 : 0 };
    };
    return () => void (dropPoint.current = null);
  }, [board.id, size.w, size.h]);

  const patch = (change: Partial<Piece>) =>
    setData((d) => ({ ...d, canvases: d.canvases?.map((b) => (b.id === board.id && b.piece ? { ...b, piece: { ...b.piece, ...change } } : b)) }));
  /** Changes one item. The one just handled comes to the front. */
  const place = (key: string, spot: { x: number; y: number; w: number }) =>
    setData((d) => {
      const node = d.nodes.find((n) => n.id === key);
      return node ? { ...d, nodes: [...d.nodes.filter((n) => n.id !== key), { ...node, ...spot }] } : d;
    });
  function track(e: React.PointerEvent, i: Item, resize: boolean) {
    if (e.button || (!resize && (e.target as Element).closest(".play, a"))) return;
    if (tying) return;
    e.stopPropagation();
    moved.current = false;
    const [x, y] = [e.clientX, e.clientY];
    const next = (ev: PointerEvent) => {
      const [dx, dy] = [(ev.clientX - x) / zoomNow.current, (ev.clientY - y) / zoomNow.current];
      if (!resize) return confine(piece, { ...i, x: i.x + dx, y: i.y + dy });
      const ratio = i.h / i.w;
      const most = Math.min(size.w - i.x, (size.h - i.y) / ratio);
      return { x: i.x, y: i.y, w: Math.round(Math.max(smallest, Math.min(most, i.w + Math.max(dx, dy / ratio)))) };
    };
    const step = (ev: PointerEvent) => {
      if (!moved.current && Math.hypot(ev.clientX - x, ev.clientY - y) < 5) return;
      moved.current = true;
      setLive({ key: i.key, ...next(ev) });
    };
    const stop = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", step);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      setLive(null);
      if (moved.current && ev.type === "pointerup") {
        choose(i.key);
        place(i.key, next(ev));
      }
    };
    window.addEventListener("pointermove", step);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }
  function touch(i: Item) {
    if (!tying || !active) return choose(i.key);
    if (i.key === active.key) return tie(false);
    tie(false);
    const same = (e: { from: string; to: string }) => (e.from === active.key && e.to === i.key) || (e.to === active.key && e.from === i.key);
    if (ties.some(same)) return setData((d) => dropEdges(d, (e) => e.canvasId === board.id && same(e)));
    const edge = { id: id(), canvasId: board.id, from: active.key, to: i.key, label: t("related to") };
    setData((d) => ({ ...d, edges: [...d.edges, edge] }));
    if ((active.shape === "sound") !== (i.shape === "sound"))
      notify(L("Tied. Its play button now plays the sound.", "Atado. Su botón ahora toca el sonido."));
  }
  function press(e: React.KeyboardEvent, i: Item) {
    if (e.target !== e.currentTarget) return;
    const by = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
    if (by) place(i.key, confine(piece, { ...i, x: i.x + by[0], y: i.y + by[1] }));
    else if (e.key === "+" || e.key === "-") {
      const w = Math.max(smallest, i.w * (e.key === "+" ? 1.08 : 0.92));
      place(i.key, confine(piece, { ...i, w, h: (i.h / i.w) * w }));
    } else if (e.key === "Delete") take(i);
    else if (e.key === "Escape") tie(false);
    else if (e.key === "Enter" || e.key === " ") touch(i);
    else return;
    e.preventDefault();
    if (by || e.key === "+" || e.key === "-") {
      choose(i.key);
      // Coming to the front moves the element, which would lose the keyboard's place.
      requestAnimationFrame(() => sheet.current?.querySelector<HTMLElement>(`[data-item="${i.key}"]`)?.focus());
    }
  }
  function take(i: Item) {
    const gone = data.nodes.filter((n) => n.id === i.key);
    const cut = data.edges.filter((e) => e.from === i.key || e.to === i.key);
    setData((d) => dropNodes(d, (n) => n.id === i.key));
    choose("");
    tie(false);
    notify(L("Removed from the sheet", "Quitado de la hoja"), () => setData((d) => ({ ...d, nodes: [...d.nodes, ...gone], edges: [...d.edges, ...cut] })));
  }
  function arrange() {
    const was = new Map(data.nodes.filter((n) => n.canvasId === board.id).map((n) => [n.id, n]));
    setData((d) => arrangePiece(d, board.id));
    notify(L("Arranged", "Ordenado"), () =>
      setData((d) => ({ ...d, nodes: d.nodes.map((n) => (was.has(n.id) ? { ...n, x: was.get(n.id)!.x, y: was.get(n.id)!.y, w: was.get(n.id)!.w } : n)) })),
    );
  }
  async function colours(from?: Item) {
    const pictures = (from ? [from] : items).filter((i) => i.shape === "picture").map((i) => i.reference!.image!);
    const found = await coloursOf(pictures, from ? 3 : 6);
    if (!found.length) return notify(L("The colours could not be read", "No se pudieron leer los colores"));
    const was = piece.palette;
    patch({ palette: from ? Array.from(new Set([...was, ...found])).slice(-COLOURS) : found });
    if (was.length) notify(L("Palette changed", "Paleta cambiada"), () => patch({ palette: was }));
  }
  function addReferences(ids: string[]) {
    const made = new Date().toISOString();
    setData((d) => ({
      ...d,
      references: board.projectId
        ? d.references.map((r) => (ids.includes(r.id) && !r.projectIds.includes(board.projectId!) ? { ...r, projectIds: [...r.projectIds, board.projectId!] } : r))
        : d.references,
      nodes: [
        ...d.nodes,
        ...ids.map((r) => ({ id: id(), canvasId: board.id, kind: "reference" as const, referenceId: r, title: d.references.find((x) => x.id === r)?.title || "", createdAt: made, x: 0, y: 0 })),
      ],
    }));
    pick([]);
    show("");
  }
  async function save(kind: "png" | "html") {
    setSaving(kind);
    try {
      let left: string[] = [];
      let blob: Blob;
      if (kind === "png") blob = await asPicture(sheet.current!);
      else {
        const page = await asPage(sheet.current!, board.name, lang, Array.from(files.current, ([key, url]) => ({ id: key, url })));
        [blob, left] = [page.blob, page.left];
      }
      if (await keepBoard(board.name, kind, blob)) {
        show("");
        notify(
          left.length
            ? L(`Board saved without ${left.length} sound(s) or video(s) that are over 25 MB or missing.`, `Tablero guardado sin ${left.length} sonido(s) o video(s) que pasan de 25 MB o faltan.`)
            : L("Board saved", "Tablero guardado"),
        );
      }
    } catch {
      notify(L("The board could not be saved.", "No se pudo guardar el tablero."));
    } finally {
      setSaving("");
    }
  }

  const lookNames = { cloth: L("Cloth", "Tela"), wall: L("Studio wall", "Pared"), page: L("Page", "Página"), darkroom: L("Darkroom", "Cuarto oscuro") };
  const own = new Set(still.map((i) => i.reference?.id));
  const refs = data.references.filter((r) => !own.has(r.id)).sort((a, b) => +(b.type === "image" || b.type === "audio") - +(a.type === "image" || a.type === "audio"));
  const hasPictures = items.some((i) => i.shape === "picture");
  const kinds: [BoardNode["kind"], string][] = [
    ["note", L("Note", "Nota")],
    ["question", L("Question", "Pregunta")],
  ];
  return (
    <>
      <div className="map-head">
        <div className="map-title">
          <h1>
            <button className="jump" title={L("Rename or change", "Cambiar nombre o detalles")} onClick={() => show("details")}>
              {board.name}
              <Pencil size={16} aria-hidden="true" />
            </button>
          </h1>
          <button className="icon-button danger" data-delete-piece aria-label={`${L("Delete piece", "Eliminar obra")}: ${board.name}`} title={L("Delete this piece", "Eliminar esta obra")} onClick={remove}>
            <Trash2 size={19} />
          </button>
        </div>
        <div className="map-actions">
          <label className="button secondary upload-label">
            {L("Add files", "Añadir archivos")}
            <input
              type="file"
              multiple
              accept="image/*,audio/*,video/*,.pdf"
              data-piece-files
              onChange={(e) => {
                addFiles(Array.from(e.currentTarget.files || []));
                e.currentTarget.value = "";
              }}
            />
          </label>
          <button data-add-link className="button secondary" onClick={() => show("link")}>
            {L("Add video or link", "Añadir video o enlace")}
          </button>
          <button data-add-reference className="button secondary" onClick={() => show("refs")}>
            {L("From my library", "De mi biblioteca")}
          </button>
          <button data-add-note className="button secondary" onClick={() => (choose(""), show("note"))}>
            {L("Add note", "Añadir nota")}
          </button>
          <button data-save-board className="button primary" disabled={!items.length} onClick={() => (choose(""), tie(false), show("save"))}>
            {L("Save as a board", "Guardar como tablero")}
          </button>
        </div>
      </div>
      <div className="easel">
        {active ? (
          <>
            {tying ? (
              <strong role="status">{L("Now choose what to tie it to.", "Ahora elige a qué atarlo.")}</strong>
            ) : (
              <strong>{nameOf(active)}</strong>
            )}
            <button data-tie className="text-button" onClick={() => tie(!tying)}>
              {tying ? t("Cancel") : L("Tie to…", "Atar a…")}
            </button>
            {!tying && (
              <>
                <button className="text-button" onClick={() => (active.reference ? open(active.reference) : show("note"))}>
                  {active.reference ? L("Open", "Abrir") : t("Edit")}
                </button>
                {active.shape === "picture" && (
                  <button data-take-colours className="text-button" onClick={() => void colours(active)}>
                    {L("Take its colours", "Tomar sus colores")}
                  </button>
                )}
                <button
                  className="text-button"
                  onClick={() => setData((d) => ({ ...d, nodes: [...d.nodes.filter((n) => n.id === active.key), ...d.nodes.filter((n) => n.id !== active.key)] }))}
                >
                  {L("Send to back", "Enviar atrás")}
                </button>
                <button data-take className="text-button" onClick={() => take(active)}>
                  {t("Remove")}
                </button>
              </>
            )}
          </>
        ) : (
          <>
            <div className="segmented" role="group" aria-label={L("Look of the sheet", "Aspecto de la hoja")}>
              {looks.map((k) => (
                <button key={k} data-look-choice={k} aria-pressed={piece.look === k} onClick={() => patch({ look: k })}>
                  {lookNames[k]}
                </button>
              ))}
            </div>
            {items.length > 1 && (
              <button data-arrange className="text-button" onClick={arrange}>
                {L("Arrange", "Ordenar")}
              </button>
            )}
            {hasPictures && (
              <button data-colours className="text-button" onClick={() => void colours()}>
                {L("Palette from the pictures", "Paleta de las imágenes")}
              </button>
            )}
          </>
        )}
      </div>
      <div ref={frame} className="stand" onPointerDown={(e) => !(e.target as Element).closest(".item, .plaque") && (choose(""), tie(false))}>
        <Sheet
          data={data}
          board={board}
          items={items}
          zoom={zoom}
          box={sheet}
          each={(i) => ({
            tabIndex: 0,
            role: "group",
            "aria-label": nameOf(i),
            "data-chosen": i.key === chosen || undefined,
            onPointerDown: (e) => track(e, i, false),
            onClick: (e) => !moved.current && !(e.target as Element).closest(".play, [data-tool]") && touch(i),
            onDoubleClick: (e) => {
              if ((e.target as Element).closest(".play, [data-tool]")) return;
              if (i.reference) open(i.reference);
              else show("note");
            },
            onKeyDown: (e) => press(e, i),
          })}
          handle={(i) => i.key === chosen && !tying && <i data-tool className="grip" title={L("Drag to resize", "Arrastra para cambiar el tamaño")} onPointerDown={(e) => track(e, i, true)} />}
          swatch={(c) =>
            navigator.clipboard.writeText(c.toUpperCase()).then(
              () => notify(`${L("Copied", "Copiado")}: ${c.toUpperCase()}`),
              () => notify(L("Could not copy", "No se pudo copiar")),
            )
          }
          drop={(c) => (
            <button data-tool className="unswatch" aria-label={`${t("Remove")} ${c}`} onClick={() => patch({ palette: piece.palette.filter((x) => x !== c) })}>
              <X size={22} />
            </button>
          )}
        />
        {!items.length && <p className="stand-empty">{L("Drop pictures, sounds, videos, links or text here.", "Suelta aquí imágenes, sonidos, videos, enlaces o texto.")}</p>}
      </div>
      {dialog === "details" && (
        <PieceForm
          board={board}
          data={data}
          close={() => show("")}
          save={(record) => {
            setData((d) => ({ ...d, canvases: d.canvases?.map((b) => (b.id === board.id ? record : b)) }));
            show("");
          }}
        />
      )}
      {dialog === "link" && (
        <Modal title={L("Add video or link", "Añadir video o enlace")} onClose={() => show("")}>
          <form
            className="modal-form"
            onSubmit={(e) => {
              e.preventDefault();
              const typed = String(new FormData(e.currentTarget).get("url")).trim();
              const url = /^https?:/i.test(typed) ? typed : `https://${typed}`;
              if (!URL.canParse(url) || !new URL(url).hostname.includes(".")) return notify(L("This is not a web address.", "Esto no es una dirección web."));
              addLink(url);
              show("");
            }}
          >
            <label>
              {L("Web address", "Dirección web")}
              <input name="url" required autoFocus inputMode="url" placeholder="https://" />
            </label>
            <p>
              {L(
                "YouTube, Vimeo, Instagram and TikTok videos play here, with a connection. Private ones may not. Other links are kept as a picture of the page.",
                "Los videos de YouTube, Vimeo, Instagram y TikTok se ven aquí, con conexión. Los privados quizá no. Otros enlaces quedan como una imagen de la página.",
              )}
            </p>
            <div className="modal-actions">
              <button className="button primary">{t("Add")}</button>
            </div>
          </form>
        </Modal>
      )}
      {dialog === "refs" && (
        <Modal title={L("From my library", "De mi biblioteca")} onClose={() => show("")}>
          <div className="modal-form">
            <Picks items={refs} selected={picked} change={pick} />
            <div className="modal-actions">
              <button className="button secondary" onClick={() => show("")}>
                {t("Cancel")}
              </button>
              <button className="button primary" disabled={!picked.length} onClick={() => addReferences(picked)}>
                {t("Add")} ({picked.length})
              </button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === "note" && (
        <Modal title={active ? t("Edit") : L("Add note", "Añadir nota")} onClose={() => show("")}>
          <form
            className="modal-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const title = String(f.get("title")).trim();
              const kind = f.get("kind") as BoardNode["kind"];
              if (!title) return;
              setData((d) => ({
                ...d,
                nodes: active
                  ? d.nodes.map((n) => (n.id === active.key ? { ...n, title, kind, body: undefined } : n))
                  : [...d.nodes, { id: id(), canvasId: board.id, kind, title, x: 0, y: 0, createdAt: new Date().toISOString() }],
              }));
              show("");
            }}
          >
            <label>
              {L("Type", "Tipo")}
              <select name="kind" defaultValue={active?.node.kind || "note"}>
                {kinds.map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {L("Text", "Texto")}
              <textarea name="title" required autoFocus rows={4} defaultValue={active?.text} />
            </label>
            <div className="modal-actions">
              <button className="button primary">{active ? t("Save changes") : t("Add")}</button>
            </div>
          </form>
        </Modal>
      )}
      {dialog === "save" && (
        <Modal title={L("Save as a board", "Guardar como tablero")} onClose={() => !saving && show("")}>
          <div className="modal-form ways">
            <button data-save="html" disabled={!!saving} onClick={() => void save("html")}>
              <strong>{saving === "html" ? L("Saving…", "Guardando…") : L("Page that plays", "Página que suena")}</strong>
              <span>
                {L(
                  "One file with the pictures, sounds and video files inside. It opens in any browser, also offline. Videos from websites need a connection. Clicking a picture plays the sounds tied to it.",
                  "Un archivo con las imágenes, los sonidos y tus archivos de video dentro. Se abre en cualquier navegador, también sin conexión. Los videos de sitios web necesitan conexión. Al pulsar una imagen suenan los sonidos atados a ella.",
                )}
              </span>
            </button>
            <button data-save="png" disabled={!!saving} onClick={() => void save("png")}>
              <strong>{saving === "png" ? L("Saving…", "Guardando…") : L("Picture (PNG)", "Imagen (PNG)")}</strong>
              <span>{L("For printing, a portfolio or an application.", "Para imprimir, un portafolio o una convocatoria.")}</span>
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

import { type ReactNode, useEffect, useRef, useState } from "react";
import { Star, Trash2 } from "lucide-react";
import { repeats } from "@/lib/capture";
import { measure, sizeOf } from "@/lib/pictures";
import { isWeb, keepPicture, thumbnailFor } from "@/lib/thumbnails";
import type { Project, Reference, RefType } from "@/lib/types";
import { Cover } from "./thumbs";
import { useLocale } from "./ui";

export const views = ["desk", "sheet", "shelves", "list"] as const;
export type View = (typeof views)[number];
type Render = (r: Reference) => ReactNode;

export function ReferenceCard({
  r,
  projects,
  onEdit,
  onFav,
  onDelete,
}: {
  r: Reference;
  projects: Project[];
  onEdit: () => void;
  onFav: () => void;
  onDelete: () => void;
}) {
  const { t, day } = useLocale();
  const names = projects.filter((p) => r.projectIds.includes(p.id)).map((p) => p.name);
  const text = r.description || r.notes;
  return (
    <article className="reference-card" data-favorite={r.favorite || undefined}>
      <Cover r={r} onOpen={onEdit} />
      <div className="reference-body">
        <button data-clip={r.id} className="reference-title" onClick={onEdit}>
          {r.source && <b>{t(r.source)} </b>}
          {r.title}
        </button>
        <small>{[t(r.type), r.author, day(r.createdAt)].filter(Boolean).join(", ")}</small>
        {!repeats(r.title, text) && <p>{text}</p>}
        {!!names.length && <small className="in-projects">{names.join(" + ")}</small>}
      </div>
      <div className="reference-actions">
        <button className="icon-button" aria-pressed={r.favorite} aria-label={`${t("Favorites")}: ${r.title}`} onClick={onFav}>
          <Star size={17} fill={r.favorite ? "currentColor" : "none"} />
        </button>
        <button
          className="icon-button danger"
          aria-label={`${t("Delete from My Library")}: ${r.title}`}
          title={t("Delete from My Library")}
          onClick={onDelete}
        >
          <Trash2 size={17} />
        </button>
      </div>
      <svg className="pencil" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d="M71 8C48 1 18 7 7 29-4 55 10 86 42 94c29 7 53-13 54-43C97 24 75 6 43 7" />
      </svg>
    </article>
  );
}

// Height over width of each thumbnail, so a paper stays tall and a film wide.
const shape: Record<RefType, number> = {
  passage: 0.56,
  website: 0.63,
  article: 0.7,
  publication: 1.18,
  image: 0.95,
  video: 0.5625,
  audio: 0.66,
  pdf: 1.25,
  other: 0.8,
};
const LEAD = 0.72;
const between = (low: number, value: number, high: number) => Math.max(low, Math.min(high, value));

/** The real proportions of each picture, so nothing is cut off. Until they are known, the shape of its kind. */
export function useShapes(items: Reference[]) {
  const [, redraw] = useState(0);
  useEffect(() => {
    let here = true;
    const fresh = Array.from(new Set(items.map((r) => r.image || ""))).filter((x) => x && !sizeOf(x));
    if (fresh.length) void measure(fresh).then(() => here && redraw((n) => n + 1));
    return () => void (here = false);
  }, [items]);
  return (r: Reference, tallest = 1.35) => {
    const size = r.image && sizeOf(r.image);
    return between(0.4, size ? size[1] / size[0] : (shape[r.type] ?? shape.other), tallest);
  };
}
const CAPTION = 84; // about how much room the words under a thumbnail take
const GAP = 24;

/** The newest item large, the others around it in columns, each in the shape of its kind. */
export function Desk({ items, render }: { items: Reference[]; render: Render }) {
  const box = useRef<HTMLDivElement>(null);
  const shapeOf = useShapes(items);
  const [width, measure] = useState(1100);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => measure(e.contentRect.width));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const n = width > 900 ? 4 : width > 640 ? 3 : width > 420 ? 2 : 1;
  const wide = Math.min(2, n);
  const column = (width - GAP * (n - 1)) / n;
  const [lead, ...others] = items;
  const leadShape = lead?.image ? shapeOf(lead, 0.95) : LEAD;
  const columns = Array.from({ length: n }, (_, i) => ({
    height: i < wide ? (column * wide + GAP) * leadShape + 190 : 0,
    items: [] as Reference[],
  }));
  for (const r of others) {
    const to = columns.reduce((a, b) => (b.height < a.height ? b : a));
    to.items.push(r);
    to.height += column * shapeOf(r) + CAPTION + GAP;
  }
  const draw = (c: (typeof columns)[number], i: number) => (
    <div key={i}>
      {c.items.map((r) => (
        <div key={r.id} style={{ "--shape": shapeOf(r) } as React.CSSProperties}>
          {render(r)}
        </div>
      ))}
    </div>
  );
  return (
    <div className="desk" ref={box}>
      <div style={{ flex: wide }}>
        <div className="lead-item" style={{ "--shape": leadShape } as React.CSSProperties}>
          {lead && render(lead)}
        </div>
        <div className="columns">{columns.slice(0, wide).map(draw)}</div>
      </div>
      {n > wide && (
        <div className="columns" style={{ flex: n - wide }}>
          {columns.slice(wide).map(draw)}
        </div>
      )}
    </div>
  );
}

/** One colour band per project, with its items lined up on it. */
export function Shelves({
  items,
  projects,
  render,
  onProject,
}: {
  items: Reference[];
  projects: Project[];
  render: Render;
  onProject: (id: string) => void;
}) {
  const { t } = useLocale();
  const shapeOf = useShapes(items);
  const line = (list: Reference[]) =>
    list.map((r) => (
      <div key={r.id} style={{ "--shape": shapeOf(r, 1.2) } as React.CSSProperties}>
        {render(r)}
      </div>
    ));
  const loose = items.filter((r) => !projects.some((p) => r.projectIds.includes(p.id)));
  const bands = projects.map((p, i) => ({ p, i, items: items.filter((r) => r.projectIds.includes(p.id)) })).filter((b) => b.items.length);
  return (
    <div className="shelves">
      {bands.map(({ p, i, items }) => (
        <section key={p.id} data-tone={i % 5}>
          <h2>
            <button className="jump" onClick={() => onProject(p.id)}>
              {p.name}
            </button>
          </h2>
          <div>{line(items)}</div>
        </section>
      ))}
      {!!loose.length && (
        <section>
          <h2>{t("No project")}</h2>
          <div>{line(loose)}</div>
        </section>
      )}
    </div>
  );
}

export type Picture = { image?: string; noImage?: boolean };
/** In the reference dialog: where the thumbnail comes from. */
export function PictureField({
  r,
  value,
  onChange,
}: {
  r: Reference;
  value: Picture;
  onChange: (p: Picture) => void;
}) {
  const { L } = useLocale();
  const [state, tell] = useState<"" | "busy" | "none">("");
  async function get(work: Promise<string>) {
    tell("busy");
    const image = await work.catch(() => "");
    tell(image ? "" : "none");
    if (image) onChange({ image });
  }
  const online = isWeb(r.url) && URL.canParse(r.url);
  const say = {
    "": "",
    busy: L("Getting the picture…", "Buscando la imagen…"),
    none: L("No picture came back. Try another option.", "No se obtuvo ninguna imagen. Prueba otra opción."),
  }[state];
  return (
    <div className="picture-field">
      <Cover r={{ ...r, ...value, image: value.image }} />
      <div>
        <strong>{L("Thumbnail", "Miniatura")}</strong>
        <div className="picture-options">
          {online && (
            <>
              <button type="button" className="text-button" disabled={state === "busy"} onClick={() => get(thumbnailFor(r, "site"))}>
                {L("Use the site's picture", "Usar la imagen del sitio")}
              </button>
              <button type="button" className="text-button" disabled={state === "busy"} onClick={() => get(thumbnailFor(r, "page"))}>
                {L("Take a screenshot of the page", "Capturar la página")}
              </button>
            </>
          )}
          <label className="text-button upload-label">
            {L("Choose a picture", "Elegir una imagen")}
            <input
              data-picture
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                if (file) void get(keepPicture(file));
                e.currentTarget.value = "";
              }}
            />
          </label>
          {value.image && (
            <button type="button" className="text-button" onClick={() => onChange({ noImage: true })}>
              {L("Remove it", "Quitarla")}
            </button>
          )}
        </div>
        <small role="status">{say}</small>
      </div>
    </div>
  );
}

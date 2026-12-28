import { useState } from "react";
import { Check } from "lucide-react";
import mark from "@/build/mark.json";
import { fileUrl, host, shorten } from "@/lib/capture";
import type { Project, Reference } from "@/lib/types";
import { useLocale } from "./ui";

/** The thumbnail of the website or file. Until there is one, its name or its words stand in. */
export function Cover({ r, onOpen }: { r: Reference; onOpen?: () => void }) {
  const { t } = useLocale();
  const [broken, breaks] = useState("");
  const extension = /\.([a-z0-9]+)$/.exec(r.file || "")?.[1]?.toUpperCase();
  const words =
    r.type === "passage" ? `“${shorten(r.notes || r.title, 120)}”` : extension || host(r.url) || t(r.source) || t(r.type);
  return (
    <div className={"cover " + r.type} onClick={onOpen} aria-hidden="true">
      {r.image && broken !== r.image ? (
        <img src={fileUrl(r.image)} alt="" loading="lazy" decoding="async" draggable={false} onError={() => breaks(r.image!)} />
      ) : (
        <>
          <span>{words}</span>
          <b>{extension || words.replace(/[^\p{L}\p{N}]/gu, "").charAt(0).toUpperCase()}</b>
        </>
      )}
    </div>
  );
}

/** Up to five thumbnails that stand for a project, a collection or a canvas. */
export function Mosaic({ items }: { items: Reference[] }) {
  const shown = [...items].sort((a, b) => +!!b.image - +!!a.image).slice(0, 5);
  return (
    <div className="mosaic" data-n={shown.length}>
      {shown.map((r) => (
        <Cover key={r.id} r={r} />
      ))}
    </div>
  );
}

/** The handwritten net. The small one has no gaps at the crossings, which would blur. */
export function Mark({ small }: { small?: boolean }) {
  return (
    <svg className="mark" viewBox="0 0 32 32" aria-hidden="true">
      <path fillRule="evenodd" d={small ? mark.small : mark.path} />
    </svg>
  );
}

/** Which reference belongs to which project. */
export function Belongs({
  references,
  projects,
  onOpen,
  onProject,
  onToggle,
}: {
  references: Reference[];
  projects: Project[];
  onOpen: (r: Reference) => void;
  onProject: (id: string) => void;
  onToggle: (reference: string, project: string) => void;
}) {
  const { t, L } = useLocale();
  return (
    <div className="belongs-scroll">
      <table className="belongs">
        <thead>
          <tr>
            <th scope="col">
              <span className="sr">{L("Reference", "Referencia")}</span>
            </th>
            {projects.map((p) => (
              <th scope="col" key={p.id}>
                <button className="jump" onClick={() => onProject(p.id)}>
                  {p.name}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {references.map((r) => (
            <tr key={r.id}>
              <th scope="row">
                <div>
                  <Cover r={r} onOpen={() => onOpen(r)} />
                  <span>
                    <button className="jump" onClick={() => onOpen(r)}>
                      {r.title}
                    </button>
                    <small>{r.source ? t(r.source) : t(r.type)}</small>
                  </span>
                </div>
              </th>
              {projects.map((p) => {
                const inside = r.projectIds.includes(p.id);
                const state = inside ? L("in this project", "en este proyecto") : L("not in this project", "fuera de este proyecto");
                return (
                  <td key={p.id}>
                    <button
                      className="crossing"
                      aria-pressed={inside}
                      aria-label={`${r.title}, ${p.name}: ${state}`}
                      title={`${p.name}: ${state}`}
                      onClick={() => onToggle(r.id, p.id)}
                    >
                      <i>{inside && <Check size={18} strokeWidth={3} />}</i>
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

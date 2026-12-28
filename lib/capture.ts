import { dropNodes } from "./board";
import { keptUrl } from "./browser-files";
import type { AppData, Reference, RefType } from "./types";

/** One saved item from the browser, or an undo for one. */
export type Capture = {
  id: string;
  undo?: string;
  kind?: "text" | "link" | "image" | "video" | "audio" | "page";
  type?: string;
  url?: string;
  title?: string;
  text?: string;
  description?: string;
  author?: string;
  note?: string;
  target?: string;
  createdAt?: string;
  image?: string;
};

const types: RefType[] = [
  "passage",
  "website",
  "article",
  "image",
  "video",
  "pdf",
  "audio",
  "publication",
  "other",
];
/** Pictures of the sample items ship with the app; the rest are in the Files folder. */
export const fileUrl = (stored: string) =>
  stored.startsWith("/art/") ? stored : keptUrl(stored) || `app://files/${encodeURIComponent(stored)}`;

export function shorten(text: string, max = 90) {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" ") > max / 2 ? cut.lastIndexOf(" ") : max)}…`;
}
export function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
/** A readable name for a bare address: "example.org / tide tables". */
function nameOf(url: string) {
  try {
    const last = new URL(url).pathname.split("/").filter(Boolean).pop() || "";
    const words = decodeURIComponent(last)
      .replace(/\.[a-z0-9]{1,5}$/i, "")
      .replace(/[-_+]+/g, " ")
      .trim();
    return words && !/^\d+$/.test(words) ? `${host(url)} / ${words}` : host(url);
  } catch {
    return url;
  }
}
export const same = (url: string) => url.replace(/#.*$/, "").replace(/\/$/, "");

export function toReference(c: Capture): Reference {
  const url = c.url || "";
  const text = (c.text || "").trim();
  return {
    id: c.id,
    title: shorten(c.title || (c.kind === "text" ? text : nameOf(url)) || url, 160),
    url,
    type: types.includes(c.type as RefType)
      ? (c.type as RefType)
      : c.kind === "text"
        ? "passage"
        : "website",
    description: c.description || "",
    notes: [text, c.note].filter(Boolean).join("\n\n"),
    tags: [],
    projectIds: [],
    collectionIds: [],
    favorite: false,
    createdAt: c.createdAt || new Date().toISOString(),
    author: c.author || "",
    source: host(url),
    ...(c.image ? { image: c.image } : {}),
  };
}

const newId = () => crypto.randomUUID();

/** True when a text only repeats its title, as a saved passage does. */
export const repeats = (title: string, text: string) =>
  !!title && text.replace(/\s+/g, " ").trim().startsWith(title.replace(/…$/, "").trim());

/** Deletes references everywhere: collections, canvases and links too. */
export function dropReferences(data: AppData, gone: (r: Reference) => boolean): AppData {
  const ids = new Set(data.references.filter(gone).map((r) => r.id));
  if (!ids.size) return data;
  return {
    ...dropNodes(data, (n) => ids.has(n.referenceId || "")),
    references: data.references.filter((r) => !ids.has(r.id)),
    collections: data.collections.map((c) => ({ ...c, referenceIds: c.referenceIds.filter((x) => !ids.has(x)) })),
  };
}

/** Adds references, and places them on a canvas or in a project when one is given. */
export function addReferences(
  data: AppData,
  list: Reference[],
  to: { projectId?: string; canvasId?: string; x?: number; y?: number } = {},
): AppData {
  const projectId = to.projectId || data.canvases?.find((b) => b.id === to.canvasId)?.projectId;
  return {
    ...data,
    references: [...list.map((r) => (projectId ? { ...r, projectIds: [projectId] } : r)), ...data.references],
    nodes: to.canvasId
      ? [
          ...data.nodes,
          ...list.map((r, i) => ({
            id: newId(),
            canvasId: to.canvasId,
            kind: "reference" as const,
            referenceId: r.id,
            title: r.title,
            createdAt: new Date().toISOString(),
            x: to.x ? to.x + (i % 3) * 264 : 0,
            y: to.x ? (to.y || 0) + Math.floor(i / 3) * 240 : 0,
          })),
        ]
      : data.nodes,
  };
}

/** Adds browser items to the workspace. Safe to run twice with the same items. */
export function mergeCaptures(data: AppData, list: Capture[]): AppData {
  let next = data;
  for (const c of list) {
    if (c.undo) {
      next = dropReferences(next, (r) => r.id === c.undo);
      continue;
    }
    if (next.references.some((r) => r.id === c.id)) continue;
    const incoming = toReference(c);
    // The same page saved twice stays one reference. Passages and pictures are always kept.
    const known =
      ["page", "link", "video", "audio"].includes(c.kind || "") &&
      next.references.find(
        (r) => r.type !== "passage" && r.type !== "image" && r.url && same(r.url) === same(incoming.url),
      );
    const canvas = c.target?.startsWith("c:")
      ? next.canvases?.find((b) => b.id === c.target!.slice(2))
      : undefined;
    const projectId = canvas
      ? canvas.projectId
      : c.target?.startsWith("p:") && next.projects.some((p) => p.id === c.target!.slice(2))
        ? c.target.slice(2)
        : undefined;
    const reference: Reference = known
      ? {
          ...known,
          notes: c.note && !known.notes.includes(c.note) ? [known.notes, c.note].filter(Boolean).join("\n\n") : known.notes,
          image: known.image || incoming.image,
        }
      : incoming;
    if (projectId && !reference.projectIds.includes(projectId))
      reference.projectIds = [...reference.projectIds, projectId];
    next = {
      ...next,
      references: [reference, ...next.references.filter((r) => r.id !== reference.id)],
      nodes:
        canvas && !next.nodes.some((n) => n.canvasId === canvas.id && n.referenceId === reference.id)
          ? [
              ...next.nodes,
              {
                id: newId(),
                canvasId: canvas.id,
                kind: "reference",
                referenceId: reference.id,
                title: reference.title,
                createdAt: new Date().toISOString(),
                x: 0,
                y: 0,
              },
            ]
          : next.nodes,
    };
  }
  return next;
}

const byExtension: [RegExp, RefType][] = [
  [/\.(png|jpe?g|webp|gif|avif|bmp|svg|tiff?|heic)$/i, "image"],
  [/\.(mp4|mov|webm|mkv|avi|m4v)$/i, "video"],
  [/\.(mp3|wav|m4a|ogg|flac|aac)$/i, "audio"],
  [/\.pdf$/i, "pdf"],
];
export function fileReference(name: string, stored: string): Reference {
  const type = byExtension.find(([re]) => re.test(name))?.[1] || "other";
  return {
    ...toReference({ id: newId(), title: name.replace(/\.[^.]+$/, ""), type }),
    source: "",
    file: stored,
    ...(/\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(name) ? { image: stored } : {}),
  };
}

/** Reads what was dropped on the window or pasted: files first, then an address, then text. */
export function fromTransfer(t: DataTransfer): { files: File[]; capture?: Capture } {
  const files = Array.from(t.files);
  const text = t.getData("text/plain").trim();
  const html = t.getData("text/html");
  const lines = t.getData("text/uri-list").split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
  const url = lines[0] || (/^https?:\/\/\S+$/i.test(text) ? text : "");
  if (files.length) return { files };
  if (/^https?:\/\//i.test(url)) {
    const label = html ? new DOMParser().parseFromString(html, "text/html").querySelector("a")?.textContent?.trim() : "";
    return {
      files,
      capture: {
        id: newId(),
        kind: "link",
        type: /\.pdf($|[?#])/i.test(url) ? "pdf" : "website",
        url,
        title: label && !/^https?:/i.test(label) ? label : "",
      },
    };
  }
  return { files, ...(text ? { capture: { id: newId(), kind: "text" as const, type: "passage", text } } : {}) };
}

import type { AppData, Piece, Reference } from "./types";
import type { Capture } from "./capture";
import { emptyData } from "./types";
import { keepFile, openKept } from "./browser-files";
import { formats, looks } from "./piece";

export const STORE = "entrama-studio-v1";
const SEEDED = `${STORE}-showcase-seeded-v1`;

export type Notice = "restored-backup" | "unreadable" | null;
export type SaveState = "saved" | "failed";
type Loaded = { text: string | null; notice: Notice; firstRun: boolean };
export type Bridge = {
  platform: string;
  version: string;
  load: () => Promise<Loaded>;
  save: (text: string) => Promise<boolean>;
  backup: (reason: string) => Promise<boolean>;
  openDataFolder: () => Promise<void>;
  inbox: () => Promise<Capture[]>;
  inboxDone: (ids: string[]) => Promise<void>;
  onInbox: (run: () => void) => () => void;
  setTargets: (list: { id: string; name: string }[]) => Promise<void>;
  browser: () => Promise<{ listening: boolean; lastSeen: number }>;
  onBrowser: (run: () => void) => () => void;
  showExtension: () => Promise<string>;
  addFile: (file: File) => Promise<{ stored: string; size: number }>;
  storage: (free?: boolean) => Promise<{ files: number; backups: number; cache: number }>;
  /** Gives back the memory of pictures that are no longer on the page. */
  letGo: () => void;
  thumbnail: (wanted: { url?: string; file?: string; how?: "site" | "page" }) => Promise<{ type: string; bytes: Uint8Array } | null>;
  about: (url: string) => Promise<{ title: string; author: string } | null>;
  openFile: (stored: string) => Promise<boolean>;
  saveBoard: (name: string, kind: "png" | "html", bytes: Uint8Array) => Promise<boolean>;
  saveDocument: (name: string, text: string) => Promise<boolean>;
};
declare global {
  interface Window {
    entrama?: Bridge;
  }
}

const str = (v: unknown, fallback = "") =>
  typeof v === "string" ? v : fallback;
const strs = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
const rows = (v: unknown): any[] =>
  Array.isArray(v)
    ? v.filter((x) => x && typeof x === "object" && typeof x.id === "string")
    : [];

const asPiece = (p: any): Piece => ({
  look: looks.find((x) => x === p.look) || "cloth",
  format: Object.hasOwn(formats, str(p.format)) ? p.format : "wide",
  medium: str(p.medium),
  intent: str(p.intent),
  palette: strs(p.palette).filter((c) => /^#[0-9a-f]{6}$/i.test(c)),
});

/** Returns a safe workspace, or null when the value is not a workspace at all. */
export function parseWorkspace(value: any): AppData | null {
  if (
    !value ||
    !Array.isArray(value.references) ||
    !Array.isArray(value.projects) ||
    !Array.isArray(value.collections)
  )
    return null;
  return {
    ...value,
    references: rows(value.references).map((r) => ({
      ...r,
      title: str(r.title, "Untitled"),
      url: str(r.url),
      type: str(r.type, "other") as Reference["type"],
      description: str(r.description),
      notes: str(r.notes),
      tags: strs(r.tags),
      projectIds: strs(r.projectIds),
      collectionIds: strs(r.collectionIds),
      favorite: r.favorite === true,
      createdAt: str(r.createdAt, new Date(0).toISOString()),
      author: str(r.author),
      source: str(r.source),
      image: str(r.image) || undefined,
      noImage: r.noImage === true || undefined,
      file: str(r.file) || undefined,
    })),
    projects: rows(value.projects).map((p) => ({
      ...p,
      name: str(p.name, "Untitled"),
      description: str(p.description),
      discipline: str(p.discipline),
      status: str(p.status, "Active"),
      createdAt: str(p.createdAt),
    })),
    collections: rows(value.collections).map((c) => ({
      ...c,
      name: str(c.name, "Untitled"),
      description: str(c.description),
      referenceIds: strs(c.referenceIds),
      createdAt: str(c.createdAt, new Date(0).toISOString()),
    })),
    nodes: rows(value.nodes).map((n) => ({
      ...n,
      title: str(n.title),
      ...(n.w === undefined ? {} : { w: Number.isFinite(n.w) && n.w > 0 ? n.w : undefined }),
      x: Number.isFinite(n.x) ? n.x : 0,
      y: Number.isFinite(n.y) ? n.y : 0,
      createdAt: str(n.createdAt) || undefined,
    })),
    edges: rows(value.edges).map((e) => ({ ...e, label: str(e.label) })),
    ...(Array.isArray(value.canvases)
      ? {
          canvases: rows(value.canvases).map((c) => ({
            ...c,
            name: str(c.name, "Untitled"),
            ...(c.sources ? { sources: strs(c.sources) } : {}),
            ...(c.folded ? { folded: strs(c.folded) } : {}),
            ...(c.piece ? { piece: asPiece(c.piece) } : {}),
          })),
        }
      : { canvases: undefined }),
  };
}

function loadFromBrowser(): Loaded {
  const text = localStorage.getItem(STORE);
  const firstRun = localStorage.getItem(SEEDED) !== "1";
  localStorage.setItem(SEEDED, "1");
  if (text) {
    try {
      if (parseWorkspace(JSON.parse(text)))
        return { text, notice: null, firstRun };
    } catch {}
    // Keep the original: the next autosave would otherwise replace it.
    localStorage.setItem(`${STORE}-unreadable-${Date.now()}`, text);
    return { text: null, notice: "unreadable", firstRun: false };
  }
  return { text: null, notice: null, firstRun };
}

export async function loadWorkspace(sample: AppData) {
  if (!window.entrama) await openKept();
  const loaded = window.entrama
    ? await window.entrama.load()
    : loadFromBrowser();
  const parsed = loaded.text ? parseWorkspace(JSON.parse(loaded.text)) : null;
  return {
    data: parsed ?? (loaded.firstRun ? sample : emptyData),
    notice: loaded.notice,
  };
}

export async function saveWorkspace(data: AppData): Promise<SaveState> {
  const text = JSON.stringify(data);
  try {
    if (window.entrama)
      return (await window.entrama.save(text)) ? "saved" : "failed";
    localStorage.setItem(STORE, text);
    return "saved";
  } catch {
    return "failed";
  }
}

/** Keeps a file that was dropped, pasted or chosen. */
export const addFile = (file: File) => (window.entrama ? window.entrama.addFile(file) : keepFile(file));

/** Keeps a copy of the current workspace before something replaces it. */
export async function backupWorkspace(reason: string): Promise<boolean> {
  if (window.entrama) return window.entrama.backup(reason);
  try {
    const text = localStorage.getItem(STORE);
    if (text) localStorage.setItem(`${STORE}-${reason}`, text);
    return true;
  } catch {
    return false;
  }
}

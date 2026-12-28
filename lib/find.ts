import { inside, referenceOf } from "./board";
import type { AppData, CanvasRecord } from "./types";

/** Lower case and without accents, so that "rio" also finds "río". */
export const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const words = (query: string) => plain(query).split(/\s+/).filter(Boolean);
/** True when every word of the query is somewhere in the text. */
export const matches = (text: string, query: string) => {
  const all = plain(text);
  return words(query).every((w) => all.includes(w));
};

/** Canvases that fit the words: first by name, then by project or joined canvases, then by what is on them. */
export function findCanvases(data: AppData, query: string): { board: CanvasRecord; found: string[] }[] {
  const boards = data.canvases || [];
  if (!words(query).length) return boards.map((board) => ({ board, found: [] }));
  const names = new Map([...boards, ...data.projects].map((x) => [x.id, x.name]));
  return boards
    .map((board) => {
      const around = [board.name, ...[board.projectId, ...(board.sources || [])].map((id) => names.get(id || "") || "")].join(" ");
      if (matches(board.name, query)) return { board, found: [], rank: 0 };
      if (matches(around, query)) return { board, found: [], rank: 1 };
      const items = inside(data, board.id).filter((n) => {
        const r = referenceOf(data, n);
        return matches([r?.title || n.title, n.body || "", r?.author || "", r?.source || "", ...(r?.tags || [])].join(" "), query);
      });
      return { board, found: items.map((n) => referenceOf(data, n)?.title || n.title), rank: items.length ? 2 : 3 };
    })
    .filter((x) => x.rank < 3)
    .sort((a, b) => a.rank - b.rank);
}

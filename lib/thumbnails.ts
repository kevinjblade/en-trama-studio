import { useEffect, useRef, useState } from "react";
import { same } from "./capture";
import { LARGE, measure, rememberSize, shrink, sizeOf } from "./pictures";
import type { AppData, Reference } from "./types";

const SMALL = { width: 960, height: Infinity };
export const isWeb = (url: string) => /^https?:\/\//i.test(url);

/** Shrinks a picture and keeps it in the Files folder. Icons and tracking dots are too small to use. */
async function keep(found: { type: string; bytes: Uint8Array } | null, name: string, limit = SMALL, quality = 0.85) {
  const least = limit === SMALL ? { width: 150, height: 80 } : undefined;
  const small = found && (await shrink(new Blob([found.bytes as BlobPart], { type: found.type }), limit, quality, least));
  if (!small) return "";
  const { stored } = await window.entrama!.addFile(new File([small.blob], `${name || "thumbnail"}.webp`));
  rememberSize(stored, small.width, small.height);
  return stored;
}

/** The site's own picture, or a screenshot when it has none. Resolves to a stored name or "". */
export async function thumbnailFor(r: Pick<Reference, "url" | "file" | "source">, how?: "site" | "page") {
  const app = window.entrama!;
  if (!isWeb(r.url)) return r.file ? keep(await app.thumbnail({ file: r.file }), "file") : "";
  const get = async (way: "site" | "page") => keep(await app.thumbnail({ url: r.url, how: way }), r.source);
  return how ? get(how) : (await get("site")) || get("page");
}

const lacks = (r: Reference) =>
  !r.image && !r.noImage && (isWeb(r.url) || /\.(pdf|mp4|webm|m4v|mov)$/.test(r.file || ""));
/** Several passages from one page share its picture. */
const key = (r: Reference) => (isWeb(r.url) ? same(r.url) : r.file!);

/** Fetches the missing thumbnails in the background, a few at a time. */
export function useThumbnails(on: boolean, data: AppData, setData: (change: (d: AppData) => AppData) => void) {
  const found = useRef(new Map<string, string>()); // "" while waiting, and when there is none
  const [busy, count] = useState(0);
  const [online, again] = useState(0);
  useEffect(() => {
    const back = () => {
      found.current.clear();
      again((n) => n + 1);
    };
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, []);
  useEffect(() => {
    if (!on || !window.entrama) return;
    const missing = data.references.filter(lacks);
    if (missing.some((r) => found.current.get(key(r))))
      return setData((d) => ({
        ...d,
        references: d.references.map((r) => {
          const image = lacks(r) && found.current.get(key(r));
          return image ? { ...r, image } : r;
        }),
      }));
    const next = busy < 3 && missing.find((r) => !found.current.has(key(r)));
    if (!next) return;
    found.current.set(key(next), "");
    count((n) => n + 1);
    void thumbnailFor(next)
      .catch(() => "")
      .then((image) => {
        found.current.set(key(next), image);
        count((n) => n - 1);
      });
  }, [on, data.references, busy, online]);
}

const STILL = /\.(png|jpe?g|webp|avif|bmp)$/;
/** A photo shown at its full size: 12 megapixels take 48 MB of memory to fill a small card. */
const heavy = (r: Reference) => {
  if (!r.file || r.image !== r.file || !STILL.test(r.file)) return false;
  const size = sizeOf(r.file);
  return !size || size[0] > LARGE.width || size[1] > LARGE.height;
};
/** Gives each added photo a copy to show, one at a time. The original stays as it is, and opens as before. */
export function usePreviews(on: boolean, data: AppData, setData: (change: (d: AppData) => AppData) => void) {
  const tried = useRef(new Set<string>());
  const [busy, work] = useState(false);
  useEffect(() => {
    if (!on || busy || !window.entrama) return;
    const file = data.references.find((r) => heavy(r) && !tried.current.has(r.file!))?.file;
    if (!file) return;
    tried.current.add(file);
    work(true);
    void (async () => {
      if (!sizeOf(file)) await measure([file]);
      const [width, height] = sizeOf(file) || [0, 0];
      if (width <= LARGE.width && height <= LARGE.height) return;
      const image = await keep(await window.entrama!.thumbnail({ file }), file.replace(/-[0-9a-f]{8}\.\w+$/, ""), LARGE, 0.9);
      if (image)
        setData((d) => ({ ...d, references: d.references.map((r) => (r.file === file && r.image === file ? { ...r, image } : r)) }));
    })()
      .catch(() => {})
      .finally(() => work(false));
  }, [on, data.references, busy]);
}
/** Keeps a picture chosen as a thumbnail, no larger than it is ever shown. Moving pictures stay as they are. */
export async function keepPicture(file: File) {
  const small = file.type !== "image/gif" && (await shrink(file, LARGE, 0.9));
  if (!small || small.blob.size > file.size) return (await window.entrama!.addFile(file)).stored;
  const { stored } = await window.entrama!.addFile(new File([small.blob], file.name.replace(/\.\w+$/, "") + ".webp"));
  rememberSize(stored, small.width, small.height);
  return stored;
}

/** Samples saved by an early version have no pictures yet. */
export const withSamplePictures = (data: AppData): AppData => ({
  ...data,
  references: data.references.map((r) => {
    const old = !r.image && !r.noImage && /^showcase-ref-0([1-9])$/.exec(r.id);
    return old ? { ...r, image: `/art/samples/${old[1]}.jpg` } : r;
  }),
});

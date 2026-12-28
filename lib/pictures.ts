import { fileUrl } from "./capture";

type Size = [width: number, height: number];
const KEY = "entrama-sizes";
let known: Map<string, Size> | null = null;

/** Sizes are remembered between sessions, so a long library opens without reading every picture. */
function sizes() {
  if (known) return known;
  try {
    known = new Map(JSON.parse(localStorage.getItem(KEY) || "[]"));
  } catch {
    known = new Map();
  }
  return known;
}
let timer: ReturnType<typeof setTimeout> | undefined;
export function rememberSize(stored: string, width: number, height: number) {
  sizes().set(stored, [width, height]);
  clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(Array.from(sizes()).slice(-6000)));
    } catch {}
  }, 400);
}
export const sizeOf = (stored: string) => sizes().get(stored);

/** Reads the size of a picture without drawing it. */
async function read(stored: string) {
  const img = new Image();
  await new Promise((done) => {
    img.onload = img.onerror = done;
    img.src = fileUrl(stored);
  });
  if (img.naturalWidth) rememberSize(stored, img.naturalWidth, img.naturalHeight);
}
/** Finds the sizes that are not known yet, a few at a time. */
export async function measure(stored: string[]) {
  const left = [...stored];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let next = left.pop(); next; next = left.pop()) await read(next);
    }),
  );
}

/** The largest picture any page draws, sharp on a high-density screen too. */
export const LARGE = { width: 1440, height: 2400 };
/** Draws a picture no larger than the limit and returns it as WebP. Null when it is not a picture. */
export async function shrink(source: Blob, limit: { width: number; height: number }, quality: number, least = { width: 1, height: 1 }) {
  const picture = await createImageBitmap(source).catch(() => null);
  if (!picture) return null;
  try {
    if (picture.width < least.width || picture.height < least.height) return null;
    const scale = Math.min(1, limit.width / picture.width, limit.height / picture.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    const pen = canvas.getContext("2d")!;
    pen.imageSmoothingQuality = "high";
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((go) => canvas.toBlob(go, "image/webp", quality));
    const { width, height } = canvas;
    canvas.width = canvas.height = 0; // gives the memory back at once
    return blob && { blob, width, height };
  } finally {
    picture.close();
  }
}

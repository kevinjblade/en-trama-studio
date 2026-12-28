import { fileUrl } from "./capture";

type Lab = [number, number, number];
const linear = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** Oklab: distances in it match how different two colours look. */
function lab(r: number, g: number, b: number): Lab {
  const [R, G, B] = [linear(r), linear(g), linear(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
const far = (a: Lab, b: Lab) => (a[0] - b[0]) ** 2 + 7 * ((a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
const vivid = (p: Pixel) => Math.hypot(p.lab[1], p.lab[2]);
type Pixel = { rgb: number[]; lab: Lab };

async function pixels(stored: string): Promise<Pixel[]> {
  const picture = await createImageBitmap(await (await fetch(fileUrl(stored))).blob());
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 48;
  const pen = canvas.getContext("2d", { willReadFrequently: true })!;
  pen.drawImage(picture, 0, 0, 48, 48);
  picture.close();
  const { data } = pen.getImageData(0, 0, 48, 48);
  const out: Pixel[] = [];
  for (let i = 0; i < data.length; i += 4)
    if (data[i + 3] > 128) out.push({ rgb: [data[i], data[i + 1], data[i + 2]], lab: lab(data[i], data[i + 1], data[i + 2]) });
  return out;
}

/** The colours that stand for some pictures: colours really in them, chosen to differ from one another. */
export async function coloursOf(stored: string[], count: number): Promise<string[]> {
  const all = (await Promise.all(stored.map((s) => pixels(s).catch(() => [])))).flat();
  if (!all.length) return [];
  const middle = [0, 1, 2].map((c) => all.reduce((sum, p) => sum + p.lab[c], 0) / all.length) as Lab;
  let centres: Lab[] = [];
  const nearest = (p: Pixel) => Math.min(...centres.map((c) => far(p.lab, c)));
  const first = all.reduce((a, b) => (far(b.lab, middle) < far(a.lab, middle) ? b : a));
  centres.push(first.lab);
  while (centres.length < count) centres.push(all.reduce((a, b) => (nearest(b) > nearest(a) ? b : a)).lab);
  let groups: Pixel[][] = [];
  for (let round = 0; round < 8; round++) {
    groups = centres.map(() => []);
    for (const p of all) {
      let best = 0;
      centres.forEach((c, i) => far(p.lab, c) < far(p.lab, centres[best]) && (best = i));
      groups[best].push(p);
    }
    centres = centres.map((c, i) =>
      groups[i].length ? ([0, 1, 2].map((k) => groups[i].reduce((sum, p) => sum + p.lab[k], 0) / groups[i].length) as Lab) : c,
    );
  }
  const found = centres
    // The average of a group is always duller than what the eye remembers, so a livelier pixel speaks for it.
    .map((_, i) => groups[i].sort((a, b) => vivid(a) - vivid(b))[Math.floor(groups[i].length * 0.88)])
    .filter((p): p is Pixel => !!p)
    .sort((a, b) => a.lab[0] - b.lab[0])
    .map((p) => `#${p.rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`);
  return Array.from(new Set(found));
}

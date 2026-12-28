import { pieceCss } from "./piece-css";
import { playable } from "./sound";

const dataUrl = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });
const inline = async (url: string) => {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${answer.status}`);
  return dataUrl(await answer.blob());
};

/** The app's own typeface, so that a board looks the same on a computer without the app. */
async function typeface() {
  for (const sheet of Array.from(document.styleSheets))
    for (const rule of Array.from(sheet.cssRules)) {
      if (!(rule instanceof CSSFontFaceRule) || !/Schibsted/.test(rule.style.getPropertyValue("font-family"))) continue;
      if (rule.style.getPropertyValue("font-style") === "italic" || !/U\+20-7E/i.test(rule.style.getPropertyValue("unicode-range"))) continue;
      const url = /url\("?([^")]+)/.exec(rule.style.getPropertyValue("src"))?.[1];
      if (!url) continue;
      const data = await inline(new URL(url, sheet.href || location.href).href).catch(() => "");
      if (data) return `@font-face { font-family: "Schibsted Grotesk Variable"; font-weight: 400 900; src: url(${data}) format("woff2"); }`;
    }
  return "";
}

/** A copy of the sheet that carries its own pictures, without the app's controls. */
async function copyOf(live: HTMLElement) {
  const sheet = live.cloneNode(true) as HTMLElement;
  sheet.querySelectorAll("[data-tool]").forEach((el) => el.remove());
  sheet.querySelectorAll(".swatch").forEach((el) => {
    const still = document.createElement("i");
    still.className = "swatch";
    still.setAttribute("style", `${el.getAttribute("style")}; cursor: auto`);
    el.replaceWith(still);
  });
  sheet.style.removeProperty("zoom");
  sheet.querySelectorAll("[data-on]").forEach((el) => el.removeAttribute("data-on"));
  sheet.querySelectorAll<HTMLElement>("[data-sound]").forEach((el) => el.style.removeProperty("--at"));
  sheet.querySelectorAll(".item").forEach((el) => ["tabindex", "role", "aria-pressed", "data-chosen", "aria-label"].forEach((a) => el.removeAttribute(a)));
  const ground = /url\("?([^")]+)/.exec(sheet.style.getPropertyValue("--ground"))?.[1];
  if (ground) sheet.style.setProperty("--ground", `url("${await inline(ground)}")`);
  await Promise.all(
    Array.from(sheet.querySelectorAll("img"), async (img) => {
      img.removeAttribute("loading");
      img.src = await inline(img.src);
    }),
  );
  return sheet;
}

export async function asPicture(live: HTMLElement, scale = 2): Promise<Blob> {
  const [width, height] = [live.offsetWidth, live.offsetHeight];
  const sheet = await copyOf(live);
  sheet.classList.add("printed");
  const text = new XMLSerializer().serializeToString(sheet);
  const css = `${await typeface()}${pieceCss}`.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}" viewBox="0 0 ${width} ${height}"><foreignObject width="${width}" height="${height}"><div xmlns="http://www.w3.org/1999/xhtml"><style>${css}</style>${text}</div></foreignObject></svg>`;
  const picture = new Image();
  // A data address, because browsers refuse to read back a drawing that came from a blob address.
  picture.src = await dataUrl(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  await picture.decode();
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  canvas.getContext("2d")!.drawImage(picture, 0, 0);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("The picture could not be drawn");
  return blob;
}

/** Sounds and videos over this size would make a page too heavy to send or open. */
export const HEAVIEST = 25 * 1024 * 1024;
/** One page with everything inside it, sounds too. It opens in any browser, without the app or a connection. */
export async function asPage(live: HTMLElement, name: string, lang: string, sounds: { id: string; url: string }[]) {
  const sheet = await copyOf(live);
  const width = live.offsetWidth;
  const kept: Record<string, string> = {};
  const left: string[] = [];
  for (const { id, url } of sounds) {
    try {
      const blob = await (await fetch(url)).blob();
      if (blob.size > HEAVIEST) throw new Error("heavy");
      kept[id] = await dataUrl(blob);
    } catch {
      left.push(id);
    }
  }
  const has = (el: Element) => (el.getAttribute("data-play") || "").split(" ").filter((id) => kept[id]);
  sheet.querySelectorAll('[data-film^="file:"]').forEach((el) => kept[el.getAttribute("data-film")!.slice(5)] || el.remove());
  sheet.querySelectorAll("[data-play]").forEach((el) => {
    const ids = has(el);
    if (!ids.length) return el.remove();
    el.setAttribute("data-play", ids.join(" "));
    // In the saved board the whole picture is the button.
    const picture = el.closest(".picture");
    if (!picture) return;
    picture.setAttribute("data-play", ids.join(" "));
    picture.setAttribute("role", "button");
    picture.setAttribute("tabindex", "0");
    picture.setAttribute("aria-label", el.getAttribute("aria-label") || "");
    const mark = document.createElement("span");
    mark.className = "play";
    mark.setAttribute("aria-hidden", "true");
    mark.innerHTML = el.innerHTML;
    el.replaceWith(mark);
  });
  const title = document.createElement("title");
  title.textContent = name;
  const safe = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");
  const back = getComputedStyle(live).backgroundColor;
  const page = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${title.outerHTML}
<style>${await typeface()}
body { margin: 0; background: ${back}; }
.artboard { margin: 0 auto; }
.artboard .item[data-on] [data-on] .go, .artboard .item[data-on] span.play .go { display: none; }
.artboard .item[data-on] span.play .stop { display: block; }
${pieceCss}</style>
</head>
<body>
${sheet.outerHTML}
<script>
const sounds = ${safe(kept)};
const sheet = document.querySelector(".artboard");
const fit = () => (sheet.style.zoom = Math.min(1.6, document.documentElement.clientWidth / ${width}));
addEventListener("resize", fit);
fit();
(${playable.toString().replace(/<\//g, "<\\/")})(sheet, (id) => sounds[id]);
</script>
</body>
</html>
`;
  return { blob: new Blob([page], { type: "text/html" }), left };
}

/** Asks where to keep it in the desktop app; downloads it in a browser. False when the person changed their mind. */
export async function keepBoard(name: string, kind: "png" | "html", blob: Blob) {
  if (window.entrama) return window.entrama.saveBoard(name, kind, new Uint8Array(await blob.arrayBuffer()));
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[<>:"/\\|?*]+/g, " ").trim() || "En-Trama"}.${kind}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

import { fileUrl } from "./capture";

export type Heard = { peaks: number[]; seconds: number };
export const CORDS = 64;
const KEY = "entrama-sounds";
let known: Map<string, Heard> | null = null;
function heard() {
  if (known) return known;
  try {
    known = new Map(JSON.parse(localStorage.getItem(KEY) || "[]"));
  } catch {
    known = new Map();
  }
  return known;
}
export const heardOf = (stored: string) => heard().get(stored);

const asked = new Map<string, Promise<void>>();
/** Reads how loud a sound is along its length. Remembered, because reading a long one takes a while. */
export function listen(stored: string): Promise<void> {
  if (heard().has(stored)) return Promise.resolve();
  if (!asked.has(stored))
    asked.set(
      stored,
      (async () => {
        const bytes = await (await fetch(fileUrl(stored))).arrayBuffer();
        // 8 kHz is enough to see loudness, and takes a sixth of the memory.
        const sound = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(bytes);
        const samples = sound.getChannelData(0);
        const size = samples.length / CORDS;
        const loud = Array.from({ length: CORDS }, (_, i) => {
          let sum = 0;
          const [from, to] = [Math.floor(i * size), Math.floor((i + 1) * size)];
          for (let k = from; k < to; k++) sum += samples[k] ** 2;
          return Math.sqrt(sum / Math.max(1, to - from));
        });
        const most = Math.max(...loud) || 1;
        heard().set(stored, { peaks: loud.map((v) => +(v / most).toFixed(2)), seconds: sound.duration });
        try {
          localStorage.setItem(KEY, JSON.stringify(Array.from(heard()).slice(-500)));
        } catch {}
      })(),
    );
  return asked.get(stored)!;
}
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/**
 * Plays the sounds and videos of a sheet. `data-play` on a button or picture names the sounds it starts, `data-sound` marks each sound's own item.
 * `data-film` on a button is the address of a video's player, or `file:` and the name of a video file.
 * A saved board carries this function as text, so it must not use anything from outside itself.
 */
export function playable(root: HTMLElement, source: (id: string) => string) {
  const live = new Map<string, HTMLAudioElement>();
  const on = (id: string) => live.has(id) && !live.get(id)!.paused;
  const asks = (el: Element) => (el.getAttribute("data-play") || "").split(" ").filter(Boolean);
  function show() {
    root.querySelectorAll("[data-play]").forEach((el) => {
      const playing = asks(el).some(on);
      el.toggleAttribute("data-on", playing);
      el.setAttribute("aria-pressed", String(playing));
    });
  }
  function start(id: string) {
    let sound = live.get(id);
    if (!sound) {
      sound = new Audio(source(id));
      const made = sound;
      live.set(id, made);
      made.addEventListener("timeupdate", () =>
        root.querySelectorAll<HTMLElement>("[data-sound]").forEach((el) => {
          if (el.getAttribute("data-sound") === id) el.style.setProperty("--at", String(made.duration ? made.currentTime / made.duration : 0));
        }),
      );
      ["play", "pause", "ended"].forEach((name) => made.addEventListener(name, show));
    }
    if (sound.ended) sound.currentTime = 0;
    sound.play().catch(show);
  }
  let leave = () => {};
  /** Videos open large, over the sheet: the sites ask for a minimum size and for nothing on top of their player. */
  function watch(el: Element) {
    const get = (name: string) => el.getAttribute(name) || "";
    const src = get("data-film");
    const link = get("data-link");
    // YouTube refuses pages opened straight from a file, so there it opens in a tab of its own.
    if (location.protocol === "file:" && src.includes("youtube")) return void window.open(link);
    leave();
    live.forEach((sound) => sound.pause());
    const room = document.createElement("div");
    room.className = "theatre";
    room.setAttribute("role", "dialog");
    room.setAttribute("aria-modal", "true");
    room.setAttribute("aria-label", get("data-title"));
    room.style.setProperty("--shape", el.hasAttribute("data-wide") ? "1.7778" : "0.62");
    let player: HTMLElement;
    if (src.startsWith("file:")) {
      const own = document.createElement("video");
      own.controls = own.autoplay = own.playsInline = true;
      own.src = source(src.slice(5));
      player = own;
    } else {
      const frame = document.createElement("iframe");
      frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox");
      frame.setAttribute("allow", "autoplay; fullscreen; encrypted-media; picture-in-picture");
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      frame.src = src;
      player = frame;
    }
    player.title = get("data-title");
    const bar = document.createElement("p");
    const name = document.createElement("span");
    name.textContent = get("data-title");
    bar.append(name);
    if (link) {
      const away = document.createElement("a");
      away.href = link;
      away.target = "_blank";
      away.textContent = get("data-away");
      bar.append(away);
    }
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = get("data-close");
    bar.append(close);
    room.append(player, bar);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      leave();
    };
    leave = () => {
      window.removeEventListener("keydown", key, true);
      room.remove();
      leave = () => {};
      if (el instanceof HTMLElement) el.focus();
    };
    room.addEventListener("click", (e) => (e.target === room || e.target === close) && leave());
    window.addEventListener("keydown", key, true);
    document.body.append(room);
    close.focus();
  }
  function press(e: Event) {
    const film = e.type === "click" && (e.target as Element).closest("[data-film]");
    if (film) return watch(film);
    const el = (e.target as Element).closest("[data-play]");
    if (!el) return;
    if (e instanceof KeyboardEvent) {
      if (el.tagName === "BUTTON" || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
    }
    const ids = asks(el);
    const playing = ids.filter(on);
    if (playing.length) playing.forEach((id) => live.get(id)!.pause());
    else ids.forEach(start);
  }
  root.addEventListener("click", press);
  root.addEventListener("keydown", press);
  return () => {
    leave();
    root.removeEventListener("click", press);
    root.removeEventListener("keydown", press);
    live.forEach((sound) => sound.pause());
    live.clear();
  };
}

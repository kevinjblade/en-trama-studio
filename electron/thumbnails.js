// Finds a picture for a saved link: the one the site publishes for itself, or a screenshot of the page.
// Everything happens in a session of its own, in memory, without the user's cookies or sign-ins.
const { BrowserWindow, session } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const WAIT = 15000;
const PAGE = 2 * 1024 * 1024;
const PICTURE = 15 * 1024 * 1024;
const PICTURES = /^image\/(png|jpeg|webp|gif|avif)\b/;
const VIEWER = "#toolbar=0&navpanes=0&view=FitH";
const FILMS = new Set([".mp4", ".webm", ".m4v", ".mov"]);
const STILLS = { ".png": "png", ".jpg": "jpeg", ".jpeg": "jpeg", ".webp": "webp", ".avif": "avif", ".bmp": "bmp" };

const youtubeAbout = "https://www.youtube.com/oembed?format=json&url=";
const ABOUT = {
  "youtube.com": youtubeAbout,
  "youtu.be": youtubeAbout,
  "vimeo.com": "https://vimeo.com/api/oembed.json?url=",
  "tiktok.com": "https://www.tiktok.com/oembed?url=",
};

const web = (url) => typeof url === "string" && /^https?:\/\//i.test(url) && URL.canParse(url);

/** Addresses on this computer or the local network. A public page has no business sending us there. */
function local(hostname) {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || /\.(localhost|local|internal)$/.test(host)) return true;
  if (host.includes(":")) return /^(::|f[cd]|fe[89ab])/.test(host);
  const [a, b, ...rest] = host.split(".").map(Number);
  if (rest.length !== 2 || [a, b, ...rest].some(Number.isNaN)) return false;
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168);
}

const entities = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">" };
const decode = (text) =>
  text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, ten, hex, name) =>
    name ? (entities[name.toLowerCase()] ?? all) : String.fromCodePoint(Math.min(0x10ffff, ten ? +ten : parseInt(hex, 16))),
  );

/** The picture a page names for link previews, as a full address. */
function pictureIn(html, base) {
  const found = {};
  for (const [tag] of html.matchAll(/<(?:meta|link|base)\b[^<>]{0,5000}>/gi)) {
    const at = {};
    for (const [, key, a, b, c] of tag.matchAll(/(?<![\w:-])([\w:-]+)\s{0,9}=\s{0,9}(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))
      at[key.toLowerCase()] ??= decode(a ?? b ?? c ?? "").trim();
    if (/^<base/i.test(tag) && at.href) found.base ??= at.href;
    const name = (at.property || at.name || at.itemprop || at.rel || "").toLowerCase();
    if (name) found[name] ??= at.content || at.href;
  }
  const address = ["og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src", "image_src", "image"]
    .map((k) => found[k])
    .find(Boolean);
  if (!address) return "";
  try {
    const url = new URL(address, new URL(found.base || base, base)).href;
    return web(url) ? url : "";
  } catch {
    return "";
  }
}

/** YouTube shows a consent page in some countries, but its stills are public. */
function youtube(url) {
  const { hostname, pathname, searchParams } = new URL(url);
  const id = /(^|\.)youtu\.be$/.test(hostname)
    ? pathname.slice(1)
    : /(^|\.)youtube(-nocookie)?\.com$/.test(hostname)
      ? searchParams.get("v") || /^\/(?:shorts|embed|live)\/([^/]+)/.exec(pathname)?.[1]
      : "";
  return /^[\w-]{11}$/.test(id || "") ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : "";
}

function createThumbnails() {
  let own = null;
  let asked = new Set(); // hosts the user saved themselves; those may be on the local network
  function isolated() {
    if (own) return own;
    own = session.fromPartition("thumbnails", { cache: false }); // each page is visited once;
    own.setUserAgent(own.getUserAgent().replace(/ (?!Mozilla|AppleWebKit|Chrome|Safari)[\w-]+\/[\d.]+(?= |$)/g, ""));
    own.setPermissionRequestHandler((_contents, _permission, allow) => allow(false));
    own.setPermissionCheckHandler(() => false);
    own.on("will-download", (event) => event.preventDefault());
    own.webRequest.onBeforeRequest((details, done) => {
      const { protocol, hostname, host } = new URL(details.url);
      const outward = /^(https?|wss?):$/.test(protocol);
      done({ cancel: outward && local(hostname) && !asked.has(host) });
    });
    return own;
  }

  async function read(url, limit, accept) {
    const response = await isolated().fetch(url, {
      credentials: "omit",
      signal: AbortSignal.timeout(WAIT),
      headers: { Accept: accept },
    });
    const type = response.headers.get("content-type") || "";
    if (!response.ok || !response.body) return null;
    const parts = [];
    let size = 0;
    const picture = PICTURES.test(type);
    for await (const part of response.body) {
      parts.push(part);
      size += part.length;
      if (size > (picture ? PICTURE : limit)) {
        if (picture) return null;
        break; // enough of the page to have seen its head
      }
    }
    return { type, bytes: Buffer.concat(parts), url: response.url || url };
  }

  /** The site's own picture. */
  async function fromSite(url) {
    const still = youtube(url);
    const page = await read(still || url, PAGE, "text/html,application/xhtml+xml,image/avif,image/webp,*/*;q=0.8");
    if (!page) return null;
    if (PICTURES.test(page.type)) return page; // the link was a picture
    if (!/html/i.test(page.type)) return null;
    const address = pictureIn(page.bytes.toString("utf8"), page.url);
    const picture = address && (await read(address, PICTURE, "image/avif,image/webp,image/*;q=0.8"));
    return picture && PICTURES.test(picture.type) ? picture : null;
  }

  /** A screenshot, taken in a window nobody sees. */
  let last = Promise.resolve();
  function fromScreen(url) {
    const turn = last.then(() => shoot(url));
    last = turn.catch(() => {});
    return turn;
  }
  async function shoot(url) {
    const paper = /\.pdf($|[?#])/i.test(url);
    if (paper && !url.includes("#")) url += VIEWER;
    const window = new BrowserWindow({
      show: false,
      width: paper ? 900 : 1024, // narrow enough to read when small, wide enough for the desktop layout
      height: paper ? 1140 : 640,
      webPreferences: {
        session: isolated(),
        offscreen: true,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        plugins: true, // the PDF viewer
        disableDialogs: true,
        autoplayPolicy: "document-user-activation-required",
      },
    });
    const { webContents } = window;
    webContents.setAudioMuted(true);
    webContents.setFrameRate(5);
    webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    webContents.on("will-prevent-unload", (event) => event.preventDefault());
    webContents.on("dom-ready", () => void webContents.insertCSS("::-webkit-scrollbar { display: none }").catch(() => {}));
    let status = 0;
    webContents.on("did-navigate", (_event, _url, code) => (status = code));
    let timer;
    try {
      const limit = new Promise((go) => (timer = setTimeout(go, WAIT, "late")));
      // A page that never stops loading is still worth a picture once it has painted.
      const result = await Promise.race([webContents.loadURL(url).then(() => "loaded"), limit]);
      if (status >= 400 || (result === "late" && !status)) return null;
      await new Promise((go) => setTimeout(go, 1200));
      const image = await webContents.capturePage(paper ? { x: 6, y: 6, width: 868, height: 1128 } : undefined); // without the viewer's edges
      return image.isEmpty() ? null : { type: "image/png", bytes: image.toPNG() };
    } finally {
      clearTimeout(timer);
      window.destroy();
    }
  }

  /** What a video site tells anyone who embeds one of its videos. */
  async function about(url) {
    const site = web(url) && Object.keys(ABOUT).find((s) => new RegExp(`(^|\\.)${s.replace(".", "\\.")}$`).test(new URL(url).hostname));
    const page = site && (await read(ABOUT[site] + encodeURIComponent(url), PAGE, "application/json"));
    if (!page) return null;
    const { title, author_name } = JSON.parse(page.bytes.toString("utf8"));
    return { title: String(title || "").slice(0, 300), author: String(author_name || "").slice(0, 200) };
  }

  async function find({ url, how }) {
    if (!web(url)) return null;
    asked.add(new URL(url).host);
    return how === "page" ? fromScreen(url) : fromSite(url);
  }
  /** The picture itself, or a screenshot of the other kinds Chromium can show. */
  async function ofFile(file) {
    const address = pathToFileURL(file).href;
    const kind = path.extname(file);
    if (STILLS[kind]) return { type: `image/${STILLS[kind]}`, bytes: await fs.readFile(file) };
    if (kind === ".pdf") return fromScreen(address);
    if (FILMS.has(kind)) return fromScreen(`${pathToFileURL(path.join(__dirname, "film.html"))}#${encodeURIComponent(address)}`);
    return null;
  }
  return { find, ofFile, about };
}
module.exports = { createThumbnails, pictureIn, local, youtube };

const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, session, shell } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { createStore } = require("./store.js");
const { createFiles } = require("./files.js");
const { createLink } = require("./browser-link.js");
const { createThumbnails } = require("./thumbnails.js");
const { createSpace } = require("./space.js");

const ORIGIN = "app://entrama";
const pages = path.join(__dirname, "..", "out");
// Players of the video sites, opened only when the person presses play.
const PLAYERS = ["https://www.youtube-nocookie.com", "https://player.vimeo.com", "https://www.instagram.com", "https://www.tiktok.com"];
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'", // Next.js static export starts from inline scripts
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: app://files",
  "media-src 'self' data: app://files",
  "connect-src 'self' app://files",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  `frame-src ${PLAYERS.join(" ")}`,
].join("; ");

// A fixed, standard scheme keeps preferences attached to the app across updates.
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

if (process.env.ENTRAMA_DATA_DIR) app.setPath("userData", path.join(process.env.ENTRAMA_DATA_DIR, "profile"));

// Windows: a Store app's own AppData is deleted when it is uninstalled, so work lives in Documents.
// macOS: Application Support survives removing the app and needs no permission prompt.
function dataFolder() {
  if (process.env.ENTRAMA_DATA_DIR) return process.env.ENTRAMA_DATA_DIR;
  return process.platform === "win32"
    ? path.join(app.getPath("documents"), "En-Trama Studio")
    : path.join(app.getPath("userData"), "Workspace");
}

let window = null;
let store = null;
let files = null;
let link = null;

// Opened in their usual app. Anything else, such as a program, is only shown in its folder.
const DOCUMENTS = new Set(
  "pdf png jpg jpeg webp gif avif bmp tif tiff heic mp4 mov webm mkv avi m4v mp3 wav m4a ogg flac aac txt md csv rtf doc docx xls xlsx ppt pptx odt ods odp epub".split(" "),
);
const extensionSource = () =>
  app.isPackaged ? path.join(process.resourcesPath, "extension") : path.join(__dirname, "..", "extension");
const extensionFolder = () => path.join(store.dir, "Browser extension");

const openOutside = (url) => {
  if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
};

function createWindow() {
  window = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 720,
    minHeight: 540,
    show: false,
    title: "En-Trama Studio",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: process.platform === "darwin",
    },
  });
  window.once("ready-to-show", () => window.show());
  window.on("closed", () => (window = null));
  window.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith(`${ORIGIN}/`)) return;
    event.preventDefault();
    openOutside(url);
  });
  void window.loadURL(`${ORIGIN}/index.html`);
}

function serve(request) {
  const { host, pathname } = new URL(request.url);
  if (host === "files") {
    const kept = files.resolve(decodeURIComponent(pathname.slice(1)));
    if (!kept) return new Response("Not found", { status: 404 });
    return net.fetch(pathToFileURL(kept).toString()).then(
      (response) => {
        const headers = new Headers(response.headers);
        headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
        headers.set("X-Content-Type-Options", "nosniff");
        headers.set("Access-Control-Allow-Origin", ORIGIN); // boards read their pictures and sounds
        return new Response(response.body, { status: response.status, headers });
      },
      () => new Response("Not found", { status: 404 }),
    );
  }
  const file = path.join(pages, decodeURIComponent(pathname === "/" ? "/index.html" : pathname));
  const relative = path.relative(pages, file);
  if (host !== "entrama" || relative.startsWith("..") || path.isAbsolute(relative))
    return new Response("Not found", { status: 404 });
  return net.fetch(pathToFileURL(file).toString()).then(
    (response) => {
      const headers = new Headers(response.headers);
      headers.set("Content-Security-Policy", CSP);
      return new Response(response.body, { status: response.status, headers });
    },
    () => new Response("Not found", { status: 404 }),
  );
}

const trusted = (event) => event.senderFrame?.url.startsWith(`${ORIGIN}/`);
const handle = (name, run) =>
  ipcMain.handle(name, (event, value) => {
    if (!trusted(event)) throw new Error("Blocked");
    return run(value);
  });

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.whenReady().then(() => {
  // Outside macOS, Chromium downloads its spelling dictionaries from Google. This app stays offline.
  if (process.platform !== "darwin") {
    session.defaultSession.setSpellCheckerDictionaryDownloadURL("app://entrama/none/");
    session.defaultSession.setSpellCheckerEnabled(false);
  }
    store = createStore(dataFolder());
    files = createFiles(store.dir);
    const tell = (channel) => window && !window.isDestroyed() && window.webContents.send(channel);
    link = createLink({
      dir: store.dir,
      files,
      version: app.getVersion(),
      onCapture: () => tell("inbox"),
      onSeen: () => tell("browser"),
    });
    link.start();
    // Keep the folder the browser loads in step with this version of the app.
    fs.access(extensionFolder()).then(
      () => fs.cp(extensionSource(), extensionFolder(), { recursive: true }),
      () => {},
    ).catch((error) => console.error("Extension copy failed:", error.message));
    let tidied = false;
    protocol.handle("app", serve);
    session.defaultSession.setPermissionRequestHandler((_contents, permission, allow) => allow(permission === "fullscreen")); // for videos
    // YouTube plays only for apps that say who they are, by an address made from their ID.
    session.defaultSession.webRequest.onBeforeSendHeaders({ urls: PLAYERS.map((p) => `${p}/*`) }, ({ requestHeaders }, done) => {
      const named = Object.keys(requestHeaders).some((k) => k.toLowerCase() === "referer" && requestHeaders[k]);
      done({ requestHeaders: named ? requestHeaders : { ...requestHeaders, Referer: "https://com.entrama.studio/" } });
    });
    ipcMain.on("version", (event) => (event.returnValue = app.getVersion()));
    handle("load", async () => {
      const loaded = await store.load();
      if (!tidied && loaded.text && !loaded.notice) {
        tidied = true;
        store.texts().then(files.tidy).catch((error) => console.error("Tidy skipped:", error.message));
      }
      return loaded;
    });
    handle("inbox", () => link.pending());
    handle("inbox-done", (ids) => link.done(Array.isArray(ids) ? ids : []));
    handle("targets", (list) => link.setTargets(Array.isArray(list) ? list : []));
    handle("browser", () => link.status());
    handle("extension", async () => {
      await fs.cp(extensionSource(), extensionFolder(), { recursive: true });
      shell.showItemInFolder(extensionFolder());
      return extensionFolder();
    });
    handle("add-path", ({ path: source, name }) => files.addPath(String(source), String(name)));
    handle("add-bytes", ({ bytes, name }) => files.addBytes(String(name), Buffer.from(bytes)));
    const space = createSpace({ store, files, profile: app.getPath("userData") });
    handle("storage", async (free) => {
      if (free) await space.free();
      return space.used();
    });
    const thumbnails = createThumbnails();
    handle("thumbnail", async ({ url, file, how }) => {
      try {
        const kept = file && files.resolve(file);
        return kept ? await thumbnails.ofFile(kept) : await thumbnails.find({ url, how });
      } catch {
        return null; // offline, gone, or refused: the app tries again another day
      }
    });
    handle("about", (url) => thumbnails.about(url).catch(() => null));
    handle("open-file", async (stored) => {
      const file = files.resolve(stored);
      if (!file) return false;
      if (DOCUMENTS.has(path.extname(file).slice(1))) return (await shell.openPath(file)) === "";
      shell.showItemInFolder(file);
      return true;
    });
    const titled = (name) => String(name).replace(/[<>:"/\\|?*\x00-\x1f]+/g, " ").trim().slice(0, 80) || "En-Trama";
    handle("save-board", async ({ name, kind, bytes }) => {
      const type = kind === "html" ? { name: "HTML", extensions: ["html"] } : { name: "PNG", extensions: ["png"] };
      const { canceled, filePath } = await dialog.showSaveDialog(window, {
        defaultPath: path.join(app.getPath(kind === "html" ? "documents" : "pictures"), `${titled(name)}.${type.extensions[0]}`),
        filters: [type],
      });
      if (canceled || !filePath) return false;
      await fs.writeFile(filePath, Buffer.from(bytes));
      return true;
    });
    handle("save-document", async ({ name, text }) => {
      const { canceled, filePath } = await dialog.showSaveDialog(window, {
        defaultPath: path.join(app.getPath("documents"), titled(name)),
        filters: [
          { name: "PDF", extensions: ["pdf"] },
          { name: "Markdown", extensions: ["md"] },
        ],
      });
      if (canceled || !filePath) return false;
      const bytes = /\.md$/i.test(filePath)
        ? String(text)
        : await window.webContents.printToPDF({ pageSize: "A4", printBackground: true });
      await fs.writeFile(filePath, bytes);
      return true;
    });
    handle("save", (text) => typeof text === "string" && store.save(text));
    handle("backup", (reason) => store.backup(reason));
    handle("open-data-folder", async () => void (await shell.openPath(store.dir)));
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
        { role: "fileMenu" },
        { role: "editMenu" },
        {
          label: "View",
          submenu: [
            { role: "resetZoom" },
            { role: "zoomIn" },
            { role: "zoomOut" },
            { type: "separator" },
            { role: "togglefullscreen" },
          ],
        },
        { role: "windowMenu" },
      ]),
    );
    createWindow();
    app.on("activate", () => window || createWindow());
  });
  app.on("window-all-closed", () => process.platform === "darwin" || app.quit());

  // Finish the last write before the app goes away.
  let finished = false;
  app.on("before-quit", (event) => {
    link?.stop();
    if (finished || !store) return;
    event.preventDefault();
    store.flush().then((saved) => {
      finished = true;
      if (!saved)
        dialog.showErrorBox(
          "En-Trama Studio",
          "Your last change could not be saved.\nNo se pudo guardar el último cambio.",
        );
      app.quit();
    });
  });
}

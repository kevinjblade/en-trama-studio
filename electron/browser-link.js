// Receives what the browser extension saves. Listens on this computer only, and only for our extension.
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");

const PORTS = [47615, 47616, 47617]; // the extension tries the same three
const LIMIT = 40 * 1024 * 1024;
// Chrome and Edge write Origin themselves, so a web page cannot pretend to be the extension.
// Add the IDs that the Chrome Web Store and Edge Add-ons assign when the extension is published.
const EXTENSIONS = new Set(["chrome-extension://ojobmaefkinobacnhdhmbopcibihkikg"]);
const KINDS = new Set(["text", "link", "image", "video", "audio", "page"]);
const PICTURES = { "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif", "image/avif": ".avif" };
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");
const link = (value) => {
  const url = text(value, 8000);
  return /^https?:\/\//i.test(url) && URL.canParse(url) ? url : "";
};

function createLink({ dir, files, version, onCapture, onSeen }) {
  const inbox = path.join(dir, "Inbox");
  let targets = [];
  let lastSeen = 0;

  async function put(name, value) {
    await fs.mkdir(inbox, { recursive: true });
    const file = path.join(inbox, name);
    await fs.writeFile(`${file}.tmp`, JSON.stringify(value), "utf8");
    await fs.rename(`${file}.tmp`, file);
  }

  /** Written to disk before the browser hears "saved", so nothing is lost if the app closes now. */
  async function capture(body) {
    if (!UUID.test(body.id) || !KINDS.has(body.kind)) return false;
    const url = link(body.url);
    if (!url && body.kind !== "text") return false;
    let image;
    if (body.picture) {
      const ext = PICTURES[body.picture.mime];
      const bytes = ext && typeof body.picture.data === "string" ? Buffer.from(body.picture.data, "base64") : null;
      if (bytes?.length) image = (await files.addBytes(`${text(body.picture.name, 80) || "image"}${ext}`, bytes)).stored;
    }
    await put(`${body.id}.json`, {
      id: body.id,
      kind: body.kind,
      type: text(body.type, 20),
      url,
      title: text(body.title, 500),
      text: text(body.text, 100000),
      description: text(body.description, 2000),
      author: text(body.author, 200),
      note: text(body.note, 20000),
      target: text(body.target, 80),
      createdAt: new Date().toISOString(),
      ...(image ? { image } : {}),
    });
    return true;
  }

  async function answer(route, body) {
    if (route === "/hello") return { targets };
    if (route === "/capture" && (await capture(body))) return {};
    if (route === "/undo" && UUID.test(body.id)) {
      await put(`undo-${body.id}.json`, { id: `undo-${body.id}`, undo: body.id });
      return {};
    }
    return null;
  }

  const server = http.createServer((request, response) => {
    const end = (status, value) => {
      response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      response.end(JSON.stringify(value));
    };
    const { address, port } = server.address();
    const allowed =
      request.method === "POST" &&
      EXTENSIONS.has(request.headers.origin) &&
      request.headers.host === `${address}:${port}`;
    if (!allowed) return void end(403, {});
    const parts = [];
    let size = 0;
    request.on("data", (part) => {
      size += part.length;
      if (size > LIMIT) {
        end(413, {});
        request.destroy();
      } else parts.push(part);
    });
    request.on("end", async () => {
      if (size > LIMIT) return;
      let body;
      try {
        body = JSON.parse(Buffer.concat(parts).toString("utf8") || "{}");
      } catch {
        return end(400, {});
      }
      try {
        const result = body && typeof body === "object" ? await answer(request.url, body) : null;
        if (!result) return end(400, {});
        lastSeen = Date.now();
        onSeen();
        end(200, { app: "en-trama", version, ...result });
        if (request.url !== "/hello") onCapture();
      } catch (error) {
        console.error("Capture failed:", error.message);
        end(500, {}); // the extension keeps the item and tries again
      }
    });
  });

  function start() {
    const ports = [...PORTS];
    server.on("error", () => {
      if (ports.length) server.listen(ports.shift(), "127.0.0.1");
    });
    server.listen(ports.shift(), "127.0.0.1");
  }

  async function pending() {
    const names = (await fs.readdir(inbox).catch(() => [])).filter((n) => n.endsWith(".json"));
    const found = [];
    for (const name of names) {
      try {
        const file = path.join(inbox, name);
        found.push({ time: (await fs.stat(file)).mtimeMs, value: JSON.parse(await fs.readFile(file, "utf8")) });
      } catch (error) {
        console.error("Inbox item skipped:", error.message);
      }
    }
    return found.sort((a, b) => a.time - b.time).map((x) => x.value);
  }
  async function done(ids) {
    for (const id of ids)
      if (UUID.test(String(id).replace(/^undo-/, ""))) await fs.rm(path.join(inbox, `${id}.json`), { force: true });
  }

  return {
    start,
    pending,
    done,
    stop: () => server.close(),
    setTargets: (list) => (targets = list),
    status: () => ({ listening: server.listening, lastSeen }),
  };
}
module.exports = { createLink };

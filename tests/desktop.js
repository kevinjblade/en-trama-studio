// Drives the real desktop app. Run after `npm run build`. On Linux servers: xvfb-run -a npm run test:desktop
const { _electron } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const root = path.join(__dirname, "..");
const exe = process.env.ENTRAMA_EXE; // a packaged app, or the development one when empty
const shots = process.env.SHOTS;

const offline = ["--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND"]; // the tests visit no real site
async function open(dir, lang = "en-US", network = offline) {
  const app = await _electron.launch({
    ...(exe ? { executablePath: exe } : {}),
    args: [...(exe ? [] : [root]), `--lang=${lang}`, ...network, ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])],
    env: { ...process.env, ENTRAMA_DATA_DIR: dir },
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(8000);
  const problems = [];
  const outside = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("request", (r) => /^https?:/.test(r.url()) && outside.push(r.url()));
  await page.reload();
  await page.locator("h1").waitFor();
  return { app, page, problems, outside };
}
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "entrama-app-"));
/** A workspace from before version 1.4, with the samples of that time. */
const earlier = () => {
  const dir = temp();
  fs.copyFileSync(path.join(__dirname, "workspace-1.3.json"), path.join(dir, "workspace.json"));
  return dir;
};
const saved = (dir) => JSON.parse(fs.readFileSync(path.join(dir, "workspace.json"), "utf8"));
/** Drags with the mouse in small steps, from the middle of one element to the middle of another (or a point). */
async function drag(page, from, to) {
  const middle = async (l) => {
    const b = await l.boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  const [a, b] = [await middle(from), Array.isArray(to) ? to : await middle(to)];
  await page.mouse.move(...a);
  await page.mouse.down();
  await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 });
  await page.mouse.move(...b, { steps: 4 });
  await page.mouse.up();
}
const nav = (page, i) => page.locator("nav button").nth(i).click();

// Does only what the highlighted hint asks for, the way a new user would.
async function followTutorial(page, onStep = async () => {}) {
  const fill = { "practice name": "Shoreline", name: "Tides", title: "Does the tide mask birdsong?" };
  const seen = new Set();
  for (let i = 0; i < 70; i++) {
    const step = +(await page.locator("main").getAttribute("data-step"));
    if (!seen.has(step)) {
      seen.add(step);
      await page.waitForTimeout(150);
      await onStep(step);
    }
    if (step === 9) return [...seen];
    const target = page.locator("[data-coach=on]");
    await target.waitFor();
    const said = await page.locator(".coach-tip span").innerText();
    const tag = await target.evaluate((e) => e.tagName);
    if (tag === "SELECT") {
      const pick = /Sound Atlas/.test(said) ? /Sound Atlas/ : /Question|Pregunta/.test(said) ? /^(Question|Pregunta)$/ : /Bird activity/.test(said) ? /Bird activity/ : /tide mask/;
      const value = await target.evaluate((e, re) => [...e.options].find((o) => new RegExp(re).test(o.text)).value, pick.source);
      await target.selectOption(value);
    } else if (/Drag|Arrastra/.test(said)) {
      await drag(page, target, page.locator(step === 6 ? '[data-board="park"]' : '[data-point="birds"]'));
    } else if (tag === "TEXTAREA") await target.fill("Birds sing before the tide turns.");
    else if (step === 7 && tag === "INPUT") {
      await target.fill("investigates");
      await target.press("Enter");
    } else if (step === 8 && tag === "DIV") await target.locator("button").nth(1).click();
    else if (tag === "INPUT") await target.fill(fill[(await target.getAttribute("name")) || "practice name"]);
    else await target.click();
    await page.waitForTimeout(120);
  }
  if (shots) await page.screenshot({ path: path.join(shots, "stuck.png") });
  throw new Error(`the hints stopped leading forward at step ${[...seen].at(-1)}: ${await page.locator(".coach-tip").innerText()}`);
}

const checks = {
  async "the tutorial hints lead to the end and leave the library alone"() {
    const dir = temp();
    let { app, page, problems, outside } = await open(dir);
    await page.locator(".save-state.saved").waitFor();
    const before = fs.readFileSync(path.join(dir, "workspace.json"), "utf8");
    await page.locator(".welcome button").click();
    await page.locator(".field").waitFor();
    const steps = await followTutorial(page, async (step) => {
      if (shots) await page.screenshot({ path: path.join(shots, `tutorial-${step}.png`) });
    });
    assert.deepEqual(steps, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    await page.locator(".finale button").click();
    await page.locator(".standing", { hasText: "11 references" }).waitFor();
    assert.equal(await page.locator(".welcome").count(), 0);
    assert.match(await page.locator(".learn").innerText(), /Review tutorial/);
    await app.close();
    assert.equal(fs.readFileSync(path.join(dir, "workspace.json"), "utf8"), before);
    assert.deepEqual(problems, []);
    assert.deepEqual(outside, []);
  },
  async "the tutorial in Spanish keeps its place and can restart"() {
    const dir = temp();
    let { app, page, problems } = await open(dir, "es");
    await page.locator('button[lang="es"]').click();
    await page.locator(".learn").click();
    for (let i = 0; i < 2; i++) {
      await page.locator("[data-coach=on]").click();
      await page.waitForTimeout(120);
    }
    await page.locator("main[data-step='1']").waitFor();
    await app.close();
    ({ app, page, problems } = await open(dir, "es")); // practice progress survives a restart
    assert.match(await page.locator(".learn").innerText(), /paso 2 de 9/);
    await page.locator(".learn").click();
    assert.equal((await followTutorial(page)).at(-1), 9);
    await page.locator(".train-actions button").nth(2).click();
    await page.locator(".ask .primary").click();
    await page.locator("main[data-step='0'] .field").waitFor();
    await app.close();
    assert.deepEqual(problems, []);
  },
  async "first run, edit, quit and reopen"() {
    const dir = temp();
    let { app, page, problems, outside } = await open(dir);
    assert.match(await page.locator(".standing").innerText(), /11 references across 3 projects/);
    assert.equal(await page.evaluate(async () => (await document.fonts.load('16px "Schibsted Grotesk Variable"')).length > 0), true);
    if (shots) await page.screenshot({ path: path.join(shots, "desktop.png") });
    const crossing = page.locator(".crossing").nth(2);
    assert.equal(await crossing.getAttribute("aria-pressed"), "false");
    await crossing.click();
    assert.equal(await crossing.getAttribute("aria-pressed"), "true");
    for (let i = 0; i < 8; i++) await nav(page, i);
    await page.locator(".topbar .primary").click();
    await page.locator(".modal input").first().fill("Written just before quitting");
    await page.locator('.modal input[type="url"]').fill("https://example.com/a");
    await page.locator('.modal button[type="submit"]').click();
    await app.close();
    assert.equal(saved(dir).references[0].title, "Written just before quitting");
    assert.ok(saved(dir).references[1].projectIds.includes("showcase-ec-manglar"));
    ({ app, page } = await open(dir));
    assert.match(await page.locator(".standing").innerText(), /12 references/);
    await app.close();
    assert.deepEqual(problems, []);
    assert.deepEqual(outside, [], "the app must not contact the network");
  },
  async "web links leave the app, other pages cannot load in it"() {
    const { app, page } = await open(temp());
    await app.evaluate(({ shell }) => {
      global.opened = [];
      shell.openExternal = async (url) => void global.opened.push(url);
    });
    await page.evaluate(() => {
      window.open("https://example.com/one");
      window.open("file:///etc/passwd");
      location.href = "https://example.com/two";
    });
    await page.waitForTimeout(300);
    assert.deepEqual(await app.evaluate(() => global.opened), ["https://example.com/one", "https://example.com/two"]);
    assert.equal(app.windows().length, 1);
    assert.match(page.url(), /^app:\/\/entrama\//);
    assert.equal(await page.evaluate(async () => (await fetch("app://entrama/..%2fpackage.json")).status), 404);
    assert.equal(await page.evaluate(() => typeof window.require), "undefined");
    await app.close();
  },
  async "a damaged workspace opens the backup and says so"() {
    const dir = temp();
    let { app, page } = await open(dir);
    await page.waitForTimeout(200);
    await app.close();
    ({ app, page } = await open(dir)); // the second start makes the daily backup
    await app.close();
    fs.writeFileSync(path.join(dir, "workspace.json"), "{broken");
    ({ app, page } = await open(dir));
    assert.match(await page.locator(".standing").innerText(), /11 references/);
    await app.close();
    assert.ok(fs.readdirSync(dir).some((n) => n.startsWith("unreadable-")));
  },
  async "import checks the file, asks, and keeps a backup"() {
    const dir = temp();
    const { app, page, problems } = await open(dir);
    await nav(page, 7);
    const file = (name, content) => ({ name, mimeType: "application/json", buffer: Buffer.from(content) });
    const input = page.locator('input[type="file"]');
    await input.setInputFiles(file("bad.json", '{"references":1}'));
    await page.locator(".toast").waitFor();
    assert.match(await page.locator(".toast").innerText(), /Invalid workspace file/);
    const many = Array.from({ length: 2000 }, (_, i) => ({ id: `r${i}`, title: `Reference ${i}` }));
    await input.setInputFiles(file("big.json", JSON.stringify({ references: many, projects: [], collections: [] })));
    await page.locator(".ask .primary").click();
    await nav(page, 1);
    assert.match(await page.locator(".tally").innerText(), /2000 references/);
    await page.keyboard.press("Control+k");
    await page.keyboard.type("Reference 1999");
    await page.waitForFunction(() => document.querySelector(".tally").textContent.startsWith("1 "));
    await nav(page, 0);
    assert.equal(await page.locator(".global-search input").inputValue(), "", "the search ends when you leave the library");
    await page.locator(".global-search input").fill("Reference 1999"); // from any page, typing shows the results
    await page.locator(".tally", { hasText: /^1 / }).waitFor();
    await app.close();
    assert.equal(saved(dir).references.length, 2000);
    assert.ok(fs.readdirSync(path.join(dir, "Backups")).some((n) => n.startsWith("before-import")));
    assert.deepEqual(problems, []);
  },
  async "removing samples keeps your own items, in Spanish"() {
    const dir = temp();
    const { app, page, problems } = await open(dir, "es");
    await page.locator('button[lang="es"]').click();
    await page.locator(".topbar .primary").click();
    await page.locator(".modal input").first().fill("Propia");
    await page.locator('.modal button[type="submit"]').click();
    await page.locator(".sample-note button").click();
    await page.locator(".ask .primary").click();
    await page.locator(".standing", { hasText: "1 referencia" }).waitFor();
    await nav(page, 2);
    await page.locator(".empty-state button").click();
    await page.locator(".modal input").first().fill("Mi proyecto");
    await page.locator('.modal button[type="submit"]').click();
    await nav(page, 4);
    await page.locator("[data-new-canvas]").click();
    await page.locator('.modal input[name="name"]').fill("Mi lienzo");
    await page.locator(".modal select").selectOption({ label: "Mi proyecto" });
    await page.locator(".modal .primary").click();
    await page.locator(".map-head").waitFor();
    await app.close();
    const data = saved(dir);
    assert.deepEqual(data.references.map((r) => r.title), ["Propia"]);
    assert.deepEqual(data.canvases.map((c) => c.name), ["Mi lienzo"]);
    assert.equal(data.edges.length + data.nodes.length + data.collections.length, 0);
    assert.deepEqual(problems, []);
  },
  async "dropped and pasted things land where they should"() {
    const dir = earlier();
    const { app, page, problems } = await open(dir);
    await nav(page, 1);
    await page.locator("[data-files]").setInputFiles([
      { name: "Mark.png", mimeType: "image/png", buffer: fs.readFileSync(path.join(root, "extension", "icons", "128.png")) },
      { name: "Field notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") },
    ]);
    await page.locator(".cover img[src*=Mark]").waitFor();
    assert.ok(await page.locator(".cover img[src*=Mark]").evaluate((i) => i.naturalWidth === 128));
    const pdf = page.locator(".reference-title", { hasText: /^Field notes$/ });
    await pdf.click();
    await app.evaluate(({ shell }) => {
      global.opened = [];
      shell.openPath = async (p) => (global.opened.push(p), "");
    });
    await page.locator("[data-open-file]").click();
    await page.waitForTimeout(150);
    assert.match((await app.evaluate(() => global.opened))[0], /Files.Field notes-[0-9a-f]{8}\.pdf$/);
    await page.locator(".modal-head button").click();
    // Onto an open canvas, by drop and by paste
    await nav(page, 4);
    await page.locator(".atlas article > button", { hasText: "Dawn routes" }).click();
    await page.locator(".board").waitFor();
    await page.evaluate(() => {
      const box = document.querySelector(".board").getBoundingClientRect();
      const t = new DataTransfer();
      t.setData("text/uri-list", "https://example.org/dropped-page");
      t.setData("text/html", '<a href="https://example.org/dropped-page">A dropped page</a>');
      const at = { clientX: box.left + 60, clientY: box.top + 40, bubbles: true, cancelable: true, dataTransfer: t };
      const target = document.elementFromPoint(at.clientX, at.clientY);
      target.dispatchEvent(new DragEvent("dragover", at));
      target.dispatchEvent(new DragEvent("drop", at));
      const c = new DataTransfer();
      c.setData("text/plain", "Pasted words about the shore");
      document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: c, bubbles: true, cancelable: true }));
    });
    await page.locator(".card", { hasText: "A dropped page" }).waitFor();
    await page.locator(".card", { hasText: "Pasted words" }).waitFor();
    if (shots) await page.screenshot({ path: path.join(shots, "canvas-dropped.png") });
    await app.close();
    const d = saved(dir);
    const find = (t) => d.references.find((r) => r.title === t);
    assert.equal(find("Field notes").type, "pdf");
    assert.equal(find("A dropped page").url, "https://example.org/dropped-page");
    assert.deepEqual(find("A dropped page").projectIds, ["showcase-project-birds"]);
    assert.equal(find("Pasted words about the shore").type, "passage");
    assert.ok(d.nodes.every((n) => n.x || n.y), "every item has a place");
    assert.deepEqual(problems, []);
  },
  async "every link gets its website's thumbnail"() {
    const asked = [];
    const photo = fs.readFileSync(path.join(root, "public", "art", "samples", "3.jpg"));
    const icon = fs.readFileSync(path.join(root, "extension", "icons", "48.png"));
    const site = http.createServer((q, r) => {
      asked.push({ host: q.headers.host, url: q.url, agent: q.headers["user-agent"], cookie: q.headers.cookie });
      const send = (type, body, status = 200) => r.writeHead(status, { "Content-Type": type, "Set-Cookie": "seen=1; SameSite=None" }).end(body);
      if (q.url === "/photo.jpg") return send("image/jpeg", photo);
      if (q.url === "/icon.png") return send("image/png", icon);
      const meta = { "/article": "/photo.jpg?a=1&amp;b=2", "/small": "/icon.png", "/inward": `http://127.0.0.1:${site.address().port}/inward.jpg` }[q.url];
      if (q.url.startsWith("/photo.jpg?")) return send("image/jpeg", photo);
      if (q.url === "/gone") return send("text/html", "<body style='background:red'>Not here", 404);
      send("text/html", `<title>${q.url}</title>${meta ? `<meta content="${meta}" property=og:image>` : ""}<body style="margin:0;background:#0a7d32"><script>
        window.open("/popup"); Notification.requestPermission(); fetch("http://127.0.0.1:${site.address().port}/probe", { mode: "no-cors" }).catch(() => {});</script>`);
    });
    await new Promise((go) => site.listen(0, "127.0.0.1", go));
    const dir = temp();
    const { app, page, problems } = await open(dir, "en-US", [
      "--no-proxy-server",
      `--host-resolver-rules=MAP site.test 127.0.0.1:${site.address().port}, MAP * ~NOTFOUND`,
    ]);
    try {
      await nav(page, 7);
      await page.locator("[data-thumbnails] button").nth(1).click();
      const base = { type: "website", description: "", notes: "", tags: [], projectIds: [], author: "", source: "site.test", createdAt: new Date().toISOString() };
      const names = ["article", "small", "plain", "inward", "gone", "article#:~:text=words"];
      const references = names.map((n, i) => ({ ...base, id: `r${i}`, title: n, url: `http://site.test/${n}`, type: i === 5 ? "passage" : "website" }));
      await page.locator('input[type="file"]').last().setInputFiles({ name: "w.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ references, projects: [], collections: [] })) });
      await page.locator(".ask .primary").click();
      await nav(page, 1);
      await page.locator(".tally", { hasText: "6 references" }).waitFor();
      await page.waitForTimeout(400);
      assert.equal(asked.length, 0, "switched off means no visits");
      assert.match(await page.locator('.reference-card:has([data-clip="r2"]) .cover').innerText(), /site\.test/);
      await nav(page, 7);
      await page.locator("[data-thumbnails] button").first().click();
      await nav(page, 1);
      await page.waitForFunction(() => document.querySelectorAll(".cover img").length === 5, null, { timeout: 40000 });
      // A pixel of each thumbnail tells the photo from a screenshot of the green page.
      await page.waitForTimeout(400);
      const pictures = saved(dir).references.filter((r) => r.image).map((r) => [r.id, fs.readFileSync(path.join(dir, "Files", r.image), "base64")]);
      const seen = await page.evaluate(async (pictures) => {
        const out = {};
        for (const [id, data] of pictures) {
          const img = Object.assign(new Image(), { src: `data:image/webp;base64,${data}` });
          await img.decode();
          const c = document.createElement("canvas");
          c.width = c.height = 1;
          c.getContext("2d").drawImage(img, 0, 0, 1, 1);
          const [r, g, b] = c.getContext("2d").getImageData(0, 0, 1, 1).data;
          out[id] = [img.naturalWidth, g > 100 && r < 40 && b < 80 ? "green" : "photo"];
        }
        return out;
      }, pictures);
      assert.deepEqual(seen, { r0: [674, "photo"], r5: [674, "photo"], r1: [960, "green"], r2: [960, "green"], r3: [960, "green"] });
      const lead = await page.locator(".lead-item .cover").boundingBox();
      assert.ok(Math.abs(lead.height / lead.width - 447 / 674) < 0.02, "a thumbnail keeps its proportions");
      if (shots) await page.screenshot({ path: path.join(shots, "thumbnails.png") });
      assert.equal(asked.filter((a) => a.url === "/article").length, 1, "passages from one page share its picture");
      assert.ok(asked.every((a) => a.host === "site.test"), "a page cannot send the app to this computer");
      assert.ok(asked.every((a) => !/electron|trama/i.test(a.agent) && !a.cookie), "the site learns nothing about the app");
      assert.ok(!asked.some((a) => a.url === "/popup"));
      // The options in the dialog
      await page.locator('[data-clip="r0"]').click();
      const picture = page.locator(".picture-field");
      const first = await picture.locator("img").getAttribute("src");
      await picture.locator(".text-button", { hasText: "screenshot" }).click();
      await page.waitForFunction((old) => document.querySelector(".picture-field img")?.getAttribute("src") !== old, first, { timeout: 20000 });
      await page.locator('.modal button[type="submit"]').click();
      await page.locator('[data-clip="r2"]').click();
      await picture.locator(".text-button", { hasText: "Remove" }).click();
      await page.locator('.modal button[type="submit"]').click();
      await page.locator('[data-clip="r4"]').click();
      await page.locator("[data-picture]").setInputFiles({ name: "Mine.jpg", mimeType: "image/jpeg", buffer: photo });
      await picture.locator("img").waitFor();
      await page.locator('.modal button[type="submit"]').click();
      // A document added from disk shows its first page
      const paper = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.printToPDF({})).toString("base64"));
      await page.locator("[data-files]").setInputFiles({ name: "Paper.pdf", mimeType: "application/pdf", buffer: Buffer.from(paper, "base64") });
      await page.locator(".lead-item .cover.pdf img").waitFor({ timeout: 20000 });
      await page.waitForTimeout(500);
      await app.close();
      const kept = Object.fromEntries(saved(dir).references.map((r) => [r.id, r]));
      assert.ok(kept.r0.image && !first.endsWith(encodeURIComponent(kept.r0.image)));
      assert.ok(!kept.r2.image && kept.r2.noImage, "a removed thumbnail stays away");
      assert.match(kept.r4.image, /^Mine-/);
      assert.deepEqual(problems, []);
    } finally {
      site.close();
    }
  },
  async "canvases join, items link by dragging, and a conclusion becomes a document"() {
    const dir = earlier();
    const { app, page, problems, outside } = await open(dir);
    const card = (t) => page.locator(".card", { hasText: t });
    await nav(page, 4);
    if (shots) await page.screenshot({ path: path.join(shots, "canvases.png") });
    await drag(page, page.locator('[data-board="showcase-canvas-routes"] .pin'), page.locator('[data-board="showcase-canvas-shore"]'));
    await page.locator(".frame").nth(1).waitFor();
    assert.match(await page.locator("h1").innerText(), /Dawn routes \+ Shoreline field notes/);
    if (shots) await page.screenshot({ path: path.join(shots, "canvas-joined.png") });
    // A link across the two canvases, with a name
    await drag(page, card("Do quiet streets").locator(".pin.out"), card("Tidal rhythm"));
    await page.keyboard.type("depends on");
    await page.keyboard.press("Enter");
    await page.locator(".tag", { hasText: "depends on" }).waitFor();
    // Move a card, and a frame with everything in it
    const before = await card("Tidal rhythm").boundingBox();
    const frame = page.locator('[data-point="showcase-canvas-shore"]');
    const f = await frame.boundingBox();
    await page.mouse.move(f.x + f.width - 90, f.y + 12);
    await page.mouse.down();
    await page.mouse.move(f.x + f.width - 60, f.y + 52, { steps: 4 });
    await page.mouse.up();
    const after = await card("Tidal rhythm").boundingBox();
    assert.ok(Math.abs(after.x - before.x - 30) < 3 && Math.abs(after.y - before.y - 40) < 3);
    // Pull a pointer into empty space and pick a conclusion
    const board = await page.locator(".board").boundingBox();
    await drag(page, card("The Listening Walk").locator(".pin.out"), [board.x + board.width - 50, board.y + 60]);
    await page.locator(".quick button").last().click();
    await page.locator("[data-claim]").fill("Quiet hours matter more than quiet streets.");
    await page.locator(".segmented button", { hasText: "Likely" }).click();
    await page.locator(".weigh ul li", { hasText: "Tidal rhythm" }).locator("button").click();
    await page.locator(".weigh ul li", { hasText: "Do quiet streets" }).locator("button").click();
    await page.locator(".evidence li").nth(2).waitFor();
    await page.locator(".evidence li select").nth(1).selectOption("challenges");
    await page.locator(".writing > .text-button").click();
    const why = page.locator(".grow textarea").nth(1);
    assert.match(await why.inputValue(), /What supports it\n- The Listening Walk[^]*\[1\][^]*What challenges it\n- Tidal rhythm[^]*\[2\]/);
    await why.fill("The walk shows it [1]. The tide does not [2]. One question stays [3]");
    if (shots) await page.screenshot({ path: path.join(shots, "conclusion.png"), fullPage: true });
    await page.locator(".evidence li").nth(1).locator(".remove").click();
    assert.equal(await why.inputValue(), "The walk shows it [1]. The tide does not. One question stays [2]");
    for (const ext of ["pdf", "md"]) {
      const target = path.join(dir, `answer.${ext}`);
      await app.evaluate(({ dialog }, filePath) => void (dialog.showSaveDialog = async () => ({ canceled: false, filePath })), target);
      await page.locator(".writing .primary").click();
      for (let i = 0; i < 80 && !(fs.existsSync(target) && fs.statSync(target).size); i++) await page.waitForTimeout(100);
    }
    assert.equal(fs.readFileSync(path.join(dir, "answer.pdf")).subarray(0, 5).toString(), "%PDF-");
    if (shots) fs.copyFileSync(path.join(dir, "answer.pdf"), path.join(shots, "answer.pdf"));
    const text = fs.readFileSync(path.join(dir, "answer.md"), "utf8");
    assert.match(text, /^# Quiet hours matter more[^]*\*\*Confidence:\*\* Likely[^]*## Evidence\n\n1\. \*\*The Listening Walk/);
    await page.locator(".return").click();
    await page.locator(".card.conclusion", { hasText: "Quiet hours" }).waitFor();
    // Deleting a reference takes its cards and links along
    await nav(page, 1);
    await page.locator('.reference-card:has([data-clip="showcase-ref-03"]) .danger').click();
    await page.locator(".ask .primary").click();
    await page.locator(".tally", { hasText: "8 references" }).waitFor();
    await app.close();
    const d = saved(dir);
    const ids = new Set([...d.nodes.map((n) => n.id), ...d.canvases.map((c) => c.id)]);
    assert.ok(!d.nodes.some((n) => n.referenceId === "showcase-ref-03"));
    assert.ok(d.edges.every((e) => ids.has(e.from) && ids.has(e.to)));
    assert.equal(d.nodes.find((n) => /^Quiet hours/.test(n.title)).body, "The walk shows it. The tide does not. One question stays [1]");
    assert.deepEqual(problems, []);
    assert.deepEqual(outside, []);
  },
  async "titles open from far away, even with an unsteady hand"() {
    const dir = earlier();
    const { app, page, problems } = await open(dir);
    await nav(page, 4);
    await drag(page, page.locator('[data-board="showcase-canvas-routes"] .pin'), page.locator('[data-board="showcase-canvas-shore"]'));
    const joined = page.locator("h1", { hasText: "Dawn routes + Shoreline field notes" });
    await joined.waitFor();
    for (let i = 0; i < 2; i++) await page.locator(".zoom button").first().click();
    const press = async (target) => {
      const b = await target.boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2 + 5, b.y + b.height / 2 + 2, { steps: 3 });
      await page.mouse.up();
    };
    const title = page.locator('[data-point="showcase-canvas-shore"] > .jump');
    assert.ok(parseFloat(await title.evaluate((e) => getComputedStyle(e).fontSize)) * (await page.locator(".board").evaluate((e) => +e.style.getPropertyValue("--k"))) > 10);
    const before = saved(dir);
    await press(page.locator(".card", { hasText: "The Listening Walk" })); // anywhere on the card, not only on its words
    assert.match(await page.locator(".modal input").first().inputValue(), /^The Listening Walk/);
    await page.locator(".modal-head button").click();
    await press(page.locator(".card", { hasText: "Tidal rhythm" }));
    assert.equal(await page.locator(".modal input[name=title]").inputValue(), "Tidal rhythm");
    await page.locator(".modal-head button").click();
    await press(title);
    await page.locator("h1", { hasText: /^Shoreline field notes$/ }).waitFor();
    await page.locator(".return").click();
    await joined.waitFor();
    await page.locator('[data-part="showcase-canvas-routes"]').click();
    await page.locator("h1", { hasText: /^Dawn routes$/ }).waitFor();
    await app.close();
    assert.deepEqual(saved(dir).nodes, before.nodes, "clicking moves nothing");
    assert.deepEqual(problems, []);
  },
  async "older samples give way to Guayaquil and Galápagos, and own items stay"() {
    const dir = earlier();
    const before = saved(dir);
    const mine = { ...before.references[0], id: "mine", title: "My own source", projectIds: ["own", "showcase-project-birds"] };
    before.references.unshift(mine);
    before.projects.push({ ...before.projects[0], id: "own", name: "My project" });
    before.nodes.push({ id: "kept", canvasId: "showcase-canvas-routes", kind: "reference", referenceId: "mine", title: mine.title, x: 40, y: 700 });
    fs.writeFileSync(path.join(dir, "workspace.json"), JSON.stringify(before));
    const { app, page, problems, outside } = await open(dir, "es");
    await page.locator('button[lang="es"]').click();
    await page.locator("[data-renew]").click();
    await page.locator(".ask .primary").click();
    await page.locator(".standing", { hasText: "12 referencias" }).waitFor();
    assert.equal(await page.locator("[data-renew]").count(), 0);
    if (shots) await page.screenshot({ path: path.join(shots, "samples-es.png"), fullPage: true });
    await app.close();
    const d = saved(dir);
    assert.deepEqual(d.references[0], { ...mine, projectIds: ["own"], collectionIds: d.references[0].collectionIds });
    assert.ok(d.references.slice(1).every((r) => r.id.startsWith("showcase-ec-") && (r.image || r.type === "passage")));
    assert.deepEqual(d.projects.map((p) => p.id).slice(0, 1), ["own"]);
    assert.deepEqual(d.nodes.filter((n) => !n.id.startsWith("showcase-ec-")).map((n) => n.id), ["kept"]);
    assert.ok(d.canvases.some((c) => c.name === "Dawn routes") && !d.canvases.some((c) => c.name === "Shoreline field notes"));
    assert.ok(fs.readdirSync(dir, { recursive: true }).some((n) => /before-new-samples/.test(n)), "a backup is kept");
    assert.deepEqual(problems, []);
    assert.deepEqual(outside, []);
  },
  async "Overview follows the hour, by day and by night"() {
    const { app, page, problems } = await open(temp());
    const slope = async (time) => {
      await page.clock.setFixedTime(new Date(`2026-12-26T${time}:00`));
      await page.reload();
      await page.locator(".prints .newest img").waitFor();
      return page.evaluate(() => ({
        says: document.querySelector("h1").innerText,
        turn: +/rotate\((.+)\)/.exec(document.querySelector(".shutters path").getAttribute("transform"))[1],
        fall: parseFloat(getComputedStyle(document.querySelector(".photo")).getPropertyValue("--fall-x")),
        wall: getComputedStyle(document.querySelector(".wall")).backgroundColor,
      }));
    };
    const [morning, noon, afternoon, night] = [await slope("08:00"), await slope("12:20"), await slope("16:40"), await slope("23:55")];
    assert.deepEqual([morning, noon, afternoon, night].map((x) => x.says), ["8:00 AM", "12:20 PM", "4:40 PM", "11:55 PM"]);
    assert.ok(morning.turn > 100 && Math.abs(noon.turn - 90) < 8 && afternoon.turn < 45, "the light crosses the wall during the day");
    assert.ok(morning.fall < 0 && afternoon.fall > 0, "shadows fall away from the light");
    assert.notEqual(night.wall, noon.wall);
    // The light never gets in the way of a click
    await page.locator(".photo .cover").first().click();
    await page.locator(".modal").waitFor();
    await app.close();
    assert.deepEqual(problems, []);
  },
  async "the clock changes design in Settings and in Appearance, and is remembered"() {
    const dir = temp();
    const { app, page, problems } = await open(dir);
    while (!fs.existsSync(path.join(dir, "workspace.json"))) await page.waitForTimeout(50);
    const data = saved(dir);
    ["15:40", "09:20", "03:00"].forEach((t, i) => (data.references[i].createdAt = new Date(`2026-12-26T${t}:00`).toISOString()));
    fs.writeFileSync(path.join(dir, "workspace.json"), JSON.stringify(data));
    const size = (w, h) => app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [w, h]);
    await page.clock.setFixedTime(new Date("2026-12-26T15:47:00"));
    await page.reload();
    // Thread of the day: a knot for each thing saved today, and each opens it
    await page.locator("[data-clock=day] .kink").first().waitFor();
    assert.equal(await page.locator(".kink").count(), 3);
    await page.locator(".kink").last().click();
    assert.equal(await page.locator(".modal input").first().inputValue(), data.references[0].title);
    await page.keyboard.press("Escape");

    for (const design of ["written", "quipu", "net", "cards", "plain", "day"]) {
      await nav(page, 7);
      const choice = page.locator(`[data-choose=${design}]`);
      await choice.click();
      assert.equal(await choice.getAttribute("aria-pressed"), "true");
      assert.equal(await page.locator("[data-choose][aria-pressed=true]").count(), 1);
      await nav(page, 0);
      for (const [w, h] of [[720, 760], [1376, 800]]) {
        await size(w, h);
        await page.waitForFunction((w) => innerWidth === w, w);
        await page.waitForTimeout(150);
        const clock = page.locator(`.wall [data-clock=${design}]`);
        const heading = page.getByRole("heading", { level: 1 });
        assert.match(await heading.ariaSnapshot(), /3\s*:?\s*47|3:47 PM/, design);
        const fit = await page.evaluate(() => {
          const box = (q) => document.querySelector(q).getBoundingClientRect();
          const [button, time, words] = [box(".heading-tools"), box("h1"), box(".clock .standing")];
          const apart = (a, b) => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1;
          const main = document.querySelector(".main-area");
          return { wide: main.scrollWidth <= main.clientWidth, button: apart(button, time) && apart(button, words), words: apart(time, words), inside: time.width > 70 && time.height > 30 && time.left >= box(".wall").left && button.right <= innerWidth };
        });
        assert.deepEqual(fit, { wide: true, button: true, words: true, inside: true }, `${design} at ${w}`);
        if (shots) await clock.locator("xpath=ancestor::main").screenshot({ path: path.join(shots, `clock-${design}-${w}.png`) });
      }
    }
    // The written thread is tied to the newest picture
    await page.locator(".look").click();
    await page.locator("[data-clock-pick]").selectOption("written");
    await page.reload();
    await page.locator("[data-clock=written] h1 .wrap").waitFor();
    const [knot, print] = [await page.locator("[data-clock=written] h1 .wrap").boundingBox(), await page.locator(".newest .photo").boundingBox()];
    assert.ok(Math.abs(knot.y + knot.height / 2 - print.y) < 12 && knot.x > print.x && knot.x < print.x + print.width, "the bow sits on the edge of the picture");
    await app.close();
    assert.deepEqual(problems, []);
  },
  async "Overview and My Library show only what was saved in a stretch of time"() {
    const dir = temp();
    // A Wednesday, so that the week, the month and the year all began on different days
    const when = { today: "2026-12-16T08:00", week: "2026-12-14T00:00", month: "2026-12-13T23:59", year: "2026-11-30T23:59", before: "2025-12-31T23:59" };
    const references = Object.entries(when).map(([k, t], i) => ({ id: k, title: `Saved ${k}`, url: "", type: i % 2 ? "video" : "article", tags: [], projectIds: i ? [] : ["p"], createdAt: new Date(`${t}:00`).toISOString() }));
    fs.writeFileSync(path.join(dir, "workspace.json"), JSON.stringify({ references, projects: [{ id: "p", name: "Shore" }], collections: [], nodes: [], edges: [], canvases: [] }));
    const { app, page, problems } = await open(dir);
    await page.clock.setFixedTime(new Date("2026-12-16T15:00:00"));
    await page.reload();
    const time = page.locator(".main-area [data-span]");
    const labels = () => time.locator("option").allInnerTexts();
    await page.locator(".prints figure").first().waitFor();
    assert.deepEqual(await labels(), ["All the time (5)", "This year (4)", "This month (3)", "This week (2)", "Today (1)"]);
    for (const [span, n] of [["today", 1], ["week", 2], ["month", 3], ["year", 4], ["", 5]]) {
      await time.selectOption(span);
      assert.equal(await page.locator(".prints figure").count(), n, `Overview, ${span || "all"}`);
    }
    // The library counts within its other filters, and keeps its own choice of time
    await time.selectOption("week");
    await nav(page, 1);
    assert.equal(await time.inputValue(), "");
    await page.getByLabel("Filter by type").selectOption("video");
    assert.deepEqual(await labels(), ["All the time (2)", "This year (2)", "This month (1)", "This week (1)", "Today (0)"]);
    assert.equal(await time.locator("option").last().isDisabled(), true);
    await time.selectOption("month");
    assert.match(await page.locator(".tally").innerText(), /^1 reference$/);
    await page.getByLabel("Filter by type").selectOption("article");
    await time.selectOption("today");
    await page.getByLabel("Filter by type").selectOption("video");
    await page.getByRole("button", { name: "Clear filters" }).click();
    assert.match(await page.locator(".tally").innerText(), /^5 references$/);
    // A choice that runs out of items says so
    await nav(page, 0);
    await time.selectOption("today");
    await page.clock.setFixedTime(new Date("2026-12-17T09:00:00"));
    await nav(page, 7);
    await nav(page, 0);
    await page.locator(".none button").click();
    assert.equal(await page.locator(".prints figure").count(), 5);
    await app.close();
    assert.deepEqual(problems, []);
  },
  async "the search bar finds a canvas by its name, its project or what is on it"() {
    const { app, page, problems } = await open(temp());
    await nav(page, 4);
    const find = page.locator(".finder input");
    const names = () => page.locator(".atlas strong").allInnerTexts();
    assert.equal((await names()).length, 3);
    await find.fill("nursery galapagos"); // without the accent, and in any order
    assert.deepEqual(await names(), ["The nursery of Galápagos", "The mangrove on both shores"]);
    if (shots) await page.screenshot({ path: path.join(shots, "canvas-search.png") });
    await find.fill("Quevedo"); // the author of a source on it
    assert.deepEqual(await names(), ["Guayaquil and its water"]);
    assert.match(await page.locator(".atlas .found").innerText(), /estero salado/);
    await find.fill("penguins");
    assert.match(await page.locator(".maps [role=status]").innerText(), /No canvas matches “penguins”/);
    await page.locator(".maps [role=status] button").click();
    assert.equal((await names()).length, 3);
    await find.fill("both shores");
    await find.press("Enter");
    await page.locator("h1", { hasText: /^The mangrove on both shores$/ }).waitFor();
    // It also works from inside a canvas, and Escape goes back to it
    await find.fill("water");
    assert.deepEqual((await names())[0], "Guayaquil and its water");
    await find.press("Escape");
    await page.locator(".board .card.conclusion").waitFor();
    await find.fill("water");
    await page.locator(".atlas article > button").first().click();
    await page.locator("h1", { hasText: /^Guayaquil and its water$/ }).waitFor();
    assert.equal(await find.inputValue(), "");
    await page.locator(".return", { hasText: "All canvases" }).click();
    await page.locator(".atlas").waitFor();
    await app.close();
    assert.deepEqual(problems, []);
  },
  async "a full canvas narrows by time and type, folds, and arranges itself"() {
    const dir = temp();
    const now = new Date();
    const ago = (days) => new Date(+now - days * 864e5).toISOString();
    const types = ["image", "video", "pdf", "article", "website", "passage", "audio", "publication"];
    const references = Array.from({ length: 240 }, (_, i) => ({
      id: `r${i}`, title: `Source ${i}`, url: "", type: types[i % 8], notes: "Some words", createdAt: i < 3 ? now.toISOString() : ago(800 + i),
    }));
    const nodes = [
      ...references.map((r, i) => ({ id: `n${i}`, canvasId: i < 200 ? "big" : "small", kind: "reference", referenceId: r.id, title: r.title, x: 50 + (i % 7) * 60, y: 50 + (i % 11) * 40 })),
      { id: "old", canvasId: "big", kind: "note", title: "Old idea", x: 50, y: 50 },
      { id: "end", canvasId: "big", kind: "conclusion", title: "The end", x: 60, y: 60 },
    ];
    const edge = (from, to) => ({ id: `${from}-${to}`, canvasId: "big", from, to, label: "leads to" });
    fs.writeFileSync(path.join(dir, "workspace.json"), JSON.stringify({
      references, projects: [], collections: [], nodes,
      edges: [edge("n0", "n1"), edge("n1", "n2"), edge("n2", "n0"), edge("n2", "end"), { ...edge("n5", "n210"), canvasId: "both" }],
      canvases: [{ id: "big", name: "Big" }, { id: "small", name: "Small" }, { id: "both", name: "Both", sources: ["big", "small"] }],
    }));
    const { app, page, problems } = await open(dir);
    await nav(page, 4);
    await page.locator('[data-board="big"] > button').click();
    const cards = page.locator(".card");
    assert.equal(await cards.count(), 202);
    // Items that lie on top of each other are spread out, and can go back
    const overlaps = () => page.evaluate(() => {
      const all = [...document.querySelectorAll(".card")].map((e) => [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight]);
      return all.filter((a, i) => all.some((b, j) => j > i && a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3])).length;
    });
    const mess = await overlaps();
    assert.ok(mess > 100);
    await page.locator("[data-arrange]").click();
    assert.equal(await overlaps(), 0);
    const top = (t) => page.locator(`.card:has([title="${t}"])`).evaluate((e) => e.offsetTop);
    assert.ok((await top("Source 2")) < (await top("The end")), "what leads to a conclusion hangs above it");
    if (shots) await page.screenshot({ path: path.join(shots, "canvas-full.png") });
    await page.locator("[data-arrange]").click();
    assert.equal(await overlaps(), mess);
    await page.locator("[data-arrange]").click();
    // The dropdowns
    await page.locator("[data-group]").selectOption("document");
    assert.equal(await cards.count(), 50); // PDFs and publications
    assert.match(await page.locator(".sieve [role=status]").innerText(), /50 of 202 shown/);
    await page.locator("[data-group]").selectOption("");
    await page.locator("[data-span]").selectOption("today");
    assert.deepEqual(await cards.locator(".jump").allInnerTexts(), ["Source 0", "Source 1", "Source 2"]);
    assert.ok(await page.locator('[data-group] option[value="audio"]').evaluate((e) => e.disabled));
    // A new idea stays in sight
    await page.locator("[data-group]").selectOption("image");
    await page.locator("[data-add-item]").click();
    await page.locator(".modal input[name=title]").fill("Fresh idea");
    await page.locator(".modal .primary").click();
    await page.locator(".card", { hasText: "Fresh idea" }).waitFor();
    assert.equal(await cards.count(), 4);
    await page.locator(".sieve .text-button").click();
    assert.equal(await cards.count(), 203);
    // Folding a joined canvas ties its links to its sheet
    await page.locator(".return").click();
    await page.locator('[data-board="both"] > button').click();
    await page.locator('[data-point="big"] > .jump').hover();
    await page.locator('[data-point="big"] > .crease').click();
    assert.equal(await cards.count(), 40);
    await page.locator("[data-group]").selectOption("idea"); // a filter also looks inside folded canvases
    assert.deepEqual((await cards.locator(".jump").allInnerTexts()).sort(), ["Fresh idea", "Old idea"]);
    await page.locator(".sieve .text-button").click();
    assert.equal(await cards.count(), 40);
    if (shots) await page.screenshot({ path: path.join(shots, "canvas-folded.png") });
    await app.close();
    assert.deepEqual(saved(dir).canvases.find((c) => c.id === "both").folded, ["big"]);
    assert.ok(Date.parse(saved(dir).nodes.find((n) => n.title === "Fresh idea").createdAt) >= +now - 1000);
    assert.deepEqual(problems, []);
  },
  async "back returns through pages, projects and canvases, at the same height"() {
    const { app, page, problems } = await open(temp());
    const back = page.locator("[data-back]");
    const where = () => page.locator("h1").first().innerText();
    assert.ok(await back.isDisabled(), "nothing to go back to yet");
    await nav(page, 1);
    const main = page.locator(".main-area");
    await page.locator(".desk").waitFor();
    await main.evaluate((e) => e.scrollTo(0, 260));
    await page.waitForTimeout(150);
    await nav(page, 2);
    await page.locator(".ledger > button").first().click();
    const project = await where();
    await nav(page, 4);
    assert.equal(await main.evaluate((e) => e.scrollTop), 0);
    await page.locator('[data-board="showcase-ec-orillas"] > button').click();
    await page.locator("[data-part]").first().click();
    const inner = await where();
    await back.click();
    assert.notEqual(await where(), inner);
    assert.equal(await page.locator(".return").innerText(), "All canvases");
    // The conclusion closes first
    await page.locator(".card.conclusion .jump").click();
    await page.locator(".conclusion").waitFor();
    await page.keyboard.press("Alt+ArrowLeft");
    await page.locator(".board").waitFor();
    await page.keyboard.press("Alt+ArrowLeft");
    await page.locator(".atlas").waitFor();
    await page.evaluate(() => window.dispatchEvent(new MouseEvent("mouseup", { button: 3, cancelable: true })));
    assert.equal(await where(), project);
    await back.click();
    await page.locator(".ledger").waitFor();
    await back.click();
    await page.locator(".desk").waitFor();
    assert.equal(await main.evaluate((e) => e.scrollTop), 260);
    // A search is a step too
    await back.click();
    await page.locator(".wall h1").waitFor();
    assert.ok(await back.isDisabled());
    await page.locator(".global-search input").fill("santay");
    await page.locator(".tally").waitFor();
    await back.click();
    await page.locator(".wall h1").waitFor();
    assert.equal(await page.locator(".global-search input").inputValue(), "");
    await app.close();
    assert.deepEqual(problems, []);
  },
  async "a canvas goes to the trash and comes back whole"() {
    const dir = temp();
    const { app, page, problems } = await open(dir);
    await nav(page, 4);
    await page.waitForTimeout(400);
    const by = (list) => [...list].sort((a, b) => (a.id < b.id ? -1 : 1));
    const before = saved(dir);
    const key = "showcase-ec-orillas";
    // A canvas inside another one stays
    await page.locator('[data-board="showcase-ec-ciudad"]').hover();
    await page.locator('[data-board="showcase-ec-ciudad"] [data-delete-canvas]').click();
    await page.locator(".toast", { hasText: "Remove it there first" }).waitFor();
    assert.equal(await page.locator(".atlas article").count(), 3);
    // From the open canvas
    await page.locator(`[data-board="${key}"] > button`).click();
    await page.locator(".map-title [data-delete-canvas]").click();
    await page.locator(".atlas").waitFor();
    assert.equal(await page.locator(".atlas article").count(), 2);
    await page.waitForTimeout(400);
    const gone = saved(dir);
    assert.ok(!gone.nodes.some((n) => n.canvasId === key) && !gone.edges.some((e) => e.canvasId === key));
    assert.equal(gone.references.length, before.references.length);
    await page.locator("[data-undo]").click();
    await page.locator(".map-title h1", { hasText: "both shores" }).waitFor();
    await page.locator(".toast").waitFor({ state: "detached" });
    // From the list, and for good. Going back passes over it.
    await nav(page, 4);
    await page.waitForTimeout(400);
    const again = saved(dir);
    assert.deepEqual(again.canvases, before.canvases);
    assert.deepEqual(by(again.nodes), by(before.nodes));
    assert.deepEqual(by(again.edges), by(before.edges));
    await page.locator(`[data-board="${key}"]`).hover();
    await page.locator(`[data-board="${key}"] [data-delete-canvas]`).click();
    await page.locator("[data-back]").click();
    await page.locator(".wall h1").waitFor();
    await app.close();
    assert.equal(saved(dir).canvases.length, 2);
    assert.deepEqual(problems, []);
  },
  async "Appearance changes the look from any page and is remembered"() {
    const { app, page, problems } = await open(temp());
    const paint = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await page.locator(".look").click();
    const panel = page.locator(".look-panel");
    await panel.locator("[data-look=theme] button", { hasText: "Light" }).click();
    const light = await paint();
    await panel.locator("[data-look=theme] button", { hasText: "Dark" }).click();
    assert.notEqual(await paint(), light);
    await panel.locator("[data-look=sun] button", { hasText: "Off" }).click();
    await page.locator(".shutters").waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });
    await page.reload();
    await page.locator(".wall h1").waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
    assert.equal(await page.locator(".shutters").count(), 0);
    // Every button of the top bar fits at the smallest window, and the panel stays inside it
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(720, 540));
    await page.waitForTimeout(200);
    await page.locator(".look").click();
    for (const part of [".topbar > .primary", ".look-panel"]) {
      const box = await page.locator(part).boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= 720, `${part} is inside the window`);
    }
    await app.close();
    assert.deepEqual(problems, []);
  },
  async "a large photo is shown from a light copy and kept as it was"() {
    const dir = temp();
    const { app, page, problems } = await open(dir);
    const photo = Buffer.from(
      await page.evaluate(async () => {
        const c = new OffscreenCanvas(4000, 3000);
        const pen = c.getContext("2d");
        for (let i = 0; i < 600; i++) {
          pen.fillStyle = `hsl(${i * 7} 60% 50%)`;
          pen.fillRect((i * 173) % 4000, (i * 97) % 3000, 260, 190);
        }
        const blob = await c.convertToBlob({ type: "image/jpeg", quality: 0.95 });
        return Array.from(new Uint8Array(await blob.arrayBuffer()));
      }),
    );
    await nav(page, 1);
    await page.locator("[data-files]").setInputFiles({ name: "Malecon.jpg", mimeType: "image/jpeg", buffer: photo });
    await page.locator(".cover img[src$='.webp'][src*=Malecon]").first().waitFor();
    await page.waitForTimeout(500);
    const item = saved(dir).references.find((r) => r.title === "Malecon");
    assert.notEqual(item.image, item.file);
    assert.ok(fs.readFileSync(path.join(dir, "Files", item.file)).equals(photo), "the original is untouched");
    assert.deepEqual(
      await page.locator(".cover img[src*=Malecon]").first().evaluate((i) => [i.naturalWidth, i.naturalHeight]),
      [1440, 1080],
    );
    // Freeing space spares what the library uses
    await nav(page, 7);
    await page.locator(".weights dd").first().waitFor();
    await page.locator(".settings button", { hasText: "Free up space" }).click();
    await page.locator("[role=status]", { hasText: /freed\.|nothing to free/ }).waitFor();
    assert.ok(fs.existsSync(path.join(dir, "Files", item.file)) && fs.existsSync(path.join(dir, "Files", item.image)));
    await app.close();
    assert.deepEqual(problems, []);
  },
  async "a piece gathers pictures and sounds, ties them, and saves a board that plays"() {
    const dir = temp();
    const out = temp();
    let { app, page, problems, outside } = await open(dir);
    const shot = async (name) => shots && page.screenshot({ path: path.join(shots, `piece-${name}.png`) });
    await nav(page, 5);
    await page.locator("[data-example]").click();
    await page.locator(".artboard .item").nth(9).waitFor();
    // Everything sits inside the sheet, and nothing covers anything else
    const boxes = await page.locator(".artboard .item").evaluateAll((all) => all.map((e) => [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight]));
    for (const [i, [x, y, w, h]] of boxes.entries()) {
      assert.ok(x >= 0 && y >= 0 && x + w <= 1601 && y + h <= 1001, `item ${i} is outside: ${boxes[i]}`);
      for (const [X, Y, W, H] of boxes.slice(i + 1)) assert.ok(x + w <= X + 1 || X + W <= x + 1 || y + h <= Y + 1 || Y + H <= y + 1, "items overlap");
    }
    assert.equal(await page.locator(".ties g").count(), 3);
    await page.locator("[data-colours]").click();
    await page.locator(".palette li").nth(4).waitFor();
    for (const look of ["wall", "page", "darkroom", "cloth"]) {
      await page.locator(`[data-look-choice=${look}]`).click();
      await page.waitForTimeout(250);
      await shot(look);
    }
    // A picture plays the sound tied to it, and stops again
    const play = page.locator(".picture > .play").first();
    await play.click();
    await page.locator(".sound .play[data-on]").waitFor();
    await page.waitForFunction(() => +getComputedStyle(document.querySelector(".sound:has(.play[data-on])")).getPropertyValue("--at") > 0);
    await shot("playing");
    await play.click();
    await page.waitForFunction(() => !document.querySelector("[data-on]"));

    // The person's own files, through the file button
    const wav = path.join(out, "Lluvia.wav");
    const samples = Buffer.alloc(16000);
    for (let i = 0; i < 8000; i++) samples.writeInt16LE(Math.round(Math.sin(i / 6) * 9000 * (i / 8000)), i * 2);
    const head = Buffer.from("524946460000000057415645666d74201000000001000100401f0000803e0000020010006461746100000000", "hex");
    head.writeUInt32LE(36 + samples.length, 4);
    head.writeUInt32LE(samples.length, 40);
    fs.writeFileSync(wav, Buffer.concat([head, samples]));
    await page.locator("[data-piece-files]").setInputFiles([wav, path.join(root, "public/art/ecuador/guacamayo.jpg")]);
    const own = page.locator(".item.sound", { hasText: "Lluvia" });
    await own.waitFor();
    const bird = page.locator('.item.picture[aria-label="guacamayo"]');
    await bird.waitFor();
    await own.locator("p span", { hasText: "0:01" }).waitFor();
    // Tie, move, resize, remove and undo
    await bird.click({ position: { x: 20, y: 20 } });
    await page.locator("[data-tie]").click();
    await own.locator("p").click();
    await bird.locator(".play").waitFor();
    assert.equal(await page.locator(".ties g").count(), 4);
    await bird.click({ position: { x: 20, y: 20 } });
    const wide = await bird.evaluate((e) => e.offsetWidth);
    await bird.evaluate((e) => e.scrollIntoView({ block: "center" })); // clear of the message in the corner
    const grip = await bird.locator(".grip").boundingBox();
    await page.mouse.move(grip.x + 8, grip.y + 8);
    await page.mouse.down();
    await page.mouse.move(grip.x - 30, grip.y - 30, { steps: 4 });
    await page.mouse.up();
    assert.ok((await bird.evaluate((e) => e.offsetWidth)) < wide, "the picture did not get smaller");
    const left = await bird.evaluate((e) => e.offsetLeft);
    const b = await bird.boundingBox();
    await page.mouse.move(b.x + 20, b.y + 20);
    await page.mouse.down();
    await page.mouse.move(b.x + 80, b.y + 10, { steps: 4 });
    await page.mouse.up();
    assert.notEqual(await bird.evaluate((e) => e.offsetLeft), left);
    await page.locator("[data-take]").click();
    assert.equal(await bird.count(), 0);
    await page.locator("[role=status] button", { hasText: "Undo" }).click();
    await bird.locator(".play").waitFor();
    await page.locator("[data-add-note]").click();
    await page.locator("dialog textarea").fill("Sal & agua <b>");
    await page.locator("dialog .primary").click();
    await page.locator(".item.slip", { hasText: "Sal & agua <b>" }).waitFor();
    await page.locator(".stand").click({ position: { x: 2, y: 2 } });
    await page.keyboard.press("Escape");
    await page.evaluate(() => document.activeElement.blur());

    // Both kinds of board, saved through the real dialog's answer
    for (const kind of ["png", "html"]) {
      const file = path.join(out, `board.${kind}`);
      await app.evaluate(({ dialog }, filePath) => void (dialog.showSaveDialog = async () => ({ canceled: false, filePath })), file);
      await page.locator("[data-save-board]").click();
      await page.locator(`[data-save=${kind}]`).click();
      await page.locator("[role=status]", { hasText: "Board saved" }).waitFor({ timeout: 30000 });
      await page.locator("dialog").waitFor({ state: "detached" });
      if (shots) fs.copyFileSync(file, path.join(shots, `board.${kind}`));
    }
    const png = fs.readFileSync(path.join(out, "board.png"));
    assert.equal(png.readUInt32BE(16), 3200);
    assert.ok(png.readUInt32BE(20) < 3000, "the title block is taller than it should be");
    assert.ok(png.length > 1e6, "the picture looks empty");
    const text = fs.readFileSync(path.join(out, "board.html"), "utf8");
    assert.doesNotMatch(text.replace(/data:[^"')]+/g, ""), /app:\/\/|src="\/|data-tool/);
    const seen = app.waitForEvent("window");
    await app.evaluate(({ BrowserWindow }, file) => void new BrowserWindow({ width: 1300, height: 900 }).loadFile(file), path.join(out, "board.html"));
    const board = await seen;
    board.on("pageerror", (e) => problems.push(e.message));
    await board.waitForLoadState();
    await board.locator(".picture[data-play]").first().click();
    await board.locator(".sound .play[data-on]").waitFor();
    assert.equal(await board.locator(".picture[data-play]").count(), 4);
    assert.equal(await board.evaluate(() => [...document.fonts].some((f) => /Schibsted/.test(f.family) && f.status === "loaded")), true);
    if (shots) await board.screenshot({ path: path.join(shots, "piece-saved-page.png") });
    await board.close();

    // It is still there after a restart, and the Canvas page does not mix it with research
    await app.close();
    ({ app, page, problems } = await open(dir));
    await nav(page, 4);
    assert.equal(await page.locator(".atlas article", { hasText: "Rising room" }).count(), 0);
    await nav(page, 5);
    await page.locator(".small-sheet .item").nth(12).waitFor();
    await shot("list");
    await page.locator(".racks .cover-all").click();
    assert.equal(await page.locator(".ties g").count(), 4);
    await page.locator("[data-delete-piece]").click();
    await page.locator("[role=status] button", { hasText: "Undo" }).click();
    await page.locator(".racks [data-piece]").waitFor();
    await app.close();
    assert.deepEqual(problems, []);
    assert.deepEqual(outside, []);
  },
  async "videos from sites and from the computer play over the sheet and in the saved page"() {
    const dir = temp();
    const out = temp();
    const { app, page, problems } = await open(dir, "en-US", []);
    // Stand-ins for the sites, so that the test needs no connection
    const visited = [];
    await page.context().route(/^https:/, (route) => {
      visited.push(route.request().url());
      return route.fulfill({ contentType: "text/html", body: "<title>player</title><body style='background:#0a7d32'>" });
    });
    await nav(page, 7);
    await page.locator("[data-thumbnails] button").nth(1).click(); // the app itself visits nothing
    await nav(page, 5);
    await page.locator("[data-new-piece]").click();
    await page.locator("dialog input[name=name]").fill("Films");
    await page.locator("dialog .primary").click();
    const cases = [
      ["https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=1m5s", "https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?autoplay=1&rel=0&start=65"],
      ["youtu.be/aqz-KE-bpKQ", "https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?autoplay=1&rel=0"],
      ["https://www.youtube.com/shorts/aqz-KE-bpKQ", "https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?autoplay=1&rel=0"],
      ["https://vimeo.com/76979871/abcdef1234", "https://player.vimeo.com/video/76979871?autoplay=1&dnt=1&h=abcdef1234"],
      ["https://www.instagram.com/someone/reel/C1a2B3c4D5e/?igsh=x", "https://www.instagram.com/reel/C1a2B3c4D5e/embed/"],
      ["https://www.tiktok.com/@someone/video/7106594312292453675", "https://www.tiktok.com/player/v1/7106594312292453675?autoplay=1&rel=0"],
      ["https://www.youtube.com/@someone", null],
      ["https://example.org/watch?v=aqz-KE-bpKQ", null],
    ];
    let films = 0;
    for (const [n, [typed, player]] of cases.entries()) {
      await page.locator("[data-add-link]").click();
      await page.locator("dialog input[name=url]").fill(typed);
      await page.locator("dialog .primary").click();
      await page.locator(".artboard .item").nth(n).waitFor();
      films += player ? 1 : 0;
      assert.equal(await page.locator(".artboard .roll").count(), films, typed);
      if (player) assert.ok((await page.locator(".artboard .roll").evaluateAll((all) => all.map((e) => e.dataset.film))).includes(player), typed);
    }
    assert.deepEqual(visited, [], "nothing loads before play is pressed");
    await page.locator('.roll[data-film*="vimeo"]').click();
    await page.locator(".theatre iframe").waitFor();
    await page.waitForFunction(() => document.querySelector(".theatre iframe").offsetWidth > 480);
    await page.frameLocator(".theatre iframe").locator("body").waitFor();
    assert.match(visited[0], /^https:\/\/player\.vimeo\.com\/video\/76979871/);
    if (shots) await page.screenshot({ path: path.join(shots, "film-open.png") });
    await page.locator(".theatre button").focus();
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".theatre").count(), 0);

    // A video file of the person's own
    const bytes = await page.evaluate(async () => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 320, height: 180 });
      const pen = canvas.getContext("2d");
      const recorder = new MediaRecorder(canvas.captureStream(20), { mimeType: "video/webm" });
      const parts = [];
      recorder.ondataavailable = (e) => parts.push(e.data);
      recorder.start();
      for (let i = 0; i < 16; i++) {
        pen.fillStyle = `hsl(${i * 20} 70% 50%)`;
        pen.fillRect(0, 0, 320, 180);
        await new Promise((go) => setTimeout(go, 50));
      }
      await new Promise((go) => ((recorder.onstop = go), recorder.stop()));
      return Array.from(new Uint8Array(await new Blob(parts).arrayBuffer()));
    });
    await page.locator("[data-piece-files]").setInputFiles({ name: "Ensayo.webm", mimeType: "video/webm", buffer: Buffer.from(bytes) });
    const own = page.locator('.item[aria-label="Ensayo"] .roll');
    await own.click();
    await page.waitForFunction(() => document.querySelector(".theatre video")?.currentTime > 0);
    await page.locator(".theatre button").click();
    if (shots) await page.screenshot({ path: path.join(shots, "film-sheet.png") });

    const file = path.join(out, "films.html");
    await app.evaluate(({ dialog }, filePath) => void (dialog.showSaveDialog = async () => ({ canceled: false, filePath })), file);
    await page.locator("[data-save-board]").click();
    await page.locator("[data-save=html]").click();
    await page.locator("[role=status]", { hasText: "Board saved" }).waitFor({ timeout: 30000 });
    const seen = app.waitForEvent("window");
    await app.evaluate(({ BrowserWindow }, saved) => void new BrowserWindow({ width: 1200, height: 800 }).loadFile(saved), file);
    const board = await seen;
    board.on("pageerror", (e) => problems.push(e.message));
    await board.waitForLoadState();
    assert.equal(await board.locator(".roll").count(), 7);
    await board.locator('.roll[data-film^="file:"]').click();
    await board.waitForFunction(() => document.querySelector(".theatre video")?.currentTime > 0);
    await board.locator(".theatre button").click();
    await board.locator('.roll[data-film*="tiktok"]').click();
    await board.locator(".theatre iframe").waitFor();
    await app.close();
    assert.deepEqual(problems, []);
  },
};
(async () => {
  const results = await Promise.all(
    Object.entries(checks).filter(([name]) => name.includes(process.argv[2] || "")).map(async ([name, run]) => {
      try {
        await run();
        console.log("ok  ", name);
        return true;
      } catch (error) {
        console.log("FAIL", name, "\n", error.message);
        return false;
      }
    }),
  );
  process.exit(results.every(Boolean) ? 0 : 1);
})();

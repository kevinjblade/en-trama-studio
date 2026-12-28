// Saves from a real Chrome or Edge into the real app. Run after `npm run build`, with En-Trama closed.
// CHROME must point to a browser that still accepts --load-extension, such as Chrome for Testing.
const { _electron, chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const root = path.join(__dirname, "..");
const shots = process.env.SHOTS;
const temp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), name));
const sandbox = process.getuid?.() === 0 ? ["--no-sandbox"] : [];
const PNG = fs.readFileSync(path.join(root, "extension", "icons", "128.png"));
const html = `<!doctype html><title>Tide tables</title><meta property="og:image" content="/shore.png">
<meta name="author" content="A. Mora"><style>body{font:20px/1.6 Georgia;margin:60px;max-width:640px}*{letter-spacing:0}button{background:red!important}</style>
<h1>Reading a tide table</h1><p id="a">Low water comes about fifty minutes later each day.</p>
<p>See the <a id="link" href="https://example.org/tide-tables">full tables</a>.</p><img id="pic" src="/shore.png" width="80" height="80">
<p><input id="box" value="private words"></p>`;

(async () => {
  const site = http.createServer((q, r) => {
    r.setHeader("Content-Type", q.url === "/shore.png" ? "image/png" : "text/html");
    r.end(q.url === "/shore.png" ? PNG : html);
  });
  await new Promise((go) => site.listen(0, "127.0.0.1", go));
  const dir = temp("entrama-link-");
  const open = () =>
    _electron.launch({ args: [root, "--lang=en-US", "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", ...sandbox], env: { ...process.env, ENTRAMA_DATA_DIR: dir } });
  const read = () => JSON.parse(fs.readFileSync(path.join(dir, "workspace.json"), "utf8"));
  const until = async (test, what) => {
    for (let i = 0; i < 80; i++) {
      try {
        const v = test();
        if (v) return v;
      } catch {}
      await new Promise((go) => setTimeout(go, 100));
    }
    throw new Error(`never happened: ${what}`);
  };
  let app = await open();
  let page = await app.firstWindow();
  await page.locator("h1").waitFor();
  const browser = await chromium.launchPersistentContext(temp("entrama-chrome-"), {
    executablePath: process.env.CHROME || "/usr/bin/google-chrome",
    headless: false,
    args: [`--disable-extensions-except=${root}/extension`, `--load-extension=${root}/extension`, ...sandbox],
  });
  try {
    const worker = browser.serviceWorkers()[0] || (await browser.waitForEvent("serviceworker"));
    assert.match(worker.url(), /ojobmaefkinobacnhdhmbopcibihkikg/);
    const tab = await browser.newPage();
    await tab.goto(`http://127.0.0.1:${site.address().port}/`);
    const select = async () => {
      const b = await tab.locator("#a").boundingBox();
      await tab.mouse.move(b.x + 1, b.y + 12);
      await tab.mouse.down();
      await tab.mouse.move(b.x + 480, b.y + 14, { steps: 5 });
      await tab.mouse.up();
      await tab.waitForTimeout(250);
      return b;
    };
    const clickSave = async () => {
      // The button lives in a closed shadow root, so look for its place on screen.
      const spot = await tab.evaluate(() => {
        for (let y = 0; y < innerHeight; y += 6)
          for (let x = 0; x < innerWidth; x += 12)
            if (document.elementFromPoint(x, y)?.localName === "en-trama-clipper") return [x + 10, y + 8];
      });
      assert.ok(spot, "the save button shows beside the selection");
      await tab.mouse.click(...spot);
    };

    await select();
    if (shots) await tab.screenshot({ path: path.join(shots, "browser-select.png") });
    await clickSave();
    const passage = await until(() => read().references.find((r) => r.type === "passage" && !r.id.startsWith("showcase")), "the passage reaches the library");
    assert.match(passage.notes, /^Low water comes about/);
    assert.match(passage.url, /#:~:text=Low%20water/);
    assert.ok(passage.image, "the passage carries the thumbnail of its page");
    assert.equal(fs.readdirSync(path.join(dir, "Inbox")).length, 0, "the inbox empties after the save");
    await tab.waitForTimeout(200);
    if (shots) await tab.screenshot({ path: path.join(shots, "browser-saved.png") });
    if (shots) await page.screenshot({ path: path.join(shots, "app-arrived.png") });
    console.log("ok   selecting text and clicking the button saves it");

    // Right-click choices, without the native menu
    const menu = (info) =>
      worker.evaluate(async (info) => {
        const [tab] = await chrome.tabs.query({ url: "http://127.0.0.1/*" });
        chrome.contextMenus.onClicked.dispatch(info, tab);
      }, info);
    await menu({ menuItemId: "image", srcUrl: `http://127.0.0.1:${site.address().port}/shore.png` });
    await menu({ menuItemId: "link", linkUrl: "https://example.org/tide-tables" });
    await menu({ menuItemId: "page" });
    const all = await until(() => {
      const r = read().references.slice(0, 4);
      return ["image", "website", "passage"].every((k) => r.some((x) => x.type === k)) && r.length === 4 && !/^showcase/.test(r[3].id) && r;
    }, "image, link and page arrive");
    const image = all.find((r) => r.type === "image");
    assert.ok(fs.readFileSync(path.join(dir, "Files", image.image)).equals(PNG));
    assert.equal(all.find((r) => r.title === "Tide tables" && r.type === "website").author, "A. Mora");
    assert.ok(all.find((r) => r.title === "Tide tables" && r.type === "website").image, "the page keeps its picture");
    await page.evaluate(() => [...document.querySelectorAll("nav button")][1].click());
    await page.locator(".cover img").first().waitFor();
    if (shots) await page.screenshot({ path: path.join(shots, "app-library.png") });
    console.log("ok   images, links and pages save from the right-click menu");

    // A target canvas, chosen in the popup
    await worker.evaluate(() => chrome.storage.local.set({ target: "c:showcase-ec-ciudad" }));
    await menu({ menuItemId: "link", linkUrl: "https://example.org/second" });
    const node = await until(() => {
      const d = read();
      const r = d.references.find((x) => x.url.endsWith("/second"));
      return r && d.nodes.find((n) => n.referenceId === r.id);
    }, "the link lands on the chosen canvas");
    assert.equal(node.canvasId, "showcase-ec-ciudad");
    await worker.evaluate(() => chrome.storage.local.remove("target"));
    console.log("ok   items can go straight onto a canvas");

    // Text fields stay private, and automatic saving is off until chosen
    const before = read().references.length;
    await tab.locator("#box").click({ clickCount: 3 });
    await tab.waitForTimeout(400);
    assert.equal(await tab.evaluate(() => !!document.querySelector("en-trama-clipper")?.matches(":hover")), false);
    await worker.evaluate(() => chrome.storage.local.set({ mode: "auto" }));
    await tab.locator("#box").click({ clickCount: 3 });
    await tab.waitForTimeout(400);
    assert.equal(read().references.length, before);
    await tab.locator("h1").click({ clickCount: 3 });
    const auto = await until(() => read().references.find((r) => r.title === "Reading a tide table"), "automatic saving");
    await worker.evaluate((id) => undo(id), auto.id);
    await until(() => !read().references.some((r) => r.id === auto.id), "undo removes it");
    await worker.evaluate(() => chrome.storage.local.set({ mode: "button" }));
    console.log("ok   automatic mode saves on selection, skips text fields, and undo works");

    // The app is closed: the browser keeps the item
    await app.close();
    await menu({ menuItemId: "link", linkUrl: "https://example.org/while-closed" });
    let badge = "";
    for (let i = 0; i < 40 && badge !== "1"; i++) {
      badge = await worker.evaluate(() => chrome.action.getBadgeText({}));
      await tab.waitForTimeout(100);
    }
    assert.equal(badge, "1");
    app = await open();
    page = await app.firstWindow();
    await page.locator("h1").waitFor();
    const popup = await browser.newPage();
    await popup.setViewportSize({ width: 360, height: 560 });
    await popup.goto("chrome-extension://ojobmaefkinobacnhdhmbopcibihkikg/popup.html");
    await until(() => read().references.some((r) => r.url.endsWith("/while-closed")), "the waiting item arrives");
    await popup.waitForTimeout(300);
    if (shots) await popup.screenshot({ path: path.join(shots, "popup.png") });
    console.log("ok   items saved while the app is closed arrive later");
    process.exitCode = 0;
  } catch (error) {
    console.log("FAIL", error.stack);
    process.exitCode = 1;
  } finally {
    await browser.close();
    await app.close().catch(() => {});
    site.close();
  }
})();

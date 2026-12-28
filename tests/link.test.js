const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { createLink } = require("../electron/browser-link.js");
const { createFiles } = require("../electron/files.js");

const OURS = "chrome-extension://ojobmaefkinobacnhdhmbopcibihkikg";
const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const post = (route, body, headers = {}, method = "POST") =>
  new Promise((resolve, reject) => {
    const r = http.request({ host: "127.0.0.1", port: 47615, path: route, method, headers: { Origin: OURS, ...headers } }, (answer) => {
      let text = "";
      answer.on("data", (d) => (text += d)).on("end", () => resolve({ status: answer.statusCode, headers: answer.headers, body: JSON.parse(text) }));
    });
    r.on("error", reject);
    r.end(typeof body === "string" ? body : JSON.stringify(body));
  });

test("the browser link", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "entrama-link-"));
  const link = createLink({ dir, files: createFiles(dir), version: "9", onCapture() {}, onSeen() {} });
  link.start();
  for (let i = 0; i < 50 && !link.status().listening; i++) await new Promise((go) => setTimeout(go, 20));
  t.after(() => link.stop());

  await t.test("answers our extension only", async () => {
    link.setTargets([{ id: "p:1", name: "Coast" }]);
    const hello = await post("/hello", {});
    assert.equal(hello.status, 200);
    assert.deepEqual(hello.body.targets, [{ id: "p:1", name: "Coast" }]);
    assert.equal(hello.headers["access-control-allow-origin"], undefined);
    for (const [headers, method] of [
      [{ Origin: "https://example.com" }],
      [{ Origin: "null" }],
      [{ Origin: "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }],
      [{ Host: "evil.example:47615" }],
      [{}, "GET"],
      [{}, "OPTIONS"],
    ]) {
      const answer = await post("/hello", method ? "" : {}, headers, method);
      assert.equal(answer.status, 403);
      assert.deepEqual(answer.body, {});
    }
  });
  await t.test("keeps an item on disk until the library has it", async () => {
    const picture = { mime: "image/png", data: Buffer.from("picture").toString("base64"), name: "../../a:b" };
    assert.equal((await post("/capture", { id: ID, kind: "image", url: "https://example.org/a", type: "image", picture })).status, 200);
    const [item] = await link.pending();
    assert.equal(item.id, ID);
    assert.equal(fs.readFileSync(path.join(dir, "Files", item.image), "utf8"), "picture");
    await link.done([ID, "../../workspace"]);
    assert.deepEqual(await link.pending(), []);
  });
  await t.test("refuses what it does not understand", async () => {
    for (const body of ["{broken", { id: "../x", kind: "text" }, { id: ID, kind: "script" }, { id: ID, kind: "link", url: "javascript:alert(1)" }])
      assert.equal((await post("/capture", body)).status, 400);
    assert.equal((await post("/elsewhere", {})).status, 400);
    assert.deepEqual(await link.pending(), []);
  });
});

test("files keep safe names, and only unused old ones are removed", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "entrama-files-"));
  const files = createFiles(dir);
  const a = (await files.addBytes("Señal: 1/2.PDF", Buffer.from("a"))).stored;
  const b = (await files.addBytes("b.png", Buffer.from("b"))).stored;
  assert.match(a, /^[\p{L}\p{N} _()-]+\.pdf$/u);
  for (const bad of ["../workspace.json", "workspace.json", "a/b-00000000.png", "", null]) assert.equal(files.resolve(bad), null);
  await files.tidy([JSON.stringify({ file: a })]);
  assert.equal(fs.readdirSync(files.folder).length, 2, "new files stay for a day");
  assert.ok(files.resolve(b));
  await assert.rejects(files.addPath(dir, "folder"));
});

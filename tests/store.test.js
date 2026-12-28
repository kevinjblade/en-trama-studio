const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createStore } = require("../electron/store.js");

const work = (title) =>
  JSON.stringify({ references: [{ id: "1", title }], projects: [], collections: [] });
const setup = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "entrama-"));
  return { dir, store: createStore(dir), file: path.join(dir, "workspace.json") };
};
const unreadable = (dir) => fs.readdirSync(dir).filter((n) => n.startsWith("unreadable-"));

test("a new installation is a first run", async () => {
  assert.deepEqual(await setup().store.load(), { text: null, notice: null, firstRun: true });
});
test("saved work comes back and gets a daily backup", async () => {
  const { dir, store } = setup();
  assert.equal(await store.save(work("a")), true);
  assert.equal((await createStore(dir).load()).text, work("a"));
  assert.equal(fs.readdirSync(path.join(dir, "Backups")).length, 1);
});
test("a burst of saves keeps the newest and flush waits for it", async () => {
  const { store, file } = setup();
  for (let i = 0; i < 200; i++) void store.save(work("v" + i));
  await store.flush();
  assert.equal(fs.readFileSync(file, "utf8"), work("v199"));
});
test("a damaged file is kept and the latest backup opens", async () => {
  const { dir, store, file } = setup();
  await store.save(work("good"));
  await store.load();
  fs.writeFileSync(file, '{"references":[{"id"');
  const result = await createStore(dir).load();
  assert.equal(result.notice, "restored-backup");
  assert.equal(result.text, work("good"));
  assert.equal(fs.readFileSync(path.join(dir, unreadable(dir)[0]), "utf8"), '{"references":[{"id"');
});
test("a damaged file with no backup never looks like a first run", async () => {
  const { dir, store, file } = setup();
  fs.writeFileSync(file, "");
  assert.deepEqual(await store.load(), { text: null, notice: "unreadable", firstRun: false });
  assert.equal(unreadable(dir).length, 1);
});
test("an unfinished write does not affect the saved file", async () => {
  const { dir, store, file } = setup();
  await store.save(work("safe"));
  fs.writeFileSync(`${file}.tmp`, "{half");
  assert.equal((await createStore(dir).load()).text, work("safe"));
});
test("a file that exists but cannot be read is an error, not an empty workspace", async () => {
  const { store, file } = setup();
  fs.mkdirSync(file);
  await assert.rejects(store.load());
});
test("a failed write reports failure and is retried on quit", async () => {
  const { store, dir } = setup();
  fs.rmSync(dir, { recursive: true });
  assert.equal(await store.save(work("x")), false);
  assert.equal(await store.flush(), false);
  fs.mkdirSync(dir);
  assert.equal(await store.flush(), true);
  assert.equal(fs.readFileSync(path.join(dir, "workspace.json"), "utf8"), work("x"));
});
test("text that is not a workspace is refused", async () => {
  const { store, file } = setup();
  assert.equal(await store.save("null"), false);
  assert.equal(fs.existsSync(file), false);
});
test("backups before a replacement hold the pending save and are limited", async () => {
  const { dir, store } = setup();
  void store.save(work("latest"));
  assert.equal(await store.backup("before-import"), true);
  const [name] = fs.readdirSync(path.join(dir, "Backups"));
  assert.equal(fs.readFileSync(path.join(dir, "Backups", name), "utf8"), work("latest"));
  for (let i = 0; i < 14; i++) {
    await store.backup("before-import");
    await new Promise((r) => setTimeout(r, 3));
  }
  assert.equal(fs.readdirSync(path.join(dir, "Backups")).length, 10);
});

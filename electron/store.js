// The workspace file, its backups, and the rules that keep one from destroying the other.
const fs = require("node:fs/promises");
const path = require("node:path");

const DAILY = 14;
const SPECIAL = 10;

function valid(text) {
  try {
    const v = JSON.parse(text);
    return !!v && [v.references, v.projects, v.collections].every(Array.isArray);
  } catch {
    return false;
  }
}
const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");

function createStore(dir) {
  const file = path.join(dir, "workspace.json");
  const backups = path.join(dir, "Backups");
  let next = null; // newest text waiting to be written
  let running = null; // promise for the write loop

  async function write(text) {
    const temp = `${file}.tmp`;
    const handle = await fs.open(temp, "w");
    try {
      await handle.writeFile(text, "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }
    // Antivirus and sync tools can hold the file briefly on Windows.
    for (let attempt = 0; ; attempt++) {
      try {
        return await fs.rename(temp, file);
      } catch (error) {
        if (attempt === 5) throw error;
        await new Promise((r) => setTimeout(r, 60 * (attempt + 1)));
      }
    }
  }

  function save(text) {
    if (!valid(text)) return Promise.resolve(false);
    next = text;
    running ??= (async () => {
      let current = null;
      try {
        while (next !== null) {
          current = next;
          next = null;
          await write(current);
        }
        return true;
      } catch (error) {
        console.error("Save failed:", error.message);
        next ??= current; // still unsaved: flush() tries it once more
        return false;
      } finally {
        running = null;
      }
    })();
    return running;
  }

  async function flush() {
    if (running) await running;
    return next === null || save(next);
  }

  async function list() {
    const names = await fs.readdir(backups).catch(() => []);
    const found = await Promise.all(
      names
        .filter((n) => n.endsWith(".json"))
        .map(async (name) => ({
          name,
          time: (await fs.stat(path.join(backups, name))).mtimeMs,
        })),
    );
    return found.sort((a, b) => b.time - a.time);
  }
  async function prune() {
    const all = await list();
    const daily = all.filter((b) => b.name.startsWith("daily-")).slice(DAILY);
    const special = all.filter((b) => b.name.startsWith("before-")).slice(SPECIAL);
    for (const b of [...daily, ...special]) await fs.rm(path.join(backups, b.name));
  }
  async function keep(text, name) {
    await fs.mkdir(backups, { recursive: true });
    await fs.writeFile(path.join(backups, name), text, "utf8");
    await prune();
  }

  async function backup(reason) {
    try {
      if (running && !(await running)) return false;
      const text = await fs.readFile(file, "utf8");
      await keep(text, `${String(reason).replace(/[^a-z-]/g, "")}-${stamp()}.json`);
      return true;
    } catch (error) {
      return error.code === "ENOENT";
    }
  }

  async function load() {
    await flush(); // the window can reload while a save is still being written
    await fs.mkdir(dir, { recursive: true });
    let text = null;
    try {
      text = await fs.readFile(file, "utf8");
    } catch (error) {
      // Any other error means the file exists but cannot be read now: never treat that as empty.
      if (error.code !== "ENOENT") throw error;
    }
    if (text !== null && valid(text)) {
      const daily = `daily-${new Date().toLocaleDateString("en-CA")}.json`;
      const exists = (await list()).some((b) => b.name === daily);
      if (!exists)
        await keep(text, daily).catch((e) => console.error("Backup failed:", e.message));
      return { text, notice: null, firstRun: false };
    }
    if (text !== null) await fs.rename(file, path.join(dir, `unreadable-${stamp()}.json`));
    const saved = await list();
    for (const b of saved) {
      const copy = await fs.readFile(path.join(backups, b.name), "utf8");
      if (valid(copy)) return { text: copy, notice: "restored-backup", firstRun: false };
    }
    return text === null && !saved.length
      ? { text: null, notice: null, firstRun: true }
      : { text: null, notice: "unreadable", firstRun: false };
  }

  /** Every saved text that may mention a stored file. Throws when one cannot be read. */
  async function texts() {
    const names = [file, ...(await list()).map((b) => path.join(backups, b.name))];
    const inbox = path.join(dir, "Inbox");
    for (const n of await fs.readdir(inbox).catch(() => [])) names.push(path.join(inbox, n));
    for (const n of await fs.readdir(dir)) if (n.startsWith("unreadable-")) names.push(path.join(dir, n));
    return Promise.all(names.map((n) => fs.readFile(n, "utf8")));
  }

  return { load, save, backup, flush, texts, dir, file };
}
module.exports = { createStore };

// Files and pictures that belong to references, kept beside the workspace file.
const fs = require("node:fs/promises");
const path = require("node:path");
const { randomBytes } = require("node:crypto");

const OURS = /-[0-9a-f]{8}(\.[a-z0-9]{1,8})?$/;
const DAY = 24 * 60 * 60 * 1000;

function createFiles(dir) {
  const folder = path.join(dir, "Files");

  const nameFor = (original) => {
    const ext = path.extname(original).toLowerCase();
    const safe = /^\.[a-z0-9]{1,8}$/.test(ext) ? ext : "";
    const base = path
      .basename(original, path.extname(original))
      .normalize("NFC")
      .replace(/[^\p{L}\p{N} _()-]+/gu, " ")
      .trim()
      .slice(0, 80);
    return `${base || "file"}-${randomBytes(4).toString("hex")}${safe}`;
  };
  const resolve = (stored) =>
    typeof stored === "string" && OURS.test(stored) && path.basename(stored) === stored && !/[\\/:]/.test(stored)
      ? path.join(folder, stored)
      : null;

  async function addPath(source, original) {
    const stat = await fs.stat(source);
    if (!stat.isFile()) throw new Error("Not a file");
    await fs.mkdir(folder, { recursive: true });
    const stored = nameFor(original || path.basename(source));
    await fs.copyFile(source, path.join(folder, stored));
    return { stored, size: stat.size };
  }
  async function addBytes(original, bytes) {
    await fs.mkdir(folder, { recursive: true });
    const stored = nameFor(original);
    await fs.writeFile(path.join(folder, stored), bytes);
    return { stored, size: bytes.length };
  }

  /** Removes files that neither the workspace, a backup nor the inbox mentions any more. */
  async function tidy(texts) {
    for (const name of await fs.readdir(folder).catch(() => [])) {
      if (!OURS.test(name) || texts.some((t) => t.includes(name))) continue;
      const file = path.join(folder, name);
      const { mtimeMs, ctimeMs, birthtimeMs } = await fs.stat(file);
      if (Date.now() - Math.max(mtimeMs, ctimeMs, birthtimeMs) > DAY) await fs.rm(file, { force: true });
    }
  }
  return { addPath, addBytes, resolve, tidy, folder };
}
module.exports = { createFiles };

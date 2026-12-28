// What the app takes up on the disk, and how to give back the part that can be made again.
const { session } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");

// Chromium's own folders inside the profile. Preferences live in others.
const CACHES = ["Cache", "Code Cache", "GPUCache", "DawnCache", "DawnGraphiteCache", "DawnWebGPUCache", "GrShaderCache", "GraphiteDawnCache", "ShaderCache"];

async function weigh(folder) {
  const found = await fs.readdir(folder, { withFileTypes: true, recursive: true }).catch(() => []);
  const sizes = await Promise.all(
    found.filter((f) => f.isFile()).map((f) => fs.stat(path.join(f.parentPath, f.name)).then((s) => s.size, () => 0)),
  );
  return sizes.reduce((a, b) => a + b, 0);
}

function createSpace({ store, files, profile }) {
  const caches = CACHES.map((name) => path.join(profile, name));
  return {
    async used() {
      const [kept, backups, ...cache] = await Promise.all([files.folder, path.join(store.dir, "Backups"), ...caches].map(weigh));
      return { files: kept, backups, cache: cache.reduce((a, b) => a + b, 0) };
    },
    async free() {
      await session.defaultSession.clearCache();
      await session.defaultSession.clearCodeCaches({ urls: [] });
      await store.flush();
      await files.tidy(await store.texts());
    },
  };
}
module.exports = { createSpace };

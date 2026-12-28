/** In a web browser there is no Files folder, so added files are kept in the browser's own database. */
const urls = new Map<string, string>();
export const keptUrl = (stored: string) => urls.get(stored);

function base() {
  return new Promise<IDBDatabase>((done, fail) => {
    const ask = indexedDB.open("entrama-files", 1);
    ask.onupgradeneeded = () => ask.result.createObjectStore("files");
    ask.onsuccess = () => done(ask.result);
    ask.onerror = () => fail(ask.error);
  });
}
async function run<T>(mode: IDBTransactionMode, act: (files: IDBObjectStore) => IDBRequest<T>) {
  const db = await base();
  try {
    return await new Promise<T>((done, fail) => {
      const work = db.transaction("files", mode);
      const ask = act(work.objectStore("files"));
      work.oncomplete = () => done(ask.result);
      work.onerror = work.onabort = () => fail(work.error);
    });
  } finally {
    db.close();
  }
}

/** Makes the kept files usable again. Without the database the app still opens. */
export async function openKept() {
  try {
    const names = await run("readonly", (files) => files.getAllKeys());
    for (const name of names) {
      const blob = await run<Blob>("readonly", (files) => files.get(name));
      if (!urls.has(String(name))) urls.set(String(name), URL.createObjectURL(blob));
    }
  } catch {}
}
export async function keepFile(file: File) {
  const stored = `${crypto.randomUUID().slice(0, 8)}-${file.name}`;
  await run("readwrite", (files) => files.put(file, stored));
  urls.set(stored, URL.createObjectURL(file));
  return { stored, size: file.size };
}

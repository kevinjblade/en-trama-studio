// Keeps every saved item until En-Trama Studio confirms that it has it.
const PORTS = [47615, 47616, 47617];
const msg = (key) => chrome.i18n.getMessage(key);
let port = PORTS[0];

async function send(route, body = {}) {
  let refused = null;
  for (const p of [port, ...PORTS.filter((x) => x !== port)]) {
    try {
      const response = await fetch(`http://127.0.0.1:${p}/${route}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(route === "hello" ? 1500 : 20000),
      });
      const answer = await response.json();
      if (response.ok && answer.app === "en-trama") {
        port = p;
        return answer;
      }
      if (response.status === 400 || response.status === 413) refused = response.status;
    } catch {}
  }
  if (refused) throw new Error("refused");
  return null;
}

const waiting = async () =>
  Object.entries(await chrome.storage.local.get(null))
    .filter(([key]) => key.startsWith("item:"))
    .map(([, item]) => item)
    .sort((a, b) => a.savedAt - b.savedAt);

async function showWaiting() {
  const n = (await waiting()).length;
  await chrome.action.setBadgeBackgroundColor({ color: "#191814" });
  await chrome.action.setBadgeTextColor({ color: "#f6c915" });
  await chrome.action.setBadgeText({ text: n ? String(n) : "" });
  if (n) await chrome.alarms.create("retry", { periodInMinutes: 0.5 });
  else await chrome.alarms.clear("retry");
}

let running = null;
/** Sends what is waiting, oldest first. Resolves to the ids the app has refused. */
function flush() {
  running ??= (async () => {
    const refused = new Set();
    for (const item of await waiting()) {
      if (item.held && Date.now() - item.savedAt < 30000) continue; // its picture is still loading
      try {
        if (!(await send(item.undo ? "undo" : "capture", item.undo ? { id: item.undo } : item))) break;
      } catch {
        refused.add(item.id);
      }
      await chrome.storage.local.remove(`item:${item.id}`);
    }
    await showWaiting();
    return refused;
  })().finally(() => (running = null));
  return running;
}

async function picture(url, limit, shrink) {
  if (!/^(https?|data):/i.test(url || "")) return undefined;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
    let blob = await response.blob();
    if (!response.ok || !/^image\/(png|jpeg|webp|gif|avif)$/.test(blob.type) || blob.size > limit) return undefined;
    if (shrink) {
      const bitmap = await createImageBitmap(blob);
      const scale = Math.min(1, 900 / bitmap.width);
      const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.82 });
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return { mime: blob.type, data: btoa(binary) };
  } catch {
    return undefined;
  }
}

async function save(item) {
  const { target = "" } = await chrome.storage.local.get("target");
  const { pictureUrl, ...rest } = item;
  const entry = { target, ...rest, id: crypto.randomUUID(), savedAt: Date.now() };
  const key = `item:${entry.id}`;
  // Stored before anything slow, so closing the browser cannot lose it.
  await chrome.storage.local.set({ [key]: pictureUrl ? { ...entry, held: true } : entry });
  if (pictureUrl) {
    const image = entry.kind === "image";
    const found = await picture(pictureUrl, (image ? 25 : 12) * 1024 * 1024, !image);
    await chrome.storage.local.set({ [key]: found ? { ...entry, picture: found } : entry });
  }
  let refused = await flush();
  if ((await chrome.storage.local.get(key))[key]) refused = await flush();
  const left = (await chrome.storage.local.get(key))[key];
  return { id: entry.id, state: refused.has(entry.id) ? "failed" : left ? "waiting" : "saved" };
}

async function undo(id) {
  const key = `item:${id}`;
  if ((await chrome.storage.local.get(key))[key]) await chrome.storage.local.remove(key);
  else await chrome.storage.local.set({ [`item:undo-${id}`]: { id: `undo-${id}`, undo: id, savedAt: Date.now() } });
  await flush();
}

const inTab = (tabId, frameId, message) => chrome.tabs.sendMessage(tabId, message, { frameId }).catch(() => null);
const bare = (tab) => ({ title: tab.title || "", url: tab.url || "", type: /\.pdf($|[?#])/i.test(tab.url || "") ? "pdf" : "website" });

/** Everything the page says about itself, or just its address where scripts cannot run (PDF, store pages). */
async function pageItem(tab) {
  return { kind: "page", ...bare(tab), ...((await inTab(tab.id, 0, { ask: "page" })) || {}) };
}
async function saveAndSay(tab, item, frameId = 0) {
  const result = await save(item);
  await inTab(tab.id, frameId, { ask: "say", result });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab) return;
  const page = await pageItem(tab);
  const from = { title: page.title, description: page.title };
  if (info.menuItemId === "text") {
    const picked = await inTab(tab.id, info.frameId ?? 0, { ask: "selection" });
    await saveAndSay(tab, picked || { kind: "text", text: info.selectionText, title: "", description: page.title, url: page.url, type: "passage" });
  } else if (info.menuItemId === "link")
    await saveAndSay(tab, { kind: "link", url: info.linkUrl, title: info.selectionText || "", type: "website", description: page.title });
  else if (info.menuItemId === "image")
    await saveAndSay(tab, { kind: "image", ...from, url: page.url, type: "image", pictureUrl: info.srcUrl });
  else if (info.menuItemId === "media") await saveAndSay(tab, { ...page, kind: info.mediaType, type: info.mediaType });
  else await saveAndSay(tab, page);
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== "save" || !tab) return;
  await saveAndSay(tab, (await inTab(tab.id, 0, { ask: "selection" })) || (await pageItem(tab)));
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const work = {
    save: () => save(message.item),
    undo: () => undo(message.id),
    page: () => chrome.tabs.get(message.tabId).then(pageItem),
    hello: async () => {
      const answer = await send("hello").catch(() => null);
      if (answer) {
        await chrome.storage.local.set({ targets: answer.targets });
        await flush();
      }
      return { open: !!answer, waiting: (await waiting()).length };
    },
  }[message.do];
  if (!work) return;
  work().then(reply, () => reply({ state: "failed" }));
  return true;
});

chrome.alarms.onAlarm.addListener(() => void flush());
chrome.runtime.onStartup.addListener(() => void flush());
chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll();
  for (const [id, key, contexts] of [
    ["text", "menuText", ["selection"]],
    ["link", "menuLink", ["link"]],
    ["image", "menuImage", ["image"]],
    ["media", "menuMedia", ["video", "audio"]],
    ["page", "menuPage", ["page"]],
  ])
    chrome.contextMenus.create({ id, title: msg(key), contexts });
  await showWaiting();
  await send("hello").catch(() => null);
  // Pages that were already open work too, without a reload.
  for (const tab of await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] }))
    chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["content.js"] }).catch(() => {});
});

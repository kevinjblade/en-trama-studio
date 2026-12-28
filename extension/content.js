(() => {
  if (globalThis.enTramaClipper) return;
  globalThis.enTramaClipper = true;
  const msg = (key) => chrome.i18n.getMessage(key);
  const alive = () => !!chrome.runtime?.id;

  // What the page says about itself
  const meta = (...names) => {
    for (const n of names) {
      const el = document.querySelector(`meta[property="${n}"], meta[name="${n}"]`);
      if (el?.content?.trim()) return el.content.trim();
    }
    return "";
  };
  function address() {
    const url = new URL(location.href);
    url.hash = url.hash.startsWith("#:~:") ? "" : url.hash;
    return url.href;
  }
  function kindOfPage() {
    if (document.contentType === "application/pdf") return "pdf";
    if (document.contentType.startsWith("image/")) return "image";
    if (meta("citation_title", "citation_doi")) return "publication";
    const og = meta("og:type");
    if (og.startsWith("video") || /(^|\.)(youtube\.com|vimeo\.com)$/.test(location.hostname) && /watch|^\/\d+/.test(location.pathname)) return "video";
    if (og.startsWith("music")) return "audio";
    return og === "article" ? "article" : "website";
  }
  /** The picture the page offers for link previews. */
  function preview() {
    const image = meta("og:image", "twitter:image");
    return image && URL.canParse(image, location.href) ? new URL(image, location.href).href : "";
  }
  function page() {
    const author = meta("citation_author", "author", "article:author");
    return {
      kind: "page",
      title: meta("citation_title", "og:title") || document.title || location.hostname,
      url: address(),
      type: kindOfPage(),
      description: meta("og:description", "description"),
      author: /^https?:/i.test(author) ? "" : author,
      pictureUrl: preview(),
    };
  }

  // What is selected
  const encode = (words) => encodeURIComponent(words.join(" ")).replace(/-/g, "%2D");
  /** A link that opens the page at the passage, in browsers that support it. */
  function linkTo(text) {
    const url = new URL(address());
    if (url.hash) return url.href;
    const words = text.split(/\s+/);
    const where = words.length > 10 ? `${encode(words.slice(0, 5))},${encode(words.slice(-5))}` : encode(words);
    return `${url.href}#:~:text=${where}`;
  }
  const inField = (node) => {
    const el = node?.nodeType === 1 ? node : node?.parentElement;
    return !!el?.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='textbox']");
  };
  function selection() {
    const picked = getSelection();
    const text = picked?.toString().trim() || "";
    if (!text || !picked.rangeCount || inField(picked.anchorNode) || inField(document.activeElement)) return null;
    const title = meta("og:title") || document.title || location.hostname;
    const address = /^(https?:\/\/|www\.)\S+$/i.test(text) ? (/^www/i.test(text) ? `https://${text}` : text) : "";
    const anchor = (picked.anchorNode?.parentElement || picked.anchorNode)?.closest?.("a[href]");
    const link = address || (anchor && anchor.textContent.trim() === text && /^https?:/.test(anchor.href) ? anchor.href : "");
    if (link && URL.canParse(link)) return { kind: "link", url: link, title: address ? "" : text, type: "website", description: title };
    return { kind: "text", text, title: "", url: linkTo(text), type: "passage", description: title, pictureUrl: preview() };
  }

  // The button and the short message, kept apart from the page's own styles
  const host = document.createElement("en-trama-clipper");
  const root = host.attachShadow({ mode: "closed" });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    :host { all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none; }
    [hidden] { display: none !important; }
    button { all: unset; box-sizing: border-box; pointer-events: auto; cursor: pointer; font: 600 14px/1.2 "Segoe UI", system-ui, sans-serif; }
    button:focus-visible { outline: 2px solid #1f3fb5; outline-offset: 2px; }
    #save { position: fixed; display: flex; align-items: center; gap: 7px; height: 34px; padding: 0 12px 0 9px; border-radius: 4px; background: #f6c915; color: #191814; box-shadow: 0 1px 2px #0005, 0 0 0 1px #1918141f; white-space: nowrap; }
    #save:hover { background: #191814; color: #f6c915; }
    svg { width: 20px; height: 20px; fill: currentColor; }
    #say { position: fixed; right: 20px; bottom: 20px; display: flex; gap: 16px; padding: 12px 16px; border-radius: 4px; background: #191814; color: #fff; font: 14px/1.4 "Segoe UI", system-ui, sans-serif; box-shadow: 0 1px 3px #0006; }
    #say button { color: #f6c915; text-decoration: underline; text-underline-offset: 3px; }
  `);
  root.adoptedStyleSheets = [sheet];
  const button = document.createElement("button");
  button.id = "save";
  button.hidden = true;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 32 32");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("fill-rule", "evenodd");
  path.setAttribute("d", "M 21.94 1.48 C 21.03 1.62 20.38 2.37 20.37 3.29 C 20.37 3.72 20.44 3.93 20.72 4.41 C 21.62 5.92 22.06 7.88 21.93 9.78 C 21.89 10.33 21.91 10.28 21.68 10.24 C 20.7 10.06 19.97 9.78 18.25 8.92 C 17 8.29 16.36 8.01 15.68 7.78 C 15.39 7.69 15.39 7.69 15.38 7.29 C 15.32 5.6 14.7 3.51 13.92 2.35 C 13.02 1.02 10.97 1.4 10.6 2.96 C 10.48 3.45 10.55 3.83 10.89 4.47 C 11.34 5.34 11.6 6.21 11.67 7.03 C 11.68 7.21 11.68 7.21 11.46 7.23 C 8.81 7.39 6.22 8.21 3.89 9.63 C 2.87 10.26 2.65 10.45 2.43 10.89 C 1.81 12.15 2.76 13.59 4.17 13.53 C 4.6 13.51 4.74 13.45 5.39 13.04 C 7.17 11.91 8.86 11.26 10.68 11 C 11.07 10.95 11.04 10.92 10.92 11.22 C 10.59 11.97 10.23 12.6 9.29 14.05 C 8.05 15.97 7.62 16.72 7.21 17.71 C 7.15 17.85 7.15 17.85 6.93 17.88 C 5.14 18.17 3.32 18.88 1.67 19.93 C 1.29 20.17 1.11 20.31 0.98 20.48 C 0 21.71 0.84 23.47 2.41 23.48 C 2.82 23.48 3.09 23.39 3.64 23.04 C 4.3 22.63 4.87 22.33 5.53 22.07 C 5.76 21.98 6.2 21.82 6.23 21.82 C 6.25 21.82 6.25 21.96 6.24 22.26 C 6.16 24.87 6.97 27.94 8.18 29.59 C 9.07 30.78 10.94 30.49 11.41 29.08 C 11.6 28.52 11.52 28.01 11.16 27.4 C 10.23 25.87 9.79 23.82 9.95 21.86 C 9.98 21.47 9.94 21.51 10.29 21.58 C 11.27 21.77 11.78 21.97 13.77 22.95 C 15.13 23.62 15.52 23.79 16.17 24.01 C 16.32 24.05 16.45 24.1 16.46 24.11 C 16.47 24.11 16.48 24.31 16.49 24.54 C 16.58 26.27 17.14 28.2 17.91 29.4 C 18.93 30.98 21.37 30.23 21.3 28.36 C 21.29 28 21.24 27.85 20.98 27.34 C 20.53 26.45 20.32 25.77 20.21 24.85 C 20.19 24.71 20.18 24.59 20.18 24.59 C 20.18 24.59 20.4 24.57 20.65 24.55 C 23.42 24.35 26.05 23.44 28.57 21.79 C 29.33 21.29 29.63 20.82 29.62 20.09 C 29.62 18.58 27.99 17.76 26.7 18.61 C 24.9 19.8 23.13 20.51 21.19 20.8 C 20.82 20.85 20.83 20.86 20.91 20.68 C 21.21 19.95 21.68 19.13 22.65 17.63 C 23.81 15.85 24.28 15.01 24.69 14.02 C 24.72 13.95 24.72 13.95 24.87 13.92 C 26.77 13.63 28.68 12.87 30.4 11.74 C 32 10.68 31.34 8.31 29.45 8.32 C 29.01 8.32 28.79 8.4 28.23 8.75 C 27.47 9.23 26.72 9.6 25.96 9.87 C 25.57 10.01 25.62 10.07 25.63 9.34 C 25.66 6.74 24.96 4.11 23.74 2.29 C 23.35 1.71 22.61 1.37 21.94 1.48 M 14.78 11.42 C 14.42 12.62 13.69 14.03 12.38 16.05 C 11.72 17.07 11.58 17.29 11.27 17.82 C 11.17 17.99 11.17 17.99 11.37 18.04 C 12.41 18.27 13.43 18.67 15.06 19.48 C 16.22 20.06 16.97 20.41 17.06 20.4 C 17.07 20.4 17.13 20.25 17.2 20.06 C 17.63 18.85 18.2 17.73 19.19 16.21 C 19.35 15.95 19.66 15.47 19.87 15.14 C 20.43 14.28 20.7 13.82 20.67 13.8 C 20.65 13.79 20.6 13.78 20.56 13.77 C 19.71 13.63 18.62 13.2 16.75 12.28 C 15.31 11.57 14.8 11.35 14.78 11.42");
  svg.append(path);
  button.append(svg, msg("save"));
  const say = document.createElement("div");
  say.id = "say";
  say.setAttribute("role", "status");
  say.hidden = true;
  root.append(button, say);

  let timer;
  function tell({ state, id }) {
    if (!host.isConnected) document.documentElement.append(host);
    say.replaceChildren(msg(state) || msg("failed"));
    if (id && state !== "failed") {
      const back = document.createElement("button");
      back.textContent = msg("undo");
      back.onclick = async () => {
        await chrome.runtime.sendMessage({ do: "undo", id });
        tell({ state: "undone" });
      };
      say.append(back);
    }
    say.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => (say.hidden = true), 5000);
  }
  async function save(item) {
    button.hidden = true;
    try {
      tell(await chrome.runtime.sendMessage({ do: "save", item }));
    } catch {
      tell({ state: "failed" });
    }
  }

  let last = "";
  let wait;
  async function check() {
    if (!alive()) return stop();
    const item = selection();
    if (!item) {
      button.hidden = true;
      last = "";
      return;
    }
    const { mode = "button" } = await chrome.storage.local.get("mode");
    if (mode === "off") return;
    if (mode === "auto") {
      const text = item.text || item.url;
      if (text === last || (item.kind === "text" && text.length < 3)) return;
      last = text;
      return void save(item);
    }
    const box = getSelection().getRangeAt(0).getBoundingClientRect();
    if (!host.isConnected) document.documentElement.append(host);
    button.hidden = false;
    const { width, height } = button.getBoundingClientRect();
    const below = box.bottom + height + 10 < innerHeight;
    button.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, box.right - width / 2))}px`;
    button.style.top = `${Math.max(8, Math.min(innerHeight - height - 8, below ? box.bottom + 8 : box.top - height - 8))}px`;
  }
  const later = (delay) => {
    clearTimeout(wait);
    wait = setTimeout(check, delay);
  };
  const released = (e) => e.target !== host && later(e.type === "keyup" ? 500 : 30);
  const typed = (e) => (e.shiftKey || e.key === "Shift" || ((e.ctrlKey || e.metaKey) && e.key === "a")) && released(e);
  const moved = () => (button.hidden = true);
  const pressed = (e) => e.target !== host && moved();
  function stop() {
    host.remove();
    document.removeEventListener("mouseup", released, true);
    document.removeEventListener("keyup", typed, true);
    document.removeEventListener("mousedown", pressed, true);
    document.removeEventListener("scroll", moved, true);
    globalThis.enTramaClipper = false;
  }
  document.addEventListener("mouseup", released, true);
  document.addEventListener("keyup", typed, true);
  document.addEventListener("mousedown", pressed, true);
  document.addEventListener("scroll", moved, true);
  button.addEventListener("mousedown", (e) => e.preventDefault()); // keep the page's selection
  button.addEventListener("click", () => {
    const item = selection();
    if (item) void save(item);
  });

  chrome.runtime.onMessage.addListener((message, _sender, reply) => {
    if (message.ask === "page") reply(page());
    else if (message.ask === "selection") reply(selection());
    else if (message.ask === "say") tell(message.result);
  });
})();

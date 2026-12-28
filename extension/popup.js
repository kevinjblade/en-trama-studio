const $ = (id) => document.getElementById(id);
const msg = (key) => chrome.i18n.getMessage(key);
document.documentElement.lang = chrome.i18n.getUILanguage();
for (const el of document.querySelectorAll("[data-text]")) el.textContent = msg(el.dataset.text);
$("note").placeholder = msg("notePlaceholder");

const ask = (message) => chrome.runtime.sendMessage(message);
let page = null;

async function choices() {
  const { targets = [], target = "", mode = "button" } = await chrome.storage.local.get(["targets", "target", "mode"]);
  $("target").replaceChildren(new Option(msg("library"), ""), ...targets.map((x) => new Option(x.name, x.id)));
  $("target").value = targets.some((x) => x.id === target) ? target : "";
  if ($("target").value !== target) await chrome.storage.local.set({ target: "" });
  document.querySelector(`[name="mode"][value="${mode}"]`).checked = true;
  $("auto").hidden = mode !== "auto";
}
async function status() {
  const { open, waiting } = await ask({ do: "hello" });
  $("status").className = open ? "" : "closed";
  $("status").textContent = `${msg(open ? "connected" : "closed")}${waiting ? ` ${msg("queue")} ${waiting}.` : ""}`;
}
$("target").onchange = () => chrome.storage.local.set({ target: $("target").value });
for (const radio of document.querySelectorAll('[name="mode"]'))
  radio.onchange = async () => {
    await chrome.storage.local.set({ mode: radio.value });
    $("auto").hidden = radio.value !== "auto";
  };
$("page").onsubmit = async (event) => {
  event.preventDefault();
  const button = $("page").querySelector("button");
  button.disabled = true;
  const { state } = await ask({ do: "save", item: { ...page, title: $("title").value.trim(), note: $("note").value.trim() } });
  await status();
  button.textContent = msg(state);
  button.disabled = state !== "failed";
};
(async () => {
  await choices();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (/^https?:/i.test(tab?.url || "")) page = await ask({ do: "page", tabId: tab.id });
  $("title").value = page?.title || "";
  if (!page) {
    for (const el of $("page").elements) el.disabled = true;
    $("target").disabled = false;
    $("page").querySelector("button").textContent = msg("cannot");
  }
  await status();
  await choices();
})();

import { checkJD, extractUrls, getSettings, sendToJD } from "./jd.js";

const $ = (id) => document.getElementById(id);

function status(text, kind = "") {
  const el = $("status");
  el.textContent = text;
  el.className = kind === "ok" ? "ok-text" : kind === "err" ? "err-text" : "muted";
}

(async () => {
  const { baseUrl } = await getSettings();
  if (!baseUrl) {
    $("conn").textContent = "Keine JDownloader-URL eingestellt (⚙ Einstellungen)";
    return;
  }
  const ok = await checkJD();
  $("dot").className = "dot " + (ok ? "ok" : "err");
  $("conn").textContent = ok ? `Verbunden: ${baseUrl}` : `Nicht erreichbar: ${baseUrl}`;
})();

$("send").addEventListener("click", async () => {
  const urls = extractUrls($("links").value);
  if (!urls.length) return status("Keine Links erkannt.", "err");
  try {
    const n = await sendToJD(urls, { pkg: $("pkg").value.trim() });
    status(`${n} Link(s) gesendet.`, "ok");
    $("links").value = "";
  } catch (e) {
    status(e.message, "err");
  }
});

$("tab").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.url) $("links").value += (($("links").value ? "\n" : "") + tab.url);
});

$("opts").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

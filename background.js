import { extractUrls, getSettings, sendToJD } from "./jd.js";
import { suggest } from "./tmdb.js";

// TMDB-Vorschläge (aus dem Dialog oder der Einstellungsseite) und Einstellungen öffnen.
// Eigener Listener: antwortet asynchron und braucht keinen Tab als Absender.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "jd-tmdb") {
    suggest(msg).then(sendResponse, (e) => sendResponse({ ok: false, error: e?.message || "TMDB-Suche fehlgeschlagen." }));
    return true; // Antwort kommt asynchron
  }
  if (msg?.type === "jd-open-options") chrome.runtime.openOptionsPage();
});

// ---- Click'n'Load von Webseiten abfangen (opt-in) --------------------------
const RULE_ID = 1;
const SCRIPT_IDS = ["jd-bridge", "jd-patch"];

async function applyIntercept() {
  const { intercept, baseUrl } = await getSettings();
  const allowed = await chrome.permissions.contains({ origins: ["<all_urls>"] });
  const on = intercept && allowed && !!baseUrl;

  // 1) Netzwerk-Umleitung (Formulare, <script src=jdcheck.js>, iframes, ...)
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [RULE_ID],
    addRules: on
      ? [{
          id: RULE_ID,
          priority: 1,
          action: { type: "redirect", redirect: { regexSubstitution: `${baseUrl}/\\2` } },
          condition: {
            regexFilter: "^https?://(127\\.0\\.0\\.1|localhost):9666/(.*)$",
            resourceTypes: ["sub_frame", "script", "xmlhttprequest", "image", "ping", "other"],
          },
        }]
      : [],
  });

  // 2) Content-Scripts für fetch/XHR/Formulare
  await chrome.scripting.unregisterContentScripts({ ids: SCRIPT_IDS }).catch(() => {});
  if (on) {
    await chrome.scripting.registerContentScripts([
      { id: "jd-bridge", js: ["jd-bridge.js"], matches: ["<all_urls>"], runAt: "document_start", allFrames: true, persistAcrossSessions: true },
      { id: "jd-patch", js: ["jd-patch.js"], matches: ["<all_urls>"], runAt: "document_start", allFrames: true, world: "MAIN", persistAcrossSessions: true },
    ]);
  }
}

chrome.runtime.onInstalled.addListener(applyIntercept);
chrome.runtime.onStartup.addListener(applyIntercept);
chrome.storage.onChanged.addListener(applyIntercept);
chrome.permissions.onRemoved.addListener(applyIntercept);

const MENUS = [
  { id: "jd-link", title: "Link an JDownloader senden", contexts: ["link"] },
  { id: "jd-selection", title: "Markierte Links an JDownloader senden", contexts: ["selection"] },
  { id: "jd-page", title: "Seiten-URL an JDownloader senden", contexts: ["page"] },
];

chrome.runtime.onInstalled.addListener((details) => {
  chrome.contextMenus.removeAll(() => {
    for (const m of MENUS) chrome.contextMenus.create(m);
  });
  // Erststart: Einstellungen öffnen, damit die JDownloader-Adresse eingetragen wird
  if (details.reason === "install") chrome.runtime.openOptionsPage();
});

function flash(tabId, text, color) {
  chrome.action.setBadgeBackgroundColor({ color, tabId });
  chrome.action.setBadgeText({ text, tabId });
  setTimeout(() => chrome.action.setBadgeText({ text: "", tabId }), 3000);
}

// Toast im Top-Frame des Tabs anzeigen (toast.js wird bei Bedarf injiziert).
async function showToast(tabId, data) {
  const { toast, baseUrl } = await getSettings();
  if (!toast || tabId == null) return false;
  try {
    const target = { tabId, frameIds: [0] };
    await chrome.scripting.executeScript({ target, files: ["toast.js"] });
    await chrome.scripting.executeScript({
      target,
      func: (d) => globalThis.__jdToast(d),
      args: [{ ...data, base: baseUrl }],
    });
    return true;
  } catch (e) {
    console.warn("Toast nicht möglich (z. B. geschützte Seite):", e);
    return false;
  }
}

// Bestätigungs-Dialog im Top-Frame zeigen. Der Background hält keinen Zustand:
// frameId und Anfrage-ID reisen mit dem Dialog und kommen mit der Entscheidung zurück.
async function showAsk(tabId, data) {
  const { baseUrl } = await getSettings();
  try {
    const target = { tabId, frameIds: [0] };
    await chrome.scripting.executeScript({ target, files: ["toast.js"] });
    await chrome.scripting.executeScript({
      target,
      func: (d) => globalThis.__jdAsk(d),
      args: [{ ...data, base: baseUrl }],
    });
    return true;
  } catch (e) {
    console.warn("Dialog nicht möglich, sende mit Standardwerten:", e);
    return false;
  }
}

function decide(tabId, frameId, data) {
  return chrome.tabs.sendMessage(tabId, { type: "jd-decision", data }, { frameId }).catch(() => {});
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  const tabId = sender.tab?.id;
  if (tabId == null) return;

  // Ergebnisse der abgefangenen Click'n'Load-Aufrufe (aus jd-bridge.js)
  if (msg?.type === "jd-toast") {
    showToast(tabId, msg.data);
  }

  // Click'n'Load-Aufruf wartet auf Bestätigung
  else if (msg?.type === "jd-ask") {
    const frameId = sender.frameId;
    showAsk(tabId, { ...msg.data, frameId }).then((shown) => {
      if (shown) return;
      // Fallback: nicht hängen lassen, mit Standardwerten senden
      decide(tabId, frameId, { id: msg.data.id, ok: true, pkg: msg.data.pkg || "" });
    });
  }

  // Entscheidung aus dem Dialog (Top-Frame) -> zurück an den anfragenden Frame
  else if (msg?.type === "jd-decide") {
    const { frameId, ...data } = msg.data;
    decide(tabId, frameId, data);
  }
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  let urls = [];
  if (info.menuItemId === "jd-link") urls = [info.linkUrl];
  else if (info.menuItemId === "jd-selection") urls = extractUrls(info.selectionText);
  else if (info.menuItemId === "jd-page") urls = [info.pageUrl];

  const tabId = tab?.id;
  const source = info.pageUrl || tab?.url || "";
  try {
    const n = await sendToJD(urls, { source });
    flash(tabId, String(n), "#2e7d32");
    showToast(tabId, { ok: true, count: n, urls: urls.slice(0, 5), source, via: "Rechtsklick" });
  } catch (e) {
    console.error("JD-Versand fehlgeschlagen:", e);
    flash(tabId, "!", "#c62828");
    showToast(tabId, { ok: false, error: e.message || "JDownloader nicht erreichbar", source, via: "Rechtsklick" });
  }
});

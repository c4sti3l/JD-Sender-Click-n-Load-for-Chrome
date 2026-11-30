// Content-Script (isolierte Welt):
//  - reicht Basis-URL und "Bestätigen"-Einstellung an das MAIN-World-Script (jd-patch.js) weiter
//  - leitet Dialog-Anfragen und Ergebnisse von jd-patch.js an den Background
//  - gibt die Entscheidung des Dialogs (vom Background) an jd-patch.js zurück
// Nur aktiv, wenn "Abfangen" eingeschaltet ist.
// Hinweis: Standardwerte müssen mit DEFAULTS in jd.js übereinstimmen.
const DEFAULTS = { baseUrl: "", intercept: false, confirm: true };

function apply(s) {
  const root = document.documentElement;
  if (!root) return;
  const base = String(s.baseUrl || "").trim().replace(/\/+$/, "");
  if (s.intercept && base) {
    root.dataset.jdBase = base;
    root.dataset.jdConfirm = s.confirm ? "1" : "0";
  } else {
    delete root.dataset.jdBase;
    delete root.dataset.jdConfirm;
  }
}

const load = () => chrome.storage.sync.get(DEFAULTS).then(apply);
load();
chrome.storage.onChanged.addListener(load);

const fromPage = (e) => {
  try { return JSON.parse(e.detail); } catch { return null; }
};

// Ohne Dialog fortfahren (z. B. wenn die Erweiterung neu geladen wurde und der Background
// nicht mehr erreichbar ist) -> Anfrage der Seite darf nicht ewig hängen bleiben.
const proceedWithoutDialog = (data) =>
  window.dispatchEvent(new CustomEvent("jd-cnl-decision", { detail: JSON.stringify({ id: data.id, ok: true, pkg: data.pkg || "" }) }));

// Anfrage: Dialog anzeigen
window.addEventListener("jd-cnl-ask", (e) => {
  const data = fromPage(e);
  if (!data) return;
  try {
    chrome.runtime.sendMessage({ type: "jd-ask", data }).catch(() => proceedWithoutDialog(data));
  } catch {
    proceedWithoutDialog(data); // Kontext ungültig
  }
});

// Ergebnis: Toast anzeigen
window.addEventListener("jd-cnl-result", (e) => {
  const data = fromPage(e);
  if (!data) return;
  try {
    chrome.runtime.sendMessage({ type: "jd-toast", data: { ...data, via: "Click'n'Load" } }).catch(() => {});
  } catch { /* Kontext ungültig: Karte entfällt */ }
});

// Entscheidung des Dialogs zurück an die Seite
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "jd-decision") {
    window.dispatchEvent(new CustomEvent("jd-cnl-decision", { detail: JSON.stringify(msg.data) }));
  }
});

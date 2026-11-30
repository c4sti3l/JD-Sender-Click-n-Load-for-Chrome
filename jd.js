// Gemeinsame Logik: Einstellungen, URL-Extraktion, Versand an JDownloader.

export const DEFAULTS = {
  baseUrl: "", // Adresse deines JDownloaders, z. B. https://jd.example.com (in den Einstellungen setzen)
  confirm: true, // Click'n'Load erst nach Bestätigung (Paketname, TMDB-Vorschläge) senden
  toast: true, // Benachrichtigungskarte auf der Seite anzeigen
  intercept: false, // Click'n'Load-Aufrufe von Webseiten (127.0.0.1:9666) umleiten
};

export async function getSettings() {
  const s = await chrome.storage.sync.get(DEFAULTS);
  return { ...DEFAULTS, ...s, baseUrl: String(s.baseUrl || "").trim().replace(/\/+$/, "") };
}

/** Zieht alle http(s)/ftp-URLs aus beliebigem Text, dedupliziert. */
export function extractUrls(text) {
  const found = String(text || "").match(/(?:https?|ftp):\/\/[^\s<>"'`]+/gi) || [];
  const cleaned = found.map((u) => u.replace(/[),.;\]}]+$/, ""));
  return [...new Set(cleaned)];
}

/** Prüft per jdcheck.js, ob JDownloader erreichbar ist. */
export async function checkJD() {
  const { baseUrl } = await getSettings();
  if (!baseUrl) return false;
  try {
    const r = await fetch(`${baseUrl}/jdcheck.js`, { cache: "no-store" });
    return r.ok;
  } catch {
    return false;
  }
}

/** Sendet URLs an /flash/add (Click'n'Load, Flashgot-Format). */
export async function sendToJD(urls, { source = "", pkg = "" } = {}) {
  if (!urls.length) throw new Error("Keine Links gefunden.");
  const { baseUrl } = await getSettings();
  if (!baseUrl) throw new Error("Keine JDownloader-URL eingestellt – bitte in den Einstellungen eintragen.");
  const body = new URLSearchParams();
  body.set("urls", urls.join("\n"));
  if (source) body.set("source", source);
  if (pkg) body.set("package", pkg);

  const r = await fetch(`${baseUrl}/flash/add`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!r.ok) throw new Error(`JDownloader antwortete mit HTTP ${r.status}`);
  return urls.length;
}

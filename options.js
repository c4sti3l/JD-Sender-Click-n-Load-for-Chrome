import { checkJD, getSettings } from "./jd.js";

const $ = (id) => document.getElementById(id);

function status(text, kind = "") {
  const el = $("status");
  el.textContent = text;
  el.className = kind === "ok" ? "ok-text" : kind === "err" ? "err-text" : "muted";
}

async function showConnection() {
  const { baseUrl } = await getSettings();
  if (!baseUrl) {
    $("dot").className = "dot";
    $("conn").textContent = "Noch keine JDownloader-URL eingestellt";
    return false;
  }
  $("dot").className = "dot";
  $("conn").textContent = "prüfe Verbindung…";
  const ok = await checkJD();
  $("dot").className = "dot " + (ok ? "ok" : "err");
  $("conn").textContent = ok ? "JDownloader erreichbar" : "Nicht erreichbar";
  return ok;
}

(async () => {
  const s = await getSettings();
  $("baseUrl").value = s.baseUrl;
  $("intercept").checked = s.intercept;
  $("toast").checked = s.toast;
  $("confirm").checked = s.confirm;
  const { tmdbKey } = await chrome.storage.local.get({ tmdbKey: "" });
  const { tmdbLang } = await chrome.storage.sync.get({ tmdbLang: "de-DE" });
  $("tmdbKey").value = tmdbKey;
  $("tmdbLang").value = tmdbLang;
  showConnection();
})();

$("save").addEventListener("click", async () => {
  let url;
  try {
    url = new URL($("baseUrl").value.trim());
    if (!/^https?:$/.test(url.protocol)) throw new Error();
  } catch {
    return status("Ungültige URL.", "err");
  }
  // Eine einzige Berechtigungsanfrage (muss direkt im Klick passieren):
  // alle Websites bei aktivem Abfangen, sonst nur die JDownloader-Adresse.
  const intercept = $("intercept").checked;
  try {
    const granted = await chrome.permissions.request({
      origins: intercept ? ["<all_urls>"] : [`${url.origin}/*`],
    });
    if (!granted) return status("Berechtigung abgelehnt.", "err");

    await chrome.storage.sync.set({
      baseUrl: url.origin + url.pathname.replace(/\/+$/, ""),
      toast: $("toast").checked,
      confirm: $("confirm").checked,
      tmdbLang: $("tmdbLang").value.trim() || "de-DE",
      intercept,
    });
    await chrome.storage.local.set({ tmdbKey: $("tmdbKey").value.trim() }); // Schlüssel bleibt lokal
    status("Gespeichert.", "ok");
    showConnection();
  } catch (e) {
    status(`Fehler beim Speichern: ${e.message}`, "err");
  }
});

// Testet die eingegebenen Werte (auch ohne vorheriges Speichern) mit einem bekannten Titel.
$("tmdbTest").addEventListener("click", async () => {
  const el = $("tmdbStatus");
  el.className = "muted";
  el.textContent = "Teste…";
  let res;
  try {
    res = await chrome.runtime.sendMessage({
      type: "jd-tmdb",
      query: "The Matrix",
      key: $("tmdbKey").value.trim(),
      lang: $("tmdbLang").value.trim() || "de-DE",
    });
  } catch (e) {
    res = { ok: false, error: `Hintergrunddienst nicht erreichbar (${e.message}). Erweiterung unter chrome://extensions neu laden.` };
  }
  if (res?.ok) {
    el.className = "ok-text";
    el.textContent = `OK – ${res.results.length} Treffer, z. B. „${res.results[0]?.label ?? "–"}“`;
  } else {
    el.className = "err-text";
    el.textContent = res
      ? res.error || `Unerwartete Antwort: ${JSON.stringify(res)}`
      : "Keine Antwort vom Hintergrunddienst. Erweiterung unter chrome://extensions neu laden (Kreis-Pfeil).";
  }
});

$("test").addEventListener("click", async () => {
  status("Teste…");
  const ok = await showConnection();
  status(ok ? "JDownloader erreichbar." : "Nicht erreichbar.", ok ? "ok" : "err");
});

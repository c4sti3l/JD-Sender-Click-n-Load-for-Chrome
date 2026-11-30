# JD Sender – Click'n'Load für Chrome (Manifest V3)

Inoffizielle Chrome-Erweiterung, die Links an einen **JDownloader** schickt, der nicht auf dem eigenen PC läuft
(z. B. Docker, NAS, Server). Sie ersetzt die nicht mehr verfügbare MyJDownloader-Erweiterung für den Alltag mit
Click'n'Load und ergänzt einen Dialog mit Paketname und Titelvorschlägen von TMDB.

> English in short: an unofficial Manifest V3 Chrome extension that redirects Click'n'Load calls
> (`127.0.0.1:9666`) to a remote JDownloader, lets you set the package name before sending, and suggests clean
> movie/series titles via the TMDB API. UI language: German.

## Funktionen

- **Rechtsklick-Menü:** Link, markierte Links oder Seiten-URL direkt an JDownloader senden.
- **Popup:** Links einfügen (beliebiger Text, URLs werden erkannt), optionaler Paketname, Verbindungsanzeige.
- **Click'n'Load von Webseiten abfangen (optional):** Aufrufe an `127.0.0.1:9666` / `localhost:9666` werden auf deinen
  JDownloader umgeleitet, auch `jdcheck.js`.
- **Bestätigungsdialog vor dem Senden:** Paketname ändern, Enter sendet, Esc bricht ab.
- **TMDB-Vorschläge:** Release-Namen wie `The.Testaments.Die.Zeuginnen.S01.German.DL.HDR.2160p.WEB.h265-W4K` werden
  bereinigt und gegen [TMDB](https://www.themoviedb.org/) gesucht. Vorschläge wie
  `The Testaments - Die Zeuginnen (2026)` übernimmst du per Klick oder mit ↑/↓ als Paketnamen.
- **Ergebnis-Karte** nach dem Senden (Anzahl, Links, Paket, Quelle) und Dark-Theme.

## Voraussetzungen

- Ein JDownloader, dessen Click'n'Load-Schnittstelle (Port `9666`, Pfade `/flash/…` und `/jdcheck.js`) für deinen
  Browser erreichbar ist, direkt oder über einen Reverse Proxy.
- In JDownloader (*Einstellungen → Erweiterte Einstellungen*): Click'n'Load aktiv und **nicht** auf localhost
  beschränkt (bei Docker/Proxy kommen Anfragen nicht von `127.0.0.1`).
- Die Schnittstelle hat **keine Anmeldung**. Schütze sie, zum Beispiel mit einer IP-Allowlist im Proxy.
- Optional für Titelvorschläge: ein kostenloser [TMDB-API-Zugang](https://www.themoviedb.org/settings/api).

### Beispiel: Traefik (Docker Swarm/Compose)

Neben dem Router für die Web-Oberfläche (Port 5800) ein zweiter, spezifischerer Router für Click'n'Load (Port 9666):

```yaml
labels:
  - "traefik.http.routers.jd-cnl.rule=Host(`jd.example.com`) && (PathPrefix(`/flash`) || Path(`/jdcheck.js`))"
  - "traefik.http.routers.jd-cnl.priority=100"
  - "traefik.http.routers.jd-cnl.entrypoints=websecure"
  - "traefik.http.routers.jd-cnl.tls.certresolver=letsencrypt"
  - "traefik.http.routers.jd-cnl.service=jd-cnl"
  - "traefik.http.routers.jd-cnl.middlewares=internal-only@file"   # z. B. IP-Allowlist
  - "traefik.http.services.jd-cnl.loadbalancer.server.port=9666"
```

Test: `curl -i https://jd.example.com/flash/` sollte `200` mit dem Text `JDownloader` liefern.

## Installation (entpackt)

1. Repository herunterladen oder klonen.
2. In Chrome `chrome://extensions` öffnen und oben rechts den **Entwicklermodus** einschalten.
3. **Entpackte Erweiterung laden** und den Ordner dieses Projekts wählen.
4. Beim ersten Start öffnen sich die Einstellungen.

## Einrichtung

In den Einstellungen der Erweiterung:

1. **JDownloader-URL** eintragen (z. B. `https://jd.example.com`) und speichern. Chrome fragt nach der Berechtigung
   für diese Adresse.
2. Optional **Click'n'Load von Webseiten abfangen** einschalten. Dafür braucht die Erweiterung Zugriff auf alle
   Websites, weil sie Aufrufe auf beliebigen Seiten umleitet. Chrome fragt beim Speichern danach.
3. Optional den **TMDB-API-Schlüssel** (v3-Key oder v4-Read-Access-Token) und die Sprache (z. B. `de-DE`)
   eintragen und mit „TMDB testen“ prüfen.

Nach Änderungen am Code die Erweiterung unter `chrome://extensions` neu laden und geöffnete Seiten neu laden (F5).

## Datenschutz

- Es gibt keine Telemetrie. Links gehen nur an die JDownloader-Adresse, die du einstellst.
- Der TMDB-Schlüssel liegt ausschließlich im lokalen Speicher des Browsers (`chrome.storage.local`), nicht im
  synchronisierten Speicher und nicht im Code.
- An TMDB geht nur der bereinigte Titel der Suche, nie ein Link.

## Berechtigungen

| Berechtigung | Wofür |
| --- | --- |
| `contextMenus` | Rechtsklick-Einträge |
| `storage` | Einstellungen (Schlüssel lokal) |
| `activeTab`, `scripting` | Ergebnis-Karte und Dialog im aktuellen Tab anzeigen |
| `declarativeNetRequest` | Umleitung von `127.0.0.1:9666` (nur wenn „Abfangen“ aktiv ist) |
| `https://api.themoviedb.org/*` | Titelsuche |
| optional: JDownloader-Adresse, alle Websites | Senden an deinen JDownloader, Abfangen auf beliebigen Seiten |

## Bekannte Einschränkungen

- **Kein Autostart:** Die Click'n'Load-Schnittstelle von JDownloader ignoriert `autostart`. Alle Links landen im
  Linkgrabber. Für automatischen Start bräuchte es die MyJDownloader- oder die Deprecated-API.
- Bei **verschlüsselten** Aufrufen (`addcrypted2`) ist die Linkanzahl vor dem Senden nicht bekannt.
- Auf geschützten Seiten (`chrome://…`, Chrome Web Store) sind Dialog und Karte nicht möglich.
- Seiten mit strenger Content-Security-Policy können die Umleitung verhindern.
- Den Paketnamen kann man über die Click'n'Load-Schnittstelle nach dem Senden nicht mehr ändern, deshalb sendet die
  Erweiterung erst nach der Bestätigung im Dialog.

## Projektaufbau

| Datei | Aufgabe |
| --- | --- |
| `manifest.json` | Manifest V3 |
| `background.js` | Service Worker: Menüs, Umleitungsregel, Nachrichtenfluss, Dialog/Karte öffnen |
| `jd.js` | Einstellungen, URL-Erkennung, Versand an `/flash/add` |
| `jd-patch.js` | Läuft in der Seite (MAIN-World): schreibt `fetch`/XHR/Formulare auf JDownloader um |
| `jd-bridge.js` | Content-Script: reicht Einstellungen und Nachrichten zwischen Seite und Background durch |
| `toast.js` | Dialog und Ergebnis-Karte (Shadow-DOM) |
| `tmdb.js` | Release-Namen bereinigen und TMDB-Suche |
| `popup.*`, `options.*`, `styles.css` | Oberfläche |
| `icons/` | Eigene Icons |

## Lizenz

[MIT](LICENSE)

## Hinweise

- Inoffizielles Projekt. Es steht in keiner Verbindung zu JDownloader/AppWork.
- Diese Anwendung nutzt die TMDB-API, wird aber nicht von TMDB unterstützt oder zertifiziert.
  *This product uses the TMDB API but is not endorsed or certified by TMDB.*

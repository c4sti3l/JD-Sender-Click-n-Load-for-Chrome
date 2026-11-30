// Wird bei Bedarf per chrome.scripting in den Top-Frame injiziert (isolierte Welt).
//  - __jdToast(d): Ergebnis-Karte (unten rechts)
//  - __jdAsk(d):   Bestätigungs-Dialog vor dem Senden (Paketname, TMDB-Vorschläge)
// Alles im Shadow-DOM, Styles per adoptedStyleSheets (von Seiten-CSP nicht blockiert).
if (globalThis.__jdUiVersion !== 4) {
  globalThis.__jdUiVersion = 4;

  const TOAST_ID = "jd-sender-toast-host";

  const TOAST_CSS = `
:host{all:initial}
.card{box-sizing:border-box;width:340px;max-width:calc(100vw - 32px);background:#1a1f2b;color:#e6e9f0;
  border:1px solid #2e3648;border-left:4px solid var(--c);border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.45);
  font:13px/1.45 system-ui,"Segoe UI",sans-serif;overflow:hidden;transform:translateY(12px);opacity:0;
  transition:transform .25s ease,opacity .25s ease}
.card.in{transform:none;opacity:1}
.ok{--c:#3ddc84}.err{--c:#ff6b6b}
.head{display:flex;align-items:center;gap:10px;padding:12px 10px 4px 14px}
.icon{width:26px;height:26px;border-radius:7px;background:#11141b;display:grid;place-items:center;flex:none}
.icon svg{width:16px;height:16px;fill:#ffc423}
.title{font-weight:600;flex:1}
.x{all:unset;cursor:pointer;color:#8b93a7;padding:2px 8px;font-size:18px;line-height:1;border-radius:6px}
.x:hover{color:#fff;background:#222938}
.body{padding:2px 14px 10px 50px}
.list{margin:6px 0 0;padding:0;list-style:none;font:12px ui-monospace,Consolas,monospace;color:#8b93a7}
.list li{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.meta{margin-top:6px;color:#8b93a7;font-size:12px}
.meta b{color:#c5cad8;font-weight:600}
.foot{padding:0 14px 12px 50px}
.foot a{color:#ffc423;text-decoration:none;font-weight:600;font-size:12px}
.foot a:hover{text-decoration:underline}
.bar{height:3px;background:var(--c);transform-origin:left;animation:shrink linear forwards}
.card:hover .bar{animation-play-state:paused}
@keyframes shrink{from{transform:scaleX(1)}to{transform:scaleX(0)}}
`;

  const MODAL_CSS = `
:host{all:initial}
*{box-sizing:border-box}
.backdrop{position:absolute;inset:0;background:rgba(5,7,12,.6);display:grid;place-items:center;opacity:0;transition:opacity .15s ease}
.backdrop.in{opacity:1}
.modal{width:500px;max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);overflow:auto;background:#1a1f2b;color:#e6e9f0;
  border:1px solid #2e3648;border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.6);
  font:13px/1.45 system-ui,"Segoe UI",sans-serif;transform:translateY(8px) scale(.98);transition:transform .15s ease}
.backdrop.in .modal{transform:none}
.head{display:flex;align-items:center;gap:10px;padding:14px 16px 4px}
.icon{width:30px;height:30px;border-radius:8px;background:#11141b;display:grid;place-items:center;flex:none}
.icon svg{width:18px;height:18px;fill:#ffc423}
.title{font-weight:600;font-size:14px}
.sub{color:#8b93a7;font-size:12px}
.content{padding:8px 16px 14px}
.list{margin:6px 0 0;padding:0;list-style:none;font:12px ui-monospace,Consolas,monospace;color:#8b93a7}
.list li{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lbl{display:block;margin:14px 0 6px;font-weight:600}
.pkg{width:100%;background:#11141b;color:#e6e9f0;border:1px solid #2e3648;border-radius:8px;padding:9px 11px;font:inherit;outline:none}
.pkg:focus{border-color:#ffc423;box-shadow:0 0 0 3px rgba(255,196,35,.15)}
.pkg::placeholder{color:#5d667a}
.tm{margin-top:16px;border-top:1px solid #2e3648;padding-top:12px}
.tmh{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.tmh b{font-weight:600}
.tmh small{color:#8b93a7;font-size:12px}
.q{width:100%;margin-top:8px;background:#11141b;color:#e6e9f0;border:1px solid #2e3648;border-radius:8px;padding:7px 10px;font:inherit;outline:none}
.q:focus{border-color:#ffc423;box-shadow:0 0 0 3px rgba(255,196,35,.15)}
.q::placeholder{color:#5d667a}
.msg{margin-top:8px;color:#8b93a7;font-size:12px}
.msg.err{color:#ff6b6b}
.sugs{margin-top:8px;display:flex;flex-direction:column;gap:6px}
.row{display:flex;gap:6px;align-items:stretch}
.sug{flex:1;min-width:0;display:flex;align-items:center;gap:8px;text-align:left;font-weight:400;background:#11141b;padding:7px 10px}
.sug.sel{border-color:#ffc423;background:rgba(255,196,35,.08)}
.sug .t{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.badge{flex:none;font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:#8b93a7;border:1px solid #2e3648;border-radius:4px;padding:1px 5px}
.ext{display:grid;place-items:center;width:32px;flex:none;border:1px solid #2e3648;border-radius:8px;color:#8b93a7;text-decoration:none;background:#11141b}
.ext:hover{color:#ffc423;border-color:#ffc423}
.foot{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 16px;border-top:1px solid #2e3648;background:#161a24}
.hint{color:#8b93a7;font-size:11px}
.btns{display:flex;gap:8px}
button{font:inherit;font-weight:600;cursor:pointer;border-radius:8px;padding:7px 14px;border:1px solid #2e3648;background:#222938;color:#e6e9f0}
button:hover{filter:brightness(1.15)}
button.primary{background:#ffc423;color:#1b1400;border-color:transparent}
`;

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  const hostOf = (u) => {
    try { return new URL(u).hostname; } catch { return ""; }
  };

  const arrowIcon = () => {
    const icon = el("div", "icon");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M11 3h2v9h4l-5 6-5-6h4zM6 20h12v2H6z");
    svg.appendChild(path);
    icon.appendChild(svg);
    return icon;
  };

  const makeHost = (id, css, styleText) => {
    if (id) document.getElementById(id)?.remove();
    const host = document.createElement("div");
    if (id) host.id = id;
    host.style.cssText = styleText;
    const root = host.attachShadow({ mode: "closed" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    root.adoptedStyleSheets = [sheet];
    return { host, root };
  };

  const mount = (host) => (document.body || document.documentElement).appendChild(host);

  // ---- Ergebnis-Karte -------------------------------------------------------
  globalThis.__jdToast = (d) => {
    const { host, root } = makeHost(TOAST_ID, TOAST_CSS, "all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483646;");

    const ok = !!d.ok;
    const card = el("div", `card ${ok ? "ok" : "err"}`);
    card.setAttribute("role", "status");

    const head = el("div", "head");
    const close = el("button", "x", "×");
    close.setAttribute("aria-label", "Schließen");
    head.append(arrowIcon(), el("div", "title", ok ? "An JDownloader gesendet" : "Senden fehlgeschlagen"), close);

    const body = el("div", "body");
    let summary;
    if (!ok) {
      summary = d.error || (d.status ? `JDownloader antwortete mit HTTP ${d.status}` : "JDownloader nicht erreichbar");
    } else if (d.count) {
      summary = `${d.count} Link${d.count === 1 ? "" : "s"} hinzugefügt`;
    } else if (d.crypted) {
      summary = "Verschlüsselte Links hinzugefügt";
    } else {
      summary = "Links hinzugefügt";
    }
    body.appendChild(el("div", "", summary));

    if (ok && d.urls?.length) {
      const ul = el("ul", "list");
      for (const u of d.urls.slice(0, 3)) ul.appendChild(el("li", "", String(u)));
      const rest = (d.count || d.urls.length) - Math.min(3, d.urls.length);
      if (rest > 0) ul.appendChild(el("li", "", `… und ${rest} weitere`));
      body.appendChild(ul);
    }

    const meta = [];
    const add = (label, value) => {
      if (!value) return;
      const s = el("span");
      s.append(`${label}: `, el("b", "", value));
      meta.push(s);
    };
    add("Paket", d.pkg);
    add("Quelle", hostOf(d.source));
    add("Via", d.via);
    if (meta.length) {
      const m = el("div", "meta");
      meta.forEach((s, i) => { if (i) m.append(" · "); m.appendChild(s); });
      body.appendChild(m);
    }

    card.append(head, body);

    if (d.base) {
      const foot = el("div", "foot");
      const a = el("a", "", "JDownloader öffnen ↗");
      a.href = d.base;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      foot.appendChild(a);
      card.appendChild(foot);
    }

    const bar = el("div", "bar");
    bar.style.animationDuration = ok ? "8s" : "12s";
    card.appendChild(bar);

    const remove = () => host.remove();
    close.addEventListener("click", remove);
    bar.addEventListener("animationend", remove);

    root.appendChild(card);
    mount(host);
    requestAnimationFrame(() => card.classList.add("in"));
  };

  // ---- Bestätigungs-Dialog --------------------------------------------------
  const queue = [];
  let active = false;

  globalThis.__jdAsk = (d) => {
    queue.push(d);
    if (!active) nextAsk();
  };

  function nextAsk() {
    const d = queue.shift();
    if (!d) { active = false; return; }
    active = true;
    renderAsk(d, queue.length);
  }

  function renderAsk(d, waiting) {
    const { host, root } = makeHost(null, MODAL_CSS, "all:initial;position:fixed;inset:0;z-index:2147483647;");

    const backdrop = el("div", "backdrop");
    const modal = el("div", "modal");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");

    // Kopf
    const head = el("div", "head");
    const titles = el("div");
    titles.append(el("div", "title", "Click'n'Load → JDownloader"));
    const src = hostOf(d.source);
    const sub = [src && `von ${src}`, waiting > 0 && `${waiting} weitere warten`].filter(Boolean).join(" · ");
    if (sub) titles.append(el("div", "sub", sub));
    head.append(arrowIcon(), titles);

    // Inhalt
    const content = el("div", "content");
    let summary;
    if (d.count) summary = `${d.count} Link${d.count === 1 ? "" : "s"} erkannt`;
    else if (d.crypted) summary = "Verschlüsselte Links (Inhalt wird erst in JDownloader sichtbar)";
    else summary = "Links erkannt";
    content.append(el("div", "", summary));

    if (d.urls?.length) {
      const ul = el("ul", "list");
      for (const u of d.urls.slice(0, 3)) ul.appendChild(el("li", "", String(u)));
      const rest = (d.count || d.urls.length) - Math.min(3, d.urls.length);
      if (rest > 0) ul.appendChild(el("li", "", `… und ${rest} weitere`));
      content.append(ul);
    }

    const lbl = el("label", "lbl", "Paketname");
    lbl.htmlFor = "pkg";
    const input = el("input", "pkg");
    input.id = "pkg";
    input.type = "text";
    input.placeholder = "Paketname (optional)";
    input.value = d.pkg || "";
    input.autocomplete = "off";
    input.spellcheck = false;

    content.append(lbl, input);

    // TMDB-Vorschläge: Release-Name bereinigen, suchen, per Klick oder ↑/↓ als Paketname übernehmen
    const tm = el("div", "tm");
    const tmh = el("div", "tmh");
    const info = el("small");
    tmh.append(el("b", "", "Vorschläge (TMDB)"), info);
    const q = el("input", "q");
    q.type = "text";
    q.placeholder = "Titel suchen …";
    q.autocomplete = "off";
    q.spellcheck = false;
    const msg = el("div", "msg");
    const sugs = el("div", "sugs");
    tm.append(tmh, q, msg, sugs);
    content.append(tm);

    let hints = {};
    let items = [];
    let sel = -1;
    let seq = 0;
    let debounce;

    const setMsg = (text, kind = "") => {
      msg.textContent = text;
      msg.className = kind ? `msg ${kind}` : "msg";
      msg.style.display = text ? "" : "none";
    };

    function renderItems() {
      sugs.replaceChildren();
      items.forEach((it, i) => {
        const row = el("div", "row");
        const b = el("button", i === sel ? "sug sel" : "sug");
        b.type = "button";
        b.append(el("span", "badge", it.media === "tv" ? "Serie" : "Film"), el("span", "t", it.label));
        if (it.original && it.original !== it.title) b.title = `Original: ${it.original}`;
        b.addEventListener("click", () => { pick(i); input.focus(); });
        const a = el("a", "ext", "↗");
        a.href = it.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.title = "Auf TMDB öffnen";
        row.append(b, a);
        sugs.append(row);
      });
    }

    function pick(i) {
      sel = i;
      input.value = items[i].label;
      renderItems();
    }

    async function search(params) {
      const my = ++seq;
      setMsg("Suche läuft …");
      sugs.replaceChildren();
      items = [];
      sel = -1;
      let res;
      try {
        res = await chrome.runtime.sendMessage({ type: "jd-tmdb", ...params });
      } catch {
        res = { ok: false, error: "Erweiterung nicht erreichbar." };
      }
      if (my !== seq) return; // veraltete Antwort
      if (!res?.ok) {
        setMsg(res?.error || "Suche fehlgeschlagen.", "err");
        if (res?.needsKey) {
          const b = el("button", "", "Einstellungen öffnen");
          b.type = "button";
          b.addEventListener("click", () => chrome.runtime.sendMessage({ type: "jd-open-options" }));
          sugs.append(b);
        }
        return;
      }
      if (res.parsed) {
        hints = { year: res.parsed.year, tv: res.parsed.tv, season: res.parsed.season };
        if (params.query === undefined) q.value = res.parsed.title;
        info.textContent = [
          res.parsed.tv === true ? "Serie" : res.parsed.tv === false ? "Film" : "",
          res.parsed.season != null ? `Staffel ${res.parsed.season}` : "",
          res.parsed.year || "",
        ].filter(Boolean).join(" · ");
      }
      items = res.results || [];
      setMsg(items.length ? "" : res.parsed ? "Keine Treffer – Suchbegriff anpassen." : "Kein Titel erkannt – Suchbegriff eingeben.");
      renderItems();
    }

    q.addEventListener("input", () => {
      clearTimeout(debounce);
      const v = q.value.trim();
      if (v.length >= 2) debounce = setTimeout(() => search({ query: v, hints }), 600);
    });

    setMsg("");
    search({ release: d.pkg || "", urls: d.urls || [] });

    // Fuß
    const foot = el("div", "foot");
    foot.append(el("div", "hint", "Enter = senden · ↑↓ = Vorschlag · Esc = abbrechen"));
    const btns = el("div", "btns");
    const cancel = el("button", "", "Abbrechen");
    const ok = el("button", "primary", "Hinzufügen");
    btns.append(cancel, ok);
    foot.append(btns);

    modal.append(head, content, foot);
    backdrop.append(modal);
    root.append(backdrop);

    const finish = (send) => {
      chrome.runtime.sendMessage({
        type: "jd-decide",
        data: { id: d.id, frameId: d.frameId, ok: send, pkg: input.value.trim() },
      });
      host.remove();
      nextAsk();
    };
    ok.addEventListener("click", () => finish(true));
    cancel.addEventListener("click", () => finish(false));

    // Tastatur: nichts davon darf die Seite erreichen
    for (const type of ["keydown", "keyup", "keypress"]) backdrop.addEventListener(type, (e) => e.stopPropagation());
    backdrop.addEventListener("keydown", (e) => {
      const src = e.composedPath()[0];
      if (e.key === "Escape") {
        e.preventDefault();
        finish(false);
      } else if (e.key === "Enter" && !e.isComposing && !e.shiftKey) {
        if (src instanceof HTMLButtonElement || src instanceof HTMLAnchorElement) return; // Standardaktion des Buttons/Links
        e.preventDefault();
        if (src === q) {
          clearTimeout(debounce);
          const v = q.value.trim();
          if (v) search({ query: v, hints });
        } else {
          finish(true);
        }
      } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && src === input && items.length) {
        e.preventDefault();
        const n = items.length;
        pick(e.key === "ArrowDown" ? (sel + 1) % n : sel <= 0 ? n - 1 : sel - 1);
      }
    });

    mount(host);
    requestAnimationFrame(() => {
      backdrop.classList.add("in");
      input.focus();
      input.select();
    });
  }
}

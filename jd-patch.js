// Läuft im MAIN-World der Seite: schreibt Click'n'Load-Aufrufe an
// http://127.0.0.1:9666 bzw. localhost:9666 auf den echten JDownloader um.
// Für /flash/add und /flash/addcrypted2 wird (wenn aktiviert) erst der Bestätigungs-Dialog
// gezeigt (Paketname, TMDB-Vorschläge); danach geht die Anfrage mit den gewählten Werten
// raus und das Ergebnis wird per CustomEvent gemeldet (-> Toast).
// <script src=".../jdcheck.js"> & Co. fängt zusätzlich die declarativeNetRequest-Regel ab.
(() => {
  const RX = /^https?:\/\/(?:127\.0\.0\.1|localhost):9666(\/.*)?$/i;
  const ADD = /^\/flash\/(?:add|addcrypted2?)\/?$/i;
  const data = () => document.documentElement?.dataset || {};
  const base = () => data().jdBase || "";

  function rewrite(u) {
    try {
      const raw = typeof u === "string" ? u : u instanceof URL ? u.href : u && u.url;
      if (!raw) return null;
      const m = new URL(raw, location.href).href.match(RX);
      const b = base();
      return m && b ? b + (m[1] || "/") : null;
    } catch {
      return null;
    }
  }

  const isAdd = (url) => {
    try { return ADD.test(new URL(url).pathname); } catch { return false; }
  };

  function paramsOf(url, body) {
    const p = new URLSearchParams(new URL(url).search);
    try {
      if (typeof body === "string") new URLSearchParams(body).forEach((v, k) => p.set(k, v));
      else if (body instanceof URLSearchParams) body.forEach((v, k) => p.set(k, v));
      else if (body instanceof FormData) body.forEach((v, k) => typeof v === "string" && p.set(k, v));
    } catch { /* Body nicht lesbar -> nur Query */ }
    return p;
  }

  function summarize(url, body) {
    const p = paramsOf(url, body);
    const urls = (p.get("urls") || "").split(/\s+/).filter(Boolean);
    return {
      count: urls.length,
      urls: urls.slice(0, 5),
      crypted: !!p.get("crypted"),
      pkg: p.get("package") || "",
      source: p.get("source") || location.href,
    };
  }

  function notify(info, result) {
    window.dispatchEvent(new CustomEvent("jd-cnl-result", { detail: JSON.stringify({ ...info, ...result }) }));
  }

  // ---- Bestätigungs-Dialog (Antwort kommt per Event von jd-bridge.js) ----------------
  const pending = new Map();
  let seq = 0;

  window.addEventListener("jd-cnl-decision", (e) => {
    try {
      const d = JSON.parse(e.detail);
      const resolve = pending.get(d.id);
      if (resolve) {
        pending.delete(d.id);
        resolve(d.ok ? d : null); // null = abgebrochen
      }
    } catch { /* ignorieren */ }
  });

  /** Resolves: {} (ohne Dialog), {ok:true,pkg} (bestätigt) oder null (abgebrochen). */
  function ask(info) {
    if (data().jdConfirm !== "1") return Promise.resolve({});
    return new Promise((resolve) => {
      const id = `${Date.now()}-${++seq}`;
      pending.set(id, resolve);
      window.dispatchEvent(new CustomEvent("jd-cnl-ask", { detail: JSON.stringify({ id, ...info }) }));
    });
  }

  /** Setzt den Paketnamen aus der Entscheidung in Query bzw. Body. */
  function withDecision(url, body, dec) {
    if (!dec.ok || !dec.pkg) return { url, body };
    const set = (p) => {
      p.set("package", dec.pkg);
      return p;
    };
    try {
      if (body == null) {
        const u = new URL(url);
        set(u.searchParams);
        return { url: u.href, body };
      }
      if (typeof body === "string") return { url, body: set(new URLSearchParams(body)).toString() };
      if (body instanceof URLSearchParams) return { url, body: set(new URLSearchParams(body)) };
      if (body instanceof FormData) {
        const f = new FormData();
        body.forEach((v, k) => f.append(k, v));
        f.set("package", dec.pkg);
        return { url, body: f };
      }
    } catch { /* unverändert lassen */ }
    return { url, body };
  }

  const failMsg = "JDownloader nicht erreichbar";

  // ---- fetch ----------------------------------------------------------------------------
  const origFetch = window.fetch;

  window.fetch = function (input, init) {
    const r = rewrite(input);
    if (!r) return origFetch.call(this, input, init);

    const asRequest = input instanceof Request;
    const target = asRequest ? new Request(r, input) : r;
    if (!isAdd(r)) return origFetch.call(this, target, init);

    const body0 = init && init.body;
    return ask(summarize(r, body0)).then((dec) => {
      if (dec === null) throw new TypeError("Von JD Sender abgebrochen");
      let url = r;
      let body = body0;
      if (!asRequest) ({ url, body } = withDecision(r, body0, dec));
      const info = summarize(url, body);
      const p = origFetch.call(this, asRequest ? target : url, asRequest ? init : { ...(init || {}), body });
      p.then(
        (res) => notify(info, { ok: res.ok, status: res.status }),
        () => notify(info, { ok: false, error: failMsg })
      );
      return p;
    });
  };

  // ---- XMLHttpRequest -----------------------------------------------------------------------
  const xhrMeta = new WeakMap();
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    const r = rewrite(url);
    // Synchrone Requests lassen sich nicht aufschieben -> unverändert durchreichen
    if (r && isAdd(r) && rest[0] !== false) xhrMeta.set(this, { url: r, method, rest });
    return origOpen.call(this, method, r || url, ...rest);
  };

  XMLHttpRequest.prototype.send = function (body) {
    const meta = xhrMeta.get(this);
    if (!meta) return origSend.call(this, body);

    ask(summarize(meta.url, body)).then((dec) => {
      if (dec === null) {
        this.dispatchEvent(new ProgressEvent("error"));
        this.dispatchEvent(new ProgressEvent("loadend"));
        return;
      }
      const w = withDecision(meta.url, body, dec);
      if (w.url !== meta.url) origOpen.call(this, meta.method, w.url, ...meta.rest);
      const info = summarize(w.url, w.body);
      this.addEventListener("loadend", () => {
        const ok = this.status >= 200 && this.status < 300;
        notify(info, ok ? { ok, status: this.status } : { ok, status: this.status, error: this.status ? undefined : failMsg });
      });
      origSend.call(this, w.body);
    });
  };

  // ---- Formulare --------------------------------------------------------------------------
  function sendAndNotify(url, init, info) {
    origFetch(url, init).then(
      (res) => notify(info, { ok: res.ok, status: res.status }),
      () => notify(info, { ok: false, error: failMsg })
    );
  }

  // Bei add/addcrypted2 selbst per fetch senden (nach Bestätigung), sonst nur Ziel umschreiben.
  // Rückgabe true = Absenden wurde übernommen.
  function takeOver(form) {
    const r = rewrite(form.getAttribute("action"));
    if (!r) return false;
    if (!isAdd(r)) {
      form.setAttribute("action", r);
      return false;
    }
    const fields = new URLSearchParams(new FormData(form));
    const isPost = (form.getAttribute("method") || "get").toUpperCase() === "POST";
    const url0 = isPost ? r : r + (r.includes("?") ? "&" : "?") + fields.toString();
    const body0 = isPost ? fields : undefined;

    ask(summarize(url0, body0)).then((dec) => {
      if (dec === null) return;
      const { url, body } = withDecision(url0, body0, dec);
      const info = summarize(url, body);
      sendAndNotify(url, isPost ? { method: "POST", body } : { method: "GET" }, info);
    });
    return true;
  }

  document.addEventListener("submit", (e) => {
    if (e.target instanceof HTMLFormElement && takeOver(e.target)) e.preventDefault();
  }, true);

  const origSubmit = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function () {
    if (!takeOver(this)) return origSubmit.call(this);
  };
})();

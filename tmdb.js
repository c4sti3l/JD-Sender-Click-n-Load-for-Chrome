// Release-Namen bereinigen und gegen TMDB (themoviedb.org) suchen.
// Läuft im Background (Service Worker): kein CORS-/CSP-Problem, API-Schlüssel bleibt lokal.

const TAG = new RegExp(
  "^(?:s\\d{1,2}(?:e\\d{1,3}(?:-?e?\\d{1,3})?)?|\\d{1,2}x\\d{2,3}|e\\d{2,3}" +
  "|german|deutsch|english|multi|dl|dual|ml|web|webdl|web-dl|webrip|bluray|blu-ray|bdrip|brrip|hdtv|dvdrip|dvd|remux" +
  "|uhd|hdr|hdr10|hdr10plus|dv|dovi|2160p|1080p|1080i|720p|576p|480p|4k" +
  "|x264|x265|h264|h265|hevc|avc|xvid|av1|aac\\d*|ac3|ac3d|eac3|dts\\w*|truehd|atmos|ddp?\\d*" +
  "|proper|repack|internal|complete|staffel|season|extended|uncut|remastered|limited|imax" +
  "|amzn|nf|dsnp|atvp|hmax|pcok|hulu|ld|md|subbed|dubbed|unrated|directors|cut)$",
  "i"
);

const STOPWORDS = new Set(["the", "a", "an", "die", "der", "das", "ein", "eine", "und", "and", "of", "le", "la", "les", "el"]);
const isYear = (t) => /^(?:19|20)\d{2}$/.test(t);

/** "The.Testaments.Die.Zeuginnen.S01.German.DL.HDR.2160p.WEB.h265-W4K" -> {title, season, year, tv} */
export function parseRelease(raw) {
  let s = String(raw || "").trim();
  if (!s) return null;

  // Datei-/Archiv-Endungen entfernen
  s = s.replace(/\.(?:part\d+\.rar|rar|zip|7z|mkv|mp4|avi|m4v|ts|nfo|r\d{2}|\d{3})$/i, "");

  let year = null;
  const paren = s.match(/\(((?:19|20)\d{2})\)/);
  if (paren) year = Number(paren[1]);
  s = s.replace(/\[[^\]]*\]|\([^)]*\)/g, " ");

  // Release-Gruppe ("-W4K") nur bei Scene-Schreibweise abschneiden
  if ((s.match(/\./g) || []).length >= 2 || s.includes("_")) s = s.replace(/-[A-Za-z0-9]{2,15}$/, "");

  // "h.265" -> "h265", "DD5.1" -> "DD51"
  s = s.replace(/\b([hx])\.(26[45])\b/gi, "$1$2").replace(/\b(dd|ddp|aac|ac3|dts)(\d)\.(\d)\b/gi, "$1$2$3");

  const tokens = s.split(/[.\s_]+/).filter(Boolean);
  let cut = tokens.length;
  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (isYear(t) && tokens[i + 1] && isYear(tokens[i + 1])) continue; // erstes Jahr gehört zum Titel
    if (TAG.test(t) || isYear(t)) { cut = i; break; }
  }

  const title = tokens.slice(0, cut).join(" ").trim();
  if (!title) return null;

  let season = null;
  const rest = tokens.slice(cut);
  for (let i = 0; i < rest.length; i++) {
    const t = rest[i];
    let m;
    if ((m = t.match(/^s(\d{1,2})(?:e\d+)?/i))) season ??= Number(m[1]);
    else if ((m = t.match(/^(\d{1,2})x\d{2,3}$/i))) season ??= Number(m[1]);
    else if (/^(staffel|season)$/i.test(t) && /^\d{1,2}$/.test(rest[i + 1] || "")) season ??= Number(rest[i + 1]);
    else if (isYear(t) && year == null) year = Number(t);
  }
  const hasEpisode = rest.some((t) => /^e\d{2,3}$/i.test(t));
  const tv = season != null || hasEpisode ? true : year ? false : null;
  return { title, season, year, tv };
}

function nameFromUrl(u) {
  try {
    const seg = new URL(u).pathname.split("/").filter(Boolean).pop() || "";
    return decodeURIComponent(seg);
  } catch {
    return "";
  }
}

/** Suchvarianten: voller Titel, dann je ein Wort weniger (deutscher Untertitel stört oft). */
function variants(title) {
  const words = title.split(/\s+/).filter(Boolean);
  const out = [];
  for (let k = 0; k <= 3; k++) {
    const q = words.slice(0, words.length - k).join(" ");
    if (!q || (k > 0 && (q.length < 3 || STOPWORDS.has(q.toLowerCase())))) break;
    if (!out.includes(q)) out.push(q);
  }
  return out;
}

const clean = (s) => s.replace(/\s*[:：]\s*/g, " - ").replace(/[\\/*?"<>|]/g, "").replace(/\s+/g, " ").trim();

async function tmdbSearch(query, key, lang) {
  const url = new URL("https://api.themoviedb.org/3/search/multi");
  url.searchParams.set("query", query);
  url.searchParams.set("language", lang);
  url.searchParams.set("include_adult", "false");
  const headers = { accept: "application/json" };
  if (key.length > 40) headers.Authorization = `Bearer ${key}`; // v4 Read-Access-Token
  else url.searchParams.set("api_key", key); //                  v3 API-Schlüssel
  const r = await fetch(url, { headers });
  if (r.status === 401) throw new Error("TMDB: API-Schlüssel ungültig.");
  if (!r.ok) throw new Error(`TMDB antwortete mit HTTP ${r.status}.`);
  return (await r.json()).results || [];
}

/**
 * args: { release?, urls?, query?, hints?, key?, lang? }
 * Antwort: { ok, parsed, results:[{media,id,title,original,year,label,url}] } oder { ok:false, error, needsKey? }
 */
export async function suggest(args = {}) {
  const { release = "", urls = [], query = "", hints = {} } = args;
  const stored = await chrome.storage.local.get({ tmdbKey: "" });
  const syncd = await chrome.storage.sync.get({ tmdbLang: "de-DE" });
  const key = (args.key ?? stored.tmdbKey ?? "").trim();
  const lang = (args.lang || syncd.tmdbLang || "de-DE").trim();
  if (!key) return { ok: false, needsKey: true, error: "Kein TMDB-API-Schlüssel hinterlegt." };

  const parsed = query
    ? { title: query.trim(), season: hints.season ?? null, year: hints.year ?? null, tv: hints.tv ?? null }
    : parseRelease(release || nameFromUrl(urls[0]));
  if (!parsed) return { ok: true, parsed: null, results: [] };

  const settled = await Promise.allSettled(variants(parsed.title).map((q) => tmdbSearch(q, key, lang)));
  const lists = settled.filter((s) => s.status === "fulfilled").map((s) => s.value);
  if (!lists.length) throw settled[0].reason;

  const seen = new Map();
  let idx = 0;
  for (const list of lists) {
    for (const r of list) {
      if (r.media_type !== "movie" && r.media_type !== "tv") continue;
      const k = `${r.media_type}:${r.id}`;
      if (seen.has(k)) continue;
      const title = r.title || r.name || "";
      const year = (r.release_date || r.first_air_date || "").slice(0, 4);
      let score = idx++;
      if (parsed.tv !== null && (r.media_type === "tv") !== parsed.tv) score += 8;
      if (parsed.year && year && String(parsed.year) !== year) score += 4;
      seen.set(k, {
        score,
        media: r.media_type,
        id: r.id,
        title,
        original: r.original_title || r.original_name || "",
        year,
        label: year ? `${clean(title)} (${year})` : clean(title),
        url: `https://www.themoviedb.org/${r.media_type}/${r.id}?language=${lang}`,
      });
    }
  }
  const results = [...seen.values()].sort((a, b) => a.score - b.score).slice(0, 6);
  return { ok: true, parsed, results };
}

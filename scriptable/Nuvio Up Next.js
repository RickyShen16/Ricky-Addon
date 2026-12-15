// ============================================
// NUVIO UP NEXT: iPhone medium widget (Scriptable)
// Your latest show or movie from Nuvio: textless backdrop, official
// title logo, episode + time left, and a progress bar. When you've
// finished an episode it flips to "Up next" with the season's episode
// ticks, or a countdown if the next episode isn't out yet.
//
// SETUP (one time):
//  1. Paste into Scriptable, name it "Nuvio Up Next".
//  2. Tap ▶ to run it. Sign in with your Nuvio email + password.
//     Your password goes straight to Nuvio and is NOT saved. Only a
//     login pass is kept (in Scriptable's iCloud folder, so the Mac
//     widgets can use the same login later).
//  3. Pick your Nuvio profile.
//  4. Add a MEDIUM Scriptable widget → Script = Nuvio Up Next.
// Run it again any time for: preview, switch profile, sign out.
// Tap the widget = opens the title in Nuvio.
// ============================================

// Version + self-update: every copy (iPhone, Mac) pulls the newest version of this script from
// the GitHub repo by itself, at most every 3 hours, keeping your TMDB key. No more pasting on the Mac.
const VERSION = 23;
const UPDATE_URL = "https://raw.githubusercontent.com/RickyShen16/Ricky-Addon/claude/simkl-radar-widget-cvmugs/scriptable/Nuvio%20Up%20Next.js";

// Free TMDB key (themoviedb.org → Settings → API): logos, backdrops, episode names.
const TMDB_KEY = "";
const ACCENT = "#ff4b3e";
// "split"   = big backdrop + official logo on the left, 3-title Up Next list on the right
// "classic" = the old Simkl Radar look: round poster + ring, title, bar, Up Next list
// "hero"    = one title, full backdrop (no list)
// "slash"   = diagonal red cut through the backdrop; Up Next steps down the diagonal
// "ticket"  = cinema ticket: backdrop body + torn stub with % and 3 mini posters
// "shelf"   = logo + big % on top, a row of posters (current one highlighted) along the bottom
const LAYOUT = "slash";
// Extra large (Mac desktop / iPad): "reel" | "shatter" | "radar"
const XL_LAYOUT = "departures";
const SQ_LAYOUT = "companion";   // Mac Large (square): "companion" | "bento" | "manga" | "classic"   // also: "marquee" | "strip" | "focus" (clear, labelled progress)
let FAMILY = config.runsInWidget ? config.widgetFamily : (Device.isPhone() ? "medium" : "extraLarge");
let IS_XL = FAMILY === "extraLarge" || FAMILY === "large";
// Large square. On the Mac use THIS (via System Settings > Desktop & Dock > "Use iPhone widgets"):
// it runs on the iPhone, so it's as reliable as the phone widgets. Phones draw it 364x382, the Mac shows it ~square.
const LH = Device.isPhone() ? 382 : 364;
const IS_LOCK = String(FAMILY).startsWith("accessory");
// Mac Extra Large levels (see xlPlan): 0 full, 1 same layout at standard resolution + light pictures, 2 medium design.
let XL_LITE = false, XL_SLOT = false, XL_LEVEL = 0, LOWRES = false;
const BD = () => (LOWRES ? "w300" : "w780");
// Lock screen rectangle: "ticks" (one tick per episode) | "barcode" (matches the home + Mac widgets)
const LOCK_STYLE = "ticks";

// Nuvio's official public API (nuvio.tv/docs). The publishable key is published there for third-party apps.
const NUVIO = "https://api.nuvio.tv";
const NUVIO_KEY = "sb_publishable_1Clq8rlTVACkdcZuqr6_AD__xUUC_EN";
const SESSION_FILE = "nuvio-session.json";   // shared by all Nuvio widgets
const CACHE_FILE = "nuvio-upnext-cache.json";
const SCRIPT_NAME = "Nuvio Up Next";

const W = 338, H = 158;                      // medium widget, points
const BG = "#0b0809";

// ---------- storage ----------
const local = FileManager.local();
let cloud = null;
try { cloud = FileManager.iCloud(); } catch (e) { cloud = null; }
const pathIn = (fm, name) => fm.joinPath(fm.documentsDirectory(), name);

// The login is kept in three places: Scriptable's Keychain (main copy on this device), a local
// file, and Scriptable's iCloud folder (so the Mac's Scriptable can use it). Reads take the NEWEST
// valid copy; a broken or empty copy is skipped instead of ending the search.
const KC_KEY = "nuvio-session";
const valid = (o) => (o && typeof o === "object" && o.refresh_token ? o : null);
const parse = (t) => { try { return valid(JSON.parse(t)); } catch (e) { return null; } };
async function readSession() {
  const found = [];
  try { if (Keychain.contains(KC_KEY)) found.push(parse(Keychain.get(KC_KEY))); } catch (e) {}
  for (const fm of [local, cloud]) {
    if (!fm) continue;
    try {
      const p = pathIn(fm, SESSION_FILE);
      if (!fm.fileExists(p)) continue;
      if (fm === cloud) { try { await fm.downloadFileFromiCloud(p); } catch (e) {} }
      found.push(parse(fm.readString(p)));
    } catch (e) {}
  }
  const ok = found.filter(Boolean).sort((a, b) => (b.saved_at || 0) - (a.saved_at || 0));
  return ok[0] || null;
}
function writeSession(s) {
  s.saved_at = Date.now();
  const txt = JSON.stringify(s); let ok = 0; const errs = [];
  try { Keychain.set(KC_KEY, txt); ok++; } catch (e) { errs.push("Keychain: " + (e.message || e)); }
  for (const fm of [local, cloud]) { if (!fm) continue; try { fm.writeString(pathIn(fm, SESSION_FILE), txt); ok++; } catch (e) { errs.push((fm === cloud ? "iCloud: " : "phone: ") + (e.message || e)); } }
  return { ok, errs };
}
function clearSession() {
  try { if (Keychain.contains(KC_KEY)) Keychain.remove(KC_KEY); } catch (e) {}
  for (const fm of [local, cloud]) { if (!fm) continue; try { const p = pathIn(fm, SESSION_FILE); if (fm.fileExists(p)) fm.remove(p); } catch (e) {} }
}
function readLocal(name) { try { const p = pathIn(local, name); return local.fileExists(p) ? JSON.parse(local.readString(p)) : null; } catch (e) { return null; } }
function writeLocal(name, obj) { try { local.writeString(pathIn(local, name), JSON.stringify(obj)); } catch (e) {} }

// ---------- Nuvio API ----------
async function nuvioReq(path, body, token, method = "POST") {
  const r = new Request(NUVIO + path);
  r.method = method;
  r.headers = Object.assign({ apikey: NUVIO_KEY, "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {});
  if (body !== undefined) r.body = JSON.stringify(body);
  let j;
  try { j = await r.loadJSON(); } catch (e) { const err = new Error("No answer from Nuvio (" + path.replace(/\?.*$/, "").split("/").pop() + ")"); err.offline = true; throw err; }
  const code = r.response && r.response.statusCode;
  const what = path.replace(/^.*\/(rpc\/)?/, "").replace(/\?.*$/, "");
  if (code === 401 || (j && (j.error === "invalid_grant" || j.error_code === "refresh_token_not_found" || j.error_code === "refresh_token_already_used"))) {
    const err = new Error("auth"); err.auth = true; err.detail = `${what}: ${code} ${(j && (j.message || j.msg)) || ""}`; throw err;
  }
  if (code && code >= 400) { const err = new Error(`${what}: ${code} ${(j && (j.msg || j.message || j.error_description)) || ""}`.trim()); err.status = code; throw err; }
  return j;
}

async function signIn(email, password) {
  const j = await nuvioReq("/auth/v1/token?grant_type=password", { email, password });
  if (!j || !j.access_token) throw new Error((j && (j.error_description || j.msg)) || "Sign-in failed");
  return { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (j.expires_in || 3600) * 1000 };
}

// Access tokens last an hour. Refresh only when close to expiry, and always save the NEW refresh
// token: Nuvio rotates it on every refresh. Phone and Mac share one session file in iCloud.
async function liveSession() {
  const s = await readSession();
  if (!s || !s.refresh_token) { const e = new Error("auth"); e.auth = true; e.none = true; throw e; }
  if (s.access_token && s.expires_at - Date.now() > 5 * 60 * 1000) return s;
  let j;
  try { j = await nuvioReq("/auth/v1/token?grant_type=refresh_token", { refresh_token: s.refresh_token }); }
  catch (e) { if (e.status === 400) e.auth = true; throw e; }   // pass revoked/used → sign in again
  if (!j || !j.access_token) { const e = new Error("auth"); e.auth = true; throw e; }
  Object.assign(s, { access_token: j.access_token, refresh_token: j.refresh_token || s.refresh_token, expires_at: Date.now() + (j.expires_in || 3600) * 1000 });
  writeSession(s);
  return s;
}

// ---------- TMDB ----------
async function tmdb(path, ttlHours = 12) {
  if (!TMDB_KEY) return null;
  const cache = readLocal("nuvio-tmdb-cache.json") || {};
  const hit = cache[path];
  if (hit && Date.now() - hit.t < ttlHours * 3600e3) return hit.d;
  try {
    const sep = path.includes("?") ? "&" : "?";
    const d = await new Request(`https://api.themoviedb.org/3${path}${sep}api_key=${TMDB_KEY}`).loadJSON();
    if (d && !d.status_code) {
      cache[path] = { t: Date.now(), d };
      for (const k of Object.keys(cache)) if (Date.now() - cache[k].t > 7 * 86400e3) delete cache[k];
      writeLocal("nuvio-tmdb-cache.json", cache);
      return d;
    }
  } catch (e) {}
  return hit ? hit.d : null;
}
async function imdbRating(tt, type) {
  const cache = readLocal("nuvio-imdb-cache.json") || {}, hit = cache[tt];
  if (hit && Date.now() - hit.t < 24 * 3600e3) return hit.v;
  try {
    const j = await new Request(`https://v3-cinemeta.strem.io/meta/${type}/${tt}.json`).loadJSON();
    const v = j && j.meta && parseFloat(j.meta.imdbRating);
    cache[tt] = { t: Date.now(), v: v > 0 ? v : null }; writeLocal("nuvio-imdb-cache.json", cache);
    return v > 0 ? v : null;
  } catch (e) { return hit ? hit.v : null; }
}
const ratingText = (c) => (c.rating ? `${c.ratingSrc || "TMDB"} ${c.rating}` : null);
const tmdbImg = (size, p) => (p ? `https://image.tmdb.org/t/p/${size}${p}` : null);

// content_id is usually "tmdb:1396"; Stremio-style ids can be "tt0944947".
async function resolveTmdb(contentId, type) {
  const kind = type === "movie" ? "movie" : "tv";
  let m = String(contentId).match(/^tmdb:(\d+)/);
  if (m) return { kind, id: m[1] };
  m = String(contentId).match(/(tt\d+)/);
  if (m) {
    const f = await tmdb(`/find/${m[1]}?external_source=imdb_id`, 24 * 30);
    const r = f && (kind === "movie" ? f.movie_results : f.tv_results);
    if (r && r[0]) return { kind, id: String(r[0].id) };
  }
  return null;
}

function pickLogo(images) {
  const ls = (images && images.logos) || [];
  const en = ls.filter((l) => l.iso_639_1 === "en" && /\.png$/.test(l.file_path));
  const any = en.length ? en : ls.filter((l) => /\.png$/.test(l.file_path));
  any.sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0));
  return any[0] || null;
}
function pickBackdrop(images, fallback) {
  const bs = ((images && images.backdrops) || []).filter((b) => b.iso_639_1 == null);
  bs.sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0));
  return (bs[0] && bs[0].file_path) || fallback || null;
}

// ---------- pull + tidy Nuvio data ----------
const toMs = (v) => { if (v == null) return 0; if (typeof v === "string") { const n = Number(v); v = isNaN(n) ? Date.parse(v) : n; } return v > 0 && v < 1e12 ? v * 1000 : v || 0; };
const num = (v) => (v == null || v === "" ? null : Number(v));
async function pullData(s) {
  const pid = s.profile || 1;
  let progress = await nuvioReq("/rest/v1/rpc/sync_pull_watch_progress", { p_profile_id: pid, p_limit: 40 }, s.access_token);
  let history = await nuvioReq("/rest/v1/rpc/sync_pull_watched_items", { p_profile_id: pid, p_page: 1, p_page_size: 300 }, s.access_token);
  progress = (Array.isArray(progress) ? progress : []).map((p) => {
    let pos = Number(p.position) || 0, dur = Number(p.duration) || 0;
    if (dur > 0 && dur < 20000) { pos *= 1000; dur *= 1000; }        // seconds, not ms
    return Object.assign({}, p, { position: pos, duration: dur, season: num(p.season), episode: num(p.episode), last_watched: toMs(p.last_watched || p.updated_at) });
  });
  history = (Array.isArray(history) ? history : []).map((h) => Object.assign({}, h, { season: num(h.season), episode: num(h.episode), watched_at: toMs(h.watched_at || h.created_at) }));
  history.sort((a, b) => b.watched_at - a.watched_at);
  return { progress, history };
}

// ---------- build the card's data ----------
async function loadCard(s) {
  const pid = s.profile || 1;
  const { progress, history } = await pullData(s);

  // Hero = the newest thing you touched, finished or not (progress + history in one timeline).
  // A finished movie shows as "Just watched"; a finished episode flips to "Up next".
  const done = (p) => p.duration > 0 && p.position / p.duration >= 0.9;
  const timeline = buildTimeline(progress, history, done);
  const hero = timeline[0];
  if (!hero) return null;

  const card = {
    type: hero.content_type === "movie" ? "movie" : "series",
    contentId: hero.content_id,
    title: hero.title || (history.find((h) => h.content_id === hero.content_id) || {}).title || "",
    season: hero.season, episode: hero.episode,
    position: hero.position, duration: hero.duration,
    when: hero.last_watched,
    finished: hero.finishedFlag,
    watched: hero.content_type === "movie" && hero.finishedFlag,
  };

  const ref = await resolveTmdb(hero.content_id, hero.content_type);
  if (ref) {
    card.tmdb = ref.id;
    const d = await tmdb(`/${ref.kind}/${ref.id}?append_to_response=images,external_ids&include_image_language=en,null`);
    if (d) {
      card.title = d.name || d.title || card.title;
      card.year = (d.first_air_date || d.release_date || "").slice(0, 4);
      // Rating: IMDb (via Stremio's public Cinemeta catalogue); TMDB's score if IMDb has none yet.
      const imdbId = d.imdb_id || (d.external_ids && d.external_ids.imdb_id) || (String(hero.content_id).match(/tt\d+/) || [])[0];
      const imdb = imdbId ? await imdbRating(imdbId, ref.kind === "movie" ? "movie" : "series") : null;
      if (imdb) { card.rating = imdb; card.ratingSrc = "IMDb"; }
      else { card.rating = d.vote_average ? Math.round(d.vote_average * 10) / 10 : null; card.ratingSrc = "TMDB"; }
      card.genre = (d.genres && d.genres[0] && d.genres[0].name) || null;
      card.runtime = d.runtime || (d.episode_run_time && d.episode_run_time[0]) || null;
      const logo = pickLogo(d.images);
      card.logo = logo ? tmdbImg("w500", logo.file_path) : null;
      card.logoRatio = logo && logo.aspect_ratio ? logo.aspect_ratio : 3;
      card.backdrop = tmdbImg(BD(), pickBackdrop(d.images, d.backdrop_path));
      card.seasons = d.number_of_seasons || null;
      card.nextAir = d.next_episode_to_air || null;
    }
    if (card.type === "series" && card.season != null) {
      // Where are we: this episode (resume) or the next one (up next)?
      let season = card.season, ep = card.episode;
      let sd = await tmdb(`/tv/${ref.id}/season/${season}`, 6);
      if (card.finished) {
        const eps = (sd && sd.episodes) || [];
        if (eps.length && ep >= eps[eps.length - 1].episode_number && card.seasons && season < card.seasons) {
          season += 1; ep = 1; sd = await tmdb(`/tv/${ref.id}/season/${season}`, 6);
        } else ep += 1;
      }
      card.showSeason = season; card.showEpisode = ep;
      const eps = (sd && sd.episodes) || [];
      card.seasonEpisodes = eps.length || null;
      const e = eps.find((x) => x.episode_number === ep);
      if (e) {
        card.epName = e.name;
        card.airDate = e.air_date || null;
        if (card.finished && e.still_path) card.backdrop = tmdbImg(BD(), e.still_path) || card.backdrop;
      }
      // Episodes of this season already watched (history + finished progress), for the tick bar.
      const seen = new Set();
      for (const h of history) if (h.content_id === hero.content_id && h.season === season) seen.add(h.episode);
      for (const p of progress) if (p.content_id === hero.content_id && p.season === season && done(p)) seen.add(p.episode);
      card.seen = [...seen];
    }
  } else if (card.type === "series") {
    card.showSeason = card.season; card.showEpisode = card.finished ? card.episode + 1 : card.episode;
  }
  if (card.tmdb && (IS_XL || (LAYOUT !== "hero" && LAYOUT !== "split"))) {
    const d = await tmdb(`/${card.type === "movie" ? "movie" : "tv"}/${card.tmdb}?append_to_response=images,external_ids&include_image_language=en,null`);
    card.poster = d && d.poster_path ? tmdbImg("w342", d.poster_path) : null;
  }
  if (!IS_LOCK && (IS_XL || LAYOUT !== "hero")) card.rows = await buildRows(progress, history, hero.content_id, done, FAMILY === "large" ? 4 : IS_XL && XL_LAYOUT === "radar" ? 6 : 3);
  card.acts = progress.map((p) => p.last_watched).concat(history.map((h) => h.watched_at)).filter((t) => t > Date.now() - 15 * 864e5);
  return card;
}

// Up to 3 other titles: newest unfinished progress first (one row per show), then recent history.
// One timeline, newest first: every progress row + every history row, one entry per title
// (its most recent event). Each entry knows whether it's finished.
function buildTimeline(progress, history, done) {
  const ev = [];
  for (const p of progress) ev.push(Object.assign({}, p, { finishedFlag: done(p), src: "progress" }));
  for (const h of history) ev.push({ content_id: h.content_id, content_type: h.content_type, season: h.season, episode: h.episode, title: h.title,
    position: 1, duration: 1, last_watched: h.watched_at, finishedFlag: true, src: "history", h });
  ev.sort((a, b) => b.last_watched - a.last_watched);
  const seen = new Set(), out = [];
  for (const e of ev) { if (seen.has(e.content_id)) continue; seen.add(e.content_id); out.push(e); }
  return out;
}

async function buildRows(progress, history, heroId, done, max = 3) {
  const picks = buildTimeline(progress, history, done).filter((e) => e.content_id !== heroId).slice(0, max)
    .map((e) => (e.src === "history" ? { src: "history", h: e.h } : { src: "progress", p: e }));
  return Promise.all(picks.map(async (it) => {
    const x = it.p || it.h;
    const r = { type: x.content_type === "movie" ? "movie" : "series", title: x.title || "", pct: 0, line: "" };
    if (it.p) {
      const p = it.p, fin = done(p), left = p.duration > 0 ? mins(p.duration - p.position) : null;
      r.pct = p.duration > 0 ? Math.min(1, p.position / p.duration) : 0;
      const short = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`);
      if (r.type === "movie") { r.line = fin ? `✓ Watched · ${agoShort(p.last_watched)} ago` : left ? `${short(left)} left` : "Movie"; if (fin) { r.pct = 1; r.done = true; } }
      else if (fin) { r.line = `✓ S${p.season} E${p.episode} · E${p.episode + 1} next`; r.pct = 1; r.done = true; }
      else r.line = `S${p.season} E${p.episode}` + (left ? ` · ${short(left)} left` : "");
      r.when = p.last_watched;
    } else {
      const h = it.h; r.pct = 1; r.done = true; r.when = h.watched_at;
      r.line = r.type === "movie" ? `✓ Watched · ${agoShort(h.watched_at)} ago` : `✓ S${h.season} E${h.episode} · ${agoShort(h.watched_at)} ago`;
    }
    const ref = await resolveTmdb(x.content_id, x.content_type);
    if (ref) {
      const d = await tmdb(`/${ref.kind}/${ref.id}?append_to_response=images,external_ids&include_image_language=en,null`);
      if (d) { r.title = d.name || d.title || r.title; r.poster = d.poster_path ? tmdbImg("w185", d.poster_path) : null; r.backdrop = d.backdrop_path ? tmdbImg(IS_XL ? BD() : "w300", d.backdrop_path) : null;
        const lg = pickLogo(d.images); r.logo = lg ? tmdbImg("w300", lg.file_path) : null; }
    }
    if (!r.title) r.title = String(x.content_id);
    return r;
  }));
}

// ---------- drawing helpers ----------
const col = (hex, a = 1) => new Color(hex, a);
const estW = (t, fs, k = 0.56) => t.length * fs * k;
function fit(t, fs, maxW, k) { if (estW(t, fs, k) <= maxW) return t; let s = t; while (s.length > 1 && estW(s + "…", fs, k) > maxW) s = s.slice(0, -1); return s.trim() + "…"; }
function text(ctx, t, x, y, w, font, color, align = "left") {
  ctx.setFont(font); ctx.setTextColor(color);
  if (align === "right") ctx.setTextAlignedRight(); else if (align === "center") ctx.setTextAlignedCenter(); else ctx.setTextAlignedLeft();
  ctx.drawTextInRect(t, new Rect(x, y, w, 220));   // tall box: big fonts must never clip
}
function rrect(ctx, x, y, w, h, r, color) { const p = new Path(); p.addRoundedRect(new Rect(x, y, w, h), r, r); ctx.addPath(p); ctx.setFillColor(color); ctx.fillPath(); }
// Pictures are cached on the device: each one is downloaded once, then read from disk. This is what
// keeps the Mac Extra Large inside Scriptable's time limit ("Received timeout when running script").
const hashStr = (t) => { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
function imgDir() {
  const d = local.joinPath(local.documentsDirectory(), "nuvio-img");
  try { if (!local.fileExists(d)) local.createDirectory(d, true); } catch (e) {}
  return d;
}
function cleanImgCache() {
  try {
    const st = readLocal("nuvio-imgclean.json") || {}; if (Date.now() - (st.t || 0) < 86400e3) return;
    writeLocal("nuvio-imgclean.json", { t: Date.now() });
    const d = imgDir();
    for (const f of local.listContents(d)) { const p = local.joinPath(d, f); if (Date.now() - local.modificationDate(p).getTime() > 21 * 86400e3) local.remove(p); }
  } catch (e) {}
}
async function loadImage(url) {
  if (!url) return null;
  const p = local.joinPath(imgDir(), hashStr(url) + (/png/i.test(url) ? ".png" : ".jpg"));
  try { if (local.fileExists(p)) { const im = local.readImage(p); if (im) return im; } } catch (e) {}
  try { const r = new Request(url); r.timeoutInterval = 8; const im = await r.loadImage(); try { local.writeImage(p, im); } catch (e) {} return im; }
  catch (e) { return null; }
}
function cover(ctx, img, x, y, w, h, focusY = 0.35) {
  const s = Math.max(w / img.size.width, h / img.size.height);
  const iw = img.size.width * s, ih = img.size.height * s;
  ctx.drawImageInRect(img, new Rect(x + (w - iw) / 2, y + (h - ih) * focusY, iw, ih));
}
// Scale+crop an image into its own w×h canvas, so nothing spills outside the box.
function cropTo(img, w, h, focusY = 0.35) {
  const c = new DrawContext(); c.size = new Size(w, h); c.respectScreenScale = !LOWRES; c.opaque = false;
  const s = Math.max(w / img.size.width, h / img.size.height), iw = img.size.width * s, ih = img.size.height * s;
  c.drawImageInRect(img, new Rect((w - iw) / 2, (h - ih) * focusY, iw, ih));
  return c.getImage();
}
function strokeCircle(ctx, cx, cy, r, color, lw) {
  ctx.setStrokeColor(color); ctx.setLineWidth(lw);
  const p = new Path(); p.addEllipse(new Rect(cx - r, cy - r, r * 2, r * 2)); ctx.addPath(p); ctx.strokePath();
}
function fade(ctx, x0, x1, fromA, toA, hex) {   // horizontal fade in 1pt strips (no overlap = no banding)
  for (let x = x0; x < x1; x++) {
    const t = (x - x0) / (x1 - x0); const a = fromA + (toA - fromA) * (t * t * (3 - 2 * t));
    ctx.setFillColor(col(hex, a)); ctx.fillRect(new Rect(x, 0, 1, H));
  }
}
function vfade(ctx, y0, y1, fromA, toA, hex, x0 = 0) {
  for (let y = y0; y < y1; y++) { const t = (y - y0) / (y1 - y0); ctx.setFillColor(col(hex, fromA + (toA - fromA) * t)); ctx.fillRect(new Rect(x0, y, W - x0, 1)); }
}
const mins = (ms) => Math.max(1, Math.round(ms / 60000));
function hm(m) { return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m} min`; }
function agoShort(ms) { const m = Math.round((Date.now() - ms) / 60000); return m < 60 ? Math.max(1, m) + "m" : m < 1440 ? Math.round(m / 60) + "h" : Math.round(m / 1440) + "d"; }
function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 2) return "now"; if (m < 60) return m + "m ago";
  const h = Math.round(m / 60); if (h < 24) return h + "h ago";
  const d = Math.round(h / 24); return d === 1 ? "yesterday" : d + "d ago";
}
function daysUntil(dateStr) {
  if (!dateStr) return null;
  const t = new Date(dateStr + "T00:00:00").getTime(); const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.round((t - today.getTime()) / 86400e3);
}

// ---------- the card ----------
async function drawCard(c) {
  const ctx = new DrawContext();
  ctx.size = new Size(W, H); ctx.opaque = true; ctx.respectScreenScale = true;
  ctx.setFillColor(col(BG)); ctx.fillRect(new Rect(0, 0, W, H));

  // Backdrop: right ~70%, fading into the dark left column.
  const ART_X = 98;
  const bd = await loadImage(c.backdrop);
  if (bd) {
    cover(ctx, bd, ART_X, 0, W - ART_X, H, 0.3);
    ctx.setFillColor(col(BG)); ctx.fillRect(new Rect(0, 0, ART_X, H));   // no clipping in Scriptable: mask the spill
    fade(ctx, ART_X, ART_X + 150, 1, 0, BG);
    for (let y = 0; y < 34; y++) { ctx.setFillColor(col(BG, 0.55 * (1 - y / 34))); ctx.fillRect(new Rect(ART_X, y, W - ART_X, 1)); }
    vfade(ctx, Math.round(H * 0.45), H, 0, 0.85, BG, ART_X);
    ctx.setFillColor(col(BG, 0.12)); ctx.fillRect(new Rect(ART_X, 0, W - ART_X, H));
  }

  const X = 16, TW = 214;
  const upNext = c.type === "series" && c.finished;
  const d = upNext ? daysUntil(c.airDate) : null;
  const notOut = upNext && d != null && d > 0;

  // Kicker
  rrect(ctx, X, 17, 6, 6, 3, col(ACCENT));
  const kick = c.type === "movie" ? "CONTINUE · MOVIE" : notOut ? "NEW EPISODE SOON" : upNext ? "UP NEXT" : "CONTINUE WATCHING";
  text(ctx, kick, X + 11, 14, 160, Font.boldSystemFont(9), col("#ffffff", 0.72));
  text(ctx, ago(c.when), W - 16 - 80, 14, 80, Font.mediumSystemFont(9), col("#ffffff", 0.5), "right");

  // Title: official logo, else condensed title text.
  let y = 32;
  const logo = await loadImage(c.logo);
  if (logo) {
    const r = logo.size.width / logo.size.height;
    let lh = 42, lw = lh * r;
    if (lw > 170) { lw = 170; lh = lw / r; }
    ctx.drawImageInRect(logo, new Rect(X, y + (42 - lh) / 2, lw, lh));
    y += 50;
  } else {
    const t = (c.title || "Untitled").toUpperCase();
    const fs = estW(t, 28, 0.42) > 190 ? 22 : 28;
    text(ctx, fit(t, fs, 196, 0.42), X, y + (28 - fs), 220, new Font("Futura-CondensedExtraBold", fs), col("#ffffff"));
    y += 38;
  }

  // Sub-line: episode + name, or movie facts.
  let sub;
  if (c.type === "series") {
    const se = c.showSeason != null ? `S${c.showSeason} · E${c.showEpisode}` : "";
    sub = se + (c.epName ? `  ${c.epName}` : "");
  } else {
    const parts = [c.year, c.runtime ? hm(c.runtime) : null, ratingText(c), c.genre].filter(Boolean);
    while (parts.length > 1 && estW(parts.join("  ·  "), 11, 0.55) > TW - 6) parts.pop();   // drop facts, don't cut words
    sub = parts.join("  ·  ");
  }
  text(ctx, fit(sub, 11, TW - 6, 0.55), X, y, TW + 20, Font.semiboldSystemFont(11), col("#ffffff", 0.88));

  // Bottom: progress bar (resume) or episode ticks (up next).
  const BY = H - 22, BW = 200;
  if (!upNext) {
    const pct = c.duration > 0 ? Math.min(1, c.position / c.duration) : 0;
    const left = c.duration > 0 ? mins(c.duration - c.position) : null;
    text(ctx, `${Math.round(pct * 100)}%`, X, BY - 17, 60, Font.heavySystemFont(11), col("#ffffff"));
    if (left) text(ctx, `${hm(left)} left`, X + BW - 100, BY - 16, 100, Font.mediumSystemFont(10), col("#ffffff", 0.6), "right");
    rrect(ctx, X, BY, BW, 4, 2, col("#ffffff", 0.18));
    if (pct > 0) rrect(ctx, X, BY, Math.max(4, BW * pct), 4, 2, col(ACCENT));
  } else {
    const n = c.seasonEpisodes && c.seasonEpisodes <= 30 ? c.seasonEpisodes : null;
    const label = notOut ? `E${c.showEpisode} in ${d} day${d === 1 ? "" : "s"}` : n ? `${(c.seen || []).length} of ${n} watched` : "Ready to watch";
    text(ctx, label, X, BY - 17, 150, Font.heavySystemFont(11), col("#ffffff"));
    if (n) text(ctx, `S${c.showSeason}`, X + BW - 60, BY - 16, 60, Font.mediumSystemFont(10), col("#ffffff", 0.6), "right");
    if (n) {
      const gap = n > 16 ? 2 : 3, tw = (BW - gap * (n - 1)) / n;
      const seen = new Set(c.seen || []);
      for (let i = 1; i <= n; i++) {
        const tx = X + (i - 1) * (tw + gap);
        const color = i === c.showEpisode ? col(ACCENT) : seen.has(i) ? col("#ffffff", 0.92) : col("#ffffff", 0.18);
        rrect(ctx, tx, BY - (i === c.showEpisode ? 2 : 0), tw, i === c.showEpisode ? 8 : 4, 1.5, color);
      }
    } else {
      rrect(ctx, X, BY, BW, 4, 2, col("#ffffff", 0.18));
    }
  }

  // Play button, bottom-right: says "tap me".
  const PB = 34, PX = W - 16 - PB, PY = H - 16 - PB;
  rrect(ctx, PX, PY, PB, PB, PB / 2, col("#ffffff", notOut ? 0.25 : 0.94));
  const tri = new Path();
  tri.move(new Point(PX + 13.5, PY + 10)); tri.addLine(new Point(PX + 13.5, PY + 24)); tri.addLine(new Point(PX + 25, PY + 17)); tri.closeSubpath();
  ctx.addPath(tri); ctx.setFillColor(col(notOut ? "#ffffff" : BG)); ctx.fillPath();

  return ctx.getImage();
}

// ---------- shared hero wording ----------
function heroInfo(c) {
  if (c.watched) return { upNext: false, watched: true, d: null, notOut: false, kick: "JUST WATCHED", pct: 1, left: null, ep: "" };
  const upNext = c.type === "series" && c.finished;
  const d = upNext ? daysUntil(c.airDate) : null;
  const notOut = upNext && d != null && d > 0;
  const kick = c.type === "movie" ? "CONTINUE · MOVIE" : notOut ? "NEW EPISODE SOON" : upNext ? "UP NEXT" : "CONTINUE WATCHING";
  const pct = upNext ? 0 : c.duration > 0 ? Math.min(1, c.position / c.duration) : 0;
  const left = !upNext && c.duration > 0 ? mins(c.duration - c.position) : null;
  let ep = "";
  if (c.type === "series" && c.showSeason != null) ep = `S${c.showSeason} · E${c.showEpisode}`;
  return { upNext, d, notOut, kick, pct, left, ep };
}
function rowsBlock(ctx, rows, x, y0, w, rowH, posterW, posterH) {
  rows.slice(0, 3).forEach((r, i) => {
    const y = y0 + i * rowH;
    if (r._img) ctx.drawImageInRect(cropTo(r._img, posterW, posterH, 0.2), new Rect(x, y, posterW, posterH));
    else rrect(ctx, x, y, posterW, posterH, 3, col("#ffffff", 0.08));
    const tx = x + posterW + 8, tw = w - posterW - 8;
    text(ctx, fit(r.title, 10.5, tw, 0.58), tx, y - 1, tw + 30, Font.boldSystemFont(10.5), col("#ffffff", 0.95));
    text(ctx, fit(r.line, 8.5, tw, 0.56), tx, y + 13, tw + 30, Font.mediumSystemFont(8.5), col("#ffffff", 0.55));
    rrect(ctx, tx, y + posterH - 4, tw, 3, 1.5, col("#ffffff", 0.14));
    if (r.pct > 0) rrect(ctx, tx, y + posterH - 4, Math.max(3, tw * r.pct), 3, 1.5, r.pct >= 1 ? col("#ffffff", 0.75) : col(ACCENT));
  });
}
async function loadRowImages(rows) { for (const r of rows || []) r._img = await loadImage(r.poster); }

// ---------- layout: split (backdrop hero + Up Next list) ----------
async function drawSplit(c) {
  const ctx = new DrawContext();
  ctx.size = new Size(W, H); ctx.opaque = true; ctx.respectScreenScale = true;
  ctx.setFillColor(col(BG)); ctx.fillRect(new Rect(0, 0, W, H));
  const HW = 204, PX = HW;
  const info = heroInfo(c);

  const bd = await loadImage(c.backdrop);
  if (bd) {
    ctx.drawImageInRect(cropTo(bd, HW, H, 0.3), new Rect(0, 0, HW, H));
    for (let x = 0; x < HW; x++) { const t = x / HW; ctx.setFillColor(col(BG, 0.9 - 0.55 * t)); ctx.fillRect(new Rect(x, 0, 1, H)); }
    vfadeRect(ctx, 0, HW, Math.round(H * 0.5), H, 0, 0.8);
  }
  // panel
  ctx.setFillColor(col("#130f11")); ctx.fillRect(new Rect(PX, 0, W - PX, H));
  ctx.setFillColor(col("#ffffff", 0.07)); ctx.fillRect(new Rect(PX, 0, 1, H));

  const X = 14;
  rrect(ctx, X, 17, 6, 6, 3, col(ACCENT));
  text(ctx, info.kick, X + 11, 14, 170, Font.boldSystemFont(9), col("#ffffff", 0.75));

  let y = 31;
  const logo = await loadImage(c.logo);
  if (logo) {
    const r = logo.size.width / logo.size.height; let lh = 36, lw = lh * r;
    if (lw > 160) { lw = 160; lh = lw / r; }
    ctx.drawImageInRect(logo, new Rect(X, y + (36 - lh) / 2, lw, lh)); y += 43;
  } else {
    const t = (c.title || "Untitled").toUpperCase(), fs = estW(t, 26, 0.42) > 170 ? 20 : 26;
    text(ctx, fit(t, fs, 176, 0.42), X, y + (26 - fs), 200, new Font("Futura-CondensedExtraBold", fs), col("#ffffff")); y += 36;
  }
  let sub;
  if (c.type === "series") sub = info.ep + (c.epName ? `  ${c.epName}` : "");
  else { const parts = [c.year, c.runtime ? hm(c.runtime) : null, ratingText(c)]; sub = parts.filter(Boolean).join("  ·  "); }
  text(ctx, fit(sub, 10.5, 180, 0.55), X, y, 200, Font.semiboldSystemFont(10.5), col("#ffffff", 0.88));

  const BY = H - 20, BW = 174;
  if (!info.upNext) {
    text(ctx, `${Math.round(info.pct * 100)}%`, X, BY - 16, 50, Font.heavySystemFont(10.5), col("#ffffff"));
    if (info.left) text(ctx, `${hm(info.left)} left`, X + BW - 100, BY - 15, 100, Font.mediumSystemFont(9.5), col("#ffffff", 0.65), "right");
    rrect(ctx, X, BY, BW, 4, 2, col("#ffffff", 0.2));
    if (info.pct > 0) rrect(ctx, X, BY, Math.max(4, BW * info.pct), 4, 2, col(ACCENT));
  } else {
    const n = c.seasonEpisodes && c.seasonEpisodes <= 30 ? c.seasonEpisodes : null;
    const label = info.notOut ? `E${c.showEpisode} in ${info.d} day${info.d === 1 ? "" : "s"}` : n ? `${(c.seen || []).length} of ${n} watched` : "Ready to watch";
    text(ctx, label, X, BY - 16, 160, Font.heavySystemFont(10.5), col("#ffffff"));
    if (n) {
      const gap = n > 16 ? 2 : 3, tw = (BW - gap * (n - 1)) / n, seen = new Set(c.seen || []);
      for (let i = 1; i <= n; i++) {
        const now = i === c.showEpisode;
        rrect(ctx, X + (i - 1) * (tw + gap), BY - (now ? 2 : 0), tw, now ? 8 : 4, 1.5, now ? col(ACCENT) : seen.has(i) ? col("#ffffff", 0.92) : col("#ffffff", 0.18));
      }
    } else rrect(ctx, X, BY, BW, 4, 2, col("#ffffff", 0.2));
  }

  // Up Next list
  const RX = PX + 11, RW = W - RX - 12;
  text(ctx, "UP NEXT", RX, 14, 100, Font.boldSystemFont(9), col("#ffffff", 0.5));
  await loadRowImages(c.rows);
  if (c.rows && c.rows.length) rowsBlock(ctx, c.rows, RX, 33, RW, 40, 22, 33);
  else text(ctx, "Nothing else yet", RX, 34, RW + 20, Font.mediumSystemFont(9.5), col("#ffffff", 0.4));
  return ctx.getImage();
}
function vfadeRect(ctx, x0, x1, y0, y1, fromA, toA) {
  for (let y = y0; y < y1; y++) { const t = (y - y0) / (y1 - y0); ctx.setFillColor(col(BG, fromA + (toA - fromA) * t)); ctx.fillRect(new Rect(x0, y, x1 - x0, 1)); }
}

// ---------- layout: classic (old Simkl Radar look, on Nuvio data) ----------
function sfWidth(str, fs) {
  let w = 0;
  for (const ch of str || "") {
    if (ch === " ") w += fs * 0.28; else if (/[ilIjtf.,!:;'|]/.test(ch)) w += fs * 0.30;
    else if (/[mwMW]/.test(ch)) w += fs * 0.85; else if (/[A-Z0-9]/.test(ch)) w += fs * 0.62; else w += fs * 0.54;
  }
  return w;
}
function layoutTitle(title, maxW) {
  title = (title || "").trim(); const ladder = [22, 20, 18, 16, 14];
  for (const fs of ladder) if (sfWidth(title, fs) <= maxW) return { fs, lines: [title] };
  const words = title.split(/\s+/);
  for (const fs of ladder) for (let i = words.length - 1; i >= 1; i--) {
    const a = words.slice(0, i).join(" "), b = words.slice(i).join(" ");
    if (sfWidth(a, fs) <= maxW && sfWidth(b, fs) <= maxW) return { fs, lines: [a, b] };
  }
  return { fs: 14, lines: [fit(title, 14, maxW, 0.6)] };
}
const trk = (t) => (t || "").split("").join("\u2009");
async function drawClassic(c) {
  const CW = 364, CH = 170;
  const ctx = new DrawContext();
  ctx.size = new Size(CW, CH); ctx.opaque = true; ctx.respectScreenScale = true;
  ctx.setFillColor(col("#0f0c0d")); ctx.fillRect(new Rect(0, 0, CW, CH));
  const info = heroInfo(c);
  const ringPct = info.upNext ? 1 : info.pct;

  // left: round poster + progress ring
  const cx = 64, cy = 85, R = 41, ringR = 48;
  const poster = await loadImage(c.poster || c.backdrop);
  if (poster) {
    const sq = cropTo(poster, R * 2, R * 2, 0.18);
    ctx.drawImageInRect(sq, new Rect(cx - R, cy - R, R * 2, R * 2));
    const Lm = R * 0.5; strokeCircle(ctx, cx, cy, R + Lm / 2, col("#0f0c0d"), Lm);   // round mask
    ctx.setFillColor(col("#000000", 0.35)); const dim = new Path(); dim.addEllipse(new Rect(cx - R, cy - R, R * 2, R * 2)); ctx.addPath(dim); ctx.fillPath();
  } else { ctx.setFillColor(col("#2a2224")); const pe = new Path(); pe.addEllipse(new Rect(cx - R, cy - R, R * 2, R * 2)); ctx.addPath(pe); ctx.fillPath(); }
  strokeCircle(ctx, cx, cy, ringR, col("#ffffff", 0.18), 3);
  if (ringPct > 0) {
    const seg = Math.max(2, Math.round(72 * ringPct)), ap = new Path();
    for (let i = 0; i <= seg; i++) { const a = (-90 + 360 * ringPct * (i / seg)) * Math.PI / 180, px = cx + ringR * Math.cos(a), py = cy + ringR * Math.sin(a); if (i === 0) ap.move(new Point(px, py)); else ap.addLine(new Point(px, py)); }
    ctx.setStrokeColor(col(ACCENT)); ctx.setLineWidth(3.5); ctx.addPath(ap); ctx.strokePath();
  }
  if (!info.upNext) {
    const num = String(Math.round(info.pct * 100));
    text(ctx, num + "%", cx - 40, cy - 12, 80, Font.heavySystemFont(20), col("#ffffff"), "center");
  } else {
    const tri = new Path(); tri.move(new Point(cx - 6, cy - 9)); tri.addLine(new Point(cx - 6, cy + 9)); tri.addLine(new Point(cx + 9, cy)); tri.closeSubpath();
    ctx.addPath(tri); ctx.setFillColor(col("#ffffff", 0.95)); ctx.fillPath();
  }

  // middle
  const mx = 122, dvx = 226, midW = dvx - 12 - mx;
  text(ctx, trk(info.kick.replace("CONTINUE · MOVIE", "NOW WATCHING").replace("CONTINUE WATCHING", "NOW WATCHING")), mx, 38, 140, Font.boldSystemFont(8.5), col("#ffffff", 0.55));
  const lay = layoutTitle(c.title, midW);
  let yy = lay.lines.length === 2 ? 50 : 53;
  for (const ln of lay.lines) { text(ctx, ln, mx, yy, midW + 30, Font.boldSystemFont(lay.fs), col("#ffffff")); yy += lay.fs + 1; }
  let sub;
  if (c.type === "movie") sub = info.left ? `${hm(info.left)} LEFT` : "MOVIE";
  else if (info.notOut) sub = `${info.ep} · IN ${info.d}D`;
  else sub = (info.ep || "—") + (info.left ? ` · ${hm(info.left).toUpperCase()} LEFT` : info.upNext ? " · NEXT" : "");
  text(ctx, trk(fit(sub, 8.5, midW, 0.78)), mx, yy + 6, midW + 30, Font.boldSystemFont(8.5), col("#ffffff", 0.75));
  let by = Math.min(yy + 24, 136);
  rrect(ctx, mx, by, midW, 6, 3, col("#ffffff", 0.14));
  if (ringPct > 0) rrect(ctx, mx, by, Math.max(6, midW * ringPct), 6, 3, col(ACCENT));

  // divider + Up Next
  rrect(ctx, dvx - 0.8, 40, 1.6, 100, 0.8, col("#ffffff", 0.1));
  const rx = 236;
  text(ctx, trk("UP NEXT"), rx, 28, 100, Font.boldSystemFont(8.5), col("#ffffff", 0.55));
  await loadRowImages(c.rows);
  if (c.rows && c.rows.length) rowsBlock(ctx, c.rows, rx, 44, CW - rx - 16, 38, 20, 29);

  // footer
  const nowD = new Date(), hh = nowD.getHours() % 12 || 12, mm = String(nowD.getMinutes()).padStart(2, "0");
  strokeCircle(ctx, 24, 154, 3.5, col("#ffffff", 0.3), 1.2);
  text(ctx, trk(`NUVIO  ·  ${hh}:${mm} ${nowD.getHours() >= 12 ? "PM" : "AM"}`), 32, 149, 200, Font.boldSystemFont(7), col("#ffffff", 0.35));
  return ctx.getImage();
}

// ---------- extra layouts ----------
const COND = (fs) => new Font("Futura-CondensedExtraBold", fs);
function poly(ctx, pts, color) { const p = new Path(); p.move(new Point(pts[0][0], pts[0][1])); for (const q of pts.slice(1)) p.addLine(new Point(q[0], q[1])); p.closeSubpath(); ctx.addPath(p); ctx.setFillColor(color); ctx.fillPath(); }
async function drawLogo(ctx, c, x, y, maxW, maxH, fallbackFs) {
  const logo = await loadImage(c.logo);
  if (logo) { const r = logo.size.width / logo.size.height; let lh = maxH, lw = lh * r; if (lw > maxW) { lw = maxW; lh = lw / r; } ctx.drawImageInRect(logo, new Rect(x, y + (maxH - lh) / 2, lw, lh)); return; }
  const t = (c.title || "Untitled").toUpperCase(); const fs = estW(t, fallbackFs, 0.42) > maxW ? Math.round(fallbackFs * 0.75) : fallbackFs;
  text(ctx, fit(t, fs, maxW, 0.42), x, y + (maxH - fs) / 2 - 2, maxW + 30, COND(fs), col("#ffffff"));
}
function subLine(c, info) {
  if (c.type === "series") return info.ep + (c.epName ? `  ${c.epName}` : "");
  return [c.year, c.runtime ? hm(c.runtime) : null, ratingText(c)].filter(Boolean).join("  ·  ");   // callers fit it
}
const pctText = (c, info) => (info.watched ? "DONE" : info.upNext ? (info.notOut ? `IN ${info.d}D` : `E${c.showEpisode}`) : `${Math.round(info.pct * 100)}%`);
const barPct = (c, info) => (info.watched ? 1 : info.upNext ? (c.seasonEpisodes ? Math.min(1, (c.seen || []).length / c.seasonEpisodes) : 0) : info.pct);
const leftText = (c, info) => (info.watched ? `Watched ${ago(c.when)}` : info.upNext ? (info.notOut ? `E${c.showEpisode} airs soon` : `${(c.seen || []).length}${c.seasonEpisodes ? "/" + c.seasonEpisodes : ""} watched`) : info.left ? `${hm(info.left)} left` : "");

// Ticket-style barcode progress: bars of varying height, red up to the % watched.
function barcode(ctx, x, yBottom, w, pct, n = 40) {
  const step = w / n;
  for (let i = 0; i < n; i++) {
    const h = [13, 9, 13, 6, 13, 10][i % 6];
    rrect(ctx, x + i * step, yBottom - h, Math.max(1.6, step * 0.42), h, 0.6, i / n < pct ? col(ACCENT) : col("#ffffff", 0.2));
  }
}

// SLASH
async function drawSlash(c) {
  const ctx = new DrawContext(); ctx.size = new Size(W, H); ctx.opaque = true; ctx.respectScreenScale = true;
  ctx.setFillColor(col(BG)); ctx.fillRect(new Rect(0, 0, W, H));
  const info = heroInfo(c);
  const bd = await loadImage(c.backdrop);
  if (bd) {
    ctx.drawImageInRect(cropTo(bd, 236, H, 0.3), new Rect(0, 0, 236, H));
    for (let x = 0; x < 236; x++) { const t = x / 236; ctx.setFillColor(col(BG, 0.88 - 0.6 * t)); ctx.fillRect(new Rect(x, 0, 1, H)); }
    vfadeRect(ctx, 0, 236, 70, H, 0, 0.75);
  }
  const TX = 212, BX = 170;                     // diagonal: x at top / bottom
  const edge = (y) => TX + (BX - TX) * (y / H);
  poly(ctx, [[TX, 0], [W, 0], [W, H], [BX, H]], col("#0e0a0b"));
  poly(ctx, [[TX - 4, 0], [TX + 1, 0], [BX + 1, H], [BX - 4, H]], col(ACCENT));
  poly(ctx, [[TX + 7, 0], [TX + 8.5, 0], [BX + 8.5, H], [BX + 7, H]], col("#ffffff", 0.12));

  const X = 14;
  text(ctx, info.kick, X, 14, 170, Font.boldSystemFont(8.5), col(ACCENT));
  await drawLogo(ctx, c, X, 30, 150, 38, 28);
  let sl = subLine(c, info); if (c.type === "movie") { const parts = sl.split("  ·  "); while (parts.length > 1 && estW(parts.join("  ·  "), 10, 0.55) > 150) parts.splice(1, 1); sl = parts.join("  ·  "); }
  text(ctx, fit(sl, 10, 150, 0.55), X, 74, 190, Font.semiboldSystemFont(10), col("#ffffff", 0.85));
  if (info.watched) {
    // finished: a big brush-style tick instead of a word (never collides with "Watched 3m ago")
    const k = new Path(); k.move(new Point(X + 2, 106)); k.addLine(new Point(X + 12, 118)); k.addLine(new Point(X + 32, 94));
    ctx.addPath(k); ctx.setStrokeColor(col("#ffffff")); ctx.setLineWidth(6.5); ctx.strokePath();
  } else text(ctx, pctText(c, info), X, 90, 120, COND(34), col("#ffffff"));
  text(ctx, leftText(c, info), X + 142 - 120, 112, 120, Font.mediumSystemFont(9), col("#ffffff", 0.65), "right");
  barcode(ctx, X, H - 12, 142, barPct(c, info));
  if (!(c.rows && c.rows.length)) { text(ctx, "Nothing else", edge(40) + 16, 36, 110, Font.mediumSystemFont(10), col("#ffffff", 0.35)); text(ctx, "in progress", edge(54) + 16, 50, 110, Font.mediumSystemFont(10), col("#ffffff", 0.35)); }

  text(ctx, "RECENT", edge(14) + 16, 14, 110, Font.boldSystemFont(8.5), col("#ffffff", 0.45));
  await loadRowImages(c.rows);
  (c.rows || []).slice(0, 3).forEach((r, i) => {
    const y = 32 + i * 41, x = edge(y + 16) + 16, w = W - x - 12;
    if (r._img) ctx.drawImageInRect(cropTo(r._img, 23, 34, 0.2), new Rect(x, y, 23, 34)); else rrect(ctx, x, y, 23, 34, 2, col("#ffffff", 0.08));
    const tx = x + 30, tw = w - 30;
    text(ctx, fit(r.title, 10.5, tw, 0.58), tx, y, tw + 30, Font.boldSystemFont(10.5), col("#ffffff"));
    text(ctx, fit(r.line, 8, tw + 4, 0.5), tx, y + 14, tw + 30, Font.mediumSystemFont(8), col("#ffffff", 0.55));
    rrect(ctx, tx, y + 30, tw, 2.5, 1.25, col("#ffffff", 0.14));
    if (r.pct > 0) rrect(ctx, tx, y + 30, Math.max(3, tw * r.pct), 2.5, 1.25, r.pct >= 1 ? col("#ffffff", 0.7) : col(ACCENT));
  });
  return ctx.getImage();
}

// TICKET
async function drawTicket(c) {
  const ctx = new DrawContext(); ctx.size = new Size(W, H); ctx.opaque = true; ctx.respectScreenScale = true;
  const DARK = "#050304"; ctx.setFillColor(col(DARK)); ctx.fillRect(new Rect(0, 0, W, H));
  const info = heroInfo(c), SX = 228;           // stub starts here
  const bd = await loadImage(c.backdrop);
  ctx.setFillColor(col("#140d0f")); ctx.fillRect(new Rect(0, 0, SX, H));
  if (bd) {
    ctx.drawImageInRect(cropTo(bd, SX, H, 0.3), new Rect(0, 0, SX, H));
    for (let x = 0; x < SX; x++) { const t = x / SX; ctx.setFillColor(col("#140d0f", 0.9 - 0.5 * t)); ctx.fillRect(new Rect(x, 0, 1, H)); }
    vfadeRect(ctx, 0, SX, 80, H, 0, 0.7);
  }
  // stub
  ctx.setFillColor(col("#1b1214")); ctx.fillRect(new Rect(SX, 0, W - SX, H));
  // notches + perforation
  for (const ny of [0, H]) { const p = new Path(); p.addEllipse(new Rect(SX - 9, ny - 9, 18, 18)); ctx.addPath(p); ctx.setFillColor(col(DARK)); ctx.fillPath(); }
  for (let y = 14; y < H - 12; y += 7) rrect(ctx, SX - 1, y, 2, 3.5, 1, col("#ffffff", 0.22));

  const X = 14;
  text(ctx, "NUVIO  ·  " + info.kick, X, 14, 200, Font.boldSystemFont(8.5), col("#ffffff", 0.7));
  await drawLogo(ctx, c, X, 32, 170, 40, 30);
  text(ctx, fit(subLine(c, info), 10, 196, 0.55), X, 80, 210, Font.semiboldSystemFont(10), col("#ffffff", 0.88));
  // barcode-ish progress: thin bars, filled up to %
  const BX0 = X, BW = 196, n = 49, done = info.upNext ? 1 : info.pct;
  for (let i = 0; i < n; i++) {
    const h = [14, 10, 14, 7, 14, 11][i % 6], x = BX0 + i * (BW / n);
    rrect(ctx, x, H - 16 - h, 2, h, 0.6, i / n < done ? col(ACCENT) : col("#ffffff", 0.2));
  }
  text(ctx, leftText(c, info), X, H - 44, 200, Font.mediumSystemFont(9), col("#ffffff", 0.6));

  // stub content
  const RX = SX + 12, RW = W - RX - 10;
  text(ctx, "ADMIT ONE", RX, 14, RW + 20, Font.boldSystemFont(8), col(ACCENT));
  text(ctx, pctText(c, info), RX - 1, 26, RW + 20, COND(30), col("#ffffff"));
  text(ctx, info.upNext ? info.ep.replace(" · ", "") : c.type === "movie" ? "MOVIE" : info.ep.replace(" · ", " "), RX, 64, RW + 20, Font.boldSystemFont(8.5), col("#ffffff", 0.55));
  await loadRowImages(c.rows);
  const rows = (c.rows || []).slice(0, 3), pw = 24, gap = (RW - pw * 3) / 2;
  rows.forEach((r, i) => {
    const x = RX + i * (pw + gap), y = 92;
    if (r._img) ctx.drawImageInRect(cropTo(r._img, pw, 36, 0.2), new Rect(x, y, pw, 36)); else rrect(ctx, x, y, pw, 36, 2, col("#ffffff", 0.08));
    rrect(ctx, x, y + 40, pw, 2.5, 1.25, col("#ffffff", 0.15));
    if (r.pct > 0) rrect(ctx, x, y + 40, Math.max(2.5, pw * r.pct), 2.5, 1.25, r.pct >= 1 ? col("#ffffff", 0.7) : col(ACCENT));
  });
  if (rows.length) text(ctx, "UP NEXT", RX, 80, RW + 20, Font.boldSystemFont(7), col("#ffffff", 0.4));
  return ctx.getImage();
}

// SHELF
async function drawShelf(c) {
  const ctx = new DrawContext(); ctx.size = new Size(W, H); ctx.opaque = true; ctx.respectScreenScale = true;
  ctx.setFillColor(col(BG)); ctx.fillRect(new Rect(0, 0, W, H));
  const info = heroInfo(c);
  const bd = await loadImage(c.backdrop);
  if (bd) {
    ctx.drawImageInRect(cropTo(bd, W, H, 0.25), new Rect(0, 0, W, H));
    ctx.setFillColor(col(BG, 0.62)); ctx.fillRect(new Rect(0, 0, W, H));
    for (let x = 0; x < W; x++) { const t = x / W; ctx.setFillColor(col(BG, 0.55 * (1 - t))); ctx.fillRect(new Rect(x, 0, 1, H)); }
    vfadeRect(ctx, 0, W, 50, H, 0, 0.92);
  }
  const X = 14;
  text(ctx, info.kick, X, 12, 200, Font.boldSystemFont(8.5), col("#ffffff", 0.75));
  await drawLogo(ctx, c, X, 25, 150, 30, 24);
  text(ctx, pctText(c, info), W - 14 - 110, 6, 110, COND(36), col("#ffffff"), "right");
  text(ctx, leftText(c, info), W - 14 - 150, 48, 150, Font.mediumSystemFont(8.5), col("#ffffff", 0.65), "right");

  // shelf: current item as a wide still + 3 posters
  const Y = 72, PH = 58;
  const cw = 104, still = await loadImage(c.backdrop);
  if (still) ctx.drawImageInRect(cropTo(still, cw, PH, 0.3), new Rect(X, Y, cw, PH));
  ctx.setStrokeColor(col(ACCENT)); ctx.setLineWidth(1.5); ctx.strokeRect(new Rect(X, Y, cw, PH));
  ctx.setFillColor(col("#000000", 0.35)); ctx.fillRect(new Rect(X, Y + PH - 16, cw, 16));
  text(ctx, c.type === "movie" ? "MOVIE" : info.ep.replace(" · ", " "), X + 6, Y + PH - 14, cw, Font.boldSystemFont(8.5), col("#ffffff"));
  rrect(ctx, X, Y + PH + 5, cw, 3, 1.5, col("#ffffff", 0.18));
  const cp = info.upNext ? 1 : info.pct; if (cp > 0) rrect(ctx, X, Y + PH + 5, Math.max(3, cw * cp), 3, 1.5, col(ACCENT));

  await loadRowImages(c.rows);
  const rows = (c.rows || []).slice(0, 3), pw = 39, gap = 10;
  rows.forEach((r, i) => {
    const x = X + cw + 14 + i * (pw + gap);
    if (r._img) ctx.drawImageInRect(cropTo(r._img, pw, PH, 0.2), new Rect(x, Y, pw, PH)); else rrect(ctx, x, Y, pw, PH, 2, col("#ffffff", 0.08));
    rrect(ctx, x, Y + PH + 5, pw, 3, 1.5, col("#ffffff", 0.18));
    if (r.pct > 0) rrect(ctx, x, Y + PH + 5, Math.max(3, pw * r.pct), 3, 1.5, r.pct >= 1 ? col("#ffffff", 0.7) : col(ACCENT));
    const lab = r.type === "movie" ? r.line.replace(" left", "").replace(/(\d+)h (\d+)m/, "$1h$2m") : r.line.split(" · ")[0];
    text(ctx, fit(lab, 7.5, pw + 6, 0.56), x, Y + PH + 11, pw + 30, Font.semiboldSystemFont(7.5), col("#ffffff", 0.55));
  });
  return ctx.getImage();
}

// =====================================================================
// EXTRA LARGE (Mac desktop) — 730 × 358
// =====================================================================
const XW = 730, XH = 358;
function xlCtx(bg) { const ctx = new DrawContext(); ctx.size = new Size(XW, XH); ctx.opaque = true; ctx.respectScreenScale = !LOWRES; ctx.setFillColor(col(bg)); ctx.fillRect(new Rect(0, 0, XW, XH)); return ctx; }
// Gradients are drawn as thin strips; on the Mac XL every native call counts, so use 3pt strips there.
const GSTEP = () => (FAMILY === "extraLarge" ? 3 : 1);
function hgrad(ctx, x0, x1, y0, y1, hex, fromA, toA) { const st = GSTEP(); x0 = Math.round(x0); for (let x = x0; x < x1; x += st) { const t = (x - x0) / (x1 - x0); ctx.setFillColor(col(hex, fromA + (toA - fromA) * t)); ctx.fillRect(new Rect(x, y0, st, y1 - y0)); } }
function vgrad(ctx, x0, x1, y0, y1, hex, fromA, toA) { const st = GSTEP(); for (let y = y0; y < y1; y += st) { const t = (y - y0) / (y1 - y0); ctx.setFillColor(col(hex, fromA + (toA - fromA) * t)); ctx.fillRect(new Rect(x0, y, x1 - x0, st)); } }
function clock() { const d = new Date(), D = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][d.getDay()], M = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][d.getMonth()]; return `${D} ${d.getDate()} ${M} · ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; }
function tc(ms) { const t = Math.max(0, Math.round(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s2 = t % 60; return `${h}:${String(m).padStart(2, "0")}:${String(s2).padStart(2, "0")}`; }
// Only fetch what the chosen layout draws: Shatter/Reel use one image per panel (sharp backdrop,
// poster as backup); Radar needs the round posters. Fewer, lighter fetches = refreshes that finish.
async function xlImages(c) {
  stage("loading pictures");
  await Promise.all([
    (async () => {
      if (XL_LAYOUT === "strip" && FAMILY !== "large") { c._poster = await loadImage(c.poster); return; }
      if (["deck", "slashxl"].includes(XL_LAYOUT) && FAMILY !== "large") { [c._bd, c._poster] = await Promise.all([loadImage(c.backdrop), loadImage(c.poster)]); return; }
      c._bd = await loadImage(c.backdrop);
      if (!c._bd || XL_LAYOUT === "radar" || XL_LAYOUT === "focus") c._poster = await loadImage(c.poster);
    })(),
    ...(c.rows || []).map(async (r) => {
      const NEED = { cinema: "lb", player: "l", sun: "l", deck: "lp", slashxl: "lp", horizon: "lb", beskar: "lp" }[XL_LAYOUT];
      if (NEED && FAMILY !== "large") { [r._logo, r._bd, r._img] = await Promise.all([NEED.includes("l") ? loadImage(r.logo) : null, NEED.includes("b") ? loadImage(r.backdrop) : null, NEED.includes("p") ? loadImage(r.poster) : null]); return; }
      if (["premiere", "departures", "tickets", "eki", "cassette", "enso", "cover", "kanji", "hud"].includes(XL_LAYOUT) && FAMILY !== "large") {
        [r._logo, r._bd] = await Promise.all([loadImage(r.logo), ["departures", "eki", "cassette", "enso", "cover", "kanji", "hud"].includes(XL_LAYOUT) ? null : loadImage(r.backdrop)]); return;
      }
      if ((XL_LAYOUT === "radar" || CLEAR_XL.includes(XL_LAYOUT)) && FAMILY !== "large") { r._img = await loadImage(r.poster); return; }
      r._bd = await loadImage(r.backdrop);
      if (!r._bd) r._img = await loadImage(r.poster);
    }),
  ]);
  stage("pictures loaded");
}

// ---------------- REEL: a strip of 35mm film running across the desk ----------------
async function drawReel(c) {
  const ctx = xlCtx("#060405"), info = heroInfo(c); await xlImages(c);
  const S0 = 40, S1 = 318;                                     // film strip
  ctx.setFillColor(col("#171011")); ctx.fillRect(new Rect(0, S0, XW, S1 - S0));
  for (let x = 8; x < XW; x += 22) for (const y of [48, 299]) rrect(ctx, x, y, 12, 9, 2.5, col("#060405"));
  const AMB = "#ff9a4d";
  for (const [x, t] of [[28, "NUVIO 5219"], [210, "▸ 14A"], [470, "NUVIO 5219"], [640, "▸ 15"]]) text(ctx, t, x, 62, 120, Font.boldSystemFont(7), col(AMB, 0.65));
  for (const [x, t] of [[120, "KODAK·NUVIO"], [380, "▸ 14"], [560, "KODAK·NUVIO"]]) text(ctx, t, x, 288, 120, Font.boldSystemFont(7), col(AMB, 0.65));

  // header
  rrect(ctx, 24, 18, 7, 7, 3.5, col(ACCENT));
  text(ctx, "NUVIO  ·  NOW SHOWING", 37, 14, 300, Font.boldSystemFont(10), col("#ffffff", 0.8));
  text(ctx, clock(), XW - 24 - 220, 14, 220, Font.boldSystemFont(10), col("#ffffff", 0.45), "right");

  // hero frame
  const FY = 76, FH = 206, HX = 24, HW = 404;
  if (c._bd) ctx.drawImageInRect(cropTo(c._bd, HW, FH, 0.3), new Rect(HX, FY, HW, FH)); else rrect(ctx, HX, FY, HW, FH, 2, col("#2a1f21"));
  hgrad(ctx, HX, HX + HW, FY, FY + FH, "#000000", 0.75, 0.05);
  vgrad(ctx, HX, HX + HW, FY + 90, FY + FH, "#000000", 0, 0.7);
  text(ctx, info.kick, HX + 16, FY + 14, 300, Font.boldSystemFont(9), col(ACCENT));
  await drawLogo(ctx, c, HX + 16, FY + 34, 250, 64, 46);
  text(ctx, fit(subLine(c, info), 12, 260, 0.55), HX + 16, FY + 108, 300, Font.semiboldSystemFont(12), col("#ffffff", 0.9));
  text(ctx, pctText(c, info), HX + HW - 16 - 160, FY + FH - 66, 160, COND(58), col("#ffffff"), "right");
  text(ctx, leftText(c, info), HX + 16, FY + FH - 24, 250, Font.mediumSystemFont(11), col("#ffffff", 0.7));

  // other frames
  const rows = (c.rows || []).slice(0, 3), OX = HX + HW + 12, OW = (XW - 24 - OX - 2 * 10) / 3;
  rows.forEach((r, i) => {
    const x = OX + i * (OW + 10);
    const img = r._img || r._bd;
    if (img) ctx.drawImageInRect(cropTo(img, OW, FH, 0.25), new Rect(x, FY, OW, FH)); else rrect(ctx, x, FY, OW, FH, 2, col("#2a1f21"));
    vgrad(ctx, x, x + OW, FY + FH - 60, FY + FH, "#000000", 0, 0.75);
    ctx.setFillColor(col("#000000", 0.25)); ctx.fillRect(new Rect(x, FY, OW, FH));
    rrect(ctx, x, FY + FH - 4, OW, 4, 0, col("#ffffff", 0.18));
    if (r.pct > 0) rrect(ctx, x, FY + FH - 4, Math.max(4, OW * r.pct), 4, 0, r.pct >= 1 ? col("#ffffff", 0.8) : col(ACCENT));
    text(ctx, fit(r.title, 11, OW - 4, 0.58), x, S1 + 8, OW + 30, Font.boldSystemFont(11), col("#ffffff", 0.9));
    text(ctx, fit(r.line, 9, OW, 0.52), x, S1 + 23, OW + 30, Font.mediumSystemFont(9), col("#ffffff", 0.5));
  });

  // playhead through the whole strip
  const p = barPct(c, info), PX = HX + Math.max(2, HW * p);
  rrect(ctx, PX - 1, S0 - 6, 2, S1 - S0 + 12, 1, col(ACCENT));
  poly(ctx, [[PX - 7, S0 - 12], [PX + 7, S0 - 12], [PX, S0 - 3]], col(ACCENT));
  const label = info.upNext ? `S${c.showSeason} · ${(c.seen || []).length}${c.seasonEpisodes ? "/" + c.seasonEpisodes : ""}` : c.duration ? `${tc(c.position)} / ${tc(c.duration)}` : "";
  if (label) { const lw = estW(label, 10, 0.6) + 18; const lx = Math.min(Math.max(HX, PX - lw / 2), HX + HW - lw); rrect(ctx, lx, S1 + 8, lw, 20, 10, col(ACCENT)); text(ctx, label, lx, S1 + 11, lw, Font.heavySystemFont(10), col("#ffffff"), "center"); }
  return ctx.getImage();
}

// ---------------- SHATTER: manga panels split by slanted gutters ----------------
// Progress is a fill level: the watched part of each panel is lit, the rest is dark,
// and a red line with a small tag marks where you are. No giant numbers.
async function drawShatter(c) {
  const ctx = xlCtx("#050304"), info = heroInfo(c); await xlImages(c);
  const rows = (c.rows || []).slice(0, 3);
  const HP = rows.length >= 3 ? 322 : 352;
  const B = [0, HP]; for (let i = 0; i < rows.length; i++) B.push(HP + (i + 1) * ((XW - HP) / rows.length)); B[B.length - 1] = XW;
  const SL = 18;
  const imgs = [c._bd || c._poster].concat(rows.map((r) => r._bd || r._img));
  const pcts = [barPct(c, info)].concat(rows.map((r) => r.pct || 0));
  const levels = [];
  for (let i = 0; i < B.length - 1; i++) {
    const x0 = B[i], x1 = B[i + 1], img = imgs[i], p = Math.max(0, Math.min(1, pcts[i]));
    if (img) ctx.drawImageInRect(cropTo(img, x1 - x0, XH, 0.3), new Rect(x0, 0, x1 - x0, XH)); else { ctx.setFillColor(col("#21181a")); ctx.fillRect(new Rect(x0, 0, x1 - x0, XH)); }
    // fill level: dark above the line, lit below it
    const ly = i === 0 ? 0 : Math.round(XH * (1 - p)); levels.push(ly);   // main panel uses the barcode instead
    if (i > 0) { ctx.setFillColor(col("#07030a", 0.72)); ctx.fillRect(new Rect(x0, 0, x1 - x0, ly)); }
    if (i === 0) { hgrad(ctx, x0, x1, 0, XH, "#000000", 0.75, 0); vgrad(ctx, x0, x1, 230, XH, "#000000", 0, 0.55); }
    else { vgrad(ctx, x0, x1, 0, 120, "#000000", 0.55, 0); vgrad(ctx, x0, x1, 210, XH, "#000000", 0, 0.8); }
  }
  // screentone dots, top-right of the hero panel
  for (let y = 10; y < 130; y += 9) for (let x = 230; x < 340; x += 9) { const k = ((x - 230) / 110) * (1 - (y - 10) / 120); if (k <= 0.05) continue; const r = 2.4 * k; const e = new Path(); e.addEllipse(new Rect(x - r, y - r, r * 2, r * 2)); ctx.addPath(e); ctx.setFillColor(col("#ffffff", 0.2)); ctx.fillPath(); }
  // level lines + tags (drawn before gutters so their ends tuck under the slant)
  for (let i = 1; i < B.length - 1; i++) {
    const p = pcts[i]; if (p <= 0.005 || p >= 0.995) continue;
    const ly = levels[i], x0 = B[i], x1 = B[i + 1];
    rrect(ctx, x0, ly - 1, x1 - x0, 2, 0, col(ACCENT));
    vgrad(ctx, x0, x1, ly, Math.min(XH, ly + 14), ACCENT, 0.28, 0);
    const tag = `${Math.round(p * 100)}%`, tw = estW(tag, 9, 0.62) + 12;
    const ty = ly < 30 ? ly + 6 : Math.min(ly - 22, 258), gwT = SL / 2 + 6, offT = SL / 2 - (SL * (ty + 16)) / XH;
    const rEdge = i === B.length - 2 ? XW - 12 : x1 + offT - gwT - 10;
    const tx = rEdge - tw;
    rrect(ctx, tx, ty, tw, 16, 8, col(ACCENT)); text(ctx, tag, tx, ty + 2, tw, Font.heavySystemFont(9), col("#ffffff"), "center");
  }
  // gutters
  for (let i = 1; i < B.length - 1; i++) {
    const m = B[i], gw = SL / 2 + 6;
    poly(ctx, [[m + SL / 2 - gw, 0], [m + SL / 2 + gw, 0], [m - SL / 2 + gw, XH], [m - SL / 2 - gw, XH]], col("#050304"));
    poly(ctx, [[m + SL / 2 - 1.5, 0], [m + SL / 2 + 1.5, 0], [m - SL / 2 + 1.5, XH], [m - SL / 2 - 1.5, XH]], col(i === 1 ? ACCENT : "#ffffff", i === 1 ? 1 : 0.25));
  }
  // hero panel text
  rrect(ctx, 24, 25, 7, 7, 3.5, col(ACCENT));
  text(ctx, info.kick, 37, 21, 260, Font.boldSystemFont(10), col("#ffffff", 0.85));
  await drawLogo(ctx, c, 24, 50, Math.min(260, HP - 60), 80, 54);
  text(ctx, fit(subLine(c, info), 12.5, 290, 0.55), 24, 142, 310, Font.semiboldSystemFont(12.5), col("#ffffff", 0.92));
  if (c.type === "series" && info.upNext) {
    const n = c.seasonEpisodes && c.seasonEpisodes <= 30 ? c.seasonEpisodes : null;
    text(ctx, info.notOut ? `E${c.showEpisode} in ${info.d} day${info.d === 1 ? "" : "s"}` : `Next: E${c.showEpisode}`, 24, 276, 300, Font.heavySystemFont(15), col("#ffffff"));
    if (n) { const seen = new Set(c.seen || []), gap = 3, tw = (290 - gap * (n - 1)) / n; for (let i = 1; i <= n; i++) rrect(ctx, 24 + (i - 1) * (tw + gap), 306 - (i === c.showEpisode ? 3 : 0), tw, i === c.showEpisode ? 10 : 5, 1.5, i === c.showEpisode ? col(ACCENT) : seen.has(i) ? col("#ffffff", 0.9) : col("#ffffff", 0.2)); }
  } else {
    text(ctx, leftText(c, info) || " ", 24, 282, 300, Font.heavySystemFont(15), col("#ffffff"));
    barcode(ctx, 24, 324, HP - 62, barPct(c, info), 50);
  }
  // other panels: number tag, title + line at the bottom.
  // The gutters slant (right at the top, left at the bottom), so the free space depends on height.
  const gw = SL / 2 + 6, off = (y) => SL / 2 - (SL * y) / XH;
  const span = (pi, y) => {
    const L = pi === 0 ? 0 : B[pi] + off(y) + gw, R = pi === B.length - 2 ? XW : B[pi + 1] + off(y) - gw;
    return [L, R];
  };
  rows.forEach((r, i) => {
    const [L1, R1] = span(i + 1, 310), [L0] = span(i + 1, 286);
    const x0 = Math.max(L0, L1) + 9, w = R1 - x0 - 8;
    text(ctx, String(i + 2).padStart(2, "0"), x0, 22, 40, Font.boldSystemFont(10), col(ACCENT));
    text(ctx, fit(r.title.toUpperCase(), 11.5, w, 0.64), x0, 286, w + 40, Font.heavySystemFont(11.5), col("#ffffff"));
    text(ctx, fit(r.line, 9, w, 0.5), x0, 303, w + 40, Font.mediumSystemFont(9), col("#ffffff", 0.65));
  });
  text(ctx, `${clock()} · v${VERSION}`, XW - 24 - 220, XH - 24, 220, Font.boldSystemFont(8.5), col("#ffffff", 0.4), "right");
  return ctx.getImage();
}

// ---------------- RADAR: your shows as blips (distance = how recent, angle = how far in) ----------------
async function drawRadar(c) {
  const PANEL = "#0b0708";
  const ctx = xlCtx(PANEL), info = heroInfo(c); await xlImages(c);
  // hero, left
  const HW = 400;
  if (c._bd) ctx.drawImageInRect(cropTo(c._bd, HW, XH, 0.3), new Rect(0, 0, HW, XH));
  hgrad(ctx, 0, HW, 0, XH, PANEL, 0.82, 0.25); hgrad(ctx, HW - 120, HW, 0, XH, PANEL, 0, 1); vgrad(ctx, 0, HW, 180, XH, PANEL, 0, 0.85);
  rrect(ctx, 26, 27, 7, 7, 3.5, col(ACCENT));
  text(ctx, "NUVIO RADAR  ·  " + info.kick, 39, 23, 340, Font.boldSystemFont(10), col("#ffffff", 0.85));
  await drawLogo(ctx, c, 26, 52, 260, 72, 50);
  text(ctx, fit(subLine(c, info), 12.5, 300, 0.55), 26, 134, 330, Font.semiboldSystemFont(12.5), col("#ffffff", 0.9));
  const ov = c.overview || "";
  text(ctx, pctText(c, info), 22, 200, 260, COND(84), col("#ffffff"));
  text(ctx, leftText(c, info), 26, 296, 300, Font.mediumSystemFont(11), col("#ffffff", 0.7));
  barcode(ctx, 26, 330, 300, barPct(c, info), 60);

  // radar, right
  const CX = 565, CY = 179, R = 152;
  const now = Date.now(), WEEK = 7 * 86400e3;
  const items = [{ hero: true, title: c.title, pct: barPct(c, info), when: c.when, _img: c._poster || c._bd }].concat((c.rows || []).slice(0, 6));
  // sweep wedge, trailing the hero's angle
  const ha = -90 + 360 * items[0].pct;
  for (let k = 0; k < 40; k++) {
    const a0 = (ha - 50 + k * 1.25) * Math.PI / 180, a1 = (ha - 50 + (k + 1) * 1.25 + 0.4) * Math.PI / 180;
    poly(ctx, [[CX, CY], [CX + R * Math.cos(a0), CY + R * Math.sin(a0)], [CX + R * Math.cos(a1), CY + R * Math.sin(a1)]], col(ACCENT, 0.008 + 0.0075 * k));
  }
  for (const rr of [R / 3, (2 * R) / 3, R]) strokeCircle(ctx, CX, CY, rr, col(ACCENT, rr === R ? 0.55 : 0.25), rr === R ? 1.5 : 1);
  rrect(ctx, CX - R, CY - 0.5, R * 2, 1, 0, col("#ffffff", 0.08)); rrect(ctx, CX - 0.5, CY - R, 1, R * 2, 0, col("#ffffff", 0.08));
  for (let a = 0; a < 360; a += 10) { const t = a * Math.PI / 180, r0 = R + 3, r1 = R + (a % 90 === 0 ? 11 : 6); const p = new Path(); p.move(new Point(CX + r0 * Math.cos(t), CY + r0 * Math.sin(t))); p.addLine(new Point(CX + r1 * Math.cos(t), CY + r1 * Math.sin(t))); ctx.addPath(p); ctx.setStrokeColor(col("#ffffff", 0.3)); ctx.setLineWidth(1); ctx.strokePath(); }
  // sweep edge
  { const t = ha * Math.PI / 180; const p = new Path(); p.move(new Point(CX, CY)); p.addLine(new Point(CX + R * Math.cos(t), CY + R * Math.sin(t))); ctx.addPath(p); ctx.setStrokeColor(col(ACCENT, 0.9)); ctx.setLineWidth(1.5); ctx.strokePath(); }
  for (const [rr, t] of [[R / 3, "TODAY"], [(2 * R) / 3, "3 DAYS"], [R, "1 WEEK"]]) { const a = 135 * Math.PI / 180; text(ctx, t, CX + rr * Math.cos(a) - 64, CY + rr * Math.sin(a) - 4, 60, Font.boldSystemFont(7), col("#ffffff", 0.35), "right"); }
  text(ctx, "START", CX - 30, CY - R - 26, 60, Font.boldSystemFont(7), col(ACCENT, 0.85), "center");
  // blips: place, then nudge clockwise until nothing overlaps; labels flip side or hide if crowded
  const placed = [], labels = [];
  const hit = (a, b2) => a.x < b2.x + b2.w && b2.x < a.x + a.w && a.y < b2.y + b2.h && b2.y < a.y + a.h;
  items.forEach((it) => {
    const age = Math.min(1, Math.max(0, (now - (it.when || now)) / WEEK));
    const rad = (it.hero ? 0.22 : 0.34) * R + age * (0.6 * R), br = it.hero ? 21 : 14;
    let ang = -90 + 360 * Math.min(0.97, it.pct || 0), bx, by;
    for (let k = 0; k < 24; k++) {
      const t = ang * Math.PI / 180; bx = CX + rad * Math.cos(t); by = CY + rad * Math.sin(t);
      if (!placed.some((q) => Math.hypot(q.x - bx, q.y - by) < q.r + br + 10)) break;
      ang += 360 / 24 * (k % 2 ? 1 : 1.3);
    }
    placed.push({ x: bx, y: by, r: br, it });
  });
  for (const q of placed) labels.push({ x: q.x - q.r - 2, y: q.y - q.r - 2, w: (q.r + 2) * 2, h: (q.r + 2) * 2 });
  placed.forEach((q) => {
    const it = q.it, bx = q.x, by = q.y, br = q.r;
    if (it._img) { ctx.drawImageInRect(cropTo(it._img, br * 2, br * 2, 0.2), new Rect(bx - br, by - br, br * 2, br * 2)); strokeCircle(ctx, bx, by, br + 5, col(PANEL), 10); }
    else { const e = new Path(); e.addEllipse(new Rect(bx - br, by - br, br * 2, br * 2)); ctx.addPath(e); ctx.setFillColor(col("#2a1f21")); ctx.fillPath(); }
    strokeCircle(ctx, bx, by, br + 1, it.hero ? col(ACCENT) : col("#ffffff", 0.5), it.hero ? 2.5 : 1.2);
    if (it.hero) strokeCircle(ctx, bx, by, br + 7, col(ACCENT, 0.35), 1);
  });
  placed.forEach((q) => {
    const it = q.it, bx = q.x, by = q.y, br = q.r;
    const t1 = fit(it.title || "", 9.5, 104, 0.58);
    const t2 = it.hero ? (info.upNext ? "up next" : `${Math.round(it.pct * 100)}%`) : `${Math.round((it.pct || 0) * 100)}% · ${ago(it.when || now)}`;
    const lw = Math.max(estW(t1, 9.5, 0.58), estW(t2, 8, 0.55)) + 4;
    const prefRight = bx >= CX - 20;
    for (const right of [prefRight, !prefRight]) {
      const box = { x: right ? bx + br + 6 : bx - br - 6 - lw, y: by - 13, w: lw, h: 26 };
      if (box.x < 408 || box.x + box.w > XW - 6 || labels.some((l) => hit(l, box))) continue;
      labels.push(box);
      text(ctx, t1, box.x, by - 12, lw + 20, Font.boldSystemFont(9.5), col("#ffffff", it.hero ? 1 : 0.85), right ? "left" : "left");
      text(ctx, t2, box.x, by + 1, lw + 20, Font.mediumSystemFont(8), col(it.hero ? ACCENT : "#ffffff", it.hero ? 1 : 0.5), "left");
      break;
    }
  });
  { const e = new Path(); e.addEllipse(new Rect(CX - 3, CY - 3, 6, 6)); ctx.addPath(e); ctx.setFillColor(col(ACCENT)); ctx.fillPath(); }
  text(ctx, "closer = more recent  ·  clockwise = further in", XW - 18 - 190, XH - 22, 190, Font.mediumSystemFont(8), col("#ffffff", 0.35), "right");
  text(ctx, clock(), XW - 18 - 150, 14, 150, Font.boldSystemFont(9), col("#ffffff", 0.4), "right");
  return ctx.getImage();
}

// =====================================================================
// LOCK SCREEN (single-tint: everything is white at different strengths)
// =====================================================================
const lw_ = (a) => new Color("#ffffff", a);
const trackT = (t) => (t || "").split("").join(" ");
function lockCtx(w, h) { const c = new DrawContext(); c.size = new Size(w, h); c.respectScreenScale = true; c.opaque = false; return c; }
function sfW(str, fs) { let w = 0; for (const ch of str || "") { if (ch === " ") w += fs * 0.28; else if (/[ilIjtf.,!:;'|]/.test(ch)) w += fs * 0.30; else if (/[mwMW]/.test(ch)) w += fs * 0.85; else if (/[A-Z0-9]/.test(ch)) w += fs * 0.62; else w += fs * 0.54; } return w; }
async function lockLogo(c) {
  if (!c.logo) return null;
  // bri=255 pushes a coloured logo to white: dark art vanishes on the single-tint lock screen
  return await loadImage("https://wsrv.nl/?url=" + encodeURIComponent(c.logo.replace("/w500/", "/w300/")) + "&output=png&bri=255");
}
function lockFacts(c) {
  const info = heroInfo(c), n = c.seasonEpisodes && c.seasonEpisodes >= 2 && c.seasonEpisodes <= 26 ? c.seasonEpisodes : null;
  const tag = info.watched ? "WATCHED" : c.type === "movie" ? "MOVIE" : info.upNext ? `E${c.showEpisode} NEXT` : `S${c.showSeason}E${c.showEpisode}`;
  const big = info.watched ? "✓" : info.upNext ? (info.notOut ? `${info.d}D` : `E${c.showEpisode}`) : String(Math.round(info.pct * 100));
  const unit = info.upNext || info.watched ? "" : "%";
  const epsLeft = n ? Math.max(0, n - (c.seen || []).length) : null;
  const note = info.watched ? `WATCHED ${ago(c.when).toUpperCase()}` : info.upNext ? (info.notOut ? "AIRS SOON" : epsLeft != null ? `${epsLeft} EP${epsLeft === 1 ? "" : "S"} LEFT IN S${c.showSeason}` : "UP NEXT")
    : info.left ? `${hm(info.left).toUpperCase()} LEFT` : "NOW WATCHING";
  return { info, n, tag, big, unit, note };
}
function lockTitle(ctx, c, logo, x, y, tw, th) {
  if (logo) { const s = Math.min(tw / logo.size.width, th / logo.size.height); ctx.drawImageInRect(logo, new Rect(x, y + (th - logo.size.height * s) / 2, logo.size.width * s, logo.size.height * s)); return; }
  const t = c.title || "Untitled"; let fs = 15; while (fs > 10 && sfW(t, fs) > tw) fs -= 1;
  ctx.setFont(Font.boldSystemFont(fs)); ctx.setTextColor(lw_(1)); ctx.setTextAlignedLeft();
  ctx.drawTextInRect(fit(t, fs, tw, 0.56), new Rect(x, y + (th - fs) / 2 - 1, tw + 20, fs + 6));
}
function lockPill(ctx, tag, W) {
  const pw = Math.max(30, sfW(tag, 8.5) + 16);
  ctx.setStrokeColor(lw_(1)); ctx.setLineWidth(1.4);
  const pp = new Path(); pp.addRoundedRect(new Rect(W - 1 - pw, 5, pw, 14), 7, 7); ctx.addPath(pp); ctx.strokePath();
  ctx.setTextAlignedCenter(); ctx.setFont(Font.boldSystemFont(8.5)); ctx.setTextColor(lw_(1));
  ctx.drawTextInRect(trackT(tag), new Rect(W - 1 - pw - 10, 7, pw + 20, 12)); ctx.setTextAlignedLeft();
  return pw;
}
function lockBottom(ctx, f, W) {
  const fs = 21; ctx.setFont(Font.boldSystemFont(fs)); ctx.setTextColor(lw_(1)); ctx.setTextAlignedLeft();
  ctx.drawTextInRect(f.big, new Rect(1, 47, 80, 28));
  if (f.unit) { ctx.setFont(Font.boldSystemFont(10)); ctx.setTextColor(lw_(0.8)); ctx.drawTextInRect(f.unit, new Rect(1 + sfW(f.big, fs) * 1.05 + 1, 54, 20, 14)); }
  ctx.setTextAlignedRight(); ctx.setFont(Font.boldSystemFont(8)); ctx.setTextColor(lw_(0.8));
  ctx.drawTextInRect(trackT(f.note), new Rect(W - 140, 57, 139, 12)); ctx.setTextAlignedLeft();
}

// RECTANGLE A: the original "ticks" design (one tick per episode)
async function drawLockTicks(c) {
  const W = 172, H = 76, ctx = lockCtx(W, H), f = lockFacts(c), logo = await lockLogo(c);
  const pw = lockPill(ctx, f.tag, W);
  lockTitle(ctx, c, logo, 1, 3, W - 2 - pw - 8, 24);
  const by = 34, bh = 8, bw = W - 2;
  if (c.type === "series" && f.n) {
    const seen = new Set(c.seen || []), gap = 1.4, w = (bw - gap * (f.n - 1)) / f.n;
    for (let i = 1; i <= f.n; i++) {
      const cur = i === c.showEpisode && !f.info.upNext;
      rrect(ctx, 1 + (i - 1) * (w + gap), by, w, bh, 1.6, lw_(seen.has(i) ? 1 : 0.25));
      if (cur && f.info.pct > 0) rrect(ctx, 1 + (i - 1) * (w + gap), by, Math.max(1.5, w * f.info.pct), bh, 1.6, lw_(1));   // partly-watched tick
      if (i === c.showEpisode) rrect(ctx, 1 + (i - 1) * (w + gap), by + bh + 2, w, 2, 1, lw_(1));                         // marker under the current one
    }
  } else {
    // Movies (and shows without an episode count): still ticks, one per ~5 minutes of runtime (max 26)
    const p = barPct(c, f.info), mins_ = c.duration ? c.duration / 60000 : (c.runtime || 120);
    const n = Math.max(12, Math.min(26, Math.round(mins_ / 5))), gap = 1.4, w = (bw - gap * (n - 1)) / n;
    const done = p * n, full = Math.floor(done);
    for (let i = 0; i < n; i++) {
      rrect(ctx, 1 + i * (w + gap), by, w, bh, 1.6, lw_(i < full ? 1 : 0.25));
      if (i === full && done > full) {
        rrect(ctx, 1 + i * (w + gap), by, Math.max(1.5, w * (done - full)), bh, 1.6, lw_(1));
        rrect(ctx, 1 + i * (w + gap), by + bh + 2, w, 2, 1, lw_(1));
      }
    }
  }
  lockBottom(ctx, f, W);
  return ctx.getImage();
}

// RECTANGLE B: barcode, matching the home-screen + Mac widgets
async function drawLockBarcode(c) {
  const W = 172, H = 76, ctx = lockCtx(W, H), f = lockFacts(c), logo = await lockLogo(c);
  const pw = lockPill(ctx, f.tag, W);
  lockTitle(ctx, c, logo, 1, 3, W - 2 - pw - 8, 24);
  const p = barPct(c, f.info), n = 34, step = (W - 2) / n;
  for (let i = 0; i < n; i++) { const h = [12, 8, 12, 5, 12, 9][i % 6]; rrect(ctx, 1 + i * step, 44 - h, Math.max(1.6, step * 0.45), h, 0.6, lw_(i / n < p ? 1 : 0.28)); }
  lockBottom(ctx, f, W);
  return ctx.getImage();
}

// CIRCLE: progress ring + % (or next episode)
async function drawLockCircle(c) {
  const S = 76, m = S / 2, ctx = lockCtx(S, S), f = lockFacts(c), p = barPct(c, f.info);
  strokeCircle(ctx, m, m, 33, lw_(0.3), 5);
  if (p > 0) { const seg = Math.max(2, Math.round(90 * p)), ap = new Path(); for (let i = 0; i <= seg; i++) { const a = (-90 + 360 * p * (i / seg)) * Math.PI / 180, pt = new Point(m + 33 * Math.cos(a), m + 33 * Math.sin(a)); if (i === 0) ap.move(pt); else ap.addLine(pt); } ctx.setStrokeColor(lw_(1)); ctx.setLineWidth(5); ctx.addPath(ap); ctx.strokePath(); }
  ctx.setTextAlignedCenter();
  ctx.setFont(Font.boldSystemFont(f.unit ? 19 : 18)); ctx.setTextColor(lw_(1));
  ctx.drawTextInRect(f.big + f.unit, new Rect(4, m - 16, S - 8, 24));
  ctx.setFont(Font.boldSystemFont(7.5)); ctx.setTextColor(lw_(0.7));
  const sub = c.type === "movie" ? (f.info.left ? `${hm(f.info.left).replace(" ", "")} LEFT` : "MOVIE") : f.info.upNext ? "NEXT" : `S${c.showSeason}E${c.showEpisode}`;
  ctx.drawTextInRect(sub.toUpperCase(), new Rect(6, m + 7, S - 12, 12));
  return ctx.getImage();
}

// INLINE (the line above the clock): text only
function lockInline(c) {
  const f = lockFacts(c);
  if (f.info.watched) return `✓ ${c.title} · watched ${ago(c.when)}`;
  if (c.type === "movie") return `▶ ${c.title}${f.info.left ? " · " + hm(f.info.left) + " left" : ""}`;
  if (f.info.upNext) return `▶ ${c.title} · E${c.showEpisode} next`;
  return `▶ ${c.title} S${c.showSeason}E${c.showEpisode}${f.info.left ? " · " + hm(f.info.left) + " left" : ""}`;
}

// ---------------- LARGE SQUARE: Shatter fitted to a square ----------------
// Top: the hero (backdrop, logo, details, barcode). Bottom: 3 slanted panels with fill-level progress.
async function drawLargeSquare(c) {
  const W = 364, H = LH, BGX = "#050304", info = heroInfo(c);
  const ctx = new DrawContext(); ctx.size = new Size(W, H); ctx.opaque = true; ctx.respectScreenScale = true;
  ctx.setFillColor(col(BGX)); ctx.fillRect(new Rect(0, 0, W, H));
  await xlImages(c);
  // hero
  const HH = 214;
  if (c._bd || c._poster) ctx.drawImageInRect(cropTo(c._bd || c._poster, W, HH, 0.3), new Rect(0, 0, W, HH));
  hgrad(ctx, 0, 260, 0, HH, "#000000", 0.8, 0); vgrad(ctx, 0, W, 100, HH, BGX, 0, 1); vgrad(ctx, 0, W, 0, 40, "#000000", 0.45, 0);
  rrect(ctx, 20, 25, 7, 7, 3.5, col(ACCENT));
  text(ctx, info.kick, 33, 21, 200, Font.boldSystemFont(9.5), col("#ffffff", 0.88));
  text(ctx, `${clock()} · v${VERSION}`, W - 20 - 170, 22, 170, Font.boldSystemFont(8), col("#ffffff", 0.45), "right");
  await drawLogo(ctx, c, 20, 44, 230, 62, 44);
  text(ctx, fit(subLine(c, info), 11.5, 310, 0.55), 20, 114, 330, Font.semiboldSystemFont(11.5), col("#ffffff", 0.92));
  text(ctx, (info.watched ? "✓ " : "") + (leftText(c, info) || " "), 20, 140, 320, Font.heavySystemFont(15), col("#ffffff"));
  barcode(ctx, 20, 196, 240, barPct(c, info), 48);
  // panels
  const PY = HH + 10, rows = (c.rows || []).slice(0, 3), n = rows.length;
  rrect(ctx, 0, PY - 3, W, 1.6, 0, col(ACCENT));
  if (!n) { text(ctx, "Nothing else yet", 20, PY + 20, 300, Font.mediumSystemFont(11), col("#ffffff", 0.4)); return ctx.getImage(); }
  const B = []; for (let i = 0; i <= n; i++) B.push(Math.round((W * i) / n));
  const SL = 14, PHT = H - PY;
  rows.forEach((r, i) => {
    const x0 = B[i], x1 = B[i + 1], img = r._bd || r._img, p = Math.max(0, Math.min(1, r.pct || 0));
    if (img) ctx.drawImageInRect(cropTo(img, x1 - x0, PHT, 0.3), new Rect(x0, PY, x1 - x0, PHT));
    else { ctx.setFillColor(col("#21181a")); ctx.fillRect(new Rect(x0, PY, x1 - x0, PHT)); }
    const ly = PY + Math.round(PHT * (1 - p));
    if (ly > PY) { ctx.setFillColor(col("#07030a", 0.72)); ctx.fillRect(new Rect(x0, PY, x1 - x0, ly - PY)); }
    vgrad(ctx, x0, x1, PY, PY + 36, "#000000", 0.5, 0); vgrad(ctx, x0, x1, H - 120, H, "#000000", 0, 0.9);
    if (p > 0.005 && p < 0.995) {
      rrect(ctx, x0, ly - 1, x1 - x0, 2, 0, col(ACCENT));
      const tag = `${Math.round(p * 100)}%`, tw = estW(tag, 9, 0.62) + 12, ty = Math.max(PY + 30, Math.min(ly - 22, H - 92));
      rrect(ctx, x1 - 18 - tw, ty, tw, 16, 8, col(ACCENT)); text(ctx, tag, x1 - 18 - tw, ty + 2, tw, Font.heavySystemFont(9), col("#ffffff"), "center");
    }
  });
  for (let i = 1; i < n; i++) {
    const m = B[i], gw = 7;
    poly(ctx, [[m + SL / 2 - gw, PY], [m + SL / 2 + gw, PY], [m - SL / 2 + gw, H], [m - SL / 2 - gw, H]], col(BGX));
    poly(ctx, [[m + SL / 2 - 1, PY], [m + SL / 2 + 1, PY], [m - SL / 2 + 1, H], [m - SL / 2 - 1, H]], col("#ffffff", 0.22));
  }
  rows.forEach((r, i) => {
    const x0 = B[i] + (i ? 14 : 16), w = B[i + 1] - x0 - 16;
    text(ctx, String(i + 2).padStart(2, "0"), x0, PY + 12, 40, Font.boldSystemFont(9), col(ACCENT));
    text(ctx, fit(r.title.toUpperCase(), 11, w, 0.64), x0, H - 66, w + 40, Font.heavySystemFont(11), col("#ffffff"));
    text(ctx, fit(r.line, 9, w, 0.5), x0, H - 50, w + 40, Font.mediumSystemFont(9), col("#ffffff", 0.68));
  });
  return ctx.getImage();
}

// =====================================================================
// CLEAR XL designs: progress always spelled out ("62% watched · 48 min left", "✓ Finished")
// =====================================================================
const CLEAR_XL = ["marquee", "strip", "focus", "premiere", "departures", "tickets", "eki", "cassette", "enso", "cover", "kanji", "hud", "cinema", "player", "sun", "deck", "slashxl", "horizon", "beskar"];
const short_ = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`);
function heroStatus(c, info) {
  if (info.watched) return { big: "✓ Finished", small: `watched ${ago(c.when)}`, pct: 1 };
  if (info.upNext) {
    const n = c.seasonEpisodes, seen = (c.seen || []).length;
    return { big: info.notOut ? `E${c.showEpisode} out in ${info.d} day${info.d === 1 ? "" : "s"}` : `Up next: E${c.showEpisode}`, small: n ? `${seen} of ${n} episodes watched` : "ready to watch", pct: n ? Math.min(1, seen / n) : 0 };
  }
  return { big: `${Math.round(info.pct * 100)}% watched`, small: info.left ? `${short_(info.left)} left` : "", pct: info.pct };
}
function rowStatus(r) {
  if (r.done) return { text: r.type === "movie" ? "✓ Finished" : r.line.replace(/^✓\s*/, "✓ "), pct: 1 };
  const pc = Math.round((r.pct || 0) * 100), left = (r.line.match(/(\d+h \d+m|\d+m) left/) || [])[0];
  const ep = (r.line.match(/^S\d+ E\d+/) || [])[0];
  return { text: [ep, `${pc}% watched`, left].filter(Boolean).join(" · "), pct: r.pct || 0 };
}
function bar(ctx, x, y, w, h, pct, fill, track) {
  rrect(ctx, x, y, w, h, h / 2, col(track || "#ffffff", track ? 1 : 0.16));
  if (pct > 0) rrect(ctx, x, y, Math.max(h, w * Math.min(1, pct)), h, h / 2, col(fill));
}

// 1. MARQUEE: big backdrop, clear progress block, and an "Also in your list" panel on the right
async function drawMarquee(c) {
  const ctx = xlCtx("#09090b"), info = heroInfo(c), st = heroStatus(c, info); await xlImages(c);
  if (c._bd) ctx.drawImageInRect(cropTo(c._bd, XW, XH, 0.3), new Rect(0, 0, XW, XH));
  hgrad(ctx, 0, 520, 0, XH, "#09090b", 0.92, 0.25); vgrad(ctx, 0, XW, 200, XH, "#09090b", 0, 0.9);
  const X = 28;
  rrect(ctx, X, 28, 7, 7, 3.5, col(ACCENT)); text(ctx, info.kick, X + 13, 24, 300, Font.boldSystemFont(10), col("#ffffff", 0.85));
  await drawLogo(ctx, c, X, 50, 300, 78, 52);
  text(ctx, fit(subLine(c, info), 13, 380, 0.55), X, 140, 400, Font.semiboldSystemFont(13), col("#ffffff", 0.9));
  // progress block
  text(ctx, st.big, X, 236, 260, Font.heavySystemFont(20), col("#ffffff"));
  text(ctx, st.small, X + 380 - 200, 241, 200, Font.semiboldSystemFont(13), col("#ffffff", 0.75), "right");
  bar(ctx, X, 270, 380, 8, st.pct, ACCENT);
  text(ctx, `${clock()} · v${VERSION}`, X, 312, 300, Font.boldSystemFont(8.5), col("#ffffff", 0.35));
  // right panel
  const PX = 456, PW = XW - PX - 20;
  rrect(ctx, PX, 20, PW, XH - 40, 18, col("#0b0b0e", 0.82));
  text(ctx, "ALSO IN YOUR LIST", PX + 16, 36, 200, Font.boldSystemFont(9), col("#ffffff", 0.5));
  (c.rows || []).slice(0, 3).forEach((r, i) => {
    const y = 60 + i * 92, rs = rowStatus(r);
    if (r._img) ctx.drawImageInRect(cropTo(r._img, 48, 72, 0.2), new Rect(PX + 16, y, 48, 72)); else rrect(ctx, PX + 16, y, 48, 72, 4, col("#ffffff", 0.08));
    const tx = PX + 76, tw = PW - 92;
    text(ctx, fit(r.title, 13, tw, 0.58), tx, y + 4, tw + 30, Font.heavySystemFont(13), col("#ffffff"));
    text(ctx, fit(rs.text, 10.5, tw, 0.52), tx, y + 24, tw + 30, Font.semiboldSystemFont(10.5), col(r.done ? "#9be59b" : "#ffffff", r.done ? 0.95 : 0.75));
    bar(ctx, tx, y + 50, tw, 5, rs.pct, r.done ? "#ffffff" : ACCENT);
  });
  return ctx.getImage();
}

// 2. STRIP: four poster cards side by side, each with its own labelled bar
async function drawStrip(c) {
  const ctx = xlCtx("#0a0a0c"), info = heroInfo(c), st = heroStatus(c, info); await xlImages(c);
  rrect(ctx, 24, 25, 7, 7, 3.5, col(ACCENT)); text(ctx, "CONTINUE WATCHING", 37, 21, 300, Font.boldSystemFont(10), col("#ffffff", 0.85));
  text(ctx, `${clock()} · v${VERSION}`, XW - 24 - 220, 22, 220, Font.boldSystemFont(8.5), col("#ffffff", 0.35), "right");
  const items = [{ title: c.title, img: c._poster || c._bd, status: [info.ep, st.big, st.small].filter(Boolean).join(" · "), pct: st.pct, hero: true, done: info.watched }]
    .concat((c.rows || []).slice(0, 3).map((r) => { const rs = rowStatus(r); return { title: r.title, img: r._img || r._bd, status: rs.text, pct: rs.pct, done: r.done }; }));
  const gap = 14, cw = (XW - 48 - gap * 3) / 4, ch = 218, Y = 50;
  items.forEach((it, i) => {
    const x = 24 + i * (cw + gap);
    if (it.img) ctx.drawImageInRect(cropTo(it.img, cw, ch, 0.2), new Rect(x, Y, cw, ch)); else rrect(ctx, x, Y, cw, ch, 8, col("#ffffff", 0.06));
    if (it.hero) { ctx.setStrokeColor(col(ACCENT)); ctx.setLineWidth(3); ctx.strokeRect(new Rect(x + 1.5, Y + 1.5, cw - 3, ch - 3)); rrect(ctx, x + 8, Y + 8, 46, 16, 8, col(ACCENT)); text(ctx, "LATEST", x + 8, Y + 10, 46, Font.heavySystemFont(8), col("#ffffff"), "center"); }
    text(ctx, fit(it.title, 12.5, cw - 4, 0.6), x, Y + ch + 10, cw + 20, Font.heavySystemFont(12.5), col("#ffffff"));
    text(ctx, fit(it.status, 10, cw - 2, 0.5), x, Y + ch + 30, cw + 30, Font.semiboldSystemFont(10), col(it.done ? "#9be59b" : "#ffffff", it.done ? 0.95 : 0.75));
    bar(ctx, x, Y + ch + 52, cw, 5, it.pct, it.done ? "#ffffff" : ACCENT);
  });
  return ctx.getImage();
}

// 3. FOCUS: poster + one huge, plain number for the current title; a short checklist of the rest
async function drawFocus(c) {
  const ctx = xlCtx("#0a0809"), info = heroInfo(c), st = heroStatus(c, info); await xlImages(c);
  if (c._bd) { ctx.drawImageInRect(cropTo(c._bd, XW, XH, 0.3), new Rect(0, 0, XW, XH)); ctx.setFillColor(col("#0a0809", 0.82)); ctx.fillRect(new Rect(0, 0, XW, XH)); }
  const P = c._poster || c._bd;
  if (P) ctx.drawImageInRect(cropTo(P, 172, 258, 0.2), new Rect(28, 50, 172, 258));
  ctx.setStrokeColor(col("#ffffff", 0.15)); ctx.setLineWidth(1); ctx.strokeRect(new Rect(28, 50, 172, 258));
  const X = 224;
  rrect(ctx, X, 54, 7, 7, 3.5, col(ACCENT)); text(ctx, info.kick, X + 13, 50, 260, Font.boldSystemFont(10), col("#ffffff", 0.85));
  text(ctx, fit(c.title, 22, 250, 0.58), X, 70, 280, Font.heavySystemFont(22), col("#ffffff"));
  text(ctx, fit([info.ep, c.epName].filter(Boolean).join("  ") || subLine(c, info), 12, 250, 0.55), X, 100, 280, Font.semiboldSystemFont(12), col("#ffffff", 0.75));
  const big = info.watched ? "✓" : info.upNext ? `E${c.showEpisode}` : `${Math.round(info.pct * 100)}%`;
  text(ctx, big, X - 3, 132, 260, COND(84), col("#ffffff"));
  text(ctx, info.watched ? `Finished · ${ago(c.when)}` : st.big.replace(/^\d+% /, "") + (st.small ? ` · ${st.small}` : ""), X, 236, 260, Font.heavySystemFont(13), col("#ffffff", 0.9));
  bar(ctx, X, 262, 236, 8, st.pct, ACCENT);
  text(ctx, `${clock()} · v${VERSION}`, X, 292, 260, Font.boldSystemFont(8.5), col("#ffffff", 0.35));
  // checklist
  const LX = 492, LW = XW - LX - 24;
  text(ctx, "ALSO WATCHING", LX, 50, 200, Font.boldSystemFont(9), col("#ffffff", 0.5));
  (c.rows || []).slice(0, 3).forEach((r, i) => {
    const y = 76 + i * 76, rs = rowStatus(r);
    if (r.done) { rrect(ctx, LX, y + 2, 18, 18, 9, col("#ffffff")); text(ctx, "✓", LX, y + 3, 18, Font.heavySystemFont(11), col("#0a0809"), "center"); }
    else strokeCircle(ctx, LX + 9, y + 11, 8, col("#ffffff", 0.55), 1.6);
    text(ctx, fit(r.title, 13, LW - 30, 0.58), LX + 28, y, LW, Font.heavySystemFont(13), col("#ffffff"));
    text(ctx, fit(rs.text, 10.5, LW - 30, 0.52), LX + 28, y + 20, LW, Font.semiboldSystemFont(10.5), col(r.done ? "#9be59b" : "#ffffff", r.done ? 0.95 : 0.7));
    bar(ctx, LX + 28, y + 42, LW - 28, 4, rs.pct, r.done ? "#ffffff" : ACCENT);
  });
  return ctx.getImage();
}

// draw an official title logo inside a box (left-aligned, keeps its shape); text fallback
function logoIn(ctx, img, title, x, y, maxW, maxH, fs, align = "left") {
  if (img) {
    const r = img.size.width / img.size.height; let w = maxW, h = w / r; if (h > maxH) { h = maxH; w = h * r; }
    const lx = align === "center" ? x + (maxW - w) / 2 : x;
    ctx.drawImageInRect(img, new Rect(lx, y + (maxH - h) / 2, w, h)); return;
  }
  text(ctx, fit((title || "").toUpperCase(), fs, maxW, 0.5), x, y + (maxH - fs) / 2 - 2, maxW + 20, COND(fs), col("#ffffff"), align);
}
async function heroLogo(c) { return loadImage(c.logo); }

// 4. PREMIERE: red-carpet poster wall. Big logo on the backdrop; three glass cards, each a slice of
// that title's own backdrop with its official logo and a plain status line.
async function drawPremiere(c) {
  const ctx = xlCtx("#060506"), info = heroInfo(c), st = heroStatus(c, info); await xlImages(c);
  const lg = await heroLogo(c);
  if (c._bd) ctx.drawImageInRect(cropTo(c._bd, XW, XH, 0.28), new Rect(0, 0, XW, XH));
  vgrad(ctx, 0, XW, 0, 70, "#000000", 0.6, 0); vgrad(ctx, 0, XW, 110, XH, "#060506", 0, 0.96); hgrad(ctx, 0, 420, 0, 200, "#000000", 0.55, 0);
  text(ctx, "★  NOW SHOWING  ★", 26, 20, 240, Font.heavySystemFont(9), col("#f2c14e"));
  text(ctx, `${clock()} · v${VERSION}`, XW - 26 - 220, 20, 220, Font.boldSystemFont(8.5), col("#ffffff", 0.4), "right");
  logoIn(ctx, lg, c.title, 26, 40, 300, 84, 54);
  text(ctx, fit(subLine(c, info), 12, 340, 0.55), 26, 132, 360, Font.semiboldSystemFont(12), col("#ffffff", 0.88));
  // hero status chip on the right
  const chip = `${st.big}${st.small ? "  ·  " + st.small : ""}`, cwid = estW(chip, 12, 0.55) + 30;
  rrect(ctx, XW - 26 - cwid, 120, cwid, 28, 14, col(info.watched ? "#ffffff" : ACCENT));
  text(ctx, chip, XW - 26 - cwid, 126, cwid, Font.heavySystemFont(12), col(info.watched ? "#060506" : "#ffffff"), "center");
  bar(ctx, 26, 160, XW - 52, 4, st.pct, info.watched ? "#ffffff" : ACCENT);
  // three glass cards
  const rows = (c.rows || []).slice(0, 3), gap = 14, cw = (XW - 52 - gap * 2) / 3, cy = 182, ch = XH - cy - 22;
  rows.forEach((r, i) => {
    const x = 26 + i * (cw + gap), rs = rowStatus(r);
    if (r._bd) ctx.drawImageInRect(cropTo(r._bd, cw, ch, 0.3), new Rect(x, cy, cw, ch)); else rrect(ctx, x, cy, cw, ch, 12, col("#ffffff", 0.06));
    ctx.setFillColor(col("#060506", 0.55)); ctx.fillRect(new Rect(x, cy, cw, ch));
    vgrad(ctx, x, x + cw, cy + 40, cy + ch, "#060506", 0, 0.9);
    ctx.setStrokeColor(col("#ffffff", 0.14)); ctx.setLineWidth(1); ctx.strokeRect(new Rect(x, cy, cw, ch));
    logoIn(ctx, r._logo, r.title, x + 14, cy + 14, cw - 28, 52, 26);
    text(ctx, fit(rs.text, 10.5, cw - 28, 0.52), x + 14, cy + ch - 38, cw, Font.semiboldSystemFont(10.5), col(r.done ? "#9be59b" : "#ffffff", r.done ? 0.95 : 0.85));
    bar(ctx, x + 14, cy + ch - 16, cw - 28, 4, rs.pct, r.done ? "#ffffff" : ACCENT);
  });
  return ctx.getImage();
}

// 5. DEPARTURES: an airport split-flap board. Each title is a "flight": its logo, a status in
// flap letters, the time left, and a bar. Your latest title is the top row, marked NOW.
function flaps(ctx, t, x, y, cw, chh, color, max) {
  const s2 = t.toUpperCase().slice(0, max).padEnd(max, " ");
  for (let i = 0; i < max; i++) {
    const cx = x + i * (cw + 2);
    rrect(ctx, cx, y, cw, chh, 2, col("#1b1b1f"));
    ctx.setFillColor(col("#000000", 0.6)); ctx.fillRect(new Rect(cx, y + chh / 2 - 0.5, cw, 1));
    if (s2[i] !== " ") text(ctx, s2[i], cx, y + (chh - chh * 0.62) / 2 - 1, cw, Font.heavySystemFont(chh * 0.62), col(color), "center");
  }
}
function dur0(c) { return c.duration > 0 && c.position >= 0; }
function plane(ctx, cx, cy, sz, color) {   // small jet pointing right
  const k = sz / 20, P = (x, y) => new Point(cx + x * k, cy + y * k), p = new Path();
  p.move(P(10, 0)); p.addLine(P(6, -1.6)); p.addLine(P(1, -1.6)); p.addLine(P(-4, -9)); p.addLine(P(-6.5, -9)); p.addLine(P(-3, -1.6));
  p.addLine(P(-8, -1.6)); p.addLine(P(-10, -5)); p.addLine(P(-11.5, -5)); p.addLine(P(-10, 0)); p.addLine(P(-11.5, 5)); p.addLine(P(-10, 5));
  p.addLine(P(-8, 1.6)); p.addLine(P(-3, 1.6)); p.addLine(P(-6.5, 9)); p.addLine(P(-4, 9)); p.addLine(P(1, 1.6)); p.addLine(P(6, 1.6)); p.closeSubpath();
  ctx.addPath(p); ctx.setFillColor(col(color)); ctx.fillPath();
}
// flight path: dotted route from origin to destination, solid where flown, jet at the current spot
function route(ctx, x, y, w, pct, color, sz = 16, dim = 0.22) {
  const px = x + w * Math.max(0, Math.min(1, pct));
  for (let dx = 0; dx < w; dx += 7) rrect(ctx, x + dx, y - 1, 3.5, 2, 1, col("#ffffff", dim));
  rrect(ctx, x, y - 1.25, Math.max(0, px - x), 2.5, 1.25, col(color));
  const dot = (cx, filled) => { const e = new Path(); e.addEllipse(new Rect(cx - 4, y - 4, 8, 8)); ctx.addPath(e); ctx.setFillColor(col(filled ? color : "#3a3a40")); ctx.fillPath(); };
  dot(x, true); dot(x + w, pct >= 1);
  if (pct < 1) plane(ctx, px, y, sz, "#ffffff");
}
function flapTime(ms) { const m = Math.max(0, Math.round(ms / 60000)); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; }

async function drawDepartures(c) {
  const AMB = "#f5b83d", BG = "#0b0b0e", ctx = xlCtx(BG), info = heroInfo(c), st = heroStatus(c, info); await xlImages(c);
  const lg = await heroLogo(c);
  const bd = c._bd;
  // header
  plane(ctx, 32, 23, 14, AMB);
  text(ctx, "D E P A R T U R E S", 46, 16, 300, Font.heavySystemFont(10), col(AMB));
  text(ctx, `${clock()} · v${VERSION}`, XW - 22 - 220, 17, 220, Font.boldSystemFont(8.5), col("#ffffff", 0.4), "right");

  // NOW BOARDING hero panel
  const HX = 14, HY = 38, HW = XW - 28, HH = 176;
  rrect(ctx, HX, HY, HW, HH, 12, col("#16161b"));
  if (bd) {
    const bw = Math.round(HW * 0.58), bx = HX + HW - bw;
    ctx.drawImageInRect(cropTo(bd, bw, HH, 0.3), new Rect(bx, HY, bw, HH));
    hgrad(ctx, bx, bx + bw * 0.75, HY, HY + HH, "#16161b", 1, 0);
    vgrad(ctx, bx, bx + bw, HY + HH - 50, HY + HH, "#16161b", 0, 0.85);
  }
  rrect(ctx, HX, HY, 4, HH, 2, col(info.watched ? "#9be59b" : ACCENT));
  // boarding tag
  const tag = info.watched ? "LANDED" : info.upNext ? "NEXT FLIGHT" : "NOW BOARDING";
  const tw = estW(tag, 9, 0.62) + 22;
  rrect(ctx, HX + 22, HY + 16, tw, 18, 9, col(info.watched ? "#9be59b" : ACCENT));
  text(ctx, tag, HX + 22, HY + 19.5, tw, Font.heavySystemFont(9), col(info.watched ? "#0b0b0e" : "#ffffff"), "center");
  const gate = c.type === "series" && c.showSeason != null ? `GATE S${c.showSeason} · E${c.showEpisode}` : "GATE FILM";
  text(ctx, gate, HX + 30 + tw, HY + 19.5, 200, Font.heavySystemFont(9), col(AMB));
  logoIn(ctx, lg, c.title, HX + 22, HY + 42, 250, 66, 40);
  text(ctx, fit(subLine(c, info), 10.5, 280, 0.55), HX + 22, HY + 114, 300, Font.semiboldSystemFont(10.5), col("#ffffff", 0.7));
  // big flaps: status + time left
  const big = info.watched ? "100%" : info.upNext ? `E${c.showEpisode} NEXT` : `${Math.round(info.pct * 100)}%`;
  const left = info.watched ? "DONE" : dur0(c) ? flapTime(c.duration - c.position) : "--";
  text(ctx, "PROGRESS", HX + HW - 250, HY + 18, 120, Font.boldSystemFont(7.5), col("#ffffff", 0.55));
  text(ctx, "TIME LEFT", HX + HW - 128, HY + 18, 120, Font.boldSystemFont(7.5), col("#ffffff", 0.55));
  flaps(ctx, big, HX + HW - 250, HY + 30, 20, 34, info.watched ? "#9be59b" : AMB, info.upNext ? 7 : 4);
  flaps(ctx, left, HX + HW - 128, HY + 30, 20, 34, "#ffffff", 5);
  if (left.includes(":")) text(ctx, "H : MM", HX + HW - 128, HY + 68, 108, Font.boldSystemFont(7), col("#ffffff", 0.35));
  // flight path across the bottom of the hero
  const ry = HY + HH - 30, rx = HX + 70, rw = HW - 140;
  const pos = c.position || 0, dur = c.duration || 0;
  text(ctx, info.upNext ? "S" + c.showSeason : flapTime(0), HX + 22, ry - 6, 44, Font.heavySystemFont(9), col("#ffffff", 0.75));
  text(ctx, info.upNext ? `${(c.seen || []).length}/${c.seasonEpisodes || "?"}` : dur ? flapTime(dur) : "", HX + HW - 66, ry - 6, 44, Font.heavySystemFont(9), col("#ffffff", 0.75), "right");
  route(ctx, rx, ry, rw, st.pct, info.watched ? "#9be59b" : ACCENT, 20);
  if (!info.watched && !info.upNext && dur) {
    const px = rx + rw * st.pct, lbl = flapTime(pos);
    text(ctx, lbl, px - 30, ry - 24, 60, Font.heavySystemFont(8.5), col("#ffffff"), "center");
  }

  // other flights
  const rows = (c.rows || []).slice(0, 3), RY = HY + HH + 10, RH = (XH - RY - 12) / 3;
  rows.forEach((r, i) => {
    const y = RY + i * RH, cy = y + RH / 2, rs = rowStatus(r);
    if (i) rrect(ctx, 22, y, XW - 44, 1, 0, col("#ffffff", 0.07));
    logoIn(ctx, r._logo, r.title, 26, y + 6, 130, RH - 12, 18);
    const stt = r.done ? "LANDED" : `PAUSED ${Math.round((r.pct || 0) * 100)}%`;
    flaps(ctx, stt, 176, cy - 10, 11, 20, r.done ? "#9be59b" : "#ffffff", 10);
    const lm0 = r.done ? null : (r.line.match(/(?:(\d+)h )?(\d+)m left/) || null);
    const lm = lm0 ? `${lm0[1] || 0}:${String(lm0[2]).padStart(2, "0")}` : "--";
    flaps(ctx, lm, 314, cy - 10, 11, 20, "#ffffff", 5);
    route(ctx, 410, cy, XW - 30 - 410, rs.pct, r.done ? "#9be59b" : ACCENT, 13, 0.16);
  });
  return ctx.getImage();
}


// 7. EKI: a Japanese train-station departure board (発車案内). Orange LED text on black, coloured
// service badges, and progress drawn as a railway line: each station is an episode (or 15 minutes
// of a movie) and a little train sits where you stopped.
function ledGrid(ctx, x, y, w, h) {   // fine dark mesh over LED text so it reads as dot-matrix
  ctx.setFillColor(col("#000000", 0.38));
  for (let xx = x; xx < x + w; xx += 2) ctx.fillRect(new Rect(xx, y, 0.6, h));
  for (let yy = y; yy < y + h; yy += 2) ctx.fillRect(new Rect(x, yy, w, 0.6));
}
function badge(ctx, x, y, jp, en, color, w = 64) {
  rrect(ctx, x, y, w, 30, 4, col(color));
  text(ctx, jp, x, y + 3, w, Font.heavySystemFont(12), col("#ffffff"), "center");
  text(ctx, en, x, y + 18, w, Font.heavySystemFont(6.5), col("#ffffff", 0.9), "center");
}
function train(ctx, cx, cy, color) {
  rrect(ctx, cx - 15, cy - 7, 30, 14, 5, col("#ffffff"));
  const p = new Path(); p.move(new Point(cx + 15, cy - 7)); p.addLine(new Point(cx + 21, cy + 7)); p.addLine(new Point(cx + 10, cy + 7)); p.closeSubpath(); ctx.addPath(p); ctx.setFillColor(col("#ffffff")); ctx.fillPath();
  rrect(ctx, cx - 15, cy + 2, 36, 2.5, 1, col(color));
  for (let i = 0; i < 3; i++) rrect(ctx, cx - 12 + i * 8, cy - 4.5, 5.5, 4.5, 1, col("#20242c"));
}
function railLine(ctx, x, y, w, stations, done, frac, color, labels, big = true) {
  const r = big ? 5 : 3.5;
  rrect(ctx, x, y - (big ? 3.5 : 2.5), w, big ? 7 : 5, 3, col("#ffffff", 0.16));
  const n = stations, gx = n > 1 ? w / (n - 1) : 0, cur = Math.min(n - 1, done + frac);
  rrect(ctx, x, y - (big ? 3.5 : 2.5), Math.max(0, gx * cur), big ? 7 : 5, 3, col(color));
  for (let i = 0; i < n; i++) {
    const cx = x + gx * i, e = new Path(); e.addEllipse(new Rect(cx - r, y - r, r * 2, r * 2)); ctx.addPath(e);
    ctx.setFillColor(col(i <= cur + 1e-6 ? "#ffffff" : "#2b2f38")); ctx.fillPath();
    const e2 = new Path(); e2.addEllipse(new Rect(cx - r, y - r, r * 2, r * 2)); ctx.addPath(e2);
    ctx.setStrokeColor(col(i <= cur ? color : "#5a5f6a")); ctx.setLineWidth(big ? 2 : 1.5); ctx.strokePath();
    if (labels && labels[i]) text(ctx, labels[i], cx - 20, y + (big ? 10 : 7), 40, Font.boldSystemFont(big ? 7.5 : 6.5), col("#ffffff", i <= cur ? 0.8 : 0.4), "center");
  }
  return x + gx * cur;
}
async function drawEki(c) {
  const LED = "#ff9a1f", LINE = "#e8382f", ctx = xlCtx("#0a0c11"), info = heroInfo(c), st = heroStatus(c, info); await xlImages(c);
  const lg = await heroLogo(c);
  // header: station-number sign + 発車案内
  rrect(ctx, 18, 12, 34, 30, 6, col("#ffffff"));
  rrect(ctx, 20.5, 14.5, 29, 25, 4.5, col("#0a0c11")); rrect(ctx, 22.5, 16.5, 25, 21, 3.5, col("#ffffff"));
  text(ctx, "NV", 18, 17, 34, Font.heavySystemFont(9), col(LINE), "center");
  text(ctx, "01", 18, 26.5, 34, Font.heavySystemFont(9), col("#0a0c11"), "center");
  text(ctx, "発車案内", 62, 11, 200, Font.heavySystemFont(17), col("#ffffff"));
  text(ctx, "DEPARTURES · NUVIO LINE", 62, 32, 220, Font.heavySystemFont(7.5), col("#ffffff", 0.5));
  text(ctx, `${clock()} · v${VERSION}`, XW - 18 - 240, 22, 240, Font.boldSystemFont(8.5), col("#ffffff", 0.45), "right");
  rrect(ctx, 18, 50, XW - 36, 3, 1.5, col(LINE));

  // hero: LED board
  const HY = 62, HH = 108;
  rrect(ctx, 18, HY, XW - 36, HH, 8, col("#000000"));
  const jp = info.watched ? ["到着", "ARRIVED", "#2f9e57"] : info.upNext ? ["次発", "NEXT", "#2a6fd6"] : ["再生中", "PLAYING", LINE];
  badge(ctx, 32, HY + 16, jp[0], jp[1], jp[2], 66);
  logoIn(ctx, lg, c.title, 112, HY + 10, 230, 46, 30);
  const where = c.type === "series" && c.showSeason != null ? `第${c.showSeason}期 · 第${c.showEpisode}話  S${c.showSeason} E${c.showEpisode}` : "映画  FILM";
  text(ctx, where, 112, HY + 62, 300, Font.heavySystemFont(10), col(LED));
  text(ctx, fit(subLine(c, info), 9.5, 300, 0.55), 112, HY + 80, 300, Font.semiboldSystemFont(9.5), col("#ffffff", 0.55));
  // LED readouts
  const pctT = info.watched ? "100%" : info.upNext ? `E${c.showEpisode}` : `${Math.round(info.pct * 100)}%`;
  const leftT = info.watched ? "完了" : c.duration > 0 ? flapTime(c.duration - c.position) : "--";
  text(ctx, "進行 PROGRESS", 430, HY + 14, 120, Font.heavySystemFont(7.5), col("#ffffff", 0.5));
  text(ctx, "残り TIME LEFT", 566, HY + 14, 130, Font.heavySystemFont(7.5), col("#ffffff", 0.5));
  text(ctx, pctT, 428, HY + 28, 130, Font.heavyMonospacedSystemFont ? Font.heavyMonospacedSystemFont(40) : Font.heavySystemFont(40), col(info.watched ? "#58d68d" : LED));
  text(ctx, leftT, 564, HY + 28, 140, Font.heavyMonospacedSystemFont ? Font.heavyMonospacedSystemFont(40) : Font.heavySystemFont(40), col(LED));
  ledGrid(ctx, 424, HY + 26, XW - 36 - 410, 56);
  // railway line: episodes or 15-minute stops
  const RY = HY + HH + 28;
  let n, done, frac, labels;
  if (c.type === "series" && c.seasonEpisodes) {
    n = Math.min(c.seasonEpisodes, 26); done = Math.max(0, Math.min(n - 1, (c.showEpisode || 1) - 1)); frac = info.upNext ? 0 : info.pct;
    labels = Array.from({ length: n }, (_, i) => (i === 0 || i === n - 1 || (i + 1) % 5 === 0 || i + 1 === c.showEpisode) ? `E${i + 1}` : "");
  } else {
    const mins_ = Math.max(15, Math.round((c.duration || 0) / 60000)); n = Math.max(2, Math.ceil(mins_ / 15) + 1);
    const pm = Math.min(1, st.pct) * mins_, full = (n - 2) * 15;
    const f = pm <= full ? pm / 15 : (n - 2) + (pm - full) / Math.max(1, mins_ - full);
    done = Math.floor(f); frac = f - done;
    if (info.watched) { done = n - 1; frac = 0; }
    labels = Array.from({ length: n }, (_, i) => i === n - 1 ? flapTime(c.duration || 0) : flapTime(i * 15 * 60000));
  }
  const tx = railLine(ctx, 40, RY, XW - 80, n, done, frac, info.watched ? "#58d68d" : LINE, labels, true);
  if (!info.watched) {
    train(ctx, tx, RY - 17, LINE);
    text(ctx, "現在地", tx - 30, RY - 40, 60, Font.heavySystemFont(7.5), col(LED), "center");
  }

  // other trains
  const rows = (c.rows || []).slice(0, 3), Y0 = RY + 28, RH = (XH - Y0 - 10) / 3;
  rows.forEach((r, i) => {
    const y = Y0 + i * RH, cy = y + RH / 2, rs = rowStatus(r);
    if (i) rrect(ctx, 18, y, XW - 36, 1, 0, col("#ffffff", 0.07));
    const b = r.done ? ["到着", "ARRIVED", "#2f9e57"] : ["停車中", "PAUSED", "#6b7280"];
    badge(ctx, 22, cy - 15, b[0], b[1], b[2], 58);
    logoIn(ctx, r._logo, r.title, 92, y + 6, 120, RH - 12, 16);
    const lm0 = r.done ? null : r.line.match(/(?:(\d+)h )?(\d+)m left/);
    const st2 = r.done ? "視聴済 WATCHED" : `${Math.round((r.pct || 0) * 100)}%  残り ${lm0 ? `${lm0[1] || 0}:${String(lm0[2]).padStart(2, "0")}` : "--"}`;
    text(ctx, st2, 226, cy - 7, 160, Font.heavySystemFont(11), col(r.done ? "#58d68d" : LED));
    const k = 8, dn = Math.round((r.pct || 0) * (k - 1));
    railLine(ctx, 400, cy, XW - 36 - 400, k, r.done ? k : dn + 1, 0, r.done ? "#58d68d" : LINE, null, false);
  });
  return ctx.getImage();
}

// 8. CASSETTE: your current title is a mixtape. The tape winds from the left reel to the right reel
// as you watch, so the reels themselves are the progress. A tape-deck counter shows time left;
// the rest of your list sits on the shelf as cassette spines.
function reel(ctx, cx, cy, packR, hubR) {
  const e = new Path(); e.addEllipse(new Rect(cx - packR, cy - packR, packR * 2, packR * 2)); ctx.addPath(e); ctx.setFillColor(col("#3b2a22")); ctx.fillPath();
  for (let r = hubR + 3; r < packR; r += 3) { const g = new Path(); g.addEllipse(new Rect(cx - r, cy - r, r * 2, r * 2)); ctx.addPath(g); ctx.setStrokeColor(col("#000000", 0.18)); ctx.setLineWidth(0.6); ctx.strokePath(); }
  const h = new Path(); h.addEllipse(new Rect(cx - hubR, cy - hubR, hubR * 2, hubR * 2)); ctx.addPath(h); ctx.setFillColor(col("#f3efe6")); ctx.fillPath();
  const h2 = new Path(); h2.addEllipse(new Rect(cx - hubR * 0.55, cy - hubR * 0.55, hubR * 1.1, hubR * 1.1)); ctx.addPath(h2); ctx.setFillColor(col("#1c1b1f")); ctx.fillPath();
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; rrect(ctx, cx + Math.cos(a) * hubR * 0.62 - 1.6, cy + Math.sin(a) * hubR * 0.62 - 1.6, 3.2, 3.2, 1, col("#f3efe6")); }
}
function screw(ctx, x, y) { const e = new Path(); e.addEllipse(new Rect(x - 4, y - 4, 8, 8)); ctx.addPath(e); ctx.setFillColor(col("#55555c")); ctx.fillPath(); rrect(ctx, x - 3, y - 0.5, 6, 1, 0.5, col("#1c1b1f")); }
async function drawCassette(c) {
  const BG = "#14110f", CREAM = "#f1e8d6", ctx = xlCtx(BG), info = heroInfo(c), st = heroStatus(c, info); await xlImages(c);
  const lg = await heroLogo(c), bd = c.backdrop ? await loadImage(c.backdrop) : null;
  text(ctx, "N U V I O   M I X T A P E", 22, 14, 300, Font.heavySystemFont(9.5), col(ACCENT));
  text(ctx, `${clock()} · v${VERSION}`, XW - 22 - 240, 15, 240, Font.boldSystemFont(8.5), col("#ffffff", 0.4), "right");
  // shell
  const X = 20, Y = 38, W = 448, H = 300;
  rrect(ctx, X, Y, W, H, 16, col("#2b2a30"));
  rrect(ctx, X + 4, Y + 4, W - 8, H - 8, 13, col("#323138"));
  [[X + 16, Y + 16], [X + W - 16, Y + 16], [X + 16, Y + H - 16], [X + W - 16, Y + H - 16]].forEach(([a, b]) => screw(ctx, a, b));
  // label sticker
  const LX = X + 30, LY = Y + 22, LW = W - 60, LH = 196;
  rrect(ctx, LX, LY, LW, LH, 8, col(CREAM));
  rrect(ctx, LX, LY + 8, LW, 30, 0, col(ACCENT));
  text(ctx, "A", LX + 10, LY + 9, 30, COND(24), col(CREAM));
  logoIn(ctx, lg, c.title, LX + 40, LY + 10, LW - 140, 26, 18);
  text(ctx, c.type === "series" && c.showSeason != null ? `S${c.showSeason} · E${c.showEpisode}` : `C-${Math.round((c.duration || 0) / 60000) || 90}`, LX + LW - 110, LY + 16, 100, Font.heavySystemFont(11), col(CREAM), "right");
  // window with reels (backdrop shows through the window)
  const WX = LX + 40, WY = LY + 50, WW = LW - 80, WH = 104;
  if (bd) { ctx.drawImageInRect(cropTo(bd, WW, WH, 0.35), new Rect(WX, WY, WW, WH)); ctx.setFillColor(col("#000000", 0.45)); ctx.fillRect(new Rect(WX, WY, WW, WH)); }
  else rrect(ctx, WX, WY, WW, WH, 10, col("#1c1b1f"));
  const p = Math.max(0, Math.min(1, st.pct)), maxR = 46, minR = 17;
  const rL = Math.sqrt(minR * minR + (1 - p) * (maxR * maxR - minR * minR)), rR = Math.sqrt(minR * minR + p * (maxR * maxR - minR * minR));
  const cyR = WY + WH / 2, cxL = WX + 82, cxR = WX + WW - 82;
  rrect(ctx, cxL, cyR + Math.max(rL, rR) - 1, cxR - cxL, 1.5, 0.5, col("#3b2a22"));
  reel(ctx, cxL, cyR, rL, 14); reel(ctx, cxR, cyR, rR, 14);
  // handwritten-ish lines
  text(ctx, fit(subLine(c, info), 10, LW - 40, 0.55), LX + 20, LY + LH - 34, LW - 40, Font.semiboldSystemFont(10), col("#2b2a30", 0.85));
  rrect(ctx, LX + 20, LY + LH - 18, LW - 40, 1, 0, col("#2b2a30", 0.2));
  // bottom trapezoid with tape holes
  const ty = Y + H - 62;
  const tp = new Path(); tp.move(new Point(X + 70, Y + H - 4)); tp.addLine(new Point(X + 96, ty)); tp.addLine(new Point(X + W - 96, ty)); tp.addLine(new Point(X + W - 70, Y + H - 4)); tp.closeSubpath();
  ctx.addPath(tp); ctx.setFillColor(col("#28272c")); ctx.fillPath();
  [X + 130, X + W / 2 - 22, X + W / 2 + 22, X + W - 130].forEach((hx, i) => { const e = new Path(); const r = i === 1 || i === 2 ? 7 : 5; e.addEllipse(new Rect(hx - r, ty + 26 - r, r * 2, r * 2)); ctx.addPath(e); ctx.setFillColor(col("#111013")); ctx.fillPath(); });

  // tape deck counter
  const DX = 488, DW = XW - DX - 20;
  rrect(ctx, DX, Y, DW, 104, 12, col("#0c0b0d"));
  const state = info.watched ? ["■ STOP", "#58d68d"] : ["▶ PLAY", ACCENT];
  text(ctx, state[0], DX + 14, Y + 12, 100, Font.heavySystemFont(9), col(state[1]));
  text(ctx, "TAPE COUNTER", DX + DW - 114, Y + 12, 100, Font.heavySystemFont(7.5), col("#ffffff", 0.45), "right");
  const big = info.watched ? "DONE" : info.upNext ? `E${c.showEpisode}` : (c.duration > 0 ? flapTime(c.duration - c.position) : `${Math.round(p * 100)}%`);
  flaps(ctx, big, DX + 14, Y + 32, 26, 40, "#ffffff", 4);
  text(ctx, info.watched ? "WATCHED" : info.upNext ? "UP NEXT" : `LEFT · ${Math.round(p * 100)}% WATCHED`, DX + 14, Y + 80, DW - 28, Font.heavySystemFont(8.5), col(state[1]));
  // shelf: cassette spines
  const rows = (c.rows || []).slice(0, 3), SY = Y + 116, SH = (Y + H - SY - 2 * 8) / 3;
  const stripe = ["#e8382f", "#f5b83d", "#2a6fd6"];
  rows.forEach((r, i) => {
    const y = SY + i * (SH + 8), rs = rowStatus(r);
    rrect(ctx, DX, y, DW, SH, 6, col(CREAM));
    rrect(ctx, DX, y, 10, SH, 3, col(stripe[i % 3]));
    logoIn(ctx, r._logo, r.title, DX + 18, y + 6, 108, SH - 12, 14);
    text(ctx, r.done ? "✓ DONE" : `${Math.round((r.pct || 0) * 100)}%`, DX + DW - 70, y + 9, 60, Font.heavySystemFont(12), col(r.done ? "#2f9e57" : "#2b2a30"), "right");
    const lm0 = r.done ? null : r.line.match(/(?:(\d+)h )?(\d+)m left/);
    text(ctx, r.done ? "rewound" : lm0 ? `${lm0[1] || 0}:${String(lm0[2]).padStart(2, "0")} left` : "", DX + DW - 90, y + 26, 80, Font.boldSystemFont(8), col("#2b2a30", 0.6), "right");
    rrect(ctx, DX + 18, y + SH - 8, DW - 30, 3, 1.5, col("#2b2a30", 0.15));
    rrect(ctx, DX + 18, y + SH - 8, Math.max(3, (DW - 30) * rs.pct), 3, 1.5, col(r.done ? "#2f9e57" : ACCENT));
  });
  return ctx.getImage();
}


// 9. ENSO: washi paper, a hanging scroll with the backdrop, and progress as a sumi-ink enso
// (the zen brush circle) that closes as you watch. A vermilion hanko seal shows the state.
function rnd2(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function ensoArc(ctx, cx, cy, R, pct, maxW, ink, seed = 1) {
  const a0 = -Math.PI / 2 - 0.25, steps = Math.max(8, Math.round(260 * pct));
  // faint pencil guide for the unwatched part
  for (let i = 0; i < 90; i++) { const t = i / 90; if (t < pct) continue; const a = a0 + t * Math.PI * 2; rrect(ctx, cx + Math.cos(a) * R - 0.8, cy + Math.sin(a) * R - 0.8, 1.6, 1.6, 0.8, col(ink, 0.18)); }
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * pct, a = a0 + t * Math.PI * 2, k = i / steps;
    const w = maxW * (0.55 + 0.45 * Math.sin(Math.min(1, k * 1.4 + 0.15) * Math.PI)) * (k > 0.85 ? 1 - (k - 0.85) * 3.2 : 1) + rnd2(i + seed) * 1.6;
    const rr = R + (rnd2(i * 3 + seed) - 0.5) * 1.6;
    const e = new Path(); e.addEllipse(new Rect(cx + Math.cos(a) * rr - w / 2, cy + Math.sin(a) * rr - w / 2, w, w)); ctx.addPath(e);
    ctx.setFillColor(col(ink, 0.5 + rnd2(i * 7 + seed) * 0.25)); ctx.fillPath();
  }
  // dry-brush flecks at the tail
  const ta = a0 + pct * Math.PI * 2;
  for (let i = 0; i < 7; i++) { const a = ta - rnd2(i + seed * 9) * 0.25, rr = R + (rnd2(i * 5 + seed) - 0.5) * maxW; rrect(ctx, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 1.4, 1.4, 0.7, col(ink, 0.45)); }
}
function vtext(ctx, t, x, y, fs, color, font) { [...t].forEach((ch, i) => text(ctx, ch, x - fs, y + i * fs * 1.12, fs * 2, font || Font.boldSystemFont(fs), color, "center")); }
function hanko(ctx, x, y, sz, chars) {
  rrect(ctx, x, y, sz, sz, 5, col("#c8372d"));
  ctx.setStrokeColor(col("#f6e7d8", 0.9)); ctx.setLineWidth(1.5); const p = new Path(); p.addRoundedRect(new Rect(x + 3.5, y + 3.5, sz - 7, sz - 7), 3, 3); ctx.addPath(p); ctx.strokePath();
  if (chars.length === 1) text(ctx, chars, x, y + sz * 0.16, sz, Font.heavySystemFont(sz * 0.55), col("#f6e7d8"), "center");
  else { const fs = (sz - 12) / chars.length / 1.12; vtext(ctx, chars, x + sz / 2, y + 6, fs, col("#f6e7d8"), Font.heavySystemFont(fs)); }
}
async function drawEnso(c) {
  const PAPER = "#efe6d2", INK = "#1b1a1f", ctx = xlCtx(PAPER), info = heroInfo(c), st = heroStatus(c, info); await xlImages(c);
  const lg = await heroLogo(c), bd = c.backdrop ? await loadImage(c.backdrop) : null;
  for (let i = 0; i < 260; i++) rrect(ctx, rnd2(i) * XW, rnd2(i + 500) * XH, 6 + rnd2(i + 900) * 22, 0.7, 0.35, col("#b9a888", 0.12 + rnd2(i + 77) * 0.12)); // washi fibres
  // hanging scroll (kakejiku)
  const SX = 28, SW = 214, SY = 22, SH = XH - 44;
  rrect(ctx, SX, SY, SW, SH, 2, col("#26324a"));
  rrect(ctx, SX + 10, SY + 18, SW - 20, SH - 36, 1, col("#d9cdb3"));
  const IX = SX + 16, IY = SY + 24, IW = SW - 32, IH = SH - 48;
  if (bd) { ctx.drawImageInRect(cropTo(bd, IW, IH, 0.3), new Rect(IX, IY, IW, IH)); ctx.setFillColor(col("#26324a", 0.18)); ctx.fillRect(new Rect(IX, IY, IW, IH)); }
  vgrad(ctx, IX, IX + IW, IY + IH * 0.45, IY + IH, "#0d0d10", 0, 0.88);
  logoIn(ctx, lg, c.title, IX + 12, IY + IH - 74, IW - 24, 60, 26, "center");
  for (const ry of [SY - 6, SY + SH - 6]) { rrect(ctx, SX - 14, ry, SW + 28, 12, 6, col("#3a2418")); rrect(ctx, SX - 20, ry + 1, 10, 10, 5, col("#1d120c")); rrect(ctx, SX + SW + 10, ry + 1, 10, 10, 5, col("#1d120c")); }
  // the enso
  const CX = 410, CY = 168, R = 104;
  ensoArc(ctx, CX, CY, R, info.upNext ? 0.04 : Math.max(0.03, st.pct), 20, INK, 3);
  const big = info.watched ? "完" : info.upNext ? `${c.showEpisode}` : `${Math.round(info.pct * 100)}`;
  text(ctx, big, CX - 90, CY - (info.watched ? 56 : 44), 180, new Font("HiraMinProN-W6", info.watched ? 60 : 64), col(INK), "center");
  text(ctx, info.watched ? "FINISHED" : info.upNext ? "NEXT EPISODE" : "PERCENT WATCHED", CX - 90, CY + 28, 180, Font.heavySystemFont(8), col(INK, 0.55), "center");
  const tl = info.watched ? "見終わった" : info.upNext ? "次の話" : info.left ? `残り ${info.left}分` : "";
  text(ctx, tl, CX - 90, CY + 42, 180, new Font("HiraMinProN-W6", 13), col("#c8372d"), "center");
  hanko(ctx, CX + R - 18, CY + R - 30, 44, info.watched ? "済" : info.upNext ? "次" : "視聴中");
  // vertical caption, read top-down like a poem
  const where = c.type === "series" && c.showSeason != null ? `第${c.showSeason}期第${c.showEpisode}話` : "映画";
  vtext(ctx, where, 270, 40, 13, col(INK, 0.85), new Font("HiraMinProN-W6", 13));
  text(ctx, fit(subLine(c, info), 9.5, 220, 0.55), CX - 110, XH - 34, 220, Font.semiboldSystemFont(9.5), col(INK, 0.6), "center");
  // three small enso for the rest of the list
  const rows = (c.rows || []).slice(0, 3), RX = 540;
  rrect(ctx, RX - 22, 30, 1, XH - 60, 0, col(INK, 0.15));
  text(ctx, "ほかの作品 · ALSO", RX, 22, 160, Font.heavySystemFont(7.5), col(INK, 0.5));
  rows.forEach((r, i) => {
    const y = 40 + i * 104, cy = y + 46, rs = rowStatus(r);
    ensoArc(ctx, RX + 34, cy, 30, Math.max(0.03, rs.pct), 7, r.done ? "#c8372d" : INK, 11 + i * 7);
    text(ctx, r.done ? "済" : `${Math.round((r.pct || 0) * 100)}`, RX + 4, cy - 12, 60, new Font("HiraMinProN-W6", r.done ? 20 : 18), col(r.done ? "#c8372d" : INK), "center");
    logoIn(ctx, r._logo, r.title, RX + 76, cy - 30, 92, 40, 14);
    const lm0 = r.done ? null : r.line.match(/(?:(\d+)h )?(\d+)m left/);
    text(ctx, r.done ? "見終わった · done" : lm0 ? `残り ${lm0[1] ? lm0[1] + "時間" : ""}${lm0[2]}分` : "", RX + 76, cy + 14, 110, Font.boldSystemFont(8.5), col(INK, 0.6));
  });
  text(ctx, `${clock()} · v${VERSION}`, XW - 18 - 220, XH - 18, 220, Font.boldSystemFont(7.5), col(INK, 0.4), "right");
  return ctx.getImage();
}

// 10. COVER: your watch list as a magazine cover. Full-bleed backdrop, a huge serif masthead,
// cover lines for what you're watching, and "also in this issue" for the rest.
async function drawCover(c) {
  const RED = "#e3262b", ctx = xlCtx("#0d0c0c"), info = heroInfo(c), st = heroStatus(c, info); await xlImages(c);
  const lg = await heroLogo(c), bd = c.backdrop ? await loadImage(c.backdrop) : null;
  if (bd) ctx.drawImageInRect(cropTo(bd, XW, XH, 0.3), new Rect(0, 0, XW, XH));
  hgrad(ctx, 0, 330, 0, XH, "#000000", 0.7, 0); hgrad(ctx, XW - 260, XW, 0, XH, "#000000", 0, 0.82);
  vgrad(ctx, 0, XW, 0, 90, "#000000", 0.55, 0); vgrad(ctx, 0, XW, XH - 120, XH, "#000000", 0, 0.75);
  // masthead
  const d = new Date(), MON = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"][d.getMonth()];
  rrect(ctx, 22, 16, 150, 15, 0, col(RED));
  text(ctx, `THE WATCH ISSUE · ${MON.slice(0, 3)} ${d.getFullYear()}`, 22, 18.5, 150, Font.heavySystemFont(7.5), col("#ffffff"), "center");
  text(ctx, "NUVIO", 18, 26, 400, new Font("Didot-Bold", 82), col("#ffffff"));
  // cover star
  logoIn(ctx, lg, c.title, 24, 132, 260, 70, 40);
  const kick = info.watched ? "JUST FINISHED" : info.upNext ? "UP NEXT" : "NOW WATCHING";
  text(ctx, kick, 24, 210, 200, Font.heavySystemFont(9), col(RED));
  const line1 = info.watched ? "Finished it." : info.upNext ? `Episode ${c.showEpisode} awaits` : `${Math.round(info.pct * 100)}% in`;
  const line2 = info.watched ? ago(c.when) : info.upNext ? (c.epTitle || "Ready when you are") : info.left ? `and only ${hm(info.left)} to go` : "";
  text(ctx, line1, 24, 224, 300, new Font("Didot-Bold", 40), col("#ffffff"));
  text(ctx, line2, 24, 272, 300, new Font("Georgia-Italic", 15), col("#ffffff", 0.9));
  // thin progress rule like a page edge
  rrect(ctx, 24, 300, 250, 2, 1, col("#ffffff", 0.25)); rrect(ctx, 24, 300, 250 * st.pct, 2, 1, col(RED));
  text(ctx, fit(subLine(c, info), 9, 260, 0.55), 24, 310, 260, Font.semiboldSystemFont(9), col("#ffffff", 0.65));
  // also in this issue
  const RX = XW - 214, rows = (c.rows || []).slice(0, 3);
  text(ctx, "ALSO IN THIS ISSUE", RX, 30, 200, Font.heavySystemFont(8.5), col(RED));
  rrect(ctx, RX, 44, 190, 1, 0, col("#ffffff", 0.3));
  rows.forEach((r, i) => {
    const y = 56 + i * 82;
    text(ctx, `${12 + i * 9}`, RX, y, 30, new Font("Didot-Bold", 22), col("#ffffff", 0.35));
    logoIn(ctx, r._logo, r.title, RX + 34, y, 150, 34, 16);
    const lm0 = r.done ? null : r.line.match(/(?:(\d+)h )?(\d+)m left/);
    const cl = r.done ? "Finished — and loved it?" : `${Math.round((r.pct || 0) * 100)}% in, ${lm0 ? (lm0[1] ? lm0[1] + "h " : "") + lm0[2] + "m" : "a bit"} to go`;
    text(ctx, cl, RX + 34, y + 40, 170, new Font("Georgia-Italic", 11), col(r.done ? "#ffd7d7" : "#ffffff", 0.9));
    rrect(ctx, RX + 34, y + 58, 150, 2, 1, col("#ffffff", 0.2)); rrect(ctx, RX + 34, y + 58, 150 * (r.done ? 1 : r.pct || 0), 2, 1, col(r.done ? "#ffffff" : RED));
  });
  // barcode + issue line
  const bx = XW - 120, by = XH - 52;
  rrect(ctx, bx - 6, by - 6, 104, 44, 2, col("#ffffff"));
  for (let i = 0; i < 30; i++) rrect(ctx, bx + i * 3.1, by, rnd2(i + 4) > 0.5 ? 1.8 : 0.9, 24, 0, col("#000000"));
  text(ctx, `v${VERSION} · ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`, bx - 6, by + 26, 104, Font.boldSystemFont(7), col("#000000"), "center");
  return ctx.getImage();
}


// 11. KANJI: anime title-card. Red-graded backdrop, giant vertical kanji down the right edge,
// bold condensed numbers, and progress as a katana whose blade glows red as you watch.
function glowText(ctx, t, x, y, w, font, color, align = "left", a = 0.22) {
  for (const [dx, dy] of [[-1.2, 0], [1.2, 0], [0, -1.2], [0, 1.2]]) text(ctx, t, x + dx, y + dy, w, font, col(color, a), align);
  text(ctx, t, x, y, w, font, col(color), align);
}
function katanaBar(ctx, x, y, w, pct, red) {
  const HW = 78, gx = x + HW, bx = gx + 10, bw = w - HW - 10 - 16;
  // handle: dark wrap with gold diamonds, pommel
  rrect(ctx, x, y - 6, HW, 12, 4, col("#16120f"));
  for (let i = 0; i < 8; i++) { const cx = x + 8 + i * 8.6, p = new Path(); p.move(new Point(cx, y - 4)); p.addLine(new Point(cx + 3.2, y)); p.addLine(new Point(cx, y + 4)); p.addLine(new Point(cx - 3.2, y)); p.closeSubpath(); ctx.addPath(p); ctx.setFillColor(col("#c9a24a")); ctx.fillPath(); }
  rrect(ctx, x - 4, y - 7, 6, 14, 2, col("#c9a24a"));
  // guard
  const g = new Path(); g.addEllipse(new Rect(gx - 2, y - 13, 12, 26)); ctx.addPath(g); ctx.setFillColor(col("#c9a24a")); ctx.fillPath();
  const g2 = new Path(); g2.addEllipse(new Rect(gx + 1, y - 9, 6, 18)); ctx.addPath(g2); ctx.setFillColor(col("#6d5523")); ctx.fillPath();
  // blade (steel), then the watched part glowing red
  const blade = (len, color, a, grow = 0) => { const p = new Path(); p.move(new Point(bx, y - 4 - grow)); p.addLine(new Point(bx + len, y - 4 - grow)); p.addLine(new Point(bx + len + (len >= bw ? 16 : 0), y + 1)); p.addLine(new Point(bx + len, y + 3 + grow)); p.addLine(new Point(bx, y + 3 + grow)); p.closeSubpath(); ctx.addPath(p); ctx.setFillColor(col(color, a)); ctx.fillPath(); };
  blade(bw, "#8d9199", 0.55); rrect(ctx, bx, y - 4, bw, 1.2, 0.6, col("#ffffff", 0.55));
  const L = bw * Math.max(0, Math.min(1, pct));
  if (L > 0) { blade(L, red, 0.18, 4); blade(L, red, 0.3, 2); blade(L, red, 1, 0); rrect(ctx, bx, y - 4, L, 1.2, 0.6, col("#ffd2d2", 0.9)); }
  return { bx, bw };
}
function slantCard(ctx, x, y, w, h, sk, fill) { const p = new Path(); p.move(new Point(x + sk, y)); p.addLine(new Point(x + w, y)); p.addLine(new Point(x + w - sk, y + h)); p.addLine(new Point(x, y + h)); p.closeSubpath(); ctx.addPath(p); ctx.setFillColor(fill); ctx.fillPath(); }
async function drawKanji(c) {
  const RED = "#ff2a2a", ctx = xlCtx("#060506"), info = heroInfo(c), st = heroStatus(c, info); await xlImages(c);
  const lg = await heroLogo(c), bd = c.backdrop ? await loadImage(c.backdrop) : null;
  if (bd) { ctx.drawImageInRect(cropTo(bd, XW, XH, 0.3), new Rect(0, 0, XW, XH)); ctx.setFillColor(col("#000000", 0.5)); ctx.fillRect(new Rect(0, 0, XW, XH)); ctx.setFillColor(col("#7a0008", 0.3)); ctx.fillRect(new Rect(0, 0, XW, XH)); }
  hgrad(ctx, 0, 460, 0, XH, "#060506", 0.95, 0); vgrad(ctx, 0, XW, XH - 110, XH, "#060506", 0, 0.95);
  // giant vertical kanji
  const kj = info.watched ? "完了" : info.upNext ? "次回" : "視聴中", fs = kj.length === 2 ? 118 : 96;
  [...kj].forEach((ch, i) => text(ctx, ch, XW - 132, 6 + i * fs * 1.02, 128, Font.heavySystemFont(fs), col(RED, 0.92), "center"));
  rrect(ctx, XW - 142, 18, 2, XH - 36, 1, col(RED, 0.6));
  // tags
  rrect(ctx, 24, 20, 56, 16, 2, col(RED));
  text(ctx, "NUVIO", 24, 22.5, 56, Font.heavySystemFont(9), col("#ffffff"), "center");
  const where = c.type === "series" && c.showSeason != null ? `第${c.showEpisode}話 · S${c.showSeason} E${c.showEpisode}` : "映画 · FILM";
  text(ctx, where, 88, 22, 260, Font.heavySystemFont(9.5), col("#ffffff", 0.85));
  logoIn(ctx, lg, c.title, 24, 46, 300, 82, 52);
  // numbers
  const big = info.watched ? "DONE" : info.upNext ? `E${c.showEpisode}` : `${Math.round(info.pct * 100)}%`;
  glowText(ctx, big, 22, 134, 220, COND(72), "#ffffff");
  const nx = 250;
  rrect(ctx, nx - 14, 150, 2, 58, 1, col(RED));
  text(ctx, info.watched ? "FINISHED" : info.upNext ? "UP NEXT" : "WATCHED", nx, 152, 200, Font.heavySystemFont(10), col(RED));
  text(ctx, info.watched ? ago(c.when).toUpperCase() : info.left ? `${hm(info.left).toUpperCase()} LEFT` : "READY", nx, 166, 220, COND(24), col("#ffffff"));
  text(ctx, info.watched ? "見終わった" : info.left ? `残り ${info.left}分` : "", nx, 194, 200, Font.heavySystemFont(10), col(RED, 0.9));
  // katana progress
  katanaBar(ctx, 30, 232, 560, st.pct, RED);
  text(ctx, fit(subLine(c, info), 9.5, 300, 0.55), 26, 246, 320, Font.semiboldSystemFont(9.5), col("#ffffff", 0.55));
  // other titles: slanted cards
  const rows = (c.rows || []).slice(0, 3), cw = 188, ch = 62, cy = XH - ch - 16;
  rows.forEach((r, i) => {
    const x = 18 + i * (cw + 8), rs = rowStatus(r);
    slantCard(ctx, x, cy, cw, ch, 14, col("#141114", 0.92));
    slantCard(ctx, x + 14 - 3, cy, 4, ch, 0, col(r.done ? "#ffffff" : RED));
    logoIn(ctx, r._logo, r.title, x + 22, cy + 8, 96, 30, 14);
    text(ctx, r.done ? "✓" : `${Math.round((r.pct || 0) * 100)}%`, x + cw - 80, cy + 8, 62, COND(24), col(r.done ? "#ffffff" : RED), "right");
    const lm0 = r.done ? null : r.line.match(/(?:(\d+)h )?(\d+)m left/);
    text(ctx, r.done ? "FINISHED" : lm0 ? `${lm0[1] ? lm0[1] + "H " : ""}${lm0[2]}M LEFT` : "", x + 22, cy + 42, 120, Font.heavySystemFont(8), col("#ffffff", 0.7));
    rrect(ctx, x + 20, cy + ch - 7, cw - 44, 2.5, 1, col("#ffffff", 0.15)); rrect(ctx, x + 20, cy + ch - 7, (cw - 44) * rs.pct, 2.5, 1, col(r.done ? "#ffffff" : RED));
  });
  text(ctx, `${clock()} · v${VERSION}`, XW - 160 - 240, 22, 240, Font.boldSystemFont(8), col("#ffffff", 0.4), "right");
  return ctx.getImage();
}

// 12. HUD: a dark sci-fi heads-up display. Scanlined live feed, a segmented ring gauge, monospaced
// readouts counting down, and your queue as segmented bars. Red + cyan neon on black.
async function drawHud(c) {
  const RED = "#ff3040", CY = "#39e1ff", ctx = xlCtx("#04060a"), info = heroInfo(c), st = heroStatus(c, info); await xlImages(c);
  const lg = await heroLogo(c), bd = c.backdrop ? await loadImage(c.backdrop) : null, MONO = (n) => new Font("Menlo-Bold", n);
  for (let x = 0; x < XW; x += 24) rrect(ctx, x, 0, 0.6, XH, 0, col(CY, 0.05));
  for (let y = 0; y < XH; y += 24) rrect(ctx, 0, y, XW, 0.6, 0, col(CY, 0.05));
  text(ctx, "NUVIO // WATCH.SYS", 20, 14, 300, MONO(10), col(CY));
  text(ctx, `${clock()} · v${VERSION}`, XW - 20 - 260, 15, 260, MONO(8.5), col("#ffffff", 0.45), "right");
  // live feed viewport
  const VX = 20, VY = 36, VW = 392, VH = XH - 56;
  if (bd) { ctx.drawImageInRect(cropTo(bd, VW, VH, 0.3), new Rect(VX, VY, VW, VH)); ctx.setFillColor(col("#04060a", 0.35)); ctx.fillRect(new Rect(VX, VY, VW, VH)); }
  for (let y = VY; y < VY + VH; y += 3) rrect(ctx, VX, y, VW, 1, 0, col("#000000", 0.28));
  vgrad(ctx, VX, VX + VW, VY + VH * 0.5, VY + VH, "#04060a", 0, 0.92);
  const br = (x, y, dx, dy, color) => { rrect(ctx, dx > 0 ? x : x - 18, y - 1.5, 18, 3, 0, col(color)); rrect(ctx, x - 1.5, dy > 0 ? y : y - 18, 3, 18, 0, col(color)); };
  br(VX, VY, 1, 1, CY); br(VX + VW, VY, -1, 1, CY); br(VX, VY + VH, 1, -1, CY); br(VX + VW, VY + VH, -1, -1, CY);
  const e = new Path(); e.addEllipse(new Rect(VX + 14, VY + 14, 8, 8)); ctx.addPath(e); ctx.setFillColor(col(RED)); ctx.fillPath();
  text(ctx, info.watched ? "FEED ENDED" : "LIVE FEED", VX + 28, VY + 12.5, 160, MONO(9), col(info.watched ? "#ffffff" : RED));
  logoIn(ctx, lg, c.title, VX + 18, VY + VH - 96, VW - 140, 60, 36);
  text(ctx, fit(subLine(c, info), 9, VW - 40, 0.6), VX + 18, VY + VH - 30, VW - 30, MONO(9), col("#ffffff", 0.7));
  // ring gauge
  const gx = 500, gy = 116, R = 58, N = 48, filled = Math.round(N * st.pct);
  for (let i = 0; i < N; i++) {
    const a = -Math.PI / 2 + (i + 0.5) * (Math.PI * 2 / N), on = i < filled;
    for (let k = 0; k < 4; k++) { const rr = R - 9 + k * 4, p = new Path(); p.addEllipse(new Rect(gx + Math.cos(a) * rr - 2.2, gy + Math.sin(a) * rr - 2.2, 4.4, 4.4)); ctx.addPath(p); ctx.setFillColor(col(on ? RED : "#ffffff", on ? 0.95 : 0.08)); ctx.fillPath(); }
  }
  const pg = new Path(); pg.addEllipse(new Rect(gx - R + 18, gy - R + 18, (R - 18) * 2, (R - 18) * 2)); ctx.addPath(pg); ctx.setStrokeColor(col(CY, 0.35)); ctx.setLineWidth(1); ctx.strokePath();
  const big = info.watched ? "100" : info.upNext ? `E${c.showEpisode}` : `${Math.round(info.pct * 100)}`;
  glowText(ctx, big, gx - 50, gy - 24, 100, COND(38), "#ffffff", "center");
  text(ctx, info.upNext ? "NEXT EP" : "% SYNC", gx - 50, gy + 16, 100, MONO(8), col(CY), "center");
  // readouts
  const RX = 580, rd = (label, val, y, color = "#ffffff", fs = 15) => { text(ctx, label, RX, y, 140, MONO(7.5), col(CY, 0.8)); text(ctx, val, RX, y + 11, 140, MONO(fs), col(color)); };
  const left = info.watched ? "00:00:00" : c.duration > 0 ? tc(c.duration - c.position) : "--:--:--";
  rd("T-MINUS", left, 58, info.watched ? "#ffffff" : RED, 17);
  rd("RUNTIME", c.duration > 0 ? tc(c.duration) : "--", 96);
  rd("STATUS", info.watched ? "■ COMPLETE" : info.upNext ? "▶ QUEUED" : "▶ PLAYING", 134, info.watched ? CY : RED, 13);
  // queue
  const QY = 200, rows = (c.rows || []).slice(0, 3);
  text(ctx, "QUEUE", 428, QY - 6, 80, MONO(8.5), col(CY));
  rrect(ctx, 470, QY - 1, XW - 20 - 470, 0.8, 0, col(CY, 0.35));
  rows.forEach((r, i) => {
    const y = QY + 12 + i * 46, rs = rowStatus(r), seg = 14, on = Math.round(seg * rs.pct);
    text(ctx, `0${i + 1}`, 428, y + 8, 24, MONO(10), col(CY, 0.8));
    logoIn(ctx, r._logo, r.title, 454, y, 104 > 0 ? 100 : 0, 28, 14);
    for (let k = 0; k < seg; k++) rrect(ctx, 570 + k * 9, y + 6, 6.5, 12, 1, col(k < on ? (r.done ? CY : RED) : "#ffffff", k < on ? 0.95 : 0.1));
    const lm0 = r.done ? null : r.line.match(/(?:(\d+)h )?(\d+)m left/);
    text(ctx, r.done ? "COMPLETE" : `${String(Math.round((r.pct || 0) * 100)).padStart(2, "0")}% · T-${lm0 ? `${lm0[1] || 0}:${String(lm0[2]).padStart(2, "0")}` : "--"}`, 570, y + 22, 140, MONO(7.5), col(r.done ? CY : "#ffffff", 0.7));
  });
  return ctx.getImage();
}


// ---- shared bits for the clean dark set ----
function leftOf(r) { const m = r.done ? null : (r.line || "").match(/(?:(\d+)h )?(\d+)m left/); return m ? (m[1] ? `${m[1]}h ${m[2]}m left` : `${m[2]} min left`) : ""; }
function poly(ctx, pts, fill) { const p = new Path(); p.move(new Point(pts[0][0], pts[0][1])); pts.slice(1).forEach(([x, y]) => p.addLine(new Point(x, y))); p.closeSubpath(); ctx.addPath(p); ctx.setFillColor(fill); ctx.fillPath(); }
function ring(ctx, cx, cy, R, r, a0, a1, fill) {   // donut wedge between angles (radians)
  const n = Math.max(4, Math.ceil(Math.abs(a1 - a0) / 0.04)), pts = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]); }
  for (let i = n; i >= 0; i--) { const a = a0 + (a1 - a0) * i / n; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  poly(ctx, pts, fill);
}
function pill(ctx, x, y, t, fs, bg, fg, padX = 14, h = 0) { const w = estW(t, fs, 0.6) + padX * 2, hh = h || fs + 14; rrect(ctx, x, y, w, hh, hh / 2, col(bg)); text(ctx, t, x, y + (hh - fs) / 2 - 1.5, w, Font.heavySystemFont(fs), col(fg), "center"); return w; }
function playTri(ctx, x, y, s, color) { poly(ctx, [[x, y], [x + s * 0.9, y + s / 2], [x, y + s]], col(color)); }
function heroLines(c, info) {
  const pctN = Math.round(info.pct * 100);
  return {
    kick: info.watched ? "JUST WATCHED" : info.upNext ? "UP NEXT" : "CONTINUE WATCHING",
    big: info.watched ? "✓" : info.upNext ? `E${c.showEpisode}` : `${pctN}%`,
    sub: info.watched ? `Finished ${ago(c.when)}` : info.upNext ? (c.epTitle || `Episode ${c.showEpisode}`) : info.left ? `${hm(info.left)} left` : "",
    btn: info.watched ? "Watch again" : info.upNext ? `Play E${c.showEpisode}` : "Resume",
  };
}

// 13. CINEMA: clean streaming-app hero. Full-bleed backdrop, big logo, a Resume pill and a thin
// bar; your other titles as backdrop cards along the bottom right.
async function drawCinema(c) {
  const ctx = xlCtx("#000000"), info = heroInfo(c), st = heroStatus(c, info), L = heroLines(c, info); await xlImages(c);
  const lg = await heroLogo(c);
  if (c._bd) ctx.drawImageInRect(cropTo(c._bd, XW, XH, 0.3), new Rect(0, 0, XW, XH));
  hgrad(ctx, 0, 480, 0, XH, "#000000", 0.9, 0); vgrad(ctx, 0, XW, 140, XH, "#000000", 0, 0.96); vgrad(ctx, 0, XW, 0, 60, "#000000", 0.5, 0);
  text(ctx, L.kick.split("").join(" "), 28, 22, 360, Font.heavySystemFont(8.5), col("#ffffff", 0.7));
  text(ctx, `${clock()} · v${VERSION}`, XW - 26 - 240, 22, 240, Font.boldSystemFont(8), col("#ffffff", 0.45), "right");
  logoIn(ctx, lg, c.title, 28, 44, 290, 92, 56);
  text(ctx, fit(subLine(c, info), 11, 320, 0.55), 28, 146, 340, Font.semiboldSystemFont(11), col("#ffffff", 0.75));
  // resume pill + bar
  const bw = pill(ctx, 28, 172, `     ${L.btn}`, 12, "#ffffff", "#000000", 16, 32);
  playTri(ctx, 44, 182, 12, "#000000");
  if (!info.watched && !info.upNext) {
    rrect(ctx, 28 + bw + 16, 186, 150, 4, 2, col("#ffffff", 0.25)); rrect(ctx, 28 + bw + 16, 186, 150 * st.pct, 4, 2, col("#ffffff"));
    text(ctx, L.sub, 28 + bw + 16, 194, 200, Font.semiboldSystemFont(10), col("#ffffff", 0.75));
  } else text(ctx, L.sub, 28 + bw + 16, 181, 260, Font.semiboldSystemFont(11), col("#ffffff", 0.8));
  // cards
  const rows = (c.rows || []).slice(0, 3), cw = 156, ch = 88, gap = 10, x0 = XW - 24 - 3 * cw - 2 * gap, cy = 236;
  rows.forEach((r, i) => {
    const x = x0 + i * (cw + gap), rs = rowStatus(r);
    if (r._bd) ctx.drawImageInRect(cropTo(r._bd, cw, ch, 0.3), new Rect(x, cy, cw, ch)); else rrect(ctx, x, cy, cw, ch, 8, col("#1b1b1f"));
    vgrad(ctx, x, x + cw, cy + 20, cy + ch, "#000000", 0.1, 0.85);
    logoIn(ctx, r._logo, r.title, x + 12, cy + 18, cw - 24, 40, 16, "center");
    rrect(ctx, x, cy + ch - 4, cw, 4, 0, col("#ffffff", 0.2)); rrect(ctx, x, cy + ch - 4, cw * rs.pct, 4, 0, col(r.done ? "#ffffff" : ACCENT));
    text(ctx, r.done ? "✓ Watched" : `${Math.round((r.pct || 0) * 100)}% · ${leftOf(r)}`, x, cy + ch + 7, cw, Font.semiboldSystemFont(9.5), col("#ffffff", 0.7));
  });
  return ctx.getImage();
}

// 14. PLAYER: the screen you'd see if you paused it. Big scrubber along the bottom with a
// preview frame floating above your exact spot, elapsed and remaining time.
async function drawPlayer(c) {
  const ctx = xlCtx("#000000"), info = heroInfo(c), st = heroStatus(c, info), L = heroLines(c, info); await xlImages(c);
  const lg = await heroLogo(c);
  if (c._bd) { ctx.drawImageInRect(cropTo(c._bd, XW, XH, 0.3), new Rect(0, 0, XW, XH)); ctx.setFillColor(col("#000000", 0.35)); ctx.fillRect(new Rect(0, 0, XW, XH)); }
  hgrad(ctx, 0, 420, 0, XH, "#000000", 0.75, 0); vgrad(ctx, 0, XW, XH - 140, XH, "#000000", 0, 0.92); vgrad(ctx, 0, XW, 0, 70, "#000000", 0.6, 0);
  // top bar
  rrect(ctx, 26, 20, 3.5, 12, 1, col("#ffffff")); rrect(ctx, 32, 20, 3.5, 12, 1, col("#ffffff"));
  text(ctx, info.watched ? "ENDED" : "PAUSED", 44, 20, 120, Font.heavySystemFont(10), col("#ffffff"));
  text(ctx, `${clock()} · v${VERSION}`, XW - 26 - 240, 21, 240, Font.boldSystemFont(8), col("#ffffff", 0.5), "right");
  logoIn(ctx, lg, c.title, 28, 52, 270, 86, 52);
  text(ctx, fit(subLine(c, info), 11, 320, 0.55), 28, 146, 340, Font.semiboldSystemFont(11), col("#ffffff", 0.75));
  // big play button
  const px = 28, py = 176;
  const e = new Path(); e.addEllipse(new Rect(px, py, 44, 44)); ctx.addPath(e); ctx.setFillColor(col("#ffffff")); ctx.fillPath();
  playTri(ctx, px + 17, py + 13, 18, "#000000");
  text(ctx, L.btn, px + 56, py + 6, 200, Font.heavySystemFont(14), col("#ffffff"));
  text(ctx, L.sub, px + 56, py + 25, 220, Font.semiboldSystemFont(10.5), col("#ffffff", 0.7));
  // scrubber
  const SX = 28, SW = XW - 56, SY = XH - 30, p = st.pct, kx = SX + SW * p;
  rrect(ctx, SX, SY - 2.5, SW, 5, 2.5, col("#ffffff", 0.25));
  rrect(ctx, SX, SY - 2.5, Math.max(5, SW * p), 5, 2.5, col(ACCENT));
  const k = new Path(); k.addEllipse(new Rect(kx - 8, SY - 8, 16, 16)); ctx.addPath(k); ctx.setFillColor(col(ACCENT)); ctx.fillPath();
  const dur = c.duration || 0, pos = info.watched ? dur : c.position || 0;
  text(ctx, dur ? tc(pos) : "", SX, SY + 8, 120, Font.heavySystemFont(9), col("#ffffff", 0.85));
  text(ctx, dur ? `-${tc(dur - pos)}` : "", SX + SW - 120, SY + 8, 120, Font.heavySystemFont(9), col("#ffffff", 0.85), "right");
  // preview frame above the knob
  if (c._bd && !info.watched) {
    const fw = 128, fh = 72, fx = Math.max(SX, Math.min(SX + SW - fw, kx - fw / 2)), fy = SY - 22 - fh;
    rrect(ctx, fx - 2, fy - 2, fw + 4, fh + 4, 4, col("#ffffff"));
    ctx.drawImageInRect(cropTo(c._bd, fw, fh, 0.35), new Rect(fx, fy, fw, fh));
    text(ctx, dur ? tc(pos) : `${Math.round(p * 100)}%`, fx, fy + fh - 16, fw, Font.heavySystemFont(9), col("#ffffff"), "center");
    poly(ctx, [[kx - 6, fy + fh + 2], [kx + 6, fy + fh + 2], [kx, fy + fh + 9]], col("#ffffff"));
  }
  // more in your list
  const rows = (c.rows || []).slice(0, 3), RX = XW - 220;
  text(ctx, "Y O U R   L I S T", RX, 52, 200, Font.heavySystemFont(8), col("#ffffff", 0.6));
  rows.forEach((r, i) => {
    const y = 70 + i * 54, rs = rowStatus(r);
    rrect(ctx, RX - 10, y - 4, 206, 48, 8, col("#000000", 0.45));
    logoIn(ctx, r._logo, r.title, RX, y, 96, 28, 14);
    text(ctx, r.done ? "✓" : `${Math.round((r.pct || 0) * 100)}%`, RX + 120, y + 2, 66, COND(20), col(r.done ? "#ffffff" : ACCENT), "right");
    text(ctx, r.done ? "Watched" : leftOf(r), RX, y + 30, 120, Font.semiboldSystemFont(8.5), col("#ffffff", 0.65));
    rrect(ctx, RX + 100, y + 34, 86, 3, 1.5, col("#ffffff", 0.2)); rrect(ctx, RX + 100, y + 34, 86 * rs.pct, 3, 1.5, col(r.done ? "#ffffff" : ACCENT));
  });
  return ctx.getImage();
}

// 15. SUN: flat and solid. Black, a huge red donut that bleeds off the edge and fills as you
// watch, giant condensed number in the middle, nothing else in the way.
async function drawSun(c) {
  const RED = "#ff2a2a", ctx = xlCtx("#000000"), info = heroInfo(c), st = heroStatus(c, info), L = heroLines(c, info); await xlImages(c);
  const lg = await heroLogo(c);
  const cx = 560, cy = 182, R = 158, r = 108, p = Math.max(0.002, st.pct);
  ring(ctx, cx, cy, R, r, -Math.PI / 2, Math.PI * 1.5, col("#2a0708"));
  ring(ctx, cx, cy, R, r, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2, col(RED));
  const tip = -Math.PI / 2 + p * Math.PI * 2;
  if (!info.watched) rrect(ctx, cx + Math.cos(tip) * (r - 4) - 0, cy + Math.sin(tip) * (r - 4), 0, 0, 0, col(RED));
  text(ctx, L.big, cx - 110, cy - 58, 220, COND(info.watched ? 100 : 92), col("#ffffff"), "center");
  text(ctx, info.watched ? "WATCHED" : info.upNext ? "UP NEXT" : info.left ? `${hm(info.left).toUpperCase()} LEFT` : "", cx - 110, cy + 42, 220, Font.heavySystemFont(11), col(RED), "center");
  // left column
  rrect(ctx, 28, 26, 28, 4, 2, col(RED));
  text(ctx, L.kick.split("").join(" "), 28, 36, 300, Font.heavySystemFont(8.5), col("#ffffff", 0.75));
  logoIn(ctx, lg, c.title, 28, 56, 300, 92, 56);
  text(ctx, fit(subLine(c, info), 11, 320, 0.55), 28, 156, 330, Font.semiboldSystemFont(11), col("#ffffff", 0.6));
  const rows = (c.rows || []).slice(0, 3);
  rows.forEach((rw, i) => {
    const y = 196 + i * 48, rs = rowStatus(rw);
    rrect(ctx, 28, y, 330, 40, 8, col("#111112"));
    rrect(ctx, 28, y, 4, 40, 2, col(rw.done ? "#ffffff" : RED));
    logoIn(ctx, rw._logo, rw.title, 42, y + 6, 110, 28, 14);
    text(ctx, rw.done ? "WATCHED" : leftOf(rw).toUpperCase(), 164, y + 14, 110, Font.heavySystemFont(8.5), col("#ffffff", 0.6));
    text(ctx, rw.done ? "✓" : `${Math.round((rw.pct || 0) * 100)}%`, 280, y + 7, 66, COND(22), col(rw.done ? "#ffffff" : RED), "right");
  });
  text(ctx, `${clock()} · v${VERSION}`, XW - 18 - 200, XH - 18, 200, Font.boldSystemFont(7.5), col("#ffffff", 0.35), "right");
  return ctx.getImage();
}

// 16. DECK: your list as a stack of poster cards, the current one on top. Big number and bar
// beside it; the cards behind dim the further back they are.
async function drawDeck(c) {
  const ctx = xlCtx("#050505"), info = heroInfo(c), st = heroStatus(c, info), L = heroLines(c, info); await xlImages(c);
  const lg = await heroLogo(c);
  if (c._bd) { ctx.drawImageInRect(cropTo(c._bd, XW, XH, 0.3), new Rect(0, 0, XW, XH)); ctx.setFillColor(col("#050505", 0.82)); ctx.fillRect(new Rect(0, 0, XW, XH)); }
  const rows = (c.rows || []).slice(0, 3), PW = 168, PH = 252, PX = 34, PY = 54;
  // back cards (furthest first)
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i], off = (i + 1) * 34, sh = (i + 1) * 12, x = PX + off, y = PY - sh / 2 + 6, w = PW - sh * 0.6, h = PH - sh;
    rrect(ctx, x - 1, y - 1, w + 2, h + 2, 10, col("#000000", 0.6));
    if (r._img) ctx.drawImageInRect(r._img, new Rect(x, y, w, h)); else rrect(ctx, x, y, w, h, 10, col("#1a1a1c"));
    ctx.setFillColor(col("#050505", 0.25 + i * 0.18)); ctx.fillRect(new Rect(x, y, w, h));
    rrect(ctx, x, y + h - 4, w, 4, 0, col("#ffffff", 0.2)); rrect(ctx, x, y + h - 4, w * rowStatus(r).pct, 4, 0, col(r.done ? "#ffffff" : ACCENT));
  }
  rrect(ctx, PX - 3, PY - 3, PW + 6, PH + 6, 12, col("#000000", 0.7));
  if (c._poster) ctx.drawImageInRect(c._poster, new Rect(PX, PY, PW, PH)); else if (c._bd) ctx.drawImageInRect(cropTo(c._bd, PW, PH, 0.3), new Rect(PX, PY, PW, PH));
  rrect(ctx, PX, PY + PH - 5, PW, 5, 0, col("#ffffff", 0.25)); rrect(ctx, PX, PY + PH - 5, PW * st.pct, 5, 0, col(info.watched ? "#ffffff" : ACCENT));
  // right side
  const RX = 370;
  text(ctx, L.kick.split("").join(" "), RX, 30, 330, Font.heavySystemFont(8.5), col(ACCENT));
  logoIn(ctx, lg, c.title, RX, 46, 320, 80, 48);
  text(ctx, fit(subLine(c, info), 11, 330, 0.55), RX, 132, 340, Font.semiboldSystemFont(11), col("#ffffff", 0.65));
  text(ctx, L.big, RX - 3, 146, 220, COND(62), col("#ffffff"));
  text(ctx, L.sub.toUpperCase(), RX, 214, 320, Font.heavySystemFont(11), col("#ffffff", 0.85));
  rrect(ctx, RX, 236, XW - 28 - RX, 6, 3, col("#ffffff", 0.18)); rrect(ctx, RX, 236, (XW - 28 - RX) * st.pct, 6, 3, col(info.watched ? "#ffffff" : ACCENT));
  text(ctx, "IN THE STACK", RX, 258, 200, Font.heavySystemFont(8), col("#ffffff", 0.5));
  rows.forEach((r, i) => {
    const x = RX + i * 112, y = 274;
    logoIn(ctx, r._logo, r.title, x, y, 96, 30, 13);
    text(ctx, r.done ? "✓ Watched" : `${Math.round((r.pct || 0) * 100)}% · ${leftOf(r)}`, x, y + 38, 108, Font.semiboldSystemFont(8.5), col("#ffffff", 0.7));
  });
  text(ctx, `${clock()} · v${VERSION}`, XW - 24 - 200, 30, 200, Font.boldSystemFont(7.5), col("#ffffff", 0.35), "right");
  return ctx.getImage();
}

// 17. SLASH XL: the iPhone medium you liked, scaled up. Backdrop on the left, a red diagonal cut,
// dark panel on the right with the rest of your list stepping down the cut, barcode progress.
async function drawSlashXL(c) {
  const ctx = xlCtx("#0b0b0c"), info = heroInfo(c), st = heroStatus(c, info), L = heroLines(c, info); await xlImages(c);
  const lg = await heroLogo(c);
  if (c._bd) ctx.drawImageInRect(cropTo(c._bd, 470, XH, 0.3), new Rect(0, 0, 470, XH));
  hgrad(ctx, 0, 330, 0, XH, "#000000", 0.82, 0); vgrad(ctx, 0, 470, XH - 150, XH, "#000000", 0, 0.92);
  const T = 470, B = 360; // cut x at top and bottom
  poly(ctx, [[T, 0], [XW, 0], [XW, XH], [B, XH]], col("#0b0b0c"));
  poly(ctx, [[T - 7, 0], [T, 0], [B, XH], [B - 7, XH]], col(ACCENT));
  // hero
  text(ctx, L.kick.split("").join(" "), 26, 24, 300, Font.heavySystemFont(8.5), col("#ffffff", 0.8));
  logoIn(ctx, lg, c.title, 26, 42, 280, 88, 52);
  text(ctx, fit(subLine(c, info), 11, 300, 0.55), 26, 136, 320, Font.semiboldSystemFont(11), col("#ffffff", 0.75));
  text(ctx, L.big, 22, 214, 220, COND(84), col("#ffffff"));
  text(ctx, L.sub.toUpperCase(), 26, 306, 280, Font.heavySystemFont(11), col("#ffffff", 0.9));
  barcode(ctx, 26, XH - 18, 300, st.pct, 52);
  // right list stepping down the cut
  const edge = (y) => T + (B - T) * (y / XH);
  text(ctx, "R E C E N T", edge(30) + 26, 22, 200, Font.heavySystemFont(9), col(ACCENT));
  (c.rows || []).slice(0, 3).forEach((r, i) => {
    const y = 48 + i * 100, x = edge(y + 40) + 24, rs = rowStatus(r), w = XW - 22 - x;
    if (r._img) { rrect(ctx, x - 1, y - 1, 58, 86, 6, col("#000000")); ctx.drawImageInRect(r._img, new Rect(x, y, 56, 84)); }
    logoIn(ctx, r._logo, r.title, x + 68, y + 4, w - 70, 34, 15);
    text(ctx, r.done ? "✓" : `${Math.round((r.pct || 0) * 100)}%`, x + 68, y + 42, 80, COND(22), col(r.done ? "#ffffff" : ACCENT));
    text(ctx, r.done ? "WATCHED" : leftOf(r).toUpperCase(), x + 118, y + 50, w - 120, Font.heavySystemFont(8), col("#ffffff", 0.6));
    rrect(ctx, x + 68, y + 76, w - 70, 3, 1.5, col("#ffffff", 0.18)); rrect(ctx, x + 68, y + 76, (w - 70) * rs.pct, 3, 1.5, col(r.done ? "#ffffff" : ACCENT));
  });
  text(ctx, `${clock()} · v${VERSION}`, XW - 20 - 200, XH - 18, 200, Font.boldSystemFont(7.5), col("#ffffff", 0.35), "right");
  return ctx.getImage();
}


// ---- designs tuned to a dusk desktop (navy sky, teal haze, sunset orange, brushed steel) ----
const DUSK = { sky: "#0a1621", haze: "#1d3a4a", sun: "#ff8a3d", gold: "#ffc36b", steel: "#c9d3da" };
const DIN = (n) => new Font("DINCondensed-Bold", n), DINA = (n) => new Font("DINAlternate-Bold", n);
function minsTxt(m) { return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`; }
function heroPlain(c, info) {
  const dm = c.duration > 0 ? Math.round(c.duration / 60000) : 0, pm = Math.round((c.position || 0) / 60000);
  if (info.watched) return { big: "Done", a: dm ? `Watched all ${minsTxt(dm)}` : "Watched", b: `Finished ${ago(c.when)}` };
  if (info.upNext) return { big: `E${c.showEpisode}`, a: c.epTitle || `Episode ${c.showEpisode} is next`, b: "Ready to play" };
  return { big: `${Math.round(info.pct * 100)}%`, a: dm ? `${minsTxt(pm)} of ${minsTxt(dm)} watched` : "watched", b: info.left ? `${minsTxt(info.left)} left` : "" };
}
function rowPlain(r) { return r.done ? "Finished" : `${Math.round((r.pct || 0) * 100)}% · ${leftOf(r)}`; }
// title: official logo when there is one, otherwise clean big text that always fits its box
function titleIn(ctx, img, t, x, y, w, h, color = "#ffffff") {
  if (img) return logoIn(ctx, img, t, x, y, w, h, 30);
  const T = (t || "").toUpperCase(); let fs = Math.min(h * 0.82, 46);
  while (fs > 12 && estW(T, fs, 0.5) > w) fs -= 1;
  text(ctx, T, x, y + (h - fs) / 2 - fs * 0.08, w + 40, DIN(fs * 1.12), col(color));
}
function roundCorners(ctx, x, y, w, h, r, topCol, botCol) {   // fake rounded corners on an image
  const cor = (cx, cy, sx, sy, colr) => { const p = new Path(); p.move(new Point(cx, cy)); for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI / 2; p.addLine(new Point(cx + sx * (r - Math.cos(a) * r) , cy + sy * (r - Math.sin(a) * r))); } p.closeSubpath(); ctx.addPath(p); ctx.setFillColor(col(colr)); ctx.fillPath(); };
  cor(x, y, 1, 1, topCol); cor(x + w, y, -1, 1, topCol); cor(x, y + h, 1, -1, botCol); cor(x + w, y + h, -1, -1, botCol);
}
function duskSky(ctx) {
  vgrad(ctx, 0, XW, 60, XH, DUSK.haze, 0, 0.55);
  vgrad(ctx, 0, XW, XH - 110, XH, DUSK.sun, 0, 0.22);
  for (let i = 0; i < 70; i++) { const sz = 0.7 + rnd2(i + 40) * 1.1; rrect(ctx, rnd2(i) * XW, rnd2(i + 300) * 170, sz, sz, sz / 2, col("#ffffff", 0.15 + rnd2(i + 600) * 0.5)); }
}

// 18. HORIZON: dusk sky like your wallpaper. The current title on a big card, progress as a
// sunset line with the sun sitting at your spot, everything in plain words.
async function drawHorizon(c) {
  const ctx = xlCtx(DUSK.sky), info = heroInfo(c), st = heroStatus(c, info), P = heroPlain(c, info); await xlImages(c);
  const lg = await heroLogo(c); duskSky(ctx);
  // hero card
  const HX = 22, HY = 22, HW = 412, HH = 226;
  if (c._bd) ctx.drawImageInRect(cropTo(c._bd, HW, HH, 0.3), new Rect(HX, HY, HW, HH)); else rrect(ctx, HX, HY, HW, HH, 14, col("#132634"));
  vgrad(ctx, HX, HX + HW, HY + 70, HY + HH, "#07111a", 0, 0.94); hgrad(ctx, HX, HX + 260, HY, HY + HH, "#07111a", 0.55, 0);
  roundCorners(ctx, HX, HY, HW, HH, 14, "#0b1823", "#102634");
  const kick = info.watched ? "JUST FINISHED" : info.upNext ? "UP NEXT" : "NOW WATCHING";
  const kw = estW(kick, 8.5, 0.68) + 20; rrect(ctx, HX + 16, HY + 16, kw, 18, 9, col("#07111a", 0.7));
  text(ctx, kick, HX + 16, HY + 19.5, kw, Font.heavySystemFont(8.5), col(DUSK.sun), "center");
  titleIn(ctx, lg, c.title, HX + 18, HY + HH - 104, 270, 66);
  text(ctx, fit(subLine(c, info), 11, HW - 40, 0.55), HX + 18, HY + HH - 30, HW - 30, Font.semiboldSystemFont(11), col(DUSK.steel, 0.85));
  // progress: big number, plain words, sunset line with the sun at your spot
  text(ctx, P.big, HX, 258, 150, DIN(52), col("#ffffff"));
  const nx = HX + (P.big.length >= 4 ? 150 : 128);
  text(ctx, P.a, nx, 266, 300, Font.semiboldSystemFont(11), col(DUSK.steel, 0.85));
  text(ctx, P.b, nx, 282, 300, Font.heavySystemFont(14), col(info.watched ? DUSK.steel : DUSK.sun));
  const by = 328, bw = HW;
  rrect(ctx, HX, by - 1.5, bw, 3, 1.5, col("#ffffff", 0.14));
  const fw = bw * st.pct; for (let i = 0; i < fw; i += 2) rrect(ctx, HX + i, by - 1.5, 2.2, 3, 0, col(i / bw < 0.6 ? DUSK.sun : DUSK.gold, 0.95));
  if (!info.watched) { const sx = HX + fw; [[14, 0.12], [9, 0.25], [5, 1]].forEach(([r, a]) => { const e = new Path(); e.addEllipse(new Rect(sx - r, by - r, r * 2, r * 2)); ctx.addPath(e); ctx.setFillColor(col(r === 5 ? "#fff1d6" : DUSK.sun, a)); ctx.fillPath(); }); }
  // right column
  const RX = 458, rows = (c.rows || []).slice(0, 3);
  text(ctx, "A L S O   O N   Y O U R   L I S T", RX, 24, 260, Font.heavySystemFont(8), col(DUSK.steel, 0.6));
  rows.forEach((r, i) => {
    const y = 46 + i * 100, tw = 112, th = 63, rs = rowStatus(r);
    if (r._bd) { ctx.drawImageInRect(cropTo(r._bd, tw, th, 0.3), new Rect(RX, y, tw, th)); roundCorners(ctx, RX, y, tw, th, 8, "#0c1925", "#11283a"); }
    else rrect(ctx, RX, y, tw, th, 8, col("#173041"));
    titleIn(ctx, r._logo, r.title, RX + tw + 14, y, XW - 22 - (RX + tw + 14), 34);
    text(ctx, rowPlain(r), RX + tw + 14, y + 40, 150, Font.semiboldSystemFont(10), col(r.done ? DUSK.steel : "#ffffff", r.done ? 0.7 : 0.9));
    const bx = RX + tw + 14, bw2 = XW - 22 - bx;
    rrect(ctx, bx, y + 58, bw2, 3, 1.5, col("#ffffff", 0.14)); rrect(ctx, bx, y + 58, bw2 * rs.pct, 3, 1.5, col(r.done ? DUSK.steel : DUSK.sun));
  });
  text(ctx, `${clock()} · v${VERSION}`, XW - 22 - 240, XH - 20, 240, Font.boldSystemFont(7.5), col(DUSK.steel, 0.45), "right");
  return ctx.getImage();
}

// 19. BESKAR: brushed-steel armour plates with chamfered corners and a warm orange rim; progress
// is a row of armour segments that light up as you watch.
function plate(ctx, x, y, w, h, k, fill) { poly(ctx, [[x + k, y], [x + w, y], [x + w, y + h - k], [x + w - k, y + h], [x, y + h], [x, y + k]], fill); }
function plateEdge(ctx, x, y, w, h, k, color, lw = 1.4) { const p = new Path(); [[x + k, y], [x + w, y], [x + w, y + h - k], [x + w - k, y + h], [x, y + h], [x, y + k]].forEach(([a, b], i) => i ? p.addLine(new Point(a, b)) : p.move(new Point(a, b))); p.closeSubpath(); ctx.addPath(p); ctx.setStrokeColor(color); ctx.setLineWidth(lw); ctx.strokePath(); }
function chamferMask(ctx, x, y, w, h, k, bg) { poly(ctx, [[x, y], [x + k, y], [x, y + k]], col(bg)); poly(ctx, [[x + w, y + h], [x + w - k, y + h], [x + w, y + h - k]], col(bg)); }
function segments(ctx, x, y, w, h, n, pct, on, off) { const g = 3, sw = (w - g * (n - 1)) / n, lit = Math.round(n * pct); for (let i = 0; i < n; i++) poly(ctx, [[x + i * (sw + g) + 3, y], [x + i * (sw + g) + sw + 3, y], [x + i * (sw + g) + sw, y + h], [x + i * (sw + g), y + h]], col(i < lit ? on : off.c, i < lit ? 1 : off.a)); }
async function drawBeskar(c) {
  const BG = "#14191e", ctx = xlCtx(BG), info = heroInfo(c), st = heroStatus(c, info), P = heroPlain(c, info); await xlImages(c);
  const lg = await heroLogo(c);
  for (let i = 0; i < 220; i++) rrect(ctx, 0, rnd2(i) * XH, XW, 0.6, 0, col("#ffffff", 0.012 + rnd2(i + 99) * 0.03));   // brushed metal
  vgrad(ctx, 0, XW, 0, XH, "#3c4b57", 0.22, 0);
  // hero plate
  const HX = 18, HY = 18, HW = 452, HH = XH - 36, K = 22;
  plate(ctx, HX, HY, HW, HH, K, col("#0e1216"));
  if (c._bd) { ctx.drawImageInRect(cropTo(c._bd, HW, 200, 0.3), new Rect(HX, HY, HW, 200)); }
  vgrad(ctx, HX, HX + HW, HY + 60, HY + 202, "#0e1216", 0, 1);
  chamferMask(ctx, HX, HY, HW, HH, K, BG);
  plateEdge(ctx, HX, HY, HW, HH, K, col(DUSK.sun, 0.55));
  const kick = info.watched ? "JUST FINISHED" : info.upNext ? "UP NEXT" : "NOW WATCHING";
  text(ctx, kick.split("").join(" "), HX + 30, HY + 16, 300, Font.heavySystemFont(8.5), col(DUSK.sun));
  titleIn(ctx, lg, c.title, HX + 22, HY + 132, 300, 64);
  text(ctx, fit(subLine(c, info), 11, HW - 50, 0.55), HX + 22, HY + 204, HW - 40, Font.semiboldSystemFont(11), col(DUSK.steel, 0.8));
  text(ctx, P.big, HX + 20, HY + 222, 170, DIN(56), col("#ffffff"));
  text(ctx, P.b.toUpperCase(), HX + HW - 22 - 220, HY + 232, 220, DIN(22), col(info.watched ? DUSK.steel : DUSK.sun), "right");
  text(ctx, P.a, HX + HW - 22 - 260, HY + 258, 260, Font.semiboldSystemFont(10), col(DUSK.steel, 0.75), "right");
  segments(ctx, HX + 22, HY + HH - 36, HW - 52, 16, 24, st.pct, info.watched ? DUSK.steel : DUSK.sun, { c: "#ffffff", a: 0.09 });
  // side plates
  const RX = 486, RW = XW - 18 - RX, rows = (c.rows || []).slice(0, 3), ph = (XH - 36 - 2 * 10) / 3;
  rows.forEach((r, i) => {
    const y = 18 + i * (ph + 10), rs = rowStatus(r), k = 12;
    plate(ctx, RX, y, RW, ph, k, col("#0e1216"));
    if (r._img) ctx.drawImageInRect(r._img, new Rect(RX + 10, y + 9, 50, ph - 18));
    chamferMask(ctx, RX, y, RW, ph, k, BG);
    plateEdge(ctx, RX, y, RW, ph, k, col(r.done ? DUSK.steel : DUSK.sun, 0.35), 1);
    const tx = RX + 72, tw = RW - 84;
    titleIn(ctx, r._logo, r.title, tx, y + 10, tw, 30);
    text(ctx, rowPlain(r), tx, y + 46, tw + 10, Font.semiboldSystemFont(10), col(r.done ? DUSK.steel : "#ffffff", r.done ? 0.7 : 0.9));
    segments(ctx, tx, y + ph - 22, tw, 8, 12, rs.pct, r.done ? DUSK.steel : DUSK.sun, { c: "#ffffff", a: 0.09 });
  });
  text(ctx, `${clock()} · v${VERSION}`, HX + HW - 22 - 240, HY + 17, 240, Font.boldSystemFont(7.5), col(DUSK.steel, 0.45), "right");
  return ctx.getImage();
}


// ================= MAC LARGE (SQUARE) DESIGNS =================
async function sqImages(c) {
  const rows = c.rows || [];
  const [bd, po, lg] = await Promise.all([loadImage(c.backdrop), loadImage(c.poster), loadImage(c.logo)]);
  c._bd = bd; c._poster = po; c._lg = lg;
  await Promise.all(rows.map(async (r) => { [r._img, r._logo, r._bd] = await Promise.all([loadImage(r.poster), loadImage(r.logo), loadImage(r.backdrop)]); }));
}
function sqCtx(bg) { const ctx = new DrawContext(); ctx.size = new Size(364, LH); ctx.opaque = true; ctx.respectScreenScale = true; ctx.setFillColor(col(bg)); ctx.fillRect(new Rect(0, 0, 364, LH)); return ctx; }
function dayDots(c, n) {   // activity for the last n days, oldest first: 0 none, 1 watched, 2 today
  const out = [], d0 = new Date(); d0.setHours(0, 0, 0, 0);
  for (let i = n - 1; i >= 0; i--) { const a = d0.getTime() - i * 864e5, b = a + 864e5; out.push({ on: (c.acts || []).some((t) => t >= a && t < b), today: i === 0, n: (c.acts || []).filter((t) => t >= a && t < b).length, d: new Date(a) }); }
  return out;
}
function whenTxt(ms) { const d = new Date(ms), D = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][d.getDay()], M = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][d.getMonth()]; let h = d.getHours(); const ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12; return [`${D} ${d.getDate()} ${M}`, `${h}:${String(d.getMinutes()).padStart(2, "0")} ${ap} · ${agoShort(ms).toUpperCase()} AGO`]; }

// S1. COMPANION: built as a sibling of your Kagurabachi Large. Art on top with vertical katakana,
// a giant number, an 8-day activity row, a katana progress bar, and your list as poster spines.
async function drawSqCompanion(c) {
  const W = 364, H = LH, RED = "#ff2d2d", BG = "#0b0809", ctx = sqCtx(BG), info = heroInfo(c), P = heroPlain(c, info), st = heroStatus(c, info);
  await sqImages(c);
  if (c._bd) ctx.drawImageInRect(cropTo(c._bd, W, 214, 0.3), new Rect(0, 0, W, 214));
  vgrad(ctx, 0, W, 70, 216, BG, 0, 1); hgrad(ctx, 0, 220, 0, 214, BG, 0.65, 0); vgrad(ctx, 0, W, 0, 50, "#000000", 0.45, 0);
  // vertical katakana strip (ヌヴィオ = Nuvio)
  rrect(ctx, W - 34, 10, 24, 96, 6, col("#ffffff", 0.14));
  [..."ヌヴィオ"].forEach((ch, i) => text(ctx, ch, W - 34, 14 + i * 22, 24, Font.heavySystemFont(15), col("#ffffff", 0.9), "center"));
  const dot = new Path(); dot.addEllipse(new Rect(14, 17, 7, 7)); ctx.addPath(dot); ctx.setFillColor(col(RED)); ctx.fillPath();
  text(ctx, "NUVIO", 26, 13, 160, Font.heavySystemFont(11), col("#ffffff"));
  text(ctx, (c.profileName || "CONTINUE WATCHING").toUpperCase(), 26, 27, 200, Font.heavySystemFont(7.5), col("#ffffff", 0.6));
  text(ctx, info.watched ? "JUST WATCHED" : info.upNext ? "UP NEXT" : "NOW WATCHING", 14, 104, 200, Font.heavySystemFont(8.5), col(RED));
  titleIn(ctx, c._lg, c.title, 14, 116, 230, 42);
  if (info.watched || info.upNext) rrect(ctx, W - 70, 152, 0, 0, 0, col(RED));
  // big number + activity
  text(ctx, info.watched ? "✓" : P.big, 10, 160, 190, COND(info.watched ? 62 : 66), col("#ffffff"));
  const ax = 196;
  text(ctx, "LAST 8 DAYS", ax, 170, 120, Font.heavySystemFont(7), col("#ffffff", 0.55));
  dayDots(c, 8).forEach((d, i) => rrect(ctx, ax + i * 15, 182, 11, 11, 2.5, col(d.today && d.on ? RED : d.on ? "#ffffff" : "#ffffff", d.on ? 1 : 0.14)));
  const [w1, w2] = whenTxt(c.when || Date.now());
  text(ctx, w1, ax, 199, 150, Font.heavySystemFont(10), col("#ffffff"));
  text(ctx, w2, ax, 213, 160, Font.heavySystemFont(7.5), col("#ffffff", 0.6));
  // details line + big red time
  text(ctx, fit(subLine(c, info).toUpperCase(), 8.5, 190, 0.62), 14, 236, 200, Font.heavySystemFont(8.5), col("#ffffff", 0.85));
  const red = info.watched ? "DONE" : info.upNext ? `E${c.showEpisode} NEXT` : info.left ? minsTxt(info.left).toUpperCase().replace(" MIN", "M") + " LEFT" : "";
  text(ctx, red, W - 14 - 170, 228, 170, COND(20), col(RED), "right");
  katanaBar(ctx, 18, 266, W - 32, st.pct, RED);
  // poster spines
  text(ctx, "YOUR LIST", 14, 284, 120, Font.heavySystemFont(7), col("#ffffff", 0.55));
  const items = [{ img: c._poster, pct: st.pct, done: info.watched, lab: info.watched ? "✓" : P.big, cur: true }].concat((c.rows || []).slice(0, 4).map((r) => ({ img: r._img, pct: rowStatus(r).pct, done: r.done, lab: r.done ? "✓" : `${Math.round((r.pct || 0) * 100)}%` })));
  const nI = items.length, g = 6, sw = (W - 28 - g * (nI - 1)) / nI, sh = H - 296 - 22;
  items.forEach((it, i) => {
    const x = 14 + i * (sw + g), y = 296;
    if (it.img) ctx.drawImageInRect(cropTo(it.img, sw, sh, 0.2), new Rect(x, y, sw, sh)); else rrect(ctx, x, y, sw, sh, 3, col("#1d1719"));
    rrect(ctx, x, y + sh - 3, sw, 3, 0, col("#000000", 0.6)); rrect(ctx, x, y + sh - 3, sw * it.pct, 3, 0, col(it.done ? "#ffffff" : RED));
    if (it.cur) { const p = new Path(); p.addRoundedRect(new Rect(x - 1, y - 1, sw + 2, sh + 2), 0, 0); ctx.addPath(p); ctx.setStrokeColor(col(RED)); ctx.setLineWidth(2); ctx.strokePath(); }
    text(ctx, it.lab, x, y + sh + 5, sw, Font.heavySystemFont(8.5), col(it.done ? "#ffffff" : it.cur ? RED : "#ffffff", 0.9), "center");
  });
  return ctx.getImage();
}

// S2. BENTO: a grid of tiles. Hero art, big % tile, time-left tile, a 7-day activity chart and
// your list, each in its own rounded tile.
async function drawSqBento(c) {
  const W = 364, H = LH, RED = "#ff2d2d", TILE = "#151113", ctx = sqCtx("#070506"), info = heroInfo(c), P = heroPlain(c, info), st = heroStatus(c, info);
  await sqImages(c);
  const G = 8, M = 8, hh = 140, r2 = 86, r3 = H - M * 2 - hh - r2 - G * 2;
  // hero tile
  if (c._bd) { ctx.drawImageInRect(cropTo(c._bd, W - M * 2, hh, 0.3), new Rect(M, M, W - M * 2, hh)); roundCorners(ctx, M, M, W - M * 2, hh, 16, "#070506", "#070506"); } else rrect(ctx, M, M, W - M * 2, hh, 16, col(TILE));
  vgrad(ctx, M, W - M, M + 40, M + hh, "#070506", 0, 0.85); hgrad(ctx, M, M + 200, M, M + hh, "#070506", 0.5, 0);
  roundCorners(ctx, M, M, W - M * 2, hh, 16, "#070506", "#070506");
  const kk = info.watched ? "JUST WATCHED" : info.upNext ? "UP NEXT" : "NOW WATCHING", kw = estW(kk, 8, 0.68) + 18;
  rrect(ctx, M + 12, M + 12, kw, 17, 8.5, col(RED)); text(ctx, kk, M + 12, M + 15, kw, Font.heavySystemFont(8), col("#ffffff"), "center");
  titleIn(ctx, c._lg, c.title, M + 14, M + hh - 70, 220, 40);
  text(ctx, fit(subLine(c, info), 9.5, 300, 0.55), M + 14, M + hh - 24, 320, Font.semiboldSystemFont(9.5), col("#ffffff", 0.8));
  // row 2: big % tile + time tile
  const y2 = M + hh + G, aw = 150;
  rrect(ctx, M, y2, aw, r2, 16, col(RED));
  text(ctx, info.watched ? "✓" : P.big, M + 12, y2 + 4, aw, COND(54), col("#ffffff"));
  text(ctx, info.watched ? "FINISHED" : info.upNext ? "NEXT EPISODE" : "WATCHED", M + 14, y2 + r2 - 22, aw, Font.heavySystemFont(8.5), col("#ffffff", 0.85));
  const bx = M + aw + G, bw = W - M - bx;
  rrect(ctx, bx, y2, bw, r2, 16, col(TILE));
  text(ctx, info.watched ? "DONE" : info.left ? minsTxt(info.left).toUpperCase() : "READY", bx + 14, y2 + 8, bw, COND(34), col("#ffffff"));
  text(ctx, info.watched ? `FINISHED ${ago(c.when).toUpperCase()}` : "LEFT TO WATCH", bx + 14, y2 + 46, bw, Font.heavySystemFont(8), col("#ffffff", 0.55));
  rrect(ctx, bx + 14, y2 + r2 - 18, bw - 28, 5, 2.5, col("#ffffff", 0.12)); rrect(ctx, bx + 14, y2 + r2 - 18, (bw - 28) * st.pct, 5, 2.5, col(info.watched ? "#ffffff" : RED));
  // row 3: activity tile + list tile
  const y3 = y2 + r2 + G, cw = 118;
  rrect(ctx, M, y3, cw, r3, 16, col(TILE));
  text(ctx, "THIS WEEK", M + 12, y3 + 10, cw, Font.heavySystemFont(8), col("#ffffff", 0.55));
  const days = dayDots(c, 7), mx = Math.max(1, ...days.map((d) => d.n)), ch = r3 - 56;
  days.forEach((d, i) => { const bh = d.n ? Math.max(6, ch * d.n / mx) : 3, x = M + 12 + i * 14; rrect(ctx, x, y3 + 26 + ch - bh, 9, bh, 3, col(d.today ? RED : "#ffffff", d.n ? 0.95 : 0.15)); text(ctx, "SMTWTFS"[d.d.getDay()], x - 2, y3 + 30 + ch, 13, Font.heavySystemFont(7), col("#ffffff", 0.45), "center"); });
  const lx = M + cw + G, lw = W - M - lx;
  rrect(ctx, lx, y3, lw, r3, 16, col(TILE));
  text(ctx, "YOUR LIST", lx + 12, y3 + 10, lw, Font.heavySystemFont(8), col("#ffffff", 0.55));
  (c.rows || []).slice(0, 3).forEach((r, i) => {
    const y = y3 + 26 + i * ((r3 - 32) / 3), rh = (r3 - 32) / 3 - 4, rs = rowStatus(r);
    if (r._img) ctx.drawImageInRect(cropTo(r._img, rh * 0.68, rh, 0.2), new Rect(lx + 12, y, rh * 0.68, rh));
    const tx = lx + 12 + rh * 0.68 + 8, tw = lx + lw - 12 - tx;
    titleIn(ctx, r._logo, r.title, tx, y, tw, rh * 0.5);
    text(ctx, rowPlain(r), tx, y + rh * 0.52, tw + 6, Font.semiboldSystemFont(8.5), col("#ffffff", 0.75));
    rrect(ctx, tx, y + rh - 3, tw, 3, 1.5, col("#ffffff", 0.12)); rrect(ctx, tx, y + rh - 3, tw * rs.pct, 3, 1.5, col(r.done ? "#ffffff" : RED));
  });
  return ctx.getImage();
}

// S3. MANGA: a manga page. Big action panel with speed lines and halftone, a shouting SFX number,
// a speech bubble with the time left, and your list as a strip of small panels.
function speedLines(ctx, x, y, w, h, fx, fy, n, color) {
  for (let i = 0; i < n; i++) { const a = rnd2(i + 5) * Math.PI * 2, r0 = 40 + rnd2(i + 9) * 50, r1 = Math.max(w, h); const p = new Path(); p.move(new Point(fx + Math.cos(a) * r0, fy + Math.sin(a) * r0)); p.addLine(new Point(fx + Math.cos(a + 0.012) * r1, fy + Math.sin(a + 0.012) * r1)); p.addLine(new Point(fx + Math.cos(a - 0.012) * r1, fy + Math.sin(a - 0.012) * r1)); p.closeSubpath(); ctx.addPath(p); ctx.setFillColor(col(color, 0.12 + rnd2(i + 3) * 0.25)); ctx.fillPath(); }
}
function halftone(ctx, x, y, w, h, color, step = 5) { for (let yy = y; yy < y + h; yy += step) for (let xx = x + ((yy / step) % 2) * step / 2; xx < x + w; xx += step) { const t = (yy - y) / h, r = 0.4 + t * 1.6; rrect(ctx, xx, yy, r, r, r / 2, col(color, 0.5)); } }
function bubble(ctx, cx, cy, w, h, tx, ty) {
  const p = new Path(); p.addEllipse(new Rect(cx - w / 2, cy - h / 2, w, h)); ctx.addPath(p); ctx.setFillColor(col("#ffffff")); ctx.fillPath();
  poly(ctx, [[cx - 10, cy + h / 2 - 6], [cx + 6, cy + h / 2 - 4], [tx, ty]], col("#ffffff"));
}
async function drawSqManga(c) {
  const W = 364, H = LH, RED = "#ff2d2d", INK = "#000000", ctx = sqCtx(INK), info = heroInfo(c), P = heroPlain(c, info), st = heroStatus(c, info);
  await sqImages(c);
  const GUT = "#e9e4da";
  // panel 1: action shot (slanted bottom edge)
  const p1b = 180;
  if (c._bd) ctx.drawImageInRect(cropTo(c._bd, W, p1b + 20, 0.3), new Rect(0, 0, W, p1b + 20));
  ctx.setFillColor(col("#000000", 0.25)); ctx.fillRect(new Rect(0, 0, W, p1b + 20));
  speedLines(ctx, 0, 0, W, p1b, W * 0.72, p1b * 0.42, 70, "#ffffff");
  vgrad(ctx, 0, W, 90, p1b + 20, "#000000", 0, 0.85);
  titleIn(ctx, c._lg, c.title, 14, p1b - 86, 230, 46);
  text(ctx, fit(subLine(c, info), 9, 230, 0.55), 14, p1b - 34, 240, Font.heavySystemFont(9), col("#ffffff", 0.85));
  poly(ctx, [[0, p1b + 6], [W, p1b - 18], [W, H], [0, H]], col(INK));
  // panel 2: SFX number on red with halftone
  const y2 = p1b + 14, p2w = 190, p2h = 96;
  poly(ctx, [[8, y2 + 6], [p2w, y2 - 12], [p2w - 14, y2 + p2h], [8, y2 + p2h]], col(RED));
  halftone(ctx, 8, y2 - 12, p2w, p2h + 12, "#8a0000", 6);
  poly(ctx, [[0, y2 - 30], [p2w + 30, y2 - 30], [p2w + 30, y2 - 12 - (p2w + 30) * 0], [p2w, y2 - 12], [8, y2 + 6], [0, y2 + 6]], col(INK));
  poly(ctx, [[0, y2 - 14], [p2w + 6, y2 - 32], [p2w + 6, y2 - 13], [8, y2 + 6]], col(INK));
  const sfx = info.watched ? "DONE!" : P.big;
  for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [2, 2]]) text(ctx, sfx, 18 + dx, y2 + 6 + dy, p2w, COND(60), col(INK));
  text(ctx, sfx, 18, y2 + 6, p2w, COND(60), col("#ffffff"));
  text(ctx, info.watched ? "FINISHED!" : info.upNext ? "NEXT UP!" : "WATCHED!", 20, y2 + p2h - 20, 140, Font.heavySystemFont(9), col("#ffffff"));
  // panel 3: speech bubble with time left
  const bx = p2w + 6, bw = W - 8 - bx;
  poly(ctx, [[bx + 12, y2 - 16], [W - 8, y2 - 30], [W - 8, y2 + p2h], [bx, y2 + p2h]], col("#141414"));
  halftone(ctx, bx + 4, y2 - 20, bw - 6, p2h + 18, "#3a3a3a", 6);
  bubble(ctx, bx + bw / 2 + 2, y2 + 32, bw - 18, 54, bx + 24, y2 + p2h - 10);
  const say = info.watched ? "All done!" : info.upNext ? `E${c.showEpisode} next!` : info.left ? `${minsTxt(info.left)} left!` : "Let's go!";
  text(ctx, say, bx + 8, y2 + 22, bw - 12, Font.heavySystemFont(13), col(INK), "center");
  // progress bar like a panel border strip
  const py = y2 + p2h + 10;
  rrect(ctx, 8, py, W - 16, 8, 0, col("#ffffff", 0.12)); rrect(ctx, 8, py, (W - 16) * st.pct, 8, 0, col(RED));
  for (let x = 8; x < W - 8; x += 12) rrect(ctx, x, py, 2, 8, 0, col(INK, 0.6));
  // strip of small panels (your list)
  const sy = py + 16, sh = H - sy - 8, rows = (c.rows || []).slice(0, 4), g = 6, sw = (W - 16 - g * (rows.length - 1)) / Math.max(1, rows.length);
  rows.forEach((r, i) => {
    const x = 8 + i * (sw + g), rs = rowStatus(r);
    if (r._bd) ctx.drawImageInRect(cropTo(r._bd, sw, sh, 0.3), new Rect(x, sy, sw, sh)); else if (r._img) ctx.drawImageInRect(cropTo(r._img, sw, sh, 0.2), new Rect(x, sy, sw, sh));
    vgrad(ctx, x, x + sw, sy + 10, sy + sh, "#000000", 0.1, 0.9);
    const p = new Path(); p.addRoundedRect(new Rect(x, sy, sw, sh), 0, 0); ctx.addPath(p); ctx.setStrokeColor(col(GUT)); ctx.setLineWidth(2); ctx.strokePath();
    titleIn(ctx, r._logo, r.title, x + 6, sy + 6, sw - 12, 22);
    const lab = r.done ? "✓" : `${Math.round((r.pct || 0) * 100)}%`, lw = estW(lab, 11, 0.6) + 12;
    rrect(ctx, x + sw - lw - 4, sy + sh - 20, lw, 16, 3, col(r.done ? "#ffffff" : RED));
    text(ctx, lab, x + sw - lw - 4, sy + sh - 18.5, lw, Font.heavySystemFont(10), col(r.done ? INK : "#ffffff"), "center");
    text(ctx, r.done ? "DONE" : leftOf(r).replace(" left", "").toUpperCase(), x + 6, sy + sh - 16, sw - lw - 10, Font.heavySystemFont(7.5), col("#ffffff", 0.85));
  });
  return ctx.getImage();
}


// ---- minimal + compact squares: system font, one red accent, lots of air ----
const MBG = "#0c0c0d", MRED = "#ff3b30";
const SF = (n, w = "semibold") => ({ regular: Font.regularSystemFont, medium: Font.mediumSystemFont, semibold: Font.semiboldSystemFont, bold: Font.boldSystemFont, light: Font.lightSystemFont, thin: Font.thinSystemFont })[w](n);
function thinBar(ctx, x, y, w, pct, done, h = 3) { rrect(ctx, x, y, w, h, h / 2, col("#ffffff", 0.14)); if (pct > 0) rrect(ctx, x, y, Math.max(h, w * pct), h, h / 2, col(done ? "#ffffff" : MRED, done ? 0.7 : 1)); }
function epTag(c) { return c.type === "series" && c.showSeason != null ? `S${c.showSeason} E${c.showEpisode}` : ""; }
function heroStatusTxt(c, info) { return info.watched ? `Watched ${ago(c.when)}` : info.upNext ? `Next: E${c.showEpisode}` : info.left ? `${minsTxt(info.left)} left` : "In progress"; }
function rowStatusTxt(r) { return r.done ? "Watched" : leftOf(r) || `${Math.round((r.pct || 0) * 100)}%`; }
function img2(ctx, img, x, y, w, h, r, bg, fy = 0.3) { if (img) { ctx.drawImageInRect(cropTo(img, w, h, fy), new Rect(x, y, w, h)); roundCorners(ctx, x, y, w, h, r, bg, bg); } else rrect(ctx, x, y, w, h, r, col("#1c1c1e")); }

// Q1. QUIET: one image, one title, one bar, then a clean list.
async function drawSqQuiet(c) {
  const W = 364, H = LH, P = 18, ctx = sqCtx(MBG), info = heroInfo(c), st = heroStatus(c, info); await sqImages(c);
  text(ctx, info.watched ? "Just watched" : info.upNext ? "Up next" : "Continue watching", P, 16, 200, SF(11), col("#ffffff", 0.5));
  text(ctx, "Nuvio", W - P - 80, 16, 80, SF(11), col(MRED), "right");
  const iw = W - P * 2, ih = 148;
  img2(ctx, c._bd, P, 38, iw, ih, 12, MBG);
  let y = 38 + ih + 12;
  text(ctx, fit(c.title, 17, iw - 90, 0.56), P, y, iw, SF(17, "bold"), col("#ffffff"));
  text(ctx, heroStatusTxt(c, info), W - P - 150, y + 3, 150, SF(12, "medium"), col(info.watched ? "#ffffff" : MRED, info.watched ? 0.6 : 1), "right");
  text(ctx, fit([epTag(c), subLine(c, info)].filter(Boolean).join(" · "), 11, iw, 0.55), P, y + 22, iw, SF(11, "regular"), col("#ffffff", 0.5));
  thinBar(ctx, P, y + 42, iw, st.pct, info.watched);
  y += 58;
  (c.rows || []).slice(0, 3).forEach((r, i) => {
    const ry = y + i * 42, rs = rowStatus(r);
    if (i) rrect(ctx, P + 38, ry - 6, iw - 38, 0.5, 0, col("#ffffff", 0.1));
    img2(ctx, r._img, P, ry, 26, 36, 4, MBG, 0.2);
    text(ctx, fit(r.title, 13, iw - 150, 0.56), P + 38, ry + 2, iw - 140, SF(13), col("#ffffff", 0.92));
    text(ctx, r.done ? "Finished" : `${Math.round((r.pct || 0) * 100)}% watched`, P + 38, ry + 19, 160, SF(10.5, "regular"), col("#ffffff", 0.45));
    text(ctx, rowStatusTxt(r), W - P - 110, ry + 2, 110, SF(11.5, "medium"), col("#ffffff", r.done ? 0.45 : 0.8), "right");
    thinBar(ctx, W - P - 60, ry + 22, 60, rs.pct, r.done, 2.5);
  });
  return ctx.getImage();
}

// Q2. GRID: four tiles, like an Up Next row in a TV app. Your current title first.
async function drawSqGrid(c) {
  const W = 364, H = LH, P = 16, G = 12, ctx = sqCtx(MBG), info = heroInfo(c), st = heroStatus(c, info); await sqImages(c);
  text(ctx, "Up Next", P, 14, 200, SF(14, "bold"), col("#ffffff"));
  text(ctx, "Nuvio", W - P - 80, 17, 80, SF(11), col(MRED), "right");
  const tw = (W - P * 2 - G) / 2, cellH = (H - 44 - P - G) / 2, th = cellH - 44;
  const items = [{ img: c._bd, title: c.title, sub: heroStatusTxt(c, info), pct: st.pct, done: info.watched, now: true }]
    .concat((c.rows || []).slice(0, 3).map((r) => ({ img: r._bd || r._img, title: r.title, sub: rowStatusTxt(r), pct: rowStatus(r).pct, done: r.done })));
  items.forEach((it, i) => {
    const x = P + (i % 2) * (tw + G), y = 44 + Math.floor(i / 2) * (cellH + G);
    img2(ctx, it.img, x, y, tw, th, 10, MBG);
    if (!it.done) { rrect(ctx, x + 8, y + th - 10, tw - 16, 3, 1.5, col("#000000", 0.45)); rrect(ctx, x + 8, y + th - 10, Math.max(3, (tw - 16) * it.pct), 3, 1.5, col(MRED)); }
    if (it.now) { const lw = estW("NOW", 8, 0.7) + 12; rrect(ctx, x + 8, y + 8, lw, 15, 7.5, col(MRED)); text(ctx, "NOW", x + 8, y + 10.5, lw, SF(8, "bold"), col("#ffffff"), "center"); }
    text(ctx, fit(it.title, 12.5, tw - 4, 0.56), x, y + th + 8, tw, SF(12.5), col("#ffffff", 0.95));
    text(ctx, (it.done ? "✓ " : "") + it.sub, x, y + th + 25, tw, SF(10.5, "regular"), col(it.now && !it.done ? MRED : "#ffffff", it.now && !it.done ? 1 : 0.5));
  });
  return ctx.getImage();
}

// Q3. TYPE: no pictures. Big light numerals, a title, one bar, and a short list.
async function drawSqType(c) {
  const W = 364, H = LH, P = 22, ctx = sqCtx(MBG), info = heroInfo(c), st = heroStatus(c, info); await sqImages(c);
  text(ctx, info.watched ? "Just watched" : info.upNext ? "Up next" : "Now watching", P, 20, 200, SF(11), col(MRED));
  text(ctx, clock().split(" · ")[1] || "", W - P - 80, 20, 80, SF(11, "regular"), col("#ffffff", 0.35), "right");
  text(ctx, fit(c.title, 22, W - P * 2, 0.56), P, 40, W - P * 2, SF(22, "bold"), col("#ffffff"));
  text(ctx, fit([epTag(c), subLine(c, info)].filter(Boolean).join(" · "), 11, W - P * 2, 0.55), P, 70, W - P * 2, SF(11, "regular"), col("#ffffff", 0.45));
  const big = info.watched ? "Done" : info.upNext ? `E${c.showEpisode}` : info.left != null ? (info.left >= 60 ? `${Math.floor(info.left / 60)}h ${info.left % 60}m` : `${info.left} min`) : "—";
  text(ctx, big, P - 3, 96, W, SF(58, "thin"), col("#ffffff"));
  text(ctx, info.watched ? "finished" : info.upNext ? "is next" : `left · ${Math.round(info.pct * 100)}% watched`, P, 168, 240, SF(12, "regular"), col("#ffffff", 0.5));
  thinBar(ctx, P, 194, W - P * 2, st.pct, info.watched, 3);
  const y0 = 222;
  (c.rows || []).slice(0, 3).forEach((r, i) => {
    const y = y0 + i * 46;
    rrect(ctx, P, y, W - P * 2, 0.5, 0, col("#ffffff", 0.12));
    text(ctx, fit(r.title, 14, W - P * 2 - 120, 0.56), P, y + 12, W - 150, SF(14, "medium"), col("#ffffff", 0.9));
    text(ctx, rowStatusTxt(r), W - P - 120, y + 13, 120, SF(12, "regular"), col(r.done ? "#ffffff" : MRED, r.done ? 0.4 : 0.95), "right");
  });
  return ctx.getImage();
}

// 6. TICKETS: each title is a cinema ticket. The big one is your latest; its tear-off stub shows
// the progress. Three smaller tickets stack on the right.
function ticketShape(ctx, x, y, w, h, stubX, fill, bg) {
  rrect(ctx, x, y, w, h, 10, col(fill));
  for (const ny of [y, y + h]) { const p = new Path(); p.addEllipse(new Rect(stubX - 7, ny - 7, 14, 14)); ctx.addPath(p); ctx.setFillColor(col(bg)); ctx.fillPath(); }
  for (let yy = y + 10; yy < y + h - 8; yy += 7) rrect(ctx, stubX - 0.75, yy, 1.5, 3.5, 0.75, col("#000000", 0.35));
}
async function drawTickets(c) {
  const BGT = "#140607", ctx = xlCtx(BGT), info = heroInfo(c), st = heroStatus(c, info); await xlImages(c);
  const lg = await heroLogo(c);
  text(ctx, "A D M I T   O N E", 24, 16, 300, Font.heavySystemFont(9.5), col("#f2c14e"));
  text(ctx, `${clock()} · v${VERSION}`, XW - 24 - 220, 17, 220, Font.boldSystemFont(8.5), col("#ffffff", 0.4), "right");
  // big ticket
  const BX = 22, BY = 38, BW = 400, BH = XH - BY - 22, SX = BX + BW - 112;
  ticketShape(ctx, BX, BY, BW, BH, SX, "#1d1112", BGT);
  if (c._bd) { ctx.drawImageInRect(cropTo(c._bd, SX - BX - 6, BH - 12, 0.3), new Rect(BX + 6, BY + 6, SX - BX - 12, BH - 12)); }
  vgrad(ctx, BX + 6, SX - 6, BY + 80, BY + BH - 6, "#1d1112", 0, 0.95);
  logoIn(ctx, lg, c.title, BX + 20, BY + 150, SX - BX - 46, 70, 40);
  text(ctx, fit(subLine(c, info), 11, SX - BX - 46, 0.55), BX + 20, BY + 226, SX - BX - 30, Font.semiboldSystemFont(11), col("#ffffff", 0.85));
  // stub
  const stubCx = SX + (BX + BW - SX) / 2;
  text(ctx, info.watched ? "✓" : info.upNext ? `E${c.showEpisode}` : `${Math.round(info.pct * 100)}%`, SX, BY + 70, BX + BW - SX, COND(46), col("#ffffff"), "center");
  text(ctx, info.watched ? "FINISHED" : info.upNext ? "UP NEXT" : "WATCHED", SX, BY + 126, BX + BW - SX, Font.heavySystemFont(9), col("#ffffff", 0.7), "center");
  text(ctx, info.watched ? ago(c.when).toUpperCase() : info.left ? `${short_(info.left).toUpperCase()} LEFT` : "", SX, BY + 146, BX + BW - SX, Font.heavySystemFont(9), col(ACCENT), "center");
  bar(ctx, SX + 16, BY + 170, BX + BW - SX - 32, 5, st.pct, info.watched ? "#ffffff" : ACCENT);
  for (let i = 0; i < 18; i++) rrect(ctx, SX + 18 + i * 4.3, BY + BH - 46, i % 3 ? 1.6 : 2.6, 26, 0.4, col("#ffffff", 0.55));   // barcode
  // three small tickets
  const rows = (c.rows || []).slice(0, 3), tx = 440, tw = XW - tx - 22, th = (BH - 2 * 10) / 3;
  rows.forEach((r, i) => {
    const y = BY + i * (th + 10), sx = tx + tw - 82, rs = rowStatus(r);
    ticketShape(ctx, tx, y, tw, th, sx, "#1d1112", BGT);
    if (r._bd) { ctx.drawImageInRect(cropTo(r._bd, sx - tx - 8, th - 8, 0.3), new Rect(tx + 4, y + 4, sx - tx - 8, th - 8)); ctx.setFillColor(col("#1d1112", 0.6)); ctx.fillRect(new Rect(tx + 4, y + 4, sx - tx - 8, th - 8)); }
    logoIn(ctx, r._logo, r.title, tx + 14, y + 10, sx - tx - 28, th - 20, 22);
    text(ctx, r.done ? "✓" : `${Math.round((r.pct || 0) * 100)}%`, sx, y + 14, tx + tw - sx, COND(24), col(r.done ? "#9be59b" : "#ffffff"), "center");
    const sub = r.done ? "DONE" : ((r.line.match(/(\d+h \d+m|\d+m) left/) || [])[1] || "").toUpperCase() + " LEFT";
    text(ctx, sub, sx, y + th - 26, tx + tw - sx, Font.heavySystemFont(8), col(r.done ? "#9be59b" : ACCENT), "center");
  });
  return ctx.getImage();
}

function messageCard(title, body) {
  const ctx = new DrawContext();
  ctx.size = new Size(W, H); ctx.opaque = true; ctx.respectScreenScale = true;
  ctx.setFillColor(col(BG)); ctx.fillRect(new Rect(0, 0, W, H));
  rrect(ctx, 16, 21, 6, 6, 3, col(ACCENT));
  text(ctx, "NUVIO", 27, 18, 120, Font.boldSystemFont(9), col("#ffffff", 0.6));
  text(ctx, title, 16, 48, W - 32, Font.heavySystemFont(18), col("#ffffff"));
  const words = String(body).split(" "); const ls = [""];
  for (const wd of words) { const t = (ls[ls.length - 1] + " " + wd).trim(); if (estW(t, 11, 0.53) > W - 40 && ls[ls.length - 1]) ls.push(wd); else ls[ls.length - 1] = t; }
  ls.slice(0, 3).forEach((l, i) => text(ctx, l, 16, 80 + i * 15, W - 32, Font.mediumSystemFont(11), col("#ffffff", 0.6)));
  text(ctx, "Open the script → Check connection for details", 16, H - 30, W - 32, Font.mediumSystemFont(9), col("#ffffff", 0.35));
  return ctx.getImage();
}

const deepLink = (c) => {
  const t = c.type === "movie" ? "movie" : "series";
  if (c.tmdb) return `nuvio://tmdb/${t}/${c.tmdb}`;
  const id = String(c.contentId || "").replace(/^imdb:/, "");
  return id ? `nuvio://detail/${t}/${encodeURIComponent(id)}` : "nuvio://";
};

// ---------- widget ----------
// iOS 26 Clear/Tinted home screens remove a widget's BACKGROUND entirely (blank widget).
// Content survives (iOS recolours it), so the artwork goes in as a full-bleed content image.
// Set to false to go back to a plain background image.
const GLASS_SAFE = true;
// iOS/macOS refuse a widget content image with more pixels than the widget, and then quietly
// show nothing new. Re-draw at a fixed scale that always fits (the Mac XL is the biggest).
function safeSize(img) {
  if (LOWRES) return img;   // already small enough; skip the extra redraw
  const [pw, ph, k] = FAMILY === "large" ? [364, LH, 2] : IS_XL ? [730, 358, 1.85] : IS_LOCK ? [172, 76, 2] : [338, 158, 2];
  const c = new DrawContext(); c.size = new Size(Math.round(pw * k), Math.round(ph * k)); c.respectScreenScale = false; c.opaque = !IS_LOCK;
  c.drawImageInRect(img, new Rect(0, 0, Math.round(pw * k), Math.round(ph * k)));
  return c.getImage();
}
function setArt(w, img) {
  if (!GLASS_SAFE) { w.backgroundImage = img; return; }
  w.setPadding(0, 0, 0, 0);
  lastArt = safeSize(img);
  const wi = w.addImage(lastArt);
  wi.resizable = true;
  wi.applyFillingContentMode();
  wi.centerAlignImage();
}

// each widget run notes when it ran and what happened (shown in "Check connection" on that device)
function logRun(status, what) {
  if (!config.runsInWidget) return;
  const log = readLocal("nuvio-runs.json") || {};
  log[FAMILY] = { t: Date.now(), status, what };
  writeLocal("nuvio-runs.json", log);
}

async function selfUpdate(force) {
  try {
    const stamp = readLocal("nuvio-update.json") || {};
    if (!force && Date.now() - (stamp.t || 0) < 3 * 3600e3) return null;
    writeLocal("nuvio-update.json", { t: Date.now() });
    const r = new Request(UPDATE_URL + "?t=" + Date.now()); r.timeoutInterval = 5;
    let code = await r.loadString();
    const m = code.match(/const VERSION = (\d+);/);
    if (!m || parseInt(m[1], 10) <= VERSION || !code.includes("async function buildWidget")) return null;
    const blank = "const TMDB_KEY = " + '""' + ";";   // built in pieces so filling in the key never touches this line
    if (TMDB_KEY) code = code.replace(blank, "const TMDB_KEY = " + JSON.stringify(TMDB_KEY) + ";");
    let fmx = FileManager.local();
    try { const c = FileManager.iCloud(); if (module.filename.startsWith(c.documentsDirectory())) fmx = c; } catch (e) {}
    fmx.writeString(module.filename, code);
    return parseInt(m[1], 10);
  } catch (e) { return null; }
}

const sleep = (ms) => new Promise((res) => Timer.schedule(ms, false, () => res("timeout")));
const LAST_IMG = () => local.joinPath(local.documentsDirectory(), `nuvio-last-${FAMILY}.png`);
let lastArt = null;

// Safety net: if fetching/drawing runs long, show the last good picture instead of Scriptable's
// timeout error; the work that did finish (cached pictures, data) makes the next refresh faster.
// ---- Mac Extra Large health ----
// Each XL run writes which step it reached. If a run never got to "done" (Scriptable killed it),
// the next runs draw the medium design (proven to work on this Mac) stretched to XL ("lite"),
// and retry the full design every 3 hours. "Check connection" on the Mac shows all of this.
const XL_STAGE = "nuvio-xl-stage.json", XL_HEALTH = "nuvio-xl-health.json";

function stage(name) { if (XL_SLOT) writeLocal(XL_STAGE, { t: Date.now(), name, v: VERSION, level: XL_LEVEL }); }
function xlPlan() {
  XL_SLOT = FAMILY === "extraLarge" && config.runsInWidget;
  if (!XL_SLOT) return;
  const st = readLocal(XL_STAGE), h = readLocal(XL_HEALTH) || {};
  if (h.level === undefined) { h.level = h.fails > 0 ? 1 : 0; h.lastUp = Date.now(); }   // coming from v21 after a killed run: start at level 1
  h.level = h.level || 0;
  // the previous run was killed before "done": step down one level
  if (st && st.name !== "done" && Date.now() - st.t < 6 * 3600e3) { h.level = Math.min(2, (st.level || 0) + 1); h.lastDied = st; h.fails = (h.fails || 0) + 1; }
  // every 3 hours, try one level higher again
  if (h.level > 0 && Date.now() - (h.lastUp || 0) > 3 * 3600e3) { h.level -= 1; h.lastUp = Date.now(); }
  XL_LEVEL = h.level;
  writeLocal(XL_HEALTH, h);
  LOWRES = XL_LEVEL === 1;
  XL_LITE = XL_LEVEL === 2;
  if (XL_LITE) { FAMILY = "medium"; IS_XL = false; }
}
function xlDone() {
  if (!XL_SLOT) return;
  const st = readLocal(XL_STAGE); if (!st) return;
  writeLocal(XL_STAGE, Object.assign(st, { t: Date.now(), name: "done" }));
}

async function buildWidget() {
  const wasXL = FAMILY === "extraLarge";
  xlPlan(); stage("start");
  const upd = config.runsInWidget && !wasXL ? selfUpdate(false) : null;   // XL skips this: every second counts
  cleanImgCache();
  // Scriptable on the Mac allows widgets only a few seconds; stay well inside it.
  const budget = FAMILY === "extraLarge" ? (config.runsInWidget ? 7000 : 60000) : 20000;
  const res = await Promise.race([buildWidgetInner(), sleep(budget)]);
  if (upd) await Promise.race([upd, sleep(1200)]);
  if (res !== "timeout") {
    if (lastArt && !IS_LOCK) { try { local.writeImage(LAST_IMG(), lastArt); } catch (e) {} }
    if (wasXL) { stage("done"); xlDone(); }
    return res;
  }
  logRun("slow", "ran out of time; showing the last good picture");
  const w = new ListWidget(); w.setPadding(0, 0, 0, 0); w.backgroundColor = col(BG);
  w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000);   // try again soon: pictures are cached now
  let prev = null; try { if (local.fileExists(LAST_IMG())) prev = local.readImage(LAST_IMG()); } catch (e) {}
  if (prev && !IS_LOCK) { const wi = w.addImage(prev); wi.resizable = true; wi.applyFillingContentMode(); wi.centerAlignImage(); }
  else if (!IS_LOCK) setArt(w, messageCard("Loading your Nuvio…", "Saving pictures. Open Scriptable on this device and run the script once to finish faster."));
  else { const t = w.addText("Nuvio: loading…"); t.font = Font.boldSystemFont(11); }
  return w;
}

async function buildWidgetInner() {
  const w = new ListWidget();
  w.setPadding(0, 0, 0, 0);
  w.backgroundColor = col(BG);
  w.refreshAfterDate = new Date(Date.now() + (IS_XL ? 10 : 15) * 60 * 1000);
  let card = null, problem = null;
  try {
    const s = await liveSession(); stage("signed in");
    card = await loadCard(s); stage("data loaded");
    if (card) writeLocal(CACHE_FILE, card);
    else problem = ["Nothing yet", "Start something in Nuvio and it shows up here."];
    logRun("ok", card ? card.title : "nothing to show");
  } catch (e) {
    logRun(e.auth ? "login problem" : e.offline ? "offline" : "error", String(e.detail || e.message || e).slice(0, 80));
    if (e.auth) problem = [e.none ? "Sign in to Nuvio" : "Nuvio login expired", "Tap to open Scriptable and sign in."];
    else if (e.offline) { card = readLocal(CACHE_FILE); if (!card) problem = ["Can't reach Nuvio", String(e.message).slice(0, 120)]; }
    else problem = ["Nuvio problem", String(e.message || e).slice(0, 120)];
    if (e.auth) w.url = `scriptable:///run/${encodeURIComponent(Script.name() || SCRIPT_NAME)}`;
  }
  if (IS_LOCK) {
    if (problem || !card) { const t = w.addText(problem ? problem[0] : "Nuvio"); t.font = Font.boldSystemFont(11); return w; }
    try {
      if (FAMILY === "accessoryInline") w.addText(lockInline(card));
      else {
        const img = FAMILY === "accessoryCircular" ? await drawLockCircle(card) : LOCK_STYLE === "barcode" ? await drawLockBarcode(card) : await drawLockTicks(card);
        const im = w.addImage(safeSize(img)); im.centerAlignImage(); im.applyFittingContentMode();
      }
      w.url = deepLink(card);
    } catch (e) { w.addText("Nuvio: " + String(e.message || e).slice(0, 40)); }
    return w;
  }
  try {
    if (problem) setArt(w, messageCard(problem[0], problem[1]));
    else {
      const hasRows = card.rows && card.rows.length;
      if (FAMILY === "large") { const f = { companion: drawSqCompanion, bento: drawSqBento, manga: drawSqManga, quiet: drawSqQuiet, grid: drawSqGrid, type: drawSqType }[SQ_LAYOUT] || drawLargeSquare; setArt(w, await f(card)); w.url = deepLink(card); return w; }
      if (IS_XL) { const xd = XL_LAYOUT === "reel" ? drawReel : XL_LAYOUT === "shatter" ? drawShatter : XL_LAYOUT === "marquee" ? drawMarquee : XL_LAYOUT === "strip" ? drawStrip : XL_LAYOUT === "focus" ? drawFocus : XL_LAYOUT === "premiere" ? drawPremiere : XL_LAYOUT === "departures" ? drawDepartures : XL_LAYOUT === "tickets" ? drawTickets : XL_LAYOUT === "eki" ? drawEki : XL_LAYOUT === "cassette" ? drawCassette : XL_LAYOUT === "enso" ? drawEnso : XL_LAYOUT === "cover" ? drawCover : XL_LAYOUT === "kanji" ? drawKanji : XL_LAYOUT === "hud" ? drawHud : XL_LAYOUT === "cinema" ? drawCinema : XL_LAYOUT === "player" ? drawPlayer : XL_LAYOUT === "sun" ? drawSun : XL_LAYOUT === "deck" ? drawDeck : XL_LAYOUT === "slashxl" ? drawSlashXL : XL_LAYOUT === "horizon" ? drawHorizon : XL_LAYOUT === "beskar" ? drawBeskar : drawRadar; const im = await xd(card); stage("drawn"); setArt(w, im); stage("image ready"); w.url = deepLink(card); return w; }
      const draw = LAYOUT === "classic" ? drawClassic : LAYOUT === "slash" ? drawSlash : LAYOUT === "ticket" ? drawTicket
        : LAYOUT === "shelf" ? drawShelf : LAYOUT === "split" && hasRows ? drawSplit : drawCard;
      setArt(w, await draw(card)); w.url = deepLink(card);
    }
  } catch (e) {
    setArt(w, messageCard("Widget error", String(e.message || e).slice(0, 120)));
  }
  return w;
}

// ---------- in-app: connection check (shows no passwords or tokens) ----------
async function diagnose() {
  const lines = [];
  const step = async (name, fn) => { try { const r = await fn(); lines.push("✅ " + name + (r ? ": " + r : "")); return true; } catch (e) { lines.push("❌ " + name + ": " + (e.detail || e.message || e)); return false; } };
  const s0 = await readSession();
  lines.push(s0 ? `Session file found · profile ${s0.profile || 1} (${s0.profileName || "?"}) · iCloud ${cloud ? "on" : "off"}` : "❌ No saved session: sign in first");
  let s = null, data = null;
  if (s0) await step("Login pass", async () => { s = await liveSession(); return "valid for " + Math.round((s.expires_at - Date.now()) / 60000) + " min"; });
  if (s) await step("Profiles", async () => { const p = await nuvioReq("/rest/v1/rpc/sync_pull_profiles", undefined, s.access_token); return Array.isArray(p) ? p.map((x) => x.profile_index + "=" + x.name).join(", ") || "none" : JSON.stringify(p).slice(0, 80); });
  if (s) await step("Watch data", async () => { data = await pullData(s); return `${data.progress.length} in progress, ${data.history.length} watched`; });
  if (data && data.progress[0]) { const p = data.progress[0]; lines.push(`Latest: ${p.content_id} ${p.content_type} S${p.season}E${p.episode} ${Math.round(p.position / 60000)}/${Math.round(p.duration / 60000)} min · ${new Date(p.last_watched).toLocaleString()}`); }
  if (data && data.history[0]) { const h = data.history[0]; lines.push(`Last watched: ${h.title || h.content_id} S${h.season}E${h.episode}`); }
  if (s && data) await step("Card", async () => { const c = await loadCard(s); return c ? `${c.title} (${c.type}${c.tmdb ? ", TMDB " + c.tmdb : ", no TMDB match"})` : "nothing to show"; });
  lines.push("TMDB key: " + (TMDB_KEY ? "set" : "missing"));
  const xs = readLocal(XL_STAGE), xh = readLocal(XL_HEALTH);
  if (xs) lines.push(`Mac XL last step: "${xs.name}" at ${new Date(xs.t).toLocaleString()} (v${xs.v}, level ${xs.level || 0})`);
  if (xh) lines.push(`Mac XL level now: ${xh.level || 0} (0 full · 1 standard-res · 2 medium design)`);
  if (xh && xh.lastDied) lines.push(`Mac XL died at step: "${xh.lastDied.name}" on level ${xh.lastDied.level || 0} · killed runs: ${xh.fails}`);
  const runs = readLocal("nuvio-runs.json") || {};
  for (const k of Object.keys(runs)) lines.push(`Widget ${k}: ${new Date(runs[k].t).toLocaleString()} · ${runs[k].status} · ${runs[k].what}`);
  if (!Object.keys(runs).length) lines.push("No widget runs recorded on this device yet");
  const a = new Alert(); a.title = `Connection check (v${VERSION})`; a.message = lines.join("\n\n"); a.addAction("Copy"); a.addCancelAction("Close");
  if ((await a.presentAlert()) === 0) Pasteboard.copy(lines.join("\n"));
}

// ---------- in-app: sign in / profile / sign out ----------
async function chooseProfile(s) {
  let profiles = await nuvioReq("/rest/v1/rpc/sync_pull_profiles", undefined, s.access_token);
  if (!Array.isArray(profiles)) profiles = [];
  if (profiles.length <= 1) { const p = profiles[0]; s.profile = p ? p.profile_index : 1; s.profileName = p ? p.name : "Main"; return; }
  const a = new Alert();
  a.title = "Which Nuvio profile?";
  profiles.sort((x, y) => x.profile_index - y.profile_index).forEach((p) => a.addAction(p.name || "Profile " + p.profile_index));
  a.addCancelAction("Cancel");
  const i = await a.presentSheet();
  const p = profiles[i >= 0 ? i : 0];
  s.profile = p.profile_index; s.profileName = p.name;
}

// Sign-in page. (Scriptable's pop-up text fields return nothing on recent iOS, so this uses a
// small web form instead. It also lets iOS Passwords autofill your Nuvio login.)
const LOGIN_HTML = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>
 :root{color-scheme:dark} *{box-sizing:border-box;font-family:-apple-system,system-ui,sans-serif}
 body{margin:0;min-height:100vh;background:radial-gradient(120% 60% at 80% 0%,#3a0d0b 0%,#0b0809 60%);color:#fff;display:flex;align-items:center;justify-content:center;padding:28px}
 .card{width:100%;max-width:380px}
 .k{display:flex;align-items:center;gap:8px;font:700 12px/1 -apple-system;letter-spacing:.12em;color:#ffffffb0}
 .dot{width:8px;height:8px;border-radius:4px;background:${ACCENT}}
 h1{font:800 30px/1.1 -apple-system;margin:14px 0 6px} p{color:#ffffff99;font-size:14px;line-height:1.45;margin:0 0 22px}
 input{width:100%;font-size:17px;padding:15px 16px;margin:0 0 10px;border-radius:14px;border:1px solid #ffffff22;background:#ffffff10;color:#fff;outline:none}
 input:focus{border-color:${ACCENT}}
 button{width:100%;margin-top:6px;padding:15px;border:0;border-radius:14px;background:${ACCENT};color:#fff;font:700 17px -apple-system}
 button:disabled{opacity:.5} #msg{min-height:22px;margin-top:14px;font-size:14px;color:#ff8a80;line-height:1.4} #msg.ok{color:#9be59b}
</style></head><body><form class="card" id="f" autocomplete="on">
 <div class="k"><span class="dot"></span>NUVIO</div><h1>Sign in</h1>
 <p>Your password goes straight to Nuvio and isn't saved. Only a login pass is kept, so your widgets stay signed in.</p>
 <input id="e" type="email" name="email" autocomplete="username" placeholder="Email" autocapitalize="none" autocorrect="off" required>
 <input id="p" type="password" name="password" autocomplete="current-password" placeholder="Password" required>
 <button id="b" type="submit">Sign in</button><div id="msg"></div></form>
<script>
 window.__pending=null;
 document.getElementById("f").addEventListener("submit",function(ev){ev.preventDefault();
  var v={email:document.getElementById("e").value.trim(),password:document.getElementById("p").value};
  if(!v.email||!v.password)return; document.getElementById("b").disabled=true; setMsg("Signing in…",true);
  if(window.__pending){var c=window.__pending;window.__pending=null;c(v);} else window.__queued=v;});
 function setMsg(t,ok){var m=document.getElementById("msg");m.textContent=t;m.className=ok?"ok":"";}
 function fail(t){setMsg(t,false);document.getElementById("b").disabled=false;}
</script></body></html>`;

const niceSignInError = (e) => {
  const m = String((e && e.message) || e);
  return /invalid_credentials|Invalid login/i.test(m)
    ? "Wrong email or password. (If you normally use Google or Apple to sign in to Nuvio, there's no password on this account yet.)"
    : /not.confirmed/i.test(m) ? "This email isn't confirmed yet. Check your inbox for Nuvio's email." : m;
};
const say = async (title, msg) => { const x = new Alert(); x.title = title; x.message = String(msg); x.addAction("OK"); await x.presentAlert(); };
const str = (v) => (typeof v === "string" ? v : "");

// Way 1: the normal pop-up. Some iOS versions return nothing from its text boxes; then we use way 2.
async function alertSignIn() {
  for (let tries = 0; tries < 3; tries++) {
    const a = new Alert();
    a.title = `Sign in to Nuvio (v${VERSION})`;
    a.message = "Your password goes straight to Nuvio and isn't saved. Only a login pass is kept, so the widgets stay signed in.";
    a.addTextField("Email");
    a.addSecureTextField("Password");
    a.addAction("Sign in");
    a.addCancelAction("Cancel");
    let idx;
    try { idx = await a.presentAlert(); } catch (e) { return { broken: true }; }
    if (idx === -1) return { cancelled: true };
    let email = "", password = "";
    try { email = str(a.textFieldValue(0)).trim(); password = str(a.textFieldValue(1)); } catch (e) {}
    if (!email || !password) return { broken: true };
    try { return { session: await signIn(email, password) }; }
    catch (e) { await say("Couldn't sign in", niceSignInError(e)); }
  }
  return { cancelled: true };
}

// Way 2: a small sign-in page. The sheet is opened FIRST and the page loaded into it
// (loading before presenting showed an empty sheet on iOS 26).
async function webSignIn() {
  const wv = new WebView();
  let closed = false;
  const shown = wv.present(false).then(() => { closed = true; return null; });
  await wv.loadHTML(LOGIN_HTML);
  const waitSubmit = () => wv.evaluateJavaScript(
    // Wrapped so the snippet itself evaluates to undefined: Scriptable rejects a function as a result.
    "(function () { if (window.__queued) { var q = window.__queued; window.__queued = null; completion(q); } else { window.__pending = completion; } })();", true);
  let s = null;
  while (!closed && !s) {
    const v = await Promise.race([waitSubmit(), shown]);
    if (!v || closed) break;
    try { s = await signIn(str(v.email), str(v.password)); }
    catch (e) { try { await wv.evaluateJavaScript("fail(" + JSON.stringify(niceSignInError(e)) + "); null;"); } catch (x) {} }
  }
  if (s) {
    try { await wv.evaluateJavaScript("setMsg(" + JSON.stringify("✓ Signed in. Close this page (top-left) to continue.") + ", true); null;"); } catch (x) {}
    await shown;
  }
  return s;
}

async function signInFlow() {
  const r = await alertSignIn();
  if (r.cancelled) return false;
  let s = r.session || null;
  if (!s && r.broken) {
    s = await webSignIn();
    if (!s) await say("Not signed in", "The sign-in page was closed before signing in. If it showed up blank, screenshot this and send it to Claude.");
  }
  if (!s) return false;
  // Save the login FIRST, so a later hiccup (profiles) never throws it away.
  s.profile = 1; s.profileName = "Main";
  const w1 = writeSession(s);
  if (!w1.ok) { await say("Signed in, but couldn't save the login", w1.errs.join("\n")); return false; }
  try { await chooseProfile(s); writeSession(s); }
  catch (e) { await say("Signed in ✓", "Couldn't load your Nuvio profiles, so using profile 1.\n\n" + (e.detail || e.message || e)); }
  if (!(await readSession())) { await say("Signed in, but the login didn't stick", "Saved it, but couldn't read it back. Send Claude a screenshot."); return false; }
  return true;
}

// In-app: rectangle + circle on a dark plate, scaled up (lock widgets can't be previewed directly)
async function previewLock() {
  const card = await loadCard(await liveSession());
  if (!card) return;
  const k = 3, pv = new DrawContext(); pv.size = new Size(300 * k, 130 * k); pv.opaque = true; pv.respectScreenScale = false;
  pv.setFillColor(new Color("#1b0b0b")); pv.fillRect(new Rect(0, 0, 300 * k, 130 * k));
  const r = LOCK_STYLE === "barcode" ? await drawLockBarcode(card) : await drawLockTicks(card), c = await drawLockCircle(card);
  pv.drawImageInRect(r, new Rect(20 * k, 27 * k, 172 * k, 76 * k)); pv.drawImageInRect(c, new Rect(206 * k, 27 * k, 76 * k, 76 * k));
  pv.setFont(Font.semiboldSystemFont(11 * k)); pv.setTextColor(new Color("#ffffff", 0.7)); pv.drawText(lockInline(card), new Point(20 * k, 6 * k));
  await QuickLook.present(pv.getImage());
}

async function main() {
  if (config.runsInWidget) { Script.setWidget(await buildWidget()); Script.complete(); return; }
  let s = await readSession();
  if (!s) { if (!(await signInFlow())) return Script.complete(); await diagnose(); }
  else {
    const a = new Alert();
    a.title = `Nuvio Up Next (v${VERSION})`;
    a.message = `Signed in · profile: ${s.profileName || s.profile || 1}`;
    a.addAction("Preview widget");
    a.addAction("Switch profile");
    a.addDestructiveAction("Sign out");
    a.addAction("Check connection");
    a.addAction("Preview lock screen");
    a.addAction("Check for update");
    a.addAction("Preview Mac Large");
    a.addCancelAction("Close");
    const i = await a.presentSheet();
    if (i === 3) { await diagnose(); return Script.complete(); }
    if (i === 4) { await previewLock(); return Script.complete(); }
    if (i === 5) { const v = await selfUpdate(true); const x = new Alert(); x.title = v ? `Updated to v${v}` : `You're on the latest (v${VERSION})`; x.message = v ? "Run the script again to use it. Widgets pick it up on their next refresh." : ""; x.addAction("OK"); await x.presentAlert(); return Script.complete(); }
    if (i === 6) { FAMILY = "large"; IS_XL = true; await (await buildWidget()).presentLarge(); return Script.complete(); }
    if (i === 1) { try { const live = await liveSession(); await chooseProfile(live); writeSession(live); } catch (e) {} }
    else if (i === 2) {
      try { const live = await liveSession(); await nuvioReq("/auth/v1/logout", {}, live.access_token); } catch (e) {}
      clearSession(); return Script.complete();
    } else if (i !== 0) return Script.complete();
  }
  const w = await buildWidget();
  if (IS_XL) await w.presentExtraLarge(); else await w.presentMedium();
  Script.complete();
}

try { await main(); }
catch (e) {
  if (config.runsInWidget) throw e;
  const x = new Alert(); x.title = "Nuvio Up Next error"; x.message = (String((e && e.message) || e) + (e && e.line ? `\n(line ${e.line})` : "") + "\n\n" + String((e && e.stack) || "")).slice(0, 600); x.addAction("OK"); await x.presentAlert();
  Script.complete();
}

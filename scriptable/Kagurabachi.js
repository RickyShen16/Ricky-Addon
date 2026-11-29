// ============================================
// KAGURABACHI: one script, every size (Scriptable)
//   • iPhone home: SMALL square
//   • Mac desktop: LARGE square
//   • Lock screen: RECTANGLE (same tick style as the Nuvio widget)
// Latest chapter + live countdown to the next one, on a katana-shaped
// progress bar that fills as the week runs out. Large adds the
// volume spines (all JP volumes) and the weekly release rhythm.
//
// Data (no login): WeebCentral series page (chapters + exact times),
// AniList (banner, cover), MangaDex (volume covers).
// SETUP: paste into Scriptable, name it "Kagurabachi", add a
// Scriptable widget (small / large / lock-screen rectangle),
// Script = Kagurabachi. Tap = open Tachimanga.
// ============================================

const WC_ID = "01J76XYGGM22WZP7T4TKA4ZFAF";             // WeebCentral
const ANILIST_ID = 169355;
const MANGADEX_ID = "d65c0332-3764-4c89-84bd-b1a4e7278ad7";
const TAP_URL = "tachimanga://";
const ACCENT = "#e8332a";                                // Kagurabachi red
const BG = "#0a0607";
const COND = (fs) => new Font("Futura-CondensedExtraBold", fs);
let FAMILY = config.runsInWidget ? config.widgetFamily : "small";
// iOS 26 Clear/Tinted home screens drop widget BACKGROUNDS, so the art goes in as content.
const GLASS_SAFE = true;
// Small home widget look: "eyes" (Chihiro's eyes + katana, from the official art) | "ink" (type-led, red ink)
// | "rotate" (a different volume cover each refresh) | "cover" (latest volume cover)
// | "kingyo" (drawn goldfish circling the number) | "wave" (seigaiha wave pattern + katana slash)
// | "koi" (orange/white/blue goldfish streaming through night water) | "asanoha" (hemp-leaf pattern + eclipse)
// | "koislash" (Koi + seigaiha waves + a katana slash through the water)
// | "sumi" (ink: katana + red/white/black goldfish, maple leaves, distressed serif number)
// | "inkKatana" / "inkKingyo" (your two reference paintings, text redrawn live on top)
// | "inkRed" (the koi + blossom painting on deep red, centred live text, clock countdown)
// | "blade" (deep red, koi, a katana down the middle; condensed numeral)
// | "flat" (solid crimson poster: black katana + koi silhouettes) | "sun" (black + solid red sun + white koi)
// | "kingyo2" (vol. 11 cover style: fat vermilion/white kingyo, water droplets, red logo, katana hilt)
const SMALL_STYLE = "flatBlack";

// ---------- storage ----------
const fm = FileManager.local();
const P = (n) => fm.joinPath(fm.documentsDirectory(), n);
const readJ = (n) => { try { return fm.fileExists(P(n)) ? JSON.parse(fm.readString(P(n))) : null; } catch (e) { return null; } };
const writeJ = (n, o) => { try { fm.writeString(P(n), JSON.stringify(o)); } catch (e) {} };

// ---------- data ----------
const clean = (s) => (s || "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/\s+/g, " ").trim();
// The full chapter list has every chapter with its exact release time (the series page only
// shows the newest few), so the weekly rhythm and break detection are accurate.
async function fetchChapters() {
  const r = new Request(`https://weebcentral.com/series/${WC_ID}/full-chapter-list`);
  r.headers = { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" }; r.timeoutInterval = 20;
  const html = await r.loadString();
  const chapters = [...html.matchAll(/<span class="">Chapter ([\d.]+)<\/span>[\s\S]*?datetime="([^"]+)"/g)]
    .map((m) => ({ num: parseFloat(m[1]), date: Date.parse(m[2]) }))
    .filter((c) => !isNaN(c.num) && !isNaN(c.date))
    .sort((a, b) => b.date - a.date).slice(0, 30);
  if (!chapters.length) throw new Error("no chapters");
  return { chapters, author: "HOKAZONO Takeru" };
}
async function fetchArt() {
  const cached = readJ("kagura-art.json");
  if (cached && Date.now() - cached.t < 3 * 86400e3) return cached;
  const out = { t: Date.now(), banner: null, cover: null, vols: [] };
  try {
    const r = new Request("https://graphql.anilist.co"); r.method = "POST"; r.timeoutInterval = 12;
    r.headers = { "Content-Type": "application/json", Accept: "application/json" };
    r.body = JSON.stringify({ query: `{Media(id:${ANILIST_ID}){bannerImage coverImage{extraLarge}}}` });
    const m = (await r.loadJSON()).data.Media; out.banner = m.bannerImage; out.cover = m.coverImage.extraLarge;
  } catch (e) {}
  try {
    const rq = new Request(`https://api.mangadex.org/cover?manga%5B%5D=${MANGADEX_ID}&order%5Bvolume%5D=desc&limit=40`);
    rq.headers = MD_UA; rq.timeoutInterval = 12;
    const j = await rq.loadJSON();
    const seen = new Set();
    for (const c of j.data || []) {
      const v = parseInt(c.attributes.volume, 10); if (!v || seen.has(v) || c.attributes.locale !== "ja") continue;
      seen.add(v); out.vols.push({ v, url: `https://uploads.mangadex.org/covers/${MANGADEX_ID}/${c.attributes.fileName}.256.jpg` });
    }
    out.vols.sort((a, b) => a.v - b.v);
  } catch (e) {}
  if (!out.banner && cached) return cached;
  writeJ("kagura-art.json", out);
  return out;
}
// MangaDex turns away browser-looking requests; it wants apps to name themselves.
const MD_UA = { "User-Agent": "KagurabachiWidget/1.0 (Scriptable)" };
async function img(url) { if (!url) return null; try { const r = new Request(url); r.timeoutInterval = 15; if (url.includes("mangadex.org")) r.headers = MD_UA; return await r.loadImage(); } catch (e) { return null; } }

// When's the next chapter? Weekly by default; uses the gap the chapters actually keep.
function schedule(chs) {
  const last = chs[0], gaps = [];
  for (let i = 0; i < Math.min(6, chs.length - 1); i++) gaps.push(chs[i].date - chs[i + 1].date);
  const wk = 7 * 86400e3, typical = gaps.filter((g) => g > 5 * 86400e3 && g < 9 * 86400e3).length >= 2 ? wk : wk;
  let next = last.date + typical; const now = Date.now();
  const late = now - next;
  const state = late > 2 * 86400e3 ? "break" : late > 0 ? "due" : "wait";
  const frac = Math.max(0, Math.min(1, (now - last.date) / (next - last.date)));
  return { last, next, nextNum: Math.floor(last.num) + 1, state, frac, isNew: now - last.date < 48 * 3600e3 };
}
function countdown(ms) {
  if (ms <= 0) return "ANY MOMENT";
  const m = Math.round(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return d > 0 ? `${d}D ${String(h).padStart(2, "0")}H` : h > 0 ? `${h}H ${String(mm).padStart(2, "0")}M` : `${mm}M`;
}
const DOW = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"], MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const fmtDay = (t) => { const d = new Date(t); return `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`; };
const fmtTime = (t) => { const d = new Date(t); const h = d.getHours(); return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`; };
function ago(t) { const h = Math.round((Date.now() - t) / 3600e3); return h < 1 ? "JUST NOW" : h < 24 ? `${h}H AGO` : `${Math.round(h / 24)}D AGO`; }

// ---------- drawing ----------
const col = (h, a = 1) => new Color(h, a);
function ctxOf(w, h, opaque = true) { const c = new DrawContext(); c.size = new Size(w, h); c.opaque = opaque; c.respectScreenScale = true; if (opaque) { c.setFillColor(col(BG)); c.fillRect(new Rect(0, 0, w, h)); } return c; }
function txt(ctx, t, x, y, w, font, color, align = "left") { ctx.setFont(font); ctx.setTextColor(color); if (align === "right") ctx.setTextAlignedRight(); else if (align === "center") ctx.setTextAlignedCenter(); else ctx.setTextAlignedLeft(); ctx.drawTextInRect(t, new Rect(x, y, w, 120)); }
function rr(ctx, x, y, w, h, r, color) { const p = new Path(); p.addRoundedRect(new Rect(x, y, w, h), r, r); ctx.addPath(p); ctx.setFillColor(color); ctx.fillPath(); }
function poly(ctx, pts, color) { const p = new Path(); p.move(new Point(pts[0][0], pts[0][1])); for (const q of pts.slice(1)) p.addLine(new Point(q[0], q[1])); p.closeSubpath(); ctx.addPath(p); ctx.setFillColor(color); ctx.fillPath(); }
function cropTo(im, w, h, fy = 0.4, fx = 0.5) { const c = new DrawContext(); c.size = new Size(w, h); c.opaque = false; c.respectScreenScale = true; const s = Math.max(w / im.size.width, h / im.size.height), iw = im.size.width * s, ih = im.size.height * s; c.drawImageInRect(im, new Rect((w - iw) * fx, (h - ih) * fy, iw, ih)); return c.getImage(); }
function vgrad(ctx, x, w, y0, y1, hex, a0, a1) { for (let y = y0; y < y1; y++) { const t = (y - y0) / (y1 - y0); ctx.setFillColor(col(hex, a0 + (a1 - a0) * t)); ctx.fillRect(new Rect(x, y, w, 1)); } }
function hgrad(ctx, x0, x1, y, h, hex, a0, a1) { for (let x = x0; x < x1; x++) { const t = (x - x0) / (x1 - x0); ctx.setFillColor(col(hex, a0 + (a1 - a0) * t)); ctx.fillRect(new Rect(x, y, 1, h)); } }

// The katana progress bar: wrapped hilt (tsuka), guard (tsuba), blade that fills red to `frac`.
function katana(ctx, x, y, w, h, frac, mono = false) {
  const hiltW = Math.round(w * 0.2), gx = x + hiltW, bx = gx + Math.max(3, h * 0.45), tip = x + w, bw = tip - bx;
  const steel = mono ? col("#ffffff", 0.25) : col("#3a3033"), fill = mono ? col("#ffffff") : col(ACCENT);
  // hilt: dark wrap with diamond pattern
  rr(ctx, x, y - h * 0.15, hiltW, h * 1.3, h * 0.35, mono ? col("#ffffff", 0.9) : col("#16100f"));
  if (!mono) for (let dx = x + h * 0.5; dx < gx - h * 0.4; dx += h * 1.1) poly(ctx, [[dx, y + h * 0.5 - h * 0.42], [dx + h * 0.42, y + h * 0.5], [dx, y + h * 0.5 + h * 0.42], [dx - h * 0.42, y + h * 0.5]], col("#c9a24a", 0.9));
  // guard
  rr(ctx, gx, y - h * 0.45, Math.max(3, h * 0.45), h * 1.9, h * 0.2, mono ? col("#ffffff") : col("#c9a24a"));
  // blade: straight spine, edge sweeping up to the tip
  const blade = (x1) => { const xe = Math.min(x1, tip); const pts = [[bx, y], [Math.min(xe, tip - h * 1.4), y]]; if (xe > tip - h * 1.4) pts.push([xe, y + h * 0.5 * Math.min(1, (xe - (tip - h * 1.4)) / (h * 1.4))]); pts.push([Math.min(xe, tip - h * 1.4), y + h]); pts.push([bx, y + h]); return pts; };
  poly(ctx, [[bx, y], [tip - h * 1.4, y], [tip, y + h * 0.5], [tip - h * 1.4, y + h], [bx, y + h]], steel);
  if (frac > 0) poly(ctx, blade(bx + bw * frac), fill);
  if (!mono) rr(ctx, bx, y + 1, bw - h * 1.4, Math.max(1, h * 0.14), 0.5, col("#ffffff", 0.28));   // light on the spine
}

// ---------- SMALL (home, square) ----------
// Place image so the point (fx, fy) (fractions of the image) lands at (px, py), scaled to `h` tall.
function zoomTo(ctx, im, h, fx, fy, px, py, W, H) {
  const s = h / im.size.height, iw = im.size.width * s, ih = h;
  const c = new DrawContext(); c.size = new Size(W, H); c.opaque = false; c.respectScreenScale = true;
  c.drawImageInRect(im, new Rect(px - iw * fx, py - ih * fy, iw, ih));
  ctx.drawImageInRect(c.getImage(), new Rect(0, 0, W, H));
}
function smallFooter(ctx, sc, S) {
  const label = sc.state === "break" ? "ON BREAK?" : sc.state === "due" ? `CH ${sc.nextNum} DUE` : `NEXT · CH ${sc.nextNum}`;
  txt(ctx, label, 13, 138, 100, Font.heavySystemFont(8), col("#ffffff", 0.8));
  txt(ctx, sc.state === "wait" ? countdown(sc.next - Date.now()) : "", S - 13 - 80, 136, 80, COND(11), col(ACCENT), "right");
  katana(ctx, 13, 155, S - 26, 5, sc.frac);
}
function smallKicker(ctx, sc, S) {
  rr(ctx, 12, 15, 6, 6, 3, col(ACCENT));
  txt(ctx, "KAGURABACHI", 22, 12, 120, Font.heavySystemFont(9), col("#ffffff", 0.92));
  if (sc.isNew) { rr(ctx, S - 12 - 34, 11, 34, 15, 7.5, col(ACCENT)); txt(ctx, "NEW", S - 12 - 34, 13, 34, Font.heavySystemFont(8.5), col("#ffffff"), "center"); }
}

// EYES: Chihiro's eyes + blade, cropped tight from the official banner, red-graded
async function drawSmallEyes(d) {
  const S = 170, ctx = ctxOf(S, S), sc = d.sc, b = await img(d.art.banner);
  if (b) zoomTo(ctx, b, 300, 0.565, 0.5, 92, 66, S, S);
  ctx.setFillColor(col("#3a0503", 0.28)); ctx.fillRect(new Rect(0, 0, S, S));
  vgrad(ctx, 0, S, 0, 34, BG, 0.85, 0); vgrad(ctx, 0, S, 78, S, BG, 0, 0.97);
  smallKicker(ctx, sc, S);
  txt(ctx, "CH", 14, 92, 30, Font.heavySystemFont(8.5), col(ACCENT));
  txt(ctx, String(sc.last.num), 11, 98, 120, COND(36), col("#ffffff"));
  txt(ctx, sc.isNew ? "OUT NOW" : ago(sc.last.date), S - 13 - 80, 112, 80, Font.heavySystemFont(8), col("#ffffff", 0.6), "right");
  smallFooter(ctx, sc, S);
  return ctx.getImage();
}

// INK: type-led. Huge chapter number over a red ink smear from the banner, vertical katakana.
async function drawSmallInk(d) {
  const S = 170, ctx = ctxOf(S, S), sc = d.sc, b = await img(d.art.banner);
  if (b) { zoomTo(ctx, b, 420, 0.16, 0.5, 40, 80, S, S); ctx.setFillColor(col(BG, 0.55)); ctx.fillRect(new Rect(0, 0, S, S)); }
  vgrad(ctx, 0, S, 110, S, BG, 0, 0.95);
  smallKicker(ctx, sc, S);
  [..."カグラバチ"].forEach((ch, i) => txt(ctx, ch, S - 26, 34 + i * 17, 18, Font.heavySystemFont(12.5), col("#ffffff", 0.8), "center"));
  txt(ctx, String(sc.last.num), 8, 26, 140, COND(78), col("#ffffff"));
  txt(ctx, `CH · ${fmtDay(sc.last.date)}`, 13, 116, 120, Font.heavySystemFont(8), col(ACCENT));
  smallFooter(ctx, sc, S);
  return ctx.getImage();
}

// ROTATE: a different volume cover every refresh (cycles through the hour), cropped to the character
async function drawSmallRotate(d) {
  const S = 170, ctx = ctxOf(S, S), sc = d.sc, vols = d.art.vols;
  const v = vols.length ? vols[Math.floor(Date.now() / 3600e3) % vols.length] : null;
  const cover = await img(v ? v.url.replace(".256.jpg", ".512.jpg") : d.art.cover);
  if (cover) zoomTo(ctx, cover, 300, 0.5, 0.55, 85, 70, S, S);
  vgrad(ctx, 0, S, 0, 36, BG, 0.88, 0); vgrad(ctx, 0, S, 66, 110, BG, 0, 0.85); ctx.setFillColor(col(BG, 0.94)); ctx.fillRect(new Rect(0, 110, S, S - 110));
  smallKicker(ctx, sc, S);
  if (v && !sc.isNew) { rr(ctx, S - 12 - 40, 11, 40, 15, 7.5, col("#000000", 0.55)); txt(ctx, `VOL ${v.v}`, S - 12 - 40, 13, 40, Font.heavySystemFont(8), col("#ffffff"), "center"); }
  txt(ctx, "CH", 14, 92, 30, Font.heavySystemFont(8.5), col(ACCENT));
  txt(ctx, String(sc.last.num), 11, 98, 120, COND(36), col("#ffffff"));
  txt(ctx, ago(sc.last.date), S - 13 - 80, 112, 80, Font.heavySystemFont(8), col("#ffffff", 0.6), "right");
  smallFooter(ctx, sc, S);
  return ctx.getImage();
}

// ---- drawn (no artwork) ----
function circle(ctx, cx, cy, r, color, fill = true, lw = 1) { const p = new Path(); p.addEllipse(new Rect(cx - r, cy - r, r * 2, r * 2)); ctx.addPath(p); if (fill) { ctx.setFillColor(color); ctx.fillPath(); } else { ctx.setStrokeColor(color); ctx.setLineWidth(lw); ctx.strokePath(); } }
// A goldfish facing `ang` (radians), drawn from rotated points.
function goldfish(ctx, cx, cy, ang, sc, body, fin) {
  const R = (x, y) => new Point(cx + (x * Math.cos(ang) - y * Math.sin(ang)) * sc, cy + (x * Math.sin(ang) + y * Math.cos(ang)) * sc);
  const shape = (pts, color) => { const p = new Path(); p.move(R(...pts[0])); for (let i = 1; i < pts.length; i += 3) p.addCurve(R(...pts[i + 2]), R(...pts[i]), R(...pts[i + 1])); p.closeSubpath(); ctx.addPath(p); ctx.setFillColor(color); ctx.fillPath(); };
  // flowing double tail
  shape([[-6, 0], [-14, -3], [-22, -14], [-27, -11], [-22, -5], [-21, 0], [-15, -1]], fin);
  shape([[-6, 0], [-14, 3], [-22, 14], [-27, 11], [-22, 5], [-21, 0], [-15, 1]], fin);
  // fins
  shape([[1, -4], [-2, -11], [-6, -12], [-5, -9], [-4, -6], [-3, -5], [-1, -4]], fin);
  shape([[1, 4], [-1, 8], [-4, 10], [-4, 7], [-3, 6], [-2, 5], [0, 4]], fin);
  // body
  shape([[10, 0], [9, -7], [-2, -7], [-9, -1], [-11, -0.5], [-11, 0.5], [-9, 1], [-2, 7], [9, 7], [10, 0]], body);
  const e = R(5, -1.6); circle(ctx, e.x, e.y, 1.1 * sc, col("#120607"));
  const h = R(2, -3.5); circle(ctx, h.x, h.y, 1.4 * sc, col("#ffffff", 0.35));
}
async function drawSmallKingyo(d) {
  const S = 170, ctx = ctxOf(S, S), sc = d.sc, cx = 85, cy = 72;
  // dark water + ripples
  for (let r = 96; r > 0; r -= 4) circle(ctx, cx, cy, r, col("#1a0709", 0.06));
  for (const r of [30, 44, 58, 74]) circle(ctx, cx, cy, r, col(ACCENT, 0.13), false, 0.8);
  // five goldfish swimming clockwise around the number
  const fish = [[0, 1.05], [1.25, 0.9], [2.5, 1.1], [3.75, 0.85], [5.0, 1.0]];
  fish.forEach(([a, k], i) => {
    const rad = 52 + (i % 2) * 8, x = cx + rad * Math.cos(a), y = cy + rad * Math.sin(a) * 0.82;
    goldfish(ctx, x, y, a + Math.PI / 2 + 0.25, 0.95 * k, col(i % 2 ? "#ff6a3d" : ACCENT), col(i % 2 ? "#ff8a5c" : "#ff5a4a", 0.6));
  });
  smallKicker(ctx, sc, S);
  txt(ctx, String(sc.last.num), 0, cy - 24, S, COND(40), col("#ffffff"), "center");
  txt(ctx, "CHAPTER", 0, cy + 22, S, Font.heavySystemFont(7.5), col(ACCENT), "center");
  vgrad(ctx, 0, S, 120, S, BG, 0, 0.9);
  smallFooter(ctx, sc, S);
  return ctx.getImage();
}
async function drawSmallWave(d) {
  const S = 170, ctx = ctxOf(S, S), sc = d.sc;
  // seigaiha: rows of overlapping fan-circles, each with concentric rings
  const r = 15;
  for (let row = 0, y = -r; y < S + r; row++, y += r / 2) {
    for (let x = (row % 2) * r - r; x < S + r * 2; x += r * 2) {
      circle(ctx, x, y, r, col(BG));
      for (let k = 0; k < 4; k++) circle(ctx, x, y, r - k * 3.6, col(ACCENT, 0.42 - k * 0.07), false, 1.1);
    }
  }
  // fade the pattern into black toward the bottom-left, keep it rich top-right
  for (let y = 0; y < S; y++) { ctx.setFillColor(col(BG, 0.25 + 0.7 * (y / S))); ctx.fillRect(new Rect(0, y, S, 1)); }
  // katana slash: white blade with a red edge, top-right to lower-left
  const sl = (o, w, c) => poly(ctx, [[S + 10, 30 + o], [S + 10, 30 + o + w], [-10, 84 + o + w * 0.4], [-10, 84 + o]], c);
  sl(-3, 9, col(ACCENT, 0.35)); sl(0, 3.2, col("#ffffff", 0.95)); sl(3.2, 1.6, col(ACCENT));
  smallKicker(ctx, sc, S);
  txt(ctx, "CH", 14, 92, 30, Font.heavySystemFont(8.5), col(ACCENT));
  txt(ctx, String(sc.last.num), 11, 98, 120, COND(36), col("#ffffff"));
  txt(ctx, sc.isNew ? "OUT NOW" : ago(sc.last.date), S - 13 - 80, 112, 80, Font.heavySystemFont(8), col("#ffffff", 0.6), "right");
  smallFooter(ctx, sc, S);
  return ctx.getImage();
}

// deterministic "random" so the picture doesn't jump around between refreshes
const rnd = (i) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

// A calico goldfish: white body with orange patches, sheer blue-white tail. `pal` picks the colouring.
function calico(ctx, cx, cy, ang, sc, pal) {
  const R = (x, y) => new Point(cx + (x * Math.cos(ang) - y * Math.sin(ang)) * sc, cy + (x * Math.sin(ang) + y * Math.cos(ang)) * sc);
  const shape = (pts, color) => { const p = new Path(); p.move(R(...pts[0])); for (let i = 1; i < pts.length; i += 3) p.addCurve(R(...pts[i + 2]), R(...pts[i]), R(...pts[i + 1])); p.closeSubpath(); ctx.addPath(p); ctx.setFillColor(color); ctx.fillPath(); };
  const dot = (x, y, r, c) => { const q = R(x, y); circle(ctx, q.x, q.y, r * sc, c); };
  const P = {
    calico: { body: "#f6f1ea", patch: "#ff7a2f", tail: "#d9ecff", tailA: 0.55, ray: "#8fc3ff" },
    orange: { body: "#ff7a2f", patch: "#ffb26b", tail: "#ffc08a", tailA: 0.6, ray: "#ffffff" },
    blue:   { body: "#9fd2ff", patch: "#ffffff", tail: "#b9e0ff", tailA: 0.45, ray: "#ffffff" },
  }[pal];
  // long veil tail (two lobes) + rays
  shape([[-7, 0], [-16, -2], [-26, -16], [-33, -13], [-27, -6], [-26, 0], [-17, -1]], col(P.tail, P.tailA));
  shape([[-7, 0], [-16, 2], [-26, 16], [-33, 13], [-27, 6], [-26, 0], [-17, 1]], col(P.tail, P.tailA));
  for (const yy of [-9, -4, 4, 9]) { const a = R(-9, yy * 0.2), b = R(-29, yy); const l = new Path(); l.move(a); l.addLine(b); ctx.addPath(l); ctx.setStrokeColor(col(P.ray, 0.35)); ctx.setLineWidth(0.5 * sc); ctx.strokePath(); }
  // fins
  shape([[1, -5], [-2, -12], [-7, -13], [-6, -9], [-5, -7], [-3, -6], [-1, -5]], col(P.tail, P.tailA + 0.15));
  shape([[1, 5], [-1, 9], [-5, 11], [-5, 8], [-4, 7], [-2, 6], [0, 5]], col(P.tail, P.tailA + 0.15));
  // body + patches
  shape([[10, 0], [9, -7], [-2, -7.5], [-9, -1], [-11, -0.5], [-11, 0.5], [-9, 1], [-2, 7.5], [9, 7], [10, 0]], col(P.body));
  dot(4, -2.5, 3.2, col(P.patch)); dot(-3, 1.5, 3.6, col(P.patch)); dot(-7, -2, 1.8, col(P.patch, 0.9));
  dot(6, -1.6, 1.1, col("#0b0f1a")); dot(3.5, -4, 1.2, col("#ffffff", 0.6));
}
// red katakana logo with the English name underneath
function logoBlock(ctx) {
  txt(ctx, "カグラバチ", 12, 9, 130, Font.heavySystemFont(14.5), col("#ec4524"));
  txt(ctx, "K A G U R A B A C H I", 13, 28, 130, Font.heavySystemFont(6.5), col("#ffffff", 0.75));
}
// the shared night-water + goldfish stream (Koi), so both fish designs match
function koiWater(ctx, S) {
  for (let r = 240; r > 0; r -= 6) circle(ctx, 150, 10, r, col("#16305e", 0.05));
  ctx.setFillColor(col("#050a18", 0.35)); ctx.fillRect(new Rect(0, 0, S, S));
  for (let i = 0; i < 26; i++) { const x = rnd(i) * S, y = rnd(i + 50) * 120, r = 3 + rnd(i + 99) * 9; circle(ctx, x, y, r, col("#9fd2ff", 0.035 + rnd(i + 7) * 0.03)); }
}
function koiStream(ctx, fish) {
  const B = (t) => { const p0 = [150, 168], p1 = [172, 104], p2 = [128, 52], p3 = [92, -6]; const u = 1 - t;
    return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]; };
  for (const [t, k, pal, off] of fish) {
    const [x, y] = B(t), [x2, y2] = B(Math.min(1, t + 0.02)), a = Math.atan2(y2 - y, x2 - x);
    calico(ctx, x + off * Math.cos(a + Math.PI / 2), y + off * Math.sin(a + Math.PI / 2), a, k, pal);
  }
}
// KOI × SLASH: Koi's water and fish, seigaiha waves rippling in pale blue, and a katana cut through the water
async function drawSmallKoiSlash(d) {
  const S = 170, ctx = ctxOf(S, S), sc = d.sc;
  koiWater(ctx, S);
  // seigaiha in pale blue, strongest on the right, fading out to the left/bottom
  const r = 13;
  for (let row = 0, y = -r; y < S + r; row++, y += r / 2)
    for (let x = (row % 2) * r - r; x < S + r * 2; x += r * 2) {
      const fade = Math.max(0, Math.min(1, (x - 40) / 110)) * Math.max(0, 1 - y / 190);
      if (fade < 0.05) continue;
      circle(ctx, x, y, r, col("#0a1430", 0.9 * fade));
      for (let k = 0; k < 3; k++) circle(ctx, x, y, r - k * 3.8, col("#9fd2ff", (0.24 - k * 0.05) * fade), false, 0.9);
    }
  // the slash: white blade, red edge, faint glow, cutting down-left through the water
  const A = [S + 8, 78], Z = [40, 132];
  const band = (o, w, c) => poly(ctx, [[A[0], A[1] + o], [A[0], A[1] + o + w], [Z[0] - 8, Z[1] + o + w * 0.3], [Z[0] - 8, Z[1] + o]], c);
  band(-4, 10, col("#ec4524", 0.22)); band(0, 2.8, col("#ffffff", 0.95)); band(2.8, 1.4, col("#ec4524"));
  // spray along the cut
  for (let i = 0; i < 14; i++) { const t = rnd(i + 700), x = A[0] + (Z[0] - A[0]) * t, y = A[1] + (Z[1] - A[1]) * t, o = (rnd(i + 720) - 0.5) * 18;
    circle(ctx, x + o * 0.6, y + o, 0.7 + rnd(i + 740) * 1.6, col("#ffffff", 0.75)); }
  // goldfish swim over the cut
  koiStream(ctx, [[0.3, 1.0, "calico", -14], [0.46, 0.8, "blue", 4], [0.6, 0.95, "orange", -18], [0.74, 0.8, "calico", 6], [0.88, 0.72, "blue", -10]]);
  for (let i = 0; i < 7; i++) circle(ctx, 70 + rnd(i + 3) * 90, 30 + rnd(i + 11) * 80, 1 + rnd(i + 5) * 1.6, col("#d9ecff", 0.35), false, 0.6);
  vgrad(ctx, 0, S, 118, 136, "#050a18", 0, 0.85); ctx.setFillColor(col("#050a18", 0.88)); ctx.fillRect(new Rect(0, 136, S, S - 136));
  logoBlock(ctx);
  if (sc.isNew) { rr(ctx, S - 12 - 34, 11, 34, 15, 7.5, col("#ec4524")); txt(ctx, "NEW", S - 12 - 34, 13, 34, Font.heavySystemFont(8.5), col("#ffffff"), "center"); }
  txt(ctx, "CHAPTER", 14, 48, 80, Font.heavySystemFont(7.5), col("#9fd2ff"));
  txt(ctx, String(sc.last.num), 10, 54, 120, COND(44), col("#ffffff"));
  txt(ctx, sc.isNew ? "OUT NOW" : ago(sc.last.date), 14, 106, 90, Font.heavySystemFont(8), col("#ffffff", 0.55));
  smallFooter(ctx, sc, S);
  return ctx.getImage();
}

async function drawSmallKoi(d) {
  const S = 170, ctx = ctxOf(S, S), sc = d.sc;
  // night water: indigo, lighter toward the top-right where the light falls
  for (let r = 240; r > 0; r -= 6) circle(ctx, 150, 10, r, col("#16305e", 0.05));
  ctx.setFillColor(col("#050a18", 0.35)); ctx.fillRect(new Rect(0, 0, S, S));
  // caustics: soft light patches
  for (let i = 0; i < 26; i++) { const x = rnd(i) * S, y = rnd(i + 50) * 120, r = 3 + rnd(i + 99) * 9; circle(ctx, x, y, r, col("#9fd2ff", 0.035 + rnd(i + 7) * 0.03)); }
  // ripples where the fish break the surface
  for (const [x, y, r] of [[118, 30, 10], [118, 30, 17], [118, 30, 25]]) circle(ctx, x, y, r, col("#bfe3ff", 0.12), false, 0.7);
  // a stream of goldfish curving up from the bottom-right, each facing along the curve
  const B = (t) => { const p0 = [150, 168], p1 = [172, 104], p2 = [128, 52], p3 = [92, -6]; const u = 1 - t;
    return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]; };
  const fish = [[0.34, 1.05, "calico", -14], [0.48, 0.8, "blue", 4], [0.6, 0.95, "orange", -18], [0.74, 0.8, "calico", 6], [0.88, 0.72, "blue", -10]];
  for (const [t, k, pal, off] of fish) {
    const [x, y] = B(t), [x2, y2] = B(Math.min(1, t + 0.02)), a = Math.atan2(y2 - y, x2 - x);
    calico(ctx, x + off * Math.cos(a + Math.PI / 2), y + off * Math.sin(a + Math.PI / 2), a, k, pal);
  }
  // bubbles
  for (let i = 0; i < 9; i++) circle(ctx, 60 + rnd(i + 3) * 100, 20 + rnd(i + 11) * 90, 1 + rnd(i + 5) * 1.8, col("#d9ecff", 0.35), false, 0.6);
  vgrad(ctx, 0, S, 112, S, "#050a18", 0, 0.92);
  logoBlock(ctx);
  if (sc.isNew) { rr(ctx, S - 12 - 34, 11, 34, 15, 7.5, col("#ff7a2f")); txt(ctx, "NEW", S - 12 - 34, 13, 34, Font.heavySystemFont(8.5), col("#ffffff"), "center"); }
  txt(ctx, "CHAPTER", 14, 48, 80, Font.heavySystemFont(7.5), col("#9fd2ff"));
  txt(ctx, String(sc.last.num), 10, 54, 120, COND(44), col("#ffffff"));
  txt(ctx, sc.isNew ? "OUT NOW" : ago(sc.last.date), 14, 106, 90, Font.heavySystemFont(8), col("#ffffff", 0.55));
  smallFooter(ctx, sc, S);
  return ctx.getImage();
}

// ASANOHA: hemp-leaf pattern in thin gold on deep crimson, a black eclipse with a red rim behind the number
async function drawSmallAsanoha(d) {
  const S = 170, ctx = ctxOf(S, S), sc = d.sc;
  for (let y = 0; y < S; y++) { const t = y / S; ctx.setFillColor(col("#5c0c0a", 1 - t * 0.65)); ctx.fillRect(new Rect(0, y, S, 1)); }
  // triangle grid; every triangle gets its edges + spokes from its centre to the corners (the hemp-leaf star)
  const a = 24, h = a * Math.sqrt(3) / 2, segs = [];
  for (let j = -1; j * h < S + h; j++) for (let i = -2; i * a < S + a * 2; i++) {
    const x0 = i * a + (j % 2 ? a / 2 : 0), y0 = j * h;
    for (const up of [true, false]) {
      const t = up ? [[x0, y0 + h], [x0 + a, y0 + h], [x0 + a / 2, y0]] : [[x0 + a / 2, y0], [x0 + a * 1.5, y0], [x0 + a, y0 + h]];
      const c = [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3];
      for (let k = 0; k < 3; k++) { segs.push([t[k], t[(k + 1) % 3]]); segs.push([c, t[k]]); }
    }
  }
  const path = new Path(); for (const [p, q] of segs) { path.move(new Point(p[0], p[1])); path.addLine(new Point(q[0], q[1])); }
  ctx.addPath(path); ctx.setStrokeColor(col("#e8c27a", 0.32)); ctx.setLineWidth(0.7); ctx.strokePath();
  // fade the pattern out toward the bottom
  vgrad(ctx, 0, S, 70, S, BG, 0, 0.95);
  // eclipse: black disc with a thin red ring + glow, behind the number
  const ex = 112, ey = 66;
  for (let r = 58; r > 46; r -= 2) circle(ctx, ex, ey, r, col(ACCENT, 0.05));
  circle(ctx, ex, ey, 45, col("#0a0304")); circle(ctx, ex, ey, 45, col(ACCENT), false, 2);
  circle(ctx, ex - 6, ey + 4, 43, col("#ffffff", 0.06), false, 0.8);
  // a thin vertical katana line through the eclipse
  rr(ctx, ex + 30, 6, 1.6, 112, 0.8, col("#ffffff", 0.85)); rr(ctx, ex + 31.6, 6, 0.8, 112, 0.4, col(ACCENT));
  rr(ctx, ex + 26, 22, 10, 3, 1, col("#e8c27a"));
  smallKicker(ctx, sc, S);
  txt(ctx, "CH", ex - 40, ey - 31, 80, Font.heavySystemFont(8), col(ACCENT), "center");
  txt(ctx, String(sc.last.num), ex - 60, ey - 24, 120, COND(40), col("#ffffff"), "center");
  txt(ctx, sc.isNew ? "OUT NOW" : ago(sc.last.date), ex - 50, ey + 22, 100, Font.heavySystemFont(7.5), col("#ffffff", 0.55), "center");
  smallFooter(ctx, sc, S);
  return ctx.getImage();
}

// ---- KINGYO II: built from the volume 11 cover's language ----
const VERM = "#ec4524", PAPER = "#f3eee6", INK = "#0c0a0b", GOLD = "#c9a65a";
// a glossy water droplet: dark core, white rim, highlight, tiny glint
function droplet(ctx, x, y, r) {
  circle(ctx, x, y, r, col("#000000", 0.35));
  circle(ctx, x, y, r, col("#ffffff", 0.85), false, Math.max(0.6, r * 0.12));
  const h = new Path(); h.addEllipse(new Rect(x - r * 0.62, y - r * 0.6, r * 0.55, r * 0.38)); ctx.addPath(h); ctx.setFillColor(col("#ffffff", 0.9)); ctx.fillPath();
  circle(ctx, x + r * 0.35, y + r * 0.4, Math.max(0.5, r * 0.1), col("#ffffff", 0.8));
}
// fat fancy goldfish (oranda/ranchu), facing `ang`; vermilion + white + black spots, big glossy eye
function fancyKingyo(ctx, cx, cy, ang, sc, seed) {
  const R = (x, y) => new Point(cx + (x * Math.cos(ang) - y * Math.sin(ang)) * sc, cy + (x * Math.sin(ang) + y * Math.cos(ang)) * sc);
  const shape = (pts, color) => { const p = new Path(); p.move(R(...pts[0])); for (let i = 1; i < pts.length; i += 3) p.addCurve(R(...pts[i + 2]), R(...pts[i]), R(...pts[i + 1])); p.closeSubpath(); ctx.addPath(p); ctx.setFillColor(color); ctx.fillPath(); };
  const dot = (x, y, r, c) => { const q = R(x, y); circle(ctx, q.x, q.y, r * sc, c); };
  // big flowing tail, sheer, with ink-wash ribs
  shape([[-9, 0], [-16, -6], [-30, -20], [-36, -12], [-31, -6], [-33, 0], [-20, -1]], col(PAPER, 0.55));
  shape([[-9, 0], [-16, 6], [-30, 20], [-36, 12], [-31, 6], [-33, 0], [-20, 1]], col(PAPER, 0.55));
  shape([[-10, 0], [-17, -4], [-26, -12], [-28, -6], [-25, -2], [-26, 2], [-17, 1]], col(VERM, 0.55));
  for (const yy of [-14, -8, -3, 3, 8, 14]) { const l = new Path(); l.move(R(-11, yy * 0.15)); l.addLine(R(-31, yy)); ctx.addPath(l); ctx.setStrokeColor(col(INK, 0.35)); ctx.setLineWidth(0.5 * sc); ctx.strokePath(); }
  // fins
  shape([[2, -9], [-2, -16], [-9, -17], [-8, -12], [-6, -10], [-3, -9], [0, -9]], col(VERM, 0.8));
  shape([[2, 9], [0, 14], [-5, 16], [-5, 12], [-3, 11], [-1, 10], [1, 9]], col(PAPER, 0.75));
  // round body (paper white)
  shape([[14, 0], [14, -9], [5, -12], [-3, -11.5], [-10, -11], [-14, -5], [-13, 0], [-12, 5], [-9, 11], [-3, 11.5], [5, 12], [14, 9], [14, 0]], col(PAPER));
  // vermilion mottling + ink spots (kept inside the body)
  const pr = [[2, -5, 5.5], [-6, 2, 6], [7, 5, 3.5], [-8, -6, 3.2], [9, -6, 3], [0, 7, 3]];
  pr.forEach(([x, y, r], i) => { if (rnd(seed + i) > 0.15) dot(x, y, r, col(VERM, 0.95)); });
  [[-3, -2, 1.4], [4, 2, 1.1], [-9, 4, 1.2], [1, -9, 0.9], [-5, 8, 1]].forEach(([x, y, r], i) => { if (rnd(seed + 20 + i) > 0.3) dot(x, y, r, col(INK, 0.9)); });
  // head cap (wen) + big glossy eye
  dot(10, -2, 4.6, col(VERM));
  dot(9, -4.2, 3.4, col(INK)); dot(8, -5.4, 1.3, col("#ffffff", 0.95)); dot(10.2, -3.2, 0.6, col("#ffffff", 0.7));
}
// the katana hilt (tsuka) running down the left edge, like the cover: dark wrap, gold diamonds, round gold guard
function hiltDown(ctx, x, y0, y1, w) {
  rr(ctx, x, y0, w, y1 - y0, w * 0.3, col("#3a2c2a")); rr(ctx, x + 1.5, y0, w - 3, y1 - y0, w * 0.25, col("#241b1a"));
  for (let y = y0 + 4; y < y1 - w * 0.6; y += w * 1.05) poly(ctx, [[x + w / 2, y], [x + w * 0.88, y + w * 0.5], [x + w / 2, y + w], [x + w * 0.12, y + w * 0.5]], col(GOLD, 0.9));
  rr(ctx, x - 1, y1 - 4, w + 2, 5, 1.5, col(GOLD));                                      // collar
  const t = new Path(); t.addEllipse(new Rect(x + w / 2 - 17, y1, 34, 9)); ctx.addPath(t); ctx.setFillColor(col(GOLD)); ctx.fillPath();
  const t2 = new Path(); t2.addEllipse(new Rect(x + w / 2 - 12, y1 + 2, 24, 5)); ctx.addPath(t2); ctx.setFillColor(col("#8a6d34")); ctx.fillPath();
}
async function drawSmallKingyo2(d) {
  const S = 170, ctx = ctxOf(S, S), sc = d.sc;
  ctx.setFillColor(col(INK)); ctx.fillRect(new Rect(0, 0, S, S));
  // grey ink wash
  for (let i = 0; i < 14; i++) { const x = rnd(i + 300) * S, y = rnd(i + 330) * S, r = 18 + rnd(i + 360) * 40; circle(ctx, x, y, r, col("#ffffff", 0.018 + rnd(i + 390) * 0.02)); }
  // the kingyo: a big one sweeping in from the bottom-right, a smaller one up top
  fancyKingyo(ctx, 140, 100, Math.PI * 1.1, 1.85, 1);
  fancyKingyo(ctx, 156, 36, Math.PI * 0.9, 0.95, 9);
  // water droplets + white splatter
  [[118, 20, 5], [160, 70, 4], [100, 118, 4.5], [76, 112, 2.8], [128, 62, 3], [52, 128, 2.4], [150, 128, 3.2]].forEach(([x, y, r]) => droplet(ctx, x, y, r));
  for (let i = 0; i < 30; i++) circle(ctx, 40 + rnd(i + 500) * 130, rnd(i + 540) * 150, 0.4 + rnd(i + 580) * 1.3, col("#ffffff", 0.55 + rnd(i) * 0.4));
  // katana hilt down the left, red logo across the top
  hiltDown(ctx, 9, -6, 96, 13);
  txt(ctx, "カグラバチ", 30, 6, 140, Font.heavySystemFont(21), col(VERM));
  // chapter: serif numeral like the cover, Japanese "chapter N" underneath
  txt(ctx, String(sc.last.num), 32, 38, 110, new Font("Georgia-Bold", 44), col("#ffffff"));
  txt(ctx, `“第${sc.last.num}話”  ·  ${sc.isNew ? "NEW" : ago(sc.last.date)}`, 34, 90, 120, Font.heavySystemFont(7.5), col("#ffffff", 0.85));
  vgrad(ctx, 0, S, 118, 136, INK, 0, 0.85); ctx.setFillColor(col(INK, 0.88)); ctx.fillRect(new Rect(0, 136, S, S - 136));
  smallFooter(ctx, sc, S);
  return ctx.getImage();
}

// ---- SUMI: ink-wash katana + goldfish, merged from the two reference mock-ups ----
const rot = (cx, cy, a) => (x, y) => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)];
function inkFish(ctx, cx, cy, ang, sc, kind) {
  const R = (x, y) => new Point(cx + (x * Math.cos(ang) - y * Math.sin(ang)) * sc, cy + (x * Math.sin(ang) + y * Math.cos(ang)) * sc);
  const shape = (pts, color) => { const p = new Path(); p.move(R(...pts[0])); for (let i = 1; i < pts.length; i += 3) p.addCurve(R(...pts[i + 2]), R(...pts[i]), R(...pts[i + 1])); p.closeSubpath(); ctx.addPath(p); ctx.setFillColor(color); ctx.fillPath(); };
  const dot = (x, y, r, c) => { const q = R(x, y); circle(ctx, q.x, q.y, r * sc, c); };
  const P = { red: ["#d8402a", "#b4321f", 0.75, "#ff8a6a"], white: ["#e9e4da", "#bdb6aa", 0.6, "#ffffff"], black: ["#57504f", "#6e6766", 0.7, "#b0a8a6"] }[kind];
  // long trailing veil tail + rays
  shape([[-7, 0], [-16, -3], [-30, -18], [-38, -14], [-31, -6], [-30, 0], [-17, -1]], col(P[1], P[2]));
  shape([[-7, 0], [-16, 3], [-30, 18], [-38, 14], [-31, 6], [-30, 0], [-17, 1]], col(P[1], P[2]));
  for (const yy of [-12, -6, 0, 6, 12]) { const l = new Path(); l.move(R(-9, yy * 0.15)); l.addLine(R(-34, yy)); ctx.addPath(l); ctx.setStrokeColor(col(P[3], 0.3)); ctx.setLineWidth(0.45 * sc); ctx.strokePath(); }
  shape([[1, -5], [-2, -13], [-8, -15], [-7, -10], [-5, -7], [-3, -6], [-1, -5]], col(P[1], P[2]));
  shape([[1, 5], [-1, 10], [-6, 12], [-5, 8], [-4, 7], [-2, 6], [0, 5]], col(P[1], P[2]));
  shape([[11, 0], [10, -7], [-2, -7.5], [-9, -1], [-11, -0.5], [-11, 0.5], [-9, 1], [-2, 7.5], [10, 7], [11, 0]], col(P[0]));
  for (let i = 0; i < 7; i++) dot(-4 + i * 2.2, -1 + (i % 2 ? 2 : -2), 0.9, col(P[3], 0.35));   // scale glints
  dot(6.5, -1.8, 1.4, col("#0b0a0b")); dot(6, -2.4, 0.5, col("#ffffff", 0.8));
}
function mapleLeaf(ctx, cx, cy, r, a, c) {
  const pts = []; for (let i = 0; i < 10; i++) { const ang = a + (i * Math.PI) / 5 - Math.PI / 2, rr2 = i % 2 ? r * 0.42 : r * (i === 0 ? 1.1 : 0.95); pts.push([cx + rr2 * Math.cos(ang), cy + rr2 * Math.sin(ang)]); }
  poly(ctx, pts, c);
  const st = new Path(); st.move(new Point(cx, cy)); st.addLine(new Point(cx + r * 0.9 * Math.cos(a + Math.PI / 2), cy + r * 0.9 * Math.sin(a + Math.PI / 2))); ctx.addPath(st); ctx.setStrokeColor(c); ctx.setLineWidth(0.8); ctx.strokePath();
}
function katanaDiag(ctx, ax, ay, bx, by, tsubaT) {
  // blade from the guard (at tsubaT along a→b) to the tip b; hilt from a to the guard
  const ang = Math.atan2(by - ay, bx - ax), L = Math.hypot(bx - ax, by - ay), g = L * tsubaT, T = rot(ax, ay, ang);
  // blade: spine + edge, a light bevel line, tapered tip
  poly(ctx, [T(g, -3.2), T(L - 10, -3.2), T(L, 0.5), T(L - 10, 3.6), T(g, 3.6)], col("#8e8a86"));
  poly(ctx, [T(g, -3.2), T(L - 10, -3.2), T(L - 2, -0.6), T(g, -0.6)], col("#d9d5cf"));
  poly(ctx, [T(g, 1.6), T(L - 10, 1.6), T(L - 4, 0.9), T(g, 2.2)], col("#ffffff", 0.35));
  // habaki (collar) + tsuba (guard, seen at an angle)
  poly(ctx, [T(g - 1, -4.5), T(g + 7, -4.5), T(g + 7, 4.5), T(g - 1, 4.5)], col("#c9a65a"));
  const [tx, ty] = T(g - 3, 0);
  for (const [r, c, w] of [[13, "#3a3536", 4.5], [13, "#6f6866", 1.2], [8, "#2a2627", 3]]) { ctx.setStrokeColor(col(c)); ctx.setLineWidth(w); const e = new Path(); const pts = []; for (let i = 0; i <= 36; i++) { const t = (i / 36) * Math.PI * 2; pts.push(T(g - 3 + 2.2 * Math.cos(t), r * Math.sin(t))); } e.move(new Point(...pts[0])); for (const q of pts.slice(1)) e.addLine(new Point(...q)); ctx.addPath(e); ctx.strokePath(); }
  // tsuka (hilt): dark wrap with pale diamonds
  poly(ctx, [T(0, -4.6), T(g - 6, -4.2), T(g - 6, 4.2), T(0, 4.6)], col("#151213"));
  for (let x = 4; x < g - 10; x += 8.4) poly(ctx, [T(x + 1.2, 0), T(x + 4.2, -2.5), T(x + 7.2, 0), T(x + 4.2, 2.5)], col("#b8ae9c", 0.6));
  poly(ctx, [T(-3, -5), T(1, -5), T(1, 5), T(-3, 5)], col("#c9a65a"));
}
async function drawSmallSumi(d) {
  const S = 170, ctx = ctxOf(S, S), sc = d.sc, INKBG = "#0b0a0b", BONE = "#e9e4da";
  ctx.setFillColor(col(INKBG)); ctx.fillRect(new Rect(0, 0, S, S));
  // ink-wash clouds + paper grain
  for (let i = 0; i < 16; i++) { const x = rnd(i + 800) * S, y = rnd(i + 830) * S, r = 14 + rnd(i + 860) * 34; circle(ctx, x, y, r, col("#ffffff", 0.015 + rnd(i + 890) * 0.025)); }
  for (const [x, y, r] of [[150, 150, 26], [132, 160, 18], [164, 128, 16], [116, 22, 14], [134, 14, 18]]) circle(ctx, x, y, r, col("#9a9490", 0.09));
  // faint torii behind everything
  const tc = col("#ffffff", 0.05);
  rr(ctx, 96, 34, 70, 5, 2, tc); rr(ctx, 102, 44, 58, 3, 1, tc); rr(ctx, 106, 36, 5, 70, 1, tc); rr(ctx, 151, 36, 5, 70, 1, tc);
  // ink waves (concentric arcs) bottom-right
  for (const [cx, cy] of [[120, 170], [150, 160], [170, 176], [96, 182]]) for (let k = 0; k < 4; k++) { const p = new Path(); const pts = []; for (let i = 0; i <= 20; i++) { const t = Math.PI + (i / 20) * Math.PI; pts.push(new Point(cx + (14 - k * 3.4) * Math.cos(t), cy + (14 - k * 3.4) * Math.sin(t))); } p.move(pts[0]); for (const q of pts.slice(1)) p.addLine(q); ctx.addPath(p); ctx.setStrokeColor(col("#d9d5cf", 0.22 - k * 0.04)); ctx.setLineWidth(1); ctx.strokePath(); }
  // katana: hilt low, blade cutting up to the top-right
  katanaDiag(ctx, 104, 182, 182, -8, 0.36);
  // goldfish: red up top, white across the blade, black low
  inkFish(ctx, 74, 20, 0.15, 0.9, "red");
  inkFish(ctx, 146, 96, -Math.PI * 0.62, 0.85, "white");
  inkFish(ctx, 82, 150, -0.35, 0.75, "black");
  // maple leaves + bubbles
  [[124, 10, 5.5, 0.4], [166, 60, 4.5, 1.2], [112, 126, 5, 2.1], [160, 112, 4, 0.9], [56, 132, 3.6, 2.6]].forEach(([x, y, r, a]) => mapleLeaf(ctx, x, y, r, a, col("#c8322a", 0.95)));
  [[100, 40, 3.4], [138, 52, 2.6], [96, 70, 2], [166, 30, 2.4], [128, 98, 1.8]].forEach(([x, y, r]) => { circle(ctx, x, y, r, col("#000000", 0.3)); circle(ctx, x, y, r, col("#ffffff", 0.7), false, 0.6); circle(ctx, x - r * 0.35, y - r * 0.35, r * 0.25, col("#ffffff", 0.85)); });
  // checker block bottom-left, vertical red logo top-left
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { ctx.setFillColor(col((i + j) % 2 ? "#2a2627" : BONE, (i + j) % 2 ? 1 : 0.8)); ctx.fillRect(new Rect(4 + j * 5.5, 140 + i * 5.5, 5.5, 5.5)); }
  [..."カグラバチ"].forEach((ch, i) => txt(ctx, ch, 4, 10 + i * 15, 16, Font.heavySystemFont(11.5), col("#d8402a"), "center"));
  // chapter block: spaced serif, distressed bone-white numeral, thin red progress line
  const X = 24;
  txt(ctx, "C H A P T E R", X + 1, 38, 120, new Font("Georgia", 7.5), col(BONE, 0.85));
  txt(ctx, String(sc.last.num), X - 2, 46, 130, new Font("Georgia-Bold", 44), col(BONE));
  for (let i = 0; i < 70; i++) circle(ctx, X + rnd(i + 1200) * 88, 54 + rnd(i + 1300) * 40, 0.3 + rnd(i + 1400) * 0.9, col(INKBG, 0.85));   // worn print
  const nx = sc.state === "break" ? "B R E A K   W E E K ?" : `N E X T  ·  C H  ${sc.nextNum}`;
  txt(ctx, nx, X + 1, 100, 140, new Font("Georgia", 7.5), col(BONE, 0.85));
  rr(ctx, X + 1, 113, 78, 1.2, 0.6, col(BONE, 0.25)); rr(ctx, X + 1, 113, Math.max(2, 78 * sc.frac), 1.2, 0.6, col("#d8402a"));
  txt(ctx, sc.state === "wait" ? countdown(sc.next - Date.now()) : sc.state === "due" ? "ANY MOMENT" : "", X + 1, 118, 90, Font.heavySystemFont(7.5), col("#d8402a"));
  if (sc.isNew) { rr(ctx, X, 24, 30, 12, 6, col("#d8402a")); txt(ctx, "NEW", X, 25.5, 30, Font.heavySystemFont(7.5), col("#ffffff"), "center"); }
  return ctx.getImage();
}

// ---- the two reference paintings (cleaned of their baked-in text), embedded so they always load ----
const ART_KATANA = "";   // removed to keep the script small to paste
const ART_KINGYO = "";   // removed to keep the script small to paste
async function artImg(b64) { return Image.fromData(Data.fromBase64String(b64)); }
// live text in the paintings' style: spaced serif, worn bone-white numeral, thin line with red progress
async function drawSmallInkArt(d, which) {
  const S = 170, ctx = ctxOf(S, S), sc = d.sc, BONE = "#e7e1d6";
  const art = await artImg(which === "katana" ? ART_KATANA : ART_KINGYO);
  ctx.drawImageInRect(art, new Rect(0, 0, S, S));
  const L = which === "katana" ? { x: 13, cap: 52, num: 60, next: 118, line: 134 } : { x: 12, cap: 66, num: 74, next: 130, line: 146 };
  const sp = (t) => t.split("").join(" ");
  txt(ctx, sp("CHAPTER"), L.x, L.cap, 130, new Font("Georgia", 9.5), col(BONE, 0.92));
  txt(ctx, String(sc.last.num), L.x - 2, L.num, 140, new Font("Georgia-Bold", 50), col(BONE));
  // worn print: ink specks + a couple of scratches across the numeral
  for (let i = 0; i < 110; i++) circle(ctx, L.x + rnd(i + 2000) * 100, L.num + 10 + rnd(i + 2100) * 44, 0.2 + rnd(i + 2200) * 0.5, col("#0c0b0c", 0.8));
  for (let i = 0; i < 3; i++) { const y = L.num + 18 + rnd(i + 2300) * 30, x = L.x + rnd(i + 2400) * 60; rr(ctx, x, y, 14 + rnd(i + 2500) * 22, 0.7, 0.3, col("#0c0b0c", 0.8)); }
  const next = sc.state === "break" ? sp("BREAK WEEK?") : `${sp("NEXT")}  ·  ${sp("CH")} ${sc.nextNum}`;
  txt(ctx, next, L.x, L.next, 150, new Font("Georgia", 9), col(BONE, 0.92));
  rr(ctx, L.x, L.line, 82, 1.3, 0.6, col(BONE, 0.3));
  rr(ctx, L.x, L.line, Math.max(2, 82 * sc.frac), 1.3, 0.6, col("#c8322a"));
  const cd = sc.state === "wait" ? countdown(sc.next - Date.now()) : sc.state === "due" ? "ANY MOMENT" : "";
  txt(ctx, cd, L.x + 88, L.line - 5, 70, Font.heavySystemFont(7.5), col("#d8402a"));
  if (sc.isNew) { rr(ctx, L.x, L.cap - 17, 30, 12, 6, col("#c8322a")); txt(ctx, "NEW", L.x, L.cap - 15.5, 30, Font.heavySystemFont(7.5), col("#ffffff"), "center"); }
  return ctx.getImage();
}

const ART_RED = "";   // removed to keep the script small to paste
async function drawSmallInkRed(d) {
  const S = 170, ctx = ctxOf(S, S), sc = d.sc, BONE = "#ece5da", RED = "#e8473a";
  ctx.drawImageInRect(await artImg(ART_RED), new Rect(0, 0, S, S));
  const sp = (t) => t.split("").join(" "), C = (t, y, font, color) => txt(ctx, t, 0, y, S, font, color, "center");
  if (sc.isNew) { rr(ctx, S / 2 - 15, 24, 30, 12, 6, col(BONE)); C("NEW", 25.5, Font.heavySystemFont(7.5), col("#5a0a08")); }
  C(sp("KAGURABACHI"), 39, new Font("Georgia", 9), col(BONE, 0.95));
  C(sp("CHAPTER"), 55, new Font("Georgia", 7.5), col(BONE, 0.9));
  C(String(sc.last.num), 61, new Font("Georgia-Bold", 52), col(BONE));
  const nw = String(sc.last.num).length * 30;   // worn print over the numeral
  for (let i = 0; i < 120; i++) circle(ctx, S / 2 - nw / 2 + rnd(i + 3000) * nw, 72 + rnd(i + 3100) * 40, 0.2 + rnd(i + 3200) * 0.5, col("#3a0605", 0.85));
  C(sc.state === "break" ? sp("BREAK WEEK?") : `${sp("NEXT")}  ·  ${sp("CH")} ${sc.nextNum}`, 120, new Font("Georgia", 8), col(BONE, 0.95));
  const cd = sc.state === "wait" ? countdown(sc.next - Date.now()) : sc.state === "due" ? "ANY MOMENT" : "ON BREAK?";
  // clock icon + countdown, centred together
  const cw = cd.length * 5.6 + 14, cx0 = S / 2 - cw / 2;
  circle(ctx, cx0 + 4.5, 140.5, 4.2, col(BONE), false, 1.3);
  const hand = new Path(); hand.move(new Point(cx0 + 4.5, 138)); hand.addLine(new Point(cx0 + 4.5, 140.7)); hand.addLine(new Point(cx0 + 6.5, 141.8)); ctx.addPath(hand); ctx.setStrokeColor(col(BONE)); ctx.setLineWidth(1.1); ctx.strokePath();
  txt(ctx, cd, cx0 + 12, 135, 100, Font.heavySystemFont(9.5), col(BONE));
  // divider with a diamond; the lines fill red as the week runs out (left line first, then right)
  const DY = 156, half = 30, gap = 7, f = sc.frac;
  rr(ctx, S / 2 - gap - half, DY, half, 1.2, 0.6, col("#000000", 0.4)); rr(ctx, S / 2 + gap, DY, half, 1.2, 0.6, col("#000000", 0.4));
  const lf = Math.min(1, f * 2), rf = Math.max(0, f * 2 - 1);
  if (lf > 0) rr(ctx, S / 2 - gap - half, DY, half * lf, 1.2, 0.6, col(BONE));
  if (rf > 0) rr(ctx, S / 2 + gap, DY, half * rf, 1.2, 0.6, col(BONE));
  poly(ctx, [[S / 2, DY - 4], [S / 2 + 4, DY + 0.5], [S / 2, DY + 5], [S / 2 - 4, DY + 0.5]], col(BONE, 0.85));
  poly(ctx, [[S / 2, DY - 1.8], [S / 2 + 1.8, DY + 0.5], [S / 2, DY + 2.8], [S / 2 - 1.8, DY + 0.5]], col("#1a0505"));
  return ctx.getImage();
}

const ART_BLADE = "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";
async function drawSmallBlade(d) {
  const S = 170, ctx = ctxOf(S, S), sc = d.sc, BONE = "#efe8dd";
  ctx.drawImageInRect(await artImg(ART_BLADE), new Rect(0, 0, S, S));
  const sp = (t) => t.split("").join(" ");
  // centred text with a soft dark shadow so it reads over the blade
  const C = (t, y, font, color, sh = 0.75) => { txt(ctx, t, 0.8, y + 1.2, S, font, col("#120202", sh), "center"); txt(ctx, t, 0, y, S, font, color, "center"); };
  if (sc.isNew) { rr(ctx, S / 2 - 15, 16, 30, 12, 6, col(BONE)); txt(ctx, "NEW", 0, 17.5, S, Font.heavySystemFont(7.5), col("#5a0a08"), "center"); }
  C(sp("KAGURABACHI"), 32, Font.heavySystemFont(8.5), col(BONE, 0.95));
  C(sp("CHAPTER"), 47, Font.semiboldSystemFont(7), col(BONE, 0.85));
  C(String(sc.last.num), 54, COND(62), col(BONE), 0.85);
  C(sc.state === "break" ? sp("BREAK WEEK?") : `${sp("NEXT")}  ·  ${sp("CH")} ${sc.nextNum}`, 129, Font.semiboldSystemFont(7.5), col(BONE, 0.95));
  const cd = sc.state === "wait" ? countdown(sc.next - Date.now()) : sc.state === "due" ? "ANY MOMENT" : "ON BREAK?";
  C(cd, 141, Font.heavySystemFont(10), col(BONE));
  // progress: two thin lines either side of the hilt, filling as the week runs out
  const DY = 160, half = 34, gap = 14, f = sc.frac, lf = Math.min(1, f * 2), rf = Math.max(0, f * 2 - 1);
  rr(ctx, S / 2 - gap - half, DY, half, 1.2, 0.6, col("#000000", 0.45)); rr(ctx, S / 2 + gap, DY, half, 1.2, 0.6, col("#000000", 0.45));
  if (lf > 0) rr(ctx, S / 2 - gap - half, DY, half * lf, 1.2, 0.6, col(BONE));
  if (rf > 0) rr(ctx, S / 2 + gap, DY, half * rf, 1.2, 0.6, col(BONE));
  return ctx.getImage();
}

// ---- FLAT / SOLID: no textures, only clean filled shapes in saturated solid colours ----
function koiSil(ctx, cx, cy, ang, sc, color, eye) {
  const R = (x, y) => new Point(cx + (x * Math.cos(ang) - y * Math.sin(ang)) * sc, cy + (x * Math.sin(ang) + y * Math.cos(ang)) * sc);
  const shape = (pts) => { const p = new Path(); p.move(R(...pts[0])); for (let i = 1; i < pts.length; i += 3) p.addCurve(R(...pts[i + 2]), R(...pts[i]), R(...pts[i + 1])); p.closeSubpath(); ctx.addPath(p); ctx.setFillColor(color); ctx.fillPath(); };
  shape([[-8, 0], [-16, -3], [-28, -16], [-36, -14], [-29, -6], [-27, 0], [-17, -1]]);
  shape([[-8, 0], [-16, 3], [-28, 16], [-36, 14], [-29, 6], [-27, 0], [-17, 1]]);
  shape([[2, -6], [-1, -14], [-8, -16], [-7, -11], [-5, -8], [-3, -7], [-1, -6]]);
  shape([[2, 6], [0, 11], [-6, 13], [-5, 9], [-4, 8], [-2, 7], [0, 6]]);
  shape([[13, 0], [12, -8], [-2, -9], [-10, -2], [-12, -0.5], [-12, 0.5], [-10, 2], [-2, 9], [12, 8], [13, 0]]);
  if (eye) { const e = R(8, -2.5); circle(ctx, e.x, e.y, 1.6 * sc, eye); }
}
function katanaSil(ctx, ax, ay, bx, by, guardT, color, edge) {
  const ang = Math.atan2(by - ay, bx - ax), L = Math.hypot(bx - ax, by - ay), g = L * guardT, T = rot(ax, ay, ang);
  poly(ctx, [T(0, -4.2), T(g - 4, -4.2), T(g - 4, 4.2), T(0, 4.2)], col(color));                          // hilt
  poly(ctx, [T(g - 4, -10), T(g + 1, -10), T(g + 1, 10), T(g - 4, 10)], col(color));                       // guard
  poly(ctx, [T(g + 1, -3), T(L - 12, -3), T(L, 1), T(L - 12, 3.4), T(g + 1, 3.4)], col(color));          // blade
  if (edge) poly(ctx, [T(g + 3, 2.2), T(L - 12, 2.2), T(L - 1.5, 0.9), T(L - 12, 3.4), T(g + 3, 3.4)], col(edge));
  for (let x = 4; x < g - 9; x += 7) poly(ctx, [T(x + 1, 0), T(x + 3.5, -2.3), T(x + 6, 0), T(x + 3.5, 2.3)], col(edge || "#ffffff", 0.9)); // wrap diamonds
}
function flatText(ctx, sc, S, fg, accent, x0) {
  const sp = (t) => t.split("").join(" ");
  txt(ctx, "カグラバチ", x0, 12, 140, Font.heavySystemFont(13), col(fg));
  txt(ctx, sp("KAGURABACHI"), x0 + 1, 29, 140, Font.heavySystemFont(6), col(fg, 0.8));
  txt(ctx, "CHAPTER", x0 + 1, 62, 100, Font.heavySystemFont(7.5), col(fg, 0.85));
  txt(ctx, String(sc.last.num), x0 - 2, 68, 130, COND(54), col(fg));
  const nx = sc.state === "break" ? "BREAK WEEK?" : `NEXT · CH ${sc.nextNum}`;
  txt(ctx, nx, x0 + 1, 130, 100, Font.heavySystemFont(7.5), col(fg, 0.9));
  txt(ctx, sc.state === "wait" ? countdown(sc.next - Date.now()) : sc.state === "due" ? "ANY MOMENT" : "", x0 + 1, 141, 100, Font.heavySystemFont(10), col(accent));
  const BW = 70; rr(ctx, x0 + 1, 157, BW, 3, 1.5, col(fg, 0.25)); rr(ctx, x0 + 1, 157, Math.max(3, BW * sc.frac), 3, 1.5, col(fg));
  if (sc.isNew) { rr(ctx, x0 + 50, 62, 30, 11, 5.5, col(fg)); txt(ctx, "NEW", x0 + 50, 63.5, 30, Font.heavySystemFont(7), col(accent), "center"); }
}
async function drawSmallFlat(d) {
  const S = 170, ctx = ctxOf(S, S), sc = d.sc, RED = "#c4141b", INKC = "#0d0708";
  ctx.setFillColor(col(RED)); ctx.fillRect(new Rect(0, 0, S, S));
  // a big solid black disc bleeding off the right, a white katana cutting across it, a black koi below
  circle(ctx, 150, 70, 62, col(INKC));
  katanaSil(ctx, 74, 168, 178, -4, 0.3, "#f4efe7", RED);
  koiSil(ctx, 138, 70, 2.4, 1.3, col("#f4efe7"), col(INKC));      // white koi on the black disc
  koiSil(ctx, 124, 146, -0.5, 0.95, col(INKC), col(RED));         // black koi below
  flatText(ctx, sc, S, "#f4efe7", INKC, 12);
  return ctx.getImage();
}
// FLAT BLACK: the flat poster inverted. Black field, solid red disc, white katana, white + red koi.
async function drawSmallFlatBlack(d) {
  const S = 170, ctx = ctxOf(S, S), sc = d.sc, RED = "#d0161e", INKC = "#0b0809", BONE = "#f4efe7";
  ctx.setFillColor(col(INKC)); ctx.fillRect(new Rect(0, 0, S, S));
  circle(ctx, 150, 70, 62, col(RED));
  katanaSil(ctx, 74, 168, 178, -4, 0.3, BONE, INKC);
  koiSil(ctx, 138, 70, 2.4, 1.3, col(BONE), col(INKC));
  koiSil(ctx, 124, 146, -0.5, 0.95, col(RED), col(INKC));
  flatText(ctx, sc, S, BONE, RED, 12);
  return ctx.getImage();
}
async function drawSmallSun(d) {
  const S = 170, ctx = ctxOf(S, S), sc = d.sc, RED = "#e01a22", INKC = "#0b0809", BONE = "#f4efe7";
  ctx.setFillColor(col(INKC)); ctx.fillRect(new Rect(0, 0, S, S));
  circle(ctx, 150, 66, 50, col(RED));                                   // solid red sun, bleeding off the right
  katanaSil(ctx, 112, 178, 178, -6, 0.27, BONE, RED);                  // clean katana line, right side only
  koiSil(ctx, 146, 70, 2.35, 1.35, col(BONE), col(INKC));              // white koi across the sun
  koiSil(ctx, 126, 140, -0.6, 0.85, col(RED), col(INKC));              // red koi below
  flatText(ctx, sc, S, BONE, RED, 12);
  return ctx.getImage();
}

async function drawSmall(d) {
  if (SMALL_STYLE === "flat") return drawSmallFlat(d);
  if (SMALL_STYLE === "flatBlack") return drawSmallFlatBlack(d);
  if (SMALL_STYLE === "sun") return drawSmallSun(d);
  if (SMALL_STYLE === "blade") return drawSmallBlade(d);
  if (SMALL_STYLE === "inkRed" && ART_RED) return drawSmallInkRed(d);
  if (SMALL_STYLE === "inkKatana" && ART_KATANA) return drawSmallInkArt(d, "katana");
  if (SMALL_STYLE === "inkKingyo" && ART_KINGYO) return drawSmallInkArt(d, "kingyo");
  if (SMALL_STYLE.startsWith("ink")) return drawSmallKoi(d);
  if (SMALL_STYLE === "sumi") return drawSmallSumi(d);
  if (SMALL_STYLE === "koislash") return drawSmallKoiSlash(d);
  if (SMALL_STYLE === "kingyo2") return drawSmallKingyo2(d);
  if (SMALL_STYLE === "koi") return drawSmallKoi(d);
  if (SMALL_STYLE === "asanoha") return drawSmallAsanoha(d);
  if (SMALL_STYLE === "kingyo") return drawSmallKingyo(d);
  if (SMALL_STYLE === "wave") return drawSmallWave(d);
  if (SMALL_STYLE === "eyes" && d.art.banner) return drawSmallEyes(d);
  if (SMALL_STYLE === "ink") return drawSmallInk(d);
  if (SMALL_STYLE === "rotate" && d.art.vols.length) return drawSmallRotate(d);
  return drawSmallCover(d);
}

async function drawSmallCover(d) {
  const S = 170, ctx = ctxOf(S, S), sc = d.sc;
  const v = d.art.vols.length ? d.art.vols[d.art.vols.length - 1] : null;
  const cover = await img(v ? v.url.replace(".256.jpg", ".512.jpg") : d.art.cover);
  if (cover) ctx.drawImageInRect(cropTo(cover, S, S, 0.5), new Rect(0, 0, S, S));
  ctx.setFillColor(col(BG, 0.45)); ctx.fillRect(new Rect(0, 0, S, S));
  vgrad(ctx, 0, S, 50, S, BG, 0, 0.95); vgrad(ctx, 0, S, 0, 56, BG, 0.92, 0);
  rr(ctx, 12, 15, 6, 6, 3, col(ACCENT));
  txt(ctx, "KAGURABACHI", 22, 12, 140, Font.heavySystemFont(9), col("#ffffff", 0.9));
  if (sc.isNew) { rr(ctx, S - 12 - 34, 11, 34, 15, 7.5, col(ACCENT)); txt(ctx, "NEW", S - 12 - 34, 13, 34, Font.heavySystemFont(8.5), col("#ffffff"), "center"); }
  txt(ctx, "CH", 13, 64, 30, Font.heavySystemFont(9), col(ACCENT));
  txt(ctx, String(sc.last.num), 10, 72, 160, COND(52), col("#ffffff"));
  txt(ctx, `${fmtDay(sc.last.date)} · ${ago(sc.last.date)}`, 13, 126, 150, Font.semiboldSystemFont(8), col("#ffffff", 0.6));
  const label = sc.state === "break" ? "ON BREAK?" : sc.state === "due" ? `CH ${sc.nextNum} DUE` : `CH ${sc.nextNum}`;
  txt(ctx, label, 13, 140, 90, Font.heavySystemFont(8.5), col("#ffffff", 0.85));
  txt(ctx, sc.state === "wait" ? countdown(sc.next - Date.now()) : "", S - 13 - 90, 140, 90, Font.heavySystemFont(8.5), col(ACCENT), "right");
  katana(ctx, 13, 155, S - 26, 5, sc.frac);
  return ctx.getImage();
}

// ---------- LARGE (Mac desktop, square) ----------
async function drawLarge(d) {
  const W = 364, H = Device.isPhone() ? 382 : 364, ctx = ctxOf(W, H), sc = d.sc;
  const banner = await img(d.art.banner);
  const BH = 178;
  if (banner) ctx.drawImageInRect(cropTo(banner, W, BH, 0.35, 0.52), new Rect(0, 0, W, BH));
  ctx.setFillColor(col(BG, 0.22)); ctx.fillRect(new Rect(0, 0, W, BH));
  vgrad(ctx, 0, W, 70, BH, BG, 0, 1); hgrad(ctx, 0, 170, 0, BH, BG, 0.75, 0);
  // header
  rr(ctx, 18, 21, 7, 7, 3.5, col(ACCENT));
  txt(ctx, "KAGURABACHI", 30, 17, 200, Font.heavySystemFont(11), col("#ffffff"));
  txt(ctx, d.author.toUpperCase(), 30, 32, 200, Font.semiboldSystemFont(8), col("#ffffff", 0.55));
  // vertical katakana down the right edge
  [..."カグラバチ"].forEach((ch, i) => txt(ctx, ch, W - 34, 14 + i * 21, 22, Font.heavySystemFont(16), col("#ffffff", 0.85), "center"));
  rr(ctx, W - 24, 124, 2, 40, 1, col(ACCENT));

  // chapter
  txt(ctx, "LATEST CHAPTER", 20, 118, 200, Font.heavySystemFont(8.5), col(ACCENT));
  txt(ctx, String(sc.last.num), 15, 132, 200, COND(78), col("#ffffff"));
  // keep the date column clear of the numeral: real condensed digits run ~0.56em wide (wider on the Mac)
  const nx = Math.max(176, 26 + String(sc.last.num).length * 0.6 * 78);
  if (sc.isNew) { rr(ctx, nx + 110, 126, 38, 16, 8, col(ACCENT)); txt(ctx, "NEW", nx + 110, 128, 38, Font.heavySystemFont(9), col("#ffffff"), "center"); }
  txt(ctx, fmtDay(sc.last.date), nx, 180, 170, Font.heavySystemFont(11), col("#ffffff", 0.9));
  txt(ctx, `${fmtTime(sc.last.date)} · ${ago(sc.last.date)}`, nx, 195, 170, Font.mediumSystemFont(9.5), col("#ffffff", 0.55));

  // weekly rhythm: last 8 Sundays, filled if a chapter dropped that week
  const RX = nx; txt(ctx, "LAST 8 WEEKS", RX, 150, 110, Font.heavySystemFont(7.5), col("#ffffff", 0.45));
  for (let i = 0; i < 8; i++) {
    const wEnd = sc.last.date - (7 - i) * 7 * 86400e3 + 3.5 * 86400e3, wStart = wEnd - 7 * 86400e3;
    const hit = d.chapters.some((c) => c.date > wStart && c.date <= wEnd) || i === 7;
    rr(ctx, RX + i * 13, 164, 9, 9, 2, hit ? col(i === 7 ? ACCENT : "#ffffff", i === 7 ? 1 : 0.85) : col("#ffffff", 0.15));
  }

  // katana countdown
  const KY = 236;
  const label = sc.state === "break" ? "LOOKS LIKE A BREAK WEEK" : sc.state === "due" ? `CH ${sc.nextNum} · DUE NOW` : `NEXT · CH ${sc.nextNum} · ${fmtDay(sc.next)}`;
  txt(ctx, label, 20, KY - 18, 220, Font.heavySystemFont(9), col("#ffffff", 0.75));
  txt(ctx, sc.state === "wait" ? countdown(sc.next - Date.now()) : sc.state === "due" ? "ANY MOMENT" : "", W - 20 - 140, KY - 24, 140, COND(18), col(ACCENT), "right");
  katana(ctx, 20, KY + 4, W - 40, 9, sc.frac);

  // volume spines
  const vols = d.art.vols.slice(-12), n = vols.length;
  if (n) {
    txt(ctx, `VOLUMES 1–${vols[n - 1].v}`, 20, 270, 200, Font.heavySystemFont(7.5), col("#ffffff", 0.45));
    const SY = 284, SH = H - SY - 16, gap = 3, sw = (W - 40 - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const x = 20 + i * (sw + gap), im = await img(vols[i].url);
      if (im) ctx.drawImageInRect(cropTo(im, sw, SH, 0.45, 0.62), new Rect(x, SY, sw, SH)); else rr(ctx, x, SY, sw, SH, 2, col("#2a1f21"));
      ctx.setFillColor(col(BG, i === n - 1 ? 0 : 0.35)); ctx.fillRect(new Rect(x, SY, sw, SH));
      ctx.setFillColor(col("#000000", 0.7)); ctx.fillRect(new Rect(x, SY + SH - 15, sw, 15));
      txt(ctx, String(vols[i].v), x, SY + SH - 13, sw, Font.heavySystemFont(8), col(i === n - 1 ? ACCENT : "#ffffff"), "center");
      if (i === n - 1) { ctx.setStrokeColor(col(ACCENT)); ctx.setLineWidth(1.5); ctx.strokeRect(new Rect(x, SY, sw, SH)); }
    }
  }
  return ctx.getImage();
}

// ---------- LOCK SCREEN rectangle (white only) ----------
function drawLock(d) {
  const W = 172, H = 76, ctx = ctxOf(W, H, false), sc = d.sc, w_ = (a) => col("#ffffff", a);
  const tag = `CH ${sc.last.num}`, pw = Math.max(30, tag.length * 6 + 12);
  ctx.setStrokeColor(w_(1)); ctx.setLineWidth(1.4);
  const pp = new Path(); pp.addRoundedRect(new Rect(W - 1 - pw, 5, pw, 14), 7, 7); ctx.addPath(pp); ctx.strokePath();
  txt(ctx, tag.split("").join(" "), W - 1 - pw - 10, 7, pw + 20, Font.boldSystemFont(8.5), w_(1), "center");
  txt(ctx, "KAGURABACHI", 1, 4, W - pw - 10, COND(17), w_(1));
  // 7 ticks = the 7 days of the release week; today is partly filled with a marker under it
  const n = 7, by = 34, bh = 8, gap = 2, tw = (W - 2 - gap * (n - 1)) / n, done = sc.frac * n, full = Math.floor(done);
  for (let i = 0; i < n; i++) {
    rr(ctx, 1 + i * (tw + gap), by, tw, bh, 1.6, w_(i < full || sc.state !== "wait" ? 1 : 0.25));
    if (sc.state === "wait" && i === full && done > full) { rr(ctx, 1 + i * (tw + gap), by, Math.max(1.5, tw * (done - full)), bh, 1.6, w_(1)); rr(ctx, 1 + i * (tw + gap), by + bh + 2, tw, 2, 1, w_(1)); }
  }
  const big = sc.state === "wait" ? countdown(sc.next - Date.now()) : sc.state === "due" ? "DUE" : "BREAK?";
  txt(ctx, big, 1, 46, 110, Font.boldSystemFont(19), w_(1));
  txt(ctx, (sc.isNew ? `NEW · ` : "") + `TO CH ${sc.nextNum}`.split("").join(" "), W - 100, 57, 99, Font.boldSystemFont(8), w_(0.8), "right");
  return ctx.getImage();
}

// ---------- widget ----------
async function load() {
  try {
    const { chapters, author } = await fetchChapters();
    const data = { chapters, author }; writeJ("kagura-cache.json", data); return data;
  } catch (e) { const c = readJ("kagura-cache.json"); if (c) return c; throw e; }
}
function setArt(w, image) {
  if (!GLASS_SAFE) { w.backgroundImage = image; return; }
  const wi = w.addImage(image); wi.resizable = true; wi.applyFillingContentMode(); wi.centerAlignImage();
}
async function build() {
  const w = new ListWidget(); w.setPadding(0, 0, 0, 0); w.backgroundColor = col(BG); w.url = TAP_URL;
  try {
    const base = await load();
    const d = { chapters: base.chapters, author: base.author, sc: schedule(base.chapters), art: FAMILY.startsWith("accessory") ? { vols: [] } : await fetchArt() };
    // refresh right after the next chapter is expected, else every 30 min
    const soon = d.sc.next - Date.now();
    w.refreshAfterDate = new Date(Date.now() + (soon > 0 && soon < 30 * 60e3 ? soon + 5 * 60e3 : 30 * 60e3));
    if (FAMILY === "accessoryInline") { w.addText(`⚔︎ Kagurabachi ${d.sc.last.num} · ${d.sc.state === "wait" ? "next in " + countdown(d.sc.next - Date.now()).toLowerCase() : "next due"}`); }
    else if (FAMILY.startsWith("accessory")) { const im = w.addImage(drawLock(d)); im.applyFittingContentMode(); im.centerAlignImage(); }
    else if (FAMILY === "small") setArt(w, await drawSmall(d));
    else setArt(w, await drawLarge(d));
  } catch (e) {
    const t = w.addText("Kagurabachi: " + String(e.message || e).slice(0, 60)); t.font = Font.boldSystemFont(10); t.textColor = Color.white();
  }
  return w;
}

if (config.runsInWidget) Script.setWidget(await build());
else {
  // In the app: pick which widget to preview (each size has its own design)
  const a = new Alert(); a.title = "Kagurabachi"; a.message = `Small style: ${SMALL_STYLE}`;
  a.addAction("Preview iPhone small"); a.addAction("Preview Mac large"); a.addAction("Preview lock screen"); a.addCancelAction("Close");
  const i = await a.presentSheet();
  if (i === 0) { FAMILY = "small"; await (await build()).presentSmall(); }
  else if (i === 1) { FAMILY = "large"; await (await build()).presentLarge(); }
  else if (i === 2) { FAMILY = "accessoryRectangular"; await (await build()).presentAccessoryRectangular(); }
}
Script.complete();

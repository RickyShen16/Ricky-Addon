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
const FAMILY = config.runsInWidget ? config.widgetFamily : "large";
// iOS 26 Clear/Tinted home screens drop widget BACKGROUNDS, so the art goes in as content.
const GLASS_SAFE = true;
// Small home widget look: "eyes" (Chihiro's eyes + katana, from the official art) | "ink" (type-led, red ink)
// | "rotate" (a different volume cover each refresh) | "cover" (latest volume cover)
// | "kingyo" (drawn goldfish circling the number) | "wave" (seigaiha wave pattern + katana slash)
// | "koi" (orange/white/blue goldfish streaming through night water) | "asanoha" (hemp-leaf pattern + eclipse)
// | "koislash" (Koi + seigaiha waves + a katana slash through the water)
// | "sumi" (ink: katana + red/white/black goldfish, maple leaves, distressed serif number)
// | "inkKatana" / "inkKingyo" (your two reference paintings, text redrawn live on top)
// | "kingyo2" (vol. 11 cover style: fat vermilion/white kingyo, water droplets, red logo, katana hilt)
const SMALL_STYLE = "koi";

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
const ART_KATANA = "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";
const ART_KINGYO = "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";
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

async function drawSmall(d) {
  if (SMALL_STYLE === "inkKatana") return drawSmallInkArt(d, "katana");
  if (SMALL_STYLE === "inkKingyo") return drawSmallInkArt(d, "kingyo");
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
  txt(ctx, String(sc.last.num), 15, 128, 200, COND(86), col("#ffffff"));
  const nx = 20 + String(sc.last.num).length * 39;
  if (sc.isNew) { rr(ctx, nx, 150, 38, 16, 8, col(ACCENT)); txt(ctx, "NEW", nx, 152, 38, Font.heavySystemFont(9), col("#ffffff"), "center"); }
  txt(ctx, fmtDay(sc.last.date), nx, 172, 150, Font.heavySystemFont(11), col("#ffffff", 0.9));
  txt(ctx, `${fmtTime(sc.last.date)} · ${ago(sc.last.date)}`, nx, 188, 150, Font.mediumSystemFont(9.5), col("#ffffff", 0.55));

  // weekly rhythm: last 8 Sundays, filled if a chapter dropped that week
  const RX = 236; txt(ctx, "LAST 8 WEEKS", RX, 176, 110, Font.heavySystemFont(7.5), col("#ffffff", 0.45));
  for (let i = 0; i < 8; i++) {
    const wEnd = sc.last.date - (7 - i) * 7 * 86400e3 + 3.5 * 86400e3, wStart = wEnd - 7 * 86400e3;
    const hit = d.chapters.some((c) => c.date > wStart && c.date <= wEnd) || i === 7;
    rr(ctx, RX + i * 13, 192, 9, 9, 2, hit ? col(i === 7 ? ACCENT : "#ffffff", i === 7 ? 1 : 0.85) : col("#ffffff", 0.15));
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

const widget = await build();
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentLarge();
Script.complete();

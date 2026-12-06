// ============================================
// OYA OYA: lock screen inline widget (Scriptable)
// The one-line slot above the clock. iOS keeps the date there and
// draws this text right after it, always in its own system font,
// so the "fonts" below are Unicode letter styles (they're plain text).
//
// SETUP: paste into Scriptable, name it "Oya Oya".
// Lock screen > Customize > tap the date above the clock >
// pick Scriptable > tap it > Script = Oya Oya.
// Run it in the app to see every style.
// ============================================

const QUOTE = "Oya Oya";
// classic | serifBold | serifItalic | serifBoldItalic | script | fraktur | doubleStruck
// | sansBold | sansItalic | mono | smallCaps | wide | spaced
const STYLE = "classic";

const block = (U, L, holes = {}) => (s) => [...s].map((c) => holes[c] || (c >= "A" && c <= "Z" ? String.fromCodePoint(U + c.charCodeAt(0) - 65) : c >= "a" && c <= "z" ? String.fromCodePoint(L + c.charCodeAt(0) - 97) : c)).join("");
const SC = { a: "ᴀ", b: "ʙ", c: "ᴄ", d: "ᴅ", e: "ᴇ", f: "ꜰ", g: "ɢ", h: "ʜ", i: "ɪ", j: "ᴊ", k: "ᴋ", l: "ʟ", m: "ᴍ", n: "ɴ", o: "ᴏ", p: "ᴘ", q: "ǫ", r: "ʀ", s: "ꜱ", t: "ᴛ", u: "ᴜ", v: "ᴠ", w: "ᴡ", x: "x", y: "ʏ", z: "ᴢ" };
const STYLES = {
  classic: (s) => s,
  serifBold: block(0x1d400, 0x1d41a),
  serifItalic: block(0x1d434, 0x1d44e, { h: "ℎ" }),
  serifBoldItalic: block(0x1d468, 0x1d482),
  script: block(0x1d4d0, 0x1d4ea),
  fraktur: block(0x1d56c, 0x1d586),
  doubleStruck: block(0x1d538, 0x1d552, { C: "ℂ", H: "ℍ", N: "ℕ", P: "ℙ", Q: "ℚ", R: "ℝ", Z: "ℤ" }),
  sansBold: block(0x1d5d4, 0x1d5ee),
  sansItalic: block(0x1d608, 0x1d622),
  mono: block(0x1d670, 0x1d68a),
  smallCaps: (s) => [...s.toLowerCase()].map((c) => SC[c] || c).join(""),
  wide: (s) => [...s].map((c) => (c === " " ? "　" : /[!-~]/.test(c) ? String.fromCharCode(c.charCodeAt(0) + 0xfee0) : c)).join(""),
  spaced: (s) => s.toUpperCase().split(" ").map((w) => w.split("").join(" ")).join("   "),
};
const styled = (k) => (STYLES[k] || STYLES.classic)(QUOTE);

if (config.runsInWidget) {
  const w = new ListWidget();
  w.addText(styled(STYLE));
  Script.setWidget(w);
} else {
  // In the app: list every style so you can pick one for STYLE above
  const a = new Alert();
  a.title = "Oya Oya styles";
  a.message = Object.keys(STYLES).map((k) => `${k === STYLE ? "▶ " : ""}${k}:  ${styled(k)}`).join("\n");
  a.addAction("OK");
  await a.presentAlert();
}
Script.complete();

/* Firecast TV player: WebVTT parsing and subtitle styling. Pure functions, also loaded by Node tests. */
(function (root) {
  "use strict";

  // ---------- WebVTT ----------
  const TS = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
  function ms(m) {
    const frac = (m[4] + "00").slice(0, 3);
    return ((+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3])) * 1000 + (+frac);
  }

  /** Returns [{start, end, text}] sorted by start (ms). */
  function parseVtt(text) {
    const cues = [];
    const blocks = String(text).replace(/\r\n?/g, "\n").split(/\n\s*\n/);
    for (const b of blocks) {
      const lines = b.split("\n").filter((l, i) => i > 0 || l.trim() !== "");
      const ti = lines.findIndex(l => l.includes("-->"));
      if (ti < 0) continue;
      const [a, z] = lines[ti].split("-->");
      const s = TS.exec(a), e = TS.exec(z || "");
      if (!s || !e) continue;
      const body = lines.slice(ti + 1).join("\n").trim();
      if (body) cues.push({ start: ms(s), end: ms(e), text: body });
    }
    cues.sort((x, y) => x.start - y.start);
    return cues;
  }

  /** All cues showing at time t (ms). Cues are sorted by start. */
  function activeCues(cues, t) {
    const out = [];
    // Binary search for the last cue starting at or before t, then scan back over overlaps.
    let lo = 0, hi = cues.length - 1, idx = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (cues[mid].start <= t) { idx = mid; lo = mid + 1; } else hi = mid - 1; }
    for (let i = idx; i >= 0 && i > idx - 20; i--) if (cues[i].end > t) out.unshift(cues[i]);
    return out;
  }

  /** Escapes HTML but keeps <i>, <b>, <u> (the only markup subtitles need). */
  function cueHtml(text) {
    const esc = String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return esc.replace(/&lt;(\/?)(i|b|u)&gt;/gi, "<$1$2>").replace(/&lt;\/?[a-z][^&]*?&gt;/gi, "");
  }

  // ---------- styling ----------
  const FONTS = {
    SANS: "'Roboto', sans-serif",
    OPEN_SANS: "'Open Sans', sans-serif",
    INTER: "'Inter', sans-serif",
    ATKINSON: "'Atkinson Hyperlegible', sans-serif",
    LEXEND: "'Lexend', sans-serif",
    SERIF: "'Noto Serif', serif",
    MERRIWEATHER: "'Merriweather', serif",
    MONO_SANS: "'Roboto Mono', monospace",
    MONO_SERIF: "'Courier Prime', monospace",
    CASUAL: "'Comic Neue', cursive",
    CURSIVE: "'Dancing Script', cursive",
    SMALL_CAPS: "'Roboto', sans-serif",
  };

  const DEFAULT_STYLE = {
    font: "SANS", bold: false, italic: false, sizePct: 4.6,
    color: "#ffffffff", edge: "OUTLINE", edgeColor: "#000000ff", outlinePx: 3, shadowPx: 3,
    bg: "#00000000", window: "#00000000", windowRounded: true,
    letterSpacingEm: 0, lineHeight: 1.25, raisePct: 0,
  };

  /** #RRGGBBAA -> rgba() */
  function rgba(hex) {
    const h = String(hex || "").replace("#", "");
    if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(h)) return "rgba(0,0,0,0)";
    const n = i => parseInt(h.substr(i, 2), 16);
    const a = h.length === 8 ? n(6) / 255 : 1;
    return "rgba(" + n(0) + "," + n(2) + "," + n(4) + "," + a.toFixed(3) + ")";
  }

  /**
   * A crisp outline: a ring of hard (0-blur) shadows around each glyph. Unlike Cast's built-in
   * "outline" (a blurred glow), this stays sharp at any thickness.
   */
  function outlineShadows(px, color) {
    if (px <= 0) return [];
    const steps = Math.max(16, Math.ceil(px * 8));
    const out = [];
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      out.push((Math.cos(a) * px).toFixed(2) + "px " + (Math.sin(a) * px).toFixed(2) + "px 0 " + color);
    }
    return out;
  }

  /** Inline CSS for the text, the per-line background, and the surrounding box, given screen height in px. */
  function css(style, screenH) {
    const s = Object.assign({}, DEFAULT_STYLE, style || {});
    const k = (screenH || 1080) / 1080; // style sizes are defined for a 1080p screen
    const edge = rgba(s.edgeColor);
    let shadows = [];
    if (s.edge === "OUTLINE" || s.edge === "OUTLINE_SHADOW") shadows = shadows.concat(outlineShadows(s.outlinePx * k, edge));
    if (s.edge === "DROP_SHADOW" || s.edge === "OUTLINE_SHADOW") { const d = s.shadowPx * k; shadows.push(d + "px " + d + "px " + (d * 1.3).toFixed(1) + "px " + edge); }
    if (s.edge === "RAISED") shadows.push((-1.5 * k) + "px " + (-1.5 * k) + "px 0 " + edge);
    if (s.edge === "DEPRESSED") shadows.push((1.5 * k) + "px " + (1.5 * k) + "px 0 " + edge);
    const fontPx = (s.sizePct / 100) * (screenH || 1080);
    return {
      text: {
        fontFamily: FONTS[s.font] || FONTS.SANS,
        fontSize: fontPx.toFixed(1) + "px",
        lineHeight: String(s.lineHeight),
        letterSpacing: s.letterSpacingEm + "em",
        fontWeight: s.bold ? "700" : "500",
        fontStyle: s.italic ? "italic" : "normal",
        fontVariant: s.font === "SMALL_CAPS" ? "small-caps" : "normal",
        color: rgba(s.color),
        textShadow: shadows.length ? shadows.join(",") : "none",
      },
      line: { background: rgba(s.bg), padding: (0.08 * fontPx).toFixed(1) + "px " + (0.25 * fontPx).toFixed(1) + "px" },
      box: { background: rgba(s.window), borderRadius: s.windowRounded ? (0.25 * fontPx).toFixed(1) + "px" : "0", padding: (0.2 * fontPx).toFixed(1) + "px " + (0.35 * fontPx).toFixed(1) + "px" },
      bottomPct: s.raisePct > 0 ? s.raisePct : 6,
    };
  }

  const api = { parseVtt, activeCues, cueHtml, css, rgba, outlineShadows, DEFAULT_STYLE, FONTS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FcSubs = api;
})(typeof self !== "undefined" ? self : this);

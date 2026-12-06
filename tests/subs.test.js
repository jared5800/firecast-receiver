"use strict";
const test = require("node:test");
const assert = require("node:assert");
const S = require("../subs.js");

test("parses the relay's WebVTT", () => {
  const cues = S.parseVtt("WEBVTT\n\n00:00:01.500 --> 00:00:03.000 line:85%,end\nHello\n<i>world</i>\n\n00:00:02.000 --> 00:00:04.000\nOverlap\n");
  assert.equal(cues.length, 2);
  assert.equal(cues[0].start, 1500);
  assert.equal(cues[0].text, "Hello\n<i>world</i>");
});

test("finds overlapping active cues", () => {
  const cues = S.parseVtt("WEBVTT\n\n00:01.000 --> 00:03.000\nA\n\n00:02.000 --> 00:04.000\nB\n\n00:05.000 --> 00:06.000\nC\n");
  assert.deepEqual(S.activeCues(cues, 2500).map(c => c.text), ["A", "B"]);
  assert.deepEqual(S.activeCues(cues, 4500).map(c => c.text), []);
  assert.deepEqual(S.activeCues(cues, 5500).map(c => c.text), ["C"]);
});

test("cue HTML keeps i/b/u, escapes everything else", () => {
  assert.equal(S.cueHtml("<i>hi</i> <script>x</script> & <font color=red>y</font>"), "<i>hi</i> x &amp; y");
});

test("crisp outline is hard shadows with zero blur, scaled to screen", () => {
  const c = S.css({ edge: "OUTLINE", outlinePx: 4, edgeColor: "#000000ff" }, 540);
  const parts = c.text.textShadow.split("),");
  assert.ok(parts.length >= 16);
  assert.ok(/ 0 rgba\(0,0,0,1\.000\)/.test(c.text.textShadow));
  assert.ok(c.text.textShadow.includes("2.00px 0.00px 0")); // 4px at 1080p -> 2px at 540p
});

test("spacing and colors", () => {
  const c = S.css({ letterSpacingEm: 0.05, lineHeight: 1.5, color: "#ffeb3b80", bg: "#00000000" }, 1080);
  assert.equal(c.text.letterSpacing, "0.05em");
  assert.equal(c.text.lineHeight, "1.5");
  assert.equal(c.text.color, "rgba(255,235,59,0.502)");
  assert.equal(c.line.background, "rgba(0,0,0,0.000)");
});

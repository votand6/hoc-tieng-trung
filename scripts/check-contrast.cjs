#!/usr/bin/env node
// Lightweight WCAG contrast audit for the app's design tokens.
const fs = require("node:fs");
const path = require("node:path");
const css = fs.readFileSync(path.join(__dirname, "..", "style.css"), "utf8");
function block(re) { const m = css.match(re); return m ? m[1] : ""; }
function tokens(source) {
  const out = {};
  for (const m of source.matchAll(/--([a-z0-9-]+)\s*:\s*(#[0-9a-f]{6})\b/gi)) out[m[1]] ??= m[2];
  return out;
}
const light = tokens(block(/:root\s*\{([^}]*)\}/));
const dark = tokens(block(/:root\[data-theme=dark\]\s*\{([^}]*)\}/));
function luminance(hex) {
  const c = hex.slice(1).match(/../g).map(v => parseInt(v, 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126*c[0] + .7152*c[1] + .0722*c[2];
}
function contrast(a,b) { const x=luminance(a),y=luminance(b); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); }
const checks = [
  ["Body text / light background",light.ink,light.bg,4.5],
  ["Muted text / white card",light.mut,light.card,4.5],
  ["Quiz orange start",light.black,light["quiz-a"],4.5],
  ["Quiz orange end",light.black,light["quiz-b"],4.5],
  ["Hanzi-writing cyan start",light.black,light["cyan-a"],4.5],
  ["Hanzi-writing cyan end",light.black,light["cyan-b"],4.5],
  ["Adjusted blue start",light.black,light["blue-a"],4.5],
  ["Adjusted blue end",light.black,light["blue-b"],4.5],
  ["Listening start",light.black,light["listen-a"],4.5],
  ["Listening end",light.black,light["listen-b"],4.5],
  ["Green start",light.black,light["green-a"],4.5],
  ["Green end",light.black,light["green-b"],4.5],
  ["SRS pink start",light.black,light["srs-a"],4.5],
  ["SRS purple end",light.black,light["srs-b"],4.5],
  ["Flashcard purple start (large bold)",light.white,light["flash-a"],3],
  ["Flashcard purple end (large bold)",light.white,light["flash-b"],3],
  ["Body text / dark background",dark.ink,dark.bg,4.5],
  ["Muted text / dark card",dark.mut,dark.card,4.5]
];
let failed = false;
for (const [name,fg,bg,target] of checks) {
  const value = fg && bg ? contrast(fg,bg) : 0;
  const pass = value >= target;
  if (!pass) failed = true;
  process.stdout.write(`${pass ? "PASS" : "FAIL"}  ${name}: ${value.toFixed(2)}:1 (target ${target}:1)\n`);
}
process.stdout.write(`\n${checks.length} checks; ${checks.length-checks.filter(x=>!x[1]||!x[2]||contrast(x[1],x[2])<x[3]).length} passed.\n`);
if (failed) process.exitCode = 1;

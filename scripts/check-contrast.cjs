#!/usr/bin/env node
// WCAG contrast audit for the paper-note design tokens (light and dark themes).
const fs = require("node:fs");
const path = require("node:path");
const css = fs.readFileSync(path.join(__dirname, "..", "style.css"), "utf8");
function lastBlock(re) {
  const matches = [...css.matchAll(re)];
  return matches.length ? matches[matches.length - 1][1] : "";
}
function tokens(source) {
  const out = {};
  for (const m of source.matchAll(/--([a-z0-9-]+)\s*:\s*(#[0-9a-f]{6})\b/gi)) out[m[1]] = m[2];
  return out;
}
const light = tokens(lastBlock(/:root\s*\{([^}]*)\}/g));
const dark = tokens(lastBlock(/:root\[data-theme=dark\]\s*\{([^}]*)\}/g));
function luminance(hex) {
  const c = hex.slice(1).match(/../g).map(v => parseInt(v, 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126*c[0] + .7152*c[1] + .0722*c[2];
}
function contrast(a,b) {
  if (!a || !b) return 0;
  const x=luminance(a),y=luminance(b);
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
const checks = [
  ["Body text / paper background",light.ink,light.bg,4.5],
  ["Muted text / cream note",light.mut,light["note-cream"],4.5],
  ["Text / yellow note",light.ink,light["note-yellow"],4.5],
  ["Red accent / cream note",light.red,light["note-cream"],4.5],
  ["Text / pink note",light.ink,light["note-pink"],4.5],
  ["Button text / vermilion",light["on-red"],light.red,4.5],
  ["Body text / dark background",dark.ink,dark.bg,4.5],
  ["Muted text / dark card",dark.mut,dark.card,4.5],
  ["Text / dark yellow note",dark.ink,dark["note-yellow"],4.5],
  ["Button text / dark vermilion",dark["on-red"],dark.red,4.5]
];
let failed = false;
for (const [name,fg,bg,target] of checks) {
  const value = contrast(fg,bg);
  const pass = value >= target;
  if (!pass) failed = true;
  process.stdout.write(`${pass ? "PASS" : "FAIL"}  ${name}: ${value.toFixed(2)}:1 (target ${target}:1)\n`);
}
process.stdout.write(`\n${checks.length} checks; ${checks.filter(x=>contrast(x[1],x[2])>=x[3]).length} passed.\n`);
if (failed) process.exitCode = 1;

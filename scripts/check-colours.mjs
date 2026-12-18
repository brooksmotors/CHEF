#!/usr/bin/env node
// Colour ratchet (Brooks 2026-12-18): hand-typed colours may only go DOWN. Copied into an app by consumer/apply.mjs
// when the app has "colours" in .brooks-blocks.json:
//   { "colours": { "files": ["index.html", "public/app.css"], "baseline": "brooks/colours-baseline.json" } }
// Counted: hex (#rgb #rrggbb #rrggbbaa) and rgb()/rgba()/hsl()/hsla() inside a declaration value or a quoted string.
// Not counted: custom-property declarations (--token: #fff; that is where a colour belongs), comments, selectors (#id).
// Usage: node scripts/check-colours.mjs [--write]   (--write stores the current counts as the new baseline)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const cfgFile = path.join(ROOT, ".brooks-blocks.json");
/** @type {{ files?: string[], baseline?: string } | undefined} */
const cfg = existsSync(cfgFile) ? JSON.parse(readFileSync(cfgFile, "utf8")).colours : undefined;
if (!cfg || !Array.isArray(cfg.files)) {
  console.error('check-colours: no "colours": { "files": [...] } in .brooks-blocks.json');
  process.exit(1);
}
const files = cfg.files;
const baseRel = cfg.baseline ?? "brooks/colours-baseline.json";
const baseFile = path.join(ROOT, baseRel);

const COLOUR = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])|\b(?:rgba?|hsla?)\(/g;

/** Colours typed by hand in one file's text. */
const count = (/** @type {string} */ src) => {
  const clean = src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/--[\w-]+\s*:[^;}]*;?/g, "");
  let n = 0;
  // A declaration value (after "prop:") up to ; { } ...
  const rest = clean.replace(/[a-zA-Z-]+\s*:\s*[^;{}]*/g, (m) => { n += (m.match(COLOUR) || []).length; return " "; });
  // ... and a quoted string that is just a colour, e.g. ['#fff', '#000'].
  n += (rest.match(/['"`]\s*#[0-9a-fA-F]{3,8}\s*['"`]/g) || []).length;
  return n;
};

/** @type {Record<string, number>} */
const now = {};
for (const f of files) now[f] = existsSync(path.join(ROOT, f)) ? count(readFileSync(path.join(ROOT, f), "utf8")) : 0;

if (process.argv.includes("--write")) {
  mkdirSync(path.dirname(baseFile), { recursive: true });
  writeFileSync(baseFile, JSON.stringify(now, null, 2) + "\n");
  console.log(now);
  process.exit(0);
}
if (!existsSync(baseFile)) {
  console.error(`check-colours: ${baseRel} missing. Run: node scripts/check-colours.mjs --write`);
  process.exit(1);
}
/** @type {Record<string, number>} */
const base = JSON.parse(readFileSync(baseFile, "utf8"));
let bad = 0;
for (const f of files) {
  const was = base[f] ?? 0;
  if (now[f] > was) {
    console.error(`check-colours: ${f} has ${now[f]} hand-typed colours, was ${was}. Use a token (var(--accent) ...) or add the colour to the tokens.`);
    bad++;
  } else if (now[f] < was) {
    console.log(`check-colours: ${f} ${now[f]} (was ${was}). Lower the baseline: node scripts/check-colours.mjs --write`);
  }
}
process.exit(bad ? 1 : 0);

#!/usr/bin/env node
// @ts-nocheck
// Token ratchet (Brooks 2026-12-18): loose colour, spacing, row, width and size values may only go DOWN; use the kit tokens
// (var(--space-*), var(--radius-*), var(--ink) ...; see brooks/brooks-measures.css). Copied into every app by consumer/apply.mjs and
// run by scripts/check-blocks.mjs (already in each app's CI). Nothing to switch on; apply.mjs writes the baseline once.
// Counted per file (css html js mjs jsx ts tsx; not node_modules, brooks/, scripts/, docs, dist/build):
//   colour: hex, rgb(), hsl() in a value;  size: a number with px/rem/em in padding, margin, gap, width, height, min/max-*,
//   top/left/right/bottom, inset, font-size, line-height, border-radius (0, 1px and 0.5px lines excepted; var(...) stripped).
// Not counted: custom-property lines (--x: 8px is where a value belongs), comments, a line marked `own-variant: <reason>`.
// Baseline: brooks/tokens-baseline.json. Usage: node scripts/check-tokens.mjs [--write|--init]
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const cfgFile = path.join(ROOT, ".brooks-blocks.json");
const cfg = (existsSync(cfgFile) && JSON.parse(readFileSync(cfgFile, "utf8")).tokens) || {};
const baseRel = cfg.baseline ?? "brooks/tokens-baseline.json";
const baseFile = path.join(ROOT, baseRel);
const SKIP = new Set(["node_modules", ".git", "brooks", "scripts", "docs", "dist", "build", ".next", ".claude", ".ai-rules", "coverage", "test", "tests", ...(cfg.skip ?? [])]);
// Files that came from the kit (listed in the lock) are the kit's own, never counted.
const lockFile = path.join(ROOT, (existsSync(cfgFile) && JSON.parse(readFileSync(cfgFile, "utf8")).lock) || "brooks/BLOCKS.lock.json");
const SHARED = new Set(existsSync(lockFile) ? Object.keys(JSON.parse(readFileSync(lockFile, "utf8")).files ?? {}) : []);
const EXT = /\.(html|css|js|mjs|jsx|ts|tsx)$/;
const VARIANT = /own-variant:\s*\S|data-variant=["'][^"']*\S[^"']*["']/;
const COLOUR = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])|\b(?:rgba?|hsla?)\(/g;
const PROP = "(?:padding|margin)(?:-(?:top|right|bottom|left|inline|block)(?:-(?:start|end))?)?|(?:row-|column-)?gap|(?:min-|max-)?(?:width|height)|top|left|right|bottom|inset|font-size|line-height|border-radius";
const DECL = new RegExp(`(?<![\\w-])(${PROP})\\s*:\\s*(?:'([^']*)'|"([^"]*)"|([^;{}\\n]*))`, "g");
const SIZE = /(?<![\w.#-])(\d*\.?\d+)(px|rem|em)\b/g;

const walk = (dir, out = []) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const rel = path.relative(ROOT, path.join(dir, e.name));
    if (SKIP.has(e.name) || SKIP.has(rel)) continue;
    if (e.isDirectory()) walk(path.join(dir, e.name), out);
    else if (EXT.test(e.name) && !SHARED.has(rel) && !/\.min\./.test(e.name)) out.push(rel);
  }
  return out;
};
const count = (src) => {
  const clean = src.split("\n").filter((l) => !VARIANT.test(l)).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/--[\w-]+\s*:[^;}\n]*;?/g, "");
  let n = 0;
  // colour in any declaration value (same rule as check-colours)
  clean.replace(/[a-zA-Z-]+\s*:\s*[^;{}\n]*/g, (m) => { n += (m.match(COLOUR) || []).length; return m; });
  for (const m of clean.matchAll(DECL)) {
    const v = (m[2] ?? m[3] ?? m[4] ?? "").replace(/var\((?:[^()]|\([^()]*\))*\)/g, "");
    for (const s of v.matchAll(SIZE)) { const x = parseFloat(s[1]); if (x !== 0 && !(s[2] === "px" && x <= 1)) n++; }
  }
  return n;
};

/** @type {Record<string, number>} */
const now = {};
for (const f of walk(ROOT)) { const n = count(readFileSync(path.join(ROOT, f), "utf8")); if (n) now[f] = n; }

const write = () => { mkdirSync(path.dirname(baseFile), { recursive: true }); writeFileSync(baseFile, JSON.stringify(now, null, 2) + "\n"); };
if (process.argv.includes("--write")) { write(); console.log(now); process.exit(0); }
if (!existsSync(baseFile)) {
  if (process.argv.includes("--init")) { write(); console.log(`check-tokens: baseline written (${Object.keys(now).length} files)`); process.exit(0); }
  console.error(`check-tokens: ${baseRel} missing. Run ai-rules bouwblokken/consumer/apply.mjs (it writes it).`); process.exit(1);
}
/** @type {Record<string, number>} */
const base = JSON.parse(readFileSync(baseFile, "utf8"));
let bad = 0;
for (const f of new Set([...Object.keys(now), ...Object.keys(base)])) {
  const n = now[f] ?? 0, was = base[f] ?? 0;
  if (n > was) { console.error(`check-tokens: ${f} has ${n} loose colour/size values, was ${was}. Use the kit tokens (var(--space-*), var(--radius-*), var(--ink) ...) or mark a deliberate one with own-variant: <reason>.`); bad++; }
  else if (n < was) console.log(`check-tokens: ${f} ${n} (was ${was}). Lower the baseline: node scripts/check-tokens.mjs --write`);
}
if (!bad) console.log(`check-tokens: ok (${Object.keys(now).length} files with loose values, none grew)`);
process.exit(bad ? 1 : 0);

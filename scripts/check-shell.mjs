#!/usr/bin/env node
// @ts-nocheck
// Shell ratchet (Brooks 2026-12-18): an app's own nav / sidebar / tab bar may only go DOWN. A new screen uses the kit page shell
// (.app-shell > .gside, .gside-strip > .strip-col > nav.strip-places, .phone-top, .mac-bar, .hand-bar > .hand-tab; plain/brooks-kit-shell-example.html), never its own.
// Copied into every app by consumer/apply.mjs and run by scripts/check-blocks.mjs (already in each app's CI), so nothing to switch on.
// Counted per file (html css js mjs jsx ts tsx; not node_modules, brooks/, scripts/, docs, dist/build): a class or selector named
// sidebar, navbar, tabbar, bottom-nav, topbar, drawer, hamburger ..., and a <nav> that is not a kit .gside / .hand-bar.
// Own variant, on purpose (Brooks 2026-12-18): mark the line with `own-variant: <reason>` (a comment, or data-variant="<reason>" on the element);
// that line is skipped. Without a reason it does not count as marked. Same basis => same basis: otherwise the check fails.
// Baseline: brooks/shell-baseline.json (apply.mjs writes it once from today's count; --write lowers it after a clean-up).
// Optional .brooks-blocks.json: { "shell": { "skip": ["src/legacy"], "baseline": "brooks/shell-baseline.json" } }
// Usage: node scripts/check-shell.mjs [--write]
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const cfgFile = path.join(ROOT, ".brooks-blocks.json");
const cfg = (existsSync(cfgFile) && JSON.parse(readFileSync(cfgFile, "utf8")).shell) || {};
const baseRel = cfg.baseline ?? "brooks/shell-baseline.json";
const baseFile = path.join(ROOT, baseRel);
const SKIP = new Set(["node_modules", ".git", "brooks", "scripts", "docs", "dist", "build", ".next", ".claude", ".ai-rules", "coverage", "test", "tests", ...(cfg.skip ?? [])]);
// Files that came from the kit (listed in the lock) are the kit's own, never counted.
const lockFile = path.join(ROOT, (existsSync(cfgFile) && JSON.parse(readFileSync(cfgFile, "utf8")).lock) || "brooks/BLOCKS.lock.json");
const SHARED = new Set(existsSync(lockFile) ? Object.keys(JSON.parse(readFileSync(lockFile, "utf8")).files ?? {}) : []);
const EXT = /\.(html|css|js|mjs|jsx|ts|tsx)$/;
const OWN = /(?<![\w-])(?:side-?bar|side-?nav|nav-?bar|tab-?bar|bottom-?nav|bottom-?bar|top-?bar|hamburger|off-?canvas|drawer)(?![\w-])/gi;
const NAV = /<nav\b(?![^>]*(?:gside|hand-bar|hand-tab|mac-bar|strip-places))/gi;

const walk = (dir, out = []) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const rel = path.relative(ROOT, path.join(dir, e.name));
    if (SKIP.has(e.name) || SKIP.has(rel)) continue;
    if (e.isDirectory()) walk(path.join(dir, e.name), out);
    else if (EXT.test(e.name) && !SHARED.has(rel) && !/\.min\./.test(e.name)) out.push(rel);
  }
  return out;
};
const VARIANT = /own-variant:\s*\S|data-variant=["'][^"']*\S[^"']*["']/;
const count = (src) => {
  const clean = src.split("\n").filter((l) => !VARIANT.test(l)).join("\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/^\s*\/\/.*$/gm, "");
  return (clean.match(OWN) || []).length + (clean.match(NAV) || []).length;
};

/** @type {Record<string, number>} */
const now = {};
for (const f of walk(ROOT)) { const n = count(readFileSync(path.join(ROOT, f), "utf8")); if (n) now[f] = n; }

const write = () => { mkdirSync(path.dirname(baseFile), { recursive: true }); writeFileSync(baseFile, JSON.stringify(now, null, 2) + "\n"); };
if (process.argv.includes("--write")) { write(); console.log(now); process.exit(0); }
if (!existsSync(baseFile)) {
  if (process.argv.includes("--init")) { write(); console.log(`check-shell: baseline written (${Object.keys(now).length} files)`); process.exit(0); }
  console.error(`check-shell: ${baseRel} missing. Run ai-rules bouwblokken/consumer/apply.mjs (it writes it).`); process.exit(1);
}
/** @type {Record<string, number>} */
const base = JSON.parse(readFileSync(baseFile, "utf8"));
let bad = 0;
for (const f of new Set([...Object.keys(now), ...Object.keys(base)])) {
  const n = now[f] ?? 0, was = base[f] ?? 0;
  if (n > was) { console.error(`check-shell: ${f} has ${n} own nav/sidebar/tab-bar pieces, was ${was}. Use the kit page shell (.app-shell, .gside, .phone-top, .mac-bar, .hand-bar): see ai-rules bouwblokken/plain/brooks-kit-shell-example.html.`); bad++; }
  else if (n < was) console.log(`check-shell: ${f} ${n} (was ${was}). Lower the baseline: node scripts/check-shell.mjs --write`);
}
if (!bad) console.log(`check-shell: ok (${Object.keys(now).length} files with own nav, none grew)`);
process.exit(bad ? 1 : 0);

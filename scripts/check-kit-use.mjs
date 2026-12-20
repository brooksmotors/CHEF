#!/usr/bin/env node
// @ts-nocheck
// Kit-use ratchet (Brooks 2026-12-19): a screen looks like the Brooks web app only when it USES the kit's pieces, so the project's own CSS
// may not restyle them or invent look-alikes. Counted per own .css file (never the shared kit files in the lock), selectors only:
//   1. a kit class named in an own selector (.btn .field .bubble .chat-bar .chat-chip .send-capsule .panel* .badge* .notice* .segmented
//      .section-label .round-btn .list-row .choice-box .steps-* .metro* .search-field .gside* .hand-* .mac-bar .phone-top)
//   2. a bare native control styled (textarea select input button form): the kit already styles them
//   3. an own look-alike of a kit piece (.msg .card .me .them .chat-input .chat-form .send): use .bubble / .panel / .chat-bar
// Layout glue (grid, flex, gap, margin, height on your own wrapper classes, and size/position of .app-shell/.app-main) is free. Label:value rows and full-width fields in a card are own wrapper glue too (.kv, .wide). Own variant on purpose: put `own-variant: <reason>` in a comment
// on the rule's line. Baseline brooks/kit-use-baseline.json only goes DOWN (apply.mjs writes it once); --write lowers it.
// Optional .brooks-blocks.json: { "kitUse": { "skip": ["src/legacy"], "baseline": "brooks/kit-use-baseline.json" } }
// Usage: node scripts/check-kit-use.mjs [--write|--init]
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const cfgFile = path.join(ROOT, ".brooks-blocks.json");
const all = existsSync(cfgFile) ? JSON.parse(readFileSync(cfgFile, "utf8")) : {};
const cfg = all.kitUse ?? {};
const baseRel = cfg.baseline ?? "brooks/kit-use-baseline.json";
const baseFile = path.join(ROOT, baseRel);
const SKIP = new Set(["node_modules", ".git", "brooks", "scripts", "docs", "dist", "build", ".next", ".claude", ".ai-rules", "coverage", "test", "tests", ...(cfg.skip ?? [])]);
const lockFile = path.join(ROOT, all.lock || "brooks/BLOCKS.lock.json");
const SHARED = new Set(existsSync(lockFile) ? Object.keys(JSON.parse(readFileSync(lockFile, "utf8")).files ?? {}) : []);
const KIT = /\.(?:btn(?:-[\w-]+)?|field|bubble|chat-bar(?:-[\w-]+)?|chat-chip|chat-time|send-capsule|panel(?:-[\w-]+)?|badge(?:-[\w-]+)?|notice(?:-[\w-]+)?|segmented|section-label|round-btn|list-row|choice-box|steps-[\w-]+|metro(?:-[\w-]+)?|search-field|gside(?:-[\w-]+)?|hand-(?:bar|tab[\w-]*)|mac-bar|phone-top|strip-[\w-]+|glass-btn|toolbar-[\w-]+|search-pill|split-[\w-]+|thread-head|nav-item|nav-tile|group(?:-label)?|set-[\w-]+|file-pick(?:-[\w-]+)?)(?![\w-])/g;
const NATIVE = /(?:^|[\s,>+~(])(?:textarea|select|input|button|form)(?![\w-])/g;
const TWIN = /[.#](?:msg|card|me|them|chat-input|chat-form|send|ask)(?![\w-])/g;

const walk = (dir, out = []) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const rel = path.relative(ROOT, path.join(dir, e.name));
    if (SKIP.has(e.name) || SKIP.has(rel)) continue;
    if (e.isDirectory()) walk(path.join(dir, e.name), out);
    else if (/\.css$/.test(e.name) && !SHARED.has(rel)) out.push(rel);
  }
  return out;
};
const count = (src) => {
  let n = 0;
  for (const line of src.split("\n")) {
    if (/own-variant:\s*\S/.test(line)) continue;
    const sel = line.replace(/\/\*.*?\*\//g, "").split("{")[0];
    if (!line.includes("{") || /^\s*@/.test(sel)) continue;
    // one count per selector in a list: a rule restyling a kit piece is one finding however many ways it names it
    for (const part of sel.split(",")) if (part.match(KIT) || part.match(NATIVE) || part.match(TWIN)) n++;
  }
  return n;
};

const now = {};
for (const f of walk(ROOT)) { const n = count(readFileSync(path.join(ROOT, f), "utf8")); if (n) now[f] = n; }
const write = () => { mkdirSync(path.dirname(baseFile), { recursive: true }); writeFileSync(baseFile, JSON.stringify(now, null, 2) + "\n"); };
if (process.argv.includes("--write")) { write(); console.log(now); process.exit(0); }
if (!existsSync(baseFile)) {
  if (process.argv.includes("--init")) { write(); console.log(`check-kit-use: baseline written (${Object.keys(now).length} files)`); process.exit(0); }
  console.error(`check-kit-use: ${baseRel} missing. Run ai-rules bouwblokken/consumer/apply.mjs (it writes it).`); process.exit(1);
}
const base = JSON.parse(readFileSync(baseFile, "utf8"));
let bad = 0;
for (const f of new Set([...Object.keys(now), ...Object.keys(base)])) {
  const n = now[f] ?? 0, was = base[f] ?? 0;
  if (n > was) { console.error(`check-kit-use: ${f} restyles or copies kit pieces in ${n} rules, was ${was}. Use the kit class as it is (ai-rules bouwblokken/plain/brooks-kit-starter.html); a real gap goes to the Brooks app first. Own variant: comment 'own-variant: <reason>'.`); bad++; }
  else if (n < was) console.log(`check-kit-use: ${f} ${n} (was ${was}). Lower the baseline: node scripts/check-kit-use.mjs --write`);
}
if (!bad) console.log(`check-kit-use: ok (${Object.keys(now).length} files with own kit-like rules, none grew)`);
process.exit(bad ? 1 : 0);

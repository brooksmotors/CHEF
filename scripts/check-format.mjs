#!/usr/bin/env node
// @ts-nocheck: plain script, apps that typecheck .mjs (brooks-cad) must not fail on it
// Euro-sign ratchet (Brooks 2026-12-19: "euro teken ervoor graag", everywhere). Copied into an app by consumer/apply.mjs when
// the app has "format" in .brooks-blocks.json:
//   { "format": { "file": "brooks/brooks-format.js", "files": ["index.html", "src/app.js"], "baseline": "brooks/format-baseline.json" } }
// Counted: a euro sign AFTER a figure ("37.500 €", "${n} €", "+ ' €'"). The sign goes in front: "€ 37.500". Use brooksFormat.money() / euroAmount()
// from the shared file. Comment-only lines and /* */ are not counted. Baseline only goes down; --write stores the counts.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const cfgFile = path.join(ROOT, ".brooks-blocks.json");
const cfg = existsSync(cfgFile) ? JSON.parse(readFileSync(cfgFile, "utf8")).format : undefined;
if (!cfg || !Array.isArray(cfg.files)) { console.error('check-format: no "format": { "files": [...] } in .brooks-blocks.json'); process.exit(1); }
const baseRel = cfg.baseline ?? "brooks/format-baseline.json";
const baseFile = path.join(ROOT, baseRel);
const AFTER = /(?:[0-9)}\]]|\+\s*['"`])\s?€|['"`]\s?€['"`]|€\s?\/\s?(?:m|l|u)/g;
const count = (src) => {
  const clean = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, "").split("\n").filter((l) => !/^\s*(\/\/|\*|#)/.test(l)).join("\n");
  return (clean.match(AFTER) || []).length;
};
const now = {};
for (const f of cfg.files) now[f] = existsSync(path.join(ROOT, f)) ? count(readFileSync(path.join(ROOT, f), "utf8")) : 0;
if (process.argv.includes("--write")) { mkdirSync(path.dirname(baseFile), { recursive: true }); writeFileSync(baseFile, JSON.stringify(now, null, 2) + "\n"); console.log(now); process.exit(0); }
if (!existsSync(baseFile)) { console.error(`check-format: ${baseRel} missing. Run: node scripts/check-format.mjs --write`); process.exit(1); }
const base = JSON.parse(readFileSync(baseFile, "utf8"));
const worse = Object.keys(now).filter((f) => now[f] > (base[f] ?? 0));
if (worse.length) {
  for (const f of worse) console.error(`check-format: ${f} has ${now[f]} euro signs after a figure (baseline ${base[f] ?? 0}). Write "€ 1.234,50": use brooksFormat.money() / euroAmount() from ${cfg.file ?? "brooks/brooks-format.js"}.`);
  process.exit(1);
}
const better = Object.keys(now).filter((f) => now[f] < (base[f] ?? 0));
console.log(`check-format: ok${better.length ? ` (lower in ${better.join(", ")}: run --write to lock it in)` : ""}`);

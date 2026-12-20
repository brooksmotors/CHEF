#!/usr/bin/env node
// @ts-nocheck
// Navigation floor for every app on the kit (Brooks 2026-12-19; rules: ai-rules GLOBAL_RULES.md "Navigation", app docs/agents/navigation-rules.md).
// Copied into every app by consumer/apply.mjs and run by scripts/check-blocks.mjs, so nothing to switch on.
// Static, no baseline: an app with its own Back button (id="back", data-edge-back, aria-label "Back"/"Terug...") must also answer
// the Mac keys, Apple HIG: Cmd+[ is Back (and Cmd+] Forward when it has a Forward). Without such a key handler the check fails.
// shortcut: static text check (no browser); upgrade to a real back-walk (Playwright) once the app has a headless way in.
// Usage: node scripts/check-nav.mjs
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SKIP = new Set(["node_modules", ".git", "brooks", "scripts", "docs", "dist", "build", ".next", ".claude", ".ai-rules", "coverage", "test", "tests"]);
const EXT = /\.(html|js|mjs|jsx|ts|tsx)$/;
const BACK = /\bid=["']back["']|data-edge-back|aria-label=["'](?:Back|Terug)\b/;
const KEYS = /(?:metaKey|ctrlKey)[\s\S]{0,200}["']\[["']|["']\[["'][\s\S]{0,200}(?:metaKey|ctrlKey)|Meta\+\[|CmdOrCtrl\+\[/;

const walk = (dir, out = []) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name) || e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (EXT.test(e.name) && !/\.test\./.test(e.name)) out.push(p);
  }
  return out;
};

const files = existsSync(path.join(ROOT, "src")) ? walk(path.join(ROOT, "src")) : walk(ROOT);
const text = files.map((f) => readFileSync(f, "utf8")).join("\n");
if (BACK.test(text) && !KEYS.test(text)) {
  console.error('check-nav: the app has a Back button but no Cmd+[ handler (Apple HIG: Cmd+[ is Back). Press the same Back with the key, e.g. keydown: (e.metaKey || e.ctrlKey) && e.key === "[".');
  process.exit(1);
}
console.log("check-nav: ok");

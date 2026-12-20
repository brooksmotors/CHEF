#!/usr/bin/env node
// @ts-nocheck
// Handover guard: a fresh agent in ANY tool must find everything in the repo. Opt-in: "handover": true in .brooks-blocks.json.
// Checks: AGENTS.md is the entry (small), CLAUDE.md and GEMINI.md only point to it, the kit starter is present.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
const ROOT = process.cwd();
const cfgFile = path.join(ROOT, ".brooks-blocks.json");
const cfg = existsSync(cfgFile) ? JSON.parse(readFileSync(cfgFile, "utf8")) : {};
if (!cfg.handover) process.exit(0);
const read = (f) => (existsSync(path.join(ROOT, f)) ? readFileSync(path.join(ROOT, f), "utf8") : null);
const bad = [];
const agents = read("AGENTS.md");
if (agents === null) bad.push("AGENTS.md missing: it is the tool-neutral entry (ai-rules bouwblokken/new-project/AGENTS.md)");
else {
  if (agents.split("\n").length > 120 || agents.length > 7000) bad.push("AGENTS.md too long (max 120 lines, 7 KB): move detail to docs/agents/");
  if (/<Projectnaam>|<één zin/.test(agents)) bad.push("AGENTS.md still has the template title: fill in the project name and what it is");
  if (!/brooks-kit-starter/.test(agents)) bad.push("AGENTS.md must tell the agent to start every screen from brooks-kit-starter.html");
}
const claude = read("CLAUDE.md");
if (claude === null || !/@AGENTS\.md/.test(claude)) bad.push("CLAUDE.md must contain '@AGENTS.md' (rules live in one file, not two)");
const gemini = read("GEMINI.md");
if (gemini === null || !/AGENTS\.md/.test(gemini)) bad.push("GEMINI.md must point to AGENTS.md");
if (!existsSync(path.join(ROOT, cfg.starter ?? "brooks/brooks-kit-starter.html"))) bad.push(`kit starter missing (${cfg.starter ?? "brooks/brooks-kit-starter.html"}): run ai-rules bouwblokken/consumer/apply.mjs`);
for (const f of ["opencode.json", ".opencode/plugins/brooks-guards.js"]) if (!existsSync(path.join(ROOT, f))) bad.push(`${f} missing: OpenCode would work without the same guards (copy from ai-rules bouwblokken/new-project/)`);
if (bad.length) { for (const b of bad) console.error(`check-handover: ${b}`); process.exit(1); }
console.log("check-handover: ok");

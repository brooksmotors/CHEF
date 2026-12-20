#!/usr/bin/env node
// Poka-yoke for the shared Brooks pieces. Copied into every app by ai-rules/bouwblokken/consumer/apply.mjs.
// Fails when (1) a shared file was edited by hand or removed (hash differs from brooks/BLOCKS.lock.json), or
// (2) this app is on an older kit than ai-rules main for more than 48 hours (the daily sync PR was not merged).
// Step 2 needs a token (AI_RULES_TOKEN or GH_TOKEN); without one it only warns, so fork PRs are not blocked.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const ROOT = process.cwd();
const cfgFile = path.join(ROOT, ".brooks-blocks.json");
const lockRel = (existsSync(cfgFile) && JSON.parse(readFileSync(cfgFile, "utf8")).lock) || "brooks/BLOCKS.lock.json";
const lockFile = path.join(ROOT, lockRel);
if (!existsSync(lockFile)) { console.error(`check-blocks: ${lockRel} missing. Run ai-rules bouwblokken/consumer/apply.mjs.`); process.exit(1); }
const lock = JSON.parse(readFileSync(lockFile, "utf8"));
const MAX_AGE_H = 48;
let bad = 0;

for (const [f, want] of Object.entries(lock.files)) {
  const p = path.join(ROOT, f);
  const got = existsSync(p) ? createHash("sha256").update(readFileSync(p)).digest("hex") : "missing";
  if (got !== want) { console.error(`check-blocks: ${f} differs from the shared copy. Never edit it here: change the Brooks app, the sync brings it.`); bad++; }
}

const token = process.env.AI_RULES_TOKEN || process.env.GH_TOKEN;
if (!token) console.warn("check-blocks: no token, skipped the 'up to date' check");
else {
  try {
    const r = await fetch("https://api.github.com/repos/brooksmotors/ai-rules/contents/bouwblokken/VERSION.json", {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github.raw+json" },
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const head = await r.json();
    const hours = (Date.now() - Date.parse(head.generatedAt)) / 36e5;
    if (head.appCommit !== lock.appCommit && hours > MAX_AGE_H) {
      console.error(`check-blocks: kit ${lock.appCommit.slice(0, 8)} is behind ai-rules ${head.appCommit.slice(0, 8)} (${Math.round(hours)} h old). Merge the open "Bouwblokken bijwerken" PR.`);
      bad++;
    }
  } catch (e) { console.warn(`check-blocks: could not read ai-rules (${e instanceof Error ? e.message : String(e)}), skipped the 'up to date' check`); }
}
// Shell ratchet (own nav/sidebar/tab bar only go down), run here so every app's CI already covers it.
for (const c of ["check-shell", "check-tokens", "check-kit-use", "check-format", "check-icons", "check-handover", "check-nav"]) {
  if (!existsSync(path.join(ROOT, `scripts/${c}.mjs`))) continue;
  const r = spawnSync(process.execPath, [path.join(ROOT, `scripts/${c}.mjs`)], { cwd: ROOT, stdio: "inherit" });
  if (r.status) bad++;
}
if (!bad) console.log(`check-blocks: ok (kit ${lock.appCommit.slice(0, 8)}, ${Object.keys(lock.files).length} files)`);
process.exit(bad ? 1 : 0);

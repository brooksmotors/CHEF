// Poka-yoke: shared Brooks pieces are not edited here and not out of date (scripts/check-blocks.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

test("shared building blocks: no own copy, not stale", () => {
  const r = spawnSync("node", ["scripts/check-blocks.mjs"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

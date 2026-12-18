// Hand-getypte kleuren mogen alleen dalen (Brooks 2026-12-18): scripts/check-colours.mjs, baseline brooks/colours-baseline.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

test("hand-getypte kleuren: niet meer dan de baseline", () => {
  const r = spawnSync("node", ["scripts/check-colours.mjs"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr || r.stdout);
});

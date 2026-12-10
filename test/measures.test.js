// Gedeelde maten (Brooks 2026-12-10, "overal gelijk trekken"): een hoek schrijf je als rol
// (var(--radius-card, 14px) ...) uit brooks/brooks-measures.css, niet als los getal.
// Ratchet: per bestand mag het aantal hand-getypte hoeken alleen dalen; daalt het, zet dan BASE lager.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const BASE = { "public/app.css": 16, "public/feedback.js": 6, "scripts/build-web.mjs": 1, "public/js": 0 };
const read = (f) => f === "public/js"
  ? fs.readdirSync(f, { recursive: true }).filter((n) => n.endsWith(".js")).map((n) => fs.readFileSync(`${f}/${n}`, "utf8")).join("\n")
  : fs.readFileSync(f, "utf8");
// Rond (99px / 999px / 50%) is "helemaal rond", geen maat; die tellen niet.
const count = (s) => (s.match(/border(?:-(?:top|bottom)-(?:left|right))?-radius\s*:[^;}"'`<]*/g) || [])
  .map((v) => v.replace(/var\([^)]*\)/g, ""))
  .reduce((n, v) => n + (v.match(/(?<![\w.-])\d+px\b/g) || []).filter((x) => !/^9{2,}px$/.test(x) && x !== "0px").length, 0);

for (const [f, max] of Object.entries(BASE)) {
  test(`gedeelde maten: ${f} heeft niet meer dan ${max} hand-getypte hoeken`, () => {
    assert.ok(count(read(f)) <= max, `${f}: ${count(read(f))} hand-getypte hoeken (max ${max}). Gebruik var(--radius-<rol>, Npx) uit brooks/brooks-measures.css.`);
  });
}

test("de Brooks-maten zitten in beide builds", () => {
  assert.match(fs.readFileSync("scripts/lib.mjs", "utf8"), /brooks\/brooks-measures\.css/);
  assert.match(fs.readFileSync("brooks/brooks-measures.css", "utf8"), /--radius-card:/);
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
process.env.DATA_DIR ||= fs.mkdtempSync(path.join(os.tmpdir(), "receptenboek-ai-"));
const { partialReply, focusRecipes } = await import("../lib/ai.js");

test("the chef's words can be shown while the answer is still being written", () => {
  const full = JSON.stringify({ reply: 'Top!\n1. Shake "hard" één keer \\ klaar', has_recipe: false });
  const expected = JSON.parse(full).reply;
  let prev = "";
  for (let i = 0; i <= full.length; i++) {
    const got = partialReply(full.slice(0, i));
    assert.ok(expected.startsWith(got), `prefix at ${i}: ${JSON.stringify(got)}`);
    assert.ok(got.length >= prev.length); prev = got;
  }
  assert.equal(prev, expected);
  assert.equal(partialReply('{"reply":"caf\\u00e9'), "café");
  assert.equal(partialReply('{"reply":"caf\\u00'), "caf");
  assert.equal(partialReply('{"has_recipe":true'), "");
});

test("the chef gets the full recipe of what you ask about", () => {
  const book = [{ id: 1, title: "Pisco sour" }, { id: 2, title: "Pad kra pao" }, { id: 3, title: "Tiramisu van oma" }];
  assert.deepEqual(focusRecipes(book, "Ik wil vanavond onze pisco sour maken", null).map((r) => r.id), [1]);
  assert.deepEqual(focusRecipes(book, "Kan dit ook zonder ei?", 3).map((r) => r.id), [3]);
  assert.deepEqual(focusRecipes(book, "Iets met pasta", null), []);
  assert.deepEqual(focusRecipes(book, "tiramisu of pisco?", 2).map((r) => r.id), [2, 1, 3]);
});

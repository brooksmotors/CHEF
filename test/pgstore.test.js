import { test } from "node:test";
import assert from "node:assert/strict";
import { openPgStore } from "../server/pgstore.js";

// Runs only when a Postgres is available: TEST_DATABASE_URL=postgres://... npm test
const url = process.env.TEST_DATABASE_URL;

test("postgres store: same behaviour as the file store", { skip: !url && "geen TEST_DATABASE_URL" }, async () => {
  const s = await openPgStore(url);
  const space = `t${Date.now()}`;
  assert.equal(await s.rev(space, "recipes"), 0);
  await s.set(space, "recipes", "a", { naam: "Pasta" });
  await s.set(space, "recipes", "b", { naam: "Soep" });
  assert.equal(await s.rev(space, "recipes"), 2);
  assert.deepEqual(await s.get(space, "recipes", "a"), { naam: "Pasta" });
  assert.equal((await s.list(space, "recipes")).docs.length, 2);
  await s.set(space, "recipes", "a", { naam: "Pasta 2" });
  assert.equal((await s.get(space, "recipes", "a")).naam, "Pasta 2");
  await s.del(space, "recipes", "b");
  assert.equal((await s.list(space, "recipes")).docs.length, 1);
  await assert.rejects(s.set(space, "recipes", "c", { x: "y".repeat(300_000) }), /te groot/);
  await assert.rejects(s.set("../x", "recipes", "c", {}), /Ongeldige/);
  await s.dropSpace(space);
  assert.equal((await s.list(space, "recipes")).docs.length, 0);
  await s.close();
});

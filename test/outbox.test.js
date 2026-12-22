// Without a line everything still works: it waits here, goes out once, and never undoes what the other person did meanwhile.
import test from "node:test";
import assert from "node:assert/strict";
import { outbox, mergeLines, mergeLate } from "../public/js/outbox.js";

function world() {
  const db = { shopping: {}, recipes: {} }, disk = new Map(), w = { db, up: true, loseAnswer: false, calls: 0 };
  const store = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, v), removeItem: (k) => disk.delete(k) };
  const call = async (b) => {
    if (!w.up) throw Object.assign(new Error("x"), { code: "offline" });
    w.calls++;
    if (b.op === "get") return { data: db[b.coll][b.id] ?? null };
    if (b.op === "set") { if (b.data.bad) throw Object.assign(new Error("no"), { status: 400 }); db[b.coll][b.id] = structuredClone(b.data); }
    if (b.op === "del") delete db[b.coll][b.id];
    if (w.loseAnswer) throw Object.assign(new Error("x"), { code: "offline" });
    return { ok: true };
  };
  w.open = (crossed) => { const o = outbox({ crossed, call, store, key: "k", online: () => true, refused: (c) => { w.refused = c; } }); o.over("shopping", Object.entries(db.shopping).map(([id, data]) => ({ id, data }))); o.over("recipes", Object.entries(db.recipes).map(([id, data]) => ({ id, data }))); return o; };
  w.list = () => Object.entries(db.shopping).map(([id, data]) => ({ id, data }));
  return w;
}

test("typed without a line, app closed: there on reopening, and sent exactly once", async () => {
  const w = world(); let o = w.open(); w.up = false;
  await o.set("shopping", "a", { name: "kiwi", amount: "4" }); await o.flush();
  await o.set("shopping", "a", { name: "kiwi", amount: "4", checked: true });
  o = w.open();
  assert.deepEqual(o.over("shopping", []), [{ id: "a", data: { name: "kiwi", amount: "4", checked: true } }]);
  w.up = true; await o.flush(); await o.flush();
  assert.deepEqual(w.db.shopping, { a: { name: "kiwi", amount: "4", checked: true } }); assert.equal(o.waiting(), 0);
});
test("the answer got lost: sent again changes nothing", async () => {
  const w = world(), o = w.open(); w.loseAnswer = true;
  await o.set("shopping", "a", { name: "ui", amount: "2" }); await o.flush(); assert.equal(o.waiting(), 1);
  w.loseAnswer = false; await o.flush();
  assert.deepEqual(w.db.shopping, { a: { name: "ui", amount: "2" } }); assert.equal(o.waiting(), 0);
});
test("the other person changed or removed it meanwhile: both changes stand, and gone stays gone", async () => {
  const w = world(); w.db.shopping = { a: { name: "ui", amount: "2", checked: false }, b: { name: "prei", checked: false } };
  const o = w.open(); w.up = false;
  await o.set("shopping", "a", { name: "ui", amount: "2", checked: true }); await o.set("shopping", "b", { name: "prei", checked: true }); await o.flush();
  w.db.shopping.a.amount = "3"; delete w.db.shopping.b; w.up = true; await o.flush();
  assert.deepEqual(w.db.shopping, { a: { name: "ui", amount: "2", checked: true } });
});
test("a recipe: two people each add to the log and change something else", () => {
  const base = { title: "Soep", servings: 2, log: [{ id: 1 }] };
  assert.deepEqual(mergeLate(base, { title: "Soep", servings: 4, log: [{ id: 2 }, { id: 1 }] }, { title: "Tomatensoep", servings: 2, log: [{ id: 3 }, { id: 1 }] }),
    { title: "Tomatensoep", servings: 4, log: [{ id: 2 }, { id: 3 }, { id: 1 }] });
});
test("the newest change of the same thing wins, also when the older one arrives later", () => {
  const base = { name: "peren", amount: "3", checked: false, at: 1 };
  assert.deepEqual(mergeLate(base, { ...base, amount: "1", checked: true, at: 5 }, { ...base, amount: "2", at: 9 }), { name: "peren", amount: "1", checked: true, at: 9 });
  assert.equal(mergeLate(base, { ...base, amount: "1", at: 9 }, { ...base, amount: "2", at: 5 }).amount, "1");
});
test("you both rewrote the steps: yours shows, theirs is the previous version", () => {
  const out = mergeLate({ title: "Soep", steps: ["a"], prev: null }, { title: "Soep", steps: ["a, kort", "b"], prev: { title: "Soep", steps: ["a"] } }, { title: "Soep", steps: ["c"], prev: null });
  assert.deepEqual(out.steps, ["c", "a, kort", "b"]); // both rewrote it: nothing is thrown away assert.deepEqual(out.prev.steps, ["c"]);
});
test("removed without a line is removed, and a refused row never holds up the rest", async () => {
  const w = world(); w.db.shopping = { a: { name: "ui" } }; const o = w.open(); w.up = false;
  await o.del("shopping", "a"); assert.deepEqual(o.over("shopping", w.list()), []);
  await o.set("shopping", "x", { bad: true }); await o.set("shopping", "c", { name: "melk" }); await o.flush();
  w.up = true; await o.flush();
  assert.deepEqual(w.db.shopping, { c: { name: "melk" } }); assert.equal(w.refused, "shopping"); assert.equal(o.waiting(), 0);
  await assert.rejects(() => o.set("recipes", "r", { bad: true })); assert.equal(o.waiting(), 0);
});
const row = { name: "kipfilet", amount: "600 g", recipe: "r", own: "", checked: false, at: 1 };
test("a tick keeps the amount you took, whoever asked for more meanwhile", () => {
  const ticked = { ...row, checked: true, at: 5 }, more = { ...row, amount: "1050 g", at: 9 };
  for (const [mine, now] of [[ticked, more], [more, ticked]]) { const out = mergeLate(row, mine, now); assert.equal(out.amount, "600 g"); assert.equal(out.checked, true); }
});
test("the newest number of people wins, and what either took off stays off", () => {
  const base = { title: "x", list: { servings: 2, skip: ["ui"], at: 1 } };
  const out = mergeLate(base, { title: "x", list: { servings: 3, skip: ["ui", "prei"], at: 5 } }, { title: "x", list: { servings: 5, skip: [], at: 9 } });
  assert.deepEqual(out.list, { servings: 5, skip: ["prei"], at: 9 });
});
test("also with a good line: a tick that just arrived is not overwritten, and the device hears that you crossed", async () => {
  const w = world(); w.db.shopping = { a: { ...row } }; let heard = 0; const o = w.open(() => heard++);
  w.db.shopping.a = { ...row, checked: true, at: 5 };
  await o.set("shopping", "a", { ...row, amount: "750 g", at: 6 }); await o.flush();
  assert.equal(w.db.shopping.a.checked, true); assert.equal(w.db.shopping.a.amount, "600 g"); assert.equal(heard, 1);
});
test("one takes it off, the other changes it: the last one is right, in both directions", () => {
  const off = (at) => ({ ...row, off: true, gone: true, at }), more = (at) => ({ ...row, amount: "700 g", at });
  for (const [mine, now, gone] of [[more(9), off(5), false], [more(5), off(9), true], [off(9), more(5), true], [off(5), more(9), false]]) {
    const out = mergeLate(row, mine, now); assert.equal(!!out.off, gone); assert.equal(!!out.gone, gone); if (!gone) assert.equal(out.amount, "700 g");
  }
});
test("your own row ticked by one, another amount by the other: basket keeps what you took, the rest is still wanted", async () => {
  const mine = { name: "appels", amount: "3", recipe: "", own: "", checked: false, at: 1 };
  for (const flip of [false, true]) {
    const w = world(); w.db.shopping = { a: { ...mine } }; let heard; const o = w.open((x) => (heard = x));
    const ticked = { ...mine, checked: true, at: 5 }, six = { ...mine, amount: "6", at: 9 };
    w.db.shopping.a = flip ? ticked : six; await o.set("shopping", "a", flip ? six : ticked); await o.flush();
    assert.equal(w.db.shopping.a.amount, "3"); assert.equal(w.db.shopping.a.checked, true); assert.deepEqual(heard, [{ id: "a", amount: "6" }]);
  }
});
test("ticked by mistake and unticked again without a line: your last touch stands", async () => {
  const w = world(); w.db.shopping = { a: { ...row } }; const o = w.open(); w.up = false;
  await o.set("shopping", "a", { ...row, checked: true, at: 8 }); await o.set("shopping", "a", { ...row, at: 9 }); await o.flush();
  w.db.shopping.a = { ...row, checked: true, at: 5 }; w.up = true; await o.flush();
  assert.equal(w.db.shopping.a.checked, false);
});
test("in the basket or not: the last tap is right, in both orders", async () => {
  const tapped = (checked, t) => ({ ...row, checked, tick: t, at: t });
  for (const [mine, now, checked] of [[tapped(true, 5), tapped(false, 9), false], [tapped(false, 9), tapped(true, 5), false], [tapped(true, 9), tapped(false, 5), true], [tapped(false, 5), tapped(true, 9), true]]) assert.equal(mergeLate(row, mine, now).checked, checked);
  // Another amount written later does not undo or make a tick.
  assert.equal(mergeLate(row, tapped(true, 5), { ...row, amount: "700 g", at: 9 }).checked, true);
  const w = world(); w.db.shopping = { a: { ...row, recipe: "" } }; let heard = []; const o = w.open((x) => (heard = x));
  w.db.shopping.a = { ...row, recipe: "", amount: "700 g", tick: 9, at: 9 }; await o.set("shopping", "a", { ...row, recipe: "", checked: true, tick: 5, at: 5 }); await o.flush();
  assert.equal(w.db.shopping.a.checked, false); assert.deepEqual(heard, []);
});
test("two people rewrite the same recipe: every line that only one of them touched stays", () => {
  const b = ["a", "b", "c", "d"];
  for (const [m, t, want] of [
    [["a2", "b", "c", "d"], ["a", "b2", "c", "d"], ["a2", "b2", "c", "d"]], [["a", "b", "c", "d", "x"], ["a", "b", "c", "d", "y"], ["a", "b", "c", "d", "y", "x"]],
    [["b", "c", "d"], ["a", "b", "c", "d2"], ["b", "c", "d2"]], [["a", "b3", "c", "d"], ["a", "b2", "c", "d"], ["a", "b3", "c", "d"]],
    [["x", "a", "b", "c", "d"], ["a", "c", "d"], ["x", "a", "c", "d"]], [["a", "n", "b2", "c", "d"], ["a", "b", "c2", "d"], ["a", "c2", "n", "b2", "d"]], [[], b, []],
  ]) assert.deepEqual(mergeLines(b, m, t), want, JSON.stringify([m, t]));
  const base = { title: "x", ingredients: [{ name: "ui", qty: 1 }, { name: "prei", qty: 1 }], steps: ["s"] }, two = (n, q) => base.ingredients.map((i) => (i.name === n ? { ...i, qty: q } : i));
  const out = mergeLate(base, { ...base, ingredients: two("ui", 2) }, { ...base, ingredients: two("prei", 3) });
  assert.deepEqual(out.ingredients.map((i) => i.qty), [2, 3]);
});
test("two rows made into one while the other ticked them both: both stay in the basket", () => {
  const mine = { ...row, recipe: "", at: 9, off: true, gone: true, into: "a" }, ticked = { ...row, recipe: "", checked: true, tick: 5, at: 5 }, base = { ...row, recipe: "" };
  for (const [x, y] of [[mine, ticked], [ticked, mine]]) { const out = mergeLate(base, x, y); assert.deepEqual([out.off, out.gone, out.checked, out.into], [false, false, true, "a"]); }
  assert.equal(mergeLate(base, { ...mine, into: "" }, ticked).off, true); // really taken off is off
});
test("thrown away and asked again under the same name: nothing of the old row comes back", async () => {
  for (const up of [true, false]) {
    const w = world(); w.db.shopping = { a: { ...row, checked: true, tick: 5, at: 5 } }; const o = w.open(); o.over("shopping", w.list()); w.up = up;
    const gone = o.del("shopping", "a"), put = o.set("shopping", "a", { ...row, tick: 0, at: 9 }); await gone; await put; await o.flush(); w.up = true; await o.flush();
    assert.equal(w.db.shopping.a.checked, false);
  }
});

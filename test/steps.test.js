// Cook mode shows the amounts a step needs: the match must find what is named and nothing else.
import test from "node:test";
import assert from "node:assert/strict";
import { ingredientsIn, amountText, toBuy, itemKey, guessAisle, spoonable } from "../public/js/ingredients.js";

globalThis.addEventListener ||= () => {}; // backend.js listens for "online"; Node has no window
const { mergeAmounts, stillToGet } = await import("../public/js/backend.js");

const list = ["rode paprika", "ui", "eieren", "tomatenblokjes", "komijn", "extra vierge olijfolie", "citroenen", "zout"].map((name) => ({ name }));
const names = (s) => ingredientsIn(s, list).map((i) => i.name);

test("a step names its own ingredients", () => {
  assert.deepEqual(names("Fruit de ui en paprika 5 minuten in olie."), ["rode paprika", "ui", "extra vierge olijfolie"]);
  assert.deepEqual(names("Voeg tomaten en komijn toe en laat 10 minuten pruttelen."), ["tomatenblokjes", "komijn"]);
  assert.deepEqual(names("Breek de eieren erin."), ["eieren"]);
  assert.deepEqual(names("Knijp er citroensap over."), ["citroenen"]);
});
test("kip is kipfilet, not the stock", () => {
  const l = [{ name: "kipfilet" }, { name: "kippenbouillon" }, { name: "champignons" }];
  assert.deepEqual(ingredientsIn("Voeg kip en champignons toe.", l).map((i) => i.name), ["kipfilet", "champignons"]);
  assert.deepEqual(ingredientsIn("Giet de kippenbouillon erbij.", l).map((i) => i.name), ["kippenbouillon"]);
});
test("nothing named means nothing shown, and short words do not match inside others", () => {
  assert.deepEqual(names("Laat rusten en geniet buiten van een rode avond."), []);
});

test("an amount is written one way: fractions, and the unit follows the number", () => {
  assert.equal(amountText(0.5), "½");
  assert.equal(amountText(1, "stengels"), "1 stengel");
  assert.equal(amountText(2, "teen"), "2 tenen");
  assert.equal(amountText(400, "g"), "400 g");
  assert.deepEqual(["1½", "½", "4", "1½ el", "", "1½ + 100 g", "37,5 g"].map(toBuy), ["2", "1", "4", "1½ el", "", "1½ + 100 g", "38 g"]);
  assert.equal(mergeAmounts("½", "½"), "1");
  assert.equal(mergeAmounts("1 stengel", "2 stengels"), "3 stengels");
  assert.equal(mergeAmounts("1½ el", "0,5 el"), "2 el");
  assert.equal(mergeAmounts("1 el", "100 g"), "1 el + 100 g");
});

test("what is in the basket stays, more people only ask for the rest", () => {
  assert.equal(stillToGet("450 g", "300 g"), "150 g");
  assert.equal(stillToGet("300 g", "450 g"), "");
  assert.equal(stillToGet("3 tenen", "1 teen"), "2 tenen");
  assert.equal(stillToGet("1", "½"), "");
  assert.equal(stillToGet("2½", "1"), "2");
  assert.equal(stillToGet("", ""), "");
});

test("one thing is one row, in the right aisle, in amounts you can weigh", () => {
  for (const [a, b] of [["limoen", "Limoenen"], ["ui", "uien"], ["tomaat", "tomaten"], ["ei", "eieren"], ["rode paprika", "rode paprika's"], ["citroen", "citroenen"], ["wortel", "wortels"], ["aardappel", "aardappelen"]]) assert.equal(itemKey(a), itemKey(b), a);
  for (const [a, b] of [["ui", "prei"], ["melk", "kokosmelk"], ["rode ui", "ui"], ["bes", "bessensap"]]) assert.notEqual(itemKey(a), itemKey(b));
  assert.deepEqual(["tomatenblokjes", "kokosmelk", "kippenbouillon", "tomaten", "melk"].map(guessAisle), ["Houdbaar", "Houdbaar", "Houdbaar", "Groente & fruit", "Zuivel & eieren"]);
  assert.equal(amountText(333.333, "g"), "333 g");
});

test("another number of people gives amounts you can measure", () => {
  assert.equal(amountText(spoonable(7 / 6)), "1¼");
  assert.equal(amountText(spoonable(0.1, "tl"), "tl"), "¼ tl");
  assert.equal(amountText(spoonable(2.96)), "3");
  assert.equal(spoonable(1.17, "kg"), 1.17);
});

test("while cooking: a question stays a question, a remark becomes a proposal that lists exactly what changes", async () => {
  const { readCookAnswer, recipeChanges, sameVersion, cleanRecipe } = await import("../public/js/backend.js");
  const r = cleanRecipe({ title: "Soep", servings: 2, minutes: 20, story: "Van oma", ingredients: [{ qty: 10, unit: "g", name: "zout" }, { qty: 1, unit: "", name: "ui" }], steps: ["Snijd de ui.", "Kook 20 minuten."] });
  assert.equal(readCookAnswer("Ja, dat kan.", r).proposal, null);
  const same = readCookAnswer("Goed.\n###DATA###\n" + JSON.stringify(r), r);
  assert.equal(same.proposal, null, "nothing changed is no proposal");
  const p = readCookAnswer("Minder zout.\n###DATA###\n" + JSON.stringify({ ...r, story: "x", ingredients: [{ qty: 5, unit: "g", name: "zout" }, r.ingredients[1]], steps: ["Snijd de ui.", "Bak de ui glazig.", "Kook 20 minuten."] }), r).proposal;
  assert.deepEqual(p.changes.map((c) => [c.what, c.to]), [["zout", "5 g"], ["Erbij, als stap 2", "Bak de ui glazig."]]);
  assert.equal(p.recipe.story, "Van oma");
  assert.ok(sameVersion(r, p.base)); assert.ok(!sameVersion(r, p.recipe));
  assert.deepEqual(recipeChanges(r, { ...r, steps: ["Snijd de ui."] }).map((c) => [c.what, c.to]), [["Stap 2", ""]]);
  assert.deepEqual(recipeChanges({ ...r, steps: ["a", "b", "c"] }, { ...r, steps: ["c", "a", "b"] }).map((c) => [c.what, c.to]), [["Stap 3 wordt stap 1", "c"]], "one step moved names that step");
  assert.equal(readCookAnswer("Half.\n###DATA###\n{\"title\":\"Soep\"}", r).proposal, null, "half an answer never empties a recipe");
});

test("a time in a step is one timer, however it is written", async () => {
  const { findTimers } = await import("../public/js/ingredients.js");
  const t = (x) => findTimers(x).map((f) => [f.label, f.seconds]);
  assert.deepEqual(t("Laat 2 uur en 30 minuten sudderen."), [["2 uur en 30 minuten", 9000]]);
  assert.deepEqual(t("Fruit tien minuten, sudder een uur en vijftien minuten en wacht een half uur."), [["tien minuten", 600], ["een uur en vijftien minuten", 4500], ["half uur", 1800]]);
  assert.deepEqual(t("Bak een half uur en laat dan 10 minuten rusten."), [["half uur", 1800], ["10 minuten", 600]]);
  assert.deepEqual(t("Bak 1 uur, laat 10 minuten rusten."), [["1 uur", 3600], ["10 minuten", 600]]);
  assert.deepEqual(t("Gaar drie kwartier; roer na een kwartier."), [["drie kwartier", 2700], ["kwartier", 900]]);
});

test("a small word is not an ingredient: a lid that goes on is no pears on juice", async () => {
  const { ingredientsIn } = await import("../public/js/ingredients.js");
  const ing = ["rijst", "peren op sap", "boter"].map((name) => ({ name }));
  assert.deepEqual(ingredientsIn("Kook 300 g rijst met water, deksel erop, op laag vuur.", ing).map((i) => i.name), ["rijst"]);
  assert.deepEqual(ingredientsIn("Leg de peren in de schaal.", ing).map((i) => i.name), ["peren op sap"]);
});
test("a line you did not touch stays what it was, and the unit stays the unit", async () => {
  const { lineToIng, ingToLine } = await import("../public/js/ingredients.js");
  const old = [{ qty: 2, unit: "stengels", name: "citroengras", note: "", aisle: "Groente & fruit" }, { qty: 3, unit: "rolletjes", name: "drop", note: "", aisle: "Overig" }];
  assert.equal(lineToIng("2 stengels citroengras", old), old[0]);
  assert.deepEqual([lineToIng("3 stengels citroengras").unit, lineToIng("5 rolletjes drop", old).unit, lineToIng("4 bollen").name, lineToIng("4 bollen").qty, lineToIng("1 krop sla").unit], ["stengels", "rolletjes", "bollen", 4, "krop"]);
  assert.equal(ingToLine(lineToIng("200 g bloem, gezeefd")), "200 g bloem, gezeefd");
});
test("what is still to get, also when the recipe counts in another measure", async () => {
  const { stillToGet } = await import("../public/js/backend.js");
  assert.deepEqual([["0,75 kg", "250 g"], ["1 l", "500 ml"], ["400 g", "0,4 kg"], ["600 g", "500 g"], ["2 blik", "400 g"], ["zout", ""], ["3", "3"]].map(([a, b]) => stillToGet(a, b)), ["500 g", "500 ml", "", "100 g", "2 blik", "", ""]);
});

test("what somebody else put in the shared book cannot become code in the page", async () => {
  const { toRecipe, pictureOf } = await import("../public/js/backend.js");
  const evil = '"><img src=x onerror=alert(1)>';
  const r = toRecipe("r1", { title: "Soep", id: evil, thumb: `x${evil}`, created_at: { a: 1 }, log: [{ id: evil, rating: evil, note: "lekker", photo: evil }, null, { id: "ab1", rating: 4 }] });
  assert.equal(r.id, "r1"); assert.equal(r.thumb_url, null); assert.equal(r.photo_url, null);
  assert.ok(!/[<>"]/.test(r.log[0].id)); assert.equal(r.log[0].rating, null); assert.equal(r.log[0].photo, true); assert.equal(r.rating, 4); assert.equal(r.log.length, 2);
  assert.equal(pictureOf("data:image/jpeg;base64,AAAA"), "data:image/jpeg;base64,AAAA"); assert.equal(pictureOf("data:image/svg+xml;base64,AAAA"), null);
});

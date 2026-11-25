import test from "node:test";
import assert from "node:assert/strict";
import { lineToIng, ingToLine, fmtNum, findTimers, guessAisle, fmtClock } from "../public/js/ingredients.js";
import { findJsonLdRecipe, jsonLdToRecipe, assertPublicUrl, plain, ImportError } from "../lib/import.js";

test("ingredient lines are read into amount, unit, name and note", () => {
  assert.deepEqual(lineToIng("200 g bloem, gezeefd"), { qty: 200, unit: "g", name: "bloem", note: "gezeefd", aisle: "Houdbaar" });
  assert.deepEqual(lineToIng("1½ el olijfolie"), { qty: 1.5, unit: "el", name: "olijfolie", note: "", aisle: "Houdbaar" });
  assert.equal(lineToIng("1 1/2 tl zout").qty, 1.5);
  assert.equal(lineToIng("2 eieren").unit, "");
  assert.equal(lineToIng("2 eieren").name, "eieren");
  assert.equal(lineToIng("0,5 l melk").qty, 0.5);
  assert.deepEqual(lineToIng("snufje zout"), { qty: null, unit: "snufje", name: "zout", note: "", aisle: "Kruiden & specerijen" });
  assert.equal(lineToIng("- 3 tenen knoflook").name, "knoflook");
  assert.equal(lineToIng("gember").name, "gember"); // "g" must not be read as grams
  assert.equal(lineToIng("   "), null);
});

test("an ingredient keeps its aisle when the line is edited", () => {
  const old = [{ name: "pisco", aisle: "Dranken" }];
  assert.equal(lineToIng("8 cl pisco", old).aisle, "Dranken");
});

test("ingredients turn back into the same line", () => {
  for (const line of ["200 g bloem, gezeefd", "6 cl pisco", "½ limoen", "chilivlokken, naar smaak"]) assert.equal(ingToLine(lineToIng(line)), line);
});

test("amounts are shown the Dutch way", () => {
  assert.equal(fmtNum(0.5), "½"); assert.equal(fmtNum(1.5), "1½"); assert.equal(fmtNum(2), "2");
  assert.equal(fmtNum(0.333), "⅓"); assert.equal(fmtNum(2.4), "2,4"); assert.equal(fmtNum(12.5), "12,5");
});

test("aisles are guessed from the name", () => {
  assert.equal(guessAisle("rode ui"), "Groente & fruit");
  assert.equal(guessAisle("kipfilet"), "Vlees & vis");
  assert.equal(guessAisle("ei"), "Zuivel & eieren");
  assert.equal(guessAisle("paprikapoeder"), "Kruiden & specerijen");
  assert.equal(guessAisle("pisco"), "Dranken");
  assert.equal(guessAisle("zeep"), "Overig");
});

test("times in a step become timers", () => {
  assert.deepEqual(findTimers("Kook de rijst in 12 minuten gaar.").map((t) => t.seconds), [720]);
  assert.deepEqual(findTimers("Shake 15 seconden, daarna 1,5 uur koelen.").map((t) => t.seconds), [15, 5400]);
  assert.deepEqual(findTimers("Bak 8-10 min tot goudbruin").map((t) => t.seconds), [480]);
  assert.deepEqual(findTimers("Verwarm de oven op 180 graden en gebruik 2 uien."), []);
  assert.equal(fmtClock(725), "12:05"); assert.equal(fmtClock(3725), "1:02:05");
});

const PAGE = `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebSite"},{"@type":["Recipe"],"name":"Spaghetti aglio e olio",
  "recipeYield":"4 personen","totalTime":"PT1H5M","recipeCuisine":"Italiaans","recipeCategory":"Hoofdgerecht","keywords":"pasta, snel",
  "image":{"@type":"ImageObject","url":"/img/pasta.jpg"},
  "recipeIngredient":["400 g spaghetti","6 tenen knoflook, in plakjes","1 dl olijfolie"],
  "recipeInstructions":[{"@type":"HowToSection","itemListElement":[{"@type":"HowToStep","text":"Kook de pasta 9 minuten."},{"@type":"HowToStep","text":"Bak de knoflook &amp; peper zacht."}]}]}]}</script></head></html>`;

test("a recipe is read from the JSON-LD of a web page", () => {
  const r = jsonLdToRecipe(findJsonLdRecipe(PAGE), "https://voorbeeld.nl/pasta");
  assert.equal(r.title, "Spaghetti aglio e olio");
  assert.equal(r.servings, 4); assert.equal(r.minutes, 65); assert.equal(r.origin, "Italiaans");
  assert.equal(r.ingredients.length, 3);
  assert.deepEqual(r.ingredients[1], { qty: 6, unit: "tenen", name: "knoflook", note: "in plakjes", aisle: "Groente & fruit" });
  assert.deepEqual(r.steps, ["Kook de pasta 9 minuten.", "Bak de knoflook & peper zacht."]);
  assert.deepEqual(r.tags, ["pasta", "snel"]);
  assert.equal(r.image, "/img/pasta.jpg");
  assert.equal(findJsonLdRecipe("<html><script type='application/ld+json'>{broken</script></html>"), null);
});

test("html is turned into plain text", () => {
  assert.equal(plain("<p>Caf&eacute; &amp; bar</p><p>2&nbsp;dl</p>"), "Café & bar\n2 dl");
});

test("links into the private network are refused", async () => {
  for (const url of ["http://127.0.0.1/x", "http://localhost/x", "http://10.0.0.5/", "http://169.254.169.254/latest/meta-data", "http://[::1]/", "ftp://example.com/", "file:///etc/passwd", "http://user:pw@example.com/", "geen link"]) {
    await assert.rejects(assertPublicUrl(url), ImportError, url);
  }
});

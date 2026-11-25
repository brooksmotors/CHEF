// End-to-end over HTTP against the real app, with a throwaway database and the mock chef.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "receptenboek-test-"));
Object.assign(process.env, { DATA_DIR: dir, AI_MOCK: "1", IMPORT_ALLOW_PRIVATE: "1", ACCOUNTS: "Renk|renk@test.nl|geheim;Imme|imme@test.nl|ookgeheim" });
delete process.env.ANTHROPIC_API_KEY;

let server, base, site, siteUrl, cookie = "";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function call(method, url, body, headers = {}) {
  const init = { method, headers: { cookie, ...headers } };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers["content-type"] = "application/json"; }
  const res = await fetch(base + url, init);
  const set = res.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

before(async () => {
  const { app } = await import("../server.js");
  server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`;
  // A tiny recipe website to import from.
  site = http.createServer((req, res) => {
    if (req.url === "/foto.png") return res.writeHead(200, { "content-type": "image/png" }).end(PNG);
    if (req.url === "/leeg") return res.writeHead(200, { "content-type": "text/html" }).end("<html><body><p>Hallo</p></body></html>");
    res.writeHead(200, { "content-type": "text/html" }).end(`<html><head><meta property="og:image" content="/foto.png">
      <script type="application/ld+json">${JSON.stringify({ "@type": "Recipe", name: "Tomatensoep", recipeYield: "4", totalTime: "PT40M", recipeIngredient: ["1 kg tomaten", "1 ui", "5 dl bouillon"], recipeInstructions: [{ "@type": "HowToStep", text: "Fruit de ui." }, { "@type": "HowToStep", text: "Kook 20 minuten en pureer." }] })}</script></head></html>`);
  }).listen(0);
  siteUrl = `http://127.0.0.1:${site.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); site.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test("nothing is reachable without logging in", async () => {
  for (const url of ["/api/recipes", "/api/shopping", "/api/chat", "/api/events", "/photos/x.webp"]) assert.equal((await call("GET", url)).status, 401, url);
  assert.equal((await call("POST", "/api/login", { email: "renk@test.nl", password: "fout" })).status, 401);
  assert.equal((await call("GET", "/health")).status, 200);
});

test("log in", async () => {
  const res = await call("POST", "/api/login", { email: "Renk@Test.nl", password: "geheim" });
  assert.equal(res.status, 200);
  const me = (await call("GET", "/api/me")).data;
  assert.equal(me.name, "Renk"); assert.equal(me.ai, true); assert.deepEqual(me.others, ["Imme"]);
});

let id;
test("create, read, update a recipe; junk is cleaned away", async () => {
  const made = await call("POST", "/api/recipes", { title: "  Pisco sour ", kind: "drinken", servings: 2, hack: "<script>", source_url: "javascript:alert(1)",
    ingredients: [{ qty: 6, unit: "cl", name: "pisco", aisle: "Dranken" }, { qty: -1, name: "limoen", aisle: "bestaat niet" }, { name: "" }], steps: ["Shake.", ""], tags: ["Cocktail", "cocktail"] });
  assert.equal(made.status, 201); id = made.data.id;
  assert.equal(made.data.title, "Pisco sour"); assert.equal(made.data.created_by, "Renk"); assert.equal(made.data.source_url, "");
  assert.equal(made.data.ingredients.length, 2); assert.equal(made.data.ingredients[1].aisle, "Overig"); assert.equal(made.data.ingredients[1].qty, null);
  assert.deepEqual(made.data.steps, ["Shake."]); assert.deepEqual(made.data.tags, ["cocktail"]); assert.equal("hack" in made.data, false);
  const put = await call("PUT", `/api/recipes/${id}`, { ...made.data, origin: "Peru" });
  assert.equal(put.data.origin, "Peru");
  assert.equal((await call("GET", "/api/recipes")).data.length, 1);
  assert.equal((await call("GET", "/api/recipes/999")).status, 404);
});

test("a photo is resized and can be removed again", async () => {
  const fd = new FormData(); fd.append("photo", new Blob([PNG], { type: "image/png" }), "x.png");
  const up = await call("POST", `/api/recipes/${id}/photo`, fd);
  assert.match(up.data.photo_url, /^\/photos\/[0-9a-f]{24}\.webp$/);
  const img = await fetch(base + up.data.thumb_url, { headers: { cookie } });
  assert.equal(img.status, 200); assert.equal(img.headers.get("content-type"), "image/webp");
  const bad = new FormData(); bad.append("photo", new Blob(["geen foto"], { type: "image/png" }), "x.png");
  assert.equal((await call("POST", `/api/recipes/${id}/photo`, bad)).status, 400);
  const gone = await call("DELETE", `/api/recipes/${id}/photo`);
  assert.equal(gone.data.photo_url, null);
  assert.equal((await fetch(base + up.data.photo_url, { headers: { cookie } })).status, 404);
});

test("the cooking log counts, rates and can be undone", async () => {
  await call("POST", `/api/recipes/${id}/cooked`, { rating: 5, note: "Top" });
  const r = (await call("POST", `/api/recipes/${id}/cooked`, { rating: 4 })).data;
  assert.equal(r.cooked_count, 2); assert.equal(r.rating, 4.5); assert.equal(r.log.length, 2); assert.equal(r.log.at(-1).note, "Top");
  const after = (await call("DELETE", `/api/cooked/${r.log[0].id}`)).data;
  assert.equal(after.cooked_count, 1);
});

test("shopping: scales to servings, skips what you have, adds up doubles", async () => {
  const first = await call("POST", `/api/recipes/${id}/to-shopping`, { servings: 4, skip: [1] });
  assert.equal(first.data.count, 1);
  assert.deepEqual(first.data.list.map((s) => [s.name, s.amount]), [["pisco", "12 cl"]]);
  await call("POST", `/api/recipes/${id}/to-shopping`, { servings: 2 });
  let list = (await call("GET", "/api/shopping")).data;
  assert.deepEqual(list.map((s) => [s.name, s.amount, s.source]), [["pisco", "18 cl", "Pisco sour"], ["limoen", "", "Pisco sour"]]);
  await call("POST", "/api/shopping", { items: [{ name: "Limoen", amount: "2 stuks", aisle: "Groente & fruit" }] });
  list = (await call("GET", "/api/shopping")).data;
  assert.equal(list.find((s) => s.name === "limoen").amount, "2 stuks");
  const pisco = list.find((s) => s.name === "pisco");
  await call("PATCH", `/api/shopping/${pisco.id}`, { checked: true, amount: "1 fles", aisle: "Overig" });
  list = (await call("GET", "/api/shopping")).data;
  assert.deepEqual([list.at(-1).name, list.at(-1).checked, list.at(-1).amount, list.at(-1).aisle], ["pisco", true, "1 fles", "Overig"]);
  assert.equal((await call("DELETE", "/api/shopping")).data.length, 1); // only what was ticked off
  assert.equal((await call("DELETE", "/api/shopping?all=1")).data.length, 0);
});

test("a recipe is imported from a link, photo included", async () => {
  const res = await call("POST", "/api/import", { url: siteUrl + "/soep" });
  assert.equal(res.status, 201);
  assert.equal(res.data.title, "Tomatensoep"); assert.equal(res.data.servings, 4); assert.equal(res.data.minutes, 40);
  assert.equal(res.data.ingredients[0].qty, 1); assert.equal(res.data.ingredients[0].unit, "kg");
  assert.equal(res.data.source_url, siteUrl + "/soep"); assert.ok(res.data.photo_url);
  assert.equal((await call("POST", "/api/import", { url: siteUrl + "/leeg" })).status, 422);
  assert.equal((await call("POST", "/api/import", { url: "geen link" })).status, 400);
});

test("the chef streams its answer and remembers the conversation", async () => {
  const res = await call("POST", "/api/chat", { message: "Ik wil pisco sour maken", recipe_id: id });
  assert.equal(res.status, 200);
  const events = res.data.trim().split("\n").map((l) => JSON.parse(l));
  assert.ok(events.filter((e) => e.t === "text").length > 2, "text arrives in pieces");
  const done = events.at(-1);
  assert.equal(done.t, "done"); assert.equal(done.message.data.recipe.title, "Pisco sour"); assert.ok(done.message.data.shopping.length);
  assert.ok(events.at(-2).text.length <= done.message.content.length);
  const chat = (await call("GET", "/api/chat")).data;
  assert.deepEqual(chat.map((m) => m.role), ["user", "assistant"]);
  assert.equal((await call("POST", "/api/chat", { message: "  " })).status, 400);
  await call("DELETE", "/api/chat");
  assert.equal((await call("GET", "/api/chat")).data.length, 0);
});

test("notes for the chef are shared", async () => {
  await call("PUT", "/api/settings/notes", { notes: " Geen koriander. " });
  assert.equal((await call("GET", "/api/me")).data.notes, "Geen koriander.");
});

test("the other phone hears about changes", async () => {
  const ctrl = new AbortController();
  const res = await fetch(base + "/api/events", { headers: { cookie }, signal: ctrl.signal });
  assert.match(res.headers.get("content-type"), /text\/event-stream/);
  const reader = res.body.getReader(), dec = new TextDecoder();
  await reader.read(); // "retry" line
  await call("POST", "/api/shopping", { items: [{ name: "melk" }] }, { "X-Client-Id": "telefoon-1" });
  let text = "";
  while (!text.includes("data:")) text += dec.decode((await reader.read()).value);
  assert.deepEqual(JSON.parse(text.match(/data: (.*)/)[1]), { topic: "shopping", cid: "telefoon-1" });
  ctrl.abort();
});

test("deleting a recipe removes its log; logging out locks the door", async () => {
  assert.equal((await call("DELETE", `/api/recipes/${id}`)).status, 200);
  assert.equal((await call("GET", `/api/recipes/${id}`)).status, 404);
  await call("POST", "/api/logout");
  cookie = "";
  assert.equal((await call("GET", "/api/recipes")).status, 401);
});

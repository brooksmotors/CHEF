import { test } from "node:test";
import assert from "node:assert/strict";
import { isPrivateIp, findJsonLdRecipe, htmlToText, readPage } from "../server/page.js";

test("private and local addresses are refused", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.0.5", "172.16.0.1", "169.254.169.254", "0.0.0.0", "::1", "fd00::1", "::ffff:127.0.0.1"]) assert.equal(isPrivateIp(ip), true, ip);
  for (const ip of ["8.8.8.8", "93.184.216.34", "2606:4700::1111"]) assert.equal(isPrivateIp(ip), false, ip);
});

test("recipe data embedded in a page is found, also inside @graph", () => {
  const html = `<script type="application/ld+json">{"@graph":[{"@type":"WebSite"},{"@type":["Recipe"],"name":"Pasta","recipeYield":"4"}]}</script>`;
  assert.equal(findJsonLdRecipe(html).name, "Pasta");
  assert.equal(findJsonLdRecipe("<p>geen</p>"), null);
});

test("page text drops scripts and menus", () => {
  const t = htmlToText("<nav>menu</nav><script>x()</script><h1>Soep</h1><p>Neem 2 uien &amp; water</p>");
  assert.match(t, /Soep/); assert.match(t, /2 uien & water/); assert.doesNotMatch(t, /menu|x\(\)/);
});

test("readPage: follows a redirect, checks every hop, reads the recipe", async () => {
  const seen = [];
  const check = async (u) => { seen.push(u.href); };
  const body = `<title>Lekkere pasta</title><script type="application/ld+json">{"@type":"Recipe","name":"Pasta","recipeIngredient":["200 g pasta","2 tomaten"]}</script><p>${"Kook de pasta en maak de saus. ".repeat(10)}</p>`;
  const fetchImpl = async (u) => u.href.endsWith("/a")
    ? new Response(null, { status: 301, headers: { location: "/b" } })
    : new Response(body, { status: 200, headers: { "content-type": "text/html" } });
  const r = await readPage("https://example.com/a", { fetchImpl, check });
  assert.equal(r.url, "https://example.com/b"); assert.equal(r.structured, true); assert.equal(r.title, "Lekkere pasta");
  assert.match(r.text, /recipeIngredient/); assert.equal(seen.length, 2);
});

test("readPage: bad links and refused hosts give a clear Dutch error", async () => {
  await assert.rejects(readPage("niet een link"), /geen geldige link/);
  await assert.rejects(readPage("ftp://example.com/x"), /http of https/);
  await assert.rejects(readPage("http://127.0.0.1/"), /niet openen/);
  await assert.rejects(readPage("http://localhost:3000/"), /niet openen/);
  const empty = async () => new Response("<p>kort</p>", { status: 200, headers: { "content-type": "text/html" } });
  await assert.rejects(readPage("https://example.com/", { fetchImpl: empty, check: async () => {} }), /geen recept/);
});

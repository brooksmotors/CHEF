#!/usr/bin/env node
// @ts-nocheck
// Poka-yoke walk (Brooks 2026-12-20): a screen has few controls, one obvious next action, no second way to the same
// place, no tap that does nothing, tiles that lead where they say and always show a picture. Walks LIVE pages read-only
// (every non-GET request is aborted) and counts findings per page + kind. Baseline only goes DOWN (a ratchet).
// Kinds: too-many (more than `max` controls in main), many-primary (more than one primary), no-action (nothing to tap),
//   duplicate (two controls, one destination, outside nav), dead-tap (a button whose tap changes nothing),
//   fill-only (a button whose tap only fills a text field: a promise with no result, Brooks 20 Dec),
//   tile-no-picture (a tile with only an icon/text), tile-mismatch (tile words absent from the page it opens).
// Own exception on purpose: put data-poka="ok: <reason>" on the element.
// `list`: paths of lists/catalogues (settings, shop, library) may hold many rows and tiles (Brooks 20 Dec): only loose action buttons are capped.
// Config .brooks-blocks.json "pokaYoke": { base, paths:[...], max:14, primary:".btn-primary,[data-primary]",
//   tile:"[data-tile],.tile,.nav-tile", nav:"nav,[role=navigation],header,footer,[data-bottom-chrome]", baseline, devices:["phone","mac"] }
// Usage: node scripts/poka-yoke-walk.mjs [--write] [--report] [--self-test]   (COOKIE=... for a signed-in walk)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const DEFAULTS = {
  max: 14,
  primary: ".btn-primary,[data-primary],.btn--primary",
  tile: "[data-tile],.tile,.nav-tile",
  nav: "nav,[role=navigation],header,footer,[data-bottom-chrome],[data-edge-back]",
  destructive: /delete|verwijder|remove|sign out|uitloggen|annuleer|cancel|pay|betaal|send|verstuur|archive|archiveer/i,
};
const CTRL = "a[href],button,[role=button],input:not([type=hidden]),select,textarea,summary";

export async function loadPlaywright() {
  try { return await import("playwright"); } catch {}
  let root = ""; try { root = execSync("npm root -g", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch {}
  for (const d of [root, "/opt/node-tools/node_modules"].filter(Boolean)) { try { return createRequire(path.join(d, "x.js"))("playwright"); } catch {} }
  throw new Error("Playwright not found. Run: npm i -g playwright");
}

// Pure DOM read, runs inside the page. Returns what the checks need.
const readPage = (o) => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  const ok = (e) => /^ok:/.test(e.closest("[data-poka]")?.getAttribute("data-poka") ?? "");
  const label = (e) => (e.getAttribute("aria-label") || e.textContent || e.value || e.title || "").replace(/\s+/g, " ").trim().slice(0, 60);
  const main = document.querySelector("main") || document.body;
  const inNav = (e) => !!e.closest(o.nav) || !!e.closest("li,tr,[role=listitem],[role=row],[data-list-row]");
  const all = [...main.querySelectorAll(o.ctrl)].filter((e) => vis(e) && !e.disabled && !inNav(e) && !ok(e));
  // Is there anything to tap? A page of rows, or a list built as a <nav>, counts; the bars around the page do not.
  const bars = o.nav.split(",").filter((x) => !/^(nav|\[role=navigation\])$/.test(x.trim())).join(",");
  const rows = [...main.querySelectorAll(o.ctrl)].some((e) => vis(e) && !e.disabled && !(bars && e.closest(bars)));
  const secs = new Map(); const sec = (e) => { const c = e.closest("section,[aria-label],[role=region],[role=list],ul,ol,table,form") ?? main; if (!secs.has(c)) secs.set(c, secs.size); return secs.get(c); };
  const links = all.filter((e) => e.tagName === "A").map((e) => ({ sec: sec(e), href: new URL(e.href, location.href).pathname + new URL(e.href, location.href).search, label: label(e) }));
  // A button inside a repeated row (one trash can per person) is the row's own, not a second way to one place.
  const inRepeat = (e) => { let n = e.parentElement; for (let k = 0; n && k < 6; k++, n = n.parentElement) { const same = n.parentElement ? [...n.parentElement.children].filter((c) => c.tagName === n.tagName && c.className === n.className).length : 1; if (same > 1) return true; } return false; };
  const buttons = all.filter((e) => e.matches("button,[role=button],summary") && !e.closest("a")).map((e, i) => ({ i, rep: inRepeat(e), label: label(e), submit: e.type === "submit" && !!e.form, on: e.matches("[aria-pressed=true],[aria-selected=true],[aria-current],[aria-checked=true]"), sel: null }));
  all.filter((e) => e.matches("button,[role=button],summary") && !e.closest("a")).forEach((e, i) => e.setAttribute("data-poka-i", String(i)));
  const tiles = [...document.querySelectorAll(o.tile)].filter((e) => vis(e) && !ok(e)).map((e) => {
    const a = e.matches("a[href]") ? e : e.querySelector("a[href]");
    const pic = !!e.querySelector("img,video,canvas,picture") || /url\(/.test(getComputedStyle(e).backgroundImage) || [...e.querySelectorAll("*")].some((c) => /url\(/.test(getComputedStyle(c).backgroundImage));
    return { label: label(e), href: a ? new URL(a.href, location.href).pathname : null, pic };
  });
  return { n: all.length, rows, primary: all.filter((e) => e.matches(o.primary)).length, links, buttons, tiles };
};

const words = (s) => new Set((s.toLowerCase().match(/[a-zà-ÿ]{4,}/g) ?? []));

// One page, read-only. `page` already carries a context whose writes are aborted (see openContext).
export async function walkPage(page, url, path_, o = {}) {
  o = { ...DEFAULTS, ...o };
  const found = [];
  const add = (kind, what) => found.push({ path: path_, kind, what });
  await page.goto(url, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(o.settle ?? 1500);
  const d = await page.evaluate(readPage, { ...o, ctrl: CTRL, primary: o.primary, tile: o.tile, nav: o.nav });
  if (d.n > o.max && !(o.list ?? []).includes(path_)) add("too-many", `${d.n} controls, max ${o.max}`);
  if (d.primary > 1) add("many-primary", `${d.primary} primary buttons`);
  if (!d.rows) add("no-action", "nothing to tap");
  const seen = new Map();
  // Two ways to one place count inside ONE section; a car shown in a strip and again in another list is a different job.
  for (const l of d.links) { const h = l.href.replace(/\/$/, "") || "/"; if (h === "/" || h.startsWith("#")) continue; const k = `${l.sec}|${h}`; (seen.get(k) ?? seen.set(k, []).get(k)).push(l.label); }
  for (const [k, ls] of seen) if (ls.length > 1) add("duplicate", `${k.split("|").slice(1).join("|")} ← ${ls.map((x) => `"${x}"`).join(" + ")}`);
  const btnSeen = new Map();
  for (const b of d.buttons) if (b.label && !b.rep) btnSeen.set(b.label, (btnSeen.get(b.label) ?? 0) + 1);
  for (const [k, n] of btnSeen) if (n > 1) add("duplicate", `${n} buttons "${k}"`);
  for (const t of d.tiles) if (!t.pic) add("tile-no-picture", `"${t.label}" shows no picture (real preview or placeholder image)`);
  // Tile leads where it says: the words of the tile must show up in the page it opens.
  for (const t of d.tiles.filter((t) => t.href).slice(0, o.tileLimit ?? 8)) {
    try {
      const res = await page.context().request.get(new URL(t.href, url).href, { timeout: 15000 });
      const html = await res.text();
      const head = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? "";
      const a = words(t.label), b = words(head.replace(/<[^>]+>/g, " "));
      if (a.size && b.size && ![...a].some((w) => b.has(w))) add("tile-mismatch", `"${t.label}" opens ${t.href} titled "${head.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 50)}"`);
    } catch {}
  }
  // Dead taps: click each safe button; something must change (url, dialog, DOM, aria, or a write was tried).
  let tried = 0;
  for (const b of d.buttons) {
    if (tried >= (o.tapLimit ?? 10)) break;
    if (b.submit || b.on || !b.label || o.destructive.test(b.label)) continue;
    tried++;
    const loc = page.locator(`[data-poka-i="${b.i}"]`).first();
    const before = await page.evaluate(() => ({ u: location.href, h: document.body.innerHTML.length, dl: document.querySelectorAll("[role=dialog],dialog[open]").length, ex: document.querySelectorAll("[aria-expanded=true],[aria-pressed=true],[aria-selected=true]").length, y: scrollY, fx: [...document.querySelectorAll("body *")].filter((e) => { const c = getComputedStyle(e); if (c.position !== "fixed" || c.visibility === "hidden" || c.display === "none" || +c.opacity === 0) return false; const r = e.getBoundingClientRect(); return r.width > 120 && r.height > 120; }).length, f: [...document.querySelectorAll("textarea,input[type=text],input:not([type])")].map((e) => e.value).join("\u0001") }));
    let wrote = false; const onReq = (r) => { if (!["GET", "HEAD", "OPTIONS"].includes(r.method())) wrote = true; };
    page.on("request", onReq); page.on("requestfailed", onReq);
    try { await loc.click({ timeout: 4000, trial: false }); } catch { page.off("request", onReq); page.off("requestfailed", onReq); continue; }
    await page.waitForTimeout(o.tapWait ?? 700);
    page.off("request", onReq); page.off("requestfailed", onReq);
    const after = await page.evaluate(() => ({ u: location.href, h: document.body.innerHTML.length, dl: document.querySelectorAll("[role=dialog],dialog[open]").length, ex: document.querySelectorAll("[aria-expanded=true],[aria-pressed=true],[aria-selected=true]").length, y: scrollY, fx: [...document.querySelectorAll("body *")].filter((e) => { const c = getComputedStyle(e); if (c.position !== "fixed" || c.visibility === "hidden" || c.display === "none" || +c.opacity === 0) return false; const r = e.getBoundingClientRect(); return r.width > 120 && r.height > 120; }).length, f: [...document.querySelectorAll("textarea,input[type=text],input:not([type])")].map((e) => e.value).join("\u0001") }));
    const { f: f0, ...rest0 } = before, { f: f1, ...rest1 } = after;
    if (!wrote && JSON.stringify(rest0) === JSON.stringify(rest1)) {
      add(f0 === f1 ? "dead-tap" : "fill-only", f0 === f1 ? `"${b.label}" does nothing` : `"${b.label}" only fills a text field, nothing is made or sent`);
    }
    if (after.u !== before.u) { await page.goto(url, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {}); await page.waitForTimeout(800); await page.evaluate(readPage, { ...o, ctrl: CTRL }); }
    else if (after.dl > before.dl || after.fx > before.fx) { await page.goto(url, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {}); await page.waitForTimeout(800); await page.evaluate(readPage, { ...o, ctrl: CTRL }); }
  }
  return found;
}

export async function openContext(browser, devices, { base, device = "phone", cookie }) {
  const look = device === "mac" ? { viewport: { width: 1440, height: 900 } } : { ...devices["iPhone 13"], viewport: { width: 390, height: 844 } };
  const context = await browser.newContext({ ...look, locale: "nl-NL" });
  if (cookie) await context.addCookies([{ name: "bm_session", value: cookie, url: base }]);
  await context.route("**/*", (r) => ["GET", "HEAD", "OPTIONS"].includes(r.request().method()) ? r.continue() : r.abort());
  return context;
}

// Count per "path|kind" (both devices summed), compared with the baseline.
export const tally = (found) => { const t = {}; for (const f of found) { const k = `${f.path}|${f.kind}`; t[k] = (t[k] ?? 0) + 1; } return t; };
export function compare(now, base) {
  const bad = [], better = [];
  for (const k of new Set([...Object.keys(now), ...Object.keys(base)])) { const n = now[k] ?? 0, was = base[k] ?? 0; if (n > was) bad.push(`${k}: ${n}, was ${was}`); else if (n < was) better.push(`${k}: ${n} (was ${was})`); }
  return { bad, better };
}

const SELF = {
  bad: `<main><a href="/a">All papers</a><a href="/a">Scan</a><button>Open</button><button>Open</button>
    <button class="btn-primary">One</button><button class="btn-primary">Two</button>
    <div class="tile"><svg width=20 height=20></svg><a href="/x">Papers</a></div>
    <textarea id=q></textarea><button onclick="q.value='Maak een maattekening'">Maattekening</button></main>`,
  good: `<main><button class="btn-primary" onclick="document.body.dataset.x=1;this.setAttribute('aria-pressed','true')">Go</button>
    <div class="tile" style="background-image:url(data:image/gif;base64,R0lGODlhAQABAAAAACw=)"><a href="/x">Papers</a></div></main>`,
  rows: `<main><nav><a href="/x">Papers</a></nav><ul><li><a href="/x">Papers</a></li></ul></main>`,
  empty: `<main><p>Nothing</p></main>`,
};
async function selfTest() {
  const { chromium } = await loadPlaywright(); const b = await chromium.launch();
  const p = await b.newPage(); let fail = 0;
  const run = async (html) => { await p.route("**/*", (r) => r.request().url().startsWith("http://t.test/x") ? r.fulfill({ contentType: "text/html", body: "<h1>Papers</h1>" }) : r.fulfill({ contentType: "text/html", body: html })); const f = await walkPage(p, "http://t.test/", "/", { max: 3, settle: 50, tapWait: 100 }); await p.unroute("**/*"); return f; };
  const bad = (await run(SELF.bad)).map((f) => f.kind), good = await run(SELF.good);
  for (const k of ["too-many", "many-primary", "duplicate", "dead-tap", "fill-only", "tile-no-picture"]) if (!bad.includes(k)) { console.error(`self-test: bad page missed ${k}`); fail++; }
  if (good.length) { console.error("self-test: good page flagged", good); fail++; }
  if ((await run(SELF.rows)).length) { console.error("self-test: a page of rows flagged"); fail++; }
  if (!(await run(SELF.empty)).some((f) => f.kind === "no-action")) { console.error("self-test: empty page missed no-action"); fail++; }
  await b.close(); if (fail) process.exit(1); console.log("poka-yoke-walk self-test: ok");
}

async function main() {
  if (process.argv.includes("--self-test")) return selfTest();
  const ROOT = process.cwd(), all = existsSync(path.join(ROOT, ".brooks-blocks.json")) ? JSON.parse(readFileSync(path.join(ROOT, ".brooks-blocks.json"), "utf8")) : {};
  const cfg = all.pokaYoke ?? {}; if (!cfg.paths?.length) { console.log("poka-yoke-walk: no pokaYoke.paths in .brooks-blocks.json, nothing to walk"); return; }
  const base = (process.env.APP_URL ?? cfg.base ?? "").replace(/\/$/, ""); if (!base) { console.error("poka-yoke-walk: set APP_URL or pokaYoke.base"); process.exit(1); }
  const baseFile = path.join(ROOT, cfg.baseline ?? "brooks/poka-yoke-baseline.json");
  const pw = await loadPlaywright(); const browser = await pw.chromium.launch(); const found = [];
  for (const device of cfg.devices ?? ["phone", "mac"]) {
    const ctx = await openContext(browser, pw.devices, { base, device, cookie: process.env.COOKIE }); const page = await ctx.newPage();
    for (const p of cfg.paths) for (const f of await walkPage(page, base + p, p, cfg)) found.push({ ...f, device });
    await ctx.close();
  }
  await browser.close();
  const now = tally(found); if (process.argv.includes("--report")) for (const f of found) console.log(`${f.device} ${f.path} ${f.kind}: ${f.what}`);
  if (process.argv.includes("--write") || !existsSync(baseFile)) { mkdirSync(path.dirname(baseFile), { recursive: true }); writeFileSync(baseFile, JSON.stringify(now, null, 2) + "\n"); console.log(`poka-yoke-walk: baseline written (${found.length} findings)`); return; }
  const { bad, better } = compare(now, JSON.parse(readFileSync(baseFile, "utf8")));
  for (const b of better) console.log(`poka-yoke-walk: ${b}. Lower the baseline: --write`);
  if (bad.length) { for (const b of bad) console.error(`poka-yoke-walk: ${b}`); console.error("Fewer controls, one primary, no second way to the same place, every tap answers with a real result, every tile a picture. Exception: data-poka=\"ok: <reason>\"."); process.exit(1); }
  console.log(`poka-yoke-walk: ok (${found.length} known findings, none new)`);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main().catch((e) => { console.error(e); process.exit(1); });

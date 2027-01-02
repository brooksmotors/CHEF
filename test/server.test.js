import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createApp } from "../server/server.js";
import { makeAuth, verifyGoogleToken } from "../server/auth.js";

const listen = (srv) => new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok(srv.address().port)));

// A pretend Anthropic that streams "Hallo wereld" and remembers what it was asked.
async function fakeAnthropic() {
  const seen = [];
  const srv = http.createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c; const b = JSON.parse(body); seen.push({ headers: req.headers, body: b });
    if (!b.stream) { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ content: [{ type: "text", text: '{"title":"Test"}' }] })); }
    res.writeHead(200, { "content-type": "text/event-stream" });
    for (const t of ["Hallo", " wereld"]) res.write(`event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text: t } })}\n\n`);
    res.end("event: message_stop\ndata: {}\n\n");
  });
  return { port: await listen(srv), seen, close: () => srv.close() };
}

async function boot(extra = {}) {
  const ant = await fakeAnthropic();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chef-"));
  const env = { CHEF_CODE: "geheim", CHEF_SHARED_HOUSEHOLD: "thuis", ANTHROPIC_API_KEY: "sk-test", ANTHROPIC_BASE_URL: `http://127.0.0.1:${ant.port}`, ...extra };
  const srv = createApp(env, { dataDir: dir });
  const port = await listen(srv), base = `http://127.0.0.1:${port}`;
  const login = async (name) => { const r = await fetch(`${base}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, code: "geheim" }) }); return r.headers.get("set-cookie")?.split(";")[0]; };
  const call = (cookie, p, body) => fetch(`${base}${p}`, { method: "POST", headers: { "content-type": "application/json", cookie: cookie || "" }, body: JSON.stringify(body) });
  return { base, ant, login, call, close: () => { srv.close(); ant.close(); } };
}

test("login needs the right code, then /api/me knows you", async () => {
  const s = await boot();
  const bad = await fetch(`${s.base}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Brooks", code: "fout" }) });
  assert.equal(bad.status, 401);
  const cookie = await s.login("Brooks");
  assert.ok(cookie);
  const me = await (await fetch(`${s.base}/api/me`, { headers: { cookie } })).json();
  assert.equal(me.user.name, "Brooks"); assert.equal(me.ai, true); assert.equal(me.auth.mode, "code");
  assert.equal((await fetch(`${s.base}/api/me`)).status, 200);
  assert.equal((await s.call("", "/api/db", { op: "list", coll: "recipes" })).status, 401);
  s.close();
});

test("recipes are shared in the household, the chat is private", async () => {
  const s = await boot();
  const a = await s.login("Brooks"), b = await s.login("Imme");
  assert.equal((await s.call(a, "/api/db", { op: "set", coll: "recipes", id: "r1", data: { title: "Carbonara" } })).status, 200);
  const list = await (await s.call(b, "/api/db", { op: "list", coll: "recipes" })).json();
  assert.equal(list.docs[0].data.title, "Carbonara");
  const { rev } = await (await s.call(a, "/api/db", { op: "rev", coll: "recipes" })).json();
  await s.call(b, "/api/db", { op: "del", coll: "recipes", id: "r1" });
  assert.ok((await (await s.call(a, "/api/db", { op: "rev", coll: "recipes" })).json()).rev > rev);
  assert.equal((await s.call(a, "/api/db", { op: "set", coll: "data/users/u-brooks", id: "chat", data: { messages: [] } })).status, 200);
  assert.equal((await s.call(b, "/api/db", { op: "get", coll: "data/users/u-brooks", id: "chat" })).status, 403);
  assert.equal((await s.call(a, "/api/db", { op: "set", coll: "geheim", id: "x", data: {} })).status, 400);
  assert.equal((await s.call(a, "/api/db", { op: "set", coll: "recipes", id: "../x", data: {} })).status, 400);
  assert.equal((await s.call(a, "/api/db", { op: "set", coll: "recipes", id: "big", data: { x: "a".repeat(300_000) } })).status, 413);
  s.close();
});

test("the chef streams through the server and the key stays there", async () => {
  const s = await boot();
  const a = await s.login("Brooks");
  const res = await s.call(a, "/api/ai", { stream: true, turns: [{ role: "user", content: "Wat eten we?" }], images: ["data:image/jpeg;base64,AAAA"] });
  const text = await res.text();
  assert.match(text, /Hallo/); assert.match(text, /wereld/); assert.match(text, /"done":true/);
  const sent = s.ant.seen.at(-1);
  assert.equal(sent.headers["x-api-key"], "sk-test");
  assert.equal(sent.body.model, "claude-sonnet-5-5");
  assert.equal(sent.body.messages[0].content[0].type, "image");
  const j = await (await s.call(a, "/api/ai", { turns: [{ role: "user", content: "geef json" }] })).json();
  assert.equal(j.text, '{"title":"Test"}');
  assert.equal((await s.call("", "/api/ai", { turns: [{ role: "user", content: "hoi" }] })).status, 401);
  s.close();
});

test("everyone has a daily limit", async () => {
  const s = await boot({ CHEF_DAILY_LIMIT: "2" });
  const a = await s.login("Brooks");
  const ask = () => s.call(a, "/api/ai", { turns: [{ role: "user", content: "hoi" }] });
  assert.equal((await ask()).status, 200); assert.equal((await ask()).status, 200);
  const third = await ask(); assert.equal(third.status, 429); assert.match((await third.json()).error, /vandaag/);
  s.close();
});

test("usage is counted per account, per kind, and the owner can see it", async () => {
  const s = await boot({ CHEF_MONTHLY_LIMIT: "3" });
  const a = await s.login("Brooks");
  const turns = [{ role: "user", content: "hoi" }];
  await s.call(a, "/api/ai", { turns });
  await s.call(a, "/api/ai", { turns, images: ["data:image/png;base64,AAAA"], stream: true });
  const list = await (await s.call(a, "/api/admin", { op: "list" })).json();
  const u = Object.values(list.usage)[0];
  assert.equal(u.name, "Brooks"); assert.equal(u.total, 2); assert.equal(u.mn, 2); assert.equal(u.kinds.foto, 1); assert.equal(u.kinds.tekst, 1);
  await s.call(a, "/api/ai", { turns });
  const over = await s.call(a, "/api/ai", { turns }); assert.equal(over.status, 429); assert.match((await over.json()).error, /deze maand/);
  s.close();
});

test("deleting an account removes the person's own data", async () => {
  const s = await boot({ CHEF_SHARED_HOUSEHOLD: "" });
  const a = await s.login("Brooks");
  await s.call(a, "/api/db", { op: "set", coll: "recipes", id: "r1", data: { title: "Mijn recept" } });
  assert.equal((await s.call(a, "/api/account/delete", {})).status, 200);
  const again = await s.login("Brooks");
  assert.equal((await (await s.call(again, "/api/db", { op: "list", coll: "recipes" })).json()).docs.length, 0);
  s.close();
});

test("static files: the app is served, paths cannot escape", async () => {
  const s = await boot();
  const home = await fetch(`${s.base}/`); assert.equal(home.status, 200); assert.match(home.headers.get("content-type"), /html/);
  assert.equal((await fetch(`${s.base}/..%2Fpackage.json`)).status, 404);
  assert.equal((await fetch(`${s.base}/health`)).status, 200);
  s.close();
});

test("Google tokens: good one passes, wrong audience, bad signature and expired fail", async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1" };
  const keys = async () => [jwk];
  const mint = (claims, key = privateKey) => { const h = Buffer.from(JSON.stringify({ alg: "RS256", kid: "k1" })).toString("base64url"), p = Buffer.from(JSON.stringify(claims)).toString("base64url"); return `${h}.${p}.${crypto.sign("RSA-SHA256", Buffer.from(`${h}.${p}`), key).toString("base64url")}`; };
  const good = { iss: "https://accounts.google.com", aud: "cid", exp: Math.floor(Date.now() / 1000) + 600, sub: "123", email: "brooks@example.com", email_verified: true };
  assert.equal((await verifyGoogleToken(mint(good), { clientIds: ["cid"], keys })).sub, "123");
  await assert.rejects(verifyGoogleToken(mint({ ...good, aud: "ander" }), { clientIds: ["cid"], keys }));
  await assert.rejects(verifyGoogleToken(mint({ ...good, exp: 1 }), { clientIds: ["cid"], keys }));
  await assert.rejects(verifyGoogleToken(mint({ ...good, email_verified: false }), { clientIds: ["cid"], keys }));
  await assert.rejects(verifyGoogleToken(mint(good, crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey), { clientIds: ["cid"], keys }));

  const dd = fs.mkdtempSync(path.join(os.tmpdir(), "chef-ap-"));
  const auth = makeAuth({ GOOGLE_CLIENT_ID: "cid", OWNER_EMAILS: "brooks@example.com", DATA_DIR: dd }, { fetchKeys: keys });
  const req = { headers: {}, socket: { remoteAddress: "1.2.3.4" } };
  const { cookie } = await auth.login(req, { credential: mint(good) });
  const user = auth.userFromRequest({ headers: { cookie: cookie.split(";")[0] } });
  assert.equal(user.identity, "google:123"); assert.match(user.household, /^h-google-123/); assert.equal(user.name, "brooks");
  assert.equal(auth.isOwner(user), true);
  // a stranger asks, is told to wait, the owner approves, then the stranger gets in (own household)
  const imme = { ...good, sub: "456", email: "imme@example.com", given_name: "Imme" };
  await assert.rejects(auth.login(req, { credential: mint(imme) }), { code: "pending" }); // the login page turns this into a waiting screen
  assert.equal(auth.approvals()["imme@example.com"].status, "pending");
  await auth.decide("imme@example.com", "approved", user.household);
  const r = await auth.login(req, { credential: mint(imme) });
  const u2 = auth.userFromRequest({ headers: { cookie: r.cookie.split(";")[0] } });
  assert.equal(u2.household, user.household); assert.equal(auth.isOwner(u2), false);
  // sharing a book is not owning it: neither may take it away from the other by leaving
  assert.equal(auth.bookToDrop(u2), "h-google-456"); assert.equal(auth.bookToDrop(user), null);
  await auth.decide("imme@example.com", "rejected");
  assert.equal(auth.bookToDrop(user), user.household);
  assert.equal(auth.userFromRequest({ headers: { cookie: r.cookie.split(";")[0] } }), null); // a refusal works at once, also for who was already in
  await assert.rejects(auth.login(req, { credential: mint(imme) }), /geen toegang/);
});

// A pretend GitHub: remembers the issues it was asked to make.
async function fakeGithub({ push = true, hidden = true } = {}) {
  const seen = [], issues = [];
  const srv = http.createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    const b = body ? JSON.parse(body) : {}; seen.push({ m: req.method, u: req.url, b, auth: req.headers.authorization });
    const out = (code, o) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
    if (req.url === "/repos/test/Chef" && req.method === "GET") return out(200, { private: hidden, permissions: { push }, has_issues: true, default_branch: "main" });
    if (req.url.startsWith("/repos/test/Chef/git/ref/heads/feedback-shots")) return out(200, {});
    if (req.url.startsWith("/repos/test/Chef/contents/")) return out(201, {});
    if (req.url === "/repos/test/Chef/issues" && req.method === "POST") { const n = issues.length + 1; issues.push({ number: n, title: b.title, state: "open", labels: b.labels.map((name) => ({ name })), html_url: "x", body: b.body, created_at: new Date().toISOString() }); return out(201, { number: n }); }
    if (req.url.startsWith("/repos/test/Chef/issues?")) return out(200, issues);
    const lab = req.url.match(/^\/repos\/test\/Chef\/issues\/(\d+)\/labels$/);
    if (lab) { issues[Number(lab[1]) - 1].labels.push({ name: "bouwen" }); return out(200, []); }
    return out(200, {});
  });
  return { port: await listen(srv), seen, close: () => srv.close() };
}

test("feedback becomes a GitHub issue, status follows it, admin sees the check and can queue a build", async () => {
  const gh = await fakeGithub();
  const s = await boot({ FEEDBACK_PHOTOS_TO_GITHUB: "1", GITHUB_FEEDBACK_TOKEN: "t0ken", GITHUB_FEEDBACK_REPO: "test/Chef", GITHUB_API_URL: `http://127.0.0.1:${gh.port}` });
  const cookie = await s.login("Brooks");
  const shot = "data:image/png;base64," + Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString("base64");
  const r = await s.call(cookie, "/api/feedback", { body: "Knop te klein", page: "/#/recepten", shot });
  assert.equal(r.status, 200);
  assert.ok(gh.seen.some((x) => x.u.includes("/contents/feedback-shots/") && x.m === "PUT"));
  assert.ok(gh.seen.every((x) => x.auth === "Bearer t0ken"));
  const mine = await (await fetch(`${s.base}/api/feedback/mine`, { headers: { cookie } })).json();
  assert.equal(mine.items.length, 1); assert.equal(mine.items[0].status, "nieuw");
  const ov = await (await s.call(cookie, "/api/admin", { op: "feedback" })).json();
  assert.equal(ov.github.ok, true); assert.equal(ov.items.length, 1);
  assert.equal((await s.call(cookie, "/api/admin", { op: "build", number: 1 })).status, 200);
  assert.equal((await (await s.call(cookie, "/api/admin", { op: "feedback" })).json()).items[0].build, true);
  assert.equal((await (await fetch(`${s.base}/api/feedback/mine`, { headers: { cookie } })).json()).items[0].status, "opgepakt");
  assert.equal((await s.call(cookie, "/api/feedback", { body: "", shot: "data:image/png;base64,AAAA" })).status, 400);
  s.close(); gh.close();
});

test("a public repo never gets the picture or the name, the owner sees the picture in /admin", async () => {
  const gh = await fakeGithub({ hidden: false });
  const s = await boot({ FEEDBACK_PHOTOS_TO_GITHUB: "1", GITHUB_FEEDBACK_TOKEN: "t0ken", GITHUB_FEEDBACK_REPO: "test/Chef", GITHUB_API_URL: `http://127.0.0.1:${gh.port}` });
  const cookie = await s.login("Brooks");
  const shot = "data:image/png;base64," + Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString("base64");
  assert.equal((await s.call(cookie, "/api/feedback", { body: "Knop te klein", page: "/#/recepten", shot })).status, 200);
  assert.ok(!gh.seen.some((x) => x.u.includes("/contents/")));
  assert.ok(!JSON.stringify(gh.seen.find((x) => x.m === "POST" && x.u.endsWith("/issues")).b).includes("Brooks"));
  assert.equal((await (await s.call(cookie, "/api/admin", { op: "feedback" })).json()).items[0].shot, true);
  assert.equal((await (await s.call(cookie, "/api/admin", { op: "shot", number: 1 })).json()).shot, shot);
  s.close(); gh.close();
});

test("a private repo alone is not enough: picture and name stay in Chef until that is switched on", async () => {
  const gh = await fakeGithub({ hidden: true });
  const s = await boot({ GITHUB_FEEDBACK_TOKEN: "t0ken", GITHUB_FEEDBACK_REPO: "test/Chef", GITHUB_API_URL: `http://127.0.0.1:${gh.port}` });
  const cookie = await s.login("Brooks");
  const shot = "data:image/png;base64," + Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString("base64");
  assert.equal((await s.call(cookie, "/api/feedback", { body: "Knop te klein", page: "/#/recepten", shot })).status, 200);
  assert.ok(!gh.seen.some((x) => x.u.includes("/contents/")));
  assert.ok(!JSON.stringify(gh.seen.find((x) => x.m === "POST" && x.u.endsWith("/issues")).b).includes("Brooks"));
  assert.equal((await (await s.call(cookie, "/api/admin", { op: "feedback" })).json()).items[0].shot, true);
  assert.equal((await (await s.call(cookie, "/api/admin", { op: "shot", number: 1 })).json()).shot, shot);
  s.close(); gh.close();
});

test("without a GitHub token feedback says so, and /admin shows why", async () => {
  const s = await boot();
  const cookie = await s.login("Brooks");
  const r = await s.call(cookie, "/api/feedback", { body: "Hoi" });
  assert.equal(r.status, 503); assert.match((await r.json()).error, /nog niet aan/); // plain words for the person, the reason is in /admin
  const ov = await (await s.call(cookie, "/api/admin", { op: "feedback" })).json();
  assert.equal(ov.github.ok, false); assert.match(ov.github.why, /GITHUB_FEEDBACK_TOKEN/);
  s.close();
});

const signed = (secret, who) => { const body = Buffer.from(JSON.stringify({ ...who, exp: Date.now() + 1e6 })).toString("base64url"); return `chef_session=${body}.${crypto.createHmac("sha256", secret).update(body).digest("base64url")}`; };

test("a session cannot be made up with something that can be guessed", () => {
  const dd = fs.mkdtempSync(path.join(os.tmpdir(), "chef-se-")), who = { id: "u-x", name: "X", email: "brooks@example.com", identity: "google:1" };
  const google = crypto.createHash("sha256").update("chef:cid:").digest("hex");
  const cases = [
    [{ NODE_ENV: "production" }, "dev-secret"],
    [{ CHEF_CODE: "1234" }, "1234"],
    [{ CHEF_CODE: "1234", ANTHROPIC_API_KEY: "k" }, "1234"],
    [{ GOOGLE_CLIENT_ID: "cid", OWNER_EMAILS: "brooks@example.com" }, google],
  ];
  for (const [env, secret] of cases) assert.equal(makeAuth({ ...env, DATA_DIR: dd }).userFromRequest({ headers: { cookie: signed(secret, who) } }), null, JSON.stringify(env));
  assert.equal(makeAuth({ CHEF_CODE: "1234", CHEF_SECRET: "s", DATA_DIR: dd }).userFromRequest({ headers: { cookie: signed("s", who) } }).id, "u-x"); // the right one still works
});

test("the brake on signing in counts the real caller, not a made-up address", async () => {
  const auth = makeAuth({ CHEF_CODE: "1234", DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "chef-br-")) });
  const go = (i) => auth.login({ headers: { "x-real-ip": "1.1.1.1", "x-forwarded-for": `9.9.9.${i}` }, socket: {} }, { name: "X", code: "fout" });
  for (let i = 0; i < 10; i++) await assert.rejects(go(i), { status: 401 });
  await assert.rejects(go(11), { status: 429 });
});

test("other sites cannot show Chef inside their page, and an answer has a fixed maximum length", async () => {
  const s = await boot();
  for (const p of ["/", "/admin"]) { const r = await fetch(s.base + p); assert.equal(r.headers.get("x-frame-options"), "SAMEORIGIN"); assert.match(r.headers.get("content-security-policy"), /frame-ancestors 'self'/); }
  await s.call(await s.login("Brooks"), "/api/ai", { maxTokens: 64000, turns: [{ role: "user", content: "hoi" }] });
  assert.equal(s.ant.seen.at(-1).body.max_tokens, 4000);
  s.close();
});

test("someone who shares a book and deletes the account leaves the book alone", async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }), jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1" };
  const mint = (sub) => { const h = Buffer.from(JSON.stringify({ alg: "RS256", kid: "k1" })).toString("base64url"), p = Buffer.from(JSON.stringify({ iss: "https://accounts.google.com", aud: "cid", exp: Date.now() / 1000 + 600, sub, email: `${sub}@example.com`, email_verified: true })).toString("base64url"); return `${h}.${p}.${crypto.sign("RSA-SHA256", Buffer.from(`${h}.${p}`), privateKey).toString("base64url")}`; };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chef-del-"));
  const auth = makeAuth({ GOOGLE_CLIENT_ID: "cid", OWNER_EMAILS: "own@example.com", DATA_DIR: dir }, { fetchKeys: async () => [jwk] });
  const srv = createApp({}, { auth, dataDir: dir }), base = `http://127.0.0.1:${await listen(srv)}`;
  const enter = async (sub) => (await fetch(`${base}/auth/google`, { method: "POST", body: JSON.stringify({ credential: mint(sub) }) })).headers.get("set-cookie")?.split(";")[0];
  const call = (cookie, p, b) => fetch(base + p, { method: "POST", headers: { cookie }, body: JSON.stringify(b) });
  const own = await enter("own"); await enter("mate");
  await call(own, "/api/admin", { op: "decide", email: "mate@example.com", status: "approved", share: true });
  const mate = await enter("mate");
  await call(own, "/api/db", { op: "set", coll: "recipes", id: "r1", data: { title: "Soep" } });
  const count = async () => (await (await call(own, "/api/db", { op: "list", coll: "recipes" })).json()).docs.length;
  assert.equal((await (await call(mate, "/api/db", { op: "list", coll: "recipes" })).json()).docs.length, 1); // they do share it
  assert.equal((await call(mate, "/api/account/delete", {})).status, 200); assert.equal(await count(), 1);
  srv.close();
});

test("one question to the chef has a size, and links per hour have a number", async () => {
  const s = await boot(), a = await s.login("Brooks");
  assert.equal((await s.call(a, "/api/ai", { turns: [{ role: "user", content: "a".repeat(800_001) }] })).status, 413);
  assert.equal((await s.call(a, "/api/ai", { turns: [{ role: "user", content: "a" }], images: Array(7).fill("x") })).status, 413);
  let last; for (let i = 0; i < 61; i++) last = await s.call(a, "/api/page", { url: "http://127.0.0.1/" });
  assert.equal(last.status, 429); s.close();
});

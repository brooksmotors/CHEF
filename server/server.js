// Chef on Railway: serves the app, stores recipes per household, and lets the chef
// (Claude) answer through this server so the API key stays here.
// No dependencies; Node 22.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeAuth } from "./auth.js";
import { openStore, StoreError } from "./store.js";
import { openPgStore } from "./pgstore.js";
import { readPage, PageError } from "./page.js";
import { makeAi, AiError } from "./ai.js";
import { makeFeedback } from "./feedback.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(here, "..", "web");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json" };
const PAGES_HOUR = 60;
const COLLECTIONS = new Set(["recipes", "photos", "logphotos", "shopping", "settings"]);

const json = (res, status, body, headers = {}) => { res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }); res.end(JSON.stringify(body)); };
async function readJson(req, max) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > max) throw Object.assign(new Error("Dit is te groot."), { status: 413 }); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString() || "{}"); } catch { throw Object.assign(new Error("Ongeldig verzoek."), { status: 400 }); }
}

// The owner's page: who may in, what is used, and the feedback. Same blocks as the app (/admin.css is the stylesheet inside web/index.html).
const ADMIN = `<!doctype html><html lang="nl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Toegang en gebruik</title><link rel="stylesheet" href="/admin.css"><body><main class="admin">
<header class="page-top"><a class="round-btn round-nav" href="/" aria-label="Terug" title="Terug"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></a><h1>Toegang en gebruik</h1></header>
<div id="l"><p class="hint">Laden…</p></div><div id="f"></div></main><script>
const $=(id)=>document.getElementById(id);
const call=(b)=>fetch("/api/admin",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(b)}).then(r=>r.json());
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
const row=(t,sub,btns="")=>"<div class='set-row is-plain'><div class='set-text'><span class='set-title'><strong>"+esc(t)+"</strong></span><div class='set-sub'>"+esc(sub)+"</div></div>"+btns+"</div>";
const group=(name,rows,none)=>"<section><h2 class='group-label'>"+name+"</h2>"+(rows.length?"<div class='group'>"+rows.join("")+"</div>":"<p class='hint'>"+none+"</p>")+"</section>";
const btn=(data,label,main)=>"<button class='btn btn-sm "+(main?"btn-primary":"btn-accent")+"' "+data+">"+label+"</button>";
const ST={pending:"wacht op jou",approved:"heeft toegang",rejected:"geweigerd"};
async function show(b){const d=await call(b);if(d.error){$("l").innerHTML="<p class='hint'>"+esc(d.error)+" Log eerst in op de app.</p>";return}
const U=Object.values(d.usage||{}),e=Object.entries(d.approvals||{});
$("l").innerHTML=group("Aanvragen",e.map(([m,a])=>row(a.name||m,m+" · "+(ST[a.status]||a.status),btn("data-m='"+esc(m)+"' data-s=approved data-h=1","Deelt mijn boek",a.status=="pending")+btn("data-m='"+esc(m)+"' data-s=approved data-h=0","Eigen boek")+btn("data-m='"+esc(m)+"' data-s=rejected data-h=0","Weiger"))),"Geen aanvragen.")
+group("Gebruik van de chef",U.map(u=>row(u.name||"?","vandaag "+(u.n||0)+" van "+d.limits.day+" · deze maand "+(u.mn||0)+" van "+d.limits.month)),"Nog niet gebruikt.");
$("l").querySelectorAll("button").forEach(x=>x.onclick=()=>show({op:"decide",email:x.dataset.m,status:x.dataset.s,share:x.dataset.h=="1"}))}
async function fb(){const d=await call({op:"feedback"});if(d.error)return;const g=d.github;
$("f").innerHTML=group("Feedback",d.items.map(i=>row(i.title.replace("[Feedback] ",""),"#"+i.number+" · "+i.status+(i.build?" · in de bouwrij":""),(i.shot?btn("data-shot="+i.number,"Foto"):"")+"<a class='btn btn-sm btn-accent' href='"+esc(i.url)+"' target='_blank' rel='noopener'>GitHub</a>"+(i.status!="opgelost"&&!i.build?btn("data-n="+i.number,"Bouw dit",1):""))),g.ok?"Nog geen feedback.":"")
+(g.ok?"":"<p class='hint'>Feedback staat nu alleen hier, niet in GitHub. "+esc(g.why)+"</p>")+(g.lastError?"<p class='hint'>Laatste fout: "+esc(g.lastError.status+" "+g.lastError.what)+"</p>":"");
$("f").querySelectorAll("[data-shot]").forEach(x=>x.onclick=async()=>{x.disabled=true;const r=await call({op:"shot",number:x.dataset.shot});const m=document.createElement("img");m.src=r.shot;m.alt="Foto van het scherm";x.closest(".set-row").append(m);x.remove()});
$("f").querySelectorAll("[data-n]").forEach(x=>x.onclick=async()=>{x.disabled=true;const r=await call({op:"build",number:x.dataset.n});x.textContent=r.error||"In de bouwrij";if(!r.error)setTimeout(fb,800)})}
show({op:"list"});fb();</script></body></html>`;

export function createApp(env = process.env, { auth = makeAuth(env), dataDir = env.DATA_DIR || "data", ai, store } = {}) {
  store ||= openStore(dataDir);
  ai ||= makeAi(env, dataDir);
  const feedback = makeFeedback(env, store);
  const opened = new Map(); // links opened per person, the last hour

  /** Which file a collection lives in: the household's, or the person's own for the chat. */
  const place = (user, coll) => {
    const m = /^data\/users\/([^/]+)$/.exec(coll);
    if (m) { if (m[1] !== user.id) throw new StoreError("Dit is niet van jou.", 403, "forbidden"); return [user.id, "chat"]; }
    if (!COLLECTIONS.has(coll)) throw new StoreError("Onbekende verzameling.");
    return [user.household, coll];
  };

  async function handle(req, res) {
    const url = new URL(req.url, "http://x");
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("referrer-policy", "strict-origin-when-cross-origin");
    res.setHeader("cross-origin-opener-policy", "same-origin-allow-popups");
    res.setHeader("x-frame-options", "SAMEORIGIN");
    res.setHeader("content-security-policy", "frame-ancestors 'self'; object-src 'none'; base-uri 'self'");

    if (url.pathname === "/admin.css") { res.writeHead(200, { "content-type": TYPES[".css"], "cache-control": "no-cache" }); return res.end(/<style>([\s\S]*?)<\/style>/.exec(fs.readFileSync(path.join(WEB, "index.html"), "utf8"))?.[1] || ""); }
    if (url.pathname === "/admin") { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return res.end(ADMIN); }
    if (url.pathname === "/health") return json(res, 200, { ok: true });

    if (url.pathname.startsWith("/api/") || url.pathname === "/auth/google") {
      const user = auth.userFromRequest(req);
      try {
        if (url.pathname === "/api/me" && req.method === "GET") return json(res, 200, { user: user && { id: user.id, name: user.name }, owner: !!user && auth.isOwner(user), auth: { mode: auth.mode, clientId: auth.clientId }, ai: ai.enabled });
        if ((url.pathname === "/auth/google" || url.pathname === "/api/login") && req.method === "POST") {
          const { cookie } = await auth.login(req, await readJson(req, 20_000));
          return json(res, 200, { ok: true }, { "set-cookie": cookie });
        }
        if (url.pathname === "/api/logout" && req.method === "POST") return json(res, 200, { ok: true }, { "set-cookie": auth.logoutCookie });
        if (!user) return json(res, 401, { error: "Log eerst in." });
        if (url.pathname === "/api/page" && req.method === "POST") {
          const b = await readJson(req, 5_000), now = Date.now(), recent = (opened.get(user.id) || []).filter((t) => now - t < 3600_000);
          if (recent.length >= PAGES_HOUR) return json(res, 429, { error: "Je hebt net veel links geopend. Probeer het over een uur nog eens." });
          opened.set(user.id, [...recent, now]);
          return json(res, 200, await readPage(String(b.url || "")));
        }
        if (url.pathname === "/api/feedback" && req.method === "POST") return json(res, 200, await feedback.create(user, await readJson(req, 2_200_000)));
        if (url.pathname === "/api/feedback/mine" && req.method === "GET") return json(res, 200, await feedback.mine(user));
        if (url.pathname === "/api/admin" && req.method === "POST") {
          if (!auth.isOwner(user)) return json(res, 403, { error: "Alleen de eigenaar." });
          const b = await readJson(req, 5_000);
          if (b.op === "feedback") return json(res, 200, await feedback.overview());
          if (b.op === "shot") return json(res, 200, await feedback.shotOf(b.number));
          if (b.op === "build") return json(res, 200, await feedback.build(b.number));
          if (b.op === "decide") await auth.decide(String(b.email), String(b.status), b.share ? user.household : null);
          return json(res, 200, { approvals: auth.approvals(), usage: ai.usage(), limits: ai.limits });
        }

        if (url.pathname === "/api/db" && req.method === "POST") {
          const b = await readJson(req, 1_000_000);
          const [space, coll] = place(user, String(b.coll || ""));
          if (b.op === "rev") return json(res, 200, { rev: await store.rev(space, coll) });
          if (b.op === "list") return json(res, 200, await store.list(space, coll));
          if (b.op === "get") return json(res, 200, { data: await store.get(space, coll, String(b.id)) });
          if (b.op === "set") { await store.set(space, coll, String(b.id), b.data); return json(res, 200, { ok: true }); }
          if (b.op === "del") { await store.del(space, coll, String(b.id)); return json(res, 200, { ok: true }); }
          return json(res, 400, { error: "Onbekende actie." });
        }

        if (url.pathname === "/api/ai" && req.method === "POST") {
          const b = await readJson(req, 12_000_000);
          if (!b.stream) return json(res, 200, { text: await ai.text(user.id, { ...b, who: user }) });
          let started = false;
          try {
            await ai.stream(user.id, { ...b, who: user }, (t) => {
              if (!started) { started = true; res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" }); }
              res.write(`data: ${JSON.stringify({ t })}\n\n`);
            });
            if (!started) res.writeHead(200, { "content-type": "text/event-stream" });
            return res.end(`data: ${JSON.stringify({ done: true })}\n\n`);
          } catch (e) {
            if (!started) throw e;
            return res.end(`data: ${JSON.stringify({ error: e.message })}\n\n`);
          }
        }

        // App Store rule: an account can be deleted from inside the app.
        if (url.pathname === "/api/account/delete" && req.method === "POST") {
          await feedback.forget(user.id);
          await store.dropSpace(user.id);
          const book = auth.bookToDrop(user); if (book) await store.dropSpace(book);
          return json(res, 200, { ok: true }, { "set-cookie": auth.logoutCookie });
        }
        return json(res, 404, { error: "Niet gevonden." });
      } catch (e) {
        if (e.reason) console.warn("Chef login:", e.reason);
        if (e instanceof StoreError || e instanceof AiError || e.status) return json(res, e.status || 400, { error: e.message, code: e.code });
        console.error(e); return json(res, 500, { error: "Er ging iets mis." });
      }
    }

    // The app itself
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
    let rel = decodeURIComponent(url.pathname); if (rel === "/") rel = "/index.html";
    const file = path.normalize(path.join(WEB, rel));
    if (!file.startsWith(WEB + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end("Niet gevonden"); }
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": file.endsWith(".html") || file.endsWith("sw.js") || file.endsWith(".webmanifest") ? "no-cache" : "public, max-age=86400" });
    return req.method === "HEAD" ? res.end() : fs.createReadStream(file).pipe(res);
  }
  return http.createServer((req, res) => { handle(req, res).catch((e) => { console.error(e); if (!res.headersSent) json(res, 500, { error: "Er ging iets mis." }); else res.end(); }); });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const auth = makeAuth(process.env);
  if (auth.mode === "off") console.warn("Chef: geen login ingesteld. Zet GOOGLE_CLIENT_ID (en OWNER_EMAILS) of tijdelijk CHEF_CODE.");
  // Postgres when DATABASE_URL is set (Railway), otherwise files in DATA_DIR.
  const store = process.env.DATABASE_URL ? await openPgStore(process.env.DATABASE_URL) : null;
  const ai = makeAi(process.env, process.env.DATA_DIR || "data");
  if (store) { await auth.useStore(store); await ai.useStore(store); }
  const app = createApp(process.env, { auth, ai, store: store || undefined });
  app.listen(port, "0.0.0.0", () => console.log(`Chef luistert op :${port} (login: ${auth.mode}, opslag: ${store ? "postgres" : "bestanden"}, chef: ${process.env.ANTHROPIC_API_KEY ? "aan" : "uit"})`));
  // Opstartcheck: zie meteen in de log of de feedback-koppeling werkt (en in /admin).
  makeFeedback(process.env, store || openStore(process.env.DATA_DIR || "data")).check(true).then((c) => console.log(c.ok ? `Feedback naar GitHub werkt (${process.env.GITHUB_FEEDBACK_REPO || "brooksmotors/Chef"}).` : `Feedback naar GitHub werkt NIET: ${c.why}`));
}

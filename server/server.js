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
const COLLECTIONS = new Set(["recipes", "photos", "logphotos", "shopping", "settings"]);

const json = (res, status, body, headers = {}) => { res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }); res.end(JSON.stringify(body)); };
async function readJson(req, max) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > max) throw Object.assign(new Error("Dit is te groot."), { status: 413 }); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString() || "{}"); } catch { throw Object.assign(new Error("Ongeldig verzoek."), { status: 400 }); }
}

const ADMIN = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Chef toegang</title><body style="font:16px system-ui;max-width:520px;margin:24px auto;padding:0 16px"><h1>Toegang tot Chef</h1><div id=f></div><div id=l>Laden…</div><script>
const call=(b)=>fetch("/api/admin",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(b)}).then(r=>r.json());
const esc=s=>String(s).replace(/[&<>"]/g,c=>"&#"+c.charCodeAt(0)+";");
async function show(b){const d=await call(b);const l=document.getElementById("l");if(d.error){l.textContent=d.error+" Log eerst in op de app.";return}
const U=Object.values(d.usage||{});const ub=U.length?"<h2>Gebruik</h2>"+U.map(u=>"<p><b>"+esc(u.name||"?")+"</b> "+esc(u.email||"")+"<br>vandaag "+(u.n||0)+"/"+d.limits.day+" · deze maand "+(u.mn||0)+"/"+d.limits.month+" · totaal "+u.total+" · "+Object.entries(u.kinds||{}).map(([k,v])=>k+" "+v).join(", ")+"</p>").join(""):"";const e=Object.entries(d.approvals||{});l.innerHTML=ub+"<h2>Aanvragen</h2>"+(e.length?e.map(([m,a])=>"<p><b>"+esc(a.name)+"</b> "+esc(m)+" · "+a.status+"<br>"+[["approved",1,"Accepteer, deelt mijn receptenboek"],["approved",0,"Accepteer, eigen boek"],["rejected",0,"Weiger"]].map(([s,h,t])=>"<button data-m='"+esc(m)+"' data-s="+s+" data-h="+h+">"+t+"</button>").join(" ")+"</p>").join(""):"Geen aanvragen.");
l.querySelectorAll("button").forEach(x=>x.onclick=()=>show({op:"decide",email:x.dataset.m,status:x.dataset.s,share:x.dataset.h=="1"}))}
show({op:"list"});
async function fb(){const d=await call({op:"feedback"});const f=document.getElementById("f");if(d.error){f.textContent="";return}
const g=d.github;f.innerHTML="<h2>Feedback</h2><p><b>"+(g.ok?"Werkt":"Werkt niet")+"</b> · "+esc(g.repo)+(g.ok?"":"<br>"+esc(g.why||""))+(g.lastError?"<br><small>Laatste fout: "+esc(g.lastError.status+" "+g.lastError.what+" "+g.lastError.message)+"</small>":"")+"</p>"+(d.items.length?d.items.map(i=>"<p>#"+i.number+" "+esc(i.title.replace("[Feedback] ",""))+"<br><small>"+i.status+(i.build?" · in de bouwrij":"")+" · <a href='"+esc(i.url)+"'>GitHub</a></small> "+(i.shot?"<button data-shot="+i.number+">Foto</button> ":"")+(i.status!="opgelost"&&!i.build?"<button data-n="+i.number+">Bouw dit</button>":"")+"</p>").join(""):"<p>Nog geen feedback.</p>");
f.querySelectorAll("[data-shot]").forEach(x=>x.onclick=async()=>{const r=await call({op:"shot",number:x.dataset.shot});const m=document.createElement("img");m.src=r.shot;m.alt="Foto van het scherm";m.width=320;x.replaceWith(m)});
f.querySelectorAll("[data-n]").forEach(x=>x.onclick=async()=>{x.disabled=true;const r=await call({op:"build",number:x.dataset.n});x.textContent=r.error||"In de bouwrij";if(!r.error)setTimeout(fb,800)})}
fb();</script>`;

export function createApp(env = process.env, { auth = makeAuth(env), dataDir = env.DATA_DIR || "data", ai, store } = {}) {
  store ||= openStore(dataDir);
  ai ||= makeAi(env, dataDir);
  const feedback = makeFeedback(env, store);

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
          const b = await readJson(req, 5_000);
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
          if (user.household.startsWith("h-")) await store.dropSpace(user.household);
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

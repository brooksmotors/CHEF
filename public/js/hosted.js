// Chef outside Claude, on its own server: this file gives the page the same four
// things the Claude artifact runtime gave it (a shared database, the chef, dictation
// and the person's name), but backed by our own server and the browser.
// backend.js does not know the difference.
import { LOGO_URL } from "./logo.js";
import { outbox } from "./outbox.js";

const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const json = { "content-type": "application/json" };

async function fail(res, path = "") {
  let b = {}; try { b = await res.json(); } catch { /* no body */ }
  // An expired session sends you back to the login; a failed login must show its message instead.
  if (res.status === 401 && !/^\/(auth\/google|api\/login)/.test(path)) { location.reload(); }
  return Object.assign(new Error(b.error || "Er ging iets mis."), { status: res.status, code: b.code });
}
/** A line that hangs counts as no line. */
const limit = (ms) => (ms && AbortSignal.timeout ? { signal: AbortSignal.timeout(ms) } : {});
async function post(path, body, ms) {
  let res;
  try { res = await fetch(path, { method: "POST", headers: json, credentials: "same-origin", body: JSON.stringify(body), ...limit(ms) }); }
  catch { throw Object.assign(new Error("Geen verbinding."), { code: "offline" }); }
  if (!res.ok) throw await fail(res, path);
  return res.json();
}

// ---------- reading without a connection ----------
// The last recipes and shopping list stay on this device, so the app opens in a cellar or a supermarket too.
// Gone as soon as someone logs out.
const DATA = "chef-data", at = (name) => `/kept/${encodeURIComponent(name)}`;
const keep = async (name, data) => { try { await (await caches.open(DATA)).put(at(name), new Response(JSON.stringify(data))); } catch { /* private mode: online only */ } };
const kept = async (name) => { try { return (await (await (await caches.open(DATA)).match(at(name)))?.json()) ?? null; } catch { return null; } };
const forget = async () => { try { await caches.delete(DATA); } catch { /* nothing kept */ } };

// ---------- the shared database ----------
function database(who) {
  const call = (b, ms) => post("/api/db", b, ms);
  const again = {}; // per collection: look at the server right now
  // You both changed the list at the same time: look at it as it is now, then let the amounts follow the number of people.
  const crossed = async (wanted) => { await Promise.all(["recipes", "shopping"].map((c) => again[c]?.())); dispatchEvent(new CustomEvent("chef-crossed", { detail: wanted })); };
  const out = outbox({ call, store: localStorage, key: `chef-outbox:${who}`, refused: (coll) => { globalThis.chToast?.("Dat kon niet bewaard worden."); again[coll]?.(); }, crossed });
  out.onSent = (coll) => keep(coll, out.shown(coll));
  addEventListener("online", () => out.flush()); out.flush();
  const snap = (docs, fromCache) => ({ docs: docs.map((d) => ({ id: d.id, data: () => d.data })), metadata: { fromCache } });
  return {
    out,
    collection: (coll) => ({
      doc(id) {
        const did = id || rid();
        return {
          id: did,
          get: async () => { const { data } = await call({ op: "get", coll, id: did }); return { exists: data != null, data: () => data }; },
          set: (data) => (out.handles(coll) ? out.set(coll, did, data) : call({ op: "set", coll, id: did, data })),
          delete: () => (out.handles(coll) ? out.del(coll, did) : call({ op: "del", coll, id: did })),
        };
      },
      onSnapshot(cb, onError) {
        let rev = -1, stopped = false, timer, first = true, shown = false;
        const own = (docs) => (out.handles(coll) ? out.over(coll, docs) : docs);
        // No answer yet: what this device still knows, with your own changes on top.
        const fromHere = async () => { if (shown) return true; const docs = await kept(coll); if (!docs || shown) return shown; shown = true; cb(snap(own(docs), true)); return true; };
        const tick = async () => {
          const slow = shown ? 0 : setTimeout(fromHere, 2500);
          try {
            if (out.waiting()) out.flush();
            const { rev: now } = await call({ op: "rev", coll }, 8000);
            if (now !== rev || first) {
              const at = out.seq, l = await call({ op: "list", coll }, 20_000);
              if (at !== out.seq) { if (!stopped) timer = setTimeout(tick, 50); return; } // something of yours arrived in between: this answer is already old
              rev = l.rev; first = false; shown = true;
              const docs = own(l.docs); cb(snap(docs, false)); keep(coll, docs);
            }
          } catch (e) {
            if (first && !(e.code === "offline" && (await fromHere()))) { onError?.(e); }
          } finally { clearTimeout(slow); }
          if (!stopped) timer = setTimeout(tick, document.hidden ? 20_000 : 4_000);
        };
        again[coll] = () => { rev = -1; clearTimeout(timer); return tick(); };
        tick();
        return () => { stopped = true; clearTimeout(timer); };
      },
    }),
  };
}

// ---------- the chef ----------
const toDataUrl = (blob) => typeof blob === "string" ? Promise.resolve(blob) : new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
const imageList = async (images) => (images ? await Promise.all([].concat(images).map(toDataUrl)) : []);

function looseJson(text) {
  const t = String(text || "").replace(/```(?:json)?/gi, "");
  const a = t.search(/[[{]/); if (a < 0) throw new Error("De chef gaf geen bruikbaar antwoord.");
  const close = t[a] === "[" ? "]" : "}", b = t.lastIndexOf(close);
  try { return JSON.parse(t.slice(a, b + 1)); } catch { throw new Error("De chef gaf geen bruikbaar antwoord."); }
}

function chef() {
  const sample = async (turns, { onText, images } = {}) => {
    let res;
    try { res = await fetch("/api/ai", { method: "POST", headers: json, credentials: "same-origin", body: JSON.stringify({ turns, images: await imageList(images), stream: true }) }); }
    catch { throw Object.assign(new Error("Geen verbinding."), { code: "offline" }); }
    if (!res.ok) throw await fail(res);
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = "", text = "";
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 2);
        if (!line.startsWith("data:")) continue;
        const e = JSON.parse(line.slice(5));
        if (e.error) throw new Error(e.error);
        if (e.t) { text += e.t; onText?.({ text }); }
      }
    }
    return { text };
  };
  sample.json = async (prompt, { images } = {}) => looseJson((await post("/api/ai", { turns: [{ role: "user", content: prompt }], images: await imageList(images) })).text);
  sample.limits = async () => ({ images: true });
  return sample;
}

// ---------- the microphone (the browser's own speech recognition) ----------
function dictation() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  const on = { partial: new Set(), final: new Set(), state: new Set() };
  const emit = (k, v) => { for (const f of [...on[k]]) f(v); };
  const sub = (k) => (f) => { on[k].add(f); return () => on[k].delete(f); };
  let rec = null, active = false, spoke = false;
  const setState = (state) => emit("state", { state });
  const begin = (language) => {
    rec = new SR(); rec.lang = language === "nl" ? "nl-NL" : language || "nl-NL"; rec.continuous = true; rec.interimResults = true;
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i], t = r[0].transcript;
        if (r.isFinal) { emit("final", { text: (spoke ? " " : "") + t.trim() }); spoke = true; } else interim += t;
      }
      if (interim) emit("partial", { text: (spoke ? " " : "") + interim });
    };
    return rec;
  };
  return {
    onPartial: sub("partial"), onFinal: sub("final"), onState: sub("state"),
    start({ language = "nl" } = {}) {
      if (active) return Promise.resolve();
      return new Promise((ok, no) => {
        active = true; spoke = false; setState("starting");
        const r = begin(language); let started = false;
        r.onstart = () => { started = true; setState("listening"); ok(); };
        r.onerror = (e) => {
          if (e.error === "not-allowed" || e.error === "service-not-allowed") { active = false; setState("idle"); if (!started) no(Object.assign(new Error("Microfoon niet toegestaan."), { code: "not_granted" })); }
        };
        r.onend = () => { // the browser ends a session after some silence: carry on while active
          if (active && started) { try { r.start(); return; } catch { /* fall through */ } }
          const was = active; active = false; setState("idle"); if (!started && was) no(Object.assign(new Error("Microfoon start niet."), { code: "unavailable" }));
        };
        try { r.start(); } catch (e) { active = false; setState("idle"); no(Object.assign(e, { code: "unavailable" })); }
      });
    },
    async stop() { active = false; try { rec?.stop(); } catch { /* already stopped */ } },
  };
}

// The browser offers "install" once; keep it until the menu asks for it.
let deferredInstall = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; });

// ---------- logging in ----------
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function loginScreen(auth) {
  return new Promise((done) => {
    const app = document.getElementById("app");
    app.innerHTML = `<div class="gate"><div class="empty-state"><img class="gate-logo" alt="" src="${LOGO_URL}"><h1 class="empty-title">Chef</h1>
      <p class="empty-line">Jullie eigen receptenboek met een chef die meedenkt.</p>
      ${auth.mode === "google" ? `<div id="g" class="empty-action"></div>` : auth.mode === "code" ? `
      <form id="f" class="gate-form empty-action">
        <label class="labelled"><span>Je naam</span><input class="field" name="name" autocomplete="given-name" required></label>
        <label class="labelled"><span>Toegangscode</span><input class="field" name="code" type="password" autocomplete="current-password" required></label>
        <button class="btn btn-primary wide">Naar binnen</button></form>` : `<p class="empty-line">Inloggen staat nog niet aan op deze server.</p>`}
      <p class="form-error" id="err" role="alert"></p></div></div>`;
    const err = document.getElementById("err");
    const submit = async (path, body) => { err.textContent = ""; try { await post(path, body); done(); } catch (e) { if (e.code === "pending") waiting(path, body); else err.textContent = e.message; } };
    // Asked for access: say that it went well, and let the person in by itself once the owner said yes.
    const waiting = (path, body) => {
      const name = app.querySelector(".empty-title"), line = app.querySelector(".empty-line"), g = document.getElementById("g");
      name.textContent = "Aanvraag verstuurd"; line.textContent = "Je kunt erin zodra de eigenaar ja zegt.";
      if (g) g.outerHTML = `<button class="btn btn-primary empty-action" id="again">Kijk opnieuw</button>`;
      const look = async (b) => {
        b.disabled = true;
        try { await post(path, body); clearInterval(t); done(); } catch (e) { b.disabled = false; if (e.status === 401) location.reload(); else if (e.code !== "pending") err.textContent = e.message; }
      };
      const b = document.getElementById("again"), t = setInterval(() => { if (!document.hidden && !b.disabled) look(b); }, 30_000);
      b.onclick = () => look(b);
    };
    document.getElementById("f")?.addEventListener("submit", (e) => { e.preventDefault(); const f = new FormData(e.target); submit("/api/login", { name: f.get("name"), code: f.get("code") }); });
    if (auth.mode === "google") {
      const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true;
      s.onload = () => { window.google.accounts.id.initialize({ client_id: auth.clientId, callback: ({ credential }) => submit("/auth/google", { credential }) }); window.google.accounts.id.renderButton(document.getElementById("g"), { theme: "outline", size: "large", text: "continue_with", shape: "pill", locale: "nl" }); };
      s.onerror = () => { err.textContent = "Google is niet bereikbaar. Probeer het later nog eens."; };
      document.head.append(s);
    }
  });
}

/** Makes window.claude and, if needed, asks to log in first. */
export async function installClaude() {
  let me;
  for (;;) { // no connection: say so and try again instead of showing a blank page
    try { me = await (await fetch("/api/me", { credentials: "same-origin", ...limit(8000) })).json(); break; }
    catch {
      me = await kept("me"); if (me) break; // opened here before: show what there was
      document.getElementById("app").innerHTML = `<div class="gate"><div class="empty-state"><img class="gate-logo" alt="" src="${LOGO_URL}"><h1 class="empty-title">Geen verbinding</h1><p class="empty-line">Chef heeft internet nodig om jullie recepten op te halen.</p><button class="btn btn-primary empty-action" id="retry">Probeer opnieuw</button></div></div>`;
      await new Promise((ok) => { const go = () => { removeEventListener("online", go); ok(); }; addEventListener("online", go); document.getElementById("retry").onclick = go; });
    }
  }
  if (!me.user) { await forget(); await loginScreen(me.auth); me = await (await fetch("/api/me", { credentials: "same-origin" })).json(); }
  keep("me", me);
  const dict = dictation(), db = database(me.user.id), sample = chef();
  const spaces = {
    db: () => db,
    user: () => ({ me: async () => ({ id: me.user.id, name: me.user.name }), can: async () => true }),
    sample: () => (me.ai ? sample : null),
    dictation: () => dict,
    desktop: () => null,
  };
  window.claude = { hosted: true, use: async (name) => spaces[name]?.() ?? null };
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone && !matchMedia("(display-mode: standalone)").matches;
  window.chefAccount = {
    owner: !!me.owner, addToHome: ios,
    /** Opens a link on the server and returns { url, title, text }; the chef turns it into a recipe. */
    readUrl: (u) => post("/api/page", { url: u }),
    get installPrompt() { return deferredInstall ? async () => { const d = deferredInstall; deferredInstall = null; await d.prompt(); } : null; },
    logout: async () => { await db.out.flush(); await post("/api/logout", {}); db.out.forget(); await forget(); location.reload(); },
    remove: async () => { await post("/api/account/delete", {}); db.out.forget(); await forget(); location.reload(); },
  };
}

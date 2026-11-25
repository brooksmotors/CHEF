// Ons receptenboek — one small app, no framework. Routes live in the URL hash.
import { $, app, state, api, clientId, setUnauthorized } from "./js/core.js";
import { closeSheet } from "./js/ui.js";
import { refreshBadge } from "./js/shell.js";
import { renderList } from "./js/views/list.js";
import { renderRecipe } from "./js/views/recipe.js";
import { closeCook } from "./js/views/cook.js";
import { renderChef } from "./js/views/chef.js";
import { renderShopping, loadShopping } from "./js/views/shopping.js";
import "./js/timers.js";

// ---------- login ----------
function renderLogin(setup) {
  document.body.dataset.page = "login";
  app.innerHTML = `<div class="login"><form class="fade-in" novalidate>
    <img class="logo" src="/icon.svg" alt="" width="84" height="84">
    <h1>Ons receptenboek</h1>
    <p>Alleen voor ons tweeën.</p>
    ${setup ? `<p class="error">Nog geen accounts ingesteld (ACCOUNTS in Railway).</p>` : ""}
    <label class="field"><span>E-mail</span><input name="email" type="email" autocomplete="username" autocapitalize="none" required></label>
    <label class="field"><span>Wachtwoord</span><input name="password" type="password" autocomplete="current-password" required></label>
    <div class="error" id="login-error" aria-live="assertive"></div>
    <button class="btn primary block">Log in</button></form></div>`;
  const f = $("form", app);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $("button", f); btn.disabled = true;
    try {
      await api("/api/login", { json: { email: f.email.value, password: f.password.value } });
      await boot();
    } catch (err) { $("#login-error").textContent = err.message; btn.disabled = false; }
  };
}

// ---------- router ----------
const scrollMemory = {};
let lastHash = "", redrawShopping = null;
async function route() {
  if (!state.me) return renderLogin(state.setup);
  closeSheet(); closeCook();
  document.querySelector(".menu")?.remove();
  scrollMemory[lastHash] = scrollY;
  const h = location.hash || "#/recepten";
  lastHash = h; redrawShopping = null;
  const [, page, id] = h.split("/");
  if (page === "recept" && id) await renderRecipe(id);
  else if (page === "chef") await renderChef();
  else if (page === "boodschappen") { redrawShopping = renderShopping(); window.scrollTo(0, 0); loadShopping().then(() => redrawShopping?.()); }
  else { renderList(); requestAnimationFrame(() => window.scrollTo(0, scrollMemory[h] || 0)); }
}
addEventListener("hashchange", route);
setUnauthorized(() => { state.me = null; route(); });

// ---------- live updates from the other phone ----------
let source = null;
function listen() {
  source?.close();
  source = new EventSource("/api/events");
  source.onmessage = async (e) => {
    const { topic, cid } = JSON.parse(e.data);
    if (cid === clientId) return; // our own change
    const page = (location.hash || "#/recepten").split("/")[1];
    if (topic === "shopping") { await loadShopping(); refreshBadge(); if (page === "boodschappen") redrawShopping?.(); }
    if (topic === "recipes") {
      try { state.recipes = await api("/api/recipes"); } catch { return; }
      if (page === "recepten" && !document.querySelector(".sheet")) { const y = scrollY; renderList(); window.scrollTo(0, y); }
    }
  };
}
// Coming back to the app (phone unlocked, tab switched): catch up quietly.
document.addEventListener("visibilitychange", async () => {
  if (document.hidden || !state.me) return;
  if (source?.readyState === EventSource.CLOSED) listen();
  await loadShopping(); refreshBadge();
  if ((location.hash || "").startsWith("#/boodschappen")) redrawShopping?.();
});

const setOnline = () => document.body.classList.toggle("offline", !navigator.onLine);
addEventListener("online", setOnline); addEventListener("offline", setOnline); setOnline();

async function boot() {
  try { state.me = await api("/api/me"); }
  catch (e) {
    if (e.offline) { app.innerHTML = `<div class="login"><div class="empty"><h2>Geen verbinding</h2><p>Open de app opnieuw als je weer internet hebt.</p><button class="btn">Opnieuw</button></div></div>`; $("button", app).onclick = () => location.reload(); return; }
    state.me = null; state.setup = e.data?.setup; return renderLogin(state.setup);
  }
  try { [state.recipes, state.shopping] = await Promise.all([api("/api/recipes"), api("/api/shopping")]); } catch { /* shown empty; live updates fill it in */ }
  listen();
  route();
}
boot();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});

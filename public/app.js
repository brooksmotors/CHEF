// Chef, ons receptenboek — one small app, no framework. Runs as a Claude artifact:
// the data lives in the artifact's database, the chef is Claude.
import { LOGO_URL } from "./js/logo.js";
import { $, app, state, api } from "./js/core.js";
import { closeSheet } from "./js/ui.js";
import { refreshBadge, go, currentHash } from "./js/shell.js";
import { start, onChange, status, chefNotes } from "./js/backend.js";
import { renderList } from "./js/views/list.js";
import { renderRecipe } from "./js/views/recipe.js";
import { closeCook } from "./js/views/cook.js";
import { renderChef, stopTalking } from "./js/views/chef.js";
import { renderShopping } from "./js/views/shopping.js";
import "./js/timers.js";

// ---------- router ----------
const scrollMemory = {};
let lastHash = "", redrawShopping = null;
async function route() {
  if (!state.me) return;
  closeSheet(); closeCook(); stopTalking();
  document.querySelector(".menu")?.remove();
  scrollMemory[lastHash] = scrollY;
  const h = currentHash();
  lastHash = h; redrawShopping = null;
  const [, page, id] = h.split("/");
  if (page === "recept" && id) { await renderRecipe(id); window.scrollTo(0, 0); }
  else if (page === "chef") await renderChef();
  else if (page === "boodschappen") { redrawShopping = renderShopping(); window.scrollTo(0, 0); }
  else { renderList(); requestAnimationFrame(() => window.scrollTo(0, scrollMemory[h] || 0)); }
}
addEventListener("rb-route", route);
// Tiles are links, so they work with the keyboard; the route itself stays in memory.
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[data-go]");
  if (a) { e.preventDefault(); go(a.dataset.go); }
});

// ---------- live updates: the other phone, the other window ----------
onChange(async (topic) => {
  if (!state.me) return;
  const page = currentHash().split("/")[1];
  if (topic === "status") return setOnline();
  if (topic === "settings") { state.me.notes = chefNotes(); return; }
  if (topic === "shopping") { state.shopping = await api("/api/shopping"); refreshBadge(); if (page === "boodschappen") redrawShopping?.(); }
  if (topic === "recipes") {
    state.recipes = await api("/api/recipes");
    if (page === "recepten" && !document.querySelector(".sheet")) { const y = scrollY; renderList(); window.scrollTo(0, y); }
  }
});

const setOnline = () => document.body.classList.toggle("offline", !navigator.onLine || !status.fresh);
addEventListener("online", setOnline); addEventListener("offline", setOnline);

async function boot() {
  app.innerHTML = `<div class="login"><div class="empty boot"><img class="logo" alt="" width="84" height="84"><h2>Chef</h2><p class="cheffing">Wordt gecheft<span class="typing"><i></i><i></i><i></i></span></p></div></div>`;
  $(".logo", app).src = ICON;
  const me = await start();
  [state.recipes, state.shopping] = await Promise.all([api("/api/recipes"), api("/api/shopping")]);
  state.me = me;
  setOnline();
  route();
}
const ICON = LOGO_URL;
boot();

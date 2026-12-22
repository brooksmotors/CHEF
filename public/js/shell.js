// The frame around every page, built from the shared Brooks blocks (kit .app-shell):
// phone = .phone-top + the floating .hand-bar; Mac = the labelled .gside + .mac-bar. The window scrolls in both.
import { itemKey } from "./ingredients.js";
import { $, $$, app, state, icon, esc } from "./core.js";
import { hatImg } from "./logo.js";

const PLACES = [
  { id: "recepten", label: "Recepten", icon: "book" },
  { id: "chef", label: "Chef", icon: "chef" },
  { id: "boodschappen", label: "Boodschappen", icon: "cart" },
];

// Where you are lives in the browser's own history, not in the address: inside Claude only a plain #name survives there.
// So the browser's Back works, and a reload brings you back to the same page (and the same cooking step).
const HOME = "#/recepten";
const here = () => { try { return history.state?.chef ? history.state : null; } catch { return null; } };
let current = here()?.chef || HOME, depth = here()?.depth || 0;
const put = (how, state) => { try { history[how](state, ""); return true; } catch { return false; } };
try { history.scrollRestoration = "manual"; } catch { /* the page keeps its own place */ }
if (!here()) put("replaceState", { chef: current, depth });
const paint = () => dispatchEvent(new Event("rb-route"));
export const currentHash = () => current;
/** `cook`: open cook mode on that recipe right away, at that step. `look`: without losing the step you were at. */
export const go = (hash, cook = null, look = false) => {
  if (hash !== current) put("pushState", { chef: hash, depth: ++depth });
  current = hash;
  if (cook != null) setCookStep(cook, false, look);
  paint();
};
export const back = () => { if (depth > 0 && here()) return history.back(); current = HOME; depth = 0; put("replaceState", { chef: HOME, depth }); paint(); };

// Where you were in each recipe, also after closing the app: a look at the ingredients never costs you your step.
// After half a day it is another meal, and you start at the beginning.
const PLACE = "rb_cook", STILL_COOKING = 6 * 3600_000;
let places = {};
try { places = JSON.parse(localStorage.getItem(PLACE) || "{}"); } catch { /* start clean */ }
const keepPlace = (hash, step, done) => { places[hash] = { step, done, at: Date.now() }; try { localStorage.setItem(PLACE, JSON.stringify(places)); } catch { /* private mode */ } };
const cookingNow = (hash) => !!places[hash] && !places[hash].done && Date.now() - places[hash].at < STILL_COOKING;
/** The step you left this recipe at; 0 = from the start. */
export const cookPlace = (hash = current) => (cookingNow(hash) ? places[hash].step : 0);
/** Written in the log as made: off the stove. */
export const offTheStove = (hash) => { if (places[hash]) keepPlace(hash, 0, true); };
/** The recipes on the stove (past their first step), the last one you touched first: [{ hash, step }]. */
export const onTheStove = () => Object.entries(places).filter(([h, p]) => p.step > 0 && cookingNow(h)).sort((a, b) => b[1].at - a[1].at).map(([hash, p]) => ({ hash, step: p.step }));
export { cookingNow };

/** Cook mode lies on top of a recipe: Back closes it, and a reload opens it again at the same step. */
export const cookStep = () => here()?.cook ?? null;
export const onlyLooking = () => !!here()?.look;
export function setCookStep(step, done = false, look = false) {
  if (!look) keepPlace(current, done ? 0 : step, done);
  if (cookStep() == null) put("pushState", { chef: current, depth: ++depth, cook: step, look });
  else put("replaceState", { ...here(), cook: step, look });
}
export const leaveCook = () => { if (cookStep() != null) history.back(); };
addEventListener("popstate", (e) => {
  const to = e.state?.chef || HOME, same = to === current;
  current = to; depth = e.state?.depth || 0;
  if (same && e.state?.cook == null) dispatchEvent(new Event("rb-cook-closed")); else paint();
});

/** Mac = the wide window of the kit (48rem wide and 500 high); below that the phone shape. */
export const isMac = () => matchMedia("(width >= 48rem) and (height >= 500px)").matches;

// The same thing from two dishes is one row on the list, so it counts once.
const openCount = () => new Set(state.shopping.filter((s) => !s.checked).map((s) => `${s.aisle}|${itemKey(s.name)}`)).size;
const countHtml = () => { const n = openCount(); return n ? `<span class="place-count" aria-label="${n} nog te halen">${n}</span>` : ""; };

/** Update the number on Boodschappen without redrawing the page. */
export function refreshBadge() {
  $$(".place-count").forEach((b) => b.remove());
  $$('[data-place="boodschappen"] .place-slot').forEach((el) => el.insertAdjacentHTML("beforeend", countHtml()));
}

// A button in the top row, drawn once for the phone and once for the Mac; both carry data-act.
const actHtml = (a) => {
  if (a.text) return `<button class="btn btn-sm btn-accent" data-act="${a.id}">${esc(a.label)}</button>`;
  return `<button class="round-btn round-bar${a.face ? " face" : ""}" data-act="${a.id}" aria-label="${esc(a.label)}" title="${esc(a.label)}"${a.on == null ? "" : ` aria-pressed="${a.on}"`}>${a.face || icon(a.icon, "", !!a.on)}</button>`;
};

/**
 * shell("recepten", html, { title, back, quiet, actions: [{ id, label, icon | face | text, on }] })
 * `back` puts the one Back button in the top row. `quiet`: the page shows this title itself, large; the
 * top row repeats it only once that has scrolled away.
 */
export function shell(active, inner, { page = active, title = "", back: hasBack = false, quiet = false, actions = [] } = {}) {
  document.body.dataset.page = page;
  window.onscroll = null;
  const acts = actions.map(actHtml).join("");
  const isHere = (t) => (t.id === active ? 'aria-current="page"' : "");
  const slot = (t) => (t.id === "boodschappen" ? countHtml() : "");
  // Chef is the eye-catcher: his own black button with the orange hat, on every screen.
  const sign = (t) => (t.id === "chef" ? hatImg() : icon(t.icon));
  const sideRow = (t) => `<a class="gside-row${t.id === "chef" ? " chef-place" : ""}" href="#${t.id}" data-place="${t.id}" ${isHere(t)}>${sign(t)}<span class="gside-label">${t.label}</span><span class="place-slot">${slot(t)}</span></a>`;
  const tab = (t) => `<a class="hand-tab${t.id === active ? " hand-tab-on" : ""}${t.id === "chef" ? " chef-place" : ""}" href="#${t.id}" data-place="${t.id}" ${isHere(t)}><span class="hand-tab-sign place-slot">${sign(t)}${slot(t)}</span><span class="hand-tab-word">${t.label}</span></a>`;
  const row = `${hasBack ? `<button class="round-btn round-nav" data-back aria-label="Terug" title="Terug">${icon("back")}</button>` : ""}${quiet ? `<div class="top-name" aria-hidden="true">${esc(title)}</div>` : `<h1>${esc(title)}</h1>`}${acts}`;
  const top = `<header class="phone-top page-top">${row}</header>
      <header class="mac-bar page-top">${row}</header>`;
  app.innerHTML = `<div class="app-shell">
    <aside class="gside"><div class="gside-name">Chef</div><nav class="gside-places" aria-label="Hoofdmenu">${PLACES.map(sideRow).join("")}</nav></aside>
    <main class="app-main" id="main">${top}<div class="page">${inner}</div></main></div>
    <div class="dock"><nav class="hand-bar" aria-label="Hoofdmenu">${PLACES.map(tab).join("")}</nav></div>`;
  $$("[data-place]", app).forEach((b) => (b.onclick = (e) => { // the place you are in already: to the top, as on every iPhone
    e.preventDefault(); const to = `#/${b.dataset.place}`; if (to === current) scrollTo({ top: 0, behavior: "smooth" }); else go(to);
  }));
  $$("[data-back]", app).forEach((b) => (b.onclick = () => back()));
  const big = quiet && $("h1", app);
  if (big) { const on = () => document.body.classList.toggle("past-title", big.getBoundingClientRect().bottom < 60); on(); window.onscroll = on; }
}

/** Bind a top-row button (the phone's and the Mac's copy). The handler gets the pressed button. */
export const onAct = (id, fn) => $$(`[data-act="${id}"]`, app).forEach((b) => (b.onclick = () => fn(b)));
/** Show or hide a top-row button. */
export const showAct = (id, on) => $$(`[data-act="${id}"]`, app).forEach((b) => (b.hidden = !on));

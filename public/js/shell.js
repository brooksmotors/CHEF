// The frame around every page: tab bar on the phone, sidebar on the Mac.
import { $, $$, app, state, icon, toast } from "./core.js";
import { dictation } from "./backend.js";
import { logoImg } from "./logo.js";

const TABS = [
  { id: "recepten", label: "Recepten", icon: "book" },
  { id: "chef", label: "Chef", icon: "chef" },
  { id: "boodschappen", label: "Boodschappen", icon: "cart" },
];

// Routes live in memory: inside Claude only a plain #name survives in the address.
let current = "#/recepten";
const trail = [];
export const currentHash = () => current;
export const go = (hash) => { if (hash !== current) { trail.push(current); if (trail.length > 50) trail.shift(); } current = hash; dispatchEvent(new Event("rb-route")); };
export const back = () => { current = trail.pop() || "#/recepten"; dispatchEvent(new Event("rb-route")); };

const badgeHtml = () => {
  const open = new Set(state.shopping.filter((s) => !s.checked).map((s) => `${s.aisle}|${s.name.trim().toLowerCase()}`)).size; // same thing from two dishes is one row
  return open ? `<span class="tab-count" aria-label="${open} nog te halen">${open}</span>` : "";
};

/** Update the number on the shopping tab without redrawing the page. */
export function refreshBadge() {
  const tab = $('[data-tab="boodschappen"]');
  if (!tab) return;
  $(".badge", tab)?.remove();
  tab.insertAdjacentHTML("beforeend", badgeHtml());
}

export function shell(active, inner, { page = active } = {}) {
  document.body.dataset.page = page;
  app.innerHTML = `<div class="shell">
    <nav class="tabbar" aria-label="Hoofdmenu">${TABS.map((t) => `<button class="tab" data-tab="${t.id}" ${t.id === active ? 'aria-current="page"' : ""}>${icon(t.icon)}<span>${t.label}</span>${t.id === "boodschappen" ? badgeHtml() : ""}</button>`).join("")}</nav>
    <main class="main" id="main">${inner}</main></div>`;
  $$("[data-tab]", app).forEach((b) => (b.onclick = () => go(`#/${b.dataset.tab}`)));
  // The chef is one tap away everywhere. Where the microphone works, he listens at once.
  if (active !== "chef" && state.me?.ai) {
    const fab = document.createElement("button");
    fab.className = "chef-fab"; fab.setAttribute("aria-label", "Praat met de chef");
    fab.innerHTML = `${logoImg()}<span>Chef</span>`;
    fab.onclick = () => {
      const m = currentHash().match(/^#\/recept\/(.+)$/), r = m && state.recipes.find((x) => String(x.id) === m[1]);
      if (r) state.chefContext = { id: r.id, title: r.title };
      const d = dictation();
      if (d) {
        // Must start inside this tap; the chef screen picks the session up.
        state.autoTalk = true;
        d.start({ language: "nl" }).catch((e) => { state.autoTalk = false; dispatchEvent(new Event("rb-talk-failed")); if (e?.code === "not_granted") toast("Inspreken staat uit voor deze app. Typen kan wel."); });
      }
      go("#/chef");
    };
    $(".shell", app).append(fab);
  }
  const bar = $(".topbar", app);
  if (bar) { const on = () => bar.classList.toggle("scrolled", scrollY > 24); on(); window.onscroll = on; } else window.onscroll = null;
}

// The frame around every page: tab bar on the phone, sidebar on the Mac.
import { $, $$, app, state, icon } from "./core.js";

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
  const open = state.shopping.filter((s) => !s.checked).length;
  return open ? `<span class="badge" aria-label="${open} nog te halen">${open}</span>` : "";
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
  const bar = $(".topbar", app);
  if (bar) { const on = () => bar.classList.toggle("scrolled", scrollY > 24); on(); window.onscroll = on; } else window.onscroll = null;
}

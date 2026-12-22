// Sheets, menus and questions. The pieces are the shared ones (brooksSheet, brooksConfirm, .menu-pop);
// this file only adds what Chef needs around them: one at a time, a saved line, a field in focus.
import { $, esc, icon } from "./core.js";

let current = null;
export const closeSheet = () => current?.close();

/**
 * openSheet({ title, left, body, onClose, focus }) -> { close, body, scroller, saved }
 * `left` is the word on the close button: "Klaar" when everything saves itself, "Annuleer" when the sheet asks for something.
 */
export function openSheet({ title, left = "Annuleer", body, onClose, focus = false }) {
  current?.close();
  const s = globalThis.brooksSheet({ title, content: body, close: left, onClose: () => { if (current === api) current = null; onClose?.(); } });
  const saved = document.createElement("div");
  saved.className = "sheet-saved"; saved.setAttribute("role", "status");
  $(".sheet-head", s.el).append(saved);
  const api = { close: s.close, body, scroller: s.body, saved };
  current = api;
  if (focus) setTimeout(() => $("input, textarea", s.body)?.focus({ preventScroll: true }), 340);
  return api;
}

/** A menu beside the button that opened it. Arrow keys move, Escape closes and gives the focus back. */
export function openMenu(anchor, items) {
  closeMenu();
  const list = items.filter(Boolean), r = anchor.getBoundingClientRect();
  const m = document.createElement("div");
  m.className = "menu-pop"; m.setAttribute("role", "menu");
  m.innerHTML = list.map((it, i) => it.header
    ? `<div class="menu-head">${esc(it.header)}</div>`
    : `<button class="menu-row${it.danger ? " menu-danger" : ""}" role="menuitem" data-i="${i}">${icon(it.icon)}<span>${esc(it.label)}</span></button>`).join("");
  document.body.append(m);
  const below = r.bottom + m.offsetHeight + 16 < innerHeight, right = r.left > innerWidth / 2;
  m.style[below ? "top" : "bottom"] = `${below ? r.bottom + 8 : innerHeight - r.top + 8}px`;
  m.style[right ? "right" : "left"] = `${Math.max(8, right ? innerWidth - r.right : r.left)}px`;
  const rows = [...m.querySelectorAll("button")];
  const shut = () => { document.removeEventListener("pointerdown", off, true); document.removeEventListener("keydown", key, true); m.remove(); };
  // A tap beside the menu only closes it: the row underneath does not open as well.
  const off = (e) => {
    if (m.contains(e.target)) return;
    const eat = (c) => { c.preventDefault(); c.stopPropagation(); };
    document.addEventListener("click", eat, { capture: true, once: true }); setTimeout(() => document.removeEventListener("click", eat, true), 600);
    shut();
  };
  const key = (e) => {
    if (e.key === "Escape") { e.stopPropagation(); shut(); anchor.focus(); }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      rows[(rows.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length].focus();
    }
  };
  m.shut = shut;
  document.addEventListener("pointerdown", off, true); document.addEventListener("keydown", key, true);
  m.onclick = (e) => { const b = e.target.closest("button"); if (!b) return; shut(); list[b.dataset.i].run(); };
  rows[0]?.focus({ preventScroll: true });
}
export const closeMenu = () => $(".menu-pop")?.shut?.();

/** Only for what cannot be undone. */
export async function confirmDanger({ title, text, action, onConfirm }) {
  if (await globalThis.brooksConfirm({ title, message: text, ok: action, danger: true })) await onConfirm();
}

/** A stepper: − 2 personen +. Bind with bindStepper(box, (d) => ...). */
export const stepperHtml = (value, { less = "Minder", more = "Meer" } = {}) =>
  `<div class="stepper"><button class="hit" data-less aria-label="${esc(less)}">${icon("minus")}</button><span class="stepper-value" aria-live="polite">${esc(value)}</span><button class="hit" data-moreof aria-label="${esc(more)}">${icon("plus")}</button></div>`;
export function bindStepper(box, step) {
  $("[data-less]", box).onclick = () => step(-1);
  $("[data-moreof]", box).onclick = () => step(1);
}

// Cmd+[ / Ctrl+[ presses the visible Back button (Apple HIG, Brooks navigation rules)
document.addEventListener("keydown", (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.key !== "[") return;
  const b = [...document.querySelectorAll("[data-back]")].find((x) => x.offsetParent !== null);
  if (b) { e.preventDefault(); b.click(); }
});

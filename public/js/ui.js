// Sheets, menus and confirmations. A sheet rises from the bottom, follows the
// finger while you drag it, and leaves the way it came.
import { $, esc, icon } from "./core.js";
import { spring, project, rubberband, velocityTracker, reducedMotion } from "./motion.js";

const isWide = () => matchMedia("(min-width: 900px) and (min-height: 500px)").matches;

let current = null;
export const closeSheet = () => current?.close();

export function openSheet({ title, left = "Annuleer", right = "", body, onRight, onClose, focus = false }) {
  current?.close(true);
  const root = $("#sheet-root");
  const wrap = document.createElement("div");
  wrap.innerHTML = `<div class="scrim"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-drag"><div class="grab"></div>
        <div class="sheet-head"><button class="link" data-left>${esc(left)}</button><h2>${esc(title)}</h2>
          ${right ? `<button class="link strong" data-right>${esc(right)}</button>` : `<span class="saved" aria-live="polite"></span>`}</div></div>
      <div class="sheet-body"></div>
    </div>`;
  root.append(wrap);
  const sheet = $(".sheet", wrap), scrim = $(".scrim", wrap);
  $(".sheet-body", wrap).append(body);
  const prevFocus = document.activeElement;
  const wide = isWide();
  let closed = false;

  // Phone: position is a spring in pixels from the resting place (0 = open).
  const height = () => sheet.offsetHeight;
  const pos = spring((y) => {
    sheet.style.transform = `translateY(${y}px)`;
    scrim.style.opacity = String(Math.max(0, Math.min(1, 1 - y / height())));
  }, { value: 0, damping: 1, response: 0.38 });

  if (wide) requestAnimationFrame(() => { sheet.classList.add("open"); scrim.classList.add("open"); });
  else if (reducedMotion()) { sheet.classList.add("fade"); requestAnimationFrame(() => { sheet.classList.add("open"); scrim.style.opacity = "1"; }); }
  else { pos.set(height()); pos.to(0); }

  const remove = () => wrap.remove();
  const close = (instant = false, velocity = 0) => {
    if (closed) return; closed = true;
    if (current === api) current = null;
    document.removeEventListener("keydown", onKey);
    onClose?.();
    if (instant === true) remove();
    else if (wide || reducedMotion()) { sheet.classList.remove("open"); scrim.classList.remove("open"); scrim.style.opacity = "0"; setTimeout(remove, 260); }
    else pos.to(height() + 20, { velocity, damping: 1, response: 0.32 }).then(remove);
    prevFocus?.focus?.({ preventScroll: true });
  };
  const onKey = (e) => {
    if (e.key === "Escape") close();
    if (e.key === "Tab") { // keep focus inside the sheet
      const f = [...sheet.querySelectorAll("button, input, textarea, select, a[href], [tabindex]")].filter((el) => !el.disabled && el.offsetParent);
      if (!f.length) return;
      const first = f[0], last = f.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  document.addEventListener("keydown", onKey);
  scrim.addEventListener("click", () => close());
  $("[data-left]", wrap).onclick = () => close();
  if (onRight) $("[data-right]", wrap).onclick = () => onRight(close);

  // Drag the handle or header: 1:1 with the finger, rubber band upward, flick to close.
  if (!wide) {
    const zone = $(".sheet-drag", wrap), track = velocityTracker();
    let startY = null, startPos = 0, dragging = false;
    zone.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button") || closed) return;
      startY = e.clientY; startPos = pos.value; dragging = false; track.reset(); track.add(0, e.clientY, e.timeStamp);
      zone.setPointerCapture(e.pointerId);
    });
    zone.addEventListener("pointermove", (e) => {
      if (startY == null) return;
      const dy = e.clientY - startY;
      if (!dragging && Math.abs(dy) < 6) return;
      dragging = true; track.add(0, e.clientY, e.timeStamp);
      const y = startPos + dy;
      pos.set(y < 0 ? -rubberband(-y, height(), 0.25) : y);
    });
    const up = () => {
      if (startY == null) return; startY = null;
      if (!dragging) return;
      const vy = track.get().y, rest = pos.value + project(vy, 0.99);
      if (vy > -200 && rest > height() * 0.45) close(false, vy);
      else pos.to(0, { velocity: vy, damping: vy < -200 || pos.value < 0 ? 1 : 0.85, response: 0.32 });
    };
    zone.addEventListener("pointerup", up); zone.addEventListener("pointercancel", up);
  }

  if (focus) setTimeout(() => $("input, textarea", sheet)?.focus({ preventScroll: true }), wide ? 60 : 420);
  const api = { close, sheet, body, saved: $(".saved", wrap), right: $("[data-right]", wrap) };
  current = api;
  return api;
}

/** A menu that grows out of the button that opened it, and shrinks back into it. */
export function openMenu(anchor, items) {
  document.querySelector(".menu")?.remove();
  const r = anchor.getBoundingClientRect();
  const m = document.createElement("div");
  m.className = "menu"; m.setAttribute("role", "menu");
  const below = r.bottom + 260 < innerHeight || r.top < 260;
  const right = r.left > innerWidth / 2;
  m.style[below ? "top" : "bottom"] = `${below ? r.bottom + 8 : innerHeight - r.top + 8}px`;
  m.style[right ? "right" : "left"] = `${Math.max(8, right ? innerWidth - r.right : r.left)}px`;
  m.style.transformOrigin = `${below ? "top" : "bottom"} ${right ? "right" : "left"}`;
  m.innerHTML = items.filter(Boolean).map((it, i) => it.header
    ? `<div class="menu-head">${esc(it.header)}</div>`
    : `<button role="menuitem" data-i="${i}" class="${it.danger ? "danger" : ""}"><span>${esc(it.label)}</span>${icon(it.icon)}</button>`).join("");
  const list = items.filter(Boolean);
  document.body.append(m);
  const shut = () => {
    document.removeEventListener("pointerdown", off, true); document.removeEventListener("keydown", key);
    m.classList.add("leaving"); setTimeout(() => m.remove(), 160);
  };
  const off = (e) => { if (!m.contains(e.target)) shut(); };
  const key = (e) => {
    if (e.key === "Escape") { shut(); anchor.focus(); }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const b = [...m.querySelectorAll("button")], i = b.indexOf(document.activeElement);
      b[(i + (e.key === "ArrowDown" ? 1 : -1) + b.length) % b.length].focus();
    }
  };
  setTimeout(() => document.addEventListener("pointerdown", off, true));
  document.addEventListener("keydown", key);
  m.onclick = (e) => { const b = e.target.closest("button"); if (!b) return; shut(); list[b.dataset.i].run(); };
  $("button", m)?.focus({ preventScroll: true });
}

export function confirmSheet({ title, text, action, onConfirm }) {
  const body = document.createElement("div");
  body.innerHTML = `<p class="sheet-text">${esc(text)}</p><button class="btn block btn-danger">${esc(action)}</button>`;
  const s = openSheet({ title, body });
  $("button", body).onclick = async () => { s.close(); await onConfirm(); };
}

// Cmd+[ / Ctrl+[ presses the visible Back button (Apple HIG, Brooks navigation rules)
document.addEventListener("keydown", (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.key !== "[") return;
  const b = [...document.querySelectorAll("[data-back]")].find((x) => x.offsetParent !== null);
  if (b) { e.preventDefault(); b.click(); }
});

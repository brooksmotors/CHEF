// Small shared toolkit: DOM helpers, state, API calls, icons, toast.
import "../../brooks/brooks-icons.js"; // zet globalThis.brooksIcon + BROOKS_ICONS
import "../../brooks/brooks-ui.js"; // zet brooksSheet, brooksConfirm, brooksProgress, brooksCopy
export const $ = (sel, el = document) => el.querySelector(sel);
export const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
export const app = $("#app");

export const state = {
  me: null, recipes: [], shopping: [], chat: null,
  moment: "", fav: false, origin: "", diet: [], q: "", chefContext: null, setup: false,
};

// ---------- icons (SF Symbols-like, drawn inline) ----------
const I = {
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/>',
  chef: '<g fill="currentColor" stroke="none"><circle cx="7.3" cy="9.4" r="3.5"/><circle cx="16.7" cy="9.4" r="3.5"/><circle cx="12" cy="7.2" r="4.3"/></g><path d="M8.4 12.2v5.2h7.2v-5.2"/><path d="M9.8 14.2v1.4M12 13.6v2.6M14.2 14.2v1.4" stroke-width="1.5"/><path d="M8.4 20.2h7.2"/>',
  cart: '<path d="M3 4h2.2l2.3 11.2a1.5 1.5 0 0 0 1.5 1.3h8.7a1.5 1.5 0 0 0 1.5-1.2L21 8H6"/><circle cx="9.5" cy="20.5" r="1.3"/><circle cx="17.5" cy="20.5" r="1.3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="M15 4.5 7.5 12l7.5 7.5"/>',
  next: '<path d="M9 4.5 16.5 12 9 19.5"/>',
  more: '<circle cx="5.5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="18.5" cy="12" r="1.4" fill="currentColor"/>',
  heart: '<path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 4 4.5 7.3 4.5c2 0 3.6 1.1 4.7 2.8 1.1-1.7 2.7-2.8 4.7-2.8 3.3 0 5.7 3.1 4.5 6.6-1.7 4.8-9.2 9.4-9.2 9.4z"/>',
  star: '<path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  up: '<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4M9.5 3h5M12 3v3"/>',
  pin: '<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  photo: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="8.5" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/>',
  camera: '<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2.5h6L16.5 7h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="12.8" r="3.3"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  trash: '<path d="M4 6.5h16M9.5 6.5V4h5v2.5M6 6.5l1 13.5h10l1-13.5"/>',
  share: '<path d="M12 3.5v12M7.5 8 12 3.5 16.5 8"/><path d="M6 11H5v10h14V11h-1"/>',
  sparkle: '<path d="M12 3.5 13.8 10.2 20.5 12l-6.7 1.8L12 20.5l-1.8-6.7L3.5 12l6.7-1.8z"/>',
  glass: '<path d="M5 4h14l-7 8zM12 12v8M8 20h8"/>',
  fork: '<path d="M7 3v7a2.5 2.5 0 0 0 5 0V3M9.5 3v18M17 21V3c-2.2 1.2-3.5 4-3.5 7.5 0 1.8 1.2 2.6 3.5 2.6"/>',
  cup: '<path d="M5 8h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM17 9.5h1.5a2.5 2.5 0 0 1 0 5H17M8 3.5v2M11.5 3.5v2"/>',
  cake: '<path d="M4 20h16v-7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2zM4 15.5c1.3 0 1.3 1 2.7 1s1.3-1 2.6-1 1.4 1 2.7 1 1.3-1 2.7-1 1.3 1 2.6 1 1.4-1 2.7-1M12 11V7.5M12 4.2v.1"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  pause: '<path d="M9 6v12M15 6v12"/>',
  list: '<path d="M9 7h11M9 12h11M9 17h11"/><circle cx="4.5" cy="7" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="17" r="1" fill="currentColor"/>',
  person: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c.9-3.8 3.9-5.5 7.5-5.5s6.6 1.7 7.5 5.5"/>',
  logout: '<path d="M14 4.5H6.5A1.5 1.5 0 0 0 5 6v12a1.5 1.5 0 0 0 1.5 1.5H14M10.5 12H21M17.5 8.5 21 12l-3.5 3.5"/>',
  bowl: '<path d="M3.5 11.5h17a8.5 8.5 0 0 1-17 0zM8.5 20.5h7M9 8c0-1.6 1.4-1.6 1.4-3.2M13.6 8c0-1.6 1.4-1.6 1.4-3.2"/>',
  cookie: '<path d="M20.5 12.6A8.5 8.5 0 1 1 11.4 3.5a3.4 3.4 0 0 0 4.2 4.1 3.4 3.4 0 0 0 4.9 5z"/><circle cx="9" cy="10" r=".9" fill="currentColor"/><circle cx="13.5" cy="15.5" r=".9" fill="currentColor"/><circle cx="8.5" cy="15" r=".9" fill="currentColor"/>',
  wave: '<path d="M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4"/>',
  speaker: '<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  again: '<path d="M20 11a8 8 0 0 0-14.3-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14.3 4L20 15M20 20v-5h-5"/>',
  offline: '<path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 4-2.4M19 13a10 10 0 0 0-5-2.7M2 9.5A15 15 0 0 1 6.5 6.6M22 9.5a15 15 0 0 0-11-4"/><circle cx="12" cy="20" r="1" fill="currentColor"/>',
};
// Gedeelde getekende iconen (brooks/brooks-icons.js, uit ai-rules) waar Chef er een heeft; de rest (keuken, offline) blijft eigen tekening.
const SHARED = {"book": "Book", "cart": "Cart", "plus": "Plus", "back": "ChevronLeft", "next": "ChevronRight", "more": "Ellipsis", "heart": "Heart", "star": "Star", "search": "Search", "mic": "Mic", "check": "Check", "x": "Close", "clock": "Clock", "timer": "Timer", "pin": "MapPin", "photo": "ImageIcon", "camera": "Camera", "pencil": "Pencil", "trash": "Trash", "share": "Share", "sparkle": "Sparkles", "sun": "Sun", "link": "LinkIcon", "play": "Play", "list": "ListIcon", "person": "UserIcon", "logout": "LogOut", "wave": "Waveform", "minus": "Minus", "up": "ArrowUp", "undo": "Undo", "copy": "Copy"};
export const icon = (n, label, filled = false) => {
  const shared = SHARED[n];
  if (shared && !filled && globalThis.BROOKS_ICONS[shared]) {
    const svg = globalThis.brooksIcon(shared, { size: 24 });
    return label ? svg.replace('aria-hidden="true"', `role="img" aria-label="${label}"`) : svg;
  }
  return ownIcon(n, label, filled);
};
const ownIcon = (n, label, filled = false) =>
  `<svg viewBox="0 0 24 24" fill="${filled ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${I[n]}</svg>`;

import { momentOf } from "./moments.js";

// ---------- helpers ----------
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const hue = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
export const haptic = (ms = 8) => { try { navigator.vibrate?.(ms); } catch { /* not supported */ } };
/** The chef is at work: the shared loader and our own word for it. */
export const cheffing = () => `${globalThis.brooksProgress({ size: "small" })}<span role="status">Wordt gecheft</span>`;
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const MONTHS = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
/** SQLite UTC timestamp -> "vandaag", "gisteren", "12 nov", "3 mrt 2025". */
export function niceDate(sql) {
  if (!sql) return "";
  const d = new Date(sql.replace(" ", "T") + "Z"), now = new Date();
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  if (days <= 0) return "vandaag";
  if (days === 1) return "gisteren";
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? " " + d.getFullYear() : ""}`;
}

export const kindIcon = (r) => {
  const c = `${r.category} ${r.tags?.join(" ") || ""}`.toLowerCase();
  if (/koffie|thee|chocolademelk/.test(c)) return "cup";
  return momentOf(r).icon;
};

export { api, ApiError } from "./backend.js";
import { dictation } from "./backend.js";

let toastTimer;
/** toast("Verwijderd", { action: "Zet terug", run }) */
export function toast(msg, { action, run, ms = 2400 } = {}) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action)}</button>` : ""}`;
  if (action) $("button", t).onclick = () => { t.classList.remove("show"); run(); };
  t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), action ? 5000 : ms);
}

globalThis.chToast = toast; // the feedback script (public/feedback.js) says its thanks through the same message

// Light markdown for chef answers: paragraphs, **bold**, numbered and bullet lists.
export function md(text) {
  const lines = esc(text).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").split("\n");
  let html = "", list = null;
  const close = () => { if (list) { html += `</${list}>`; list = null; } };
  for (const raw of lines) {
    const line = raw.trim();
    const ol = line.match(/^\d+[.)]\s+(.*)/), ul = line.match(/^[-•*]\s+(.*)/), h = line.match(/^#{1,4}\s+(.*)/);
    if (ol || ul) {
      const tag = ol ? "ol" : "ul";
      if (list !== tag) { close(); html += `<${tag}>`; list = tag; }
      html += `<li>${(ol || ul)[1]}</li>`;
    } else if (!line) close();
    else if (h) { close(); html += `<p><strong>${h[1]}</strong></p>`; }
    else { close(); html += `<p>${line}</p>`; }
  }
  close();
  return html;
}

// ---------- speech (dictate instead of type) ----------
// Claude holds the microphone and hands over the words; one field listens at a time.
let micTarget = null, micWired = false;
function wireMic(d) {
  if (micWired) return; micWired = true;
  const show = (extra = "") => { if (!micTarget) return; micTarget.field.value = micTarget.base + extra; micTarget.field.dispatchEvent(new Event("input", { bubbles: true })); };
  d.onPartial(({ text }) => show(text));
  d.onFinal(({ text }) => { if (!micTarget) return; micTarget.base = micTarget.base ? micTarget.base + text : text.trimStart(); show(); });
  d.onState(({ state: st }) => {
    if (!micTarget) return;
    const on = st === "listening" || st === "starting";
    micTarget.btn.classList.toggle("listening", on); micTarget.btn.setAttribute("aria-pressed", String(on));
    if (st === "idle") micTarget = null;
  });
}
export function attachMic(btn, field) {
  const d = dictation();
  if (!d) { btn.hidden = true; return; }
  wireMic(d);
  btn.addEventListener("click", () => {
    if (micTarget?.btn === btn) { d.stop().catch(() => {}); return; }
    if (micTarget) { micTarget.btn.classList.remove("listening"); micTarget.btn.setAttribute("aria-pressed", "false"); }
    micTarget = { btn, field, base: field.value.trimEnd() };
    haptic();
    d.start({ language: "nl" }).catch((e) => {
      if (micTarget?.btn === btn) micTarget = null;
      btn.classList.remove("listening"); btn.setAttribute("aria-pressed", "false");
      if (e?.code === "not_granted") toast("Inspreken staat uit voor deze app."); else if (e?.code === "unavailable") btn.hidden = true;
    });
  });
}

/**
 * Shrink a photo in the browser before upload (max 2400 px, JPEG). Faster on
 * mobile data, and it turns iPhone HEIC photos into something every server reads.
 */
export async function shrinkPhoto(file, max = 2400) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 3_000_000 && /jpe?g|png|webp/i.test(file.type)) return file;
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.88));
    return blob ? new File([blob], "foto.jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}

export function pickFile(capture = false) {
  return new Promise((resolve) => {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
    if (capture) inp.capture = "environment";
    inp.onchange = () => resolve(inp.files[0] || null);
    inp.click();
  });
}

export const replaceRecipe = (u) => {
  const i = state.recipes.findIndex((x) => x.id === u.id);
  if (i >= 0) state.recipes[i] = u; else state.recipes.unshift(u);
  return u;
};

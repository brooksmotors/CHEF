// Ons receptenboek — one small app, no framework. Routes live in the URL hash.
const $ = (sel, el = document) => el.querySelector(sel);
const app = $("#app");
const state = { me: null, recipes: [], shopping: [], chat: null, filter: "alles", q: "" };

// ---------- icons (SF Symbols-like, drawn inline) ----------
const I = {
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/>',
  chef: '<path d="M7 14.5V20h10v-5.5M6.5 14.5a4 4 0 0 1-.6-7.9 6 6 0 0 1 12.2 0 4 4 0 0 1-.6 7.9z"/><path d="M7 17h10"/>',
  cart: '<path d="M3 4h2.2l2.3 11.2a1.5 1.5 0 0 0 1.5 1.3h8.7a1.5 1.5 0 0 0 1.5-1.2L21 8H6"/><circle cx="9.5" cy="20.5" r="1.3"/><circle cx="17.5" cy="20.5" r="1.3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="M15 4.5 7.5 12l7.5 7.5"/>',
  more: '<circle cx="5.5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="18.5" cy="12" r="1.4" fill="currentColor"/>',
  heart: '<path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 4 4.5 7.3 4.5c2 0 3.6 1.1 4.7 2.8 1.1-1.7 2.7-2.8 4.7-2.8 3.3 0 5.7 3.1 4.5 6.6-1.7 4.8-9.2 9.4-9.2 9.4z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  up: '<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  pin: '<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  people: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19.5c.6-3.3 3-5 6-5s5.4 1.7 6 5M16 5.2a3 3 0 0 1 0 5.6M18 14.8c1.6.6 2.7 2.2 3 4.7"/>',
  photo: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="8.5" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  trash: '<path d="M4 6.5h16M9.5 6.5V4h5v2.5M6 6.5l1 13.5h10l1-13.5"/>',
  share: '<path d="M12 3.5v12M7.5 8 12 3.5 16.5 8"/><path d="M6 11H5v10h14V11h-1"/>',
  sparkle: '<path d="M12 3.5 13.8 10.2 20.5 12l-6.7 1.8L12 20.5l-1.8-6.7L3.5 12l6.7-1.8z"/>',
  glass: '<path d="M5 4h14l-7 8zM12 12v8M8 20h8"/>',
};
const icon = (n, label) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${I[n]}</svg>`;

// ---------- helpers ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmtNum = (n) => {
  const r = Math.round(n * 100) / 100;
  const frac = { 0.25: "¼", 0.5: "½", 0.75: "¾" }[Math.round((r % 1) * 100) / 100];
  if (frac && r < 10) return (Math.floor(r) || "") + frac;
  return String(r).replace(".", ",");
};
const gradient = (s) => {
  let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `linear-gradient(135deg, hsl(${h} 62% 58%), hsl(${(h + 40) % 360} 70% 45%))`;
};

async function api(path, opts = {}) {
  const init = { credentials: "same-origin", ...opts, headers: { ...(opts.headers || {}) } };
  if (opts.json !== undefined) { init.body = JSON.stringify(opts.json); init.headers["Content-Type"] = "application/json"; init.method ||= "POST"; }
  const res = await fetch(path, init);
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.includes("/login") && !path.endsWith("/me")) { state.me = null; route(); }
  if (!res.ok) throw Object.assign(new Error(data.error || "Er ging iets mis."), { data, status: res.status });
  return data;
}

let toastTimer;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
}

// Light markdown for chef answers: paragraphs, **bold**, numbered and bullet lists.
function md(text) {
  const lines = esc(text).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").split("\n");
  let html = "", list = null;
  const close = () => { if (list) { html += `</${list}>`; list = null; } };
  for (const raw of lines) {
    const line = raw.trim();
    const ol = line.match(/^\d+[.)]\s+(.*)/), ul = line.match(/^[-•*]\s+(.*)/);
    if (ol || ul) {
      const tag = ol ? "ol" : "ul";
      if (list !== tag) { close(); html += `<${tag}>`; list = tag; }
      html += `<li>${(ol || ul)[1]}</li>`;
    } else if (!line) close();
    else { close(); html += `<p>${line}</p>`; }
  }
  close();
  return html;
}

// Ingredient lines <-> objects, for the edit form ("200 g bloem, gezeefd").
const UNITS = "g|gr|gram|kg|mg|ml|cl|dl|l|liter|el|tl|eetlepel|eetlepels|theelepel|theelepels|stuk|stuks|teen|tenen|teentje|teentjes|snufje|blik|blikje|pak|pakje|zakje|bos|bosje|takje|takjes|plak|plakken|sneetje|sneetjes|kop|kopje|mespunt|scheut|handje|handvol|blaadjes";
const lineRe = new RegExp(`^([\\d.,/½¼¾]+)?\\s*(?:(${UNITS})\\.?\\s+)?(.+)$`, "i");
const fracVal = (s) => {
  if (!s) return null;
  const map = { "½": 0.5, "¼": 0.25, "¾": 0.75 };
  let n = 0; for (const ch of Object.keys(map)) if (s.includes(ch)) { n += map[ch]; s = s.replace(ch, ""); }
  if (s.includes("/")) { const [a, b] = s.split("/").map(Number); return n + (b ? a / b : 0); }
  return n + (s ? Number(s.replace(",", ".")) || 0 : 0);
};
const AISLE_GUESS = [
  ["Groente & fruit", /ui|knoflook|tomaat|paprika|avocado|limoen|citroen|sla|spinazie|wortel|courgette|aubergine|appel|banaan|gember|koriander|peterselie|basilicum|munt|champignon|aardappel|prei|komkommer|chili|lente|bes|aardbei|mango|sinaas|venkel|biet/i],
  ["Vlees & vis", /kip|gehakt|rund|varken|spek|bacon|ham|worst|zalm|vis|garnaal|tonijn|lam|chorizo|kabeljauw/i],
  ["Zuivel & eieren", /melk|room|boter|kaas|yoghurt|ei\b|eieren|eiwit|eidooier|kwark|feta|mozzarella|parmez|crème/i],
  ["Brood & bakkerij", /brood|wrap|pita|tortilla|bol|stokbrood|croissant|toast/i],
  ["Kruiden & specerijen", /zout|peper|komijn|kaneel|paprikapoeder|oregano|tijm|kerrie|curry|nootmuskaat|kurkuma|laurier|vlokken|bitters/i],
  ["Dranken", /pisco|gin|rum|wodka|vodka|tequila|wijn|bier|tonic|whisky|likeur|vermout|prosecco|cava|soda|spuitwater/i],
  ["Diepvries", /diepvries|bevroren|ijs\b/i],
  ["Houdbaar", /pasta|rijst|bloem|suiker|olie|azijn|bouillon|blik|bonen|linzen|kikkererwten|saus|siroop|honing|noten|meel|couscous|noedels|sojasaus|mosterd|tomatenpuree/i],
];
const guessAisle = (name) => (AISLE_GUESS.find(([, re]) => re.test(name)) || ["Overig"])[0];
const ingToLine = (i) => [i.qty ? fmtNum(i.qty) : "", i.unit, i.name].filter(Boolean).join(" ") + (i.note ? `, ${i.note}` : "");
function lineToIng(line, old = []) {
  const m = line.trim().match(lineRe);
  if (!m) return null;
  let [, qty, unit, rest] = m;
  if (!unit && !qty) { qty = null; }
  const [name, ...note] = rest.split(",");
  const prev = old.find((o) => o.name.toLowerCase() === name.trim().toLowerCase());
  return { qty: fracVal(qty), unit: (unit || "").toLowerCase(), name: name.trim(), note: note.join(",").trim(), aisle: prev?.aisle || guessAisle(name) };
}

// ---------- speech (dictate instead of type) ----------
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
function attachMic(btn, field) {
  if (!Speech) { btn.hidden = true; return; }
  let rec = null;
  btn.addEventListener("click", () => {
    if (rec) { rec.stop(); return; }
    rec = new Speech(); rec.lang = "nl-NL"; rec.interimResults = true; rec.continuous = true;
    const start = field.value ? field.value.trimEnd() + " " : "";
    rec.onresult = (e) => {
      let txt = ""; for (const r of e.results) txt += r[0].transcript;
      field.value = start + txt; field.dispatchEvent(new Event("input"));
    };
    rec.onend = () => { rec = null; btn.classList.remove("listening"); btn.setAttribute("aria-pressed", "false"); };
    rec.start(); btn.classList.add("listening"); btn.setAttribute("aria-pressed", "true");
  });
}

// ---------- sheet + menu ----------
let closeSheet = null;
function openSheet({ title, left = "Annuleer", right = "", body, onRight, onClose }) {
  closeSheet?.();
  const root = $("#sheet-root");
  root.innerHTML = `<div class="scrim"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="grab"></div>
      <div class="sheet-head"><button class="link" data-left>${esc(left)}</button><h2>${esc(title)}</h2>
        ${right ? `<button class="link" data-right style="font-weight:600;text-align:right">${esc(right)}</button>` : `<span class="saved" aria-live="polite"></span>`}</div>
      <div class="sheet-body"></div>
    </div>`;
  const sheet = $(".sheet", root), scrim = $(".scrim", root);
  $(".sheet-body", root).append(body);
  const prevFocus = document.activeElement;
  requestAnimationFrame(() => { sheet.classList.add("open"); scrim.classList.add("open"); });
  const close = () => {
    if (closeSheet !== close) return;
    closeSheet = null; onClose?.();
    sheet.classList.remove("open"); scrim.classList.remove("open");
    setTimeout(() => { if (!closeSheet) root.innerHTML = ""; }, 380);
    document.removeEventListener("keydown", onKey);
    prevFocus?.focus?.();
  };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  scrim.onclick = close;
  $("[data-left]", root).onclick = close;
  if (onRight) $("[data-right]", root).onclick = () => onRight(close);
  dragToClose(sheet, close);
  closeSheet = close;
  setTimeout(() => $("input, textarea", sheet)?.focus({ preventScroll: true }), 400);
  return { close, sheet, saved: $(".saved", root), right: $("[data-right]", root) };
}

// Pull the sheet down by its handle/header: follows the finger 1:1, closes on a flick.
function dragToClose(sheet, close) {
  const head = $(".grab", sheet).parentElement.querySelector(".sheet-head");
  let y0 = null, last = [], dy = 0;
  const down = (e) => { if (e.target.closest("button") || matchMedia("(min-width: 900px)").matches) return; y0 = e.clientY; last = [[e.clientY, e.timeStamp]]; sheet.style.transition = "none"; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e) => {
    if (y0 == null) return;
    dy = e.clientY - y0; last.push([e.clientY, e.timeStamp]); last = last.slice(-5);
    const d = dy < 0 ? -Math.sqrt(-dy) * 2 : dy; // rubber band upward
    sheet.style.transform = `translateY(${d}px)`;
  };
  const up = () => {
    if (y0 == null) return;
    const [a, b] = [last[0], last.at(-1)];
    const v = b && a && b[1] !== a[1] ? ((b[0] - a[0]) / (b[1] - a[1])) * 1000 : 0;
    const projected = dy + (v / 1000) * 0.998 / (1 - 0.998);
    sheet.style.transition = ""; sheet.style.transform = "";
    if (projected > sheet.offsetHeight / 2) close();
    y0 = null; dy = 0;
  };
  for (const el of [$(".grab", sheet), head]) {
    el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  }
}

function openMenu(anchor, items) {
  document.querySelector(".menu")?.remove();
  const r = anchor.getBoundingClientRect();
  const m = document.createElement("div");
  m.className = "menu"; m.setAttribute("role", "menu");
  m.style.top = `${r.bottom + 6}px`; m.style.right = `${Math.max(8, innerWidth - r.right)}px`;
  m.innerHTML = items.map((it, i) => `<button role="menuitem" data-i="${i}" class="${it.danger ? "danger" : ""}">${esc(it.label)}${icon(it.icon)}</button>`).join("");
  document.body.append(m);
  const off = (e) => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener("pointerdown", off, true); } };
  setTimeout(() => document.addEventListener("pointerdown", off, true));
  m.onclick = (e) => { const b = e.target.closest("button"); if (!b) return; m.remove(); document.removeEventListener("pointerdown", off, true); items[b.dataset.i].run(); };
  $("button", m).focus();
}

function confirmSheet({ title, text, action, onConfirm }) {
  const body = document.createElement("div");
  body.innerHTML = `<p style="margin:4px 4px 20px;color:var(--stone)">${esc(text)}</p><button class="btn block danger" style="background:var(--fill)">${esc(action)}</button>`;
  const s = openSheet({ title, body });
  $("button", body).onclick = async () => { s.close(); await onConfirm(); };
}

// ---------- shell ----------
const TABS = [
  { id: "recepten", label: "Recepten", icon: "book" },
  { id: "chef", label: "Chef", icon: "chef" },
  { id: "boodschappen", label: "Boodschappen", icon: "cart" },
];
function shell(active, inner) {
  const open = state.shopping.filter((s) => !s.checked).length;
  app.innerHTML = `<div class="shell">
    <nav class="tabbar" aria-label="Hoofdmenu">${TABS.map((t) => `<button class="tab" data-tab="${t.id}" ${t.id === active ? 'aria-current="page"' : ""}>${icon(t.icon)}<span>${t.label}</span>${t.id === "boodschappen" && open ? `<span class="badge" aria-label="${open} open">${open}</span>` : ""}</button>`).join("")}</nav>
    <main class="main" id="main">${inner}</main></div>`;
  app.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => go(`#/${b.dataset.tab}`)));
  const bar = $(".topbar", app);
  if (bar) { const on = () => bar.classList.toggle("scrolled", scrollY > 30); on(); onscroll = on; } else onscroll = null;
}
const go = (hash) => { if (location.hash !== hash) location.hash = hash; else route(); };
const scrollMemory = {};

// ---------- login ----------
function renderLogin(setup) {
  app.innerHTML = `<div class="login"><form class="fade-in" novalidate>
    <img class="logo" src="/icon.svg" alt="">
    <h1>Ons receptenboek</h1>
    <p>Alleen voor ons tweeën.</p>
    ${setup ? `<p class="error">Nog geen accounts ingesteld (ACCOUNTS in Railway).</p>` : ""}
    <label class="field"><span>E-mail</span><input name="email" type="email" autocomplete="username" required></label>
    <label class="field"><span>Wachtwoord</span><input name="password" type="password" autocomplete="current-password" required></label>
    <div class="error" aria-live="assertive"></div>
    <button class="btn primary block">Log in</button></form></div>`;
  const f = $("form", app);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $("button", f); btn.disabled = true;
    try {
      await api("/api/login", { json: { email: f.email.value, password: f.password.value } });
      await boot();
    } catch (err) { $(".error:last-of-type", f).textContent = err.message; btn.disabled = false; }
  };
}

// ---------- recipes list ----------
const meta = (r) => [r.origin, r.minutes ? `${r.minutes} min` : "", r.category].filter(Boolean).join(" · ");
function cardHtml(r) {
  const img = r.thumb_url ? `<img src="${r.thumb_url}" alt="" loading="lazy">` : `<div class="noimg" style="background:${gradient(r.title)}">${esc(r.title.slice(0, 1).toUpperCase())}</div>`;
  return `<a class="card" href="#/recept/${r.id}"><div class="ph">${img}${r.favorite ? `<span class="fav">${icon("heart")}</span>` : ""}</div>
    <div class="txt"><div class="t">${esc(r.title)}</div><div class="m">${esc(meta(r)) || "&nbsp;"}</div></div></a>`;
}
function renderList() {
  const q = state.q.toLowerCase();
  const list = state.recipes.filter((r) =>
    (state.filter === "alles" || (state.filter === "favoriet" ? r.favorite : r.kind === state.filter)) &&
    (!q || [r.title, r.origin, r.category, r.tags.join(" "), r.ingredients.map((i) => i.name).join(" ")].join(" ").toLowerCase().includes(q)));
  const seg = [["alles", "Alles"], ["eten", "Eten"], ["drinken", "Drinken"], ["favoriet", "Favoriet"]];
  const body = state.recipes.length === 0
    ? `<div class="empty">${icon("book")}<h2>Jullie boek is nog leeg</h2><p>Plak een recept, spreek het in of maak een foto van een kookboek. De rest doe ik.</p><button class="btn primary" data-new>Eerste recept</button></div>`
    : list.length === 0
      ? `<div class="empty">${icon("search")}<h2>Niets gevonden</h2><p>Probeer een ander woord, of vraag het de chef.</p><button class="btn" data-ask>Vraag de chef</button></div>`
      : `<div class="grid">${list.map(cardHtml).join("")}</div>`;
  shell("recepten", `<header class="topbar"><span class="spacer"></span><span class="small-title">Recepten</span><span class="spacer" style="display:flex;justify-content:flex-end"><button class="round" data-new aria-label="Nieuw recept">${icon("plus")}</button></span></header>
    <h1 class="large-title">Recepten</h1>
    ${state.recipes.length ? `<label class="search">${icon("search")}<span class="sr">Zoek</span><input type="search" placeholder="Zoek op naam, land, ingrediënt" value="${esc(state.q)}"></label>
    <div class="segmented" role="group" aria-label="Filter">${seg.map(([k, l]) => `<button data-f="${k}" aria-pressed="${state.filter === k}">${l}</button>`).join("")}</div>` : ""}
    <div id="list">${body}</div>`);
  app.querySelectorAll("[data-new]").forEach((b) => (b.onclick = () => newRecipeSheet()));
  $("[data-ask]", app)?.addEventListener("click", () => { go("#/chef"); setTimeout(() => { const t = $(".composer textarea"); if (t) { t.value = state.q; t.dispatchEvent(new Event("input")); } }, 50); });
  app.querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => { state.filter = b.dataset.f; renderList(); }));
  const s = $(".search input", app);
  if (s) s.oninput = () => { state.q = s.value; const pos = s.selectionStart; renderList(); const n = $(".search input", app); n.focus(); n.setSelectionRange(pos, pos); };
}

// ---------- new recipe: paste / dictate / photo, or fill in yourself ----------
function newRecipeSheet() {
  const body = document.createElement("div");
  body.innerHTML = `
    <label class="field"><span>Plak of vertel</span><textarea name="text" rows="7" placeholder="Plak hier een recept, een link-tekst of typ wat je nog weet: 'Pisco sour uit Cusco: 6 cl pisco, limoen, eiwit...'"></textarea></label>
    <div style="display:flex;gap:8px;margin:-4px 0 16px">
      <button class="btn small mic" type="button" aria-pressed="false">${icon("mic")}Inspreken</button>
      <label class="btn small" style="cursor:pointer">${icon("photo")}Foto van recept<input type="file" accept="image/*" hidden></label>
    </div>
    <div class="picked" style="color:var(--stone);font-size:15px;margin:-8px 4px 12px"></div>
    <div class="error" aria-live="assertive"></div>
    <button class="btn primary block" data-read>${icon("sparkle")}Maak er een recept van</button>
    <div style="text-align:center;margin-top:10px"><button class="link" data-self>Of vul het zelf in</button></div>`;
  const s = openSheet({ title: "Nieuw recept", body });
  const text = $("textarea", body), file = $("input[type=file]", body), err = $(".error", body);
  attachMic($(".mic", body), text);
  file.onchange = () => { $(".picked", body).textContent = file.files[0] ? `Foto: ${file.files[0].name}` : ""; };
  $("[data-self]", body).onclick = async () => { s.close(); await createAndEdit({ title: "" }); };
  $("[data-read]", body).onclick = async (e) => {
    const btn = e.currentTarget;
    if (!state.me.ai) { err.textContent = "De AI staat nog uit. Vul het zelf in, of zet de API-sleutel in Railway."; return; }
    if (!text.value.trim() && !file.files[0]) { err.textContent = "Plak een recept of kies een foto."; return; }
    btn.disabled = true; btn.innerHTML = `<span class="typing"><i></i><i></i><i></i></span>`; err.textContent = "";
    try {
      const fd = new FormData(); fd.append("text", text.value);
      if (file.files[0]) fd.append("photo", file.files[0]);
      const draft = await api("/api/ai/parse", { method: "POST", body: fd });
      s.close();
      await createAndEdit(draft, false);
    } catch (ex) { err.textContent = ex.message; btn.disabled = false; btn.innerHTML = `${icon("sparkle")}Maak er een recept van`; }
  };
}

async function createAndEdit(draft, openEditor = true) {
  const r = await api("/api/recipes", { json: { ...draft, title: draft.title || "Nieuw recept" } });
  state.recipes.unshift(r);
  go(`#/recept/${r.id}`);
  toast(openEditor ? "Recept gemaakt" : "Recept ingelezen ✓");
  if (openEditor) setTimeout(() => editSheet(r), 150);
  return r;
}

// ---------- recipe page ----------
async function renderRecipe(id) {
  let r = state.recipes.find((x) => x.id == id);
  if (!r) { try { r = await api(`/api/recipes/${id}`); } catch { return go("#/recepten"); } }
  const servings = { n: r.servings };
  const draw = () => {
    const f = servings.n / (r.servings || 1);
    const ings = r.ingredients.map((i) => `<div class="row"><span class="q">${i.qty ? esc(fmtNum(i.qty * f) + (i.unit ? " " + i.unit : "")) : esc(i.unit)}</span><span class="n">${esc(i.name)}${i.note ? ` <span class="note">${esc(i.note)}</span>` : ""}</span></div>`).join("");
    $("#ings").innerHTML = ings || `<div class="row" style="color:var(--stone)">Nog geen ingrediënten</div>`;
    $("#serv").textContent = `${servings.n} ${r.kind === "drinken" ? (servings.n === 1 ? "glas" : "glazen") : servings.n === 1 ? "persoon" : "personen"}`;
  };
  const hero = r.photo_url
    ? `<img src="${r.photo_url}" alt="${esc(r.title)}">`
    : `<div class="noimg" style="background:${gradient(r.title)};font-size:96px">${esc(r.title.slice(0, 1).toUpperCase())}</div>`;
  shell("recepten", `
    <div class="hero">${hero}<div class="bar">
      <button class="round on-photo" data-back aria-label="Terug naar recepten">${icon("back")}</button><span class="spacer"></span>
      <button class="round on-photo" data-fav aria-label="Favoriet" aria-pressed="${r.favorite}">${r.favorite ? icon("heart").replace('fill="none"', 'fill="currentColor"') : icon("heart")}</button>
      <button class="round on-photo" data-more aria-label="Meer">${icon("more")}</button></div></div>
    <div class="recipe-head">
      <h1>${esc(r.title)}</h1>
      <div class="chips">${r.origin ? `<span class="chip">${icon("pin")}${esc(r.origin)}</span>` : ""}${r.minutes ? `<span class="chip">${icon("clock")}${r.minutes} min</span>` : ""}${r.category ? `<span class="chip">${icon(r.kind === "drinken" ? "glass" : "book")}${esc(r.category)}</span>` : ""}${r.tags.filter((t) => t !== r.category.toLowerCase()).map((t) => `<span class="chip">${esc(t)}</span>`).join("")}</div>
      ${r.story ? `<p class="story">${esc(r.story)}</p>` : ""}
      ${!r.photo_url ? `<label class="btn small" style="margin-top:14px;cursor:pointer">${icon("photo")}Foto toevoegen<input type="file" accept="image/*" hidden data-photo></label>` : ""}
    </div>
    <div class="recipe-body">
      <section class="section sticky" aria-labelledby="h-ing">
        <div class="section-head"><h2 id="h-ing">Ingrediënten</h2>
          <div class="stepper"><button data-min aria-label="Minder">−</button><span id="serv"></span><button data-plus aria-label="Meer">+</button></div></div>
        <div class="group" id="ings"></div>
        <div class="recipe-actions"><button class="btn primary block" data-shop>${icon("cart")}Op boodschappenlijst</button></div>
      </section>
      <section class="section" aria-labelledby="h-steps">
        <div class="section-head"><h2 id="h-steps">Bereiding</h2></div>
        ${r.steps.length ? `<ol class="steps">${r.steps.map((s) => `<li><span>${esc(s)}</span></li>`).join("")}</ol>` : `<p style="color:var(--stone)">Nog geen stappen. Tik op ⋯ en Bewerk.</p>`}
        <div style="margin-top:18px"><button class="btn small" data-ask>${icon("chef")}Vraag de chef over dit recept</button></div>
      </section>
    </div>`);
  window.scrollTo(0, 0);
  draw();
  $("[data-back]").onclick = () => (history.length > 1 ? history.back() : go("#/recepten"));
  $("[data-min]").onclick = () => { servings.n = Math.max(1, servings.n - 1); draw(); };
  $("[data-plus]").onclick = () => { servings.n = Math.min(100, servings.n + 1); draw(); };
  $("[data-shop]").onclick = async (e) => {
    e.currentTarget.disabled = true;
    try {
      await api(`/api/recipes/${r.id}/to-shopping`, { json: { servings: servings.n } });
      await loadShopping(); toast(`${r.ingredients.length} dingen op de lijst ✓`); renderRecipe(r.id);
    } catch (ex) { toast(ex.message); e.currentTarget.disabled = false; }
  };
  $("[data-fav]").onclick = async () => {
    r.favorite = !r.favorite; await api(`/api/recipes/${r.id}/favorite`, { method: "PATCH", json: { favorite: r.favorite } }); renderRecipe(r.id);
  };
  $("[data-ask]").onclick = () => { go("#/chef"); setTimeout(() => { const t = $(".composer textarea"); t.value = `Ik wil vanavond onze ${r.title} maken. `; t.dispatchEvent(new Event("input")); t.focus(); }, 60); };
  const photoInput = $("[data-photo]");
  if (photoInput) photoInput.onchange = () => uploadPhoto(r, photoInput.files[0]);
  $("[data-more]").onclick = (e) => openMenu(e.currentTarget, [
    { label: "Bewerk", icon: "pencil", run: () => editSheet(r) },
    { label: r.photo_url ? "Andere foto" : "Foto toevoegen", icon: "photo", run: () => pickPhoto(r) },
    { label: "Deel", icon: "share", run: () => shareRecipe(r) },
    { label: "Verwijder", icon: "trash", danger: true, run: () => confirmSheet({
      title: "Verwijder recept", text: `"${r.title}" gaat er voorgoed uit. Dit kan niet terug.`, action: "Verwijder recept",
      onConfirm: async () => { await api(`/api/recipes/${r.id}`, { method: "DELETE" }); state.recipes = state.recipes.filter((x) => x.id !== r.id); toast("Verwijderd"); go("#/recepten"); },
    }) },
  ]);
}

function pickPhoto(r) {
  const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
  inp.onchange = () => uploadPhoto(r, inp.files[0]); inp.click();
}
async function uploadPhoto(r, file) {
  if (!file) return;
  toast("Foto wordt verwerkt…");
  const fd = new FormData(); fd.append("photo", file);
  try {
    const updated = await api(`/api/recipes/${r.id}/photo`, { method: "POST", body: fd });
    replaceRecipe(updated); toast("Foto staat erin ✓"); renderRecipe(r.id);
  } catch (ex) { toast(ex.message); }
}
const replaceRecipe = (u) => { const i = state.recipes.findIndex((x) => x.id === u.id); if (i >= 0) state.recipes[i] = u; else state.recipes.unshift(u); };

function shareRecipe(r) {
  const text = `${r.title}\n\nIngrediënten (${r.servings}):\n${r.ingredients.map((i) => "- " + ingToLine(i)).join("\n")}\n\nBereiding:\n${r.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}`;
  if (navigator.share) navigator.share({ title: r.title, text }).catch(() => {});
  else navigator.clipboard.writeText(text).then(() => toast("Gekopieerd"));
}

// ---------- edit: everything saves itself ----------
function editSheet(r) {
  const body = document.createElement("form");
  body.innerHTML = `
    <label class="field"><span>Naam</span><input name="title" value="${esc(r.title === "Nieuw recept" ? "" : r.title)}" placeholder="Bijv. Pisco sour"></label>
    <div class="two">
      <label class="field"><span>Soort</span><select name="kind"><option value="eten">Eten</option><option value="drinken">Drinken</option></select></label>
      <label class="field"><span>Categorie</span><input name="category" value="${esc(r.category)}" placeholder="ontbijt, cocktail…" list="cats"></label>
    </div>
    <datalist id="cats">${["ontbijt", "lunch", "hoofdgerecht", "bijgerecht", "voorgerecht", "dessert", "snack", "saus", "cocktail", "mocktail", "koffie", "bakken"].map((c) => `<option value="${c}">`).join("")}</datalist>
    <label class="field"><span>Waar vandaan</span><input name="origin" value="${esc(r.origin)}" placeholder="Bijv. Peru, of 'zelf bedacht'"></label>
    <div class="two">
      <label class="field"><span>${r.kind === "drinken" ? "Glazen" : "Personen"}</span><input name="servings" type="number" inputmode="numeric" min="1" value="${r.servings}"></label>
      <label class="field"><span>Minuten</span><input name="minutes" type="number" inputmode="numeric" min="0" value="${r.minutes || ""}"></label>
    </div>
    <label class="field"><span>Ingrediënten</span><textarea name="ingredients" rows="7" placeholder="Eén per regel, bijv.&#10;6 cl pisco&#10;1 eiwit&#10;2 el suikersiroop">${esc(r.ingredients.map(ingToLine).join("\n"))}</textarea><small>Eén per regel: hoeveelheid, eenheid, naam, eventueel na een komma een notitie.</small></label>
    <label class="field"><span>Bereiding</span><textarea name="steps" rows="7" placeholder="Eén stap per regel">${esc(r.steps.join("\n"))}</textarea></label>
    <label class="field"><span>Verhaal of herinnering</span><textarea name="story" rows="3" placeholder="Waar aten we dit? Wat maakt het bijzonder?">${esc(r.story)}</textarea></label>
    <label class="field"><span>Labels</span><input name="tags" value="${esc(r.tags.join(", "))}" placeholder="vegetarisch, zomer, feest"></label>`;
  body.kind.value = r.kind;
  body.onsubmit = (e) => e.preventDefault();
  const s = openSheet({ title: "Bewerk", left: "Klaar", body, onClose: () => { flush(); } });
  let timer, pending = false;
  const collect = () => ({
    title: body.title.value, kind: body.kind.value, category: body.category.value, origin: body.origin.value,
    servings: body.servings.value, minutes: body.minutes.value, story: body.story.value,
    ingredients: body.ingredients.value.split("\n").map((l) => lineToIng(l, r.ingredients)).filter(Boolean),
    steps: body.steps.value.split("\n").map((x) => x.replace(/^\s*\d+[.)]\s*/, "").trim()).filter(Boolean),
    tags: body.tags.value.split(",").map((t) => t.trim()).filter(Boolean),
  });
  const save = async () => {
    pending = false; s.saved.textContent = "Bewaren…";
    try { const u = await api(`/api/recipes/${r.id}`, { method: "PUT", json: collect() }); Object.assign(r, u); replaceRecipe(u); s.saved.textContent = "Bewaard ✓"; }
    catch (ex) { s.saved.textContent = "Niet bewaard"; toast(ex.message); }
  };
  const flush = () => { clearTimeout(timer); const p = pending ? save() : Promise.resolve(); p.then(() => { if (location.hash === `#/recept/${r.id}`) renderRecipe(r.id); }); };
  body.addEventListener("input", () => { pending = true; s.saved.textContent = ""; clearTimeout(timer); timer = setTimeout(save, 700); });
}

// ---------- chef ----------
async function renderChef() {
  if (!state.chat) state.chat = await api("/api/chat").catch(() => []);
  const ai = state.me.ai;
  shell("chef", `<header class="topbar"><span class="spacer"></span><span class="small-title">Chef</span><span class="spacer" style="display:flex;justify-content:flex-end">${state.chat.length ? `<button class="link" data-reset>Nieuw gesprek</button>` : ""}</span></header>
    <h1 class="large-title">Chef</h1>
    <div class="chat" id="chat"></div>
    <div class="composer"><form><button type="button" class="round mic" aria-label="Inspreken" aria-pressed="false">${icon("mic")}</button>
      <label class="sr" for="msg">Bericht aan de chef</label><textarea id="msg" rows="1" placeholder="${ai ? "Wat wil je vanavond maken?" : "De AI-chef staat nog uit"}" ${ai ? "" : "disabled"}></textarea>
      <button class="round send" aria-label="Stuur" disabled>${icon("up")}</button></form></div>`);
  const chat = $("#chat"), form = $(".composer form"), ta = $("#msg"), send = $(".send");
  const drawAll = () => {
    chat.innerHTML = state.chat.length ? "" : `<div class="empty" style="padding:24px 12px">${icon("chef")}<h2>Wat gaan we maken?</h2><p>Zeg wat je zin in hebt. Je krijgt een boodschappenlijst en de bereiding.</p></div>
      <div class="suggest">${["Ik wil vanavond pasta maken voor 2", "Wat kan ik maken met avocado en ei?", "Pisco sour voor 4 personen", "Iets Thais dat binnen 30 minuten klaar is"].map((t) => `<button>${t}</button>`).join("")}</div>`;
    state.chat.forEach((m) => chat.append(bubble(m)));
    chat.querySelectorAll(".suggest button").forEach((b) => (b.onclick = () => { ta.value = b.textContent; submit(); }));
  };
  const sizeTa = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 140) + "px"; send.disabled = !ta.value.trim(); };
  ta.addEventListener("input", sizeTa);
  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer: fine)").matches) { e.preventDefault(); submit(); } });
  attachMic($(".mic"), ta);
  if (!ai) $(".mic").hidden = true;
  const submit = async () => {
    const message = ta.value.trim(); if (!message) return;
    ta.value = ""; sizeTa();
    if (!state.chat.length) chat.innerHTML = "";
    const mine = { role: "user", content: message }; state.chat.push(mine); chat.append(bubble(mine));
    const wait = document.createElement("div"); wait.className = "bubble assistant"; wait.innerHTML = `<span class="typing" aria-label="Chef denkt na"><i></i><i></i><i></i></span>`; wait.style.padding = "0";
    chat.append(wait); scrollToEnd();
    try { const ans = await api("/api/chat", { json: { message } }); state.chat.push(ans); wait.replaceWith(bubble(ans)); }
    catch (ex) { state.chat.pop(); wait.remove(); toast(ex.message); ta.value = message; sizeTa(); }
    scrollToEnd();
  };
  form.onsubmit = (e) => { e.preventDefault(); submit(); };
  $("[data-reset]")?.addEventListener("click", async () => { await api("/api/chat", { method: "DELETE" }); state.chat = []; renderChef(); });
  drawAll(); scrollToEnd(false);
}
const scrollToEnd = (smooth = true) => requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" }));

function bubble(m) {
  const el = document.createElement("div");
  el.className = `bubble ${m.role} fade-in`;
  if (m.role === "user") { el.textContent = m.content; return el; }
  el.innerHTML = md(m.content);
  const d = m.data || {};
  if (d.shopping?.length || d.recipe) {
    const acts = document.createElement("div"); acts.className = "acts";
    if (d.shopping?.length) {
      const b = document.createElement("button"); b.className = "btn small primary"; b.innerHTML = `${icon("cart")}Boodschappen (${d.shopping.length})`;
      b.onclick = async () => { b.disabled = true; await api("/api/shopping", { json: { items: d.shopping, source: d.recipe?.title || "Chef" } }); await loadShopping(); toast("Op de boodschappenlijst ✓"); b.innerHTML = `${icon("check")}Op de lijst`; };
      acts.append(b);
    }
    if (d.recipe) {
      const b = document.createElement("button"); b.className = "btn small"; b.innerHTML = `${icon("book")}Bewaar recept`;
      b.onclick = async () => { b.disabled = true; const r = await api("/api/recipes", { json: d.recipe }); state.recipes.unshift(r); toast("In jullie receptenboek ✓"); b.innerHTML = `${icon("check")}Bewaard`; b.disabled = false; b.onclick = () => go(`#/recept/${r.id}`); };
      acts.append(b);
    }
    el.append(acts);
  }
  return el;
}

// ---------- shopping ----------
async function loadShopping() { state.shopping = await api("/api/shopping").catch(() => state.shopping); }
function renderShopping() {
  const open = state.shopping.filter((s) => !s.checked), done = state.shopping.filter((s) => s.checked);
  const byAisle = {};
  for (const s of open) (byAisle[s.aisle] ||= []).push(s);
  const order = state.me.aisles;
  const row = (s) => `<div class="row ${s.checked ? "done" : ""}"><button class="check" role="checkbox" aria-checked="${s.checked}" aria-label="${esc(s.name)}" data-id="${s.id}">${icon("check")}</button>
    <span class="n">${esc(s.name)}${s.source ? `<span class="src">${esc(s.source)}</span>` : ""}</span><span class="amt">${esc(s.amount)}</span>
    <button class="round x" data-del="${s.id}" aria-label="Haal ${esc(s.name)} weg">${icon("x")}</button></div>`;
  const groups = order.filter((a) => byAisle[a]).map((a) => `<div class="aisle">${esc(a)}</div><div class="group">${byAisle[a].map(row).join("")}</div>`).join("");
  shell("boodschappen", `<header class="topbar"><span class="spacer"></span><span class="small-title">Boodschappen</span><span class="spacer" style="display:flex;justify-content:flex-end">${state.shopping.length ? `<button class="round" data-more aria-label="Meer">${icon("more")}</button>` : ""}</span></header>
    <h1 class="large-title">Boodschappen</h1>
    <form class="add-row"><label class="sr" for="add">Voeg toe</label><input id="add" placeholder="Voeg iets toe, bijv. 2 citroenen" autocomplete="off"><button class="round" aria-label="Voeg toe">${icon("plus")}</button></form>
    ${!state.shopping.length ? `<div class="empty">${icon("cart")}<h2>Lijst is leeg</h2><p>Zet een recept op de lijst, of vraag de chef wat je vanavond maakt.</p><button class="btn" data-chef>Naar de chef</button></div>` : ""}
    ${groups}
    ${done.length ? `<div class="aisle" style="display:flex;justify-content:space-between;align-items:center">In het mandje (${done.length})<button class="link" data-clear style="font-size:15px;text-transform:none;letter-spacing:0">Wis</button></div><div class="group">${done.map(row).join("")}</div>` : ""}`);
  const f = $(".add-row");
  f.onsubmit = async (e) => {
    e.preventDefault(); const v = $("#add").value.trim(); if (!v) return;
    const m = v.match(/^([\d.,½¼¾]+\s*(?:[a-z]+\s+)?)?(.+)$/i);
    const amount = (m?.[1] || "").trim(), name = (m?.[2] || v).trim();
    await api("/api/shopping", { json: { items: [{ name, amount, aisle: guessAisle(name) }] } });
    await loadShopping(); renderShopping(); $("#add").focus();
  };
  $("[data-chef]")?.addEventListener("click", () => go("#/chef"));
  app.querySelectorAll(".check").forEach((b) => (b.onclick = async () => {
    const it = state.shopping.find((s) => s.id == b.dataset.id); it.checked = !it.checked;
    b.setAttribute("aria-checked", it.checked); navigator.vibrate?.(8);
    await api(`/api/shopping/${it.id}`, { method: "PATCH", json: { checked: it.checked } });
    setTimeout(renderShopping, 260);
  }));
  app.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => { await api(`/api/shopping/${b.dataset.del}`, { method: "DELETE" }); await loadShopping(); renderShopping(); }));
  $("[data-clear]")?.addEventListener("click", async () => { await api("/api/shopping", { method: "DELETE" }); await loadShopping(); renderShopping(); });
  $("[data-more]")?.addEventListener("click", (e) => openMenu(e.currentTarget, [
    { label: "Deel lijst", icon: "share", run: () => {
      const text = order.filter((a) => byAisle[a]).map((a) => `${a}\n${byAisle[a].map((s) => `- ${s.name}${s.amount ? ` (${s.amount})` : ""}`).join("\n")}`).join("\n\n");
      if (navigator.share) navigator.share({ title: "Boodschappen", text }).catch(() => {}); else navigator.clipboard.writeText(text).then(() => toast("Gekopieerd"));
    } },
    { label: "Wis hele lijst", icon: "trash", danger: true, run: () => confirmSheet({ title: "Wis lijst", text: "Alles gaat van de lijst af.", action: "Wis hele lijst", onConfirm: async () => { await api("/api/shopping?all=1", { method: "DELETE" }); await loadShopping(); renderShopping(); } }) },
  ]));
}

// ---------- router ----------
let lastHash = "";
async function route() {
  if (!state.me) return renderLogin(state.setup);
  closeSheet?.();
  scrollMemory[lastHash] = scrollY;
  const h = location.hash || "#/recepten";
  lastHash = h;
  const [, page, id] = h.split("/");
  if (page === "recept" && id) await renderRecipe(id);
  else if (page === "chef") await renderChef();
  else if (page === "boodschappen") { await loadShopping(); renderShopping(); }
  else { renderList(); requestAnimationFrame(() => window.scrollTo(0, scrollMemory[h] || 0)); }
  if (page !== "recept" && page !== "chef" && !(page === "recepten" || !page)) window.scrollTo(0, 0);
}
addEventListener("hashchange", route);

async function boot() {
  try { state.me = await api("/api/me"); }
  catch (e) { state.me = null; state.setup = e.data?.setup; return renderLogin(state.setup); }
  [state.recipes, state.shopping] = await Promise.all([api("/api/recipes"), api("/api/shopping")]);
  route();
}
boot();

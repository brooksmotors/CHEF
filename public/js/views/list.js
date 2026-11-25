// The book: every recipe as a tile, with search and quick filters.
import { $, $$, app, state, api, esc, icon, hue, kindIcon, plural, toast, attachMic, shrinkPhoto, replaceRecipe } from "../core.js";
import { shell, go } from "../shell.js";
import { openSheet, openMenu } from "../ui.js";
import { editSheet } from "./recipe.js";

export const originOf = (r) => r.origin.split(",")[0].trim();
const meta = (r) => [originOf(r), r.minutes ? `${r.minutes} min` : "", r.category].filter(Boolean).slice(0, 2).join(" · ");

export const placeholder = (r, cls = "") =>
  `<div class="noimg ${cls}" style="--h:${hue(r.title)}">${icon(kindIcon(r))}</div>`;

function cardHtml(r) {
  const img = r.thumb_url ? `<img src="${r.thumb_url}" alt="" loading="lazy" decoding="async">` : placeholder(r);
  return `<a class="card" href="#/recept/${r.id}"><div class="ph">${img}${r.favorite ? `<span class="fav">${icon("heart", "Favoriet", true)}</span>` : ""}</div>
    <div class="t">${esc(r.title)}</div>
    <div class="m">${r.rating ? `<span class="rate">${icon("star", "", true)}${String(r.rating).replace(".", ",")}</span>` : ""}${esc(meta(r))}</div></a>`;
}

function matches(r) {
  const q = state.q.trim().toLowerCase();
  if (state.filter === "favoriet" ? !r.favorite : state.filter !== "alles" && r.kind !== state.filter) return false;
  if (state.origin && originOf(r) !== state.origin) return false;
  if (!q) return true;
  const hay = [r.title, r.origin, r.category, r.story, r.tags.join(" "), r.ingredients.map((i) => i.name).join(" ")].join(" ").toLowerCase();
  return q.split(/\s+/).every((w) => hay.includes(w));
}

export function renderList() {
  const all = state.recipes;
  const origins = [...new Set(all.map(originOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, "nl"));
  if (state.origin && !origins.includes(state.origin)) state.origin = "";
  const sub = all.length ? [plural(all.length, "recept", "recepten"), origins.length > 1 ? `${origins.length} plekken` : ""].filter(Boolean).join(" · ") : "";
  const initial = esc((state.me.name || "?").slice(0, 1).toUpperCase());

  shell("recepten", `<header class="topbar">
      <button class="round avatar" data-me aria-label="Account van ${esc(state.me.name)}">${initial}</button>
      <span class="small-title">Recepten</span>
      <button class="round" data-new aria-label="Nieuw recept">${icon("plus")}</button></header>
    <h1 class="large-title">Recepten</h1>
    ${sub ? `<p class="subtitle">${esc(sub)}</p>` : ""}
    ${all.length ? `<label class="search">${icon("search")}<span class="sr">Zoek</span><input type="search" enterkeyhint="search" placeholder="Zoek op naam, land, ingrediënt" value="${esc(state.q)}"></label>
    <div class="filters" role="group" aria-label="Filter"></div>` : ""}
    <div id="list"></div>`);

  const drawFilters = () => {
    const box = $(".filters", app); if (!box) return;
    const kinds = [["alles", "Alles"], ["eten", "Eten"], ["drinken", "Drinken"], ["favoriet", "Favorieten"]];
    box.innerHTML = kinds.map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${state.filter === k}">${l}</button>`).join("") +
      (origins.length ? `<span class="chip-sep"></span>` + origins.map((o) => `<button class="chip" data-o="${esc(o)}" aria-pressed="${state.origin === o}">${icon("pin")}${esc(o)}</button>`).join("") : "");
    $$("[data-f]", box).forEach((b) => (b.onclick = () => { state.filter = b.dataset.f; drawFilters(); drawGrid(); }));
    $$("[data-o]", box).forEach((b) => (b.onclick = () => { state.origin = state.origin === b.dataset.o ? "" : b.dataset.o; drawFilters(); drawGrid(); }));
  };
  const drawGrid = () => {
    const list = all.filter(matches);
    $("#list").innerHTML = all.length === 0
      ? `<div class="empty">${icon("book")}<h2>Jullie boek is nog leeg</h2><p>Plak een recept of een link, spreek het in of maak een foto van een kookboek. De rest doe ik.</p><button class="btn primary" data-new>Eerste recept</button></div>`
      : list.length === 0
        ? `<div class="empty">${icon("search")}<h2>Niets gevonden</h2><p>Probeer een ander woord, of vraag het de chef.</p><button class="btn" data-ask>Vraag de chef</button></div>`
        : `<div class="grid">${list.map(cardHtml).join("")}</div>`;
    $$("#list [data-new]").forEach((b) => (b.onclick = newRecipeSheet));
    $("#list [data-ask]")?.addEventListener("click", () => { state.chefDraft = state.q; go("#/chef"); });
  };
  drawFilters(); drawGrid();
  $(".topbar [data-new]").onclick = newRecipeSheet;
  $("[data-me]").onclick = (e) => openMenu(e.currentTarget, [
    { header: `Ingelogd als ${state.me.name}` },
    { label: "Over ons, voor de chef", icon: "person", run: profileSheet },
    { label: "Log uit", icon: "logout", danger: true, run: async () => { await api("/api/logout", { method: "POST" }); await Promise.all(["rb-data", "rb-photos"].map((c) => window.caches?.delete(c))).catch(() => {}); location.hash = ""; location.reload(); } },
  ]);
  const s = $(".search input", app);
  if (s) s.oninput = () => { state.q = s.value; drawGrid(); };
}

// ---------- "Over ons": what the chef should always keep in mind ----------
function profileSheet() {
  const body = document.createElement("div");
  body.innerHTML = `<label class="field"><span>Goed om te weten voor de chef</span>
    <textarea name="notes" rows="6" placeholder="Bijv. we koken meestal voor 2. Imme eet geen koriander. Doordeweeks liever binnen 30 minuten. We hebben een airfryer.">${esc(state.me.notes || "")}</textarea>
    <small>De chef houdt hier altijd rekening mee. Jullie delen deze notitie.</small></label>`;
  const s = openSheet({ title: "Over ons", left: "Klaar", body, focus: true, onClose: () => flush() });
  const ta = $("textarea", body);
  let timer, dirty = false;
  const save = async () => {
    dirty = false; s.saved.textContent = "Bewaren…";
    try { await api("/api/settings/notes", { method: "PUT", json: { notes: ta.value } }); state.me.notes = ta.value.trim(); s.saved.textContent = "Bewaard ✓"; }
    catch (ex) { s.saved.textContent = "Niet bewaard"; toast(ex.message); }
  };
  const flush = () => { clearTimeout(timer); if (dirty) save(); };
  ta.oninput = () => { dirty = true; s.saved.textContent = ""; clearTimeout(timer); timer = setTimeout(save, 700); };
}

// ---------- new recipe: paste text or a link, dictate, photograph, or fill in yourself ----------
const looksLikeUrl = (t) => /^https?:\/\/\S+$/i.test(t.trim());

export function newRecipeSheet() {
  const body = document.createElement("div");
  body.innerHTML = `
    <label class="field"><span>Plak, typ of vertel</span><textarea name="text" rows="6" placeholder="Plak een recept of een link naar een receptpagina. Of typ wat je nog weet: 'Pisco sour uit Cusco: 6 cl pisco, limoen, eiwit…'"></textarea></label>
    <div class="btn-row">
      <button class="btn small mic" type="button" aria-pressed="false">${icon("mic")}Inspreken</button>
      <button class="btn small" type="button" data-photo>${icon("camera")}Foto van recept</button>
    </div>
    <div class="picked" hidden></div>
    <div class="error" aria-live="assertive"></div>
    <button class="btn primary block" data-read>${icon("sparkle")}<span>Maak er een recept van</span></button>
    <div class="center"><button class="link" data-self>Of vul het zelf in</button></div>`;
  const s = openSheet({ title: "Nieuw recept", body, focus: true });
  const text = $("textarea", body), err = $(".error", body), picked = $(".picked", body), read = $("[data-read]", body);
  let photo = null;
  attachMic($(".mic", body), text);
  text.oninput = () => { $("span", read).textContent = looksLikeUrl(text.value) ? "Haal recept van deze link" : "Maak er een recept van"; };
  $("[data-photo]", body).onclick = () => {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
    inp.onchange = () => {
      photo = inp.files[0] || null; picked.hidden = !photo;
      if (photo) { picked.innerHTML = `<img alt=""><span>${esc(photo.name)}</span><button class="round plain" aria-label="Haal foto weg">${icon("x")}</button>`; $("img", picked).src = URL.createObjectURL(photo); $("button", picked).onclick = () => { photo = null; picked.hidden = true; }; }
    };
    inp.click();
  };
  $("[data-self]", body).onclick = async () => { s.close(); await createAndEdit({ title: "" }); };
  read.onclick = async () => {
    const value = text.value.trim(), isUrl = looksLikeUrl(value) && !photo;
    if (!value && !photo) { err.textContent = "Plak een recept of link, of kies een foto."; return; }
    if (!isUrl && !state.me.ai) { err.textContent = "De AI staat nog uit. Plak een link, of vul het zelf in."; return; }
    const label = read.innerHTML;
    read.disabled = true; read.innerHTML = `<span class="typing"><i></i><i></i><i></i></span>`; err.textContent = "";
    try {
      let r;
      if (isUrl) r = await api("/api/import", { json: { url: value } });
      else {
        const fd = new FormData(); fd.append("text", value);
        if (photo) fd.append("photo", await shrinkPhoto(photo));
        r = await api("/api/recipes", { json: await api("/api/ai/parse", { method: "POST", body: fd }) });
      }
      replaceRecipe(r); s.close(); go(`#/recept/${r.id}`); toast("Recept staat in jullie boek ✓");
    } catch (ex) { err.textContent = ex.message; read.disabled = false; read.innerHTML = label; }
  };
}

export async function createAndEdit(draft) {
  const r = await api("/api/recipes", { json: { ...draft, title: draft.title || "Nieuw recept" } });
  replaceRecipe(r);
  go(`#/recept/${r.id}`);
  setTimeout(() => editSheet(r), 200);
  return r;
}

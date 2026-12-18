// The book: every recipe as a tile, with search and quick filters.
import { $, $$, app, state, api, esc, icon, hue, kindIcon, plural, toast, attachMic, shrinkPhoto, replaceRecipe } from "../core.js";
import { shell, go } from "../shell.js";
import { openSheet, openMenu, confirmSheet } from "../ui.js";
import { installState, requestInstall } from "../backend.js";
import { flag, COUNTRIES } from "../flags.js";
import { MOMENTS, momentOf, nowMoment, greeting } from "../moments.js";
import { editSheet, servingsSheet } from "./recipe.js";

export const originOf = (r) => r.origin.split(",")[0].trim();
const withFlag = (o) => (flag(o) ? `${flag(o)} ${o}` : o);
// Diet and speed filters: only shown when a recipe in the book has them.
const DIETS = [["vegetarisch", "Vegetarisch"], ["vegan", "Vegan"], ["glutenvrij", "Glutenvrij"], ["lactosevrij", "Lactosevrij"], ["snel", "Binnen 30 min"]];
const hasDiet = (r, k) => (k === "snel" ? r.minutes > 0 && r.minutes <= 30 : r.tags.includes(k) || (k === "vegetarisch" && r.tags.includes("vegan")));
const meta = (r) => [withFlag(originOf(r)), r.minutes ? `${r.minutes} min` : ""].filter(Boolean).join(" · ");

export const placeholder = (r, cls = "") =>
  `<div class="noimg m-${momentOf(r).id} ${cls}">${icon(kindIcon(r))}</div>`;

/** A tile. With `badge` it says on the photo which moment of the day it is for. */
function cardHtml(r, { badge = false, feature = false } = {}) {
  const img = r.thumb_url ? `<img src="${r.thumb_url}" alt="" loading="lazy" decoding="async">` : placeholder(r);
  const m = momentOf(r);
  return `<a class="card${feature ? " feature" : ""}" href="#recept" data-go="#/recept/${r.id}"><div class="ph">${img}${badge ? `<span class="moment-tag m-${m.id}">${icon(m.icon)}${m.label}</span>` : ""}${r.favorite ? `<span class="fav">${icon("heart", "Favoriet", true)}</span>` : ""}</div>
    <div class="t">${esc(r.title)}</div>
    <div class="m">${r.rating ? `<span class="rate">${icon("star", "", true)}${String(r.rating).replace(".", ",")}</span>` : ""}${esc(meta(r))}</div></a>`;
}

function matches(r) {
  const q = state.q.trim().toLowerCase();
  if (state.moment && momentOf(r).id !== state.moment) return false;
  if (state.fav && !r.favorite) return false;
  if (state.origin && originOf(r) !== state.origin) return false;
  if (state.diet && !hasDiet(r, state.diet)) return false;
  if (!q) return true;
  const hay = [r.title, r.origin, r.category, momentOf(r).label, r.story, r.tags.join(" "), r.ingredients.map((i) => i.name).join(" ")].join(" ").toLowerCase();
  return q.split(/\s+/).every((w) => hay.includes(w));
}

export function renderList() {
  const all = state.recipes;
  const origins = [...new Set(all.map(originOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, "nl"));
  if (state.origin && !origins.includes(state.origin)) state.origin = "";
  const diets = DIETS.filter(([k]) => all.some((r) => hasDiet(r, k)));
  if (state.diet && !diets.some(([k]) => k === state.diet)) state.diet = "";
  const count = (id) => all.filter((r) => momentOf(r).id === id).length;
  const now = nowMoment();
  const sub = all.length ? [plural(all.length, "recept", "recepten"), origins.length > 1 ? `${origins.length} landen en plekken` : ""].filter(Boolean).join(" · ") : "";
  const initial = state.me.name ? esc(state.me.name.slice(0, 1).toUpperCase()) : icon("person");

  shell("recepten", `<header class="topbar">
      <button class="round avatar" data-me aria-label="Menu">${initial}</button>
      <span class="small-title">Recepten</span>
      <button class="round" data-new aria-label="Nieuw recept">${icon("plus")}</button></header>
    <h1 class="large-title">${greeting()}${state.me.name ? `, ${esc(state.me.name)}` : ""}</h1>
    ${sub ? `<p class="subtitle">${esc(sub)}</p>` : ""}
    ${all.length ? `<label class="search">${icon("search")}<span class="sr">Zoek</span><input type="search" enterkeyhint="search" placeholder="Zoek op naam, land, ingrediënt" value="${esc(state.q)}"></label>
    <div class="moments" role="group" aria-label="Moment van de dag"></div>
    <div class="filters" role="group" aria-label="Filter"></div>` : ""}
    <div id="list"></div>`);

  const drawFilters = () => {
    const rail = $(".moments", app), box = $(".filters", app); if (!box) return;
    rail.innerHTML = MOMENTS.map((m) => `<button class="moment m-${m.id}" data-m="${m.id}" aria-pressed="${state.moment === m.id}" ${count(m.id) ? "" : "disabled"}>
      <span class="ic">${icon(m.icon)}</span><span class="l">${m.label}</span><span class="c">${count(m.id)}</span>${m.id === now.id && count(m.id) ? `<i class="now-dot" title="Past bij dit moment"></i>` : ""}</button>`).join("");
    $$("[data-m]", rail).forEach((b) => (b.onclick = () => { state.moment = state.moment === b.dataset.m ? "" : b.dataset.m; drawFilters(); drawGrid(); }));
    box.innerHTML = `<button class="chip" data-fav aria-pressed="${state.fav}">${icon("heart")}Favorieten</button>` +
      diets.map(([k, l]) => `<button class="chip" data-d="${k}" aria-pressed="${state.diet === k}">${l}</button>`).join("") +
      (origins.length ? `<span class="chip-sep"></span>` + origins.map((o) => `<button class="chip" data-o="${esc(o)}" aria-pressed="${state.origin === o}">${flag(o) ? `<span class="flag">${flag(o)}</span>` : icon("pin")}${esc(o)}</button>`).join("") : "");
    $("[data-fav]", box).onclick = () => { state.fav = !state.fav; drawFilters(); drawGrid(); };
    $$("[data-d]", box).forEach((b) => (b.onclick = () => { state.diet = state.diet === b.dataset.d ? "" : b.dataset.d; drawFilters(); drawGrid(); }));
    $$("[data-o]", box).forEach((b) => (b.onclick = () => { state.origin = state.origin === b.dataset.o ? "" : b.dataset.o; drawFilters(); drawGrid(); }));
  };
  // Nothing chosen: one shelf per moment, the one that fits the clock first and largest.
  const shelves = () => {
    const order = [now, ...MOMENTS.filter((m) => m.id !== now.id)];
    return order.map((m) => {
      const items = all.filter((r) => momentOf(r).id === m.id);
      if (!items.length) return "";
      const first = m.id === now.id;
      return `<section class="shelf m-${m.id}${first ? " first" : ""}" aria-label="${m.label}">
        <div class="shelf-head"><h2>${icon(m.icon)}${first ? `Nu: ${m.label.toLowerCase()}` : m.label}</h2><button class="link" data-all="${m.id}">Alles (${items.length})</button></div>
        <div class="shelf-row">${items.slice(0, 12).map((r) => cardHtml(r, { feature: first })).join("")}</div></section>`;
    }).join("") + discoverBanner();
  };
  const discoverBanner = (country = "") => (state.me.ai ? `<button class="discover" data-discover="${esc(country)}">${icon("sparkle")}<span><strong>${country ? `Ontdek meer uit ${esc(country)}` : "Nieuwe gerechten ontdekken"}</strong><small>${country ? "De chef stelt gerechten voor die nog niet in jullie boek staan." : "Kies een land en de chef stelt voor wat jullie nog niet kennen."}</small></span>${icon("next")}</button>` : "");
  const drawGrid = () => {
    const list = all.filter(matches);
    const active = state.q.trim() || state.moment || state.fav || state.origin || state.diet;
    const picked = MOMENTS.find((m) => m.id === state.moment);
    $("#list").innerHTML = all.length === 0
      ? `<div class="empty">${icon("book")}<h2>Jullie boek is nog leeg</h2><p>Plak een recept, spreek het in of maak een foto van een gerecht. De rest doe ik.</p><button class="btn btn-primary" data-new>Eerste recept</button></div>`
      : !active ? shelves()
      : list.length === 0
        ? `<div class="empty">${icon("search")}<h2>Niets gevonden</h2><p>Dit staat nog niet in jullie boek. Laat de chef iets nieuws voorstellen.</p><div class="btn-row center-row">${state.me.ai ? `<button class="btn btn-primary" data-discover="${esc(state.origin || (flag(state.q) ? state.q.trim() : ""))}">${icon("sparkle")}Ontdek nieuwe gerechten</button>` : ""}<button class="btn btn-accent" data-ask>Vraag de chef</button></div></div>`
        : `<div class="result-head"><h2>${picked ? picked.label : "Gevonden"}</h2><span>${plural(list.length, "recept", "recepten")}</span><button class="link" data-clear>Wis filters</button></div>
           <div class="grid">${list.map((r) => cardHtml(r, { badge: !picked })).join("")}</div>${state.origin ? `<div class="after-grid">${discoverBanner(state.origin)}</div>` : ""}`;
    $$("#list [data-discover]").forEach((b) => (b.onclick = () => discoverSheet(b.dataset.discover, state.moment)));
    $$("#list [data-new]").forEach((b) => (b.onclick = newRecipeSheet));
    $$("#list [data-all]").forEach((b) => (b.onclick = () => { state.moment = b.dataset.all; drawFilters(); drawGrid(); window.scrollTo({ top: 0 }); }));
    $("#list [data-clear]")?.addEventListener("click", () => { Object.assign(state, { moment: "", fav: false, origin: "", diet: "", q: "" }); const inp = $(".search input", app); if (inp) inp.value = ""; drawFilters(); drawGrid(); });
    $("#list [data-ask]")?.addEventListener("click", () => { state.chefDraft = state.q; go("#/chef"); });
  };
  drawFilters(); drawGrid();
  $(".topbar [data-new]").onclick = newRecipeSheet;
  $("[data-me]").onclick = (e) => openMenu(e.currentTarget, [
    { header: state.me.name ? `Hallo ${state.me.name}` : "Chef" },
    { label: "Over ons, voor de chef", icon: "person", run: profileSheet },
    installState() === "available" && { label: "Installeer als Mac-app", icon: "plus", run: installApp },
    window.chefAccount?.owner && { label: "Toegang en gebruik", icon: "person", run: () => window.open("/admin", "_blank") },
    window.chefAccount?.addToHome && { label: "Zet op beginscherm", icon: "plus", run: () => confirmSheet({ title: "Zet Chef op je beginscherm", text: "Tik onderin Safari op het deel-icoon en kies 'Zet op beginscherm'. Dan opent Chef als een gewone app.", action: "Begrepen", onConfirm: () => {} }) },
    window.chefAccount?.installPrompt && { label: "Installeer Chef", icon: "plus", run: () => window.chefAccount.installPrompt() },
    window.chefAccount && { label: "Uitloggen", icon: "x", run: () => window.chefAccount.logout() },
    window.chefAccount && { label: "Account verwijderen", icon: "x", danger: true, run: () => confirmSheet({ title: "Account verwijderen?", text: "Je chat en, als je alleen was, al je recepten worden gewist. Dit kan niet ongedaan.", action: "Verwijder alles", onConfirm: () => window.chefAccount.remove() }) },
  ]);
  const s = $(".search input", app);
  if (s) s.oninput = () => { state.q = s.value; drawGrid(); };
}

// ---------- discover: dishes from a country that are not in the book yet ----------
export function discoverSheet(country = "", moment = "") {
  const body = document.createElement("div");
  const picks = [...new Set([...(country ? [country] : []), ...COUNTRIES])];
  body.innerHTML = `
    <div class="chips pickable" role="group" aria-label="Land">${picks.map((c) => `<button class="chip" type="button" data-c="${esc(c)}" aria-pressed="${c === country}"><span class="flag">${flag(c)}</span>${esc(c)}</button>`).join("")}</div>
    <label class="fieldrow"><span>Ander land of een wens</span><input class="field" name="wish" placeholder="Bijv. Georgië, of: iets met vis, vegetarisch" autocomplete="off"></label>
    <div class="chips pickable" role="group" aria-label="Moment">${MOMENTS.map((m) => `<button class="chip m-${m.id}" type="button" data-mo="${m.id}" aria-pressed="${m.id === moment}">${icon(m.icon)}${m.label}</button>`).join("")}</div>
    <div class="error" aria-live="assertive"></div>
    <button class="btn btn-primary block" data-find>${icon("sparkle")}<span>Kom met ideeën</span></button>
    <div class="ideas" aria-live="polite"></div>`;
  const s = openSheet({ title: "Ontdekken", left: "Klaar", body });
  const err = $(".error", body), find = $("[data-find]", body), ideas = $(".ideas", body), wish = $("input", body);
  $$("[data-c]", body).forEach((b) => (b.onclick = () => { country = country === b.dataset.c ? "" : b.dataset.c; $$("[data-c]", body).forEach((x) => x.setAttribute("aria-pressed", x.dataset.c === country)); }));
  $$("[data-mo]", body).forEach((b) => (b.onclick = () => { moment = moment === b.dataset.mo ? "" : b.dataset.mo; $$("[data-mo]", body).forEach((x) => x.setAttribute("aria-pressed", x.dataset.mo === moment)); }));
  const cheffing = `<span class="cheffing">Wordt gecheft<span class="typing"><i></i><i></i><i></i></span></span>`;
  find.onclick = async () => {
    const label = find.innerHTML; find.disabled = true; find.innerHTML = cheffing; err.textContent = "";
    try {
      const list = await api("/api/discover", { json: { country, moment: MOMENTS.find((m) => m.id === moment)?.label || "", wish: wish.value.trim() } });
      if (!list.length) throw new Error("Daar kwam niets uit. Probeer een ander land.");
      ideas.innerHTML = list.map((d, i) => `<div class="idea"><div class="idea-text"><strong>${esc(d.title)}</strong>
        <span>${[withFlag(d.origin), momentOf(d).label, d.minutes ? `${d.minutes} min` : ""].filter(Boolean).map(esc).join(" · ")}</span><p>${esc(d.pitch)}</p></div>
        <button class="btn btn-accent btn-sm" data-make="${i}">Maak recept</button></div>`).join("");
      $$("[data-make]", ideas).forEach((b) => (b.onclick = async () => {
        const d = list[Number(b.dataset.make)], was = b.innerHTML;
        $$("[data-make]", ideas).forEach((x) => (x.disabled = true)); b.innerHTML = cheffing;
        try {
          const r = replaceRecipe(await api("/api/recipes", { json: await api("/api/discover/recipe", { json: { title: d.title, origin: d.origin, wish: wish.value.trim() } }) }));
          s.close(); go(`#/recept/${r.id}`); toast("Nieuw recept staat in jullie boek ✓");
        } catch (ex) { toast(ex.message); b.innerHTML = was; $$("[data-make]", ideas).forEach((x) => (x.disabled = false)); }
      }));
      find.innerHTML = `${icon("sparkle")}<span>Andere ideeën</span>`; find.disabled = false;
      ideas.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (ex) { err.textContent = ex.message; find.disabled = false; find.innerHTML = label; }
  };
}

function installApp() {
  requestInstall().then((res) => {
    if (res === "installed") toast("De app wordt geïnstalleerd ✓");
    else if (res !== "cancelled") toast("Installeren lukt hier niet. Kies in Claude: Install as app.", { ms: 5000 });
  }, () => toast("Installeren lukt hier niet. Kies in Claude: Install as app.", { ms: 5000 }));
}

// ---------- "Over ons": what the chef should always keep in mind ----------
function profileSheet() {
  const body = document.createElement("div");
  body.innerHTML = `<label class="fieldrow"><span>Goed om te weten voor de chef</span>
    <textarea class="field" name="notes" rows="6" placeholder="Bijv. we koken meestal voor 2. Imme eet geen koriander. Doordeweeks liever binnen 30 minuten. We hebben een airfryer.">${esc(state.me.notes || "")}</textarea>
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
    <label class="fieldrow"><span>Plak, typ of vertel</span><textarea class="field" name="text" rows="6" placeholder="Plak een link of de tekst van een recept. Of typ wat je nog weet: 'Pisco sour uit Cusco: 6 cl pisco, limoen, eiwit…'"></textarea></label>
    <div class="btn-row">
      <button class="btn btn-accent btn-sm mic" type="button" aria-pressed="false">${icon("mic")}Inspreken</button>
      <button class="btn btn-accent btn-sm" type="button" data-photo="recept">${icon("book")}Foto van recept</button>
      <button class="btn btn-accent btn-sm" type="button" data-photo="gerecht">${icon("camera")}Foto van gerecht</button>
    </div>
    <div class="picked" hidden></div>
    <div class="error" aria-live="assertive"></div>
    <button class="btn btn-primary block" data-read>${icon("sparkle")}<span>Maak er een recept van</span></button>
    <div class="center"><button class="link" data-self>Of vul het zelf in</button></div>`;
  const s = openSheet({ title: "Nieuw recept", body, focus: true });
  const text = $("textarea", body), err = $(".error", body), picked = $(".picked", body), read = $("[data-read]", body);
  let photo = null;
  attachMic($(".mic", body), text);
  // "recept": a cookbook page or a note to copy. "gerecht": a plate or loose ingredients to recognise.
  let mode = "recept";
  const label = () => { $("span", read).textContent = photo && mode === "gerecht" ? "Herken en maak het recept" : "Maak er een recept van"; };
  $$("[data-photo]", body).forEach((b) => (b.onclick = () => {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
    inp.onchange = () => {
      photo = inp.files[0] || null; picked.hidden = !photo; mode = b.dataset.photo;
      if (photo) {
        picked.innerHTML = `<img alt=""><span>${mode === "gerecht" ? "Ik herken het gerecht of de ingrediënten" : esc(photo.name)}</span><button class="round plain" aria-label="Haal foto weg">${icon("x")}</button>`;
        $("img", picked).src = URL.createObjectURL(photo); $("button", picked).onclick = () => { photo = null; picked.hidden = true; label(); };
        if (mode === "gerecht") text.placeholder = "Wil je iets anders dan normaal? Bijv. 'zonder koriander' of 'vegetarisch'.";
      }
      label();
    };
    inp.click();
  }));
  $("[data-self]", body).onclick = async () => { s.close(); await createAndEdit({ title: "" }); };
  read.onclick = async () => {
    const value = text.value.trim();
    if (!value && !photo) { err.textContent = "Plak een recept, of kies een foto."; return; }
    const isLink = looksLikeUrl(value) && !photo;
    if (isLink && !window.chefAccount?.readUrl) { err.textContent = "Een link kan ik hier niet openen. Kopieer de tekst van het recept en plak die."; return; }
    if (!state.me.ai) { err.textContent = "De chef is hier niet beschikbaar. Vul het zelf in."; return; }
    const label = read.innerHTML;
    read.disabled = true; read.innerHTML = `<span class="cheffing">Wordt gecheft<span class="typing"><i></i><i></i><i></i></span></span>`; err.textContent = "";
    try {
      let content = value, source = "";
      if (isLink) { const pg = await window.chefAccount.readUrl(value); content = pg.text; source = pg.url; }
      const fd = new FormData(); fd.append("text", content); fd.append("mode", photo ? mode : "recept"); if (source) fd.append("source", source);
      if (photo) fd.append("photo", await shrinkPhoto(photo, 1600));
      const r = await api("/api/recipes", { json: await api("/api/ai/parse", { method: "POST", body: fd }) });
      replaceRecipe(r); s.close(); go(`#/recept/${r.id}`); toast("Recept staat in jullie boek ✓");
      if (!(photo && mode === "gerecht") && r.ingredients?.length) setTimeout(() => servingsSheet(r), 350);
    } catch (ex) { err.textContent = ex.message; read.disabled = false; read.innerHTML = label; }
  };
}

export async function createAndEdit(draft) {
  const r = await api("/api/recipes", { json: { ...draft, title: draft.title || "Nieuw recept" } });
  replaceRecipe(r);
  go(`#/recept/${r.id}`);
  setTimeout(() => editSheet(r, { fresh: true }), 200);
  return r;
}

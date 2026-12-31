// The book: every recipe as a tile, with search and quick filters.
import { itemKey } from "../ingredients.js";
import { $, $$, app, state, api, esc, icon, hue, kindIcon, plural, toast, attachMic, shrinkPhoto, replaceRecipe, cheffing } from "../core.js";
import { shell, go, currentHash, onAct, onTheStove } from "../shell.js";
import { openSheet, openMenu, confirmDanger } from "../ui.js";
import { installState, requestInstall } from "../backend.js";
import { flag, COUNTRIES } from "../flags.js";
import { MOMENTS, momentOf, nowMoment, greeting } from "../moments.js";
import { editSheet, dropEmptyNew } from "./recipe.js";

export const originOf = (r) => r.origin.split(",")[0].trim();
const withFlag = (o) => (flag(o) ? `${flag(o)} ${o}` : o);
// Diet and speed filters: only shown when a recipe in the book has them.
const DIETS = [["vegetarisch", "Vegetarisch"], ["vegan", "Vegan"], ["glutenvrij", "Glutenvrij"], ["lactosevrij", "Lactosevrij"], ["snel", "Binnen 30 min"]];
const hasDiet = (r, k) => (k === "snel" ? r.minutes > 0 && r.minutes <= 30 : r.tags.includes(k) || (k === "vegetarisch" && r.tags.includes("vegan")));
const meta = (r) => [withFlag(originOf(r)), r.minutes ? `${r.minutes} min` : ""].filter(Boolean).join(" · ");

export const placeholder = (r, cls = "") =>
  `<div class="noimg m-${momentOf(r).id} ${cls}">${icon(kindIcon(r))}</div>`;

/** A tile. With `badge` it says on the photo which moment of the day it is for. */
function cardHtml(r, { badge = false } = {}) {
  const img = r.thumb_url ? `<img src="${esc(r.thumb_url)}" alt="" loading="lazy" decoding="async">` : placeholder(r);
  const m = momentOf(r);
  return `<a class="dish" href="#recept" data-go="#/recept/${esc(r.id)}"><div class="dish-photo">${img}${badge ? `<span class="dish-tag m-${m.id}">${icon(m.icon)}${m.label}</span>` : ""}${r.favorite ? `<span class="dish-fav">${icon("heart", "Favoriet", true)}</span>` : ""}</div>
    <div class="dish-name">${esc(r.title)}</div>
    <div class="dish-line">${r.rating ? `<span class="dish-rate">${icon("star", "", true)}${String(r.rating).replace(".", ",")}</span>` : ""}${esc(meta(r))}</div></a>`;
}

/** "italie" finds Italië. */
const plain = (t) => t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

function matches(r) {
  const q = plain(state.q.trim());
  if (state.moment && momentOf(r).id !== state.moment) return false;
  if (state.fav && !r.favorite) return false;
  if (state.origin && originOf(r) !== state.origin) return false;
  if (!state.diet.every((k) => hasDiet(r, k))) return false;
  if (!q) return true;
  const hay = plain([r.title, r.origin, r.category, momentOf(r).label, r.story, r.tags.join(" "), r.ingredients.map((i) => i.name).join(" ")].join(" "));
  return q.split(/\s+/).every((w) => hay.includes(w));
}

// ---------- ready for you ----------
let ideaTurn = 0;
const DAY = 86_400_000;
const daysAgo = (r) => (r.last_cooked ? Math.floor((Date.now() - new Date(r.last_cooked)) / DAY) : null);
const cookedLine = (r) => { const d = daysAgo(r); return d == null ? "nog niet gemaakt" : d < 1 ? "vandaag nog gemaakt" : d < 14 ? `${plural(d, "dag", "dagen")} geleden gemaakt` : `al ${Math.floor(d / 7)} weken niet gemaakt`; };
/** Dinner ideas from the book: loved and long ago first, what was just eaten last. Changes every day by itself. */
function dinnerIdeas() {
  const food = state.recipes.filter((r) => r.kind !== "drinken" && r.ingredients.length && r.steps.length);
  const dinner = food.filter((r) => momentOf(r).id === "diner"), pool = dinner.length ? dinner : food.filter((r) => momentOf(r).id === "lunch");
  const today = Math.floor(Date.now() / DAY);
  const luck = (r) => [...`${r.id}${today}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7) / 50;
  const score = (r) => Math.min(daysAgo(r) ?? 45, 60) + (r.rating || 3) * 6 + (r.favorite ? 12 : 0) + luck(r);
  return pool.sort((a, b) => score(b) - score(a));
}
function readyRows() {
  const all = state.recipes, rows = [], open = state.shopping.filter((s) => !s.checked);
  if (!all.length) return rows;
  const pic = (r) => (r.thumb_url ? `<img src="${esc(r.thumb_url)}" alt="">` : placeholder(r));
  // Everything for a dish is in: that one is ready to cook.
  const inHouse = [...new Set(state.shopping.map((s) => s.recipe).filter(Boolean))].filter((id) => !open.some((s) => s.recipe === id)).map((id) => all.find((r) => r.id === id)).find((r) => r && !r.list?.off);
  for (const { hash, step } of onTheStove().slice(0, 2)) {
    const pot = all.find((r) => `#/recept/${r.id}` === hash);
    if (pot?.steps.length > step) rows.push({ sign: pic(pot), title: `Verder met ${pot.title}`, sub: `Stap ${step + 1} van ${pot.steps.length}`, run: () => go(hash, step) });
  }
  if (rows.length) { /* first what is on the stove */ }
  else if (inHouse) rows.push({ sign: pic(inHouse), title: `${inHouse.title} maken`, sub: "Alle boodschappen zijn binnen", run: () => go(`#/recept/${inHouse.id}`) });
  else {
    const ideas = dinnerIdeas(), r = ideas[ideaTurn % (ideas.length || 1)], h = new Date().getHours();
    const sub = r && [cookedLine(r), r.minutes ? `${r.minutes} min` : ""].filter(Boolean).join(" · ");
    if (r) rows.push({ sign: pic(r), title: `${h >= 5 && h < 21 ? "Vanavond" : "Morgen"} ${r.title}?`, sub: sub[0].toUpperCase() + sub.slice(1), other: ideas.length > 1, run: () => go(`#/recept/${r.id}`) });
  }
  const n = new Set(open.map((s) => `${s.aisle}|${itemKey(s.name)}`)).size;
  if (n) rows.push({ sign: icon("cart"), title: `Nog ${plural(n, "ding", "dingen")} te halen`, sub: [...new Set(open.map((s) => s.source).filter(Boolean))].join(", ") || "Op jullie boodschappenlijst", run: () => go("#/boodschappen") });
  const half = all.find((r) => !r.steps.length || !r.ingredients.length);
  if (half) rows.push({ sign: icon("pencil"), title: `${half.title} is nog niet af`, sub: half.ingredients.length ? "Er staan nog geen stappen in" : "Er staan nog geen ingrediënten in", run: () => { go(`#/recept/${half.id}`); setTimeout(() => editSheet(half), 250); } });
  else if (all.length < 6) rows.push({ sign: icon("plus"), title: "Zet er een recept bij", sub: "Een link of foto is genoeg", run: newRecipeSheet });
  return rows.slice(0, 3);
}

export function renderList() {
  dropEmptyNew();
  const all = state.recipes;
  const origins = [...new Set(all.map(originOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, "nl"));
  if (state.origin && !origins.includes(state.origin)) state.origin = "";
  const diets = DIETS.filter(([k]) => all.some((r) => hasDiet(r, k)));
  state.diet = state.diet.filter((x) => diets.some(([k]) => k === x));
  const count = (id) => all.filter((r) => momentOf(r).id === id).length;
  const now = nowMoment();
  const hello = `${greeting()}${state.me.name ? `, ${state.me.name}` : ""}`;
  const face = state.me.name ? esc(state.me.name.slice(0, 1).toUpperCase()) : icon("person");

  shell("recepten", `<p class="lead">${esc(hello)}</p>
    <div id="ready"></div>
    ${all.length ? `<label class="search-field-wrap find">${icon("search")}<span class="sr">Zoek</span><input class="search-field" type="search" enterkeyhint="search" placeholder="Zoek op naam, land of ingrediënt" value="${esc(state.q)}"></label>
    <div class="rail moments" role="group" aria-label="Moment van de dag"></div>
    <div class="rail filters" role="group" aria-label="Filter"></div>` : ""}
    <div id="list"></div>`, { title: "Recepten", actions: [{ id: "new", label: "Nieuw recept", icon: "plus" }, { id: "me", label: "Menu", face }] });

  const drawFilters = () => {
    const rail = $(".moments", app), box = $(".filters", app); if (!box) return;
    rail.innerHTML = MOMENTS.map((m) => `<button class="moment m-${m.id}" data-m="${m.id}" aria-pressed="${state.moment === m.id}" ${count(m.id) ? "" : "disabled"}>
      <span class="moment-sign">${icon(m.icon)}</span><span class="moment-name">${m.label}</span><span class="moment-count">${count(m.id)}</span>${m.id === now.id && count(m.id) ? `<i class="now-dot" title="Past bij dit moment"></i>` : ""}</button>`).join("");
    $$("[data-m]", rail).forEach((b) => (b.onclick = () => { state.moment = state.moment === b.dataset.m ? "" : b.dataset.m; drawFilters(); drawGrid(); }));
    box.innerHTML = `<button class="chip" data-fav aria-pressed="${state.fav}">${icon("heart")}Favorieten</button>` +
      diets.map(([k, l]) => `<button class="chip" data-d="${k}" aria-pressed="${state.diet.includes(k)}">${l}</button>`).join("") +
      (origins.length ? `<span class="rail-sep"></span>` + origins.map((o) => `<button class="chip" data-o="${esc(o)}" aria-pressed="${state.origin === o}">${flag(o) ? `<span class="flag">${flag(o)}</span>` : icon("pin")}${esc(o)}</button>`).join("") : "");
    $("[data-fav]", box).onclick = () => { state.fav = !state.fav; drawFilters(); drawGrid(); };
    $$("[data-d]", box).forEach((b) => (b.onclick = () => { const k = b.dataset.d; state.diet = state.diet.includes(k) ? state.diet.filter((x) => x !== k) : [...state.diet, k]; drawFilters(); drawGrid(); }));
    $$("[data-o]", box).forEach((b) => (b.onclick = () => { state.origin = state.origin === b.dataset.o ? "" : b.dataset.o; drawFilters(); drawGrid(); }));
  };
  // Nothing chosen: one shelf per moment, the one that fits the clock first and largest.
  const shelves = () => {
    const night = new Date().getHours() >= 2 && new Date().getHours() < 5;
    const order = [now, ...MOMENTS.filter((m) => m.id !== now.id)];
    return `<div class="shelves">${order.map((m) => {
      const items = all.filter((r) => momentOf(r).id === m.id);
      if (!items.length) return "";
      const first = m.id === now.id;
      return `<section class="shelf m-${m.id}${first ? " first" : ""}" aria-label="${m.label}">
        <div class="shelf-head"><h2><span class="moment-sign">${icon(m.icon)}</span>${first ? `${night ? "Straks" : "Nu"}: ${m.label.toLowerCase()}` : m.label}</h2>${items.length > 2 ? `<button class="link" data-all="${m.id}">Alles (${items.length})</button>` : ""}</div>
        <div class="rail">${items.slice(0, 12).map((r) => cardHtml(r)).join("")}</div></section>`;
    }).join("")}${discoverBanner()}</div>`;
  };
  const discoverBanner = (country = "") => (state.me.ai ? `<button class="discover" data-discover="${esc(country)}">${icon("sparkle")}<span class="discover-text"><strong>${country ? `Ontdek meer uit ${esc(country)}` : "Nieuwe gerechten ontdekken"}</strong></span>${icon("next")}</button>` : "");
  // Nothing found says what you asked for: a chosen chip can be scrolled out of sight.
  const filters = () => [MOMENTS.find((m) => m.id === state.moment)?.label, state.fav && "Favorieten", ...diets.filter(([k]) => state.diet.includes(k)).map(([, l]) => l), state.origin].filter(Boolean);
  const why = () => {
    const f = filters(), q = state.q.trim();
    if (f.length) return `Geen recept past bij ${[...f, q && `"${q}"`].filter(Boolean).join(" + ")}.`;
    return `"${q}" staat nog niet in jullie boek.`;
  };
  const drawGrid = () => {
    const list = all.filter(matches);
    const active = state.q.trim() || state.moment || state.fav || state.origin || state.diet.length;
    const picked = MOMENTS.find((m) => m.id === state.moment);
    drawReady(!active);
    $("#list").innerHTML = all.length === 0
      ? state.me.ai
        ? `<div class="first-pick"><h2 class="empty-title">Kies je eerste recept</h2><div class="group">${FIRST.map(([t, o], i) => `<button class="set-row is-plain plain-btn" data-first="${i}"><span class="flag">${flag(o)}</span><span class="set-text item-name">${esc(t)}</span>${icon("next")}</button>`).join("")}</div><p class="form-error" role="alert"></p><button class="btn btn-accent wide" data-new>${icon("plus")}Voeg je eigen recept toe</button></div>`
        : `<div class="empty-state"><span class="empty-icon">${icon("book")}</span><h2 class="empty-title">Jullie boek is nog leeg</h2><button class="btn btn-primary empty-action" data-new>Voeg eerste recept toe</button></div>`
      : !active ? shelves()
      : list.length === 0
        ? `<div class="empty-state"><span class="empty-icon">${icon("search")}</span><h2 class="empty-title">Niets gevonden</h2><p class="empty-line">${esc(why())}</p><div class="chip-row empty-action">${filters().length ? `<button class="btn btn-primary" data-clear>Wis filters</button>` : ""}${state.me.ai ? `<button class="btn ${filters().length ? "btn-accent" : "btn-primary"}" data-discover="${esc(state.origin || (flag(state.q) ? state.q.trim() : ""))}">${icon("sparkle")}Ontdek nieuwe gerechten</button>` : ""}<button class="btn btn-accent" data-ask>Vraag de chef</button></div></div>`
        : `<div class="shelf-head"><h2>${picked ? picked.label : "Gevonden"}</h2><span class="shelf-note">${plural(list.length, "recept", "recepten")}</span><button class="link" data-clear>Wis filters</button></div>
           <div class="dishes">${list.map((r) => cardHtml(r, { badge: !picked })).join("")}</div>${state.origin ? `${discoverBanner(state.origin)}` : ""}`;
    $$("#list [data-discover]").forEach((b) => (b.onclick = () => discoverSheet(b.dataset.discover, state.moment)));
    $$("#list [data-new]").forEach((b) => (b.onclick = newRecipeSheet));
    $$("#list [data-first]").forEach((b) => (b.onclick = () => firstRecipe(b)));
    $$("#list [data-all]").forEach((b) => (b.onclick = () => { state.moment = b.dataset.all; drawFilters(); drawGrid(); window.scrollTo({ top: 0 }); }));
    $("#list [data-clear]")?.addEventListener("click", () => { Object.assign(state, { moment: "", fav: false, origin: "", diet: [], q: "" }); const inp = $(".find input", app); if (inp) inp.value = ""; drawFilters(); drawGrid(); });
    $("#list [data-ask]")?.addEventListener("click", () => { state.chefDraft = state.q; go("#/chef"); });
  };
  // Ready for you: at most three things you can do right now, all from the book and the list itself.
  function drawReady(show) {
    const box = $("#ready"), rows = show ? readyRows() : [];
    box.innerHTML = rows.length ? `<h2 class="group-label">Klaar voor je</h2><div class="group">${rows.map((r, i) => `<div class="set-row is-plain ready">
      <button class="plain-btn ready-main" data-ready="${i}"><span class="ready-sign">${r.sign}</span><span class="set-text"><span class="set-title"><strong>${esc(r.title)}</strong></span><span class="set-sub item-from">${esc(r.sub)}</span></span></button>
      ${r.other ? `<button class="round-btn round-plain hit" data-other aria-label="Ander idee" title="Ander idee">${icon("again")}</button>` : icon("next")}</div>`).join("")}</div>` : "";
    $$("[data-ready]", box).forEach((b) => (b.onclick = () => rows[Number(b.dataset.ready)].run()));
    $("[data-other]", box)?.addEventListener("click", () => { ideaTurn++; drawReady(true); $("[data-other]", box)?.focus({ preventScroll: true }); });
  }
  drawFilters(); drawGrid();
  onAct("new", () => newRecipeSheet());
  onAct("me", (b) => openMenu(b, [
    { header: state.me.name ? `Hallo ${state.me.name}` : "Chef" },
    { label: "Over ons, voor de chef", icon: "person", run: profileSheet },
    installState() === "available" && { label: "Installeer als Mac-app", icon: "plus", run: installApp },
    window.chefAccount?.owner && { label: "Toegang en gebruik", icon: "person", run: () => location.assign("/admin") },
    window.chefAccount?.addToHome && { label: "Zet op beginscherm", icon: "plus", run: homeScreenSheet },
    window.chefAccount?.installPrompt && { label: "Installeer Chef", icon: "plus", run: () => window.chefAccount.installPrompt() },
    globalThis.chFeedback && { label: "Feedback", icon: "pencil", run: () => globalThis.chFeedback.open() },
    window.chefAccount && { label: "Uitloggen", icon: "logout", run: () => window.chefAccount.logout() },
    window.chefAccount && { label: "Account verwijderen", icon: "trash", danger: true, run: () => confirmDanger({ title: "Account verwijderen?", text: "Je chat en, als je alleen was, al je recepten worden gewist. Dit kan niet ongedaan.", action: "Verwijder alles", onConfirm: () => window.chefAccount.remove() }) },
  ]));
  const s = $(".find input", app);
  if (s) s.oninput = () => { state.q = s.value; drawGrid(); };
}

function homeScreenSheet() {
  const body = document.createElement("p");
  body.className = "sheet-lead"; body.textContent = "Tik in Safari op het deel-icoon en kies 'Zet op beginscherm'.";
  openSheet({ title: "Zet Chef op je beginscherm", left: "Klaar", body });
}

// ---------- discover: dishes from a country that are not in the book yet ----------
export function discoverSheet(country = "", moment = "") {
  const body = document.createElement("div");
  const picks = [...new Set([...(country ? [country] : []), ...COUNTRIES])];
  const land = (c) => `<button class="chip" type="button" data-c="${esc(c)}" aria-pressed="${c === country}"><span class="flag">${flag(c)}</span>${esc(c)}</button>`;
  body.innerHTML = `
    <div class="chip-row" role="group" aria-label="Land">${picks.slice(0, 8).map(land).join("")}</div>
    <label class="labelled"><span>Of typ waar je zin in hebt</span><input class="field" name="wish" placeholder="Bijv. iets met vis" autocomplete="off"></label>
    <details class="fold-row"${moment ? " open" : ""}><summary><span class="fold-label">Meer kiezen</span>${icon("next")}</summary><div class="fold-body">
    <div class="chip-row" role="group" aria-label="Meer landen">${picks.slice(8).map(land).join("")}</div>
    <div class="chip-row" role="group" aria-label="Moment">${MOMENTS.map((m) => `<button class="chip" type="button" data-mo="${m.id}" aria-pressed="${m.id === moment}">${icon(m.icon)}${m.label}</button>`).join("")}</div></div></details>
    <p class="form-error" role="alert"></p>
    <button class="btn btn-primary wide" data-find>${icon("sparkle")}<span>Kom met ideeën</span></button>
    <div class="ideas" aria-live="polite"></div>`;
  const s = openSheet({ title: "Ontdekken", left: "Klaar", body });
  const clear = () => { ideas.innerHTML = ""; }, err = $(".form-error", body), find = $("[data-find]", body), ideas = $(".ideas", body), wish = $("input", body);
  $$("[data-c]", body).forEach((b) => (b.onclick = () => { clear(); country = country === b.dataset.c ? "" : b.dataset.c; $$("[data-c]", body).forEach((x) => x.setAttribute("aria-pressed", x.dataset.c === country)); }));
  $$("[data-mo]", body).forEach((b) => (b.onclick = () => { clear(); moment = moment === b.dataset.mo ? "" : b.dataset.mo; $$("[data-mo]", body).forEach((x) => x.setAttribute("aria-pressed", x.dataset.mo === moment)); }));
  find.onclick = async () => {
    const label = find.innerHTML; find.disabled = true; find.innerHTML = cheffing(); err.textContent = "";
    try {
      const list = await api("/api/discover", { json: { country, moment: MOMENTS.find((m) => m.id === moment)?.label || "", wish: wish.value.trim() } });
      if (!list.length) throw new Error("Daar kwam niets uit. Probeer een ander land.");
      ideas.innerHTML = `<div class="group">${list.map((d, i) => `<div class="set-row is-plain idea"><div class="set-text"><div class="set-title"><strong>${esc(d.title)}</strong></div>
        <div class="set-sub">${[withFlag(d.origin), momentOf(d).label, d.minutes ? `${d.minutes} min` : ""].filter(Boolean).map(esc).join(" · ")}</div><p class="idea-pitch">${esc(d.pitch)}</p></div>
        <button class="btn btn-accent btn-sm" data-make="${i}">Maak recept</button></div>`).join("")}</div>`;
      $$(".idea", ideas).forEach((row) => (row.onclick = (e) => { if (!e.target.closest("button")) $("[data-make]", row).click(); }));
      $$("[data-make]", ideas).forEach((b) => (b.onclick = async () => {
        const d = list[Number(b.dataset.make)], was = b.innerHTML;
        $$("[data-make]", ideas).forEach((x) => (x.disabled = true)); b.innerHTML = cheffing();
        try {
          const r = replaceRecipe(await api("/api/recipes", { json: await api("/api/discover/recipe", { json: { title: d.title, origin: d.origin, wish: wish.value.trim() } }) }));
          s.close(); go(`#/recept/${r.id}`);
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
  body.innerHTML = `<label class="labelled"><span>Goed om te weten voor de chef</span>
    <textarea class="field" name="notes" rows="6" placeholder="Bijv. we koken voor 2, geen koriander, doordeweeks snel klaar.">${esc(state.me.notes || "")}</textarea>
    </label>`;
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

// A brand-new book: well-known dishes, the chef writes the one you tap.
const FIRST = [["Spaghetti carbonara", "Italië"], ["Groene curry met kip", "Thailand"], ["Shakshuka", "Israël"], ["Pannenkoeken", "Nederland"]];
async function firstRecipe(b) {
  const all = $$("[data-first], [data-new]", b.closest(".first-pick")), name = $(".item-name", b), err = $(".first-pick .form-error"), [title, origin] = FIRST[Number(b.dataset.first)];
  all.forEach((x) => (x.disabled = true)); name.innerHTML = cheffing(); err.textContent = "";
  try {
    const r = replaceRecipe(await api("/api/recipes", { json: await api("/api/discover/recipe", { json: { title, origin } }) }));
    if (currentHash() === "#/recepten") go(`#/recept/${r.id}`); // walked away meanwhile: it simply waits in the book
  } catch (ex) { err.textContent = ex.message; name.textContent = title; all.forEach((x) => (x.disabled = false)); }
}

// ---------- new recipe: paste text or a link, dictate, photograph, or fill in yourself ----------
const looksLikeUrl = (t) => /^https?:\/\/\S+$/i.test(t.trim());

let newDraft = ""; try { newDraft = localStorage.getItem("rb_draft") || ""; } catch { /* private mode */ }
const keepDraft = (t) => { newDraft = t; try { localStorage.setItem("rb_draft", t); } catch { /* in memory */ } };
export function newRecipeSheet() {
  const body = document.createElement("div");
  body.innerHTML = `
    <label class="labelled"><span>Plak, typ of vertel</span><textarea class="field" name="text" rows="6" placeholder="Een link, de tekst, of wat je nog weet"></textarea></label>
    <div class="chip-row">
      <button class="btn btn-accent btn-sm mic" type="button" aria-pressed="false">${icon("mic")}Inspreken</button>
      <button class="btn btn-accent btn-sm" type="button" data-photo>${icon("camera")}Foto</button>
    </div>
    <div class="picked" hidden></div>
    <p class="form-error" role="alert"></p>
    <button class="btn btn-primary wide" data-read>${icon("sparkle")}<span>Maak er een recept van</span></button>
    <button class="link wide" data-self>Vul het zelf in</button>`;
  let keep = false;
  const s = openSheet({ title: "Nieuw recept", body, focus: true, onClose: () => { // closed: a clean sheet next time, with one tap back; only a closed app keeps your words by itself
    const words = text.value; if (!words.trim() || keep) return;
    keepDraft(""); toast("Tekst weggegooid", { action: "Zet terug", run: () => { keepDraft(words); newRecipeSheet(); } });
  } });
  const text = $("textarea", body); text.value = newDraft; text.addEventListener("input", () => keepDraft(text.value));
  const err = $(".form-error", body), picked = $(".picked", body), read = $("[data-read]", body);
  let photo = null;
  attachMic($(".mic", body), text);
  // A cookbook page, a plate or an open fridge: the chef sees for itself which of the three it is.
  $("[data-photo]", body).onclick = () => {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
    inp.onchange = () => {
      err.textContent = ""; photo = inp.files[0] || null; picked.hidden = !photo;
      if (photo) {
        picked.innerHTML = `<img alt=""><span>${esc(photo.name)}</span><button class="round-btn round-plain" aria-label="Haal foto weg">${icon("x")}</button>`;
        $("img", picked).src = URL.createObjectURL(photo); $("button", picked).onclick = () => { photo = null; picked.hidden = true; };
      }
    };
    inp.click();
  };
  $("[data-self]", body).onclick = async () => { keep = true; s.close(); await createAndEdit({ title: "" }); };
  read.onclick = async () => {
    const value = text.value.trim();
    if (!value && !photo) { err.textContent = "Plak of typ eerst een recept, of kies een foto."; return; }
    const isLink = looksLikeUrl(value) && !photo;
    if (isLink && !window.chefAccount?.readUrl) { err.textContent = "Een link kan ik hier niet openen. Kopieer de tekst van het recept en plak die."; return; }
    if (!state.me.ai) { err.textContent = "De chef is hier niet beschikbaar. Vul het zelf in."; return; }
    const label = read.innerHTML;
    read.disabled = true; read.innerHTML = cheffing(); err.textContent = "";
    try {
      let content = value, source = "";
      if (isLink) { const pg = await window.chefAccount.readUrl(value); content = pg.text; source = pg.url; }
      const fd = new FormData(); fd.append("text", content);  if (source) fd.append("source", source);
      if (photo) fd.append("photo", await shrinkPhoto(photo, 1600));
      const r = await api("/api/recipes", { json: await api("/api/ai/parse", { method: "POST", body: fd }) });
      replaceRecipe(r); text.value = ""; keepDraft(""); s.close(); go(`#/recept/${r.id}`);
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

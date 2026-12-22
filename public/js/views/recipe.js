// One recipe: photo, ingredients that scale, steps with timers, and the cooking log.
import { $, $$, app, state, api, esc, icon, niceDate, plural, toast, haptic, shrinkPhoto, pickFile, replaceRecipe, cheffing } from "../core.js";
import { amountText, ingToLine, lineToIng, findTimers, fmtClock } from "../ingredients.js";
import { shell, go, currentHash, refreshBadge, onAct } from "../shell.js";
import { openSheet, openMenu, confirmDanger, stepperHtml, bindStepper } from "../ui.js";
import { startTimer, stopTimer, timerFor, onTimers } from "../timers.js";
import { placeholder } from "./list.js";
import { flag } from "../flags.js";
import { momentOf, CATEGORIES } from "../moments.js";
import { openCook } from "./cook.js";

const servingsWord = (r, n) => (r.kind === "drinken" ? (n === 1 ? "glas" : "glazen") : n === 1 ? "persoon" : "personen");
export const qtyText = (i, f = 1) => (i.qty ? amountText(i.qty * f, i.unit) : i.unit);
export const starsHtml = (n) => `<span class="stars" role="img" aria-label="${String(n).replace(".", ",")} van 5 sterren">${[1, 2, 3, 4, 5].map((i) => `<span class="${n >= i - 0.25 ? "on" : n >= i - 0.75 ? "half" : ""}">${icon("star", "", true)}</span>`).join("")}</span>`;

// Per recipe, for as long as the app is open: chosen servings and what you already have.
const memory = new Map();
const mem = (r) => { if (!memory.has(r.id)) memory.set(r.id, { n: r.servings, have: new Set() }); const m = memory.get(r.id); if (r.list?.servings) m.n = r.list.servings; return m; };

let stopTimerWatch = null;

export async function renderRecipe(id) {
  let r = state.recipes.find((x) => x.id == id);
  if (!r) { try { r = replaceRecipe(await api(`/api/recipes/${id}`)); } catch { return go("#/recepten"); } }
  const m = mem(r);
  const hero = r.photo_url ? `<img src="${r.photo_url}" alt="${esc(r.title)}">` : placeholder(r, "big");
  let source = "";
  try { if (r.source_url) source = new URL(r.source_url).hostname.replace(/^www\./, ""); } catch { /* bad link */ }

  const mo = momentOf(r);
  const facts = [r.origin && `${flag(r.origin) ? `${flag(r.origin)} ` : ""}${esc(r.origin)}`, r.minutes && `${r.minutes} min`, mo.label,
    r.category && r.category.toLowerCase() !== mo.label.toLowerCase() && esc(r.category[0].toUpperCase() + r.category.slice(1))].filter(Boolean).join(" · ");
  const tags = r.tags.filter((t) => t !== r.category);

  shell("recepten", `
    <div class="hero">${hero}${r.photo_url ? "" : `<button class="btn btn-sm btn-accent hero-add" data-addphoto>${icon("camera")}Foto toevoegen</button>`}</div>
    <div class="recipe-head">
      <h1 class="recipe-title">${esc(r.title)}</h1>
      <p class="facts">${facts}</p>
      ${tags.length ? `<div class="tags">${tags.map((t) => `<span class="badge">${esc(t)}</span>`).join("")}</div>` : ""}
      <div id="stats"></div>
      ${r.story ? `<p class="story">${esc(r.story)}</p>` : ""}
      <div class="go-row">
        <button class="btn btn-primary" data-cook ${r.steps.length ? "" : "disabled"}>${icon("play", "", true)}${r.kind === "drinken" ? "Start met maken" : "Start met koken"}</button>
        <button class="btn btn-accent" data-shop ${r.ingredients.length ? "" : "disabled"}>${icon("cart")}Op de lijst</button>
      </div>
      ${state.me.ai ? `<div class="go-row">
        <button class="btn btn-accent" data-variant>${icon("sparkle")}Pas aan</button>
        <button class="btn btn-accent" data-ask>${icon("chef")}Vraag de chef</button>
      </div>` : ""}
    </div>
    <div class="recipe-body">
      <section class="part part-stays" aria-labelledby="h-ing">
        <div class="shelf-head"><h2 id="h-ing">Ingrediënten</h2><div id="serv">${stepperHtml(`${m.n} ${servingsWord(r, m.n)}`)}</div></div>
        <div class="group" id="ings"></div>
        ${r.ingredients.length ? `<p class="hint">Tik aan wat je al in huis hebt.</p>` : ""}
      </section>
      <div>
        <section class="part" aria-labelledby="h-steps">
          <div class="shelf-head"><h2 id="h-steps">Bereiding</h2></div>
          ${r.steps.length ? `<ol class="steps-list">${r.steps.map((s, i) => `<li><span class="step-dot">${i + 1}</span><div class="step-body"><span class="how">${esc(s)}</span><div class="step-timers" data-step="${i}"></div></div></li>`).join("")}</ol>`
            : `<p class="hint">Nog geen stappen.</p><button class="btn btn-accent" data-edit>${icon("pencil")}Vul het recept aan</button>`}
        </section>
        <section class="part" aria-labelledby="h-log">
          <div class="shelf-head"><h2 id="h-log">Kooklog</h2><button class="btn btn-accent btn-sm" data-cooked>${icon("check")}Gemaakt</button></div>
          <div id="log"></div>
        </section>
        ${source ? `<p class="part"><a class="btn btn-accent btn-sm" href="${esc(r.source_url)}" target="_blank" rel="noopener noreferrer">${icon("link")}${esc(source)}</a></p>` : ""}
      </div>
    </div>`, { page: "recept", title: r.title, back: true, quiet: true, actions: [{ id: "fav", label: "Favoriet", icon: "heart", on: !!r.favorite }, { id: "more", label: "Meer", icon: "more" }] });
  window.scrollTo(0, 0);

  const drawIngs = () => {
    const f = m.n / (r.servings || 1);
    $("#ings").innerHTML = r.ingredients.map((i, idx) => `<button class="set-row is-plain plain-btn ing${m.have.has(idx) ? " is-got" : ""}" data-i="${idx}" aria-pressed="${m.have.has(idx)}">
      <span class="qty">${esc(qtyText(i, f))}</span><span class="set-text item-name">${esc(i.name)}${i.note ? ` <span class="item-note">${esc(i.note)}</span>` : ""}</span><span class="ing-tick">${icon("check")}</span></button>`).join("")
      || `<div class="set-row is-plain"><span class="set-text set-sub">Nog geen ingrediënten. Vul ze in via ⋯ en Bewerk.</span></div>`;
    $("#serv .stepper-value").textContent = `${m.n} ${servingsWord(r, m.n)}`;
    $$("#ings .ing").forEach((b) => (b.onclick = () => { const i = Number(b.dataset.i); m.have.has(i) ? m.have.delete(i) : m.have.add(i); haptic(); b.classList.toggle("is-got"); b.setAttribute("aria-pressed", m.have.has(i)); }));
  };
  const drawStats = () => {
    $("#stats").innerHTML = r.cooked_count
      ? `<p class="stats">${r.rating ? starsHtml(r.rating) : ""}<span>${r.cooked_count}× gemaakt · laatst ${esc(niceDate(r.last_cooked))}</span></p>` : "";
  };
  const drawLog = () => {
    const log = r.log || [];
    $("#log").innerHTML = log.length
      ? `<div class="group">${log.map((l) => `<div class="set-row is-plain log"><div class="set-text"><div class="log-top"><strong>${esc(niceDate(l.cooked_at))}</strong><span class="set-sub">${esc(l.user_name)}</span>${l.rating ? starsHtml(l.rating) : ""}</div>${l.note ? `<div class="log-note">${esc(l.note)}</div>` : ""}${l.photo ? `<img class="log-photo" data-logphoto="${l.id}" alt="Foto van deze keer" hidden>` : ""}</div>
          <button class="round-btn round-plain" data-dellog="${l.id}" aria-label="Haal weg uit kooklog" title="Haal weg">${icon("x")}</button></div>`).join("")}</div>`
      : `<p class="hint">Nog niet gemaakt. Na het koken kun je hier opschrijven hoe het was en wat je de volgende keer anders doet.</p>`;
    $$("[data-logphoto]").forEach((img) => api(`/api/logphoto/${img.dataset.logphoto}`).then(({ url }) => { if (url) { img.src = url; img.hidden = false; } }).catch(() => {}));
    $$("[data-dellog]").forEach((b) => (b.onclick = () => confirmDanger({ title: "Uit het kooklog halen?", text: "De sterren, notitie en foto van deze keer verdwijnen.", action: "Haal weg",
      onConfirm: async () => { try { update(await api(`/api/cooked/${b.dataset.dellog}`, { method: "DELETE" })); } catch (ex) { toast(ex.message); } } })));
  };
  const update = (u) => { Object.assign(r, u); replaceRecipe(r); drawStats(); drawLog(); };

  // Timers named in the steps: tap to start, tap again to stop.
  const drawTimers = () => {
    $$(".step-timers").forEach((box) => {
      const i = Number(box.dataset.step);
      box.innerHTML = findTimers(r.steps[i]).map((t, k) => {
        const key = `${r.id}:${i}:${k}`, run = timerFor(key), left = run ? (run.end - Date.now()) / 1000 : 0;
        return `<button class="chip timer" aria-pressed="${!!run}" data-key="${key}" data-sec="${t.seconds}" data-label="${esc(t.label)}">${icon("timer")}${run ? (left <= 0 ? "Klaar" : fmtClock(left)) : esc(t.label)}</button>`;
      }).join("");
    });
    $$(".chip.timer").forEach((b) => (b.onclick = () => {
      if (timerFor(b.dataset.key)) stopTimer(b.dataset.key);
      else startTimer({ key: b.dataset.key, label: b.dataset.label, seconds: Number(b.dataset.sec), title: r.title });
    }));
  };
  stopTimerWatch?.(); stopTimerWatch = onTimers(() => { if ($(".step-timers")) drawTimers(); });

  drawIngs(); drawStats(); drawLog(); drawTimers();
  // The list only knows the summary; fetch the log in the background.
  // The book carries a small photo; swap in the large one when it arrives.
  if (r.thumb_url && r.photo_url === r.thumb_url) api(`/api/photo/${r.id}`).then(({ url }) => { const img = $(".hero img", app); if (url && img && currentHash() === `#/recept/${r.id}`) img.src = url; }).catch(() => {});

  // The chosen servings are remembered; when this recipe is on the list, the list follows.
  let syncT;
  const follow = () => {
    drawIngs(); r.list = { ...(r.list || { skip: [] }), servings: m.n };
    clearTimeout(syncT);
    syncT = setTimeout(async () => {
      try { const res = await api(`/api/recipes/${r.id}/to-shopping`, { json: { servings: m.n, sync: true } }); state.shopping = res.list; if (res.recipe) replaceRecipe(Object.assign(r, res.recipe)); refreshBadge(); } catch { /* the list catches up next time */ }
    }, 500);
  };
  bindStepper($("#serv"), (d) => { m.n = Math.max(1, Math.min(100, m.n + d)); follow(); });
  $("[data-shop]").onclick = () => shopSheet(r, m);
  $("[data-cook]").onclick = () => openCook(r, m.n, () => cookedSheet(r, update));
  $("[data-cooked]").onclick = () => cookedSheet(r, update);
  onAct("fav", async () => {
    const show = (on) => { r.favorite = on; $$('[data-act="fav"]', app).forEach((b) => { b.setAttribute("aria-pressed", on); b.innerHTML = icon("heart", "", on); }); };
    show(!r.favorite); haptic();
    try { await api(`/api/recipes/${r.id}/favorite`, { method: "PATCH", json: { favorite: r.favorite } }); } catch (ex) { show(!r.favorite); toast(ex.message); }
  });
  $("[data-edit]")?.addEventListener("click", () => editSheet(r));
  $("[data-variant]")?.addEventListener("click", () => variantSheet(r));
  $("[data-ask]")?.addEventListener("click", () => { state.chefContext = { id: r.id, title: r.title }; go("#/chef"); });
  $("[data-addphoto]")?.addEventListener("click", () => choosePhoto(r));
  onAct("more", (b) => openMenu(b, [
    { label: "Bewerk", icon: "pencil", run: () => editSheet(r) },
    { label: r.photo_url ? "Andere foto" : "Foto toevoegen", icon: "photo", run: () => choosePhoto(r) },
    r.photo_url && { label: "Verwijder foto", icon: "trash", run: async () => { try { replaceRecipe(await api(`/api/recipes/${r.id}/photo`, { method: "DELETE" })); renderRecipe(r.id); } catch (ex) { toast(ex.message); } } },
    { label: "Kopieer recept", icon: "copy", run: () => shareRecipe(r) },
    { label: "Verwijder", icon: "trash", danger: true, run: () => confirmDanger({
      title: "Recept verwijderen?", text: `"${r.title}" gaat er voorgoed uit, met kooklog en foto. Dit kan niet terug.`, action: "Verwijder",
      onConfirm: async () => { try { await api(`/api/recipes/${r.id}`, { method: "DELETE" }); state.recipes = state.recipes.filter((x) => x.id !== r.id); toast(`${r.title} verwijderd`); go("#/recepten"); } catch (ex) { toast(ex.message); } },
    }) },
  ]));
}

async function choosePhoto(r) {
  const file = await pickFile();
  if (!file) return;
  toast("Foto wordt verwerkt…", { ms: 20000 });
  const fd = new FormData(); fd.append("photo", await shrinkPhoto(file));
  try {
    replaceRecipe(await api(`/api/recipes/${r.id}/photo`, { method: "POST", body: fd }));
    toast("Foto staat erin ✓");
    if (currentHash() === `#/recept/${r.id}`) renderRecipe(r.id);
  } catch (ex) { toast(ex.message); }
}

function shareRecipe(r) {
  const text = `${r.title}\n\nIngrediënten (${r.servings} ${servingsWord(r, r.servings)}):\n${r.ingredients.map((i) => "- " + ingToLine(i)).join("\n")}\n\nBereiding:\n${r.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}`;
  navigator.clipboard.writeText(text).then(() => toast("Recept gekopieerd, plak het waar je wilt ✓"), () => toast("Kopiëren lukt hier niet."));
}

// ---------- to the shopping list: leave out what you already have ----------
/** Another dish (or something typed) is already on the list: choose to add this one or start over. */
const othersOnList = (r) => state.shopping.some((x) => !x.checked && x.recipe !== r.id);
const listButtons = (r, label, disabled = false) => othersOnList(r)
  ? `<button class="btn btn-primary wide" data-to="add" ${disabled ? "disabled" : ""}>${icon("cart")}Zet erbij</button><button class="btn btn-accent wide" data-to="replace" ${disabled ? "disabled" : ""}>Vervang de lijst</button>`
  : `<button class="btn btn-primary wide" data-to="replace" ${disabled ? "disabled" : ""}>${icon("cart")}${label}</button>`;
async function toList(r, json, btn) {
  const all = $$("[data-to]", btn.parentElement);
  all.forEach((b) => (b.disabled = true));
  try {
    const res = await api(`/api/recipes/${r.id}/to-shopping`, { json: { ...json, add: btn.dataset.to === "add" } });
    state.shopping = res.list; if (res.recipe) replaceRecipe(Object.assign(r, res.recipe)); refreshBadge();
    return res;
  } catch (ex) { toast(ex.message); all.forEach((b) => (b.disabled = false)); return null; }
}
function shopSheet(r, m) {
  const f = m.n / (r.servings || 1);
  const skip = new Set(m.have);
  const body = document.createElement("div");
  let s;
  const draw = () => {
    const n = r.ingredients.length - skip.size;
    body.innerHTML = `<p class="sheet-lead">Voor ${m.n} ${servingsWord(r, m.n)}. Vink uit wat je al in huis hebt.</p>
      <div class="group">${r.ingredients.map((i, idx) => `<button class="set-row is-plain plain-btn pick" data-i="${idx}" role="checkbox" aria-checked="${!skip.has(idx)}">
        <span class="done-tick" aria-hidden="true" aria-checked="${!skip.has(idx)}"><span class="done-ring">${icon("check")}</span></span><span class="set-text item-name">${esc(i.name)}</span><span class="set-value">${esc(qtyText(i, f))}</span></button>`).join("")}</div>
      <div class="list-acts">${listButtons(r, `Zet ${plural(n, "ding", "dingen")} op de lijst`, !n)}</div>`;
    $$(".pick", body).forEach((b) => (b.onclick = () => { const i = Number(b.dataset.i); skip.has(i) ? skip.delete(i) : skip.add(i); haptic(); const top = s.scroller.scrollTop; draw(); s.scroller.scrollTop = top; }));
    $$("[data-to]", body).forEach((b) => (b.onclick = async () => {
      const res = await toList(r, { servings: m.n, skip: [...skip] }, b); if (!res) return;
      s.close(); toast(`${plural(res.count, "ding", "dingen")} op de lijst ✓`, { action: "Bekijk", run: () => go("#/boodschappen") });
    }));
  };
  draw();
  s = openSheet({ title: "Op de lijst", body });
}

// ---------- right after an import: for how many people? straight to the list ----------
export function servingsSheet(r) {
  const m = mem(r);
  const body = document.createElement("div");
  let s;
  const draw = () => {
    const f = m.n / (r.servings || 1);
    body.innerHTML = `<p class="sheet-lead">Voor hoeveel ${r.kind === "drinken" ? "glazen" : "personen"} maak je dit? De hoeveelheden reken ik om.${othersOnList(r) ? " Er staat al iets op je boodschappenlijst." : ""}</p>
      <div class="servings-pick">${stepperHtml(`${m.n} ${servingsWord(r, m.n)}`)}</div>
      <div class="group">${r.ingredients.slice(0, 5).map((i) => `<div class="set-row is-plain"><span class="set-text item-name">${esc(i.name)}</span><span class="set-value">${esc(qtyText(i, f))}</span></div>`).join("")}${r.ingredients.length > 5 ? `<div class="set-row is-plain"><span class="set-text set-sub">en ${r.ingredients.length - 5} meer</span></div>` : ""}</div>
      <div class="list-acts">${listButtons(r, "Zet op de boodschappenlijst")}</div>`;
    bindStepper(body, (d) => { m.n = Math.max(1, Math.min(100, m.n + d)); haptic(); draw(); });
    $$("[data-to]", body).forEach((b) => (b.onclick = async () => {
      const res = await toList(r, { servings: m.n, skip: [] }, b); if (!res) return;
      s.close(); go("#/boodschappen"); toast(`${plural(res.count, "ding", "dingen")} op de lijst ✓`);
    }));
  };
  draw();
  s = openSheet({ title: "Voor hoeveel?", left: "Later", body });
}

// ---------- the same dish, done differently: as a new recipe beside it, or in this recipe ----------
const VARIANTS = ["Vegetarisch", "Vegan", "Sneller klaar", "Lichter", "Pittiger", "Kindvriendelijk", "Uit een andere keuken", "Goedkoper"];
const FIELDS = ["title", "kind", "category", "origin", "servings", "minutes", "story", "ingredients", "steps", "tags"];
function variantSheet(r) {
  const body = document.createElement("div");
  let pick = "";
  body.innerHTML = `<p class="sheet-lead">Wat moet er anders aan ${esc(r.title)}?</p>
    <div class="chip-row" role="group" aria-label="Soort aanpassing">${VARIANTS.map((v) => `<button class="chip" type="button" data-v="${v}" aria-pressed="false">${v}</button>`).join("")}</div>
    <label class="labelled"><span>Of zeg het zelf</span><input class="field" name="wish" placeholder="Bijv. zonder room, of met prei en feta" autocomplete="off"></label>
    <p class="form-error" role="alert"></p>
    <div class="list-acts"><button class="btn btn-primary wide" data-make="new">${icon("plus")}Bewaar als nieuw recept</button>
      <button class="btn btn-accent wide" data-make="here">${icon("pencil")}Verander dit recept</button></div>`;
  const s = openSheet({ title: "Pas aan", body });
  const buttons = $$("[data-make]", body), err = $(".form-error", body);
  $$("[data-v]", body).forEach((b) => (b.onclick = () => { pick = pick === b.dataset.v ? "" : b.dataset.v; $$("[data-v]", body).forEach((x) => x.setAttribute("aria-pressed", x.dataset.v === pick)); }));
  buttons.forEach((btn) => (btn.onclick = async () => {
    const wish = [pick, $("input", body).value.trim()].filter(Boolean).join(". ");
    if (!wish) { err.textContent = "Kies of typ eerst wat er anders moet."; return; }
    const label = btn.innerHTML; buttons.forEach((b) => (b.disabled = true)); err.textContent = "";
    btn.innerHTML = cheffing();
    try {
      if (btn.dataset.make === "here") {
        const before = structuredClone(Object.fromEntries(FIELDS.map((k) => [k, r[k]])));
        Object.assign(r, await api("/api/adjust", { json: { id: r.id, wish } })); replaceRecipe(r); memory.delete(r.id);
        s.close(); renderRecipe(r.id);
        toast("Recept is aangepast ✓", { action: "Zet terug", run: async () => {
          try { Object.assign(r, await api(`/api/recipes/${r.id}`, { method: "PUT", json: before })); replaceRecipe(r); memory.delete(r.id); if (currentHash() === `#/recept/${r.id}`) renderRecipe(r.id); } catch (ex) { toast(ex.message); }
        } });
        return;
      }
      const v = replaceRecipe(await api("/api/recipes", { json: await api("/api/variant", { json: { id: r.id, wish } }) }));
      s.close(); go(`#/recept/${v.id}`); toast("Nieuw recept staat in jullie boek ✓");
    } catch (ex) { err.textContent = ex.message; buttons.forEach((b) => (b.disabled = false)); btn.innerHTML = label; }
  }));
}

// ---------- cooking log: how was it, what next time ----------
export function cookedSheet(r, onSaved) {
  let rating = 0;
  const body = document.createElement("div");
  body.innerHTML = `<p class="sheet-lead">Hoe was het? Sterren en een notitie helpen de volgende keer.</p>
    <div class="star-input" role="radiogroup" aria-label="Sterren">${[1, 2, 3, 4, 5].map((i) => `<button type="button" role="radio" class="star-pick" aria-checked="false" aria-label="${plural(i, "ster", "sterren")}" data-s="${i}">${icon("star", "", true)}</button>`).join("")}</div>
    <label class="labelled"><span>Notitie voor de volgende keer</span><textarea class="field" rows="3" placeholder="Bijv. iets minder zout, 2 minuten korter bakken"></textarea></label>
    <div class="chip-row"><button class="btn btn-accent btn-sm" type="button" data-photo>${icon("camera")}Foto van het resultaat</button></div>
    <div class="picked" hidden></div>
    <button class="btn btn-primary wide" data-save>${icon("check")}Zet in kooklog</button>`;
  const s = openSheet({ title: "Gemaakt", body });
  let photo = null;
  const picked = $(".picked", body);
  $("[data-photo]", body).onclick = async () => {
    photo = await pickFile(); picked.hidden = !photo;
    if (photo) { picked.innerHTML = `<img alt=""><span>${esc(photo.name)}</span><button class="round-btn round-plain" type="button" aria-label="Haal foto weg">${icon("x")}</button>`; $("img", picked).src = URL.createObjectURL(photo); $("button", picked).onclick = () => { photo = null; picked.hidden = true; }; }
  };
  const stars = $$("[data-s]", body);
  stars.forEach((b) => (b.onclick = () => {
    rating = rating === Number(b.dataset.s) ? 0 : Number(b.dataset.s); haptic();
    stars.forEach((x) => { const on = Number(x.dataset.s) <= rating; x.classList.toggle("on", on); x.setAttribute("aria-checked", Number(x.dataset.s) === rating); });
  }));
  $("[data-save]", body).onclick = async (e) => {
    e.currentTarget.disabled = true;
    try { const fd = new FormData(); fd.append("rating", rating); fd.append("note", $("textarea", body).value);
      if (photo) fd.append("photo", await shrinkPhoto(photo, 1600));
      const u = await api(`/api/recipes/${r.id}/cooked`, { method: "POST", body: fd }); s.close(); onSaved(u); toast("Staat in het kooklog ✓"); }
    catch (ex) { toast(ex.message); e.currentTarget.disabled = false; }
  };
}

// ---------- edit: everything saves itself ----------
export function editSheet(r, { fresh = false } = {}) {
  const body = document.createElement("form");
  body.innerHTML = `
    <label class="labelled"><span>Naam</span><input class="field" name="title" value="${esc(r.title === "Nieuw recept" ? "" : r.title)}" placeholder="Bijv. Pisco sour" autocomplete="off"></label>
    <div class="two">
      <label class="labelled"><span>Soort</span><select class="field" name="kind"><option value="eten">Eten</option><option value="drinken">Drinken</option></select></label>
      <label class="labelled"><span>Soort gerecht</span><select class="field" name="category">${[...new Set([...(r.category ? [r.category] : [""]), ...CATEGORIES.eten, ...CATEGORIES.drinken])].map((c) => `<option value="${esc(c)}" ${c === r.category ? "selected" : ""}>${esc(c ? c[0].toUpperCase() + c.slice(1) : "Kies…")}</option>`).join("")}</select></label>
    </div>
    <label class="labelled"><span>Waar vandaan</span><input class="field" name="origin" value="${esc(r.origin)}" placeholder="Bijv. Peru, of 'zelf bedacht'"></label>
    <div class="two">
      <label class="labelled"><span>Voor hoeveel</span><input class="field" name="servings" type="number" inputmode="numeric" min="1" value="${r.servings}"></label>
      <label class="labelled"><span>Minuten</span><input class="field" name="minutes" type="number" inputmode="numeric" min="0" value="${r.minutes || ""}"></label>
    </div>
    <label class="labelled"><span>Ingrediënten</span><textarea class="field" name="ingredients" rows="7" placeholder="Eén per regel, bijv.&#10;6 cl pisco&#10;1 eiwit&#10;2 el suikersiroop">${esc(r.ingredients.map(ingToLine).join("\n"))}</textarea><small>Eén per regel: hoeveelheid, eenheid, naam. Na een komma een notitie.</small></label>
    <label class="labelled"><span>Bereiding</span><textarea class="field" name="steps" rows="7" placeholder="Eén stap per regel. Noem tijden ('bak 8 minuten'), dan krijg je er een timer bij.">${esc(r.steps.join("\n"))}</textarea></label>
    <label class="labelled"><span>Verhaal of herinnering</span><textarea class="field" name="story" rows="3" placeholder="Waar aten we dit? Wat maakt het bijzonder?">${esc(r.story)}</textarea></label>
    <label class="labelled"><span>Labels</span><input class="field" name="tags" value="${esc(r.tags.join(", "))}" placeholder="vegetarisch, zomer, feest" autocapitalize="none"></label>`;
  body.kind.value = r.kind;
  body.onsubmit = (e) => e.preventDefault();
  const s = openSheet({ title: "Bewerk", left: "Klaar", body, onClose: () => flush() });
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
    try { const u = await api(`/api/recipes/${r.id}`, { method: "PUT", json: collect() }); Object.assign(r, u); replaceRecipe(r); memory.delete(r.id); s.saved.textContent = "Bewaard ✓"; }
    catch (ex) { s.saved.textContent = "Niet bewaard"; toast(ex.message); }
  };
  // A new recipe that was closed without anything filled in does not belong in the book.
  const untouched = () => fresh && (!r.title.trim() || r.title === "Nieuw recept" || r.title === "Naamloos recept") && !r.ingredients.length && !r.steps.length && !r.story && !r.origin && !r.photo_url;
  const flush = () => { clearTimeout(timer); const p = pending ? save() : Promise.resolve(); p.then(async () => {
    if (untouched()) {
      try { await api(`/api/recipes/${r.id}`, { method: "DELETE" }); } catch {}
      state.recipes = state.recipes.filter((x) => x.id !== r.id);
      if (currentHash() === `#/recept/${r.id}`) go("#/recepten");
      return;
    }
    if (currentHash() === `#/recept/${r.id}`) renderRecipe(r.id);
  }); };
  body.addEventListener("input", () => { pending = true; s.saved.textContent = ""; clearTimeout(timer); timer = setTimeout(save, 700); });
}

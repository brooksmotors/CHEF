// One recipe: photo, ingredients that scale, steps with timers, and the cooking log.
import { $, $$, app, state, api, esc, icon, niceDate, plural, toast, haptic, shrinkPhoto, pickFile, replaceRecipe } from "../core.js";
import { fmtNum, ingToLine, lineToIng, findTimers, fmtClock } from "../ingredients.js";
import { shell, go, back, currentHash, refreshBadge } from "../shell.js";
import { openSheet, openMenu, confirmSheet } from "../ui.js";
import { startTimer, stopTimer, timerFor, onTimers } from "../timers.js";
import { placeholder } from "./list.js";
import { flag } from "../flags.js";
import { momentOf, CATEGORIES } from "../moments.js";
import { openCook } from "./cook.js";

const servingsWord = (r, n) => (r.kind === "drinken" ? (n === 1 ? "glas" : "glazen") : n === 1 ? "persoon" : "personen");
export const qtyText = (i, f = 1) => (i.qty ? fmtNum(i.qty * f) + (i.unit ? " " + i.unit : "") : i.unit);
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

  shell("recepten", `
    <div class="recipe-top"><div class="bar">
      <button class="round on-photo" data-back aria-label="Terug naar recepten">${icon("back")}</button><span class="small-title">${esc(r.title)}</span>
      <button class="round on-photo" data-fav aria-label="Favoriet" aria-pressed="${r.favorite}">${icon("heart", "", r.favorite)}</button>
      <button class="round on-photo" data-more aria-label="Meer">${icon("more")}</button></div></div>
    <div class="hero ${r.photo_url ? "" : "empty-photo"}">${hero}${r.photo_url ? "" : `<button class="btn btn-sm glassy" data-addphoto>${icon("camera")}Foto toevoegen</button>`}</div>
    <div class="recipe-head">
      <h1>${esc(r.title)}</h1>
      <div class="chips">${r.origin ? `<span class="chip">${flag(r.origin) ? `<span class="flag">${flag(r.origin)}</span>` : icon("pin")}${esc(r.origin)}</span>` : ""}${r.minutes ? `<span class="chip">${icon("clock")}${r.minutes} min</span>` : ""}<span class="chip moment-chip m-${momentOf(r).id}">${icon(momentOf(r).icon)}${momentOf(r).label}</span>${r.category && r.category.toLowerCase() !== momentOf(r).label.toLowerCase() ? `<span class="chip">${esc(r.category)}</span>` : ""}${r.tags.filter((t) => t !== r.category).map((t) => `<span class="chip quiet">${esc(t)}</span>`).join("")}</div>
      <div id="stats"></div>
      ${r.story ? `<p class="story">${esc(r.story)}</p>` : ""}
      <div class="cta-row">
        <button class="btn btn-primary" data-cook ${r.steps.length ? "" : "disabled"}>${icon("play", "", true)}${r.kind === "drinken" ? "Start met maken" : "Start met koken"}</button>
        <button class="btn btn-accent" data-shop ${r.ingredients.length ? "" : "disabled"}>${icon("cart")}Op de lijst</button>
      </div>
      <div class="cta-row second" ${state.me.ai ? "" : "hidden"}>
        <button class="btn btn-accent btn-sm" data-adjust>${icon("sparkle")}Pas aan met AI</button>
        <button class="btn btn-accent btn-sm" data-variant>${icon("sparkle")}Maak een variant</button>
        <button class="btn btn-accent btn-sm" data-ask>${icon("chef")}Vraag de chef hierover</button>
      </div>
    </div>
    <div class="recipe-body">
      <section class="section sticky" aria-labelledby="h-ing">
        <div class="section-head"><h2 id="h-ing">Ingrediënten</h2>
          <div class="stepper"><button data-min aria-label="Minder">−</button><span id="serv" aria-live="polite"></span><button data-plus aria-label="Meer">+</button></div></div>
        <div class="ing-group" id="ings"></div>
        <p class="hint">Tik aan wat je al in huis hebt.</p>
      </section>
      <div>
        <section class="section" aria-labelledby="h-steps">
          <div class="section-head"><h2 id="h-steps">Bereiding</h2></div>
          ${r.steps.length ? `<ol class="steps">${r.steps.map((s, i) => `<li><div><span>${esc(s)}</span><div class="step-timers" data-step="${i}"></div></div></li>`).join("")}</ol>` : `<p class="hint">Nog geen stappen. Tik op ⋯ en Bewerk.</p>`}
        </section>
        <section class="section" aria-labelledby="h-log">
          <div class="section-head"><h2 id="h-log">Kooklog</h2><button class="btn btn-accent btn-sm" data-cooked>${icon("check")}Gemaakt</button></div>
          <div id="log"></div>
        </section>
        <div class="foot-actions">
          ${source ? `<a class="btn btn-accent btn-sm" href="${esc(r.source_url)}" target="_blank" rel="noopener noreferrer">${icon("link")}${esc(source)}</a>` : ""}
        </div>
      </div>
    </div>`, { page: "recept" });
  window.scrollTo(0, 0);
  // Past the photo, the buttons get a soft blurred band and the title joins them.
  const top = $(".recipe-top"), heroEl = $(".hero");
  const onScroll = () => top.classList.toggle("scrolled", scrollY > heroEl.offsetHeight - 70);
  window.onscroll = onScroll; onScroll();

  const drawIngs = () => {
    const f = m.n / (r.servings || 1);
    $("#ings").innerHTML = r.ingredients.map((i, idx) => `<button class="row ing ${m.have.has(idx) ? "have" : ""}" data-i="${idx}" aria-pressed="${m.have.has(idx)}">
      <span class="q">${esc(qtyText(i, f))}</span><span class="n">${esc(i.name)}${i.note ? ` <span class="note">${esc(i.note)}</span>` : ""}</span><span class="tick">${icon("check")}</span></button>`).join("")
      || `<div class="row muted">Nog geen ingrediënten</div>`;
    $("#serv").textContent = `${m.n} ${servingsWord(r, m.n)}`;
    $$("#ings .ing").forEach((b) => (b.onclick = () => { const i = Number(b.dataset.i); m.have.has(i) ? m.have.delete(i) : m.have.add(i); haptic(); b.classList.toggle("have"); b.setAttribute("aria-pressed", m.have.has(i)); }));
  };
  const drawStats = () => {
    $("#stats").innerHTML = r.cooked_count
      ? `<p class="stats">${r.rating ? starsHtml(r.rating) : ""}<span>${r.cooked_count}× gemaakt · laatst ${esc(niceDate(r.last_cooked))}</span></p>` : "";
  };
  const drawLog = () => {
    const log = r.log || [];
    $("#log").innerHTML = log.length
      ? `<div class="ing-group">${log.map((l) => `<div class="row log"><div class="n"><div class="log-top"><strong>${esc(niceDate(l.cooked_at))}</strong><span>${esc(l.user_name)}</span>${l.rating ? starsHtml(l.rating) : ""}</div>${l.note ? `<div class="log-note">${esc(l.note)}</div>` : ""}${l.photo ? `<img class="log-photo" data-logphoto="${l.id}" alt="Foto van deze keer" hidden>` : ""}</div>
          <button class="round x" data-dellog="${l.id}" aria-label="Haal weg uit kooklog">${icon("x")}</button></div>`).join("")}</div>`
      : `<p class="hint">Nog niet gemaakt. Na het koken kun je hier opschrijven hoe het was en wat je de volgende keer anders doet.</p>`;
    $$("[data-logphoto]").forEach((img) => api(`/api/logphoto/${img.dataset.logphoto}`).then(({ url }) => { if (url) { img.src = url; img.hidden = false; } }).catch(() => {}));
    $$("[data-dellog]").forEach((b) => (b.onclick = async () => { try { update(await api(`/api/cooked/${b.dataset.dellog}`, { method: "DELETE" })); } catch (ex) { toast(ex.message); } }));
  };
  const update = (u) => { Object.assign(r, u); replaceRecipe(r); drawStats(); drawLog(); };

  // Timers named in the steps: tap to start, tap again to stop.
  const drawTimers = () => {
    $$(".step-timers").forEach((box) => {
      const i = Number(box.dataset.step);
      box.innerHTML = findTimers(r.steps[i]).map((t, k) => {
        const key = `${r.id}:${i}:${k}`, run = timerFor(key), left = run ? (run.end - Date.now()) / 1000 : 0;
        return `<button class="chip timer ${run ? "running" : ""}" data-key="${key}" data-sec="${t.seconds}" data-label="${esc(t.label)}">${icon("timer")}${run ? (left <= 0 ? "Klaar" : fmtClock(left)) : esc(t.label)}</button>`;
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
  if (r.thumb_url && r.photo_url === r.thumb_url) api(`/api/photo/${r.id}`).then(({ url }) => { const img = $(".hero img"); if (url && img && currentHash() === `#/recept/${r.id}`) img.src = url; }).catch(() => {});

  $("[data-back]").onclick = () => back();
  // The chosen servings are remembered; when this recipe is on the list, the list follows.
  let syncT;
  const follow = () => {
    drawIngs(); r.list = { ...(r.list || { skip: [] }), servings: m.n };
    clearTimeout(syncT);
    syncT = setTimeout(async () => {
      try { const res = await api(`/api/recipes/${r.id}/to-shopping`, { json: { servings: m.n, sync: true } }); state.shopping = res.list; if (res.recipe) replaceRecipe(Object.assign(r, res.recipe)); refreshBadge(); } catch { /* the list catches up next time */ }
    }, 500);
  };
  $("[data-min]").onclick = () => { m.n = Math.max(1, m.n - 1); follow(); };
  $("[data-plus]").onclick = () => { m.n = Math.min(100, m.n + 1); follow(); };
  $("[data-shop]").onclick = () => shopSheet(r, m);
  $("[data-cook]").onclick = () => openCook(r, m.n, () => cookedSheet(r, update));
  $("[data-cooked]").onclick = () => cookedSheet(r, update);
  $("[data-fav]").onclick = async (e) => {
    const b = e.currentTarget;
    const show = (on) => { r.favorite = on; b.setAttribute("aria-pressed", on); b.innerHTML = icon("heart", "", on); };
    show(!r.favorite); haptic(); b.classList.add("pop"); setTimeout(() => b.classList.remove("pop"), 300);
    try { await api(`/api/recipes/${r.id}/favorite`, { method: "PATCH", json: { favorite: r.favorite } }); } catch (ex) { show(!r.favorite); toast(ex.message); }
  };
  $("[data-variant]").onclick = () => variantSheet(r);
  $("[data-adjust]").onclick = () => variantSheet(r, { adjust: true });
  $("[data-ask]").onclick = () => { state.chefContext = { id: r.id, title: r.title }; go("#/chef"); };
  $("[data-addphoto]")?.addEventListener("click", () => choosePhoto(r));
  $("[data-more]").onclick = (e) => openMenu(e.currentTarget, [
    { label: "Bewerk", icon: "pencil", run: () => editSheet(r) },
    { label: r.photo_url ? "Andere foto" : "Foto toevoegen", icon: "photo", run: () => choosePhoto(r) },
    r.photo_url && { label: "Verwijder foto", icon: "x", run: async () => { try { replaceRecipe(await api(`/api/recipes/${r.id}/photo`, { method: "DELETE" })); renderRecipe(r.id); } catch (ex) { toast(ex.message); } } },
    { label: "Deel", icon: "share", run: () => shareRecipe(r) },
    { label: "Verwijder", icon: "trash", danger: true, run: () => confirmSheet({
      title: "Verwijder recept", text: `"${r.title}" gaat er voorgoed uit, met kooklog en foto. Dit kan niet terug.`, action: "Verwijder recept",
      onConfirm: async () => { try { await api(`/api/recipes/${r.id}`, { method: "DELETE" }); state.recipes = state.recipes.filter((x) => x.id !== r.id); toast("Verwijderd"); go("#/recepten"); } catch (ex) { toast(ex.message); } },
    }) },
  ]);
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
  ? `<button class="btn btn-primary block" data-to="add" ${disabled ? "disabled" : ""}>${icon("cart")}Zet erbij</button><button class="btn btn-accent block" data-to="replace" ${disabled ? "disabled" : ""}>Vervang de lijst</button>`
  : `<button class="btn btn-primary block" data-to="replace" ${disabled ? "disabled" : ""}>${icon("cart")}${label}</button>`;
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
    body.innerHTML = `<p class="sheet-text">Voor ${m.n} ${servingsWord(r, m.n)}. Vink uit wat je al in huis hebt.</p>
      <div class="ing-group">${r.ingredients.map((i, idx) => `<button class="row pick" data-i="${idx}" role="checkbox" aria-checked="${!skip.has(idx)}">
        <span class="check" aria-hidden="true">${icon("check")}</span><span class="n">${esc(i.name)}</span><span class="amt">${esc(qtyText(i, f))}</span></button>`).join("")}</div>
      <div class="list-acts">${listButtons(r, `Zet ${plural(n, "ding", "dingen")} op de lijst`, !n)}</div>`;
    $$(".pick", body).forEach((b) => (b.onclick = () => { const i = Number(b.dataset.i); skip.has(i) ? skip.delete(i) : skip.add(i); haptic(); const top = s.body.parentElement.scrollTop; draw(); s.body.parentElement.scrollTop = top; }));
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
    body.innerHTML = `<p class="sheet-text">Voor hoeveel ${r.kind === "drinken" ? "glazen" : "personen"} maak je dit? De hoeveelheden reken ik om.${othersOnList(r) ? " Er staat al iets op je boodschappenlijst." : ""}</p>
      <div class="servings-pick"><div class="stepper"><button data-smin aria-label="Minder">−</button><span aria-live="polite">${m.n} ${servingsWord(r, m.n)}</span><button data-splus aria-label="Meer">+</button></div></div>
      <div class="ing-group">${r.ingredients.slice(0, 5).map((i) => `<div class="row"><span class="n">${esc(i.name)}</span><span class="amt">${esc(qtyText(i, f))}</span></div>`).join("")}${r.ingredients.length > 5 ? `<div class="row muted">en ${r.ingredients.length - 5} meer</div>` : ""}</div>
      <div class="list-acts">${listButtons(r, "Zet op de boodschappenlijst")}</div>`;
    $("[data-smin]", body).onclick = () => { m.n = Math.max(1, m.n - 1); haptic(); draw(); };
    $("[data-splus]", body).onclick = () => { m.n = Math.min(100, m.n + 1); haptic(); draw(); };
    $$("[data-to]", body).forEach((b) => (b.onclick = async () => {
      const res = await toList(r, { servings: m.n, skip: [] }, b); if (!res) return;
      s.close(); go("#/boodschappen"); toast(`${plural(res.count, "ding", "dingen")} op de lijst ✓`);
    }));
  };
  draw();
  s = openSheet({ title: "Voor hoeveel?", left: "Later", body });
}

// ---------- a variant: the same dish, done differently ----------
const VARIANTS = ["Vegetarisch", "Vegan", "Sneller klaar", "Lichter", "Pittiger", "Kindvriendelijk", "Uit een andere keuken", "Goedkoper"];
function variantSheet(r, { adjust = false } = {}) {
  const body = document.createElement("div");
  let pick = "";
  body.innerHTML = `<p class="sheet-text">${adjust ? `Wat moet er anders aan ${esc(r.title)}? Dit recept wordt aangepast; foto, sterren en kooklog blijven.` : `Wat moet er anders aan ${esc(r.title)}? Het origineel blijft staan, de variant komt ernaast.`}</p>
    <div class="chips pickable" role="group" aria-label="Soort variant">${VARIANTS.map((v) => `<button class="chip" type="button" data-v="${v}" aria-pressed="false">${v}</button>`).join("")}</div>
    <label class="fieldrow"><span>Of zeg het zelf</span><input class="field" name="wish" placeholder="Bijv. zonder room, met kip, met wat er nog in huis is: prei en feta" autocomplete="off"></label>
    <div class="error" aria-live="assertive"></div>
    <button class="btn btn-primary block" data-make>${icon("sparkle")}<span>${adjust ? "Pas het recept aan" : "Maak de variant"}</span></button>`;
  const s = openSheet({ title: adjust ? "Aanpassen" : "Variant", body });
  const make = $("[data-make]", body), err = $(".error", body);
  $$("[data-v]", body).forEach((b) => (b.onclick = () => { pick = pick === b.dataset.v ? "" : b.dataset.v; $$("[data-v]", body).forEach((x) => x.setAttribute("aria-pressed", x.dataset.v === pick)); }));
  make.onclick = async () => {
    const wish = [pick, $("input", body).value.trim()].filter(Boolean).join(". ");
    const label = make.innerHTML; make.disabled = true; err.textContent = "";
    make.innerHTML = `<span class="cheffing">Wordt gecheft<span class="typing"><i></i><i></i><i></i></span></span>`;
    try {
      if (adjust) {
        if (!wish) throw new Error("Zeg wat er anders moet.");
        const u = await api("/api/adjust", { json: { id: r.id, wish } }); Object.assign(r, u); replaceRecipe(r); memory.delete(r.id);
        s.close(); renderRecipe(r.id); toast("Recept is aangepast ✓"); return;
      }
      const v = replaceRecipe(await api("/api/recipes", { json: await api("/api/variant", { json: { id: r.id, wish } }) }));
      s.close(); go(`#/recept/${v.id}`); toast("Variant staat in jullie boek ✓");
    } catch (ex) { err.textContent = ex.message; make.disabled = false; make.innerHTML = label; }
  };
}

// ---------- cooking log: how was it, what next time ----------
export function cookedSheet(r, onSaved) {
  let rating = 0;
  const body = document.createElement("div");
  body.innerHTML = `<p class="sheet-text">Hoe was het? Sterren en een notitie helpen de volgende keer.</p>
    <div class="star-input" role="radiogroup" aria-label="Sterren">${[1, 2, 3, 4, 5].map((i) => `<button type="button" role="radio" aria-checked="false" aria-label="${plural(i, "ster", "sterren")}" data-s="${i}">${icon("star", "", true)}</button>`).join("")}</div>
    <label class="fieldrow"><span>Notitie voor de volgende keer</span><textarea class="field" rows="3" placeholder="Bijv. iets minder zout, 2 minuten korter bakken"></textarea></label>
    <div class="btn-row"><button class="btn btn-accent btn-sm" type="button" data-photo>${icon("camera")}Foto van het resultaat</button></div>
    <div class="picked" hidden></div>
    <button class="btn btn-primary block" data-save>${icon("check")}Zet in kooklog</button>`;
  const s = openSheet({ title: "Gemaakt", body });
  let photo = null;
  const picked = $(".picked", body);
  $("[data-photo]", body).onclick = async () => {
    photo = await pickFile(); picked.hidden = !photo;
    if (photo) { picked.innerHTML = `<img alt=""><span>${esc(photo.name)}</span><button class="round plain" type="button" aria-label="Haal foto weg">${icon("x")}</button>`; $("img", picked).src = URL.createObjectURL(photo); $("button", picked).onclick = () => { photo = null; picked.hidden = true; }; }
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
    <label class="fieldrow"><span>Naam</span><input class="field" name="title" value="${esc(r.title === "Nieuw recept" ? "" : r.title)}" placeholder="Bijv. Pisco sour" autocomplete="off"></label>
    <div class="two">
      <label class="fieldrow"><span>Soort</span><select class="field" name="kind"><option value="eten">Eten</option><option value="drinken">Drinken</option></select></label>
      <label class="fieldrow"><span>Soort gerecht</span><select class="field" name="category">${[...new Set([...(r.category ? [r.category] : [""]), ...CATEGORIES.eten, ...CATEGORIES.drinken])].map((c) => `<option value="${esc(c)}" ${c === r.category ? "selected" : ""}>${esc(c ? c[0].toUpperCase() + c.slice(1) : "Kies…")}</option>`).join("")}</select></label>
    </div>
    <datalist id="cats">${["ontbijt", "lunch", "hoofdgerecht", "bijgerecht", "voorgerecht", "dessert", "snack", "saus", "cocktail", "mocktail", "koffie", "bakken"].map((c) => `<option value="${c}">`).join("")}</datalist>
    <label class="fieldrow"><span>Waar vandaan</span><input class="field" name="origin" value="${esc(r.origin)}" placeholder="Bijv. Peru, of 'zelf bedacht'"></label>
    <div class="two">
      <label class="fieldrow"><span>Voor hoeveel</span><input class="field" name="servings" type="number" inputmode="numeric" min="1" value="${r.servings}"></label>
      <label class="fieldrow"><span>Minuten</span><input class="field" name="minutes" type="number" inputmode="numeric" min="0" value="${r.minutes || ""}"></label>
    </div>
    <label class="fieldrow"><span>Ingrediënten</span><textarea class="field" name="ingredients" rows="7" placeholder="Eén per regel, bijv.&#10;6 cl pisco&#10;1 eiwit&#10;2 el suikersiroop">${esc(r.ingredients.map(ingToLine).join("\n"))}</textarea><small>Eén per regel: hoeveelheid, eenheid, naam. Na een komma een notitie.</small></label>
    <label class="fieldrow"><span>Bereiding</span><textarea class="field" name="steps" rows="7" placeholder="Eén stap per regel. Noem tijden ('bak 8 minuten'), dan krijg je er een timer bij.">${esc(r.steps.join("\n"))}</textarea></label>
    <label class="fieldrow"><span>Verhaal of herinnering</span><textarea class="field" name="story" rows="3" placeholder="Waar aten we dit? Wat maakt het bijzonder?">${esc(r.story)}</textarea></label>
    <label class="fieldrow"><span>Labels</span><input class="field" name="tags" value="${esc(r.tags.join(", "))}" placeholder="vegetarisch, zomer, feest" autocapitalize="none"></label>`;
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

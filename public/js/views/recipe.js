// One recipe: photo, ingredients that scale, steps with timers, and the cooking log.
import { $, $$, app, state, api, esc, icon, niceDate, plural, toast, haptic, shrinkPhoto, pickFile, replaceRecipe, cheffing } from "../core.js";
import { amountText, ingToLine, lineToIng, spoonable } from "../ingredients.js";
import { shell, go, back, currentHash, cookStep, cookPlace, offTheStove, refreshBadge, onAct } from "../shell.js";
import { openSheet, openMenu, confirmDanger, stepperHtml, bindStepper } from "../ui.js";
import { stepTimers, onTimers } from "../timers.js";
import { placeholder } from "./list.js";
import { flag } from "../flags.js";
import { momentOf, CATEGORIES } from "../moments.js";
import { openCook } from "./cook.js";
import { mergeLines } from "../outbox.js";
import { owe, owedServings, saveServings } from "../owed.js";

export const servingsWord = (r, n) => (r.kind === "drinken" ? (n === 1 ? "glas" : "glazen") : n === 1 ? "persoon" : "personen");
export const qtyText = (i, f = 1) => (i.qty ? amountText(f === 1 ? i.qty : spoonable(i.qty * f, i.unit), i.unit) : i.unit);
export const starsHtml = (n) => `<span class="stars" role="img" aria-label="${String(n).replace(".", ",")} van 5 sterren">${[1, 2, 3, 4, 5].map((i) => `<span class="${n >= i - 0.25 ? "on" : n >= i - 0.75 ? "half" : ""}">${icon("star", "", true)}</span>`).join("")}</span>`;

// Per recipe, for as long as the app is open: chosen servings and what you already have.
// Also after closing the app, for half a day: what is in the house changes.
const memory = new Map();
const MEM = "rb_mem";
try { const kept = JSON.parse(localStorage.getItem(MEM) || "{}"); if (Date.now() - kept.at < 43_200_000) for (const [id, v] of Object.entries(kept.of)) memory.set(id, { n: v.n, have: new Set(v.have) }); } catch { /* start clean */ }
const keepMemory = () => { try { localStorage.setItem(MEM, JSON.stringify({ at: Date.now(), of: Object.fromEntries([...memory].map(([id, m]) => [id, { n: m.n, have: [...m.have] }])) })); } catch { /* private mode */ } };
addEventListener("pagehide", keepMemory); document.addEventListener("visibilitychange", () => { if (document.hidden) keepMemory(); });
const mem = (r) => { if (!memory.has(r.id)) memory.set(r.id, { n: r.servings, have: new Set() }); const m = memory.get(r.id); m.n = owedServings(r.id) || r.list?.servings || m.n; return m; };

let stopTimerWatch = null;

// What stands on the page, so it is only drawn again when the other person really changed something.
const onPage = (r) => JSON.stringify(["title", "kind", "category", "origin", "servings", "minutes", "story", "ingredients", "steps", "tags", "favorite", "thumb", "log"].map((k) => r[k] ?? null));
let shown = null, later = 0;
/** The other person changed this recipe while it is open here: follow, but never under an open sheet or while cooking. */
export async function followOpen() {
  clearTimeout(later);
  const r = shown && currentHash() === `#/recept/${shown.id}` && state.recipes.find((x) => x.id === shown.id);
  if (!r || onPage(r) === onPage(shown)) return;
  if (cookStep() != null || document.querySelector(".sheet-shade, .menu-pop")) { later = setTimeout(followOpen, 800); return; }
  const y = scrollY; if (r.servings !== shown.servings) memory.delete(r.id);
  await renderRecipe(r.id); window.scrollTo(0, y);
}
export async function renderRecipe(id) {
  let r = state.recipes.find((x) => x.id == id);
  if (!r) { try { r = replaceRecipe(await api(`/api/recipes/${id}`)); } catch { return go("#/recepten"); } }
  shown = r;
  const m = mem(r);
  const hero = r.photo_url ? `<img src="${esc(r.photo_url)}" alt="${esc(r.title)}">` : placeholder(r, "big");
  let source = "";
  try { if (r.source_url) source = new URL(r.source_url).hostname.replace(/^www\./, ""); } catch { /* bad link */ }

  const mo = momentOf(r);
  const facts = [r.origin && `${flag(r.origin) ? `${flag(r.origin)} ` : ""}${esc(r.origin)}`, r.minutes && `${r.minutes} min`, mo.label,
    r.category && r.category.toLowerCase() !== mo.label.toLowerCase() && esc(r.category[0].toUpperCase() + r.category.slice(1)), ...r.tags.filter((t) => t !== r.category).map(esc)].filter(Boolean).join(" · ");

  shell("recepten", `
    <div class="recipe-top"><div class="hero">${hero}${r.photo_url ? "" : `<button class="btn btn-sm btn-accent hero-add" data-addphoto>${icon("camera")}Foto toevoegen</button>`}</div>
    <div class="recipe-head">
      <h1 class="recipe-title">${esc(r.title)}</h1>
      <p class="facts">${facts}</p>
      <div id="stats"></div>
      ${r.story ? `<p class="story">${esc(r.story)}</p>` : ""}
      <div class="go-row">
        <button class="btn btn-primary" data-cook ${r.steps.length ? "" : "disabled"}>${icon("play", "", true)}<span></span></button>
        <button class="btn btn-accent" data-shop ${r.ingredients.length ? "" : "disabled"}>${icon("cart")}Op de lijst</button>
      </div>
      ${state.me.ai ? `<div class="go-row">
        <button class="btn btn-accent" data-variant>${icon("sparkle")}Pas aan</button>
        <button class="btn btn-accent" data-ask>${icon("chef")}Vraag de chef</button>
      </div>` : ""}
    </div></div>
    <div class="recipe-body">
      <section class="part part-stays" aria-labelledby="h-ing">
        <div class="shelf-head"><h2 id="h-ing">Ingrediënten</h2><div id="serv">${stepperHtml(`${m.n} ${servingsWord(r, m.n)}`)}</div></div>
        <div class="group" id="ings"></div>
        ${r.ingredients.length ? `<p class="hint">Vink aan wat je al hebt.</p>` : ""}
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
      ? `<div class="group">${log.map((l) => `<div class="set-row is-plain log"><button class="set-text plain-btn" data-editlog="${esc(l.id)}" aria-label="Wijzig ${esc(niceDate(l.cooked_at))}"><div class="log-top"><strong>${esc(niceDate(l.cooked_at))}</strong><span class="set-sub">${esc(l.user_name)}</span>${l.rating ? starsHtml(l.rating) : ""}</div>${l.note ? `<div class="log-note">${esc(l.note)}</div>` : ""}${l.photo ? `<img class="log-photo" data-logphoto="${esc(l.id)}" alt="Foto van deze keer" hidden>` : ""}</button>
          <button class="round-btn round-plain" data-dellog="${esc(l.id)}" aria-label="Haal weg uit kooklog" title="Haal weg">${icon("x")}</button></div>`).join("")}</div>`
      : "";
    $$("[data-logphoto]").forEach((img) => api(`/api/logphoto/${img.dataset.logphoto}`).then(({ url }) => { if (url) { img.src = url; img.hidden = false; } }).catch(() => {}));
    $$("[data-editlog]").forEach((b) => (b.onclick = () => cookedSheet(r, update, log.find((l) => l.id === b.dataset.editlog))));
    $$("[data-dellog]").forEach((b) => (b.onclick = () => confirmDanger({ title: "Uit het kooklog halen?", text: "De sterren, notitie en foto van deze keer verdwijnen.", action: "Haal weg",
      onConfirm: async () => { try { update(await api(`/api/cooked/${b.dataset.dellog}`, { method: "DELETE" })); } catch (ex) { toast(ex.message); } } })));
  };
  const update = (u) => { Object.assign(r, u); replaceRecipe(r); drawStats(); drawLog(); };

  // Timers named in the steps: tap to start.
  const drawTimers = () => $$(".step-timers").forEach((box) => stepTimers(box, r, Number(box.dataset.step), { look: "chip", on: "", off: "" }));
  stopTimerWatch?.(); stopTimerWatch = onTimers(() => { if ($(".step-timers")) drawTimers(); });

  drawIngs(); drawStats(); drawLog(); drawTimers();
  // The list only knows the summary; fetch the log in the background.
  // The book carries a small photo; swap in the large one when it arrives.
  if (r.thumb_url && r.photo_url === r.thumb_url) api(`/api/photo/${r.id}`).then(({ url }) => { const img = $(".hero img", app); if (url && img && currentHash() === `#/recept/${r.id}`) img.src = url; }).catch(() => {});

  // The chosen servings are remembered; when this recipe is on the list, the list follows.
  let syncT;
  const follow = () => {
    drawIngs(); const n = m.n;
    clearTimeout(syncT); owe(r.id, n); // without a line it follows later, by itself
    syncT = setTimeout(async () => {
      try { const res = await saveServings(r.id, n); if (res.recipe) replaceRecipe(Object.assign(r, res.recipe)); refreshBadge(); } catch { /* sendOwed tries again */ }
    }, 500);
  };
  bindStepper($("#serv"), (d) => { m.n = Math.max(1, Math.min(100, m.n + d)); follow(); });
  $("[data-shop]").onclick = () => shopSheet(r, () => drawIngs());
  const goOn = (changed) => { if (changed === true) return redraw(); const b = $("[data-cook] span"), at = cookPlace(`#/recept/${r.id}`); if (b) b.textContent = at ? `Verder bij stap ${at + 1}` : r.kind === "drinken" ? "Start met maken" : "Start met koken"; };
  // Changed while cooking: the page follows, once Back has really left cook mode.
  const redraw = () => { if (currentHash() !== `#/recept/${r.id}`) return; if (cookStep() != null) setTimeout(redraw, 60); else { memory.delete(r.id); renderRecipe(r.id); } };
  const cook = () => openCook(r, m.n, () => cookedSheet(r, update), goOn);
  $("[data-cook]").onclick = cook; goOn();
  if (cookStep() != null && r.steps.length) cook();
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
    r.prev && { label: "Zet vorige versie terug", icon: "again", run: () => swapVersion(r) },
    { label: r.photo_url ? "Andere foto" : "Foto toevoegen", icon: "photo", run: () => choosePhoto(r) },
    r.photo_url && { label: "Verwijder foto", icon: "trash", run: () => confirmDanger({ title: "Foto verwijderen?", text: "Dit kan niet terug.", action: "Verwijder", onConfirm: async () => { try { replaceRecipe(await api(`/api/recipes/${r.id}/photo`, { method: "DELETE" })); renderRecipe(r.id); } catch (ex) { toast(ex.message); } } }) },
    { label: "Kopieer recept", icon: "copy", run: () => shareRecipe(r) },
    { label: "Verwijder", icon: "trash", danger: true, run: () => confirmDanger({
      title: "Recept verwijderen?", text: `"${r.title}" gaat er voorgoed uit, met kooklog en foto. Dit kan niet terug.`, action: "Verwijder",
      onConfirm: async () => { try { await api(`/api/recipes/${r.id}`, { method: "DELETE" }); state.recipes = state.recipes.filter((x) => x.id !== r.id); back(); } catch (ex) { toast(ex.message); } },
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
    $("#toast").classList.remove("show");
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
/** Part of this dish is in the basket: only you know if this is the same shop or the next one. */
const inBasket = (r) => { const off = state.recipes.find((x) => x.id === r.id)?.list?.off, mine = state.shopping.filter((x) => x.recipe === r.id); return !mine.some((x) => x.checked) ? "" : off || mine.some((x) => !x.checked) ? "part" : "all"; };
const listButtons = (r, label, disabled = false) => inBasket(r)
  ? `${inBasket(r) === "part" ? `<button class="btn btn-primary wide" data-to="rest" ${disabled ? "disabled" : ""}>${icon("cart")}Alleen wat nog mist</button>` : ""}<button class="btn ${inBasket(r) === "part" ? "btn-accent" : "btn-primary"} wide" data-to="again" ${disabled ? "disabled" : ""}>${icon("again")}Vraag alles opnieuw</button>`
  : othersOnList(r)
  ? `<button class="btn btn-primary wide" data-to="add" ${disabled ? "disabled" : ""}>${icon("cart")}Zet erbij</button><button class="btn btn-accent wide" data-to="replace" ${disabled ? "disabled" : ""}>Vervang de lijst</button>`
  : `<button class="btn btn-primary wide" data-to="replace" ${disabled ? "disabled" : ""}>${icon("cart")}${label}</button>`;
/** The list as it was before it was replaced. */
export async function listBack(was, r, servings) {
  try { await api("/api/shopping?all=1", { method: "DELETE" }); state.shopping = await api("/api/shopping", { json: { restore: was } }); state.recipes = await api("/api/recipes");
    if (servings && r.list?.servings !== servings) await saveServings(r.id, servings); // the number of people goes back with it
    refreshBadge(); if (currentHash() === "#/boodschappen") go("#/boodschappen"); }
  catch (ex) { toast(ex.message); }
}
async function toList(r, json, btn) {
  const all = $$("[data-to]", btn.parentElement);
  all.forEach((b) => (b.disabled = true));
  const got = btn.dataset.to !== "rest" && state.shopping.length > 0 && state.shopping.every((x) => x.checked); // all in the basket: that shop is done, this is the next one
  const again = btn.dataset.to === "again"; // asked whole, and that can be taken back
  const before = r.list?.servings;
  const was = got || again || (btn.dataset.to === "replace" && othersOnList(r)) ? [...state.shopping] : null;
  try {
    const res = await api(`/api/recipes/${r.id}/to-shopping`, { json: { ...json, again, add: btn.dataset.to === "add" || btn.dataset.to === "rest" || again || (!got && !othersOnList(r) && state.shopping.some((x) => x.recipe === r.id)) } });
    state.shopping = res.list; if (res.recipe) replaceRecipe(Object.assign(r, res.recipe)); refreshBadge();
    return { ...res, was, before, again };
  } catch (ex) { toast(ex.message); all.forEach((b) => (b.disabled = false)); return null; }
}
/** The one way onto the list, from a recipe and from the chef's answer: how many people, and leave out what you have. */
export function shopSheet(r, onDone, save) {
  const m = save ? { n: r.servings, have: new Set() } : mem(r); // `save`: not in the book yet, only when you really put it on the list
  let people = m.n;
  const skip = new Set(m.have);
  const body = document.createElement("div");
  let s;
  const draw = () => {
    const n = r.ingredients.length - skip.size, f = people / (r.servings || 1);
    body.innerHTML = `<div class="servings-pick">${stepperHtml(`${people} ${servingsWord(r, people)}`)}</div><p class="sheet-lead">${{ part: "Een deel ligt al in het mandje.", all: "Dit ligt al in het mandje." }[inBasket(r)] || "Vink aan wat je al hebt."}</p>
      <div class="group">${r.ingredients.map((i, idx) => `<button class="set-row is-plain plain-btn pick" data-i="${idx}" role="checkbox" aria-checked="${skip.has(idx)}">
        <span class="done-tick" aria-hidden="true" aria-checked="${skip.has(idx)}"><span class="done-ring">${icon("check")}</span></span><span class="set-text item-name">${esc(i.name)}</span><span class="set-value">${esc(qtyText(i, f))}</span></button>`).join("")}</div>
      <div class="list-acts">${listButtons(r, `Zet ${plural(n, "ding", "dingen")} op de lijst`, !n)}</div>`;
    bindStepper(body, (d) => { people = Math.max(1, Math.min(100, people + d)); haptic(); const top = s.scroller.scrollTop; draw(); s.scroller.scrollTop = top; });
    $$(".pick", body).forEach((b) => (b.onclick = () => { const i = Number(b.dataset.i); skip.has(i) ? skip.delete(i) : skip.add(i); haptic(); const top = s.scroller.scrollTop; draw(); s.scroller.scrollTop = top; }));
    $$("[data-to]", body).forEach((b) => (b.onclick = async () => {
      let to = r, left = [...skip];
      if (save) {
        b.disabled = true;
        try { to = await save(); } catch (ex) { toast(ex.message); b.disabled = false; return; }
        const names = new Set(left.map((i) => r.ingredients[i].name)); left = to.ingredients.flatMap((x, i) => (names.has(x.name) ? [i] : []));
      }
      const res = await toList(to, { servings: people, skip: left }, b); if (!res) return;
      m.n = people; s.close(); onDone?.();
      if (res.was) return toast(res.again ? "Opnieuw op de lijst ✓" : "Lijst vervangen", { action: "Zet terug", run: () => listBack(res.was, to, res.again && res.before) });
      const open = res.list.filter((x) => x.recipe === to.id && !x.checked).length;
      toast(open ? `${plural(open, "ding", "dingen")} op de lijst ✓` : "Ligt al in het mandje ✓", { action: "Bekijk", run: () => go("#/boodschappen") });
    }));
  };
  draw();
  s = openSheet({ title: "Op de lijst", body });
}

// ---------- the same dish, done differently: as a new recipe beside it, or in this recipe ----------
const VARIANTS = ["Vegetarisch", "Vegan", "Sneller klaar", "Lichter", "Pittiger", "Kindvriendelijk", "Uit een andere keuken", "Goedkoper"];
/** The version before the last change by the chef; pressing it again brings the changed one back. */
async function swapVersion(r) {
  try { Object.assign(r, await api(`/api/recipes/${r.id}/previous`, { method: "POST" })); replaceRecipe(r); memory.delete(r.id); if (currentHash() === `#/recept/${r.id}`) renderRecipe(r.id); }
  catch (ex) { toast(ex.message); }
}
function variantSheet(r) {
  const body = document.createElement("div");
  let pick = "";
  body.innerHTML = `<div class="chip-row" role="group" aria-label="Soort aanpassing">${VARIANTS.map((v) => `<button class="chip" type="button" data-v="${v}" aria-pressed="false">${v}</button>`).join("")}</div>
    <label class="labelled"><span>Of zeg het zelf</span><input class="field" name="wish" placeholder="Bijv. zonder room, of met prei en feta" autocomplete="off"></label>
    <p class="form-error" role="alert"></p>
    <div class="list-acts"><button class="btn btn-primary wide" data-make="new">${icon("plus")}Bewaar als nieuw recept</button>
      <button class="btn btn-accent wide" data-make="here">${icon("pencil")}Verander dit recept</button></div>`;
  const s = openSheet({ title: "Pas aan", body });
  const buttons = $$("[data-make]", body), err = $(".form-error", body);
  $$("[data-v]", body).forEach((b) => (b.onclick = () => { pick = pick === b.dataset.v ? "" : b.dataset.v; $$("[data-v]", body).forEach((x) => x.setAttribute("aria-pressed", x.dataset.v === pick)); }));
  $("input", body).onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); buttons[0].click(); } };
  buttons.forEach((btn) => (btn.onclick = async () => {
    const wish = [pick, $("input", body).value.trim()].filter(Boolean).join(". ");
    if (!wish) { err.textContent = "Kies of typ eerst wat er anders moet."; return; }
    const label = btn.innerHTML; buttons.forEach((b) => (b.disabled = true)); err.textContent = "";
    btn.innerHTML = cheffing();
    try {
      if (btn.dataset.make === "here") {
        Object.assign(r, await api("/api/adjust", { json: { id: r.id, wish } })); replaceRecipe(r); memory.delete(r.id);
        s.close(); renderRecipe(r.id);
        toast("Recept is aangepast ✓", { action: "Zet terug", run: () => swapVersion(r) });
        return;
      }
      const v = replaceRecipe(await api("/api/recipes", { json: await api("/api/variant", { json: { id: r.id, wish } }) }));
      s.close(); go(`#/recept/${v.id}`);
    } catch (ex) { err.textContent = ex.message; buttons.forEach((b) => (b.disabled = false)); btn.innerHTML = label; }
  }));
}

// ---------- cooking log: how was it, what next time ----------
const NOTE = "rb_note";
/** `entry`: change a time you cooked it, instead of adding one. */
export function cookedSheet(r, onSaved, entry = null) {
  let rating = entry?.rating || 0;
  const body = document.createElement("div");
  body.innerHTML = `<div class="star-input" role="radiogroup" aria-label="Sterren">${[1, 2, 3, 4, 5].map((i) => `<button type="button" role="radio" class="star-pick" aria-checked="false" aria-label="${plural(i, "ster", "sterren")}" data-s="${i}">${icon("star", "", true)}</button>`).join("")}</div>
    <label class="labelled"><span>Notitie voor de volgende keer</span><textarea class="field" rows="3" placeholder="Bijv. iets minder zout, 2 minuten korter bakken">${esc(entry?.note || "")}</textarea></label>
    <div class="chip-row"${entry ? " hidden" : ""}><button class="btn btn-accent btn-sm" type="button" data-photo>${icon("camera")}Foto van het resultaat</button></div>
    <div class="picked" hidden></div>
    <button class="btn btn-primary wide" data-save>${icon("check")}${entry ? "Bewaar" : "Zet in kooklog"}</button>`;
  // What you typed survives a closed app; Annuleer throws it away.
  const of = entry?.id || r.id, words = $("textarea", body), keep = () => { try { localStorage.setItem(NOTE, JSON.stringify({ of, rating, note: words.value, at: Date.now() })); } catch { /* private mode */ } };
  try { const was = JSON.parse(localStorage.getItem(NOTE) || "{}"); if (was.of === of && Date.now() - was.at < 86_400_000) { rating = was.rating; words.value = was.note; } } catch { /* start clean */ }
  words.addEventListener("input", keep);
  let done = false; // saved: only then closing has nothing to give back
  const s = openSheet({ title: "Hoe was het?", body, onClose: () => {
    let typed = null; try { typed = localStorage.getItem(NOTE); localStorage.removeItem(NOTE); } catch { /* private mode */ }
    if (typed && !done) toast("Niet bewaard", { action: "Zet terug", run: () => { localStorage.setItem(NOTE, typed); cookedSheet(r, onSaved, entry); } });
  } });
  let photo = null;
  const picked = $(".picked", body);
  $("[data-photo]", body).onclick = async () => {
    photo = await pickFile(); picked.hidden = !photo;
    if (photo) { picked.innerHTML = `<img alt=""><span>${esc(photo.name)}</span><button class="round-btn round-plain" type="button" aria-label="Haal foto weg">${icon("x")}</button>`; $("img", picked).src = URL.createObjectURL(photo); $("button", picked).onclick = () => { photo = null; picked.hidden = true; }; }
  };
  const stars = $$("[data-s]", body);
  const light = () => stars.forEach((x) => { const on = Number(x.dataset.s) <= rating; x.classList.toggle("on", on); x.setAttribute("aria-checked", Number(x.dataset.s) === rating); });
  stars.forEach((b) => (b.onclick = () => { rating = rating === Number(b.dataset.s) ? 0 : Number(b.dataset.s); haptic(); light(); keep(); }));
  light();
  $("[data-save]", body).onclick = async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    if (entry) {
      try { const u = await api(`/api/cooked/${entry.id}`, { method: "PATCH", json: { rating, note: $("textarea", body).value } }); done = true; s.close(); onSaved(u); }
      catch (ex) { toast(ex.message); btn.disabled = false; }
      return;
    }
    try { const fd = new FormData(); fd.append("rating", rating); fd.append("note", $("textarea", body).value);
      if (photo) fd.append("photo", await shrinkPhoto(photo, 1600));
      const u = await api(`/api/recipes/${r.id}/cooked`, { method: "POST", body: fd }); offTheStove(`#/recept/${r.id}`); done = true; s.close(); onSaved(u); }
    catch (ex) { toast(ex.message); btn.disabled = false; }
  };
}

/** A new recipe asks one thing at a time: the name, then what goes in, then how. "Klaar" works at every moment. */
function oneByOne(body, s) {
  const parts = [["title"], ["servings", "ingredients"], ["steps"]].map((p) => p.map((n) => body[n].closest(".labelled"))), more = $(".fold-row", body);
  const next = document.createElement("button"); next.className = "btn btn-primary wide"; next.type = "submit"; body.append(next);
  let at = 0;
  const show = (move) => {
    parts.forEach((p, i) => p.forEach((el) => (el.hidden = i !== at)));
    const last = at === parts.length - 1; more.hidden = !last; next.textContent = last ? "Zet in het boek" : "Volgende";
    if (move) { s.scroller.scrollTop = 0; $("input, textarea", parts[at][at === 1 ? 1 : 0]).focus(); }
  };
  body.addEventListener("submit", () => { if (at === parts.length - 1) return s.close(); at++; show(true); });
  show();
}

const isBlank = (r) => (!r.title.trim() || r.title === "Nieuw recept" || r.title === "Naamloos recept") && !r.ingredients.length && !r.steps.length && !r.story && !r.origin && !r.photo_url;
// The app closed while a new recipe was still empty: next time it is not in the book.
const NEW = "rb_new", keepNew = (id) => { try { if (id) localStorage.setItem(NEW, id); else localStorage.removeItem(NEW); } catch { /* private mode */ } };
export function dropEmptyNew() {
  let id = ""; try { id = localStorage.getItem(NEW) || ""; } catch { /* private mode */ }
  const r = id && !document.querySelector(".sheet-shade") && state.recipes.find((x) => x.id === id); if (!r) return;
  keepNew(""); if (!isBlank(r) || unsaved()[id]) return;
  state.recipes = state.recipes.filter((x) => x.id !== id); api(`/api/recipes/${id}`, { method: "DELETE" }).catch(() => {});
}

// ---------- edit: everything saves itself ----------
// Typed while saving did not work (no reception): it waits here and is back in the form next time.
const EDIT = "rb_edit";
const unsaved = () => { try { return JSON.parse(localStorage.getItem(EDIT) || "{}"); } catch { return {}; } };
const keepUnsaved = (id, fields) => { const all = unsaved(); if (fields) all[id] = fields; else if (all[id]) delete all[id]; else return; try { localStorage.setItem(EDIT, JSON.stringify(all)); } catch { /* private mode */ } };
export function editSheet(r, { fresh = false } = {}) {
  Object.assign(r, state.recipes.find((x) => x.id === r.id)); // always start from how it is now, also when the other person just changed it
  const body = document.createElement("form");
  body.innerHTML = `
    <label class="labelled"><span>Naam</span><input class="field" name="title" value="${esc(r.title === "Nieuw recept" ? "" : r.title)}" placeholder="Bijv. Pisco sour" autocomplete="off"></label>
    <label class="labelled"><span>Voor hoeveel personen</span><input class="field" name="servings" type="number" inputmode="numeric" min="1" value="${r.servings}"></label>
    <label class="labelled"><span>Ingrediënten</span><textarea class="field" name="ingredients" rows="7" placeholder="Eén per regel, bijv.&#10;6 cl pisco&#10;1 eiwit&#10;2 el suikersiroop">${esc(r.ingredients.map(ingToLine).join("\n"))}</textarea><small>Eén per regel: hoeveelheid, eenheid, naam. Na een komma een notitie.</small></label>
    <label class="labelled"><span>Bereiding</span><textarea class="field" name="steps" rows="7" placeholder="Eén stap per regel. Noem tijden ('bak 8 minuten'), dan krijg je er een timer bij.">${esc(r.steps.join("\n"))}</textarea></label>
    <details class="fold-row"><summary><span class="fold-label">Meer invullen</span>${icon("next")}</summary><div class="fold-body">
    <div class="two">
      <label class="labelled"><span>Soort</span><select class="field" name="kind"><option value="eten">Eten</option><option value="drinken">Drinken</option></select></label>
      <label class="labelled"><span>Soort gerecht</span><select class="field" name="category">${[...new Set([...(r.category ? [r.category] : [""]), ...CATEGORIES.eten, ...CATEGORIES.drinken])].map((c) => `<option value="${esc(c)}" ${c === r.category ? "selected" : ""}>${esc(c ? c[0].toUpperCase() + c.slice(1) : "Kies…")}</option>`).join("")}</select></label>
    </div>
    <label class="labelled"><span>Waar vandaan</span><input class="field" name="origin" value="${esc(r.origin)}" placeholder="Bijv. Peru, of 'zelf bedacht'"></label>
    <div class="two">
      <label class="labelled"><span>Minuten</span><input class="field" name="minutes" type="number" inputmode="numeric" min="0" value="${r.minutes || ""}"></label>
    </div>
    <label class="labelled"><span>Verhaal of herinnering</span><textarea class="field" name="story" rows="3" placeholder="Waar aten we dit? Wat maakt het bijzonder?">${esc(r.story)}</textarea></label>
    <label class="labelled"><span>Labels</span><input class="field" name="tags" value="${esc(r.tags.join(", "))}" placeholder="vegetarisch, zomer, feest" autocapitalize="none"></label></div></details>`;
  body.kind.value = r.kind;
  // Only what you change here goes out: what the other person changes meanwhile stays.
  const start = Object.fromEntries(new FormData(body)), touched = new Set();
  const mine = () => { for (const [k, v] of new FormData(body)) if (v !== start[k]) touched.add(k); return Object.fromEntries([...touched].map((k) => [k, body[k].value])); };
  const waiting = unsaved()[r.id]; for (const [k, v] of Object.entries(waiting || {})) if (body[k]) body[k].value = v;
  body.onsubmit = (e) => e.preventDefault();
  const s = openSheet({ title: fresh ? "Nieuw recept" : "Bewerk", left: "Klaar", body, focus: fresh, onClose: () => flush() });
  if (fresh) oneByOne(body, s);
  let timer, pending = false;
  const collect = () => ({
    title: body.title.value, kind: body.kind.value, category: body.category.value, origin: body.origin.value,
    servings: body.servings.value, minutes: body.minutes.value, story: body.story.value,
    ingredients: body.ingredients.value.split("\n").map((l) => lineToIng(l, r.ingredients)).filter(Boolean),
    steps: body.steps.value.split("\n").map((x) => x.replace(/^\s*\d+[.)]\s*/, "").trim()).filter(Boolean),
    tags: body.tags.value.split(",").map((t) => t.trim()).filter(Boolean),
  });
  let from = { ingredients: r.ingredients, steps: r.steps }; // the lines this form last sent or started with
  let first = !fresh; // the recipe as it was before this edit stays behind "Zet vorige versie terug"
  // One save at a time: "Klaar" also waits for one that is still under way, so the page never shows the old recipe.
  let busy = Promise.resolve();
  const save = () => (busy = busy.then(saveNow));
  const saveNow = async () => {
    pending = false; s.saved.textContent = "Bewaren…";
    const sent = mine(), all = collect(), json = Object.fromEntries(Object.keys(sent).map((k) => [k, all[k]]));
    // You both wrote the same part while this form was open: theirs stays behind "Zet vorige versie terug".
    const live = state.recipes.find((x) => x.id === r.id), crossed = live && ["title", "ingredients", "steps"].some((k) => k in json && JSON.stringify(live[k]) !== JSON.stringify(r[k]));
    const mineNow = { ingredients: all.ingredients, steps: all.steps };
    for (const k of ["ingredients", "steps"]) if (json[k] && live) json[k] = mergeLines(from[k], all[k], live[k]); // the lines the other wrote meanwhile stay
    try { const u = await api(`/api/recipes/${r.id}`, { method: "PUT", json: { ...json, keep: first || crossed } }); first = false; from = mineNow; Object.assign(r, u); replaceRecipe(r); memory.delete(r.id); keepUnsaved(r.id); s.saved.textContent = "Bewaard ✓"; }
    catch (ex) { keepUnsaved(r.id, mine()); s.saved.textContent = "Niet bewaard"; toast(ex.message); }
  };
  // A new recipe that was closed without anything filled in does not belong in the book.
  const untouched = () => fresh && isBlank(r) && !unsaved()[r.id];
  const away = () => { if (document.hidden && pending) { clearTimeout(timer); save(); } }; // app closed while typing
  document.addEventListener("visibilitychange", away);
  const again = () => { if (unsaved()[r.id]) save(); }; // reception is back while the form is open
  addEventListener("online", again);
  if (fresh) keepNew(r.id);
  const flush = () => { keepNew(""); removeEventListener("online", again); document.removeEventListener("visibilitychange", away); clearTimeout(timer); (pending ? save() : busy).then(async () => {
    if (unsaved()[r.id]) toast("Niet bewaard, je tekst staat klaar", { action: "Open", run: () => editSheet(r, { fresh }) });
    if (untouched()) {
      try { await api(`/api/recipes/${r.id}`, { method: "DELETE" }); } catch {}
      state.recipes = state.recipes.filter((x) => x.id !== r.id);
      if (currentHash() === `#/recept/${r.id}`) go("#/recepten");
      return;
    }
    if (currentHash() === `#/recept/${r.id}`) renderRecipe(r.id);
  }); };
  body.addEventListener("input", () => { pending = true; s.saved.textContent = ""; clearTimeout(timer); timer = setTimeout(save, 700); });
  if (waiting) save();
}

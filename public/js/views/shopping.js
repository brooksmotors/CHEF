// The shopping list: grouped by aisle, tick off in the shop, swipe to remove.
import { $, $$, app, state, api, esc, icon, toast, haptic, plural, replaceRecipe } from "../core.js";
import { guessAisle } from "../ingredients.js";
import { shell, go, refreshBadge } from "../shell.js";
import { openSheet, openMenu, confirmSheet } from "../ui.js";
import { spring, project, rubberband, velocityTracker } from "../motion.js";
import { mergeAmounts } from "../backend.js";

/** The same thing from several dishes is one row on screen: amounts added up, the dishes underneath.
 *  Each dish keeps its own items underneath, so changing a dish still only changes its part. */
export function groupItems(items) {
  const groups = new Map();
  for (const s of items) {
    const key = `${s.checked ? 1 : 0}|${s.aisle}|${s.name.trim().toLowerCase()}`;
    const g = groups.get(key);
    if (!g) { groups.set(key, { key, name: s.name, aisle: s.aisle, checked: s.checked, amount: s.amount, source: s.source, items: [s] }); continue; }
    g.items.push(s); g.amount = mergeAmounts(g.amount, s.amount);
    g.source = [...new Set([...g.source.split(" · "), ...s.source.split(" · ")].filter(Boolean))].join(" · ");
  }
  return [...groups.values()];
}

export async function loadShopping() {
  try { state.shopping = await api("/api/shopping"); } catch { /* keep what we have */ }
}

/** "2 citroenen" -> { amount: "2", name: "citroenen" }; "500 g gehakt" -> { amount: "500 g", name: "gehakt" } */
export function splitItem(v) {
  const m = v.trim().match(/^([\d.,½¼¾]+(?:\s*(?:g|gr|kg|ml|cl|dl|l|el|tl|stuks?|pak(?:ken)?|blik(?:ken)?|fles(?:sen)?|zak(?:ken)?|bos(?:sen)?|x)(?=\s))?)\s+(.+)$/i);
  return m ? { amount: m[1].trim(), name: m[2].trim() } : { amount: "", name: v.trim() };
}

export function renderShopping() {
  const order = state.me.aisles;
  shell("boodschappen", `<header class="topbar"><span class="round-space"></span><span class="small-title">Boodschappen</span>
      <button class="round" data-more aria-label="Meer">${icon("more")}</button></header>
    <h1 class="large-title">Boodschappen</h1>
    <div id="progress"></div>
    <form class="add-row"><label class="sr" for="add">Voeg toe</label><input id="add" placeholder="Voeg iets toe, bijv. 2 citroenen" autocomplete="off" enterkeyhint="done"><button class="round filled" aria-label="Voeg toe">${icon("plus")}</button></form>
    <div id="items"></div>`);

  let groups = new Map();
  const row = (s) => `<div class="swipe" data-id="${esc(s.key)}"><div class="swipe-under">${icon("trash")}</div>
    <div class="row item ${s.checked ? "done" : ""}"><button class="check" role="checkbox" aria-checked="${s.checked}" aria-label="${esc(s.name)}">${icon("check")}</button>
      <button class="n" data-edit aria-label="Wijzig ${esc(s.name)}">${esc(s.name)}${s.source ? `<span class="src">${esc(s.source)}</span>` : ""}</button><span class="amt">${esc(s.amount)}</span>
      <button class="round x" data-del aria-label="Haal ${esc(s.name)} weg">${icon("x")}</button></div></div>`;

  const syncT = {};
  const draw = () => {
    const all = groupItems(state.shopping); groups = new Map(all.map((g) => [g.key, g]));
    const open = all.filter((s) => !s.checked), done = all.filter((s) => s.checked);
    const total = all.length;
    const byAisle = {};
    for (const s of open) (byAisle[s.aisle] ||= []).push(s);
    // The dishes this list is for: per dish how many people you cook for, and the list follows.
    const recs = [...new Set(state.shopping.filter((s) => !s.checked).map((s) => s.recipe).filter(Boolean))].map((id) => state.recipes.find((r) => r.id === id)).filter(Boolean);
    const nOf = (rec) => rec.list?.servings || rec.servings;
    const word = (rec, n) => rec.kind === "drinken" ? (n === 1 ? "glas" : "glazen") : n === 1 ? "persoon" : "personen";
    $("#progress").innerHTML = (recs.length ? `<div class="list-fors">${recs.map((rec) => `<div class="list-for" data-rec="${esc(rec.id)}"><span class="n">${esc(rec.title)}</span><div class="stepper"><button data-lmin aria-label="Minder voor ${esc(rec.title)}">−</button><span aria-live="polite">${nOf(rec)} ${word(rec, nOf(rec))}</span><button data-lplus aria-label="Meer voor ${esc(rec.title)}">+</button></div></div>`).join("")}</div>` : "") +
      (total ? `<p class="subtitle">${done.length ? `${done.length} van ${total} in het mandje` : plural(total, "ding", "dingen") + " te halen"}</p>
      <div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done.length}"><i style="transform:scaleX(${done.length / total})"></i></div>` : "");
    for (const rec of recs) {
      const el = $(`.list-for[data-rec="${CSS.escape(rec.id)}"]`);
      const step = (d) => {
        const n = nOf(rec), v = Math.max(1, Math.min(100, n + d)); if (v === n) return;
        haptic(); rec.list = { ...(rec.list || { skip: [] }), servings: v }; draw();
        clearTimeout(syncT[rec.id]);
        syncT[rec.id] = setTimeout(async () => {
          try { const res = await api(`/api/recipes/${rec.id}/to-shopping`, { json: { servings: rec.list.servings, sync: true } }); state.shopping = res.list; if (res.recipe) replaceRecipe(res.recipe); draw(); }
          catch (ex) { toast(ex.message); }
        }, 400);
      };
      $("[data-lmin]", el).onclick = () => step(-1); $("[data-lplus]", el).onclick = () => step(1);
    }
    $("#items").innerHTML =
      (!total ? `<div class="empty">${icon("cart")}<h2>Lijst is leeg</h2><p>Zet een recept op de lijst, of vraag de chef wat je vanavond maakt.</p><button class="btn btn-accent" data-chef>Naar de chef</button></div>` : "") +
      (total && !open.length ? `<div class="empty compact">${icon("check")}<h2>Alles binnen</h2><p>Jullie hebben alles van de lijst.</p><button class="btn btn-accent" data-finish>Boodschappen gedaan</button></div>` : "") +
      order.filter((a) => byAisle[a]).map((a) => `<h2 class="aisle">${esc(a)}</h2><div class="ing-group">${byAisle[a].map(row).join("")}</div>`).join("") +
      (done.length ? `<div class="aisle with-action"><h2>In het mandje</h2><button class="link" data-clear>Wis</button></div><div class="ing-group">${done.map(row).join("")}</div>` : "");
    refreshBadge();
    $("[data-more]").hidden = !total;
    $("[data-chef]")?.addEventListener("click", () => go("#/chef"));
    $("[data-finish]")?.addEventListener("click", finish);
    $("[data-clear]")?.addEventListener("click", async () => { try { state.shopping = await api("/api/shopping", { method: "DELETE" }); draw(); } catch (ex) { toast(ex.message); } });
    $$(".swipe").forEach(wire);
  };

  // Shopping done: the list is finished and empty for next time.
  const finish = async () => { try { state.shopping = await api("/api/shopping?all=1", { method: "DELETE" }); draw(); toast("Boodschappen gedaan ✓"); } catch (ex) { toast(ex.message); } };

  const remove = async (g) => {
    const ids = new Set(g.items.map((s) => s.id));
    state.shopping = state.shopping.filter((s) => !ids.has(s.id)); draw();
    try { for (const s of g.items) await api(`/api/shopping/${s.id}`, { method: "DELETE" }); }
    catch (ex) { toast(ex.message); await loadShopping(); return draw(); }
    toast(`${g.name} weggehaald`, { action: "Zet terug", run: async () => {
      try { for (const s of g.items) state.shopping = await api("/api/shopping", { json: { items: [s], source: s.source } }); draw(); } catch (ex) { toast(ex.message); }
    } });
  };

  function wire(el) {
    const item = groups.get(el.dataset.id), face = $(".row", el), check = $(".check", el);
    check.onclick = async () => {
      const to = !item.checked; item.checked = to; haptic();
      check.setAttribute("aria-checked", to); face.classList.toggle("done", to);
      try { for (const s of item.items) { await api(`/api/shopping/${s.id}`, { method: "PATCH", json: { checked: to } }); s.checked = to; } }
      catch (ex) { toast(ex.message); await loadShopping(); }
      setTimeout(draw, 320); // let the tick land before the row moves
    };
    $("[data-del]", el).onclick = () => remove(item);
    $("[data-edit]", el).onclick = () => { if (!moved) editItem(item, draw, remove); };

    // Swipe left to remove: follows the finger, a flick or a long pull commits.
    const vt = velocityTracker();
    let start = null, dragging = false, moved = false, base = 0;
    const pos = spring((x) => { face.style.transform = x ? `translate3d(${x}px,0,0)` : ""; el.classList.toggle("armed", x < -el.offsetWidth * 0.4); }, { damping: 1, response: 0.3 });
    el.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") return; // mouse users have the × button
      start = { x: e.clientX, y: e.clientY, id: e.pointerId }; dragging = false; moved = false; vt.reset(); vt.add(e.clientX, 0, e.timeStamp);
    });
    el.addEventListener("pointermove", (e) => {
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!dragging) {
        if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) { start = null; return; }
        if (Math.abs(dx) < 10) return;
        dragging = moved = true; base = pos.value - dx; el.setPointerCapture(start.id); el.classList.add("swiping");
      }
      vt.add(e.clientX, 0, e.timeStamp);
      const x = base + dx;
      pos.set(x > 0 ? rubberband(x, el.offsetWidth, 0.2) : x);
    });
    const release = () => {
      if (!start) return; start = null;
      if (!dragging) return; dragging = false;
      const v = vt.get().x, landing = pos.value + project(v, 0.99);
      if (v < 200 && landing < -el.offsetWidth * 0.4) { haptic(12); pos.to(-el.offsetWidth - 40, { velocity: v, response: 0.26 }).then(() => remove(item)); }
      else pos.to(0, { velocity: v, damping: 0.85 }).then(() => el.classList.remove("swiping"));
    };
    el.addEventListener("pointerup", release); el.addEventListener("pointercancel", release);
  }

  const f = $(".add-row");
  f.onsubmit = async (e) => {
    e.preventDefault(); const input = $("#add"), v = input.value.trim(); if (!v) return;
    const { name, amount } = splitItem(v);
    input.value = "";
    try { state.shopping = await api("/api/shopping", { json: { items: [{ name, amount, aisle: guessAisle(name) }] } }); draw(); }
    catch (ex) { toast(ex.message); input.value = v; }
    input.focus();
  };
  const listText = () => {
    const open = groupItems(state.shopping).filter((s) => !s.checked);
    return "Boodschappen\n\n" + order.map((a) => [a, open.filter((s) => s.aisle === a)]).filter(([, l]) => l.length)
      .map(([a, l]) => `${a}\n${l.map((s) => `- ${s.name}${s.amount ? ` (${s.amount})` : ""}`).join("\n")}`).join("\n\n");
  };
  $("[data-more]").onclick = (e) => openMenu(e.currentTarget, [
    { label: "Boodschappen gedaan", icon: "check", run: finish },
    { label: "Deel via WhatsApp", icon: "share", run: () => { window.open(`https://wa.me/?text=${encodeURIComponent(listText())}`, "_blank", "noopener"); } },
    { label: "Kopieer lijst", icon: "share", run: () => {
      navigator.clipboard.writeText(listText()).then(() => toast("Lijst gekopieerd ✓"), () => toast("Kopiëren lukt hier niet."));
    } },
    { label: "Wis hele lijst", icon: "trash", danger: true, run: () => confirmSheet({ title: "Wis lijst", text: "Alles gaat van de lijst af, ook wat nog niet in het mandje ligt.", action: "Wis hele lijst",
      onConfirm: async () => { try { state.shopping = await api("/api/shopping?all=1", { method: "DELETE" }); draw(); } catch (ex) { toast(ex.message); } } }) },
  ]);
  draw();
  return draw;
}

function editItem(item, redraw, onRemove) {
  const body = document.createElement("form");
  const many = item.items.length > 1;
  // Added up from several dishes: the amount follows the dishes, so it is shown, not typed.
  body.innerHTML = `<label class="fieldrow"><span>Wat</span><input class="field" name="name" value="${esc(item.name)}" autocomplete="off"></label>
    ${many ? `<div class="fieldrow"><span>Hoeveel</span><div class="ing-group">${item.items.map((s) => `<div class="row"><span class="n">${esc(s.source || "Zelf toegevoegd")}</span><span class="amt">${esc(s.amount)}</span></div>`).join("")}</div></div>`
      : `<label class="fieldrow"><span>Hoeveel</span><input class="field" name="amount" value="${esc(item.amount)}" placeholder="Bijv. 2 stuks, 500 g" autocomplete="off"></label>`}
    <label class="fieldrow"><span>Gangpad</span><select class="field" name="aisle">${state.me.aisles.map((a) => `<option ${a === item.aisle ? "selected" : ""}>${esc(a)}</option>`).join("")}</select></label>`;
  body.insertAdjacentHTML("beforeend", `<button type="button" class="btn block btn-danger" data-remove>${icon("trash")}Haal van de lijst</button>`);
  const save = async (close) => {
    const name = body.name.value.trim(); if (!name) return;
    try {
      const patch = many ? { name, aisle: body.aisle.value } : { name, amount: body.amount.value.trim(), aisle: body.aisle.value };
      for (const s of item.items) { await api(`/api/shopping/${s.id}`, { method: "PATCH", json: patch }); Object.assign(s, patch); }
      close(); redraw();
    } catch (ex) { toast(ex.message); }
  };
  body.onsubmit = (e) => { e.preventDefault(); save(s.close); };
  const s = openSheet({ title: "Wijzig", right: "Bewaar", body, onRight: save });
  $("[data-remove]", body).onclick = () => { s.close(); onRemove(item); };
}

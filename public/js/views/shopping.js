// The shopping list: grouped by aisle, tick off in the shop, swipe to remove.
import { $, $$, app, state, api, esc, icon, toast, haptic, plural, replaceRecipe } from "../core.js";
import { guessAisle, itemKey, toBuy } from "../ingredients.js";
import { shell, go, refreshBadge, onAct, showAct } from "../shell.js";
import { openSheet, openMenu, confirmDanger, stepperHtml, bindStepper } from "../ui.js";
import { spring, project, rubberband, velocityTracker } from "../motion.js";
import { mergeAmounts } from "../backend.js";
import { saveServings, settle } from "../owed.js";

/** The same thing from several dishes is one row on screen: amounts added up, the dishes underneath.
 *  Each dish keeps its own items underneath, so changing a dish still only changes its part. */
export function groupItems(items) {
  const groups = new Map();
  for (const s of items) {
    const key = `${s.checked ? 1 : 0}|${s.aisle}|${itemKey(s.name)}`;
    const g = groups.get(key);
    if (!g) { groups.set(key, { key, name: s.name, aisle: s.aisle, checked: s.checked, amount: s.amount, source: s.source, items: [s] }); continue; }
    g.items.push(s); g.amount = mergeAmounts(g.amount, s.amount);
    if (s.name.length > g.name.length) g.name = s.name; // more than one: "citroenen", not "citroen"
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

// The list you emptied last, on this device: it can come back for a day, also next to a new one.
const WAS = "rb_was";
const lastList = (wiped = false) => { try { const w = JSON.parse(localStorage.getItem(WAS) || "null"); return w && Date.now() - w.at < 86_400_000 && (!wiped || w.wiped) ? w.items : null; } catch { return null; } };
const ADD = "rb_add"; // what you were typing in the box, or could not be saved
const keepAdd = (v) => { try { if (v) localStorage.setItem(ADD, v); else localStorage.removeItem(ADD); } catch { /* private mode */ } };
const lastAdd = () => { try { return localStorage.getItem(ADD) || ""; } catch { return ""; } };
const keepLast = (items, wiped = false) => { try { if (items) localStorage.setItem(WAS, JSON.stringify({ at: Date.now(), items, wiped })); else localStorage.removeItem(WAS); } catch { /* private mode */ } };

export function renderShopping() {
  const order = state.me.aisles;
  shell("boodschappen", `<div id="progress"></div>
    <form class="add-row"><label class="sr" for="add">Voeg toe</label><input class="field" id="add" placeholder="Voeg iets toe, bijv. 2 citroenen" autocomplete="off" enterkeyhint="done"><button class="round-btn round-accent hit" aria-label="Voeg toe">${icon("plus")}</button></form>
    <div id="items"></div>`, { title: "Boodschappen", actions: [{ id: "more", label: "Meer", icon: "more" }] });

  const said = $("#toast"); if (said?.querySelector("button")?.textContent === "Bekijk") said.classList.remove("show"); // you are here now
  let groups = new Map(), several = false; // more than one dish: only then a row says which one it is for
  const row = (s) => `<div class="swipe" data-id="${esc(s.key)}"><div class="swipe-under">${icon("trash")}</div>
    <div class="set-row is-plain item${s.checked ? " is-got" : ""}"><button class="done-tick" role="checkbox" aria-checked="${s.checked}" aria-label="${esc(s.name + (s.source ? `, voor ${s.source}` : ""))}"><span class="done-ring">${icon("check")}</span></button>
      <button class="set-text plain-btn" data-tick tabindex="-1" aria-hidden="true"><span class="item-name">${esc(s.name)}</span>${several && s.source ? `<span class="set-sub item-from">${esc(s.source)}</span>` : ""}</button><span class="set-value">${esc(toBuy(s.amount))}</span>
      <button class="round-btn round-plain item-edit hit" data-edit aria-label="Wijzig ${esc(s.name)}" title="Wijzig">${icon("pencil")}</button></div></div>`;

  const syncT = {}, want = {}; // the number you are tapping to: what arrives meanwhile never changes it under your finger
  let late = false; // something changed while a row was under your finger: redraw once you let go
  const letGo = (el) => { el.classList.remove("swiping"); if (late) draw(); };
  const draw = () => {
    if (!$("#progress") || (late = !!$("#items .swiping"))) return; // ticked and gone to another page at once
    const all = groupItems(state.shopping); groups = new Map(all.map((g) => [g.key, g]));
    const open = all.filter((s) => !s.checked), done = all.filter((s) => s.checked);
    const total = all.length;
    several = new Set(all.map((s) => s.source).filter(Boolean)).size > 1;
    const byAisle = {};
    for (const s of open) (byAisle[s.aisle] ||= []).push(s);
    // The dishes this list is for: per dish how many people you cook for, and the list follows.
    const recs = [...new Set(state.shopping.map((s) => s.recipe).filter(Boolean))].map((id) => state.recipes.find((r) => r.id === id)).filter((r) => r && !r.list?.off) // taken off: only what lies in the basket is left of it
      .sort((a, b) => a.title.localeCompare(b.title, "nl") || (a.id < b.id ? -1 : 1)); // a fixed order: the row you are tapping never jumps
    const nOf = (rec) => want[rec.id] ?? (rec.list?.servings || rec.servings);
    const word = (rec, n) => rec.kind === "drinken" ? (n === 1 ? "glas" : "glazen") : n === 1 ? "persoon" : "personen";
    $("#progress").innerHTML = (recs.length ? `<div class="group list-fors">${recs.map((rec) => `<div class="set-row is-plain" data-rec="${esc(rec.id)}"><a class="set-text list-for" href="#recept" data-go="#/recept/${esc(rec.id)}">${esc(rec.title)}</a>${stepperHtml(`${nOf(rec)} ${word(rec, nOf(rec))}`, { less: `Minder voor ${rec.title}`, more: `Meer voor ${rec.title}` })}<button class="round-btn round-plain item-edit hit" data-off aria-label="Haal ${esc(rec.title)} van de lijst" title="Haal van de lijst">${icon("x")}</button></div>`).join("")}</div>` : "") +
      (total ? `<p class="lead">${done.length ? `${done.length} van ${total} in het mandje` : plural(total, "ding", "dingen") + " te halen"}</p>
      <div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done.length}"><i style="transform:scaleX(${done.length / total})"></i></div>` : "");
    for (const rec of recs) {
      const el = $(`[data-rec="${CSS.escape(rec.id)}"]`);
      const step = (d) => {
        const n = nOf(rec), v = Math.max(1, Math.min(100, n + d)); if (v === n) return;
        want[rec.id] = v; haptic(); replaceRecipe({ ...rec, list: { ...(rec.list || { skip: [] }), servings: v } }); draw(); // a copy: when saving fails the real one is still right
        clearTimeout(syncT[rec.id]);
        syncT[rec.id] = setTimeout(async () => {
          try { settle(rec.id); await saveServings(rec.id, v); if (want[rec.id] === v) delete want[rec.id]; draw(); }
          catch (ex) { delete want[rec.id]; // back to the number the amounts below really belong to
            toast(ex.message); await loadShopping();
            try { replaceRecipe(await api(`/api/recipes/${rec.id}`)); } catch { /* gone meanwhile */ }
            draw();
          }
        }, 400);
      };
      bindStepper(el, step);
      $("[data-off]", el).onclick = () => offList(rec, () => { clearTimeout(syncT[rec.id]); delete want[rec.id]; });
    }
    $("#items").innerHTML =
      (!total ? `<div class="empty-state"><span class="empty-icon">${icon("cart")}</span><h2 class="empty-title">Lijst is leeg</h2><p class="empty-line">Kies een recept of typ wat je nodig hebt.</p><button class="btn btn-primary empty-action" data-book>Kies een recept</button>${lastList() ? `<button class="link" data-was>Zet vorige lijst terug</button>` : ""}</div>` : "") +
      (total && !open.length ? `<div class="empty-state is-compact"><span class="empty-icon">${icon("check")}</span><h2 class="empty-title">Alles binnen</h2><button class="btn btn-primary empty-action" data-finish>Boodschappen gedaan</button></div>` : "") +
      order.filter((a) => byAisle[a]).map((a) => `<section><h2 class="group-label">${esc(a)}</h2><div class="group">${byAisle[a].map(row).join("")}</div></section>`).join("") +
      (done.length ? `<section><div class="label-row"><h2 class="group-label">In het mandje</h2><button class="link" data-finish>Boodschappen gedaan</button></div><div class="group">${done.map(row).join("")}</div></section>` : "") +
      (total && lastList(true) ? `<p class="hint"><button class="link" data-was>Zet gewiste lijst terug</button></p>` : ""); // someone added something since: the way back stays in sight
    refreshBadge();
    showAct("more", total > 0);
    $("[data-book]")?.addEventListener("click", () => go("#/recepten"));
    $("[data-was]")?.addEventListener("click", () => putBack(lastList()));
    $$("[data-finish]").forEach((b) => b.addEventListener("click", finish));
    $$(".swipe").forEach(wire);
  };

  const putBack = async (items) => { try { state.shopping = await api("/api/shopping", { json: { restore: items } }); state.recipes = await api("/api/recipes"); keepLast(null); draw(); } catch (ex) { toast(ex.message); } };

  const offList = async (rec, stop) => {
    stop();
    try { const res = await api(`/api/recipes/${rec.id}/to-shopping`, { method: "DELETE" }); state.shopping = res.list; if (res.recipe) replaceRecipe(res.recipe); draw(); toast(`${rec.title} is eraf${res.list.some((s) => s.recipe === rec.id) ? ", het mandje blijft" : ""}`, { action: "Zet terug", run: () => putBack(res.was) }); }
    catch (ex) { toast(ex.message); await loadShopping(); draw(); }
  };

  // Shopping done: what is in the basket goes, what you did not get stays for next time. Nothing ticked: you never tick, so all of it goes.
  const finish = async () => {
    const was = [...state.shopping]; keepLast(was);
    try { state.shopping = await api(`/api/shopping${was.some((s) => s.checked) ? "" : "?all=1"}`, { method: "DELETE" }); draw(); } catch (ex) { return toast(ex.message); }
    const left = groupItems(state.shopping).length;
    toast(left ? `Klaar ✓ Nog ${left} te halen` : "Boodschappen gedaan ✓", { action: "Zet terug", run: () => putBack(was) });
  };

  const remove = async (g) => {
    const ids = new Set(g.items.map((s) => s.id));
    state.shopping = state.shopping.filter((s) => !ids.has(s.id)); draw();
    try { for (const s of g.items) await api(`/api/shopping/${s.id}`, { method: "DELETE" }); }
    catch (ex) { toast(ex.message); await loadShopping(); return draw(); }
    toast(`${g.name} weggehaald`, { action: "Zet terug", run: async () => {
      try { state.shopping = await api("/api/shopping", { json: { restore: g.items } }); state.recipes = await api("/api/recipes"); draw(); } catch (ex) { toast(ex.message); }
    } });
  };

  function wire(el) {
    const item = groups.get(el.dataset.id), face = $(".item", el), check = $(".done-tick", el);
    check.onclick = async () => {
      const to = !item.checked; item.checked = to; haptic();
      check.setAttribute("aria-checked", to); face.classList.toggle("is-got", to);
      try { for (const s of item.items) { await api(`/api/shopping/${s.id}`, { method: "PATCH", json: { checked: to } }); s.checked = to; } }
      catch (ex) { toast(ex.message); await loadShopping(); }
      setTimeout(draw, 320); // let the tick land before the row moves
    };
    face.onclick = (e) => { if (!moved && !e.target.closest(".done-tick, [data-edit]")) check.click(); }; // the whole row ticks: that is what you do in the shop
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
      if (v < 200 && landing < -el.offsetWidth * 0.4) { haptic(12); pos.to(-el.offsetWidth - 40, { velocity: v, response: 0.26 }).then(() => { el.classList.remove("swiping"); remove(item); }); }
      else pos.to(0, { velocity: v, damping: 0.85 }).then(() => letGo(el));
    };
    el.addEventListener("pointerup", release); el.addEventListener("pointercancel", release);
  }

  const f = $(".add-row");
  const input = $("input", f); input.value = lastAdd(); input.addEventListener("input", () => keepAdd(input.value));
  f.onsubmit = async (e) => {
    e.preventDefault(); const v = input.value.trim(); if (!v) return;
    const { name, amount } = splitItem(v);
    input.value = ""; keepAdd("");
    const row = () => [...groups.values()].find((g) => !g.checked && itemKey(g.name) === itemKey(name)), was = row()?.amount;
    try { state.shopping = await api("/api/shopping", { json: { items: [{ name, amount, aisle: guessAisle(name) }] } }); draw(); if (was !== undefined && row()?.amount === was) toast(`${name} staat er al op`); }
    catch (ex) { // it goes on the list by itself once the line is back, unless you changed it
      toast(ex.message); input.value = v; keepAdd(v);
      addEventListener("online", () => { if (input.isConnected && input.value.trim() === v) f.requestSubmit(); }, { once: true });
      return;
    }
    input.focus();
  };
  const listText = () => {
    const open = groupItems(state.shopping).filter((s) => !s.checked);
    return "Boodschappen\n\n" + order.map((a) => [a, open.filter((s) => s.aisle === a)]).filter(([, l]) => l.length)
      .map(([a, l]) => `${a}\n${l.map((s) => `- ${s.name}${s.amount ? ` (${toBuy(s.amount)})` : ""}`).join("\n")}`).join("\n\n");
  };
  onAct("more", (b) => openMenu(b, [
    { label: "Boodschappen gedaan", icon: "check", run: finish },
    { label: "Deel via WhatsApp", icon: "share", run: () => { window.open(`https://wa.me/?text=${encodeURIComponent(listText())}`, "_blank", "noopener"); } },
    { label: "Kopieer lijst", icon: "copy", run: () => {
      navigator.clipboard.writeText(listText()).then(() => toast("Lijst gekopieerd ✓"), () => toast("Kopiëren lukt hier niet."));
    } },
    lastList() && { label: "Zet vorige lijst terug", icon: "again", run: () => putBack(lastList()) },
    { label: "Wis hele lijst", icon: "trash", danger: true, run: () => confirmDanger({ title: "Hele lijst wissen?", text: "Alles gaat van de lijst af, ook wat nog niet in het mandje ligt.", action: "Wis hele lijst",
      onConfirm: async () => { keepLast([...state.shopping], true); try { state.shopping = await api("/api/shopping?all=1", { method: "DELETE" }); draw(); } catch (ex) { toast(ex.message); } } }) },
  ]));
  draw();
  return draw;
}

function editItem(item, redraw, onRemove) {
  const body = document.createElement("form");
  const yours = item.items.filter((s) => !s.source), many = item.items.length > 1 && yours.length < item.items.length; // what you typed yourself can always be changed, as one amount
  const own = yours[0] || (!many && item.items[0]), total = yours.length ? yours.map((s) => s.amount).reduce(mergeAmounts) : own?.amount;
  // Added up from several dishes: the amount follows the dishes, so it is shown, not typed.
  body.innerHTML = `<label class="labelled"><span>Wat</span><input class="field" name="name" value="${esc(item.name)}" autocomplete="off"></label>
    ${many ? `<div class="labelled"><span>Hoeveel</span><div class="group">${item.items.filter((s) => s.source || s === own).map((s) => `<div class="set-row is-plain"><span class="set-text set-title">${esc(s.source || "Zelf toegevoegd")}</span>${s === own ? `<input class="field own-amount" name="amount" value="${esc(total)}" aria-label="Hoeveel, zelf toegevoegd" autocomplete="off">` : `<span class="set-value">${esc(s.amount)}</span>`}</div>`).join("")}</div></div>`
      : `<label class="labelled"><span>Hoeveel</span><input class="field" name="amount" value="${esc(item.amount)}" placeholder="Bijv. 2 stuks, 500 g" autocomplete="off"></label>`}
    <label class="labelled"><span>Gangpad</span><select class="field" name="aisle">${state.me.aisles.map((a) => `<option ${a === item.aisle ? "selected" : ""}>${esc(a)}</option>`).join("")}</select></label>`;
  body.insertAdjacentHTML("beforeend", `<button class="btn btn-primary wide">Bewaar</button><button type="button" class="btn btn-danger wide" data-remove>${icon("trash")}Haal van de lijst</button>`);
  const save = async (close) => {
    const name = body.name.value.trim(); if (!name) return;
    try {
      const patch = { ...(name !== item.name && { name }), aisle: body.aisle.value }, amount = body.amount?.value.trim(), changed = own && amount !== total;
      for (const s of item.items) {
        if (changed && s !== own && !s.source) { await api(`/api/shopping/${s.id}?into=${own.id}`, { method: "DELETE" }); state.shopping = state.shopping.filter((x) => x.id !== s.id); continue; } // now one amount, so one row
        const mine = changed && s === own ? { ...patch, amount } : patch; await api(`/api/shopping/${s.id}`, { method: "PATCH", json: mine }); Object.assign(s, mine);
      }
      close(); redraw();
    } catch (ex) { toast(ex.message); }
  };
  body.onsubmit = (e) => { e.preventDefault(); save(s.close); };
  const s = openSheet({ title: "Wijzig", body });
  $("[data-remove]", body).onclick = () => { s.close(); onRemove(item); };
}

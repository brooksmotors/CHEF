// The chef: say what you feel like, get the steps and a shopping list.
// The answer appears while it is being written.
import { $, $$, state, api, esc, icon, md, toast, attachMic, shrinkPhoto, pickFile, clientId, replaceRecipe, plural } from "../core.js";
import { shell, go, refreshBadge } from "../shell.js";
import { reducedMotion } from "../motion.js";

const scrollToEnd = (smooth = true) => requestAnimationFrame(() =>
  window.scrollTo({ top: document.documentElement.scrollHeight, behavior: smooth && !reducedMotion() ? "smooth" : "auto" }));

function suggestions() {
  const own = state.recipes.slice(0, 40);
  const pick = own.length ? own[Math.floor(Math.random() * own.length)] : null;
  return [
    "Ik wil vanavond pasta maken voor 2",
    pick ? `Onze ${pick.title} maken voor 4` : "Pisco sour voor 4 personen",
    "Wat kan ik maken met avocado en ei?",
    "Iets Thais dat binnen 30 minuten klaar is",
  ];
}

export async function renderChef() {
  if (!state.chat) state.chat = await api("/api/chat").catch(() => []);
  const ai = state.me.ai;
  let photo = null, busy = false;
  shell("chef", `<header class="topbar"><span class="round-space"></span><span class="small-title">Chef</span>
      ${state.chat.length ? `<button class="link" data-reset>Nieuw gesprek</button>` : `<span class="round-space"></span>`}</header>
    <h1 class="large-title">Chef</h1>
    <div class="chat" id="chat" aria-live="polite"></div>
    <div class="composer">
      <div class="composer-extra" id="extra"></div>
      <form>
        <button type="button" class="round" data-photo aria-label="Foto meesturen" ${ai ? "" : "hidden"}>${icon("camera")}</button>
        <label class="sr" for="msg">Bericht aan de chef</label>
        <div class="input-wrap"><textarea id="msg" rows="1" enterkeyhint="send" placeholder="${ai ? "Wat wil je maken?" : "De AI-chef staat nog uit"}" ${ai ? "" : "disabled"}></textarea>
          <button type="button" class="round plain mic" aria-label="Inspreken" aria-pressed="false">${icon("mic")}</button></div>
        <button class="round send" aria-label="Stuur" disabled>${icon("up")}</button></form></div>`);
  const chat = $("#chat"), form = $(".composer form"), ta = $("#msg"), send = $(".send"), extra = $("#extra");

  const drawExtra = () => {
    const ctx = state.chefContext;
    extra.innerHTML = (ctx ? `<span class="chip ctx">${icon("book")}${esc(ctx.title)}<button aria-label="Niet over dit recept" data-noctx>${icon("x")}</button></span>` : "") +
      (photo ? `<span class="chip ctx"><img alt="">Foto<button aria-label="Haal foto weg" data-nophoto>${icon("x")}</button></span>` : "");
    if (photo) $("img", extra).src = URL.createObjectURL(photo);
    $("[data-noctx]", extra)?.addEventListener("click", () => { state.chefContext = null; drawExtra(); });
    $("[data-nophoto]", extra)?.addEventListener("click", () => { photo = null; drawExtra(); sizeTa(); });
  };
  const drawAll = () => {
    chat.innerHTML = state.chat.length ? "" : `<div class="empty compact">${icon("chef")}<h2>Wat gaan we maken?</h2><p>Zeg wat je zin in hebt, of stuur een foto van je koelkast. Je krijgt de bereiding en een boodschappenlijst.</p></div>
      <div class="suggest">${suggestions().map((t) => `<button>${esc(t)}</button>`).join("")}</div>`;
    state.chat.forEach((m) => chat.append(bubble(m)));
    $$(".suggest button", chat).forEach((b) => (b.onclick = () => { ta.value = b.textContent; submit(); }));
  };
  const sizeTa = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 140) + "px"; send.disabled = busy || (!ta.value.trim() && !photo); };
  ta.addEventListener("input", sizeTa);
  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); submit(); } });
  attachMic($(".mic"), ta);
  if (!ai) $(".mic").hidden = true;
  $("[data-photo]").onclick = async () => { const f = await pickFile(); if (f) { photo = f; drawExtra(); sizeTa(); } };

  const submit = async () => {
    const message = ta.value.trim();
    if (busy || (!message && !photo)) return;
    busy = true; ta.value = ""; sizeTa();
    if (!state.chat.length) chat.innerHTML = "";
    const sentPhoto = photo, ctx = state.chefContext; photo = null; drawExtra();
    const mine = { role: "user", content: message || "Kijk eens naar deze foto.", data: sentPhoto ? { photo: true } : null };
    state.chat.push(mine); chat.append(bubble(mine));
    const wait = document.createElement("div"); wait.className = "bubble assistant fade-in";
    wait.innerHTML = `<span class="typing" role="status" aria-label="Chef denkt na"><i></i><i></i><i></i></span>`;
    chat.append(wait); scrollToEnd();
    const fail = (msg) => { state.chat.pop(); wait.remove(); chat.lastElementChild?.remove(); toast(msg); ta.value = message; photo = sentPhoto; drawExtra(); if (!state.chat.length) drawAll(); };
    try {
      const fd = new FormData(); fd.append("message", message);
      if (ctx) fd.append("recipe_id", ctx.id);
      if (sentPhoto) fd.append("photo", await shrinkPhoto(sentPhoto, 1600));
      const res = await fetch("/api/chat", { method: "POST", body: fd, credentials: "same-origin", headers: { "X-Client-Id": clientId } });
      if (!res.ok || !res.body) { const d = await res.json().catch(() => ({})); throw new Error(d.error || "De chef is even weg. Probeer het zo nog eens."); }
      // Lines of JSON: text so far while writing, then the finished answer.
      const reader = res.body.getReader(), dec = new TextDecoder();
      let buf = "", answer = null, error = null;
      const pinned = () => innerHeight + scrollY >= document.documentElement.scrollHeight - 80;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop();
        for (const line of lines.filter(Boolean)) {
          const ev = JSON.parse(line);
          if (ev.t === "text" && ev.text) { const stick = pinned(); wait.innerHTML = md(ev.text); if (stick) scrollToEnd(false); }
          else if (ev.t === "done") answer = ev.message;
          else if (ev.t === "error") error = ev.error;
        }
      }
      if (!answer) throw new Error(error || "De chef is even weg. Probeer het zo nog eens.");
      state.chat.push(answer); wait.replaceWith(bubble(answer, false));
      if (!$("[data-reset]")) $(".topbar .round-space:last-child")?.replaceWith(Object.assign(document.createElement("button"), { className: "link", textContent: "Nieuw gesprek", onclick: reset }));
    } catch (ex) { fail(ex.message === "Failed to fetch" ? "Geen verbinding. Probeer het zo nog eens." : ex.message); }
    busy = false; sizeTa(); scrollToEnd();
  };
  const reset = async () => { try { await api("/api/chat", { method: "DELETE" }); } catch (ex) { return toast(ex.message); } state.chat = []; state.chefContext = null; renderChef(); };
  form.onsubmit = (e) => { e.preventDefault(); submit(); };
  $("[data-reset]")?.addEventListener("click", reset);
  drawAll(); drawExtra();
  if (state.chefDraft) { ta.value = state.chefDraft; state.chefDraft = ""; }
  sizeTa(); scrollToEnd(false);
  if (state.chefContext && matchMedia("(pointer: fine)").matches) ta.focus();
}

function bubble(m, animate = true) {
  const el = document.createElement("div");
  el.className = `bubble ${m.role}${animate ? " fade-in" : ""}`;
  if (m.role === "user") { el.textContent = m.content; if (m.data?.photo) el.insertAdjacentHTML("afterbegin", `<span class="with-photo">${icon("photo")}Foto</span>`); return el; }
  el.innerHTML = md(m.content);
  const d = m.data || {};
  if (d.shopping?.length || d.recipe) {
    const card = document.createElement("div"); card.className = "chef-card";
    if (d.recipe) card.innerHTML = `<div class="chef-card-head"><strong>${esc(d.recipe.title)}</strong><span>${[d.recipe.minutes ? `${d.recipe.minutes} min` : "", `${d.recipe.servings} ${d.recipe.kind === "drinken" ? "gl." : "pers."}`, plural(d.recipe.ingredients.length, "ingrediënt", "ingrediënten")].filter(Boolean).join(" · ")}</span></div>`;
    const acts = document.createElement("div"); acts.className = "acts";
    if (d.shopping?.length) {
      const b = document.createElement("button"); b.className = "btn small primary"; b.innerHTML = `${icon("cart")}Boodschappen (${d.shopping.length})`;
      b.onclick = async () => {
        b.disabled = true;
        try { state.shopping = await api("/api/shopping", { json: { items: d.shopping, source: d.recipe?.title || "Chef" } }); refreshBadge(); toast("Op de boodschappenlijst ✓", { action: "Bekijk", run: () => go("#/boodschappen") }); b.innerHTML = `${icon("check")}Op de lijst`; }
        catch (ex) { toast(ex.message); b.disabled = false; }
      };
      acts.append(b);
    }
    if (d.recipe) {
      const b = document.createElement("button"); b.className = "btn small"; b.innerHTML = `${icon("book")}Bewaar recept`;
      b.onclick = async () => {
        b.disabled = true;
        try { const r = replaceRecipe(await api("/api/recipes", { json: d.recipe })); toast("In jullie receptenboek ✓"); b.innerHTML = `${icon("check")}Bekijk recept`; b.disabled = false; b.onclick = () => go(`#/recept/${r.id}`); }
        catch (ex) { toast(ex.message); b.disabled = false; }
      };
      acts.append(b);
    }
    card.append(acts); el.append(card);
  }
  return el;
}

// The chef: say what you feel like, get the steps and a shopping list.
// The answer appears while it is being written.
import { $, $$, state, api, esc, icon, md, toast, attachMic, shrinkPhoto, pickFile, replaceRecipe, plural, cheffing } from "../core.js";
import { chefTurn, dictation } from "../backend.js";
import { shell, go, currentHash, refreshBadge, onAct, showAct, cookPlace } from "../shell.js";
import { logoImg } from "../logo.js";
import { shopSheet, listBack } from "./recipe.js";

const scrollToEnd = (smooth = true) => requestAnimationFrame(() =>
  window.scrollTo({ top: document.documentElement.scrollHeight, behavior: smooth ? "smooth" : "auto" }));

function suggestions() {
  const own = state.recipes.filter((r) => r.ingredients.length && r.steps.length).slice(0, 40);
  const pick = own.length ? own[Math.floor(Math.random() * own.length)] : null;
  return [
    "Ik wil vanavond pasta maken voor 2",
    pick ? `Onze ${pick.title} maken voor 4` : "Pisco sour voor 4 personen",
    "Wat kan ik maken met wat ik in huis heb?",
    "Iets Thais dat binnen 30 minuten klaar is",
  ];
}

// ---------- reading aloud (the system's Dutch voice, when there is one) ----------
const synth = () => window.speechSynthesis || null;
const dutchVoice = () => { try { return synth()?.getVoices().find((v) => v.lang?.toLowerCase().startsWith("nl")) || null; } catch { return null; } };
try { synth()?.getVoices(); } catch { /* voices load in the background */ }
const plainText = (t) => t.replace(/\*\*/g, "").replace(/^#{1,4}\s+/gm, "").replace(/^[-•*]\s+/gm, "").trim();
let readAloud = true;
try { readAloud = localStorage.getItem("rb_read_aloud") !== "0"; } catch { /* default on */ }

// A question you were typing is still there after another page, or after closing the app.
const ASK = "rb_ask";
const keepAsk = (t) => { try { if (t.trim()) localStorage.setItem(ASK, t); else localStorage.removeItem(ASK); } catch { /* private mode */ } };
const lastAsk = () => { try { return localStorage.getItem(ASK) || ""; } catch { return ""; } };

let talkSession = null; // the hands-free conversation, if one is running
export const stopTalking = () => talkSession?.stop();

export async function renderChef() {
  talkSession?.stop();
  if (!state.chat) state.chat = await api("/api/chat").catch(() => []);
  const ai = state.me.ai;
  let photo = null, busy = false;
  shell("chef", `<div class="chat" id="chat" aria-live="polite"></div>
    <div class="composer">
      <div class="composer-extra" id="extra"></div>
      <form class="chat-bar">
        <button type="button" class="chat-bar-btn" data-photo aria-label="Foto meesturen" title="Foto meesturen" ${ai ? "" : "hidden"}>${icon("camera")}</button>
        <label class="sr" for="msg">Bericht aan de chef</label>
        <textarea class="chat-bar-field" id="msg" rows="1" enterkeyhint="send" placeholder="${ai ? "Wat wil je maken?" : "De chef werkt alleen in Claude"}" ${ai ? "" : "disabled"}></textarea>
        <button type="button" class="chat-bar-btn" data-mic aria-label="Inspreken" title="Inspreken" aria-pressed="false">${icon("mic")}</button>
        <button class="send-capsule" data-round aria-label="Stuur" title="Stuur" disabled>${icon("up")}</button></form></div>`, { title: "Chef", actions: [{ id: "reset", label: "Nieuw gesprek", text: true }] });
  showAct("reset", state.chat.length > 0);
  const chat = $("#chat"), form = $(".composer form"), ta = $("#msg"), send = $(".send-capsule"), extra = $("#extra");

  const drawExtra = () => {
    const ctx = state.chefContext;
    const tag = (inner, label, attr) => `<span class="chat-chip chip-of" data-quiet>${inner}<button class="chip-x hit" type="button" aria-label="${label}" ${attr}>${icon("x")}</button></span>`;
    extra.innerHTML = (canTalk ? (talk
      ? `<button class="chat-chip talk-on" type="button" data-stoptalk aria-label="Stop gesprek"><i class="pulse"></i>Ik luister, tik om te stoppen</button>` +
        (dutchVoice() ? `<button class="chat-chip" data-quiet type="button" data-aloud aria-pressed="${readAloud}">${icon("speaker")}Voorlezen ${readAloud ? "aan" : "uit"}</button>` : "")
      : `<button class="chat-chip" type="button" data-talk>${icon("wave")}Praat met de chef</button>`) : "") + (ctx ? tag(`${icon("book")}<button class="chip-name plain-btn" type="button" data-goctx>${esc(ctx.title)}</button>`, "Niet over dit recept", "data-noctx") : "") +
      (photo ? tag(`<img class="chip-img" alt="">Foto`, "Haal foto weg", "data-nophoto") : "");
    if (photo) $("img", extra).src = URL.createObjectURL(photo);
    $("[data-talk]", extra)?.addEventListener("click", () => startTalk());
    $("[data-stoptalk]", extra)?.addEventListener("click", () => stopTalk());
    $("[data-aloud]", extra)?.addEventListener("click", () => { readAloud = !readAloud; try { localStorage.setItem("rb_read_aloud", readAloud ? "1" : "0"); } catch { /* fine */ } if (!readAloud) synth()?.cancel(); drawExtra(); });
    $("[data-mic]").hidden = !ai || !d || talk;
    $("[data-goctx]", extra)?.addEventListener("click", () => { const h = `#/recept/${ctx.id}`; go(h, cookPlace(h) || null); });
    $("[data-noctx]", extra)?.addEventListener("click", () => { state.chefContext = null; drawExtra(); });
    $("[data-nophoto]", extra)?.addEventListener("click", () => { photo = null; drawExtra(); sizeTa(); });
  };
  const drawAll = () => {
    chat.innerHTML = state.chat.length ? "" : `<div class="empty-state is-compact">${logoImg()}<h2 class="empty-title">Wat gaan we maken?</h2></div>
      <div class="group suggest">${suggestions().map((t) => `<button class="set-row is-plain plain-btn" data-say><span class="set-text item-name">${esc(t)}</span>${icon("next")}</button>`).join("")}</div>`;
    state.chat.forEach((m) => chat.append(bubble(m)));
    $$("[data-say]", chat).forEach((b) => (b.onclick = () => { ta.value = b.textContent.trim(); submit(); }));
  };
  const sizeTa = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 140) + "px"; send.disabled = busy || (!ta.value.trim() && !photo); };
  ta.addEventListener("input", () => { sizeTa(); keepAsk(ta.value); });
  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); submit(); } });
  attachMic($("[data-mic]"), ta);

  // Hands-free: the microphone stays on. A pause sends what you said, the chef
  // answers (aloud if you like), and you can simply talk again.
  const d = dictation(), canTalk = !!d && ai;
  let talk = false, heard = "", quiet = null, muteUntil = 0, unsubs = [];
  const speaking = () => !!synth()?.speaking || Date.now() < muteUntil; // never listen to our own voice
  const flush = () => {
    clearTimeout(quiet);
    if (!talk || busy) return;
    const t = heard.trim(); if (!t) return;
    heard = ""; ta.value = t; submit();
  };
  const say = (text) => {
    const ss = synth(), voice = dutchVoice();
    if (!talk || !readAloud || !ss || !voice) return;
    try {
      ss.cancel();
      const parts = plainText(text).split(/(?<=[.!?:])\s+|\n+/).map((p) => p.trim()).filter(Boolean).slice(0, 60);
      parts.forEach((part, i) => {
        const u = new SpeechSynthesisUtterance(part); u.lang = voice.lang; u.voice = voice;
        if (i === parts.length - 1) u.onend = u.onerror = () => { muteUntil = Date.now() + 700; };
        ss.speak(u);
      });
    } catch { /* silent is fine */ }
  };
  function startTalk() {
    if (talk || !d) return;
    talk = true; heard = "";
    unsubs = [
      d.onPartial(({ text }) => { if (!talk || speaking()) return; clearTimeout(quiet); if (!busy) { ta.value = `${heard} ${text}`.trim(); sizeTa(); } }),
      d.onFinal(({ text }) => {
        if (!talk || speaking()) return;
        heard += text; if (!busy) { ta.value = heard.trim(); sizeTa(); }
        clearTimeout(quiet); quiet = setTimeout(flush, 1500);
      }),
      d.onState(({ state: st }) => { if (st === "idle" && talk) stopTalk(false); }),
    ];
    d.start({ language: "nl" }).catch((e) => {
      if (e?.code === "not_granted") toast("Inspreken staat uit voor deze app."); else if (e?.code !== "stopped" && e?.code !== "dismissed") toast("De microfoon start niet. Probeer het nog eens.");
      stopTalk(false);
    });
    drawExtra(); sizeTa();
  }
  function stopTalk(tell = true) {
    if (!talk) return;
    talk = false; clearTimeout(quiet); unsubs.forEach((u) => u()); unsubs = [];
    try { synth()?.cancel(); } catch { /* fine */ }
    if (tell) d.stop().catch(() => {});
    if (document.contains(extra)) { drawExtra(); sizeTa(); }
  }
  talkSession = { stop: () => stopTalk() };
  $("[data-photo]").onclick = async () => { const f = await pickFile(); if (f) { photo = f; drawExtra(); sizeTa(); } };

  const submit = async () => {
    const message = ta.value.trim();
    if (busy || (!message && !photo)) return;
    busy = true; ta.value = ""; keepAsk(""); sizeTa();
    if (!state.chat.length) chat.innerHTML = "";
    const sentPhoto = photo, ctx = state.chefContext; photo = null; drawExtra();
    const mine = { role: "user", content: message || "Kijk eens naar deze foto.", data: sentPhoto ? { photo: true } : null };
    state.chat.push(mine); chat.append(bubble(mine));
    const wait = document.createElement("div"); wait.className = "bubble them bubble-lg fade-in";
    wait.innerHTML = `<span class="busy-line">${cheffing()}</span>`;
    chat.append(wait); scrollToEnd();
    const fail = (msg) => { state.chat.pop(); wait.remove(); chat.lastElementChild?.remove(); toast(msg); ta.value = message; keepAsk(message); photo = sentPhoto; drawExtra(); if (!state.chat.length) drawAll(); };
    try {
      const pinned = () => innerHeight + scrollY >= document.documentElement.scrollHeight - 80;
      const answer = await chefTurn({
        message, recipeId: ctx?.id ?? null, photo: sentPhoto ? await shrinkPhoto(sentPhoto, 1600) : null,
        onText: (text) => { const stick = pinned(); wait.innerHTML = md(text); if (stick) scrollToEnd(false); },
      });
      state.chat.push(answer); wait.replaceWith(bubble(answer, false));
      say(answer.content);
      showAct("reset", true);
    } catch (ex) { fail(ex.message); }
    busy = false; sizeTa(); scrollToEnd();
    if (talk && heard.trim()) { ta.value = heard.trim(); sizeTa(); quiet = setTimeout(flush, 1500); } // said while the chef was writing
  };
  const reset = async () => {
    const was = state.chat;
    try { await api("/api/chat", { method: "DELETE" }); } catch (ex) { return toast(ex.message); }
    state.chat = []; state.chefContext = null; renderChef();
    toast("Nieuw gesprek", { action: "Zet terug", run: async () => { try { await api("/api/chat", { method: "PUT", json: { messages: was } }); state.chat = was; if (currentHash() === "#/chef") renderChef(); } catch (ex) { toast(ex.message); } } });
  };
  form.onsubmit = (e) => { e.preventDefault(); submit(); };
  onAct("reset", reset);
  drawAll(); drawExtra();
  ta.value = state.chefDraft || lastAsk(); state.chefDraft = "";
  sizeTa(); scrollToEnd(false);
  if (state.chefContext && matchMedia("(pointer: fine)").matches) ta.focus();
}

function bubble(m, animate = true) {
  const el = document.createElement("div");
  el.className = `bubble bubble-lg ${m.role === "user" ? "me" : "them"}${animate ? " fade-in" : ""}`;
  if (m.role === "user") { el.textContent = m.content; if (m.data?.photo) el.insertAdjacentHTML("afterbegin", `<span class="with-photo">${icon("photo")}Foto</span>`); return el; }
  el.innerHTML = md(m.content);
  const d = m.data || {};
  if (d.shopping?.length || d.recipe) {
    const card = document.createElement("div"); card.className = "answer-card";
    if (d.recipe) card.innerHTML = `<div class="answer-head"><strong>${esc(d.recipe.title)}</strong><span>${[d.recipe.minutes ? `${d.recipe.minutes} min` : "", `${d.recipe.servings} ${d.recipe.kind === "drinken" ? "glazen" : "personen"}`, plural(d.recipe.ingredients.length, "ingrediënt", "ingrediënten")].filter(Boolean).join(" · ")}</span></div>`;
    const acts = document.createElement("div"); acts.className = "answer-acts";
    // A recipe (also from a photo): save it, then the same sheet as on the recipe itself.
    const names = (r) => r.ingredients.map((i) => i.name.toLowerCase()).join("|");
    let saved = state.recipes.find((r) => r.id === d.saved) || (d.recipe && state.recipes.find((r) => r.title.toLowerCase() === d.recipe.title.toLowerCase() && names(r) === names(d.recipe))) || null; // also after a reload: never a second copy
    let kept = null;
    const save = async () => {
      if (saved) return saved;
      saved = replaceRecipe(await api("/api/recipes", { json: d.recipe })); d.saved = saved.id;
      api("/api/chat/saved", { json: { recipe: d.recipe, id: saved.id } }).catch(() => {});
      return saved;
    };
    if (d.recipe?.ingredients?.length) {
      const b = document.createElement("button"); b.className = "btn btn-primary btn-sm"; b.innerHTML = `${icon("cart")}Op de boodschappenlijst`;
      // Annuleer keeps nothing: the recipe only goes into the book together with the list.
      b.onclick = () => (saved ? shopSheet(saved) : shopSheet(d.recipe, () => kept?.(), save));
      acts.append(b);
    } else if (d.shopping?.length) {
      const b = document.createElement("button"); b.className = "btn btn-primary btn-sm"; b.innerHTML = `${icon("cart")}Boodschappen (${d.shopping.length})`;
      b.onclick = async () => {
        b.disabled = true;
        const was = state.shopping.some((x) => !x.checked) ? [...state.shopping] : null;
        try { state.shopping = await api("/api/shopping", { json: { items: d.shopping, source: d.recipe?.title || "Chef", replace: true } }); refreshBadge(); if (was) toast("Lijst vervangen", { action: "Zet terug", run: () => listBack(was) }); else toast("Op de boodschappenlijst ✓", { action: "Bekijk", run: () => go("#/boodschappen") }); b.innerHTML = `${icon("check")}Op de lijst`; }
        catch (ex) { toast(ex.message); b.disabled = false; }
      };
      acts.append(b);
    }
    if (d.recipe) {
      const b = document.createElement("button"); b.className = "btn btn-accent btn-sm"; kept = () => { b.innerHTML = `${icon("check")}Bekijk recept`; b.disabled = false; b.onclick = () => go(`#/recept/${saved.id}`); };
      b.innerHTML = `${icon("book")}Bewaar recept`;
      b.onclick = async () => {
        b.disabled = true;
        try { await save(); kept(); }
        catch (ex) { toast(ex.message); b.disabled = false; }
      };
      if (saved) kept();
      acts.append(b);
    }
    card.append(acts); el.append(card);
  }
  return el;
}

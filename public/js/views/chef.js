// The chef: say what you feel like, get the steps and a shopping list.
// The answer appears while it is being written.
import { $, $$, state, api, esc, icon, md, toast, attachMic, shrinkPhoto, pickFile, replaceRecipe, plural } from "../core.js";
import { chefTurn, dictation } from "../backend.js";
import { shell, go, refreshBadge } from "../shell.js";
import { reducedMotion } from "../motion.js";
import { logoImg } from "../logo.js";
import { servingsSheet } from "./recipe.js";

const scrollToEnd = (smooth = true) => requestAnimationFrame(() =>
  window.scrollTo({ top: document.documentElement.scrollHeight, behavior: smooth && !reducedMotion() ? "smooth" : "auto" }));

function suggestions() {
  const own = state.recipes.slice(0, 40);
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

/** Reads a chef answer aloud in the system's Dutch voice. False when this device has none. */
export function speak(text, onEnd = () => {}) {
  const ss = synth(), voice = dutchVoice();
  if (!ss || !voice) return false;
  try {
    ss.cancel();
    const parts = plainText(text).split(/(?<=[.!?:])\s+|\n+/).map((p) => p.trim()).filter(Boolean).slice(0, 60);
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part); u.lang = voice.lang; u.voice = voice;
      if (i === parts.length - 1) u.onend = u.onerror = onEnd;
      ss.speak(u);
    });
    return true;
  } catch { return false; /* silent is fine */ }
}
export const stopSpeaking = () => { try { synth()?.cancel(); } catch { /* fine */ } };
export const wantsAloud = () => readAloud;

let talkSession = null; // the hands-free conversation, if one is running
export const stopTalking = () => talkSession?.stop();

export async function renderChef() {
  talkSession?.stop();
  if (!state.chat) state.chat = await api("/api/chat").catch(() => []);
  const ai = state.me.ai;
  let photo = null, busy = false;
  shell("chef", `<header class="topbar">${logoImg()}<span class="small-title">Chef</span>
      ${state.chat.length ? `<button class="link" data-reset>Nieuw gesprek</button>` : `<span class="round-space"></span>`}</header>
    <h1 class="large-title">Chef</h1>
    <div class="chat" id="chat" aria-live="polite"></div>
    <div class="composer">
      <div class="composer-extra" id="extra"></div>
      <form>
        <button type="button" class="round" data-photo aria-label="Foto meesturen" ${ai ? "" : "hidden"}>${icon("camera")}</button>
        <label class="sr" for="msg">Bericht aan de chef</label>
        <div class="input-wrap"><textarea id="msg" rows="1" enterkeyhint="send" placeholder="${ai ? "Wat wil je maken?" : "De chef werkt alleen in Claude"}" ${ai ? "" : "disabled"}></textarea>
          <button type="button" class="round plain mic" aria-label="Inspreken" aria-pressed="false">${icon("mic")}</button></div>
        <button class="round send" aria-label="Stuur" disabled>${icon("up")}</button></form></div>`);
  const chat = $("#chat"), form = $(".composer form"), ta = $("#msg"), send = $(".send"), extra = $("#extra");

  const drawExtra = () => {
    const ctx = state.chefContext;
    extra.innerHTML = (canTalk ? (talk
      ? `<span class="chip ctx talk on"><i class="pulse"></i>Ik luister. Praat maar.<button aria-label="Stop gesprek" data-stoptalk>${icon("x")}</button></span>` +
        (dutchVoice() ? `<button class="chip talk" data-aloud aria-pressed="${readAloud}">${icon("speaker")}Voorlezen ${readAloud ? "aan" : "uit"}</button>` : "")
      : `<button class="chip talk" data-talk>${icon("wave")}Praat met de chef</button>`) : "") + (ctx ? `<span class="chip ctx">${icon("book")}${esc(ctx.title)}<button aria-label="Niet over dit recept" data-noctx>${icon("x")}</button></span>` : "") +
      (photo ? `<span class="chip ctx"><img alt="">Foto<button aria-label="Haal foto weg" data-nophoto>${icon("x")}</button></span>` : "");
    if (photo) $("img", extra).src = URL.createObjectURL(photo);
    $("[data-talk]", extra)?.addEventListener("click", () => startTalk());
    $("[data-stoptalk]", extra)?.addEventListener("click", () => stopTalk());
    $("[data-aloud]", extra)?.addEventListener("click", () => { readAloud = !readAloud; try { localStorage.setItem("rb_read_aloud", readAloud ? "1" : "0"); } catch { /* fine */ } if (!readAloud) synth()?.cancel(); drawExtra(); });
    $(".mic").hidden = !ai || !d || talk;
    $("[data-noctx]", extra)?.addEventListener("click", () => { state.chefContext = null; drawExtra(); });
    $("[data-nophoto]", extra)?.addEventListener("click", () => { photo = null; drawExtra(); sizeTa(); });
  };
  const drawAll = () => {
    chat.innerHTML = state.chat.length ? "" : `<div class="empty compact">${logoImg()}<h2>Wat gaan we maken?</h2><p>Zeg wat je zin in hebt, of stuur een foto van je koelkast. Je krijgt de bereiding en een boodschappenlijst.</p></div>
      <div class="suggest">${suggestions().map((t) => `<button>${esc(t)}</button>`).join("")}</div>`;
    state.chat.forEach((m) => chat.append(bubble(m)));
    $$(".suggest button", chat).forEach((b) => (b.onclick = () => { ta.value = b.textContent; submit(); }));
  };
  const sizeTa = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 140) + "px"; send.disabled = busy || (!ta.value.trim() && !photo); };
  ta.addEventListener("input", sizeTa);
  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); submit(); } });
  attachMic($(".mic"), ta);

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
  const say = (text) => { if (talk && readAloud) speak(text, () => { muteUntil = Date.now() + 700; }); };
  function startTalk(started = false) {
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
    if (!started) d.start({ language: "nl" }).catch((e) => {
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
    busy = true; ta.value = ""; sizeTa();
    if (!state.chat.length) chat.innerHTML = "";
    const sentPhoto = photo, ctx = state.chefContext; photo = null; drawExtra();
    const mine = { role: "user", content: message || "Kijk eens naar deze foto.", data: sentPhoto ? { photo: true } : null };
    state.chat.push(mine); chat.append(bubble(mine));
    const wait = document.createElement("div"); wait.className = "bubble assistant fade-in";
    wait.innerHTML = `<span class="cheffing" role="status">Wordt gecheft<span class="typing"><i></i><i></i><i></i></span></span>`;
    chat.append(wait); scrollToEnd();
    const fail = (msg) => { state.chat.pop(); wait.remove(); chat.lastElementChild?.remove(); toast(msg); ta.value = message; photo = sentPhoto; drawExtra(); if (!state.chat.length) drawAll(); };
    try {
      const pinned = () => innerHeight + scrollY >= document.documentElement.scrollHeight - 80;
      const answer = await chefTurn({
        message, recipeId: ctx?.id ?? null, photo: sentPhoto ? await shrinkPhoto(sentPhoto, 1600) : null,
        onText: (text) => { const stick = pinned(); wait.innerHTML = md(text); if (stick) scrollToEnd(false); },
      });
      state.chat.push(answer); wait.replaceWith(bubble(answer, false));
      say(answer.content);
      if (!$("[data-reset]")) $(".topbar .round-space:last-child")?.replaceWith(Object.assign(document.createElement("button"), { className: "link", textContent: "Nieuw gesprek", onclick: reset }));
    } catch (ex) { fail(ex.message); }
    busy = false; sizeTa(); scrollToEnd();
    if (talk && heard.trim()) { ta.value = heard.trim(); sizeTa(); quiet = setTimeout(flush, 1500); } // said while the chef was writing
  };
  const reset = async () => { try { await api("/api/chat", { method: "DELETE" }); } catch (ex) { return toast(ex.message); } state.chat = []; state.chefContext = null; renderChef(); };
  form.onsubmit = (e) => { e.preventDefault(); submit(); };
  $("[data-reset]")?.addEventListener("click", reset);
  drawAll(); drawExtra();
  if (state.chefDraft) { ta.value = state.chefDraft; state.chefDraft = ""; }
  if (state.autoTalk) { state.autoTalk = false; if (canTalk) startTalk(true); }
  addEventListener("rb-talk-failed", () => stopTalk(false), { once: true });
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
    // A recipe (also from a photo): save it, ask for how many, and its ingredients replace the list.
    let saved = null;
    const save = async () => saved || (saved = replaceRecipe(await api("/api/recipes", { json: d.recipe })));
    if (d.recipe?.ingredients?.length) {
      const b = document.createElement("button"); b.className = "btn small primary"; b.innerHTML = `${icon("cart")}Op de boodschappenlijst`;
      b.onclick = async () => {
        b.disabled = true;
        try { servingsSheet(await save()); } catch (ex) { toast(ex.message); }
        b.disabled = false;
      };
      acts.append(b);
    } else if (d.shopping?.length) {
      const b = document.createElement("button"); b.className = "btn small primary"; b.innerHTML = `${icon("cart")}Boodschappen (${d.shopping.length})`;
      b.onclick = async () => {
        b.disabled = true;
        try { state.shopping = await api("/api/shopping", { json: { items: d.shopping, source: d.recipe?.title || "Chef", replace: true } }); refreshBadge(); toast("Op de boodschappenlijst ✓", { action: "Bekijk", run: () => go("#/boodschappen") }); b.innerHTML = `${icon("check")}Op de lijst`; }
        catch (ex) { toast(ex.message); b.disabled = false; }
      };
      acts.append(b);
    }
    if (d.recipe) {
      const b = document.createElement("button"); b.className = "btn small"; b.innerHTML = `${icon("book")}Bewaar recept`;
      b.onclick = async () => {
        b.disabled = true;
        try { const r = await save(); toast("In jullie receptenboek ✓"); b.innerHTML = `${icon("check")}Bekijk recept`; b.disabled = false; b.onclick = () => go(`#/recept/${r.id}`); }
        catch (ex) { toast(ex.message); b.disabled = false; }
      };
      acts.append(b);
    }
    card.append(acts); el.append(card);
  }
  return el;
}

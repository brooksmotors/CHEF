// Cook mode: one step at a time, large enough to read from across the kitchen.
// Swipe or tap to move, the screen stays on, timers are one tap away.
import { $, $$, state, api, esc, icon, md, toast, haptic, replaceRecipe } from "../core.js";
import { cookTurn, dictation } from "../backend.js";
import { speak, stopSpeaking, wantsAloud } from "./chef.js";
import { findTimers, fmtClock } from "../ingredients.js";
import { spring, project, rubberband, velocityTracker, reducedMotion } from "../motion.js";
import { startTimer, stopTimer, timerFor, onTimers } from "../timers.js";
import { qtyText } from "./recipe.js";

let active = null;
// What was said while cooking, per recipe, for as long as the app is open.
const talks = new Map();
export const closeCook = () => active?.close(true);

export function openCook(r, servings, onFinished, onChanged) {
  active?.close(true);
  const f = servings / (r.servings || 1);
  let steps = r.steps;
  const ai = !!state.me?.ai;
  const root = document.createElement("div");
  root.className = "cook"; root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", `Kookmodus: ${r.title}`);
  root.innerHTML = `
    <header class="cook-top">
      <button class="round" data-close aria-label="Sluit kookmodus">${icon("x")}</button>
      <div class="cook-title"><strong>${esc(r.title)}</strong><span id="cook-count" aria-live="polite"></span></div>
      <button class="round" data-ings aria-label="Ingrediënten" aria-expanded="false">${icon("list")}</button>
    </header>
    <div class="cook-progress" aria-hidden="true"></div>
    <div class="cook-view"><div class="cook-track"></div></div>
    <aside class="cook-ings" hidden><h3>Ingrediënten</h3><div class="group"></div></aside>
    <aside class="cook-chat" hidden aria-label="Gesprek met de chef">
      <div class="cook-chat-head"><strong>Chef</strong><span>Vragen en verbeteringen bij dit recept</span><button class="round plain" data-chatclose aria-label="Sluit gesprek">${icon("x")}</button></div>
      <div class="cook-chat-list" aria-live="polite"></div>
    </aside>
    <form class="cook-ask" ${ai ? "" : "hidden"}>
      <button type="button" class="round cook-chat-open" data-chatopen aria-label="Toon gesprek met de chef" hidden>${icon("chef")}</button>
      <label class="sr" for="cook-msg">Vraag of zeg iets tegen de chef</label>
      <div class="input-wrap"><textarea id="cook-msg" rows="1" enterkeyhint="send" placeholder="Vraag of verbeter iets"></textarea>
        <button type="button" class="round plain mic" aria-label="Inspreken" aria-pressed="false">${icon("mic")}</button></div>
      <button class="round send" aria-label="Stuur" disabled>${icon("up")}</button>
    </form>
    <footer class="cook-nav">
      <button class="btn" data-prev>${icon("back")}Vorige</button>
      <button class="btn primary" data-next>Volgende${icon("next")}</button>
    </footer>`;
  document.body.append(root);
  document.body.classList.add("cooking");

  const view = $(".cook-view", root), track = $(".cook-track", root);
  let last = steps.length; // index of the "done" page
  let index = 0;
  // The steps and ingredients are drawn from the recipe, and again when the chef's proposal changed it.
  const drawSteps = () => {
    steps = r.steps; last = steps.length; index = Math.min(index, last);
    $(".cook-progress", root).innerHTML = `${steps.map(() => "<i></i>").join("")}<i class="end"></i>`;
    track.innerHTML = `${steps.map((s, i) => `<section class="cook-step" aria-label="Stap ${i + 1}"><div class="num">Stap ${i + 1}</div><p>${esc(s)}</p><div class="cook-timers" data-step="${i}"></div></section>`).join("")}
      <section class="cook-step done" aria-label="Klaar"><div class="done-mark">${icon("check")}</div><p>Eet smakelijk</p><span class="sub">${esc(r.title)} is klaar.</span>
        <button class="btn primary" data-log>${icon("star")}Zet in kooklog</button></section>`;
    const ff = servings / (r.servings || 1);
    $(".cook-ings .group", root).innerHTML = r.ingredients.map((i) => `<div class="row"><span class="q">${esc(qtyText(i, ff))}</span><span class="n">${esc(i.name)}${i.note ? ` <span class="note">${esc(i.note)}</span>` : ""}</span></div>`).join("");
    $("[data-log]", root).onclick = () => { close(); onFinished?.(); };
  };
  const width = () => view.clientWidth;
  const pos = spring((x) => { track.style.transform = `translate3d(${x}px,0,0)`; }, { damping: 1, response: 0.4 });

  const paint = () => {
    $("#cook-count", root).textContent = index === last ? "Klaar" : `Stap ${index + 1} van ${steps.length}`;
    $$(".cook-progress i", root).forEach((el, i) => el.classList.toggle("on", i <= index));
    $("[data-prev]", root).disabled = index === 0;
    const next = $("[data-next]", root);
    next.hidden = index === last;
    next.innerHTML = index === last - 1 ? `Klaar${icon("check")}` : `Volgende${icon("next")}`;
    $$(".cook-step", root).forEach((el, i) => { el.inert = i !== index; });
  };
  const goTo = (i, velocity = 0) => {
    const n = Math.max(0, Math.min(last, i));
    if (n !== index) haptic();
    index = n; paint();
    pos.to(-index * width(), { velocity, damping: velocity ? 0.86 : 1, response: 0.36 });
  };

  // Drag the page sideways: follows the finger, a flick throws it to the next step.
  const vt = velocityTracker();
  let start = null, dragging = false, base = 0;
  view.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button") || (e.pointerType === "mouse" && e.button !== 0)) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId }; dragging = false; vt.reset(); vt.add(e.clientX, 0, e.timeStamp);
  });
  view.addEventListener("pointermove", (e) => {
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!dragging) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { start = null; return; } // it's a scroll
      if (Math.abs(dx) < 10) return;
      dragging = true; base = pos.value - dx; view.setPointerCapture(start.id); // grab from where it is now
    }
    vt.add(e.clientX, 0, e.timeStamp);
    let x = base + dx; const min = -last * width();
    if (x > 0) x = rubberband(x, width()); else if (x < min) x = min - rubberband(min - x, width());
    pos.set(x);
  });
  const release = () => {
    if (!start) return; start = null;
    if (!dragging) return; dragging = false;
    const v = vt.get().x, landing = pos.value + project(v, 0.99);
    const target = Math.max(index - 1, Math.min(index + 1, Math.round(-landing / width())));
    goTo(target, v);
  };
  view.addEventListener("pointerup", release); view.addEventListener("pointercancel", release);

  // Timers on each step.
  const drawTimers = () => {
    $$(".cook-timers", root).forEach((box) => {
      const i = Number(box.dataset.step);
      box.innerHTML = findTimers(steps[i]).map((t, k) => {
        const key = `${r.id}:${i}:${k}`, run = timerFor(key), left = run ? (run.end - Date.now()) / 1000 : 0;
        return `<button class="btn timer ${run ? "running" : ""}" data-key="${key}" data-sec="${t.seconds}" data-label="${esc(t.label)}">${icon("timer")}<span>${run ? (left <= 0 ? "Klaar" : fmtClock(left)) : `Timer ${esc(t.label)}`}</span></button>`;
      }).join("");
    });
    $$(".cook-timers button", root).forEach((b) => (b.onclick = () => {
      if (timerFor(b.dataset.key)) stopTimer(b.dataset.key);
      else startTimer({ key: b.dataset.key, label: b.dataset.label, seconds: Number(b.dataset.sec), title: r.title });
    }));
  };
  const unwatch = onTimers(drawTimers);

  // Keep the screen on while cooking.
  let lock = null;
  const wake = async () => { try { lock = await navigator.wakeLock?.request("screen"); } catch { /* not allowed */ } };
  const onVisible = () => { if (!document.hidden) wake(); };
  wake(); document.addEventListener("visibilitychange", onVisible);

  const onKey = (e) => {
    if (e.key === "Escape") close();
    if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); goTo(index + 1); }
    if (e.key === "ArrowLeft") goTo(index - 1);
  };
  const onResize = () => pos.set(-index * width());
  document.addEventListener("keydown", onKey); addEventListener("resize", onResize);

  // Rise from the bottom, leave the same way.
  const rise = spring((y) => { root.style.transform = `translateY(${y}px)`; }, { damping: 1, response: 0.42 });
  if (reducedMotion()) root.classList.add("fade-in"); else { rise.set(innerHeight); rise.to(0).then(() => { root.style.transform = ""; }); }

  let closed = false;
  function close(instant = false) {
    if (closed) return; closed = true; active = null;
    unwatch(); lock?.release?.().catch(() => {}); stopHearing(); stopSpeaking();
    document.removeEventListener("visibilitychange", onVisible); document.removeEventListener("keydown", onKey); removeEventListener("resize", onResize);
    document.body.classList.remove("cooking");
    if (instant === true || reducedMotion()) root.remove(); else rise.to(innerHeight + 40, { response: 0.34 }).then(() => root.remove());
  }

  $("[data-close]", root).onclick = () => close();
  $("[data-prev]", root).onclick = () => goTo(index - 1);
  $("[data-next]", root).onclick = () => goTo(index + 1);
  const ings = $(".cook-ings", root), ingBtn = $("[data-ings]", root);
  const showIngs = (on) => { ings.hidden = !on; ingBtn.setAttribute("aria-expanded", on); ingBtn.classList.toggle("active", on); };
  ingBtn.onclick = () => { showIngs(ings.hidden); if (!ings.hidden) showChat(false); onResize(); };

  // ---------- the chef, while cooking: ask something, or say what should be better ----------
  const talk = talks.get(r.id) || talks.set(r.id, []).get(r.id);
  const panel = $(".cook-chat", root), list = $(".cook-chat-list", root), form = $(".cook-ask", root), ta = $("#cook-msg", root), send = $(".send", root), mic = $(".mic", root), reopen = $("[data-chatopen]", root);
  let busy = false, spoken = false;
  const showChat = (on) => {
    panel.hidden = !on; reopen.hidden = on || !talk.length;
    if (on) { showIngs(false); list.scrollTop = list.scrollHeight; }
    onResize();
  };
  const changeLine = (c) => c.step
    ? `<li><b>${esc(c.what)}${c.kind === "nieuw" ? " (nieuw)" : c.kind === "weg" ? " vervalt" : ""}</b>${c.to ? `<span>${esc(c.to)}</span>` : ""}</li>`
    : `<li><b>${esc(c.what)}</b><span>${c.from ? `<s>${esc(c.from)}</s>` : ""}${c.from && c.to ? " → " : ""}${c.to ? esc(c.to) : "vervalt"}${c.kind === "nieuw" ? " (nieuw)" : ""}</span></li>`;
  const bubble = (m) => {
    const el = document.createElement("div"); el.className = `bubble ${m.role}`;
    if (m.role === "user") { el.textContent = m.content; return el; }
    el.innerHTML = md(m.content);
    const p = m.proposal; if (!p) return el;
    const card = document.createElement("div"); card.className = "chef-card proposal";
    const foot = { open: `<div class="acts"><button class="btn small primary" data-apply>${icon("check")}Pas recept aan</button><button class="btn small" data-skip>Niet nu</button></div>`,
      done: `<div class="acts"><span class="applied">${icon("check")}Recept aangepast</span><button class="btn small" data-undo>Zet terug</button></div>`,
      skipped: `<p class="hint">Niet aangepast.</p>`, old: `<p class="hint">Vervallen: het recept is daarna veranderd.</p>` }[p.state || "open"];
    card.innerHTML = `<div class="chef-card-head"><strong>Voorstel voor het recept</strong>${(p.state || "open") === "open" ? "<span>Er verandert pas iets als jij ja zegt.</span>" : ""}</div><ul class="changes">${p.changes.map(changeLine).join("")}</ul>${foot}`;
    const setRecipe = (u) => { Object.assign(r, u); replaceRecipe(r); drawSteps(); paint(); drawTimers(); pos.set(-index * width()); onChanged?.(); };
    $("[data-apply]", card)?.addEventListener("click", async (e) => {
      e.currentTarget.disabled = true;
      try {
        const res = await api("/api/adjust/apply", { json: { id: r.id, recipe: p.recipe } });
        talk.forEach((x) => { if (x.proposal && (x.proposal.state || "open") !== "skipped" && x !== m) x.proposal.state = "old"; });
        p.state = "done"; p.before = res.before; setRecipe(res.recipe); haptic(); drawTalk();
      } catch (ex) { toast(ex.message); e.currentTarget.disabled = false; }
    });
    $("[data-skip]", card)?.addEventListener("click", () => { p.state = "skipped"; drawTalk(); });
    $("[data-undo]", card)?.addEventListener("click", async (e) => {
      e.currentTarget.disabled = true;
      try { setRecipe(await api("/api/adjust/restore", { json: { id: r.id, before: p.before } })); p.state = "skipped"; drawTalk(); toast("Teruggezet"); }
      catch (ex) { toast(ex.message); e.currentTarget.disabled = false; }
    });
    el.append(card); return el;
  };
  const drawTalk = () => { list.innerHTML = ""; talk.forEach((m) => list.append(bubble(m))); list.scrollTop = list.scrollHeight; };
  const sizeTa = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 110) + "px"; send.disabled = busy || !ta.value.trim(); };
  const submit = async () => {
    const message = ta.value.trim();
    if (busy || !message) return;
    busy = true; ta.value = ""; sizeTa();
    const history = [...talk], mine = { role: "user", content: message };
    talk.push(mine); showChat(true); drawTalk();
    const wait = document.createElement("div"); wait.className = "bubble assistant";
    wait.innerHTML = `<span class="cheffing" role="status">Wordt gecheft<span class="typing"><i></i><i></i><i></i></span></span>`;
    list.append(wait); list.scrollTop = list.scrollHeight;
    try {
      const answer = await cookTurn({ recipeId: r.id, step: index, servings, message, history, onText: (t) => { wait.innerHTML = md(t); list.scrollTop = list.scrollHeight; } });
      if (closed) return;
      talk.push(answer); drawTalk();
      if (spoken && wantsAloud()) speak(answer.content + (answer.proposal ? " Ik heb een voorstel voor het recept klaargezet." : ""));
    } catch (ex) { talk.pop(); drawTalk(); if (!talk.length) showChat(false); toast(ex.message); ta.value = message; }
    busy = false; spoken = false; sizeTa();
  };
  form.onsubmit = (e) => { e.preventDefault(); submit(); };
  ta.addEventListener("input", sizeTa);
  ta.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") ta.blur(); if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); submit(); } });
  $("[data-chatclose]", root).onclick = () => showChat(false);
  reopen.onclick = () => showChat(true);

  // Speak instead of type: tap the microphone, say it, and a short silence sends it.
  const d = ai ? dictation() : null;
  let hearing = false, heard = "", quiet = null, unsubs = [];
  const stopHearing = (tell = true) => {
    if (!hearing) return; hearing = false; clearTimeout(quiet); unsubs.forEach((u) => u()); unsubs = [];
    mic.classList.remove("listening"); mic.setAttribute("aria-pressed", "false"); ta.placeholder = "Vraag of verbeter iets";
    if (tell) d.stop().catch(() => {});
  };
  const sendHeard = () => { stopHearing(); if (ta.value.trim()) { spoken = true; submit(); } };
  mic.hidden = !d;
  mic.onclick = () => {
    if (hearing) return sendHeard();
    hearing = true; heard = ""; stopSpeaking(); haptic();
    mic.classList.add("listening"); mic.setAttribute("aria-pressed", "true"); ta.placeholder = "Ik luister…";
    unsubs = [
      d.onPartial(({ text }) => { clearTimeout(quiet); ta.value = `${heard}${text}`.trim(); sizeTa(); }),
      d.onFinal(({ text }) => { heard += text; ta.value = heard.trim(); sizeTa(); clearTimeout(quiet); quiet = setTimeout(sendHeard, 1600); }),
      d.onState(({ state: st }) => { if (st === "idle" && hearing) stopHearing(false); }),
    ];
    d.start({ language: "nl" }).catch((e) => {
      stopHearing(false);
      toast(e?.code === "not_granted" ? "Inspreken staat uit voor deze app." : "De microfoon start niet. Probeer het nog eens.");
    });
  };

  drawSteps(); paint(); drawTimers();
  if (talk.length) { drawTalk(); reopen.hidden = false; }
  active = { close };
  $("[data-next]", root).focus({ preventScroll: true });
}

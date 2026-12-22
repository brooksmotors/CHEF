// Cook mode: one step at a time, large enough to read from across the kitchen.
// Swipe or tap to move, the screen stays on, timers are one tap away.
import { $, $$, app, esc, icon, haptic } from "../core.js";
import { ingredientsIn } from "../ingredients.js";
import { spring, project, rubberband, velocityTracker } from "../motion.js";
import { stepTimers, onTimers, lookingAt } from "../timers.js";
import { cookStep, cookPlace, setCookStep, onlyLooking, leaveCook } from "../shell.js";
import { qtyText, servingsWord } from "./recipe.js";

let active = null;
export const closeCook = () => active?.close(true);
addEventListener("rb-cook-closed", () => active?.close());

export function openCook(r, servings, onFinished, onClosed) {
  active?.close(true);
  const f = servings / (r.servings || 1);
  const steps = r.steps;
  // The amounts this step needs, beside the step: no walking back to the list with wet hands.
  const need = (s) => { const l = ingredientsIn(s, r.ingredients).filter((i) => qtyText(i, f)); return l.length ? `<p class="cook-need">${l.map((i) => `<span><strong>${esc(qtyText(i, f))}</strong> ${esc(i.name)}</span>`).join("")}</p>` : ""; };
  const root = document.createElement("div");
  root.className = "cook"; root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", `Kookmodus: ${r.title}`);
  root.innerHTML = `
    <header class="cook-top">
      <button class="round-btn round-bar" data-close aria-label="Sluit kookmodus" title="Sluit">${icon("x")}</button>
      <div class="cook-title"><strong>${esc(r.title)}</strong><span id="cook-count" aria-live="polite"></span></div>
      <button class="round-btn round-bar" data-ings aria-label="Ingrediënten" title="Ingrediënten" aria-expanded="false">${icon("list")}</button>
    </header>
    <ol class="steps-segments cook-progress" aria-hidden="true">${steps.map(() => `<li><span class="step-bar"></span></li>`).join("")}<li><span class="step-bar"></span></li></ol>
    <div class="cook-view"><div class="cook-track">
      ${steps.map((s, i) => `<section class="cook-step" aria-label="Stap ${i + 1}"><p class="cook-say">${esc(s)}</p>${need(s)}<div class="cook-timers" data-step="${i}"></div></section>`).join("")}
      <section class="cook-step cook-end" aria-label="Klaar"><div class="cook-mark">${icon("check")}</div><p class="cook-say">${r.kind === "drinken" ? "Proost" : "Eet smakelijk"}</p>
        <button class="btn btn-primary cook-go" data-log>${icon("star")}Hoe was het?</button></section>
    </div></div>
    <aside class="cook-ings" hidden><h3 class="group-label">Ingrediënten</h3><div class="group">${r.ingredients.map((i) => `<div class="set-row is-plain"><span class="qty">${esc(qtyText(i, f))}</span><span class="set-text item-name">${esc(i.name)}${i.note ? ` <span class="item-note">${esc(i.note)}</span>` : ""}</span></div>`).join("")}</div></aside>
    <footer class="cook-nav">
      <button class="btn btn-accent cook-go" data-prev>${icon("back")}Vorige</button>
      <button class="btn btn-primary cook-go cook-next" data-next>Volgende${icon("next")}</button>
    </footer>`;
  document.body.append(root);
  document.body.classList.add("cooking"); app.inert = true; // the keyboard stays in here too

  const view = $(".cook-view", root), track = $(".cook-track", root);
  const last = steps.length; // index of the "done" page
  let index = Math.max(0, Math.min(last, Number(cookStep() ?? cookPlace()) || 0)); // the step you were on, also after a reload
  setCookStep(index, index === last, onlyLooking());
  const width = () => view.clientWidth;
  const pos = spring((x) => { track.style.transform = `translate3d(${x}px,0,0)`; }, { damping: 1, response: 0.4 });

  const paint = () => {
    $("#cook-count", root).textContent = index === last ? "Klaar" : `Stap ${index + 1} van ${steps.length} · ${servings} ${servingsWord(r, servings)}`;
    $$(".cook-progress li", root).forEach((el, i) => el.classList.toggle("is-done", i <= index));
    $("[data-prev]", root).disabled = index === 0;
    const next = $("[data-next]", root);
    next.hidden = index === last;
    next.innerHTML = index === last - 1 ? `Klaar${icon("check")}` : `Volgende${icon("next")}`;
    $$(".cook-step", root).forEach((el, i) => { el.inert = i !== index; });
    lookingAt(`${r.id}:${index}:`);
  };
  const goTo = (i, velocity = 0) => {
    const n = Math.max(0, Math.min(last, i));
    if (n !== index) haptic();
    index = n; setCookStep(n, n === last); paint();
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
  const drawTimers = () => $$(".cook-timers", root).forEach((box) => stepTimers(box, r, Number(box.dataset.step), { look: "btn cook-go", on: "btn-primary", off: "btn-accent" }));
  const unwatch = onTimers(drawTimers);

  // Keep the screen on while cooking.
  let lock = null;
  const wake = async () => { try { lock = await navigator.wakeLock?.request("screen"); } catch { /* not allowed */ } };
  const onVisible = () => { if (!document.hidden) wake(); };
  wake(); document.addEventListener("visibilitychange", onVisible);

  const onKey = (e) => {
    // Typing somewhere, or something open on top (feedback, a sheet): the keys belong to that.
    if (e.target.closest?.("input, textarea, select, .mark") || document.querySelector(".sheet-shade, .mark, .alert-shade")) return;
    if (e.key === "Escape") { if (!ings.hidden) { ingBtn.click(); ingBtn.focus(); return; } return leave(); }
    if (e.key === " " && e.shiftKey) { e.preventDefault(); return goTo(index - 1); }
    if (e.key === " " && e.target.closest?.("button")) return; // space presses the button that has the focus
    if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); goTo(index + 1); }
    if (e.key === "ArrowLeft") goTo(index - 1);
  };
  const onResize = () => pos.set(-index * width());
  document.addEventListener("keydown", onKey); addEventListener("resize", onResize);

  // Rise from the bottom, leave the same way.
  const rise = spring((y) => { root.style.transform = `translateY(${y}px)`; }, { damping: 1, response: 0.42 });
  { rise.set(innerHeight); rise.to(0).then(() => { root.style.transform = ""; }); }

  let closed = false;
  function close(instant = false) {
    if (closed) return; closed = true; active = null;
    unwatch(); lookingAt(""); onClosed?.(); lock?.release?.().catch(() => {});
    document.removeEventListener("visibilitychange", onVisible); document.removeEventListener("keydown", onKey); removeEventListener("resize", onResize);
    document.body.classList.remove("cooking"); app.inert = false; if (instant !== true) $("[data-cook]", app)?.focus({ preventScroll: true });
    if (instant === true) root.remove(); else rise.to(innerHeight + 40, { response: 0.34 }).then(() => root.remove());
  }

  // Closing yourself also steps back in the history, so the next Back leaves the recipe and not "nothing".
  const leave = () => { leaveCook(); close(); };
  $("[data-close]", root).onclick = leave;
  $("[data-prev]", root).onclick = () => goTo(index - 1);
  $("[data-next]", root).onclick = () => goTo(index + 1);
  $("[data-log]", root).onclick = () => { leave(); onFinished?.(); };
  const ings = $(".cook-ings", root), ingBtn = $("[data-ings]", root);
  ingBtn.onclick = () => { ings.hidden = !ings.hidden; ingBtn.setAttribute("aria-expanded", !ings.hidden); onResize(); };

  pos.set(-index * width()); paint(); drawTimers();
  active = { close };
  $("[data-next]", root).focus({ preventScroll: true });
}

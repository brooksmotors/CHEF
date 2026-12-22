// Cook mode: one step at a time, large enough to read from across the kitchen.
// The step before and the step after stand faded around it: tap or swipe to go there. The screen stays on.
import { $, $$, app, state, esc, icon, haptic } from "../core.js";
import { ingredientsIn } from "../ingredients.js";
import { spring, project, rubberband, velocityTracker } from "../motion.js";
import { stepTimers, onTimers, lookingAt, moveTimers } from "../timers.js";
import { cookStep, cookPlace, setCookStep, onlyLooking, leaveCook } from "../shell.js";
import { qtyText, servingsWord } from "./recipe.js";
import { hatImg } from "../logo.js";
import { cookChef } from "./cook-chef.js";
import { closeSheet } from "../ui.js";

let active = null;
export const closeCook = () => active?.close(true);
addEventListener("rb-cook-closed", () => active?.close());

export function openCook(r, servings, onFinished, onClosed) {
  active?.close(true);
  let steps = r.steps, changed = false;
  // The amounts this step needs, beside the step: no walking back to the list with wet hands.
  const need = (s) => { const l = ingredientsIn(s, r.ingredients).filter((i) => qtyText(i, servings / (r.servings || 1))); const f = servings / (r.servings || 1); return l.length ? `<p class="cook-need">${l.map((i) => `<span><strong>${esc(qtyText(i, f))}</strong> ${esc(i.name)}</span>`).join("")}</p>` : ""; };
  const root = document.createElement("div");
  root.className = "cook"; root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", `Kookmodus: ${r.title}`);
  root.innerHTML = `
    <header class="cook-top">
      <button class="round-btn round-bar" data-close aria-label="Sluit kookmodus" title="Sluit">${icon("x")}</button>
      <div class="cook-title"><strong>${esc(r.title)}</strong><span id="cook-count" aria-live="polite"></span></div>
      <button class="round-btn round-bar" data-ings aria-label="Ingrediënten" title="Ingrediënten" aria-expanded="false">${icon("list")}</button>
    </header>
    <ol class="steps-segments cook-progress" aria-hidden="true"></ol>
    <div class="cook-view"><div class="cook-track"></div></div>
    <aside class="cook-ings" hidden></aside>
    <footer class="cook-nav">
      <button class="btn btn-accent cook-go" data-prev>${icon("back")}Vorige</button>
      <button class="cook-chef" data-chef aria-label="Vraag of zeg iets tegen de chef" title="Chef" ${state.me?.ai ? "" : "hidden"}>${hatImg()}</button>
      <button class="btn btn-primary cook-go cook-next" data-next>Volgende${icon("next")}</button>
    </footer>`;
  document.body.append(root);
  document.body.classList.add("cooking"); app.inert = true; // the keyboard stays in here too

  const view = $(".cook-view", root), track = $(".cook-track", root);
  let last = steps.length; // index of the "done" page
  let index = Math.max(0, Math.min(last, Number(cookStep() ?? cookPlace()) || 0)); // the step you were on, also after a reload
  setCookStep(index, index === last, onlyLooking());
  const pos = spring((y) => { track.style.transform = y ? `translate3d(0,${y}px,0)` : ""; }, { damping: 1, response: 0.4 });
  // Drawn from the recipe, and again when a change of the chef was accepted.
  const drawSteps = () => {
    steps = r.steps; last = steps.length;
    $(".cook-progress", root).innerHTML = `<li><span class="step-bar"></span></li>`.repeat(last);
    track.innerHTML = `${steps.map((s, i) => `<section class="cook-step" aria-label="Stap ${i + 1}"><p class="cook-say${s.length > 320 ? " is-long is-longer" : s.length > 160 ? " is-long" : ""}">${esc(s)}</p>${need(s)}<div class="cook-timers" data-step="${i}"></div></section>`).join("")}
      <section class="cook-step cook-end" aria-label="Klaar"><div class="cook-mark">${icon("check")}</div><p class="cook-say">${r.kind === "drinken" ? "Proost" : "Eet smakelijk"}</p>
        <button class="btn btn-primary cook-go" data-log>${icon("star")}Hoe was het?</button></section>`;
    $(".cook-ings", root).innerHTML = `<div class="label-row"><h3 class="group-label">Ingrediënten</h3><button class="round-btn round-plain hit" data-shut aria-label="Sluit ingrediënten" title="Sluit">${icon("x")}</button></div><div class="group">${r.ingredients.map((i) => `<div class="set-row is-plain"><span class="qty">${esc(qtyText(i, servings / (r.servings || 1)))}</span><span class="set-text item-name">${esc(i.name)}${i.note ? ` <span class="item-note">${esc(i.note)}</span>` : ""}</span></div>`).join("")}</div>`;
    $("[data-shut]", root).onclick = () => { ingBtn.click(); ingBtn.focus({ preventScroll: true }); };
    $("[data-log]", root).onclick = () => { leave(); onFinished?.(); };
  };

  // A long step fades out at the bottom while there is more to read.
  const more = () => { const n = $(".is-now", track); n?.classList.toggle("has-more", track.classList.contains("is-tight") && n.scrollTop + n.clientHeight < n.scrollHeight - 2); };
  // No room for all of it: the steps around it shrink to one line, and its timers stay in sight under the text.
  const fit = () => {
    const n = $(".is-now", track); if (!n) return;
    track.classList.remove("is-tight");
    const own = [...n.children].filter((el) => el.offsetParent), last = own.at(-1); // where things stand, not where a move still shows them
    if (last.offsetTop + last.offsetHeight - own[0].offsetTop > n.clientHeight + 2) track.classList.add("is-tight"); else n.scrollTop = 0;
    more();
  };
  track.addEventListener("scroll", more, true);
  const room = new ResizeObserver(() => fit()); room.observe(view);
  const paint = () => {
    $("#cook-count", root).textContent = index === last ? "Klaar" : `Stap ${index + 1} van ${steps.length} · ${servings} ${servingsWord(r, servings)}`;
    $$(".cook-progress li", root).forEach((el, i) => el.classList.toggle("is-done", i <= index));
    $("[data-prev]", root).disabled = index === 0;
    const next = $("[data-next]", root);
    next.hidden = index === last;
    next.innerHTML = index === last - 1 ? `Klaar${icon("check")}` : `Volgende${icon("next")}`;
    $$(".cook-step", root).forEach((el, i) => { el.inert = i !== index; el.classList.toggle("is-now", i === index); el.classList.toggle("is-before", i === index - 1); el.classList.toggle("is-after", i === index + 1); });
    lookingAt(`${r.id}:${index}:`); fit();
  };
  // Every step moves from where it is on the screen now (also halfway through a move) to its new place and size.
  const says = () => $$(".cook-say", track).filter((el) => el.offsetParent);
  const goTo = (i) => {
    const n = Math.max(0, Math.min(last, i));
    if (n === index) return void pos.to(0, { response: 0.36 });
    haptic();
    const from = new Map(says().map((el) => [el, { box: el.getBoundingClientRect(), fade: getComputedStyle(el.parentElement).opacity, size: parseFloat(getComputedStyle(el).fontSize) }]));
    const down = n > index; index = n; setCookStep(n, n === last); paint(); pos.set(0);
    $(".is-now", track).scrollTop = 0;
    const move = { duration: 380, easing: "cubic-bezier(0.32, 0.72, 0, 1)" };
    for (const el of says()) {
      el.getAnimations().forEach((a) => a.cancel()); el.parentElement.getAnimations().forEach((a) => a.cancel());
      const was = from.get(el), box = el.getBoundingClientRect(), size = parseFloat(getComputedStyle(el).fontSize);
      el.animate([{ transform: was ? `translate(${was.box.left - box.left}px, ${was.box.top - box.top}px) scale(${was.box.height && was.size !== size ? (was.box.width / box.width) * (was.size / size) : 1})` : `translateY(${down ? 40 : -40}px)` }, { transform: "none" }], move);
      el.parentElement.animate([{ opacity: was ? was.fade : 0 }, {}], move).onfinish = more;
    }
  };

  // Swipe up or left for the next step, down or right for the one before; the steps follow the finger.
  const vt = velocityTracker();
  let start = null, axis = "";
  view.addEventListener("pointerdown", (e) => {
    if (!ings.hidden && ings.getBoundingClientRect().left < view.getBoundingClientRect().right) return void ingBtn.click(); // it lies over the step: a tap beside it puts it away
    if (e.target.closest("button, .is-tight .cook-timers") || (e.pointerType === "mouse" && e.button !== 0)) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId, base: pos.value }; axis = ""; vt.reset(); vt.add(e.clientX, e.clientY, e.timeStamp);
  });
  view.addEventListener("pointermove", (e) => {
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
      axis = Math.abs(dy) > Math.abs(dx) ? "y" : "x";
      const now = $(".is-now", track);
      if (axis === "y" && now.contains(e.target) && now.scrollHeight > now.clientHeight + 1) { start = null; return; } // a long step scrolls
      view.setPointerCapture(start.id);
    }
    vt.add(e.clientX, e.clientY, e.timeStamp);
    const d = start.base + (axis === "y" ? dy : dx);
    pos.set((d > 0 ? index === 0 : index === last) ? Math.sign(d) * rubberband(Math.abs(d), view.clientHeight) : d);
  });
  view.addEventListener("pointerup", (e) => {
    if (!start) return;
    const was = start; start = null;
    if (!axis) { // a tap on the faded step above or below
      const hit = $$(".is-before, .is-after", track).find((el) => { const b = el.getBoundingClientRect(); return e.clientY >= b.top && e.clientY <= b.bottom && e.clientX >= b.left && e.clientX <= b.right; });
      if (hit) goTo(index + (hit.matches(".is-after") ? 1 : -1));
      return;
    }
    const v = vt.get()[axis], land = pos.value - was.base + project(v, 0.99);
    if (Math.abs(land) > 64) goTo(index + (land < 0 ? 1 : -1)); else pos.to(0, { velocity: v, response: 0.36 });
  });
  view.addEventListener("pointercancel", () => { start = null; pos.to(0); });

  // Timers on each step.
  let had = "";
  const drawTimers = () => {
    $$(".cook-timers", root).forEach((box) => stepTimers(box, r, Number(box.dataset.step), { look: "btn cook-go", on: "btn-primary", off: "btn-accent" }));
    const now = $(".is-now .cook-timers", root)?.dataset.sig || ""; if (now !== had) { had = now; fit(); $(".is-now .cook-timers", root)?.scrollTo({ left: 0 }); } // only when one starts or stops: this runs twice a second
  };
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
    const now = $(".is-now", root), down = e.key === "ArrowDown" || (e.key === " " && !e.target.closest?.("button:not([data-next])")) || e.key === "PageDown"; // a long step: first read on, then the next one
    if ((down && now.scrollTop + now.clientHeight < now.scrollHeight - 2) || (e.key === "ArrowUp" && now.scrollTop > 2)) { e.preventDefault(); now.scrollBy({ top: (down ? 1 : -1) * now.clientHeight * 0.8, behavior: "smooth" }); return; }
    if (e.key === " " && e.target.closest?.("button")) return; // space presses the button that has the focus
    if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === " ") { e.preventDefault(); goTo(index + 1); }
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); goTo(index - 1); }
  };
  document.addEventListener("keydown", onKey);

  // Rise from the bottom, leave the same way.
  const rise = spring((y) => { root.style.transform = `translateY(${y}px)`; }, { damping: 1, response: 0.42 });
  { rise.set(innerHeight); rise.to(0).then(() => { root.style.transform = ""; }); }

  let closed = false;
  function close(instant = false) {
    if (closed) return; closed = true; active = null;
    unwatch(); lookingAt(""); closeSheet(); onClosed?.(changed); lock?.release?.().catch(() => {});
    document.removeEventListener("visibilitychange", onVisible); document.removeEventListener("keydown", onKey); room.disconnect();
    document.body.classList.remove("cooking"); app.inert = false; if (instant !== true) $("[data-cook]", app)?.focus({ preventScroll: true });
    if (instant === true) root.remove(); else rise.to(innerHeight + 40, { response: 0.34 }).then(() => root.remove());
  }

  // Closing yourself also steps back in the history, so the next Back leaves the recipe and not "nothing".
  const leave = () => { leaveCook(); close(); };
  $("[data-close]", root).onclick = leave;
  $("[data-prev]", root).onclick = () => goTo(index - 1);
  $("[data-next]", root).onclick = () => goTo(index + 1);
  const ings = $(".cook-ings", root), ingBtn = $("[data-ings]", root);
  ingBtn.onclick = () => { ings.hidden = !ings.hidden; ingBtn.setAttribute("aria-expanded", !ings.hidden); };

  // Say or ask something about this recipe, without leaving the step.
  const chefBtn = $("[data-chef]", root);
  const chef = cookChef(r, {
    where: () => ({ step: index, servings }),
    onNews: (on) => chefBtn.classList.toggle("has-news", on),
    onChange: () => { // the same step again when it still exists, else the same place
      const old = steps, was = steps[index], at = index === last ? r.steps.length : r.steps.indexOf(was);
      changed = true; drawSteps(); moveTimers(r.id, (i) => steps.indexOf(old[i])); index = Math.min(at < 0 ? index : at, last); setCookStep(index, index === last); paint(); drawTimers();
    },
  });
  chefBtn.onclick = () => chef.open();

  drawSteps(); paint(); drawTimers();
  active = { close };
  $("[data-next]", root).focus({ preventScroll: true });
}

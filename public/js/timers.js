// Kitchen timers. They keep running while you move around the app (and survive
// a reload), and show as a small pill above the tab bar.
import { $, state, esc, icon, toast, haptic } from "./core.js";
import { fmtClock, findTimers } from "./ingredients.js";
import { go, currentHash, cookingNow } from "./shell.js";
import { notify, askNotify } from "./backend.js";

const KEY = "rb_timers", RING_EVERY = 3000, RING_MS = 60_000, KEEP = 6 * 3600_000;
let timers = [];
try { timers = JSON.parse(localStorage.getItem(KEY) || "[]").map((t) => (t.hold ? { ...t, end: Date.now() + t.hold } : t)).filter((t) => t.end > Date.now() - KEEP); } catch { timers = []; }
const listeners = new Set();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(timers)); } catch { /* private mode */ } };

export const allTimers = () => timers;
export const onTimers = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
/** The timers of one step, on the recipe and in cook mode. Running: a clock with its own ✕, so a tap on the clock never throws it away.
 *  Only redrawn when something starts or stops: a button that is replaced under your finger misses the tap. */
export function stepTimers(box, r, i, { look, on, off }) {
  const all = findTimers(r.steps[i]).map((t, k) => { const key = `${r.id}:${i}:${k}`, run = timerFor(key); return { ...t, key, run, left: run ? (run.end - Date.now()) / 1000 : 0 }; });
  const sig = all.map((t) => (t.run ? `${!!t.run.hold}${t.left <= 0}` : "")).join();
  const clock = (t) => (t.left <= 0 ? "Klaar" : fmtClock(t.left));
  if (box.dataset.sig !== sig) {
    box.dataset.sig = sig;
    box.innerHTML = all.map((t, k) => t.run
      ? `<span class="${look} ${on} timer-run${t.run.hold ? " is-held" : t.left <= 0 ? " is-done" : ""}"${on ? "" : ' aria-pressed="true"'}>${holdButton(t.run, `data-hold="${k}"`)}${all.length > 1 ? `<span class="timer-name">${esc(t.label)}</span>` : ""}<button class="timer-stop hit" data-k="${k}" aria-label="Stop timer" title="Stop timer">${icon("x")}</button></span>`
      : `<button class="${look} ${off}" data-k="${k}" aria-label="Timer ${esc(t.label)}">${icon("timer")}<span>${all.length > 2 ? "" : "Timer "}${esc(t.label)}</span></button>`).join("");
    box.querySelectorAll("[data-hold]").forEach((b) => (b.onclick = () => holdTimer(all[Number(b.dataset.hold)].key)));
    box.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => {
      const t = all[Number(b.dataset.k)];
      if (t.run) stopTimer(t.key); else startTimer({ key: t.key, label: t.label, seconds: t.seconds, title: `${r.title}, stap ${i + 1}` });
    }));
  }
  box.querySelectorAll(".clock").forEach((el, k) => { el.textContent = clock(all.filter((t) => t.run)[k]); });
}
// Ran out while the app was closed or you were elsewhere: it stays, and says since when, until you take it away.
const doneText = (t, now) => { const m = Math.floor((now - t.end) / 60_000); return m < 1 ? "Klaar" : m < 60 ? `${m} min klaar` : `${Math.floor(m / 60)} uur klaar`; };
// Cook mode shows the timers of the open step large on the page itself; the pill then only shows the others.
let open = "";
export const lookingAt = (step) => { open = step; draw(); };
/** The clock itself pauses the timer and lets it run on. */
const holdButton = (t, attr) => (t.end <= Date.now() ? `<span class="timer-hold">${icon("timer")}<span class="clock"></span></span>`
  : `<button class="timer-hold hit" ${attr} aria-label="${t.hold ? "Laat timer verder lopen" : "Zet timer op pauze"}" title="${t.hold ? "Verder" : "Pauze"}">${icon(t.hold ? "play" : "pause")}<span class="clock"></span></button>`);
export function holdTimer(key) {
  const t = timerFor(key), now = Date.now(); if (!t || t.end <= now) return;
  if (t.hold) { t.end = now + t.hold; delete t.hold; } else t.hold = t.end - now;
  save(); haptic(); tick();
}
export const timerFor = (key) => timers.find((t) => t.key === key);

export function startTimer({ key, label, seconds, title }) {
  stopTimer(key, false);
  timers.push({ key, label, title, seconds, end: Date.now() + seconds * 1000, rang: false });
  save(); haptic(12); unlockSound(); askNotify(); tick();
}
/** The steps of a recipe moved up or down: a running timer stays with its own step. `to(i)` = the new place of step i, or -1. */
export function moveTimers(id, to) {
  for (const t of timers) {
    const [rid, i, k] = t.key.split(":"); if (rid !== String(id)) continue;
    const n = to(Number(i)); if (n < 0 || n === Number(i)) continue;
    t.key = `${rid}:${n}:${k}`; t.title = t.title?.replace(/stap \d+$/, `stap ${n + 1}`);
  }
  save(); tick();
}
export function stopTimer(key, redraw = true) {
  const t = timers.find((x) => x.key === key);
  if (redraw && t && t.end > Date.now()) toast("Timer gestopt", { action: "Zet terug", run: () => { if (!timerFor(key)) { timers.push(t); save(); tick(); } } });
  timers = timers.filter((t) => t.key !== key); save();
  if (redraw) tick();
}

// A short three-note chime, made on the spot (no audio file needed).
let audio;
function unlockSound() { try { audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); } catch { /* no sound */ } }
// A phone on silent mutes web sounds, and a locked screen pauses them. A kitchen timer must be heard:
// ring as "playback" (Safari 16.4+) and wake the sound up first. After the ring the setting goes back, so music is left alone.
const session = (type) => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* older browser */ } };
let quietAgain;
async function chime() {
  if (!audio) unlockSound(); // the app was reloaded while the timer ran
  if (!audio) return;
  session("playback"); clearTimeout(quietAgain); quietAgain = setTimeout(() => session("auto"), 1600);
  if (audio.state !== "running") { try { await audio.resume(); } catch { return; } }
  [880, 1108, 1318].forEach((f, i) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.22;
    o.frequency.value = f; o.type = "sine";
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.65);
  });
}

function tick() {
  const now = Date.now();
  for (const t of timers) if (t.hold) t.end = now + t.hold; // on pause: always as much left as when you stopped it
  // Keeps ringing until someone stops it, for a minute at most.
  if (timers.some((t) => t.rang && now - t.end < RING_MS && now - (t.last || 0) >= RING_EVERY)) {
    timers.forEach((t) => { if (t.rang) t.last = now; }); chime(); haptic([200, 100, 200]);
  }
  for (const t of timers) {
    if (!t.rang && now - t.end > RING_MS) { t.rang = true; save(); }
    if (!t.rang && t.end <= now) {
      t.rang = true; t.last = now; save(); chime(); haptic([200, 100, 200, 100, 400]);
      notify(`Timer klaar: ${t.title ? t.title + ", " : ""}${t.label}`);
    }
  }
  draw();
  for (const fn of listeners) fn(timers);
}

let drawn = "";
/** Short enough to stand beside another one: the dish only when you are not cooking it, the time only when one step has two. */
function pillName(t, pills) {
  const [id, step] = t.key.split(":"), here = open.startsWith(`${id}:`), dish = String(t.title || "").replace(/, stap \d+$/, "");
  const twin = pills.some((x) => x !== t && x.key.startsWith(`${id}:${step}:`));
  return [`Stap ${Number(step) + 1}`, twin && t.label, !here && dish].filter(Boolean).join(", ");
}
function draw() {
  const root = $("#timer-root");
  if (!root) return;
  const pills = (open ? timers.filter((t) => !t.key.startsWith(open)) : [...timers]).sort((a, b) => a.end - b.end || (a.key < b.key ? -1 : 1)); // what needs you first stands first
  if (!pills.length) { root.innerHTML = ""; drawn = ""; return; }
  const now = Date.now();
  // Same timers as last time: only update the clocks, so buttons stay tappable.
  const sig = pills.map((t) => `${t.key}:${t.end <= now}:${!!t.hold}`).join("|") + open.split(":")[0];
  if (sig === drawn) {
    root.querySelectorAll(".clock").forEach((el, i) => { const left = (pills[i].end - now) / 1000; el.textContent = left <= 0 ? doneText(pills[i], now) : fmtClock(left); });
    return;
  }
  drawn = sig;
  root.innerHTML = pills.map((t) => {
    const left = (t.end - now) / 1000, done = left <= 0;
    return `<div class="timer-pill${done ? " done" : t.hold ? " is-held" : ""}" data-of="${esc(t.key.split(":")[0])}" data-step="${esc(t.key.split(":")[1])}" role="timer" aria-label="Timer ${esc(t.label)}">
      ${holdButton(t, `data-hold="${esc(t.key)}"`).replace('"clock">', `"clock">${done ? doneText(t, now) : fmtClock(left)}`)}${t.title ? `<span class="what">${esc(pillName(t, pills))}</span>` : ""}
      <button class="timer-stop hit" data-key="${esc(t.key)}" aria-label="Stop timer">${icon("x")}</button></div>`;
  }).join("");
  root.querySelectorAll("[data-hold]").forEach((b) => (b.onclick = () => holdTimer(b.dataset.hold)));
  root.querySelectorAll(".timer-stop").forEach((b) => (b.onclick = () => stopTimer(b.dataset.key)));
  // The pill opens the step it names. Only a look: the step you were at is kept. Not cooking: the recipe.
  root.querySelectorAll(".timer-pill").forEach((p) => (p.onclick = (e) => {
    const hash = `#/recept/${p.dataset.of}`;
    if (e.target.closest("button") || !state.recipes.some((r) => r.id === p.dataset.of)) return;
    if (cookingNow(hash)) go(hash, Number(p.dataset.step), true); else if (currentHash() !== hash) go(hash);
  }));
}

setInterval(tick, 500);
document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });

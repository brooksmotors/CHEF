// Kitchen timers. They keep running while you move around the app (and survive
// a reload), and show as a small pill above the tab bar.
import { $, esc, icon, toast, haptic } from "./core.js";
import { fmtClock } from "./ingredients.js";
import { notify, askNotify } from "./backend.js";

const KEY = "rb_timers", RING_EVERY = 3000, RING_MS = 60_000;
let timers = [];
try { timers = JSON.parse(localStorage.getItem(KEY) || "[]").filter((t) => t.end > Date.now() - 60_000); } catch { timers = []; }
const listeners = new Set();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(timers)); } catch { /* private mode */ } };

export const allTimers = () => timers;
export const onTimers = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const timerFor = (key) => timers.find((t) => t.key === key);

export function startTimer({ key, label, seconds, title }) {
  stopTimer(key, false);
  timers.push({ key, label, title, seconds, end: Date.now() + seconds * 1000, rang: false });
  save(); haptic(12); unlockSound(); askNotify(); tick();
}
export function stopTimer(key, redraw = true) {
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
  // Keeps ringing until someone stops it, for a minute at most.
  if (timers.some((t) => t.rang && now - t.end < RING_MS && now - (t.last || 0) >= RING_EVERY)) {
    timers.forEach((t) => { if (t.rang) t.last = now; }); chime(); haptic([200, 100, 200]);
  }
  for (const t of timers) {
    if (!t.rang && t.end <= now) {
      t.rang = true; t.last = now; save(); chime(); haptic([200, 100, 200, 100, 400]);
      notify(`Timer klaar: ${t.title ? t.title + ", " : ""}${t.label}`);
      toast(`Timer klaar: ${t.title ? t.title + ", " : ""}${t.label}`, { action: "Oké", run: () => stopTimer(t.key) });
    }
  }
  draw();
  for (const fn of listeners) fn(timers);
}

let drawn = "";
function draw() {
  const root = $("#timer-root");
  if (!root) return;
  if (!timers.length) { root.innerHTML = ""; drawn = ""; return; }
  const now = Date.now();
  // Same timers as last time: only update the clocks, so buttons stay tappable.
  const sig = timers.map((t) => `${t.key}:${t.end <= now}`).join("|");
  if (sig === drawn) {
    root.querySelectorAll(".clock").forEach((el, i) => { const left = (timers[i].end - now) / 1000; el.textContent = left <= 0 ? "Klaar" : fmtClock(left); });
    return;
  }
  drawn = sig;
  root.innerHTML = timers.map((t) => {
    const left = (t.end - now) / 1000, done = left <= 0;
    return `<div class="timer-pill ${done ? "done" : ""}" role="timer" aria-label="Timer ${esc(t.label)}">
      ${icon("timer")}<span class="clock">${done ? "Klaar" : fmtClock(left)}</span>${t.title ? `<span class="what">${esc(t.title)}</span>` : ""}
      <button class="timer-stop hit" data-key="${esc(t.key)}" aria-label="Stop timer">${icon("x")}</button></div>`;
  }).join("");
  root.querySelectorAll("button").forEach((b) => (b.onclick = () => stopTimer(b.dataset.key)));
}

setInterval(tick, 500);
document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });

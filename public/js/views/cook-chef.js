// The chef while cooking: one button, one field. Ask something, say what should be better, or add something;
// the chef works out which it is. A change to the recipe is shown first and only saved after a yes.
import { $, $$, api, esc, icon, md, toast, attachMic, cheffing, replaceRecipe, haptic } from "../core.js";
import { cookTurn, sameVersion } from "../backend.js";
import { openSheet } from "../ui.js";
import { allTimers, onTimers } from "../timers.js";
import { fmtClock } from "../ingredients.js";

// What was said about this recipe is still there after closing the app halfway through the cooking.
const TALK = "rb_talk", KEEP = 6 * 3600_000;
let talks = {};
try { talks = JSON.parse(localStorage.getItem(TALK) || "{}") || {}; } catch { /* private mode: in memory */ }
for (const [id, t] of Object.entries(talks)) if (!(Date.now() - t?.at < KEEP) || !Array.isArray(t.list)) delete talks[id];
// The app was closed before the answer came: your words stand in the field again, ready to send.
for (const t of Object.values(talks)) if (t.list.at(-1)?.role === "user") t.draft ||= t.list.pop().content;
const keep = (t) => { t.at = Date.now(); try { localStorage.setItem(TALK, JSON.stringify(talks)); } catch { /* full or private mode */ } };

const line = (c) => `<li><strong>${esc(c.what)}</strong>${c.from && !c.step ? ` <s>${esc(c.from)}</s>` : ""} <span>${c.to ? esc(c.to) : "vervalt"}</span></li>`;

/** `where()` = the step and servings now; `onChange()` = the recipe was changed; `onNews(on)` = an answer waits behind the closed sheet. */
export function cookChef(r, { where, onChange, onNews }) {
  const t = (talks[r.id] ||= { at: Date.now(), draft: "", list: [] });
  let busy = false, cameAt = 0, writing = "", sheet = null, draw = () => {};

  const save = async (m, undo) => {
    const p = m.proposal;
    if (undo ? !sameVersion(r, p.recipe) : !sameVersion(r, p.base)) { p.state = "old"; keep(t); return draw(); }
    try {
      const u = undo ? await api(`/api/recipes/${r.id}/previous`, { method: "POST" }) : await api(`/api/recipes/${r.id}`, { method: "PUT", json: { ...p.recipe, keep: true } });
      replaceRecipe(Object.assign(r, u)); p.state = undo ? "back" : "done"; haptic(); keep(t); onChange();
    } catch (ex) { toast(ex.message); }
    draw();
  };
  const bubble = (m) => {
    const el = document.createElement("div"); el.className = `bubble bubble-lg ${m.role === "user" ? "me" : "them"}`;
    if (m.role === "user") { el.textContent = m.content; return el; }
    el.innerHTML = md(m.content);
    const p = m.proposal; if (!p) return el;
    const card = document.createElement("div"); card.className = "answer-card";
    const foot = {
      open: `<div class="answer-acts"><button class="btn btn-primary btn-sm" data-yes>${icon("check")}Pas recept aan</button><button class="btn btn-accent btn-sm" data-no>Niet doen</button></div>`,
      done: `<div class="answer-acts"><span class="answer-done">${icon("check")}Recept aangepast</span><button class="btn btn-accent btn-sm" data-undo>Zet terug</button></div>`,
      no: "<p>Niet aangepast.</p>", back: "<p>Teruggezet.</p>", newer: "<p>Zie het nieuwe voorstel.</p>", old: "<p>Het recept is daarna veranderd.</p>",
    }[p.state];
    card.innerHTML = `<div class="answer-head"><strong>Zo wordt het recept</strong></div><ul class="answer-changes">${p.changes.map(line).join("")}</ul>${foot}`;
    const on = (sel, fn) => $(sel, card)?.addEventListener("click", (e) => { $$("button", card).forEach((b) => (b.disabled = true)); fn(e); });
    on("[data-yes]", () => save(m, false)); on("[data-undo]", () => save(m, true));
    on("[data-no]", () => { p.state = "no"; keep(t); draw(); });
    el.append(card); return el;
  };

  const send = async (message) => {
    const history = [...t.list];
    t.list.push({ role: "user", content: message }); t.draft = ""; busy = true; writing = ""; keep(t); draw();
    try {
      const a = await cookTurn({ recipeId: r.id, ...where(), message, history, onText: (x) => { writing = x; draw(true); } });
      if (a.proposal) for (const m of t.list) if (m.proposal?.state === "open") m.proposal.state = "newer"; // one question at a time
      t.list.push(a); cameAt = Date.now(); if (!sheet) onNews(true);
    } catch (ex) { t.list.pop(); t.draft = message; if (sheet) $("textarea", sheet.body).value = message; toast(ex.message); }
    busy = false; keep(t); draw();
  };

  const open = () => {
    const body = document.createElement("div"); body.className = "cook-talk";
    // Where you are, and what is running: the talk covers both.
    const at = () => {
      const { step } = where(), mine = allTimers().map((x) => { const left = (x.end - Date.now()) / 1000; return `<span class="cook-talk-time">${icon("timer")}${left > 0 ? fmtClock(left) : "Klaar"}</span>`; }).join("");
      $(".cook-talk-at", body).innerHTML = `<span><strong>${step < r.steps.length ? `Stap ${step + 1}` : "Klaar"}</strong> ${esc(step < r.steps.length ? r.steps[step] : r.title)}</span>${mine}`;
    };
    body.innerHTML = `<div class="cook-talk-at"></div>
      <div class="chat" aria-live="polite"></div>
      <form class="chat-bar cook-field"><label class="sr" for="cook-msg">Zeg of vraag iets over dit recept</label>
        <textarea class="chat-bar-field" id="cook-msg" rows="1" enterkeyhint="send" placeholder="Vraag, tip of aanpassing"></textarea>
        <button type="button" class="chat-bar-btn" data-mic aria-label="Inspreken" title="Inspreken" aria-pressed="false">${icon("mic")}</button>
        <button class="send-capsule" data-round aria-label="Stuur" title="Stuur" disabled>${icon("up")}</button></form>`;
    const chat = $(".chat", body), ta = $("textarea", body), go = $(".send-capsule", body);
    const size = () => { ta.style.height = "auto"; ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`; go.disabled = busy || !ta.value.trim(); };
    let wait = null;
    draw = (only = false) => {
      if (only && wait) wait.innerHTML = md(writing);
      else {
        chat.replaceChildren(...t.list.map(bubble)); wait = null;
        if (busy) { wait = document.createElement("div"); wait.className = "bubble bubble-lg them"; wait.innerHTML = writing ? md(writing) : `<span class="busy-line">${cheffing()}</span>`; chat.append(wait); }
      }
      at(); size(); if (sheet) requestAnimationFrame(() => { if (sheet) sheet.scroller.scrollTop = sheet.scroller.scrollHeight; });
    };
    ta.value = t.draft;
    ta.addEventListener("input", () => { t.draft = ta.value; keep(t); size(); });
    ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); $("form", body).requestSubmit(); } });
    $("form", body).onsubmit = (e) => { e.preventDefault(); const m = ta.value.trim(); if (busy || !m) return; ta.value = ""; send(m); };
    attachMic($("[data-mic]", body), ta);
    const unwatch = onTimers(at);
    sheet = openSheet({ title: "Chef", left: "Terug", body, focus: true, onClose: () => { unwatch(); sheet = null; draw = () => {}; if (Date.now() - cameAt < 500) onNews(true); } /* it came while the sheet was going down */ });
    onNews(false); draw();
  };
  return { open };
}

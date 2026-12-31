// @ts-nocheck
/* Small helpers for the plain twins (ai-rules bouwblokken). Copy it with consumer/apply.mjs ("ui": { "file": "brooks/brooks-ui.js" }).
   brooksProgress({ size: "small" | "large", label })  the app's ProgressView as an SVG string (class progress-view, CSS in the kit).
   brooksConfirm({ title, message, ok, cancel, danger })  the app's alert as a promise (instead of the browser's confirm()).
   brooksSheet({ title, content, wide, onClose })  the app's sheet (pull to close, Mac centred, Tab trapped).
   brooksBusy(button, promise, { tick })  loader in the button, tick when it went right.
   brooksFieldList(input, list)  the list that hangs under its field.
   brooksCopy(text, button)  writes the clipboard and turns the button's word into "Gekopieerd ✓" for 1.5 s (the app's useCopy / CopiedWord).
   brooksKeepPlace(el)  what is tapped stays on its spot; runs by itself (foot of this file). */
(function (g) {
  var SPOKES = [0, 1, 2, 3, 4, 5, 6, 7];
  function progress(o) {
    var size = (o && o.size) || "small", label = o && o.label;
    return '<svg viewBox="0 0 24 24" fill="none" class="progress-view progress-view-' + size + '"' + (label ? ' role="status" aria-label="' + label + '"' : ' aria-hidden="true"') + ">" +
      SPOKES.map(function (i) { return '<line x1="12" y1="1.2" x2="12" y2="6.6" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" opacity="' + (0.25 + (0.75 * i) / 7).toFixed(2) + '" transform="rotate(' + i * 45 + ' 12 12)"/>'; }).join("") + "</svg>";
  }
  var COPIED_MS = 1500;
  function copy(text, btn, word) {
    return Promise.resolve().then(function () { return navigator.clipboard.writeText(text); }).then(function () {
      if (btn) {
        var was = btn.dataset.was || btn.textContent;
        btn.dataset.was = was; btn.textContent = ""; var s = document.createElement("span"); s.className = "copy-ok"; s.textContent = (word || "Gekopieerd") + " \u2713"; btn.append(s);
        clearTimeout(btn._t); btn._t = setTimeout(function () { btn.textContent = was; delete btn.dataset.was; }, COPIED_MS);
      }
      return true;
    }, function () { return false; });
  }
  // brooksConfirm({ title, message, ok, cancel, danger }) -> Promise<boolean>: the app's alert instead of the browser's confirm().
  function confirmDialog(o) {
    return new Promise(function (resolve) {
      var cameFrom = document.activeElement; // the cursor goes back to where it was typing
      var shade = document.createElement("div"); shade.className = "alert-shade";
      var box = document.createElement("div"); box.className = "alert"; box.setAttribute("role", "alertdialog"); box.setAttribute("aria-modal", "true");
      var body = document.createElement("div"); body.className = "alert-body";
      var t = document.createElement("div"); t.className = "alert-title"; t.textContent = o.title || o.message; body.append(t);
      if (o.title && o.message) { var m = document.createElement("div"); m.className = "alert-message"; m.textContent = o.message; body.append(m); }
      var acts = document.createElement("div"); acts.className = "alert-actions";
      var no = document.createElement("button"); no.type = "button"; no.textContent = o.cancel || "Annuleer";
      var yes = document.createElement("button"); yes.type = "button"; yes.textContent = o.ok || "OK"; if (o.danger) yes.className = "is-danger";
      acts.append(no, yes); box.append(body, acts); shade.append(box);
      var done = function (v) { window.removeEventListener("keydown", key, true); shade.remove(); if (cameFrom && cameFrom !== document.body && cameFrom.isConnected) cameFrom.focus({ preventScroll: true }); resolve(v); };
      // Escape closes the question only, not the sheet under it (window + capture: before the sheet's own listener).
      var key = function (e) { if (e.key !== "Escape") return; e.preventDefault(); e.stopPropagation(); done(false); };
      no.onclick = function () { done(false); }; yes.onclick = function () { done(true); };
      shade.onclick = function (e) { if (e.target === shade) done(false); }; window.addEventListener("keydown", key, true);
      document.body.append(shade); (o.danger ? no : yes).focus(); // Return never deletes by itself
    });
  }

  // brooksSheet({ title, content, wide, close, onClose }) -> { el, body, close() }: the app's sheet (see .sheet in the kit).
  function sheet(o) {
    var opener = document.activeElement;
    var shade = document.createElement("div"); shade.className = "sheet-shade";
    var panel = document.createElement("div"); panel.className = "sheet" + (o.wide ? " is-wide" : ""); panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true"); panel.setAttribute("aria-label", o.title || ""); panel.tabIndex = -1;
    var head = document.createElement("div"); head.className = "sheet-head";
    var grab = document.createElement("div"); grab.className = "sheet-grabber";
    var title = document.createElement("div"); title.className = "sheet-title"; title.textContent = o.title || "";
    var x = document.createElement("button"); x.type = "button"; x.className = "sheet-close"; x.textContent = o.close || "Klaar";
    head.append(grab, title, x);
    var body = document.createElement("div"); body.className = "sheet-body"; if (o.content) body.append(o.content);
    panel.append(head, body); shade.append(panel); document.body.append(shade);
    requestAnimationFrame(function () { requestAnimationFrame(function () { shade.classList.add("is-in"); panel.focus(); }); });
    var closed = false;
    function close() {
      if (closed) return; closed = true; document.removeEventListener("keydown", key, true);
      shade.classList.remove("is-in");
      setTimeout(function () { shade.remove(); if (opener && opener.focus) opener.focus(); if (o.onClose) o.onClose(); }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 280);
    }
    function key(e) {
      if (e.key === "Escape") { e.stopPropagation(); close(); return; }
      if (e.key !== "Tab") return;
      var f = panel.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])');
      if (!f.length) return; var a = f[0], z = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === a || document.activeElement === panel)) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }
    document.addEventListener("keydown", key, true);
    x.onclick = close; shade.addEventListener("pointerdown", function (e) { if (e.target === shade) close(); });
    // a phone pulls it by the head: down past 80 px (or a flick) closes, up opens it fully
    var y0 = null, t0 = 0, dy = 0;
    head.addEventListener("pointerdown", function (e) { if (e.target === x || matchMedia("(width >= 48rem) and (height >= 500px)").matches) return; y0 = e.clientY; t0 = e.timeStamp; dy = 0; panel.classList.add("is-pulling"); head.setPointerCapture(e.pointerId); });
    head.addEventListener("pointermove", function (e) { if (y0 == null) return; dy = e.clientY - y0; if (dy > 0) panel.style.translate = "0 " + dy + "px"; });
    function end(e) {
      if (y0 == null) return; var fast = dy / Math.max(1, e.timeStamp - t0) > 0.6; y0 = null; panel.classList.remove("is-pulling"); panel.style.translate = "";
      if (dy > 80 || fast) close(); else if (dy < -24) panel.classList.add("is-full");
    }
    head.addEventListener("pointerup", end); head.addEventListener("pointercancel", end);
    return { el: panel, body: body, close: close };
  }
  // brooksBusy(button, promise, { tick: true }): the word steps aside for the loader while the promise runs; a tick for 1.4 s when it went right (never over a failure).
  function busy(btn, work, o) {
    var word = btn.querySelector(".busy-word");
    if (!word) { word = document.createElement("span"); word.className = "busy-word"; while (btn.firstChild) word.append(btn.firstChild); }
    var label = btn.querySelector(".busy-label");
    if (!label) { label = document.createElement("span"); label.className = "busy-label"; var m = document.createElement("span"); m.className = "busy-mark"; label.append(word, m); btn.append(label); }
    var mark = label.querySelector(".busy-mark");
    label.dataset.state = "busy"; mark.innerHTML = progress({ size: "small" }); btn.disabled = true;
    return Promise.resolve(work).then(function (v) {
      btn.disabled = false;
      if (o && o.tick) { label.dataset.state = "done"; mark.innerHTML = '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true" class="busy-tick"><path d="M4 10.5l4 4 8-9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'; setTimeout(function () { label.dataset.state = "idle"; mark.textContent = ""; }, 1400); }
      else { label.dataset.state = "idle"; mark.textContent = ""; }
      return v;
    }, function (e) { btn.disabled = false; label.dataset.state = "idle"; mark.textContent = ""; throw e; });
  }
  // brooksFieldList(input, list): hangs .field-list from the input's foot (fixed, so nothing moves), as tall as the room allows, above the input when under it not even three rows fit; arrows move, Enter picks, Escape closes.
  function fieldList(input, list) {
    var at = -1, up = false;
    function rows() { return list.querySelectorAll(".field-list-row"); }
    function place() {
      var r = input.getBoundingClientRect(), under = window.innerHeight - r.bottom - 16, over = r.top - 16, need = Math.min(132, list.scrollHeight);
      if (up ? over < need && under > over : under < need && over > under) up = !up;
      list.style.left = r.left + "px"; list.style.width = r.width + "px"; list.style.maxHeight = Math.max(132, Math.min(320, up ? over : under)) + "px";
      list.style.transformOrigin = up ? "bottom" : ""; list.style.top = (up ? r.top - 4 - list.offsetHeight : r.bottom + 4) + "px";
      list.style.visibility = r.bottom < 0 || r.top > window.innerHeight ? "hidden" : "";
    }
    function mark() { rows().forEach(function (b, i) { b.setAttribute("aria-selected", String(i === at)); if (i === at) b.scrollIntoView({ block: "nearest" }); }); }
    function open() { list.hidden = false; at = -1; up = false; place(); input.setAttribute("aria-expanded", "true"); }
    function shut() { list.hidden = true; input.setAttribute("aria-expanded", "false"); }
    input.setAttribute("role", "combobox"); input.setAttribute("aria-autocomplete", "list");
    input.addEventListener("keydown", function (e) {
      var n = rows().length;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (list.hidden) open(); if (n) { at = (at + (e.key === "ArrowDown" ? 1 : n - 1)) % n; mark(); } }
      else if (e.key === "Enter" && !list.hidden && at >= 0) { e.preventDefault(); rows()[at].click(); }
      else if (e.key === "Escape") shut();
    });
    window.addEventListener("scroll", function () { if (!list.hidden) place(); }, true); window.addEventListener("resize", function () { if (!list.hidden) place(); });
    new ResizeObserver(function () { if (!list.hidden) place(); }).observe(list); // fewer rows: it stays against the input
    return { open: open, close: shut, place: place };
  }
  g.brooksSheet = sheet; g.brooksBusy = busy; g.brooksFieldList = fieldList;
  g.brooksProgress = progress; g.brooksCopy = copy; g.brooksConfirm = confirmDialog;
})(typeof globalThis !== "undefined" ? globalThis : this);

/* What you tap stays on its spot, the rest moves round it (Brooks 2026-12-22, for every app). The twin of the app's ui/keep-place.ts, the
   same code without React: it works by itself for every link, fold, tab, pressed button and [data-keep] row once this file is loaded.
   Give a row that is drawn anew a data-keep name. brooksKeepPlace(el) only for another element than the one tapped, first thing in the handler. */
(function (g) {
  if (typeof document === "undefined" || g.brooksKeepPlace) return;
  const WATCH_MS = 2500;
  let stop = null;
  let holds = null;
  /** Something tapped on this page is being held now. Closing is a Back, and putting the page's old scroll back then would
   *  pull against it: the row on a short work order shook for two seconds (23 Dec 2026). */
  const keepingPlace = () => holds?.() ?? false;
  /** The list it scrolls in. One that got too short to scroll is still that list: the window took over once, and the whole Mac app slid out of view.
   *  `was`: the list it scrolled in when tapped, also when that shrank to a small card (the 3D Mini's panel, 24 Dec 2026). */
  function scrollerOf(el, was) {
    let tall = null;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (!/auto|scroll/.test(getComputedStyle(p).overflowY))
        continue;
      if (p.scrollHeight > p.clientHeight || p === was)
        return p;
      // Not a table that only scrolls sideways.
      if (p.clientHeight > window.innerHeight / 2)
        tall = p;
    }
    return tall ?? document.scrollingElement ?? document.documentElement;
  }
  const lent = new WeakMap();
  const lentTo = (s) => lent.get(s) ?? 0;
  function spacer(s) {
    let line = s.querySelector(":scope > [data-lent-room]");
    if (!line) { line = document.createElement("div"); line.dataset.lentRoom = ""; line.setAttribute("aria-hidden", "true"); s.append(line); }
    return line;
  }
  /** Scrolls on into extra room under a list, there only as long as the place it is scrolled to needs it. */
  function lendRoom(s, more) {
    // Only here, not in the app (there every box is border-box): room inside a content-box list would make the list itself taller, so it goes in an empty line at its foot.
    const box = s === document.scrollingElement ? document.body : getComputedStyle(s).boxSizing === "content-box" ? spacer(s) : s;
    const had = lent.get(s) ?? 0;
    const base = parseFloat(getComputedStyle(box).paddingBottom) - had;
    const set = (room) => {
      lent.set(s, room);
      box.style.paddingBottom = room ? `${base + room}px` : "";
    };
    // A list that does not fill its box yet has to do that first; what is too much goes back at once.
    set(had + more + s.clientHeight);
    s.scrollTop += more;
    const spareNow = Math.floor(s.scrollHeight - s.clientHeight - s.scrollTop);
    if (spareNow > 0)
      set(Math.max(0, lentTo(s) - spareNow));
    if (had)
      return;
    const on = s === document.scrollingElement ? window : s;
    const giveBack = () => {
      const room = lent.get(s) ?? 0;
      const spare = Math.floor(s.scrollHeight - s.clientHeight - s.scrollTop);
      if (spare > 0)
        set(Math.max(0, room - spare));
      if (!lent.get(s))
        on.removeEventListener("scroll", giveBack);
    };
    on.addEventListener("scroll", giveBack, { passive: true });
  }
  /** The step in the history she stands on. */
  const entry = () => window.history.state?.__navId ?? window.location.pathname + window.location.search;
  const overPage = () => !!document.querySelector('[role="dialog"][aria-modal="true"], [data-inspector-panel]');
  const shown = (el) => el instanceof HTMLElement && el.getClientRects().length > 0;
  /** In a popup whose list is not the one that scrolls. (A head that sticks needs nothing: it is scrolled back to when its section folds.) */
  function pinned(el, within) {
    for (let p = el; p && p !== within; p = p.parentElement)
      if (getComputedStyle(p).position === "fixed")
        return true;
    return false;
  }
  /** Its place in the page, without the scroll and without the page sinking away behind a sheet (a transform). */
  // A data-keep row without a box of its own (display: contents) lies where its first piece lies.
  const boxOf = (row) => (row.getClientRects().length > 0 ? row : row.firstElementChild);
  function layoutTop(el) {
    let y = 0;
    for (let p = el; p; p = p.offsetParent)
      y += p.offsetTop;
    return y;
  }
  /** How far everything round it is scrolled, together: which list scrolls can change with the tap (too short to, then not). */
  function scrolled(el) {
    let y = 0;
    for (let p = el.parentElement; p; p = p.parentElement) {
      y += p.scrollTop;
      // A popup hangs on the screen, not on the page: the page behind it going to its top moves nothing in here.
      if (p.offsetParent === null && getComputedStyle(p).position === "fixed")
        break;
    }
    return y;
  }
  function keepPlace(el, { opens = false } = {}) {
    stop?.();
    if (!shown(el))
      return;
    const row = el.closest("[data-keep]");
    const name = row?.dataset.keep;
    const box = row && boxOf(row);
    const down = shown(box) ? layoutTop(el) - layoutTop(box) : 0;
    const { top, bottom } = el.getBoundingClientRect();
    // Out of sight is not a spot anyone tapped: holding it there fights the list going back to where it was.
    if (bottom <= 0 || top >= window.innerHeight)
      return;
    // Drawn again, or its row in the other shape (phone, desktop): reckoned from the row with the same name.
    const lies = () => {
      if (shown(el))
        return { el, at: layoutTop(el) };
      const now = name ? [...document.querySelectorAll(`[data-keep="${CSS.escape(name)}"]`)].map(boxOf).find(shown) : undefined;
      return now ? { el: now, at: layoutTop(now) + down } : null;
    };
    const list = scrollerOf(el);
    let at = layoutTop(el);
    let scroll = scrolled(el);
    const place = at - scroll;
    const until = performance.now() + WATCH_MS;
    /** The page jumped at this moment, while the tap may still be opening a popup over it. */
    let jumped = 0;
    const popup = () => document.documentElement.dataset.popupOpen !== undefined;
    const inPopup = popup();
    const page = window.location.pathname;
    const from = entry();
    let away = false;
    let over = false;
    /** The tap led to another page, not to a popup over this one: from there Back is the page's own old place, not this hold. */
    const gone = () => {
      if (entry() !== from)
        away = true;
      if (away && !over)
        over = overPage();
      return away && !over;
    };
    const holding = () => {
      if (gone())
        return false;
      const now = page === window.location.pathname ? lies() : null;
      return !!now && !pinned(now.el, scrollerOf(now.el, list));
    };
    let room = 0;
    let raf = 0;
    const end = () => {
      cancelAnimationFrame(raf);
      for (const e of ["wheel", "touchmove", "keydown"])
        window.removeEventListener(e, end);
      if (stop === end)
        stop = holds = null;
    };
    // Scrolling or typing takes over at once.
    for (const e of ["wheel", "touchmove", "keydown"])
      window.addEventListener(e, end, { passive: true, once: true });
    stop = end;
    holds = holding;
    const step = () => {
      // Back on the page after a real visit elsewhere: its own place counts again.
      if (gone() && entry() === from)
        return end();
      const now = lies();
      if (now) {
        const s = scrollerOf(now.el, list);
        // The page went somewhere itself (a jump to a chapter, a list put back): that was meant. A list that got too
        // short to stay where it was is not that.
        const y = scrolled(now.el);
        // Nor when borrowed room went back just now: that takes somebody scrolling.
        const clamped = y < scroll && lentTo(s) >= room && s.scrollTop >= s.scrollHeight - s.clientHeight - 1;
        if (now.at === at && Math.abs(y - scroll) > 1 && !clamped) {
          // Unless a popup opens over the page: a link that only opens a card sent the page behind it to the top.
          if (inPopup)
            return end();
          jumped ||= performance.now();
          if (!popup()) {
            if (performance.now() - jumped > 400)
              return end();
            raf = requestAnimationFrame(step);
            return;
          }
        }
        const moved = now.at - y - place;
        if (Math.abs(moved) >= 1 && !(opens && moved > 0) && !pinned(now.el, s)) {
          const was = s.scrollTop;
          s.scrollTop += moved;
          // The list got too short to scroll that far: it borrows the room at its foot, given back as you scroll up.
          const short = Math.round(moved - (s.scrollTop - was));
          if (short >= 1)
            lendRoom(s, short);
        }
        at = now.at;
        scroll = scrolled(now.el);
        room = lentTo(s);
      }
      if (performance.now() < until)
        raf = requestAnimationFrame(step);
      else
        end();
    };
    raf = requestAnimationFrame(step);
  }
  /** For a list that brings the tapped row to a spot of its own: the hold would pull the other way, frame by frame. */
  function letPlaceGo() {
    stop?.();
  }
  const TAPPED = "a[href], summary, [aria-expanded], [role=tab], [aria-pressed], [data-keep]";
  window.addEventListener("click", (e) => {
    const el = e.target?.closest?.(TAPPED);
    // "Show more" under a list goes down with what it opened; held, the new rows would lie above the screen.
    if (el) keepPlace(el, { opens: el.getAttribute("aria-expanded") === "false" });
  }, true);
  g.brooksKeepPlace = keepPlace;
  g.brooksLetPlaceGo = letPlaceGo;
  g.brooksKeepingPlace = keepingPlace; // held now: a page that puts its own scroll back waits for it
})(globalThis);

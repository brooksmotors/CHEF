// @ts-nocheck
/* Small helpers for the plain twins (ai-rules bouwblokken). Copy it with consumer/apply.mjs ("ui": { "file": "brooks/brooks-ui.js" }).
   brooksProgress({ size: "small" | "large", label })  the app's ProgressView as an SVG string (class progress-view, CSS in the kit).
   brooksConfirm({ title, message, ok, cancel, danger })  the app's alert as a promise (instead of the browser's confirm()).
   brooksSheet({ title, content, wide, onClose })  the app's sheet (pull to close, Mac centred, Tab trapped).
   brooksBusy(button, promise, { tick })  loader in the button, tick when it went right.
   brooksFieldList(input, list)  the list that hangs under its field.
   brooksCopy(text, button)  writes the clipboard and turns the button's word into "Gekopieerd ✓" for 1.5 s (the app's useCopy / CopiedWord). */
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
      var shade = document.createElement("div"); shade.className = "alert-shade";
      var box = document.createElement("div"); box.className = "alert"; box.setAttribute("role", "alertdialog"); box.setAttribute("aria-modal", "true");
      var body = document.createElement("div"); body.className = "alert-body";
      var t = document.createElement("div"); t.className = "alert-title"; t.textContent = o.title || o.message; body.append(t);
      if (o.title && o.message) { var m = document.createElement("div"); m.className = "alert-message"; m.textContent = o.message; body.append(m); }
      var acts = document.createElement("div"); acts.className = "alert-actions";
      var no = document.createElement("button"); no.type = "button"; no.textContent = o.cancel || "Annuleer";
      var yes = document.createElement("button"); yes.type = "button"; yes.textContent = o.ok || "OK"; if (o.danger) yes.className = "is-danger";
      acts.append(no, yes); box.append(body, acts); shade.append(box);
      var done = function (v) { document.removeEventListener("keydown", key); shade.remove(); resolve(v); };
      var key = function (e) { if (e.key === "Escape") done(false); };
      no.onclick = function () { done(false); }; yes.onclick = function () { done(true); };
      shade.onclick = function (e) { if (e.target === shade) done(false); }; document.addEventListener("keydown", key);
      document.body.append(shade); no.focus();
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
  // brooksFieldList(input, list): hangs .field-list from the input's foot (fixed, so nothing moves), as tall as the room allows; arrows move, Enter picks, Escape closes.
  function fieldList(input, list) {
    var at = -1;
    function rows() { return list.querySelectorAll(".field-list-row"); }
    function place() {
      var r = input.getBoundingClientRect(), room = window.innerHeight - r.bottom - 16;
      list.style.left = r.left + "px"; list.style.top = r.bottom + 4 + "px"; list.style.width = r.width + "px"; list.style.maxHeight = Math.max(132, Math.min(320, room)) + "px";
      list.style.visibility = r.bottom < 0 || r.top > window.innerHeight ? "hidden" : "";
    }
    function mark() { rows().forEach(function (b, i) { b.setAttribute("aria-selected", String(i === at)); if (i === at) b.scrollIntoView({ block: "nearest" }); }); }
    function open() { list.hidden = false; at = -1; place(); input.setAttribute("aria-expanded", "true"); }
    function shut() { list.hidden = true; input.setAttribute("aria-expanded", "false"); }
    input.setAttribute("role", "combobox"); input.setAttribute("aria-autocomplete", "list");
    input.addEventListener("keydown", function (e) {
      var n = rows().length;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (list.hidden) open(); if (n) { at = (at + (e.key === "ArrowDown" ? 1 : n - 1)) % n; mark(); } }
      else if (e.key === "Enter" && !list.hidden && at >= 0) { e.preventDefault(); rows()[at].click(); }
      else if (e.key === "Escape") shut();
    });
    window.addEventListener("scroll", function () { if (!list.hidden) place(); }, true); window.addEventListener("resize", function () { if (!list.hidden) place(); });
    return { open: open, close: shut, place: place };
  }
  g.brooksSheet = sheet; g.brooksBusy = busy; g.brooksFieldList = fieldList;
  g.brooksProgress = progress; g.brooksCopy = copy; g.brooksConfirm = confirmDialog;
})(typeof globalThis !== "undefined" ? globalThis : this);

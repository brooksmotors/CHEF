/* Feedbackknop voor elk scherm van Chef (ingelogd). Tik: screenshot van het scherm, omcirkel met je vinger
   waar het over gaat, schrijf kort wat er is en verstuur. "Mijn feedback" toont de status: nieuw, opgepakt, opgelost.
   Eigen script, alleen op de server-versie. De knoppen, het veld en het venster zijn de gedeelde blokken; het tekenscherm
   (.mark-*) staat in app.css. modern-screenshot (/vendor) laadt pas bij de eerste tik. */
(function () {
  'use strict';
  if (window.__chfb) return; window.__chfb = 1;
  var D = document, W = window;
  var ST = { nieuw: ['Nieuw', ''], opgepakt: ['Opgepakt', 'badge-warning'], opgelost: ['Opgelost', 'badge-success'] };
  var IC = {
    msg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>'
  };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ago = function (t) { var m = (Date.now() - new Date(t)) / 6e4; return m < 2 ? 'net' : m < 60 ? Math.round(m) + ' min geleden' : m < 1440 ? Math.round(m / 60) + ' uur geleden' : Math.round(m / 1440) === 1 ? 'gisteren' : Math.round(m / 1440) + ' dagen geleden'; };
  function api(method, url, body) {
    // Elke POST als JSON, ook zonder inhoud: de server weigert anders (415, bescherming tegen CSRF).
    var post = method !== 'GET';
    return fetch(url, { method: method, credentials: 'same-origin', headers: post ? { 'Content-Type': 'application/json' } : {}, body: post ? JSON.stringify(body || {}) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || j.message || 'Dat lukte niet.'); return j; }); });
  }

  var btn, unseen = 0;
  function setDot() { btn.innerHTML = IC.msg + (unseen ? '<i aria-hidden="true"></i>' : ''); btn.setAttribute('aria-label', 'Feedback geven' + (unseen ? ' (' + unseen + ' update' + (unseen > 1 ? 's' : '') + ')' : '')); }

  // Nooit over een knop: het lipje schuift naar de vrije plek die het dichtst bij het midden ligt. Op de telefoon is het een
  // smalle greep in de marge; het tikvlak is 24 px breed waar dat vrij is, anders precies de marge (16 px).
  var later;
  function dodge() {
    if (!btn.offsetWidth) return;
    var w = btn.offsetWidth, h = btn.offsetHeight + 12, vw = W.innerWidth, vh = W.innerHeight, mid = (vh - h) / 2, all = [];
    Array.prototype.forEach.call(D.querySelectorAll('button,a[href],input,textarea,select,label,[role=button]'), function (e) {
      var q = e.getBoundingClientRect();
      if (e !== btn && q.width && q.height && q.left < vw && q.right > vw - 24 && q.bottom > 0 && q.top < vh) all.push(q);
    });
    var free = function (reach) {
      var hit = all.filter(function (q) { return q.right > vw - reach + 0.5; }), spots = [mid];
      hit.forEach(function (q) { spots.push(q.bottom + 1, q.top - h - 1); });
      return spots.filter(function (t) { return t >= vh * 0.12 && t + h <= vh * 0.86 && hit.every(function (q) { return t + h <= q.top || t >= q.bottom; }); })
        .sort(function (x, y) { return Math.abs(x - mid) - Math.abs(y - mid); })[0];
    };
    var reach = Math.max(24, w), top = free(reach);
    if (top === undefined && w < 16) top = free(reach = 16);
    if (top === undefined) { reach = w; top = mid; }
    btn.style.setProperty('--reach', w - reach + 'px'); btn.style.top = Math.round(top + 6) + 'px'; btn.style.marginTop = '0';
  }
  function soon() { clearTimeout(later); later = setTimeout(dodge, 120); }

  // Screenshot via modern-screenshot (tekent de pagina met de browser zelf, dus alle CSS klopt). Alleen het zichtbare deel:
  // de body schuift omhoog met de scrollpositie, vaste balken (tabbalk, kopbalk) blijven waar ze staan.
  function loadLib() {
    if (W.modernScreenshot) return Promise.resolve(W.modernScreenshot);
    return new Promise(function (ok, no) { var s = D.createElement('script'); s.src = '/vendor/modern-screenshot.js'; s.onload = function () { ok(W.modernScreenshot); }; s.onerror = no; D.head.appendChild(s); });
  }
  function pageBg() {
    var a = getComputedStyle(D.body).backgroundColor, b = getComputedStyle(D.documentElement).backgroundColor, none = 'rgba(0, 0, 0, 0)';
    return a && a !== none ? a : b;
  }
  // Plaatjes buiten beeld doen niet mee: lazy-plaatjes onder de vouw laden nooit, en dan wacht de screenshot tot de time-out
  // (4 s per keer) en haalt daarna alsnog elke foto van de pagina op. Ze krijgen even een leeg pixel en daarna hun eigen bron terug.
  var BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  function hideOffscreen() {
    var vw = W.innerWidth, vh = W.innerHeight, back = [];
    Array.prototype.forEach.call(D.body.querySelectorAll('img'), function (im) {
      var r = im.getBoundingClientRect();
      if (r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw && r.width && r.height) return;
      im.setAttribute('data-chfb-off', '1');
      if (!im.complete) { back.push([im, im.getAttribute('src'), im.getAttribute('srcset'), im.getAttribute('loading')]); im.removeAttribute('srcset'); im.loading = 'eager'; im.src = BLANK; }
    });
    return function () {
      back.forEach(function (b) { if (b[3] != null) b[0].setAttribute('loading', b[3]); else b[0].removeAttribute('loading'); b[0].src = b[1] || ''; if (b[2] != null) b[0].setAttribute('srcset', b[2]); });
      Array.prototype.forEach.call(D.body.querySelectorAll('img[data-chfb-off]'), function (im) { im.removeAttribute('data-chfb-off'); });
    };
  }
  // Doorzichtige stukken (glazen kopbalk, ruimte tussen kaarten) krijgen de achtergrond van de pagina, anders worden ze zwart.
  function opaque(c, bg) {
    var o = D.createElement('canvas'); o.width = c.width; o.height = c.height;
    var g = o.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, o.width, o.height); g.drawImage(c, 0, 0); return o;
  }
  function capture() {
    var dpr = Math.min(2, W.devicePixelRatio || 1), b = D.body, cs = getComputedStyle(b), bg = pageBg(), restore = function () {};
    var job = loadLib().then(function (ms) {
      restore = hideOffscreen();
      return ms.domToCanvas(b, { width: W.innerWidth, height: W.innerHeight, scale: dpr, backgroundColor: bg, timeout: 4000,
        // De app scrollt binnen eigen vakken (.screen, huispagina), niet het venster: zonder dit toont de screenshot altijd de bovenkant.
        features: { restoreScrollPosition: true },
        // Een foto die niet op te halen is (andere site zonder toestemming) wordt leeg in plaats van een kapot plaatje.
        fetch: { placeholderImage: BLANK },
        onCloneEachNode: function (el) { if (el.nodeType === 1 && el.tagName === 'IMG' && el.hasAttribute('data-chfb-off')) { el.removeAttribute('srcset'); el.src = BLANK; } },
        style: { marginTop: (parseFloat(cs.marginTop) || 0) - W.scrollY + 'px', marginLeft: (parseFloat(cs.marginLeft) || 0) - W.scrollX + 'px' },
        // Verborgen schermen (andere tabbladen) niet meekopiëren: ze zijn niet te zien en maken het alleen trager.
        filter: function (el) { return !(el === btn || el.hidden || (el.classList && el.classList.contains('mark'))); } });
    }).then(function (c) { restore(); return opaque(c, bg); }, function (e) { restore(); throw e; });
    var timeout = new Promise(function (ok) { setTimeout(function () { ok(null); }, 9000); });
    return Promise.race([job, timeout]).catch(function (e) { console.log('feedback screenshot mislukt', e && e.message); return null; });
  }

  // ---------- Feedback geven ----------
  function open() {
    btn.style.visibility = 'hidden';
    var ctx = { page: location.pathname + location.search + location.hash, title: D.title };
    var root = D.createElement('div'); root.className = 'mark'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Feedback geven');
    root.innerHTML = '<div class="mark-stage"><div class="mark-wait" role="status">Foto van het scherm maken…</div></div>';
    D.body.appendChild(root);
    var prevOverflow = D.documentElement.style.overflow; D.documentElement.style.overflow = 'hidden';
    function key(e) { if (e.key === 'Escape') close(); }
    function close() { D.removeEventListener('keydown', key); root.remove(); D.documentElement.style.overflow = prevOverflow; btn.style.visibility = ''; btn.focus({ preventScroll: true }); }
    D.addEventListener('keydown', key);
    capture().then(function (shot) {
      if (!root.isConnected) return;
      var stage = root.querySelector('.mark-stage');
      stage.innerHTML = '';
      var cv = null, strokes = [], cur = null, dpr = Math.min(2, W.devicePixelRatio || 1), undo = null, pen = getComputedStyle(D.documentElement).getPropertyValue('--danger').trim();
      function redraw() {
        if (undo) undo.style.visibility = strokes.length ? 'visible' : 'hidden';
        if (!cv) return;
        var g = cv.getContext('2d');
        g.clearRect(0, 0, cv.width, cv.height); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = pen; g.lineWidth = 4.5 * dpr;
        strokes.forEach(function (s) { g.beginPath(); s.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); if (s.length === 1) g.lineTo(s[0][0] + 0.1, s[0][1]); g.stroke(); });
      }
      if (shot) {
        var img = new Image(); img.alt = 'Foto van dit scherm'; img.src = shot.toDataURL('image/png'); stage.appendChild(img);
        cv = D.createElement('canvas'); cv.width = Math.round(W.innerWidth * dpr); cv.height = Math.round(W.innerHeight * dpr); stage.appendChild(cv);
        var pt = function (e) { var r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * cv.width, (e.clientY - r.top) / r.height * cv.height]; };
        cv.addEventListener('pointerdown', function (e) { e.preventDefault(); cv.setPointerCapture(e.pointerId); cur = [pt(e)]; strokes.push(cur); root.classList.add('is-drawing'); redraw(); });
        cv.addEventListener('pointermove', function (e) { if (!cur) return; cur.push(pt(e)); redraw(); });
        var end = function () { if (!cur) return; cur = null; root.classList.remove('is-drawing'); };
        cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
      }
      var top = D.createElement('div'); top.className = 'mark-top';
      top.innerHTML = '<button class="round-btn round-bar" type="button" data-x aria-label="Annuleer" title="Annuleer">' + IC.x + '</button>' + (shot ? '<span class="mark-tip">Omcirkel waar het over gaat</span>' : '') +
        '<button class="round-btn round-bar" type="button" data-u aria-label="Laatste streep weg" title="Laatste streep weg">' + IC.undo + '</button>';
      root.appendChild(top);
      undo = top.querySelector('[data-u]');
      undo.onclick = function () { strokes.pop(); redraw(); };
      top.querySelector('[data-x]').onclick = close;
      var sh = D.createElement('form'); sh.className = 'mark-panel';
      sh.innerHTML = '<label class="labelled"><span>Wat klopt er niet, of wat kan beter?</span><textarea class="field" rows="2"></textarea></label><p class="form-error" role="alert"></p>' +
        '<div class="mark-acts"><button class="btn btn-accent" type="button" data-m>Mijn feedback' + (unseen ? ' (' + unseen + ')' : '') + '</button><button class="btn btn-primary" data-s>Verstuur</button></div>';
      root.appendChild(sh);
      sh.querySelector('[data-m]').onclick = function () { close(); mineSheet(); };
      var send = sh.querySelector('[data-s]'), ta = sh.querySelector('textarea'), err = sh.querySelector('.form-error');
      try { ta.value = localStorage.getItem('rb_feedback') || ''; } catch (e) { /* prive */ } // half geschreven blijft staan tot het verstuurd is
      ta.oninput = function () { keepText(ta.value); };
      sh.onsubmit = function (e) {
        e.preventDefault();
        var body = ta.value.trim();
        if (!body && !strokes.length) { err.textContent = 'Schrijf iets op of omcirkel iets.'; ta.focus(); return; }
        send.disabled = true; send.textContent = 'Versturen…'; err.textContent = '';
        api('POST', '/api/feedback', { body: body, page: ctx.page, section: ctx.title, shot: shot ? compose(shot, cv) : null })
          .then(function () { keepText(''); close(); W.chToast('Feedback verstuurd ✓', { action: 'Bekijk', run: mineSheet }); })
          .catch(function (ex) { send.disabled = false; send.textContent = 'Verstuur'; err.textContent = ex.message; });
      };
      redraw();
    });
  }
  function keepText(t) { try { if (t.trim()) localStorage.setItem('rb_feedback', t); else localStorage.removeItem('rb_feedback'); } catch (e) { /* prive */ } }
  // Screenshot + tekening samen, verkleind tot max 1000 px breed, als JPEG.
  function compose(shot, cv) {
    var scale = Math.min(1, 1000 / shot.width), out = D.createElement('canvas');
    out.width = Math.round(shot.width * scale); out.height = Math.round(shot.height * scale);
    var g = out.getContext('2d'); g.fillStyle = pageBg(); g.fillRect(0, 0, out.width, out.height); g.drawImage(shot, 0, 0, out.width, out.height); if (cv) g.drawImage(cv, 0, 0, out.width, out.height);
    var q = 0.75, url = out.toDataURL('image/jpeg', q);
    while (url.length > 1900000 && q > 0.35) { q -= 0.15; url = out.toDataURL('image/jpeg', q); }
    return url;
  }
  // ---------- Mijn feedback (status) ----------
  function mineSheet() {
    var box = D.createElement('div'); box.innerHTML = '<p class="sheet-lead" role="status">Laden…</p>';
    var s = W.brooksSheet({ title: 'Mijn feedback', content: box, close: 'Klaar' });
    api('GET', '/api/feedback/mine').then(function (r) {
      var items = r.items || []; unseen = 0; setDot();
      box.innerHTML = (items.length ? '' : '<p class="sheet-lead">Nog geen feedback.</p>') +
        (items.length ? '<div class="group">' + items.map(function (x) {
          var st = ST[x.status] || [x.status, ''];
          return '<div class="set-row is-plain"><div class="set-text"><span class="badge ' + st[1] + '">' + esc(st[0]) + '</span><span class="set-sub mark-when">' + esc(ago(x.created_at)) + '</span><p class="idea-pitch">' + esc(x.body) + '</p></div></div>';
        }).join('') + '</div>' : '') + '<button class="btn btn-primary wide" type="button" data-n>Nieuwe feedback</button>';
      box.querySelector('[data-n]').onclick = function () { s.close(); setTimeout(open, 320); };
    }).catch(function (e) { box.firstChild.textContent = e.message; });
  }

  function init() {
    api('GET', '/api/feedback/mine').then(function (r) {
      unseen = r.unseen || 0;
      btn = D.createElement('button'); btn.className = 'mark-tab'; btn.type = 'button'; btn.title = 'Feedback';
      setDot(); btn.onclick = open; D.body.appendChild(btn);
      dodge(); W.addEventListener('resize', soon); D.addEventListener('scroll', soon, { capture: true, passive: true });
      new MutationObserver(soon).observe(D.body, { childList: true, subtree: true });
      W.chFeedback = { open: open, mine: mineSheet };
      if (/[?&]feedback=1/.test(location.search)) mineSheet();
    }).catch(function () { /* niet ingelogd: geen knop */ });
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', init); else init();
})();

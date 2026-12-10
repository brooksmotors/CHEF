/* Feedbackknop voor elk scherm van Chef (ingelogd). Tik: screenshot van het scherm, omcirkel met je vinger
   waar het over gaat, schrijf kort wat er is en verstuur. "Mijn feedback" toont de status: nieuw, opgepakt, opgelost.
   Zelfstandig script: geen afhankelijkheden behalve modern-screenshot (/vendor, pas geladen bij de eerste tik). */
(function () {
  'use strict';
  if (window.__chfb) return; window.__chfb = 1;
  var D = document, W = window;
  var ST = { nieuw: 'Nieuw', opgepakt: 'Opgepakt', opgelost: 'Opgelost' };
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

  var css = '' +
    '#chfb-btn{position:fixed;right:0;top:50%;margin-top:-26px;z-index:2147482000;width:26px;height:52px;padding:0;border-radius:var(--radius-card,14px) 0 0 var(--radius-card,14px);border:1px solid rgba(20,33,26,.12);border-right:0;background:rgba(255,255,255,.9);' +
    '-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);color:var(--stone,#6e6e73);display:grid;place-items:center;box-shadow:0 2px 10px rgba(20,33,26,.12);cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .2s;transform-origin:100% 50%}' +
    '#chfb-btn::before{content:"";position:absolute;inset:-6px 0 -6px -12px}' +
    '#chfb-btn:active{transform:scale(.9)}#chfb-btn svg{width:16px;height:16px;display:block}' +
    '#chfb-btn i{position:absolute;top:-4px;left:-4px;width:10px;height:10px;border-radius:50%;background:#FF3B30;border:2px solid var(--paper,#fff)}' +
    '.chfb{position:fixed;inset:0;z-index:2147483000;font:15px/1.4 -apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,sans-serif;color:var(--ink,#1d1d1f);-webkit-text-size-adjust:100%}' +
    '.chfb *{box-sizing:border-box}' +
    '.chfb .chfb-stage{position:absolute;inset:0;background:#000;animation:chfbIn .25s ease}' +
    '.chfb .chfb-stage img,.chfb .chfb-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}' +
    '.chfb .chfb-stage img{transform:scale(.94);border-radius:var(--radius-card,14px);opacity:.96}.chfb .chfb-stage canvas{transform:scale(.94);touch-action:none;cursor:crosshair}' +
    '.chfb .chfb-top{position:absolute;left:0;right:0;top:0;padding:calc(env(safe-area-inset-top,0px) + 10px) 12px 10px;display:flex;gap:8px;align-items:center;justify-content:space-between;transition:opacity .2s}' +
    '.chfb .chfb-hint{background:rgba(20,33,26,.78);color:#fff;border-radius:99px;padding:7px 12px;font-size:13px;font-weight:600;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}' +
    '.chfb .chfb-ib{appearance:none;border:0;width:36px;height:36px;border-radius:50%;padding:0;display:grid;place-items:center;background:rgba(20,33,26,.78);color:#fff;cursor:pointer;flex:none}.chfb .chfb-ib svg{width:18px;height:18px;display:block}' +
    '.chfb .chfb-sheet{position:absolute;left:0;right:0;bottom:0;background:var(--paper,#fff);border-radius:var(--radius-tile, 18px) var(--radius-tile, 18px) 0 0;padding:8px 16px calc(env(safe-area-inset-bottom,0px) + 14px);box-shadow:0 -8px 30px rgba(0,0,0,.25);max-width:640px;margin:0 auto;transition:transform .25s ease,opacity .2s;animation:chfbUp .3s ease}' +
    '.chfb .chfb-grab{display:block;width:100%;height:20px;border:0;background:none;padding:0;cursor:pointer}.chfb .chfb-grab:before{content:"";display:block;width:38px;height:5px;border-radius:var(--radius-sm, 4px);background:rgba(20,33,26,.2);margin:4px auto 0}' +
    '.chfb.chfb-min .chfb-sheet{transform:translateY(calc(100% - 44px))}' +
    '.chfb.chfb-drawing .chfb-sheet,.chfb.chfb-drawing .chfb-top{opacity:.12;pointer-events:none}' +
    '.chfb h2{font-size:20px;letter-spacing:-.01em;margin:2px 0 4px}.chfb .chfb-mut{color:var(--stone,#6e6e73);font-size:13px;margin:0 0 10px}' +
    '.chfb textarea{width:100%;min-height:76px;border:1px solid rgba(20,33,26,.14);border-radius:var(--radius-card, 14px);padding:10px 12px;font:inherit;font-size:16px;background:var(--paper,#fff);color:inherit;resize:vertical}' +
    '.chfb .chfb-row{display:flex;gap:10px;align-items:center;margin-top:12px}' +
    '.chfb .chfb-pri{appearance:none;border:0;flex:1;margin:0;text-align:center;display:block;height:46px;border-radius:var(--radius-card, 14px);background:var(--accent,#d4481a);color:#fff;font:inherit;font-weight:600;font-size:16px;cursor:pointer}.chfb .chfb-pri:disabled{opacity:.5}' +
    '.chfb .chfb-lnk{appearance:none;border:0;background:none;color:var(--accent,#d4481a);font:inherit;font-weight:600;padding:8px 4px;cursor:pointer;white-space:nowrap}' +
    '.chfb .chfb-lnk b{display:inline-grid;place-items:center;min-width:18px;height:18px;border-radius:var(--radius-lg, 8px);background:#FF3B30;color:#fff;font-size:11px;padding:0 5px;margin-left:4px;vertical-align:1px}' +
    '.chfb .chfb-back{position:absolute;inset:0;background:rgba(0,0,0,.35);animation:chfbIn .2s ease}' +
    '.chfb .chfb-list{max-height:62vh;overflow:auto;margin:4px -4px 0;padding:0 4px;-webkit-overflow-scrolling:touch}' +
    '.chfb .chfb-it{display:flex;gap:12px;padding:12px 0;border-top:1px solid rgba(20,33,26,.08)}.chfb .chfb-it:first-child{border-top:0}' +
    '.chfb .chfb-it img{width:52px;height:80px;object-fit:cover;object-position:top;border-radius:var(--radius-lg,8px);border:1px solid rgba(20,33,26,.1);flex:none;background:#eee}' +
    '.chfb .chfb-it p{margin:2px 0;word-break:break-word}.chfb .chfb-it small{color:var(--stone,#6e6e73);font-size:12px}' +
    '.chfb .chfb-rep{background:rgba(23,102,60,.08);border-radius:var(--radius-field,10px);padding:8px 10px;margin-top:6px;font-size:14px}' +
    '.chfb .chfb-pill{display:inline-block;font-size:12px;font-weight:600;padding:2px 9px;border-radius:99px;margin-right:6px}' +
    '.chfb .chfb-pill.chfb-nieuw{background:rgba(20,33,26,.08);color:var(--stone,#6e6e73)}.chfb .chfb-pill.chfb-opgepakt{background:rgba(214,138,0,.18);color:#8A5000}.chfb .chfb-pill.chfb-opgelost{background:rgba(18,130,70,.16);color:#0E6B39}' +
    '.chfb .chfb-new{width:8px;height:8px;border-radius:50%;background:#FF3B30;display:inline-block;margin-left:6px;vertical-align:1px}' +
    '.chfb .chfb-toast{position:absolute;left:50%;top:calc(env(safe-area-inset-top,0px) + 16px);transform:translateX(-50%);background:var(--ink,#1d1d1f);color:#fff;border-radius:99px;padding:9px 16px;font-weight:600;font-size:14px}' +
    '.chfb .chfb-spin{position:absolute;inset:0;display:grid;place-items:center;color:#fff;font-weight:600;background:rgba(0,0,0,.25)}' +
    '@keyframes chfbIn{from{opacity:0}}@keyframes chfbUp{from{transform:translateY(40px);opacity:0}}' +
    '@media (prefers-reduced-motion:reduce){.chfb *{animation:none!important;transition:none!important}}';

  var btn, unseen = 0;
  function place() {
    // Niet over een volledig scherm met eigen knoppen onderin (introductie, sheets van de app).
    // Ook niet over een sheet van het woningdossier (div.scrim direct in body).
    var sr = D.getElementById('sheet-root'), cover = !!(sr && sr.children.length);
    btn.style.display = cover ? 'none' : '';
    // Een smal lipje tegen de rechterrand, halverwege het scherm: daar staat nooit een score, knop of invoerbalk.
    // Op een breed scherm staat de app in een kader: het lipje hangt dan aan de rand van dat kader.
    var fr = D.querySelector('.device'), r = fr && fr.getBoundingClientRect();
    btn.style.right = r && r.width && r.right < W.innerWidth - 1 ? Math.round(W.innerWidth - r.right) + 'px' : '0';
  }
  function setDot() { btn.innerHTML = IC.msg + (unseen ? '<i aria-hidden="true"></i>' : ''); btn.setAttribute('aria-label', 'Feedback geven' + (unseen ? ' (' + unseen + ' update' + (unseen > 1 ? 's' : '') + ')' : '')); }

  // Screenshot via modern-screenshot (tekent de pagina met de browser zelf, dus alle CSS klopt). Alleen het zichtbare deel:
  // de body schuift omhoog met de scrollpositie, vaste balken (tabbalk, kopbalk) blijven waar ze staan.
  function loadLib() {
    if (W.modernScreenshot) return Promise.resolve(W.modernScreenshot);
    return new Promise(function (ok, no) { var s = D.createElement('script'); s.src = '/vendor/modern-screenshot.js'; s.onload = function () { ok(W.modernScreenshot); }; s.onerror = no; D.head.appendChild(s); });
  }
  function pageBg() {
    var a = getComputedStyle(D.body).backgroundColor, b = getComputedStyle(D.documentElement).backgroundColor, none = 'rgba(0, 0, 0, 0)';
    return a && a !== none ? a : b && b !== none ? b : 'var(--paper,#fff)';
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
        filter: function (el) { return !(el.id === 'chfb-btn' || el.hidden || (el.classList && el.classList.contains('chfb'))); } });
    }).then(function (c) { restore(); return opaque(c, bg); }, function (e) { restore(); throw e; });
    var timeout = new Promise(function (ok) { setTimeout(function () { ok(null); }, 9000); });
    return Promise.race([job, timeout]).catch(function (e) { console.log('feedback screenshot mislukt', e && e.message); return null; });
  }

  // ---------- Feedback geven ----------
  function open() {
    btn.style.visibility = 'hidden';
    var ctx = { page: location.pathname + location.search + location.hash, title: D.title };
    var root = D.createElement('div'); root.className = 'chfb'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Feedback geven');
    root.innerHTML = '<div class="chfb-stage"><div class="chfb-spin">Screenshot maken…</div></div>';
    D.body.appendChild(root);
    var prevOverflow = D.documentElement.style.overflow; D.documentElement.style.overflow = 'hidden';
    function close() { root.remove(); D.documentElement.style.overflow = prevOverflow; btn.style.visibility = ''; }
    capture().then(function (shot) {
      var stage = root.querySelector('.chfb-stage');
      stage.innerHTML = '';
      var cv = null, strokes = [], cur = null, dpr = Math.min(2, W.devicePixelRatio || 1), undo = null;
      function redraw() {
        if (undo) undo.style.visibility = strokes.length ? 'visible' : 'hidden';
        if (!cv) return;
        var g = cv.getContext('2d');
        g.clearRect(0, 0, cv.width, cv.height); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#FF3B30'; g.lineWidth = 4.5 * dpr;
        strokes.forEach(function (s) { g.beginPath(); s.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); if (s.length === 1) g.lineTo(s[0][0] + 0.1, s[0][1]); g.stroke(); });
      }
      if (shot) {
        var img = new Image(); img.alt = 'Screenshot van dit scherm'; img.src = shot.toDataURL('image/png'); img.style.background = pageBg(); stage.appendChild(img);
        cv = D.createElement('canvas'); cv.width = Math.round(W.innerWidth * dpr); cv.height = Math.round(W.innerHeight * dpr); stage.appendChild(cv);
        var pt = function (e) { var r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * cv.width, (e.clientY - r.top) / r.height * cv.height]; };
        cv.addEventListener('pointerdown', function (e) { e.preventDefault(); cv.setPointerCapture(e.pointerId); cur = [pt(e)]; strokes.push(cur); root.classList.add('chfb-drawing'); redraw(); });
        cv.addEventListener('pointermove', function (e) { if (!cur) return; cur.push(pt(e)); redraw(); });
        var end = function () { if (!cur) return; cur = null; root.classList.remove('chfb-drawing'); };
        cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
      }
      var top = D.createElement('div'); top.className = 'chfb-top';
      top.innerHTML = '<button class="chfb-ib" type="button" data-x aria-label="Annuleren">' + IC.x + '</button>' + (shot ? '<span class="chfb-hint">Omcirkel waar het over gaat</span>' : '<span></span>') +
        '<button class="chfb-ib" type="button" data-u aria-label="Laatste streep weg" style="visibility:hidden">' + IC.undo + '</button>';
      root.appendChild(top);
      undo = top.querySelector('[data-u]');
      undo.onclick = function () { strokes.pop(); redraw(); };
      top.querySelector('[data-x]').onclick = close;
      var sh = D.createElement('div'); sh.className = 'chfb-sheet';
      sh.innerHTML = '<button class="chfb-grab" type="button" aria-label="Paneel in- of uitklappen"></button><h2>Feedback</h2><p class="chfb-mut">' + (shot ? 'Teken op het scherm, schrijf kort wat er is. ' : '') + 'Iedereen mag feedback geven; je ziet hier terug wat ermee gebeurt.</p>' +
        '<textarea id="chfb-t" placeholder="Wat klopt er niet, of wat kan beter?" aria-label="Je feedback"></textarea>' +
        '<div class="chfb-row"><button class="chfb-lnk" type="button" data-m>Mijn feedback' + (unseen ? '<b>' + unseen + '</b>' : '') + '</button><button class="chfb-pri" type="button" data-s>Versturen</button></div>';
      root.appendChild(sh);
      sh.querySelector('.chfb-grab').onclick = function () { root.classList.toggle('chfb-min'); };
      sh.querySelector('[data-m]').onclick = function () { close(); mineSheet(); };
      var send = sh.querySelector('[data-s]');
      send.onclick = function () {
        var body = sh.querySelector('textarea').value.trim();
        if (!body && !strokes.length) { sh.querySelector('textarea').focus(); return; }
        send.disabled = true; send.textContent = 'Versturen…';
        api('POST', '/api/feedback', { body: body, page: ctx.page, section: ctx.title, shot: shot ? compose(shot, cv) : null })
          .then(function (r) { close(); toast('Bedankt! Je ziet de status onder Mijn feedback.'); })
          .catch(function (e) { send.disabled = false; send.textContent = 'Versturen'; toast(e.message, root); });
      };
      redraw();
    });
  }
  // Screenshot + tekening samen, verkleind tot max 1000 px breed, als JPEG.
  function compose(shot, cv) {
    var scale = Math.min(1, 1000 / shot.width), out = D.createElement('canvas');
    out.width = Math.round(shot.width * scale); out.height = Math.round(shot.height * scale);
    var g = out.getContext('2d'); g.fillStyle = pageBg(); g.fillRect(0, 0, out.width, out.height); g.drawImage(shot, 0, 0, out.width, out.height); if (cv) g.drawImage(cv, 0, 0, out.width, out.height);
    var q = 0.75, url = out.toDataURL('image/jpeg', q);
    while (url.length > 1900000 && q > 0.35) { q -= 0.15; url = out.toDataURL('image/jpeg', q); }
    return url;
  }
  function toast(msg, inRoot) {
    var host = inRoot || D.createElement('div');
    if (!inRoot) { host.className = 'chfb'; host.style.pointerEvents = 'none'; host.style.inset = 'auto 0 auto 0'; D.body.appendChild(host); }
    var t = D.createElement('div'); t.className = 'chfb-toast'; t.setAttribute('role', 'status'); t.textContent = msg; host.appendChild(t);
    setTimeout(function () { if (inRoot) t.remove(); else host.remove(); }, 2600);
  }

  // ---------- Mijn feedback (status) ----------
  function mineSheet() {
    var root = D.createElement('div'); root.className = 'chfb'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Mijn feedback');
    root.innerHTML = '<div class="chfb-back"></div><div class="chfb-sheet"><button class="chfb-grab" type="button" aria-label="Sluiten"></button><h2>Mijn feedback</h2><p class="chfb-mut">Laden…</p></div>';
    D.body.appendChild(root);
    var close = function () { root.remove(); };
    root.querySelector('.chfb-back').onclick = close; root.querySelector('.chfb-grab').onclick = close;
    api('GET', '/api/feedback/mine').then(function (r) {
      var sh = root.querySelector('.chfb-sheet'), items = r.items || [];
      sh.innerHTML = '<button class="chfb-grab" type="button" aria-label="Sluiten"></button><h2>Mijn feedback</h2><p class="chfb-mut">' +
        (items.length ? 'Nieuw: nog niet bekeken. Opgepakt: we zijn ermee bezig. Opgelost: aangepast.' : 'Je hebt nog geen feedback gestuurd.') + '</p>' +
        '<div class="chfb-list">' + items.map(function (x) {
          return '<div class="chfb-it">' + '<div style="flex:1;min-width:0">' +
            '<span class="chfb-pill chfb-' + esc(x.status) + '">' + esc(ST[x.status] || x.status) + '</span><small>' + esc(ago(x.created_at)) + '</small>'  +
            '<p>' + esc(x.body) + '</p>' + '' + '</div></div>';
        }).join('') + '</div><div class="chfb-row"><button class="chfb-pri" type="button" data-n>Nieuwe feedback</button></div>';
      sh.querySelector('.chfb-grab').onclick = close;
      sh.querySelector('[data-n]').onclick = function () { close(); open(); };
          }).catch(function (e) { root.querySelector('.chfb-mut').textContent = e.message; });
  }

  function init() {
    api('GET', '/api/feedback/mine').then(function (r) {
      var st = D.createElement('style'); st.textContent = css; D.head.appendChild(st);
      unseen = r.unseen || 0;
      btn = D.createElement('button'); btn.id = 'chfb-btn'; btn.type = 'button'; btn.title = 'Feedback';
      setDot(); btn.onclick = open; D.body.appendChild(btn); place();
      W.addEventListener('resize', place); setInterval(place, 700);
      W.chFeedback = { open: open, mine: mineSheet };
      if (/[?&]feedback=1/.test(location.search)) mineSheet();
    }).catch(function () { /* niet ingelogd: geen knop */ });
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', init); else init();
})();

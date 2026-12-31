(function () {
  'use strict';
  var E = window.PGEngine, LEVELS = window.PG_LEVELS, PREVIEWS = window.PG_PREVIEWS || [], ALL = LEVELS.concat(PREVIEWS);
  var $ = function (id) { return document.getElementById(id); };
  var REASONS = {
    mismatch: "The bottom flower has to match the flower it joins. (Orders only take their pattern.)",
    hiddenHandle: "That's a mystery bud. It blooms when nothing is below it.",
    notEnoughSpace: "That bunch won't fit there.", sameCord: "", emptyHandle: "", noSuchCord: ""
  };
  // Test hook: ?speed=0.08 plays every animation 12x faster.
  var SPD = parseFloat(new URLSearchParams(location.search).get('speed')) || 1;
  document.documentElement.style.setProperty('--spd', SPD);
  function T(ms) { return ms * SPD; }

  // ---- save (localStorage; the native app uses SaveData + iCloud) ----
  var SAVE_KEY = 'petalgarland-web-preview-v1';
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function loadSave() {
    var s; try { s = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) {}
    s = s || { stars: {}, inv: { undos: 10, hints: 3, spools: 1 }, refill: null, cleared: 0 };
    if (s.refill !== today()) {            // daily refill up to 10 undos / 3 hints / 1 spool, keeping any surplus
      s.inv.undos = Math.max(s.inv.undos, 10); s.inv.hints = Math.max(s.inv.hints, 3); if (!(s.purchases && (s.purchases.permanent || s.purchases.supporter))) s.inv.spools = Math.max(s.inv.spools, 1);
      s.refill = today();
    }
    return s;
  }
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
  var save = loadSave(); save.purchases = save.purchases || { starter: false, permanent: false, supporter: false, packs: 0 }; save.sets = save.sets || { par: {}, nu: {}, ns: {}, species: {} }; save.sets.thanks = save.sets.thanks || {}; save.blooms = save.blooms || 0; save.bonus = save.bonus || { done: {}, seeds: 0 }; save.garden = save.garden || { seeds: 0, planted: 0, plots: [] }; if (save.bonus.seeds) { save.garden.seeds += save.bonus.seeds; save.bonus.seeds = 0; } save.weekly = save.weekly || { done: {}, count: 0 }; save.endless = save.endless || { best: 0, run: 0 }; save.daily = save.daily || { last: null, current: 0, best: 0, freezes: 0, played: 0, secrets: 0, seen: {} }; persist();

  // ---- state ----
  var game = null, sel = null, drag = null, hintTimer = null, strandTimer = null, toastT;
  var beeRun = 0;
  var pendingHide = {}, override = {};       // override[slot] = rope that is mid-completion (still drawn until it flies away)
  var epoch = 0, busy = 0, winShown = false;
  var placardItems = [], placardReserved = 0, combo = 0, lastDoneMove = -99, maxCombo = 0, levelStart = Date.now();
  var pitch = 50, flSize = 42;
  var THEMES = ['blush', 'cocoa', 'sky', 'pine'], SWATCH = { blush: '#f0a0b0', cocoa: '#7a4c34', sky: '#8fb4e3', pine: '#7fa186' };
  // Rope colour = the colour of its spool (sampled from the spool art).
  // Pot colours (sampled from the pot art); the rope hanging under a pot is recoloured to match.
  var POT_HEX = {"rose": "#d22b2e", "daisy": "#e4d2b2", "sunflower": "#eca404", "tulip": "#ee576d", "lavender": "#9762c0", "marigold": "#ef6e09", "iris": "#625bc7", "cherry": "#ea7e88", "protea": "#f35d46", "orchid": "#ca2f76", "peony": "#e84e73", "trumpet": "#d8c096", "white-blank": "#eee8e0", "grey-plain": "#898888", "gold-heart": "#d88b02", "terracotta": "#d06124"};
  var PLAIN_COL = POT_HEX['grey-plain'], BONUS_COL = POT_HEX['white-blank'], ORDER_COL = POT_HEX['gold-heart'];
  var WORDS = ['Nice!', 'Great!', 'Excellent!', 'Amazing!', 'Incredible!'];

  var board = $('board'), layer = $('layer');
  function div(cls) { var d = document.createElement('div'); if (cls) d.className = cls; return d; }
  function art(name) { return (window.PG_ART && window.PG_ART[name]) || 'art/' + name + '.png'; }
  function img(src, cls) { var im = document.createElement('img'); im.src = src; if (cls) im.className = cls; return im; }
  // Hidden mystery buds show as a green bud; frozen flowers as the snowflake flower (species unknown until they thaw).
  function flowerArt(f, hidden, frozen, vine) { return vine ? art('pv-vine-lock') : frozen ? art('04-snowflake-flower') : (hidden ? art('04-bud-green') : art('04-flower-' + E.FLOWERS[f])); }
  function potKey(c) {
    if (c.kind === 'colored') return E.FLOWERS[c.target];
    return c.kind === 'order' ? 'gold-heart' : (c.kind === 'bonus' ? 'white-blank' : 'grey-plain');
  }
  function bqKey(item) { return item.kind === 'order' ? 'gold-heart-roses' : item.species !== undefined ? E.FLOWERS[item.species] : 'gold-heart-roses'; }
  function spoolArt(c) { return art('pv-pot-' + potKey(c)); }            // (kept name: the pot on the shelf)
  function cordColor(c) { return POT_HEX[potKey(c)]; }
  function mix(hex, t) {     // lighten towards white
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    function m(v) { return Math.round(v + (255 - v) * t); }
    return 'rgb(' + m(r) + ',' + m(g) + ',' + m(b) + ')';
  }
  function setRope(el, hex) { el.style.setProperty('--cc', hex); el.style.setProperty('--cc2', mix(hex, 0.38)); }
  function levelHasOrder(l) { return l.cords.concat(l.queue).some(function (c) { return c.kind === 'order'; }); }
  function later(ms, fn) { var ep = epoch; return setTimeout(function () { if (ep === epoch) fn(); }, T(ms)); }
  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  // Runs fn(t in 0..1) each frame for `ms`, stops silently if the level is reset meanwhile.
  function tween(ms, frame, done) {
    var ep = epoch, t0 = performance.now(), dur = Math.max(1, T(ms));
    (function step(now) {
      if (ep !== epoch) return;
      var t = Math.min(1, (now - t0) / dur); frame(t);
      if (t < 1) requestAnimationFrame(step); else if (done) done();
    })(t0);
  }

  // ---- particle canvas: trails + petal confetti ----
  var cv = $('fxc'), cx = cv.getContext('2d'), parts = [], looping = false;
  function sizeCanvas() { var d = window.devicePixelRatio || 1; cv.width = innerWidth * d; cv.height = innerHeight * d; cx.setTransform(d, 0, 0, d, 0, 0); }
  window.addEventListener('resize', sizeCanvas); sizeCanvas();
  function emitTrail(x, y, col) {
    parts.push({ x: x + (Math.random() - 0.5) * 6, y: y + (Math.random() - 0.5) * 6, vx: (Math.random() - 0.5) * 0.5, vy: (Math.random() - 0.5) * 0.5, life: 1, decay: 0.045, r: 4 + Math.random() * 4, col: col, g: 0, rot: 0, vr: 0, petal: false });
    loop();
  }
  function emitConfetti(x, y, n) {
    var cols = ['#f48fb1', '#e53935', '#ffd54f', '#b39ddb', '#64b5f6', '#ffffff', '#ff8a65'];
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = 3 + Math.random() * 6;
      parts.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 4, life: 1, decay: 0.012 + Math.random() * 0.01, r: 5 + Math.random() * 4, col: cols[i % cols.length], g: 0.22, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, petal: true });
    }
    loop();
  }
  function emitLeaves(x, y, n) {
    var cols = ['#6aa84f', '#8bc34a', '#4e8f3a', '#a5d66b', '#f8bbd0'];
    for (var i = 0; i < n; i++) {
      var a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, sp = 2 + Math.random() * 4;
      parts.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1.5, life: 1, decay: 0.02 + Math.random() * 0.012, r: 4 + Math.random() * 3, col: cols[i % cols.length], g: 0.16, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.5, petal: true });
    }
    loop();
  }
  function loop() {
    if (looping) return; looping = true;
    (function step() {
      cx.clearRect(0, 0, innerWidth, innerHeight);
      for (var i = parts.length - 1; i >= 0; i--) {
        var p = parts[i]; p.x += p.vx; p.y += p.vy; p.vy += p.g; p.vx *= 0.985; p.life -= p.decay; p.rot += p.vr;
        if (p.life <= 0) { parts.splice(i, 1); continue; }
        cx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.4)); cx.fillStyle = p.col;
        cx.beginPath();
        if (p.petal) { cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.scale(1, 0.55); cx.arc(0, 0, p.r, 0, 7); cx.restore(); }
        else cx.arc(p.x, p.y, p.r * p.life, 0, 7);
        cx.fill();
      }
      cx.globalAlpha = 1;
      if (parts.length) requestAnimationFrame(step); else { looping = false; cx.clearRect(0, 0, innerWidth, innerHeight); }
    })();
  }

  // ---- screens ----
  // Backdrops (Kelly): the painted Spring Cottage art is for Home, Map and the end card; the board gets a solid soft tint,
  // vignette edges and faint watermark graphics so the pots stay readable.
  function worldOf(id) { return id < 31 ? 1 : id < 61 ? 2 : id < 91 ? 3 : id < 121 ? 4 : id < 151 ? 5 : id < 181 ? 6 : id < 211 ? 7 : 8; }
  var TINT = { 1: ['#9fbc7c', '#3f5f33'], 2: ['#d8bb72', '#7d5a25'], 3: ['#d09a5e', '#6e3d1a'], 4: ['#86b0c4', '#2f566d'], 5: ['#d598ab', '#7a3f58'], 6: ['#d4896a', '#6e3820'], 7: ['#d9b46a', '#7a5520'], 8: ['#9a96d2', '#403a86'] };
  var wmUrl = null;
  function watermark() {
    if (wmUrl) return wmUrl;
    var cv = document.createElement('canvas'); cv.width = 390; cv.height = 844; var cx = cv.getContext('2d'), names = ['04-flower-rose', '04-flower-daisy', 'pv-pot-gold-heart', '04-bud-green', '04-flower-tulip', '04-flower-lavender'], ims = [], n = 0;
    function draw() { var r = 7; cx.globalAlpha = 0.075; for (var i = 0; i < 26; i++) { var im = ims[i % ims.length], x = (i * 97 + 31) % 340 + 20, y = (i * 151 + 53) % 780 + 25, w = 54 + (i * 13) % 26; cx.save(); cx.translate(x, y); cx.rotate(((i * 37) % 60 - 30) * Math.PI / 180); cx.drawImage(im, -w / 2, -w / 2, w, w * im.height / im.width); cx.restore(); } wmUrl = cv.toDataURL(); var b = $('bgb'); if (b) b.style.backgroundImage = bgbImage(); }
    names.forEach(function (nm, i) { var im = new Image(); im.onload = function () { ims[i] = im; if (++n === names.length) draw(); }; im.onerror = function () { ims[i] = im; if (++n === names.length) draw(); }; im.src = art(nm); });
    return null;
  }
  function bgbImage() { return 'radial-gradient(ellipse at 50% 46%, rgba(0,0,0,0) 52%, var(--vg) 100%)'; }
  function setBackdrop(screen, mode) {
    var paint = mode === 'paint' || screen === 'map' || screen === 'title', board = !paint && screen === 'game', on = save.backdrop !== false;
    var el = $('bgw'); el.style.backgroundImage = 'url(' + BG1 + ')'; el.classList.toggle('on', on && paint);
    var b = $('bgb'); if (board && on) { var id = game ? game.level.id : 1; if (id >= 9000) id = 1; var t = TINT[worldOf(id)]; b.style.backgroundColor = t[0]; b.style.setProperty('--vg', t[1] + 'cc'); b.style.backgroundImage = bgbImage(); }
    b.classList.toggle('on', board && on);
  }
  var BG1 = 'art/bg-w1.jpg';
  function show(id) { setBackdrop(id); ['title', 'game', 'levels', 'map', 'badges', 'shop', 'gift', 'daily', 'garden'].forEach(function (s) { $(s).classList.toggle('hidden', s !== id); }); }
  function buildLevels() {
    [['grid', LEVELS], ['grid2', PREVIEWS.filter(function (l) { return l.id < 50; })], ['grid4', PREVIEWS.filter(function (l) { return l.id >= 60 && l.id < 90; })], ['grid5', PREVIEWS.filter(function (l) { return l.id >= 120 && l.id < 150; })], ['grid6', PREVIEWS.filter(function (l) { return l.id >= 150; })], ['grid3', PREVIEWS.filter(function (l) { return l.id >= 90 && l.id < 120; })]].forEach(function (pair) {
      var g = $(pair[0]); g.innerHTML = '';
      pair[1].forEach(function (l) {
        var b = document.createElement('button'); b.className = levelHasOrder(l) ? 'ord' : '';
        var st = save.stars[l.id] || 0;
        b.innerHTML = l.id + '<small>' + '\u2605'.repeat(st) + '</small>';
        b.onclick = function () { start(l.id); };
        g.appendChild(b);
      });
    });
  }
  function firstOpen() { for (var i = 0; i < LEVELS.length; i++) if (!save.stars[LEVELS[i].id]) return LEVELS[i].id; return 1; }

  function abortAll() {                    // new level / undo: stop every running sequence and clear effects
    epoch++; busy = 0; override = {}; pendingHide = {}; parts.length = 0;
    Array.prototype.slice.call(layer.children).forEach(function (c) { if (c !== cv) c.remove(); });
    clearHint();
  }
  function start(id) {
    var lv = ALL.filter(function (l) { return l.id === id; })[0] || LEVELS[0];
    abortAll();
    game = new E.Game(lv); sel = null; winShown = false; placardItems = []; placardReserved = 0; undoneThisLevel = false; combo = 0; maxCombo = 0; levelStart = Date.now(); lastDoneMove = -99;
    $('win').classList.add('hidden'); $('banner').classList.add('hidden');
    show('game'); renderPlacard(); render({ intro: true }); checkStranded();
    if (!location.search.match(/speed/)) setTimeout(showCustomer, 700);
    if (!save.tutDone && lv.id === 1 && !location.search.match(/speed/)) setTimeout(function () { showTutorial(0); }, 900);
    try { history.replaceState(null, '', location.search + '#L' + lv.id); } catch (e) {}
  }

  // ---- placard (leather, dashed sockets; fabric flowers are sewn in as ropes complete) ----
  function socketFlower(item) { var f = div('bq'); f.appendChild(img(art('pv-bq-' + bqKey(item)))); return f; }
  var PL = window.PG_PLACARDS || {};
  function renderPlacard() {
    var total = game.state.total, box = $('sockets'); box.innerHTML = '';
    var k = Math.max(2, Math.min(7, total)), spec = PL[k], W = Math.min(innerWidth - 40, { 2: 150, 3: 185, 4: 230, 5: 270, 6: 310, 7: 330 }[k]);
    var pe = $('placard'); pe.style.width = W + 'px'; pe.style.height = Math.round(W * spec.size[1] / spec.size[0]) + 'px'; $('plImg').src = art('pv-placard-' + k);
    spec.boxes.forEach(function (bx, i) {
      var s = div('sock'); s.dataset.i = i; s.style.left = (bx[0] * 100) + '%'; s.style.top = (bx[1] * 100) + '%'; s.style.width = (bx[2] * 100) + '%'; s.style.height = (bx[3] * 100) + '%';
      if (placardItems[i]) s.appendChild(socketFlower(placardItems[i]));
      box.appendChild(s);
    });
    placardReserved = placardItems.filter(Boolean).length;
    updateTab();
  }
  function updateTab() { $('pTab').textContent = placardItems.filter(Boolean).length + '/' + game.state.total; }

  // ---- board ----
  function layoutFor(n, capMax) {
    var w = board.clientWidth, h = board.clientHeight;
    var maxCols = Math.max(1, Math.floor((w + 4) / 62)), rows = Math.ceil(n / maxCols), per = Math.ceil(n / rows);
    var rowH = (h - 6 - (rows - 1) * 10) / rows, H1 = 146 + capMax * 38;
    var uW = ((w + 4) / per - 4) / 62, uH = rowH / H1;
    var u = Math.max(0.55, Math.min(1.5, uW, uH));
    return { rows: rows, per: per, u: u, pitch: 38 * u, fl: Math.round(34 * u) };
  }
  var lay0 = { u: 1 };
  function buildCol(i, o) {
    o = o || {};
    var s = game.state, ov = override[i], c = ov ? ov.cord : s.slots[i];
    var col = div('col'); col.dataset.slot = i;
    if (!c) { col.style.visibility = 'hidden'; col.style.height = '1px'; return col; }
    if (ov) col.classList.add('completing');
    if (c.kind === 'order') {
      var pat = div('pat');
      c.pattern.forEach(function (f, k) { var im = img(flowerArt(f)); if (k < c.flowers.length && c.flowers[k] === f) im.className = 'on'; pat.appendChild(im); });
      col.appendChild(pat);
    }
    col.appendChild(img(spoolArt(c), 'spool'));
    var cord = div('cord'), key = potKey(c), u = lay0.u, tT = Math.round(52 * u + (c.capacity - 1) * pitch), tH = Math.round(26 * u * 161 / 62);
    cord.style.height = (tT + tH) + 'px';
    cord.appendChild(img(art('pv-peg-' + key), 'peg'));
    var rope = div('rope'); rope.style.top = Math.round(66 * u) + 'px'; rope.style.height = Math.max(0, tT + Math.round(12 * u) - Math.round(66 * u)) + 'px'; rope.style.backgroundImage = 'url(' + art('pv-rope-' + key) + ')'; cord.appendChild(rope);
    var tas = img(art('pv-tassel-' + key), 'tassel'); tas.style.top = tT + 'px'; cord.appendChild(tas);
    if (c.knot > 0) { var ks = c.flowers.length - c.knot <= 1 ? 'loose' : 'tight', kn = img(art('pv-kn-' + ks + '-' + key), 'knot ' + ks); kn.style.top = Math.round(33 * u + (c.knot - 1) * pitch + flSize / 2 + pitch / 2) + 'px'; kn.dataset.key = key; cord.appendChild(kn); }
    c.flowers.forEach(function (f, k) {
      var fl = div('fl'); fl.style.setProperty('--k', k); fl.dataset.slot = i; fl.dataset.idx = k;
      if (sel && sel.slot === i && k >= sel.idx) fl.classList.add('sel');
      if (pendingHide[i + ':' + k]) fl.classList.add('hide');
      var z = c.frozen[k] > 0, vn = c.frozen[k] >= 900, hd = !!c.hidden[k];
      fl.appendChild(img(flowerArt(f, hd, z, vn)));
      if (c.knot > 0 && k < c.knot) fl.classList.add('tied');
      if (vn) fl.classList.add('vine');
      else if (z) { fl.classList.add('frozen'); var cd = div('cd'); cd.textContent = c.frozen[k]; fl.appendChild(cd); }
      cord.appendChild(fl);
    });
    col.appendChild(cord);
    if (o.swing) col.classList.add('swing');
    if (o.intro) { col.classList.add('intro'); col.style.setProperty('--ci', o.ci || 0); col.style.setProperty('--d', (o.delay || 0) + 's'); }
    return col;
  }
  function render(o) {
    o = o || {};
    var s = game.state; board.innerHTML = '';
    var capMax = Math.max.apply(null, s.slots.map(function (c) { return c ? c.capacity : 0; }).concat(1));
    var lay = layoutFor(s.slots.length, capMax); lay0 = lay; pitch = lay.pitch; flSize = lay.fl;
    board.style.setProperty('--capMax', capMax); board.style.setProperty('--u', lay.u.toFixed(3)); board.style.setProperty('--pitch', pitch + 'px'); board.style.setProperty('--fl', flSize + 'px');
    var idx = 0, ci = 0;
    for (var r = 0; r < lay.rows; r++) {
      var row = div('brow'); row.appendChild(div('shelf'));
      for (var k = 0; k < lay.per && idx < s.slots.length; k++, idx++) {
        var introThis = o.intro || (o.introSlots && o.introSlots.indexOf(idx) >= 0);
        row.appendChild(buildCol(idx, { intro: introThis, ci: ci++, delay: o.delay }));
      }
      board.appendChild(row);
    }
    renderQueue(); updateHud();
  }
  function refreshCol(i, o) {
    var old = colEl(i); if (!old) return render();
    var nu = buildCol(i, o); old.replaceWith(nu); return nu;
  }
  function renderQueue() {
    var q = $('queue'); q.innerHTML = ''; var s = game.state;
    if (!s.queue.length) return;
    q.appendChild(document.createTextNode('Coming up: '));
    s.queue.forEach(function (c) { q.appendChild(img(spoolArt(c))); });
  }
  function updateHud() {
    var s = game.state;
    $('lvTitle').textContent = game.level.id === DAILY_ID ? 'Daily Bouquet' : game.level.id === WEEKLY_ID ? 'Weekly Garland' : game.level.id === ENDLESS_ID || game.level.id === BONUS_ID ? game.level.name : 'Level ' + game.level.id;
    $('lvSub').textContent = 'Moves ' + game.moves + ' \u00b7 Par ' + game.level.par;
    $('cUndo').textContent = save.inv.undos; $('cHint').textContent = save.inv.hints; $('cSpool').textContent = hasPerm() ? '\u221e' : save.inv.spools;
    $('undo').classList.toggle('off', !game.history.length || save.inv.undos <= 0);
    $('hint').classList.toggle('off', save.inv.hints <= 0);
    $('spool').classList.toggle('off', !E.canAddSpool(s) || (!hasPerm() && save.inv.spools <= 0));
  }
  function toast(msg) {
    if (!msg) return; var t = $('toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 2200);
  }
  function colEl(slot) { return document.querySelector('.col[data-slot="' + slot + '"]'); }
  function centres(slot, idx, n) {
    var out = [];
    for (var k = idx; k < idx + n; k++) {
      var el = document.querySelector('.fl[data-slot="' + slot + '"][data-idx="' + k + '"]');
      if (!el) return null;
      var r = el.getBoundingClientRect(); out.push({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    }
    return out;
  }

  // ---- physics: a bunch hangs from its first flower, sways, and is joined by a rope in its source colour ----
  // No rope above the top flower; a short tail hangs below the last one.
  function makeGhost(flowers, pos, ropeKey, hiddenFlags) {
    var g = { nodes: [], ropes: [], mode: 'hold', ptr: null, targets: null, done: null, t0: 0, raf: 0 };
    var N = g.nodes, i;
    flowers.forEach(function () {
      var r = div('gcord'); r.style.zIndex = 1; r.style.setProperty('--rw', (11.7 * lay0.u).toFixed(1) + 'px'); r.style.backgroundImage = 'url(' + art('pv-ropeh-' + (ropeKey || 'grey-plain')) + ')'; layer.appendChild(r); g.ropes.push(r);
    });
    flowers.forEach(function (f, i) {
      var el = div('gf'); el.style.zIndex = 100 - i; el.style.width = el.style.height = flSize + 'px';
      el.appendChild(img(flowerArt(f, hiddenFlags && hiddenFlags[i]))); layer.appendChild(el);
      N.push({ el: el, x: pos[i].x, y: pos[i].y, vx: 0, vy: 0, rot: 0 });
    });
    g.last = performance.now();
    // Hold / settle: the head follows the finger with a critically damped SmoothDamp (velocity-capped, no overshoot);
    // every other flower hangs at a fixed distance (the rope never stretches) and leans with a smoothed, overshoot-free angle.
    g.ang = []; for (i = 0; i <= N.length; i++) g.ang.push(0);
    function smoothDamp(cur, target, vel, dtS) {
      var st = 0.065, om = 2 / st, x = om * dtS, ex = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), maxC = 2600 * st;
      var ch = Math.max(-maxC, Math.min(maxC, cur - target)), tg = cur - ch, tmp = (vel + om * ch) * dtS;
      return { v: (vel - om * tmp) * ex, p: tg + (ch + tmp) * ex };
    }
    function frame(now) {
      var dt = Math.min(2.5, (now - g.last) / 16.67), dtS = Math.min(0.05, Math.max(0.001, (now - g.last) / 1000)); g.last = now;
      var n;
      if (g.mode === 'land') {
        for (i = 0; i < N.length; i++) {
          n = N[i];
          var lt = Math.max(0, Math.min(1, (now - g.t0) / g.dur)), le = 1 - Math.pow(1 - lt, 3.2);
          n.x = n.sx + (g.targets[i].x - n.sx) * le; n.y = n.sy + (g.targets[i].y - n.sy) * le; n.vx = n.vy = 0; n.rot = n.sr * (1 - le);
        }
      } else {
        var h = N[0], tx = g.mode === 'hold' ? g.ptr.x : g.targets[0].x, ty = g.mode === 'hold' ? g.ptr.y + 14 : g.targets[0].y;
        var rx0 = smoothDamp(h.x, tx, h.vx * 1000, dtS), ry0 = smoothDamp(h.y, ty, h.vy * 1000, dtS);
        h.x = rx0.p; h.y = ry0.p; h.vx = rx0.v / 1000; h.vy = ry0.v / 1000;
        var lean = g.mode === 'hold' ? Math.max(-0.45, Math.min(0.45, -h.vx * 1000 / 2200)) : 0;
        for (i = 1; i <= N.length; i++) {
          var ta = i === 1 ? lean : g.ang[i - 1];
          g.ang[i] += (ta - g.ang[i]) * (1 - Math.exp(-dtS / (0.04 + 0.012 * i)));
          if (i < N.length) { N[i].x = N[i - 1].x + pitch * Math.sin(g.ang[i]); N[i].y = N[i - 1].y + pitch * Math.cos(g.ang[i]); N[i].vx = N[i].vy = 0; }
        }
        for (i = 0; i < N.length; i++) N[i].rot = -g.ang[Math.min(N.length, i + 1)] * 57.3 * 0.8;
      }
      for (i = 0; i < N.length; i++) {
        n = N[i];
        n.el.style.transform = 'translate(' + (n.x - flSize / 2) + 'px,' + (n.y - flSize / 2) + 'px) rotate(' + n.rot.toFixed(1) + 'deg)';
        // rope from this flower to the next (or a tail below the last)
        var nx, ny;
        if (i < N.length - 1) { nx = N[i + 1].x; ny = N[i + 1].y; }
        else { var px = N.length > 1 ? N[i - 1].x : n.x, py = N.length > 1 ? N[i - 1].y : n.y - 1, ddx = n.x - px, ddy = n.y - py, dl = Math.hypot(ddx, ddy) || 1; nx = n.x + ddx / dl * pitch * 0.5; ny = n.y + ddy / dl * pitch * 0.5; }
        var rx = nx - n.x, ry = ny - n.y, rope = g.ropes[i];
        rope.style.width = Math.hypot(rx, ry) + 'px'; rope.style.left = n.x + 'px'; rope.style.top = n.y + 'px';
        rope.style.transform = 'rotate(' + Math.atan2(ry, rx) + 'rad)';
      }
      if (g.mode === 'land' && now - g.t0 >= g.dur + (N.length - 1) * g.stag) return g.finish();
      if (g.mode === 'settle') {
        var still = N.every(function (m, j) { return Math.hypot(m.x - g.targets[j].x, m.y - g.targets[j].y) < 1.5; }) && Math.hypot(N[0].vx, N[0].vy) < 0.03;
        if (still || now - g.t0 > 700 * Math.max(0.2, SPD)) return g.finish();
      }
      g.raf = requestAnimationFrame(frame);
    }
    // Valid drop: the bunch arrives with speed and decelerates to a gentle stop (like an airplane landing).
    g.land = function (targets, done) {
      g.mode = 'land'; g.targets = targets; g.done = done; g.t0 = performance.now(); setTimeout(function () { sfx('drop'); }, Math.max(60, (300 + 0.5 * 200) * Math.max(0.05, SPD)));
      var far = 0; N.forEach(function (m, j) { m.sx = m.x; m.sy = m.y; m.sr = m.rot; far = Math.max(far, Math.hypot(targets[j].x - m.x, targets[j].y - m.y)); });
      g.dur = (300 + Math.min(260, far * 0.8)) * Math.max(0.05, SPD);
      g.stag = 0;
    };
    g.settle = function (targets, done) { g.mode = 'settle'; g.targets = targets; g.done = done; g.t0 = performance.now(); };
    g.finish = function () {
      cancelAnimationFrame(g.raf); g.nodes.forEach(function (m) { m.el.remove(); }); g.ropes.forEach(function (r) { r.remove(); });
      var d = g.done; g.done = null; if (d) d();
    };
    g.raf = requestAnimationFrame(frame);
    return g;
  }
  function petals(x, y) {
    var im = img(art('06-burst-pink'), 'petals'); im.style.left = x + 'px'; im.style.top = y + 'px';
    layer.appendChild(im); setTimeout(function () { im.remove(); }, T(760));
  }

  function reasonText(err, slot, idx) {
    sfx('no');
    if (err === 'knot') return 'Tied off! Clear the rest of the rope to undo the knot.';
    if (err === 'frozen') {
      var c = game.state.slots[slot], m = 99, vn = false;
      if (c) c.frozen.forEach(function (z, j) { if (z >= 900 && j >= idx) vn = true; else if (z > 0 && j >= idx) m = Math.min(m, z); });
      if (m === 99 && !vn) game.state.slots.forEach(function (c2) { if (c2) c2.frozen.forEach(function (z) { if (z >= 900) vn = true; else if (z > 0) m = Math.min(m, z); }); });
      if (vn && m === 99) return 'Vine-locked! Complete an order to free it.';
      return m === 99 ? 'Frozen flowers can\u2019t be moved or covered.' : 'Frozen! It thaws in ' + m + (m === 1 ? ' move.' : ' moves.');
    }
    return REASONS[err];
  }

  // ---- moves ----
  function tryMove(from, idx, to, ghost) {
    var move = { from: from, index: idx, to: to }, err = E.check(game.state, move);
    sel = null;
    var n = game.state.slots[from] ? game.state.slots[from].flowers.length - idx : 0;
    if (err) {
      toast(reasonText(err, err === 'frozen' && E.grab(game.state, from, idx) ? from : to, err === 'frozen' && E.grab(game.state, from, idx) ? idx : (game.state.slots[to] ? game.state.slots[to].flowers.length - 1 : 0)));
      if (ghost) {                                   // invalid drop: spring back to where the bunch came from
        var home = centres(from, idx, n);
        if (home) ghost.settle(home, function () { document.querySelectorAll('.fl.dragging').forEach(function (e) { e.classList.remove('dragging'); }); var c = colEl(to); if (c) { c.classList.add('shake'); setTimeout(function () { c.classList.remove('shake'); }, 400); } });
        else ghost.finish();
        return false;
      }
      refreshCol(from); var c2 = colEl(to); if (c2) { c2.classList.add('shake'); setTimeout(function () { c2.classList.remove('shake'); }, 400); }
      return false;
    }
    clearHint();
    var flowers = game.state.slots[from].flowers.slice(idx), flags = game.state.slots[from].hidden.slice(idx);
    var start = ghost ? ghost.nodes.map(function (m) { return { x: m.x, y: m.y }; }) : centres(from, idx, n);
    var oldLen = game.state.slots[to].flowers.length;
    var raw = E.cloneState(game.state); E.applyRaw(raw, move);      // the rope as it is the instant before it completes
    var snap = {}; raw.slots.forEach(function (c, i) { if (c && E.isReady(c)) snap[i] = c; });
    var done = game.drag(from, idx, to);
    done.forEach(function (d) { if (snap[d.slot]) override[d.slot] = { cord: snap[d.slot] }; });
    var evs = game.state.events.filter(function (e) { return !override[e.slot] || e.type === 'bee'; });
    if (game.state.events.some(function (e) { return e.type === 'bee'; })) { beeRun++; if (beeRun > (save.beeBest || 0)) { save.beeBest = beeRun; persist(); } } else beeRun = 0;
    pendingHide = {}; for (var q = 0; q < n; q++) pendingHide[to + ':' + (oldLen + q)] = 1;
    evs.forEach(function (e) { pendingHide[e.slot + ':' + e.idx] = 1; });          // bloom / thaw effects reveal these
    refreshCol(from); refreshCol(to);
    game.state.slots.forEach(function (c, i) { if (c && c.frozen.length && i !== from && i !== to && !override[i]) refreshCol(i); });   // countdown badges tick everywhere
    renderQueue(); updateHud();
    var dst = centres(to, oldLen, n);
    if (ghost) ghost.finish();
    function afterLand() {
      land(to, oldLen, n); playEvents(evs);
      done.forEach(function (d) { if (override[d.slot]) startCompletion(d.slot, done.length > 1); else { placardItems.push(d.kind === 'order' ? { kind: 'order', pattern: [d.target] } : { kind: 'colored', species: d.target }); renderPlacard(); refreshCol(d.slot, { swing: true }); } });
    }
    if (start && dst) {
      var g2 = makeGhost(flowers, start, null, flags); g2.ropes.forEach(function (r) { r.style.display = 'none'; });
      if (ghost) g2.nodes.forEach(function (m, i) { m.vx = ghost.nodes[i].vx; m.vy = ghost.nodes[i].vy; m.rot = ghost.nodes[i].rot; });
      busy++; var ep = epoch;
      g2.land(dst, function () { if (ep !== epoch) return; busy--; afterLand(); checkWin(); });
    } else { afterLand(); }
    afterChange();
    return true;
  }
  // The knot comes undone: the cut-rope sprite fades out where the knot was.
  function untieFx(slot) {
    var c = colEl(slot), k = c && c.querySelector('.knot'); if (!k) return;
    var r = k.getBoundingClientRect(), u = img(art('pv-kn-undone-' + k.dataset.key), 'knotfx');
    u.style.left = (r.left + r.width / 2) + 'px'; u.style.top = (r.top + r.height / 2) + 'px'; u.style.width = (r.width * 0.9) + 'px'; layer.appendChild(u);
    setTimeout(function () { u.remove(); }, T(700));
  }
  // The bee flies from the finished rope to the rope whose bud it blooms.
  function flyBee(e) {
    var a = colEl(e.from), t = document.querySelector('.fl[data-slot="' + e.slot + '"][data-idx="' + e.idx + '"]');
    if (!t) return;
    var tr = t.getBoundingClientRect(), ar = a ? a.getBoundingClientRect() : tr;
    var b = img(art('pv-m-bee'), 'bee'); b.style.left = (ar.left + ar.width / 2) + 'px'; b.style.top = (ar.top + 40) + 'px'; layer.appendChild(b);
    requestAnimationFrame(function () { b.style.transform = 'translate(' + (tr.left + tr.width / 2 - ar.left - ar.width / 2) + 'px,' + (tr.top + tr.height / 2 - ar.top - 40) + 'px)'; });
    setTimeout(function () { b.remove(); }, T(900));
  }
  // Mystery bud blooms / frozen flower shatters (ice shards), at the flower's place.
  function playEvents(evs) {
    evs.forEach(function (e) {
      delete pendingHide[e.slot + ':' + e.idx]; if (e.type === 'bloom') { save.blooms++; persist(); sfx('bloom'); } else if (e.type === 'unlock') { save.vines = (save.vines || 0) + 1; persist(); sfx('bloom'); } else if (e.type === 'bee') { save.blooms++; persist(); sfx('bloom'); flyBee(e); } else if (e.type === 'untie') { save.knots = (save.knots || 0) + 1; persist(); sfx('tap'); untieFx(e.slot); refreshCol(e.slot); return; } else sfx('ice');
      var el = document.querySelector('.fl[data-slot="' + e.slot + '"][data-idx="' + e.idx + '"]'); if (!el) return;
      el.classList.remove('hide'); el.classList.add('bloom'); setTimeout(function () { el.classList.remove('bloom'); }, T(700));
      var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (e.type === 'thaw') { var sh = img(art('06-ice-shards'), 'shards'); sh.style.left = x + 'px'; sh.style.top = y + 'px'; layer.appendChild(sh); setTimeout(function () { sh.remove(); }, T(850)); }
      else petals(x, y);
    });
  }
  function land(slot, from, n) {                    // valid drop: every flower pulses; now and then a leaf and petal splash
    var lastEl = null;
    for (var k = from; k < from + n; k++) {
      delete pendingHide[slot + ':' + k];
      var el = document.querySelector('.fl[data-slot="' + slot + '"][data-idx="' + k + '"]');
      if (!el) continue;
      el.classList.remove('hide'); el.classList.add('bounce');          // every flower pulses once on landing
      lastEl = el;
    }
    if (lastEl && Math.random() < 0.4) { var r = lastEl.getBoundingClientRect(); petals(r.left + r.width / 2, r.top + r.height / 2); emitLeaves(r.left + r.width / 2, r.top + r.height / 2, 12); }
  }

  // ---- completion: glow + check, flowers fly up zig-zagging, spool lifts and rewinds, flies to the placard,
  //      unwinds thread into the next socket and the fabric flower is sewn in from the stem up ----
  function startCompletion(slot, multi) {
    var ep = epoch, ov = override[slot]; if (!ov) return;
    var cord = ov.cord, col = colEl(slot), hex = cordColor(cord); busy++;
    function end() { if (ep !== epoch) return; busy--; checkWin(); }
    if (!col) { delete override[slot]; placardItems.push({ kind: cord.kind === 'order' ? 'order' : 'colored', species: cord.target, pattern: cord.pattern }); renderPlacard(); refreshCol(slot, { swing: true }); return end(); }
    var cr = col.getBoundingClientRect(), sock = reserveSocket();
    // 1. glow + check, affirmation, confetti
    combo = (game.moves - lastDoneMove <= 6) ? combo + 1 : 1; lastDoneMove = game.moves; if (combo > maxCombo) maxCombo = combo;
    var gl = img(art('06-check-glow'), 'glow'); gl.style.left = (cr.left + cr.width / 2) + 'px'; gl.style.top = (cr.top + 70) + 'px'; layer.appendChild(gl); setTimeout(function () { gl.remove(); }, T(950));
    chime(); var af = div('affirm'); af.textContent = WORDS[Math.min(combo, WORDS.length) - 1]; layer.appendChild(af); setTimeout(function () { af.remove(); }, T(1400));
    emitConfetti(cr.left + cr.width / 2, cr.top + 90, 26 + combo * 6);
    // 2. flowers fly up to the spool, zig-zagging, leaving a colour trail
    later(560, function () {
      col = colEl(slot); if (!col) return end();
      var spoolEl = col.querySelector('.spool'), cordEl = col.querySelector('.cord');
      col.classList.add('lift');
      var sr = spoolEl.getBoundingClientRect(), ex = sr.left + sr.width / 2, ey = sr.top + sr.height * 0.45;
      var sprites = Array.prototype.slice.call(col.querySelectorAll('.fl')).map(function (el, i) {
        var r = el.getBoundingClientRect(), g = div('gf'); g.style.width = g.style.height = r.width + 'px'; g.style.zIndex = 90 - i;
        g.appendChild(img(flowerArt(cord.flowers[i]))); layer.appendChild(g); el.classList.add('hide');
        return { g: g, w: r.width, x0: r.left + r.width / 2, y0: r.top + r.height / 2, c: cord.kind === 'order' ? POT_HEX[E.FLOWERS[cord.flowers[i]]] : hex, i: i };
      });
      later(260, function () { if (cordEl) cordEl.classList.add('rewind'); });
      var dur = 620 + sprites.length * 50;
      tween(dur, function (t) {
        sprites.forEach(function (s) {
          var tt = Math.max(0, Math.min(1, (t * dur - s.i * 50) / 620)), e = ease(tt);
          var amp = 30 * Math.pow(1 - tt, 0.7) * (s.i % 2 ? 1 : -1), x = s.x0 + (ex - s.x0) * e + Math.sin(tt * Math.PI * 3) * amp, y = s.y0 + (ey - s.y0) * e;
          var sc = 1 - 0.45 * tt, rot = Math.cos(tt * Math.PI * 3) * 28 * (1 - tt);
          s.g.style.transform = 'translate(' + (x - s.w / 2) + 'px,' + (y - s.w / 2) + 'px) rotate(' + rot.toFixed(1) + 'deg) scale(' + sc.toFixed(2) + ')';
          s.g.style.opacity = tt > 0.9 ? String((1 - tt) * 10) : '1';
          if (tt > 0 && tt < 1) emitTrail(x, y + 6, s.c);
        });
      }, function () {
        sprites.forEach(function (s) { s.g.remove(); });
        // 3. the flowers fill the pot, which glows and grows toward the player
        var sr2 = spoolEl.getBoundingClientRect(), sp = div('sp'), w0 = sr2.width, item = cord.kind === 'order' ? { kind: 'order', pattern: cord.pattern } : { kind: 'colored', species: cord.target };
        sp.style.width = w0 + 'px'; sp.appendChild(img(art('pv-bq-' + bqKey(item)))); layer.appendChild(sp);
        spoolEl.style.visibility = 'hidden'; if (cordEl) cordEl.style.display = 'none';
        var ax = sr2.left + sr2.width / 2, ay = sr2.bottom;
        function put(x, y, sc, rot) { sp.style.transform = 'translate(' + (x - w0 / 2) + 'px,' + y + 'px) translateY(-100%) scale(' + sc.toFixed(3) + ') rotate(' + (rot || 0).toFixed(1) + 'deg)'; }
        put(ax, ay, 1);
        delete override[slot]; refreshCol(slot, { swing: true, intro: true, delay: 0.45 });
        var sk = socketRect(sock.i), sw = sk.el.getBoundingClientRect(), sx = sw.left + sw.width / 2, sy = sw.bottom, sScale = (sw.width * 1.28) / w0, gy = ay - 24;
        sp.classList.add('aura');
        tween(520, function (t) { var e = ease(t); put(ax, ay + (gy - ay) * e, 1 + 0.85 * e + Math.sin(t * Math.PI) * 0.12, Math.sin(t * Math.PI * 2) * 4); }, function () {
          // 4. ...then shrinks and flies into its socket on the placard, flowers rising above it
          later(180, function () {
            tween(640, function (t) {
              var e = ease(t), x = ax + (sx - ax) * e, y = gy + (sy - gy) * e - Math.sin(t * Math.PI) * 40, sc = 1.85 + (sScale - 1.85) * e;
              put(x, y, sc, Math.sin(t * Math.PI * 2) * 6);
            }, function () {
              // 5. it settles into the socket; ring, counter tick
              placardItems[sock.i] = item; try { save.sets.species[bqKey(item)] = 1; persist(); } catch (e) {}
              if (sk.el.classList && sk.el.classList.contains('sock')) { sk.el.appendChild(socketFlower(item)); var ring = div('ring'); sk.el.appendChild(ring); setTimeout(function () { ring.remove(); }, T(650)); }
              var tab = $('pTab'); updateTab(); tab.classList.remove('tick'); void tab.offsetWidth; tab.classList.add('tick');
              petals(sx, sw.top);
              sp.remove(); end();
            });
          });
        });
      });
    });
  }
  function reserveSocket() { var i = placardReserved++; return { i: i }; }
  function socketRect(i) {
    var all = document.querySelectorAll('.sock'), el = all.length ? all[Math.min(i, all.length - 1)] : $('sockets'), r = el.getBoundingClientRect();
    return { el: el, x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height };
  }
  function checkWin() {
    if (!game || !game.isWon() || busy > 0 || winShown) return;
    winShown = true; setTimeout(win, T(600));
  }
  function afterChange() {
    $('banner').classList.add('hidden');
    if (game.isWon()) return checkWin();
    checkStranded();
  }
  function checkStranded() {
    clearTimeout(strandTimer);
    strandTimer = setTimeout(function () {
      if (!game || game.isWon()) return;
      if (E.isStranded(game.state, 15000)) {
        var b = $('banner'); b.textContent = game.state.extraUsed ? 'This garland is stuck. Try Undo.' : 'This garland is stuck. Undo, or add the extra spool.';
        b.classList.remove('hidden');
      }
    }, 30);
  }
  function hasPerm() { var p = save.purchases; return !!(p.permanent || p.supporter); }
  function grantSpool(n) { if (hasPerm()) save.inv.hints += n; else save.inv.spools += n; }
  var undoneThisLevel = false;
  function win() {
    var st = game.stars(), id = game.level.id, daily = id === DAILY_ID, first = !save.stars[id], dInfo = '';
    if (daily) dInfo = completeDaily();
    else if (id === WEEKLY_ID) dInfo = completeWeekly();
    else if (id === ENDLESS_ID) dInfo = completeEndless();
    else if (id === BONUS_ID) dInfo = completeBonus();
    else {
      if (game.moves <= game.level.par) save.sets.par[id] = 1;
      if (!undoneThisLevel) save.sets.nu[id] = 1;
      if (!game.state.extraUsed) save.sets.ns[id] = 1;
      save.stars[id] = Math.max(save.stars[id] || 0, st);
      if (first) { save.cleared = (save.cleared || 0) + 1; if (save.cleared % 10 === 0) grantSpool(1); if (orderPattern(game.level)) { addSeed(1); dInfo = '+1 seed for your garden.'; } }
      growGarden();
    }
    persist(); buildLevels(); $('winInfo').textContent = dInfo;
    $('winStars').innerHTML = [1, 2, 3].map(function (n) { return '<img src="' + art(n <= st ? 'pv-star-gold' : 'pv-star-empty') + '">'; }).join('');
    var secs = Math.round((Date.now() - levelStart) / 1000);
    $('winBq').innerHTML = placardItems.filter(Boolean).slice(0, 7).map(function (it) { return '<img src="' + art('pv-bq-' + bqKey(it)) + '">'; }).join('');
    $('winTiles').innerHTML = [['Steps', game.moves + ' / ' + game.level.par], ['Time', Math.floor(secs / 60) + ':' + ('0' + (secs % 60)).slice(-2)], ['Combo', 'x' + Math.max(1, maxCombo)]].map(function (t) { return '<div><small>' + t[0] + '</small><b>' + t[1] + '</b></div>'; }).join('');
    var thanks = '';
    if (id < 9000 && orderPattern(game.level)) { save.sets.thanks[id] = 1; var cu = custFor(id); thanks = cu[0] + ': \u201c' + THANKS[id % THANKS.length] + '\u201d'; }
    $('winThanks').textContent = thanks; $('winThanks').style.display = thanks ? '' : 'none';
    checkBadges(); sfx('win');
    $('next').style.display = id === ENDLESS_ID || (!daily && id !== WEEKLY_ID && ALL.some(function (l) { return l.id === id + 1; })) ? '' : 'none';
    setBackdrop('game', 'paint'); $('win').classList.remove('hidden');
  }

  // ---- tools ----
  function clearHint() { clearTimeout(hintTimer); document.querySelectorAll('.hintFrom,.hintTo,.pulse').forEach(function (e) { e.classList.remove('hintFrom', 'hintTo', 'pulse'); }); }
  function whenIdle(fn) { if (busy === 0) return fn(); setTimeout(function () { whenIdle(fn); }, 80); }
  $('undo').onclick = function () {
    if (!game.history.length) return toast('Nothing to undo.');
    if (save.inv.undos <= 0) return toast('No undos left. They refill tomorrow.');
    save.inv.undos--; undoneThisLevel = true; persist(); game.undo(); sel = null; abortAll();
    placardItems.length = Math.min(placardItems.length, game.state.completed); renderPlacard(); render(); afterChange();
  };
  $('hint').onclick = function () {
    if (save.inv.hints <= 0) return toast('No hints left. They refill tomorrow.');
    toast('Thinking\u2026');
    setTimeout(function () {
      var h = E.hint(game.state); if (!h) return toast('No way out from here. Try Undo.');
      save.inv.hints--; persist(); updateHud(); clearHint();
      if (h.type === 'addSpool') { $('spool').classList.add('pulse'); return toast('Add the extra spool.'); }
      var c = colEl(h.move.to); if (c) c.classList.add('hintTo');
      document.querySelectorAll('.fl[data-slot="' + h.move.from + '"]').forEach(function (e) { if (+e.dataset.idx >= h.move.index) e.classList.add('hintFrom'); });
      hintTimer = setTimeout(clearHint, 4000);
    }, 20);
  };
  $('spool').onclick = function () {
    if (!E.canAddSpool(game.state)) return toast('One extra spool per level.');
    if (!hasPerm() && save.inv.spools <= 0) return toast('No spools left. A new one arrives tomorrow.');
    whenIdle(function () {
      if (!hasPerm()) save.inv.spools--; persist(); game.addSpool(); clearHint(); render({ introSlots: [game.state.slots.length - 1] }); afterChange();
    });
  };
  $('reset').onclick = function () { start(game.level.id); };

  // ---- pointer: drag a bunch or tap-tap ----
  board.addEventListener('pointerdown', function (ev) {
    var fl = ev.target.closest('.fl'), col = ev.target.closest('.col');
    drag = { fl: fl, col: col, x: ev.clientX, y: ev.clientY, moved: false, ghost: null };
    if (fl) { drag.slot = +fl.dataset.slot; drag.idx = +fl.dataset.idx; }
  });
  window.addEventListener('pointermove', function (ev) {
    if (!drag) return;
    if (!drag.moved && drag.fl && !drag.refused && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) > 8) {
      var why = E.grab(game.state, drag.slot, drag.idx);
      if (why) { drag.refused = true; return toast(reasonText(why, drag.slot, drag.idx)); }
      var cord = game.state.slots[drag.slot], n = cord ? cord.flowers.length - drag.idx : 0, pos = n > 0 ? centres(drag.slot, drag.idx, n) : null;
      if (pos) { sfx('pick');
        drag.moved = true; sel = null; clearHint();
        drag.n = n; drag.ghost = makeGhost(cord.flowers.slice(drag.idx), pos, potKey(cord), cord.hidden.slice(drag.idx));
        drag.ghost.ptr = { x: pos[0].x, y: pos[0].y };
        document.querySelectorAll('.fl[data-slot="' + drag.slot + '"]').forEach(function (e) { if (+e.dataset.idx >= drag.idx) e.classList.add('dragging'); });
      }
    }
    if (drag.moved) {
      drag.ghost.ptr = { x: ev.clientX, y: ev.clientY };
      document.querySelectorAll('.col.drop').forEach(function (c) { c.classList.remove('drop'); });
      var over = colUnder(ev.clientX, ev.clientY); if (over && +over.dataset.slot !== drag.slot) over.classList.add('drop');
    }
  });
  function colUnder(x, y) {
    var el = document.elementFromPoint(x, y), c = el && el.closest && el.closest('.col');
    if (c && !c.classList.contains('completing')) return c;
    var best = null, bd = 1e9;                       // forgiving drop: nearest column horizontally
    document.querySelectorAll('.col').forEach(function (cc) {
      if (cc.style.visibility === 'hidden' || cc.classList.contains('completing')) return;
      var r = cc.getBoundingClientRect(); if (y < r.top - 20 || y > r.bottom + 20) return;
      var d = Math.abs(x - (r.left + r.width / 2)); if (d < bd && d < 50) { bd = d; best = cc; }
    });
    return best;
  }
  function springBack(d) {
    var home = centres(d.slot, d.idx, d.n);
    if (home) d.ghost.settle(home, function () { document.querySelectorAll('.fl.dragging').forEach(function (e) { e.classList.remove('dragging'); }); });
    else d.ghost.finish();
  }
  window.addEventListener('pointerup', function (ev) {
    if (!drag) return; var d = drag; drag = null;
    document.querySelectorAll('.col.drop').forEach(function (c) { c.classList.remove('drop'); });
    if (d.ghost) {
      var tc = colUnder(ev.clientX, ev.clientY);
      if (tc && +tc.dataset.slot !== d.slot) tryMove(d.slot, d.idx, +tc.dataset.slot, d.ghost); else springBack(d);
      return;
    }
    var up = ev.target.closest && ev.target.closest('.col'); if (!up || !game || $('game').classList.contains('hidden') || up.classList.contains('completing')) return;
    var slot = +up.dataset.slot, prev = sel;
    if (d.fl) {
      if (sel && sel.slot !== slot) return void tryMove(sel.slot, sel.idx, slot);
      var why2 = E.grab(game.state, slot, d.idx); if (why2) return toast(reasonText(why2, slot, d.idx));
      if (sel && sel.slot === slot && sel.idx === d.idx) sel = null; else sel = { slot: slot, idx: d.idx };
      refreshCol(slot);
    } else if (sel) {
      tryMove(sel.slot, sel.idx, slot); if (prev) refreshCol(prev.slot);
    }
  });
  window.addEventListener('pointercancel', function () {
    if (drag && drag.ghost) drag.ghost.finish();
    drag = null; document.querySelectorAll('.dragging,.drop').forEach(function (e) { e.classList.remove('dragging', 'drop'); });
  });
  window.addEventListener('resize', function () { if (game && !$('game').classList.contains('hidden') && busy === 0) { renderPlacard(); render(); } });

  // ---- themes (backdrop + UI colours change together) ----
  function setTheme(t) {
    if (THEMES.indexOf(t) < 0) t = 'blush'; save.theme = t; persist(); document.body.dataset.theme = t;
    document.querySelectorAll('#themes button').forEach(function (b) { b.classList.toggle('on', b.dataset.t === t); });
  }
  THEMES.forEach(function (t) {
    var b = document.createElement('button'); b.dataset.t = t; b.setAttribute('aria-label', t + ' theme'); b.style.background = SWATCH[t];
    b.onclick = function () { setTheme(t); }; $('themes').appendChild(b);
  });
  $('themeBtn').onclick = function () { cycleTheme(); };
  setTheme(save.theme || 'blush');

  // ---- home + map ----
  function showHome() { $('play').textContent = 'Level ' + firstOpen(); show('title'); }
  function buildMap() {
    var inner = $('mapInner'); inner.innerHTML = ''; var N = LEVELS.length, step = 96, H = N * step + 300, cur = firstOpen();
    inner.style.height = H + 'px';
    var sg = div('msign'); sg.style.top = (H - 150) + 'px'; sg.appendChild(img(art('pv-m-sign'))); sg.firstChild.style.width = '100%'; inner.appendChild(sg);
    LEVELS.forEach(function (l, i) {
      var side = i % 2 ? 1 : -1, nd = div('node' + (l.id === cur ? ' cur' : '')), y = H - 250 - i * step;
      nd.style.left = (50 + side * 24) + '%'; nd.style.top = y + 'px';
      nd.appendChild(img(art('pv-m-cement-base'), 'cb')); nd.appendChild(img(art('pv-pot-' + E.FLOWERS[(i % 12) + 1]), 'pt'));
      var nb = document.createElement('b'); nb.textContent = l.id; nd.appendChild(nb);
      var st = save.stars[l.id] || 0; if (st) { var si = div('mst'); for (var q = 0; q < 3; q++) si.appendChild(img(art(q < st ? 'pv-star-gold' : 'pv-star-empty'))); nd.appendChild(si); }
      if (l.id === cur) nd.appendChild(img(art('pv-m-flower-marker'), 'mk'));
      nd.onclick = function () { start(l.id); };
      inner.appendChild(nd);
      if (l.id % 10 === 0) {                                  // star bonus garden bed beside every 10th level; opens once that level is cleared
        var open = !!save.stars[l.id], bed = div('mbed' + (open ? '' : ' lock')); bed.style.left = '50%'; bed.style.top = (y - 14) + 'px';
        bed.appendChild(img(art(open ? 'pv-m-star-bed' : 'pv-m-lock-bed')));
        bed.onclick = function () { if (open) startBonus(l.id); else toast('Clear level ' + l.id + ' to open this bonus garden.'); };
        inner.appendChild(bed);
      }
    });
    $('mapSub').textContent = 'Level ' + cur + ' of ' + N;
  }
  function openMap() { buildMap(); show('map'); var c = $('mapInner').querySelector('.node.cur'), sc = $('mapScroll'); if (c) sc.scrollTop = Math.max(0, c.offsetTop - sc.clientHeight * 0.55); }
  function cycleTheme() { setTheme(THEMES[(THEMES.indexOf(save.theme || 'blush') + 1) % THEMES.length]); toast(save.theme.charAt(0).toUpperCase() + save.theme.slice(1) + ' theme'); }
  function soon(what) { return function () { toast(what + ' isn\u2019t built in this preview yet.'); }; }
  $('play').onclick = function () { start(firstOpen()); };
  $('navMap').onclick = openMap; $('levelsBtn').onclick = function () { buildLevels(); show('levels'); };
  $('closeLevels').onclick = function () { if (game && !$('game').classList.contains('hidden')) show('game'); else showHome(); };
  $('back').onclick = showHome; $('mapHome').onclick = showHome;
  // ---- settings, sound toggle (placeholder: a soft chime only), tutorial ----
  var actx = null;
  // Placeholder sound effects, synthesized with WebAudio (no audio files). Real SFX/music replace these in the native app.
  function tone(f, dur, type, vol, to, delay) {
    var t0 = actx.currentTime + (delay || 0), o = actx.createOscillator(), gn = actx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0); if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(vol || 0.06, t0 + 0.012); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(gn); gn.connect(actx.destination); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  var lastSfx = {};
  function sfx(name) {
    if (save.sound === false) return; var now = performance.now(); if (lastSfx[name] && now - lastSfx[name] < 60) return; lastSfx[name] = now;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume();
      if (name === 'pick') { tone(520, 0.09, 'sine', 0.05, 780); }
      else if (name === 'drop') { tone(220, 0.14, 'sine', 0.08, 120); tone(440, 0.07, 'triangle', 0.03, 300); }
      else if (name === 'no') { tone(180, 0.16, 'square', 0.03, 130); }
      else if (name === 'tap') { tone(700, 0.04, 'triangle', 0.04, 600); }
      else if (name === 'bloom') { tone(660, 0.12, 'sine', 0.05, 990); tone(990, 0.16, 'sine', 0.04, 1320, 0.07); }
      else if (name === 'ice') { tone(1400, 0.12, 'triangle', 0.04, 500); tone(900, 0.1, 'triangle', 0.03, 400, 0.05); }
      else if (name === 'done') { [523, 659, 784].forEach(function (f, k) { tone(f, 0.22, 'sine', 0.06, 0, k * 0.08); }); }
      else if (name === 'win') { [523, 659, 784, 1047].forEach(function (f, k) { tone(f, 0.32, 'sine', 0.06, 0, k * 0.11); tone(f * 2, 0.2, 'triangle', 0.02, 0, k * 0.11); }); }
    } catch (e) {}
  }
  function chime() { sfx('done'); }
  function openSettings() {
    $('setBackdrop').textContent = save.backdrop === false ? 'Off' : 'On';
    $('setSound').textContent = save.sound === false ? 'Off' : 'On'; $('setMusic').textContent = save.music ? 'On (no track yet)' : 'Off';
    $('settings').classList.remove('hidden');
  }
  document.addEventListener('click', function (ev) { if (ev.target.closest && ev.target.closest('.chip,.nb,.big,.link,.tool,.buy')) sfx('tap'); });
  $('setBackdrop').onclick = function () { save.backdrop = save.backdrop === false; persist(); openSettings(); setBackdrop(document.querySelector('.screen:not(.hidden)') ? document.querySelector('.screen:not(.hidden)').id : ''); };
  $('setSound').onclick = function () { save.sound = save.sound === false; persist(); openSettings(); chime(); };
  $('setMusic').onclick = function () { save.music = !save.music; persist(); openSettings(); };
  $('setTheme').onclick = cycleTheme; $('setClose').onclick = function () { $('settings').classList.add('hidden'); };
  $('setReset').onclick = function () { if (confirm('Reset all preview progress?')) { localStorage.removeItem(SAVE_KEY); location.reload(); } };
  var TU = [['pv-tu-hand-drag', 'Drag a bunch', 'Press a flower and drag it, with everything below it, onto another rope. The rope end must match the bunch\u2019s top flower, or the rope must be empty.'],
    ['pv-tu-hand-tap', 'Or tap, then tap', 'Tap a flower to pick it up, then tap the rope to put it down.'],
    ['pv-tu-bulb', 'Fill every pot', 'Sort each rope to one kind of flower. The full pot flies up to the counter. Hint and Undo are in the tray, and you get a free extra rope once per level.']];
  var tuI = 0;
  function showTutorial(i) { tuI = i; $('tuImg').src = art(TU[i][0]); $('tuH').textContent = TU[i][1]; $('tuP').textContent = TU[i][2]; $('tuNext').textContent = i === TU.length - 1 ? 'Got it' : 'Next'; $('tutorial').classList.remove('hidden'); }
  $('tuNext').onclick = function () { if (tuI < TU.length - 1) showTutorial(tuI + 1); else { $('tutorial').classList.add('hidden'); save.tutDone = true; persist(); } };
  $('tuSkip').onclick = function () { $('tutorial').classList.add('hidden'); save.tutDone = true; persist(); };
  $('setHow').onclick = function () { $('settings').classList.add('hidden'); showTutorial(0); };
  $('homeGear').onclick = openSettings; $('mapGear').onclick = openSettings; if ($('themeBtn')) $('themeBtn').onclick = openSettings;
  [['navShop', 'Shop'], ['navAlbum', 'Album'], ['navDaily', 'Daily Bouquet'], ['navGift', 'Gift'], ['mShop', 'Shop'], ['mAlbum', 'Album'], ['mDaily', 'Daily Bouquet'], ['mGift', 'Gift']].forEach(function (p) { $(p[0]).onclick = soon(p[1]); });

  // ---- badges (24) ----
  var BADGES = [
    ['First Bouquet', function () { return save.cleared || 0; }, 1], ['First World Restored', function () { return LEVELS.filter(function (l) { return save.stars[l.id]; }).length; }, LEVELS.length],
    ['25 Levels', function () { return save.cleared || 0; }, 25], ['100 Levels', function () { return save.cleared || 0; }, 100], ['225 Levels', function () { return save.cleared || 0; }, 225],
    ['Par Florist 10', function () { return Object.keys(save.sets.par).length; }, 10], ['Par Florist 50', function () { return Object.keys(save.sets.par).length; }, 50],
    ['Steady Hands (25 no-undo)', function () { return Object.keys(save.sets.nu).length; }, 25], ['No Extra Room (25 no-spool)', function () { return Object.keys(save.sets.ns).length; }, 25],
    ['Perfect World', function () { return LEVELS.filter(function (l) { return save.stars[l.id] === 3; }).length; }, LEVELS.length], ['Master Florist (all 8 worlds perfect)', function () { return 0; }, 8],
    ['Bloom 100 Buds', function () { return save.blooms; }, 100], ['Untie 50 Vine', function () { return save.vines || 0; }, 50], ['Work 25 Knotted', function () { return save.knots || 0; }, 25],
    ['Collect 6 Species', function () { return Object.keys(save.sets.species).length; }, 6], ['Collect 12 Species', function () { return Object.keys(save.sets.species).length; }, 12],
    ['4 Thank-You Notes', function () { return Object.keys(save.sets.thanks).length; }, 4], ['8 Thank-You Notes', function () { return Object.keys(save.sets.thanks).length; }, 8], ['10 Secret Messages', function () { return save.daily.secrets; }, 10],
    ['Daily Bouquet 7', function () { return save.daily.best; }, 7], ['Daily Bouquet 30', function () { return save.daily.best; }, 30], ['First Weekly Garland', function () { return save.weekly.count; }, 1],
    ['Plant 25 Seeds', function () { return save.garden.planted; }, 25], ['Bee Combo 5', function () { return (save.beeBest || 0) >= 5 ? 1 : 0; }, 1]
  ];
  function openBadges() {
    var g = $('bdGrid'); g.innerHTML = ''; var got = 0;
    BADGES.forEach(function (b, i) {
      var v = Math.min(b[1](), b[2]), on = v >= b[2]; if (on) got++;
      var d = div('bd' + (on ? '' : ' off')); d.appendChild(img(art('pv-bd-' + ('0' + (i + 1)).slice(-2))));
      var n = document.createElement('b'); n.textContent = b[0]; var p = document.createElement('i'); p.textContent = v + ' / ' + b[2];
      d.appendChild(n); d.appendChild(p); g.appendChild(d);
    });
    $('bdSub').textContent = got + ' of 24 earned'; show('badges');
  }

  // ---- shop (logic mirrors Economy.swift; the preview "buys" instantly with no payment) ----
  var PRODUCTS = {
    spools15: { name: '15 Spools', price: '$1.99', art: 'spools15', note: '15 extra spools. Never expire.' },
    starter: { name: 'Starter', price: '$2.99', art: 'starter', note: '15 spools, 10 hints, 25 undos and the ribbon cord.' },
    permanent: { name: 'Permanent Spool', price: '$5.99', art: 'permanent', note: 'An extra spool on every level, forever. Spools are no longer needed or given.' },
    supporter: { name: 'Supporter', price: '$7.99', art: 'supporter', note: 'Starter + Permanent Spool, 35 hints, 75 undos in total, and the Supporter set.' },
    upgrade: { name: 'Upgrade to Supporter', price: '$4.99', art: 'supporter', note: 'For Starter owners: Permanent Spool, plus 25 more hints and 50 more undos.' }
  };
  function shopButtons() {
    var p = save.purchases, out = [], perm = hasPerm();
    if (!perm) out.push('spools15');
    if (!p.starter && !p.supporter) out.push('starter');
    if (!perm) out.push('permanent');
    if (!p.supporter) out.push(p.starter ? 'upgrade' : 'supporter');
    return out;
  }
  function grantSupporter(hadStarter) {
    var p = save.purchases; p.supporter = p.starter = p.permanent = true; save.inv.spools = 0;
    save.inv.hints += hadStarter ? 25 : 35; save.inv.undos += hadStarter ? 50 : 75;
  }
  function buy(id) {
    var p = save.purchases;
    if (id === 'spools15') { p.packs++; grantSpool(15); }
    else if (id === 'starter') { if (p.starter) return; p.starter = true; grantSpool(15); save.inv.hints += 10; save.inv.undos += 25; }
    else if (id === 'permanent') {
      if (p.permanent) return;
      if (save.inv.spools > 0 && !confirm('Buying Permanent Spool removes your ' + save.inv.spools + ' leftover spool' + (save.inv.spools === 1 ? '' : 's') + '. Continue?')) return;
      p.permanent = true; save.inv.spools = 0;
    }
    else if (id === 'supporter') { if (p.supporter) return; grantSupporter(p.starter); }
    else if (id === 'upgrade') { if (p.supporter || !p.starter) return; grantSupporter(true); }
    persist(); openShop(); toast(PRODUCTS[id].name + ' added (preview: no real payment).');
  }
  function openShop() {
    var g = $('shopList'); g.innerHTML = '';
    var p = save.purchases;
    $('shopInv').innerHTML = '<span><img src="' + art('pv-shop-undos') + '">' + save.inv.undos + ' undos</span><span><img src="' + art('pv-shop-hints') + '">' + save.inv.hints + ' hints</span><span><img src="' + art('pv-shop-spools15') + '">' + (hasPerm() ? 'extra spool every level' : save.inv.spools + ' spools') + '</span>';
    shopButtons().forEach(function (id) {
      var pr = PRODUCTS[id], b = document.createElement('button'); b.className = 'buy';
      b.innerHTML = '<img src="' + art('pv-shop-' + pr.art) + '"><span><b>' + pr.name + '</b><small>' + pr.note + '</small></span><em>' + pr.price + '</em>';
      b.onclick = function () { buy(id); }; g.appendChild(b);
    });
    var own = [p.starter && 'Starter', hasPerm() && 'Permanent Spool', p.supporter && 'Supporter'].filter(Boolean);
    $('shopOwn').textContent = own.length ? 'You own: ' + own.join(', ') + '.' : 'Nothing bought yet.';
    show('shop');
  }
  $('shopHome').onclick = showHome; $('navShop').onclick = openShop; $('mShop').onclick = openShop;

  // ---- badge payouts: tiered, one payout shown in Gift at a time (the rest wait in the queue) ----
  var TIER = { 1: 'early', 3: 'early', 6: 'early', 8: 'early', 9: 'early', 4: 'mid', 12: 'mid', 13: 'mid', 14: 'mid', 15: 'mid', 17: 'mid', 19: 'mid', 20: 'mid', 22: 'mid', 23: 'mid', 24: 'mid',
    2: 'hard', 5: 'hard', 7: 'hard', 10: 'hard', 16: 'hard', 18: 'hard', 21: 'hard', 11: 'gold' };
  function payoutText(id) {
    var t = TIER[id];
    if (t === 'early') return '5 undos'; if (t === 'mid') return '3 hints';
    if (t === 'hard') return hasPerm() ? '6 hints (Permanent owners get hints, not a spool)' : '1 spool + 5 hints';
    return 'A golden cosmetic (shown in the native app)';
  }
  function checkBadges() {
    save.badgesEarned = save.badgesEarned || {}; save.giftQueue = save.giftQueue || [];
    BADGES.forEach(function (b, i) {
      var id = i + 1; if (save.badgesEarned[id] || b[1]() < b[2]) return;
      save.badgesEarned[id] = 1; save.giftQueue.push(id); toast('Badge earned: ' + b[0] + '. Claim it in Gift.');
    });
    persist();
  }
  function claimGift() {
    var q = save.giftQueue || []; if (!q.length) return; var id = q.shift(), t = TIER[id];
    if (t === 'early') save.inv.undos += 5; else if (t === 'mid') save.inv.hints += 3;
    else if (t === 'hard') { grantSpool(1); save.inv.hints += 5; } else save.golden = true;
    persist(); openGift(); toast('Claimed: ' + payoutText(id));
  }
  function openGift() {
    var q = save.giftQueue || [], b = $('giftBody'); b.innerHTML = '';
    if (!q.length) { b.innerHTML = '<p class="bdnote">Nothing waiting. Earn a badge and its reward arrives here.</p>'; }
    else {
      var id = q[0], d = div('bd'); d.appendChild(img(art('pv-bd-' + ('0' + id).slice(-2)))); d.firstChild.style.width = '120px';
      var n = document.createElement('b'); n.textContent = BADGES[id - 1][0]; n.style.fontSize = '16px'; var p = document.createElement('i'); p.textContent = 'Reward: ' + payoutText(id);
      d.appendChild(n); d.appendChild(p);
      var cb = document.createElement('button'); cb.className = 'big'; cb.textContent = 'Claim'; cb.onclick = claimGift; d.appendChild(cb);
      b.appendChild(d); if (q.length > 1) { var m = document.createElement('p'); m.className = 'bdnote'; m.textContent = (q.length - 1) + ' more waiting. One reward at a time.'; b.appendChild(m); }
    }
    $('giftSub').textContent = q.length ? q.length + ' waiting' : 'Daily gifts and badge rewards'; show('gift');
  }
  $('giftHome').onclick = showHome; $('navGift').onclick = openGift; $('mGift').onclick = openGift;


  // ---- customers: order levels open with a customer card; finishing one earns a thank-you note ----
  var CUST = [['Sofia', 'a wedding bouquet'], ['Elias', 'a get-well garland'], ['Ruth', 'something for my kitchen window'], ['Marco', 'a harvest-day garland'], ['Yuki', 'a spring blossom garland'], ['Naledi', 'a sunset garland'], ['Omar', 'a surprise for my wife'], ['Luna', 'a bouquet for the night market']];
  var THANKS = ['It is exactly what I imagined. Thank you!', 'You made my whole week. Thank you!', 'So beautiful. I will treasure it.', 'The colours are perfect. Thank you!'];
  function custFor(id) { return CUST[id % CUST.length]; }
  function orderPattern(l) { var c = l.cords.concat(l.queue).filter(function (x) { return x.kind === 'order'; })[0]; return c ? c.pattern : null; }
  function showCustomer() {
    var lv = game.level, pat = orderPattern(lv); if (!pat || lv.id >= 9000) return;
    var c = custFor(lv.id), idx = lv.id % CUST.length;
    $('custImg').src = art('pv-cust-' + idx); $('custName').textContent = c[0];
    $('custMsg').textContent = 'Hello! I\u2019d like ' + c[1] + ', with the flowers in this order:';
    $('custPat').innerHTML = pat.map(function (f) { return '<img src="' + flowerArt(f) + '">'; }).join('');
    $('customer').classList.remove('hidden');
  }
  $('custGo').onclick = function () { $('customer').classList.add('hidden'); };
  // ---- Daily Bouquet (rules mirror Daily.swift): same puzzle for everyone each day, streak with freezes ----
  var DAILY_ID = 9000, DAILY_UNLOCK = 10;
  var SECRETS = ['Every garden begins with one small seed.', 'You are someone\u2019s favourite flower.', 'Slow hands make the prettiest garlands.', 'Today is a good day to bloom.', 'Kindness grows faster than weeds.', 'A little sunshine goes a long way.', 'Roses are red, but so are you when you win.', 'The bees say hello.', 'Plant it, water it, believe in it.', 'Petals fall, flowers come back.', 'Your garden is waiting for you.', 'Some days you bloom, some days you grow.'];
  function dayHash(day) { var h = 2166136261; for (var i = 0; i < day.length; i++) { h ^= day.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
  function rng(seed) { var s = seed >>> 0; return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
  function dailyKind(d) { var w = (d || new Date()).getDay(); return w === 6 ? 'long' : w === 0 ? 'secret' : 'medium'; }
  function dailyUnlocked() { return !!save.stars[DAILY_UNLOCK] || !!save.dailyForce; }
  function buildDaily(day) {
    var kind = dailyKind();
    var pool = LEVELS.filter(function (l) { return kind === 'long' ? levelHasOrder(l) : (!levelHasOrder(l) && l.id >= 11 && l.id <= 24); });
    return buildSeeded(day, pool, DAILY_ID, 'Daily Bouquet ' + day);
  }
  function buildSeeded(seed, pool, id, name) {
    var r = rng(dayHash(seed));
    var base = pool[Math.floor(r() * pool.length)], perm = [], k;
    for (k = 1; k <= 12; k++) perm.push(k);
    for (k = perm.length - 1; k > 0; k--) { var j = Math.floor(r() * (k + 1)), t = perm[k]; perm[k] = perm[j]; perm[j] = t; }
    function mp(v) { return perm[v - 1]; }
    function cc(c) { var o = JSON.parse(JSON.stringify(c)); o.flowers = o.flowers.map(mp); if (o.target) o.target = mp(o.target); if (o.pattern) o.pattern = o.pattern.map(mp); return o; }
    var lv = JSON.parse(JSON.stringify(base)); lv.cords = base.cords.map(cc); lv.queue = base.queue.map(cc); lv.id = id; lv.name = name;
    return lv;
  }
  // Weekly Garland: one harder shared puzzle per week. Endless Garland: a run of seeded levels that get harder; best run is kept.
  var WEEKLY_ID = 9001, ENDLESS_ID = 9100;
  function weekKey() { var d = new Date(); var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); var n = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - n); var y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return t.getUTCFullYear() + '-W' + ('0' + Math.ceil(((t - y0) / 86400000 + 1) / 7)).slice(-2); }
  function playSpecial(lv) { ALL = ALL.filter(function (l) { return l.id !== lv.id; }); ALL.push(lv); start(lv.id); }
  function startWeekly() { playSpecial(buildSeeded('week' + weekKey(), LEVELS.filter(function (l) { return l.id >= 25; }), WEEKLY_ID, 'Weekly Garland ' + weekKey())); }
  var endlessSeed = '';
  function startEndless(fresh) {
    if (fresh) { save.endless.run = 0; endlessSeed = 'E' + Date.now(); }
    var n = save.endless.run, hi = Math.min(30, 11 + n * 2);
    playSpecial(buildSeeded(endlessSeed + ':' + n, LEVELS.filter(function (l) { return l.id >= 11 && l.id <= hi; }), ENDLESS_ID, 'Endless Garland ' + (n + 1)));
  }
  // Bonus garden: one harder side level beside every 10th level. Pays once: 1 rope + 3 hints + 10 undos + a unique seed. No coins.
  // ---- My Garden: seeds from finished orders, bonus beds, Dailies, Weekly and every 3rd Endless win ----
  var PLOTS = 16;
  function addSeed(n) { save.garden.seeds += n; }
  function growGarden() { save.garden.plots.forEach(function (p) { if (p && p.g < 3) p.g++; }); }
  function plant(i) {
    var G = save.garden; if (G.seeds <= 0) return toast('No seeds yet. Finish customer orders, Dailies and bonus beds to earn them.');
    var cur = G.plots[i]; if (cur && cur.g < 3) return toast('It is still growing. Win levels to help it grow.');
    var used = G.plots.filter(Boolean).map(function (p) { return p.p; }), free = [];
    for (var k = 0; k < 16; k++) if (used.indexOf(k) < 0) free.push(k);
    if (!free.length) { for (var q = 0; q < 16; q++) if (!cur || q !== cur.p) free.push(q); }
    G.plots[i] = { p: free[Math.floor(Math.random() * free.length)], g: 0 }; G.seeds--; G.planted++; persist(); sfx('drop'); openGarden();
  }
  function openGarden() {
    var G = save.garden; show('garden'); persist();
    $('gaSub').textContent = G.seeds + (G.seeds === 1 ? ' seed' : ' seeds') + ' \u00b7 planted ' + G.planted;
    var b = $('gaGrid'); b.innerHTML = '';
    for (var i = 0; i < PLOTS; i++) (function (i) {
      var p = G.plots[i], d = div('plot' + (p ? '' : ' empty'));
      if (p) { var im = img(art('pv-gr-' + ('0' + (p.p + 1)).slice(-2))); im.style.transform = 'scale(' + [0.3, 0.55, 0.8, 1][p.g] + ')'; d.appendChild(im); d.title = p.g < 3 ? 'Growing' : 'Fully grown'; if (p.g < 3) { var s = div('stage'); s.textContent = p.g + '/3'; d.appendChild(s); } }
      else d.textContent = G.seeds > 0 ? 'Plant' : '';
      d.onclick = function () { plant(i); }; b.appendChild(d);
    })(i);
    var full = G.plots.filter(function (p) { return p && p.g === 3; }).length;
    $('gaNote').textContent = 'Tap a bed to plant a seed. Each level you win helps every plant grow one step. Fully grown: ' + full + ' of ' + PLOTS + '. (Plant names to come.)';
  }
  var BONUS_ID = 9200, bonusFor = 0;
  function startBonus(after) { bonusFor = after; playSpecial(buildSeeded('bonus' + after, LEVELS.filter(function (l) { return l.id >= 25 && !levelHasOrder(l); }), BONUS_ID, 'Bonus Garden ' + after / 10)); }
  function completeBonus() {
    var b = save.bonus; if (b.done[bonusFor]) return 'Bonus garden already collected. Replaying for fun.';
    b.done[bonusFor] = 1; addSeed(1); grantSpool(1); save.inv.hints += 3; save.inv.undos += 10;
    return 'Bonus garden reward: ' + (hasPerm() ? '1 hint' : '1 rope') + ' + 3 hints + 10 undos + a seed for your garden (seeds in hand: ' + save.garden.seeds + ').';
  }
  function completeWeekly() {
    var k = weekKey(), w = save.weekly; if (w.done[k]) return 'This week\u2019s garland is already counted. Weekly garlands: ' + w.count + '.';
    w.done[k] = 1; w.count++; addSeed(1); return 'Weekly garland complete! Total weekly garlands: ' + w.count + '. +1 seed.';
  }
  function completeEndless() { var e = save.endless; e.run++; e.best = Math.max(e.best, e.run); var sd = e.run % 3 === 0; if (sd) addSeed(1); return 'Endless run: ' + e.run + ' cleared. Best: ' + e.best + '.' + (sd ? ' +1 seed (every 3rd).' : ''); }
  function startDaily() {
    var lv = buildDaily(today()); ALL = ALL.filter(function (l) { return l.id !== DAILY_ID; }); ALL.push(lv); start(DAILY_ID);
  }
  function daysBetween(a, b) { return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000); }
  function completeDaily() {
    var d = save.daily, t = today(), msg = '';
    if (d.last === t) return 'Today\u2019s bouquet is already counted. Streak ' + d.current + '.';
    var used = false;
    if (d.last) {
      var gap = daysBetween(d.last, t);
      if (gap === 1) d.current++;
      else if (gap > 1) { var missed = gap - 1; if (d.freezes >= missed) { d.freezes -= missed; d.current++; used = true; } else d.current = 1; }
    } else d.current = 1;
    d.last = t; d.best = Math.max(d.best, d.current); d.played++; if (d.played % 7 === 0) d.freezes++;
    addSeed(1); msg = '+1 seed. Streak ' + d.current + (used ? ' (a freeze covered a missed day)' : '') + '. Freezes: ' + d.freezes + '.';
    if (dailyKind() === 'secret') { var m = SECRETS[dayHash(t) % SECRETS.length]; d.secrets++; msg += ' Secret message: \u201c' + m + '\u201d'; }
    return msg;
  }
  function openDaily() {
    var d = save.daily, b = $('dailyBody'), t = today(), kind = dailyKind();
    var done = d.last === t, unl = dailyUnlocked();
    var kn = kind === 'long' ? 'Saturday: a longer pattern order' : kind === 'secret' ? 'Sunday: a secret message' : 'A medium bouquet';
    b.innerHTML = '<div class="bd" style="background:var(--cream);border-radius:20px;padding:16px 18px"><b style="font-size:17px">' + t + '</b><i>' + kn + '</i><br><b style="font-size:20px">Streak ' + d.current + '</b><i>Best ' + d.best + ' \u00b7 Freezes ' + d.freezes + ' (one earned every 7 dailies)</i></div>';
    var p = document.createElement('p'); p.className = 'bdnote';
    if (!unl) { p.textContent = 'Daily Bouquet opens after you clear Level ' + DAILY_UNLOCK + '.'; b.appendChild(p); var u = document.createElement('button'); u.className = 'link'; u.textContent = 'Unlock for testing'; u.onclick = function () { save.dailyForce = true; persist(); openDaily(); }; b.appendChild(u); }
    else { var pb = document.createElement('button'); pb.className = 'big'; pb.textContent = done ? 'Play again (streak already counted)' : 'Play today\u2019s bouquet'; pb.onclick = startDaily; b.appendChild(pb); p.textContent = 'Same puzzle for everyone today. Playing it once a day keeps your streak.'; b.appendChild(p); }
    if (unl) {
      var wk = save.weekly.done[weekKey()], wb = document.createElement('button'); wb.className = 'big'; wb.textContent = wk ? 'Weekly Garland (done this week)' : 'Weekly Garland'; wb.onclick = startWeekly; b.appendChild(wb);
      var eb = document.createElement('button'); eb.className = 'big'; eb.textContent = 'Endless Garland (best ' + save.endless.best + ')'; eb.onclick = function () { startEndless(true); }; b.appendChild(eb);
      var wp = document.createElement('p'); wp.className = 'bdnote'; wp.textContent = 'Weekly: one harder garland per week. Endless: a run of garlands that get harder; levels here don\u2019t count toward stars or rewards.'; b.appendChild(wp);
    }
    $('dailySub').textContent = done ? 'Done today' : 'Today\u2019s bouquet is ready'; show('daily');
  }
  $('dailyHome').onclick = showHome; $('navDaily').onclick = openDaily; $('mDaily').onclick = openDaily;
  $('gaHome').onclick = openBadges; $('bdGarden').onclick = openGarden;
  $('bdHome').onclick = showHome; $('navAlbum').onclick = openBadges; $('mAlbum').onclick = openBadges;
  $('next').onclick = function () { if (game.level.id === ENDLESS_ID) startEndless(false); else start(game.level.id + 1); };
  $('replay').onclick = function () { start(game.level.id); };
  $('winHome').onclick = function () { $('win').classList.add('hidden'); showHome(); };
  $('winLevels').onclick = function () { $('win').classList.add('hidden'); openMap(); };
  buildLevels(); showHome();
  setTimeout(function () { var sp = $('splash'); if (sp) { sp.classList.add('out'); setTimeout(function () { sp.remove(); }, 600); } }, 1300);
  var m = /#L(\d+)$/.exec(location.hash); if (m) start(+m[1]);
  window.__pg = { get game() { return game; }, E: E, tryMove: tryMove, save: save, busy: function () { return busy; }, get placard() { return placardItems; } };
})();

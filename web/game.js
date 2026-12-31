(function () {
  'use strict';
  var E = window.PGEngine, LEVELS = window.PG_LEVELS, PITCH = 40;
  var $ = function (id) { return document.getElementById(id); };
  var REASONS = {
    mismatch: "The bottom flower has to match the flower it joins. (Orders only take their pattern.)",
    notEnoughSpace: "That bunch won't fit there.",
    sameCord: "", emptyHandle: "", noSuchCord: ""
  };

  // ---- save (localStorage; the native app uses SaveData + iCloud) ----
  var SAVE_KEY = 'petalgarland-web-preview-v1';
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function loadSave() {
    var s; try { s = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) {}
    s = s || { stars: {}, inv: { undos: 10, hints: 3, spools: 1 }, refill: null, cleared: 0 };
    if (s.refill !== today()) {            // daily refill up to 10 undos / 3 hints / 1 spool, keeping any surplus
      s.inv.undos = Math.max(s.inv.undos, 10); s.inv.hints = Math.max(s.inv.hints, 3); s.inv.spools = Math.max(s.inv.spools, 1);
      s.refill = today();
    }
    return s;
  }
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
  var save = loadSave(); persist();

  // ---- state ----
  var game = null, sel = null, drag = null, hintTimer = null, strandTimer = null, fx = { done: [], swing: [] }, pendingHide = {};
  var THEMES = ['blush', 'cocoa', 'sky', 'pine'], SWATCH = { blush: '#f0a0b0', cocoa: '#7a4c34', sky: '#8fb4e3', pine: '#7fa186' };

  function art(name) { return (window.PG_ART && window.PG_ART[name]) || 'art/' + name + '.png'; }
  function flowerArt(f) { return art('04-flower-' + E.FLOWERS[f]); }
  function spoolArt(c) {
    if (c.kind === 'colored') return art('03-spool-' + E.FLOWERS[c.target]);
    if (c.kind === 'order') return art('03-spool-gold-heart');
    return art(c.kind === 'bonus' ? '03-spool-white' : '03-spool-grey');
  }
  function levelHasOrder(l) { return l.cords.concat(l.queue).some(function (c) { return c.kind === 'order'; }); }

  // ---- screens ----
  function show(id) { ['title', 'game', 'levels'].forEach(function (s) { $(s).classList.toggle('hidden', s !== id); }); }
  function buildLevels() {
    var g = $('grid'); g.innerHTML = '';
    LEVELS.forEach(function (l) {
      var b = document.createElement('button'); b.className = levelHasOrder(l) ? 'ord' : '';
      var st = save.stars[l.id] || 0;
      b.innerHTML = l.id + '<small>' + '\u2605'.repeat(st) + '</small>';
      b.onclick = function () { start(l.id); };
      g.appendChild(b);
    });
  }
  function firstOpen() { for (var i = 0; i < LEVELS.length; i++) if (!save.stars[LEVELS[i].id]) return LEVELS[i].id; return 1; }

  function start(id) {
    var lv = LEVELS.filter(function (l) { return l.id === id; })[0] || LEVELS[0];
    game = new E.Game(lv); sel = null; pendingHide = {}; layer.innerHTML = ''; clearHint(); fx = { done: [], swing: [] };
    $('win').classList.add('hidden'); $('banner').classList.add('hidden');
    show('game'); render(); checkStranded();
    try { history.replaceState(null, '', '#L' + lv.id); } catch (e) {}
  }

  // ---- render ----
  function render() {
    var s = game.state, board = $('board'); board.innerHTML = '';
    s.slots.forEach(function (c, i) {
      var col = document.createElement('div');
      col.className = 'col'; col.dataset.slot = i;
      if (!c) { col.style.visibility = 'hidden'; col.style.height = '1px'; board.appendChild(col); return; }
      if (c.kind === 'order') {
        var pat = document.createElement('div'); pat.className = 'pat';
        c.pattern.forEach(function (f, k) {
          var im = document.createElement('img'); im.src = flowerArt(f); if (k < c.flowers.length && c.flowers[k] === f) im.className = 'on'; pat.appendChild(im);
        });
        col.appendChild(pat);
      }
      var sp = document.createElement('img'); sp.className = 'spool'; sp.src = spoolArt(c); col.appendChild(sp);
      var cord = document.createElement('div'); cord.className = 'cord' + (c.kind === 'bonus' ? ' bonus' : '');
      cord.style.height = (c.capacity * PITCH + 8) + 'px';
      c.flowers.forEach(function (f, k) {
        var fl = document.createElement('div'); fl.className = 'fl'; fl.style.top = (k * PITCH) + 'px';
        fl.dataset.slot = i; fl.dataset.idx = k;
        if (sel && sel.slot === i && k >= sel.idx) fl.classList.add('sel');
        if (pendingHide[i + ':' + k]) fl.classList.add('hide');
        var im = document.createElement('img'); im.src = flowerArt(f); fl.appendChild(im); cord.appendChild(fl);
      });
      col.appendChild(cord);
      if (fx.swing.indexOf(i) >= 0) col.classList.add('swing');
      fx.done.forEach(function (d) { if (d.slot === i) { var b = document.createElement('img'); b.className = 'burst'; b.src = art('06-burst-pink'); col.appendChild(b); } });
      board.appendChild(col);
    });
    if (s.queue.length) {
      var q = document.createElement('div'); q.className = 'queue'; q.appendChild(document.createTextNode('Coming up: '));
      s.queue.forEach(function (c) { var im = document.createElement('img'); im.src = spoolArt(c); q.appendChild(im); });
      board.appendChild(q);
    }
    fx = { done: [], swing: [] };
    updateHud();
  }
  function updateHud() {
    var s = game.state;
    $('lvTitle').textContent = 'Level ' + game.level.id;
    $('lvSub').textContent = 'Moves ' + game.moves + ' \u00b7 Par ' + game.level.par;
    $('goal').textContent = 'Bouquets ' + s.completed + '/' + s.total;
    $('cUndo').textContent = save.inv.undos; $('cHint').textContent = save.inv.hints; $('cSpool').textContent = save.inv.spools;
    $('undo').classList.toggle('off', !game.history.length || save.inv.undos <= 0);
    $('hint').classList.toggle('off', save.inv.hints <= 0);
    $('spool').classList.toggle('off', !E.canAddSpool(s) || save.inv.spools <= 0);
  }
  var toastT;
  function toast(msg) {
    if (!msg) return; var t = $('toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 2200);
  }
  function colEl(slot) { return document.querySelector('.col[data-slot="' + slot + '"]'); }

  // ---- physics: a bunch hangs from its first flower and sways; cord stays attached to the spool ----
  var layer = $('layer');
  function centres(slot, idx, n) {
    var out = [];
    for (var k = idx; k < idx + n; k++) {
      var el = document.querySelector('.fl[data-slot="' + slot + '"][data-idx="' + k + '"]');
      if (!el) return null;
      var r = el.getBoundingClientRect(); out.push({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    }
    return out;
  }
  // Creates sprites for `flowers` starting at `pos` (array of {x,y}). anchor = where the cord leaves the rope.
  function makeGhost(flowers, pos, anchor) {
    var g = { nodes: [], anchor: anchor, mode: 'hold', ptr: null, targets: null, done: null, t0: 0, raf: 0, cord: null };
    flowers.forEach(function (f, i) {
      var el = document.createElement('div'); el.className = 'gf'; el.style.zIndex = 100 - i;
      var im = document.createElement('img'); im.src = flowerArt(f); el.appendChild(im); layer.appendChild(el);
      g.nodes.push({ el: el, x: pos[i].x, y: pos[i].y, vx: 0, vy: 0, rot: 0 });
    });
    if (anchor) { g.cord = document.createElement('div'); g.cord.className = 'gcord'; layer.appendChild(g.cord); }
    g.last = performance.now();
    function frame(now) {
      var dt = Math.min(2.5, (now - g.last) / 16.67); g.last = now;
      var N = g.nodes, i, n, tx, ty, k, damp;
      for (i = 0; i < N.length; i++) {
        n = N[i];
        if (g.mode === 'hold') {
          if (i === 0) { tx = g.ptr.x; ty = g.ptr.y + 14; k = 0.30; damp = 0.74; }
          else { tx = N[i - 1].x; ty = N[i - 1].y + PITCH; k = 0.22 + 0.02 * i; damp = 0.80; }
        } else { tx = g.targets[i].x; ty = g.targets[i].y; k = 0.24; damp = 0.70; }
        n.vx = (n.vx + (tx - n.x) * k * dt) * Math.pow(damp, dt); n.vy = (n.vy + (ty - n.y) * k * dt) * Math.pow(damp, dt);
        n.x += n.vx * dt; n.y += n.vy * dt;
      }
      for (i = 0; i < N.length; i++) {          // tilt follows the lag between a flower and the one above it
        n = N[i];
        var ref = i === 0 ? { x: n.x - n.vx * 2.2, y: n.y - PITCH } : N[i - 1];
        var tilt = Math.atan2(n.x - ref.x, Math.max(10, n.y - ref.y)) * 57.3 * 0.9 + (i === 0 ? n.vx * 0.9 : 0);
        n.rot += (Math.max(-32, Math.min(32, tilt)) - n.rot) * 0.5;
        n.el.style.transform = 'translate(' + (n.x - 22) + 'px,' + (n.y - 22) + 'px) rotate(' + n.rot.toFixed(1) + 'deg)';
      }
      if (g.cord) {
        var dx = N[0].x - g.anchor.x, dy = (N[0].y - 20) - g.anchor.y, len = Math.hypot(dx, dy);
        g.cord.style.width = len + 'px'; g.cord.style.left = g.anchor.x + 'px'; g.cord.style.top = g.anchor.y + 'px';
        g.cord.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)';
      }
      if (g.mode === 'settle') {
        var still = N.every(function (m, j) { return Math.hypot(m.x - g.targets[j].x, m.y - g.targets[j].y) < 1.2 && Math.hypot(m.vx, m.vy) < 0.6; });
        if (still || now - g.t0 > 700) return g.finish();
      }
      g.raf = requestAnimationFrame(frame);
    }
    g.settle = function (targets, done) { g.mode = 'settle'; g.targets = targets; g.done = done; g.t0 = performance.now(); };
    g.finish = function () {
      cancelAnimationFrame(g.raf); g.nodes.forEach(function (m) { m.el.remove(); }); if (g.cord) g.cord.remove();
      var d = g.done; g.done = null; if (d) d();
    };
    g.raf = requestAnimationFrame(frame);
    return g;
  }
  function petals(x, y) {
    var im = document.createElement('img'); im.className = 'petals'; im.src = art('06-burst-pink');
    im.style.left = x + 'px'; im.style.top = y + 'px'; layer.appendChild(im); setTimeout(function () { im.remove(); }, 760);
  }
  function anchorFor(slot, idx) {
    var c = colEl(slot); if (!c) return null;
    if (idx > 0) { var p = centres(slot, idx - 1, 1); return p && { x: p[0].x, y: p[0].y + 16 }; }
    var sp = c.querySelector('.spool'); if (!sp) return null; var r = sp.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom - 10 };
  }

  // ---- moves ----
  // `ghost` is the live drag sprite (if the bunch was dragged); otherwise the bunch flies from its rope to the new one.
  function tryMove(from, idx, to, ghost) {
    var move = { from: from, index: idx, to: to }, err = E.check(game.state, move);
    sel = null;
    var n = game.state.slots[from] ? game.state.slots[from].flowers.length - idx : 0;
    if (err) {
      toast(REASONS[err]);
      if (ghost) {                                   // invalid drop: spring back to where the bunch came from
        var home = centres(from, idx, n);
        if (home) ghost.settle(home, function () { document.querySelectorAll('.fl.dragging').forEach(function (e) { e.classList.remove('dragging'); }); var c = colEl(to); if (c) { c.classList.add('shake'); setTimeout(function () { c.classList.remove('shake'); }, 400); } });
        else ghost.finish();
        return false;
      }
      render(); var c2 = colEl(to); if (c2) c2.classList.add('shake');
      return false;
    }
    clearHint();
    var flowers = game.state.slots[from].flowers.slice(idx);
    var start = ghost ? ghost.nodes.map(function (m) { return { x: m.x, y: m.y }; }) : centres(from, idx, n);
    var anchor = ghost ? ghost.anchor : null;
    var oldLen = game.state.slots[to].flowers.length;
    var done = game.drag(from, idx, to);
    fx.done = done; fx.swing = done.filter(function (d) { return game.state.slots[d.slot]; }).map(function (d) { return d.slot; });
    pendingHide = {}; for (var q = 0; q < n; q++) pendingHide[to + ':' + (oldLen + q)] = 1;
    render();
    var dst = done.length ? null : centres(to, oldLen, n);
    if (ghost) ghost.finish();                       // old sprite replaced by a fresh one that lands on the rope
    if (start && dst) {
      var g2 = makeGhost(flowers, start, null);
      if (ghost) g2.nodes.forEach(function (m, i) { m.vx = ghost.nodes[i].vx; m.vy = ghost.nodes[i].vy; m.rot = ghost.nodes[i].rot; });
      g2.settle(dst, function () { land(to, oldLen, n); });
    } else { pendingHide = {}; document.querySelectorAll('.fl.hide').forEach(function (e) { e.classList.remove('hide'); }); done.forEach(function (d) { var c = colEl(d.slot); if (c) { var r = c.getBoundingClientRect(); petals(r.left + r.width / 2, r.top + 90); } }); }
    afterChange();
    return true;
  }
  function land(slot, from, n) {                    // valid drop: bounce + a petal burst per flower
    for (var k = from; k < from + n; k++) {
      delete pendingHide[slot + ':' + k];
      var el = document.querySelector('.fl[data-slot="' + slot + '"][data-idx="' + k + '"]');
      if (!el) continue;
      el.classList.remove('hide'); el.classList.add('bounce');
      var r = el.getBoundingClientRect(); petals(r.left + 22, r.top + 22);
    }
  }
  function afterChange() {
    $('banner').classList.add('hidden');
    if (game.isWon()) return win();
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
  function win() {
    var st = game.stars(), id = game.level.id, first = !save.stars[id];
    save.stars[id] = Math.max(save.stars[id] || 0, st);
    if (first) { save.cleared = (save.cleared || 0) + 1; if (save.cleared % 10 === 0) save.inv.spools++; }
    persist(); buildLevels();
    $('winStars').innerHTML = [1, 2, 3].map(function (n) { return '<span class="' + (n <= st ? '' : 'off') + '">\u2605</span>'; }).join('');
    $('winInfo').textContent = game.moves + ' moves \u00b7 par ' + game.level.par;
    $('next').style.display = id < LEVELS.length ? '' : 'none';
    setTimeout(function () { $('win').classList.remove('hidden'); }, 700);
  }

  // ---- tools ----
  function clearHint() { clearTimeout(hintTimer); document.querySelectorAll('.hintFrom,.hintTo,.pulse').forEach(function (e) { e.classList.remove('hintFrom', 'hintTo', 'pulse'); }); }
  $('undo').onclick = function () {
    if (!game.history.length) return toast('Nothing to undo.');
    if (save.inv.undos <= 0) return toast('No undos left. They refill tomorrow.');
    save.inv.undos--; persist(); game.undo(); sel = null; pendingHide = {}; clearHint(); render(); afterChange();
  };
  $('hint').onclick = function () {
    if (save.inv.hints <= 0) return toast('No hints left. They refill tomorrow.');
    toast('Thinking\u2026');
    setTimeout(function () {
      var h = E.hint(game.state); if (!h) return toast('No way out from here. Try Undo.');
      save.inv.hints--; persist(); updateHud(); clearHint();
      if (h.type === 'addSpool') { $('spool').classList.add('pulse'); return toast('Add the extra spool.'); }
      var fl = document.querySelector('.fl[data-slot="' + h.move.from + '"][data-idx="' + h.move.index + '"]');
      if (fl) fl.classList.add('hintFrom'); var c = colEl(h.move.to); if (c) c.classList.add('hintTo');
      document.querySelectorAll('.fl[data-slot="' + h.move.from + '"]').forEach(function (e) { if (+e.dataset.idx >= h.move.index) e.classList.add('hintFrom'); });
      hintTimer = setTimeout(clearHint, 4000);
    }, 20);
  };
  $('spool').onclick = function () {
    if (!E.canAddSpool(game.state)) return toast('One extra spool per level.');
    if (save.inv.spools <= 0) return toast('No spools left. A new one arrives tomorrow.');
    save.inv.spools--; persist(); game.addSpool(); fx.swing = [game.state.slots.length - 1]; clearHint(); render(); afterChange();
  };
  $('reset').onclick = function () { start(game.level.id); };

  // ---- pointer: drag a bunch or tap-tap ----
  var board = $('board');
  board.addEventListener('pointerdown', function (ev) {
    var fl = ev.target.closest('.fl'), col = ev.target.closest('.col');
    drag = { fl: fl, col: col, x: ev.clientX, y: ev.clientY, moved: false, ghost: null };
    if (fl) { drag.slot = +fl.dataset.slot; drag.idx = +fl.dataset.idx; }
  });
  window.addEventListener('pointermove', function (ev) {
    if (!drag) return;
    if (!drag.moved && drag.fl && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) > 8) {
      var cord = game.state.slots[drag.slot], n = cord.flowers.length - drag.idx, pos = centres(drag.slot, drag.idx, n);
      if (pos) {
        drag.moved = true; sel = null; clearHint();
        drag.n = n; drag.ghost = makeGhost(cord.flowers.slice(drag.idx), pos, anchorFor(drag.slot, drag.idx));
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
    if (c) return c;
    var best = null, bd = 1e9;                       // forgiving drop: nearest column horizontally
    document.querySelectorAll('.col').forEach(function (cc) {
      if (cc.style.visibility === 'hidden') return;
      var r = cc.getBoundingClientRect(); if (y < r.top - 20 || y > r.bottom + 20) return;
      var d = Math.abs(x - (r.left + r.width / 2)); if (d < bd && d < 50) { bd = d; best = cc; }
    });
    return best;
  }
  window.addEventListener('pointerup', function (ev) {
    if (!drag) return; var d = drag; drag = null;
    document.querySelectorAll('.col.drop').forEach(function (c) { c.classList.remove('drop'); });
    if (d.ghost) {
      var tc = colUnder(ev.clientX, ev.clientY);
      if (tc && +tc.dataset.slot !== d.slot) tryMove(d.slot, d.idx, +tc.dataset.slot, d.ghost);
      else {                                         // dropped nowhere: spring back
        var home = centres(d.slot, d.idx, d.n);
        if (home) d.ghost.settle(home, function () { document.querySelectorAll('.fl.dragging').forEach(function (e) { e.classList.remove('dragging'); }); }); else d.ghost.finish();
      }
      return;
    }
    var up = ev.target.closest && ev.target.closest('.col'); if (!up || !game || $('game').classList.contains('hidden')) return;
    var slot = +up.dataset.slot;
    if (d.fl) {
      if (sel && sel.slot !== slot) return void tryMove(sel.slot, sel.idx, slot);
      if (sel && sel.slot === slot && sel.idx === d.idx) { sel = null; } else { sel = { slot: slot, idx: d.idx }; }
      render();
    } else if (sel) {
      tryMove(sel.slot, sel.idx, slot);
    }
  });
  window.addEventListener('pointercancel', function () {
    if (drag && drag.ghost) drag.ghost.finish();
    drag = null; document.querySelectorAll('.dragging,.drop').forEach(function (e) { e.classList.remove('dragging', 'drop'); });
  });

  // ---- themes (backdrop + UI colours change together) ----
  function setTheme(t) {
    if (THEMES.indexOf(t) < 0) t = 'blush'; save.theme = t; persist(); document.body.dataset.theme = t;
    document.querySelectorAll('#themes button').forEach(function (b) { b.classList.toggle('on', b.dataset.t === t); });
  }
  THEMES.forEach(function (t) {
    var b = document.createElement('button'); b.dataset.t = t; b.setAttribute('aria-label', t + ' theme'); b.style.background = SWATCH[t];
    b.onclick = function () { setTheme(t); }; $('themes').appendChild(b);
  });
  $('themeBtn').onclick = function () { setTheme(THEMES[(THEMES.indexOf(save.theme || 'blush') + 1) % THEMES.length]); toast(save.theme.charAt(0).toUpperCase() + save.theme.slice(1) + ' theme'); };
  setTheme(save.theme || 'blush');

  // ---- nav ----
  $('play').onclick = function () { start(firstOpen()); };
  $('levelsBtn').onclick = function () { buildLevels(); show('levels'); };
  $('closeLevels').onclick = function () { show(game ? 'game' : 'title'); };
  $('back').onclick = function () { buildLevels(); show('levels'); };
  $('next').onclick = function () { start(game.level.id + 1); };
  $('replay').onclick = function () { start(game.level.id); };
  $('winLevels').onclick = function () { $('win').classList.add('hidden'); buildLevels(); show('levels'); };
  buildLevels();
  var m = /^#L(\d+)$/.exec(location.hash); if (m) start(+m[1]);
  window.__pg = { get game() { return game; }, E: E, tryMove: tryMove, save: save };
})();

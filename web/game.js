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
  var game = null, sel = null, drag = null, hintTimer = null, strandTimer = null, fx = { done: [], swing: [] };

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
    game = new E.Game(lv); sel = null; clearHint(); fx = { done: [], swing: [] };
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
    $('lvSub').textContent = 'Spring Cottage \u00b7 Moves ' + game.moves + ' \u00b7 Par ' + game.level.par;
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

  // ---- moves ----
  function tryMove(from, idx, to) {
    var move = { from: from, index: idx, to: to }, err = E.check(game.state, move);
    sel = null;
    if (err) {
      var c = colEl(to); if (c) { c.classList.add('shake'); }
      toast(REASONS[err]); render(); var c2 = colEl(to); if (c2) { c2.classList.add('shake'); }
      return false;
    }
    clearHint();
    var before = game.state.slots.map(function (c) { return c; });
    var done = game.drag(from, idx, to);
    fx.done = done; fx.swing = done.filter(function (d) { return game.state.slots[d.slot]; }).map(function (d) { return d.slot; });
    render(); afterChange();
    return true;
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
    save.inv.undos--; persist(); game.undo(); sel = null; clearHint(); render(); afterChange();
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
      drag.moved = true; sel = null; clearHint();
      var g = document.createElement('div'); g.className = 'ghost';
      var cord = game.state.slots[drag.slot];
      cord.flowers.slice(drag.idx).forEach(function (f) { var im = document.createElement('img'); im.src = flowerArt(f); g.appendChild(im); });
      document.body.appendChild(g); drag.ghost = g;
      document.querySelectorAll('.fl[data-slot="' + drag.slot + '"]').forEach(function (e) { if (+e.dataset.idx >= drag.idx) e.classList.add('dragging'); });
    }
    if (drag.moved) {
      drag.ghost.style.left = ev.clientX + 'px'; drag.ghost.style.top = (ev.clientY + 22) + 'px';
      document.querySelectorAll('.col.drop').forEach(function (c) { c.classList.remove('drop'); });
      var over = colUnder(ev.clientX, ev.clientY); if (over) over.classList.add('drop');
    }
  });
  function colUnder(x, y) {
    var el = document.elementFromPoint(x, y), c = el && el.closest && el.closest('.col');
    if (c) return c;
    // Forgiving drop: nearest column horizontally within the board.
    var best = null, bd = 1e9;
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
      d.ghost.remove();
      var tc = colUnder(ev.clientX, ev.clientY);
      document.querySelectorAll('.dragging').forEach(function (e) { e.classList.remove('dragging'); });
      if (tc && +tc.dataset.slot !== d.slot) tryMove(d.slot, d.idx, +tc.dataset.slot);
      return;
    }
    // tap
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
    drag = null; document.querySelectorAll('.ghost').forEach(function (g) { g.remove(); });
    document.querySelectorAll('.dragging,.drop').forEach(function (e) { e.classList.remove('dragging', 'drop'); });
  });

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

// Petal Garland rules engine: a port of PetalGarlandCore (Swift). Works in browsers and Node.
(function (root) {
  'use strict';
  var FLOWERS = { 1: 'rose', 2: 'daisy', 3: 'sunflower', 4: 'tulip', 5: 'lavender', 6: 'marigold',
                  7: 'iris', 8: 'cherry', 9: 'protea', 10: 'orchid', 11: 'peony', 12: 'trumpet' };
  var BONUS_CAPACITY = 4;

  function cloneCord(c) {
    return c && { kind: c.kind, target: c.target, capacity: c.capacity, flowers: c.flowers.slice(), pattern: c.pattern,
                  hidden: (c.hidden || []).slice(), frozen: (c.frozen || []).slice(), knot: c.knot || 0 };
  }
  function cloneState(s) {
    return { slots: s.slots.map(cloneCord), queue: s.queue.map(cloneCord),
             completed: s.completed, total: s.total, extraUsed: s.extraUsed, bee: !!s.bee, events: [] };
  }
  function makeState(level) {
    var total = level.cords.concat(level.queue).filter(function (c) { return c.kind === 'colored' || c.kind === 'order'; }).length;
    function norm(c) { return cloneCord({ kind: c.kind, target: c.target, capacity: c.capacity, flowers: c.flowers || [], pattern: c.pattern, hidden: c.hidden, frozen: c.frozen, knot: c.knot }); }
    var st = { slots: level.cords.map(norm), queue: level.queue.map(norm), completed: 0, total: total, extraUsed: false, bee: !!level.bee, events: [] };
    reveal(st);
    return st;
  }
  function space(c) { return c.capacity - c.flowers.length; }
  function hasFrozen(c) { return c.frozen.some(function (z) { return z > 0; }); }
  function isReady(c) {
    if (hasFrozen(c)) return false;
    if (c.kind === 'order') return c.flowers.length === c.pattern.length && c.flowers.every(function (f, i) { return f === c.pattern[i]; });
    if (c.kind !== 'colored' || c.flowers.length !== c.capacity) return false;
    return c.flowers.every(function (f) { return f === c.target; });
  }
  function isWon(s) { return s.completed >= s.total; }
  function canAddSpool(s) { return !s.extraUsed && !isWon(s); }

  // Returns null if legal, else 'noSuchCord' | 'emptyHandle' | 'sameCord' | 'notEnoughSpace' | 'mismatch'.
  function check(s, m) {
    if (m.from === m.to) return 'sameCord';
    var src = s.slots[m.from], dst = s.slots[m.to];
    if (!src || !dst) return 'noSuchCord';
    if (m.index < 0 || m.index >= src.flowers.length) return 'emptyHandle';
    for (var j = m.index; j < src.frozen.length; j++) if (src.frozen[j] > 0) return 'frozen';
    if (src.knot > 0 && m.index < src.knot) return 'knot';
    if (src.hidden[m.index]) return 'hiddenHandle';
    if (dst.flowers.length && dst.frozen[dst.flowers.length - 1] > 0) return 'frozen';
    var bunch = src.flowers.slice(m.index);
    if (space(dst) < bunch.length) return 'notEnoughSpace';
    if (dst.kind === 'order') {
      for (var k = 0; k < bunch.length; k++) if (dst.pattern[dst.flowers.length + k] !== bunch[k]) return 'mismatch';
      return null;
    }
    if (dst.kind === 'bonus' || dst.flowers.length === 0) return null;
    return dst.flowers[dst.flowers.length - 1] === bunch[0] ? null : 'mismatch';
  }
  // Why a flower can't be picked up (null = it can): frozen flowers and anything above them, or an unrevealed bud.
  function grab(s, slot, idx) {
    var c = s.slots[slot]; if (!c || idx < 0 || idx >= c.flowers.length) return 'emptyHandle';
    for (var j = idx; j < c.frozen.length; j++) if (c.frozen[j] > 0) return 'frozen';
    if (c.knot > 0 && idx < c.knot) return 'knot';
    return c.hidden[idx] ? 'hiddenHandle' : null;
  }
  // Completes every ready spool; queued spools swing into the freed slot. Returns completed slot indices.
  function resolve(s) {
    var done = [], again = true;
    while (again) {
      again = false;
      for (var i = 0; i < s.slots.length; i++) {
        var c = s.slots[i];
        if (!c || !isReady(c)) continue;
        done.push({ slot: i, kind: c.kind, target: c.kind === 'order' ? c.pattern[0] : c.target });
        if (c.kind === 'order') unlockVines(s);
        if (s.bee) beeBloom(s, i);
        s.completed++;
        s.slots[i] = s.queue.length ? s.queue.shift() : null;
        again = true; break;
      }
    }
    return done;
  }
  function applyRaw(s, m) {      // move without completing anything (used to snapshot a rope about to complete)
    var e = check(s, m); if (e) throw new Error(e);
    var a = s.slots[m.from], b = s.slots[m.to], n = a.flowers.length - m.index, before = b.flowers.length;
    var bunch = a.flowers.splice(m.index);
    var bh = a.hidden.length ? a.hidden.splice(m.index) : [], bz = a.frozen.length ? a.frozen.splice(m.index) : [];
    if (b.hidden.length || bh.some(Boolean)) { while (b.hidden.length < before) b.hidden.push(false); for (var i = 0; i < n; i++) b.hidden.push(!!bh[i]); }
    if (b.frozen.length || bz.some(function (z) { return z > 0; })) { while (b.frozen.length < before) b.frozen.push(0); for (var k = 0; k < n; k++) b.frozen.push(bz[k] || 0); }
    Array.prototype.push.apply(b.flowers, bunch);
    if (a.knot > 0 && a.flowers.length <= a.knot) { a.knot = 0; s.events.push({ type: 'untie', slot: m.from }); }
  }
  // Bee pollination: a finished spool sends a bee to the nearest rope (left first) with an unrevealed, unfrozen bud; it blooms the one nearest the free end.
  function beeBloom(s, i) {
    for (var d = 1; d < Math.max(2, s.slots.length); d++) {
      var js = [i - d, i + d];
      for (var q = 0; q < 2; q++) {
        var j = js[q], c = s.slots[j]; if (!c || !c.hidden.length) continue;
        for (var k = c.hidden.length - 1; k >= 0; k--) if (c.hidden[k] && !(c.frozen[k] > 0)) {
          c.hidden[k] = false; s.events.push({ type: 'bee', slot: j, idx: k, from: i }); return;
        }
      }
    }
  }
  // Vine-locked flowers are frozen flowers whose countdown never ticks; completing any order frees them all (each becomes its flower).
  var VINE = 900;
  function unlockVines(s) {
    function free(c, i) { for (var j = 0; j < c.frozen.length; j++) if (c.frozen[j] >= VINE) { c.frozen[j] = 0; if (c.hidden.length > j) c.hidden[j] = false; if (i >= 0) s.events.push({ type: 'unlock', slot: i, idx: j }); } }
    s.slots.forEach(function (c, i) { if (c) free(c, i); });
    s.queue.forEach(function (c) { free(c, -1); });
  }
  // Every successful move melts each frozen flower one step; at zero it thaws. Events feed the UI (ice shards).
  function tickFrozen(s) {
    s.slots.forEach(function (c, i) {
      if (!c || !hasFrozen(c)) return;
      for (var j = 0; j < c.frozen.length; j++) if (c.frozen[j] > 0 && c.frozen[j] < VINE) {
        c.frozen[j]--;
        if (c.frozen[j] === 0) { if (c.hidden.length > j) c.hidden[j] = false; s.events.push({ type: 'thaw', slot: i, idx: j }); }
      }
    });
  }
  // A mystery bud that becomes the free end blooms (and stays revealed).
  function reveal(s) {
    s.slots.forEach(function (c, i) {
      if (!c || !c.hidden.length) return;
      var last = c.hidden.length - 1;
      if (c.hidden[last] && !(c.frozen[last] > 0)) { c.hidden[last] = false; s.events.push({ type: 'bloom', slot: i, idx: last }); }
    });
  }
  function apply(s, m) {
    s.events = [];
    applyRaw(s, m); tickFrozen(s);
    var done = resolve(s); reveal(s);
    return done;
  }
  function addSpool(s) {
    if (!canAddSpool(s)) throw new Error('extraSpoolUsed');
    s.slots.push({ kind: 'bonus', capacity: BONUS_CAPACITY, flowers: [], hidden: [], frozen: [] }); s.extraUsed = true;
  }
  function legalMoves(s) {
    var out = [];
    for (var a = 0; a < s.slots.length; a++) {
      var src = s.slots[a]; if (!src) continue;
      for (var i = 0; i < src.flowers.length; i++)
        for (var b = 0; b < s.slots.length; b++) {
          if (b === a || !s.slots[b]) continue;
          var m = { from: a, index: i, to: b };
          if (!check(s, m)) out.push(m);
        }
    }
    return out;
  }
  function actions(s, allowExtra) {
    var a = legalMoves(s).map(function (m) { return { type: 'move', move: m }; });
    if (allowExtra && canAddSpool(s)) a.push({ type: 'addSpool' });
    return a;
  }
  function perform(s, a) { if (a.type === 'move') apply(s, a.move); else addSpool(s); }
  function enc(c) {
    var k = c.kind === 'colored' ? 1 : c.kind === 'plain' ? 2 : c.kind === 'bonus' ? 3 : 4;
    return k + ',' + (c.target || 0) + ',' + c.capacity + ',' + c.flowers.join('.') + (c.pattern ? '|' + c.pattern.join('.') : '') +
      (c.hidden.length ? 'h' + c.hidden.map(function (h) { return h ? 1 : 0; }).join('') : '') + (c.frozen.length ? 'z' + c.frozen.join('.') : '') + (c.knot > 0 ? 'k' + c.knot : '');
  }
  function key(s) {
    var live = s.slots.filter(Boolean).map(enc).sort();
    return s.completed + ';' + (s.extraUsed ? 1 : 0) + ';' + live.join('/') + ';' + s.queue.map(enc).join('/');
  }

  // ---- Solver: weighted A* (weight 2), same heuristic as the Swift core ----
  function estimate(s) {
    var h = 0;
    s.slots.forEach(function (c) {
      if (!c) return;
      for (var i = 1; i < c.flowers.length; i++) if (c.flowers[i] !== c.flowers[i - 1]) h++;
    });
    return h + (s.total - s.completed);
  }
  function Heap() { this.a = []; }
  Heap.prototype.push = function (f, i) {
    var a = this.a; a.push([f, i]); var n = a.length - 1;
    while (n > 0) { var p = (n - 1) >> 1; if (a[p][0] <= a[n][0]) break; var t = a[p]; a[p] = a[n]; a[n] = t; n = p; }
  };
  Heap.prototype.pop = function () {
    var a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last; var i = 0;
      for (;;) {
        var l = 2 * i + 1, r = l + 1, m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break; var t = a[i]; a[i] = a[m]; a[m] = t; i = m;
      }
    }
    return top;
  };
  // Returns {status:'solved', actions:[...]} | {status:'unsolvable'} | {status:'gaveUp'}.
  function solve(start, opts) {
    opts = opts || {};
    var allowExtra = !!opts.allowExtra, maxNodes = opts.maxNodes || 60000, weight = opts.weight || 2;
    if (isWon(start)) return { status: 'solved', actions: [] };
    var nodes = [{ s: start, parent: -1, action: null, g: 0 }], best = {}, heap = new Heap();
    best[key(start)] = 0; heap.push(weight * estimate(start), 0);
    while (heap.a.length) {
      var idx = heap.pop()[1], n = nodes[idx];
      if (isWon(n.s)) {
        var path = [], i = idx;
        while (nodes[i].parent >= 0) { path.push(nodes[i].action); i = nodes[i].parent; }
        return { status: 'solved', actions: path.reverse() };
      }
      var acts = actions(n.s, allowExtra);
      for (var k = 0; k < acts.length; k++) {
        var t = cloneState(n.s);
        try { perform(t, acts[k]); } catch (e) { continue; }
        var g = n.g + 1, kk = key(t);
        if (best[kk] !== undefined && best[kk] <= g) continue;
        best[kk] = g;
        if (nodes.length > maxNodes) return { status: 'gaveUp' };
        nodes.push({ s: t, parent: idx, action: acts[k], g: g });
        heap.push(g + weight * estimate(t), nodes.length - 1);
      }
    }
    return { status: 'unsolvable' };
  }
  function isStranded(s, maxNodes) { return solve(s, { allowExtra: true, maxNodes: maxNodes || 40000 }).status === 'unsolvable'; }
  function hint(s) {
    var r = solve(s, { allowExtra: false });
    if (r.status === 'solved' && r.actions.length) return r.actions[0];
    r = solve(s, { allowExtra: true });
    return r.status === 'solved' && r.actions.length ? r.actions[0] : null;
  }
  function stars(level, moves) { return moves <= level.par ? 3 : (moves <= level.par * 1.5 ? 2 : 1); }

  // ---- Game session: moves, undo, stars ----
  function Game(level) { this.level = level; this.state = makeState(level); this.moves = 0; this.history = []; this.usedUndo = false; }
  Game.prototype.drag = function (from, index, to) {
    var next = cloneState(this.state), done = apply(next, { from: from, index: index, to: to });
    this.history.push({ s: this.state, moves: this.moves }); this.state = next; this.moves++; return done;
  };
  Game.prototype.addSpool = function () {
    if (!canAddSpool(this.state)) return false;
    var next = cloneState(this.state); addSpool(next);
    this.history.push({ s: this.state, moves: this.moves }); this.state = next; return true;
  };
  Game.prototype.undo = function () {
    var h = this.history.pop(); if (!h) return false;
    this.state = h.s; this.moves = h.moves; this.usedUndo = true; return true;
  };
  Game.prototype.isWon = function () { return isWon(this.state); };
  Game.prototype.stars = function () { return this.isWon() ? stars(this.level, this.moves) : 0; };

  var api = { FLOWERS: FLOWERS, BONUS_CAPACITY: BONUS_CAPACITY, makeState: makeState, cloneState: cloneState, check: check, grab: grab,
              apply: apply, applyRaw: applyRaw, reveal: reveal, isReady: isReady, legalMoves: legalMoves, actions: actions, perform: perform, addSpool: addSpool, canAddSpool: canAddSpool,
              isWon: isWon, solve: solve, isStranded: isStranded, hint: hint, stars: stars, Game: Game, key: key };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PGEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);

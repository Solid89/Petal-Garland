// Node parity test: replays the Swift solver's solutions through the JS engine, then solves every level in JS.
const E = require('./engine.js');
const fs = require('fs'), vm = require('vm');
const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(__dirname + '/levels.js', 'utf8'), ctx);
const levels = ctx.window.PG_LEVELS;
const parity = Object.assign({}, ...JSON.parse(fs.readFileSync(__dirname + '/parity.json', 'utf8')));
let fail = 0;
for (const lv of levels) {
  const g = new E.Game(lv);
  const sol = parity[String(lv.id)];
  if (!sol) { console.log('L' + lv.id, 'no swift solution'); fail++; continue; }
  try { for (const [f, i, t] of sol) g.drag(f, i, t); } catch (e) { console.log('L' + lv.id, 'swift move rejected by JS:', e.message); fail++; continue; }
  if (!g.isWon()) { console.log('L' + lv.id, 'swift solution does not win in JS'); fail++; continue; }
  if (g.moves !== sol.length) { console.log('L' + lv.id, 'move count mismatch'); fail++; }
  if (lv.par !== sol.length) { console.log('L' + lv.id, 'par', lv.par, 'vs swift solution', sol.length); fail++; }
  const r = E.solve(E.makeState(lv), { allowExtra: false, maxNodes: 300000 });
  if (r.status !== 'solved') { console.log('L' + lv.id, 'JS solver:', r.status); fail++; }
}
// Rule spot-checks mirroring the Swift tests.
const mk = (cords, queue) => E.makeState({ cords: cords, queue: queue || [] });
const plain = (cap, f) => ({ kind: 'plain', capacity: cap, flowers: f || [] });
let s = mk([plain(6, [1, 3, 4]), plain(6)]); E.apply(s, { from: 0, index: 1, to: 1 });
if (JSON.stringify(s.slots[1].flowers) !== '[3,4]') { console.log('segment drag broken'); fail++; }
s = mk([plain(6, [1, 2]), plain(6, [4, 1])]);
if (E.check(s, { from: 0, index: 1, to: 1 }) !== 'mismatch' || E.check(s, { from: 0, index: 0, to: 1 }) !== null) { console.log('connect rule broken'); fail++; }
s = mk([{ kind: 'order', capacity: 3, flowers: [], pattern: [1, 2, 1] }, plain(6, [1, 4, 2, 1])]);
if (E.check(s, { from: 1, index: 1, to: 0 }) !== 'mismatch') { console.log('order rule broken'); fail++; }
console.log(fail ? 'FAILED ' + fail : 'ALL OK: ' + levels.length + ' levels replayed and solved');
process.exit(fail ? 1 : 0);

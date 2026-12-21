// Generates the built-in sample puzzles (js/puzzles-builtin.js).
// Every puzzle is checked by the solver to have exactly one solution.
// Usage: node tools/generate.mjs
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { idx, rc, solve, randomSolution } from './solver.mjs';

const RC = i => { const [r, c] = rc(i); return `R${r + 1}C${c + 1}`; };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const orthNb = i => { const [r, c] = rc(i), o = []; if (r > 0) o.push(i - 9); if (r < 8) o.push(i + 9); if (c > 0) o.push(i - 1); if (c < 8) o.push(i + 1); return o; };
const kingNb = i => { const [r, c] = rc(i), o = []; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { if (!dr && !dc) continue; const R = r + dr, C = c + dc; if (R >= 0 && R < 9 && C >= 0 && C < 9) o.push(idx(R, C)); } return o; };
const allPairs = () => { const p = []; for (let i = 0; i < 81; i++) { const [r, c] = rc(i); if (c < 8) p.push([i, i + 1]); if (r < 8) p.push([i, i + 9]); } return p; };

// ---------- constraint builders ----------
function kropki(sol, { negative = true, keep = 1 } = {}) {
  const cons = [], fp = { ratio: [], difference: [] };
  for (const [a, b] of allPairs()) {
    const x = sol[a], y = sol[b];
    const w = Math.abs(x - y) === 1, bl = x === 2 * y || y === 2 * x;
    if ((w || bl) && Math.random() < keep) {
      const kind = w && bl ? (Math.random() < 0.5 ? 'white' : 'black') : w ? 'white' : 'black';
      cons.push({ type: 'pair', a, b, kind });
      fp[kind === 'white' ? 'difference' : 'ratio'].push({ cells: [RC(a), RC(b)], value: '' });
    } else if (negative && !w && !bl) cons.push({ type: 'pair', a, b, kind: 'noDot' });
  }
  if (negative) fp.negative = ['ratio'];
  return { cons, fp };
}
function xv(sol, { negative = true } = {}) {
  const cons = [], fp = { xv: [] };
  for (const [a, b] of allPairs()) {
    const s = sol[a] + sol[b];
    if (s === 10 || s === 5) { const kind = s === 10 ? 'X' : 'V'; cons.push({ type: 'pair', a, b, kind }); fp.xv.push({ cells: [RC(a), RC(b)], value: kind }); }
    else if (negative) cons.push({ type: 'pair', a, b, kind: 'noXV' });
  }
  if (negative) fp.negative = ['xv'];
  return { cons, fp };
}
function killerCages(sol, { coverage = 1, minSize = 2, maxSize = 5 } = {}) {
  const used = new Set(), cons = [], fp = { killercage: [] };
  for (const start of shuffle([...Array(81).keys()])) {
    if (used.has(start) || Math.random() > coverage) continue;
    const size = minSize + Math.floor(Math.random() * (maxSize - minSize + 1));
    const cage = [start], digits = new Set([sol[start]]); used.add(start);
    while (cage.length < size) {
      const opts = shuffle(cage.flatMap(orthNb)).filter(n => !used.has(n) && !digits.has(sol[n]));
      if (!opts.length) break;
      cage.push(opts[0]); used.add(opts[0]); digits.add(sol[opts[0]]);
    }
    const sum = cage.reduce((s, i) => s + sol[i], 0);
    cons.push({ type: 'killer', cells: cage, sum });
    fp.killercage.push({ cells: cage.map(RC), value: String(sum) });
  }
  return { cons, fp };
}
function littleKillers(sol, count) {
  const cons = [], fp = { littlekillersum: [] }, seen = new Set();
  const starts = [];
  for (let k = 0; k < 8; k++) {
    starts.push({ out: [-1, k - 1], dir: [1, 1], name: 'DR' }, { out: [-1, k + 1], dir: [1, -1], name: 'DL' },
      { out: [9, k - 1], dir: [-1, 1], name: 'UR' }, { out: [k + 1, -1], dir: [-1, 1], name: 'UR' });
  }
  for (const s of shuffle(starts)) {
    if (cons.length >= count) break;
    const cells = []; let [r, c] = s.out;
    for (;;) { r += s.dir[0]; c += s.dir[1]; if (r < 0 || r > 8 || c < 0 || c > 8) break; cells.push(idx(r, c)); }
    if (cells.length < 3 || cells.length > 8) continue;
    const key = [...cells].sort().join(), outKey = s.out.join(); if (seen.has(key) || seen.has(outKey)) continue; seen.add(key); seen.add(outKey);
    const sum = cells.reduce((a, i) => a + sol[i], 0);
    cons.push({ type: 'littleKiller', cells, sum });
    fp.littlekillersum.push({ cell: `R${s.out[0] + 1}C${s.out[1] + 1}`, cells: cells.map(RC), direction: s.name, value: String(sum) });
  }
  return { cons, fp };
}
function thermos(sol, count, used = new Set()) {
  const cons = [], fp = { thermometer: [] };
  let tries = 0;
  while (cons.length < count && tries++ < 5000) {
    const start = Math.floor(Math.random() * 81);
    if (used.has(start) || sol[start] > 4) continue;
    const path = [start], len = 4 + Math.floor(Math.random() * 3);
    while (path.length < len) {
      const last = path[path.length - 1];
      const opts = shuffle(kingNb(last)).filter(n => !used.has(n) && !path.includes(n) && sol[n] > sol[last] && sol[n] - sol[last] <= 3);
      if (!opts.length) break;
      path.push(opts[0]);
    }
    if (path.length < 4) continue;
    path.forEach(i => used.add(i));
    cons.push({ type: 'thermo', cells: path });
    fp.thermometer.push({ lines: [path.map(RC)] });
  }
  return { cons, fp, used };
}
function arrows(sol, count, used = new Set()) {
  const cons = [], fp = { arrow: [] };
  let tries = 0;
  while (cons.length < count && tries++ < 20000) {
    const circle = Math.floor(Math.random() * 81);
    if (used.has(circle) || sol[circle] < 4) continue;
    const len = 2 + Math.floor(Math.random() * 2);
    const find = (path, sum) => {
      if (path.length === len) return sum === sol[circle] ? path : null;
      for (const n of shuffle(kingNb(path[path.length - 1]))) {
        if (used.has(n) || n === circle || path.includes(n) || sum + sol[n] >= sol[circle] + (path.length + 1 === len ? 1 : 0)) continue;
        const r = find([...path, n], sum + sol[n]); if (r) return r;
      }
      return null;
    };
    const line = find([circle], 0);
    if (!line) continue;
    const cells = line.slice(1);
    [circle, ...cells].forEach(i => used.add(i));
    cons.push({ type: 'arrow', circle, line: cells });
    fp.arrow.push({ cells: [RC(circle)], lines: [[RC(circle), ...cells.map(RC)]] });
  }
  return { cons, fp, used };
}

// ---------- puzzle assembly ----------
function makeUnique(sol, cons, { extraGivens = 0, startGivens = [] } = {}) {
  const giv = new Array(81).fill(0);
  for (const i of startGivens) giv[i] = sol[i];
  for (let guard = 0; guard < 81; guard++) {
    const res = solve(giv, cons, { limit: 2, random: true, maxNodes: 300000 });
    if (res.count === 1 && !res.aborted) break;
    let pick;
    if (res.count >= 2) {
      const diff = [...Array(81).keys()].filter(i => res.solutions[0][i] !== res.solutions[1][i]);
      pick = diff[Math.floor(Math.random() * diff.length)];
    } else {
      const empty = [...Array(81).keys()].filter(i => !giv[i]);
      pick = empty[Math.floor(Math.random() * empty.length)];
    }
    giv[pick] = sol[pick];
  }
  // Remove givens that are not needed.
  for (const i of shuffle([...Array(81).keys()])) {
    if (!giv[i]) continue;
    const v = giv[i]; giv[i] = 0;
    const res = solve(giv, cons, { limit: 2, maxNodes: 300000 });
    if (res.count !== 1 || res.aborted) giv[i] = v;
  }
  // Easier puzzles get a few helpful extra givens back.
  const empty = shuffle([...Array(81).keys()].filter(i => !giv[i]));
  for (let k = 0; k < extraGivens; k++) giv[empty[k]] = sol[empty[k]];
  const check = solve(giv, cons, { limit: 2, maxNodes: 3e6 });
  if (check.count !== 1 || check.solutions[0].join('') !== sol.join('')) throw new Error('not unique');
  return { giv, nodes: check.nodes };
}

function merge(...parts) {
  const cons = [], fp = {};
  for (const p of parts) {
    cons.push(...p.cons);
    for (const [k, v] of Object.entries(p.fp)) fp[k] = k === 'negative' ? [...(fp[k] || []), ...v] : [...(fp[k] || []), ...v];
  }
  return { cons, fp };
}

const RULES = {
  normal: 'Normal sudoku rules apply: place 1-9 once each in every row, column and 3x3 box.',
  kropkiNeg: 'Digits separated by a white dot are consecutive. Digits separated by a black dot are in a 1:2 ratio. Not all possible dots are given... except they are: if there is no dot between two cells, neither relationship holds.',
  kropki: 'Digits separated by a white dot are consecutive. Digits separated by a black dot are in a 1:2 ratio. Not all possible dots are given.',
  xvNeg: 'Digits joined by an X sum to 10. Digits joined by a V sum to 5. All possible X and V are given.',
  killer: 'Digits in a cage may not repeat and must sum to the small clue in the top-left of the cage.',
  lk: 'Clues outside the grid give the sum of the digits along the indicated diagonal. Digits may repeat along a diagonal.',
  thermo: 'Digits along a thermometer strictly increase from the bulb end.',
  arrow: 'Digits along an arrow sum to the digit in its circle. Digits may repeat along an arrow if allowed by other rules.',
};

const recipes = [
  { id: 'sample-kropki-1', title: 'Dotted Warm-up', difficulty: 1, types: ['Kropki', 'Full Kropki'], rules: [RULES.kropkiNeg], extra: 10,
    build: s => kropki(s, { negative: true }) },
  { id: 'sample-kropki-2', title: 'Black and White', difficulty: 3, types: ['Kropki', 'Full Kropki'], rules: [RULES.kropkiNeg], extra: 0,
    build: s => kropki(s, { negative: true }) },
  { id: 'sample-kropki-3', title: 'A Few Good Dots', difficulty: 3, types: ['Kropki'], rules: [RULES.kropki], extra: 2,
    build: s => kropki(s, { negative: false, keep: 0.55 }) },
  { id: 'sample-xv-1', title: 'Dominoes', difficulty: 2, types: ['XV', 'Full XV'], rules: [RULES.xvNeg], extra: 3,
    build: s => xv(s, { negative: true }) },
  { id: 'sample-killer-1', title: 'Cage Match', difficulty: 2, types: ['Killer'], rules: [RULES.killer], extra: 2,
    build: s => killerCages(s, { coverage: 1, minSize: 2, maxSize: 4 }) },
  { id: 'sample-lk-1', title: 'Corner Pockets', difficulty: 3, types: ['Killer', 'Little Killer'], rules: [RULES.killer, RULES.lk], extra: 0,
    build: s => merge(killerCages(s, { coverage: 0.25, minSize: 2, maxSize: 4 }), littleKillers(s, 6)) },
  { id: 'sample-thermo-1', title: 'Heatwave', difficulty: 2, types: ['Thermo'], rules: [RULES.thermo], extra: 2,
    build: s => thermos(s, 8) },
  { id: 'sample-arrow-1', title: 'Pointed Remarks', difficulty: 2, types: ['Arrow'], rules: [RULES.arrow], extra: 2,
    build: s => arrows(s, 8) },
  { id: 'sample-combo-1', title: 'Kropki Thermals', difficulty: 4, types: ['Kropki', 'Thermo'], rules: [RULES.kropki, RULES.thermo], extra: 0,
    build: s => { const t = thermos(s, 4); return merge(t, kropki(s, { negative: false, keep: 0.4 })); } },
  { id: 'sample-combo-2', title: 'Arrows in the Dark', difficulty: 4, types: ['Arrow', 'Kropki', 'XV'], rules: [RULES.arrow, RULES.kropki, 'Digits joined by an X sum to 10. Digits joined by a V sum to 5. Not all X and V are given.'], extra: 0,
    build: s => { const a = arrows(s, 4); const x = xv(s, { negative: false }); x.cons = x.cons.filter((_, k) => k % 2 === 0); x.fp.xv = x.fp.xv.filter((_, k) => k % 2 === 0); return merge(a, x, kropki(s, { negative: false, keep: 0.3 })); } },
];

const require = createRequire(import.meta.url);
const out = [];
for (const rec of recipes) {
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      const sol = randomSolution();
      const { cons, fp } = rec.build(sol);
      const t0 = Date.now();
      const { giv, nodes } = makeUnique(sol, cons, { extraGivens: rec.extra });
      const nGiv = giv.filter(Boolean).length;
      const fpuz = {
        size: 9, title: rec.title, author: 'Generated sample', ruleset: [RULES.normal, ...rec.rules].join('\n'),
        grid: Array.from({ length: 9 }, (_, r) => Array.from({ length: 9 }, (_, c) => giv[idx(r, c)] ? { value: giv[idx(r, c)], given: true } : {})),
        solution: sol, ...fp,
      };
      out.push({
        id: rec.id, title: rec.title, author: 'Generated sample', types: rec.types, difficulty: rec.difficulty,
        rating: null, solves: null, source: 'Generated locally by tools/generate.mjs', builtin: true,
        data: 'fpuzzles' + LZ(JSON.stringify(fpuz)),
      });
      console.log(`${rec.id}: ${nGiv} givens, ${cons.length} constraints, ${nodes} nodes, ${Date.now() - t0}ms`);
      break;
    } catch (e) { console.log(`${rec.id}: retry (${e.message})`); }
  }
}

function LZ(str) {
  globalThis.window = globalThis.window || {};
  if (!globalThis.window.SPFormat) require('../js/vendor/sudokupad-format.js');
  return globalThis.window.SPFormat.loadFPuzzle.compressPuzzle(str);
}

writeFileSync(new URL('../js/puzzles-builtin.js', import.meta.url),
  '// Generated by tools/generate.mjs - sample puzzles, each verified to have a unique solution.\n' +
  'window.BUILTIN_PUZZLES = ' + JSON.stringify(out, null, 1) + ';\n');
console.log(`wrote ${out.length} puzzles`);

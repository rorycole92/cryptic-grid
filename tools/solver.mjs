// Small constraint solver used to build and verify the sample puzzles.
// Supports normal sudoku rules plus killer cages, little killers, arrows,
// thermos, kropki dots and XV (each with an optional negative constraint).

export const idx = (r, c) => r * 9 + c;
export const rc = i => [Math.floor(i / 9), i % 9];

export const PEERS = (() => {
  const peers = [];
  for (let i = 0; i < 81; i++) {
    const [r, c] = rc(i), s = new Set();
    for (let k = 0; k < 9; k++) { s.add(idx(r, k)); s.add(idx(k, c)); }
    const br = r - r % 3, bc = c - c % 3;
    for (let dr = 0; dr < 3; dr++) for (let dc = 0; dc < 3; dc++) s.add(idx(br + dr, bc + dc));
    s.delete(i);
    peers.push([...s]);
  }
  return peers;
})();

const sumSmallest = (used, k) => { let s = 0; for (let d = 1; d <= 9 && k > 0; d++) if (!used.has(d)) { s += d; k--; } return k > 0 ? Infinity : s; };
const sumLargest = (used, k) => { let s = 0; for (let d = 9; d >= 1 && k > 0; d--) if (!used.has(d)) { s += d; k--; } return k > 0 ? -Infinity : s; };

// Each checker returns false when the partial grid already breaks the rule.
export const checkers = {
  killer({ cells, sum }, g) {
    const used = new Set(); let s = 0, k = 0;
    for (const i of cells) { const v = g[i]; if (!v) { k++; continue; } if (used.has(v)) return false; used.add(v); s += v; }
    if (sum == null) return true;
    if (k === 0) return s === sum;
    return s + sumSmallest(used, k) <= sum && s + sumLargest(used, k) >= sum;
  },
  littleKiller({ cells, sum }, g) {
    let s = 0, k = 0;
    for (const i of cells) { const v = g[i]; if (v) s += v; else k++; }
    return k === 0 ? s === sum : (s + k <= sum && s + 9 * k >= sum);
  },
  thermo({ cells }, g) {
    const n = cells.length; let lastI = -1, lastV = 0;
    for (let i = 0; i < n; i++) {
      const v = g[cells[i]]; if (!v) continue;
      if (v < i + 1 || v > 9 - (n - 1 - i)) return false;
      if (lastI >= 0 && v - lastV < i - lastI) return false;
      lastI = i; lastV = v;
    }
    return true;
  },
  arrow({ circle, line }, g) {
    const c = g[circle]; let s = 0, k = 0;
    for (const i of line) { const v = g[i]; if (v) s += v; else k++; }
    if (!c) return s + k <= 9;
    return k === 0 ? s === c : (s + k <= c && s + 9 * k >= c);
  },
  pair({ a, b, kind }, g) {
    const x = g[a], y = g[b]; if (!x || !y) return true;
    const w = Math.abs(x - y) === 1, bl = x === 2 * y || y === 2 * x, X = x + y === 10, V = x + y === 5;
    switch (kind) {
      case 'white': return w;
      case 'black': return bl;
      case 'noDot': return !w && !bl;
      case 'X': return X;
      case 'V': return V;
      case 'noXV': return !X && !V;
    }
    return true;
  },
};

export function buildIndex(constraints) {
  const byCell = Array.from({ length: 81 }, () => []);
  for (const con of constraints) {
    const cells = con.type === 'arrow' ? [con.circle, ...con.line] : con.type === 'pair' ? [con.a, con.b] : con.cells;
    for (const i of cells) byCell[i].push(con);
  }
  return byCell;
}

function candidates(g, i, byCell) {
  let mask = 0x3fe;
  for (const p of PEERS[i]) if (g[p]) mask &= ~(1 << g[p]);
  const out = [];
  for (let d = 1; d <= 9; d++) {
    if (!(mask & (1 << d))) continue;
    g[i] = d;
    let ok = true;
    for (const con of byCell[i]) if (!checkers[con.type](con, g)) { ok = false; break; }
    g[i] = 0;
    if (ok) out.push(d);
  }
  return out;
}

// Counts solutions up to `limit`. Returns {count, solutions, nodes}.
export function solve(givens, constraints, { limit = 2, random = false, maxNodes = 2e6 } = {}) {
  const g = Int8Array.from(givens);
  const byCell = buildIndex(constraints);
  for (let i = 0; i < 81; i++) {
    if (!g[i]) continue;
    for (const p of PEERS[i]) if (g[p] === g[i]) return { count: 0, solutions: [], nodes: 0 };
    for (const con of byCell[i]) if (!checkers[con.type](con, g)) return { count: 0, solutions: [], nodes: 0 };
  }
  const solutions = []; let nodes = 0, aborted = false;
  const rec = () => {
    if (solutions.length >= limit || aborted) return;
    if (++nodes > maxNodes) { aborted = true; return; }
    let best = -1, bestC = null;
    for (let i = 0; i < 81; i++) {
      if (g[i]) continue;
      const c = candidates(g, i, byCell);
      if (c.length === 0) return;
      if (!bestC || c.length < bestC.length) { best = i; bestC = c; if (c.length === 1) break; }
    }
    if (best < 0) { solutions.push(Array.from(g)); return; }
    if (random) bestC.sort(() => Math.random() - 0.5);
    for (const d of bestC) { g[best] = d; rec(); g[best] = 0; if (solutions.length >= limit) return; }
  };
  rec();
  return { count: solutions.length, solutions, nodes, aborted };
}

export function randomSolution() {
  return solve(new Array(81).fill(0), [], { limit: 1, random: true }).solutions[0];
}

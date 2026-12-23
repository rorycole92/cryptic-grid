// Play screen: selection, entry modes (incl. Smart), undo/redo, error glow, timer, completion.
(function () {
  const MODES = ['normal', 'corner', 'centre', 'colour', 'smart'];
  const MODE_LABEL = { normal: 'Normal', corner: 'Corner', centre: 'Centre', colour: 'Colour', smart: 'Smart' };

  let G = null; // current game

  const emptyCell = () => ({ v: 0, corner: [], centre: [], colours: [] });

  function open(entry, model, root, store) {
    close();
    const saved = store.getProgress(entry.id);
    const n = model.rows * model.cols;
    G = {
      entry, model, root, store,
      cells: saved && saved.cells && saved.cells.length === n ? saved.cells.map(c => Object.assign(emptyCell(), c)) : Array.from({ length: n }, emptyCell),
      selected: new Set(), mode: Settings.get().startMode === 'normal' ? 'normal' : 'smart', tempMode: null,
      history: [], future: [], errors: new Set(),
      elapsed: saved ? saved.elapsed || 0 : 0, solved: !!(saved && saved.solved), runningSince: null,
      dragging: false, dragAdd: true, lastClick: { i: -1, t: 0 },
      cageOut: (saved && saved.cageOut) || {}, // cage index -> combinations shaded as not viable
    };
    G.cageOf = buildCageIndex(model);
    G.edgeClues = buildEdgeClues(model);
    buildUI();
    G.board = Render.createBoard(root.querySelector('.board-svg'), model);
    bindBoard();
    G.keyHandler = onKey; G.keyUpHandler = onKeyUp;
    document.addEventListener('keydown', G.keyHandler);
    document.addEventListener('keyup', G.keyUpHandler);
    G.visHandler = () => { document.hidden ? pauseTimer() : startTimer(); };
    document.addEventListener('visibilitychange', G.visHandler);
    G.tick = setInterval(updateTimer, 500);
    startTimer();
    recompute();
  }

  function close() {
    if (!G) return;
    persist();
    document.removeEventListener('keydown', G.keyHandler);
    document.removeEventListener('keyup', G.keyUpHandler);
    document.removeEventListener('visibilitychange', G.visHandler);
    clearInterval(G.tick);
    G = null;
  }

  function buildCageIndex(m) {
    const map = new Map();
    m.cages.forEach((cg, k) => cg.cells.forEach(([r, c]) => {
      const i = r * m.cols + c; if (!map.has(i)) map.set(i, []); map.get(i).push(k);
    }));
    return map;
  }

  // Pairs of cells with a small clue (kropki dot, X, V...) centred on their shared edge, as "i:j" keys.
  function buildEdgeClues(m) {
    const out = new Set(), near = (a, b) => Math.abs(a - b) < 0.08;
    [...m.underlays, ...m.overlays].forEach(o => {
      if (!o.center || (o.width || 0) > 0.7 || (o.height || 0) > 0.7) return;
      const [r, c] = o.center, rI = near(r, Math.round(r)), cI = near(c, Math.round(c));
      const rH = near(r - Math.floor(r), 0.5), cH = near(c - Math.floor(c), 0.5);
      let a, b;
      if (rI && cH) { a = [Math.round(r) - 1, Math.floor(c)]; b = [Math.round(r), Math.floor(c)]; }
      else if (cI && rH) { a = [Math.floor(r), Math.round(c) - 1]; b = [Math.floor(r), Math.round(c)]; }
      else return;
      if (Math.min(a[0], a[1], b[0], b[1]) < 0 || Math.max(a[0], b[0]) >= m.rows || Math.max(a[1], b[1]) >= m.cols) return;
      const i = a[0] * m.cols + a[1], j = b[0] * m.cols + b[1];
      out.add(Math.min(i, j) + ':' + Math.max(i, j));
    });
    return out;
  }

  // ---------- UI ----------
  function buildUI() {
    const { model, entry, root } = G;
    const size = model.size;
    const types = (entry.types || model.detectedTypes || []).map(t => `<span class="chip sm">${t}</span>`).join('');
    root.innerHTML = `
      <header class="play-top">
        <button class="icon-btn" data-act="back" title="Back to library">&#8592;</button>
        <div class="play-title"><div class="t">${esc(entry.title || model.title)}</div><div class="a">by ${esc(entry.author || model.author)}</div></div>
        <div class="timer" title="Time">0:00</div>
        <button class="icon-btn" data-act="rules" title="Rules">?</button>
        <button class="icon-btn" data-act="settings" title="Settings">&#9881;</button>
      </header>
      <div class="play-body">
        <div class="board-wrap"><svg class="board-svg" xmlns="http://www.w3.org/2000/svg"></svg></div>
        <aside class="controls">
          <div class="pad">
            <div class="modes">
              ${MODES.map(m => `<button class="mode-btn" data-mode="${m}" title="${MODE_LABEL[m]} (${{ normal: 'Z', corner: 'X', centre: 'C', colour: 'V', smart: 'B' }[m]})">
                <span class="mode-icon mi-${m}">${modeIcon(m)}</span><span class="mode-name">${MODE_LABEL[m]}</span>${m === 'smart' ? '<span class="smart-now"></span>' : ''}</button>`).join('')}
            </div>
            <div class="keys">
              ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button class="key" data-digit="${d}" ${d > size ? 'disabled' : ''}><span class="kd">${d}</span><span class="kc"></span></button>`).join('')}
              <button class="key wide" data-act="delete" title="Delete / Backspace">Delete</button>
            </div>
          </div>
          <div class="actions">
            <button data-act="undo" title="Undo (Ctrl+Z)">&#8630; Undo</button>
            <button data-act="redo" title="Redo (Ctrl+Y)">&#8631; Redo</button>
            <button data-act="restart">Restart</button>
            <button data-act="check" class="primary">Check</button>
          </div>
          <div class="cage-help" hidden></div>
          <div class="rules-box">
            <div class="types">${types}</div>
            <div class="rules-text">${formatRules(entry.rules || model.rules)}</div>
            ${entry.source && /^https?:/.test(entry.source) ? `<a class="src" href="${esc(entry.source)}" target="_blank" rel="noopener">Puzzle page &#8599;</a>` : ''}
            ${model.fog ? '<p class="warn">Note: this is a fog-of-war puzzle; fog is not supported here, so the whole grid is visible.</p>' : ''}
          </div>
        </aside>
      </div>`;
    root.querySelectorAll('.mode-btn').forEach(b => b.addEventListener('click', () => chooseMode(b.dataset.mode)));
    root.querySelectorAll('.key[data-digit]').forEach(b => b.addEventListener('click', () => input(+b.dataset.digit)));
    root.querySelector('[data-act="delete"]').addEventListener('click', () => del());
    root.querySelector('[data-act="undo"]').addEventListener('click', undo);
    root.querySelector('[data-act="redo"]').addEventListener('click', redo);
    root.querySelector('[data-act="restart"]').addEventListener('click', restart);
    root.querySelector('[data-act="check"]').addEventListener('click', () => check(true));
    root.querySelector('[data-act="rules"]').addEventListener('click', showRules);
    root.querySelector('[data-act="back"]').addEventListener('click', () => { location.hash = 'library'; });
    root.querySelector('[data-act="settings"]').addEventListener('click', () => window.App.openSettings());
    // Keep the pad from stealing selection when clicked.
    root.querySelector('.controls').addEventListener('pointerdown', e => e.stopPropagation());
    root.addEventListener('pointerdown', e => { if (!e.target.closest('.board-svg') && !e.target.closest('header')) { G.selected.clear(); selectionChanged(); } });
  }

  function modeIcon(m) {
    switch (m) {
      case 'normal': return '<b>1</b>';
      case 'corner': return '<i class="c1">1</i><i class="c2">2</i><i class="c3">3</i>';
      case 'centre': return '<i>12</i>';
      case 'colour': return '<i class="cw"></i>';
      case 'smart': return '<i>&#10022;</i>';
    }
  }

  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  function formatRules(t) {
    if (!t) return '<p class="muted">No rules text included with this puzzle. Check the puzzle page.</p>';
    return esc(t).split(/\n+/).map(p => `<p>${p}</p>`).join('');
  }

  // ---------- smart mode ----------
  function hasMarks(i) { const c = G.cells[i]; return !!(c.v || G.model.givens[i] || c.corner.length || c.centre.length); }

  // Smart mode is decided when the selection changes, so typing several pencil
  // marks into a freshly selected empty cell keeps going into the centre.
  function selectionChanged() { if (G.selected.size) G.keyHighlight = 0; G.smartLocked = computeSmart(); recompute(false); }
  function smartResolve() { return G.smartLocked || computeSmart(); }
  function computeSmart() {
    const sel = [...G.selected];
    if (!sel.length) return 'normal';
    if (sel.length === 1) return hasMarks(sel[0]) ? 'normal' : 'centre';
    const { cols, regionOf } = G.model;
    // All selected cells inside one killer cage -> centre
    const first = G.cageOf.get(sel[0]) || [];
    if (first.some(k => sel.every(i => (G.cageOf.get(i) || []).includes(k)))) return 'centre';
    // Two cells joined by a dot / X / V on their shared edge -> centre
    if (sel.length === 2 && G.edgeClues.has(Math.min(...sel) + ':' + Math.max(...sel))) return 'centre';
    // All within one box/region -> corner
    if (sel.every(i => regionOf[i] === regionOf[sel[0]])) return 'corner';
    // A row or a column -> centre
    const r0 = Math.floor(sel[0] / cols), c0 = sel[0] % cols;
    if (sel.every(i => Math.floor(i / cols) === r0) || sel.every(i => i % cols === c0)) return 'centre';
    return 'centre';
  }

  // Picking Smart while already in Smart cycles its choice for the current selection:
  // Normal -> Corner -> Centre -> Normal. Selecting other cells goes back to the automatic choice.
  const SMART_CYCLE = ['normal', 'corner', 'centre'];
  function chooseMode(m) {
    if (m === 'smart' && G.mode === 'smart' && !G.tempMode && G.selected.size) {
      const cur = SMART_CYCLE.indexOf(smartResolve());
      G.smartLocked = SMART_CYCLE[(cur + 1) % SMART_CYCLE.length];
    } else G.mode = m;
    refreshControls();
  }

  function effectiveMode() {
    const m = G.tempMode || G.mode;
    return m === 'smart' ? smartResolve() : m;
  }

  // ---------- editing ----------
  function snapshot() { return JSON.stringify(G.cells); }
  function commit(before) {
    if (before === snapshot()) return;
    G.history.push(before); if (G.history.length > 500) G.history.shift();
    G.future = [];
    recompute(); persist();
  }

  function input(d) {
    if (!G) return;
    // No cells selected: the number shows where that digit is (press it again to turn off).
    if (!G.selected.size) { G.keyHighlight = G.keyHighlight === d ? 0 : d; recompute(false); return; }
    const mode = effectiveMode();
    const before = snapshot();
    const giv = G.model.givens;
    const sel = [...G.selected];
    if (mode === 'colour') {
      const k = d - 1;
      const all = sel.every(i => G.cells[i].colours.includes(k));
      sel.forEach(i => {
        const cs = G.cells[i].colours;
        if (all) G.cells[i].colours = cs.filter(x => x !== k);
        else if (!cs.includes(k)) G.cells[i].colours = [...cs, k].sort((a, b) => a - b);
      });
    } else if (mode === 'normal') {
      const targets = sel.filter(i => !giv[i]);
      if (!targets.length) return;
      const all = targets.every(i => G.cells[i].v === d);
      targets.forEach(i => { G.cells[i].v = all ? 0 : d; });
      if (!all && Settings.get().autoRemoveMarks) clearPencilFromPeers(targets, d);
    } else {
      const key = mode === 'corner' ? 'corner' : 'centre';
      const targets = sel.filter(i => !giv[i] && !G.cells[i].v);
      if (!targets.length) return;
      const all = targets.every(i => G.cells[i][key].includes(d));
      targets.forEach(i => {
        const arr = G.cells[i][key];
        G.cells[i][key] = all ? arr.filter(x => x !== d) : (arr.includes(d) ? arr : [...arr, d].sort((a, b) => a - b));
      });
      if (key === 'centre' && G.mode === 'smart' && !G.tempMode) tidyCorners(targets);
    }
    commit(before);
  }

  // Smart mode: once a digit's centre marks in a box sit in exactly the cells where it was
  // corner-marked, the corner marks say nothing new, so they are removed.
  function tidyCorners(cells) {
    const { regionOf, playable } = G.model;
    new Set(cells.map(i => regionOf[i])).forEach(reg => {
      if (reg === undefined || reg < 0) return;
      const box = [];
      for (let j = 0; j < G.cells.length; j++) if (playable[j] && regionOf[j] === reg && !G.cells[j].v && !G.model.givens[j]) box.push(j);
      for (let d = 1; d <= 9; d++) {
        const corner = box.filter(j => G.cells[j].corner.includes(d));
        if (!corner.length) continue;
        const centre = box.filter(j => G.cells[j].centre.includes(d));
        if (centre.length === corner.length && centre.every(j => corner.includes(j)))
          corner.forEach(j => { G.cells[j].corner = G.cells[j].corner.filter(x => x !== d); });
      }
    });
  }

  function clearPencilFromPeers(cells, d) {
    const { cols, rows, regionOf } = G.model;
    cells.forEach(i => {
      const r = Math.floor(i / cols), c = i % cols;
      for (let j = 0; j < rows * cols; j++) {
        if (j === i) continue;
        if (G.model.playable[j] && (Math.floor(j / cols) === r || j % cols === c || regionOf[j] === regionOf[i])) {
          G.cells[j].corner = G.cells[j].corner.filter(x => x !== d);
          G.cells[j].centre = G.cells[j].centre.filter(x => x !== d);
        }
      }
    });
  }

  function del() {
    if (!G || !G.selected.size) return;
    const before = snapshot();
    const sel = [...G.selected];
    const mode = G.tempMode || G.mode;
    const giv = G.model.givens;
    if (mode === 'colour') sel.forEach(i => { G.cells[i].colours = []; });
    else if (sel.some(i => !giv[i] && G.cells[i].v)) sel.forEach(i => { if (!giv[i]) G.cells[i].v = 0; });
    else if (mode === 'corner') sel.forEach(i => { G.cells[i].corner = []; });
    else if (mode === 'centre') sel.forEach(i => { G.cells[i].centre = []; });
    else if (sel.some(i => G.cells[i].corner.length || G.cells[i].centre.length)) sel.forEach(i => { G.cells[i].corner = []; G.cells[i].centre = []; });
    else sel.forEach(i => { G.cells[i].colours = []; });
    commit(before);
  }

  function undo() { if (!G.history.length) return; G.future.push(snapshot()); G.cells = JSON.parse(G.history.pop()); recompute(); persist(); }
  function redo() { if (!G.future.length) return; G.history.push(snapshot()); G.cells = JSON.parse(G.future.pop()); recompute(); persist(); }
  function restart() {
    window.App.confirm('Restart this puzzle? All your digits, marks and colours will be cleared.', 'Restart').then(ok => {
      if (!ok) return;
      const before = snapshot();
      G.cells = G.cells.map(emptyCell); G.cageOut = {};
      G.elapsed = 0; G.solved = false; G.runningSince = null; startTimer();
      commit(before);
    });
  }

  // ---------- errors & completion ----------
  function computeErrors() {
    const { rows, cols, regionOf, givens } = G.model;
    const val = i => givens[i] || G.cells[i].v;
    const errs = new Set();
    const groups = [];
    const pl = G.model.playable;
    for (let r = 0; r < rows; r++) groups.push([...Array(cols).keys()].map(c => r * cols + c).filter(i => pl[i]));
    for (let c = 0; c < cols; c++) groups.push([...Array(rows).keys()].map(r => r * cols + c).filter(i => pl[i]));
    const reg = {};
    regionOf.forEach((g, i) => { if (g >= 0) (reg[g] = reg[g] || []).push(i); });
    groups.push(...Object.values(reg));
    for (const g of groups) {
      const seen = {};
      for (const i of g) { const v = val(i); if (!v) continue; (seen[v] = seen[v] || []).push(i); }
      for (const k in seen) if (seen[k].length > 1) seen[k].forEach(i => errs.add(i));
    }
    return errs;
  }

  function isFull() { return G.model.givens.every((g, i) => !G.model.playable[i] || g || G.cells[i].v); }

  function check(manual) {
    const errs = computeErrors();
    const sol = G.model.solution;
    const val = i => G.model.givens[i] || G.cells[i].v;
    if (isFull()) {
      if (errs.size) { if (manual) window.App.toast('Something is not right: some digits repeat.'); return; }
      if (sol) {
        const ok = G.model.givens.every((_, i) => !G.model.playable[i] || sol[i] == null || String(val(i)) === sol[i]);
        if (ok) return solvedNow();
        if (manual) window.App.toast('That does not match the solution. Keep looking!');
        else window.App.toast('Grid is full, but something is not right.');
        return;
      }
      return solvedNow(true);
    }
    if (!manual) return;
    if (errs.size) return window.App.toast('Some digits repeat in a row, column or box.');
    if (sol) {
      const wrong = G.cells.some((c, i) => c.v && sol[i] != null && String(c.v) !== sol[i]);
      window.App.toast(wrong ? 'There is a mistake somewhere.' : 'No mistakes so far.');
    } else window.App.toast('No repeated digits. (This puzzle has no stored solution, so other rules cannot be checked.)');
  }

  function solvedNow(unverified) {
    const first = !G.solved;
    G.solved = true; pauseTimer(); persist(true);
    if (first) window.App.celebrate(G.entry, fmtTime(G.elapsed), unverified);
  }

  // ---------- drawing ----------
  function recompute(checkDone = true) {
    G.errors = Settings.get().showErrors ? computeErrors() : new Set();
    const st = Settings.get();
    let highlightDigit = !G.selected.size && st.highlightSame ? G.keyHighlight || 0 : 0, peers = null;
    if (G.selected.size === 1) {
      const i = [...G.selected][0];
      if (st.highlightSame) highlightDigit = G.model.givens[i] || G.cells[i].v;
      if (st.highlightPeers) {
        const { cols, rows, regionOf } = G.model; const r = Math.floor(i / cols), c = i % cols; peers = new Set();
        for (let j = 0; j < rows * cols; j++) if (G.model.playable[j] && (Math.floor(j / cols) === r || j % cols === c || regionOf[j] === regionOf[i])) peers.add(j);
      }
    }
    Render.drawDynamic(G.board, { cells: G.cells, selected: G.selected, errors: G.errors }, { palette: Settings.gridPalette(), defs: Settings.gridDefs(), highlightDigit, peers });
    refreshControls();
    if (checkDone && !G.solved && isFull()) check(false);
  }

  function refreshControls() {
    const active = G.tempMode || G.mode;
    G.root.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === active));
    const resolved = effectiveMode();
    const sn = G.root.querySelector('.smart-now');
    if (sn) sn.textContent = active === 'smart' && G.selected.size ? '→ ' + MODE_LABEL[resolved] : '';
    const keys = G.root.querySelector('.keys');
    keys.className = 'keys km-' + resolved;
    const pal = Settings.get().palette;
    // A digit placed in every row (e.g. all nine 5s) darkens its key.
    const placed = new Array(10).fill(0);
    G.cells.forEach((c, i) => { const v = +(G.model.givens[i] || c.v) || 0; if (v && G.model.playable[i]) placed[v]++; });
    const need = G.model.size;
    G.root.querySelectorAll('.key[data-digit]').forEach(b => {
      const k = +b.dataset.digit - 1;
      b.classList.toggle('hl', !G.selected.size && G.keyHighlight === k + 1 && resolved !== 'colour');
      b.classList.toggle('done', !!need && resolved !== 'colour' && placed[k + 1] >= need);
      b.querySelector('.kc').style.background = resolved === 'colour' ? Settings.cssSwatch(pal[k]) : '';
    });
    renderCageHelp();
    G.root.querySelector('[data-act="undo"]').disabled = !G.history.length;
    G.root.querySelector('[data-act="redo"]').disabled = !G.future.length;
  }

  // ---------- killer cage helper ----------
  // When the selection sits inside one killer cage with a total, list the digit combinations
  // that make that total. Tapping a combination shades it as not viable (saved with progress).
  function cageCombos(n, total, maxD) {
    const out = [], pick = [];
    (function go(start, left, sum) {
      if (!left) { if (sum === total) out.push(pick.join('')); return; }
      for (let d = start; d <= maxD; d++) {
        if (sum + d > total) break;
        pick.push(d); go(d + 1, left - 1, sum + d); pick.pop();
      }
    })(1, n, 0);
    return out;
  }
  function selectedCage() {
    const sel = [...G.selected];
    if (!sel.length) return -1;
    let best = -1;
    (G.cageOf.get(sel[0]) || []).forEach(k => {
      const cg = G.model.cages[k];
      if (!/^\d+$/.test(String(cg.value || '').trim())) return;
      if (!sel.every(i => (G.cageOf.get(i) || []).includes(k))) return;
      if (best < 0 || cg.cells.length < G.model.cages[best].cells.length) best = k;
    });
    return best;
  }
  // Selection touching two or more killer cages with totals: show the cages' combined total.
  function renderCageSum(box) {
    const sel = [...G.selected];
    if (sel.length < 2) return false;
    const ks = new Set();
    sel.forEach(i => (G.cageOf.get(i) || []).forEach(k => { if (/^\d+$/.test(String(G.model.cages[k].value || '').trim())) ks.add(k); }));
    if (ks.size < 2) return false;
    const cages = [...ks].map(k => G.model.cages[k]);
    const total = cages.reduce((t, cg) => t + +String(cg.value).trim(), 0);
    const cageCells = new Set(); cages.forEach(cg => cg.cells.forEach(([r, c]) => cageCells.add(r * G.model.cols + c)));
    const inside = sel.filter(i => cageCells.has(i)).length, outside = sel.length - inside;
    const exact = inside === cageCells.size && !outside;
    const note = exact ? `Selection covers these ${cages.length} cages exactly (${cageCells.size} cells).`
      : `Selection: ${inside} of the ${cageCells.size} cells in these cages${outside ? `, plus ${outside} cell${outside === 1 ? '' : 's'} outside them` : ''}.`;
    const key = 'sum|' + [...ks].sort((a, b) => a - b).join(',') + '|' + inside + '|' + outside;
    box.hidden = false;
    if (box.dataset.key === key) return true;
    box.dataset.key = key;
    box.innerHTML = `<div class="ch-head"><b>Cages total ${total}</b><span class="muted">${cages.length} cages</span></div>
      <div class="ch-sum">${cages.map(cg => `<span class="combo">${esc(String(cg.value).trim())}</span>`).join('<span class="plus">+</span>')}<span class="plus">=</span><span class="combo total">${total}</span></div>
      <p class="muted small ch-note">${note}</p>`;
    return true;
  }

  function renderCageHelp() {
    const box = G.root.querySelector('.cage-help');
    const k = Settings.get().cageHelper === false ? -1 : selectedCage();
    if (k < 0) { if (Settings.get().cageHelper === false || !renderCageSum(box)) { box.hidden = true; box.dataset.key = ''; } return; }
    const cg = G.model.cages[k], total = +String(cg.value).trim(), n = cg.cells.length;
    const combos = n <= 9 ? cageCombos(n, total, Math.min(9, G.model.size)) : [];
    const out = G.cageOut[k] || [];
    const key = k + '|' + out.join(',');
    box.hidden = false;
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    box.innerHTML = `<div class="ch-head"><b>Cage ${total}</b><span class="muted">${n} cell${n === 1 ? '' : 's'} · ${combos.length} combination${combos.length === 1 ? '' : 's'}</span>
        ${out.length ? '<button class="link ch-reset">Clear shading</button>' : ''}</div>
      <div class="ch-list">${combos.length ? combos.map(c => `<button class="combo ${out.includes(c) ? 'out' : ''}" data-combo="${c}" title="Tap to shade as not possible">${c}</button>`).join('')
        : '<span class="muted small">No combination of different digits makes this total.</span>'}</div>`;
    box.querySelectorAll('[data-combo]').forEach(b => b.addEventListener('click', () => {
      const cur = G.cageOut[k] || [], c = b.dataset.combo;
      G.cageOut[k] = cur.includes(c) ? cur.filter(x => x !== c) : [...cur, c];
      if (!G.cageOut[k].length) delete G.cageOut[k];
      persist(); renderCageHelp();
    }));
    const r = box.querySelector('.ch-reset'); if (r) r.addEventListener('click', () => { delete G.cageOut[k]; persist(); renderCageHelp(); });
  }

  // ---------- timer & persistence ----------
  function startTimer() { if (G && !G.solved && G.runningSince === null && !document.hidden) G.runningSince = Date.now(); }
  function pauseTimer() { if (G && G.runningSince !== null) { G.elapsed += Date.now() - G.runningSince; G.runningSince = null; persist(); } }
  function currentElapsed() { return G.elapsed + (G.runningSince !== null ? Date.now() - G.runningSince : 0); }
  function fmtTime(ms) {
    const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0');
  }
  function updateTimer() {
    if (!G) return;
    const el = G.root.querySelector('.timer');
    el.style.visibility = Settings.get().showTimer ? '' : 'hidden';
    el.textContent = fmtTime(currentElapsed()) + (G.solved ? ' ✓' : '');
  }
  function persist(justSolved) {
    if (!G) return;
    const prev = G.store.getProgress(G.entry.id) || {};
    const started = G.cells.some(c => c.v || c.corner.length || c.centre.length || c.colours.length);
    G.store.setProgress(G.entry.id, {
      cells: G.cells, cageOut: G.cageOut, elapsed: currentElapsed(), solved: G.solved || !!prev.solved, started,
      solvedAt: justSolved && !prev.solvedAt ? Date.now() : prev.solvedAt, bestTime: justSolved ? Math.min(prev.bestTime || Infinity, currentElapsed()) : prev.bestTime,
      updated: Date.now(),
    });
  }

  // ---------- input: pointer ----------
  function bindBoard() {
    const svg = G.board.svg;
    svg.addEventListener('pointerdown', e => {
      const i = Render.cellFromEvent(G.board, e);
      e.stopPropagation(); // the clicked <text> may be redrawn, so stop before the page's deselect handler
      if (i < 0) { G.selected.clear(); selectionChanged(); return; }
      e.preventDefault();
      svg.setPointerCapture(e.pointerId);
      const now = Date.now();
      if (G.lastClick.i === i && now - G.lastClick.t < 350) { selectSame(i); G.lastClick = { i: -1, t: 0 }; return; }
      G.lastClick = { i, t: now };
      const multi = e.ctrlKey || e.metaKey || e.shiftKey;
      if (multi) { G.dragAdd = !G.selected.has(i); G.dragAdd ? G.selected.add(i) : G.selected.delete(i); }
      else if (G.selected.size === 1 && G.selected.has(i)) { G.pendingDeselect = i; G.dragAdd = true; } // tap again to deselect (on release)
      else { G.selected.clear(); G.selected.add(i); G.dragAdd = true; }
      G.dragging = true;
      selectionChanged();
    });
    svg.addEventListener('pointermove', e => {
      if (!G.dragging) return;
      const i = Render.cellFromEvent(G.board, e);
      if (i < 0) return;
      if (G.pendingDeselect !== undefined && i !== G.pendingDeselect) G.pendingDeselect = undefined; // it's a drag
      const had = G.selected.has(i);
      if (G.dragAdd && !had) { G.selected.add(i); selectionChanged(); }
      else if (!G.dragAdd && had) { G.selected.delete(i); selectionChanged(); }
    });
    const end = () => {
      if (!G) return;
      G.dragging = false;
      if (G.pendingDeselect !== undefined) { G.selected.delete(G.pendingDeselect); G.pendingDeselect = undefined; selectionChanged(); }
    };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
  }

  function selectSame(i) {
    const v = G.model.givens[i] || G.cells[i].v;
    G.selected.clear();
    if (v) G.cells.forEach((c, j) => { if ((G.model.givens[j] || c.v) === v) G.selected.add(j); });
    else if (G.cells[i].colours.length) { const k = G.cells[i].colours[0]; G.cells.forEach((c, j) => { if (c.colours.includes(k)) G.selected.add(j); }); }
    else G.selected.add(i);
    selectionChanged();
  }

  // ---------- input: keyboard ----------
  function modifierMode(e) {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey) return 'colour';
    if (e.ctrlKey || e.metaKey) return 'centre';
    if (e.shiftKey) return 'corner';
    return null;
  }

  function onKey(e) {
    if (!G || document.querySelector('.modal.open')) return;
    if (e.target.closest && e.target.closest('input,textarea,select')) return;
    const k = e.key, code = e.code;
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && (k === 'z' || k === 'Z') && !e.shiftKey) { e.preventDefault(); return undo(); }
    if (ctrl && (k === 'y' || ((k === 'z' || k === 'Z') && e.shiftKey))) { e.preventDefault(); return redo(); }
    if (ctrl && (k === 'a' || k === 'A')) { e.preventDefault(); G.selected = new Set(G.cells.map((_, i) => i).filter(i => G.model.playable[i])); return selectionChanged(); }
    const dm = code && code.match(/^(Digit|Numpad)([0-9])$/);
    if (dm) {
      e.preventDefault();
      const d = +dm[2];
      G.tempMode = modifierMode(e);
      if (d === 0) del(); else if (d <= G.model.size) input(d);
      G.tempMode = null; refreshControls();
      return;
    }
    if (k === 'Backspace' || k === 'Delete') { e.preventDefault(); return del(); }
    if (k === 'Escape') { G.selected.clear(); return selectionChanged(); }
    const modeKeys = { z: 'normal', x: 'corner', c: 'centre', v: 'colour', b: 'smart' };
    if (!ctrl && modeKeys[k.toLowerCase()]) return chooseMode(modeKeys[k.toLowerCase()]);
    if (k === ' ' || k === 'Tab') {
      e.preventDefault();
      G.mode = MODES[(MODES.indexOf(G.mode) + (e.shiftKey ? MODES.length - 1 : 1)) % MODES.length];
      return refreshControls();
    }
    const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], w: [-1, 0], s: [1, 0], a: [0, -1], d: [0, 1] };
    const mv = arrows[k];
    if (mv) {
      e.preventDefault();
      const { rows, cols } = G.model;
      const last = G.lastMoved !== undefined && G.selected.has(G.lastMoved) ? G.lastMoved : [...G.selected].pop();
      let r = 0, c = 0, i = 0;
      if (last !== undefined) { r = Math.floor(last / cols); c = last % cols; }
      for (let step = 0; step < rows + cols; step++) {
        if (last !== undefined || step > 0) { r = (r + mv[0] + rows) % rows; c = (c + mv[1] + cols) % cols; }
        i = r * cols + c; if (G.model.playable[i]) break;
      }
      if (!(ctrl || e.shiftKey)) G.selected.clear();
      G.selected.add(i); G.lastMoved = i;
      return selectionChanged();
    }
    if (ctrl || e.shiftKey) { G.tempMode = modifierMode(e); refreshControls(); }
  }
  function onKeyUp(e) { if (!G) return; if (G.tempMode && !e.ctrlKey && !e.metaKey && !e.shiftKey) { G.tempMode = null; refreshControls(); } else if (G.tempMode) { G.tempMode = modifierMode(e); refreshControls(); } }

  function showRules() {
    const m = G.model, e = G.entry;
    window.App.modal(`<h2>${esc(e.title || m.title)}</h2><p class="muted">by ${esc(e.author || m.author)}</p>${formatRules(e.rules || m.rules)}
      ${e.source && /^https?:/.test(e.source) ? `<p><a href="${esc(e.source)}" target="_blank" rel="noopener">Open puzzle page &#8599;</a></p>` : ''}`);
  }

  window.Game = {
    open, close, isOpen: () => !!G,
    rebuild() { if (!G) return; G.board = Render.createBoard(G.board.svg, G.model); recompute(false); },
    _debug: () => G, smartResolve: () => G && smartResolve(), select(cells) { G.selected = new Set(cells); selectionChanged(); },
  };
})();

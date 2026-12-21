// App shell: storage, library + filters, import, settings, dialogs and routing.
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const FAVOURITE_TYPES = ['Kropki', 'XV', 'Killer', 'Little Killer', 'Arrow', 'Thermo'];
  const DIFF_LABEL = ['', 'Easy', 'Moderate', 'Medium', 'Hard', 'Very hard'];

  // ---------- storage ----------
  const LIB_KEY = 'cs.library.v1', PROG_KEY = 'cs.progress.v1', FILTER_KEY = 'cs.filters.v1';
  const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { console.warn('Could not save', k, e); } };
  const store = {
    imported: () => readJSON(LIB_KEY, []),
    saveImported: list => put(LIB_KEY, JSON.stringify(list)),
    progressAll: () => readJSON(PROG_KEY, {}),
    getProgress: id => store.progressAll()[id],
    setProgress(id, p) { const all = store.progressAll(); all[id] = p; put(PROG_KEY, JSON.stringify(all)); },
  };

  function allPuzzles() {
    const seen = new Set(), out = [];
    const add = (list, origin) => (list || []).forEach(p => { if (!p || !p.data || seen.has(p.id) || !Format.isAllowed(p.types)) return; seen.add(p.id); out.push(Object.assign({ origin }, p)); });
    add(store.imported(), 'imported');
    add(window.LMD_PUZZLES, 'lmd');
    add(window.BUILTIN_PUZZLES, 'builtin');
    return out;
  }
  const findPuzzle = id => allPuzzles().find(p => p.id === id);

  function statusOf(p) {
    const pr = store.getProgress(p.id);
    if (pr && pr.solved) return 'solved';
    if (pr && pr.started) return 'progress';
    return 'new';
  }

  // ---------- filters ----------
  const defaultFilters = () => ({ q: '', authors: [], types: [], match: 'any', diffs: [], status: 'all', minRating: 0, minSolves: 0, sort: 'rating' });
  let filters = Object.assign(defaultFilters(), readJSON(FILTER_KEY, {}));
  const saveFilters = () => put(FILTER_KEY, JSON.stringify(filters));

  function applyFilters(list) {
    const q = filters.q.trim().toLowerCase();
    let out = list.filter(p => {
      if (q && !(`${p.title} ${p.author} ${(p.types || []).join(' ')}`.toLowerCase().includes(q))) return false;
      if (filters.authors.length && !filters.authors.includes(p.author)) return false;
      const t = p.types || [];
      if (filters.types.length) {
        if (filters.match === 'any' && !filters.types.some(x => t.includes(x))) return false;
        if (filters.match === 'all' && !filters.types.every(x => t.includes(x))) return false;
        if (filters.match === 'only' && !(t.length && t.every(x => filters.types.includes(x)))) return false;
      }
      if (filters.diffs.length && !filters.diffs.includes(Math.round(p.difficulty || 0))) return false;
      const st = statusOf(p);
      if (filters.status === 'solved' && st !== 'solved') return false;
      if (filters.status === 'unsolved' && st === 'solved') return false;
      if (filters.status === 'progress' && st !== 'progress') return false;
      if (filters.status === 'new' && st !== 'new') return false;
      if (filters.minRating && (p.rating == null || p.rating < filters.minRating)) return false;
      if (filters.minSolves && (p.solves == null || p.solves < filters.minSolves)) return false;
      return true;
    });
    const by = {
      rating: (a, b) => (b.rating ?? -1) - (a.rating ?? -1) || (b.solves ?? 0) - (a.solves ?? 0),
      solves: (a, b) => (b.solves ?? -1) - (a.solves ?? -1),
      easy: (a, b) => (a.difficulty || 0) - (b.difficulty || 0),
      hard: (a, b) => (b.difficulty || 0) - (a.difficulty || 0),
      newest: (a, b) => (b.published || b.added || 0) > (a.published || a.added || 0) ? 1 : -1,
      title: (a, b) => String(a.title).localeCompare(String(b.title)),
    }[filters.sort];
    if (by) out.sort(by);
    return out;
  }

  // ---------- library view ----------
  function renderLibrary() {
    Game.close();
    const view = $('#view');
    const list = allPuzzles();
    const authors = [...new Set(list.map(p => p.author).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const typesPresent = Format.TYPE_LIST.filter(t => (window.ALLOWED_TYPES || Format.TYPE_LIST).includes(t));
    view.className = 'view-library';
    view.innerHTML = `
      <header class="lib-top">
        <div class="brand"><span class="logo">&#9638;</span> Cryptic Grid</div>
        <div class="grow"></div>
        <button class="btn" data-act="import">+ Import puzzle</button>
        <button class="icon-btn" data-act="settings" title="Settings">&#9881;</button>
      </header>
      <section class="filters">
        <div class="frow">
          <input class="search" type="search" placeholder="Search title, creator or rule…" value="${esc(filters.q)}">
          <details class="authors-dd"><summary>Creator: <b>${filters.authors.length ? esc(filters.authors.length === 1 ? filters.authors[0] : filters.authors.length + ' selected') : 'Any'}</b></summary>
            <div class="dd-body"><input type="search" class="author-search" placeholder="Find creator…">
            <div class="author-list">${authors.map(a => `<label><input type="checkbox" value="${esc(a)}" ${filters.authors.includes(a) ? 'checked' : ''}> ${esc(a)} <span class="muted">(${list.filter(p => p.author === a).length})</span></label>`).join('')}</div>
            <button class="link" data-act="clear-authors">Clear</button></div>
          </details>
          <select class="status">${[['all', 'All puzzles'], ['new', 'Not started'], ['progress', 'In progress'], ['unsolved', 'Not solved'], ['solved', 'Solved']].map(([v, l]) => `<option value="${v}" ${filters.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <select class="sort">${[['rating', 'Highest rated'], ['solves', 'Most solved'], ['easy', 'Easiest first'], ['hard', 'Hardest first'], ['newest', 'Newest'], ['title', 'Title A–Z']].map(([v, l]) => `<option value="${v}" ${filters.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        </div>
        <div class="frow types-row">
          <span class="flabel">Rules</span>
          <button class="chip fav ${sameSet(filters.types, FAVOURITE_TYPES) ? 'on' : ''}" data-act="fav" title="Kropki, XV, Killer, Little Killer, Arrow, Thermo">&#9733; Favourites</button>
          ${typesPresent.map(t => `<button class="chip ${filters.types.includes(t) ? 'on' : ''}" data-type="${esc(t)}">${esc(t)}</button>`).join('')}
          <span class="seg match">${[['any', 'Any of'], ['all', 'All of'], ['only', 'Only these']].map(([v, l]) => `<button data-match="${v}" class="${filters.match === v ? 'on' : ''}" title="${{ any: 'Puzzles using at least one selected rule', all: 'Puzzles using every selected rule', only: 'Puzzles that use nothing except the selected rules' }[v]}">${l}</button>`).join('')}</span>
        </div>
        <div class="frow">
          <span class="flabel">Difficulty</span>
          ${[1, 2, 3, 4, 5].map(d => `<button class="chip diff ${filters.diffs.includes(d) ? 'on' : ''}" data-diff="${d}" title="${DIFF_LABEL[d]}">${'&#9733;'.repeat(d)}</button>`).join('')}
          <span class="flabel">Rating</span>
          <select class="minrating">${[0, 75, 80, 85, 90, 95].map(v => `<option value="${v}" ${filters.minRating === v ? 'selected' : ''}>${v ? '≥ ' + v + '%' : 'Any'}</option>`).join('')}</select>
          <span class="flabel">Solves</span>
          <select class="minsolves">${[0, 20, 50, 100, 200].map(v => `<option value="${v}" ${filters.minSolves === v ? 'selected' : ''}>${v ? '≥ ' + v : 'Any'}</option>`).join('')}</select>
          <div class="grow"></div>
          <button class="link" data-act="reset-filters">Reset filters</button>
        </div>
      </section>
      <div class="count"></div>
      <section class="cards"></section>`;

    const rerender = () => { saveFilters(); renderLibrary(); };
    $('.search', view).addEventListener('input', e => { filters.q = e.target.value; saveFilters(); renderCards(); });
    $('.status', view).addEventListener('change', e => { filters.status = e.target.value; rerender(); });
    $('.sort', view).addEventListener('change', e => { filters.sort = e.target.value; rerender(); });
    $('.minrating', view).addEventListener('change', e => { filters.minRating = +e.target.value; rerender(); });
    $('.minsolves', view).addEventListener('change', e => { filters.minSolves = +e.target.value; rerender(); });
    view.querySelectorAll('[data-type]').forEach(b => b.addEventListener('click', () => { toggle(filters.types, b.dataset.type); rerender(); }));
    view.querySelectorAll('[data-diff]').forEach(b => b.addEventListener('click', () => { toggle(filters.diffs, +b.dataset.diff); rerender(); }));
    view.querySelectorAll('[data-match]').forEach(b => b.addEventListener('click', () => { filters.match = b.dataset.match; rerender(); }));
    $('[data-act="fav"]', view).addEventListener('click', () => { filters.types = sameSet(filters.types, FAVOURITE_TYPES) ? [] : FAVOURITE_TYPES.slice(); filters.match = 'any'; rerender(); });
    $('[data-act="reset-filters"]', view).addEventListener('click', () => { filters = defaultFilters(); rerender(); });
    $('[data-act="import"]', view).addEventListener('click', openImport);
    $('[data-act="settings"]', view).addEventListener('click', openSettings);
    const dd = $('.authors-dd', view);
    dd.querySelectorAll('.author-list input').forEach(cb => cb.addEventListener('change', () => {
      filters.authors = [...dd.querySelectorAll('.author-list input:checked')].map(x => x.value); saveFilters(); renderCards();
      $('summary b', dd).textContent = filters.authors.length ? (filters.authors.length === 1 ? filters.authors[0] : filters.authors.length + ' selected') : 'Any';
    }));
    $('.author-search', dd).addEventListener('input', e => { const q = e.target.value.toLowerCase(); dd.querySelectorAll('.author-list label').forEach(l => { l.style.display = l.textContent.toLowerCase().includes(q) ? '' : 'none'; }); });
    $('[data-act="clear-authors"]', dd).addEventListener('click', () => { filters.authors = []; rerender(); });
    renderCards();
  }
  const toggle = (arr, v) => { const k = arr.indexOf(v); k >= 0 ? arr.splice(k, 1) : arr.push(v); };
  const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));

  let thumbObserver = null, shown = 60;
  function renderCards(more) {
    shown = more ? shown + 60 : 60;
    const all = applyFilters(allPuzzles()), list = all.slice(0, shown);
    const cards = $('.cards'); if (!cards) return;
    $('.count').textContent = `${all.length} puzzle${all.length === 1 ? '' : 's'}`;
    if (!list.length) { cards.innerHTML = `<div class="empty">No puzzles match these filters.<br><button class="link" onclick="App.resetFilters()">Reset filters</button></div>`; return; }
    const prog = store.progressAll();
    cards.innerHTML = list.map(p => {
      const pr = prog[p.id] || {};
      const st = pr.solved ? '<span class="badge solved">&#10003; Solved</span>' : pr.started ? '<span class="badge prog">In progress</span>' : '';
      const d = Math.round(p.difficulty || 0);
      return `<a class="card" href="#p-${esc(p.id)}" data-id="${esc(p.id)}">
        <div class="thumb" data-thumb="${esc(p.id)}"></div>
        <div class="card-body">
          <div class="ctitle">${esc(p.title)}</div>
          <div class="cauthor">${esc(p.author)}</div>
          <div class="ctypes">${(p.types || []).map(t => `<span class="chip sm">${esc(t)}</span>`).join('')}</div>
          <div class="cmeta">
            ${d ? `<span class="stars" title="${DIFF_LABEL[d] || ''}">${'&#9733;'.repeat(d)}<span class="dim">${'&#9733;'.repeat(5 - d)}</span></span>` : '<span class="muted">No difficulty</span>'}
            ${p.rating != null ? `<span title="Rating">&#128077; ${Math.round(p.rating)}%</span>` : ''}
            ${p.solves != null ? `<span title="Solves">${p.solves} solves</span>` : ''}
          </div>
          <div class="cfoot">${st}${pr.bestTime && pr.solved ? `<span class="muted">${fmt(pr.bestTime)}</span>` : ''}<span class="grow"></span>
            ${p.origin === 'imported' ? `<button class="link danger" data-del="${esc(p.id)}" title="Remove from library">Remove</button>` : ''}
            ${p.origin === 'builtin' ? '<span class="muted small">Sample</span>' : ''}</div>
        </div></a>`;
    }).join('') + (all.length > list.length ? `<button class="btn more-cards">Show more (${all.length - list.length} left)</button>` : '');
    const moreBtn = $('.more-cards', cards); if (moreBtn) moreBtn.addEventListener('click', () => { const y = scrollY; renderCards(true); scrollTo(0, y); });
    cards.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      confirmBox('Remove this puzzle from your library?', 'Remove').then(ok => { if (ok) { store.saveImported(store.imported().filter(p => p.id !== b.dataset.del)); renderLibrary(); } });
    }));
    if (thumbObserver) thumbObserver.disconnect();
    thumbObserver = new IntersectionObserver(entries => entries.forEach(en => {
      if (!en.isIntersecting) return;
      const el = en.target; thumbObserver.unobserve(el);
      try { el.innerHTML = Render.thumbnail(Format.modelFor(findPuzzle(el.dataset.thumb))); } catch (e) { el.innerHTML = '<div class="muted small">Preview unavailable</div>'; }
    }), { rootMargin: '200px' });
    cards.querySelectorAll('[data-thumb]').forEach(el => thumbObserver.observe(el));
  }
  const fmt = ms => { const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  // ---------- play view ----------
  function renderPlay(id) {
    const p = findPuzzle(id);
    if (!p) { toast('Puzzle not found.'); location.hash = 'library'; return; }
    let model;
    try { model = Format.modelFor(p); }
    catch (e) { console.error(e); toast('Could not open this puzzle: ' + e.message); location.hash = 'library'; return; }
    const view = $('#view');
    view.className = 'view-play';
    view.innerHTML = '';
    Game.open(p, model, view, store);
  }

  // ---------- import ----------
  function openImport() {
    const m = modal(`
      <h2>Import a puzzle</h2>
      <p class="muted">Paste a SudokuPad link (sudokupad.app/…), an f-puzzles link (f-puzzles.com/?load=…), or raw puzzle data. On a Logic Masters puzzle page, copy the SudokuPad link.</p>
      <textarea class="imp-src" rows="3" placeholder="https://sudokupad.app/…"></textarea>
      <div class="row"><button class="btn primary" data-act="load">Load</button><span class="imp-msg muted"></span></div>
      <div class="imp-form" hidden>
        <div class="imp-grid">
          <div class="imp-preview"></div>
          <div class="imp-fields">
            <label>Title <input name="title"></label>
            <label>Creator <input name="author" list="author-options"></label>
            <datalist id="author-options">${[...new Set(allPuzzles().map(p => p.author))].map(a => `<option value="${esc(a)}">`).join('')}</datalist>
            <label>Difficulty <select name="difficulty">${[0, 1, 2, 3, 4, 5].map(d => `<option value="${d}">${d ? '★'.repeat(d) + ' ' + DIFF_LABEL[d] : 'Not set'}</option>`).join('')}</select></label>
            <div class="two"><label>Rating % <input name="rating" type="number" min="0" max="100" placeholder="e.g. 92"></label>
            <label>Solves <input name="solves" type="number" min="0" placeholder="e.g. 150"></label></div>
            <label>Puzzle page URL <input name="source" placeholder="https://logic-masters.de/…"></label>
          </div>
        </div>
        <div class="flabel">Rule types</div>
        <div class="imp-types"></div>
        <p class="imp-warn error-text small"></p>
        <div class="row end"><button class="btn primary" data-act="save">Add to library</button></div>
      </div>
      <hr>
      <h3>Backup</h3>
      <p class="muted">Save or restore your imported puzzles, progress and settings.</p>
      <div class="row"><button class="btn" data-act="export">Export backup</button><label class="btn">Import backup / puzzle list<input type="file" accept=".json,application/json" hidden></label></div>`, 'wide');
    let loaded = null;
    const msg = $('.imp-msg', m);
    $('[data-act="load"]', m).addEventListener('click', async () => {
      msg.textContent = 'Loading…'; msg.className = 'imp-msg muted';
      try {
        const src = $('.imp-src', m).value;
        loaded = await Format.importFromInput(src);
        const md = loaded.model;
        msg.textContent = 'Loaded. Check the details and add it.';
        $('.imp-form', m).hidden = false;
        $('.imp-preview', m).innerHTML = Render.thumbnail(md);
        const f = n => $(`[name="${n}"]`, m);
        f('title').value = md.title; f('author').value = md.author;
        if (/logic-masters|sudokupad|f-puzzles|crackingthecryptic/.test(src) && /^https?:/.test(src.trim()) && /logic-masters/.test(src)) f('source').value = src.trim();
        $('.imp-types', m).innerHTML = Format.TYPE_LIST.map(t => `<button class="chip ${md.detectedTypes.includes(t) ? 'on' : ''}" data-t="${esc(t)}">${esc(t)}</button>`).join('');
        m.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => { b.classList.toggle('on'); checkTypes(); }));
        checkTypes();
      } catch (e) { console.error(e); msg.textContent = e.message || String(e); msg.className = 'imp-msg error-text'; }
    });
    // Puzzles outside the allowed rule types can't be added (untick a wrongly detected type to allow it).
    const chosenTypes = () => [...m.querySelectorAll('[data-t].on')].map(b => b.dataset.t);
    function checkTypes() {
      const bad = chosenTypes().filter(t => !(window.ALLOWED_TYPES || []).includes(t));
      const unusual = (loaded.model.unusual || []).slice(0, 2);
      $('.imp-warn', m).innerHTML = bad.length
        ? `Uses rules outside your list: <b>${bad.map(esc).join(', ')}</b>.` + (bad.includes('Other') && unusual.length ? ` Unusual wording: “${unusual.map(esc).join('”, “')}”.` : '') + ' Untick a type if it was detected wrongly.'
        : '';
      $('[data-act="save"]', m).disabled = !Format.isAllowed(chosenTypes());
    }
    $('[data-act="save"]', m).addEventListener('click', () => {
      if (!loaded || !Format.isAllowed(chosenTypes())) return;
      const f = n => $(`[name="${n}"]`, m).value.trim();
      const entry = {
        id: 'imp-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        title: f('title') || loaded.model.title, author: f('author') || loaded.model.author,
        types: [...m.querySelectorAll('[data-t].on')].map(b => b.dataset.t),
        difficulty: +f('difficulty') || null, rating: f('rating') === '' ? null : +f('rating'), solves: f('solves') === '' ? null : +f('solves'),
        source: f('source'), data: loaded.data, added: new Date().toISOString(),
      };
      store.saveImported([entry, ...store.imported()]);
      closeModal(); toast('Added to your library.'); renderLibrary();
    });
    $('[data-act="export"]', m).addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ app: 'cryptic-grid', version: 1, exported: new Date().toISOString(), library: store.imported(), progress: store.progressAll(), settings: Settings.get() }, null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'cryptic-grid-backup.json'; a.click();
    });
    $('input[type=file]', m).addEventListener('change', async e => {
      const file = e.target.files[0]; if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        const lib = Array.isArray(data) ? data : data.library || data.puzzles || [];
        const have = new Set(store.imported().map(p => p.id));
        const add = lib.filter(p => p && p.id && p.data && !have.has(p.id));
        store.saveImported([...add, ...store.imported()]);
        if (data.progress) { const all = store.progressAll(); Object.entries(data.progress).forEach(([k, v]) => { if (!all[k] || (v.updated || 0) > (all[k].updated || 0)) all[k] = v; }); put(PROG_KEY, JSON.stringify(all)); }
        if (data.settings) { Object.entries(data.settings).forEach(([k, v]) => Settings.get()[k] = v); Settings.save(); Settings.applyTheme(); }
        closeModal(); toast(`Imported ${add.length} puzzle${add.length === 1 ? '' : 's'}.`); renderLibrary();
      } catch (err) { toast('Could not read that file: ' + err.message); }
    });
  }

  // ---------- settings ----------
  function openSettings() {
    const s = Settings.get();
    const themeCard = (id, t) => `<button class="theme-card ${s.theme === id ? 'on' : ''}" data-theme="${id}" style="--tb:${t.bg};--tp:${t.paper};--ta:${t.accent};--ti:${t.ink};--td:${t.digit}">
      <span class="tc-prev"><span class="tc-grid"><i>5</i><i class="u">3</i><i></i><i class="u">8</i></span><span class="tc-acc"></span></span><span>${esc(t.name)}</span></button>`;
    const custom = s.customTheme || Object.assign({}, Settings.currentTheme(), { name: 'Custom' });
    const editable = [['bg', 'Background'], ['panel', 'Panels'], ['panel2', 'Buttons'], ['text', 'Text'], ['accent', 'Accent'], ['paper', 'Grid'], ['ink', 'Clues & lines'],
      ['gridLine', 'Thin lines'], ['regionLine', 'Box lines'], ['given', 'Given digits'], ['digit', 'Your digits'], ['pencil', 'Pencil marks'], ['selectEdge', 'Selection outline'], ['error', 'Error glow']];
    const m = modal(`
      <h2>Settings</h2>
      <h3>Theme</h3>
      <div class="theme-cards">${Object.entries(Settings.THEMES).map(([id, t]) => themeCard(id, t)).join('')}${s.customTheme ? themeCard('custom', s.customTheme) : ''}</div>
      <details class="custom-theme"><summary>Customise theme colours</summary>
        <p class="muted small">Starts from the current theme. Changes are saved as your "Custom" theme.</p>
        <label class="inline"><input type="checkbox" name="ctdark" ${custom.dark ? 'checked' : ''}> Dark theme (adapts puzzle clue colours)</label>
        <div class="ct-grid">${editable.map(([k, l]) => `<label><input type="color" data-ct="${k}" value="${toHex(custom[k])}"> ${l}</label>`).join('')}</div>
      </details>
      <h3>Digit font</h3>
      <div class="font-cards">${Object.entries(Settings.DIGIT_FONTS).map(([id, f]) => `<button class="font-card ${(s.digitFont || 'system') === id ? 'on' : ''}" data-font="${id}"><span class="fc-sample" style='font-family:${f.css}'>123</span><span class="fc-name">${f.name}</span></button>`).join('')}</div>
      <h3>Shading colours</h3>
      <p class="muted small">Click a colour to change it. Use the colour wheel for any colour.</p>
      <div class="palette">${s.palette.map((c, k) => `<button class="pal-slot" data-slot="${k}" style="background:${Settings.cssSwatch(c)}"><span>${k + 1}</span></button>`).join('')}</div>
      <div class="pal-editor" hidden>
        <div class="pal-head"><span class="pal-editing"></span><div class="seg pal-tabs">${Object.entries(Settings.SWATCH_SETS).map(([id, set]) => `<button data-tab="${id}">${set.name}</button>`).join('')}</div></div>
        ${Object.entries(Settings.SWATCH_SETS).map(([id, set]) => `<div class="sw-panel" data-panel="${id}" hidden>${set.rows
          .map(([name, cs]) => `<div class="sw-row"><span class="sw-label">${name}</span><div class="sw-line">${cs.map(c => `<button class="sw" data-sw="${c}" data-name="${name}" style="background:${Settings.cssSwatch(c)}" title="${name}"></button>`).join('')}</div></div>`).join('')}</div>`).join('')}
        <div class="pal-foot"><label class="wheel">Any colour <input type="color" class="pal-wheel"></label><input class="pal-hex" placeholder="#hex" size="9"><span class="grow"></span><button class="link" data-act="pal-reset">Reset all shading colours</button></div>
      </div>
      <label class="slider">Shading strength <input type="range" min="0.3" max="1" step="0.05" name="colourOpacity" value="${s.colourOpacity}"></label>
      <h3>Solving</h3>
      ${[['showErrors', 'Glow red where a digit repeats in a row, column or box'], ['highlightSame', 'Highlight matching digits'], ['highlightPeers', 'Highlight the row, column and box of the selected cell'],
        ['cageHelper', 'Show killer cage combinations when the selection is inside one cage'], ['autoRemoveMarks', 'Remove corner and centre marks a placed digit rules out (same row, column and box)'], ['showTimer', 'Show timer']]
        .map(([k, l]) => `<label class="toggle"><input type="checkbox" name="${k}" ${s[k] ? 'checked' : ''}><span>${l}</span></label>`).join('')}
      <label class="inline">Mode when opening a puzzle <select name="startMode"><option value="smart" ${s.startMode === 'smart' ? 'selected' : ''}>Smart</option><option value="normal" ${s.startMode === 'normal' ? 'selected' : ''}>Normal</option></select></label>
      <details class="help"><summary>Controls &amp; Smart mode</summary>
        <ul class="small">
          <li><b>Select:</b> click or drag; Ctrl/Shift-click to add cells; double-click a digit to select all of that digit.</li>
          <li><b>Modes:</b> Z Normal, X Corner, C Centre, V Colour, B Smart. Space cycles modes. Hold Shift for corner, Ctrl for centre, Ctrl+Shift for colour.</li>
          <li><b>Smart mode</b> picks the mark type from the selection: one empty cell → centre; one cell that already has marks or a digit → full digit; several cells all in one killer cage → centre; several cells in one box → corner; several cells in one row or column → centre; anything else → centre.</li>
          <li>Delete/Backspace clears; Ctrl+Z / Ctrl+Y undo and redo; arrow keys move.</li>
        </ul></details>
      <div class="row end"><button class="link danger" data-act="reset-settings">Reset all settings</button></div>`, 'wide');

    m.querySelectorAll('[data-font]').forEach(b => b.addEventListener('click', () => {
      Settings.set('digitFont', b.dataset.font); Settings.applyTheme();
      m.querySelectorAll('[data-font]').forEach(x => x.classList.toggle('on', x === b));
      redrawAll();
    }));
    m.querySelectorAll('[data-theme]').forEach(b => b.addEventListener('click', () => {
      Settings.set('theme', b.dataset.theme);
      m.querySelectorAll('[data-theme]').forEach(x => x.classList.toggle('on', x === b));
      redrawAll();
    }));
    const saveCustom = () => {
      const t = Object.assign({}, custom, { name: 'Custom', dark: $('[name="ctdark"]', m).checked });
      m.querySelectorAll('[data-ct]').forEach(inp => { t[inp.dataset.ct] = inp.value; });
      const sel = Render.parseColor(t.selectEdge) || { r: 64, g: 140, b: 255 };
      t.select = `rgba(${sel.r},${sel.g},${sel.b},${t.dark ? 0.25 : 0.22})`;
      t.muted = t.muted || t.text; t.accentText = t.accentText || '#ffffff'; t.cage = t.ink;
      Object.assign(custom, t);
      Settings.get().customTheme = t; Settings.set('theme', 'custom');
      m.querySelectorAll('[data-theme]').forEach(x => x.classList.remove('on'));
      redrawAll();
    };
    m.querySelectorAll('[data-ct], [name="ctdark"]').forEach(inp => inp.addEventListener('input', saveCustom));

    let slot = -1;
    const editor = $('.pal-editor', m);
    const showTab = id => {
      m.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === id));
      m.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== id; });
    };
    const tabFor = c => { const el = m.querySelector(`[data-sw="${c}"]`); return el ? el.closest('[data-panel]').dataset.panel : Settings.isMetal(c) ? 'metallic' : 'classic'; };
    const syncEditor = () => {
      const c = Settings.get().palette[slot];
      $('.pal-wheel', m).value = toHex(Settings.baseHex(c)); $('.pal-hex', m).value = Settings.baseHex(c);
      m.querySelectorAll('[data-sw]').forEach(b => b.classList.toggle('on', b.dataset.sw === c));
      const named = m.querySelector(`[data-sw="${c}"]`);
      $('.pal-editing', m).textContent = `Colour ${slot + 1}`;
    };
    const setSlot = c => {
      if (slot < 0) return;
      const pal = Settings.get().palette.slice(); pal[slot] = c; Settings.set('palette', pal);
      m.querySelector(`[data-slot="${slot}"]`).style.background = Settings.cssSwatch(c);
      syncEditor();
      redrawAll();
    };
    m.querySelectorAll('[data-slot]').forEach(b => b.addEventListener('click', () => {
      slot = +b.dataset.slot; editor.hidden = false;
      m.querySelectorAll('[data-slot]').forEach(x => x.classList.toggle('on', x === b));
      showTab(tabFor(Settings.get().palette[slot]));
      syncEditor();
    }));
    m.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
    m.querySelectorAll('[data-sw]').forEach(b => b.addEventListener('click', () => setSlot(b.dataset.sw)));
    $('.pal-wheel', m).addEventListener('input', e => setSlot(e.target.value));
    $('.pal-hex', m).addEventListener('change', e => { if (Render.parseColor(e.target.value)) setSlot(e.target.value); });
    $('[data-act="pal-reset"]', m).addEventListener('click', () => { Settings.set('palette', Settings.DEFAULT_PALETTE.slice()); closeModal(); openSettings(); redrawAll(); });
    $('[name="colourOpacity"]', m).addEventListener('input', e => { Settings.set('colourOpacity', +e.target.value); redrawAll(); });
    m.querySelectorAll('.toggle input').forEach(inp => inp.addEventListener('change', () => { Settings.set(inp.name, inp.checked); redrawAll(); }));
    $('[name="startMode"]', m).addEventListener('change', e => Settings.set('startMode', e.target.value));
    $('[data-act="reset-settings"]', m).addEventListener('click', () => confirmBox('Reset all settings, themes and colours to defaults?', 'Reset').then(ok => { if (ok) { Settings.reset(); closeModal(); redrawAll(); } }));
  }
  function toHex(c) { const p = Render.parseColor(c); if (!p) return '#000000'; return '#' + [p.r, p.g, p.b].map(x => Math.round(x).toString(16).padStart(2, '0')).join(''); }
  function redrawAll() {
    // Clue colours are baked into the SVG, so the board is rebuilt after a theme change.
    if (Game.isOpen()) Game.rebuild(); else renderCards();
  }

  // ---------- dialogs ----------
  function modal(html, cls = '') {
    closeModal();
    const wrap = document.createElement('div');
    wrap.className = 'modal open';
    wrap.innerHTML = `<div class="modal-card ${cls}"><button class="modal-x" title="Close">&times;</button>${html}</div>`;
    document.body.appendChild(wrap);
    wrap.addEventListener('pointerdown', e => { if (e.target === wrap) closeModal(); });
    $('.modal-x', wrap).addEventListener('click', closeModal);
    return wrap;
  }
  function closeModal() { document.querySelectorAll('.modal').forEach(m => m.remove()); }
  function confirmBox(text, okLabel = 'OK') {
    return new Promise(res => {
      const m = modal(`<p>${esc(text)}</p><div class="row end"><button class="btn" data-a="no">Cancel</button><button class="btn primary" data-a="yes">${esc(okLabel)}</button></div>`, 'narrow');
      $('[data-a="no"]', m).addEventListener('click', () => { closeModal(); res(false); });
      $('[data-a="yes"]', m).addEventListener('click', () => { closeModal(); res(true); });
    });
  }
  let toastTimer = null;
  function toast(text) {
    let t = $('#toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
    t.textContent = text; t.className = 'show';
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = ''; }, 3200);
  }
  function celebrate(entry, time, unverified) {
    const m = modal(`<div class="celebrate"><div class="big">&#127881;</div><h2>Solved!</h2><p>${esc(entry.title)} by ${esc(entry.author)}</p><p class="time">${time}</p>
      ${unverified ? '<p class="muted small">No solution was stored with this puzzle, so only the sudoku rules were checked.</p>' : ''}
      <div class="row center"><button class="btn" data-a="stay">Admire grid</button><button class="btn primary" data-a="lib">Back to library</button></div></div>`, 'narrow');
    $('[data-a="stay"]', m).addEventListener('click', closeModal);
    $('[data-a="lib"]', m).addEventListener('click', () => { closeModal(); location.hash = 'library'; });
  }

  // ---------- routing ----------
  function route() {
    closeModal();
    const m = location.hash.match(/^#p-(.+)$/) || location.hash.match(/^#\/play\/(.+)$/);
    if (m) renderPlay(decodeURIComponent(m[1])); else renderLibrary();
  }

  window.App = { openSettings, toast, modal, confirm: confirmBox, celebrate, resetFilters: () => { filters = defaultFilters(); saveFilters(); renderLibrary(); } };
  Settings.applyTheme();
  window.addEventListener('hashchange', route);
  window.addEventListener('beforeunload', () => Game.close());
  route();
})();

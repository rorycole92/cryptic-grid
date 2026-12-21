// Puzzle formats: decode SudokuPad / f-puzzles links into one model the app renders.
(function () {
  const { PuzzleZipper, loadFPuzzle } = window.SPFormat;

  const TYPE_LIST = ['Kropki', 'Full Kropki', 'XV', 'Full XV', 'Killer', 'Little Killer', 'Arrow', 'Thermo', 'German Whispers', 'Dutch Whispers', 'Renban',
    'Palindrome', 'Between Lines', 'Region Sum', 'Entropic', 'Parity', 'Zipper', 'Sandwich', 'X-Sums', 'Skyscraper', 'Quadruple',
    'Odd/Even', 'Anti-Knight', 'Anti-King', 'Non-Consecutive', 'Miracle', 'Diagonal', 'Disjoint', 'Irregular', 'Fog of War', 'Other'];

  // ---------- decoding ----------
  // Pulls the puzzle id/data out of whatever the user pasted (URL or raw string).
  function extractPuzzleString(input) {
    let s = String(input || '').trim();
    if (!s) throw new Error('Nothing to import.');
    if (/^https?:\/\//i.test(s)) {
      const url = new URL(s);
      const q = url.searchParams;
      if (q.get('load')) return 'fpuzzles' + q.get('load');               // f-puzzles.com/?load=...
      if (q.get('puzzleid')) return q.get('puzzleid');                      // sudokupad.app/?puzzleid=...
      let path = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
      path = path.replace(/^(sudoku\/|puzzle\/)/, '');                      // crackingthecryptic.com/sudoku/...
      if (!path) throw new Error('Could not find puzzle data in that link.');
      return path;
    }
    return s;
  }

  const isRemoteId = s => !/^(scl|ctc|fpuz|fpuzzles|scf)/.test(s) && s.length < 80 && !/^\s*\{/.test(s);

  async function fetchRemote(id) {
    const url = `https://sudokupad.app/api/puzzle/${id.split('/').map(encodeURIComponent).join('/')}`;
    let res;
    try { res = await fetch(url); }
    catch (e) {
      throw new Error('This is a short SudokuPad link, and the browser could not download it (no internet, or the site blocked the request). ' +
        'Open the link in SudokuPad, use its "Share" > "Copy link (long form)" option, and paste that instead.');
    }
    if (!res.ok) throw new Error(`SudokuPad returned ${res.status} for "${id}".`);
    return (await res.text()).trim();
  }

  const decompress = data => {
    let p = loadFPuzzle.saveDecodeURIComponent(data);
    p = loadFPuzzle.fixFPuzzleSlashes(p) || p;
    const out = loadFPuzzle.decompressPuzzle(p);
    return (out && out.length >= 0.5 * p.length) ? out : p;
  };
  const jsonOrUnzip = s => { try { return JSON.parse(s); } catch (e) { return JSON.parse(PuzzleZipper.unzip(s)); } };

  // Decode a stored data string ("scl…", "fpuzzles…", JSON) into SudokuPad JSON.
  function decodeData(data) {
    if (typeof data === 'object') return data;
    let m;
    if ((m = data.match(/^(fpuzzles|fpuz)([\s\S]*)/))) {
      const fp = JSON.parse(decompress(m[2]));
      return { json: loadFPuzzle.parseFPuzzle(fp), fpuzzle: fp };
    }
    if ((m = data.match(/^(scl|ctc)([\s\S]*)/))) return { json: jsonOrUnzip(decompress(m[2])) };
    if (/^scf/.test(data)) throw new Error('This puzzle uses the "scf" format, which is not supported yet.');
    if (/^\s*\{/.test(data)) {
      const o = JSON.parse(data);
      if (o.grid && o.size) return { json: loadFPuzzle.parseFPuzzle(o), fpuzzle: o };
      return { json: o };
    }
    return { json: jsonOrUnzip(decompress(data)) };
  }

  // Turns a pasted link/string into {data, model}. May hit the network for short SudokuPad ids.
  async function importFromInput(input) {
    let s = extractPuzzleString(input);
    if (isRemoteId(s)) s = await fetchRemote(s);
    if (isRemoteId(s)) s = 'scl' + loadFPuzzle.compressPuzzle(s);
    const decoded = decodeData(s);
    return { data: s, model: normalize(decoded.json, decoded.fpuzzle) };
  }

  // ---------- normalising ----------
  const parseCell = ref => {
    if (Array.isArray(ref)) return [Number(ref[0]), Number(ref[1])];
    const m = String(ref).match(/r(-?\d+)c(-?\d+)/i);
    return m ? [Number(m[1]) - 1, Number(m[2]) - 1] : null;
  };
  const reMeta = /^([a-zA-Z_]+):\s*([\s\S]*)$/;

  function normalize(json, fpuzzle) {
    const cellsIn = json.cells || [];
    const rows = cellsIn.length || 9;
    const cols = cellsIn.reduce((m, r) => Math.max(m, (r || []).length), 0) || 9;
    const size = Math.max(rows, cols);
    const meta = Object.assign({}, json.metadata || {});
    const givens = new Array(rows * cols).fill(0);
    cellsIn.forEach((row, r) => (row || []).forEach((cell, c) => {
      const v = cell && cell.value !== undefined && cell.value !== '' ? parseInt(cell.value, 10) : 0;
      if (v > 0) givens[r * cols + c] = v;
    }));

    let regions = (json.regions || []).map(reg => reg.map(parseCell).filter(Boolean)).filter(r => r.length);
    const explicitRegions = regions.length > 0;
    if (!regions.length) {
      const [rh, rw] = loadFPuzzle.getRegionShape(size);
      const map = {};
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const k = Math.floor(r / rh) + '_' + Math.floor(c / rw);
        (map[k] = map[k] || []).push([r, c]);
      }
      regions = Object.values(map);
    }
    const regionOf = new Array(rows * cols).fill(-1);
    regions.forEach((reg, i) => reg.forEach(([r, c]) => { if (r >= 0 && r < rows && c >= 0 && c < cols) regionOf[r * cols + c] = i; }));
    // Cells outside every region (used by some SudokuPad puzzles for outside clues) are not part of the grid.
    const playable = regionOf.map(g => !explicitRegions || g >= 0);
    const gridSize = explicitRegions ? Math.max(...regions.map(r => r.length)) : size;
    const playIdx = []; playable.forEach((p, i) => { if (p) playIdx.push(i); });

    const cages = [];
    for (const cage of json.cages || []) {
      const cells = (cage.cells || []).map(parseCell).filter(Boolean);
      const val = cage.value !== undefined ? String(cage.value) : '';
      const mm = val.match(reMeta);
      if (mm && (!cells.length || (cage.hidden))) {
        const k = mm[1].toLowerCase();
        if (meta[k] === undefined) meta[k] = mm[2]; else meta[k] = [].concat(meta[k], mm[2]);
        continue;
      }
      if (!cells.length || cage.hidden) continue;
      if (cage.style && cage.style !== 'killer' && cage.style !== 'box') continue;
      cages.push({ cells, value: mm ? '' : val, color: cage.borderColor || cage.outlineC, textColor: cage.textColor || cage.fontC, unique: cage.unique });
    }

    const pts = wp => (wp || []).map(p => [Number(p[0]), Number(p[1])]);
    const lines = (json.lines || []).filter(l => l.wayPoints && l.wayPoints.length).map(l => ({ ...l, wayPoints: pts(l.wayPoints) }));
    const arrows = (json.arrows || []).filter(l => l.wayPoints && l.wayPoints.length).map(l => ({ ...l, wayPoints: pts(l.wayPoints) }));
    const shapes = arr => (arr || []).filter(o => o.center).map(o => ({ ...o, center: [Number(o.center[0]), Number(o.center[1])] }));
    const underlays = shapes(json.underlays), overlays = shapes(json.overlays);

    // Bounds (clues outside the grid widen the drawing).
    let minR = 0, minC = 0, maxR = rows, maxC = cols;
    const grow = (r, c) => { minR = Math.min(minR, Math.floor(r)); minC = Math.min(minC, Math.floor(c)); maxR = Math.max(maxR, Math.ceil(r)); maxC = Math.max(maxC, Math.ceil(c)); };
    [...lines, ...arrows].forEach(l => l.wayPoints.forEach(p => grow(p[0], p[1])));
    [...underlays, ...overlays].forEach(o => { const h = (o.height || 0) / 2, w = (o.width || 0) / 2; grow(o.center[0] - h, o.center[1] - w); grow(o.center[0] + h, o.center[1] + w); });

    const flat = k => Array.isArray(meta[k]) ? meta[k].join('\n') : meta[k];
    // Solution as one digit per cell index (null for cells outside the grid).
    let solution = null;
    const solStr = String(flat('solution') || '').replace(/\s/g, '');
    if (/^[0-9]+$/.test(solStr)) {
      if (solStr.length === rows * cols) solution = solStr.split('');
      else if (solStr.length === playIdx.length) { solution = new Array(rows * cols).fill(null); playIdx.forEach((i, k) => { solution[i] = solStr[k]; }); }
    }
    const model = {
      rows, cols, size: gridSize, givens, regions, regionOf, playable, cages, lines, arrows, underlays, overlays,
      global: json.global || [], fog: !!(json.foglight),
      title: flat('title') || json.title || 'Untitled',
      author: flat('author') || json.author || 'Unknown',
      rules: flat('rules') || json.rules || '',
      solution,
      bounds: { minR, minC, maxR, maxC },
    };
    model.detectedTypes = detectTypes(model, fpuzzle);
    return model;
  }

  // ---------- rule type detection ----------
  // Sentences of the rules that no standard rule explains. Anything left over
  // marks the puzzle as having an unusual rule ("Other").
  const RULE_PATTERNS = [
    /normal sudoku|classic sudoku|standard sudoku|sudoku rules|digits? (from )?1.?(to|-|–).?9|1-9|once (each )?in (every|each)|rows?, columns?|row, column|box|region/,
    /negative constraint|kropki|dots?\b|circles?\b.*(consecutive|ratio|double|half|differ)|consecutive|ratio|1:2|twice|double|half|differ by (exactly )?1/,
    /\bx'?s?\b|\bv'?s?\b|\bxv\b|sum to (10|5|ten|five)|sums? (to )?(10|5)/,
    /cage/,
    /diagonal/,
    /knight|king|miracle/,
    /thermo|bulb|strictly increase/,
    /arrow|circle/,
    /quadruple|four cells/,
  ];
  const IGNORE_SENTENCE = /^[a-z'&\- ]{0,30}:?$|^(hello|hi|welcome|oh)\b|^(for (instance|example)|e\.g\.|i\.e\.|note|good luck|enjoy|have fun|thanks|thank you|hint)|^(\(?not all|all possible)|(may|can|cannot|can't|must not|do not|don't|never) repeat|^rules?:?$|^\W*$|no rules provided|please check the related video/;
  // Phrases that always mean a non-standard rule, even inside an otherwise familiar sentence.
  const UNUSUAL_PHRASE = /difference of (at least )?([2-9]|two|three|four|five)\b|ratio of 1:[3-9]|1:[3-9] ratio|\b[3-9]:1\b|sum of the other|negative (digit|number|value)s?|below zero|position sum|tetromino|\bshade|shading|sandwich|palindrome|renban|whisper|parity|entropic|between (the )?(two )?circles|region sum|zipper|skyscraper|x-?sum|fog|indexer|clone|disjoint|modular|nabner|lockout|look-?and-?say|loop|\bslow\b|doublers?|irregular|jigsaw|\bmaze|snake|battle|lits|two-digit|chaos|copycat|product|\bliars?\b|\blies\b|cipher|letters?\b|wrogn|unknown|offset|rossini|schr[oö]dinger|\bdutch\b|german|\bmodulo|remainder|\bprimes?\b|multipl|division|divisible|average|\bmean\b|median|\bcount|numbered rooms|vault|portal|teleport|wormhole|\bmirror|\bmagic square|windoku|extra regions?|hypercube|warp|torus|wrap(s|ping)? around|cyclic|grey (region|area|box|cells?)\b|shaded (region|area)|knight's move away|cage (can ?not|may not|must not) be|in a cage (can ?not|may not) be (orthogonally )?adjacent|divide the grid|galax|fillomino|polyomino|each half|orthogonally connected|deduce|to be determined|must be determined|hybrid|spiral|\bodd\b|\beven\b|\bsum of (all )?(the )?digits in (each|every) (row|column)|outside the grid(?![^.]*diagonal)|\bcolou?r|\bstars?\b|\bwall|\bbulbs? (are|is) (not|missing)|exactly one of|cross(es|ing)? (the )?(region|box)? ?borders?|cannot cross/;
  // Words seen in ordinary statements of the allowed rules. A sentence with any other word is treated as an unusual rule.
  const RULE_WORDS = new Set("3x3 into area negative xs vs relationship relationships true joined joins join link links linked linking separate separates separating seperated figures which have difference differ differs one two three nine through fill so don't none rows columns boldly outlined block blocks constraint constraints applies value values also additionally hold neither nor a above add added adding adds adjacent all allowed along also amount an and anti antiking antiknight any apart appear appearing appears applies apply are arrow arrow' arrow's arrowhead arrowheads arrows arrows' as ascending at attached away be been below between black bold borders both bottom box box's boxes bulb bulb's bulbs but by c cage cages cages' can cannot cell cell's cells center centre chess circle circle's circled circles circles' circular classic clue clue's clues clues' column column's columns combined common connected connecting consecutive consecutive' contain contained containing contains continuously corner corners corresponding dashed diagonal diagonally diagonals difference different digit digit's digits do don't dot dot's dots dotted double doubles e each edge edges eg empty end end's ends enter entered equal equalling equals every exactly example except fill filled flat following following: for four from give given go goes gray grey grid half halves has have head heads her his hold holds horizontal i identical if in including increase increases increasing increment independently indicate indicated indicates indicating individual inside is it its itself killer killer's king king's kings knight knight's knights knights' kropki least left line lines little long many mark marked marks matching may miracle more move must necessarily neighbor neighboring neighbors neighbour neighbouring neighbours neither next no non non-consecutive nonconsecutive normal not number numbered numbers obey of on once one one-to-two or orthogonal orthogonally other outside overlap pair pair's pairs permitted place placed placing possible present provided puzzle quad quadruple quadruple's quadruples quads r rather ratio ratio' ratios region regions regular relate relationship repeat repeated repeating repeats repetition right rise rises rising row row's rows rule rules s same separated shaft shafts share shares sharing show shown shows side sides single small some somewhere square squares standard starting strictly such sudoku sudoku's sum sum's summed summing sums sums' surrounded surrounding surrrounding than that the their them then there thermo thermometer thermometers thermos these they thick this through times tip tip's tips to together top total total's totaling totalling totals' touch touches touching towards twice two up upper v v's value values vertical we where which white will with within without write x x's x3 xv you your".split(' '));
  const unknownWord = s => (s.normalize('NFKD').match(/[a-z]+(?:'[a-z]+)?/g) || []).some(w => !RULE_WORDS.has(w));
  function unusualRules(text) {
    const sentences = String(text || '').toLowerCase()
      .replace(/([.!?])\s+/g, '$1\n').replace(/\s+-\s+/g, '\n').split(/\n+/)
      .map(s => s.replace(/^[\s\-•*]+/, '').trim()).filter(s => s.length > 3);
    return sentences.filter(s => UNUSUAL_PHRASE.test(s) || (!IGNORE_SENTENCE.test(s) && (!RULE_PATTERNS.some(re => re.test(s)) || unknownWord(s))));
  }

  function detectTypes(m, fp) {
    const t = new Set();
    const rules = (m.rules + ' ' + m.title).toLowerCase();
    const has = re => re.test(rules);
    if (fp) {
      if ((fp.ratio || []).length || (fp.difference || []).length) t.add('Kropki');
      if ((fp.xv || []).length) t.add('XV');
      if ((fp.killercage || []).length) t.add('Killer');
      if ((fp.littlekillersum || []).length) t.add('Little Killer');
      if ((fp.arrow || []).length) t.add('Arrow');
      if ((fp.thermometer || []).length) t.add('Thermo');
      if ((fp.palindrome || []).length) t.add('Palindrome');
      if ((fp.betweenline || []).length) t.add('Between Lines');
      if ((fp.sandwichsum || []).length) t.add('Sandwich');
      if ((fp.quadruple || []).length) t.add('Quadruple');
      if ((fp.odd || []).length || (fp.even || []).length) t.add('Odd/Even');
      if (fp.antiknight) t.add('Anti-Knight');
      if (fp.antiking) t.add('Anti-King');
      if (fp.nonconsecutive) t.add('Non-Consecutive');
      if (fp['diagonal+'] || fp['diagonal-']) t.add('Diagonal');
      if (fp.disjointgroups) t.add('Disjoint');
    }
    if (has(/kropki|white dot|black dot|\bdots?\b.*(consecutive|ratio)/)) t.add('Kropki');
    if (has(/\bxv\b|\bx\b.*sum to 10|\bv\b.*sum to 5/)) t.add('XV');
    if (has(/little killer|diagonal.*sum|outside the grid.*diagonal|indicated diagonal/)) t.add('Little Killer');
    if (has(/\bkiller\b|cage/)) t.add('Killer');
    if (has(/\barrows?\b/) && has(/circle|sum/)) t.add('Arrow');
    if (has(/thermo/)) t.add('Thermo');
    if (has(/german whisper|green line/)) t.add('German Whispers');
    if (has(/dutch whisper|orange line/)) t.add('Dutch Whispers');
    if (has(/renban|purple line/)) t.add('Renban');
    if (has(/palindrome/)) t.add('Palindrome');
    if (has(/between line|between the (two )?circles/)) t.add('Between Lines');
    if (has(/region sum|blue line.*sum/)) t.add('Region Sum');
    if (has(/entropic|entropy/)) t.add('Entropic');
    if (has(/parity line|alternate between odd and even/)) t.add('Parity');
    if (has(/zipper/)) t.add('Zipper');
    if (has(/sandwich/)) t.add('Sandwich');
    if (has(/x-?sum/)) t.add('X-Sums');
    if (has(/skyscraper/)) t.add('Skyscraper');
    if (has(/quadruple/)) t.add('Quadruple');
    if (has(/anti-?knight|knight'?s move/)) t.add('Anti-Knight');
    if (has(/anti-?king|king'?s move/)) t.add('Anti-King');
    if (has(/non-?consecutive|adjacent[^.]*(cannot|can't|may not|must not|never)[^.]*consecutive|consecutive digits[^.]*(cannot|can't|may not|must not|never)[^.]*adjacent/)) t.add('Non-Consecutive');
    if (has(/fog/) || m.fog) t.add('Fog of War');
    if (has(/\bodd\b.*\beven\b|grey circle|gray square/) && !t.has('Parity')) t.add('Odd/Even');
    if (has(/disjoint/)) t.add('Disjoint');
    if (has(/(1-9|1 to 9|exactly once|once each)[^.]*\bdiagonals?\b/) && !has(/little killer|outside the grid/)) t.add('Diagonal');
    if (has(/(main|marked|both|two|long|positive|negative|anti-?)\s*diagonals?[^.]*(repeat|1-9|1 to 9|once)|diagonals?[^.]*contains?[^.]*(1-9|1 to 9|once)|diagonals?[^.]*(may not|cannot|can't|must not|do not|don't) repeat|\bsudoku[- ]x\b|\bx[- ]sudoku/)) t.add('Diagonal');
    if (has(/\birregular\b|jigsaw/)) t.add('Irregular');
    // Irregular regions
    const [rh, rw] = loadFPuzzle.getRegionShape(m.size);
    const offR = Math.min(...m.regions.flat().map(x => x[0])), offC = Math.min(...m.regions.flat().map(x => x[1]));
    const standard = m.regions.every(reg => { const r0 = Math.floor((reg[0][0] - offR) / rh), c0 = Math.floor((reg[0][1] - offC) / rw); return reg.every(([r, c]) => Math.floor((r - offR) / rh) === r0 && Math.floor((c - offC) / rw) === c0); });
    if (!standard) t.add('Irregular');
    // Global constraints stored by SudokuPad (e.g. from f-puzzles checkboxes).
    const glob = (m.global || []).map(g => String(g).toLowerCase());
    if (glob.includes('antiknight')) t.add('Anti-Knight');
    if (glob.includes('antiking')) t.add('Anti-King');
    if (glob.includes('nonconsecutive')) t.add('Non-Consecutive');
    // "Full" kropki / XV: every possible dot or X/V is shown (the negative constraint).
    const neg = (fp && fp.negative) || [];
    const sentences = rules.split(/[.!?\n]+/);
    const fullSentence = re => sentences.some(s => !/not all|not every/.test(s) && re.test(s));
    if (neg.includes('ratio') || neg.includes('difference') || glob.some(g => /^anti(ratio|difference|kropki)$/.test(g)) ||
        fullSentence(/(all|every) (possible )?((kropki )?dots|pairs[^.]*(consecutive|ratio|double))[^.]*(given|shown|marked)|if there is no dot|(containing|with)[^.]*(consecutive|ratio|1:2|2:1)[^.]*must be separated|no dot between|absence of a dot|without a dot/)) {
      t.add('Kropki'); t.add('Full Kropki');
    }
    if (neg.includes('xv') || glob.includes('antixv') ||
        fullSentence(/(all|every) (possible )?(x'?s?( and | or |\/)v'?s?|xvs?)\b[^.]*(given|shown|marked)|no x or v|neither an? x nor|absence of an? (x|v)|without an? x/)) {
      t.add('XV'); t.add('Full XV');
    }
    if (sentences.some(x => /negative constraint|anti-?kropki|anti-?xv/.test(x) && !/\bno negative|not apply|doesn't apply|does not apply|isn't|is not|without/.test(x))) {
      if (t.has('Kropki')) t.add('Full Kropki');
      if (t.has('XV')) t.add('Full XV');
    }
    if (/(^|[^\w-])miracle\b/.test(rules) || (t.has('Anti-Knight') && t.has('Anti-King') && t.has('Non-Consecutive'))) t.add('Miracle');
    m.unusual = unusualRules(m.rules);
    if (m.unusual.length || !t.size) t.add('Other');
    return TYPE_LIST.filter(x => t.has(x));
  }

  const cache = new Map();
  function modelFor(entry) {
    if (cache.has(entry.id)) return cache.get(entry.id);
    const d = decodeData(entry.data);
    const m = normalize(d.json, d.fpuzzle);
    // Solution worked out at import time (tools/fetch-lmd.mjs) for puzzles whose data has none.
    if (!m.solution && entry.solution && entry.solution.length === m.rows * m.cols) m.solution = entry.solution.split('');
    cache.set(entry.id, m);
    return m;
  }

    // True when every rule type is on the allowed list (window.ALLOWED_TYPES).
  const isAllowed = types => !window.ALLOWED_TYPES || ((types || []).length > 0 && types.every(t => window.ALLOWED_TYPES.includes(t)));
  window.Format = { isAllowed, unusualRules, TYPE_LIST, importFromInput, decodeData, normalize, modelFor, extractPuzzleString };
})();

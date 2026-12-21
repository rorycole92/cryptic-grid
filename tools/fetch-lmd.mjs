// Imports puzzles from logic-masters.de (LMD) for personal solving.
// Usage: node tools/fetch-lmd.mjs <creator> [<creator> ...] [--min-rating 75] [--min-solves 20]
//        node tools/fetch-lmd.mjs --bulk [--target 500] [--max-minutes 120] [--workers 3]
//              (search every sudoku on LMD that meets the rating/solves rules and import allowed ones until --target new puzzles)
//        node tools/fetch-lmd.mjs            (no creators: re-check saved puzzles against the allowed rule types)
// Only puzzles whose rules are all on js/allowed-types.js are kept.
// Writes/merges js/puzzles-lmd.js. Puzzle data comes from the SudokuPad / f-puzzles links on each page.
// Needs network access to logic-masters.de, sudokupad.app and tinyurl.com. Uses curl.
import { execFileSync, execFile } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

import { solve as solveGrid } from './solver.mjs';
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
require('../js/vendor/sudokupad-format.js');
require('../js/allowed-types.js');
require('../js/format.js');
const { Format, SPFormat } = globalThis;

const args = process.argv.slice(2);
const opt = (name, d) => { const k = args.indexOf(name); if (k < 0) return d; const v = args[k + 1]; args.splice(k, 2); return Number(v); };
const MIN_RATING = opt('--min-rating', 75), MIN_SOLVES = opt('--min-solves', 20);
const TARGET = opt('--target', 500), MAX_MINUTES = opt('--max-minutes', 120), WORKERS = opt('--workers', 3);
const sopt = (name, d) => { const k = args.indexOf(name); if (k < 0) return d; const v = args[k + 1]; args.splice(k, 2); return v; };
const TAG = sopt('--tag', 'Sudoku');                      // LMD label to search, e.g. Kropki
const ONLY = sopt('--only', '').split(',').map(x => x.trim()).filter(Boolean); // keep only puzzles whose types are all in this list
const TITLE = sopt('--title', '');                        // only check listing titles matching this regex
const BULK = args.includes('--bulk'); if (BULK) args.splice(args.indexOf('--bulk'), 1);
const authors = args;
console.log('Allowed rule types: ' + globalThis.ALLOWED_TYPES.join(', '));

const UA = 'Mozilla/5.0 (personal puzzle importer)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const execFileP = (cmd, a) => new Promise((res, rej) => execFile(cmd, a, { encoding: 'utf8', maxBuffer: 50e6 }, (e, out) => e ? rej(e) : res(out)));
const curlA = (url, extra = []) => execFileP('curl', ['-sS', '-m', '40', '--retry', '4', '--retry-all-errors', '-A', UA, ...extra, url]);
const curl = (url, extra = []) => execFileSync('curl', ['-sS', '-m', '40', '--retry', '4', '--retry-all-errors', '-A', UA, ...extra, url], { encoding: 'utf8', maxBuffer: 50e6 });
const redirectOf = async url => { const h = await curlA(url, ['-o', '/dev/null', '-D', '-']); const m = h.match(/^location:\s*(\S+)/im); return m ? m[1] : null; };
const unescape = s => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

function searchAuthor(author) {
  const url = `https://logic-masters.de/Raetselportal/Suche/erweitert.php?suchautor=${encodeURIComponent(author)}&suchtext=&suchgenre=&suchtyp=&suchbewertung=&suchlicence=0`;
  const html = curl(url);
  const out = [], re = /<a href="\/Raetselportal\/Raetsel\/zeigen\.php\?id=([0-9A-Z]+)">([\s\S]*?)<\/a>(?:<br>|\s)*<span[^>]*>von ([\s\S]*?)\(am ([^)]*)\)/g;
  let m;
  while ((m = re.exec(html))) out.push({ lmdId: m[1], title: unescape(m[2].replace(/<[^>]+>/g, '')).trim(), by: unescape(m[3].replace(/<[^>]+>/g, '')).trim(), date: m[4] });
  return out;
}

async function readPage(id) {
  const html = await curlA(`https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=${id}`);
  const lvl = html.match(/level(\d)\.png" alt="(\d)"/);
  const rat = html.match(/Bewertung:<td>\s*<span[^>]*>(\d+)&nbsp;%/);
  const sol = html.match(/Gelöst:<td>(\d+) mal/);
  const links = [...new Set([...html.matchAll(/href="(https?:\/\/[^"]+)"/g)].map(x => unescape(x[1])))]
    .filter(u => /sudokupad\.app|f-puzzles\.com|tinyurl\.com|crackingthecryptic\.com/.test(u));
  // Rules text as written on the page (used when the puzzle data has none).
  let rules = '';
  const rm = html.match(/Eingestellt am[\s\S]*?<\/a>\s*\)([\s\S]*?)(?:<img|<a href="https?:)/);
  if (rm) rules = unescape(rm[1].replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  return { difficulty: lvl ? +lvl[2] : null, rating: rat ? +rat[1] : null, solves: sol ? +sol[1] : 0, links, rules };
}

// Resolve a link to a puzzle data string the app understands, or null.
async function resolve(link) {
  let u = link.replace(/^http:\/\//, 'https://').replace('//www.tinyurl.com', '//tinyurl.com');
  for (let hop = 0; hop < 3 && /tinyurl\.com/.test(u); hop++) { u = await redirectOf(u); if (!u) return null; u = u.replace(/^http:\/\//, 'https://').replace('//www.tinyurl.com', '//tinyurl.com'); }
  const fp = u.match(/f-puzzles\.com\/?\?(?:load=|id=)(.+)$/);
  if (fp) {
    if (/\?id=/.test(u)) return await resolve('https://tinyurl.com/' + fp[1]);
    return 'fpuzzles' + decodeURIComponent(fp[1]);
  }
  const sp = u.match(/(?:sudokupad\.app|crackingthecryptic\.com\/sudoku)\/(?:\?puzzleid=)?(.+)$/);
  if (!sp) return null;
  const id = decodeURIComponent(sp[1]).replace(/\?.*$/, '');
  if (/^(scl|ctc|fpuz)/.test(id)) return id;
  const data = (await curlA(`https://sudokupad.app/api/puzzle/${id.split('/').map(encodeURIComponent).join('/')}`)).trim();
  if (!data || /^Error/.test(data)) return null;
  return /^(scl|ctc|fpuz|scf)/.test(data) ? data : 'scl' + SPFormat.loadFPuzzle.compressPuzzle(data);
}

const OUT = new URL('../js/puzzles-lmd.js', import.meta.url);
let existing = [];
if (existsSync(OUT)) { const t = readFileSync(OUT, 'utf8'); const m = t.match(/window\.LMD_PUZZLES = ([\s\S]*);\s*$/); if (m) existing = JSON.parse(m[1]); }
const byId = new Map(existing.map(p => [p.id, p]));

// Rule types of a puzzle: detected from its data and rules, plus type words in the title.
// Unusual rules (see Format.unusualRules) add "Other", which is never allowed unless listed.
function classify(model, title, pageRules) {
  const types = new Set(model.detectedTypes);
  if (pageRules && Format.unusualRules(pageRules).length) types.add('Other');
  const t = title.toLowerCase();
  [['kropki', 'Kropki'], ['killer', 'Killer'], ['little killer', 'Little Killer'], ['thermo', 'Thermo'], ['arrow', 'Arrow'], ['palindrome', 'Palindrome'],
   ['quadruple', 'Quadruple'], ['anti-knight', 'Anti-Knight'], ['anti-king', 'Anti-King'], ['miracle', 'Miracle'], ['non-consecutive', 'Non-Consecutive'], ['nonconsecutive', 'Non-Consecutive'], ['chaos', 'Irregular'], ['xv', 'XV'], ['sandwich', 'Sandwich'], ['renban', 'Renban'], ['whisper', 'German Whispers'], ['irregular', 'Irregular'], ['jigsaw', 'Irregular']]
    .forEach(([k, v]) => { if (t.includes(k)) types.add(v); });
  return Format.TYPE_LIST.filter(x => types.has(x));
}
const describe = (types, model, pageRules) => {
  const bad = types.filter(x => !globalThis.ALLOWED_TYPES.includes(x));
  const odd = [...(model.unusual || []), ...(pageRules ? Format.unusualRules(pageRules) : [])][0];
  return bad.join(', ') + (bad.includes('Other') && odd ? ` – "${odd.slice(0, 70)}"` : '');
};

// For a plain 9x9 kropki / XV puzzle with no stored solution: read the dots, X and V clues and
// solve it. Returns the 81-digit solution only when it is unique (which also confirms the clues
// were read correctly), otherwise null.
function solveDots(m, types) {
  if (!types.every(t => ['Kropki', 'Full Kropki', 'XV', 'Full XV'].includes(t))) return null;
  if (m.rows !== 9 || m.cols !== 9 || m.size !== 9 || m.playable.some(p => !p) || types.includes('Irregular')) return null;
  const pairs = new Map(), near = (a, b) => Math.abs(a - b) < 0.08;
  for (const o of [...m.underlays, ...m.overlays]) {
    if (!o.center) continue;
    const [r, c] = o.center, rI = near(r, Math.round(r)), cI = near(c, Math.round(c));
    const rH = near(r - Math.floor(r), 0.5), cH = near(c - Math.floor(c), 0.5);
    let a, b;
    if (rI && cH) { a = (Math.round(r) - 1) * 9 + Math.floor(c); b = Math.round(r) * 9 + Math.floor(c); }
    else if (cI && rH) { a = Math.floor(r) * 9 + Math.round(c) - 1; b = Math.floor(r) * 9 + Math.round(c); }
    else continue;
    if (a < 0 || b > 80) continue;
    const key = a + ':' + b, txt = String(o.text ?? '').trim().toUpperCase();
    let kind = null;
    if (txt === 'X' || txt === 'V') kind = txt;
    else if (txt) return null;                       // other edge text: not a plain kropki/XV puzzle
    else if (o.rounded && (o.width || 0) <= 0.5) {
      const hex = String(o.backgroundColor || '').replace('#', '');
      if (!/^[0-9a-f]{6}/i.test(hex)) continue;
      const [R, G, B] = [0, 2, 4].map(k => parseInt(hex.slice(k, k + 2), 16));
      const max = Math.max(R, G, B), min = Math.min(R, G, B), l = (max + min) / 510;
      if (max - min > 40) return null;               // coloured dot: some other rule
      kind = l < 0.35 ? 'black' : l > 0.8 ? 'white' : null;
      if (!kind) return null;                        // grey dot: ambiguous rule
    } else continue;
    if (pairs.has(key) && pairs.get(key) !== kind) { if (kind === 'X' || kind === 'V') pairs.set(key, kind); continue; }
    pairs.set(key, kind);
  }
  if (!pairs.size) return null;
  const cons = [...pairs].map(([k, kind]) => { const [a, b] = k.split(':').map(Number); return { type: 'pair', a, b, kind }; });
  const fullK = types.includes('Full Kropki'), fullX = types.includes('Full XV');
  if (fullK || fullX) for (let i = 0; i < 81; i++) for (const j of [i + 1, i + 9]) {
    if (j > 80 || (j === i + 1 && i % 9 === 8)) continue;
    const kind = pairs.get(i + ':' + j);
    if (fullK && kind !== 'white' && kind !== 'black') cons.push({ type: 'pair', a: i, b: j, kind: 'noDot' });
    if (fullX && kind !== 'X' && kind !== 'V') cons.push({ type: 'pair', a: i, b: j, kind: 'noXV' });
  }
  const givens = m.givens.map(v => +v || 0);
  const res = solveGrid(givens, cons, { limit: 2, maxNodes: 3e6 });
  return res.count === 1 && !res.aborted ? res.solutions[0].join('') : null;
}

// Fetch one LMD puzzle page and import it if it meets the rules. Returns 'imported' or a skip reason.
async function importOne(item) {
  const page = await readPage(item.lmdId);
  const tag = `  ${item.title} [${page.rating ?? '-'}%, ${page.solves} solves, level ${page.difficulty ?? '-'}]`;
  if ((page.rating ?? 0) <= MIN_RATING || page.solves < MIN_SOLVES) { console.log(tag + ' - skipped (rating/solves)'); return 'quality'; }
  let chosen = null;
  for (const link of page.links) {
    try {
      const data = await resolve(link); if (!data) continue;
      const d = Format.decodeData(data); const model = Format.normalize(d.json, d.fpuzzle);
      if (/example/i.test(model.title)) continue;
      chosen = { data, model }; break;
    } catch (e) { /* try next link */ }
  }
  if (!chosen) { console.log(tag + ' - skipped (no SudokuPad/f-puzzles link that could be read)'); return 'nolink'; }
  const id = 'lmd-' + item.lmdId;
  const noRules = !chosen.model.rules || /^No rules provided/.test(chosen.model.rules);
  const pageRules = noRules ? page.rules : '';
  const types = classify(chosen.model, item.title, pageRules);
  if (!Format.isAllowed(types)) { byId.delete(id); console.log(tag + ' - skipped (rules: ' + describe(types, chosen.model, pageRules) + ')'); return 'rules'; }
  if (ONLY.length && !types.every(t => ONLY.includes(t))) { console.log(tag + ' - skipped (not only ' + ONLY.join('/') + ': ' + types.join(', ') + ')'); return 'notonly'; }
  let solution;
  if (!chosen.model.solution || !chosen.model.solution.some(Boolean)) {
    solution = solveDots(chosen.model, types);
    if (!solution) { console.log(tag + ' - skipped (no solution in the puzzle data)'); return 'nosolution'; }
  }
  byId.set(id, {
    id, title: item.title, author: item.by.replace(/!$/, ''), types,
    ...(noRules && page.rules ? { rules: page.rules } : {}),
    difficulty: page.difficulty, rating: page.rating, solves: page.solves, published: item.date,
    source: `https://logic-masters.de/Raetselportal/Raetsel/zeigen.php?id=${item.lmdId}`, data: chosen.data,
    ...(solution ? { solution } : {}),
  });
  console.log(tag + ' - imported (' + types.join(', ') + ')');
  return 'imported';
}

for (const author of authors) {
  const list = searchAuthor(author).filter(x => x.by.toLowerCase() === author.toLowerCase() || x.by.toLowerCase().startsWith(author.toLowerCase()));
  console.log(`\n${author}: ${list.length} puzzles on LMD`);
  for (const item of list) { await sleep(800); await importOne(item); }
}

// ---- Bulk mode: every sudoku on LMD rated above MIN_RATING with at least MIN_SOLVES solves ----
const CACHE = new URL(`./.lmd-listing${TAG === 'Sudoku' ? '' : '-' + TAG.toLowerCase()}.json`, import.meta.url);
async function listing() {
  if (existsSync(CACHE)) { const c = JSON.parse(readFileSync(CACHE, 'utf8')); if (Date.now() - c.at < 7 * 864e5) return c.rows; }
  const base = 'https://logic-masters.de/Raetselportal/Suche/erweitert.php?suchen=Suchen&skname=x&suchtext=' +
    `&suchbewvergl=gr&suchbew=${MIN_RATING}&suchazvergl=grgl&suchaz=${MIN_SOLVES}&sort=schoen&suchdif=egal&suchdifaut=egal&suchlabelop=and&label_plus=${encodeURIComponent(TAG)}`;
  const rowRe = /zeigen\.php\?id=([0-9A-Z]+)">([\s\S]*?)<\/a>(?:<br>|\s)*<span[^>]*>von ([\s\S]*?)\(am ([^)]*)\)<\/span><td align="center">(\d+)<td align="center">(?:<img[^>]*alt="(\d)"[^>]*>)?(?:<br>)?(?:<span[^>]*>(\d+)&nbsp;%)?/g;
  const first = await curlA(base);
  const total = +((first.match(/Es wurden (\d+) Eintr/) || [])[1] || 0);
  console.log(`LMD listing (${TAG}): ${total} puzzles match the rating/solves rules`);
  const rows = new Map(), starts = []; for (let st = 0; st < total; st += 20) starts.push(st);
  const parse = html => { let m; rowRe.lastIndex = 0; while ((m = rowRe.exec(html))) rows.set(m[1], { lmdId: m[1], title: unescape(m[2].replace(/<[^>]+>/g, '')).trim(), by: unescape(m[3].replace(/<[^>]+>/g, '')).trim(), date: m[4], solves: +m[5], level: m[6] ? +m[6] : null, rating: m[7] ? +m[7] : null }); };
  parse(first); starts.shift();
  let done = 0;
  await Promise.all(Array.from({ length: WORKERS }, async () => {
    while (starts.length) { const st = starts.shift(); try { parse(await curlA(base + '&start=' + st)); } catch (e) { console.log('  listing page ' + st + ' failed'); } await sleep(300); if (++done % 100 === 0) console.log(`  listing: ${done} pages, ${rows.size} puzzles`); }
  }));
  const out = [...rows.values()];
  writeFileSync(CACHE, JSON.stringify({ at: Date.now(), rows: out }));
  return out;
}

// Titles that almost always mean other genres or rules the user doesn't want.
const TITLE_SKIP = /psycho|ranked|coordinat|overlap|bipolar|anti-?quad|ambiguous|mad |calvinball|blind|cagey|remnant|stretch|slingshot|iteration|counting|diversity|unique|lowball|nearly|bouncy|fold|invisible|byo|build|deduc|fillo|galax|hybrid|spiral|whisper|renban|sandwich|loop|snake|fog|jigsaw|irregular|chaos|tapa|lits|battle|nurikabe|cave|slither|yin|masyu|heyawake|fillomino|kakuro|skyscraper|x-?sums?|entrop|region sum|zipper|palindrome|between|lockout|nabner|parity|modular|clone|disjoint|copycat|liar|lies|cipher|schr[oö]dinger|rossini|indexing|doublers?|tetro|pento|shad|maze|path|rat run|galax|star|tron|frank|fortress|look.?and.?say|dutch|german|anti.?diag|windoku|hyper|toroidal|wrap|mini|6x6|4x4|5x5|7x7|8x8|10x10|samurai|double|twin|tutorial|hidden|letter|word|alphabet|crossword/i;
const TITLE_LIKE = /kropki|killer|thermo|arrow|\bxv\b|miracle|quad|knight|king|consecutive|\bdots?\b|domino|cage/i;

if (BULK) {
  const t0 = Date.now();
  const rows = await listing();
  const fresh = rows.filter(r => !byId.has('lmd-' + r.lmdId) && (r.rating ?? 100) > MIN_RATING && r.solves >= MIN_SOLVES);
  const skipped = fresh.filter(r => TITLE_SKIP.test(r.title) || (TITLE && !new RegExp(TITLE, 'i').test(r.title)));
  const queue = fresh.filter(r => !skipped.includes(r))
    .sort((a, b) => (TITLE_LIKE.test(b.title) - TITLE_LIKE.test(a.title)) || (b.rating - a.rating) || (b.solves - a.solves));
  console.log(`${rows.length} listed, ${fresh.length} new, ${skipped.length} skipped by title, ${queue.length} to check (target ${TARGET} imports)`);
  const tally = {}; let imported = 0, checked = 0;
  const save = () => writeFileSync(OUT, '// Puzzles imported from logic-masters.de by tools/fetch-lmd.mjs, for personal solving only.\n' +
    'window.LMD_PUZZLES = ' + JSON.stringify([...byId.values()], null, 1) + ';\n');
  await Promise.all(Array.from({ length: WORKERS }, async () => {
    while (queue.length && imported < TARGET && Date.now() - t0 < MAX_MINUTES * 6e4) {
      const item = queue.shift();
      let r; try { r = await importOne(item); } catch (e) { r = 'error'; console.log('  ' + item.title + ' - error ' + String(e.message).slice(0, 80)); }
      tally[r] = (tally[r] || 0) + 1; checked++;
      if (r === 'imported' && ++imported % 10 === 0) { save(); console.log(`== ${imported} imported / ${checked} checked, ${Math.round((Date.now() - t0) / 6e4)} min`); }
      await sleep(250);
    }
  }));
  console.log('Bulk result:', JSON.stringify(tally));
}

// Re-check every saved puzzle against the allowed list (covers earlier imports too).
for (const [id, p] of byId) {
  const d = Format.decodeData(p.data); const model = Format.normalize(d.json, d.fpuzzle);
  const types = classify(model, p.title, p.rules || '');
  if (!Format.isAllowed(types) || TITLE_SKIP.test(p.title)) { byId.delete(id); console.log(`  removed ${p.title} (rules: ${describe(types, model, p.rules || '')})`); }
  else p.types = types;
}

const all = [...byId.values()];
writeFileSync(OUT, '// Puzzles imported from logic-masters.de by tools/fetch-lmd.mjs, for personal solving only.\n' +
  'window.LMD_PUZZLES = ' + JSON.stringify(all, null, 1) + ';\n');
console.log(`\nSaved ${all.length} puzzles to js/puzzles-lmd.js`);

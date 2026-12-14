'use strict';
// Acquired book intake: every number and check is code. The agent (lib/agent.js) only fills in what needs reading:
// leftover carrier and line spellings (from candidates code offers), and what the deal notes say about the deal figure,
// carve-outs, appointments and the first watchdogs. build() checks each item against the inputs and drops what fails.
const C = require('./catalog'); const S = require('./sample');

// ---------- parsing ----------
function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false; const s = String(text || '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; continue; }
    if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; } else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim() !== ''));
}
const DAY = 864e5;
function parseDate(v) {
  v = String(v || '').trim(); let m;
  if ((m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return iso(+m[1], +m[2], +m[3]);
  if ((m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/))) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[1], +m[2]);
  return null;
}
const MDAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
function iso(y, mo, d) { if (!(y >= 1900 && y <= 2200) || mo < 1 || mo > 12 || d < 1) return null; const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0); if (d > (mo === 2 && leap ? 29 : MDAYS[mo - 1])) return null; return y + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d; }
const toDay = d => Date.parse(d + 'T00:00:00Z') / DAY;
const addDays = (d, n) => new Date((toDay(d) + n) * DAY).toISOString().slice(0, 10);
const minusYear = d => { const [y, m, dd] = d.split('-').map(Number); return iso(y - 1, m, m === 2 && dd === 29 ? 28 : dd); };
function parseMoney(v) {
  let s = String(v == null ? '' : v).trim(); if (!s) return null; let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); } s = s.replace(/[$,\s]/g, ''); if (s.startsWith('-')) { neg = !neg; s = s.slice(1); }
  if (!/^\d+(\.\d+)?$/.test(s)) return null; const n = +s; return neg ? -n : n;
}
const r2 = n => Math.round(n * 100) / 100;
const fein = v => { const d = String(v || '').replace(/\D/g, ''); return d.length === 9 ? d.slice(0, 2) + '-' + d.slice(2) : ''; };
const nameKey = v => C.norm(v).replace(/\b(LLC|L L C|INC|CORP|CORPORATION|CO|COMPANY|LTD|THE|AND)\b/g, '').replace(/\s+/g, ' ').trim();
// Amounts written in a note line: $4.2M, $4,200,000, 4.2 million
function amountsIn(text) {
  const out = []; const re = /\$?\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(m\b|mm\b|million\b|k\b|thousand\b)?/gi; let m;
  while ((m = re.exec(text))) { let n = +m[1].replace(/,/g, ''); const u = (m[2] || '').toLowerCase(); if (u === 'm' || u === 'mm' || u === 'million') n *= 1e6; else if (u === 'k' || u === 'thousand') n *= 1e3; if (m[0].includes('$') || u) out.push(n); }
  return out;
}
const numbersIn = text => (String(text).match(/\d+(?:\.\d+)?/g) || []).map(Number);

// ---------- matching ----------
const GENERIC = new Set(['MUTUAL', 'FIRE', 'CASUALTY', 'INDEMNITY', 'AMERICA', 'AMERICAN', 'NATIONAL', 'SURETY', 'PROPERTY', 'UNDERWRITERS', 'GENERAL', 'NORTH', 'STATE', 'PREFERRED', 'ASSURANCE', 'SPECIALTY',
  'LIABILITY', 'LIAB', 'COMMERCIAL', 'COMM', 'PERSONAL', 'PERS', 'COVERAGE', 'POLICY', 'SEE', 'NOTES', 'MISC', 'ILLINOIS', 'MASSACHUSETTS', 'SOLUTIONS']);
const jac = (a, b) => { let i = 0; a.forEach(x => b.has(x) && i++); const u = a.size + b.size - i; return u ? i / u : 0; };
// A distinctive word both share, counting a 4+ letter abbreviation of a longer word (TRAV, PROF).
function sharedWord(a, b) {
  for (const x of a) { if (GENERIC.has(x) || x.length < 2) continue; for (const y of b) { if (GENERIC.has(y)) continue; if (x === y || (x.length >= 4 && y.startsWith(x)) || (y.length >= 4 && x.startsWith(y))) return x; } }
  return '';
}
const CAND = new Map();
function candidates(raw, kind) { const key = kind + '|' + raw; if (!CAND.has(key)) { if (CAND.size > 5000) CAND.clear(); CAND.set(key, candidates0(raw, kind)); } return CAND.get(key).map(c => Object.assign({}, c)); }
function candidates0(raw, kind) {
  const a = C.sig(raw); const list = kind === 'carrier' ? C.MARKETS.map(m => ({ id: m.id, name: m.name, names: m.aliases.concat(Object.keys(m.traps || {})) }))
    : C.PRODUCTS.map(p => ({ id: p.code, name: p.label, names: [p.code, p.label].concat(p.aliases) }));
  return list.map(x => { let best = 0, word = ''; x.names.forEach(n => { const b = C.sig(n); const s = jac(a, b); const w = sharedWord(a, b); if (s > best || (s === best && w && !word)) { best = s; word = w || word; } else if (!word && w) word = w; }); return { id: x.id, name: x.name, score: Math.round(best * 100) / 100, shared: word }; })
    .filter(x => x.score > 0 || x.shared).sort((p, q) => q.score - p.score || (q.shared ? 1 : 0) - (p.shared ? 1 : 0)).slice(0, 4);
}
function exact(raw, kind) {
  const n = C.norm(raw); if (kind === 'carrier') { const h = C.ALIAS.get(n); return h ? { id: h.market, trap: h.trap || '' } : null; }
  const p = C.PALIAS.get(n); return p ? { id: p } : null;
}
// Rule used without a model: a clear winner that shares a distinctive word.
function ruleMatch(c) { if (!c.length) return null; const [t, n] = c; return t.score >= 0.5 && t.shared && (!n || t.score - n.score >= 0.2) ? t : null; }

// ---------- inputs ----------
function prepare(body) {
  body = body || {};
  const reportText = body.report != null && String(body.report).trim() ? body.report : S.REPORT;
  const bookText = body.book != null && String(body.book).trim() ? body.book : (body.report != null && String(body.report).trim() ? '' : S.BOOK);
  const notesText = body.notes != null && String(body.notes).trim() ? body.notes : (body.report != null && String(body.report).trim() ? '' : S.NOTES);
  const isSample = String(reportText).trim() === S.REPORT.trim() && String(bookText).trim() === S.BOOK.trim() && String(notesText).trim() === S.NOTES.trim();
  const grid = parseCSV(reportText); if (grid.length < 2) return { error: 'The production report needs a header row and at least one policy row.' };
  if (grid.length > 20001) return { error: 'The production report is over 20,000 rows. Send a sample of up to 20,000.' };
  const headers = grid[0].map(h => String(h).trim()); const rows = grid.slice(1);
  const bookGrid = parseCSV(bookText); const bh = (bookGrid[0] || []).map(h => C.norm(h).toLowerCase());
  const bi = k => bh.findIndex(h => k.includes(h));
  const bc = { name: bi(['client name', 'insured name', 'name', 'insured']), fein: bi(['fein', 'tax id', 'ein']), policy: bi(['policy number', 'pol no', 'policy no', 'policy']), carrier: bi(['carrier', 'writing company', 'market', 'company']) };
  const book = bookGrid.slice(1).map(r => ({ name: bc.name >= 0 ? r[bc.name] : '', fein: bc.fein >= 0 ? fein(r[bc.fein]) : '', policy: bc.policy >= 0 ? String(r[bc.policy] || '').trim().toUpperCase() : '', carrier: bc.carrier >= 0 ? r[bc.carrier] : '' }));
  const lines = String(notesText).split(/\r?\n/).map(t => t.trim()).filter(Boolean).slice(0, 80).map((text, i) => ({ line: i + 1, text: text.slice(0, 400) }));
  const auto = autoColumns(headers);
  const ctx = { headers, rows, book, lines, auto, isSample };
  ctx.bookMarkets = new Set(book.map(b => marketOf(b.carrier)).filter(Boolean));
  ctx.asOf = asOfDate(ctx);
  return { ctx };
}
function marketOf(raw) { const e = exact(raw, 'carrier'); if (e) return e.id; const r = ruleMatch(candidates(raw, 'carrier')); return r ? r.id : null; }
function autoColumns(headers) {
  const used = new Set(), map = {};
  C.FIELDS.forEach(f => { const i = headers.findIndex((h, k) => !used.has(k) && f.names.includes(h.toLowerCase().replace(/[._]/g, ' ').replace(/\s+/g, ' ').trim())); if (i >= 0) { used.add(i); map[f.id] = { index: i, from: 'catalog' }; } });
  return map;
}
function asOfDate(ctx) {
  for (const l of ctx.lines) { const k = l.text.search(/\b(pulled|run|as of|exported)\b/i); if (k < 0) continue; const m = l.text.slice(k).match(/(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2},? \d{4})/i); if (m) { const d = parseDate(m[1]) || longDate(m[1]); if (d) return { date: d, line: l.line }; } }
  const e = ctx.auto.effective; let max = null; if (e) ctx.rows.forEach(r => { const d = parseDate(r[e.index]); if (d && (!max || d > max)) max = d; });
  return { date: max || new Date().toISOString().slice(0, 10), line: null };
}
function longDate(s) { const M = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']; const m = s.match(/([a-z]+)\.? (\d{1,2}),? (\d{4})/i); if (!m) return null; const mo = M.indexOf(m[1].slice(0, 3).toLowerCase()); return mo < 0 ? null : iso(+m[3], mo + 1, +m[2]); }

// Check a value type over the column's non-empty values.
function typeShare(ctx, index, type) {
  const vals = ctx.rows.map(r => String(r[index] || '').trim()).filter(Boolean).slice(0, 400); if (!vals.length) return 0;
  const ok = vals.filter(v => type === 'date' ? !!parseDate(v) : type === 'money' ? parseMoney(v) !== null : type === 'fein' ? !!fein(v) : true).length; return ok / vals.length;
}

// ---------- the rules reading of the notes (no model) ----------
function readRules(ctx) {
  const plan = { carriers: [], lines: [], carve_outs: [], appointed: [], watchdogs: [], questions: [] };
  ctx.lines.forEach(({ line, text }) => {
    const t = text.toLowerCase();
    if (!plan.deal && /(premium|book)/.test(t)) { const a = amountsIn(text).filter(n => n >= 1000); if (a.length) plan.deal = { amount: a[0], line }; }
    if (/personal lines?/.test(t) && /(stay|carve|exclud|not part|retain|not included|keeps?)/.test(t)) plan.carve_outs.push({ kind: 'group', value: 'personal', line });
    if (/appointed with/.test(t) && !/\b(no|not|without)\b|n't\b/.test(t)) C.MARKETS.forEach(m => { if (new RegExp('\\b' + m.name.replace(/^The /, '').replace(/[^A-Za-z ]/g, '') + '\\b', 'i').test(text)) plan.appointed.push({ market: m.id, line }); });
    let m;
    if (/renew/.test(t) && (m = t.match(/(\d+)\s*days/))) plan.watchdogs.push({ type: 'renewal_window', days: +m[1], new_markets_only: /new (market|carrier)|not appointed|aren.t appointed|no appointment/.test(t), line });
    if (/commission/.test(t) && (m = t.match(/(\d+(?:\.\d+)?)\s*%/)) && /(below|under|less than|floor)/.test(t)) plan.watchdogs.push({ type: 'commission_floor', pct: +m[1], group: /personal/.test(t) ? 'personal' : /commercial/.test(t) ? 'commercial' : 'all', line });
    if (/(jump|increase|went up|rise|\bup\b)/.test(t) && /premium/.test(t) && (m = t.match(/(\d+(?:\.\d+)?)\s*%/))) plan.watchdogs.push({ type: 'premium_jump', pct: +m[1], line });
  });
  return plan;
}

// ---------- validate the plan, then compute everything ----------
const WATCH = { renewal_window: 'Renewal coming up', commission_floor: 'Commission below a floor', premium_jump: 'Premium jump at renewal' };
function validate(ctx, plan) {
  plan = plan || {}; const rej = []; const lineText = n => (ctx.lines.find(l => l.line === +n) || {}).text;
  const cols = Object.assign({}, ctx.auto);
  (Array.isArray(plan.columns) ? plan.columns : []).slice(0, 30).forEach(c => {
    const f = C.FIELD.get(String(c.field || '')); const i = ctx.headers.indexOf(String(c.header || '').trim());
    if (!f) return rej.push({ what: 'Column ' + c.header + ' as ' + c.field, why: 'Not a field of the standard report.' });
    if (i < 0) return rej.push({ what: 'Column ' + c.header, why: 'No column with that header in the report.' });
    if (cols[f.id] && cols[f.id].index === i) return;
    if (cols[f.id]) return rej.push({ what: c.header + ' as ' + f.label, why: f.label + ' is already mapped to ' + ctx.headers[cols[f.id].index] + '.' });
    if (typeShare(ctx, i, f.type) < 0.8) return rej.push({ what: c.header + ' as ' + f.label, why: 'Fewer than 80% of its values read as a ' + f.type + '.' });
    cols[f.id] = { index: i, from: 'agent' };
  });
  const recs = records(ctx, cols); const raws = { carrier: new Set(recs.map(r => r.carrier_raw)), line: new Set(recs.map(r => r.line_raw)) };
  const picks = { carrier: new Map(), line: new Map() };
  [['carrier', plan.carriers], ['line', plan.lines]].forEach(([kind, list]) => (Array.isArray(list) ? list : []).slice(0, 200).forEach(x => {
    const raw = String(x.raw || ''), to = String((kind === 'carrier' ? x.market : x.product) || '').trim(); const what = (kind === 'carrier' ? 'Carrier "' : 'Line "') + raw + '" as ' + to;
    if (!raws[kind].has(raw)) return rej.push({ what, why: 'That spelling is not in the report.' });
    if (exact(raw, kind)) return; // the standard model already knows it
    if (kind === 'carrier' && to.toLowerCase() === 'none') return picks.carrier.set(raw, { id: null, from: 'agent' });
    const target = kind === 'carrier' ? C.MARKET.get(to) : C.PRODUCT.get(to.toUpperCase());
    if (!target) return rej.push({ what, why: kind === 'carrier' ? 'Not a market on the list.' : 'Not a product in the tree.' });
    const id = kind === 'carrier' ? target.id : target.code; const c = candidates(raw, kind).find(k => k.id === id);
    const cited = x.line != null ? lineText(x.line) : null; const tok = [...C.sig(raw)].filter(w => w.length > 2 && !['SEE', 'NOTES'].includes(w));
    const byNote = kind === 'line' && cited && tok.some(w => cited.toUpperCase().includes(w)) && C.sig(cited).size && [target.label].concat(target.aliases).some(a => cited.toLowerCase().includes(a.toLowerCase()));
    if (!(c && c.shared) && !byNote) return rej.push({ what, why: kind === 'line' ? 'Shares no distinctive word with that product, and no cited note line names both.' : 'Shares no distinctive word with that market, so the match cannot be checked. Confirm it and add the name to the market list.' });
    picks[kind].set(raw, { id, from: byNote && !(c && c.shared) ? 'agent, note line ' + x.line : 'agent' });
  }));
  let deal = null;
  if (plan.deal && plan.deal.amount != null) { const t = lineText(plan.deal.line); const a = +plan.deal.amount;
    if (!t) rej.push({ what: 'Deal figure ' + money(a), why: 'Cites no note line.' }); else if (!amountsIn(t).some(n => Math.abs(n - a) <= Math.max(1, a * 0.005))) rej.push({ what: 'Deal figure ' + money(a), why: 'Note line ' + plan.deal.line + ' does not state that amount.' }); else deal = { amount: a, line: +plan.deal.line, text: t }; }
  const producers = new Set(recs.map(r => r.producer).filter(Boolean)); const products = new Set();
  const carve = []; (Array.isArray(plan.carve_outs) ? plan.carve_outs : []).slice(0, 20).forEach(x => {
    const t = lineText(x.line), v = String(x.value || '').trim(), what = 'Carve-out ' + (x.kind || '') + ' ' + v;
    if (!t) return rej.push({ what, why: 'Cites no note line.' });
    if (/\b(keep|kept|include[sd]?|stays? in|remains? in)\b/i.test(t)) return rej.push({ what, why: 'Note line ' + x.line + ' says to keep it in the deal.' });
    if (x.kind === 'group') { if (!['personal', 'commercial'].includes(v.toLowerCase())) return rej.push({ what, why: 'Group must be personal or commercial.' }); if (!t.toLowerCase().includes(v.toLowerCase())) return rej.push({ what, why: 'Note line ' + x.line + ' does not say ' + v + '.' }); carve.push({ kind: 'group', value: v.toLowerCase(), line: +x.line }); }
    else if (x.kind === 'product') { const p = C.PRODUCT.get(v.toUpperCase()); if (!p) return rej.push({ what, why: 'Not a product in the tree.' }); if (![p.code, p.label].concat(p.aliases).some(a => new RegExp('\\b' + a.replace(/[^\w ]/g, '.') + '\\b', 'i').test(t))) return rej.push({ what, why: 'Note line ' + x.line + ' does not name that product.' }); carve.push({ kind: 'product', value: p.code, line: +x.line }); }
    else if (x.kind === 'producer') { if (!producers.has(v.toUpperCase())) return rej.push({ what, why: 'No producer with that code in the report.' }); if (!new RegExp('\\b' + v + '\\b', 'i').test(t)) return rej.push({ what, why: 'Note line ' + x.line + ' does not name that producer code.' }); carve.push({ kind: 'producer', value: v.toUpperCase(), line: +x.line }); }
    else rej.push({ what, why: 'Kind must be group, product or producer.' });
  });
  const appointed = []; (Array.isArray(plan.appointed) ? plan.appointed : []).slice(0, 20).forEach(x => {
    const m = C.MARKET.get(String(x.market || '')), t = lineText(x.line), what = 'Appointment with ' + (m ? m.name : x.market);
    if (!m) return rej.push({ what, why: 'Not a market on the list.' }); if (!t) return rej.push({ what, why: 'Cites no note line.' });
    const words = new Set([m.name].concat(m.aliases).map(a => a.replace(/^The /i, '').split(' ')[0].toLowerCase()));
    if (![...words].some(w => w.length > 2 && t.toLowerCase().includes(w))) return rej.push({ what, why: 'Note line ' + x.line + ' does not name that market.' });
    if (!/appoint|contract/i.test(t)) return rej.push({ what, why: 'Note line ' + x.line + ' does not mention an appointment.' });
    if (/\b(no|not|without)\b|n't\b/i.test(t)) return rej.push({ what, why: 'Note line ' + x.line + ' says there is no appointment.' });
    if (!appointed.some(a => a.market === m.id)) appointed.push({ market: m.id, line: +x.line });
  });
  const watch = []; (Array.isArray(plan.watchdogs) ? plan.watchdogs : []).slice(0, 10).forEach(x => {
    const t = lineText(x.line), what = 'Watchdog ' + (WATCH[x.type] || x.type); if (!WATCH[x.type]) return rej.push({ what, why: 'Unknown watchdog type.' }); if (!t) return rej.push({ what, why: 'Cites no note line.' });
    const nums = numbersIn(t), need = x.type === 'renewal_window' ? +x.days : +x.pct;
    if (!(need > 0) || !nums.includes(need)) return rej.push({ what, why: 'Note line ' + x.line + ' does not state ' + (x.type === 'renewal_window' ? x.days + ' days' : x.pct + '%') + '.' });
    const w = { type: x.type, line: +x.line };
    if (x.type === 'renewal_window') { w.days = need; w.new_markets_only = !!x.new_markets_only; }
    else if (x.type === 'commission_floor') { w.pct = need; w.group = ['personal', 'commercial'].includes(x.group) ? x.group : 'all'; } else w.pct = need;
    if (!watch.some(o => JSON.stringify(o) === JSON.stringify(w))) watch.push(w);
  });
  return { cols, recs, picks, deal, carve, appointed, watch, rejected: rej, products };
}

function records(ctx, cols) {
  const g = (r, f) => cols[f] ? String(r[cols[f].index] == null ? '' : r[cols[f].index]).trim() : '';
  return ctx.rows.map((r, i) => ({ row: i + 2, client_id: g(r, 'client_id'), client_name: g(r, 'client_name'), fein: fein(g(r, 'fein')), policy: g(r, 'policy_number').toUpperCase(),
    carrier_raw: g(r, 'carrier'), line_raw: g(r, 'line'), effective: parseDate(g(r, 'effective')), expiration: parseDate(g(r, 'expiration')), transaction: txn(g(r, 'transaction')),
    premium: parseMoney(g(r, 'premium')), commission: parseMoney(g(r, 'commission')), producer: g(r, 'producer').toUpperCase(), raw: r }));
}
function txn(v) { const s = v.toUpperCase(); return /^(NEW|NBS|NB)/.test(s) ? 'NEW' : /^(REN|RWL|RNL)/.test(s) ? 'REN' : /^(END|ENDT|CHG)/.test(s) ? 'END' : /^(CAN|CXL|CNL)/.test(s) ? 'CAN' : /^(REI|RIN)/.test(s) ? 'REI' : s || 'NEW'; }
const money = n => (n < 0 ? '-' : '') + '$' + Math.round(Math.abs(n)).toLocaleString('en-US');
const pct = (a, b) => b ? Math.round((a / b - 1) * 1000) / 10 : null;

function build(ctx, plan, source) {
  const v = validate(ctx, plan); const asOf = ctx.asOf.date, start = minusYear(asOf);
  // columns
  const columns = C.FIELDS.map(f => ({ field: f.id, label: f.label, required: f.required, header: v.cols[f.id] ? ctx.headers[v.cols[f.id].index] : null, from: v.cols[f.id] ? v.cols[f.id].from : null }));
  const missingCols = columns.filter(c => c.required && !c.header);
  const unusedHeaders = ctx.headers.filter((h, i) => !Object.values(v.cols).some(c => c.index === i));
  // carrier and line maps
  const cmap = new Map(), lmap = new Map();
  const resolve = (kind, raw) => { const e = exact(raw, kind); if (e) return { id: e.id, from: 'standard model', trap: e.trap || '' }; const p = v.picks[kind].get(raw); if (p) return { id: p.id, from: p.from }; const c = candidates(raw, kind); const r = ruleMatch(c); return r ? { id: r.id, from: 'rule (' + Math.round(r.score * 100) + '% match)' } : { id: null, from: 'not mapped', candidates: c }; };
  v.recs.forEach(r => { if (!cmap.has(r.carrier_raw)) cmap.set(r.carrier_raw, resolve('carrier', r.carrier_raw)); if (!lmap.has(r.line_raw)) lmap.set(r.line_raw, resolve('line', r.line_raw)); });
  const appointed = new Set(v.appointed.map(a => a.market));
  const recs = v.recs.map(r => { const c = cmap.get(r.carrier_raw), l = lmap.get(r.line_raw); const p = l.id ? C.PRODUCT.get(l.id) : null; return Object.assign(r, { market: c.id, product: l.id, group: p ? p.group : null }); });
  // bridge: naive sum -> in-scope trailing twelve months
  const bookPol = new Set(ctx.book.map(b => b.policy).filter(Boolean)), bookFein = new Map(); ctx.book.forEach(b => b.fein && !bookFein.has(b.fein) && bookFein.set(b.fein, b.name));
  const seen = new Set(); const bad = recs.filter(r => r.premium === null || !r.effective);
  recs.forEach(r => {
    if (r.premium === null || !r.effective) { r.scope = 'unreadable'; return; }
    const key = [r.policy, r.transaction, r.effective, r.premium, r.carrier_raw].join('|'); if (seen.has(key)) { r.scope = 'duplicate row'; return; } seen.add(key);
    if (!(r.effective > start && r.effective <= asOf)) { r.scope = 'outside 12 months'; return; }
    const co = v.carve.find(c => (c.kind === 'group' && r.group === c.value) || (c.kind === 'product' && r.product === c.value) || (c.kind === 'producer' && r.producer === c.value));
    if (co) { r.scope = 'carved out'; r.carve_line = co.line; return; }
    if (bookPol.has(r.policy)) { r.scope = 'already in your AMS'; return; }
    r.scope = 'in scope';
  });
  const sum = f => r2(recs.filter(f).reduce((a, r) => a + (r.premium || 0), 0)), cnt = f => recs.filter(f).length;
  const naive = sum(r => r.premium !== null);
  const steps = [['duplicate row', 'Exact duplicate rows in the export'], ['outside 12 months', 'Effective outside the 12 months to ' + asOf], ['carved out', 'Carved out of the deal by the notes'], ['already in your AMS', 'Policy numbers already in your AMS']];
  const bridge = [{ label: 'Simple total of the premium column', amount: naive, rows: cnt(r => r.premium !== null) }].concat(steps.map(([k, label]) => ({ label, amount: -sum(r => r.scope === k), rows: cnt(r => r.scope === k) })));
  const inScope = recs.filter(r => r.scope === 'in scope'); const t12 = sum(r => r.scope === 'in scope');
  bridge.push({ label: 'In-scope written premium, last 12 months', amount: t12, rows: inScope.length, total: true });
  const unmappedPrem = r2(inScope.filter(r => !r.market || !r.product).reduce((a, r) => a + r.premium, 0));
  const deal = v.deal ? Object.assign({}, v.deal, { variance_pct: pct(t12, v.deal.amount), gap: r2(t12 - v.deal.amount), naive_vs_deal_pct: pct(naive, v.deal.amount) }) : null;
  // tables
  const prem = (list, f) => r2(list.filter(f).reduce((a, r) => a + r.premium, 0));
  const carriers = [...cmap.entries()].map(([raw, m]) => ({ raw, market: m.id, market_name: m.id ? C.MARKET.get(m.id).name : null, from: m.from, trap: m.trap || '', candidates: m.id ? [] : (m.candidates || candidates(raw, 'carrier')).map(c => c.name),
    rows: cnt(r => r.carrier_raw === raw), premium: prem(inScope, r => r.carrier_raw === raw), new_market: m.id ? !ctx.bookMarkets.has(m.id) && !appointed.has(m.id) : null }))
    .sort((a, b) => (a.market ? 1 : 0) - (b.market ? 1 : 0) || b.premium - a.premium);
  const lines = [...lmap.entries()].map(([raw, m]) => ({ raw, product: m.id, label: m.id ? C.PRODUCT.get(m.id).label : null, group: m.id ? C.PRODUCT.get(m.id).group : null, from: m.from, candidates: m.id ? [] : (m.candidates || candidates(raw, 'line')).map(c => c.name), rows: cnt(r => r.line_raw === raw), premium: prem(inScope, r => r.line_raw === raw) }))
    .sort((a, b) => (a.product ? 1 : 0) - (b.product ? 1 : 0) || b.premium - a.premium);
  const markets = {}; inScope.forEach(r => { const k = r.market || '?'; markets[k] = r2((markets[k] || 0) + r.premium); });
  const rawPerMarket = {}; carriers.forEach(c => { if (c.market) rawPerMarket[c.market] = (rawPerMarket[c.market] || 0) + 1; });
  // clients
  const byFein = new Map(); recs.forEach(r => { if (!r.fein) return; const g = byFein.get(r.fein) || new Map(); g.set(r.client_id, r.client_name); byFein.set(r.fein, g); });
  const duplicates = [...byFein.entries()].filter(([, g]) => g.size > 1).map(([f, g]) => ({ fein: f, ids: [...g.keys()], names: [...new Set(g.values())] }));
  const ovBy = new Map(); recs.forEach(r => { if (r.scope === 'already in your AMS') { const l = ovBy.get(r.policy) || []; l.push(r); ovBy.set(r.policy, l); } });
  const overlapPol = [...ovBy.keys()].map(p => { const rs = ovBy.get(p); return { policy: p, client: rs[0].client_name, premium: r2(rs.reduce((a, r) => a + r.premium, 0)) }; }).sort((a, b) => b.premium - a.premium);
  const shared = [...new Set(recs.filter(r => r.fein && bookFein.has(r.fein) && !bookPol.has(r.policy)).map(r => r.fein))].map(f => ({ fein: f, name: (recs.find(r => r.fein === f) || {}).client_name, yours_as: bookFein.get(f) }));
  // current terms: latest NEW/REN per policy, not cancelled after it, in scope (not carved, not already yours)
  const terms = new Map(); recs.forEach(r => { if (!['NEW', 'REN'].includes(r.transaction) || !r.effective || r.scope === 'duplicate row' || r.scope === 'unreadable') return; const t = terms.get(r.policy); if (!t || r.effective > t.effective) terms.set(r.policy, r); });
  const canAt = new Map(); recs.forEach(r => { if (r.transaction === 'CAN' && r.effective && (!canAt.has(r.policy) || r.effective > canAt.get(r.policy))) canAt.set(r.policy, r.effective); });
  const termsBy = new Map(); recs.forEach(r => { if (['NEW', 'REN'].includes(r.transaction) && r.effective && r.scope !== 'duplicate row' && r.scope !== 'unreadable') { const l = termsBy.get(r.policy) || []; l.push(r); termsBy.set(r.policy, l); } });
  const current = [...terms.values()].filter(r => !['carved out', 'already in your AMS'].includes(r.scope) && !(canAt.get(r.policy) >= r.effective) && r.expiration && r.expiration > asOf);
  const isNew = r => !r.market || (!ctx.bookMarkets.has(r.market) && !appointed.has(r.market));
  const horizon = 120;
  const renewals = current.filter(r => toDay(r.expiration) - toDay(asOf) <= horizon).map(r => ({ policy: r.policy, client: r.client_name, carrier: r.market ? C.MARKET.get(r.market).name : r.carrier_raw + ' (not mapped)', expires: r.expiration, days: toDay(r.expiration) - toDay(asOf), premium: r.premium, new_market: isNew(r) }))
    .sort((a, b) => (b.new_market ? 1 : 0) - (a.new_market ? 1 : 0) || a.days - b.days);
  // watchdogs: run each on the data now
  const prior = r => (termsBy.get(r.policy) || []).filter(p => p.effective < r.effective).sort((a, b) => a.effective < b.effective ? 1 : -1)[0];
  const watchdogs = v.watch.map(w => {
    let hits = [];
    if (w.type === 'renewal_window') hits = current.filter(r => toDay(r.expiration) - toDay(asOf) <= w.days && (!w.new_markets_only || isNew(r))).map(r => ({ policy: r.policy, client: r.client_name, detail: 'expires ' + r.expiration + (isNew(r) ? ', market new to you' : ''), premium: r.premium }));
    if (w.type === 'commission_floor') hits = current.filter(r => (w.group === 'all' || r.group === w.group) && r.premium > 0 && r.commission !== null && r.commission / r.premium * 100 < w.pct).map(r => ({ policy: r.policy, client: r.client_name, detail: (Math.round(r.commission / r.premium * 1000) / 10) + '% commission', premium: r.premium }));
    if (w.type === 'premium_jump') hits = current.filter(r => r.transaction === 'REN').map(r => ({ r, p: prior(r) })).filter(x => x.p && x.p.premium > 0 && (x.r.premium / x.p.premium - 1) * 100 >= w.pct).map(({ r, p }) => ({ policy: r.policy, client: r.client_name, detail: money(p.premium) + ' to ' + money(r.premium) + ' (+' + Math.round((r.premium / p.premium - 1) * 100) + '%)', premium: r.premium }));
    hits.sort((a, b) => b.premium - a.premium);
    const label = w.type === 'renewal_window' ? 'Renewals within ' + w.days + ' days' + (w.new_markets_only ? ' with a market new to you' : '') : w.type === 'commission_floor' ? (w.group === 'all' ? 'Policies' : w.group[0].toUpperCase() + w.group.slice(1) + ' policies') + ' paying under ' + w.pct + '% commission' : 'Renewals with premium up ' + w.pct + '% or more';
    return Object.assign({}, w, { label, fires: hits.length, premium: r2(hits.reduce((a, h) => a + h.premium, 0)), hits: hits.slice(0, 8) });
  });
  // gate
  const blockers = [];
  missingCols.forEach(c => blockers.push({ type: 'column', text: 'No column for ' + c.label + '.', fix: 'Map one of the unused headers, or ask the seller for an export with it.' }));
  const unC = carriers.filter(c => !c.market && c.rows), unL = lines.filter(l => !l.product && l.rows);
  if (unC.length) blockers.push({ type: 'carrier', text: unC.length + ' writing ' + (unC.length === 1 ? 'company is' : 'companies are') + ' not on your market list (' + money(prem(inScope, r => !r.market)) + ' in scope).', fix: 'Confirm the carrier group, then add the name to the market list.' });
  if (unL.length) blockers.push({ type: 'line', text: unL.length + ' line ' + (unL.length === 1 ? 'value is' : 'values are') + ' not in the product tree (' + money(prem(inScope, r => !r.product)) + ' in scope).', fix: 'Map each one to a product, or ask the seller what it is.' });
  if (deal && Math.abs(deal.variance_pct) > 5) blockers.push({ type: 'premium', text: 'In-scope premium is ' + Math.abs(deal.variance_pct) + '% ' + (deal.variance_pct < 0 ? 'below' : 'above') + ' the ' + money(deal.amount) + ' in the deal notes.', fix: 'Ask the seller which policies make up the difference before the book loads.' });
  if (bad.length) blockers.push({ type: 'rows', text: bad.length + ' rows have no readable premium or effective date.', fix: 'Ask the seller to fix or resend those rows.' });
  const call = blockers.length ? 'HOLD' : 'READY TO LOAD';
  // questions
  const qs = [];
  unC.forEach(c => qs.push({ question: 'Which carrier group writes under "' + c.raw + '"? It is not on our market list' + (c.candidates.length ? ' (closest: ' + c.candidates.slice(0, 2).join(', ') + ')' : '') + '.', from: 'check' }));
  unL.forEach(l => qs.push({ question: 'What coverage is the line "' + l.raw + '" (' + l.rows + ' rows)?', from: 'check' }));
  if (deal && Math.abs(deal.variance_pct) > 5) qs.push({ question: 'The deal notes say ' + money(deal.amount) + ' of written premium over the last 12 months, and the report supports ' + money(t12) + ' in scope. Which policies make up the ' + money(Math.abs(deal.gap)) + ' difference?', line: deal.line, from: 'check' });
  if (!deal) qs.push({ question: 'What written premium does the deal assume for this book over the last 12 months?', from: 'check' });
  (Array.isArray(plan && plan.questions) ? plan.questions : []).slice(0, 8).forEach(q => { const t = String((q && q.question) || q || '').trim(); if (t && !qs.some(x => x.question === t)) qs.push({ question: t.slice(0, 300), line: q && q.line != null && ctx.lines.some(l => l.line === +q.line) ? +q.line : null, from: 'agent' }); });
  const used = new Set([deal && deal.line, ctx.asOf.line].concat(v.carve.map(c => c.line), v.appointed.map(a => a.line), v.watch.map(w => w.line), (Array.isArray(plan && plan.assumptions) ? plan.assumptions : []).map(a => a && +a.line), [...v.picks.line.values()].map(p => +(String(p.from).match(/\d+$/) || [])[0]), qs.map(q => q.line)).filter(Boolean));
  const unused = ctx.lines.filter(l => !used.has(l.line));
  const counts = { rows: recs.length, policies: new Set(recs.map(r => r.policy)).size, clients: new Set(recs.map(r => r.client_id)).size, spellings: carriers.length, markets: Object.keys(markets).filter(k => k !== '?').length, unmapped_carriers: unC.length, unmapped_lines: unL.length, duplicates: duplicates.length, renewals_new_market: renewals.filter(r => r.new_market).length, questions: qs.length };
  const short = deal ? (deal.variance_pct < 0 ? Math.abs(deal.variance_pct) + '% short of' : deal.variance_pct > 0 ? deal.variance_pct + '% above' : 'equal to') + ' the deal figure' : 'with no deal figure to check against';
  const summary = call + ': ' + money(t12) + ' of in-scope written premium over the last 12 months, ' + short + '. The simple total of the premium column is ' + money(naive) + '. ' + counts.spellings + ' carrier spellings come down to ' + counts.markets + ' markets' + (unC.length ? ', with ' + unC.length + ' not on the list' : '') + '.';
  const note = source === 'sample' ? 'No model is connected, so this shows a stored reading of the sample notes. Connect a Gemini or Groq key to run the agent on your own files.' : source === 'rules' ? 'No model is connected, so the notes were read with keyword rules and leftover spellings were matched by string similarity only.' : '';
  return { source, note, summary, agent_summary: plan && typeof plan.summary === 'string' ? plan.summary.slice(0, 400) : '', as_of: asOf, as_of_line: ctx.asOf.line, window: { start, end: asOf },
    gate: { call, blockers }, counts, columns, unused_headers: unusedHeaders, bridge, t12, naive, unmapped_premium: unmappedPrem, deal, carriers, lines, raw_per_market: rawPerMarket,
    clients: { duplicates, overlap: overlapPol, shared }, renewals: renewals.slice(0, 40), renewal_totals: { horizon, count: renewals.length, new_market: renewals.filter(r => r.new_market).length, new_market_premium: r2(renewals.filter(r => r.new_market).reduce((a, r) => a + r.premium, 0)) },
    watchdogs, carve_outs: v.carve.map(c => Object.assign({}, c, { text: (ctx.lines.find(l => l.line === c.line) || {}).text })), appointed: v.appointed.map(a => ({ market: C.MARKET.get(a.market).name, line: a.line })),
    questions: qs, unused_lines: unused, rejected: v.rejected, assumptions: (Array.isArray(plan && plan.assumptions) ? plan.assumptions : []).slice(0, 6).map(a => String((a && a.text) || a).slice(0, 300)),
    clean: recs.map(r => ({ row: r.row, client_id: r.client_id, client_name: r.client_name, fein: r.fein, policy: r.policy, market: r.market ? C.MARKET.get(r.market).name : '', writing_company: r.carrier_raw, product: r.product || '', group: r.group || '', effective: r.effective || '', expiration: r.expiration || '', transaction: r.transaction, premium: r.premium, commission: r.commission, producer: r.producer, scope: r.scope })) };
}

// Result without a model: the sample gets its stored reading, anything else the keyword rules.
function base(ctx) { return ctx.isSample ? build(ctx, S.READING, 'sample') : build(ctx, readRules(ctx), 'rules'); }
const q = v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function cleanCSV(r) { const k = ['row', 'client_id', 'client_name', 'fein', 'policy', 'market', 'writing_company', 'product', 'group', 'effective', 'expiration', 'transaction', 'premium', 'commission', 'producer', 'scope']; return k.join(',') + '\n' + r.clean.map(x => k.map(c => q(x[c])).join(',')).join('\n') + '\n'; }
function mappingCSV(r) { return 'kind,raw value,maps to,how,rows,in-scope premium\n' + r.carriers.map(c => ['carrier', c.raw, c.market_name || '', c.from, c.rows, c.premium].map(q).join(',')).concat(r.lines.map(l => ['line', l.raw, l.product ? l.product + ' ' + l.label : '', l.from, l.rows, l.premium].map(q).join(','))).join('\n') + '\n'; }

module.exports = { parseCSV, parseDate, parseMoney, amountsIn, candidates, exact, ruleMatch, prepare, readRules, validate, build, base, cleanCSV, mappingCSV, money, records, WATCH };

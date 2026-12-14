'use strict';
// Checks for the intake: parsing, mapping, the premium bridge, notes checks, watchdogs and the load call. No model needed.
const assert = require('assert'); const D = require('../lib/domain'); const S = require('../lib/sample'); const C = require('../lib/catalog');
let n = 0; const t = (name, f) => { f(); n++; console.log('ok  ' + name); };
const CTX = D.prepare({}).ctx; const R = D.base(CTX); const RULES = D.build(CTX, D.readRules(CTX), 'rules');
const withPlan = extra => D.build(CTX, Object.assign({}, S.READING, extra), 'agent');
const row = (r, raw) => r.carriers.find(c => c.raw === raw);

t('parsing: quoted CSV, money in parentheses, US and ISO dates', () => {
  assert.deepEqual(D.parseCSV('a,b\n"x, y","he said ""hi"""\n'), [['a', 'b'], ['x, y', 'he said "hi"']]);
  assert.equal(D.parseMoney('(1,250.50)'), -1250.5); assert.equal(D.parseMoney('$3,000'), 3000); assert.equal(D.parseMoney('n/a'), null);
  assert.equal(D.parseDate('02/29/2024'), '2024-02-29'); assert.equal(D.parseDate('02/29/2025'), null); assert.equal(D.parseDate('2026-12-01'), '2026-12-01');
  assert.deepEqual(D.amountsIn('assumes $5.3M, or $5,300,000'), [5300000, 5300000]);
});
t('the as-of date comes from the line that says when the report was pulled, not the closing date', () => { assert.equal(R.as_of, '2026-12-01'); assert.equal(R.as_of_line, 1); assert.equal(R.window.start, '2025-12-01'); });
t('every header of the sample report maps to a standard field', () => { assert.equal(R.columns.filter(c => c.header).length, 12); assert.deepEqual(R.unused_headers, []); });
t('the standard model knows legal entity names, including one that fuzzy matching gets wrong', () => {
  assert.equal(row(R, 'Natl Fire Ins Co of Hartford').market, 'cna'); assert.match(row(R, 'Natl Fire Ins Co of Hartford').trap, /CNA/);
  assert.equal(row(R, 'Mass Bay Ins Co').market, 'hanover'); assert.equal(row(R, 'Ohio Security Ins Co').market, 'liberty');
  const c = D.candidates('Natl Fire Ins Co of Hartford', 'carrier'); assert.equal(c[0].id, 'cna'); assert.equal(c[1].id, 'hartford'); assert.ok(c[1].score >= 0.6);
  assert.equal(R.counts.spellings, 26); assert.equal(R.counts.markets, 12); });
t('the string rule maps clear winners and leaves close calls alone', () => {
  assert.equal(row(RULES, 'Federal Ins Co (Chubb)').market, 'chubb'); assert.equal(row(RULES, 'Travelers Indemnity Co of CT').market, 'travelers');
  ['Zurich Amer Ins Co of IL', 'TRAV CAS & SUR', 'Acuity, A Mutual Ins Co', 'Westchester Fire Ins Co'].forEach(x => assert.equal(row(RULES, x).market, null, x));
  ['GL - Contractors pkg', 'XS Liab', 'Prof Liab', 'MISC - see notes'].forEach(x => assert.equal(RULES.lines.find(l => l.raw === x).product, null, x)); });
t('agent picks are accepted only with a distinctive shared word, or a note line that names both', () => {
  assert.equal(row(R, 'Zurich Amer Ins Co of IL').market, 'zurich'); assert.equal(row(R, 'TRAV CAS & SUR').market, 'travelers');
  assert.equal(R.lines.find(l => l.raw === 'MISC - see notes').product, 'LIQ'); assert.match(R.lines.find(l => l.raw === 'MISC - see notes').from, /note line 5/);
  const bad = withPlan({ carriers: [{ raw: 'Acuity, A Mutual Ins Co', market: 'liberty' }, { raw: 'Westchester Fire Ins Co', market: 'hartford' }], lines: [{ raw: 'Prof Liab', product: 'CYBER' }, { raw: 'MISC - see notes', product: 'LIQ', line: 3 }] });
  assert.equal(bad.rejected.length, 4); assert.equal(row(bad, 'Acuity, A Mutual Ins Co').market, null); assert.equal(bad.lines.find(l => l.raw === 'MISC - see notes').product, null); });
t('the bridge: a simple total that looks comfortable, and the checked total that is short', () => {
  const b = R.bridge; assert.equal(b[0].amount, 7438620); assert.equal(b[1].rows, 7); assert.equal(b[1].amount, -57420); assert.equal(b[2].rows, 222); assert.equal(b[3].rows, 121); assert.equal(b[4].rows, 9);
  assert.equal(Math.round(b.slice(0, 5).reduce((a, x) => a + x.amount, 0)), b[5].amount); assert.equal(R.t12, 4657740);
  assert.ok(R.naive > R.deal.amount && R.t12 < R.deal.amount); assert.equal(R.deal.variance_pct, -12.1); assert.equal(R.deal.naive_vs_deal_pct, 40.4); });
t('a deal figure, carve-out or appointment needs a note line that says it', () => {
  const x = withPlan({ deal: { amount: 5000000, line: 2 }, carve_outs: [{ kind: 'group', value: 'commercial', line: 3 }, { kind: 'producer', value: 'DW', line: 4 }, { kind: 'producer', value: 'ZZ', line: 4 }], appointed: [{ market: 'cincinnati', line: 7 }, { market: 'zurich', line: 6 }, { market: 'hanover', line: 6 }] });
  assert.equal(x.deal, null); assert.equal(x.carve_outs.length, 0); assert.deepEqual(x.appointed.map(a => a.market), ['The Hanover']); assert.equal(x.rejected.length, 6); });
t('carving out personal lines and dropping policies you already hold change the scope, not the raw data', () => {
  const none = withPlan({ carve_outs: [] }); assert.ok(none.t12 > R.t12); assert.equal(none.clean.length, R.clean.length);
  assert.ok(R.clean.filter(c => c.group === 'personal').every(c => c.scope !== 'in scope')); assert.equal(R.clients.overlap.length, 8); });
t('duplicate clients are found by FEIN across customer numbers', () => { assert.equal(R.clients.duplicates.length, 4); assert.ok(R.clients.duplicates.every(d => d.ids.length === 2)); });
t('renewals: Cincinnati is new to you, Hanover is not because the notes say you are appointed', () => {
  const nm = R.renewals.filter(r => r.new_market); assert.ok(nm.some(r => r.carrier === 'Cincinnati Insurance')); assert.ok(!R.renewals.some(r => r.carrier === 'The Hanover' && r.new_market));
  const noApp = withPlan({ appointed: [] }); assert.ok(noApp.renewal_totals.new_market > R.renewal_totals.new_market); });
t('watchdogs run on the data now, and their numbers must be in the note', () => {
  assert.deepEqual(R.watchdogs.map(w => w.fires), [14, 21, 14]); assert.ok(R.watchdogs[2].hits.every(h => /\+\d+%/.test(h.detail)));
  const x = withPlan({ watchdogs: [{ type: 'commission_floor', pct: 8, line: 9 }, { type: 'premium_jump', pct: 25, line: 9 }, { type: 'nap', line: 9 }] }); assert.equal(x.watchdogs.length, 0); assert.equal(x.rejected.length, 3); });
t('load call: HOLD on unmapped carriers and the gap to the deal; READY on a clean small book', () => {
  assert.equal(R.gate.call, 'HOLD'); assert.deepEqual(R.gate.blockers.map(b => b.type), ['carrier', 'premium']); assert.deepEqual(RULES.gate.blockers.map(b => b.type), ['carrier', 'line', 'premium']);
  const rep = 'Policy No,Insured,Carrier,Line,Effective Date,Expiration Date,Premium,Client ID\nA1,Acme LLC,Travelers Indemnity Company,GL,2026-03-01,2027-03-01,"$10,000",C1\nA2,Acme LLC,Chubb,Cyber,2026-05-01,2027-05-01,"$5,000",C1\n';
  const c = D.prepare({ report: rep, notes: 'Report run 2026-11-30.\nBook is $15,000 of premium.' }).ctx; const r = D.base(c);
  assert.equal(r.source, 'rules'); assert.equal(r.t12, 15000); assert.equal(r.deal.amount, 15000); assert.equal(r.gate.call, 'READY TO LOAD'); });
t('a missing required column blocks the load, and a column the agent maps must hold the right kind of value', () => {
  const rep = 'Pol,Name,Carrier,Line,Effective Date,Expiration Date,Premium,Client ID\nA1,Acme,Chubb,GL,2026-03-01,2027-03-01,100,C1\n';
  const c = D.prepare({ report: rep, notes: 'x' }).ctx; assert.equal(D.base(c).gate.blockers[0].type, 'column');
  const ok = D.build(c, { columns: [{ header: 'Pol', field: 'policy_number' }, { header: 'Name', field: 'client_name' }] }, 'agent'); assert.equal(ok.gate.blockers.filter(b => b.type === 'column').length, 0);
  const bad = D.build(c, { columns: [{ header: 'Name', field: 'expiration' }, { header: 'Nope', field: 'premium' }] }, 'agent'); assert.equal(bad.rejected.length, 2); });
t('rules reading of the notes: deal figure, carve-out, appointments and watchdogs, never from a negative line', () => {
  const p = D.readRules(CTX); assert.equal(p.deal.amount, 5300000); assert.deepEqual(p.carve_outs.map(c => c.value), ['personal']); assert.deepEqual(p.appointed.map(a => a.market), ['hanover']); assert.equal(p.watchdogs.length, 3);
  assert.ok(RULES.unmapped_premium > 10 * R.unmapped_premium); });
t('the stored sample reading passes every check', () => { assert.equal(R.source, 'sample'); assert.deepEqual(R.rejected, []); assert.deepEqual(R.unused_lines, []); });
t('CSV downloads carry every row and every mapping', () => {
  const csv = D.cleanCSV(R).trim().split('\n'); assert.equal(csv.length, R.clean.length + 1); assert.match(csv[0], /^row,client_id/);
  assert.equal(D.mappingCSV(R).trim().split('\n').length, 1 + R.carriers.length + R.lines.length); });
t('bad input is refused with a reason', () => { assert.ok(D.prepare({ report: 'only a header' }).error); assert.ok(!D.prepare({}).error); });
t('every market and product id in the catalog is unique', () => { assert.equal(new Set(C.MARKETS.map(m => m.id)).size, C.MARKETS.length); assert.equal(new Set(C.PRODUCTS.map(p => p.code)).size, C.PRODUCTS.length); });
console.log(n + ' intake tests passed');

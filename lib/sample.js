'use strict';
// Made-up demo: Harbor Point Partners (an acquisitive agency) is buying Calloway & Pratt Insurance. Every name, number
// and policy here is invented. The production report is generated from a fixed seed, so it is the same on every run.

function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const R = rng(20261201), pick = a => a[Math.floor(R() * a.length)], between = (a, b) => a + R() * (b - a);
const DAY = 864e5, AS_OF = '2026-12-01';
const d2 = d => { const [y, m, dd] = d.split('-'); return m + '/' + dd + '/' + y; };
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const plusYear = (d, k) => (+d.slice(0, 4) + k) + d.slice(4).replace('-02-29', '-02-28');
const money = n => n < 0 ? '(' + Math.abs(n).toFixed(2) + ')' : n.toFixed(2);

const SPELL = {
  travelers: ['TRAVELERS CAS & SUR CO OF AMER', 'Travelers Prop Cas Co of Amer', 'Travelers Indemnity Co of CT', 'TRAV CAS & SUR'],
  hartford: ['HARTFORD UNDERWRITERS INS CO', 'Hartford Fire Ins Co', 'Twin City Fire Ins Co', 'Hartford Ins Co of the Midwest'],
  cna: ['Natl Fire Ins Co of Hartford', 'CNA - Continental Cas Co'], chubb: ['Federal Ins Co (Chubb)', 'Great Northern Ins Co', 'Westchester Fire Ins Co'],
  zurich: ['Zurich Amer Ins Co of IL'], liberty: ['Liberty Mut Fire Ins Co', 'Ohio Security Ins Co'], hanover: ['Mass Bay Ins Co', 'Hanover Ins Co'],
  cincinnati: ['Cinn Ins Co', 'Cincinnati Cas'], phly: ['Phila Indemnity Ins Co'], employers: ['Employers Preferred'], coalition: ['Coalition Ins Solutions'],
  safeco: ['Safeco Ins Co of America'], progressive: ['Progressive Northern Ins'], acuity: ['Acuity, A Mutual Ins Co'],
};
// product: [raw line spellings, premium range, commission range %, markets]
const PROD = {
  CPKG: [['Comm Pkg'], [6000, 42000], [12, 15], ['travelers', 'hartford', 'cincinnati', 'hanover', 'cna', 'chubb', 'acuity']],
  BOP: [['BOP'], [1500, 7000], [14, 16], ['hartford', 'travelers', 'liberty', 'cincinnati', 'acuity']],
  GL: [['GL', 'GL - Contractors pkg'], [3000, 26000], [12, 15], ['travelers', 'cna', 'liberty', 'zurich', 'cincinnati']],
  PROP: [['Prop'], [4000, 38000], [12, 15], ['travelers', 'zurich', 'chubb', 'cincinnati']],
  CAUTO: [['Comm Auto', 'CA'], [5000, 46000], [10, 13], ['travelers', 'zurich', 'liberty', 'cincinnati', 'progressive']],
  WC: [['Wkrs Comp', 'WC'], [4000, 52000], [8.5, 12], ['employers', 'hartford', 'zurich', 'cincinnati']],
  UMB: [['Umb', 'XS Liab'], [2000, 18000], [12, 15], ['travelers', 'chubb', 'cna']],
  CYBER: [['Cyber'], [1200, 9000], [14, 16], ['coalition', 'chubb']],
  DO: [['D&O'], [2500, 15000], [14, 16], ['chubb', 'phly']],
  EPLI: [['EPLI'], [1800, 9000], [14, 16], ['chubb', 'phly', 'hartford']],
  EO: [['Prof Liab'], [2500, 16000], [13, 15], ['phly', 'cna']],
  IM: [['Contractors Equip', 'IM'], [1200, 8000], [13, 15], ['travelers', 'cincinnati', 'hanover']],
  BOND: [['Bond'], [500, 4000], [20, 25], ['travelers', 'liberty']],
  HO: [['HO3'], [1400, 5200], [12, 15], ['safeco', 'progressive', 'chubb', 'acuity']],
  PAUTO: [['PPA'], [1300, 4800], [10, 12], ['progressive', 'safeco']],
  PUMB: [['Pers Umb'], [300, 900], [12, 15], ['safeco', 'chubb']],
  FLOOD: [['Flood'], [600, 2400], [12, 15], ['safeco']],
};
const COMMERCIAL_SETS = [['CPKG', 'CAUTO', 'WC', 'UMB'], ['BOP', 'CAUTO'], ['GL', 'PROP', 'CAUTO', 'WC'], ['BOP', 'WC', 'CYBER'], ['GL', 'IM', 'CAUTO', 'WC', 'UMB'], ['CPKG', 'WC'], ['DO', 'EPLI', 'CYBER'], ['EO', 'BOP', 'CYBER'], ['GL', 'BOND', 'IM'], ['CPKG', 'CAUTO', 'UMB', 'EPLI']];
const A = ['Brightwater', 'Copper Ridge', 'Fairhaven', 'Granite Peak', 'Hollis', 'Juniper', 'Kestrel', 'Lakemont', 'Maple Hill', 'North Fork', 'Oakmere', 'Pinecrest', 'Quarry Lane', 'Redstone', 'Saltmarsh', 'Tidewater', 'Union Square', 'Valley Forge', 'Westbrook', 'Yarrow', 'Alder', 'Birchwood', 'Cedar Point', 'Driftwood', 'Elm Street', 'Foxglove', 'Glenview', 'Harbor', 'Ironwood', 'Kingsbridge'];
const B = ['Dental', 'Builders', 'Logistics', 'Machine Works', 'Veterinary', 'Landscaping', 'Electric', 'Plumbing & Heating', 'Bakery', 'Brewing', 'Physical Therapy', 'Roofing', 'Auto Body', 'Architects', 'Software', 'Cleaning Services', 'Marine', 'Printing', 'Fitness', 'Dermatology'];
const SUF = ['LLC', 'Inc', 'Co', 'Group LLC', 'Partners'];
const LAST = ['Abbott', 'Bauer', 'Chen', 'Delgado', 'Ellison', 'Fitzgerald', 'Gupta', 'Hargrove', 'Ibarra', 'Jansen', 'Kowalski', 'Lindqvist', 'Moreau', 'Nakamura', 'Okafor', 'Pellegrini', 'Quinlan', 'Rasmussen', 'Sorensen', 'Thibodeaux', 'Underwood', 'Varga', 'Whitlock', 'Yilmaz', 'Zimmerman'];
const PRODUCERS = ['DW', 'MK', 'RL', 'TS'];

const rows = []; const clients = []; let cust = 1040, pol = 7100;
const feinOf = () => String(10 + Math.floor(R() * 89)) + '-' + String(1000000 + Math.floor(R() * 8999999));
const usedNames = new Set();
for (let i = 0; i < 96; i++) { let n; do { n = pick(A) + ' ' + pick(B) + ' ' + pick(SUF); } while (usedNames.has(n)); usedNames.add(n); clients.push({ id: 'CP' + (cust++), name: n, fein: feinOf(), kind: 'commercial', producer: pick(PRODUCERS) }); }
clients[3].restaurant = clients[17].restaurant = true; clients[3].name = 'Tidewater Oyster House LLC'; clients[17].name = 'Saltmarsh Kitchen & Bar Inc';
for (let i = 0; i < 44; i++) clients.push({ id: 'CP' + (cust++), name: LAST[i % LAST.length] + ', ' + pick(['Ann', 'Ben', 'Carla', 'David', 'Elena', 'Frank', 'Grace', 'Hiro', 'Ines', 'Jamal']) + (i >= LAST.length ? ' & ' + pick(['Sam', 'Lee', 'Pat']) : ''), fein: '', kind: 'personal', producer: pick(['MK', 'TS']) });

function addPolicy(c, product) {
  const [lines, prem, comm, mkts] = PROD[product]; const market = pick(mkts); const carrier = pick(SPELL[market]); const lob = product === 'GL' && c.restaurant === 'liq' ? 'MISC - see notes' : pick(lines);
  const number = (market.slice(0, 2).toUpperCase()) + '-' + (pol++) + '-' + String(Math.floor(R() * 90) + 10);
  const eff = addDays(AS_OF, -Math.floor(R() * 365)); const premium = Math.round(between(prem[0], prem[1]) / 10) * 10; const rate = between(comm[0], comm[1]) / 100;
  const renewed = eff >= '2026-06-02' || R() < 0.6;
  const base = { c, carrier, lob, number };
  if (eff >= '2026-06-02') { const jump = R() < 0.08 ? between(0.26, 0.45) : between(-0.04, 0.14); const p0 = Math.round(premium / (1 + jump) / 10) * 10; rows.push(Object.assign({}, base, { trans: R() < 0.7 ? 'REN' : 'NEW', eff: plusYear(eff, -1), prem: p0, comm: p0 * rate })); }
  rows.push(Object.assign({}, base, { trans: renewed ? 'REN' : 'NEW', eff, prem: premium, comm: premium * rate }));
  if (R() < 0.14) { const e = addDays(eff, 30 + Math.floor(R() * 200)); if (e <= AS_OF) { const p = Math.round(premium * between(-0.12, 0.22) / 10) * 10; rows.push(Object.assign({}, base, { trans: 'END', eff: e, prem: p, comm: p * rate })); } }
  return { number, eff, premium, rate, base };
}
const policies = [];
clients.forEach(c => {
  if (c.kind === 'personal') { ['HO', 'PAUTO'].concat(R() < 0.35 ? ['PUMB'] : [], R() < 0.15 ? ['FLOOD'] : []).forEach(p => policies.push(addPolicy(c, p))); return; }
  const set = pick(COMMERCIAL_SETS); set.forEach(p => policies.push(addPolicy(c, p)));
  if (c.restaurant) { c.restaurant = 'liq'; policies.push(addPolicy(c, 'GL')); }
});
// four cancellations mid-term
[5, 41, 88, 133].forEach(k => { const p = policies[k]; const e = addDays(p.eff, 120); if (e <= AS_OF) { const back = -Math.round(p.premium * 0.6 / 10) * 10; rows.push(Object.assign({}, p.base, { trans: 'CAN', eff: e, prem: back, comm: back * p.rate })); } });
// the same client keyed twice under a second customer number, with a name variant
[[8, ' L.L.C.'], [22, ', Inc.'], [51, ' (DBA)'], [70, '']].forEach(([k, suf]) => { const c = clients[k]; const twin = { id: 'CP' + (cust++), name: c.name.replace(/ (LLC|Inc|Co|Group LLC|Partners)$/, '') + (suf || ' ' + c.name.split(' ').pop().toUpperCase()), fein: c.fein, kind: c.kind, producer: c.producer }; clients.push(twin); policies.push(addPolicy(twin, 'UMB')); });
// export glitch: seven rows repeated
const recent = rows.filter(r => r.eff > '2025-12-01'); rows.push(...[12, 57, 101, 160, 203, 244, 290].map(k => recent[k]));

const HEAD = ['Cust No', 'Insured Name', 'FEIN', 'Pol No', 'Writing Co', 'LOB', 'Eff Dt', 'Exp Dt', 'Trans', 'Written Prem', 'Agcy Comm', 'Prod Cd'];
const q = v => /[",]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
rows.sort((a, b) => a.eff < b.eff ? -1 : a.eff > b.eff ? 1 : a.number < b.number ? -1 : 1);
const termExp = r => { if (r.trans === 'END' || r.trans === 'CAN') { const t = rows.filter(x => x.number === r.number && ['NEW', 'REN'].includes(x.trans) && x.eff <= r.eff).pop(); return plusYear(t ? t.eff : r.eff, 1); } return plusYear(r.eff, 1); };
const REPORT = HEAD.join(',') + '\n' + rows.map(r => [r.c.id, r.c.name, r.c.fein, r.number, r.carrier, r.lob, d2(r.eff), d2(termExp(r)), r.trans, money(r.prem), money(Math.round(r.comm * 100) / 100), r.c.producer].map(v => q(String(v))).join(',')).join('\n') + '\n';

// The acquirer's book: its own clients, eight policies the seller still lists, and five clients both agencies serve.
const OWN = [['Meridian Freight Co', 'travelers'], ['Ashgrove Pediatrics PC', 'phly'], ['Clearwater Marine Supply', 'chubb'], ['Dunmore Steel Fabricators', 'zurich'], ['Everly Hotel Group', 'cna'], ['Fenwick Solar LLC', 'liberty'],
  ['Gatehouse Property Mgmt', 'travelers'], ['Hawthorne Charter School', 'phly'], ['Ironbridge Construction', 'hartford'], ['Juno Biologics Inc', 'chubb'], ['Kittredge Farms', 'employers'], ['Larkspur Senior Living', 'markel'],
  ['Mosswood Brewing Co', 'hartford'], ['Northgate Dental Group', 'coalition'], ['Orchard Point HOA', 'travelers'], ['Pemberton Law LLP', 'cna'], ['Riverside Auto Group', 'progressive'], ['Sable Analytics Inc', 'coalition']];
const MK = { travelers: 'Travelers', hartford: 'The Hartford', chubb: 'Chubb', zurich: 'Zurich', liberty: 'Liberty Mutual', cna: 'CNA', phly: 'Philadelphia Insurance', employers: 'EMPLOYERS', markel: 'Markel', coalition: 'Coalition', progressive: 'Progressive', safeco: 'Safeco' };
const book = OWN.map(([n, m], i) => [n, feinOf(), 'HP-' + (55000 + i * 37), MK[m], pick(['JB', 'AN', 'KO'])]);
const sameCommercial = policies.filter(p => p.base.c.kind === 'commercial' && p.eff > '2025-12-01');
[3, 9, 15, 26, 33, 47, 58, 71].forEach(k => { const p = sameCommercial[k]; const m = Object.keys(SPELL).find(x => SPELL[x].includes(p.base.carrier)); book.push([p.base.c.name, p.base.c.fein, p.number, MK[m] || p.base.carrier, 'JB']); });
[30, 44, 62, 79, 90].forEach(k => { const c = clients[k]; book.push([c.name.toUpperCase(), c.fein, 'HP-' + (61000 + k), pick(['Travelers', 'The Hartford', 'Chubb']), 'AN']); });
const BOOK = 'client_name,fein,policy_number,carrier,producer\n' + book.map(r => r.map(v => q(String(v))).join(',')).join('\n') + '\n';

const NOTES = [
  'Calloway & Pratt Insurance: acquisition closes Jan 15, 2027. Production report pulled 2026-12-01 from their AMS.',
  'The deal model assumes $5.3M of commercial written premium over the trailing twelve months.',
  'Personal lines stay with Calloway & Pratt and are not part of the deal.',
  'Dana Whitfield (producer DW) retires at close. Her accounts move to Marcus Lee, so keep them in.',
  'The MISC rows are liquor liability for their two restaurant clients.',
  'We are appointed with Hanover through the Worcester office, nothing written there yet.',
  'Their Cincinnati book is the worry: we have no Cincinnati appointment.',
  'Watch renewals inside 90 days where we aren\'t appointed with the carrier.',
  'Flag any commercial policy paying under 10% commission.',
  'Tell me when a renewal comes in with premium up 25% or more.',
  'Marcus wants duplicate clients merged before producers start calling.',
  'Ask whether the Westchester Fire policies were placed through a wholesaler.',
].join('\n') + '\n';

// What a model reading of these notes returns, stored so the page shows the full result with no key.
const READING = {
  carriers: [{ raw: 'Zurich Amer Ins Co of IL', market: 'zurich' }, { raw: 'TRAV CAS & SUR', market: 'travelers' }, { raw: 'Acuity, A Mutual Ins Co', market: 'none' }, { raw: 'Westchester Fire Ins Co', market: 'none' }],
  lines: [{ raw: 'GL - Contractors pkg', product: 'GL' }, { raw: 'XS Liab', product: 'UMB' }, { raw: 'Prof Liab', product: 'EO' }, { raw: 'MISC - see notes', product: 'LIQ', line: 5 }],
  deal: { amount: 5300000, line: 2 },
  carve_outs: [{ kind: 'group', value: 'personal', line: 3 }],
  appointed: [{ market: 'hanover', line: 6 }],
  watchdogs: [{ type: 'renewal_window', days: 90, new_markets_only: true, line: 8 }, { type: 'commission_floor', pct: 10, group: 'commercial', line: 9 }, { type: 'premium_jump', pct: 25, line: 10 }],
  questions: [{ question: 'Were the Westchester Fire Ins Co policies placed through a wholesaler, and which one? We need that before we can map them to a market.', line: 12 },
    { question: 'We have no Cincinnati appointment. Can your Cincinnati contact help us get one before the first renewals, or should we plan to remarket those accounts?', line: 7 },
    { question: 'Acuity is not a market we work with today. Do you want us to seek an appointment, or should these accounts be remarketed at renewal?' }],
  assumptions: [{ text: 'Duplicate clients are listed for merging, matched by FEIN. Nothing is merged until you approve it.', line: 11 }, { text: 'Dana Whitfield\'s accounts (producer DW) stay in the deal and move to Marcus Lee, so they are not carved out.', line: 4 }],
  summary: 'The book is short of the deal model once personal lines, older terms, duplicate rows and policies you already hold come out, and Cincinnati and Acuity renewals need a plan before close.',
};

module.exports = { REPORT, BOOK, NOTES, READING, AS_OF };

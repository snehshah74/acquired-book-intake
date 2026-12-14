'use strict';
// The acquirer's standard model: markets (carrier groups) with the legal entity names they write under, and a product tree.
// Entity-to-group links follow public carrier information but are illustrative: check them before a real migration.

const ABBR = { INS: 'INSURANCE', INSUR: 'INSURANCE', CO: 'COMPANY', COS: 'COMPANIES', AMER: 'AMERICA', CAS: 'CASUALTY', SUR: 'SURETY', MUT: 'MUTUAL',
  NATL: 'NATIONAL', NAT: 'NATIONAL', PROP: 'PROPERTY', INDEM: 'INDEMNITY', UNDERWR: 'UNDERWRITERS', UNDRWRTRS: 'UNDERWRITERS', CINN: 'CINCINNATI', PHILA: 'PHILADELPHIA',
  IL: 'ILLINOIS', MA: 'MASSACHUSETTS', MASS: 'MASSACHUSETTS', GRP: 'GROUP', ASSUR: 'ASSURANCE', LIAB: 'LIABILITY', CORP: 'CORPORATION', '&': 'AND' };
const STOP = new Set(['OF', 'THE', 'AND', 'INSURANCE', 'COMPANY', 'COMPANIES', 'INC', 'GROUP', 'CORPORATION', 'LLC', 'A', 'AN']);

function norm(s) {
  return String(s || '').toUpperCase().replace(/&/g, ' & ').replace(/[^A-Z0-9& ]+/g, ' ').split(/\s+/).filter(Boolean).map(w => ABBR[w] || w).join(' ');
}
const sig = s => new Set(norm(s).split(' ').filter(w => !STOP.has(w)));

const MARKETS = [
  { id: 'travelers', name: 'Travelers', aliases: ['Travelers', 'Travelers Casualty and Surety Company of America', 'Travelers Indemnity Company', 'Travelers Property Casualty Company of America', 'Charter Oak Fire Insurance Company', 'Phoenix Insurance Company'] },
  { id: 'hartford', name: 'The Hartford', aliases: ['The Hartford', 'Hartford Fire Insurance Company', 'Hartford Underwriters Insurance Company', 'Hartford Casualty Insurance Company', 'Sentinel Insurance Company', 'Twin City Fire Insurance Company'] },
  { id: 'chubb', name: 'Chubb', aliases: ['Chubb', 'Federal Insurance Company', 'Great Northern Insurance Company', 'Vigilant Insurance Company', 'ACE American Insurance Company'] },
  { id: 'zurich', name: 'Zurich', aliases: ['Zurich', 'Zurich American Insurance Company', 'American Guarantee and Liability Insurance Company'] },
  { id: 'liberty', name: 'Liberty Mutual', aliases: ['Liberty Mutual', 'Liberty Mutual Fire Insurance Company', 'Ohio Security Insurance Company', 'West American Insurance Company'] },
  { id: 'cna', name: 'CNA', aliases: ['CNA', 'Continental Casualty Company', 'Valley Forge Insurance Company', 'Transportation Insurance Company', 'Continental Insurance Company'],
    traps: { 'National Fire Insurance Company of Hartford': 'A CNA company, despite the name. Fuzzy matching puts it under The Hartford.' } },
  { id: 'hanover', name: 'The Hanover', aliases: ['Hanover', 'The Hanover', 'Hanover Insurance Company', 'Massachusetts Bay Insurance Company', 'Citizens Insurance Company of America'] },
  { id: 'cincinnati', name: 'Cincinnati Insurance', aliases: ['Cincinnati Insurance Company', 'Cincinnati Casualty Company'] },
  { id: 'phly', name: 'Philadelphia Insurance', aliases: ['Philadelphia Indemnity Insurance Company', 'Philadelphia Insurance Companies'] },
  { id: 'employers', name: 'EMPLOYERS', aliases: ['Employers Preferred Insurance Company', 'Employers Compensation Insurance Company'] },
  { id: 'progressive', name: 'Progressive', aliases: ['Progressive', 'Progressive Northern Insurance Company', 'Progressive Casualty Insurance Company'] },
  { id: 'safeco', name: 'Safeco', aliases: ['Safeco', 'Safeco Insurance Company of America'] },
  { id: 'berkley', name: 'Berkley', aliases: ['Berkley', 'Berkley National Insurance Company', 'Berkley Regional Insurance Company'] },
  { id: 'nationwide', name: 'Nationwide', aliases: ['Nationwide Mutual Insurance Company', 'AMCO Insurance Company', 'Nationwide'] },
  { id: 'markel', name: 'Markel', aliases: ['Markel', 'Evanston Insurance Company', 'Markel American Insurance Company'] },
  { id: 'coalition', name: 'Coalition', aliases: ['Coalition', 'Coalition Insurance Company'] },
];
const ALIAS = new Map(); MARKETS.forEach(m => { m.aliases.forEach(a => ALIAS.set(norm(a), { market: m.id })); Object.entries(m.traps || {}).forEach(([a, t]) => ALIAS.set(norm(a), { market: m.id, trap: t })); });
const MARKET = new Map(MARKETS.map(m => [m.id, m]));

// Product tree. group decides carve-outs like "personal lines stay with the seller".
const PRODUCTS = [
  { code: 'CPKG', label: 'Commercial package', group: 'commercial', aliases: ['Comm Pkg', 'Commercial Package', 'CPP', 'Package'] },
  { code: 'BOP', label: 'Businessowners', group: 'commercial', aliases: ['BOP', 'Businessowners', 'Business Owners'] },
  { code: 'GL', label: 'General liability', group: 'commercial', aliases: ['GL', 'General Liability', 'CGL', 'Gen Liab'] },
  { code: 'PROP', label: 'Commercial property', group: 'commercial', aliases: ['Prop', 'Property', 'Commercial Property', 'Comm Prop'] },
  { code: 'CAUTO', label: 'Commercial auto', group: 'commercial', aliases: ['CA', 'Comm Auto', 'Commercial Auto', 'Bus Auto', 'Business Auto'] },
  { code: 'WC', label: 'Workers compensation', group: 'commercial', aliases: ['WC', 'Workers Comp', 'Wkrs Comp', 'Workers Compensation', 'Work Comp'] },
  { code: 'UMB', label: 'Umbrella and excess', group: 'commercial', aliases: ['Umb', 'Umbrella', 'Comm Umb', 'Excess', 'XS'] },
  { code: 'CYBER', label: 'Cyber', group: 'commercial', aliases: ['Cyber', 'Cyber Liability'] },
  { code: 'DO', label: 'Directors and officers', group: 'commercial', aliases: ['D&O', 'DO', 'Directors and Officers'] },
  { code: 'EPLI', label: 'Employment practices', group: 'commercial', aliases: ['EPLI', 'EPL', 'Employment Practices'] },
  { code: 'EO', label: 'Professional liability (E&O)', group: 'commercial', aliases: ['E&O', 'EO', 'Professional Liability', 'Errors and Omissions'] },
  { code: 'IM', label: 'Inland marine', group: 'commercial', aliases: ['IM', 'Inland Marine', 'Contractors Equipment', 'Contractors Equip'] },
  { code: 'BOND', label: 'Surety bonds', group: 'commercial', aliases: ['Bond', 'Bonds', 'Surety', 'Surety Bond'] },
  { code: 'LIQ', label: 'Liquor liability', group: 'commercial', aliases: ['Liquor', 'Liquor Liability', 'Liquor Liab'] },
  { code: 'HO', label: 'Homeowners', group: 'personal', aliases: ['HO', 'HO3', 'HO-3', 'Homeowners', 'Home'] },
  { code: 'PAUTO', label: 'Personal auto', group: 'personal', aliases: ['PPA', 'Personal Auto', 'Pers Auto', 'Auto - Personal'] },
  { code: 'PUMB', label: 'Personal umbrella', group: 'personal', aliases: ['Pers Umb', 'Personal Umbrella', 'PUP'] },
  { code: 'FLOOD', label: 'Flood', group: 'personal', aliases: ['Flood', 'NFIP Flood'] },
];
const PALIAS = new Map(); PRODUCTS.forEach(p => [p.code, p.label].concat(p.aliases).forEach(a => PALIAS.set(norm(a), p.code)));
const PRODUCT = new Map(PRODUCTS.map(p => [p.code, p]));

// Standard production report fields, with header names seen in common AMS exports.
const FIELDS = [
  { id: 'client_id', label: 'Client id', required: true, type: 'text', names: ['cust no', 'customer no', 'customer number', 'client id', 'client code', 'acct no', 'account number', 'lookup code'] },
  { id: 'client_name', label: 'Client name', required: true, type: 'text', names: ['insured name', 'insured', 'client name', 'customer name', 'named insured', 'account name'] },
  { id: 'fein', label: 'FEIN', required: false, type: 'fein', names: ['fein', 'fein no', 'tax id', 'ein'] },
  { id: 'policy_number', label: 'Policy number', required: true, type: 'text', names: ['pol no', 'policy no', 'policy number', 'policy #', 'policy'] },
  { id: 'carrier', label: 'Writing company', required: true, type: 'text', names: ['writing co', 'writing company', 'carrier', 'company', 'insurer', 'issuing company'] },
  { id: 'line', label: 'Line of business', required: true, type: 'text', names: ['lob', 'line', 'line of business', 'coverage', 'policy type'] },
  { id: 'effective', label: 'Effective date', required: true, type: 'date', names: ['eff dt', 'eff date', 'effective date', 'effective', 'trans eff date'] },
  { id: 'expiration', label: 'Expiration date', required: true, type: 'date', names: ['exp dt', 'exp date', 'expiration date', 'expiration'] },
  { id: 'transaction', label: 'Transaction type', required: false, type: 'text', names: ['trans', 'trans type', 'transaction', 'transaction type', 'activity'] },
  { id: 'premium', label: 'Written premium', required: true, type: 'money', names: ['written prem', 'written premium', 'premium', 'prem', 'billed premium'] },
  { id: 'commission', label: 'Agency commission', required: false, type: 'money', names: ['agcy comm', 'agency commission', 'commission', 'comm amt', 'agency comm'] },
  { id: 'producer', label: 'Producer code', required: false, type: 'text', names: ['prod cd', 'producer', 'producer code', 'prod code', 'exec code'] },
];
const FIELD = new Map(FIELDS.map(f => [f.id, f]));

module.exports = { norm, sig, MARKETS, MARKET, ALIAS, PRODUCTS, PRODUCT, PALIAS, FIELDS, FIELD, STOP };

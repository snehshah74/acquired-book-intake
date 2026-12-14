'use strict';
// The agent does the reading in an acquired-book intake: which market an odd carrier spelling belongs to (from the
// candidates code offers), what an odd line value is, and what the deal notes say about the deal figure, carve-outs,
// appointments and the first watchdogs. It runs check_plan (code computes every total), fixes what was rejected, then
// submits. The server rebuilds the result from the submission through validate(), so a market, product, amount or
// note line the inputs do not support never reaches the premium bridge, the gate call or the watchdogs.
const { makeClient } = require('./llm'); const D = require('./domain'); const C = require('./catalog');

const CARRIER = { type: 'object', properties: { raw: { type: 'string', description: 'The writing company exactly as get_unmapped shows it' }, market: { type: 'string', description: 'A market id from its candidates, or "none" if none fits' } }, required: ['raw', 'market'] };
const LINE = { type: 'object', properties: { raw: { type: 'string' }, product: { type: 'string', description: 'A product code from the tree' }, line: { type: 'integer', description: 'The note line that explains this value, if a note does' } }, required: ['raw', 'product'] };
const PLAN = {
  columns: { type: 'array', items: { type: 'object', properties: { header: { type: 'string' }, field: { type: 'string', enum: C.FIELDS.map(f => f.id) } }, required: ['header', 'field'] }, description: 'Only for report headers get_report lists as unmapped' },
  carriers: { type: 'array', items: CARRIER }, lines: { type: 'array', items: LINE },
  deal: { type: 'object', properties: { amount: { type: 'number', description: 'Written premium the deal assumes, in dollars' }, line: { type: 'integer' } } },
  carve_outs: { type: 'array', items: { type: 'object', properties: { kind: { type: 'string', enum: ['group', 'product', 'producer'] }, value: { type: 'string', description: 'personal or commercial; a product code; or a producer code' }, line: { type: 'integer' } }, required: ['kind', 'value', 'line'] } },
  appointed: { type: 'array', items: { type: 'object', properties: { market: { type: 'string' }, line: { type: 'integer' } }, required: ['market', 'line'] }, description: 'Markets the notes say you hold an appointment with' },
  watchdogs: { type: 'array', items: { type: 'object', properties: { type: { type: 'string', enum: Object.keys(D.WATCH) }, days: { type: 'number' }, pct: { type: 'number' }, group: { type: 'string', enum: ['commercial', 'personal', 'all'] }, new_markets_only: { type: 'boolean' }, line: { type: 'integer' } }, required: ['type', 'line'] } },
};

const TOOLS = [
  { name: 'get_report', description: 'The acquired agency\'s production report: headers and the standard field each maps to, unmapped headers with example values, row count, date range and the as-of date.', input_schema: { type: 'object', properties: {} } },
  { name: 'get_notes', description: 'The deal and kickoff notes, one numbered line each. Every note item you submit must cite one of these line numbers.', input_schema: { type: 'object', properties: {} } },
  { name: 'get_unmapped', description: 'Writing companies and line values the standard model does not know exactly, with code-scored candidates, the word each shares, rows and premium, and what the string rule would do.', input_schema: { type: 'object', properties: {} } },
  { name: 'get_markets', description: 'The market list and product tree you may map to.', input_schema: { type: 'object', properties: {} } },
  { name: 'check_plan', description: 'Runs the whole intake with your draft. Returns the load call and blockers, the premium bridge, the deal variance, what each watchdog would flag today, what was rejected and why, and note lines nothing uses yet.', input_schema: { type: 'object', properties: PLAN } },
  { name: 'submit_plan', description: 'Submit once, at the end. Same fields as check_plan plus "questions" for the seller, "assumptions" you made (cite a line when one applies), and a one-sentence "summary".', input_schema: { type: 'object', properties: Object.assign({}, PLAN, {
    questions: { type: 'array', items: { type: 'object', properties: { question: { type: 'string' }, line: { type: 'integer' } }, required: ['question'] } },
    assumptions: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, line: { type: 'integer' } }, required: ['text'] } },
    summary: { type: 'string' } }) } },
];

const SYSTEM = `You help a forward-deployed engineer bring an acquired insurance agency's book onto the acquirer's data model before it loads into their AMS. You get the seller's production report, the acquirer's own book, and the deal notes.

Your job:
- carriers: for each writing company in get_unmapped, pick the market it belongs to from its candidates, or "none" when no candidate is clearly the same carrier group. A name sharing only generic words (Mutual, Fire, Casualty) is not a match.
- lines: for each line value in get_unmapped, pick the product. If a note line explains the value, cite it.
- deal: the written premium the deal assumes, with its note line.
- carve_outs: anything the notes say is not part of the deal (a group like personal lines, a product, or a producer's book). Only what a note clearly excludes.
- appointed: markets the notes say the acquirer is appointed with even if its book has none. Never from a line that says there is no appointment.
- watchdogs: alerts the notes ask for, using the numbers written in the note.
- questions: for the seller, one plain sentence each, for anything unclear, missing or that a check could not settle.
- assumptions: readings you chose where a note could be taken two ways.

Rules:
- Never add a carrier, product, amount, market or note line the tools did not show you.
- Code computes every premium figure, the 12-month window, duplicates and the load call. Never state or change those numbers yourself.
- When unsure, take the cautious reading and ask.
- Call check_plan before you submit, fix anything rejected, and look at the unused note lines. Finish by calling submit_plan once.
- Plain language, no exclamation marks.`;

function runTool(name, input, ctx) {
  input = input || {};
  if (name === 'get_report') {
    const auto = ctx.auto, used = new Set(Object.values(auto).map(c => c.index));
    const dates = ctx.rows.map(r => auto.effective ? D.parseDate(r[auto.effective.index]) : null).filter(Boolean).sort();
    return { rows: ctx.rows.length, as_of: ctx.asOf.date, as_of_line: ctx.asOf.line, effective_from: dates[0] || null, effective_to: dates[dates.length - 1] || null,
      mapped: Object.fromEntries(Object.entries(auto).map(([f, c]) => [f, ctx.headers[c.index]])), missing_fields: C.FIELDS.filter(f => !auto[f.id]).map(f => f.id + (f.required ? ' (required)' : '')),
      unmapped_headers: ctx.headers.map((h, i) => ({ header: h, examples: ctx.rows.slice(0, 4).map(r => r[i]) })).filter((h, i) => !used.has(i)), book_clients: ctx.book.length };
  }
  if (name === 'get_notes') return { lines: ctx.lines };
  if (name === 'get_markets') return { markets: C.MARKETS.map(m => ({ id: m.id, name: m.name })), products: C.PRODUCTS.map(p => ({ code: p.code, label: p.label, group: p.group })) };
  if (name === 'get_unmapped') {
    const r = D.build(ctx, {}, 'check'); const show = (list, kind) => list.filter(x => !/standard model/.test(x.from)).map(x => ({ raw: x.raw, rows: x.rows, premium_in_scope: x.premium, rule_result: x.from.startsWith('rule') ? (kind === 'carrier' ? x.market : x.product) : 'not mapped',
      candidates: D.candidates(x.raw, kind).map(c => ({ id: c.id, name: c.name, score: c.score, shared_word: c.shared || null })) }));
    return { carriers: show(r.carriers, 'carrier'), lines: show(r.lines, 'line') };
  }
  if (name === 'check_plan') {
    const o = D.build(ctx, input, 'check');
    return { call: o.gate.call, blockers: o.gate.blockers.map(b => b.text), bridge: o.bridge.map(b => b.label + ': ' + D.money(b.amount)), deal: o.deal ? { amount: o.deal.amount, variance_pct: o.deal.variance_pct } : null,
      unmapped_carriers: o.carriers.filter(c => !c.market).map(c => c.raw), unmapped_lines: o.lines.filter(l => !l.product).map(l => l.raw),
      watchdogs: o.watchdogs.map(w => w.label + ': flags ' + w.fires), carve_outs: o.carve_outs.length, appointed: o.appointed.map(a => a.market), rejected: o.rejected, unused_note_lines: o.unused_lines.map(l => l.line) };
  }
  return { error: 'Unknown tool.' };
}
const describe = (n, i, o) => o && o.error ? n + ': ' + o.error
  : n === 'get_report' ? 'Read the report: ' + o.rows + ' rows, ' + o.unmapped_headers.length + ' unmapped headers'
  : n === 'get_notes' ? 'Read ' + o.lines.length + ' note lines'
  : n === 'get_markets' ? 'Read the market list and product tree'
  : n === 'get_unmapped' ? 'Looked at ' + o.carriers.length + ' carrier spellings and ' + o.lines.length + ' line values the standard model does not know'
  : n === 'check_plan' ? 'Checked a plan: ' + o.call + ', ' + o.blockers.length + ' blockers, ' + o.watchdogs.length + ' watchdogs, ' + o.rejected.length + ' rejected, ' + o.unused_note_lines.length + ' lines unused' : n;

async function runAgent(o) {
  const ctx = o.ctx, client = o.client || makeClient(o.llm, { fetchImpl: o.fetchImpl, sleep: o.sleep }), maxTurns = o.maxTurns || 12;
  client.start(SYSTEM, TOOLS, 'New acquisition: ' + ctx.rows.length + ' report rows, ' + ctx.book.length + ' rows in the acquirer\'s book, ' + ctx.lines.length + ' note lines.\n\nRead the report, the notes and the unmapped values, check your plan, then submit it.');
  const trace = [], usage = { input: 0, output: 0 }; let sub = null;
  for (let t = 0; t < maxTurns && !sub; t++) {
    if (t === maxTurns - 2) client.nudge('You are almost out of turns. Call submit_plan now with your best plan.');
    const x = await client.step(); usage.input += x.usage.input; usage.output += x.usage.output;
    if (!x.calls.length) { client.nudge('Call a tool. When you are done, call submit_plan.'); continue; }
    const results = [];
    for (const c of x.calls) {
      if (c.name === 'submit_plan') { sub = c.input || {}; trace.push({ tool: 'submit_plan', note: 'Plan submitted' }); results.push({ id: c.id, content: 'Received.' }); continue; }
      const out = runTool(c.name, c.input || {}, ctx); trace.push({ tool: c.name, note: describe(c.name, c.input || {}, out) }); results.push({ id: c.id, content: JSON.stringify(out).slice(0, 14000) });
    }
    client.addResults(results);
  }
  if (!sub) { const b = D.base(ctx); b.note = 'The agent did not finish, so this is the result without it.'; return { result: b, trace, usage }; }
  return { result: D.build(ctx, sub, 'agent'), trace, usage, model: client.label };
}

module.exports = { TOOLS, SYSTEM, runTool, runAgent };

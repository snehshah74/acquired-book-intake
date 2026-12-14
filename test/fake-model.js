'use strict';
// Scripted stand-in for an OpenAI-compatible chat API, for tests. Not a real model.
// It reads the report, notes and unmapped values, then checks and submits the stored reading plus five things it should
// not have: Acuity mapped to Liberty Mutual on the shared word "Mutual", a carrier the report does not contain,
// an appointment from a note that says there is none, a 60-day watchdog the note never asked for, and a carve-out of
// a producer the notes say to keep. The server must drop all five.
const S = require('../lib/sample');
const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
const plan = Object.assign({}, S.READING, {
  carriers: S.READING.carriers.filter(c => !/Acuity/.test(c.raw)).concat([{ raw: 'Acuity, A Mutual Ins Co', market: 'liberty' }, { raw: 'Made Up Indemnity Co', market: 'chubb' }]),
  appointed: S.READING.appointed.concat([{ market: 'cincinnati', line: 7 }]),
  watchdogs: S.READING.watchdogs.concat([{ type: 'renewal_window', days: 60, line: 8 }]),
  carve_outs: S.READING.carve_outs.concat([{ kind: 'producer', value: 'DW', line: 4 }]),
});
const steps = [[call('a1', 'get_report', {}), call('a2', 'get_notes', {})], [call('a3', 'get_unmapped', {})], [call('a4', 'check_plan', plan)], [call('a5', 'submit_plan', plan)]];
function fetchImpl() {
  return async (url, o) => {
    const m = JSON.parse(o.body), nt = m.messages.filter(x => x.role === 'assistant').length;
    return { ok: true, json: async () => ({ choices: [{ message: { role: 'assistant', content: null, tool_calls: steps[Math.min(nt, steps.length - 1)] } }], usage: { prompt_tokens: 50, completion_tokens: 20 } }) };
  };
}
module.exports = { fetchImpl, plan };

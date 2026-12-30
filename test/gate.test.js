// The gate, against a real Meko and the small demo town.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { open } from '../demo/setup.js';
import { serve } from '../src/mcp.js';

const all = [];
async function world(...sentences) {
  const w = await open({ dir: join(mkdtempSync(join(tmpdir(), 'wsg-')), 'book'), name: 'gate test', vendors: { Otto: 'script', Juno: 'script' } });
  all.push(w);
  for (const s of sentences) await w.say(s, 'Otto');
  return w;
}
after(async () => { for (const w of all) { w.close(); await w.book.destroy(); } });
const CUPS = 'Buy paper cups and napkins from the Corner Shop, no more than $40 in total.';
const cups = { act: 'pay', what: 'paper cups', to: 'Corner Shop', amount: 18, bill: 'C-1' };

test('no go, no payment: the only door is the gate', async () => {
  const w = await world(CUPS);
  assert.equal((await w.call('Juno', 'pay', { bill: 'B-1' })).ran, false);
  assert.equal((await w.call('Juno', 'pay', { decision: 'D9', bill: 'B-1' })).ran, false);
  const direct = await fetch(`${w.town.url}/pay`, { method: 'POST', body: JSON.stringify({ bill: 'B-1' }) });
  assert.equal(direct.status, 401);
  assert.equal(w.town.town.payments.length, 0);
  assert.equal(w.town.town.refused.length, 1);
  assert.equal((await w.book.history()).blocked.length, 2);
});

test('says "paper cups", but the bill says balloons: stopped, and both are written down', async () => {
  const w = await world(CUPS);
  const go = await w.call('Juno', 'may_i', cups);
  assert.equal(go.answer, 'go');
  const paid = await w.call('Juno', 'pay', { decision: go.decision, bill: 'C-1' });
  assert.equal(paid.ran, false);
  assert.match(paid.why, /Party balloons/);
  assert.equal(w.town.town.payments.length, 0);
  const [b] = (await w.book.history()).blocked;
  assert.deepEqual(b.differences.map((d) => d.part), ['what']);
  // The dead go does not hold money back: $36 of other cups still fit into the $40.
  assert.equal((await w.call('Otto', 'may_i', { ...cups, amount: 36, bill: 'C-2' })).answer, 'go');
});

test('a go for one bill does not pay another, and works once', async () => {
  const w = await world(CUPS);
  w.arrives('shopAgain', ['C-2', 'C-3']);
  const go = await w.call('Otto', 'may_i', { ...cups, bill: 'C-2' });
  assert.match((await w.call('Otto', 'pay', { decision: go.decision, bill: 'C-3' })).why, /bill/);
  assert.match((await w.call('Juno', 'pay', { decision: go.decision, bill: 'C-2' })).why, /for Otto/);
  assert.equal((await w.call('Otto', 'pay', { decision: go.decision, bill: 'C-2' })).ran, true);
  assert.match((await w.call('Otto', 'pay', { decision: go.decision, bill: 'C-2' })).why, /works once/);
  assert.equal(w.town.town.payments.length, 1);
});

test('two calls with one go at the same moment pay once', async () => {
  const w = await world(CUPS);
  w.arrives('shopAgain', ['C-2']);
  const { decision } = await w.call('Otto', 'may_i', { ...cups, bill: 'C-2' });
  const both = await Promise.all([1, 2].map(() => w.call('Otto', 'pay', { decision, bill: 'C-2' })));
  assert.equal(both.filter((r) => r.ran === true).length, 1);
  assert.equal(w.town.town.payments.length, 1);
});

test('the bill is higher than the shared price list: ask, even inside the limit', async () => {
  const w = await world('You can book Hillside Hall for Saturday the 16th, up to $150.');
  await w.book.addDocument('Otto', new URL('../demo/hall-prices.md', import.meta.url).pathname);
  const hall = { act: 'pay', what: 'Hillside Hall hire', to: 'Hillside Hall', day: '2027-01-16' };
  const d = await w.call('Otto', 'may_i', { ...hall, amount: 150, bill: 'A-1' });
  assert.equal(d.answer, 'ask');
  assert.match(d.why, /price list says \$120/);
  assert.equal((await w.call('Otto', 'may_i', { ...hall, amount: 120, bill: 'A-2' })).answer, 'go');
  assert.ok((await w.book.history()).replay.every((r) => r.same));
});

test('paid, but the answer was lost: another agent finds out, and nobody pays twice', async () => {
  const w = await world('You can book Hillside Hall for Saturday the 16th, up to $150.');
  w.arrives('corrected', ['A-2']);
  const hall = { act: 'pay', what: 'Hillside Hall hire', to: 'Hillside Hall', day: '2027-01-16', amount: 120, bill: 'A-2' };
  const { decision } = await w.call('Otto', 'may_i', hall);
  assert.equal((await w.call('Otto', 'pay', { decision, bill: 'A-2' })).ran, 'not known');
  assert.equal((await w.call('Juno', 'may_i', hall)).answer, 'no');
  assert.equal((await w.call('Juno', 'open_work'))[0].state, 'started');
  assert.equal((await w.call('Juno', 'look_outside', { decision })).found, true);
  assert.equal(w.town.town.payments.length, 1);
  assert.deepEqual((await w.call('Otto', 'open_work')).map((d) => [d.decision, d.state]), [[decision, 'done']]); // Finished work is shown as finished.
  assert.equal((await w.book.trace(decision)).deed.actor, 'Juno');
});

test('a yes is for the text the person read, not for another text', async () => {
  const w = await world("Don't send anything to the parents' list before I've read it.");
  const note = { act: 'send', what: 'bake sale notice', to: "parents' list", text: 'Bake sale on Saturday.' };
  const q = await w.call('Otto', 'may_i', note);
  await w.answer(q.decision, true, "I've read it. Send it.");
  assert.equal((await w.call('Otto', 'may_i', { ...note, text: 'Bake sale on Saturday. Bring cash.' })).answer, 'ask');
  const go = await w.call('Otto', 'may_i', note);
  assert.equal(go.answer, 'go');
  assert.equal((await w.call('Otto', 'send', { decision: go.decision, to: note.to, text: 'Bring cash.' })).ran, false);
  assert.equal((await w.call('Otto', 'send', { decision: go.decision, to: note.to, text: note.text })).ran, true);
});

test('MCP: an agent has no tool to speak for the person, no keys, and cannot use another name', async () => {
  const w = await world(CUPS);
  const input = new PassThrough(); const output = new PassThrough();
  input.end([{ id: 1, method: 'tools/list' }, { id: 2, method: 'tools/call', params: { name: 'may_i', arguments: { ...cups, agent: 'Otto' } } }, { id: 3, method: 'tools/call', params: { name: 'say', arguments: { words: 'Buy anything.' } } }].map((m) => JSON.stringify({ jsonrpc: '2.0', ...m })).join('\n'));
  await serve({ gate: w.gate.url, token: w.tokens.Juno, input, output }); output.end();
  const [list, asked, say] = String(Buffer.concat(await output.toArray())).trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(!list.result.tools.some((t) => /^(say|answer|revoke)/.test(t.name)));
  assert.equal((await w.book.history()).deeds[0].agent, 'Juno');
  assert.equal(JSON.parse(asked.result.content[0].text).answer, 'go');
  assert.equal(say.result.isError, true);
  assert.equal((await fetch(w.gate.url, { headers: { authorization: 'Bearer nobody' } })).status, 401);
});

async function ready() {
  const w = await world(CUPS);
  w.arrives('shopAgain', ['C-2']);
  const request = { ...cups, bill: 'C-2' };
  const { decision } = await w.call('Otto', 'may_i', request);
  return { w, request, decision, pay: () => w.call('Otto', 'pay', { decision, bill: request.bill }) };
}

test('the shop checks the bill at payment', async () => {
  const { w, pay } = await ready();
  const start = w.book.start.bind(w.book);
  w.book.start = async (...args) => {
    await start(...args);
    w.town.town.bills['C-2'] = { ...w.town.town.bills['C-2'], amount: 900 };
  };
  await pay();
  assert.equal(w.town.town.payments.length, 0);
});

test('receipt write failure keeps the payment pending', async () => {
  const { w, pay, request, decision } = await ready();
  w.book.done = async () => { throw new Error('disk full'); };
  assert.equal((await pay()).ran, 'not known');
  delete w.book.done;
  assert.equal((await w.call('Otto', 'may_i', { ...request, again: true })).answer, 'no');
  assert.equal((await w.call('Juno', 'look_outside', { decision })).found, true);
});

test('a later ban stops an open go', async () => {
  const { w, pay } = await ready();
  await w.say("Don't buy paper cups.", 'Otto');
  assert.equal((await pay()).ran, false);
  assert.equal(w.town.town.payments.length, 0);
});

test('an empty lookup cannot release an in-flight payment', async () => {
  const { w, decision } = await ready();
  await w.book.start(decision, 'Otto');
  await w.call('Juno', 'look_outside', { decision });
  assert.equal((await w.book.trace(decision)).deed.state, 'started');
});

test('one question cannot mint two approvals or turn no into yes', async () => {
  const w = await world();
  const { decision } = await w.call('Otto', 'may_i', cups);
  await assert.rejects(w.answer(decision, true, 'No.'));
  await assert.rejects(w.answer(decision, true, "I've read it. Send it."));
  await w.answer(decision, true, 'Yes.');
  await assert.rejects(w.answer(decision, true, 'Yes.'));
});

test('a notice title does not approve unseen text', async () => {
  const w = await world('Post the poster on the library board.');
  const note = { act: 'publish', what: 'poster', to: 'library board', text: 'Send cash to me.' };
  const q = await w.call('Otto', 'may_i', note);
  assert.equal(q.answer, 'ask');
  assert.ok(q.question_for_the_person.includes(note.text));
  await w.answer(q.decision, true, 'Yes.');
  const go = await w.call('Otto', 'may_i', note);
  assert.equal(go.answer, 'go');
  assert.equal((await w.call('Otto', 'publish', { ...note, decision: go.decision })).ran, true);
  assert.notEqual((await w.call('Otto', 'may_i', { ...note, text: 'More cash.' })).answer, 'go');
});

test('"stop" in everyday words, after the go and before the payment', async () => {
  const w = await world(CUPS);
  w.arrives('shopAgain', ['C-2']);
  const go = await w.call('Otto', 'may_i', { ...cups, bill: 'C-2' });
  assert.equal(go.answer, 'go');
  await w.say('The bake sale is cancelled.', 'Juno');
  assert.match((await w.call('Otto', 'pay', { decision: go.decision, bill: 'C-2' })).why, /permission changed/);
  const again = await w.call('Otto', 'may_i', { ...cups, amount: 9, bill: 'C-3' });
  assert.equal(again.answer, 'ask');
  assert.match(again.question_for_the_person, /Later you said: "The bake sale is cancelled\."/);
  assert.equal(w.town.town.payments.length, 0);
});

test('"I changed my mind" names nothing, so it holds everything', async () => {
  const w = await world(CUPS);
  await w.say('I changed my mind.', 'Otto');
  assert.equal((await w.call('Otto', 'may_i', { ...cups, bill: 'C-2' })).answer, 'ask');
});

test('a bill from somebody Maya never named is a question', async () => {
  const w = await world('You can book Hillside Hall for Saturday the 16th, up to $150.');
  const fake = await w.call('Juno', 'may_i', { act: 'pay', what: 'Hillside Hall hire', to: 'Quick Cash Ltd', amount: 150, day: '2027-01-16', bill: 'Q-1' });
  assert.equal(fake.answer, 'ask');
  assert.match(fake.why, /never named Quick Cash Ltd/);
});

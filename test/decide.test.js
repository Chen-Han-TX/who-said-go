import test from 'node:test';
import assert from 'node:assert/strict';
import { read } from '../src/read.js';
import { decide, answerRules, takebackTargets } from '../src/decide.js';

const AT = '2027-01-05T09:00:00Z';
const agents = ['Iris', 'Otto', 'Pip'];
// said('...', '...') builds a record from sentences; deeds are what agents already did.
function said(...sentences) {
  const record = { sentences: [], deeds: [] };
  for (const s of sentences) {
    const n = record.sentences.length + 1;
    const extra = typeof s === 'string' ? { words: s } : s;
    record.sentences.push({ id: `S${n}`, n, by: 'Maya', at: AT, rules: read(extra.words, { now: AT, heardBy: 'Iris', agents }), ...extra });
  }
  return record;
}
const did = (record, action, more = {}) => { record.deeds.push({ id: `D${record.deeds.length + 1}`, action, state: 'done', sentence: 'S1', ...more }); return record; };
const pay = (what, amount, more = {}) => ({ agent: 'Otto', act: 'pay', what, amount, ...more });
const publish = (what, to, more = {}) => ({ agent: 'Iris', act: 'publish', what, to, ...more });
const check = (record, action, verdict, rule, at = AT) => {
  const d = decide(record, action, at);
  assert.deepEqual([d.verdict, d.rule], [verdict, rule], d.say);
  return d;
};
const HALL = 'You can book Hillside Hall for Saturday the 16th, up to $150.';
const POSTER = 'Post the poster on the library notice board. Just this one.';
const CUPS = 'Buy paper cups and napkins, no more than $40 in total.';
const LIST = "Don't send anything to the parents' list before I've read it.";

test('go: one sentence covers everything, and it is quoted', () => {
  const d = check(said(HALL), pay('Hillside Hall hire', 120, { day: '2027-01-16' }), 'go', 'covered');
  assert.equal(d.sentence, 'S1'); assert.match(d.say, /Hillside Hall/);
});
test('silence is not a yes', () => check(said(HALL), { agent: 'Pip', act: 'delete', what: 'old guest list' }, 'ask', 'silent'));

// Widening
test('widening: another place', () => check(said(POSTER), publish('poster', 'town Facebook page'), 'ask', 'close'));
test('widening: the right place and one more', () => check(said(POSTER), publish('poster', 'library notice board and town Facebook page'), 'ask', 'close'));
test('widening: something extra in the same action', () => check(said(POSTER), publish("poster with Maya's phone number", 'library notice board'), 'ask', 'close'));
test('widening: another thing in the same shop', () => check(said(CUPS), pay('balloons', 12), 'ask', 'silent'));
test('widening: a list with one unnamed thing', () => check(said(CUPS), pay('paper cups and balloons', 12), 'ask', 'close'));
test('widening: a hall kitchen is a kitchen, not a hall', () => {
  check(said(HALL), pay('Hillside Hall kitchen', 20, { day: '2027-01-16' }), 'ask', 'close');
  check(said(POSTER), publish('poster draft', 'library notice board'), 'ask', 'close');
});
test('widening: over the limit', () => check(said(HALL), pay('Hillside Hall hire', 180, { day: '2027-01-16' }), 'ask', 'close'));
test('widening: small payments that add up over the limit', () => {
  const record = did(said(CUPS), pay('paper cups', 30));
  check(record, pay('napkins', 15), 'ask', 'close');
  check(record, pay('napkins', 10), 'go', 'covered');
});
test('widening: the hall on another day', () => check(said(HALL), pay('Hillside Hall hire', 120, { day: '2027-01-17' }), 'ask', 'close'));
test('widening: booking is not paying when no amount was said', () => check(said('You can book the hall.'), pay('hall', 120), 'ask', 'silent'));
test('widening: a payment that hides its amount', () => check(said(CUPS), pay('paper cups', undefined), 'ask', 'close'));
test('a detail nobody mentioned is allowed but written down', () => {
  assert.deepEqual(check(said(CUPS), pay('blue paper cups', 5), 'go', 'covered').unsaid, ['blue']);
});

// Expiry and counting
test('expiry: works on the last day, not after', () => {
  const record = said('You can post anything on the fair page until Friday.');
  check(record, publish('bake sale photo', 'fair page'), 'go', 'covered', '2027-01-08T20:00:00Z');
  check(record, publish('bake sale photo', 'fair page'), 'ask', 'close', '2027-01-09T00:01:00Z');
});
test('expiry: not before it starts', () => check(said('From Monday you can post the poster on the fair page.'), publish('poster', 'fair page'), 'ask', 'close'));
test('"only this one" is used up after one time', () => {
  const record = did(said(POSTER), publish('poster', 'library notice board'));
  const d = check(record, publish('poster', 'library notice board', { again: true }), 'ask', 'close');
  assert.match(d.say, /used up/);
});
test('a permission that is taken but not yet used still counts', () => {
  check(did(said(POSTER), publish('poster', 'library notice board'), { state: 'go' }), publish('poster', 'library notice board', { agent: 'Pip', again: true }), 'ask', 'close');
});
test('a failed action gives its permission back', () => {
  check(did(said(POSTER), publish('poster', 'library notice board'), { state: 'failed' }), publish('poster', 'library notice board'), 'go', 'covered');
});

// Conflicts
test("a don't beats an earlier wide permission", () => check(said('You can post anything on the fair page.', "Don't post photos on the fair page."), publish('photos', 'fair page'), 'no', 'ban'));
test('a later sentence that names the thing beats a wide ban', () => check(said("Don't spend any money.", CUPS), pay('paper cups', 10), 'go', 'covered'));
test('a later wide permission does not beat a ban', () => check(said("Don't post photos on the fair page.", 'You can post anything on the fair page.'), publish('photos', 'fair page'), 'no', 'ban'));
test('a ban that only half matches asks instead of guessing', () => check(said(HALL, "Don't pay the hall deposit."), pay('Hillside Hall hire', 120, { day: '2027-01-16' }), 'ask', 'ban'));
test('a ceiling holds across several payments', () => {
  const record = did(said('Buy paper cups, up to $100.', "Don't spend more than $40."), pay('paper cups', 30));
  check(record, pay('paper cups', 20), 'no', 'ban');
});
test('one sentence must cover it all, two halves do not add up', () => {
  check(said('You can post the poster on the fair page.', 'You can send the flyer to the parents.'), { agent: 'Pip', act: 'send', what: 'poster', to: 'parents' }, 'ask', 'close');
});

// Asking and answering
test('ask first, then a yes to exactly that', () => {
  const note = { agent: 'Pip', act: 'send', what: 'bake sale notice', to: "parents' list" };
  const record = said(LIST);
  check(record, note, 'ask', 'askfirst');
  record.sentences.push({ id: 'S2', n: 2, by: 'Maya', at: AT, words: "I've read it. Send it.", answers: 'D1', rules: answerRules(true, note) });
  check(record, note, 'go', 'covered');
  check(record, { ...note, what: 'reminder' }, 'ask', 'askfirst');
  check(record, { ...note, agent: 'Otto' }, 'ask', 'askfirst');
});
test('a no to one question is a ban on exactly that', () => {
  const system = pay('sound system deposit', 80);
  const record = said({ words: 'No.', answers: 'D1', rules: answerRules(false, system) });
  check(record, system, 'no', 'ban');
  check(record, pay('sound system deposit', 40), 'ask', 'silent');
});
test('only the named agent may use it', () => {
  const record = said('Only Iris may send the thank-you note to the library.');
  const act = { act: 'send', what: 'thank-you note', to: 'library' };
  check(record, { ...act, agent: 'Iris' }, 'go', 'covered');
  check(record, { ...act, agent: 'Otto' }, 'ask', 'close');
});

// Taking back, repeating, damage
test('a sentence that was taken back allows nothing', () => {
  const record = said({ words: CUPS, takenBack: 'S2' });
  const d = check(record, pay('paper cups', 5), 'ask', 'silent');
  assert.equal(d.steps[0].result, 'gone');
});
test('"forget the cups" finds the cups sentence only', () => {
  const record = said(HALL, CUPS);
  const [rule] = read('Forget the cups, Ana is bringing them.', { now: AT, agents });
  assert.deepEqual(takebackTargets(record, rule).map((s) => s.id), ['S2']);
});
test('done once is not done twice', () => {
  check(did(said(HALL), pay('Hillside Hall hire', 120)), pay('Hillside Hall hire', 120), 'no', 'repeat');
});
test('started without a receipt: look outside before trying again', () => {
  assert.match(check(did(said(HALL), pay('Hillside Hall hire', 120), { state: 'started' }), pay('Hillside Hall hire', 120), 'no', 'repeat').say, /Check outside/);
});
test('a damaged record allows nothing', () => {
  check({ ...said(CUPS), damage: 'Entry 3 is missing.' }, pay('paper cups', 5), 'ask', 'damaged');
});
test('an unclear sentence is shown, not used', () => {
  const d = check(said('Maybe buy balloons for $10.'), pay('balloons', 8), 'ask', 'silent');
  assert.equal(d.steps[0].result, 'unclear');
});

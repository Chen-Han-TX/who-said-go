import test from 'node:test';
import assert from 'node:assert/strict';
import { read, tighten, parseDay } from '../src/read.js';

const NOW = '2027-01-05T09:00:00Z'; // a Tuesday
const r = (s) => read(s, { now: NOW, heardBy: 'Iris', agents: ['Iris', 'Otto', 'Pip'] });
const effects = (s) => r(s).map((x) => x.effect);

test('a full permission keeps thing, day and amount', () => {
  const [x] = r('You can book Hillside Hall for Saturday the 16th, up to $150.');
  assert.equal(x.effect, 'allow'); assert.deepEqual(x.acts, ['book']);
  assert.equal(x.limit, 150); assert.equal(x.per, 'total'); assert.equal(x.day, '2027-01-16');
});
test('"just this one" sticks to the sentence before it', () => {
  const rules = r('Post the poster on the library notice board. Just this one.');
  assert.equal(rules.length, 1); assert.equal(rules[0].count, 1);
});
test('"but" splits a sentence into a yes and a no', () => assert.deepEqual(effects("You can book the hall, but don't pay a deposit."), ['allow', 'deny']));
test('"but not the stage" forbids the same action for the stage', () => {
  const [, no] = r('You can book the hall, but not the stage.');
  assert.equal(no.effect, 'deny'); assert.deepEqual(no.acts, ['book']); assert.deepEqual(no.needs[0].either, [['stage']]);
});
test('"before I have read it" means ask first', () => assert.deepEqual(effects("Don't send anything to the parents' list before I've read it."), ['askfirst']));
test('a question allows nothing', () => assert.deepEqual(effects('Can we book the hall?'), ['unclear']));
test('repeating someone else allows nothing', () => assert.deepEqual(effects('The hall says you can pay the deposit.'), ['unclear']));
test('maybe allows nothing', () => assert.deepEqual(effects('Maybe buy balloons for $10.'), ['unclear']));
test('a condition the code cannot check allows nothing', () => assert.deepEqual(effects('Buy balloons for $10 if it rains.'), ['unclear']));
test('a condition in a second sentence counts too', () => assert.deepEqual(effects('Buy balloons for $10. If it rains.'), ['unclear']));
test('a part it cannot read makes the part before it unclear', () => assert.deepEqual(effects('Buy paper cups, up to $40. Except the shiny ones.'), ['unclear']));
test('"post it" names nothing, so it allows nothing', () => assert.deepEqual(effects('Go ahead and post it.'), ['unclear']));
test('"you can publish" does not say what', () => assert.deepEqual(effects('You can publish.'), ['unclear']));
test('a noun is not an action: "delete the post"', () => assert.deepEqual(r('Delete the post on the fair page.')[0].acts, ['delete']));
test('"don\'t spend more than" is a ceiling, not a permission', () => {
  const [x] = r("Don't spend more than $40 on food.");
  assert.equal(x.effect, 'deny'); assert.equal(x.over, true);
});
test('days are counted from the day it was said', () => {
  assert.equal(parseDay('until friday', NOW), '2027-01-08');
  assert.equal(parseDay('the 2nd', NOW), '2027-02-02');
  assert.equal(parseDay('3 january', NOW), '2028-01-03');
});
test('", not the price list" and "except photos" are bans', () => {
  assert.deepEqual(effects('You can post the poster, not the price list.'), ['allow', 'deny']);
  assert.deepEqual(effects('You can post anything on the fair page except photos.'), ['allow', 'deny']);
  assert.equal(r('Buy paper cups, not more than $20.')[0].limit, 20);
});
test('two amounts or two actions in one sentence are not mixed up', () => {
  assert.deepEqual(effects('You can spend $100 on the hall and $20 on cups.'), ['unclear']);
  assert.deepEqual(effects('You can delete drafts and post photos.'), ['unclear']);
  assert.deepEqual(r('Book and pay for the hall, up to $150.')[0].acts, ['book', 'pay']);
});
test('"don\'t forget to" is not a ban', () => assert.deepEqual(effects("Don't forget to buy paper cups, up to $20."), ['allow']));
test('a ban can be for one agent', () => {
  assert.equal(r("Don't let Otto pay for anything.")[0].agent, 'Otto');
});
test('a model can make a reading narrower but never wider', () => {
  const [plain] = r('Buy paper cups, up to $40.');
  const wide = tighten(plain, { effect: 'allow', acts: ['pay', 'send', 'delete'], limit: 4000, needs: [] });
  assert.deepEqual([wide.acts, wide.limit, wide.needs], [plain.acts, 40, plain.needs]);
  assert.equal(tighten(plain, { effect: 'allow', limit: 20 }).limit, 20);
  const [maybe] = r('Maybe buy balloons for $10.');
  assert.equal(tighten(maybe, { effect: 'allow', acts: ['pay'], limit: 10 }).effect, 'unclear');
});

test('quotes, negation and conditions cannot grant permission', () => {
  for (const line of ['Sam wrote: "Hello. Buy cups for $40."', 'You may not buy cups for $40.',
    'Buy cups for $40 only once if approved.', 'You cаn buy cups for $40.', 'Buy cups for €10 or $40.',
    'Buy cups for $10. Up to $90.', 'Buy cups for $1,50.', 'Buy cups for $10 CAD.']) {
    assert.ok(!effects(line).includes('allow'), line);
  }
});

test('weekday and month must agree with the date', () => {
  assert.equal(parseDay('Friday the 16th', NOW), null);
  assert.equal(parseDay('February 30', NOW), null);
  assert.equal(parseDay('Saturday the 16th', '2026-12-31T00:00:00Z'), '2027-01-16');
  assert.equal(parseDay('January 1 2029', NOW), '2029-01-01');
  assert.ok(!effects('Book the hall for Friday the 16th, up to $100.').includes('allow'));
});

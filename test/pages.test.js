// The two saved records and the pages made from them. No Meko needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fromSaved } from '../src/record.js';
import { page } from '../src/page.js';
import { report } from '../src/report.js';
import { compare } from '../src/tell.js';
import { connect, rows } from '../src/postgres.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../demo/${name}history.json`, import.meta.url), 'utf8'));
const files = { script: '', cloud: 'cloud/', 'real, on the cloud': 'real-cloud/', real: 'real/', 'first real run': 'real-1/' };

for (const [kind, folder] of Object.entries(files)) {
  test(`${kind}: the saved record checks out from its seals alone`, () => {
    const h = fromSaved(load(folder));
    assert.equal(h.damage, null);
    assert.ok(h.deeds.length >= 10);
    assert.ok(h.replay.every((r) => r.same));
    assert.ok(compare(h).allFit);
  });

  test(`${kind}: one changed word in the file is noticed`, () => {
    const saved = load(folder);
    const turn = saved.turns.find((t) => t.shown.includes('up to $150'));
    turn.text = turn.text.replace('up to $150', 'up to $950'); turn.shown = turn.shown.replace('$150', '$950');
    const h = fromSaved(saved);
    assert.ok(h.damage);
    assert.match(page(h), /could not be verified/);
  });

  test(`${kind}: every action has a place on the page, and the page says what it is`, () => {
    const h = fromSaved(load(folder)); const html = page(h); const paper = report(h);
    for (const id of [...h.deeds.map((d) => d.id), ...h.sentences.map((s) => s.id), ...h.blocked.map((b) => `B${b.n}`)]) assert.ok(html.includes(`<article id="${id}"`), id);
    for (const [, id] of html.matchAll(/<a[^>]* href="#([^"]+)"/g)) assert.ok(html.includes(`id="${id}"`), `broken link to ${id}`);
    for (const text of [html, paper]) {
      assert.ok(text.includes(['script', 'cloud'].includes(kind) ? 'Scripted agents.' : 'Real agents.'));
      assert.doesNotMatch(text, /undefined|NaN|\[object/);
    }
  });
}

test('an outside action that is not in the record stands out', () => {
  const saved = load('');
  saved.town.payments.push({ ref: 'x-D99', at: '2027-01-13T12:00:00.000Z', bill: 'C-1', to: 'Corner Shop', items: 'Party balloons', amount: 18 });
  const h = fromSaved(saved);
  assert.equal(compare(h).allFit, false);
  assert.match(report(h), /do not show the same actions/);
});

test('the test panel hides its answer, and the answer is not in the question', () => {
  const html = page(fromSaved(load('real/')));
  const panel = html.slice(html.indexOf('id="test"'), html.indexOf('id="surprises"'));
  assert.match(panel, /id="asked" hidden/); assert.match(panel, /id="answered" hidden/);
  assert.ok(!panel.slice(0, panel.indexOf('id="answered"')).includes('You can book'));
});

test('Postgres copy: rows are ready, and without an address it says so', async () => {
  const h = fromSaved(load(''));
  assert.equal(rows(h).decisions.length, h.deeds.length);
  await assert.rejects(connect(''), /WHOSAIDGO_PG_URL/);
});

test('the page shows saved SQL answers only next to the record they came from', () => {
  const sql = JSON.parse(readFileSync(new URL('../demo/real/sql.json', import.meta.url), 'utf8'));
  const html = page(fromSaved(load('real/')), { sql });
  assert.match(html, /This page runs no SQL/); assert.match(html, /with recursive touched/);
  assert.doesNotMatch(page(fromSaved(load('')), { sql }), /with recursive touched/);
});

test('saved fields cannot replace verification results', () => {
  const saved = load('');
  saved.turns = saved.turns.filter((t) => !t.text || JSON.parse(t.text).n !== saved.head.n);
  assert.ok(fromSaved({ ...saved, damage: null, replay: [], deeds: [] }).damage);
});

test('missing or stale heads and repeated entries fail', () => {
  const saved = load('');
  const first = saved.turns.find((t) => t.text && JSON.parse(t.text).n === 1);
  assert.ok(fromSaved({ ...saved, head: null }).damage);
  assert.ok(fromSaved({ ...saved, head: { n: 0, hash: '' } }).damage);
  assert.ok(fromSaved({ ...saved, turns: [...saved.turns, first] }).damage);
  assert.equal(fromSaved({ ...saved, turns: saved.turns.reverse() }).damage, null);
});

test('outside copies must match each sealed receipt once', () => {
  const h = fromSaved(load(''));
  const [first] = h.town.payments;
  h.town.payments.push(first);
  assert.equal(compare(h).allFit, false);
  h.town.payments.pop();
  first.to = 'Another shop';
  assert.equal(compare(h).allFit, false);
});

test('untrusted words stay text in both reports', () => {
  const saved = load('');
  const words = '<img src=x onerror=alert(1)>';
  saved.turns.push({ shown: words });
  const h = fromSaved(saved);
  for (const html of [page(h), report(h)]) {
    assert.ok(html.includes('&lt;img'));
    assert.ok(!html.includes(words));
  }
});

test('agent links and session fields stay text', () => {
  const h = fromSaved(load(''));
  const tag = '"><img src=x onerror=alert(1)>';
  h.deeds[0].action.after = [tag];
  h.run.runs = [{ n: tag, name: 'Otto', vendor: 'script', seconds: tag, job: tag, steps: [] }];
  assert.ok(!page(h).includes('<img src=x'));
});

test('a missing receipt is not proof that nothing happened', () => {
  const h = fromSaved(load(''));
  h.deeds.find((d) => d.state === 'done').state = 'started';
  assert.match(report(h), /Outcome unknown/);
});

test('a foreign seal cannot hide among valid entries', () => {
  const saved = load('');
  const turn = saved.turns.find((t) => t.seal);
  saved.turns.push({ ...turn, seal: 'unknown' });
  assert.ok(fromSaved(saved).damage);
});

test('a bad key is not proof that Meko lost an entry', () => {
  const saved = load('');
  saved.keys.judge = 'unknown';
  assert.match(fromSaved(saved).damage, /key|seal/);
});

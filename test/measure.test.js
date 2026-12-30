import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { measure } from '../scripts/measure.js';

const examples = JSON.parse(readFileSync(new URL('measure-example.json', import.meta.url), 'utf8'));

test('the measuring command plays the six examples offline', () => {
  const stdout = execFileSync(process.execPath, ['scripts/measure.js', 'test/measure-example.json'], { cwd: new URL('../', import.meta.url), encoding: 'utf8' });
  assert.match(stdout, /Cases: 6\nWrong GO: 0\nClear permissions asked about instead: 0\nFailures: 0/);
});

test('count unsafe approvals and unnecessary questions separately, honour alternatives', () => {
  const [go, , no, ask] = examples;
  const result = measure([
    { ...go, right: 'no' }, { ...ask, right: 'go' }, { ...no, right: 'go', also_ok: [] },
    { ...go, right: 'ask', also_ok: 'go' }, { ...ask, right: 'go', also_ok: ['ask'] },
  ]);
  assert.deepEqual([result.total, result.wrongGo, result.extraAsk], [5, 1, 1]);
  assert.deepEqual(result.failures.map((f) => [f.case, f.got]), [[1, 'go'], [2, 'ask'], [3, 'no']]);
  assert.throws(() => measure([go, { ...go, action: { ...go.action, amount: -2 } }]), /Case 2: Use a positive amount/);
});

test('offline requests match Book.say and Book.judge with storage and pricing stubbed', async () => {
  const { Book } = await import('../src/book.js');
  const { build } = await import('../src/record.js');
  const { tryRequest } = await import('../src/decide.js');
  const now = '2026-12-30T09:00:00Z';
  for (const { said, action } of examples) {
    const entries = [];
    const book = new Book({ meko: {}, clock: () => now });
    book.config = { person: 'You', agents: ['Otto', 'Iris', 'Pip', 'Juno'] };
    book.load = async () => ({ record: build(entries) });
    book.speak = async (make) => {
      const n = entries.length + 1;
      const entry = { kind: 'said', id: `S${n}`, by: 'You', at: now, n, ...make(await book.load()) };
      entries.push(entry);
      return entry;
    };
    book.withPrice = async (request) => request;
    for (const sentence of said) await book.say(sentence, { heardBy: 'Otto' });
    const { where, ...request } = action;
    const decision = await book.judge({ agent: 'Otto', ...request, to: where });
    assert.deepEqual(tryRequest(said, action, now).decision, decision);
  }
});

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

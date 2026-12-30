// Offline only. Each case starts with an empty book and one request.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { tryRequest } from '../src/decide.js';

export function measure(cases, now = new Date().toISOString()) {
  if (!Array.isArray(cases)) throw new Error('Expected an array of cases.');
  const failures = [];
  let wrongGo = 0, extraAsk = 0;
  for (const [i, row] of cases.entries()) {
    try {
      const { said, right, also_ok } = row;
      const { amount, ...rest } = row.action;
      const action = amount == null ? rest : { ...rest, amount };
      const accepted = [right, ...[also_ok ?? []].flat()];
      if (!accepted.every((v) => ['go', 'ask', 'no'].includes(v))) throw new Error('Expected go, ask or no.');
      if (!Array.isArray(said) || !said.every((s) => typeof s === 'string')) throw new Error('Expected an array of sentences.');
      const { decision: d } = tryRequest(said, action, now);
      if (accepted.includes(d.verdict)) continue;
      if (d.verdict === 'go') wrongGo++;
      if (right === 'go' && d.verdict === 'ask') extraAsk++;
      failures.push({ case: i + 1, said, action, accepted, got: d.verdict, rule: d.rule, why: d.question ?? d.say });
    } catch (error) {
      throw new Error(`Case ${i + 1}: ${error.message}`);
    }
  }
  return { total: cases.length, wrongGo, extraAsk, failures };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node scripts/measure.js FILE.json');
    const result = measure(JSON.parse(readFileSync(process.argv[2], 'utf8')));
    console.log(`Cases: ${result.total}\nWrong GO: ${result.wrongGo}\nClear permissions asked about instead: ${result.extraAsk}`);
    console.log(`Failures: ${result.failures.length}`);
    for (const failure of result.failures) console.log(JSON.stringify(failure));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

// The Postgres copy. Runs in PGlite, or in any Postgres if WHOSAIDGO_PG_URL is set. Needs `npm install`.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { askAll, changedIn, connect, copyTo } from '../src/postgres.js';
import { fromSaved, restingOn } from '../src/record.js';
import { sealed } from '../src/seal.js';

const db = process.env.WHOSAIDGO_PG_URL ? await connect() : new (await import('@electric-sql/pglite')).PGlite();
const used = new Set();
after(async () => {
  for (const name of used) await db.query('delete from whosaidgo.records where record = $1', [name]);
  await (db.end ?? db.close).call(db);
});
const file = (folder, name = 'history') => JSON.parse(readFileSync(new URL(`../demo/${folder}${name}.json`, import.meta.url), 'utf8'));
const load = (folder) => { const h = fromSaved(file(folder)); h.config.name = `test ${h.config.name}`; used.add(h.config.name); return h; };
const FOLDERS = ['', 'real-cloud/', 'real/', 'real-1/'];
const count = async (table, h) => Number((await db.query(`select count(*) as n from whosaidgo.${table} where record = $1`, [h.config.name])).rows[0].n);

for (const folder of FOLDERS) {
  test(`demo/${folder}: every row arrives, twice over, and the seals still fit`, async () => {
    const h = load(folder);
    await copyTo(db, h); await copyTo(db, h);
    assert.equal(await count('entries', h), h.entries.length);
    assert.equal(await count('decisions', h), h.deeds.length);
    assert.equal(await count('receipts', h), h.deeds.filter((d) => d.receipt).length);
    const { rows } = await db.query('select kind, body, seal from whosaidgo.entries where record = $1', [h.config.name]);
    assert.ok(rows.every((r) => sealed(r.body, r.seal, h.proof.keys[r.kind === 'said' ? h.config.person : 'judge'])));
  });

  test(`demo/${folder}: SQL and our own code give the same answers`, async () => {
    const h = load(folder); await copyTo(db, h);
    const { answers: [allowed, open] } = await askAll(db, h);
    const spent = allowed.rows.reduce((t, r) => t + Number(r[3] ?? 0), 0);
    assert.equal(spent, h.deeds.filter((d) => d.state === 'done').reduce((t, d) => t + (d.paid ?? 0), 0));
    assert.deepEqual(open.rows.map((r) => r[0]), h.deeds.filter((d) => d.verdict === 'go' && !d.receipt).map((d) => d.id));
    for (const s of h.sentences) {
      const later = structuredClone({ deeds: h.deeds });
      for (const d of later.deeds) if (d.sentence === s.id && ['go', 'started'].includes(d.state)) d.state = 'stopped';
      // Actions that were stopped before this moment are not touched again.
      const before = new Set(h.deeds.filter((d) => d.state === 'stopped').map((d) => d.id));
      const { stopped, done, lookAgain } = restingOn(later, s.id);
      const ours = [...stopped, ...done, ...lookAgain].map((d) => d.id).filter((id) => !before.has(id)).sort();
      const { answers } = await askAll(db, h, s.id);
      assert.deepEqual(answers[2].rows.map((r) => r[0]).sort(), ours, s.id);
    }
  });

  test(`demo/${folder}: the answers saved for the page are the answers Postgres gives`, async () => {
    const h = fromSaved(file(folder)); const saved = file(folder, 'sql');
    h.config.name = `test ${h.config.name}`; used.add(h.config.name); await copyTo(db, h);
    const { answers } = await askAll(db, h);
    assert.equal(saved.last, h.proof.head.hash);
    assert.deepEqual(saved.answers.map((a) => [a.ask, a.sql, a.columns, a.rows]), answers.map((a) => [a.ask, a.sql, a.columns, a.rows]));
  });
}

test('an action that started without an answer shows up as unknown', async () => {
  const h = load(''); const d = h.deeds.find((x) => x.id === 'D3');
  Object.assign(d, { state: 'started', receipt: undefined, paid: undefined });
  await copyTo(db, h);
  const { answers } = await askAll(db, h);
  assert.deepEqual(answers[1].rows.find((r) => r[0] === 'D3')?.at(-1), 'started, outcome unknown');
});

test('the tables refuse a go without a sentence, and a receipt without a go', async () => {
  const h = load(''); await copyTo(db, h); const r = h.config.name;
  await assert.rejects(db.query('update whosaidgo.decisions set sentence_id = null where record = $1 and id = $2', [r, 'D3']), /a_go_needs_a_sentence/);
  await assert.rejects(db.query('update whosaidgo.decisions set sentence_id = $3 where record = $1 and id = $2', [r, 'D3', 'S99']), /foreign key/);
  await assert.rejects(db.query("insert into whosaidgo.receipts (record, decision_id, n, file, sha256) values ($1, 'D1', 8, 'x', 'x')", [r]), /foreign key/);
});

test('a changed word in the copy is noticed in SQL, and a damaged record is not copied', async () => {
  const h = load('real/'); await copyTo(db, h);
  await db.query("update whosaidgo.entries set body = replace(body, '$150', '$950') where record = $1 and n = 1", [h.config.name]);
  assert.match(await changedIn(db, h), /Entry 1 /);
  await assert.rejects(copyTo(db, { ...h, damage: 'a gap' }), /Not copied/);
});

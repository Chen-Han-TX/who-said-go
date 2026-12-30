// A copy of the record in Postgres, for questions in SQL. Meko holds the record that decides; no rule reads this copy.
// Why two places: by Meko's docs, memories, files and team knowledge stay in the datapack tools, and an app that
// needs tables creates a Postgres database in the datapack (AMP): https://docs.mekodata.ai/use-meko/amp/
// Any Postgres works. The address comes from WHOSAIDGO_PG_URL. Tried with PGlite and PostgreSQL 17,
// not with YugabyteDB or in a Meko Cloud database (AMP).
import { readFileSync } from 'node:fs';
import { hash } from './seal.js';

const SCHEMA = readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8');
const TABLES = ['records', 'entries', 'sentences', 'decisions', 'rests_on', 'receipts'];

// $1 is always the record, $2 the sentence.
export const QUESTIONS = [
  {
    id: 'allowed', ask: () => 'What was done because of each sentence, and what did it cost?', params: (record) => [record],
    sql: `select s.id as sentence, s.words,
       string_agg(d.id || ' ' || d.agent, ', ' order by d.n) as actions,
       sum(r.paid) as spent
from whosaidgo.sentences s
join whosaidgo.decisions d on d.record = s.record and d.sentence_id = s.id and d.verdict = 'go'
join whosaidgo.receipts r on r.record = d.record and r.decision_id = d.id
where s.record = $1
group by s.id, s.n, s.words
order by s.n`,
    none: 'No sentence has led to a finished action.',
  },
  {
    id: 'no-receipt', ask: () => 'Which actions got a go, but have no receipt?', params: (record) => [record],
    sql: `select d.id as action, d.agent, d.act || ' ' || d.what as wanted,
       case d.state
         when 'go' then 'allowed, not used yet'
         when 'started' then 'started, outcome unknown'
         when 'stopped' then 'the words were taken back'
         when 'failed' then 'closed without a receipt'
         else 'done, but no receipt was kept'
       end as why
from whosaidgo.decisions d
left join whosaidgo.receipts r on r.record = d.record and r.decision_id = d.id
where d.record = $1 and d.verdict = 'go' and r.decision_id is null
order by d.n`,
    none: 'None. Every go in this record has a receipt.',
  },
  {
    id: 'take-back', ask: (person, sentence) => `If ${person} takes back ${sentence}, what does it touch?`, params: (record, sentence) => [record, sentence],
    sql: `with recursive touched as (
  select id from whosaidgo.decisions
  where record = $1 and sentence_id = $2 and state in ('go', 'started', 'done')
  union
  select d.id from touched t
  join whosaidgo.rests_on r on r.record = $1 and r.on_id = t.id
  join whosaidgo.decisions d on d.record = $1 and d.id = r.decision_id
  where d.state in ('go', 'started', 'done')
)
select d.id as action, d.agent, d.act || ' ' || d.what as what,
       case when d.sentence_id <> $2 then 'rests on those, look again'
            when d.state = 'done' then 'already done'
            when d.state = 'started' then 'started, look outside'
            else 'would stop' end as then
from touched t
join whosaidgo.decisions d on d.record = $1 and d.id = t.id
order by d.n`,
    none: 'Nothing. No open or finished action uses these words.',
  },
];

// Postgres works out the hash of every entry again. Any row that comes back was changed after it was copied.
const CHANGED = `select n from (
  select n, hash, prev, encode(sha256(convert_to(body, 'UTF8')), 'hex') as again,
         coalesce(lag(hash) over (order by n), '') as before
  from whosaidgo.entries where record = $1
) e where hash <> again or prev <> before order by n`;

export async function connect(url = process.env.WHOSAIDGO_PG_URL) {
  if (!url) throw new Error('No Postgres address. Set WHOSAIDGO_PG_URL, for example postgresql://localhost:5432/postgres');
  const { default: pg } = await import('pg').catch(() => { throw new Error('This needs the Postgres driver. Run `npm install` first.'); });
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  return client; // query(text, values) and end(), the same as PGlite except for the name of end().
}

export function rows(h) {
  const { keys: _, head, turns } = h.proof; const record = h.config.name;
  const sealed = new Map(turns.filter((t) => t.text).map((t) => [JSON.parse(t.text).n, t]));
  const go = h.deeds.filter((d) => d.verdict === 'go');
  const known = new Set(h.deeds.map((d) => d.id));
  return {
    records: [{ record, person: h.config.person, last_n: head.n, last_hash: head.hash }],
    entries: h.entries.map((e) => { const t = sealed.get(e.n); return { record, n: e.n, at: e.at, kind: e.kind, conversation: t.conversation, body: t.text, seal: t.seal, prev: e.prev, hash: hash(t.text) }; }),
    sentences: h.sentences.map((s) => ({ record, id: s.id, n: s.n, words: s.words, answers: s.answers, taken_back_by: s.takenBack })),
    decisions: h.deeds.map((d) => ({ record, id: d.id, n: d.n, agent: d.agent, act: d.action.act, what: d.action.what, whom: d.action.to, amount: d.action.amount, verdict: d.verdict, rule: d.rule, sentence_id: d.sentence, state: d.state })),
    rests_on: h.deeds.flatMap((d) => [...new Set(d.action.after ?? [])].filter((id) => known.has(id)).map((id) => ({ record, decision_id: d.id, on_id: id }))),
    receipts: go.filter((d) => d.receipt).map((d) => ({ record, decision_id: d.id, verdict: 'go', n: h.entries.find((e) => e.kind === 'done' && e.decision === d.id).n, paid: d.paid, file: d.receipt.name, sha256: d.receipt.hash })),
  };
}

// Writes one record, all or nothing. The old copy of that record is replaced, because Meko is the original.
export async function copyTo(db, h) {
  if (h.damage) throw new Error(`Not copied. The record is damaged: ${h.damage}`);
  for (const one of SCHEMA.replace(/--.*$/gm, '').split(';')) if (one.trim()) await db.query(one);
  const all = rows(h);
  await db.query('begin');
  try {
    await db.query('delete from whosaidgo.records where record = $1', [h.config.name]);
    for (const t of TABLES) await db.query(`insert into whosaidgo.${t} select * from jsonb_populate_recordset(null::whosaidgo.${t}, $1::jsonb)`, [JSON.stringify(all[t])]);
    await db.query('commit');
  } catch (error) { await db.query('rollback'); throw error; }
  const changed = await changedIn(db, h);
  if (changed) throw new Error(changed);
  return Object.fromEntries(TABLES.map((t) => [t, all[t].length]));
}

export async function changedIn(db, h) {
  const { rows: bad } = await db.query(CHANGED, [h.config.name]);
  const { rows: [last] } = await db.query('select n, hash from whosaidgo.entries where record = $1 order by n desc limit 1', [h.config.name]);
  if (bad.length) return `Entry ${bad[0].n} in Postgres does not fit its hash.`;
  return last?.n === h.proof.head.n && last.hash === h.proof.head.hash ? null : 'The last entry in Postgres is not the last entry of the record.';
}

// The sentence behind the biggest payment is the most interesting one to take back.
export const bigSentence = (h) => (h.deeds.filter((d) => d.state === 'done' && d.paid).sort((a, b) => b.paid - a.paid)[0]?.sentence ?? h.sentences[0]?.id);

export async function askAll(db, h, sentence = bigSentence(h)) {
  const { rows: [{ version }] } = await db.query('select version()');
  const answers = [];
  for (const q of QUESTIONS) {
    const params = q.params(h.config.name, sentence);
    const { rows: found, fields } = await db.query(q.sql, params);
    answers.push({ id: q.id, ask: q.ask(h.config.person, sentence), sql: q.sql, params, columns: fields.map((f) => f.name), rows: found.map((r) => fields.map((f) => r[f.name])), none: q.none });
  }
  return { version, answers };
}

// The one place for Meko Cloud and Postgres. NOT CONNECTED. Nothing here has run against a real database.
//
// Why it is separate: local Meko keeps everything in SQLite. Postgres comes only with a Meko Cloud account.
// The record that decides stays in Meko conversations. These tables are a second copy, for questions in SQL,
// such as "all money spent because of one sentence". The judge must never read them.
//
// TODO, once there is an account:
//   1. Set WHOSAIDGO_MEKO_URL and WHOSAIDGO_MEKO_TOKEN (src/meko.js reads them) and run `npm run test:meko`.
//   2. Local Meko has knowledgebase_upload_file; by its docs the cloud needs knowledgebase_upload_document.
//      Change addDocument() in src/book.js.
//   3. Find out how the cloud gives access to the datapack's database, and pass a query function to copyTo().
//   4. Run SCHEMA and copyTo() for real, compare the row counts, then write the result into MEKO.md.
//   5. Try the cloud's roles: agents may read the person's conversation, but not write to it.
export const SCHEMA = `
create table if not exists said (
  id text primary key, at timestamptz not null, words text not null, heard_by text, answers text, taken_back_by text
);
create table if not exists decided (
  id text primary key, at timestamptz not null, agent text not null, act text not null, what text not null, whom text,
  amount numeric, verdict text not null, rule text not null, said_id text references said(id), state text not null, paid numeric
);`;

export const MONEY_BY_SENTENCE = `
select s.words, sum(d.paid) as spent, array_agg(d.id order by d.at) as actions
from said s join decided d on d.said_id = s.id where d.state = 'done' and d.paid is not null group by s.id, s.words;`;

export function rows(history) {
  return {
    said: history.sentences.map((s) => [s.id, s.at, s.words, s.heardBy ?? null, s.answers ?? null, s.takenBack ?? null]),
    decided: history.deeds.map((d) => [d.id, d.at, d.agent, d.action.act, d.action.what, d.action.to ?? null, d.action.amount ?? null, d.verdict, d.rule, d.sentence ?? null, d.state, d.paid ?? null]),
  };
}

export async function copyTo(query, history) {
  if (!query) throw new Error('Postgres is not connected yet. See the TODO in src/cloud.js.');
  await query(SCHEMA);
  for (const [table, list] of Object.entries(rows(history))) {
    for (const row of list) await query(`insert into ${table} values (${row.map((_, i) => `$${i + 1}`).join(', ')}) on conflict (id) do nothing`, row);
  }
}

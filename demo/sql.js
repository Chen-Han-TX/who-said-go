// Copies the saved records into an empty Postgres in this process (PGlite), asks the questions, and saves the answers
// for the pages. Needs `npm install`. With WHOSAIDGO_PG_URL set, use `node bin/whosaidgo.js postgres` instead.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { askAll, copyTo } from '../src/postgres.js';
import { fromSaved } from '../src/record.js';
import { here } from './setup.js';

const { version: lite } = JSON.parse(readFileSync(here('../node_modules/@electric-sql/pglite/package.json'), 'utf8'));
const db = new PGlite();
for (const folder of ['.', 'cloud', 'real-cloud', 'real', 'real-1'].filter((f) => existsSync(here(`${f}/history.json`)))) {
  const h = fromSaved(JSON.parse(readFileSync(here(`${folder}/history.json`), 'utf8')));
  const copied = await copyTo(db, h);
  const { version, answers } = await askAll(db, h);
  const engine = `PGlite ${lite}, which is ${version.split(' ').slice(0, 2).join(' ')} compiled to WebAssembly`;
  writeFileSync(here(`${folder}/sql.json`), `${JSON.stringify({ engine, at: new Date().toISOString().slice(0, 10), last: h.proof.head.hash, answers }, null, 1)}\n`);
  console.log(`${h.config.name}: ${Object.entries(copied).map(([t, n]) => `${n} ${t}`).join(', ')}`);
}
await db.close();

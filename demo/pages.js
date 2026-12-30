// Builds the pages from the saved records. It needs no Meko and no network.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { page } from '../src/page.js';
import { report } from '../src/report.js';
import { fromSaved } from '../src/record.js';
import { here } from './setup.js';

const PAGES = {
  '.': [['real-cloud/audit.html', 'the run with real agents']],
  cloud: [['../audit.html', 'the same story on local Meko'], ['../real-cloud/audit.html', 'the run with real agents']],
  'real-cloud': [['../audit.html', 'the scripted story'], ['../real/audit.html', 'the run before, on local Meko']],
  real: [['../real-cloud/audit.html', 'the newer run, on Meko Cloud'], ['../real-1/audit.html', 'our first run, with older rules']],
  'real-1': [['../real/audit.html', 'the newer run']],
};
for (const [folder, links] of Object.entries(PAGES)) {
  const file = here(`${folder}/history.json`);
  if (!existsSync(file)) continue;
  const h = fromSaved(JSON.parse(readFileSync(file, 'utf8')));
  const answers = here(`${folder}/sql.json`);
  const sql = existsSync(answers) ? JSON.parse(readFileSync(answers, 'utf8')) : null;
  if (sql && sql.last !== h.proof.head.hash) console.log(`${folder}/sql.json is from another record. Run \`npm run sql\`.`);
  writeFileSync(here(`${folder}/audit.html`), page(h, { sql, other: links.map(([href, name]) => ({ href, name })), print: 'report.html' }));
  writeFileSync(here(`${folder}/report.html`), report(h));
  console.log(`Wrote demo/${folder === '.' ? '' : `${folder}/`}audit.html and report.html`);
}

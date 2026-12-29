// Builds the pages from the two saved records. It needs no Meko and no network.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { page } from '../src/page.js';
import { report } from '../src/report.js';
import { fromSaved } from '../src/record.js';
import { here } from './setup.js';

for (const [folder, other] of [['.', { href: 'real/audit.html', name: 'the run with real agents' }], ['real', { href: '../audit.html', name: 'the scripted story' }]]) {
  const file = here(`${folder}/history.json`);
  if (!existsSync(file)) continue;
  const h = fromSaved(JSON.parse(readFileSync(file, 'utf8')));
  writeFileSync(here(`${folder}/audit.html`), page(h, { other, print: 'report.html' }));
  writeFileSync(here(`${folder}/report.html`), report(h));
  console.log(`Wrote demo/${folder === '.' ? '' : 'real/'}audit.html and report.html`);
}

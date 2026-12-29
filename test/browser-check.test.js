// Runs the page's own seal check in Node, with a very small stand-in for the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SEAL_JS, proofJson } from '../src/browser-check.js';
import { fromSaved } from '../src/record.js';

const saved = () => JSON.parse(readFileSync(new URL('../demo/real/history.json', import.meta.url), 'utf8'));

async function open(file, shownWords = (s) => s.words) {
  const h = fromSaved(saved());
  const make = () => ({ className: '', hidden: false, value: '', out: '', classList: { toggle() {} }, append(x) { this.out += `${x.textContent} `; }, set textContent(v) { this.out = v; }, get textContent() { return this.out; } });
  const parts = { proof: { textContent: proofJson(file, 'Maya', h.sentences) } };
  const dots = Array.from({ length: file.head.n }, make);
  const document = {
    getElementById: (id) => (parts[id] ??= make()), querySelectorAll: () => dots, createElement: make,
    querySelector: (q) => { const s = h.sentences.find((x) => q.includes(`"${x.id}"`)); return s && { textContent: shownWords(s) }; },
  };
  new Function('document', 'matchMedia', SEAL_JS)(document, () => ({ matches: true }));
  const press = async (id) => { parts[id].onclick(); for (let i = 0; i < 400 && !/ok|broken/.test(parts.sealsay.className); i++) await new Promise((r) => setTimeout(r, 5)); return parts.sealsay; };
  return { press, dots };
}

test('all seals fit, and one changed word breaks exactly one of them', async () => {
  const { press, dots } = await open(saved());
  assert.equal((await press('sealcheck')).className, 'ok');
  assert.ok(dots.every((d) => d.className === 'ok'));
  const said = await press('change');
  assert.equal(said.className, 'broken');
  assert.match(said.out, /Entry 1 does not fit/);
  assert.equal(dots.filter((d) => d.className === 'broken').length, 1);
  assert.equal((await press('restore')).className, 'ok');
});

test('a dropped entry, a cut end, and other words on the page are all noticed', async () => {
  const n = (t) => t.text && JSON.parse(t.text).n;
  const dropped = saved(); dropped.turns = dropped.turns.filter((t) => n(t) !== 5);
  assert.match((await (await open(dropped)).press('sealcheck')).out, /Entry 5 is missing/);
  const cut = saved(); cut.turns = cut.turns.filter((t) => n(t) !== cut.head.n);
  assert.equal((await (await open(cut)).press('sealcheck')).className, 'broken');
  const page = await open(saved(), (s) => s.words.replace('$150', '$950'));
  assert.equal((await page.press('sealcheck')).className, 'broken');
});

test('no text in the record can close the script tag', () => {
  const file = saved(); file.turns.push({ shown: '</script><script>alert(1)</script>' });
  assert.ok(!proofJson(file, 'Maya', fromSaved(saved()).sentences).includes('</script'));
});

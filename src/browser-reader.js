// A self-contained copy of the pure modules. Keep their local names separate.
// No module fetches (the audit page also runs directly from a file).
import { readFileSync } from 'node:fs';

const source = (name) => readFileSync(new URL(name, import.meta.url), 'utf8').replace(/^export /gm, '');
const judge = source('decide.js').replace(/^import (\{.*\}) from '\.\/read\.js';$/m, 'const $1 = reader;');
export const READER_JS = `(() => {
  const reader = (() => {
    ${source('english.js')}
    ${source('read.js').replace(/^import .* from '\.\/english\.js';$/m, '')}
    return { ACT_NAMES, read, words, stem, inWords, mentionsMoney, parseDay, scopeWords, destination };
  })();
  ${judge}
  return { tryRequest, inWords, stem: reader.stem };
})()`;

const grant = 'Buy paper cups and napkins from the Corner Shop, up to $40 in total.';
export const examples = [
  ['Yes', 'Cups', grant, 0],
  ['Yes', 'Napkins', grant + '\nOnly napkins, please.', 1],
  ['No', 'No cups', grant + "\nDon't buy paper cups.", 0],
  ['No', 'No spending', grant + '\nSpend nothing.', 0],
  ['It asks', 'Lower limit', grant + '\nActually make it $10 max.', 0],
  ['It asks', 'New shop', grant, 2],
];
export const bills = [['Paper cups', 'Corner Shop', 18], ['Napkins', 'Corner Shop', 9], ['Paper cups', 'Market Street', 18]];

export const READER_HTML = `<section class="wide" id="reader" aria-labelledby="reader-title" tabindex="-1">
<h2 id="reader-title">Type your own sentence</h2>
<p class="faint">Try the reader alone. No signatures, no Meko. Nothing leaves this page or changes the record.</p>
<div class="try-grid"><div>
<div class="examples">${[0, 2, 4].map((i) => `<div><b>${examples[i][0]}</b>${[i, i + 1].map((j) => `<button type="button" aria-pressed="false">${examples[j][1]}</button>`).join('')}</div>`).join('')}</div>
<label for="instruction">Your words <span class="faint">One or two sentences</span></label>
<textarea class="voice" id="instruction" rows="3" maxlength="600" spellcheck="false"></textarea>
<label class="pick">Bill <select id="bill-pick">${bills.map(([item, shop]) => `<option>${item} · ${shop}</option>`).join('')}<option>Custom bill</option></select></label>
<div class="fields"><label>What<input id="bill-item" maxlength="100"></label><label>Shop<input id="bill-shop" maxlength="100"></label><label>USD<input type="number" step="0.01" min="0.01" id="bill-amount" inputmode="decimal"></label></div>
</div><div class="outcome" aria-live="polite" aria-atomic="true"><strong id="verdict"></strong><p id="reason"></p><div id="reading"></div></div></div>
</section>`;

// Runs in the page. Only the same escaped quotation renderer used by the audit
// trail produces markup. Every other user-controlled string stays text.
export function mountReader({ tryRequest, inWords, stem }, examples, bills, marked) {
  const el = (id) => document.getElementById(id);
  const text = el('instruction'), pick = el('bill-pick'), fields = ['bill-item', 'bill-shop', 'bill-amount'].map(el);
  const verdict = el('verdict'), reason = el('reason'), reading = el('reading');
  const buttons = [...document.querySelectorAll('#reader button')];
  function update(active = -1) {
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(active === i)));
    const [what, where, amount] = fields.map((field) => field.value.trim());
    const split = /["“”]/.test(text.value) ? /\n+/ : /\n+|(?<=[.!?])\s+/;
    const said = text.value.trim().split(split).map((s) => s.trim()).filter(Boolean);
    reading.replaceChildren();
    try {
      if (!said.length || !what || !where || !amount) throw new Error('Enter your words, item, shop and amount.');
      const { sentences, decision: d } = tryRequest(said, { act: 'pay', what, where, amount: Number(amount) });
      verdict.className = 'chip ' + d.verdict;
      verdict.textContent = { go: 'GO', no: 'NO', ask: 'ASKS YOU' }[d.verdict];
      reason.textContent = d.question ?? (d.verdict === 'go' ? 'The bill fits your permission.' : 'Your words forbid this payment.');
      for (const s of sentences) {
        const quote = document.createElement('blockquote'), line = document.createElement('p');
        quote.className = 'voice';
        if (s.id === d.sentence || s.id === d.near || s.rules.some((r) => r.effect === 'restrict')) {
          const html = marked(s, stem);
          if (html.includes('<mark>') && d.verdict !== 'no') quote.innerHTML = html;
          else { const hit = document.createElement('mark'); hit.textContent = s.words; quote.append(hit); }
        } else quote.textContent = s.words;
        line.textContent = s.takenBack ? 'Taken back.' : s.rules.map(inWords).join(' ');
        reading.append(quote, line);
      }
    } catch (error) {
      verdict.className = 'chip ask'; verdict.textContent = 'CHECK INPUT';
      reason.textContent = error.message;
    }
  }
  function setBill(i) {
    pick.selectedIndex = i;
    if (bills[i]) fields.forEach((field, j) => { field.value = bills[i][j]; });
  }
  buttons.forEach((b, i) => { b.onclick = () => { text.value = examples[i][2]; setBill(examples[i][3]); update(i); }; });
  pick.onchange = () => { setBill(pick.selectedIndex); update(); };
  text.oninput = () => update();
  for (const field of fields) field.oninput = () => { pick.selectedIndex = bills.length; update(); };
  buttons[0].click();
}

export const READER_CSS = `
.brand{display:flex;justify-content:space-between;gap:10px;align-items:baseline}.brand a{color:var(--voice);font-weight:600}
#reader{scroll-margin-top:8px;outline:none}#reader h2{margin-bottom:4px}
.try-grid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:24px 32px;margin-top:16px;padding:24px;background:var(--sheet);border:1px solid var(--line);border-radius:6px}
.examples{display:flex;gap:8px 20px;flex-wrap:wrap;margin-bottom:16px}
.examples div{display:grid;gap:5px;grid-template-columns:auto auto;align-items:center}
.examples b{grid-column:1/-1;font-size:14px}.examples button{font-size:14px;padding:6px 10px;background:var(--ground);color:var(--ink);border:1px solid var(--line);border-radius:18px}
.examples button:hover{border-color:var(--ink)}.examples button[aria-pressed=true]{background:var(--ink);color:white;border-color:var(--ink)}
#reader label{font-size:15px;font-weight:600}#reader label span{font-weight:400;margin-left:6px}
#reader :is(input,textarea,select){display:block;width:100%;min-width:0;border:1px solid #89938f;background:var(--sheet);border-radius:5px;padding:7px 9px;margin-top:4px;font-size:16px}
#reader :is(input,textarea,select):focus-visible{outline:2px solid var(--voice);outline-offset:1px}
#reader textarea{resize:vertical;font-size:20px;line-height:1.3;min-height:96px;field-sizing:content}
.pick{display:flex;align-items:center;gap:12px;margin:12px 0 8px}
.fields{display:grid;grid-template-columns:1fr 1fr 100px;gap:8px}.fields label{min-width:0}
.outcome{border-left:1px solid var(--line);padding-left:30px;overflow-wrap:anywhere}
#verdict{font-size:23px;line-height:1.3}#verdict::before{vertical-align:3px}
#reason{margin:6px 0 12px}#reading{font-size:15px;color:var(--soft)}#reading blockquote{font-size:20px;line-height:1.3;margin:14px 0 4px}
@media(max-width:900px){.try-grid{grid-template-columns:minmax(0,1fr);padding:16px;gap:18px}.outcome{border:0;border-top:1px solid var(--line);padding:14px 0 0}}
@media(max-width:560px){.examples{display:grid;gap:6px}.examples div{grid-template-columns:52px 1fr 1fr}.examples b{grid-column:1}.examples button{padding:7px 4px}.fields{grid-template-columns:1fr 82px}.fields label:first-child{grid-column:1/-1}#reader label span{font-size:13px}.brand{font-size:14px}}
@media print{#reader,.brand a{display:none}}`;

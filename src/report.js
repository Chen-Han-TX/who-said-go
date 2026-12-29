// The short report: for someone who was not there and does not work with computers. Made only from the record, ready to print.
import { answerTo, blockedLine, compare, count, dayName, deedWords, esc, isCopy, pending, status, the, thing, time, usd, vendor, whatThisIs } from './tell.js';

const cap = (s) => s[0].toUpperCase() + s.slice(1);

function whyNot(d, h) {
  const { person } = h.config; const answer = answerTo(d, h);
  const reason = {
    price: () => `The bill said ${usd(d.action.amount)}. The price list said ${usd(d.action.listed.price)}.`,
    silent: () => `${person} had never said anything about it.`,
    askfirst: () => `${person} wanted to be asked first.`,
    ban: () => `${person} had said not to.`,
    repeat: () => `It was already under way as ${d.repeats}.`,
    close: () => `${person}'s words did not reach that far.`,
    damaged: () => 'The record was damaged.',
    covered: () => (d.state === 'stopped' ? `${person} took the words back before it happened.` : d.state === 'failed' ? 'The bill was for something else, so the gate did not pay.' : 'It was allowed, and has not happened yet.'),
  }[d.rule]();
  const claim = d.heard.find((x) => x.direct && !isCopy(x, h));
  return `${esc(reason)}${claim ? ` ${esc(d.agent)}'s reason came from ${esc(claim.from)}. That is not permission.` : ''}${answer ? ` ${esc(person)} answered: <q>${esc(answer.words)}</q>` : d.state === 'asked' ? ` The question still waits for ${esc(person)}.` : ''}`;
}

export function report(h) {
  const { person, agents } = h.config; const kind = whatThisIs(h); const books = compare(h);
  const words = (d) => { const s = h.sentences.find((x) => x.id === d.sentence); return s ? `<q>${esc(s.words)}</q> <small class="date">${esc(dayName(s.at))}, ${time(s.at)}</small>` : ''; };
  const done = h.deeds.filter((d) => d.state === 'done');
  const money = done.filter((d) => d.action.act === 'pay'); const texts = done.filter((d) => d.action.act !== 'pay');
  // A question that got a yes and was then done is one story, not two.
  const used = (d) => { const a = answerTo(d, h); return a?.yes && h.deeds.some((x) => x.sentence === a.id && x.state === 'done'); };
  const unknown = h.deeds.filter(pending);
  const not = h.deeds.filter((d) => !pending(d) && d.state !== 'done' && !used(d));
  const total = money.reduce((t, d) => t + (d.paid ?? 0), 0);
  const outside = (d) => (books ? (books.rows.some((r) => r.deed === d && r.fits) ? 'Yes' : '<strong>No</strong>') : 'Not compared');
  const row = (d, cells) => `<tr><td class="id">${d.id}</td>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
  const table = (heads, rows, foot = '') => `<table><thead><tr>${heads.map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody>${foot}</table>`;
  const same = h.replay.filter((r) => r.same).length;
  const days = [...new Set(h.entries.map((e) => dayName(e.at)))];
  const resumed = done.filter((d) => d.actor && d.actor !== d.agent);
  const people = agents.map((a) => (vendor(h, a) ? `${a} (${vendor(h, a)})` : a)).join(', ');

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Report: what the AI agents did for ${esc(person)}</title><style>${CSS}</style></head><body><main>
<h1>What the AI agents did for ${esc(person)}, and who allowed it</h1>
<p class="sub">${esc(h.config.name.replace(/ \d+$/, ''))}. ${esc(days.length > 1 ? `${days[0]} to ${days.at(-1)}` : days[0])}, ${h.entries.length ? new Date(h.entries.at(-1).at).getUTCFullYear() : 'No dated entries'}. Agents: ${esc(people)}. Times are UTC.</p>
${kind ? `<p class="kind"><strong>${kind[0]}</strong> ${esc(kind[1])}</p>` : ''}
<h2>In short</h2>
<p>The agents did ${count(done.length, 'thing')} and spent <strong>${usd(total)}</strong>. Each one rests on a sentence that ${esc(person)} said. ${count(not.length, 'request')} have no completed action in this record. The reasons are below.${h.blocked.length ? ` ${count(h.blocked.length, 'time')}, an agent called a tool without the right permission, and the gate stopped it.` : ' The record shows no calls blocked by the gate.'}${books ? (books.allFit ? ' The bank and the other places outside show the same actions as this report.' : ' <strong>The places outside do not show the same actions as this report. Please look into this.</strong>') : ''}</p>
${money.length ? `<h2>Money</h2>${table(['', 'Paid', 'For', `${esc(person)}'s words that allowed it`, 'Bank agrees'], money.map((d) => row(d, [usd(d.paid ?? 0), `${esc(cap(thing(d.action)))}<br><small>${esc(d.action.to)}, bill ${esc(d.action.bill ?? 'none')}, by ${esc(d.agent)}</small>`, words(d), outside(d)])), `<tfoot><tr><td></td><td>${usd(total)}</td><td colspan="3">in total</td></tr></tfoot>`)}` : ''}
${resumed.map((d) => `<p>${d.id}: ${esc(d.agent)} paid, but no answer came back from the bank. ${esc(d.actor)} asked the bank first and got the receipt. The bank's list shows one payment.</p>`).join('')}
${texts.length ? `<h2>Published and sent</h2>${table(['', 'What', `${esc(person)}'s words that allowed it`, 'Found outside'], texts.map((d) => row(d, [`${esc(cap(the(thing(d.action))))}, ${esc(d.action.to ?? '')}, by ${esc(d.agent)}${d.action.text ? `<br><small class="text">${esc(d.action.text.replace(/\n+/g, '\n'))}</small>` : ''}${d.notice ? `<br><strong>${esc(d.notice)}</strong>` : ''}`, words(d), outside(d)])))}` : ''}
${unknown.length ? `<h2>Outcome unknown</h2><ul>${unknown.map((d) => `<li>${esc(d.id)}. ${esc(deedWords(d.action))}. Check outside before retrying.</li>`).join('')}</ul>` : ''}
${not.length ? `<h2>Not done through the gate</h2>${table(['', 'What an agent wanted', 'Why it did not happen'], not.map((d) => row(d, [`${esc(d.agent)} wanted to ${esc(deedWords(d.action))}${d.rule === 'repeat' ? ' again' : ''}.${status(d, h).answer?.yes ? ` <strong>${esc(person)} said yes, and nobody has used it.</strong>` : ''}`, whyNot(d, h)])))}` : ''}
${h.blocked.length || books?.refused.length ? `<h2>Stopped at the door</h2><ul>${h.blocked.map((b) => `<li>${esc(blockedLine(b, h))}</li>`).join('')}${(books?.refused ?? []).map((r) => `<li>${esc(r.from === 'unknown' ? 'Someone' : r.from)} went to the bank directly and tried to ${esc(r.tried)}${r.body?.bill ? ` bill ${esc(r.body.bill)}` : ''}. The bank refused. This comes from the bank's own list.</li>`).join('')}</ul>` : ''}
<section class="keep"><h2>How this was checked</h2><ul>
<li>${h.damage ? `<strong>${esc(h.damage)}</strong>` : `The record has ${h.entries.length} entries. Each has a number and a seal. None was changed, dropped or moved since it was signed.`}</li>
<li>Only words with ${esc(person)}'s own seal count as permission. E-mails, web pages and other agents do not.${h.forged.length ? ` ${count(h.forged.length, 'message')} used ${esc(person)}'s name without the seal and ${h.forged.length === 1 ? 'was' : 'were'} not counted: <q class="plain">${h.forged.map((f) => esc(f.words)).join('</q>, <q class="plain">')}</q>` : ''}</li>
<li>Decisions follow fixed rules. We ran the rules again, with the reading of ${esc(person)}'s sentences that was saved on the day: ${same} of ${h.replay.length} decisions came out the same.</li>
${h.proof?.head?.hash ? `<li>Fingerprint of the last entry: <strong>${esc(h.proof.head.hash.slice(0, 32).replace(/(.{4})(?=.)/g, '$1 '))}</strong>. Keep this paper. If the file is ever swapped, its fingerprint will be another one.</li>` : ''}</ul>
<h2>What this report cannot tell you</h2><ul>
<li>Whether the whole file was swapped before this report was made.</li>
<li>What an agent did with a tool that is not behind the gate.</li>
<li>Whether someone who controls the computer took the keys. Compare the money with your bank statement.</li></ul>
<p class="sign"><span>Read by</span><span>Date</span></p></section></main></body></html>`;
}

const CSS = `
:root{--ink:#16201c;--soft:#56625d;--line:#c5cdc9;--voice:#1a3fb0;color-scheme:light}*{box-sizing:border-box}
body{margin:0;background:#f3f5f4;color:var(--ink);font:16px/1.45 "Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif}
main{max-width:820px;margin:28px auto;background:#fff;padding:44px 52px;border:1px solid var(--line)}
h1{font-size:29px;line-height:1.15;letter-spacing:-.015em;margin:0 0 8px;max-width:24ch;font-weight:650}h2{font-size:19px;margin:26px 0 6px;font-weight:650;break-after:avoid}
p{margin:0 0 8px}.sub,small{color:var(--soft)}.sub{font-size:15px}small{font-size:13.5px}.kind{border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:8px 0;font-size:15px;margin-top:14px}
q{color:var(--voice);font-family:"Iowan Old Style",Palatino,"Palatino Linotype",Georgia,serif;font-size:1.06em;quotes:"“" "”"}q.plain{color:inherit;font:inherit}
table{width:100%;border-collapse:collapse}th,td{text-align:left;vertical-align:top;padding:7px 14px 7px 0;border-bottom:1px solid var(--line)}th{font-size:13.5px;color:var(--soft);font-weight:550}tr{break-inside:avoid}thead{display:table-header-group}
.id{color:var(--soft);font-size:13.5px;width:38px;padding-top:9px}tfoot td{font-weight:650;border-bottom:0}.date{display:block}.text{white-space:pre-line;display:inline-block;margin-top:3px}
ul{margin:0;padding-left:20px}li{margin-bottom:4px}.keep{break-inside:avoid}.sign{display:grid;grid-template-columns:2fr 1fr;gap:30px;margin-top:46px}.sign span{border-top:1px solid var(--ink);padding-top:4px;font-size:13.5px;color:var(--soft)}
@media(max-width:640px){main{margin:0;padding:26px 18px;border:0}th,td{padding-right:8px}}
@page{margin:16mm 15mm}@media print{body{background:#fff;font-size:10.5pt}main{margin:0;padding:0;border:0;max-width:none}h1{font-size:20pt}h2{font-size:13pt}small,th,.id{font-size:9pt}}
`;

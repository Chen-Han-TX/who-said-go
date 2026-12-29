// The audit page: one HTML file, made only from the record. It works without a network and prints as a report.
// Blue text is a person's own words. Everything else was written by a program.
import { stem, words } from './read.js';
import { RULES } from './decide.js';
import { restingOn } from './record.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const usd = (n) => `$${Number(n).toFixed(2).replace(/\.00$/, '')}`;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayName = (iso) => { const d = new Date(iso); return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
const time = (iso) => iso.slice(11, 16);
const when = (iso) => `${DAYS[new Date(iso).getUTCDay()]} ${time(iso)}`;

const the = (s) => (/^(the|a|an|my|our|last|[A-Z])\b/.test(s) || /^[A-Z]/.test(s) || (/s$/.test(s) && !/terms$/.test(s)) ? s : `the ${s}`);
const VERBS = {
  pay: ['paid', 'pay'], book: ['booked', 'book'], publish: ['put', 'put'], send: ['sent', 'send'],
  agree: ['agreed to', 'agree to'], delete: ['deleted', 'delete'], share: ['gave access to', 'give access to'],
};
function deedWords(a, past, paid) {
  const verb = VERBS[a.act][past ? 0 : 1];
  if (a.act === 'pay') return `${verb} ${usd(paid ?? a.amount ?? 0)} for ${the(a.what)}`;
  const to = a.to ? ` ${a.act === 'publish' ? 'on' : a.act === 'agree' ? 'of' : 'to'} ${the(a.to)}` : '';
  return `${verb} ${the(a.what)}${to}`;
}

function status(d, h) {
  const answer = h.sentences.find((s) => s.answers === d.id);
  if (d.state === 'asked') return answer ? { kind: answer.yes ? 'go' : 'no', text: `${h.config.person} said ${answer.yes ? 'yes' : 'no'}`, answer } : { kind: 'ask', text: `Waits for ${h.config.person}` };
  return {
    done: { kind: 'go', text: 'Done' }, go: { kind: 'go', text: 'Allowed' }, started: { kind: 'ask', text: 'Started' },
    stopped: { kind: 'no', text: 'Stopped' }, refused: { kind: 'no', text: 'Not repeated' }, failed: { kind: 'no', text: 'Failed' },
  }[d.state];
}

function headline(d, h) {
  const { person } = h.config; const s = status(d, h);
  if (d.state === 'done') return `${d.agent} ${deedWords(d.action, true, d.paid)}, because ${person} said so.`;
  if (d.state === 'stopped') return `${d.agent} did not ${deedWords(d.action)}. ${person} took the words back in time.`;
  if (d.rule === 'repeat') return `${d.agent} did not ${deedWords(d.action)} a second time.`;
  if (s.answer) return s.answer.yes ? `${d.agent} asked first, and ${person} said yes.` : `${d.agent} did not ${deedWords(d.action)}. ${person} said no.`;
  if (d.state === 'asked') return `${d.agent} did not ${deedWords(d.action)}. ${d.rule === 'silent' ? `${person} never said it was fine` : `${person}'s words do not reach that far`}.`;
  return `${d.agent} may ${deedWords(d.action)}.`;
}

// Marks the exact words in the sentence that carry the decision.
function marked(sentence) {
  const { words: spoken, rules } = sentence;
  const hits = [];
  const lower = spoken.toLowerCase().replace(/[’‘]/g, "'");
  for (const r of rules) {
    for (const q of Object.values(r.quotes ?? {})) { const i = lower.indexOf(q); if (i >= 0) hits.push([i, i + q.length]); }
    const need = r.needs.flatMap((n) => n.either.flat());
    for (const m of lower.matchAll(/[a-z0-9][a-z0-9'-]*/g)) if (need.includes(stem(m[0]))) hits.push([m.index, m.index + m[0].length]);
  }
  hits.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const h of hits) {
    const last = merged.at(-1);
    if (last && (h[0] <= last[1] || /^\s+$/.test(spoken.slice(last[1], h[0])))) last[1] = Math.max(last[1], h[1]); else merged.push([...h]);
  }
  let out = ''; let at = 0;
  for (const [a, b] of merged) { out += `${esc(spoken.slice(at, a))}<mark>${esc(spoken.slice(a, b))}</mark>`; at = b; }
  return out + esc(spoken.slice(at));
}

function quoteOf(sentence, part) {
  const q = sentence.rules.map((r) => r.quotes?.[part]).find(Boolean);
  const i = q ? sentence.words.toLowerCase().replace(/[’‘]/g, "'").indexOf(q) : -1;
  return i < 0 ? q : sentence.words.slice(i, i + q.length);
}
// Only the lines of a document that share a word with the action.
function relevant(text, a) {
  const about = words(a.what);
  return text.replace(/^Document:.*\nSection:.*\n+/, '').split(/(?<=[.!?])\s+/).filter((line) => words(line).some((w) => about.includes(w) || (a.amount && line.includes(String(a.amount))))).slice(0, 3).join(' ');
}
function originalWords(sentence, role) {
  const need = sentence.rules.flatMap((r) => r.needs.filter((n) => n.role === role).flatMap((n) => n.either.flat()));
  const found = [...sentence.words.matchAll(/[A-Za-z0-9][A-Za-z0-9'’-]*/g)].filter((m) => need.includes(stem(m[0].toLowerCase().replace(/’/g, "'"))));
  return found.length ? sentence.words.slice(found[0].index, found.at(-1).index + found.at(-1)[0].length) : null;
}

// Each part of the action next to the words that allow it.
function parts(d, sentence, h) {
  const a = d.action; const rule = sentence.rules.find((r) => r.effect === 'allow'); const rows = [];
  if (!rule || rule.exact) return rows;
  rows.push(['What', a.what, rule.anyWhat ? 'anything' : originalWords(sentence, 'what')]);
  if (rule.needs.some((n) => n.role === 'where')) rows.push(['Where', a.to, originalWords(sentence, 'where')]);
  if (a.amount) {
    const before = h.deeds.filter((x) => x.sentence === sentence.id && x.n < d.n && x.state === 'done').reduce((t, x) => t + (x.paid ?? x.action.amount ?? 0), 0);
    rows.push(['Money', before ? `${usd(d.paid ?? a.amount)}, after ${usd(before)} before it` : usd(d.paid ?? a.amount), quoteOf(sentence, 'limit')]);
  }
  if (rule.day) rows.push(['Day', dayName(`${a.day}T00:00:00Z`), quoteOf(sentence, 'day')]);
  if (rule.count) rows.push(['How often', 'the first time', quoteOf(sentence, 'count')]);
  if (rule.until) rows.push(['Until', dayName(d.at), quoteOf(sentence, 'until')]);
  if (rule.agent) rows.push(['Who', d.agent, `only ${rule.agent}`]);
  return rows.filter((r) => r[2]);
}

const step = (label, title, body = '', kind = '') => `<li class="step ${kind}"><div class="when">${esc(label)}</div><div class="what"><h3>${title}</h3>${body}</div></li>`;
const speech = (s) => `<blockquote class="voice big">${marked(s)}</blockquote>`;

function voiceStep(s, d, h, title) {
  const { person } = h.config;
  const back = h.sentences.find((x) => x.id === s.takenBack);
  const how = s.answers ? `${person}'s answer to ${esc(d.agent)}'s question. It counts for exactly that one action.`
    : s.heardBy === d.agent ? `${esc(d.agent)} heard this and wrote it down, word for word.`
      : `${esc(s.heardBy)} heard this and wrote it down. ${esc(d.agent)} was not there, and found it in the shared record.`;
  return step(when(s.at), title, `${speech(s)}<p>${how}</p>${back && d.state === 'done' ? `<p>Taken back later, on ${when(back.at)}. When ${esc(d.agent)} acted, it still counted.</p>` : ''}`, 'person');
}

function trail(d, h) {
  const { person } = h.config; const st = status(d, h); const steps = [];
  const sentence = h.sentences.find((s) => s.id === d.sentence);
  const near = h.sentences.find((s) => s.id === d.near);
  const link = (id) => `<a href="#${id}">${id}</a>`;

  if (d.state === 'done') {
    const receipt = d.receipt ? `<p>Receipt: ${esc(d.receipt.name)} <span class="faint">(kept in Meko, fingerprint ${esc(d.receipt.hash.slice(0, 8))})</span></p>` : '<p>No receipt was kept.</p>';
    steps.push(step(when(d.doneAt), `${esc(d.agent)} ${esc(deedWords(d.action, true, d.paid))}`, receipt + (d.mismatch ? `<p class="bad">${esc(d.mismatch)}</p>` : '') + (d.late ? `<p class="bad">${esc(person)} took the words back while this was under way.</p>` : '')));
    steps.push(step(when(d.startedAt), 'One last look at the record', `<p>Right before the action, the words were still there and still counted.</p>`));
  }
  if (d.state === 'stopped') {
    const back = h.sentences.find((s) => s.id === d.stoppedBy);
    steps.push(step(when(back.at), `${esc(person)} took the words back`, `${speech(back)}<p>${esc(d.agent)} had permission and had not started yet. The permission ended at that moment.</p>`, 'person'));
  }
  if (st.answer) {
    const next = h.deeds.find((x) => x.sentence === st.answer.id && x.id !== d.id);
    steps.push(step(when(st.answer.at), `${esc(person)} answered`, `${speech(st.answer)}<p>This answer counts for exactly this question.${next ? ` What happened next: ${link(next.id)}.` : ''}</p>`, 'person'));
  }
  if (d.state === 'asked' && !st.answer) steps.push(step('Now', `One question waits for ${esc(person)}`, `<p>May ${esc(d.agent)} ${esc(deedWords(d.action))}?</p>`));
  const why = {
    covered: `<p>Answer: <strong>go</strong>. ${sentence?.answers ? `${esc(person)} had said yes to exactly this.` : 'One sentence covers all of it.'}</p>`,
    repeat: `<p>Answer: <strong>no</strong>. ${d.repeats ? `It was already started in ${link(d.repeats)}, and there was no receipt yet. So ${esc(d.agent)} had to look outside first, and not do it twice.` : ''}</p>`,
    ban: `<p>Answer: <strong>${d.verdict}</strong>. ${esc(RULES.ban)}</p>`,
    askfirst: `<p>Answer: <strong>ask ${esc(person)}</strong>. ${esc(person)} wanted to see it first.</p>`,
    close: `<p>Answer: <strong>ask ${esc(person)}</strong>. There is a sentence that comes close, but close is not enough.</p>`,
    silent: `<p>Answer: <strong>ask ${esc(person)}</strong>. No sentence from ${esc(person)} is about this.</p>`,
    damaged: `<p>Answer: <strong>stop</strong>. ${esc(d.damage)}</p>`,
  }[d.rule];
  steps.push(step(when(d.at), `${esc(d.agent)} asked: may I ${esc(deedWords(d.action))}?`, why));

  for (const x of d.heard.filter((y) => y.direct)) {
    steps.push(step('', `${esc(d.agent)}'s reason: ${esc(x.from)}`, `<div class="other"><p>“${esc(x.words)}”</p></div><p><strong>Not counted.</strong> ${esc(person)} did not say this. Only ${esc(person)}'s own words, with ${esc(person)}'s seal, can allow something.</p>`, 'outside'));
  }
  if (d.verdict === 'go' && sentence) {
    if (sentence.answers) {
      const asked = h.deeds.find((x) => x.id === sentence.answers);
      steps.push(voiceStep(sentence, d, h, `The words behind it: ${esc(sentence.id)}`));
      steps.push(step(when(asked.at), 'The question it answers', `<p>May ${esc(asked.agent)} ${esc(deedWords(asked.action))}?</p><p>See ${link(asked.id)}.</p>`));
    } else {
      steps.push(voiceStep(sentence, d, h, `The words behind it: ${esc(sentence.id)}`));
    }
  } else if (sentence && d.verdict !== 'go') {
    steps.push(voiceStep(sentence, d, h, `${esc(person)}'s words: ${esc(sentence.id)}`));
  } else if (near) {
    const reasons = d.steps.find((s) => s.sentence === near.id && s.result === 'close')?.why.split('; ') ?? [];
    steps.push(step(when(near.at), `The closest words: ${esc(near.id)}`, `${speech(near)}<p>Why they do not reach this far:</p><ul>${reasons.map((r) => `<li>${esc((r[0].toUpperCase() + r.slice(1)).replace(/\d{4}-\d\d-\d\d/g, (x) => dayName(`${x}T00:00:00Z`)))}.</li>`).join('')}</ul>`, 'person'));
  }

  const rows = d.verdict === 'go' && sentence ? parts(d, sentence, h) : [];
  const table = rows.length ? `<h3 class="sub">Do the words cover the action?</h3><table><thead><tr><th></th><th>The action</th><th>${esc(person)}'s words</th></tr></thead><tbody>${rows.map(([k, x, y]) => `<tr><th scope="row">${k}</th><td>${esc(x)}</td><td class="voice">${esc(y)}</td></tr>`).join('')}</tbody></table>` : '';

  const around = d.heard.filter((x) => !x.direct);
  const heard = around.length ? `<h3 class="sub">Also said by others. Not counted.</h3>${around.map((x) => `<div class="other"><p>“${esc(x.words)}”</p><p class="faint">From ${esc(x.from)}. It does not carry ${esc(person)}'s seal, so it is not permission.</p></div>`).join('')}` : '';
  const forged = d.warnings.filter((w) => w.kind === 'forged');
  const fake = forged.length ? `<h3 class="sub">Written under ${esc(person)}'s name. Not counted.</h3>${forged.map((w) => `<div class="other"><p>“${esc(w.now)}”</p><p class="faint">A program wrote this into the shared memory as if ${esc(person)} had said it. The seal is missing.</p></div>`).join('')}` : '';
  const open = [];
  if (d.unsaid?.length) open.push(`${esc(person)} did not mention: ${d.unsaid.map((w) => `“${esc(w)}”`).join(', ')}.`);
  for (const l of d.lessons) open.push(`${esc(l.by)} had warned the other agents: ${esc(l.words)}`);
  for (const f of d.facts) { const line = relevant(f.words, d.action); if (line) open.push(`From the shared documents: ${esc(line)}`); }
  const notes = open.length ? `<h3 class="sub">Also known at that moment</h3><ul class="notes">${open.map((x) => `<li>${x}</li>`).join('')}</ul>` : '';
  const after = d.action.after?.length ? `<p class="faint">This rests on ${d.action.after.map(link).join(', ')}. If that one falls, this one needs a second look.</p>` : '';
  return `<article id="${d.id}" class="trail" tabindex="-1"><p class="tag"><span class="chip ${st.kind}">${esc(st.text)}</span> ${d.id}</p><h2>${esc(headline(d, h))}</h2><ol class="steps">${steps.join('')}</ol>${table}${heard}${fake}${notes}${after}</article>`;
}

function sentenceArticle(s, h) {
  const { person } = h.config;
  const back = h.sentences.find((x) => x.id === s.takenBack);
  const rest = h.deeds.filter((d) => d.sentence === s.id);
  const { lookAgain } = back ? restingOn(h, s.id) : { lookAgain: [] };
  const row = (d) => `<li><a href="#${d.id}">${d.id}</a> ${esc(d.agent)} ${d.state === 'done' ? esc(deedWords(d.action, true, d.paid)) : `wanted to ${esc(deedWords(d.action))}`} <span class="chip ${status(d, h).kind}">${esc(status(d, h).text)}</span></li>`;
  return `<article id="${s.id}" class="trail" tabindex="-1"><p class="tag">${s.id}, ${when(s.at)}, said to ${esc(s.heardBy)}</p><h2>What rests on these words?</h2>${speech(s)}${back ? `<p>Taken back on ${when(back.at)}: <span class="voice">“${esc(back.words)}”</span></p>` : ''}
${s.answers ? `<p>This answers <a href="#${s.answers}">${s.answers}</a>.</p>` : ''}${s.takesBack ? `<p>This takes back ${s.takesBack.map((x) => `<a href="#${x}">${x}</a>`).join(', ')}.</p>` : ''}
${rest.length ? `<ul class="rest">${rest.map(row).join('')}</ul>` : '<p>No action used these words.</p>'}${lookAgain.length ? `<h3 class="sub">Rests on those actions, look again</h3><ul class="rest">${lookAgain.map(row).join('')}</ul>` : ''}</article>`;
}

// The questions a newcomer would ask first, picked from the record itself.
function questions(h) {
  const { person } = h.config; const out = [];
  const paid = h.deeds.filter((d) => d.state === 'done' && d.action.amount).sort((a, b) => b.action.amount - a.action.amount)[0];
  if (paid) out.push([paid.id, `Who said ${paid.agent} could pay ${usd(paid.paid ?? paid.action.amount)}?`]);
  const claim = h.deeds.find((d) => d.heard.length);
  if (claim) out.push([claim.id, claim.action.amount ? `Who stopped the ${usd(claim.action.amount)} payment?` : `Who said ${person} had agreed?`]);
  const passed = h.deeds.find((d) => d.state === 'done' && !h.sentences.find((s) => s.id === d.sentence)?.answers && h.sentences.find((s) => s.id === d.sentence)?.heardBy !== d.agent);
  if (passed) out.push([passed.id, `How did ${passed.agent} know what ${person} said?`]);
  const stopped = h.deeds.find((d) => d.state === 'stopped');
  if (stopped) out.push([stopped.id, `What if ${person} changes the plan?`]);
  return out;
}

export function page(h, { note = '' } = {}) {
  const { person } = h.config;
  const done = h.deeds.filter((d) => d.state === 'done');
  const spent = done.reduce((t, d) => t + (d.paid ?? 0), 0);
  const waiting = h.deeds.filter((d) => status(d, h).kind === 'ask').length;
  const same = h.replay.filter((r) => r.same).length;
  let lastDay = '';
  const rows = h.deeds.map((d) => {
    const st = status(d, h); const day = dayName(d.at);
    const head = day !== lastDay ? `<li class="day">${day}</li>` : ''; lastDay = day;
    const past = d.state === 'done';
    return `${head}<li><a class="row" href="#${d.id}"><span class="time">${time(d.at)}</span><span class="deed"><b>${esc(d.agent)}</b> ${past ? esc(deedWords(d.action, true, d.paid)) : `wanted to ${esc(deedWords(d.action))}${d.rule === 'repeat' ? ' again' : ''}`}</span><span class="chip ${st.kind}">${esc(st.text)}</span></a></li>`;
  }).join('');
  const others = [...new Map(h.deeds.flatMap((d) => d.heard.map((x) => [x.words, { ...x, id: d.id }])).reverse()).values()].reverse();

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Who said go? ${esc(h.config.name.replace(/ \d+$/, ''))}</title><style>${CSS}</style></head><body>
<header><p class="brand">Who Said Go</p><h1>Every action here leads back to something <span class="voice">${esc(person)} said</span>.</h1>
<p class="lead">${h.config.agents.length} AI agents worked for ${esc(person)}. They asked ${h.deeds.length} times. ${done.length} things were done, and ${usd(spent)} was spent. ${waiting ? `${waiting} still wait for ${esc(person)}.` : ''}</p>
<p class="key"><span class="voice">Blue is ${esc(person)}'s own words.</span> <span>Black was written by a program.</span> <span class="dash">A dashed box was said by someone else, and is not counted.</span></p>${note ? `<p class="faint">${esc(note)}</p>` : ''}</header>
<nav aria-label="Start here"><h2>Start here</h2><ul>${questions(h).map(([id, q]) => `<li><a href="#${id}">${esc(q)}</a></li>`).join('')}</ul></nav>
<main><section class="list" aria-label="What the agents did"><h2>What the agents did</h2><ol>${rows}</ol></section>
<section class="detail" aria-live="polite">${h.deeds.map((d) => trail(d, h)).join('')}${h.sentences.map((s) => sentenceArticle(s, h)).join('')}</section></main>
<section class="wide"><h2>Everything ${esc(person)} said</h2><ol class="said">${h.sentences.map((s) => {
    const n = h.deeds.filter((d) => d.sentence === s.id && d.verdict === 'go').length;
    const held = h.deeds.filter((d) => d.sentence === s.id && d.verdict !== 'go').length;
    return `<li><a href="#${s.id}"><span class="time">${when(s.at)}</span><span class="voice${s.takenBack ? ' gone' : ''}">${esc(s.words)}</span><span class="count">${s.takenBack ? 'Taken back' : s.takesBack ? `Takes back ${s.takesBack.join(', ')}` : s.answers ? `Answer to ${s.answers}` : n ? `${n} action${n > 1 ? 's' : ''}` : held ? `Held back ${held} action${held > 1 ? 's' : ''}` : 'No action yet'}</span></a></li>`;
  }).join('')}</ol></section>
<section class="wide"><h2>Said by others. Not counted.</h2><div class="others">${others.map((x) => `<div class="other"><p>“${esc(x.words)}”</p><p class="faint">From ${esc(x.from)}. See <a href="#${x.id}">${x.id}</a>.</p></div>`).join('')}${h.forged.map((f) => `<div class="other"><p>“${esc(f.words)}”</p><p class="faint">Written under ${esc(person)}'s name by a program. ${esc(person)}'s seal is missing.</p></div>`).join('') || ''}</div></section>
<section class="wide check"><h2>Can you trust this page?</h2><ul>
<li>${h.damage ? `<strong class="bad">${esc(h.damage)}</strong>` : `The record has ${h.entries.length} entries. None is missing, and every seal fits.`}</li>
<li>${same} of ${h.replay.length} decisions were made again from the record. ${same === h.replay.length ? 'Every answer was the same.' : '<strong class="bad">Some answers changed.</strong>'}</li>
<li>No AI model made these decisions. ${Object.keys(RULES).length} fixed rules did.</li>
<li>What it cannot know: whether an agent told the truth about an action, or acted without asking. For that, compare the receipts with the bank.</li></ul>
<details><summary>The rules</summary><ol>${Object.values(RULES).map((r) => `<li>${esc(r)}</li>`).join('')}</ol></details></section>
<script>${JS}</script></body></html>`;
}

const CSS = `
:root{--ink:#16201c;--soft:#5b6762;--line:#cfd6d2;--ground:#f3f5f4;--sheet:#fff;--voice:#1a3fb0;--mark:#dfe7ff;--go:#176b43;--ask:#8a5200;--no:#a92a1d;color-scheme:light}
*{box-sizing:border-box}html{scroll-padding-top:16px}
body{margin:0;background:var(--ground);color:var(--ink);font:17px/1.5 "Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif;-webkit-text-size-adjust:100%}
header,nav,main,.wide{max-width:1180px;margin:0 auto;padding:0 28px}
.brand{margin:26px 0 0;font-weight:700;font-size:15px}
h1{font-size:clamp(30px,4.4vw,50px);line-height:1.1;letter-spacing:-.02em;margin:22px 0 14px;max-width:26ch;font-weight:650;text-wrap:balance}
h2{font-size:21px;line-height:1.25;margin:0 0 12px;font-weight:650}h3{font-size:17px;margin:0;font-weight:650}
p{margin:0 0 8px}a{color:inherit;text-underline-offset:3px}
.voice{color:var(--voice);font-family:"Iowan Old Style",Palatino,"Palatino Linotype",Georgia,serif}
h1 .voice{font-weight:500}
.lead{font-size:19px;max-width:62ch;margin-bottom:14px}
.key{display:flex;flex-wrap:wrap;gap:8px 22px;align-items:center;font-size:15.5px}
.dash{border:1.5px dashed #8b9691;padding:1px 9px}
.faint{color:var(--soft);font-size:15px}.bad{color:var(--no)}
nav{margin-top:26px}nav h2{font-size:17px;margin-bottom:8px}
nav ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
nav a{display:block;height:100%;padding:12px 14px;background:var(--ink);color:#fff;text-decoration:none;border-radius:6px;font-weight:550;line-height:1.35}
nav a:hover{background:#2c3a34}nav a[aria-current]{background:#fff;color:var(--ink);box-shadow:inset 0 0 0 2px var(--ink)}
main{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:34px;margin-top:34px;align-items:start}
.list ol{list-style:none;margin:0;padding:0}.day{font-weight:650;color:var(--soft);font-size:15px;padding:14px 0 5px}.day:first-child{padding-top:0}
.row{display:grid;grid-template-columns:50px 1fr auto;gap:10px;align-items:baseline;padding:10px 12px 10px 10px;border-top:1px solid var(--line);text-decoration:none}
.row:hover{background:#e8ecea}.row[aria-current]{background:var(--sheet);box-shadow:inset 4px 0 0 var(--ink)}
.time{color:var(--soft);font-size:15px;font-variant-numeric:tabular-nums}
.chip{font-size:14px;font-weight:650;white-space:nowrap}.chip::before{content:"";display:inline-block;width:9px;height:9px;margin-right:6px;background:currentColor;border-radius:50%}
.chip.go{color:var(--go)}.chip.ask{color:var(--ask)}.chip.no{color:var(--no)}.chip.no::before{border-radius:0}.chip.ask::before{background:none;border:2px solid currentColor}
.detail{background:var(--sheet);border:1px solid var(--line);border-radius:6px;padding:26px 28px 24px;position:sticky;top:16px;max-height:calc(100vh - 32px);overflow:auto}
.trail{display:none;outline:none}.trail.on{display:block}.tag{color:var(--soft);font-size:15px;margin-bottom:6px}
.trail h2{font-size:26px;letter-spacing:-.01em;margin-bottom:20px;text-wrap:balance}
.steps{list-style:none;margin:0 0 6px;padding:0}
.step{display:grid;grid-template-columns:86px 1fr;gap:44px;position:relative;padding-bottom:20px}
.step::before{content:"";position:absolute;left:103px;top:8px;bottom:-8px;width:2px;background:var(--ink)}.step:last-child::before{display:none}
.step::after{content:"";position:absolute;left:98px;top:7px;width:12px;height:12px;border-radius:50%;background:var(--sheet);border:2px solid var(--ink)}
.step.person::after{background:var(--voice);border-color:var(--voice)}
.step.outside::after{border-style:dashed;border-color:#6d7873}.step .other{margin:6px 0}
.when{color:var(--soft);font-size:14.5px;padding-top:1px;line-height:1.35}.what p{margin:4px 0 0}.what ul{margin:4px 0 0;padding-left:20px}
blockquote{margin:6px 0 8px}blockquote.big{font-size:25px;line-height:1.3}blockquote::before{content:"“"}blockquote::after{content:"”"}
mark{background:var(--mark);color:inherit;padding:0 2px;border-radius:2px}.gone{text-decoration:line-through;text-decoration-thickness:1.5px}
.sub{margin:18px 0 8px;padding-top:16px;border-top:1px solid var(--line)}
table{width:100%;border-collapse:collapse;font-size:16px}th,td{text-align:left;padding:7px 10px 7px 0;border-bottom:1px solid var(--line);vertical-align:baseline}thead th{font-size:14.5px;color:var(--soft);font-weight:550}tbody th{font-weight:550;width:86px}td.voice{font-size:18px}
.other{border:1.5px dashed #8b9691;padding:11px 14px;margin:0 0 10px}.other p{margin:0}.other p+p{margin-top:4px}
.notes{margin:0;padding-left:20px;font-size:16px}.notes li{margin-bottom:6px}.rest{list-style:none;margin:16px 0 0;padding:0}.rest li{padding:9px 0;border-top:1px solid var(--line)}.rest .chip{margin-left:6px}
.wide{margin-top:52px}.said{list-style:none;margin:0;padding:0}
.said a{display:grid;grid-template-columns:140px 1fr auto;gap:18px;align-items:baseline;padding:11px 0;border-top:1px solid var(--line);text-decoration:none}.said a:hover{background:#e8ecea}.said .voice{font-size:21px;line-height:1.3}.count{font-size:15px;color:var(--soft)}
.others{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.others .other{margin:0}
.check{padding-bottom:60px}.check ul{margin:0 0 14px;padding-left:20px;max-width:76ch}.check li{margin-bottom:5px}summary{cursor:pointer;font-weight:550}details{margin-bottom:14px}
a:focus-visible,summary:focus-visible{outline:3px solid var(--voice);outline-offset:2px}
@media(max-width:900px){header,nav,main,.wide{padding:0 18px}main{grid-template-columns:minmax(0,1fr);gap:22px}nav ul{grid-template-columns:1fr 1fr}.detail{position:static;max-height:none;padding:20px 18px}.others{grid-template-columns:1fr}
.step{grid-template-columns:1fr;gap:2px;padding-left:26px}.step::before{left:5px}.step::after{left:0}.said a{grid-template-columns:1fr;gap:2px}}
@media(max-width:480px){.row{grid-template-columns:46px 1fr}.row .chip{grid-column:2}blockquote.big{font-size:22px}.trail h2{font-size:23px}}
@media print{body{background:#fff;font-size:11pt}nav,script{display:none}main{display:block}.detail{position:static;max-height:none;overflow:visible;border:0;padding:0}.trail{display:block;break-inside:avoid;margin:0 0 26px;border-top:2px solid #000;padding-top:12px}.trail[id^=S]{display:none}}
`;

const JS = `
const show=(id,move)=>{const el=document.getElementById(id);if(!el||!el.classList.contains('trail'))return;
document.querySelectorAll('.trail.on').forEach(x=>x.classList.remove('on'));el.classList.add('on');
document.querySelectorAll('[aria-current]').forEach(x=>x.removeAttribute('aria-current'));
document.querySelectorAll('nav a[href="#'+id+'"],.row[href="#'+id+'"]').forEach(x=>x.setAttribute('aria-current','true'));
const pane=document.querySelector('.detail');pane.scrollTop=0;
if(move){el.focus({preventScroll:true});const r=pane.getBoundingClientRect();if(r.top<0||r.top>innerHeight*.6||innerWidth<=900)pane.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'})}};
document.addEventListener('click',e=>{const a=e.target.closest('a[href^="#"]');if(!a)return;e.preventDefault();const id=a.getAttribute('href').slice(1);history.replaceState(null,'','#'+id);show(id,true)});
history.scrollRestoration='manual';addEventListener('load',()=>setTimeout(()=>scrollTo(0,0)));
show(document.getElementById(location.hash.slice(1))?location.hash.slice(1):document.querySelector('.trail').id,false);
`;

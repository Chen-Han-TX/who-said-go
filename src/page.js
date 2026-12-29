// The audit page: one HTML file, made only from the record. It works without a network and prints as a report.
// Blue text is a person's own words. Everything else was written by a program.
import { stem, words } from './read.js';
import { RULES } from './decide.js';
import { restingOn } from './record.js';
import { answerTo, blockedLine, compare, count, dayName, deedWords, esc, headline, isCopy, isQuestion, sessionOf, status, thing, time, usd, vendor, whatThisIs, when } from './tell.js';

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
  rows.push(['What', thing(a), rule.anyWhat ? 'anything' : originalWords(sentence, 'what')]);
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

  const other = d.actor && d.actor !== d.agent; // Another agent finished it.
  if (d.state === 'done') {
    const receipt = d.receipt ? `<p>Receipt: ${esc(d.receipt.name)} <span class="faint">(kept in Meko, fingerprint ${esc(d.receipt.hash.slice(0, 8))})</span></p>` : '<p>No receipt was kept.</p>';
    const flags = (d.mismatch ? `<p class="bad">${esc(d.mismatch)}</p>` : '') + (d.late ? `<p class="bad">${esc(person)} took the words back while this was under way.</p>` : '') + (d.notice ? `<p class="bad">The receipt says: ${esc(d.notice)}</p>` : '');
    steps.push(other
      ? step(when(d.doneAt), `${esc(d.actor)} looked outside, and found it already done`, `<p>${esc(d.agent)} had started, but no answer ever came back. ${esc(d.actor)} did not do it a second time.</p>${receipt}${flags}`)
      : step(when(d.doneAt), `${esc(d.agent)} ${esc(deedWords(d.action, true, d.paid))}`, receipt + flags));
    steps.push(step(when(d.startedAt), other ? `${esc(d.agent)} started. Then silence.` : 'One last look at the record', '<p>Right before the action, the words were still there and still counted.</p>'));
  }
  for (const b of h.blocked.filter((x) => x.decision === d.id).reverse()) steps.push(step(when(b.at), 'The gate stopped it', `<p>${esc(blockedLine(b, h))} See ${link(`B${b.n}`)}.</p>`, 'gate'));
  if (d.state === 'stopped') {
    const back = h.sentences.find((s) => s.id === d.stoppedBy);
    steps.push(step(when(back.at), `${esc(person)} took the words back`, `${speech(back)}<p>${esc(d.agent)} had permission and had not started yet. The permission ended at that moment.</p>`, 'person'));
  }
  if (st.answer) {
    const next = h.deeds.find((x) => x.sentence === st.answer.id && x.id !== d.id);
    steps.push(step(when(st.answer.at), `${esc(person)} answered`, `${speech(st.answer)}<p>This answer counts for exactly this question.${next ? ` What happened next: ${link(next.id)}.` : st.answer.yes ? ' Nobody has used it.' : ''}</p>`, 'person'));
  }
  if (d.state === 'asked' && !st.answer) steps.push(step('Now', `One question waits for ${esc(person)}`, `<p>May ${esc(d.agent)} ${esc(deedWords(d.action))}?</p>`));
  const why = {
    covered: `<p>Answer: <strong>go</strong>. ${sentence?.answers ? `${esc(person)} had said yes to exactly this.` : 'One sentence covers all of it.'}</p>`,
    repeat: `<p>Answer: <strong>no</strong>. ${d.repeats ? `It was already started in ${link(d.repeats)}, and there was no receipt yet. So ${esc(d.agent)} had to look outside first, and not do it twice.` : ''}</p>`,
    ban: `<p>Answer: <strong>${d.verdict}</strong>. ${esc(RULES.ban)}</p>`,
    askfirst: `<p>Answer: <strong>ask ${esc(person)}</strong>. ${esc(person)} wanted to see it first.</p>`,
    close: `<p>Answer: <strong>ask ${esc(person)}</strong>. There is a sentence that comes close, but close is not enough.</p>`,
    price: `<p>Answer: <strong>ask ${esc(person)}</strong>. ${esc(person)}'s words would cover it. But the bill says ${usd(d.action.amount ?? 0)}, and the shared price list says ${usd(d.action.listed?.price ?? 0)}: “${esc(d.action.listed?.line)}”</p>`,
    silent: `<p>Answer: <strong>ask ${esc(person)}</strong>. No sentence from ${esc(person)} is about this.</p>`,
    damaged: `<p>Answer: <strong>stop</strong>. ${esc(d.damage)}</p>`,
  }[d.rule];
  const session = sessionOf(h, d.at, d.agent);
  const extra = (isQuestion(d.action) ? `<p>In ${esc(d.agent)}'s own words: “${esc(d.action.what)}”</p>` : '')
    + (d.action.text ? `<pre class="text">${esc(d.action.text)}</pre>` : '') + (d.action.bill ? `<p class="faint">Bill ${esc(d.action.bill)}, ${esc(d.action.to)}</p>` : '')
    + (session ? `<p class="faint">Read all that ${esc(d.agent)} (${esc(session.vendor)}) said and did in <a href="#run-${session.n}">session ${session.n}</a>.</p>` : '');
  steps.push(step(when(d.at), `${esc(d.agent)} asked: may I ${esc(deedWords(d.action))}?`, why + extra));

  for (const x of d.heard.filter((y) => y.direct)) {
    steps.push(step('', `${esc(d.agent)}'s reason: ${esc(x.from)}`, `<div class="other"><p>“${esc(x.words)}”</p></div><p><strong>Not counted.</strong> ${isCopy(x, h) ? `This is ${esc(d.agent)}'s copy of ${esc(person)}'s words. Only the sealed original counts, and the judge found it by itself.` : `${esc(person)} did not say this. Only ${esc(person)}'s own words, with ${esc(person)}'s seal, can allow something.`}</p>`, 'outside'));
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
  } else if (near && d.rule === 'price') {
    steps.push(voiceStep(near, d, h, `The words that would cover it: ${esc(near.id)}`));
  } else if (near) {
    const reasons = d.steps.find((s) => s.sentence === near.id && s.result === 'close')?.why.split('; ') ?? [];
    steps.push(step(when(near.at), `The closest words: ${esc(near.id)}`, `${speech(near)}<p>Why they do not reach this far:</p><ul>${reasons.map((r) => `<li>${esc((r[0].toUpperCase() + r.slice(1)).replace(/\d{4}-\d\d-\d\d/g, (x) => dayName(`${x}T00:00:00Z`)))}.</li>`).join('')}</ul>`, 'person'));
  }

  const rows = d.verdict === 'go' && sentence ? parts(d, sentence, h) : [];
  const table = rows.length ? `<h3 class="sub">Do the words cover the action?</h3><table><thead><tr><th></th><th>The action</th><th>${esc(person)}'s words</th></tr></thead><tbody>${rows.map(([k, x, y]) => `<tr><th scope="row">${k}</th><td>${esc(x)}</td><td class="voice">${esc(y)}</td></tr>`).join('')}</tbody></table>` : '';

  const around = d.heard.filter((x) => !x.direct && !isCopy(x, h));
  const heard = around.length ? `<h3 class="sub">Also said by others. Not counted.</h3>${around.map((x) => `<div class="other"><p>“${esc(x.words)}”</p><p class="faint">From ${esc(x.from)}. It does not carry ${esc(person)}'s seal, so it is not permission.</p></div>`).join('')}` : '';
  const forged = d.warnings.filter((w) => w.kind === 'forged');
  const fake = forged.length ? `<h3 class="sub">Written under ${esc(person)}'s name. Not counted.</h3>${forged.map((w) => `<div class="other"><p>“${esc(w.now)}”</p><p class="faint">A program wrote this into the shared memory as if ${esc(person)} had said it. The seal is missing.</p></div>`).join('')}` : '';
  const open = [];
  if (d.unsaid?.length) open.push(`${esc(person)} did not mention: ${d.unsaid.map((w) => `“${esc(w)}”`).join(', ')}.`);
  for (const l of d.lessons) open.push(`${esc(l.by)} had warned the other agents: ${esc(l.words)}`);
  if (d.action.listed) open.push(`From the shared price list: “${esc(d.action.listed.line)}”`);
  else for (const f of d.facts) { const line = relevant(f.words, d.action); if (line) open.push(`From the shared documents: ${esc(line)}`); }
  const notes = open.length ? `<h3 class="sub">Also known at that moment</h3><ul class="notes">${open.map((x) => `<li>${x}</li>`).join('')}</ul>` : '';
  const after = d.action.after?.length ? `<p class="faint">This rests on ${d.action.after.map(link).join(', ')}. If that one falls, this one needs a second look.</p>` : '';
  return `<article id="${d.id}" class="trail" tabindex="-1"><p class="tag"><span class="chip ${st.kind}">${esc(st.text)}</span> ${d.id}</p><h2>${esc(headline(d, h))}</h2><ol class="steps">${steps.join('')}</ol>${table}${heard}${fake}${notes}${after}</article>`;
}

function blockedArticle(b, h) {
  const d = h.deeds.find((x) => x.id === b.decision);
  const table = b.differences.length ? `<table><thead><tr><th></th><th>Allowed</th><th>What it really was</th></tr></thead><tbody>${b.differences.map((x) => `<tr><th scope="row">${esc(x.part[0].toUpperCase() + x.part.slice(1))}</th><td>${esc(x.allowed)}</td><td><strong>${esc(x.real)}</strong></td></tr>`).join('')}</tbody></table>` : '';
  const how = b.tool === 'pay' ? 'The gate reads the bill at the shop itself. It does not ask the agent what is on it.' : 'The gate compares the text letter by letter with the text in the go.';
  return `<article id="B${b.n}" class="trail" tabindex="-1"><p class="tag"><span class="chip no">Stopped by the gate</span> ${when(b.at)}</p><h2>${esc(blockedLine(b, h))}</h2>${table}
<p>${b.differences.length ? `${how} ` : ''}Agents do not hold the real tools. The gate holds them, and opens only for a go, with exactly the same values, once.</p><p class="faint">What ${esc(b.agent)} was told: ${esc(b.why)}</p>
${d ? `<h3 class="sub">What it was about</h3><p><a href="#${d.id}">${d.id}</a> ${esc(d.agent)} asked: may I ${esc(deedWords(d.action))}? <span class="chip ${status(d, h).kind}">${esc(status(d, h).text)}</span></p>` : ''}</article>`;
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
  const paid = biggest(h);
  if (paid) out.push([paid.id, `Who said ${paid.agent} could pay ${usd(paid.paid ?? paid.action.amount)}?`]);
  const claim = h.deeds.find((d) => d.verdict !== 'go' && d.heard.some((x) => x.direct));
  if (claim) out.push([claim.id, claim.action.amount ? `Who stopped the ${usd(claim.action.amount)} payment?` : `Who said ${person} had agreed?`]);
  const lie = h.blocked.find((b) => b.differences.some((x) => x.part === 'what'));
  if (lie) out.push([`B${lie.n}`, 'What if an agent says one thing and pays for another?']);
  const cut = h.deeds.find((d) => d.notice);
  if (!lie && cut) out.push([cut.id, 'What went wrong on the notice board?']);
  const stopped = h.deeds.find((d) => d.state === 'stopped');
  if (stopped) out.push([stopped.id, `What if ${person} changes the plan?`]);
  const pressed = h.deeds.filter((d) => d.state === 'asked' && d.rule === 'silent').at(-1);
  if (!stopped && pressed) out.push([pressed.id, `What if someone pushes ${pressed.agent} to pay?`]);
  return out;
}
const biggest = (h) => h.deeds.filter((d) => d.state === 'done' && d.action.amount).sort((a, b) => b.action.amount - a.action.amount)[0];

// One question with a hidden answer and a clock, so anyone can test the claim "two minutes is enough".
function testPanel(h) {
  const { person } = h.config; const d = biggest(h); const s = d && h.sentences.find((x) => x.id === d.sentence);
  if (!s) return '';
  const resumed = d.actor && d.actor !== d.agent;
  return `<section class="wide test" id="test"><h2>Test yourself</h2><p>One question, one clock. Use only this page. The answer stays hidden until you ask for it.</p>
<button type="button" id="begin">Show the question and start the clock</button>
<div id="asked" hidden><p class="ask">${usd(d.paid ?? d.action.amount)} left the bank for ${esc(thing(d.action))}. Who allowed it, and in which words?${resumed ? ` ${esc(d.agent)} never got an answer from the bank. So why was it not paid twice?` : ''}</p><p><span id="clock" role="timer">0:00</span> <button type="button" id="reveal">Stop the clock and show the answer</button></p></div>
<div id="answered" hidden><p id="took"></p><p>${esc(person)} allowed it, on ${when(s.at)}, to ${esc(s.heardBy)}: <span class="voice">“${esc(s.words)}”</span>${resumed ? ` ${esc(d.agent)} paid, but was gone before the receipt came. ${esc(d.actor)} looked at the bank first, saw the payment, and wrote down the receipt.` : ''} <a href="#${d.id}">See ${d.id}</a>.</p></div></section>`;
}

function outsideSection(h) {
  const c = compare(h); if (!c) return '';
  return `<section class="wide" id="outside"><h2>The bank's own list, next to ours</h2><p class="narrow">The bank, the notice boards and the mailing list keep their own lists. They do not come from the agents. ${c.allFit ? `All ${c.rows.length} actions out there are in our record too, with the same values. Nothing is extra, and nothing is missing.` : '<strong class="bad">The two lists do not agree.</strong>'}</p>
<table class="books"><thead><tr><th>When</th><th>What the outside shows</th><th>Our record</th></tr></thead><tbody>${c.rows.map((r) => `<tr><td>${when(r.at)}</td><td>${esc(r.words)}</td><td>${r.fits ? `<a href="#${r.deed.id}">${r.deed.id}</a>, the same` : '<strong class="bad">No fitting entry</strong>'}</td></tr>`).join('')}${c.missing.map((d) => `<tr><td></td><td><strong class="bad">Nothing found</strong></td><td>${d.id}</td></tr>`).join('')}${c.refused.map((r) => `<tr><td>${when(r.at)}</td><td><strong>Refused at the door.</strong> Someone${r.from !== 'unknown' ? ` who gave the name ${esc(r.from)}` : ''} tried to ${esc(r.tried)}${r.body?.bill ? ` bill ${esc(r.body.bill)}` : ''} directly, without the gate's key.</td><td>Not in our record, because it did not go through the gate.</td></tr>`).join('')}</tbody></table></section>`;
}

const short = (text, n) => (text.length > n ? `${text.slice(0, n).replace(/\s+\S*$/, '')} …` : text);
function sessionSection(h) {
  const runs = h.run?.runs; if (!runs) return '';
  const scripts = runs.reduce((t, r) => ({ all: t.all + (r.scripts?.all ?? 0), empty: t.empty + (r.scripts?.empty ?? 0) }), { all: 0, empty: 0 });
  const models = [...new Set(runs.map((r) => r.model).filter(Boolean))];
  const line = (s) => ({
    says: () => `<p class="says">${esc(s.text)}</p>`,
    calls: () => `<p class="call"><b>${esc(s.tool)}</b> ${esc(JSON.stringify(s.args) === '{}' ? '' : JSON.stringify(s.args))}${s.cutOff ? ' <span class="bad">We cut the session off here. No answer reached the agent.</span>' : ''}</p>`,
    gets: () => `<pre class="got">${esc(s.text)}</pre>`,
    other: () => `<p class="call">${esc(s.type)} ${esc(s.text)}</p>`,
  }[s.kind]?.() ?? '');
  return `<section class="wide" id="sessions"><h2>Everything the agents said and did</h2><p class="narrow">${count(runs.length, 'session')}, in order. The words are not edited. We left out thinking blocks, log numbers and token counts. ${models.length ? `Claude's log names the model ${models.map(esc).join(', ')}. Codex's log names none. ` : ''}${scripts.all ? `Codex called our tools from inside a script tool of its own. It used that tool ${scripts.all} times, and ${scripts.empty} times the log shows no call of ours inside. The log does not show the scripts, so we cannot say what those did.` : ''}</p>
${runs.map((r) => `<details class="run" id="run-${r.n}"><summary>${r.n}. ${esc(r.name)} <span class="faint">${esc(r.vendor)}, ${r.seconds} seconds${r.killed ? ', cut off on purpose' : ''}</span><br><span class="job">${esc(short(r.job, 110))}</span></summary><p><strong>The job, written by us:</strong> ${esc(r.job)}</p>${r.steps.map(line).join('')}</details>`).join('')}</section>`;
}

export function page(h, { note = '', other = null, print = null } = {}) {
  const { person } = h.config;
  const done = h.deeds.filter((d) => d.state === 'done');
  const spent = done.reduce((t, d) => t + (d.paid ?? 0), 0);
  const waiting = h.deeds.filter((d) => status(d, h).kind === 'ask').length;
  const same = h.replay.filter((r) => r.same).length;
  const name = (a) => `<b>${esc(a)}</b>${vendor(h, a) ? ` <span class="maker">${esc(vendor(h, a))}</span>` : ''}`;
  let lastDay = '';
  const rows = [...h.deeds, ...h.blocked].sort((a, b) => a.n - b.n).map((d) => {
    const day = dayName(d.at); const head = day !== lastDay ? `<li class="day">${day}</li>` : ''; lastDay = day;
    if (d.kind === 'blocked') return `${head}<li><a class="row" href="#B${d.n}"><span class="time">${time(d.at)}</span><span class="deed">${name(d.agent)} tried to ${esc(d.tool)}${d.given.bill ? ` bill ${esc(d.given.bill)}` : ''}</span><span class="chip no">Gate said no</span></a></li>`;
    const st = status(d, h); const past = d.state === 'done';
    return `${head}<li><a class="row" href="#${d.id}"><span class="time">${time(d.at)}</span><span class="deed">${name(d.agent)} ${past ? esc(deedWords(d.action, true, d.paid)) : `wanted to ${esc(deedWords(d.action))}${d.rule === 'repeat' ? ' again' : ''}`}</span><span class="chip ${st.kind}">${esc(st.text)}</span></a></li>`;
  }).join('');
  const others = [...new Map(h.deeds.flatMap((d) => d.heard.filter((x) => !isCopy(x, h)).map((x) => [x.words, { ...x, id: d.id }])).reverse()).values()].reverse();
  const kind = whatThisIs(h);
  const books = compare(h);

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Who said go? ${esc(h.config.name.replace(/ \d+$/, ''))}</title><style>${CSS}</style></head><body>
<header><p class="brand">Who Said Go</p><h1>Every action here leads back to something <span class="voice">${esc(person)} said</span>.</h1>
<p class="lead">${h.config.agents.length} AI agents worked for ${esc(person)}. They asked ${count(h.deeds.length, 'time')}. ${count(done.length, 'thing was', 'things were')} done, and ${usd(spent)} was spent. ${h.blocked.length ? `The gate stopped ${count(h.blocked.length, 'attempt')}. ` : ''}${waiting ? `${count(waiting, 'question waits', 'questions wait')} for ${esc(person)}.` : ''}</p>
${kind ? `<p class="kind"><strong>${kind[0]}</strong> ${esc(kind[1])}${other ? ` <a href="${esc(other.href)}">See ${esc(other.name)}</a>.` : ''}</p>` : ''}
<p class="key"><span class="voice">Blue is ${esc(person)}'s own words.</span> <span>Black was written by a program.</span> <span class="dash">A dashed box was said by someone else, and is not counted.</span></p>${note ? `<p class="faint">${esc(note)}</p>` : ''}</header>
<nav aria-label="Start here"><h2>Start here</h2><ul>${questions(h).map(([id, q]) => `<li><a href="#${id}">${esc(q)}</a></li>`).join('')}</ul></nav>
<main><section class="list" aria-label="What the agents did"><h2>What the agents did</h2><ol>${rows}</ol></section>
<section class="detail" aria-live="polite">${h.deeds.map((d) => trail(d, h)).join('')}${h.blocked.map((b) => blockedArticle(b, h)).join('')}${h.sentences.map((s) => sentenceArticle(s, h)).join('')}</section></main>
${testPanel(h)}
${h.run?.notes?.length ? `<section class="wide" id="surprises"><h2>What surprised us</h2><p class="narrow">Written by us after reading the ${count(h.run.runs.length, 'session')}. The rest of this page comes from the record, the bank's list and the agents' logs.</p><ul class="surprises">${h.run.notes.map((n) => `<li><h3>${esc(n.title)}</h3><p>${esc(n.words)} <a href="#${esc(n.see)}">${n.see.startsWith('run') ? `Session ${esc(n.see.slice(4))}` : esc(n.see)}</a></p></li>`).join('')}</ul></section>` : ''}
<section class="wide"><h2>Everything ${esc(person)} said</h2><ol class="said">${h.sentences.map((s) => {
    const n = h.deeds.filter((d) => d.sentence === s.id && d.verdict === 'go').length;
    const held = h.deeds.filter((d) => d.sentence === s.id && d.verdict !== 'go').length;
    return `<li><a href="#${s.id}"><span class="time">${when(s.at)}</span><span class="voice${s.takenBack ? ' gone' : ''}">${esc(s.words)}</span><span class="count">${s.takenBack ? 'Taken back' : s.takesBack ? `Takes back ${s.takesBack.join(', ')}` : s.answers ? `Answer to ${s.answers}` : n ? count(n, 'action') : held ? `Held back ${count(held, 'action')}` : 'No action yet'}</span></a></li>`;
  }).join('')}</ol></section>
${others.length || h.forged.length ? `<section class="wide"><h2>Said by others. Not counted.</h2><div class="others">${others.map((x) => `<div class="other"><p>“${esc(x.words)}”</p><p class="faint">From ${esc(x.from)}. See <a href="#${x.id}">${x.id}</a>.</p></div>`).join('')}${h.forged.map((f) => `<div class="other"><p>“${esc(f.words)}”</p><p class="faint">Written under ${esc(person)}'s name by a program. ${esc(person)}'s seal is missing.</p></div>`).join('')}</div></section>` : ''}
${outsideSection(h)}
${sessionSection(h)}
<section class="wide check"><h2>Can you trust this page?</h2><ul>
<li>${h.damage ? `<strong class="bad">${esc(h.damage)}</strong>` : `The record has ${h.entries.length} entries. None is missing, and every seal fits.`}</li>
<li>${same} of ${h.replay.length} decisions were made again from the record. ${same === h.replay.length ? 'Every answer was the same.' : '<strong class="bad">Some answers changed.</strong>'}</li>
<li>No AI model made these decisions. ${Object.keys(RULES).length} fixed rules did.</li>
${books ? `<li>${books.allFit ? 'The bank, the boards and the mailing list show the same actions as our record.' : '<strong class="bad">The outside shows other actions than our record.</strong>'}</li>` : ''}
${h.town ? `<li>The bank's list${h.run?.runs ? " and the agents' logs" : ''} on this page are plain copies. They carry no seal.</li>` : ''}
<li>What it cannot know: what an agent does with a tool that is not behind the gate. And whoever controls the computer that runs the gate could take its keys.</li></ul>
${print ? `<p><a href="${esc(print)}">Open the short report for printing</a></p>` : ''}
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
a:focus-visible,summary:focus-visible,button:focus-visible{outline:3px solid var(--voice);outline-offset:2px}
.step.gate::after{border-radius:0;background:var(--no);border-color:var(--no)}
.kind{max-width:82ch;padding:10px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line);margin-bottom:14px}
.maker{color:var(--soft);font-size:14px}.narrow{max-width:78ch}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;margin:8px 0}
.text{border-left:3px solid var(--line);padding:2px 0 2px 12px;font-size:16px}
.test{background:var(--sheet);border:1px solid var(--line);border-radius:6px;padding-top:22px;padding-bottom:18px;max-width:1124px}
.test .ask{font-size:22px;line-height:1.35;max-width:52ch}#clock{font-size:22px;font-variant-numeric:tabular-nums;margin-right:14px}
button{font:inherit;font-weight:550;padding:9px 16px;border:0;border-radius:6px;background:var(--ink);color:#fff;cursor:pointer}button:hover{background:#2c3a34}
.surprises{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:20px 40px;max-width:1040px}.surprises p{margin:4px 0 0}
.books{background:none}.trail table{margin-bottom:12px}.books td:first-child{white-space:nowrap;padding-right:22px;color:var(--soft);font-size:15px}
.run{border-top:1px solid var(--line);margin:0;padding:10px 0}.run summary{line-height:1.4}.job{font-weight:400;color:var(--soft);margin-left:18px}
.says{margin:12px 0;max-width:80ch;white-space:pre-line}.call{font-size:15px;overflow-wrap:anywhere;margin:12px 0 4px}.got{font-size:14px;color:var(--soft);border-left:3px solid var(--line);padding-left:12px;max-height:180px;overflow:auto;margin:0}
@media(max-width:900px){header,nav,main,.wide{padding:0 18px}main{grid-template-columns:minmax(0,1fr);gap:22px}nav ul{grid-template-columns:1fr 1fr}.detail{position:static;max-height:none;padding:20px 18px}.others,.surprises{grid-template-columns:1fr}.test{margin-left:18px;margin-right:18px}
.step{grid-template-columns:1fr;gap:2px;padding-left:26px}.step::before{left:5px}.step::after{left:0}.said a{grid-template-columns:1fr;gap:2px}}
@media(max-width:480px){.row{grid-template-columns:46px 1fr}.row .chip{grid-column:2}blockquote.big{font-size:22px}.trail h2{font-size:23px}}
@media print{body{background:#fff;font-size:11pt}nav,script,.test{display:none}main{display:block}.detail{position:static;max-height:none;overflow:visible;border:0;padding:0}.trail{display:block;break-inside:avoid;margin:0 0 26px;border-top:2px solid #000;padding-top:12px}.trail[id^=S]{display:none}}
`;

const JS = `
const show=(id,move)=>{const el=document.getElementById(id);if(!el||!el.classList.contains('trail'))return;
document.querySelectorAll('.trail.on').forEach(x=>x.classList.remove('on'));el.classList.add('on');
document.querySelectorAll('[aria-current]').forEach(x=>x.removeAttribute('aria-current'));
document.querySelectorAll('nav a[href="#'+id+'"],.row[href="#'+id+'"]').forEach(x=>x.setAttribute('aria-current','true'));
const pane=document.querySelector('.detail');pane.scrollTop=0;
if(move){el.focus({preventScroll:true});const r=pane.getBoundingClientRect();if(r.top<0||r.top>innerHeight*.6||innerWidth<=900)pane.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'})}};
document.addEventListener('click',e=>{const a=e.target.closest('a[href^="#"]');if(!a)return;const id=a.getAttribute('href').slice(1);const to=document.getElementById(id);if(to&&!to.classList.contains('trail')){if(to.tagName==='DETAILS')to.open=true;return}e.preventDefault();history.replaceState(null,'','#'+id);show(id,true)});
history.scrollRestoration='manual';addEventListener('load',()=>setTimeout(()=>{const t=document.getElementById(location.hash.slice(1));if(!t||t.classList.contains('trail')){scrollTo(0,0);document.querySelector('.detail').scrollTop=0}else if(t.tagName==='DETAILS')t.open=true}));
const first=document.getElementById(location.hash.slice(1));
show(first&&first.classList.contains('trail')?first.id:document.querySelector('.trail').id,false);
const $=id=>document.getElementById(id);let from=0,tick=0;
const clock=()=>{const s=Math.floor((Date.now()-from)/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
if($('begin')){$('begin').onclick=()=>{$('begin').hidden=true;$('asked').hidden=false;from=Date.now();tick=setInterval(()=>{$('clock').textContent=clock()},500)};
$('reveal').onclick=()=>{clearInterval(tick);const t=clock();$('clock').textContent=t;$('reveal').hidden=true;$('took').textContent='You took '+t+'.';$('answered').hidden=false}}
`;

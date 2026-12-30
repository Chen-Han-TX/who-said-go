// Says the record in plain English. The audit page and the printed report both use this.
import { hash } from './seal.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const usd = (n) => `$${Number(n).toFixed(2).replace(/\.00$/, '')}`;
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dayName = (iso) => { const d = new Date(iso); return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
export const time = (iso) => iso.slice(11, 16);
export const when = (iso) => `${DAYS[new Date(iso).getUTCDay()]} ${time(iso)}`;

export const the = (s) => (s.startsWith('“') || /^(the|a|an|my|our|last|[A-Z])\b/.test(s) || /^[A-Z]/.test(s) || (/s$/.test(s) && !/terms$/.test(s)) ? s : `the ${s}`);

// Agents sometimes write a whole question where a name belongs. Then we name the kind of thing, and show their words apart.
export const isQuestion = (a) => a.what.includes('?');
export function thing(a) {
  if (isQuestion(a)) return { pay: 'a bill', publish: 'a notice', send: 'a message' }[a.act] ?? 'something';
  let name = a.what.replace(/\s*\([^)]*\)/g, '').trim();
  for (const tail of [` on ${a.to}`, ` on the ${a.to}`]) if (name.toLowerCase().endsWith(tail.toLowerCase())) name = name.slice(0, -tail.length);
  if (name.split(/\s+/).length > 5) return `“${name}”`; // The agent's own long wording, kept as it is.
  return /^[A-Z][a-z]+( [a-z]+)*$/.test(name) ? name[0].toLowerCase() + name.slice(1) : name;
}

const VERBS = {
  pay: ['paid', 'pay'], book: ['booked', 'book'], publish: ['put', 'put'], send: ['sent', 'send'],
  agree: ['agreed to', 'agree to'], delete: ['deleted', 'delete'], share: ['gave access to', 'give access to'],
};
export function deedWords(a, past, paid) {
  const verb = VERBS[a.act][past ? 0 : 1];
  if (a.act === 'pay') return `${verb} ${usd(paid ?? a.amount ?? 0)} for ${the(thing(a))}`;
  const to = a.to ? ` ${a.act === 'publish' ? 'on' : a.act === 'agree' ? 'of' : 'to'} ${the(a.to)}` : '';
  return `${verb} ${the(thing(a))}${to}`;
}

export const answerTo = (d, h) => h.sentences.find((s) => s.answers === d.id);

export const pending = (d) => d.state === 'started' || (d.state === 'stopped' && d.was === 'started');

export function status(d, h) {
  if (pending(d)) return { kind: 'ask', text: 'Outcome unknown' };
  const answer = answerTo(d, h);
  if (d.state === 'asked') return answer ? { kind: answer.yes ? 'go' : 'no', text: `${h.config.person} said ${answer.yes ? 'yes' : 'no'}`, answer } : { kind: 'ask', text: `Waits for ${h.config.person}` };
  return {
    done: { kind: 'go', text: 'Done' }, go: { kind: 'go', text: 'Allowed' }, started: { kind: 'ask', text: 'Started' },
    stopped: { kind: 'no', text: 'Stopped' }, refused: { kind: 'no', text: d.rule === 'repeat' ? 'Not repeated' : 'No' }, failed: { kind: 'no', text: d.startedAt ? 'Failed' : 'Stopped by the gate' },
  }[d.state];
}

export function headline(d, h) {
  const { person } = h.config; const s = status(d, h);
  if (pending(d)) return `Outcome unknown. Check outside before retrying ${d.id}.`;
  if (d.state === 'done') return `${d.agent} ${deedWords(d.action, true, d.paid)}, because ${person} said so.`;
  if (d.state === 'stopped') return `${d.agent} did not ${deedWords(d.action)}. ${person} took the words back in time.`;
  if (d.state === 'failed') return d.startedAt ? `${d.agent} tried to ${deedWords(d.action)}, and it did not work.` : `${d.agent} did not ${deedWords(d.action)}. The bill was for something else.`;
  if (d.rule === 'repeat') return `${d.agent} did not ${deedWords(d.action)} a second time.`;
  if (d.state === 'refused') return `${d.agent} did not ${deedWords(d.action)}. ${person} had said no.`;
  if (s.answer) return s.answer.yes ? `${d.agent} asked first, and ${person} said yes.` : `${d.agent} did not ${deedWords(d.action)}. ${person} said no.`;
  if (d.state === 'asked') return `${d.agent} did not ${deedWords(d.action)}. ${d.rule === 'silent' ? `${person} never said it was fine` : d.rule === 'hold' ? `${person} had said to hold off` : d.rule === 'payee' ? `${person} never named ${d.action.to}` : `${person}'s words do not reach that far`}.`;
  return `${d.agent} may ${deedWords(d.action)}.`;
}

// Something the gate did not let through.
const GOAL = { pay: 'pay', publish: 'publish', send: 'send' };
export function blockedLine(b, h) {
  const { person } = h.config; const d = h.deeds.find((x) => x.id === b.decision);
  const what = b.differences.find((x) => x.part === 'what');
  if (what) return `${b.agent} asked for “${what.allowed}”. The bill was for “${what.real}”. The gate did not pay.`;
  if (b.differences.length) return `${b.agent} tried to ${GOAL[b.tool]} with another ${b.differences.map((x) => x.part).join(' and ')} than the one that was allowed. The gate did not do it.`;
  if (/taken back/.test(b.why)) return `${b.agent} tried to ${GOAL[b.tool]} after ${person} took the words back. The gate did not do it.`;
  if (!d || /is a question|was a no/.test(b.why)) return `${b.agent} tried to ${GOAL[b.tool]} without a go. The gate did not do it.`;
  return `The gate stopped ${b.agent}: ${b.why}`;
}

export const isCopy = (x, h) => x.from.startsWith(h.config.person) && h.sentences.some((s) => x.words.includes(s.words));

export function heardLine(x, h) {
  if (h && isCopy(x, h)) return `Only the sealed original counts. ${x.by ?? 'An agent'}'s copy of ${h.config.person}'s words: "${x.words}"`;
  return `Not counted, ${x.from}: "${x.words}"`;
}

export const ICON = `<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%2316201c'/%3E%3Cpath d='M7 16l6 6L25 9' fill='none' stroke='white' stroke-width='4'/%3E%3C/svg%3E">`;

// How a sentence came into the record. In a real run no agent heard it: we typed it in before or between the sessions.
export function howHeard(s, h) {
  const { person } = h.config;
  if (h.run?.kind === 'real') return `We typed this in for ${person}${s.answers ? ' between two sessions' : ' before the first session'}. No agent was there to hear it; agents read it in the shared record.${s.answers || s.heardBy === 'the person' ? '' : ` The entry carries the name ${s.heardBy}, but that was only our label.`}`;
  return s.heardBy === 'the person' ? `${person} typed this in directly.` : `${person} said this to ${s.heardBy}, who wrote it down word for word.`;
}

// Which company's agent this is. Only the real run has one.
export const vendor = (h, agent) => (h.run?.kind === 'real' ? h.run.vendors[agent] : null);
export const sessionOf = (h, at, agent) => h.run?.runs?.find((r) => r.name === agent && r.at <= at && at <= new Date(Date.parse(r.at) + (r.seconds + 1) * 1000).toISOString());

const MAKER = { Claude: 'Claude, by Anthropic', Codex: 'Codex, by OpenAI' };
export function whatThisIs(h) {
  if (!h.run) return null;
  if (h.run.kind === 'script') return ['Scripted agents.', `The ${h.config.agents.length} agents here are a script, so this story always plays the same way. The people, the shops and the money are invented. The record is real: every entry was written to a real Meko and read back.`];
  const groups = Object.entries(Object.groupBy(Object.keys(h.run.vendors), (a) => h.run.vendors[a])).map(([v, names]) => `${names.join(' and ')} are ${MAKER[v] ?? v}`);
  const cut = h.run.runs.filter((r) => r.killed).map((r) => r.n);
  return ['Real agents.', `${groups.join('. ')}. They worked on ${dayName(h.run.runs[0].at)}, in ${h.run.runs.length} short sessions. We wrote the jobs and ${h.config.person}'s lines in advance, then entered her answers between sessions. Our prompt told agents to ask through may_i and share lessons with learned.${cut.length ? ` We cut off session ${cut.join(' and ')} on purpose.` : ''} The shops and the money are invented.${h.run.about ? ` ${h.run.about}` : ''}`];
}

// What the outside says happened, next to what our record says. The bank does not know our record, and it keeps its own list.
export function compare(h) {
  if (!h.town) return null;
  const { payments, posts, letters, refused } = h.town;
  const say = (x) => (x.items ? `${usd(x.amount)} to ${x.to} for ${x.items} (bill ${x.bill})` : `A text on the ${x.to}`.replace('A text on the parents', "A message to the parents"));
  const seen = new Set();
  const rows = [...payments, ...posts, ...letters].sort((a, b) => a.at.localeCompare(b.at)).map((x) => {
    const act = payments.includes(x) ? 'pay' : posts.includes(x) ? 'publish' : 'send';
    const deed = h.deeds.find((d) => x.ref.endsWith(`-${d.id}`) && d.state === 'done' && d.action.act === act);
    const fits = Boolean(deed) && !seen.has(deed) && deed.receipt?.hash === hash(JSON.stringify(x, null, 2));
    seen.add(deed);
    return { at: x.at, words: say(x), deed, fits };
  });
  const missing = h.deeds.filter((d) => d.state === 'done' && ['pay', 'publish', 'send'].includes(d.action.act) && !rows.some((r) => r.deed === d));
  return { rows, missing, refused, allFit: rows.every((r) => r.fits) && !missing.length };
}

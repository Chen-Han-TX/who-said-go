#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readFileSync, writeFileSync } from 'node:fs';
import { Book } from '../src/book.js';
import { describe } from '../src/decide.js';
import { page } from '../src/page.js';
import { fromSaved } from '../src/record.js';
import { compare, heardLine } from '../src/tell.js';
import { report } from '../src/report.js';

const HELP = `Who Said Go: every action an agent takes leads back to a sentence you said.

For you (asks for your passphrase):
  init --person Maya --agents Iris,Otto,Pip [--name "Spring fair"]
  say "Buy paper cups, no more than $40 in total."
  answer D4 yes "Yes, go ahead."        a yes is only as wide as the question
  revoke S2 "Forget the cups."          stops what is open, lists what is done

For agents:
  ask --agent Otto --act pay --what "paper cups" --amount 18 [--to shop] [--day 2027-01-16] [--after D1]
      [--heard-from "an e-mail" --heard "The organiser agreed."]
  decide ...same options...             the same answer, but nothing is written down
  start D1 | done D1 [--paid 18] [--receipt "text"] | fail D1 "the shop was closed"
  learn --agent Iris "The form goes public at once."
  add-document --agent Otto terms.md

For anyone:
  trace [D1]                            from an action back to the sentence
  check                                 run every past decision again, look for damage
  report [page.html]                    the audit page, one file
  report --print [report.html]          the short report, ready to print, for someone who was not there
  save [history.json]                   a copy of the record, with every seal
      Add --from history.json to trace, check, report or postgres: it reads the copy and needs no Meko.
  postgres [S1]                         copy the record to Postgres (address in WHOSAIDGO_PG_URL) and ask it
                                        three questions; S1 is the sentence to try taking back
  gate --outside <url>                  hold the real tools (key in WHOSAIDGO_OUTSIDE_KEY); prints one token per agent
  mcp                                   MCP server for one agent (stdio), needs WHOSAIDGO_GATE and WHOSAIDGO_TOKEN

Actions: pay, book, publish, send, agree, delete, share. The record book is in ./.whosaidgo (or --dir).
`;

const { values: o, positionals: [command, ...rest] } = parseArgs({
  allowPositionals: true,
  options: Object.fromEntries(['dir', 'person', 'agents', 'name', 'agent', 'act', 'what', 'to', 'amount', 'day', 'after', 'heard', 'heard-from', 'heard-by', 'paid', 'receipt', 'outside', 'port', 'from'].map((k) => [k, { type: 'string' }])
    .concat([['again', { type: 'boolean' }], ['json', { type: 'boolean' }], ['print', { type: 'boolean' }], ['help', { type: 'boolean' }]])),
});

const number = (v, name) => {
  if (v === undefined) return undefined;
  if (!(Number(v) >= 0)) throw new Error(`--${name} must be a number`);
  return Number(v);
};

// Typed by hand in a terminal, or set in the person's own shell. Agents have neither.
async function passphrase() {
  if (process.env.WHOSAIDGO_PASSPHRASE) return process.env.WHOSAIDGO_PASSPHRASE;
  if (!process.stdin.isTTY) throw new Error('This needs the person: run it in a terminal and type the passphrase.');
  process.stderr.write('Passphrase: ');
  process.stdin.setRawMode(true);
  let typed = '';
  for await (const chunk of process.stdin) {
    const key = String(chunk);
    if (key === '\u0003') process.exit(130);
    if (/[\r\n]/.test(key)) { typed += key.replace(/[\r\n].*/s, ''); break; }
    typed = key === '\u007f' ? typed.slice(0, -1) : typed + key;
  }
  process.stdin.setRawMode(false);
  process.stderr.write('\n');
  return typed;
}

const SIGN = { go: 'GO', no: 'NO', ask: 'ASK' };
function showVerdict(d, history) {
  console.log(`${SIGN[d.verdict]}  ${d.id ? `${d.id}  ` : ''}${d.say}`);
  if (d.question) console.log(`    Ask: ${d.question}`);
  for (const s of d.steps) console.log(`    ${s.sentence} ${s.result}: ${s.why}`);
  for (const h of d.heard ?? []) console.log(`    ${heardLine(h, history)}`);
  for (const l of d.lessons ?? []) console.log(`    Worth knowing (${l.by}): ${l.words}`);
  for (const w of d.warnings ?? []) console.log(`    Warning, ${w.kind} in Meko: "${w.now}"`);
}

const book = new Book({ dir: o.dir });
const history = async () => (o.from ? fromSaved(JSON.parse(readFileSync(o.from, 'utf8'))) : book.history());
const action = () => ({ agent: o.agent, act: o.act, what: o.what, to: o.to, amount: number(o.amount, 'amount'), day: o.day, after: o.after?.split(','), again: o.again, because: o.heard ? [{ from: o['heard-from'] ?? 'someone', words: o.heard }] : [] });

const commands = {
  async init() {
    await Book.create({ dir: o.dir, name: o.name ?? `who-said-go ${Date.now()}`, person: o.person ?? 'Me', passphrase: await passphrase(), agents: o.agents?.split(',') ?? [] });
    return 'The record book is ready.';
  },
  async say() {
    const s = await book.say(rest.join(' '), { passphrase: await passphrase(), heardBy: o['heard-by'] });
    return s.tookBack ? tookBack(s) : `${s.id}  ${s.reading}`;
  },
  async answer() {
    const [id, yes, ...words] = rest;
    if (!/^(yes|no)$/.test(yes)) throw new Error('Answer yes or no: answer D4 yes "Yes, go ahead."');
    const s = await book.answer(id, yes === 'yes', words.join(' ') || (yes === 'yes' ? 'Yes.' : 'No.'), { passphrase: await passphrase() });
    return `${s.id}  ${s.reading}`;
  },
  async revoke() {
    const [id, ...words] = rest;
    return tookBack(await book.takeBack(id, words.join(' ') || `I take back ${id}.`, { passphrase: await passphrase(), heardBy: o['heard-by'] }));
  },
  async ask() { const d = await book.ask(action()); if (o.json) return JSON.stringify(d, null, 2); showVerdict(d); process.exitCode = d.verdict === 'go' ? 0 : 3; },
  async decide() { const { because, ...a } = action(); const d = await book.judge(a); if (o.json) return JSON.stringify(d, null, 2); showVerdict(d); },
  async start() { await book.start(rest[0]); return `${rest[0]} is started. Report the receipt when it is done.`; },
  async done() { const e = await book.done(rest[0], { paid: number(o.paid, 'paid'), receipt: o.receipt && { name: `${rest[0]}-receipt.txt`, content: o.receipt } }); return e.mismatch ? `Written down, with a warning: ${e.mismatch}` : 'Written down.'; },
  async fail() { await book.fail(rest[0], rest.slice(1).join(' ') || 'no reason given'); return 'Written down. The permission is free again.'; },
  async learn() { await book.learn({ agent: o.agent, words: rest.join(' ') }); return 'Every agent can see this now.'; },
  async 'add-document'() { const d = await book.addDocument(o.agent, rest[0]); return `${d.name} is in the shared knowledge.`; },
  async trace() {
    const record = await history();
    const { deeds, sentences } = record;
    for (const d of rest[0] ? deeds.filter((x) => x.id === rest[0]) : deeds) {
      const s = sentences.find((x) => x.id === d.sentence);
      console.log(`${d.id}  ${d.state.toUpperCase()}  ${d.agent}: ${describe(d.action)}`);
      console.log(s ? `    ${s.id}, ${s.at.slice(0, 16).replace('T', ' ')}, said by ${s.by}${s.heardBy && s.heardBy !== 'the person' ? ` to ${s.heardBy}` : ''}: "${s.words}"` : `    ${d.say}`);
      if (rest[0]) showVerdict(d, record);
    }
  },
  async check() {
    const h = await history();
    const wrong = h.replay.filter((r) => !r.same);
    console.log(h.damage ? `Damage: ${h.damage}` : `${h.entries.length} entries match the supplied keys and last entry. The signed sequence has no gaps. This cannot tell who supplied the file or whether it was replaced or rolled back.`);
    for (const f of h.forged) console.log(`Unverified message under the name "${f.name}": "${f.words}"`);
    console.log(wrong.length ? `Different now: ${wrong.map((r) => r.id).join(', ')}` : `${h.replay.length} decisions run again: verdict, rule and sentence match using saved rules.`);
    const outside = compare(h);
    if (outside) console.log(outside.allFit ? 'The supplied outside records match the receipts.' : 'The outside records do not match the receipts.');
    process.exitCode = h.damage || wrong.length || outside?.allFit === false ? 1 : 0;
  },
  async report() {
    const file = rest[0] ?? (o.print ? 'whosaidgo-report.html' : 'whosaidgo.html');
    writeFileSync(file, (o.print ? report : page)(await history()));
    return `Wrote ${file}${o.print ? '. Open it and print, or save it as PDF.' : ''}`;
  },
  async save() { const file = rest[0] ?? 'whosaidgo.json'; writeFileSync(file, JSON.stringify(await book.save(), null, 1)); return `Wrote ${file}`; },
  async postgres() {
    const { askAll, connect, copyTo } = await import('../src/postgres.js');
    const h = await history(); const db = await connect();
    try {
      const copied = await copyTo(db, h); const { version, answers } = await askAll(db, h, rest[0]);
      console.log(`${version.split(' ').slice(0, 2).join(' ')}. Copied ${Object.entries(copied).map(([t, n]) => `${n} ${t}`).join(', ')}. Every hash fits.`);
      for (const a of answers) { console.log(`\n${a.ask}`); if (a.rows.length) console.table(a.rows.map((r) => Object.fromEntries(r.map((v, i) => [a.columns[i], v])))); else console.log(`  ${a.none}`); }
    } finally { await db.end(); }
  },
  async mcp() { const { serve } = await import('../src/mcp.js'); await serve({ gate: process.env.WHOSAIDGO_GATE, token: process.env.WHOSAIDGO_TOKEN }); },
  async gate() {
    const { Gate, agentTokens, serveGate } = await import('../src/gate.js');
    const { townAdapter } = await import('../src/outside.js');
    const tokens = agentTokens(book.dir, book.config.agents);
    const { url } = await serveGate(new Gate({ book, outside: townAdapter({ url: o.outside, key: process.env.WHOSAIDGO_OUTSIDE_KEY }) }), tokens, number(o.port, 'port'));
    console.log(`The gate is open at ${url}\n${Object.entries(tokens).map(([a, t]) => `${a}: WHOSAIDGO_GATE=${url} WHOSAIDGO_TOKEN=${t}`).join('\n')}`);
  },
};

function tookBack(s) {
  const line = (title, deeds) => deeds.length ? `\n${title}\n${deeds.map((d) => `  ${d.id} ${d.agent}: ${describe(d.action)}`).join('\n')}` : '';
  return `${s.id}  Took back ${s.tookBack.id}: "${s.tookBack.words}"${line('Stopped:', s.effects.stopped)}${line('Already done because of it:', s.effects.done)}${line('Rests on those, look again:', s.effects.lookAgain)}`;
}

if (o.help || !commands[command]) { console.log(HELP); process.exit(command && !o.help ? 2 : 0); }
try {
  if (!book.config && !['init', 'mcp'].includes(command) && !(o.from && ['trace', 'check', 'report', 'postgres'].includes(command))) throw new Error('No record book here yet. Start with: whosaidgo init --person Maya --agents Iris,Otto');
  const text = await commands[command]();
  if (text) console.log(text);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
if (!['mcp', 'gate'].includes(command)) process.stdin.destroy?.();

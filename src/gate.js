// The gate. It alone holds the real tools, so asking is not optional: an agent has nothing else to act with.
// A tool runs only for a "go", only with exactly the same values, and only once.
import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TOOLS } from './tools.js';

const usd = (n) => `$${Number(n ?? 0).toFixed(2).replace(/\.00$/, '')}`;
const same = (a, b) => typeof a === 'string' && a.toLowerCase() === b?.toLowerCase();

export class Gate {
  constructor({ book, outside }) { this.book = book; this.outside = outside; }

  // Compares what was allowed with what would really happen. For a payment the bill is read from the shop, not from the agent.
  async differences(allowed, tool, given) {
    const out = []; let bill;
    const check = (name, was, is, ok) => { if (!ok) out.push({ part: name, allowed: was ?? 'nothing', real: is ?? 'nothing' }); };
    check('action', allowed.act, tool, allowed.act === tool);
    if (tool === 'pay') {
      bill = await this.outside.bill(given.bill);
      if (bill.currency !== undefined) check('currency', 'USD', bill.currency, bill.currency === 'USD');
      check('bill', allowed.bill, given.bill, allowed.bill === given.bill);
      check('what', allowed.what, bill.items, same(allowed.what, bill.items));
      check('payee', allowed.to, bill.from, same(allowed.to, bill.from));
      check('amount', usd(allowed.amount), usd(bill.amount), allowed.amount === bill.amount);
      if (bill.day || allowed.day) check('day', allowed.day, bill.day, allowed.day === bill.day);
    } else {
      check('place', allowed.to, given.to, allowed.to && allowed.to === given.to);
      check('text', allowed.text, given.text, allowed.text === given.text && Boolean(given.text));
    }
    return { differences: out, bill };
  }

  async act(agent, tool, given) {
    const { record } = await this.book.load();
    const deed = record.deeds.find((d) => d.id === given.decision);
    const stop = async (why, differences = []) => {
      await this.book.block({ agent, tool, decision: deed?.id ?? null, given, differences, why });
      return { ran: false, why };
    };
    if (!deed) return stop(given.decision ? `There is no decision ${given.decision}. Call may_i first.` : 'No decision was given. Call may_i first.');
    if (deed.agent !== agent) return stop(`${deed.id} was a go for ${deed.agent}, not for ${agent}.`);
    if (deed.state !== 'go') {
      const why = { asked: `${deed.id} is a question, not a go.`, refused: `${deed.id} was a no.`, stopped: `The words behind ${deed.id} were taken back.`, done: `${deed.id} is already done. A go works once.`, started: `${deed.id} was started and has no receipt. Use look_outside first.`, failed: `${deed.id} failed. Ask again.` }[deed.state];
      return stop(why);
    }
    if (['send', 'publish'].includes(tool) && !record.sentences.some((s) => s.id === deed.sentence && s.answers && s.yes)) {
      return stop('Ask for approval of the exact text first.');
    }
    let differences, bill;
    try { ({ differences, bill } = await this.differences(deed.action, tool, given)); } catch (e) { return stop(e.message); }
    if (differences.length) {
      // This bill will never fit this go. Close the go, so the money it held back is free again.
      if (tool === 'pay' && given.bill === deed.action.bill) await this.book.fail(deed.id, 'The bill is for something else.', agent);
      return stop(`This is not what ${deed.id} allows. ${differences.map((d) => `The ${d.part} allowed was "${d.allowed}", but really it is "${d.real}"`).join('. ')}.`, differences);
    }

    try { await this.book.start(deed.id, agent); } catch (e) { return stop(e.message); }
    try {
      return { ran: true, ...(await this.finish(agent, deed, await this.outside[tool](this.ref(deed), given, bill))) };
    } catch (e) {
      return { ran: 'not known', why: `No answer came back, so nobody knows if it went through. Do not try again. Call look_outside with ${deed.id}.` };
    }
  }

  ref(deed) { return `${this.book.config.datapack.slice(0, 8)}-${deed.id}`; }

  // The receipt is what the outside says, never what the agent says.
  async finish(agent, deed, result) {
    const receipt = { name: `${deed.id}-receipt.json`, type: 'application/json', content: JSON.stringify(result, null, 2) };
    await this.book.done(deed.id, { paid: result.amount, receipt, notice: result.cut, actor: agent });
    return { receipt: result };
  }

  // After a crash or a lost answer: ask the outside before anyone tries again.
  async lookOutside(agent, id) {
    const { record } = await this.book.load();
    const deed = record.deeds.find((d) => d.id === id);
    if (!deed) return { found: false, why: `There is no ${id}` };
    if (deed.state !== 'started' && !(deed.state === 'stopped' && deed.was === 'started')) return { found: false, why: `${id} is "${deed.state}". There is nothing to look for.` };
    const result = await this.outside.did(this.ref(deed));
    if (result) return { found: true, say: `It did go through the first time. ${id} is done now. Do not do it again.`, ...(await this.finish(agent, deed, result)) };
    return { found: false, why: 'No receipt yet. Do not retry.' };
  }
}

export function agentTokens(dir, agents) {
  const file = join(dir, 'agents.json');
  const known = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  for (const a of agents) known[a] ??= randomBytes(16).toString('hex');
  writeFileSync(file, JSON.stringify(known, null, 2), { mode: 0o600 });
  return known;
}

// A token proves which agent is calling, so no agent can act under another name.
export async function serveGate(gate, tokens, port = 0) {
  const who = (header = '') => Object.keys(tokens).find((a) => {
    const [x, y] = [Buffer.from(header), Buffer.from(`Bearer ${tokens[a]}`)];
    return x.length === y.length && timingSafeEqual(x, y);
  });
  const server = createServer(async (req, res) => {
    const say = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    const agent = who(req.headers.authorization);
    if (!agent) return say(401, { error: 'The gate does not know this agent.' });
    if (req.method === 'GET') return say(200, TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })));
    try {
      let raw = ''; for await (const chunk of req) raw += chunk;
      const { tool, args } = JSON.parse(raw);
      const found = TOOLS.find((t) => t.name === tool);
      if (!found) return say(404, { error: `There is no tool named ${tool}` });
      return say(200, await found.run(gate, agent, args ?? {}));
    } catch (e) { return say(400, { error: e.message }); }
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } };
}

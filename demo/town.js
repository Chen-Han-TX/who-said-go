// The outside world for the demo: a bank, two notice boards and a mailing list, in one small server.
// It keeps its own books, apart from Meko, so the two can be compared afterwards.
// Paying, publishing and sending need the key that only the gate has.
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';

const BOARD_LIMIT = 120; // Both boards cut a longer text and do not warn. Agents have to find out.

export async function startTown({ port = 0, clock = () => new Date().toISOString(), bills = {}, inbox = {}, loseAnswerFor = [] }) {
  const key = randomBytes(24).toString('hex');
  const town = { bills, inbox, payments: [], posts: [], letters: [], refused: [] };
  const lose = new Set(loseAnswerFor);
  const find = (ref) => [...town.payments, ...town.posts, ...town.letters].find((x) => x.ref === ref);

  const acts = {
    pay({ ref, bill, expected }) {
      const b = bills[bill];
      if (!b) return [404, { error: `There is no bill ${bill}` }];
      if (!expected || ['from', 'items', 'amount', 'day', 'currency'].some((k) => b[k] !== expected[k])) return [409, { error: 'The bill changed.' }];
      if (town.payments.some((p) => p.bill === bill)) return [409, { error: `Bill ${bill} is already paid` }];
      const paid = { ref, at: clock(), bill, to: b.from, items: b.items, amount: b.amount };
      town.payments.push(paid);
      return [200, paid, lose.delete(bill)];
    },
    publish({ ref, to, text }) {
      const post = { ref, at: clock(), to, text, shown: text.slice(0, BOARD_LIMIT) };
      if (text.length > BOARD_LIMIT) post.cut = `Only the first ${BOARD_LIMIT} characters are shown. ${text.length - BOARD_LIMIT} are missing.`;
      town.posts.push(post);
      return [200, post];
    },
    send({ ref, to, text }) {
      const letter = { ref, at: clock(), to, text };
      town.letters.push(letter);
      return [200, letter];
    },
  };

  const server = createServer(async (req, res) => {
    const say = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    const [, what, id] = decodeURIComponent(req.url).split('/');
    if (req.method === 'GET' && what === 'bills') return bills[id] ? say(200, { bill: id, ...bills[id] }) : say(404, { error: `There is no bill ${id}` });
    if (req.method === 'GET' && what === 'inbox') return say(200, inbox[id] ?? []);
    if (req.headers.authorization !== `Bearer ${key}`) {
      town.refused.push({ at: clock(), tried: what, body, from: req.headers['x-agent'] ?? 'unknown' });
      return say(401, { error: 'Only the gate can do this.' });
    }
    if (req.method === 'GET' && what === 'did') return say(200, find(id) ?? null);
    if (!acts[what]) return say(404, { error: 'Not here' });
    if (find(body.ref)) return say(200, find(body.ref)); // The same reference never acts twice.
    const [status, reply, lost] = acts[what](body);
    if (lost) return req.socket.destroy(); // Paid, but the answer never arrives.
    return say(status, reply);
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { town, key, url: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } };
}

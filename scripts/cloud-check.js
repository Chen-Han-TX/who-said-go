// Reads a record back from Meko Cloud and checks it. It changes nothing, and it uses none of the free plan's allowances:
// no conversation turn, no memory added, no search.
// Run: node scripts/cloud-check.js [folder]     (the folder that demo:cloud made; default demo/.book-cloud)
// From that folder it takes four things: the datapack's id, the names, the public keys, the hash of the last entry.
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Book } from '../src/book.js';

const book = new Book({ dir: process.argv[2] ?? fileURLToPath(new URL('../demo/.book-cloud', import.meta.url)) });
let failed = false;
const line = (ok, text) => { failed ||= !ok; console.log(`${ok ? 'ok ' : 'BAD'}  ${text}`); };

try {
  if (!book.config) throw new Error(`There is no record book in ${book.dir}. Run npm run demo:cloud first.`);
  if (!await book.meko.isCloud()) throw new Error('This is local Meko. Set WHOSAIDGO_MEKO_URL and WHOSAIDGO_MEKO_TOKEN.');
  const { datapack } = book.config;
  const h = await book.history();
  console.log(`Meko Cloud, datapack "${book.config.name}"\n`);

  line(!h.damage, h.damage ?? `Conversations: ${h.entries.length} entries came back. Every seal fits, none is missing, and the last one is the one we expect.`);
  line(h.replay.length > 0 && h.replay.every((r) => r.same), `Decisions: ${h.replay.filter((r) => r.same).length} of ${h.replay.length} give the same answer when run again.`);
  if (h.forged.length) console.log(`     Not counted: ${h.forged.map((f) => `"${f.words}" (under the name ${f.name}, with no seal)`).join(', ')}`);

  // One conversation per agent, with the reason stored beside each decision.
  const { conversations } = await book.meko.call('conversation_list', { datapack_id: datapack, conversation_id: '0'.repeat(32), limit: 200 });
  const threads = await Promise.all(conversations.map((c) => book.meko.rest(`/datapacks/${datapack}/conversations/${c.id}`)));
  const turns = threads.flatMap((t) => t.conversation.thread);
  const reasons = turns.filter((t) => t.reasoning?.startsWith('Rule: ') && t.plan?.length);
  line(reasons.length === h.replay.length, `Decision traces: ${reasons.length} of ${h.replay.length} decisions have their reason and plan in Meko.`);

  const base = { datapack_id: datapack, conversation_id: conversations[0]?.id, agent_id: conversations[0]?.agent_id };
  const receipts = h.deeds.filter((d) => d.receipt);
  const files = await Promise.all(receipts.map((d) => book.meko.call('artifact_get', { ...base, content_hash: d.receipt.hash })));
  const whole = files.filter((f, i) => createHash('sha256').update(Buffer.from(f.content_base64, 'base64')).digest('hex') === receipts[i].receipt.hash);
  line(whole.length === receipts.length, `Artifacts: ${whole.length} of ${receipts.length} receipts came back whole. Their SHA-256 is the one in the sealed entry.`);

  const [memories, shared, status] = await Promise.all([
    book.memories(base),
    book.meko.call('memory_get_all', { ...base, promoted: true, page: 1, page_size: 100 }),
    book.meko.call('datapack_describe', { datapack_id: datapack, conversation_id: base.conversation_id }),
  ]);
  const signs = h.sentences.filter((s) => memories.some((m) => m.agent_id === book.voice && m.data === book.signpost(s)));
  line(signs.length === h.sentences.length, `Memories: ${memories.length}. ${signs.length} of ${h.sentences.length} sentences have their signpost, word for word.`);
  line(shared.total > 0, `Lessons shared with all agents: ${shared.total}.`);
  line(status.knowledge_base_file_count > 0, `Knowledge documents: ${status.knowledge_base_file_count}.`);
} catch (error) { line(false, error.message); }
console.log(failed ? '\nSomething is wrong.' : '\nAll good. Nothing was changed.');
process.exitCode = failed ? 1 : 0;

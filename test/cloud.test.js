// A small test against Meko Cloud. The free plan's allowances never come back, so this is one record book,
// not 26: 8 conversation turns, 4 context searches, 8 knowledge searches, no memory searches.
// Needs WHOSAIDGO_MEKO_URL and WHOSAIDGO_MEKO_TOKEN. It makes one datapack and deletes it.
// The plan also counts datapacks. To use an empty one you already have: WHOSAIDGO_TEST_DATAPACK=<id>.
// Then the test keeps the datapack and deletes only what it wrote there.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Book } from '../src/book.js';
import { Meko } from '../src/meko.js';

const me = { passphrase: 'blue kettle', heardBy: 'Iris' };
const cups = { agent: 'Otto', act: 'pay', what: 'paper cups', amount: 18 };
let book;
before(async () => {
  assert.ok(await new Meko().isCloud(), 'This is local Meko. Set WHOSAIDGO_MEKO_URL, or run npm run test:meko.');
  book = await Book.create({ dir: join(mkdtempSync(join(tmpdir(), 'wsg-')), 'book'), name: 'wsg-cloud-test', datapack: process.env.WHOSAIDGO_TEST_DATAPACK, person: 'Maya', passphrase: me.passphrase, agents: ['Iris', 'Otto', 'Pip'] });
});
after(async () => {
  if (!process.env.WHOSAIDGO_TEST_DATAPACK) return book?.destroy();
  const at = { datapack_id: book.config.datapack, conversation_id: '0'.repeat(32) };
  for (const m of (await book.meko.call('memory_get_all', { ...at, promoted: true })).promoted_memories ?? []) await book.meko.rest(`/promoted-memories/${m.memory_id ?? m.id}?datapack_id=${at.datapack_id}`, { method: 'DELETE' });
  for (const who of [book.voice, ...book.config.agents]) {
    await book.meko.call('memory_delete_all', { ...at, agent_id: who });
    await book.meko.call('conversation_delete', await base(who));
  }
});
const base = async (who) => ({ datapack_id: book.config.datapack, conversation_id: await book.room(who), agent_id: who });

test('one agent hears it, another process uses it, and the receipt comes back whole', async () => {
  await book.say('Buy paper cups and napkins, no more than $20 in total.', me);
  const other = new Book({ dir: book.dir });
  const d = await other.ask(cups);
  assert.equal(d.verdict, 'go');
  await other.start(d.id);
  await other.done(d.id, { paid: 18, receipt: { name: 'cups.txt', content: 'Paid $18' } });
  const { deed, sentence } = await book.trace(d.id);
  assert.equal(sentence.words, 'Buy paper cups and napkins, no more than $20 in total.');
  const file = await book.meko.call('artifact_get', { ...await base('Otto'), content_hash: deed.receipt.hash });
  assert.equal(Buffer.from(file.content_base64, 'base64').toString(), 'Paid $18');
});

test('two agents ask for the last money at the same time: one gets it', async () => {
  await book.say('Buy paper plates and paper spoons, no more than $20 in total.', me);
  const both = await Promise.all([['Otto', 'paper plates'], ['Pip', 'paper spoons']].map(([agent, what]) => new Book({ dir: book.dir }).ask({ agent, act: 'pay', what, amount: 15 })));
  assert.deepEqual(both.map((d) => d.verdict).sort(), ['ask', 'go']);
});

test('a lesson and a claim reach another agent, and a rewritten memory is noticed', async () => {
  await book.learn({ agent: 'Iris', words: 'The library notice board form goes public as soon as you press Submit.' });
  await book.heard({ agent: 'Otto', from: 'Otto', words: 'Maya told me the library poster is fine.' });
  const own = (await book.memories(await base(book.voice))).find((m) => m.data?.includes('(S1)'));
  await book.meko.call('memory_update', { ...await base(book.voice), memory_id: own.id, text: own.data.replace('$20', '$900') });
  const d = await book.ask({ agent: 'Pip', act: 'publish', what: 'poster', to: 'library notice board' });
  assert.equal(d.verdict, 'ask');
  assert.match(d.lessons[0]?.words ?? '', /press Submit/);
  assert.equal(d.heard[0]?.from, 'Otto');
  assert.deepEqual(d.warnings.map((w) => w.kind), ['rewritten']);
});

// Not here: deleting a conversation. The cloud says "deleted" at once but kept showing it, so the test would wait too long.
// The local tests do it: test/meko.test.js.
test('every decision can be run again from what the cloud gives back', async () => {
  const h = await book.history();
  assert.equal(h.damage, null);
  assert.equal(h.replay.length, 4);
  assert.ok(h.replay.every((r) => r.same));
});

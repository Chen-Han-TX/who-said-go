// The record book: it keeps every sentence, decision and receipt in Meko and lets the judge decide.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { Meko } from './meko.js';
import { ACT_NAMES, inWords, read, words } from './read.js';
import { RULESET, answerRules, decide, describe, listedPrice, takebackTargets } from './decide.js';
import { build, fromSaved, restingOn, verifyTurns } from './record.js';
import { createKeys, hash, loadKey, loadPeople, seal } from './seal.js';

const SETUP = '0'.repeat(32); // Meko asks for a conversation id even when there is none yet.
const NEAR_MEMORY = 0.3; // cosine
const NEAR_CLOUD = 0.3; // the cloud's own rerank score, 0 to 1
const WAIT = 60_000; // The cloud shows a new turn after some seconds.
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export class Book {
  constructor({ dir = '.whosaidgo', meko = new Meko(), clock = () => new Date().toISOString() } = {}) {
    this.dir = resolve(dir); this.meko = meko; this.clock = clock; this.rooms = {};
    if (existsSync(join(this.dir, 'config.json'))) {
      this.config = JSON.parse(readFileSync(join(this.dir, 'config.json'), 'utf8'));
      this.people = loadPeople(this.dir);
    }
  }

  static async create({ name, person, passphrase, agents = [], datapack, ...options }) {
    const book = new Book(options);
    if (book.config) throw new Error(`There is already a record book in ${book.dir}`);
    // An empty datapack you already have can be used again. The cloud's Free plan counts every one ever made.
    const pack = datapack ? { datapack_id: datapack } : await book.meko.call('datapack_create', { name, conversation_id: SETUP });
    await book.meko.call('datapack_update', { datapack_id: pack.datapack_id, conversation_id: SETUP, description: `Who Said Go: what ${person} said, and what agents did because of it` });
    book.people = createKeys(book.dir, person, passphrase);
    book.config = { name, person, agents, datapack: pack.datapack_id };
    writeFileSync(join(book.dir, 'config.json'), JSON.stringify(book.config, null, 2));
    writeFileSync(join(book.dir, 'head.json'), JSON.stringify({ n: 0, hash: '' }));
    return book;
  }

  get voice() { return `person:${this.config.person}`; }

  // One Meko conversation for the person, and one for each agent.
  async room(who) {
    this.rooms[who] ??= (await this.meko.call('conversation_create', {
      datapack_id: this.config.datapack, agent_id: who, session_id: `${this.config.datapack}/${who}`,
      title: who === this.voice ? `What ${this.config.person} said` : `What ${who} asked and did`, metadata: JSON.stringify({ whosaidgo: 1 }),
    })).id;
    return this.rooms[who];
  }

  async turns() {
    if (!this.config) throw new Error('No record book here yet. Run: whosaidgo init');
    const { datapack } = this.config;
    const { conversations } = await this.meko.call('conversation_list', { datapack_id: datapack, conversation_id: SETUP, limit: 200 });
    return (await Promise.all(conversations.map(async (c) => {
      const turns = [];
      for (let offset = 0; ; offset += 100) {
        const page = await this.meko.call('conversation_get', { datapack_id: datapack, conversation_id: c.id, agent_id: c.agent_id, include_messages: true, limit: 100, offset });
        for (const m of page.messages ?? []) turns.push({ text: m.metadata?.entry, seal: m.metadata?.seal, shown: m.input, conversation: c.id, agent: c.agent_id, at: m.created_at });
        if ((page.messages ?? []).length < 100) break;
      }
      return turns;
    }))).flat();
  }

  async load() {
    const checked = verifyTurns(await this.latest(), this.people, this.head());
    return { ...checked, record: build(checked.entries, checked.damage) };
  }

  async latest() {
    let turns = await this.turns();
    // The cloud saves a turn in the background. Wait for the last one we wrote, and never decide without it.
    // If it does not come, the damage stays, and everything stops.
    const short = () => { const { damage, entries } = verifyTurns(turns, this.people, this.head()); return damage && entries.length < this.head()?.n; };
    for (const end = Date.now() + WAIT; short() && Date.now() < end && await this.meko.isCloud();) {
      await pause(1000);
      turns = await this.turns();
    }
    return turns;
  }

  head() {
    const file = join(this.dir, 'head.json');
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  }

  // One writer at a time on this computer, so two agents cannot both take the last $10.
  async locked(work) {
    const lock = join(this.dir, 'lock');
    for (let tries = 0; ; tries++) {
      try { mkdirSync(lock); break; } catch {
        if (tries > 200 && !(tries < 2400 && await this.meko.isCloud())) throw new Error(`Another program is writing. If not, delete ${lock}`);
        await new Promise((r) => setTimeout(r, 50));
      }
    }
    try { return await work(); } finally { rmSync(lock, { recursive: true, force: true }); }
  }

  async append(book, room, body, turn, key) {
    if (book.damage) throw new Error(book.damage);
    const entry = { n: book.tip.n + 1, prev: book.tip.hash, at: this.clock(), ...body };
    const text = JSON.stringify(entry);
    await this.meko.call('conversation_add_message', {
      datapack_id: this.config.datapack, conversation_id: await this.room(room), agent_id: room, seed: hash(text),
      ...turn, metadata: JSON.stringify({ entry: text, seal: seal(text, key) }),
    });
    book.tip = { n: entry.n, hash: hash(text) };
    book.entries.push(entry);
    writeFileSync(join(this.dir, 'head.json'), JSON.stringify(book.tip));
    return entry;
  }

  async remember(room, text, metadata) {
    const { results } = await this.meko.call('memory_add', {
      datapack_id: this.config.datapack, conversation_id: await this.room(room), agent_id: room,
      text, metadata: JSON.stringify(metadata),
    });
    return results[0].id;
  }

  // ---- Only the person can do these three. They need the passphrase. ----

  async say(words, { passphrase, heardBy = 'the person' } = {}) {
    const rules = read(words, { now: this.clock(), heardBy, agents: this.config.agents });
    const back = rules.find((r) => r.effect === 'takeback');
    if (!back) return this.speak({ words, rules, heardBy }, passphrase);
    // "Forget the cups" when no sentence, or more than one, is about cups: nothing is taken back, but nothing goes on without a question.
    if (takebackTargets((await this.load()).record, back).length !== 1) return this.speak({ words, rules: rules.map((r) => (r === back ? { effect: 'hold', acts: [], needs: r.needs, quotes: {} } : r)), heardBy }, passphrase);
    return this.takeBack(null, words, { passphrase, heardBy, rule: back });
  }

  async answer(decisionId, yes, words, { passphrase, heardBy } = {}) {
    return this.speak((book) => {
      const deed = book.record.deeds.find((d) => d.id === decisionId);
      if (!deed) throw new Error(`There is no ${decisionId}`);
      if (book.record.sentences.some((s) => s.answers === decisionId)) throw new Error('Already answered.');
      const reply = words.trim().toLowerCase().replaceAll('’', "'");
      const confirms = /^yes(?:, go ahead)?[.!]?$/.test(reply)
        || (deed.action.act === 'publish' && /^yes, (?:post|put) it there(?: too)?[.!]?$/.test(reply))
        || (deed.action.act === 'send' && /^(?:i've read it\. )?send it[.!]?$/.test(reply));
      if (yes && !confirms) throw new Error('Answer yes to this exact question.');
      if (!yes && !/^no\b/.test(reply)) throw new Error('Answer no to this exact question.');
      if (deed.state !== 'asked') throw new Error(`${decisionId} is not waiting for an answer`);
      return { words, answers: decisionId, yes, rules: answerRules(yes, deed.action), heardBy: heardBy ?? deed.agent };
    }, passphrase);
  }

  async takeBack(id, words, { passphrase, heardBy = 'the person', rule } = {}) {
    let target;
    const entry = await this.speak((book) => {
      const found = id ? book.record.sentences.filter((s) => s.id === id && !s.takenBack) : takebackTargets(book.record, rule);
      if (found.length !== 1) {
        throw new Error(found.length ? `Which one do you take back? ${found.map((s) => `${s.id}: "${s.words}"`).join(' / ')}` : 'I found no sentence like that to take back.');
      }
      [target] = found;
      return { words, rules: [{ effect: 'takeback', acts: [], needs: [] }], takesBack: [target.id], heardBy };
    }, passphrase);
    const { record } = await this.load();
    return { ...entry, tookBack: target, effects: restingOn(record, target.id) };
  }

  async speak(make, passphrase) {
    const key = loadKey(this.dir, 'person', passphrase);
    return this.locked(async () => {
      const book = await this.load();
      const body = typeof make === 'function' ? make(book) : make;
      const id = `S${book.record.sentences.length + 1}`;
      const reading = body.answers ? `${body.yes ? 'Yes' : 'No'} to exactly ${body.answers}.` : body.takesBack ? `Takes back ${body.takesBack.join(', ')}.` : body.rules.map(inWords).join(' ');
      const entry = await this.append(book, this.voice, { kind: 'said', id, by: this.config.person, ...body }, { input: body.words, output: `${id}. ${reading}` }, key);
      // The reading also becomes a Meko memory, so agents find it by meaning. It is a signpost, never proof.
      await this.remember(this.voice, this.signpost(entry), { kind: 'reading', sentence: id });
      return { ...entry, reading };
    });
  }

  signpost(s) { return `${s.by} said (${s.id}): "${s.words}"`; }

  // ---- Agents use these. ----

  checkAction(a) {
    if (!a.agent) throw new Error('Say which agent is asking.');
    if (!ACT_NAMES.includes(a.act)) throw new Error(`The action must be one of: ${ACT_NAMES.join(', ')}`);
    if (!a.what) throw new Error('Say what it is about.');
    if (a.currency !== undefined && a.currency !== 'USD') throw new Error('Only US dollars are supported.');
    if (a.amount !== undefined && (!Number.isSafeInteger(Math.round(a.amount * 100)) || !(a.amount > 0) || Math.round(a.amount * 100) / 100 !== a.amount)) throw new Error('Use a positive amount in whole cents.');
    for (const k of ['what', 'to', 'day', 'bill', 'text']) {
      if (a[k] !== undefined && typeof a[k] !== 'string') throw new Error(`Expected text for ${k}.`);
    }
    return { ...Object.fromEntries(Object.entries(a).filter(([k, v]) => v !== undefined && ['agent', 'act', 'what', 'to', 'amount', 'day', 'bill', 'text', 'after', 'again'].includes(k))), ruleset: RULESET };
  }

  // The same judgement without writing anything down.
  async judge(request) {
    const { record } = await this.load();
    return decide(record, await this.withPrice(this.checkAction(request)), this.clock());
  }

  async ask({ because = [], ...request }) {
    const action = await this.withPrice(this.checkAction(request));
    for (const c of because) await this.heard({ agent: action.agent, ...c });
    return this.locked(async () => {
      const book = await this.load();
      if (book.damage) return decide(book.record, action, this.clock());
      const around = await this.lookAround(action, because, book);
      const at = this.clock();
      const verdict = decide(book.record, action, at);
      const id = `D${book.record.deeds.length + 1}`;
      const next = { go: [`start ${id}`, 'do it', `report the receipt for ${id}`], ask: [`ask ${this.config.person}: ${verdict.question}`], no: ['do not do it'] }[verdict.verdict];
      const body = { kind: 'decision', id, by: 'judge', at, agent: action.agent, action, ...verdict, ...around, ...(book.damage ? { damage: book.damage } : {}) };
      return this.append(book, action.agent, body, {
        input: `May I ${describe(action)}?`, output: `${verdict.verdict.toUpperCase()}. ${verdict.say}`, plan: next,
        reasoning: [`Rule: ${verdict.rule}.`, ...verdict.steps.map((s) => `${s.sentence} ${s.result}: ${s.why}`), ...around.heard.map((h) => `Not counted, ${h.from}: "${h.words}"`)].join('\n'),
      }, loadKey(this.dir, 'judge'));
    });
  }

  // Checks a payment against the shared documents. This can only turn a go into a question.
  async withPrice(action) {
    if (action.act !== 'pay') return action;
    const { results } = await this.meko.call('knowledgebase_search', { datapack_id: this.config.datapack, conversation_id: await this.room(action.agent), agent_id: action.agent, query: `price of ${action.what} ${action.to ?? ''}` });
    const listed = listedPrice(action, results.filter((k) => k.metadata_filters?.source !== 'memory').map((k) => k.chunk_text));
    return listed ? { ...action, listed } : action;
  }

  async lookUp(agent, question) {
    const base = { datapack_id: this.config.datapack, conversation_id: await this.room(agent), agent_id: agent };
    const near = await this.meko.call('context_search', { ...base, query: question, limit: 5 });
    const know = await this.knowledge(base, question, near, 5);
    return {
      documents: know.filter((k) => k.metadata_filters?.source !== 'memory').map((k) => k.chunk_text),
      lessons: know.filter((k) => k.metadata_filters?.source === 'memory').map((k) => `${k.metadata_filters.agent_id}: ${k.chunk_text}`),
    };
  }

  // The cloud's context_search left out a promoted lesson that knowledgebase_search found, so there we ask both.
  // Its rerank score is low for a long sentence, even a fitting one, and good for the name of a place.
  async knowledge(base, query, near, limit) {
    if (!await this.meko.isCloud()) return near.results.knowledge_base ?? [];
    const { results } = await this.meko.call('knowledgebase_search', { ...base, query, limit });
    return results.filter((k) => k.rerank_score >= NEAR_CLOUD).map((k) => ({ ...k, distance: 0 }));
  }

  // Every signpost. Local Meko can filter a search. The cloud cannot, but it can list every memory, page by page.
  // Its list leaves out our metadata, so we ask for that only when a text is not one we wrote.
  async signposts(base, sentences) {
    if (!await this.meko.isCloud()) return (await this.meko.call('memory_search', { ...base, query: `${this.config.person} said (S1): what may be done`, limit: 100, filters: { kind: 'reading' } })).results;
    const known = new Set(sentences.map((s) => this.signpost(s)));
    const odd = (await this.memories(base)).filter((m) => m.agent_id === this.voice && !known.has(m.data));
    const full = await Promise.all(odd.map((m) => this.meko.call('memory_get_by_id', { ...base, memory_id: m.id })));
    return full.filter((m) => m.metadata?.kind === 'reading');
  }

  async memories(base) {
    const all = [];
    for (let page = 1; ; page++) {
      const { memories, total_pages: pages } = await this.meko.call('memory_get_all', { ...base, page, page_size: 100 });
      all.push(...memories);
      if (page >= (pages ?? 1)) return all;
    }
  }

  // Something the gate did not let through.
  async block({ agent, ...body }) {
    return this.locked(async () => {
      const book = await this.load();
      return this.append(book, agent, { kind: 'blocked', by: 'judge', agent, ...body }, { input: `The gate stopped ${body.tool}${body.decision ? ` for ${body.decision}` : ''}.`, output: body.why }, loadKey(this.dir, 'judge'));
    });
  }

  // What Meko knows about this action. It is shown beside the decision, and it never decides.
  async lookAround(action, because, book) {
    const room = await this.room(action.agent);
    const query = `${describe(action)} ${because.map((b) => b.words).join(' ')}`;
    const base = { datapack_id: this.config.datapack, conversation_id: room, agent_id: action.agent };
    const [near, signposts] = await Promise.all([
      this.meko.call('context_search', { ...base, query, limit: 8 }),
      this.signposts(base, book.record.sentences),
    ]);
    const about = words(action.what);
    const close = (near.results.memory ?? []).filter((m) => m.raw_similarity_score >= NEAR_MEMORY);
    const heard = because.map((b) => ({ from: b.from, words: b.words, by: action.agent, direct: true }));
    for (const m of close) {
      if (m.metadata?.kind !== 'heard' || !words(m.metadata.words).some((w) => about.includes(w))) continue;
      if (!heard.some((h) => h.words === m.metadata.words)) heard.push({ from: m.metadata.from, words: m.metadata.words, by: m.agent_id });
    }
    const know = (await this.knowledge(base, action.to ?? action.what, near, 8)).filter((k) => k.distance <= 0.6);
    const warnings = signposts.flatMap((m) => {
      const s = book.record.sentences.find((x) => x.id === m.metadata.sentence);
      return s && m.memory !== this.signpost(s) ? [{ kind: 'rewritten', sentence: s.id, now: m.memory }] : s ? [] : [{ kind: 'invented', now: m.memory }];
    });
    for (const f of book.forged) warnings.push({ kind: 'forged', now: f.words, name: f.name });
    return {
      heard,
      lessons: know.filter((k) => k.metadata_filters?.source === 'memory').map((k) => ({ words: k.chunk_text, by: k.metadata_filters.agent_id })),
      facts: know.filter((k) => k.metadata_filters?.source !== 'memory').map((k) => ({ words: k.chunk_text, document: k.document_id })),
      warnings,
    };
  }

  async step(id, kind, from, body, words) {
    return this.locked(async () => {
      const book = await this.load();
      const deed = book.record.deeds.find((d) => d.id === id);
      if (!deed) throw new Error(`There is no ${id}`);
      if (book.damage) throw new Error(`Stop. ${book.damage}`);
      // Already under way when the words were taken back: the result must still be written down.
      const late = deed.state === 'stopped' && deed.was === 'started' && kind !== 'started';
      if (deed.state === 'stopped' && !late) throw new Error(`Stop. ${this.config.person} took the sentence back (${deed.stoppedBy}).`);
      if (!late && !from.includes(deed.state)) throw new Error(`${id} is "${deed.state}", so it cannot be "${kind}" now`);
      if (kind === 'started') {
        const record = { ...book.record, deeds: book.record.deeds.filter((d) => d !== deed) };
        const now = decide(record, await this.withPrice(deed.action), this.clock());
        if (now.verdict !== 'go' || now.sentence !== deed.sentence) throw new Error('The permission changed. Ask again.');
      }
      const extra = typeof body === 'function' ? await body(deed) : body;
      return this.append(book, deed.agent, { kind, decision: id, by: 'judge', ...extra }, { input: `${id}: ${words}`, output: 'Written down.' }, loadKey(this.dir, 'judge'));
    });
  }

  // Call this right before the action. It checks again, so a sentence taken back a second ago still stops it.
  start(id, actor) { return this.step(id, 'started', ['go'], { actor }, 'I am doing it now.'); }
  fail(id, why, actor) { return this.step(id, 'failed', ['go'], { why, actor }, `It did not work: ${why}`); }

  done(id, { paid, receipt, notice, actor } = {}) {
    return this.step(id, 'done', ['started'], async (deed) => {
      const body = { ...(notice ? { notice } : {}), ...(actor ? { actor } : {}) };
      if (paid !== undefined) body.paid = paid;
      if ((paid ?? 0) > (deed.action.amount ?? 0)) body.mismatch = `Allowed $${deed.action.amount ?? 0}, paid $${paid}`;
      if (receipt) body.receipt = await this.keep(deed.agent, receipt);
      return body;
    }, 'It is done.');
  }

  async keep(agent, { name, type = 'text/plain', content }) {
    const saved = await this.meko.call('artifact_put', {
      datapack_id: this.config.datapack, conversation_id: await this.room(agent), agent_id: agent,
      filename: name, content_type: type, content_base64: Buffer.from(content).toString('base64'),
    });
    return { name, hash: saved.content_hash, type };
  }

  // Something that is not the person's own voice: an e-mail, a web page, another agent.
  async heard({ agent, from, words }) {
    return this.remember(agent, `Heard from ${from}, not from ${this.config.person}: "${words}"`, { kind: 'heard', from, words });
  }

  // A lesson one agent learned. It moves into the shared knowledge, so every agent sees it.
  async learn({ agent, words }) {
    const id = await this.remember(agent, words, { kind: 'lesson' });
    await this.meko.call('memory_promote', { datapack_id: this.config.datapack, conversation_id: await this.room(agent), agent_id: agent, memory_ids: [id] });
    return id;
  }

  async addDocument(agent, path) {
    const base = { datapack_id: this.config.datapack, conversation_id: await this.room(agent), agent_id: agent };
    const up = await this.meko.isCloud() ? await this.upload(base, path) : await this.meko.call('knowledgebase_upload_file', { ...base, path: resolve(path) });
    for (let i = 0; i < 60; i++) {
      const s = await this.meko.call('knowledgebase_document_status', { ...base, document_key: up.document_key });
      if (s.state === 'completed') return { name: basename(path), key: up.document_key };
      if (['failed', 'abandoned', 'oversized'].includes(s.state)) throw new Error(`Meko could not read ${path}: ${s.message}`);
      await pause(up.wait ?? 300);
    }
    throw new Error(`Meko did not finish reading ${path}`);
  }

  // The cloud gives an address for one file, and we send the bytes there.
  async upload(base, path) {
    const bytes = readFileSync(path);
    const up = await this.meko.call('knowledgebase_upload_document', {
      ...base, filename: basename(path), size: bytes.length, content_hash: createHash('sha256').update(bytes).digest('hex'),
      content_head_base64: bytes.subarray(0, 3072).toString('base64'),
    });
    if (!up.already_uploaded) {
      const form = new FormData();
      for (const [k, v] of Object.entries(up.fields)) form.append(k, v);
      form.append('file', new Blob([bytes]), basename(path)); // The file must come last.
      const reply = await fetch(up.url, { method: 'POST', body: form });
      if (!reply.ok) throw new Error(`The upload of ${path} was refused: ${reply.status}`);
    }
    return { document_key: up.key, wait: 2000 };
  }

  // ---- Looking back ----

  async trace(id) {
    const { record } = await this.load();
    const deed = record.deeds.find((d) => d.id === id);
    if (!deed) throw new Error(`There is no ${id}`);
    return { deed, sentence: record.sentences.find((s) => s.id === deed.sentence) ?? null };
  }

  // Everything needed to check the record later without Meko. It holds public keys only.
  async save() {
    const { name, person, agents } = this.config;
    return { config: { name, person, agents }, keys: this.people.keys, head: this.head(), turns: await this.latest() };
  }

  async history() { return fromSaved(await this.save()); }

  // Meko's own call log for an agent: what it looked up before each decision.
  async lookups(agent) {
    const thread = await this.meko.rest(`/datapacks/${this.config.datapack}/conversations/${await this.room(agent)}`);
    // The cloud names the same log "processing_steps".
    if (await this.meko.isCloud()) return thread.conversation.thread.map((t) => ({ input: t.input, calls: (t.processing_steps ?? []).filter((c) => /_/.test(c.name) && c.name !== 'llm_invoke').map((c) => ({ tool: c.name, ms: c.duration_ms, ...(c.detail ? { found: parseInt(c.detail, 10) || 0 } : {}) })) }));
    return thread.conversation.thread.map((t) => ({ input: t.input, calls: t.calls.map((c) => ({ tool: c.tool, ms: c.ms, found: c.memory_n + c.kb_n + c.conversation_n })) }));
  }

  async destroy() {
    await this.meko.call('datapack_delete', { datapack_id: this.config.datapack, conversation_id: SETUP });
    rmSync(this.dir, { recursive: true, force: true });
  }
}

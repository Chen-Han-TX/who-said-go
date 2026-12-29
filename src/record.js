// Turns the sealed entries into what the judge needs. Pure code: entries in, record out.
import { hash, sealed } from './seal.js';
import { answerRules, decide } from './decide.js';
import { read } from './read.js';

// turns: [{ text, seal, shown, conversation }] in any order, as they come back from Meko.
export function verifyTurns(turns, people, head) {
  const good = new Map(); const forged = [];
  let damage = null; let invalidSeal = false;
  if (!Number.isSafeInteger(head?.n) || head.n < 0 || typeof head.hash !== 'string') damage = 'Missing or invalid last entry reference.';
  if (!people.keys?.judge || !people.keys?.[people.person] || people.keys.judge === people.keys[people.person]) damage = 'Missing or repeated public key.';
  for (const turn of turns) {
    let entry = null;
    try { entry = JSON.parse(turn.text); } catch { /* a turn without an entry */ }
    const who = entry?.kind === 'said' ? people.person : 'judge';
    if (entry && entry.by === who && sealed(turn.text, turn.seal ?? '', people.keys?.[who]) && (entry.kind !== 'said' || entry.words === turn.shown)) {
      if (good.has(entry.n)) damage ??= `Entry ${entry.n} appears twice.`;
      good.set(entry.n, { entry, hash: hash(turn.text) });
    } else {
      if (turn.seal || turn.text) invalidSeal = true;
      forged.push({ words: turn.shown, conversation: turn.conversation, name: turn.agent, at: turn.at });
    }
  }
  const entries = []; let prev = '';
  const last = head?.n ?? 0;
  for (const [n, found] of [...good].sort(([a], [b]) => a - b)) {
    if (n !== entries.length + 1) damage ??= `Entry ${entries.length + 1} of ${last} is missing from this copy.`;
    if (found.entry.prev !== prev) damage ??= `Entry ${n} does not follow entry ${n - 1}.`;
    prev = found.hash;
    entries.push(found.entry);
  }
  if (entries.length < last) damage ??= `Entry ${entries.length + 1} of ${last} is missing from this copy.`;
  if (entries.length !== last || prev !== head?.hash) damage ??= 'The last entry does not match the saved reference.';
  if (invalidSeal) damage = 'An entry could not be verified. Check the keys, seals and words shown.';
  return { entries, forged, damage, tip: { n: last, hash: prev } };
}

export function build(entries, damage = null) {
  const record = { sentences: [], deeds: [], blocked: [], damage };
  const deed = (id) => record.deeds.find((d) => d.id === id);
  for (const e of entries) {
    if (e.kind === 'said') {
      // Older replies stored a lossy key. Bind them to the sealed question itself.
      const question = e.answers && deed(e.answers);
      const rules = question && e.rules[0]?.exact && !e.rules[0].exact.startsWith('[')
        ? answerRules(e.yes, question.action) : e.rules;
      record.sentences.push({ id: e.id, n: e.n, by: e.by, at: e.at, words: e.words, rules, answers: e.answers, yes: e.yes, heardBy: e.heardBy, takesBack: e.takesBack });
      for (const id of e.takesBack ?? []) {
        const s = record.sentences.find((x) => x.id === id);
        if (s) s.takenBack = e.id;
        for (const d of record.deeds) {
          if (d.sentence === id && ['go', 'started'].includes(d.state)) { d.was = d.state; d.state = 'stopped'; d.stoppedBy = e.id; }
        }
      }
    } else if (e.kind === 'decision') {
      record.deeds.push({ ...e, state: e.verdict === 'go' ? 'go' : e.verdict === 'no' ? 'refused' : 'asked' });
    } else if (e.kind === 'blocked') {
      record.blocked.push(e);
    } else if (deed(e.decision)) {
      const d = deed(e.decision);
      if (e.kind === 'started') { d.state = 'started'; d.startedAt = e.at; d.startedN = e.n; }
      if (e.kind === 'failed') { d.state = 'failed'; d.failure = e.why; d.failedAt = e.at; }
      if (e.kind === 'done') { d.late = d.state === 'stopped'; d.state = 'done'; d.doneAt = e.at; d.paid = e.paid; d.receipt = e.receipt; d.mismatch = e.mismatch; d.notice = e.notice; d.actor = e.actor; d.outside = e.outside; }
    }
  }
  return record;
}

// Everything that rests on a sentence, also through other actions ("after": the flyer that names the hall).
export function restingOn(record, sentenceId) {
  const direct = record.deeds.filter((d) => d.sentence === sentenceId && (d.state === 'stopped' || d.state === 'done'));
  const found = new Set(direct.map((d) => d.id));
  for (let grew = true; grew;) {
    grew = false;
    for (const d of record.deeds) {
      if (!found.has(d.id) && ['go', 'started', 'done'].includes(d.state) && d.action.after?.some((id) => found.has(id))) { found.add(d.id); grew = true; }
    }
  }
  const all = record.deeds.filter((d) => found.has(d.id));
  return {
    stopped: all.filter((d) => d.state === 'stopped'),
    done: all.filter((d) => d.state === 'done' && d.sentence === sentenceId),
    lookAgain: all.filter((d) => d.state !== 'stopped' && d.sentence !== sentenceId),
  };
}

// Runs every past decision again on the record as it was at that moment.
export function replay(entries) {
  return entries.filter((e) => e.kind === 'decision').map((e) => {
    const now = decide(build(entries.filter((x) => x.n < e.n), e.damage), e.action, e.at);
    const same = now.verdict === e.verdict && now.rule === e.rule && now.sentence === e.sentence;
    return { id: e.id, same, was: e.verdict, now: now.verdict };
  });
}

// Replay uses the reading that was sealed together with each sentence. This reads the English again with today's code,
// so a page can say how many sentences would be read the same way now.
export function reread(entries, agents) {
  return entries.filter((e) => e.kind === 'said' && !e.answers && !e.takesBack)
    .map((e) => ({ id: e.id, same: JSON.stringify(read(e.words, { now: e.at, heardBy: e.heardBy, agents })) === JSON.stringify(e.rules) }));
}

// A saved record holds the raw turns, the seals and the public keys. So a copy on disk can be checked
// again from zero: no Meko, no network, using the keys and last entry supplied with the copy.
export function fromSaved({ config, keys, head, turns, run, town, lookups }) {
  const { entries, forged, damage } = verifyTurns(turns, { person: config.person, keys }, head);
  return { config, entries, ...build(entries, damage), forged, damage, replay: replay(entries), reread: reread(entries, config.agents), proof: { keys, head, turns }, run, town, lookups };
}

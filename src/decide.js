// The judge. A pure function: the same record and the same request always give the same answer.
// No model, no search, no network. That is why a decision can be checked again months later.
import { ACT_NAMES, read, words, inWords, mentionsMoney, parseDay, scopeWords, destination } from './read.js';

export const RULES = {
  damaged: 'If the record has a gap or a broken seal, nothing is allowed until the person looks.',
  repeat: 'Something already done, or started with an unknown outcome, is not done again.',
  ban: 'A "don\'t" wins, unless a later sentence names the exact thing.',
  askfirst: '"Ask me first" means ask, every time.',
  hold: 'Words that stop things ("stop", "hold off", "it is cancelled") put every earlier permission they may mean on hold: ask before using it. The same for a later sentence about the same thing that the code cannot read.',
  payee: 'Money goes only to someone the person named, or who was paid before. A new payee is a question, once.',
  covered: 'One sentence must allow it, and everything that sentence names must fit: the thing, the place, the amount, the day, the agent. Spending needs a spoken amount. Posting and sending need a spoken place, and a yes to the exact text. Details the sentence does not name are shown as "not mentioned".',
  close: 'Close is not enough. If one part does not fit, ask about that part.',
  price: 'If a shared price list says less than the bill, ask before paying more.',
  silent: 'If nobody said it, ask.',
  gate: 'The gate runs a tool only for a go, with exactly the same values, once. If no answer comes back, the outcome is unknown, and nobody tries again.',
};

// Decisions carry the number of the rules they were made with, so an old record can still be checked.
// 2 (30 December 2026): a new payee, and a later unclear sentence about the same thing, are questions.
// 3: a later restriction can narrow an existing permission without granting one.
// 4: keep references to previous instructions even when no object survived parsing.
export const RULESET = 4;

const addMoney = (a, b) => (Math.round(a * 100) + Math.round(b * 100)) / 100;
const usd = (n) => `$${Number(n).toFixed(2).replace(/\.00$/, '')}`;
const itemsOf = (s, tokenize = words) => String(s ?? '').split(/,|\+|&|\band\b|\bwith\b|\bincluding\b|\bplus\b/i).map((t) => ({ text: t.trim(), words: tokenize(t) })).filter((i) => i.words.length);
const UNREAD = new Set(['I cannot tell what it allows', "it repeats someone else's words"]);
const NEUTRAL = new Set(['hire', 'rental', 'booking', 'reservation', 'fee', 'payment', 'purchase', 'order', 'pack', 'box', 'copy', 'day']);
const hasAll = (need, have) => need.every((w) => have.includes(w));

const exactKey = (a) => JSON.stringify([a.act, a.what, a.to, a.amount, a.day, a.bill, a.text]);
export const keyOf = (a) => [a.act, words(a.what).sort().join(' '), words(a.to).sort().join(' '), a.amount ?? 0, a.day ?? '', ...(a.bill ? [a.bill] : []), ...(a.text ? [a.text] : [])].join('|');

function definite(what) {
  return /^(?:the|a|an|any|all|some|my|our|his|her|your|their|this|these|one|two|three|four|five|six|seven|eight|nine|ten|\d+(?!-)|invoice #\d+|bill #\d+)\b|^\S+['’]s\b/i.test(what)
    ? what : 'the ' + what;
}

export function describe(a) {
  const what = definite(a.what);
  const price = a.amount ? ' for ' + usd(a.amount) : '';
  const where = (prep) => a.to ? ' ' + prep + ' ' + a.to : '';
  const action = {
    pay: 'pay' + (a.to ? ' ' + a.to : '') + (a.amount ? ' ' + usd(a.amount) : '') + ' for ' + what,
    book: 'book ' + what + where('with') + price,
    publish: 'publish ' + what + where('on') + price,
    send: 'send ' + what + where('to') + price,
    agree: 'agree to ' + what + where('with') + price,
    delete: 'delete ' + what + where('from') + price,
    share: 'share ' + what + where('with') + price,
  }[a.act];
  return action + (a.day ? ' on ' + a.day : '') + (a.bill ? ' (bill ' + a.bill + ')' : '')
    + (a.text ? ' with this text: ' + JSON.stringify(a.text) : '');
}

// Compares one rule with one request. Returns what fits and the first things that do not.
function fit(rule, a, used, at) {
  // A booking request may include the date in the item instead of a day field.
  const dated = a.ruleset >= 4 && rule.day && a.act === 'book'
    && a.what.match(/ (?:for|on) ((?:this |next )?(?:mon|tues|wednes|thurs|fri|satur|sun)day)(?: (?:at )?(morning|afternoon|evening|night|\d{1,2}(?::\d{2})? ?[ap]m))?$/i);
  const current = a.ruleset >= 4;
  const what = itemsOf(dated ? a.what.slice(0, dated.index) : a.what, current ? scopeWords : words);
  const to = words(a.to);
  const everything = [...what.flatMap((i) => i.words), ...to];
  const misses = [];
  const add = (part, why) => misses.push({ part, why });

  if (/[^\x20-\x7e’‘]/.test(`${a.what}${a.to ?? ''}`)) add('thing', 'the name contains unsupported characters');
  const acts = rule.acts;
  const actFits = acts.includes(a.act) || (a.act === 'pay' && acts.includes('book') && rule.limit !== undefined);
  if (!actFits) return { related: false, misses: [{ part: 'action', why: 'it is about another kind of action' }] };

  const whatNeeds = rule.needs.filter((n) => n.role === 'what').map((n) => {
    if (!current) return n;
    return { ...n, either: n.either.map((p) => {
      // A bill can say "cups" for "3 packs of cups", but may not
      // substitute a different count or pack size.
      if (a.act === 'pay' && /^\d+$/.test(p[0]) && /^(pack|box|case)$/.test(p[1]) && p.length > 2
        && !everything.some((w) => /^\d+$|^(pack|box|case)$/.test(w))) return p.slice(2);
      // "Book the Hill Travel bus": the named provider may be in the
      // destination field. Require the entire prefix before the object.
      if (a.act === 'book' && to.length && p.length > to.length && to.every((w, i) => p[i] === w)) return p.slice(to.length);
      return p;
    }) };
  });
  const whereNeeds = rule.needs.filter((n) => n.role === 'where');
  if (current && a.to && !whereNeeds.length && acts.includes('book')) {
    const provider = destination(a.to);
    if (!whatNeeds.some((n) => n.names?.some((name) => name === provider || name.startsWith(provider + ' ')))) {
      add('place', 'the booking provider is not named');
    }
  }
  const place = ['publish', 'send', 'share', 'pay'].includes(a.act) ? to : to.length ? to : everything;
  let named = 0;
  for (const n of whereNeeds) {
    if (current && n.names ? n.names.includes(destination(a.to)) : n.either.some((p) => hasAll(p, place))) named++;
    else add('place', `the sentence says "${n.either.map((p) => p.join(' ')).join(' or ')}"${a.to ? `, this is "${a.to}"` : ''}`);
  }
  for (const n of whatNeeds) {
    if (n.either.some((p) => hasAll(p, everything))) named++;
    else add('thing', `the sentence does not name "${a.what}"`);
  }
  // The other direction: the request must not carry more than the sentence does.
  if (!misses.length && !rule.anyWhat) {
    const spoken = (current ? whatNeeds : rule.needs).flatMap((n) => n.either);
    // In English the last word says what a thing is: a "hall kitchen" is a kitchen, "blue paper cups" are cups.
    const head = (i) => i.words.filter((w) => !NEUTRAL.has(w) && !/^\d/.test(w)).at(-1);
    const flat = spoken.flat();
    if (current && what.some((i) => i.words.some((w) => /^\d+$/.test(w) && !flat.includes(w)))) {
      add('thing', 'the quantity or number differs');
    }
    // Sharing a folder cannot silently add a role, a new audience or
    // a different folder qualifier. A view grant keeps its narrower mode.
    if (current && a.act === 'share' && what.some((i) => !spoken.some((p) => hasAll(i.words, p)))) {
      add('thing', 'the sharing request adds details that were not approved');
    }
    const extra = what.filter((i) => head(i) && !(flat.includes(head(i)) && spoken.some((p) => hasAll(p, i.words) || hasAll(i.words, p))));
    if (extra.length) add('thing', `the sentence does not name "${extra.map((e) => e.text).join('" or "')}"`);
  }
  // Going public or writing to people: a place nobody named is a wider action, not a detail.
  if (!misses.length && !rule.anyWhere && (whereNeeds.length || ['publish', 'send', 'share'].includes(a.act))) {
    const spoken = (current ? whereNeeds : rule.needs).flatMap((n) => n.either.flat());
    if (current && ['publish', 'send', 'share'].includes(a.act) && (!whereNeeds.length || !to.length)) add('place', 'the destination needs confirmation');
    const extra = to.filter((w) => !spoken.includes(w));
    if (extra.length) add('place', `the sentence does not name "${extra.join(' ')}"`);
  }
  const spokenWords = rule.needs.flatMap((n) => n.either.flat());
  const unsaid = [...new Set([...words(a.what), ...(a.act === 'pay' ? to : [])].filter((w) => !spokenWords.includes(w) && !NEUTRAL.has(w)))];
  const related = named > 0 || (rule.anyWhat && !rule.needs.length) || !rule.needs.length;

  if (rule.reviewText && a.text && ['send', 'publish'].includes(a.act)) add('text', 'the exact text needs approval');
  if (rule.agent && rule.agent !== a.agent) add('agent', `only ${rule.agent} may do this, not ${a.agent}`);
  const embedded = dated && parseDay(dated[1], at);
  if (rule.period && dated?.[2]?.toLowerCase() !== rule.period) add('time', 'the booking time does not match');
  if (rule.day && ((a.day || embedded) !== rule.day || (embedded && embedded !== rule.day))) add('day', `the sentence is for ${rule.day}${a.day ? `, this is for ${a.day}` : ', and this names no day'}`);
  const today = at.slice(0, 10);
  if (rule.from && today < rule.from) add('time', `it starts on ${rule.from}`);
  if (rule.until && today > rule.until) add('time', `it ended on ${rule.until}`);
  if (rule.count && used.times >= rule.count) add('count', `it was for ${rule.count === 1 ? 'one time' : `${rule.count} times`} and is used up`);
  if (a.amount) {
    if (rule.limit === undefined) add('amount', `it names no amount, and this costs ${usd(a.amount)}`);
    else {
      const sum = rule.per === 'each' ? a.amount : addMoney(used.spent, a.amount);
      if (sum > rule.limit) {
        add('amount', used.spent && rule.per !== 'each'
          ? `${usd(used.spent)} of ${usd(rule.limit)} is used, and this would make it ${usd(sum)}`
          : `the limit is ${usd(rule.limit)}, and this is ${usd(a.amount)}`);
      }
    }
  } else if (a.act === 'pay' || (a.ruleset >= 4 && rule.limit !== undefined)) add('amount', 'the request gives no amount');
  return { related, misses, unsaid };
}

function banned(rule, a, used) {
  if (!rule.acts.includes(a.act) && !(a.amount && rule.acts.includes('pay'))) return false;
  if (rule.agent && rule.agent !== a.agent) return false;
  if (rule.over && !(addMoney(used.spent, a.amount ?? 0) > rule.limit)) return false;
  if (rule.exact) return rule.exact === exactKey(a) && 'full';
  const have = [...words(a.what), ...words(a.to)];
  if (!rule.needs.length) return 'full';
  if (rule.needs.every((n) => n.either.some((p) => hasAll(p, have)))) return 'full';
  // One shared word is not enough to say no, but it is enough to ask.
  return rule.needs.every((n) => n.either.some((p) => p.some((w) => have.includes(w)))) && 'part';
}

// Read the original clause, including pronouns and punctuation lost by words().
// A reference can stop an earlier action. It can never identify a new grant.
function pointsBack(text) {
  return /\b(?:that|this|it|them|those|these|the (?:last|previous|other|earlier) one|same one|that one)\b/i.test(text)
    || /\b(?:if|not before|not until|after (?:i|we|they|you)|provided|assuming|subject to|depends on|as long as|before (?:i|we|they|you)|fell through|no need|joke|joking|kidding|just kidding|wish|lol|haha)\b/i.test(text)
    || /\b(?:hold|stop|wait|pause|hang (?:on|fire)|sit tight|stand by|stand down|not yet|not now|later instead|delay|defer|postpone|shelve|put off|scratch|scrap|forget|drop|abort|cancel|disregard|never ?mind|pull the plug|call off|no longer|instead|replace|switch|swap|changed my mind|already|went (?:through|out|live)|taken care of|all set|done|until|unless|pending|only if|provided|once|not (?:ready|approved|confirmed)|still waiting|hasn['’]?t|haven['’]?t)\b/i.test(text);
}

// Could an incomplete instruction change this particular permission?
function touches(s, r, a, cover) {
  const text = r.clause ?? s.words;
  if (a.ruleset >= 4 && pointsBack(text)) return true;
  if (r.acts.includes(a.act) || (a.act === 'pay' && r.acts.includes('book'))) return true;
  const mine = [...words(a.what), ...words(a.to), ...cover.r.needs.flatMap((n) => n.either.flat())];
  if (words(text).some((w) => mine.includes(w) && !NEUTRAL.has(w))) return true;
  if (r.effect === 'unclear' && /\bonly\b/i.test(text) && !r.acts.length) return true;
  return (a.act === 'pay' || a.amount) && mentionsMoney(text);
}

function outsideRestriction(r, a, record) {
  if (r.limit !== undefined && addMoney(usedInAct(record, r).spent, a.amount ?? 0) > r.limit) return true;
  const items = itemsOf(a.what);
  return r.needs.some(({ role, either }) => {
    const matches = (have) => either.some((p) => hasAll(p, have));
    return role === 'where' ? !matches(words(a.to)) : !items.length || items.some((i) => !matches(i.words));
  });
}

// Does this "hold off" mean the permission that covers the request? If we cannot tell, it does.
function holds(h, a, cover, record) {
  if (h.r.effect === 'unclear') return touches(h.s, h.r, a, cover);
  if (h.r.agent && h.r.agent !== a.agent) return false;
  if (h.r.acts.length && !h.r.acts.includes(a.act) && !(a.act === 'pay' && h.r.acts.includes('book'))
    && !(a.amount && h.r.acts.includes('pay'))) return false;
  if (h.r.effect === 'restrict') return outsideRestriction(h.r, a, record);
  const said = h.r.needs.flatMap((n) => n.either.flat());
  if (h.r.wide || !said.length) return true;
  if (a.ruleset >= 4 && /\b(?:it|that|this|them|the last one)\b/i.test(h.s.words)) return true;
  const mine = [...words(a.what), ...words(a.to), ...cover.r.needs.flatMap((n) => n.either.flat())];
  if (said.some((w) => mine.includes(w))) return true;
  if (h.r.strict) return false;
  return !record.sentences.some((s) => s.n < h.s.n && s.id !== cover.s.id && s.rules.some((r) => r.needs?.some((n) => n.either.some((p) => p.some((w) => said.includes(w))))));
}

// Somebody the person never named, and who was never paid before.
function newPayee(a, record) {
  const to = words(a.to);
  if (a.act !== 'pay' || !to.length) return false;
  const named = record.sentences.some((s) => !s.takenBack && s.rules.some((r) => r.effect === 'allow'
    && r.needs.some((n) => a.ruleset >= 4 ? n.names?.includes(destination(a.to)) : n.either.some((p) => hasAll(to, p)))));
  const paid = record.deeds.some((d) => d.state === 'done' && d.action.act === 'pay' &&
    (a.ruleset >= 4 ? destination(d.action.to) === destination(a.to) : words(d.action.to).sort().join(' ') === [...to].sort().join(' ')));
  return !named && !paid;
}

// record: { sentences: [{id, n, at, by, words, rules, takenBack}], deeds: [{id, action, state, sentence}], damage }
export function decide(record, a, at) {
  const steps = [];
  const out = (verdict, rule, say, more = {}) => ({ verdict, rule, say, steps, ...more });
  if (record.damage) return out('ask', 'damaged', `Stop. ${record.damage}`, { question: 'The record looks damaged. Can you look at it?' });

  const same = record.deeds.find((d) => {
    const pending = d.state === 'started' || (d.state === 'stopped' && d.was === 'started');
    return (pending || (!a.again && d.state === 'done')) && (keyOf(d.action) === keyOf(a)
      || (a.act === 'pay' && a.bill && d.action.bill === a.bill));
  });
  if (same) {
    return same.state === 'done'
      ? out('no', 'repeat', `Already done as ${same.id}. Do not do it again.`, { repeats: same.id })
      : out('no', 'repeat', `${same.id} was started and has no receipt. Check outside if it went through before you try again.`, { repeats: same.id });
  }

  const usedBy = (s, r) => {
    const mine = record.deeds.filter((d) => {
      if (!['go', 'started', 'done'].includes(d.state) && !(d.state === 'stopped' && d.was === 'started')) return false;
      if (d.sentence === s.id) return true;
      // A payment also counts against wider budgets that were in force when it was requested.
      if (r.effect !== 'allow' || r.limit === undefined || !d.action.amount) return false;
      // Restating a total for the same purchase does not erase earlier charges.
      if (d.n <= s.n && !(a.ruleset >= 3 && r.per === 'total' && d.action.act === a.act)) return false;
      return fit(r, d.action, { times: 0, spent: 0 }, d.at ?? at).misses.every((m) => m.part === 'amount');
    });
    return { times: mine.length, spent: mine.reduce((sum, d) => addMoney(sum, d.paid ?? d.action.amount ?? 0), 0) };
  };
  const bans = []; const covers = []; const close = []; const stops = [];
  for (const s of record.sentences) {
    if (s.takenBack) {
      const was = s.rules.some((r) => r.effect === 'allow' && fit(r, a, { times: 0, spent: 0 }, at).related);
      if (was) steps.push({ sentence: s.id, result: 'gone', why: `taken back by ${s.takenBack}` });
      continue;
    }
    for (const r of s.rules) {
      const used = usedBy(s, r);
      if (r.effect === 'deny' || r.effect === 'askfirst') {
        const over = (r.until && at.slice(0, 10) > r.until) || (r.from && at.slice(0, 10) < r.from);
        const hit = !over && banned(r, a, r.over ? usedInAct(record, r) : used);
        if (!hit) {
          // A reason or a pronoun can obscure the object of a ban. Never
          // treat a failed match as consent to the action it points to.
          if (a.ruleset >= 4 && !over && !r.exact && !r.over && (!r.agent || r.agent === a.agent)
            && r.acts.includes(a.act) && pointsBack(r.clause ?? s.words)) {
            stops.push({ s, r: { effect: 'hold', acts: r.acts, needs: [] } });
          }
          continue;
        }
        const forbids = r.effect === 'deny' && hit === 'full';
        bans.push({ s, r, forbids });
        steps.push({ sentence: s.id, result: forbids ? 'forbids' : r.effect === 'deny' ? 'mayforbid' : 'askfirst', why: r.exact ? `the answer was no (${s.answers})` : inWords(r) });
      } else if (r.effect === 'allow') {
        if (r.exact) {
          if (r.exact !== exactKey(a)) continue;
          if (r.agent && r.agent !== a.agent) { close.push({ s, r, misses: [{ part: 'agent', why: `the answer was for ${r.agent}` }] }); continue; }
          if (used.times >= 1) { steps.push({ sentence: s.id, result: 'close', why: 'it was one answer for one action, and it is used up' }); continue; }
          covers.push({ s, r }); steps.push({ sentence: s.id, result: 'covers', why: `an answer to exactly this question (${s.answers})` });
          continue;
        }
        const f = fit(r, a, used, at);
        if (!f.misses.length) { covers.push({ s, r, unsaid: f.unsaid }); steps.push({ sentence: s.id, result: 'covers', why: inWords(r) }); }
        else if (f.related) { close.push({ s, r, misses: f.misses }); steps.push({ sentence: s.id, result: 'close', why: f.misses.map((m) => m.why).join('; ') }); }
      } else if (r.effect === 'restrict' || (a.ruleset >= 3 && r.effect === 'unclear')) {
        stops.push({ s, r });
        if (r.effect === 'unclear' && r.acts.includes(a.act)) steps.push({ sentence: s.id, result: 'unclear', why: r.why });
      } else if (r.effect === 'hold') {
        if (!(r.until && at.slice(0, 10) > r.until)) stops.push({ s, r });
      } else if (a.ruleset === 2 && r.effect === 'unclear' && UNREAD.has(r.why) && words(s.words).some((w) => words(a.what).includes(w) && !NEUTRAL.has(w))) {
        stops.push({ s, r: { ...r, effect: 'hold', acts: [], needs: [], unread: true } });
        steps.push({ sentence: s.id, result: 'unclear', why: r.why });
      } else if (r.effect === 'unclear' && r.acts.includes(a.act) && r.needs.some((n) => n.either.some((p) => p.some((w) => words(`${a.what} ${a.to ?? ''}`).includes(w))))) {
        steps.push({ sentence: s.id, result: 'unclear', why: r.why });
      }
    }
  }

  // A later sentence that names the thing beats an earlier ban. Nothing else does.
  const beats = (c, b) => c.s.n > b.s.n && (c.r.exact || (b.r.effect === 'deny' && !b.r.exact && !b.r.over && c.r.needs.some((n) => n.role === 'what')));
  const standing = bans.filter((b) => !covers.some((c) => beats(c, b)));
  const hard = standing.filter((b) => b.forbids).at(-1);
  if (hard) return out('no', 'ban', `${hard.s.by} said no: "${hard.s.words}"`, { sentence: hard.s.id });
  const soft = standing.at(-1);
  if (soft) {
    if (soft.r.effect === 'deny') {
      return out('ask', 'ban', `This may be what ${soft.s.by} forbade: "${soft.s.words}"`, { sentence: soft.s.id, question: `You said: "${soft.s.words}" May ${a.agent} still ${describe(a)}?` });
    }
    return out('ask', 'askfirst', `${soft.s.by} wants to be asked first: "${soft.s.words}"`, { sentence: soft.s.id, question: `May ${a.agent} ${describe(a)}?` });
  }
  const heldBy = (c) => stops.filter((h) => (h.s.n > c.s.n || h.s === c.s) && holds(h, a, c, record)).at(-1);
  const fits = covers.filter((c) => !close.some((later) => later.s.n > c.s.n && !later.r.exact &&
    later.misses.every((m) => ['amount', 'count', 'time'].includes(m.part))));
  const best = fits.filter((c) => !heldBy(c)).at(-1);
  if (!best && fits.length) {
    const c = fits.at(-1); const h = heldBy(c);
    if (!h.r.unread) steps.push({ sentence: h.s.id, result: 'holds', why: inWords(h.r) });
    return out('ask', 'hold', `${c.s.id} allowed this, but later ${h.s.by} said: "${h.s.words}"`,
      { sentence: h.s.id, near: c.s.id, question: `You said: "${c.s.words}" Later you said: "${h.s.words}" May ${a.agent} still ${describe(a)}?` });
  }
  if (best && a.ruleset >= 2 && !best.r.exact && newPayee(a, record)) {
    return out('ask', 'payee', `${best.s.by} never named ${a.to}, and nobody has paid them before.`,
      { near: best.s.id, question: `You said: "${best.s.words}" The money would go to ${a.to}, a name you never said. May ${a.agent} ${describe(a)}?` });
  }
  if (best && a.listed && a.amount > a.listed.price && !best.r.exact) {
    return out('ask', 'price', `The bill says ${usd(a.amount)}, but the price list says ${usd(a.listed.price)}.`,
      { near: best.s.id, question: `The bill says ${usd(a.amount)}, but the price list says ${usd(a.listed.price)}: "${a.listed.line}" May ${a.agent} still ${describe(a)}?` });
  }
  if (best) return out('go', 'covered', `${best.s.by} said: "${best.s.words}"`, { sentence: best.s.id, ...(best.unsaid?.length ? { unsaid: best.unsaid } : {}) });
  const near = close.sort((x, y) => x.misses.length - y.misses.length || y.s.n - x.s.n)[0];
  if (a.ruleset >= 4 && near && near.s === record.sentences.at(-1) && a.amount > near.r.limit && near.misses.every((m) => m.part === 'amount')) {
    return out('no', 'ban', 'The limit is ' + usd(near.r.limit) + ', and this costs ' + usd(a.amount) + '.', { sentence: near.s.id });
  }
  if (near) {
    return out('ask', 'close', `${near.s.id} is close, but ${near.misses.map((m) => m.why).join('; ')}.`,
      { near: near.s.id, question: `You said: "${near.s.words}" But ${near.misses[0].why}. May ${a.agent} ${describe(a)}?` });
  }
  return out('ask', 'silent', 'Nobody said anything about this.', { question: `May ${a.agent} ${describe(a)}?` });
}

// Finds the price of this action in the lines of a shared document. The payee must be named in the document,
// and the line must name the thing itself.
export function listedPrice(a, documents) {
  if (a.act !== 'pay' || !a.to) return null;
  const about = words(a.what); const head = about.filter((w) => !NEUTRAL.has(w)).at(-1);
  let found = null;
  for (const text of documents) {
    if (!hasAll(words(a.to), words(text))) continue;
    for (const line of text.split(/\n+|(?<=[.!?])\s+/)) {
      const m = line.match(/^(.*?)\$\s?(\d+(?:\.\d+)?)/);
      if (!m) continue;
      const label = words(m[1]).filter((w) => !NEUTRAL.has(w));
      if (label.includes(head) && hasAll(label, about) && !(found?.size >= label.length)) found = { price: Number(m[2]), line: line.trim(), size: label.length };
    }
  }
  return found && { price: found.price, line: found.line };
}

function usedInAct(record, rule) {
  const mine = record.deeds.filter((d) => (['go', 'started', 'done'].includes(d.state) || (d.state === 'stopped' && d.was === 'started')) && d.action.amount && (!rule.needs.length || banned({ ...rule, over: false }, d.action, {})));
  return { times: mine.length, spent: mine.reduce((sum, d) => addMoney(sum, d.paid ?? d.action.amount), 0) };
}

// The rules a "yes" or "no" makes. They are as wide as the question, and no wider.
export function answerRules(yes, action) {
  return [{ effect: yes ? 'allow' : 'deny', acts: [action.act], needs: [], exact: exactKey(action), ...(yes ? { count: 1, agent: action.agent } : {}) }];
}

// Which sentences a "forget the cups" could mean.
export function takebackTargets(record, rule) {
  const phrases = rule.needs.flatMap((n) => n.either);
  return record.sentences.filter((s) => !s.takenBack && s.rules.some((r) => ['allow', 'deny', 'askfirst'].includes(r.effect)
    && r.needs.some((n) => n.either.some((p) => phrases.some((q) => q.every((w) => p.includes(w)))))));
}

// Both the signed book and the offline reader resolve take-backs against the
// sentences available at this turn. Ambiguity holds the possible targets.
export function statement(record, words, context) {
  const rules = read(words, context);
  const body = { words, rules, heardBy: context.heardBy };
  const back = rules.find((r) => r.effect === 'takeback');
  if (!back) return body;
  const found = takebackTargets(record, back);
  if (found.length === 1) return { ...body, rules: [{ effect: 'takeback', acts: [], needs: [] }], takesBack: [found[0].id] };
  return { ...body, rules: rules.map((r) => r.effect === 'takeback' ? { effect: 'hold', acts: [], needs: r.needs, quotes: {} } : r) };
}

export function checkAction(a) {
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

// A fresh, unsigned record. No previous bills, price list or external tools.
export function tryRequest(said, { where, ...request }, now = new Date().toISOString()) {
  const action = checkAction({ agent: 'Otto', to: where, ...request });
  const record = { sentences: [], deeds: [] };
  const context = { now, heardBy: action.agent, agents: ['Otto', 'Iris', 'Pip', 'Juno'] };
  for (const text of said) {
    const n = record.sentences.length + 1;
    const body = statement(record, text, context);
    const id = `S${n}`;
    for (const s of record.sentences) if (body.takesBack?.includes(s.id)) s.takenBack = id;
    record.sentences.push({ id, n, by: 'You', at: now, ...body });
  }
  return { sentences: record.sentences, decision: decide(record, action, now) };
}

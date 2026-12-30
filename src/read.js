// Reads one spoken sentence into rules. Plain code, no model.
// It is narrow on purpose: when a sentence is not clear, the result is "unclear", and unclear never allows anything.
// Words that stop things are the other way round: they are read widely. "Hold off" and "it is cancelled" put earlier permissions on hold.

import { ACTS, instructions, itemTerm } from './english.js';
const ACT_OF = new Map(Object.entries(ACTS).flatMap(([act, words]) => words.map((w) => [w, act])));
export const ACT_NAMES = Object.keys(ACTS);

// These stop an action even when the sentence names it: "hold off on posting the poster".
const EMPTY = /\b(?:nothing|nobody|no[ -]?one|none|zero|nil|not a (?:single )?(?:cent|penny|dollar)|no (?:money|payments?|purchases?|spending|orders?)|no more (?:money|payments?|purchases?|orders?))\b/;
const FREEZE = /\b(?:freez(?:e|ing)|frozen|suspend(?:ed)?|block|ban|cease|discontinue)\b|\bi said no\b/;
const HOLD = /\bhold (?:off|on|it|everything|that)\b|\bon hold\b|\bput(?:ting)? (?:\w+ ){0,4}off\b|\bnot (?:yet|now|any ?more)\b|\b(?:wait|pause|halt)\b/;
// These stop something only when the sentence allows nothing else.
const HALT = /\b(?:stop|enough|revoke|withdraw|scratch (?:it|that)|never ?mind|forget it|leave it|scrap|skip|drop|abort|no more|no longer|changed my mind)\b/;
// The plan itself is gone, so every earlier permission may be meant.
const OFF = /\b(?:cancell?ed|called off|call off|calling off|postponed?|(?:is|are|it's|that's) off)\b/;
const FILLER = /\b(?:stop|yet|now|any ?more|actually|already|let's|put|proceed|continue|carry on|a (?:minute|moment|second|bit))\b/g;
const KEEP_GOING = /\b(?:don't|dont|do not|never|no need to|without) (?:stop|wait|hold|pause|halt|cancel|skip|drop|scrap|put)\w*/;

const SMALL = new Set(('a an the this that these those my our your their his her its me i you we they he she us of and or '
  + 'can may could should would will shall must please just only ok okay yes fine go ahead to be is are was it them him '
  + 'do does not dont never no any anything everything whatever anyone all some more than up at most in on for from with by '
  + 'have has ive been said about what one once time thing things so then now also too money dollar dollars usd out off let '
  + 'want need like s t back take taking bringing already still there here as if when until before after into onto total each per '
  + 'under over max maximum touch use forget above not card cards ask check tell first without let '
  + 'anywhere everyone everybody').split(' '));
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DAY_WORDS = `(?:(?:this |next )?(?:${DAYS.join('|')})(?:,? (?:the )?\\d{1,2}(?:st|nd|rd|th))?|\\d{1,2} (?:${MONTHS.join('|')})|(?:${MONTHS.join('|')}) \\d{1,2}|the \\d{1,2}(?:st|nd|rd|th)|today|tonight|tomorrow)(?:,? \\d{4})?\\b`;

const clean = (s) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
export const stem = (w) => w.replace(/'s?$/, '').replace(/(?<=..)(?:ies)$/, 'y').replace(/(?<=...)(?<!s)s$/, '');
export const words = (s) => (clean(s ?? '').match(/[a-z0-9][a-z0-9'-]*/g) ?? [])
  .filter((w) => !SMALL.has(w.replace(/'/g, ''))).map(stem).filter((w) => w.length > 1);

// Unlike the loose keywords used to find a possible stop, matching a grant
// must keep even one-digit counts and reference numbers.
const counts = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
export function scopeWords(s) {
  return (clean(s ?? '').match(/[a-z0-9][a-z0-9'-]*/g) ?? []).flatMap((w) => {
    if (/^\d+$/.test(w)) return [w];
    if (counts.includes(w)) return [String(counts.indexOf(w))];
    return words(w).map(itemTerm);
  });
}

// A name is not a bag of stemmed keywords. "Miles" differs from "Mile".
export function destination(s) {
  return clean(s ?? '').replace(/^[, ]+|[, .!?]+$/g, '').replace(/^the /, '').replace(/ (?:now|please)$/, '').trim();
}

export function parseDay(text, now) {
  const t = clean(text);
  const base = new Date(now);
  const day = (d) => d.toISOString().slice(0, 10);
  const plus = (n) => day(new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + n)));
  if (/\b(today|tonight)\b/.test(t)) return plus(0);
  if (/\btomorrow\b/.test(t)) return plus(1);
  const named = t.match(new RegExp(`(\\d{1,2}) (${MONTHS.join('|')})|(${MONTHS.join('|')}) (\\d{1,2})`));
  const nextDate = (month, date) => {
    const year = t.match(/\b(\d{4})\b/);
    const make = (y) => new Date(Date.UTC(y, month, date));
    let d = make(year ? Number(year[1]) : base.getUTCFullYear());
    if (!year && day(d) < plus(0)) d = make(base.getUTCFullYear() + 1);
    return d.getUTCMonth() === month ? day(d) : null;
  };
  if (named) return nextDate(MONTHS.indexOf(named[2] ?? named[3]), Number(named[1] ?? named[4]));
  const nth = t.match(/\b(\d{1,2})(?:st|nd|rd|th)\b/);
  if (nth) {
    let d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), Number(nth[1])));
    if (day(d) < plus(0)) d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, Number(nth[1])));
    const weekday = DAYS.findIndex((name) => t.includes(name));
    if (d.getUTCDate() !== Number(nth[1]) || (weekday >= 0 && weekday !== d.getUTCDay())) return null;
    return day(d);
  }
  const weekday = DAYS.findIndex((d) => t.includes(d));
  if (weekday >= 0) return plus(((weekday - base.getUTCDay() + 7) % 7) || 7);
  return null;
}

// Splits "You can book the hall, but don't pay a deposit. Just this once." into its parts.
function clauses(text) {
  return clean(text)
    .replace(/\b(don't|do not) forget to\b|\bno problem,?|\bfeel free to\b/g, (m) => (m.startsWith('feel') ? 'you can' : ''))
    .replace(/(?<![.!?]),?\s+(?:except(?: for)?|apart from|other than)\s+/g, ' but not ')
    .replace(/,\s+(?=not (?!more|over|above)|no (?!more than))/g, ' but ')
    .split(/(?<=[.!?;])\s+|,?\s+but\s+|;\s*/).map((s) => s.trim()).filter(Boolean);
}

// Also check the original words: a failed parse (even an unsupported currency)
// may have lost both the verb and the amount.
export function mentionsMoney(text) {
  return /\b(?:another|different|other) place\b|\b(?:make|change|reduce|lower|cut|set) (?:it|that) (?:to )?\d|\b(?:at most|no more than) \d/i.test(text)
    || /[$€£¥]|\b(?:pay\w*|paid|spend\w*|spent|buy\w*|bought|purchas\w*|order\w*|shop\w*|stores?|markets?|retailers?|vendors?|suppliers?|merchants?|sellers?|budget\w*|limit\w*|cap(?:ped)?|max(?:imum)?|ceiling|total|cost\w*|price\w*|bill\w*|invoice\w*|cash|money|funds?|card|credit|debit|bank|transfer\w*|charg\w*|dollars?|bucks?|cents?|usd|penny|dime|expensive|cheaper)\b/i.test(text);
}

function readClause(clause, { now, heardBy, agents = [] }) {
  let rest = ` ${clause} `;
  const take = (re) => { const m = rest.match(re); if (m) rest = rest.replace(m[0], ' '); return m; };
  const rule = { effect: 'unclear', acts: [], needs: [], quotes: {} };
  const quote = (part, m) => { rule.quotes[part] = m[0].trim(); };
  const has = (re) => re.test(clause);

  // In "wait until Jo signs", signing is a prerequisite, not the
  // action to pause. A named date can still supply a normal end date.
  if (/^(?:(?:please|actually|just) )*(?:wait|hold on|hold off|hang on|sit tight|pause|not|stop)[, ]+(?:until|till?|before|unless|for|while|pending)\b/.test(clause)
    && !new RegExp('^.*?\\buntil ' + DAY_WORDS + '[.!]*$').test(clause)) {
    return { effect: 'hold', acts: [], needs: [], wide: true, quotes: { stop: clause } };
  }
  if (/^share read-only /.test(clause)) {
    rule.access = 'view';
    take(/\bread-only\b/);
  }

  // Limits come out first, so their words are not mistaken for things.
  const once = take(/\b(just|only) (this|the|that) (one|once)\b|\b(just|only) once\b|\bthis once\b|\bone time( only)?\b|\bjust one\b|\bonly one\b/);
  if (once) { rule.count = 1; quote('count', once); }
  const beforeSeen = take(/\b(before|until|unless) i(?:'ve| have)? (?:\w+ )?(?:read|seen|checked|approved|say so|said so|ok|agree)\w*(?: (?:it|them|this|that))?|\b(?:ask|check with|tell) me (?:first|before)|\bwithout asking(?: me)?/);
  const until = take(new RegExp(`\\b(?:until|by|before) (?:the end of )?${DAY_WORDS}`));
  if (until) { rule.until = parseDay(until[0], now); quote('until', until); }
  else if (take(/\bthis week\b/)) rule.until = parseDay('sunday', new Date(Date.parse(now) - 864e5).toISOString());
  const from = take(new RegExp(`\\b(?:from|after|starting) ${DAY_WORDS}`));
  if (from) { rule.from = parseDay(from[0], now); quote('from', from); }
  const money = take(/(?:\b(?:up to|no more than|not more than|at most|under|max(?:imum)?(?: of)?|for|costs?)\s+)?(?:\$\s?(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?) (?:dollars|usd))(?: (in total|total|altogether|all in|each|per \w+))?/);
  if (money) {
    quote('limit', money);
    rule.limit = Number((money[1] ?? money[2]).replace(/,/g, ''));
    const amount = money[1] ?? money[2];
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(amount.replace(/,$/, '')) || rule.limit <= 0) rule.unsure = 'the amount is unclear';
    if (/\bunder\b/.test(money[0])) rule.limit = (Math.round(rule.limit * 100) - 1) / 100;
    rule.per = /each|per/.test(money[3] ?? '') ? 'each' : 'total';
  }
  if (/\$\s?\d|\d (?:dollars|usd)\b/.test(rest)) rule.unsure = 'it has two amounts, so I cannot tell which is for what';
  // A deadline on an action differs from the day a room is booked for.
  if (!until && !from && !/\b(?:book|hire|rent|reserve)\b/.test(clause)) {
    const today = take(/\b(?:today|tonight)(?=[.!? ]*$)/);
    if (today) { rule.from = rule.until = parseDay(today[0], now); quote('until', today); }
  }
  const day = take(new RegExp(`\\b(?:for |on )?${DAY_WORDS}`));
  if (day) {
    rule.day = parseDay(day[0], now); quote('day', day);
    const period = take(/\b(?:morning|afternoon|evening|night|at \d{1,2}(?::\d{2})? ?[ap]m)\b/);
    if (period) rule.period = period[0].replace(/^at /, '');
  }
  if (until && /^(?:don't|dont|do not|never) /.test(clause)) take(/\b(?:morning|afternoon|evening|night)\b/);

  if ([rule.day, rule.from, rule.until].includes(null) || new RegExp(`\\b${DAY_WORDS}`).test(rest)) rule.unsure = 'the date is unclear';
  // Keep the weekday in an item title such as "the Sunday newsletter".
  if (day && !rule.period && !/^(?:for|on) /.test(day[0])
    && /^(?:post|publish|send|email|share|delete) (?:the |our )$/.test(clause.slice(0, clause.indexOf(day[0])))) {
    rest = ' ' + day[0] + rest;
    delete rule.day; delete rule.quotes.day;
  }
  if (until && rule.until && until[0].startsWith('before ')) rule.until = new Date(Date.parse(rule.until) - 864e5).toISOString().slice(0, 10);
  if (from && rule.from && from[0].startsWith('after ')) rule.from = new Date(Date.parse(rule.from) + 864e5).toISOString().slice(0, 10);

  // Who may use it. By default every agent of this person may.
  const named = agents.find((a) => new RegExp(`\\bonly ${a.toLowerCase()}\\b|^\\W*${a.toLowerCase()},? (can|may|only)\\b`).test(clause));
  if (named) { rule.agent = named; rest = rest.replace(new RegExp(`\\b${named.toLowerCase()}\\b`), ' '); }
  else if (take(/\b(only you|just you|between us)\b/)) rule.agent = heardBy;

  const barred = agents.find((a) => /\b(don't|do not|never|can't|cannot|not)\b/.test(clause) && new RegExp(`\\b${a.toLowerCase()}\\b`).test(rest));
  if (barred) { rule.agent = barred; rest = rest.replace(new RegExp(`\\b${barred.toLowerCase()}\\b`), ' '); }
  const all = clause.match(/[a-z][a-z'-]*/g) ?? [];
  const verbs = [];
  for (const [i, w] of all.entries()) {
    // After "the" or "my" it is a noun: "delete the post" does not allow posting.
    if (/^(the|a|an|this|that|my|our|your|their|each|any|no|every|last)$/.test(all[i - 1] ?? '')) continue;
    if (verbs.length && !/^(?:and|or|then|to)$/.test(all[i - 1])) continue;
    const act = ACT_OF.get(w) ?? ACT_OF.get(w.replace(/(ing|ed|s)$/, ''));
    if (act) verbs.push(i);
    if (act && !rule.acts.includes(act)) { rule.acts.push(act); rest = rest.replace(new RegExp(`\\b${w}\\b`), ' '); }
  }
  if (!rule.acts.length && has(/\bput up\b|\bgo(es)? (live|public)\b/)) { rule.acts.push('publish'); rest = rest.replace(/\bput up\b/, ' '); }
  if (has(/\b(money|card)\b/) && !rule.acts.includes('pay')) rule.acts.push('pay');

  // What the sentence does.
  const goOn = has(KEEP_GOING);
  const deny = has(/\b(don't|dont|do not|never|must not|mustn't|cannot|can't|stop|not(?! more than))\b|^(and )?(no|not)\b/);
  const allow = has(/\b(can|may|go ahead|fine to|ok(ay)? to|allowed to|happy for you to|please)\b/)
    || ACT_OF.has(clause.match(/^[a-z-]+/)?.[0]) || /^put up\b/.test(clause);
  if (has(/\b(forget (what i said|about|the)|i take (that |it )?back|changed my mind|no longer)\b/)) rule.effect = 'takeback';
  else if (/\?["']?$/.test(clause)) rule.why = 'it is a question';
  else if (has(/\b(said|says|wrote|told me|according to)\b/)) rule.why = "it repeats someone else's words";
  else if (has(/\b(?:can we|may we|could we|we should|should we|i should|i can|we can|they can|he can|she can|would it|what if|thinking about)\b/)) rule.why = 'it is not a direct instruction';
  else if (has(/\b(wish|joking|joke|kidding|haha|lol|why not|imagine|suppose|i'd|we'd|maybe|perhaps|probably|i think|might|i guess|not sure)\b/)) rule.why = 'it is not certain';
  else if (beforeSeen && (allow || deny || rule.acts.length)) rule.effect = 'askfirst';
  else if (/\b(if|unless|as long as|once|when|provided|pending|assuming|until|after|before|subject to|depends on)\b/.test(rest)) rule.why = 'it has a condition I cannot check';
  else if (deny) rule.effect = 'deny';
  else if (allow) rule.effect = 'allow';
  if (rule.effect === 'unclear') rule.why ??= 'I cannot tell what it allows';

  // A ceiling with no object can reduce a budget, never create or raise one.
  // Accept only a complete amount and simple limit words. Leave conditions unread.
  const limitWords = rest.replace(/\b(?:actually|please|now|instead|you (?:can|may)|make it|keep it|the|new|budget|limit|cap|is|at most|at|to|max(?:imum)?|total|only|just|in|overall)\b/g, ' ');
  if (money && !rule.unsure && rule.per === 'total' && !/[^\s,.!:]/.test(limitWords)
    && (!rule.acts.length || (rule.acts.length === 1 && rule.acts[0] === 'pay'))) {
    return { ...rule, effect: 'restrict', acts: ['pay'], why: 'a ceiling, not permission to spend' };
  }
  if (has(EMPTY) || has(FREEZE) || (money && rule.limit <= 0) || (beforeSeen && !rule.acts.length)
    || (deny && rule.acts.includes('pay') && /\b(?:until|unless)\b/.test(rest))) {
    const pay = mentionsMoney(clause);
    const clear = /^(?:please )?(?:pay|spend|buy|order|purchase) (?:nothing|nobody|no[ -]?one|zero)[.!]*$/.test(clause);
    return { effect: clear ? 'deny' : 'hold', acts: pay ? ['pay'] : rule.acts, needs: [], quotes: { stop: clause } };
  }

  // Words that stop things. A question counts only as a request: "Can you hold off on the cups?"
  if (rule.effect === 'deny' && !goOn) {
    rest = rest.replace(FILLER, ' ');
    // A generic object ("another dollar", "anybody", "a payment") is not
    // an item that must appear on the bill for the prohibition to count.
    if (mentionsMoney(clause) && (!rule.acts.length || rule.acts.includes('pay'))) {
      if (!rule.acts.length) rule.acts.push('pay');
      rest = rest.replace(/\b(?:can't|mustn't|cannot|another|single|even|anybody|items?|stuff|else|again|further|right now|mak(?:e|ing)|plac(?:e|ing)|exceed|cents?|penn(?:y|ies)|dimes?|payments?|buying|shopping|spending|purchases?|orders?|cash|charges?)\b/g, ' ');
    }
  }
  if (goOn && !rule.acts.length) { rule.effect = 'unclear'; rule.why = 'it only says to go on'; }
  const asks = /\?["']?$/.test(clause) && !/^(can|could|would|will) you\b|\bplease\b/.test(clause);
  if (!goOn && !asks && (has(OFF) || (rule.effect !== 'deny' && rule.effect !== 'takeback' && has(HOLD))
    || (!rule.acts.length && rule.effect !== 'takeback' && (has(HOLD) || has(HALT)))
    || (rule.effect === 'deny' && !rule.acts.length && !words(rest).length))) {
    rule.effect = 'hold'; delete rule.why; delete rule.unsure; delete rule.limit; delete rule.per; delete rule.count;
    if (has(OFF)) { rule.wide = true; rule.acts = []; }
    for (const re of [HOLD, HALT, OFF, FILLER]) rest = rest.replace(new RegExp(re, 'g'), ' ');
  }

  // "Print and post the poster" is one thing. "Delete drafts and post photos" is two, and the parts would mix.
  if (verbs.some((v, i) => i && !(v - verbs[i - 1] === 2 && /^(and|or)$/.test(all[v - 1])))) rule.unsure ??= 'it names two actions at once; say them one at a time';
  if (has(/\b(?:instead|elsewhere|somewhere else|different|switch)\b/)) {
    rule.unsure = 'it changes an earlier instruction without saying exactly what it replaces';
  }
  if (rule.effect === 'allow' && rule.unsure) { rule.effect = 'unclear'; rule.why = rule.unsure; }
  const unsure = rule.unsure;
  delete rule.unsure;
  if (['deny', 'askfirst'].includes(rule.effect) && rule.limit !== undefined) {
    if (has(/\b(more than|over|above|exceed)\b/)) rule.over = true; else delete rule.limit;
  }

  // What it is about. Every phrase must match; inside a phrase, "cups and napkins" means either.
  rule.any = has(/\b(anything|everything|whatever|any|all)\b/);
  const pointer = /\b(it|them|that|this|those|these)\b/.test(rest.replace(/\b(this|that|these|those) (?=[a-z])/g, ' '));
  const phrases = rest.split(/(?<!-)\b(on|to|at|in|from|with|for|into|onto)\b(?!-)/);
  for (let i = 0; i < phrases.length; i += 2) {
    // "Spend up to $50 on cups": after "spend", the first "on" names the thing, not a place. So it does after "hold off".
    const thing = phrases[i - 1] === 'on' && (rule.effect === 'hold' || (/\b(spend|spending)\b/.test(clause) && !rule.needs.length));
    const isDestination = /^(on|to|at|in|from|into|onto)$/.test(phrases[i - 1])
      || (phrases[i - 1] === 'with' && rule.acts.some((a) => ['share', 'agree', 'book'].includes(a)));
    const role = i > 0 && !thing && isDestination ? 'where' : 'what';
    const tokenize = rule.effect === 'allow' && role === 'what' ? scopeWords : words;
    const either = phrases[i].split(/,|\band\b|\bor\b/).map(tokenize).filter((p) => p.length);
    if (either.length) {
      const need = { role, either };
      if (rule.effect === 'allow' && (role === 'where' || rule.acts.includes('book'))) {
        need.names = phrases[i].split(/,|\band\b|\bor\b/).map(destination).filter(Boolean);
      }
      rule.needs.push(need);
    }
  }
  // "Only napkins" and "Buy only napkins" filter an earlier grant.
  // A named agent or "only once" has already been handled above.
  if ((/\bonly\b/.test(rest) || (!rule.acts.length && /\bjust\b/.test(rest))) && !named && !['deny', 'hold', 'takeback', 'askfirst'].includes(rule.effect)) {
    if (!unsure && !has(/\?|\b(if|unless|maybe|when|said|says|not|except|until)\b/) && rule.needs.length) {
      rule.effect = 'restrict'; delete rule.why;
      if (rule.needs.length === 1 && has(/\b(?:shop|store|market|vendor|seller)\b/)) rule.needs[0].role = 'where';
    } else { rule.effect = 'unclear'; rule.why = 'the restriction is unclear'; }
  }
  if (rule.effect === 'allow') {
    if (rule.acts.includes('pay') && !rule.any && !rule.needs.some((n) => n.role === 'what')) {
      rule.effect = 'unclear'; rule.why = 'it does not say what the money is for';
    } else if (!rule.acts.length) { rule.effect = 'unclear'; rule.why = 'it names no action'; }
    else if (rule.acts.includes('pay') && rule.limit === undefined) { rule.effect = 'unclear'; rule.why = 'it gives no clear spending limit'; }
    else if (pointer && !rule.needs.some((n) => n.role === 'what')) { rule.effect = 'unclear'; rule.why = 'it points at something ("it", "that") without naming it'; }
    else if (!rule.needs.length && !rule.any) { rule.effect = 'unclear'; rule.why = 'it does not say what'; }
  }
  if (has(/\b(anywhere|everyone|everybody)\b/)) rule.anyWhere = true;
  if (rule.any && !rule.needs.some((n) => n.role === 'what')) rule.anyWhat = true;
  if (rule.effect === 'allow' && rule.acts.some((a) => ['send', 'publish'].includes(a))) rule.reviewText = true;
  delete rule.any;
  return rule;
}

export function read(text, context) {
  if (/[^\x20-\x7e\s—–]|"|(?:^|\s)'\w|\b(?:eur|gbp|cad|aud|sgd|jpy|cny|euros?|pounds?|yen)\b|[a-z]\$/.test(clean(text))) {
    return [{ effect: 'unclear', acts: [], needs: [], why: 'quoted words, unsupported characters or currency' }];
  }
  const rules = [];
  for (const clause of clauses(text).flatMap(instructions)) {
    if (/^(thanks|thank you|cheers|great|hi|hello|ok|okay|yes)[.!]*$/.test(clause)) continue;
    const rule = /[—–]/.test(clause)
      ? { effect: 'unclear', acts: [], needs: [], why: 'I cannot separate the instructions' }
      : readClause(clause, context);
    // "Cancel the cups" may mean an order that exists, or a permission. It does the first and holds the second.
    if (rule.effect === 'allow' && /^(?:please |you can |just )*cancel\b/.test(clause)) {
      const pay = mentionsMoney(clause);
      rules.push({ effect: 'hold', acts: pay ? ['pay'] : [], needs: pay ? [] : rule.needs, quotes: {}, strict: true });
    }
    const last = rules.at(-1);
    // Keep later restrictions and unread clauses visible to the judge, even
    // when a person puts two instructions in a single turn.
    if (rule.effect === 'restrict' && last?.effect === 'allow' && !rule.needs.length && last.limit !== undefined) {
      if (rule.limit > last.limit) { last.effect = 'unclear'; last.why = 'it has two amounts'; continue; }
    }
    const onlyLimits = !rule.acts.length && rule.effect === 'unclear' && !rule.needs.length;
    if (last && onlyLimits && (rule.count || rule.until || rule.from || rule.day || rule.agent || rule.limit !== undefined)) {
      if (last.limit !== undefined && rule.limit !== undefined) {
        last.effect = 'unclear'; last.why = 'it has two amounts'; continue;
      }
      // "Just this one."  and "Only until Friday." belong to the sentence before them.
      for (const k of ['count', 'until', 'from', 'limit', 'per', 'day', 'agent']) if (rule[k] !== undefined) last[k] = rule[k];
      Object.assign(last.quotes, rule.quotes);
      continue;
    }
    if (last && rule.effect === 'unclear' && /^(if|unless|except|provided|when|apart from|as long as)\b/.test(clause)) {
      for (const r of rules) if (r.effect === 'allow') { r.effect = 'unclear'; r.why = `I could not read "${clause}"`; }
      continue;
    }
    if (rule.effect === 'unclear') rule.clause = clause;
    if (last && rule.effect === 'deny' && !rule.acts.length) rule.acts = [...last.acts];
    if (rule.effect === 'deny' && !rule.acts.length) rule.acts = [...ACT_NAMES]; // "No balloons." forbids every action with balloons.
    rules.push(rule);
  }
  return rules.length ? rules : [{ effect: 'unclear', acts: [], needs: [], why: 'I cannot tell what it allows' }];
}

// A language model may help to read, but it can only make a rule narrower.
// Whatever it adds that the plain reading does not have is thrown away.
export function tighten(plain, model) {
  const rank = { allow: 0, askfirst: 1, unclear: 2, restrict: 2.5, hold: 2.5, deny: 3, takeback: 3 };
  const out = { ...plain };
  if ((rank[model.effect] ?? 2) > (rank[plain.effect] ?? 2)) out.effect = model.effect;
  if (plain.effect === 'allow' && model.acts) out.acts = plain.acts.filter((a) => model.acts.includes(a));
  if (plain.limit !== undefined && model.limit < plain.limit) out.limit = model.limit;
  if (model.count && !(plain.count <= model.count)) out.count = model.count;
  if (model.until && !(plain.until <= model.until)) out.until = model.until;
  if (model.agent && !plain.agent) out.agent = model.agent;
  if (plain.effect === 'allow' && model.needs) out.needs = [...plain.needs, ...model.needs];
  if (out.effect === 'allow' && !out.acts.length) { out.effect = 'unclear'; out.why = 'the readings do not agree'; }
  return out;
}

const VERB = { pay: 'spending', book: 'booking', publish: 'publishing', send: 'sending', agree: 'agreeing to terms', delete: 'deleting', share: 'giving access' };
const list = (xs, joiner = 'or') => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${joiner} ${xs.at(-1)}`;

// The rule in plain words, shown to the person when they say it.
export function inWords(rule) {
  if (rule.effect === 'unclear') return `Not clear, so it allows nothing: ${rule.why}.`;
  if (rule.effect === 'restrict') {
    const scope = rule.needs.map((n) => list(n.either.map((e) => e.join(' ')))).join(' at ');
    return `Limits earlier permissions${scope ? ` to ${scope}` : ''}${rule.limit !== undefined ? ` to $${rule.limit} in total` : ''}. This alone allows nothing.`;
  }
  if (rule.effect === 'takeback') return 'Takes back an earlier sentence.';
  if (rule.effect === 'hold') {
    const about = rule.needs.map((n) => ` about "${list(n.either.map((e) => e.join(' ')))}"`).join('');
    return `Puts ${rule.wide || !about ? (rule.acts.length ? list(rule.acts.map((a) => VERB[a])) : 'every earlier permission') : `earlier permissions${about}`} on hold${rule.until ? ` until ${rule.until}` : ''}. I ask before I use one.`;
  }
  const head = { allow: 'Allows', deny: 'Forbids', askfirst: 'Ask first before' }[rule.effect];
  const parts = [`${head} ${rule.acts.length === ACT_NAMES.length ? 'anything' : list(rule.acts.map((a) => VERB[a])) || 'anything'}`];
  for (const n of rule.needs) parts.push(`${n.role === 'where' ? 'to' : 'about'} "${list(n.either.map((e) => e.join(' ')))}"`);
  if (rule.access === 'view') parts.push('view only');
  if (rule.over) parts.push(`above $${rule.limit}`);
  else if (rule.limit !== undefined) parts.push(`up to $${rule.limit} ${rule.per === 'each' ? 'each time' : 'in total'}`);
  if (rule.count) parts.push(rule.count === 1 ? 'one time only' : `${rule.count} times`);
  if (rule.day) parts.push(`for ${rule.day}`);
  if (rule.from) parts.push(`from ${rule.from}`);
  if (rule.until) parts.push(`until ${rule.until}`);
  if (rule.agent) parts.push(`by ${rule.agent} only`);
  return `${parts.join(', ')}.`;
}

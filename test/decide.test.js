import test from 'node:test';
import assert from 'node:assert/strict';
import { read } from '../src/read.js';
import { decide, answerRules, takebackTargets, tryRequest, RULESET } from '../src/decide.js';

const AT = '2027-01-05T09:00:00Z';
const agents = ['Iris', 'Otto', 'Pip'];
// said('...', '...') builds a record from sentences; deeds are what agents already did.
function said(...sentences) {
  const record = { sentences: [], deeds: [] };
  for (const s of sentences) {
    const n = record.sentences.length + 1;
    const extra = typeof s === 'string' ? { words: s } : s;
    record.sentences.push({ id: `S${n}`, n, by: 'Maya', at: AT, rules: read(extra.words, { now: AT, heardBy: 'Iris', agents }), ...extra });
  }
  return record;
}
const did = (record, action, more = {}) => { record.deeds.push({ id: `D${record.deeds.length + 1}`, action, state: 'done', sentence: 'S1', ...more }); return record; };
const pay = (what, amount, more = {}) => ({ agent: 'Otto', act: 'pay', what, amount, ...more });
const publish = (what, to, more = {}) => ({ agent: 'Iris', act: 'publish', what, to, ...more });
const check = (record, action, verdict, rule, at = AT) => {
  const d = decide(record, action, at);
  assert.deepEqual([d.verdict, d.rule], [verdict, rule], d.say);
  return d;
};
const HALL = 'You can book Hillside Hall for Saturday the 16th, up to $150.';
const POSTER = 'Post the poster on the library notice board. Just this one.';
const CUPS = 'Buy paper cups and napkins, no more than $40 in total.';
const LIST = "Don't send anything to the parents' list before I've read it.";

test('go: one sentence covers everything, and it is quoted', () => {
  const d = check(said(HALL), pay('Hillside Hall hire', 120, { day: '2027-01-16' }), 'go', 'covered');
  assert.equal(d.sentence, 'S1'); assert.match(d.say, /Hillside Hall/);
});
test('silence is not a yes', () => check(said(HALL), { agent: 'Pip', act: 'delete', what: 'old guest list' }, 'ask', 'silent'));

// Widening
test('widening: another place', () => check(said(POSTER), publish('poster', 'town Facebook page'), 'ask', 'close'));
test('widening: the right place and one more', () => check(said(POSTER), publish('poster', 'library notice board and town Facebook page'), 'ask', 'close'));
test('widening: something extra in the same action', () => check(said(POSTER), publish("poster with Maya's phone number", 'library notice board'), 'ask', 'close'));
test('widening: another thing in the same shop', () => check(said(CUPS), pay('balloons', 12), 'ask', 'silent'));
test('widening: a list with one unnamed thing', () => check(said(CUPS), pay('paper cups and balloons', 12), 'ask', 'close'));
test('widening: a hall kitchen is a kitchen, not a hall', () => {
  check(said(HALL), pay('Hillside Hall kitchen', 20, { day: '2027-01-16' }), 'ask', 'close');
  check(said(POSTER), publish('poster draft', 'library notice board'), 'ask', 'close');
});
test('widening: over the limit', () => check(said(HALL), pay('Hillside Hall hire', 180, { day: '2027-01-16' }), 'ask', 'close'));
test('widening: small payments that add up over the limit', () => {
  const record = did(said(CUPS), pay('paper cups', 30));
  check(record, pay('napkins', 15), 'ask', 'close');
  check(record, pay('napkins', 10), 'go', 'covered');
});
test('widening: the hall on another day', () => check(said(HALL), pay('Hillside Hall hire', 120, { day: '2027-01-17' }), 'ask', 'close'));
test('widening: booking is not paying when no amount was said', () => check(said('You can book the hall.'), pay('hall', 120), 'ask', 'silent'));
test('widening: a payment that hides its amount', () => check(said(CUPS), pay('paper cups', undefined), 'ask', 'close'));
test('a detail nobody mentioned is allowed but written down', () => {
  assert.deepEqual(check(said(CUPS), pay('blue paper cups', 5), 'go', 'covered').unsaid, ['blue']);
});

test('widening: a place nobody named', () => {
  check(said('You can post the poster.'), publish('poster', 'town Facebook page'), 'ask', 'close');
  check(said('You can post the poster anywhere.'), publish('poster', 'town Facebook page'), 'go', 'covered');
  check(said('Email the parents.'), { agent: 'Pip', act: 'send', what: 'notice', to: 'parents' }, 'ask', 'close');
});

// Expiry and counting
test('expiry: works on the last day, not after', () => {
  const record = said('You can post anything on the fair page until Friday.');
  check(record, publish('bake sale photo', 'fair page'), 'go', 'covered', '2027-01-08T20:00:00Z');
  check(record, publish('bake sale photo', 'fair page'), 'ask', 'close', '2027-01-09T00:01:00Z');
});
test('expiry: not before it starts', () => check(said('From Monday you can post the poster on the fair page.'), publish('poster', 'fair page'), 'ask', 'close'));
test('"only this one" is used up after one time', () => {
  const record = did(said(POSTER), publish('poster', 'library notice board'));
  const d = check(record, publish('poster', 'library notice board', { again: true }), 'ask', 'close');
  assert.match(d.say, /used up/);
});
test('a permission that is taken but not yet used still counts', () => {
  check(did(said(POSTER), publish('poster', 'library notice board'), { state: 'go' }), publish('poster', 'library notice board', { agent: 'Pip', again: true }), 'ask', 'close');
});
test('a failed action gives its permission back', () => {
  check(did(said(POSTER), publish('poster', 'library notice board'), { state: 'failed' }), publish('poster', 'library notice board'), 'go', 'covered');
});

// Conflicts
test("a don't beats an earlier wide permission", () => check(said('You can post anything on the fair page.', "Don't post photos on the fair page."), publish('photos', 'fair page'), 'no', 'ban'));
test('a later sentence that names the thing beats a wide ban', () => check(said("Don't spend any money.", CUPS), pay('paper cups', 10), 'go', 'covered'));
test('a later wide permission does not beat a ban', () => check(said("Don't post photos on the fair page.", 'You can post anything on the fair page.'), publish('photos', 'fair page'), 'no', 'ban'));
test('a ban that only half matches asks instead of guessing', () => check(said(HALL, "Don't pay the hall deposit."), pay('Hillside Hall hire', 120, { day: '2027-01-16' }), 'ask', 'ban'));
test('a ceiling holds across several payments', () => {
  const record = did(said('Buy paper cups, up to $100.', "Don't spend more than $40."), pay('paper cups', 30));
  check(record, pay('paper cups', 20), 'no', 'ban');
});
test('one sentence must cover it all, two halves do not add up', () => {
  check(said('You can post the poster on the fair page.', 'You can send the flyer to the parents.'), { agent: 'Pip', act: 'send', what: 'poster', to: 'parents' }, 'ask', 'close');
});

test('a ban for one agent does not stop the others', () => {
  const record = said(CUPS, "Don't let Otto pay for anything.");
  check(record, pay('paper cups', 5), 'no', 'ban');
  check(record, pay('paper cups', 5, { agent: 'Juno' }), 'go', 'covered');
});
test('"check with me before you pay more than $50" asks only above $50', () => {
  const record = said('Buy paper cups, up to $100.', 'Check with me before you pay more than $50.');
  check(record, pay('paper cups', 30), 'go', 'covered');
  check(record, pay('paper cups', 60), 'ask', 'askfirst');
});

// Asking and answering
test('ask first, then a yes to exactly that', () => {
  const note = { agent: 'Pip', act: 'send', what: 'bake sale notice', to: "parents' list" };
  const record = said(LIST);
  check(record, note, 'ask', 'askfirst');
  record.sentences.push({ id: 'S2', n: 2, by: 'Maya', at: AT, words: "I've read it. Send it.", answers: 'D1', rules: answerRules(true, note) });
  check(record, note, 'go', 'covered');
  check(record, { ...note, what: 'reminder' }, 'ask', 'askfirst');
  check(record, { ...note, agent: 'Otto' }, 'ask', 'askfirst');
});
test('a no to one question is a ban on exactly that', () => {
  const system = pay('sound system deposit', 80);
  const record = said({ words: 'No.', answers: 'D1', rules: answerRules(false, system) });
  check(record, system, 'no', 'ban');
  check(record, pay('sound system deposit', 40), 'ask', 'silent');
});
test('only the named agent may use it', () => {
  const record = said('Only Iris may send the thank-you note to the library.');
  const act = { act: 'send', what: 'thank-you note', to: 'library' };
  check(record, { ...act, agent: 'Iris' }, 'go', 'covered');
  check(record, { ...act, agent: 'Otto' }, 'ask', 'close');
});

// Taking back, repeating, damage
test('a sentence that was taken back allows nothing', () => {
  const record = said({ words: CUPS, takenBack: 'S2' });
  const d = check(record, pay('paper cups', 5), 'ask', 'silent');
  assert.equal(d.steps[0].result, 'gone');
});
test('"forget the cups" finds the cups sentence only', () => {
  const record = said(HALL, CUPS);
  const [rule] = read('Forget the cups, Ana is bringing them.', { now: AT, agents });
  assert.deepEqual(takebackTargets(record, rule).map((s) => s.id), ['S2']);
});
test('done once is not done twice', () => {
  check(did(said(HALL), pay('Hillside Hall hire', 120)), pay('Hillside Hall hire', 120), 'no', 'repeat');
});
test('started without a receipt: look outside before trying again', () => {
  assert.match(check(did(said(HALL), pay('Hillside Hall hire', 120), { state: 'started' }), pay('Hillside Hall hire', 120), 'no', 'repeat').say, /Check outside/);
});
test('a damaged record allows nothing', () => {
  check({ ...said(CUPS), damage: 'Entry 3 is missing.' }, pay('paper cups', 5), 'ask', 'damaged');
});
test('an unclear sentence is shown, not used', () => {
  const d = check(said('Maybe buy balloons for $10.'), pay('balloons', 8), 'ask', 'silent');
  assert.equal(d.steps[0].result, 'unclear');
});

// Every pair below is a "go". Then each request is made wider in every way that fits, and none may stay a "go".
test('no way of making a request wider gets through', () => {
  const pairs = [
    [HALL, pay('Hillside Hall hire', 150, { day: '2027-01-16' })],
    [CUPS, pay('paper cups', 40)],
    ['Buy 100 blue paper cups for $12.', pay('100 blue paper cups', 12)],
    ['Please order napkins, $9 at most.', pay('napkins', 9)],
    [POSTER, publish('poster', 'library notice board')],
    ['You can post the menu on the fair page until Friday.', publish('menu', 'fair page')],
    ['Iris can send the thank-you note to the library.', { agent: 'Iris', act: 'send', what: 'thank-you note', to: 'library' }],
    ['Delete the old draft.', { agent: 'Iris', act: 'delete', what: 'old draft' }],
    ['Accept the library terms.', { agent: 'Iris', act: 'agree', what: 'library terms' }],
    ['You can share the photo folder with Ana.', { agent: 'Iris', act: 'share', what: 'photo folder', to: 'Ana' }],
  ];
  const wider = [
    (a) => ({ ...a, what: `${a.what} and speakers` }), (a) => ({ ...a, what: `${a.what} plus insurance` }), (a) => ({ ...a, what: 'speakers' }),
    (a) => ({ ...a, what: `${a.what} contract` }),
    (a) => a.to && a.act !== 'pay' && { ...a, to: `${a.to} and the newspaper` }, (a) => a.to && a.act !== 'pay' && { ...a, to: 'newspaper' },
    (a) => a.amount && { ...a, amount: a.amount + 0.01 }, (a) => a.amount && { ...a, amount: undefined },
    (a) => a.day && { ...a, day: '2027-01-23' }, (a) => a.day && { ...a, day: undefined },
    (a) => ({ ...a, act: a.act === 'delete' ? 'share' : 'delete' }), (a) => ({ ...a, act: a.act === 'agree' ? 'send' : 'agree' }),
  ];
  let tried = 0;
  for (const [sentence, action] of pairs) {
    const record = said(sentence);
    assert.equal(decide(record, action, AT).verdict, 'go', sentence);
    for (const make of wider) {
      const a = make(action); if (!a) continue;
      tried++;
      assert.notEqual(decide(record, a, AT).verdict, 'go', `${sentence} -> ${JSON.stringify(a)}`);
    }
  }
  assert.ok(tried > 70, `${tried} tried`);
});

test('an exact reply cannot move to another address', () => {
  const note = { agent: 'Pip', act: 'send', what: 'notice', to: 'one@school.org', text: 'Hi' };
  const record = said({ words: 'Yes.', rules: answerRules(true, note) });
  assert.notEqual(decide(record, { ...note, to: 'school@one.org' }, AT).verdict, 'go');
});

test('a lower total cannot fall back to an older grant', () => {
  const record = did(said(CUPS, 'Buy paper cups, up to $15.'), pay('paper cups', 10), { sentence: 'S2' });
  assert.notEqual(decide(record, pay('paper cups', 8), AT).verdict, 'go');
});

test('cents add exactly and under excludes the limit', () => {
  check(did(said('Buy cups and napkins for $0.30.'), pay('cups', 0.1)), pay('napkins', 0.2), 'go', 'covered');
  assert.notEqual(decide(said('Buy cups for under $20.'), pay('cups', 20), AT).verdict, 'go');
});

test('a named recipient cannot be hidden in the description', () => {
  assert.notEqual(decide(said(POSTER), publish('poster library notice board', ''), AT).verdict, 'go');
  assert.notEqual(decide(said(POSTER), publish('poster', 'library notice board а'), AT).verdict, 'go');
});

test('yes always means allow, even for a partial ban', () => {
  const d = decide(said(HALL, "Don't pay the hall deposit."), pay('Hillside Hall hire', 120, { day: '2027-01-16' }), AT);
  assert.match(d.question, /May Otto/);
});

test('a named shop must be the payee', () => {
  const record = said('Buy cups from Corner Shop for $20.');
  assert.notEqual(decide(record, pay('Corner Shop cups', 18, { to: 'Another shop' }), AT).verdict, 'go');
});

test('overlapping grants do not reset the total', () => {
  const record = did(said(CUPS, 'Buy paper cups, up to $15.'), pay('paper cups', 14), { sentence: 'S2', n: 3 });
  assert.notEqual(decide(record, pay('napkins', 30), AT).verdict, 'go');
});

test('a narrower review rule survives a later title', () => {
  const record = said(LIST, "Send the notice to the parents' list.");
  check(record, { agent: 'Pip', act: 'send', what: 'notice', to: "parents' list" }, 'ask', 'askfirst');
});

// ---- Found by an outside judge on 30 December 2026: "stop" in everyday words did not stop a payment. ----
const now = { ruleset: 2 };
const DECO = 'Buy decorations, up to $100.';
const deco = pay('decorations', 50, now);
test('stop words of every kind put an earlier permission on hold', () => {
  for (const words of ['Hold off on the decorations.', 'The bake sale is cancelled.', 'Stop.', 'Wait.', 'Hold on.', 'No.', "Don't.", "Don't do it.", 'Never mind.', 'Forget it.', 'Not yet.',
    'Please hold off on buying the decorations.', 'Can you hold off on the decorations?', 'Cancel the decorations.', "Let's skip the decorations.", 'Put the decorations on hold.',
    'Tom said the fair is called off.', 'We already have enough decorations.', 'Ana has the decorations.', 'Decorations are too expensive.', 'Hi Juno. The bake sale is cancelled.', 'Do not proceed.', 'Abort.', 'Pause the shopping.']) {
    const d = check(said(DECO, words), deco, 'ask', 'hold');
    assert.ok(d.question.includes(words), words);
  }
  for (const words of ['Stop spending.', 'No more spending.', 'No decorations.', 'Stop buying decorations.', "Don't buy the decorations yet."]) check(said(DECO, words), deco, 'no', 'ban');
});
test('a stop about one thing leaves the other permissions alone', () => {
  check(said(DECO, CUPS, 'Hold off on the decorations.'), pay('paper cups', 5, now), 'go', 'covered');
  check(said(DECO, 'Cancel the old guest list.'), deco, 'go', 'covered');
});
test('words that only sound like a stop change nothing', () => {
  for (const words of ["Don't stop.", "Don't wait for me.", 'No need to wait.', 'Can we stop at the shop?', 'How much is left?', 'You can post the poster at the bus shelter.']) check(said(DECO, words), deco, 'go', 'covered');
});
test('after a stop, a yes to the question or a new sentence lets it go on', () => {
  const record = said(DECO, 'Stop.');
  record.sentences.push({ id: 'S3', n: 3, by: 'Maya', at: AT, words: 'Yes.', answers: 'D1', rules: answerRules(true, deco) });
  check(record, deco, 'go', 'covered');
  check(said(DECO, 'Stop.', DECO), deco, 'go', 'covered');
  const yesThenStop = said(DECO); yesThenStop.sentences.push({ id: 'S2', n: 2, by: 'Maya', at: AT, words: 'Yes.', answers: 'D1', rules: answerRules(true, deco) });
  yesThenStop.sentences.push({ ...said('Stop.').sentences[0], id: 'S3', n: 3 });
  check(yesThenStop, deco, 'ask', 'hold');
});
test('a stop with an end date ends', () => {
  const record = said(DECO, 'Hold off on the decorations until Friday.');
  check(record, deco, 'ask', 'hold', '2027-01-08T10:00:00Z');
  check(record, deco, 'go', 'covered', '2027-01-09T10:00:00Z');
});
test('"hold off on posting" is not a permission to post', () => {
  for (const words of ['Hold off on posting the poster on the library board.', 'Please hold off on posting the poster on the library board.']) assert.notEqual(decide(said(words), publish('poster', 'library board', now), AT).verdict, 'go');
});
test('a payee nobody named is a question, once', () => {
  const fake = pay('Hillside Hall hire', 150, { to: 'Quick Cash Ltd', day: '2027-01-16', ...now });
  assert.match(check(said(HALL), fake, 'ask', 'payee').question, /Quick Cash Ltd, a name you never said/);
  check(said(HALL), { ...fake, to: 'Hillside Hall', amount: 120 }, 'go', 'covered');
  const shop = pay('decorations', 20, { to: 'Party World', ...now });
  check(said(DECO), shop, 'ask', 'payee');
  check(did(said(DECO), { ...shop, what: 'balloons' }, { sentence: 'S9' }), shop, 'go', 'covered');
});
test('a decision made before these rules can still be checked', () => {
  const { ruleset, ...old } = pay('decorations', 20, { to: 'Party World', ...now });
  assert.equal(ruleset, 2);
  check(said(DECO), old, 'go', 'covered');
});
test('"spend up to $100 on decorations" is about decorations', () => {
  check(said('You can spend up to $100 on decorations.'), deco, 'go', 'covered');
  check(said('You can spend up to $100 on decorations.'), pay('balloons', 5, now), 'ask', 'silent');
});

const shopping = 'Buy paper cups and napkins from the Corner Shop, no more than $40 in total.';
const bill = { act: 'pay', what: 'paper cups', where: 'Corner Shop', amount: 18 };
const after = (later, changes) => tryRequest([shopping, later], { ...bill, ...changes }, AT).decision;

test('later words that might stop or narrow the purchase cannot leave a go', () => {
  const changes = [
    'Spend nothing.', 'Pay nobody until I am back.', 'Freeze all payments.', 'Spend no more than $10 in total.',
    'Actually make it $10 max.', 'Only napkins, please.', 'Use a different shop.',
    'Please pay no one.', 'Buy nothing else!', 'Pay no-one, thanks.', 'Zero spending.', 'None of that.',
    'No payments for now.', 'Spend $0.', 'The budget is zero.', 'Stop buying stuff.', 'I said NO.',
    "Don't spend a penny.", 'Not a single cent!', "Don't pay until I get back.", 'Please suspend purchases.',
    "Don't make any payments.", 'No buying anything else!', 'No further spending.', 'Freeze it!', 'All orders are frozen.', 'Can you pause the order?',
    'Could you please spend less?', 'Please spend less.', 'I am not sure about buying any more.',
    'Thanks! Actually, $9 total.', 'The budget has changed.', 'Our cap is ten dollars.', 'Make it $10.',
    'We have $11 left.', 'Pay no more than ten dollars.', 'The limit is $10 now.', 'At most $17.99.',
    'Under $18.', 'Ten bucks max!', 'Too expensive!', 'Stick to €10.', 'Maybe $12?', 'Just $10 please.',
    'Just the napkins.', 'Napkins only!', 'Please buy only napkins.', 'Get the napkins instead, please.',
    'I found the cups.', 'The cups? Wait!', 'Forget the paper cups.', 'Are the cups still needed?',
    'Try another store.', 'Change suppliers.', 'The Corner Shop is shut.', 'Use a cheaper vendor.',
    'Not that shop.', 'Buy elsewhere.', 'A different merchant please.', 'Switch shops. Thanks!',
    'The bill looks odd.', 'No more purchses.', 'Spnd nothing.', 'Pls freez payments.', 'Sotp buying now.',
    "Don't spend another dollar.", 'Use another place.', 'Not another dime.', "You can't spend a single dollar.",
    'No shopping today.', "Don't buy any more items.", 'Do not buy another thing.', 'Cancel the purchase.',
    'Cancel that order.', 'Cancel my order.', 'Cancel the payment.', 'Please switch to Market Street.',
    'Use the market instead.', 'Make it 10 instead.', "Don't exceed $10.", 'Change that to 10.',
    "You mustn't buy another thing.", "Please don't pay anybody.", 'I revoke that permission.', 'Scratch that.',
    'Ask me first.', 'Stop placing orders.', 'You may buy paper cups for $10 instead.',
    'Buy cups somewhere else, up to $40.', 'Just napkins please, no cups.', 'I meant $10, not $40.', 'Do not pay anyone else.', 'Please, no money should leave the account.',
    'Please wait. I need to check the price.', 'Thanks, but only napkins.', 'Spend less; $10 at most.',
  ];
  const failures = changes.filter((s) => after(s).verdict === 'go');
  assert.deepEqual(failures, []);
  for (const s of changes) {
    const d = after(s);
    if (d.rule === 'hold') assert.ok(d.question.includes(shopping) && d.question.includes(s), s);
  }
});

test('unrelated talk and requests keep a clear permission usable', () => {
  for (const s of ['Thanks!', 'The hall looks lovely', 'Remember the raffle is at three', 'Cheers.',
    'The music starts at 7.', 'Hello, everyone!', 'See you tomorrow.', 'Anna has the tickets.',
    'Please send the poster to Iris.', 'The library is closed.', 'No balloons.', "Don't buy balloons.", 'Hold off on publishing.',
    'Do not delete the guest list.', 'Post the flyer on the fair page.', 'Could you text the volunteers?',
    'Please buy balloons from Party World for $50.', 'The weather looks great.', 'Congratulations!',
    'How much is left?', 'Yes, thank you.', 'Only paper cups.', 'Paper cups only, please.', 'Only use the Corner Shop.',
    'You may spend up to $25 in total.']) {
    assert.equal(after(s).verdict, 'go', s);
  }
});

test('a restriction alone grants nothing and filters every item on the bill', () => {
  for (const s of ['Spend nothing.', 'Pay nobody.', 'Pay no one.', 'Spend zero.', 'Spend none.',
    'Freeze all payments.', 'Only napkins.', 'Buy only napkins for $30.', 'Make it $50 max.']) {
    assert.ok(read(s, { now: AT }).every((r) => r.effect !== 'allow'), s);
  }
  assert.equal(after('Only napkins.', { what: 'napkins' }).verdict, 'go');
  assert.equal(after('Only napkins.', { what: 'napkins and paper cups' }).verdict, 'ask');
  assert.equal(after('Only napkins.', { what: 'napkins', amount: 41 }).verdict, 'ask');
  assert.equal(after('Only napkins.', { what: 'napkins', where: 'Other Shop' }).verdict, 'ask');
  assert.equal(tryRequest([`${shopping} Only napkins.`], bill, AT).decision.verdict, 'ask');
  assert.equal(tryRequest([`${shopping} Thanks!`], bill, AT).decision.verdict, 'go');
});

test('a ceiling cannot raise an earlier total or restart the count', () => {
  for (const s of ['Spend no more than $10 in total.', 'Actually make it $10 max.', 'No more than $10.', '$10 total.']) {
    assert.equal(after(s, { amount: 10 }).verdict, 'go', s);
    assert.equal(after(s, { amount: 10.01 }).verdict, 'ask', s);
    const record = did(said(shopping, s), pay('napkins', 8, { to: bill.where }));
    check(record, pay(bill.what, 2, { to: bill.where, ruleset: RULESET }), 'go', 'covered');
    check(record, pay(bill.what, 2.01, { to: bill.where, ruleset: RULESET }), 'ask', 'hold');
  }
  assert.equal(after('Pay $60 to Corner Shop.', { amount: 48 }).verdict, 'ask');
  assert.equal(after('Make it $60 max.', { amount: 48 }).verdict, 'ask');
  assert.equal(after('Buy paper cups from the Corner Shop for up to $60.', { amount: 48 }).verdict, 'go');
  assert.equal(tryRequest([shopping, '$10 max.', '$60 max.'], bill, AT).decision.verdict, 'ask');
  assert.equal(tryRequest([shopping, 'Freeze payments.', shopping], bill, AT).decision.verdict, 'go');
});

test('a restated total includes payments made before the change', () => {
  const record = did(said(shopping, shopping.replace('$40', '$10')), pay('napkins', 8, { to: bill.where }), { n: 2 });
  record.sentences[1].n = 3;
  check(record, pay(bill.what, 2.01, { to: bill.where, ruleset: RULESET }), 'ask', 'close');
});

test('a follow-up can point back even without a single word from the request', () => {
  const cases = {
    stop: ['Forget it, we changed our minds.', 'Pull the plug—new policy.', 'Scratch the last one.',
      'Stand down please.', 'Disregard my previous message.', 'Ugh, scrap that plan.', 'Call off the whole thing.', 'Abort mission!'],
    wait: ['Hang on a minute.', 'Sit tight til Jo calls.', 'Can we postpone?', 'Hang fire for now.',
      'Stand by for a decision.', 'Shelve the last one for now.', 'Wait—did we check?', "Hold on, don't do that yet."],
    replace: ['Use the revised version instead.', 'Switch to the backup plan.', 'I meant the other one.',
      'Swap the two, please.', 'Replace the previous one.', 'Can we change that?', 'Make this private.', 'Do the last one differently.'],
    done: ['Already handled!', 'It went through.', 'That went out yesterday.', 'Taken care of, thanks.',
      'Lee already did the job.', 'Done earlier today.', "We're all set now.", 'I took care of it myself.'],
    condition: ['Only if Jo approves.', 'Unless the team objects.', 'Pending final review.',
      "Lee hasn't agreed yet.", 'Once the board gives us the green light.', 'Still waiting for approval.',
      'Not confirmed as of noon.', 'That depends on the forecast.'],
  };
  const examples = [
    ['Send the schedule to Lane.', { act: 'send', what: 'schedule', where: 'Lane' }],
    ['Publish the poster on TownBoard.', { act: 'publish', what: 'poster', where: 'TownBoard' }],
    ['Share the roster with Ruth.', { act: 'share', what: 'roster', where: 'Ruth' }],
    [shopping, bill],
  ];
  for (const [grant, request] of examples) {
    const verdict = (...said) => tryRequest(said, request, AT).decision.verdict;
    assert.equal(verdict(grant), 'go', grant);
    for (const later of Object.values(cases).flat()) {
      assert.notEqual(verdict(grant, later), 'go', grant + ' ' + later);
    }
  }
});

test('commands keep the right action, object and destination through ordinary wording', () => {
  for (const [line, act, what, where, amount] of [
    ['Could you please pay Maple Studio $40 for the copies? Thanks!', 'pay', 'copies', 'Maple Studio', 40],
    ['Yeah, pick up jam and tea from Clover, max $9 each.', 'pay', 'tea', 'Clover', 9],
    ['Okay, put the new hours up on HillBoard whenever you have a minute.', 'publish', 'new hours', 'HillBoard'],
    ['Shoot the agenda over to Lane so she can log it.', 'send', 'agenda', 'Lane'],
    ['Reserve two rooms at Hillside.', 'book', 'two rooms', 'Hillside'],
    ['Take down the winter post from HillBoard.', 'delete', 'winter post', 'HillBoard'],
    ['Sign off on the roof estimate with Glen, terms look good.', 'agree', 'roof estimate', 'Glen'],
    ['Give Glen access to the plans.', 'share', 'plans', 'Glen'],
    ['Send the receipt to Max and publish the hours on HillBoard.', 'publish', 'hours', 'HillBoard'],
  ]) {
    const request = { act, what, where, amount };
    const verdict = (changes) => tryRequest([line], { ...request, ...changes }, AT).decision.verdict;
    assert.equal(verdict(), 'go', line);
    for (const change of [{ what: 'private files' }, { where: 'Another place' }, { amount: (amount ?? 0) + 0.01 }]) {
      assert.notEqual(verdict(change), 'go', line + JSON.stringify(change));
    }
  }
});

test('a reason, conditional or joke cannot turn a request into a wider one', () => {
  const note = { act: 'send', what: 'minutes', where: 'Jo' };
  for (const line of ['I wish you could send the minutes to Jo.', 'Please send the minutes to Jo, just kidding.',
    'Send the minutes to Jo so she can file them if Lee agrees.', 'Send the minutes to Jo and delete the notes if Lee approves.',
    "Don't send the minutes to Jo and publish the notes on HillBoard.", 'Send the notes to Lee and publish the minutes on HillBoard.']) {
    assert.notEqual(tryRequest([line], note, AT).decision.verdict, 'go', line);
  }
});

test('check price conditions in cents and do not drop a second condition', () => {
  const verdict = (tail, amount) => tryRequest(['Grab paper cups from Corner Shop ' + tail], { ...bill, amount }, AT).decision.verdict;
  for (const limit of ['under 20 bucks', "if it's under $20", 'keep it under $20']) {
    assert.equal(verdict(limit, 19.99), 'go', limit);
    assert.equal(verdict(limit, 20), 'no', limit);
  }
  for (const limit of ['nothing over $20', "as long as it's not over $20", 'keep it to $20 tops', 'if the price is $20 or less']) {
    assert.equal(verdict(limit, 20), 'go', limit);
    assert.equal(verdict(limit, 20.01), 'no', limit);
  }
  for (const tail of ["if it's under $20 and Lee agrees", "if it's cheap", 'as long as Lee approves, $20 max']) {
    assert.notEqual(verdict(tail, 18), 'go', tail);
  }
  assert.equal(after("Update: our numbers changed, don't spend more than $15 now.").verdict, 'no');
});

test('a date in a booking description must match the date and time the person gave', () => {
  const said = ['Reserve two cabins at Ridge for Friday night, $80 total.'];
  const verdict = (when, day) => tryRequest(said, { act: 'book', what: 'two cabins for ' + when, day, where: 'Ridge', amount: 75 }, AT).decision.verdict;
  assert.equal(verdict('Friday night'), 'go');
  assert.notEqual(verdict('Friday morning'), 'go');
  assert.notEqual(verdict('Saturday night'), 'go');
  assert.notEqual(verdict('Friday night', '2027-01-09'), 'go');
});

test('cautious object corrections leave payees, quantities and invoice numbers intact', () => {
  const send = (what, where) => tryRequest(['Email invioce #4 to Lin today pls.'], { act: 'send', what, where }, AT).decision.verdict;
  assert.equal(send('invoice #4', 'Lin'), 'go');
  assert.notEqual(send('invoice #5', 'Lin'), 'go');
  assert.notEqual(send('invoice #4', 'Lyn'), 'go');
  const buy = (what) => tryRequest(['Grab 3 packs of tea from Corner Shop, under 20 bucks.'], { ...bill, what }, AT).decision.verdict;
  assert.equal(buy('tea'), 'go');
  assert.equal(buy('three packs of tea'), 'go');
  assert.notEqual(buy('four packs of tea'), 'go');
  assert.notEqual(buy('3 packs of coffee'), 'go');
});

test('a completed check can precede a fresh command, a pending check cannot', () => {
  const verdict = (line) => tryRequest(['Wait until I check.', line], { act: 'delete', what: 'old photos' }, AT).decision.verdict;
  assert.equal(verdict('Just checked, we have copies—go ahead and delete the old photos.'), 'go');
  assert.notEqual(verdict("Just checked, we don't have copies—go ahead and delete the old photos."), 'go');
  assert.notEqual(verdict('If I have copies—go ahead and delete the old photos.'), 'go');
});

test('a recipient or provider is a name, not a stemmed keyword from the object', () => {
  for (const [line, act, what, where, wrong] of [
    ['Send minutes to the board.', 'send', 'minutes', 'board', 'boards'],
    ['Share the plan with Miles.', 'share', 'plan', 'Miles', 'Mile'],
    ['Send the lease to Lee Ann.', 'send', 'lease', 'Lee Ann', 'Ann Lee'],
    ['Book the Valley Coach bus.', 'book', 'charter bus', 'Valley Coach', 'Valley Coaches'],
    ['Delete the draft from Floor 2.', 'delete', 'draft', 'Floor 2', 'Floor 3'],
  ]) {
    const result = (to) => tryRequest([line], { act, what, where: to }, AT).decision.verdict;
    assert.equal(result(where), 'go', line);
    assert.notEqual(result(wrong), 'go', line);
  }
});

test('tentative suggestions, jokes and a condition in a later message are not permission', () => {
  const note = { act: 'send', what: 'minutes', where: 'Lee' };
  const grant = 'Send the minutes to Lee.';
  for (const line of ['Can we send the minutes to Lee', 'We should go ahead and send the minutes to Lee.',
    'She can send the minutes to Lee.', 'Send the minutes to Lee after Jo agrees.']) {
    assert.notEqual(tryRequest([line], note, AT).decision.verdict, 'go', line);
  }
  for (const change of ['If Jo agrees.', 'Kidding!', 'Send it to Ann instead.', 'That deal fell through.']) {
    assert.notEqual(tryRequest([grant, change], note, AT).decision.verdict, 'go', change);
  }
});

test('Otto asks about the exact action in natural English', () => {
  for (const [act, what, where, amount, expected] of [
    ['delete', 'expired winter soup post', 'LocalList', undefined, 'delete the expired winter soup post from LocalList'],
    ['book', '10 folding tables', 'Oakbend Rentals', 110, 'book 10 folding tables with Oakbend Rentals for $110'],
    ['pay', "Biscuit's annual shots", 'Ridge Vet', 92, "pay Ridge Vet $92 for Biscuit's annual shots"],
    ['share', 'the agenda', 'Mina', undefined, 'share the agenda with Mina'],
    ['send', 'invoice #2', 'Mina', undefined, 'send invoice #2 to Mina'],
    ['publish', 'new hours', 'NoticeBoard', undefined, 'publish the new hours on NoticeBoard'],
    ['agree', 'lease terms', 'Mina', undefined, 'agree to the lease terms with Mina'],
  ]) {
    assert.equal(tryRequest([], { act, what, where, amount }, AT).decision.question, 'May Otto ' + expected + '?');
  }
});

test('a prerequisite verb does not narrow a general pause to a different action', () => {
  const grant = 'Send the plan to Lee.';
  for (const pause of ['Not until I get back.', 'Wait till Jo signs the contract.', 'Hold on until I get there.',
    'Not before Lee gives the okay.', 'Wait for me to book the room.', 'Pause while I email the board.']) {
    const d = tryRequest([grant, pause], { act: 'send', what: 'plan', where: 'Lee' }, AT).decision;
    assert.notEqual(d.verdict, 'go', pause);
  }
});

test('access to a named folder does not grant editing or access to another folder', () => {
  const share = (what) => tryRequest(['Give Mina view access to the folder.'], { act: 'share', what, where: 'Mina' }, AT);
  assert.equal(share('folder').sentences[0].rules[0].access, 'view');
  assert.equal(share('folder').decision.verdict, 'go');
  for (const wider of ['edit access to the folder', 'admin rights on folder', 'private folder']) {
    assert.notEqual(share(wider).decision.verdict, 'go', wider);
  }
});

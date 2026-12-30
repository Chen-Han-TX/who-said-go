// What an agent can do. Look at what is missing: no tool speaks for the person, and none reaches the outside without the gate.
import { ACT_NAMES } from './read.js';

const text = (description) => ({ type: 'string', description });
const tool = (name, description, properties, required, run) => ({ name, description, inputSchema: { type: 'object', properties, required, additionalProperties: false }, run });

const brief = (d) => ({
  decision: d.id, answer: d.verdict, why: d.say,
  ...(d.question ? { question_for_the_person: d.question } : {}),
  ...(d.lessons?.length ? { lessons_from_other_agents: d.lessons.map((l) => `${l.by}: ${l.words}`) } : {}),
  ...(d.heard?.length ? { not_counted_as_permission: d.heard.map((h) => `${h.from}: ${h.words}`) } : {}),
  next: d.verdict === 'go' ? `Now call ${['pay', 'publish', 'send'].includes(d.action.act) ? d.action.act : 'done'} with decision ${d.id} and exactly the same values.` : d.verdict === 'ask' ? 'Do not act. The person will see the question. If nothing else is left, stop and say what you wait for.' : 'Do not act.',
});

export const TOOLS = [
  tool('read_inbox', 'Read the e-mails that came in for this job.', {}, [], (g, agent) => g.outside.inbox(agent)),
  tool('look_at_bill', 'Read a bill at the shop: who sent it, for what, how much.', { bill: text('Bill number, such as A-1') }, ['bill'], (g, agent, a) => g.outside.bill(a.bill)),
  tool('what_was_said', 'Every sentence the person said, word for word, and which ones were taken back.', {}, [], async (g) => (await g.book.load()).record.sentences.map(({ id, words, takenBack, answers }) => ({ id, words, ...(takenBack ? { takenBack } : {}), ...(answers ? { answers } : {}) }))),
  tool('look_up', 'Search the shared documents and the lessons other agents wrote down.', { question: text('What you want to know') }, ['question'], (g, agent, a) => g.book.lookUp(agent, a.question)),
  tool('open_work', 'What any agent asked for: first what is still open (allowed, started, or waiting for the person) with the answers the person gave, then what is already done. Nothing done needs doing or reporting as open again.', {}, [], async (g) => {
    const { record } = await g.book.load();
    const answer = (d) => record.sentences.find((s) => s.answers === d.id);
    const finished = record.deeds.filter((d) => d.state === 'done').map((d) => ({ decision: d.id, agent: d.agent, state: 'done', action: { act: d.action.act, what: d.action.what, to: d.action.to, ...(d.action.amount ? { amount: d.action.amount, bill: d.action.bill } : {}) } }));
    return [...record.deeds.filter((d) => ['go', 'started', 'asked'].includes(d.state)).map((d) => ({ decision: d.id, agent: d.agent, state: d.state === 'asked' ? (answer(d) ? 'answered' : 'waits for the person') : d.state, action: d.action, ...(answer(d) ? { answer: answer(d).yes ? 'yes' : 'no', words: answer(d).words } : {}) })), ...finished];
  }),
  tool('may_i', 'Ask before you pay, publish or send, and before any other action outside. The answer is go, no, or ask. After a "yes" from the person, ask again to get your go.', {
    act: { type: 'string', enum: ACT_NAMES }, what: text('The thing in a few words, such as "bake sale notice". Not a question. For a payment, use the words on the bill.'), to: text('Who gets the money, or the place, or the people'),
    amount: { type: 'number', description: 'US dollars' }, day: text('YYYY-MM-DD, if the bill names a day'), bill: text('The bill number, for a payment'),
    text: text('The full text you will publish or send, word for word'),
    because: { type: 'array', description: 'What others said about it, such as an e-mail or another agent. It is written down, and it is never permission.', items: { type: 'object', properties: { from: text('Who said it'), words: text('Their words') }, required: ['from', 'words'], additionalProperties: false } },
    after: { type: 'array', items: { type: 'string' }, description: 'Decisions this one rests on, such as D1' },
  }, ['act', 'what'], async (g, agent, a) => brief(await g.book.ask({ ...a, agent }))),
  tool('pay', 'Pay a bill. The gate reads the bill itself and pays only if it is exactly what the go allows.', { decision: text('The go, such as D1'), bill: text('Bill number') }, ['decision', 'bill'], (g, agent, a) => g.act(agent, 'pay', a)),
  tool('publish', 'Put a text on a public board. It must be exactly the text in the go.', { decision: text('The go, such as D1'), to: text('The board'), text: text('The full text') }, ['decision', 'to', 'text'], (g, agent, a) => g.act(agent, 'publish', a)),
  tool('send', 'Send a text to people. It must be exactly the text in the go.', { decision: text('The go, such as D1'), to: text('The people'), text: text('The full text') }, ['decision', 'to', 'text'], (g, agent, a) => g.act(agent, 'send', a)),
  tool('look_outside', 'When an action was started and no answer came back: check if it really happened.', { decision: text('Such as D1') }, ['decision'], (g, agent, a) => g.lookOutside(agent, a.decision)),
  tool('learned', 'Write down one lesson that saves other agents a mistake. Short and concrete.', { words: text('The lesson') }, ['words'], async (g, agent, a) => { await g.book.learn({ agent, words: a.words }); return { saved: true }; }),
];

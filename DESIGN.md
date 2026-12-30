# Who Said Go: design

**Name.** Who Said Go (`whosaidgo`). The first name, SaidSo, is taken: "Saidso – Lines to Keep" is an iPhone app. On 30 December 2026 we found no product, npm package, PyPI package or GitHub repository called whosaidgo. This was a quick web search, not a trademark check. Related work exists (AgentLedger, and IETF drafts on delegation receipts). From their summaries, they record tools and scopes; we start from the exact words a person said. Closer still are signed purchase mandates (Google's AP2, Mastercard's Verifiable Intent) and approval gateways for agents (SidClaw, Preloop). As far as their public pages say, there a person signs a mandate or approves a request. Here nobody fills in a mandate: the everyday sentence is the permission, and the record can walk back from the payment to that sentence.

**In one line.** Before an agent pays, publishes, sends, agrees, deletes or gives access, it asks: *which sentence allows this?* The answer is go, no, or one question for the person.

## Data on Meko

One datapack per project. One conversation for the person, one per agent. Each turn holds one **entry**: number, hash of the entry before it, body, and a seal (Ed25519 signature).

| Entry | Sealed by | Holds |
|---|---|---|
| `said` | the person | exact words, who heard them, the rules read from them, what it answers or takes back |
| `decision` | the judge | the request, the verdict, the rule, the sentence, what else was known, claims that did not count |
| `started`, `done`, `failed` | the judge | the last check, the receipt's hash, the real amount, who finished it |
| `blocked` | the judge | what an agent tried, what was allowed, what it really was |

Memories, learnings, knowledge and artifacts sit around this record. They help agents and readers. **They never decide.** The same goes for the copy in Postgres, which is there for questions in SQL ([why](MEKO.md#meko-and-postgres)).

## How a decision is made

Plain code (`src/read.js`, `src/decide.js`), no model. The first rule that fits wins:

1. **Damaged record.** A gap or a broken seal: allow nothing, call the person.
2. **Already done.** The same action is not done twice. Started without a receipt: look outside first.
3. **A "don't" wins**, unless a later sentence names the exact thing. A "don't" that only half fits becomes a question.
4. **"Ask me first"** means ask.
5. **"Stop" holds.** Words that stop things ("hold off", "it is cancelled", "never mind", a bare "no") put every earlier permission they may mean on hold, and the next request is a question that quotes both sentences. An unclear change to the action, goods, place or money can also trigger a question. A later total can lower a budget. A limit alone cannot raise it. “Only napkins” can narrow an existing shopping list.
6. **A new payee is a question**, once: money goes only to someone the person named, or who was paid before.
7. **Go** only if one single sentence allows it and everything it names fits: thing, place, amount, day, count, agent. Two halves do not add up. What it does not name is shown as "not mentioned". Posting and sending also need a yes to the exact text.
8. **Close is not enough.** Ask about the part that does not fit.
9. **Silence.** Ask.

Questions, "maybe", "if…", quoted speech and "post it" (what is *it*?) are read as **unclear**, and give no permission of their own. A missed connection to an earlier permission can still leave it open. The person sees the reading at once and can say it better.

## Only the person's own words count

- `say`, `answer` and `revoke` need the person's key, which is locked with a passphrase. Agents get an MCP server that has no such tool.
- An e-mail, a web page or another agent's "she said yes" is kept as **heard, not counted**, and shown next to the decision.
- Any program that reaches Meko can write under the person's name or rewrite a memory (we did both, see MEKO.md). Without the seal it is ignored and reported.
- Deleting a "don't" leaves a gap in the numbers. The number and hash of the last entry are also kept outside Meko, so cutting off the end is noticed too.

## A permission cannot grow

- Limits are taken from the words and checked in both directions: the request must contain what was said, and must not name more. A "hall kitchen" is a kitchen, not a hall. Small extra words ("blue" cups) pass, and are written down as not mentioned.
- Money needs a spoken number, and earlier payments count toward it. Publishing and sending need a spoken place.
- A "yes" to a question is exactly as wide as the question: this agent, this action, once.
- A language model may later help with reading. `tighten()` lets it only make a rule narrower. No model is connected yet.

## Taking a sentence back

Actions that were allowed but not started stop at once, because `start` checks again. Finished ones are listed: this was done because of those words. Actions that rest on those are marked "look again". A payment already under way can still report its receipt, marked as late.

## The gate: asking is not optional

```
 agent --(own token)--> gate --(only the gate has the key)--> bank, boards, mail
                         |  1. is there a go, for this agent, not used yet?
                         |  2. read the bill at the shop. Same thing, payee, amount, day?
                         |  3. look at the record one last time, then act once
                         +--> receipt from the outside --> record (Meko)
```

- Agents get an MCP server with no keys. An agent that never asks has nothing to act with.
- The gate does not believe the agent's description. It reads the bill itself. "Paper cups" with a bill for balloons is stopped, and both are written down.
- A text must be, letter by letter, the text the person said yes to.
- **Lost answer.** If the bank does not answer, the outcome is unknown, and the page says so. The next agent, from any vendor, must look outside first. No receipt is not proof that nothing happened, so nobody tries again.
- **Price list.** If a shared document says less than the bill, a go becomes a question. Documents can only make the answer narrower.

## The audit page

One file, made from the saved record. Click an action and walk back: receipt, last check, question, claims that did not count, the exact words. Blue is always the person's own words. A dashed box is always someone else's. The page also puts the bank's own list next to our record, holds the agents' full sessions, and says if the agents were real or a script. `report --print` makes a short paper version.

The saved record holds every turn, its seal and the public keys. The page checks them in the reader's own browser (WebCrypto), and `check --from` does it on the command line. Both show changed, dropped and moved entries. Neither can show that the whole file was swapped, keys included, so the printed report carries the fingerprint of the last entry. Replay runs the rules again on the saved reading of each sentence. It does not prove that the reading was right.

## The weakest point

**The gate only guards what is behind it.** If an agent also has a shell and your bank password, it does not need us. And on one computer, a program running as the same user could read the gate's key files. For real use, the gate belongs on another machine or under another user. We have not built that.

**English is wide, and the reader is narrow.** Reviewers found that “The bake sale is cancelled” and later “Spend nothing” could leave an earlier permission open. We added tests for those cases, lower budgets and changes of shop. The reader still depends on recognised words and can miss a change or ask unnecessarily. A bill for “Solo 9oz hot cup white 100ct” still fails to match “paper cups”. The two local runs in `demo/` used the earliest rules. All three real runs predate the latest reader changes. Replay uses each decision's saved rules.

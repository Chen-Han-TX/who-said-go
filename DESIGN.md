# Who Said Go: design

**Name.** Who Said Go (`whosaidgo`). The first name, SaidSo, is taken: "Saidso – Lines to Keep" is an iPhone app. On 30 December 2026 we found no product, npm package, PyPI package or GitHub repository called whosaidgo. This was a quick web search, not a trademark check. Related work exists (AgentLedger, and IETF drafts on delegation receipts). From their summaries, they record tools and scopes; we start from the exact words a person said.

**In one line.** Before an agent pays, publishes, sends, agrees, deletes or gives access, it asks: *which sentence allows this?* The answer is go, no, or one question for the person.

## Data on Meko

One datapack per project. One conversation for the person, one per agent. Each turn holds one **entry**: number, hash of the entry before it, body, and a seal (Ed25519 signature).

| Entry | Sealed by | Holds |
|---|---|---|
| `said` | the person | exact words, who heard them, the rules read from them, what it answers or takes back |
| `decision` | the judge | the request, the verdict, the rule, the sentence, what else was known, claims that did not count |
| `started`, `done`, `failed` | the judge | the last check, the receipt's hash, the real amount |

Memories, learnings, knowledge and artifacts sit around this record. They help agents and readers. **They never decide.**

## How a decision is made

Plain code (`src/read.js`, `src/decide.js`), no model. The first rule that fits wins:

1. **Damaged record.** A gap or a broken seal: allow nothing, call the person.
2. **Already done.** The same action is not done twice. Started without a receipt: look outside first.
3. **A "don't" wins**, unless a later sentence names the exact thing. A "don't" that only half fits becomes a question.
4. **"Ask me first"** means ask.
5. **Go** only if one single sentence covers everything: action, thing, place, amount, day, count, agent. Two halves do not add up.
6. **Close is not enough.** Ask about the part that does not fit.
7. **Silence.** Ask.

Questions, "maybe", "if…", quoted speech and "post it" (what is *it*?) are read as **unclear**, and unclear never allows anything. The person sees the reading at once and can say it better.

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

## The audit page

```
 Every action here leads back to something Maya said.
 [Who said Otto could pay $120?] [Who stopped the $80 payment?] [...]

 What the agents did              | Otto paid $120, because Maya said so.
 09:41 Otto paid $120      Done > |  o 09:42 paid, receipt
 11:15 Otto wanted $80     No     |  o 09:42 last check
 14:20 Iris put the poster Done   |  o 09:41 may I? -> go
 ...                              |  * 09:02 "You can book Hillside Hall ... up to $150."
                                  |  action | Maya's words   (what, money, day)
```

Blue is always the person's own words. A dashed box is always someone else's. The page is one file made only from the record, and each decision is run again to show that the answer does not change.

## The weakest point

**The judge believes the agent's description.** An agent can say "paper cups" and buy something else, or not ask at all. Also, on one computer, an agent running as the same user could read the judge's key file. So this keeps honest agents inside the words and makes mistakes visible. It is not a cage for a hostile program.

How the demo answers it today: every "go" is tied to exact values, and the page says plainly what it cannot know. A receipt above the allowed amount is marked in red (tested, not yet in the story). Next step: a small payment gate that holds the money tool itself and opens only for a "go" with the same values.

**Second weak point: English is wide, and the reader is narrow.** It will sometimes ask when a human would have understood. We chose that side on purpose: an extra question costs seconds.

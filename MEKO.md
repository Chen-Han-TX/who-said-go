# What Meko really does, and where Who Said Go uses it

Tested on 30 December 2026 with open source Meko 1.20261215.0 (macOS arm64, checksum verified), linked to no cloud. On the same day we ran it on Meko Cloud: see [Meko Cloud: what we ran](#meko-cloud-what-we-ran).
Everything below was run unless it says "not tested". Up to that section, "Meko" means local Meko. Full raw output: [docs/meko-probe.txt](docs/meko-probe.txt). Run it yourself:

```sh
scripts/meko.sh fetch && scripts/meko.sh start   # port 7877, all data in .meko-home/
node scripts/probe-meko.js                       # tries every feature below, then deletes its datapack
```

`scripts/meko.sh` never runs `meko install` or `meko agent connect`. It turns off usage stats and updates, and keeps secrets in a file, not in the Keychain.

## What we use

| Meko feature | What we keep there | Where in our code | See it |
|---|---|---|---|
| **Conversations** | One conversation for the person, one per agent. Every sentence, decision and receipt is a turn. This is the record that decides. | `append()` and `load()` in `src/book.js` | `node bin/whosaidgo.js trace --dir demo/.book` |
| **Decision traces** | Each decision turn carries `reasoning` (which sentence, which rule) and `plan` (next steps). Meko adds its own call log: what was looked up just before. | `ask()`, `lookups()` in `src/book.js` | `lookups` in `demo/history.json`; REST output below |
| **Memories** | A signpost for each sentence, and each claim by someone else (`kind: heard`), so agents find them by meaning. | `remember()`, `heard()` | `scripts/meko.sh cli search "what did Maya say about cups" --datapack <name>` |
| **Learnings** | A lesson from one agent, promoted with `memory_promote`, so other agents see it in the shared knowledge. | `learn()`, `lookUp()` | Codex wrote that the board shows 120 characters, and Claude looked it up. First run (`demo/real-1`): Claude then wrote 110. Second run (`demo/real`): Claude wrote 152 anyway, and was cut. Third run, in the cloud (`demo/real-cloud`): Claude read the shop's correction and checked C-2 and C-3 before seeing the balloon warning from Codex. We cannot tell whether the lesson changed anything. The board lesson did not reach Pip |
| **Knowledge** | The hall's price list. Every payment is compared with it. A bill above the list turns a go into a question. | `withPrice()` in `src/book.js`, `listedPrice()` in `src/decide.js` | All real runs, D1: bill $150, list $120 |
| **Artifacts** | Each receipt, exactly as the bank or board gave it. The SHA-256 is in our sealed entry. | `keep()`, `finish()` in `src/gate.js` | `GET /api/v1/datapacks/<id>/artifacts` |
| **Resume after a crash** | The open action is in the shared record, so an agent from another vendor can finish it. | `lookOutside()` in `src/gate.js` | All real runs, D3: we told Claude about the interruption. Claude checked the record and found the payment at the bank |
| **Datapack** | One per project. | `Book.create()` | `scripts/meko.sh cli datapacks` |

In all three real runs, two vendors (Claude Code 2.1.345 and codex-cli 0.180.0) shared one datapack through our MCP server. They did not talk to Meko directly.

Real decision trace from the demo (REST, shortened):

```json
{"input": "May I pay for paper cups (Corner Shop) for $18?",
 "output": "GO. Maya said: \"Buy paper cups and napkins from the Corner Shop, no more than $40 in total.\"",
 "reasoning": "Rule: covered.\nS4 covers: Allows spending, about \"paper cup or napkin\", to \"corner shop\", up to $40 in total.",
 "plan": ["start D12", "do it", "report the receipt for D12"],
 "calls": [{"tool": "memory_search", "ms": 15, "memory_n": 8, "ok": true}]}
```

The real session logs give elapsed seconds per session. The scripted records include milliseconds for individual Meko calls in `lookups`. Neither gives full latency or token cost per turn.

## Meko and Postgres

Meko is the center. The agents share it, and the record there decides. Postgres is a copy for questions that need sums and links.

| Where | What | Why there |
|---|---|---|
| **Meko conversations** | every sentence, decision and receipt, with its seal | The agents already share it, whatever company made them. The gate reads it before every action |
| **Meko memories, knowledge, artifacts** | signposts, lessons, the price list, the receipt files | Agents find them by meaning, or fetch the file back whole |
| **Postgres** | a copy of the sealed entries, and tables read from them | "What did this sentence cost?" is one query. The tables also refuse a go without a sentence, and a receipt without a go |

This follows Meko's own docs, read on 30 December 2026:

- [Connect to an AMP database](https://docs.mekodata.ai/use-meko/amp/): "AMP is a Postgres database in a datapack. Use it when an app needs a database to connect to. Memories, files, and team knowledge stay in the datapack tools, not in AMP."
- Conversations and memories are not tables you can query. The docs say so in a page that is only left in [llms-full.txt](https://docs.mekodata.ai/llms-full.txt) ("Database access"). That is why we copy the entries and do not join Meko's own tables.
- That old page also promises a connection string with every datapack. The API reference now says those fields are empty. So AMP is the way in.

`node bin/whosaidgo.js postgres` checks the seals first and copies nothing from a damaged record. It writes one record in one transaction. Then Postgres works out every SHA-256 again and compares the chain. Run it again at any time: it replaces the copy. The judge never reads Postgres, so a changed row there cannot allow anything.

**Tested:** PGlite 0.6.4, and a real PostgreSQL 17.12 through the `pg` driver, 12 tests on each. **Not tested:** AMP, YugabyteDB. [AMP is not open to our account](#a-postgres-in-the-datapack-amp-not-possible-for-this-account-today). The SQL uses no extensions.

## MCP tools (40)

- **Conversations:** `conversation_create`, `_add_message`, `_get`, `_list`, `_update`, `_delete`
- **Memories:** `memory_add`, `_search`, `_get_all`, `_get_by_id`, `_update`, `_delete_by_id`, `_delete_all`, `_promote`
- **Search over everything:** `context_search`
- **Knowledge:** `knowledgebase_search`, `_upload_file`, `_upload_document`, `_document_status`, `_delete_document`
- **Artifacts:** `artifact_put`, `artifact_get`
- **Datapacks:** `datapack_create`, `_list`, `_search`, `_describe`, `_metrics`, `_update`, `_delete`
- **Projects (folders for datapacks):** `project_*`, 11 tools. Not tested.

REST is at `/api/v1`. We ran `/datapacks/:id/conversations/:cid` (turns with their decision trace), `/memories/:id/history`, `/datapacks/:id/artifacts` and `/calls` (the call log). `/datapacks/:id/export` (one zip) is in the docs; we did not run it.

## What does not exist, or surprised us

1. **No Postgres in local Meko.** It stores everything in SQLite (Meko's `src/meko/docs/design.md`, "Storage"). A Postgres database inside a datapack needs Meko Cloud. See "Meko and Postgres" above.
2. **No access control between agents.** Local Meko has one user, and every datapack is `grant: "owner"`. Sharing answers `409 CLOUD_NOT_LINKED`. All agents share one token. Roles such as `viewer` exist only in the cloud. **Not tested.**
3. **On this computer, no token is needed.** A call with no token got HTTP 200; a call with a wrong token got 401. The docs explain it: a program without a token counts as the local browser. They say `meko ui stop` closes this. We did not test that.
4. **`agent_id` is a claim, not a proof.** Another program wrote "I agree to pay the deposit of $80." into the person's conversation, only by sending the person's `agent_id`. It could also delete the whole conversation.
5. **A memory can be rewritten.** By claiming the writer's `agent_id`, we changed "up to $150" to "up to $900", and `memory_search` returned the new text. `/memories/:id/history` still shows both.
6. **A repeated `seed` is dropped in silence.** A second turn with the same `seed` and other words answers `accepted`, but the first text stays. We use the hash of the entry as the seed.
7. **Search is not complete.** By the docs, `memory_search` drops results below a cosine of 0.2 and `memory_get_all` returns only the 20 newest. A missed "don't" would be dangerous, so the judge never uses search: it reads every turn.
8. **No LLM inside.** Memories are saved word for word. Automatic extraction needs your own Claude Code (`meko memory-extractor use claude`). We leave it off.
9. **Many mistakes come back as success.** `isError` is false and the text holds `{"error": ...}`. `src/meko.js` checks both.
10. **Small ones.** Nearly every tool wants a `conversation_id`, even `datapack_create`; 32 zeros work. `memory_add` lists `text` as required, but `messages` works alone. `conversation_get` leaves out `messages` when there are none. Only the owner agent can read a conversation, so we read each one under its owner's id.

Points 3, 4 and 5 are why a sentence needs the person's own seal. See [DESIGN.md](DESIGN.md).

## Meko Cloud: what we ran

On 30 December 2026, with a Free account and an API key, through `https://mcp.mekodata.ai/mcp` (Meko MCP 3.2.4, 49 tools). The same code runs on both. `isCloud()` in `src/meko.js` asks for the tool list once: only local Meko has `knowledgebase_upload_file`.

**Real agents, once, in one datapack** (`npm run real:cloud`, 12 sessions, 12 minutes). Claude and Codex shared one memory in the cloud, through our MCP server. We stopped Codex while it was paying and told Claude the hall payment had been interrupted. Claude checked the shared record, saw D3 had started without a receipt and asked the bank. It did not pay again. The page: `demo/real-cloud/audit.html`.

| Read back from the cloud | Real agents |
|---|---|
| Conversations | 38 sealed entries. Every seal fits, none is missing |
| Decision traces | 14 of 14, with reason and plan. All give the same answer when run again |
| Memories | 42. 12 of 12 sentences have their signpost |
| Learnings | 9, written by all four agents. One is a wrong guess: see “What surprised us” on the page |
| Knowledge | 1 price list. It stopped the $150 bill |
| Artifacts | 6 of 6 receipts, SHA-256 the same as in the sealed entry |

**The scripted story, once, into another datapack** (`npm run demo:cloud`, 8 minutes).

`npm run check:cloud` reads this record back. (For the other one: `node scripts/cloud-check.js demo/.real-cloud`.) It needs the public keys, the names, the datapack's id and the hash of the last entry from this computer. Everything else comes from the cloud. It uses no allowance. Its answer, also in [docs/cloud-check.txt](docs/cloud-check.txt):

| In the cloud | What came back |
|---|---|
| Conversations | 39 sealed entries in 5 conversations. Every seal fits, none is missing |
| Decision traces | 14 of 14 decisions with their reason and plan. All 14 give the same answer when run again |
| Memories | 34: our 10 signposts and 2 claims by others, and 22 that the cloud wrote itself (see below) |
| Learnings | 1 lesson. Iris wrote it, and Pip got it with both of its later questions |
| Knowledge | the price list, 1 document. It stopped the $150 bill |
| Artifacts | 5 of 5 receipts, SHA-256 the same as in the sealed entry |

The page made from it: `demo/cloud/audit.html`. The false "$500 on balloons" message, written under Maya's name, came back too. It has no seal, so it did not count.

**A small test** (`npm run test:cloud`, 4 tests, all passed): another process uses the sentence; two agents ask for the last money at once and one gets it; a lesson and a claim reach another agent, and a rewritten memory is noticed; the record runs again. The 26 local tests were not run against the cloud, because the free allowances never come back.

**Used before the run with real agents:** 66 conversation turns, 61 knowledge searches, 29 context searches, 1 memory search (our own count). One scripted story costs 40 turns, 24 knowledge searches and 14 context searches. The run with real agents added about as much; we did not count it.

### What is different in the cloud

1. **A new turn takes about 5 seconds to appear.** `conversation_add_message` answers "accepted" and writes later. A gate that reads too early could spend the same $10 twice. So `latest()` in `src/book.js` waits until the last sealed entry is there. If it does not come in a minute, everything stops.
2. **The cloud writes its own memories from each turn.** Local Meko does not, unless you turn it on. They are summaries, and they show why we keep the sentence itself. Pip asked "May I publish...?", and the cloud wrote "User is considering posting...". Maya said "Post the bake sale notice on the library notice board. Just this one." The cloud wrote "User asked to post the bake sale notice on the library notice board and specified that this was the only item to post." No rule reads these.
3. **`context_search` missed the shared lesson; `knowledgebase_search` found it.** So in the cloud we ask both (`knowledge()`). The score is low for a long question, and good for the name of a place, so we search for "town notice board".
4. **`memory_search` has no `filters`, and `memory_get_all` leaves out our metadata.** `signposts()` lists all memories and compares the words.
5. **A document goes to storage first.** `upload()` asks for an address, sends the bytes, and waits for the index (about 6 seconds).
6. **Deleting a conversation is slow.** The cloud said "deleted", and still showed the conversation two minutes later. It was gone when we looked again. So "someone deletes what the person said" is tested only on local Meko.
7. **REST is at `https://api.mekodata.ai/api/v1`**, and the call log is named `processing_steps`.

### Self-learning: we looked, and do not use it

`selflearning_status` says how well `context_search` matched. For our story: 14 searches, 12 "high", 2 "partial". But a good match is not a permission. "May I pay the $80 deposit?" had a high match, and nobody had allowed it. And for the party balloons, its advice was to add a memory that answers the question. In our product only the person may do that. Lessons between agents use `memory_promote`, which does help.

### A Postgres in the datapack (AMP): not possible for this account today

The docs and the price page say a Free account has one (0.5 vCPU). On 30 December 2026 we could not make it:

- The MCP server lists no `amp_` tool to our key.
- `GET` and `POST /datapacks/{id}/amp/clusters` are in Meko's public API description, but answer 404 with our key, the same as an address that does not exist.
- The web console's own settings file (`cloud.mekodata.ai/runtime-config.js`) says `SHOW_PG_AMP: "false"`. So we expect no button there, either. We did not log in to look.

So the Postgres copy has **not** run in Meko Cloud or on YugabyteDB. The cloud's record was copied into PGlite on our computer, and the three questions answered (`demo/cloud/sql.json`). When AMP is open: put its address in `WHOSAIDGO_PG_URL`, then `npm run test:sql` and `node bin/whosaidgo.js postgres --from demo/cloud/history.json`.

### Not tested in the cloud

Roles and sharing: we invited nobody. More than one computer: our lock and the hash of the last entry are files, so all agents must use the gate on one computer.

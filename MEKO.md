# What Meko really does, and where Who Said Go uses it

Tested on 30 December 2026 with open source Meko 1.20261215.0 (macOS arm64, checksum verified), linked to no cloud.
Everything below was run unless it says "not tested". Full raw output: [docs/meko-probe.txt](docs/meko-probe.txt). Run it yourself:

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
| **Learnings** | A lesson from one agent, promoted with `memory_promote`, so other agents see it in the shared knowledge. | `learn()`, `lookUp()` | Codex wrote that the board shows 120 characters, and Claude looked it up. First run (`demo/real-1`): Claude then wrote 110. Second run (`demo/real`): Claude wrote 152 anyway, and was cut |
| **Knowledge** | The hall's price list. Every payment is compared with it. A bill above the list turns a go into a question. | `withPrice()` in `src/book.js`, `listedPrice()` in `src/decide.js` | Real run, D1: bill $150, list $120 |
| **Artifacts** | Each receipt, exactly as the bank or board gave it. The SHA-256 is in our sealed entry. | `keep()`, `finish()` in `src/gate.js` | `GET /api/v1/datapacks/<id>/artifacts` |
| **Resume after a crash** | The open action is in the shared record, so an agent from another vendor can finish it. | `lookOutside()` in `src/gate.js` | Real run, D3: Codex was cut off while paying, Claude found the payment |
| **Datapack** | One per project. | `Book.create()` | `scripts/meko.sh cli datapacks` |

In both real runs, two vendors (Claude Code 2.1.345 and codex-cli 0.180.0) shared one datapack through our MCP server. They did not talk to Meko directly.

Real decision trace from the demo (REST, shortened):

```json
{"input": "May I pay for paper cups (Corner Shop) for $18?",
 "output": "GO. Maya said: \"Buy paper cups and napkins, no more than $40 in total.\"",
 "reasoning": "Rule: covered.\nS4 covers: Allows spending, about \"paper cup or napkin\", up to $40 in total.",
 "plan": ["start D12", "do it", "report the receipt for D12"],
 "calls": [{"tool": "memory_search", "ms": 15, "memory_n": 8, "ok": true}]}
```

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

1. **No Postgres in local Meko.** It stores everything in SQLite (Meko's `src/meko/docs/design.md`, "Storage"). Its docs say the cloud's replies have database fields (`db_access`, `ysql`) that local Meko strips, so Postgres needs a cloud account. **Not tested.**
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

## Meko Cloud later

Set `WHOSAIDGO_MEKO_URL` and `WHOSAIDGO_MEKO_TOKEN`. The plan, and the tables for Postgres, are in `src/cloud.js`. One known problem: `knowledgebase_upload_file` exists only in local Meko; the cloud needs `knowledgebase_upload_document`. **Nothing has been run against the cloud yet.**

# Who Said Go

You tell your AI agents a few things. They do many things. Later you ask: **who said they could do that?**

Who Said Go makes every agent ask first: *which sentence allows this?* It answers go, no, or one question for you. A gate holds the real tools and opens only for a go. The words and decisions live in [Meko](MEKO.md), a shared memory for AI agents. Every action leads back to your exact words, and words that are not yours never count.

![The audit page. One changed word, and the seal check in the browser turns red.](docs/audit.png)

**[Watch the film, 3:24](https://youtu.be/o-XM0KgsZJ8)** · **[Open the record of the real run](https://chen-han-tx.github.io/who-said-go/demo/real-cloud/audit.html)** · **[Open the scripted story](https://chen-han-tx.github.io/who-said-go/demo/audit.html)**

## See it now

Choose **Type your own sentence** at the top of either audit page. Edit the bill, then add “Spend nothing.” or “Only napkins, please.” This runs the current reader in your browser, without Meko or signatures. Nothing is sent or saved.

The same pages are in this folder:

| | Real agents | Scripted story |
|---|---|---|
| Who acts | Claude and Codex, 12 sessions | a script, so it always plays the same way |
| Where Meko ran | Meko Cloud | this computer, then again on Meko Cloud |
| Audit page | [`demo/real-cloud/audit.html`](https://chen-han-tx.github.io/who-said-go/demo/real-cloud/audit.html) | [`demo/audit.html`](https://chen-han-tx.github.io/who-said-go/demo/audit.html) |
| Short report, ready to print | [`demo/real-cloud/report.html`](https://chen-han-tx.github.io/who-said-go/demo/real-cloud/report.html) | [`demo/report.html`](https://chen-han-tx.github.io/who-said-go/demo/report.html) |

The scripted story as it came back from the cloud: [`demo/cloud/audit.html`](https://chen-han-tx.github.io/who-said-go/demo/cloud/audit.html).

Press **Check all seals** on the audit page, then change one word. We tried this in Chrome and in the Firefox and WebKit engines.

We ran the real story three times, and kept all three. `demo/real-1/` and `demo/real/` ran on local Meko, with older and looser rules.

The people, the shops and the money are invented. We wrote the jobs, Maya's lines and her answers in advance. The system prompt told the agents to ask through `may_i` and share lessons with `learned`. They chose the tool calls and wrote their replies. The scripted story also shows what no real agent did in our run: paying for something else, and going around the gate.

Two details about the film. We told Claude that the hall payment had been interrupted. It checked the record and asked the bank for the receipt. At 2:11, the balloon warning reached Claude after the shop had already named the right bills. We cannot tell whether the warning changed the outcome.

Every record carries seals, public keys and a reference to the last entry. The check verifies the signed content, order and number of entries against those supplied values. It cannot establish where the file came from or whether someone supplied an older copy or replaced the whole file, keys included. You can also run it from the command line. You need [Node](https://nodejs.org) 22.13 or newer, and no other packages:

```sh
node bin/whosaidgo.js check --from demo/real-cloud/history.json
node bin/whosaidgo.js trace D3 --from demo/real-cloud/history.json
npm test
```

## Measure the reader

```sh
node scripts/measure.js test/measure-example.json
```

Each case starts fresh. Put the person's sentences in `said`, in order. Supply one `action` and a `right` answer (`go`, `ask` or `no`). The optional `also_ok` accepts another answer or a list of answers. The command counts wrong approvals and unnecessary questions separately, then lists all failures. The six examples illustrate the format. They do not measure accuracy on unseen sentences.

## Ask it in SQL

Meko holds the record that decides. Postgres holds a copy, for sums and links: what was done because of each sentence and what it cost, which actions have no receipt, and what is touched if a sentence is taken back. The audit page shows all three, with their SQL. Why we split it this way: [MEKO.md](MEKO.md#meko-and-postgres).

```sh
npm install                 # a Postgres that runs inside Node (PGlite), and the pg driver; about 28 MB
npm run test:sql
WHOSAIDGO_PG_URL=postgresql://user:password@host:5432/db \
  node bin/whosaidgo.js postgres --from demo/real-cloud/history.json
```

The last line needs a Postgres of your own. It creates one schema there, `whosaidgo`. The tables are in `sql/schema.sql`. We ran them on PGlite and on PostgreSQL 17, not on YugabyteDB or in a Meko Cloud database yet. [Why](MEKO.md#a-postgres-in-the-datapack-amp-not-possible-for-this-account-today).

## Run it with Meko

You need a Mac with Apple Silicon and macOS 14 or newer, or Linux. We ran it on a Mac only. Everything stays in this folder. Put the folder somewhere with a short path, such as your home folder: Meko does not start when its data folder has a path longer than about 100 characters.

```sh
scripts/meko.sh fetch       # open source Meko, about 140 MB, kept inside this folder
scripts/meko.sh start
npm run test:meko           # against the real Meko
npm run demo                # plays the scripted story and writes its pages
npm run sql                 # asks the new record in SQL and adds the answers to the pages (after npm install)
npm run real                # 12 short runs with claude and codex; both must be logged in, and it uses your quota
scripts/meko.sh stop
```

`npm run real` and `npm run real:cloud` pass all settings on the command line. They do not change your Claude or Codex settings.

### Or with Meko Cloud

You need your own account at [cloud.mekodata.ai](https://cloud.mekodata.ai) and an API key (Settings, API Keys). Nothing to install but Node. It uses one datapack and about 40 conversation turns of the free allowance, which never comes back.

```sh
export WHOSAIDGO_MEKO_URL=https://mcp.mekodata.ai/mcp WHOSAIDGO_MEKO_TOKEN=mko_tkn_...
npm run demo:cloud          # plays the scripted story in your datapack, about 8 minutes
npm run check:cloud         # reads it back from the cloud and checks it; changes nothing, costs nothing
npm run test:cloud          # optional: 4 tests, 8 more turns, one more datapack (deleted at the end)
```

`npm run real:cloud` does the 12 real sessions there, in about 12 minutes. What we ran, and what differs: [MEKO.md](MEKO.md#meko-cloud-what-we-ran).

## Use it

```sh
whosaidgo() { node bin/whosaidgo.js "$@"; }
whosaidgo init --person Maya --agents Otto,Iris
whosaidgo say "Buy paper cups, no more than \$40 in total." --heard-by Otto
WHOSAIDGO_OUTSIDE_KEY=... whosaidgo gate --outside http://127.0.0.1:9000   # prints one token per agent
whosaidgo report audit.html                 # the audit page
whosaidgo report --print report.html        # the short report
```

Each agent gets the MCP server `node bin/whosaidgo.js mcp` with its own `WHOSAIDGO_GATE` and `WHOSAIDGO_TOKEN`. It has no key and no tool to speak for you.

The only outside we have connected is the small demo town in `demo/town.js`. A real bank or mail server needs its own adapter with the same six functions as `src/outside.js`.

The reader recognises a limited set of English instructions. A lower total can narrow a permission. “Only napkins” can narrow a shopping list. If the reader spots an unclear change to the action, goods, shop or budget, it asks about both sentences. It can miss unfamiliar wording or ask about harmless changes. “Buy paper cups” does not cover a bill that says “Solo 9oz hot cup white 100ct”: you get a question instead. With real shop wording there would be many such questions.

How it works: [DESIGN.md](DESIGN.md). What we use from Meko, and what we found: [MEKO.md](MEKO.md). License: [Apache-2.0](LICENSE).

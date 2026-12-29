# Who Said Go

You tell your AI agents a few things. They do many things. Later you ask: **who said they could do that?**

Who Said Go makes every agent ask first: *which sentence allows this?* It answers go, no, or one question for you. Every action leads back to your exact words, and words that are not yours never count.

![The audit page](docs/audit.png)

## See it now

Open `demo/audit.html`. It is one file and needs nothing else. The people and the money are invented, and the agents are a script; the record came from a real Meko.

## Run it

You need Node 22.13 or newer. There are no other packages to install.

```sh
npm test                    # reading and deciding, no Meko needed
scripts/meko.sh fetch       # open source Meko, about 140 MB, kept inside this folder
scripts/meko.sh start
npm run test:meko           # against the real Meko
npm run demo                # plays the story, writes demo/audit.html
scripts/meko.sh stop
```

## Use it

```sh
whosaidgo() { node bin/whosaidgo.js "$@"; }
whosaidgo init --person Maya --agents Otto,Iris
whosaidgo say "Buy paper cups, no more than \$40 in total." --heard-by Otto
whosaidgo ask --agent Iris --act pay --what "paper cups" --amount 18
whosaidgo start D1 && whosaidgo done D1 --paid 18 --receipt "Corner shop, 100 cups"
whosaidgo report audit.html
```

For agents, add the MCP server `node bin/whosaidgo.js mcp --dir <your .whosaidgo folder>`. It has no tool to speak for you.

How it works: [DESIGN.md](DESIGN.md). What we use from Meko, and what we found: [MEKO.md](MEKO.md).

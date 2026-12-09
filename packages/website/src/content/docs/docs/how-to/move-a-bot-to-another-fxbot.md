---
title: "Move a bot to another fxbot"
description: "Move one bot to another fxbot that has bots of its own, as one file locked with a passphrase you pick. It carries on there as it was: every chat word for word, its memories, library, keys, and each plugin's part. On the old fxbot it stops."
---

A bot can move to another fxbot, one with bots of its own, and carry on there as it was: every chat word for word, so it picks up mid-thought, its memories, its library, its keys, and each plugin's part, such as its pages, routines, and its computer's home. It travels as one file, locked with a passphrase you pick. Since fxbot 0.15.0.

It's a move, not a copy. Once the file is made, the bot runs nothing on the old fxbot, and shows there as moved until you delete it. Nothing on the new fxbot changes but what the bot brings.

To move a whole fxbot to a new machine, every bot with it, back up and restore instead: see [Move to a new machine](/docs/how-to/back-up/#move-to-a-new-machine).

Before you start:
- **Both fxbots run the same release.** A file from another release is refused, so [update](/docs/how-to/update/) both first.
- **Add the bot's plugins to the new fxbot,** at the same versions, such as pages, routines, or discord. A part whose plugin isn't there can be left out.
- **For its computer's home,** [set up the computer](/docs/how-to/give-bots-a-computer/) on the new fxbot.

## Export it

1. On the old fxbot, open the bot's edit screen: **Edit** in the panel beside its chat.
2. At the bottom, **Move to another fxbot** says what its file holds: its chats, messages, memories, and library items, with their size.
3. Type a passphrase of at least 12 characters, twice, then choose **Export**, and confirm. fxbot keeps no copy of it, and the file can't be opened without it.
4. The export shows each step as it goes: the plugins, the chats, the library, the records, and each plugin's own part. A big computer's home takes a while.
5. Choose **Download**. The file, such as `ada-2026-12-08.fxbot`, downloads once. If you don't download it, it goes from the old fxbot after an hour.

The file holds the bot's keys, and its computer's home holds its browser's sign-ins. Keep the file and its passphrase as carefully as the keys themselves: together they open both.

## Import it

1. On the new fxbot, choose **New bot**, the **+** at the top of the sidebar, then **Import a bot**.
2. Choose **Pick the file**. It's sent to fxbot, with its progress.
3. Type its passphrase, and choose **Open**. fxbot shows what the file brings, and anything that stops it. See [Before it imports](#before-it-imports).
4. Choose **Import**. When it's done, the bot opens, on at once: its routines and chat apps run from here, and its computer starts when it's next used.

Through [web pairing](/docs/how-to/pair-another-device/), a big file can take a long time each way. The commands below take a file of any size.

## With the commands

On the machine, the `fxbot` command does the same through the running fxbot: `fxbot` in the app, and `sudo fxbot` on a server. Name the bot by its name or its id:

```sh
fxbot bot export Ada
```

It says what the file holds and what stops, asks for the passphrase twice, shows each step, and writes the file in the folder you're in, such as `ada-2026-12-08.fxbot`, readable only by you. Name another file after the bot's name, such as `fxbot bot export Ada ~/ada.fxbot`.

Copy the file to the other machine, then:

```sh
fxbot bot import ada-2026-12-08.fxbot
```

It sends the file, asks for the passphrase, and prints what the file brings. For each plugin that can't take its part, it asks whether to import without it. Then it asks `Import Ada, on at once? [y/N]`. See [Commands](/docs/reference/commands/#fxbot-bot).

## What comes

| What | How it comes |
| --- | --- |
| Its settings and look | As they were, but not pinned |
| Its chats | Every one word for word: its chat with you, which carries on mid-thought, and its [past sessions](/docs/how-to/open-an-earlier-conversation/) |
| Its memories | With their vectors. Team memories it saved itself come as its own: the new fxbot's other bots don't get them, and on the old fxbot they stay the team's. |
| Its library | Every item it has. An item the new fxbot holds already, the same bytes, stays one item, and the bot's old links to it still open. |
| Its providers | The one it uses, and any its earlier chats ran on, with their ids and keys, so each chat carries on as it was. The new fxbot may then have two entries for one service. One the new fxbot has already, by the same id, as after a restore, stays as it is. One signed in with your account, such as ChatGPT, comes without its sign-in: sign in again in **Settings** › **Providers**. |
| MCP servers and skills | Those on for it, with their settings, keys, and the tools you allowed. One the new fxbot doesn't have is added, on for this bot alone. A server that isn't one of fxbot's picks is added only with unvetted plugins on there, with **Show unvetted plugins** in **Plugins**, and otherwise comes as a note. A code plugin it had on that isn't on the new fxbot comes as a note: add it from **Plugins**. |
| Its switches | Each plugin's switch in its settings, for the plugins the new fxbot has |

Each plugin brings its own part:

| Plugin | Brings |
| --- | --- |
| pages | Its pages, their versions, and what's saved |
| routines | Its routines and their runs. They run on the new fxbot at their times. A run going when it left is stopped. |
| soul | Its soul and its versions |
| dreams | Its nights, the changes in its journal, and the skills its dreams wrote |
| subagents | Its subagents. One working when it left is stopped. |
| permissions | Its modes and rules. A request waiting for you ends with the move. |
| phone | Its voice, its callbacks, and its calls' records. A call it's on ends when the file is made. The phone line and your number are each fxbot's own. |
| gateways | Its places in chat apps, and the channels it listens in. Your pairing with an app comes too, when the new fxbot isn't paired with it. |
| discord | Its channel's webhook, so it writes there with its own name and face, its roles in your servers, and the app, as below |
| telegram | Its contact, its own Telegram bot, as below |
| computer | Its home, `/root`, with its files and its browser's sign-ins, as below |
| chat rooms | A room where it's the only bot, whole |

What stays on the old fxbot:
- **Rooms it shares with other bots,** and their computers. Its own sessions in them come as past sessions it can read.
- **herdr's machines,** and the agents it watches. Set them up again on the new fxbot.
- **Its talks with other bots,** in messages, and the web plugin's log.

## Discord

A Discord app connects to one fxbot at a time. When the moved bot was in Discord, making its file stops Discord on the old fxbot, for every bot there: the app's bot goes offline there, and **Settings** › **Gateways** says why, with **Connect again**. The export says so before it runs.

On the new fxbot:
- **If its Discord has no app yet,** it connects with the one the file brings, and the bot writes in its channel as before. Your pairing comes along.
- **If its Discord has an app of its own,** it keeps it, and the bot gets a channel of its own there.

Press **Connect again** on the old fxbot only once the new one no longer uses the app, such as after the bot moved back.

## Telegram

The bot's contact, its own Telegram bot, comes with its token. The old fxbot stops asking Telegram for its messages, and the new one asks, once its own Telegram is connected with a main bot of its own: two fxbots can't share one main bot. See [Talk with your bots on Telegram](/docs/how-to/talk-with-your-bots-on-telegram/).

## The computer's home

When the bot had a computer, its home comes along, `/root` with its files and its browser's sign-ins. Making the file stops the computer on the old fxbot. Its home stays there until you delete the bot.

On the new fxbot, the computer must be set up, and the import makes the bot's computer stopped, with the home in it. It starts the next time the bot uses it.

Two fxbots on the same machine share its computer engine, so the bot's computer there is still the old fxbot's, and the preview says so. Either import without its home, or delete the bot on the old fxbot first. Its computer goes the next time the old fxbot's computer plugin tidies up, such as when the old fxbot starts again; then preview the file again.

## Before it imports

What the file brings shows before anything changes. Some of it stops the import:
- **"This file is from fxbot 0.15.0, and this is 0.16.0":** update both to the same release.
- **"This fxbot has Ada already":** it was imported here before. Delete it first to import it again. On the old fxbot itself, the moved bot is replaced instead, which is how a bot comes back.
- **A plugin that isn't added here, or runs another version:** add or update it, or tick **Import without its part**.
- **The computer isn't set up here,** or its engine has the bot's computer from the other fxbot: as [above](#the-computers-home), or tick **Import without its part**.

Some of it is only a note, such as a provider to sign in to again, or a code plugin to add.

## On the old fxbot

The moved bot is dimmed in the sidebar, which says "Moved to another fxbot". Its chat reads as it was, and says when it moved, with two buttons:
- **Delete,** once it's settled on the new fxbot. Its library items stay in the library.
- **Bring back,** if the move went wrong. The bot runs here again, as before. Delete it on the new fxbot first, so it doesn't run on both. Discord stays stopped until **Connect again**.

Meanwhile it runs nothing: no turns, routines, chat apps, calls, subagents, or computer. Every plugin counts it as off.

To move it back later, export it on the new fxbot, and import the file on the old one. The moved copy there is replaced.

## When it doesn't go through

- **"The passphrase is wrong, or the file is damaged":** type it again. A file that was cut short, or changed, fails the same way: download it again.
- **"That file isn't here. Files are kept for an hour":** send it again.
- **An export that fails** leaves the bot as it was, running on the old fxbot.
- **An import that fails** removes what it added, the bot, its chats, library items, providers, MCP servers, and skills, and says why. Fix that, and choose **Import** again within the hour.
- **"computer couldn't add its part: The computer isn't set up on this machine … Its home can't come along until it is":** on the old fxbot, the computer is on for the bot but its engine doesn't answer. Look at **Settings** › **Computer**, or switch the computer off in the bot's settings to move it without its home.
- **A plugin "couldn't add its part"** or **"couldn't take its part":** the plugin says why after it, and nothing moved. Fix that, and try again.

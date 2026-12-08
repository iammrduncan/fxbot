# telegram

A chat app for fxbot's [gateways](../gateways/) plugin: talk with your bots in [Telegram](https://telegram.org). The bot you make in @BotFather is the main chat, and each fxbot bot gets a Telegram contact of its own, with its name and face, which the main bot makes once you confirm it in Telegram. Pairing, which bot a message goes to, replies, requests, and **Stop** are gateways'.

**Every connection goes out.** fxbot asks Telegram for new messages, with a long poll for each of your Telegram bots, and Telegram never connects to fxbot. Your messages and the bots' replies pass through Telegram.

Add **gateways** and **telegram** from **Plugins**. It needs fxbot 0.15.0 or newer. It runs inside fxbot: read its code there before you add it. See [Talk with your bots on Telegram](https://fxbot.sh/docs/how-to/talk-with-your-bots-on-telegram/).

## Settings

| Setting | What it is |
| --- | --- |
| `token` | The token @BotFather gave your bot, sealed |

A token works in one program at a time, so give each fxbot its own bot. A webhook set on the token is removed, and the messages it held are kept.

## Each bot's contact

Once you've paired, the main chat asks for each bot's contact, one at a time. **Make Ada's contact** opens Telegram's window with Ada's name and a username, such as `ada_my_fxbot`, which you can change. Confirm it there, and the main bot:
- fetches the contact's token, which it keeps sealed, and locks the contact to you
- gives it the bot's name, its face once the app has drawn it, and the commands
- says "Ada's contact is ready", with **Open Ada**. Press **Start** there, since a bot can't write to you first.

This uses Telegram's managed bots, which needs **Bot Management Mode** on the main bot. The plugin turns it on. If Telegram refuses, the Gateways tab says to turn it on in @BotFather's Mini App, and the plugin sees it within a minute.

Until a bot's contact is made, or until you press **Start** in it, its messages come in the main chat, under its name. A contact deleted in @BotFather is forgotten, and the main chat asks for a new one. Telegram caps how many bots an account owns, the main bot included. Past the cap, Telegram's window refuses, and the rest stay in the main chat.

A rename in fxbot renames the contact, and a new look gives it the new face.

A bot with **telegram** switched off under **Plugins** in its settings gets no contact, and the main chat doesn't answer as it. A contact it already had stays, and says how to turn it on if you write there.

## In Telegram

What works is gateways': see [its README](../gateways/). In Telegram:
- Replies come as Telegram's HTML: bold, italic, strikethrough, code, code blocks, links, and quotes. A heading is a bold line, a list item a "•" line, and a table a code block. Link previews are off. Anything Telegram can't show that way goes as plain text.
- Each chat gets at most one message or edit a second, as Telegram asks. Each contact is a chat of its own.
- An album comes as one message, with its photos.
- A reply brings the message it replies to, or only the part you quoted.
- A bot's files go up to 50 MB. An image up to 10 MB goes as a photo, and a bigger one as a file.
- `/stop`, `/bots`, `/help`, `/fresh`, and `/compact` are in the menu of your chat with each bot, for you only.

Not in 0.1.0: Telegram's drafts and rich messages, topics, reactions, and a local Bot API server.

## Moving a bot

A bot moving to another fxbot takes its contact, with its token. The contact stops here, and the new fxbot answers on it once Telegram is set up there. Since fxbot 0.15.0.

## Files

| File | What it is |
| --- | --- |
| `plugin.json` | Its name, version, its need of gateways, and its setting |
| `fxbot/server.ts` | The polls, the contacts, messages in and out, and Markdown as Telegram's HTML |
| `fxbot/migrations/` | `0001_telegram.sql`: each bot's contact |

`FXBOT_TELEGRAM_API`, read when fxbot starts, points it at another address than Telegram's, for checks.

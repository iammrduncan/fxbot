# discord

A chat app for fxbot's [gateways](../gateways/) plugin: talk with your bots in [Discord](https://discord.com). Your direct messages with your Discord app's bot are the main chat. Each fxbot bot gets a channel of its own in a server you own, and a role to @mention it by, and writes with its own name and face in every channel. The app keeps the username and icon on its **Bot** page in the Developer Portal, such as fxbot. Pairing, which bot a message goes to, replies, requests, and **Stop** are gateways'.

**Every connection goes out.** fxbot holds Discord's gateway, a WebSocket it opens, and calls Discord's API. Discord never connects to fxbot. Your messages and the bots' replies pass through Discord.

Add **gateways** and **discord** from **Plugins**. It needs fxbot 0.15.0 or newer. It runs inside fxbot: read its code there before you add it. See [Talk with your bots on Discord](https://fxbot.sh/docs/how-to/talk-with-your-bots-on-discord/).

## Settings

| Setting | What it is |
| --- | --- |
| `token` | The token of your Discord app's bot, from **Bot** › **Reset Token**, sealed |

Make the app in Discord's [Developer Portal](https://discord.com/developers/applications), and name it as you'd like it to show in your servers, such as fxbot. On its **Bot** page, copy the token with **Reset Token**, and turn **Public Bot** off: the Gateways tab warns while it's on. The plugin turns on **Message Content Intent** for you. If Discord refuses, the tab says to turn it on there, and until then only direct messages work.

## The server

**Pair**, in **Settings** › **Gateways**, shows the steps: make a server for your bots, add the bot to it with the link, and send the bot the code in a direct message. The link asks for View Channels, Send Messages, Manage Channels, Manage Webhooks, Embed Links, Attach Files, and Read Message History. The bots' roles take Manage Roles too, which you give the app's role in the server's settings: until then, the Gateways tab says so.

In the first server you own that the bot joined, it makes an **fxbot** category, with a channel for each bot, such as `#ada`. Each channel is hidden from everyone but you and the bot. Its webhook, named after the bot and with its face, writes the bot's messages. Without a server, every bot is in the direct messages, under its name.

A rename in fxbot renames the channel and the webhook, and a new look gives the webhook the new face. A channel you delete is made again at the bot's next message.

**Others:** in the servers' other channels, the plugin hands gateways everyone's messages, which it answers when they call on a bot, from the owner, and from anyone else once the owner turns on **Answer others in its servers** in the Gateways tab. A message calls on a bot with an @mention of its role, a reply to one of its messages there, or its name first. An @mention of the app, or a reply to the app, calls the channel's own bot: the one picked for it, or the default. Each bot writes there through the channel's webhook, which the plugin makes the first time a bot writes in the channel, and makes again if someone deletes it: each message with the bot's name and the face of its own channel's webhook, from Discord's CDN. The app writes gateways' own notes, and the commands' answers. A bot's `@name` for someone seen in that server, by their username, display name, or nickname, is a tag there. A new message notifies those it tags, and an edit no one, so once a reply's done, a `cc` message tags those its edits did. @everyone, @here, and roles are never tags. A `#channel` a bot writes there is a link. Threads aren't answered, since writing in one takes a permission the link doesn't ask for. With a message that calls on a bot, gateways reads the channel's earlier messages from Discord, people's and not a bot's or a webhook's, with the permission to read history the link already asks for.

**Private channels:** the plugin tells gateways which channels @everyone can't see, from the @everyone role's permissions and each channel's overwrite for it, kept up to date from Discord's role and channel events. A bot that isn't private answers in such a channel only where it was picked. A private bot writes in its channels as every bot does, through the channel's webhook. See [Keep a private channel private](https://fxbot.sh/docs/how-to/talk-with-your-bots-on-discord/#keep-a-private-channel-private). Since fxbot 0.15.0.

A bot with **discord** switched off under **Plugins** in its settings gets no channel, and the direct messages don't answer as it. A channel it already had stays, and says how to turn it on if you write there.

**Roles:** each bot gets a role in each of the app's servers, named after it, mentionable, with no permissions, and given to no one, so an @mention of it calls the bot. The plugin makes, renames, and deletes them with the bots each minute, and makes one again that someone deleted. Without Manage Roles, Discord refuses, the Gateways tab says so, and the plugin tries again at the next role change in the server, such as the owner giving it the permission, or 10 minutes on. Since fxbot 0.15.0.

## In Discord

What works is gateways': see [its README](../gateways/). In Discord:
- In the direct messages, each reply starts with its bot's name in bold.
- Replies use Discord's Markdown. A table goes as a code block, a heading smaller than `###` as a bold line, and `---` is dropped. A reply pings no one, and its links show no previews.
- Each channel gets at most one message or edit every 1.2 seconds, within Discord's rate limits.
- **Stop**, and a request's **Allow once**, **Always allow**, and **Deny**, are Discord's buttons. A press that changes nothing says why, to you alone. In a server's channel, anyone's press on **Stop** stops that reply. Anyone else's press on the rest gets "Only the bot's owner can press this."
- Gateways' commands, such as `/stop` and `/fresh`, are typed as messages, or picked from Discord's list. The plugin sets the list when it connects, and only when it isn't what Discord has: `/listen` and `/mentions` in servers, `/compact` and `/bots` in the direct messages, and `/stop`, `/fresh`, and `/help` in both. In a server the list shows only to those who can manage it. The owner's pick goes to gateways as if typed, with "thinking" shown to them alone until gateways has answered, and anyone else's is told it's the owner's.
- Commands another program gave the app are cleared, since only fxbot answers as it now: the list replaces those in the app's list, and a server's own, which fxbot never makes, are cleared once a start. Each is logged by name. Discord's apps can show the old list until they're reloaded.
- A bot's settings offer the servers' text and announcement channels, not fxbot's own, under **Discord channels**, for the bot to answer every message in.
- Typing shows as the app, such as "fxbot is typing", since Discord has no typing for a webhook. Discord keeps it up for 10 seconds, and only a new message takes it down, so it can stay a few seconds after a reply ends.
- A reply brings the message it replies to, which Discord sends along, but not one deleted since.
- A message sent while fxbot, or gateways, was off still comes, if it's from the last day, in order: in the direct messages and the bots' channels, not the server's others.
- A bot's files go up to 20 MiB, Discord's limit.

Not in 0.1.0: threads, reactions, voice, and more than one server.

## Moving a bot

A bot moving to another fxbot takes its webhook, its roles, which this fxbot then forgets, and, when it's in Discord, this app's token. The channels' webhooks stay. An app's messages reach every fxbot connected with it, so this fxbot's Discord stops when the file is made, for every bot. The Gateways tab says why, with **Connect again**: press it only once the other fxbot no longer uses the app. The stop is kept, so it holds across restarts.

On the new fxbot, a Discord with no app, or one that stopped, connects with the app the bot brings. One with an app of its own keeps it, and the bot answers in a channel of its own there. Since fxbot 0.15.0.

## Files

| File | What it is |
| --- | --- |
| `plugin.json` | Its name, version, its need of gateways, and its setting |
| `fxbot/server.ts` | The gateway, the server's channels, which of them @everyone can't see, and webhooks, messages in and out, and Markdown for Discord |
| `fxbot/migrations/` | `0001_discord.sql`: each bot's webhook, and the last message read in each channel. `0002_faces.sql`: the face the app's bot wore. `0003_stopped.sql`: the bot it stopped for, when one moved with the app. `0004_walls.sql`: each channel walled for a private bot, and its webhook. `0005_voices.sql`: those webhooks become their channels' own, each bot's webhook keeps its face's hash, each bot's role in each server, and the face the app wore is forgotten |

`FXBOT_DISCORD_API`, read when fxbot starts, points it at another address than Discord's, for checks.

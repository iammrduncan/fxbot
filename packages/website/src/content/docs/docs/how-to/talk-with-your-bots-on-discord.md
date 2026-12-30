---
title: "Talk with your bots on Discord"
description: "Make an app in Discord's Developer Portal, paste its bot's token in fxbot, add it to a server of your own, and pair your account. Each of your bots gets a channel there, and a role to @mention it by, and writes with its own name and face."
---

With the gateways and discord plugins, you talk with your bots in Discord. Your direct messages with your Discord app's bot are the main chat. Each of your fxbot bots gets a channel of its own in a server you own, and a role, such as @Ada, to call it by in your server's other channels. Everywhere in the server, each bot writes with its own name and face. A message in a bot's channel goes to its chat in fxbot, the same one you see in the app, and the reply comes back to the channel.

fxbot opens a connection to Discord and holds it, and Discord never connects to fxbot. Your messages, the bots' replies, and the files you send each other pass through Discord.

1. Make an app in Discord, below.
2. Add **gateways**, then **discord**, from **Plugins**, on **Browse**. They aren't in **Essentials**. They need fxbot 0.15.0 or newer.
3. Paste the bot's token in **Settings** › **Discord**. **Settings** › **Gateways** then says Discord is connected, as your bot.
4. Make a server, add the bot to it, and pair your account, below.
5. Give the bot **Manage Roles** in your server, so each of your bots gets a role: see [Each bot's role](#each-bots-role).

## Make an app

1. Open Discord's [Developer Portal](https://discord.com/developers/applications), and sign in with your Discord account.
2. Press **New Application**, name it "fxbot", or whatever you'd like to call it, and create it.
3. On its **Bot** page:
   - Check the **Username**, and give it an **Icon**, if you like. That's how the app shows in your server: typing while a bot works, writing the commands' answers, and in `@` lists, where `@fxbot` calls a channel's own bot. Your bots write with their own names and faces.
   - Press **Reset Token**, and copy the token.
   - Turn **Public Bot** off, so no one else can add the bot to a server.
   - Under **Privileged Gateway Intents**, turn **Message Content Intent** on, so the bot can read what you write in its server. The plugin turns it on too, if Discord lets it.
   - Save your changes.

A token works in one place at a time. Give each fxbot an app of its own.

## Pair your account

In **Settings** › **Gateways**, press **Pair** beside Discord. It shows a code, good once for 10 minutes, and the steps:
1. Make a server in Discord for your bots: **Add a Server** › **Create My Own**.
2. Add the bot to it with **Add to server**, the link in the steps. It asks for the permissions the bot needs to make its channels and write in them.
3. Find the bot in the server's member list, choose **Message**, and send it the code.

The bot answers "Paired with fxbot." and lists your bots. From then on it answers only your Discord account. A message from anyone else gets no answer and never reaches a bot, and their press on a button says "This bot is private." The tab counts them.

If the bot doesn't answer the code, turn on **Direct Messages** in the server's **Privacy Settings**.

## Each bot's channel

Once you've paired, the bot makes an **fxbot** category in the server, with a channel for each of your bots, such as `#ada`. Each channel is hidden from everyone in the server but you, as its owner, and the bot. Anyone you give **Administrator** sees them too.

In `#ada`, Ada writes with her own name and face, through a webhook the plugin makes there. A rename in fxbot renames the channel, and a new look gives Ada the new face the next time the app is open. A channel you delete is made again at the bot's next message.

Your bots go in the first server you own that the bot joined. Until the bot is in one, every bot is in the direct messages, under its name, and each gets its channel within a minute of the bot joining a server.

To keep a bot out of Discord, switch **discord** off under **Plugins** in its settings. It gets no channel, and the main chat doesn't answer as it. A channel it already had stays, and says how to turn discord back on if you write there. To keep a bot out of every chat app at once, switch **gateways** off for it instead.

## The main chat

The direct messages with your app's bot are the main chat. A reply there starts with its bot's name: "**Ada:** …".

In the main chat, a message that starts with a bot's name, such as "Ada, what's on today?", goes to that bot, and anything else to your default bot. If Discord is off for your default bot, it goes to the first bot in your sidebar that Discord is on for.

Your app's bot keeps the username and icon on the app's **Bot** page in the Developer Portal. The name and icon on its **General Information** page are the app's, which Discord shows when you add it to a server, not the bot's.

## Others in your server

Your bots answer you in the server's other channels too. To call one there:
- **@ a bot's role,** such as `@Ada`, anywhere in the message, or start with its name, such as "Ada, what do you think?".
- **Reply to one of its messages.**
- **@ your app,** such as `@fxbot`, for the channel's own bot: the one picked for the channel, or your default bot.

Each bot writes there with its own name and face, through a webhook the plugin makes in the channel, so it's clear who answered. To let everyone else in the bot's servers talk with them the same way, turn on **Answer others in its servers** under Discord in **Settings** › **Gateways**. It's off until you turn it on, and the direct messages stay yours either way.

- **Each channel is a conversation of its own** for each bot, apart from its chat with you. The bot is told it's in a channel with other people, and each message comes to it with who wrote it, with you as its owner. With each message that calls on it comes what was said in the channel since the last one it got there, read from Discord, so a restart loses none: the newest 20, with their images, and none of a bot's. With **Answer others in its servers** off, only yours. Set how many, from 0 to 100, with **How many of a channel's earlier messages a bot reads** in **Settings** › **Gateways**.
- **A message while the bot answers** joins its reply, as yours do in fxbot: the bot stops writing and goes on with what's new, once a tool it's running ends. One with an image waits for the reply to end.
- **A channel of a bot's own:** to have a bot answer every message in a channel, open its settings with **Edit**, and pick the channel under **Discord channels**. Everyone's messages there go to that bot, unless one starts with another bot's name, and it keeps one conversation going there. With **Answer others in its servers** off, it answers only yours. The bot says so in the channel, and again when **Remove** takes it back.
- **A channel not everyone sees,** one that `@everyone` can't view, has no bot until you pick one for it, so a new members' channel stays closed until you choose. Your call there says so once, and anyone else's is kept as context. For such a channel, a private bot is best: see [Keep a private channel private](#keep-a-private-channel-private).
- **There it has what it has for you:** its memories, tools, and plugins, and a subagent it starts there reports back there. Routines, and changes to its soul, are made only in its chat with you. Anyone who calls on it can ask it to use the rest, and what it remembers can come up there. With [Permissions](/docs/how-to/choose-what-a-bot-can-do-alone/), a request that needs your OK comes to the channel as a card, and only your press answers it. To give a bot less in Discord, switch plugins and **Team memories** off for it in its settings.
- **With [Guard](/docs/how-to/guard-your-bots/),** a message from anyone else, and the earlier lines from others that come with it, are checked before the bot reads them. One Guard holds never reaches the bot, which answers "I can't help with that." Yours aren't checked.
- **Your commands there,** which only you can use, typed as a message of their own or picked from Discord's list when you type `/`: `/listen` to give the channel to a bot, as its settings do: the one that answers there, or one whose name comes first, such as `Ada, /listen`. `/mentions` goes back to messages that call on a bot. `/fresh` starts the bot's conversation in the channel over, and `/compact` sums it up and goes on from the summary, alone or with what the summary must keep, such as `/compact keep the deploy steps`, as in the bot's own chat (gateways 0.2.0, fxbot 0.19.0). `/help` says how it works there, and `/stop` stops it.
- **Stop under a reply there is anyone's,** so whoever's in the channel can stop a reply that runs away. The reply then ends "Stopped by" and their name. Stop in the bot's own chat with you, and a request's buttons, stay yours.
- **The Gateways tab** lists the conversations, and the channels that answer every message.
- **In fxbot,** each channel's conversation is in the bot's **Past sessions**, to read in full, and to write in. What you write there, and the bot's replies, stay in fxbot. See [Open an earlier conversation](/docs/how-to/open-an-earlier-conversation/).
- **Not yet:** someone else's direct message still gets no answer, and a thread gets none either.

## Each bot's role

Each of your bots gets a role in each of your app's servers, named after it, such as `@Ada`, so anyone there can call it with an @mention. A role grants nothing, and no one is given it. A rename in fxbot renames it within a minute, and a role someone deletes is made again. A bot you delete, move to another fxbot, or switch **discord** off for loses its role.

Making roles takes **Manage Roles**, which the link that adds the bot doesn't ask for. Until the bot has it, the Gateways tab says so. To give it, open your server's **Server Settings** › **Roles**, pick the role named after your app, and turn on **Manage Roles** under **Permissions**. The roles come at once.

## Keep a private channel private

For a channel only some people see, such as one for members, make a second bot that's private. A private bot answers only in the channels you pick for it, and no other bot answers there, so what's said there stays with it. It can read your public bot, and your public bot reads nothing of it.

1. **Make the private bot,** with **New bot**. Its name and face are what people in its channels see. Copy your public bot's soul, if it has one, and pick its provider.
2. **Make it private:** in its settings, turn on **Private**, and under **Reads**, switch on your public bot. Turn on **gateways** and **discord** for it, under **Plugins**. Its name in the sidebar gets a lock.
3. **Pick its channels** under **Discord channels** in its settings, or type `/listen` in each after its name, such as `Mira, /listen`. Picking a channel ends your public bot's conversation there.
4. **Clean up what your public bot already heard there.** The wall can't undo the past:
   - Read your public bot's memories, in its settings, and delete what came from the private channel.
   - Its dreams' journal shows each memory's sources, and **Undo** takes one back.
   - Its past sessions keep those conversations, and it can still find them with `chat_history`. There's no way yet to delete a past conversation.

In a private bot's channels:
- **Only it answers.** A message that starts with another bot's name is the private bot's. Your `/listen` for another bot there is refused, and no other bot moves a conversation in.
- **It writes with its own name and face,** as every bot does in your server. Typing shows as your app, and so do the commands' answers.
- **Every message, or only when called:** a channel starts at every message. `/mentions` there makes the bot answer only a message that @mentions its role or your app, replies to it, or starts with its name, and keeps the rest as context for its next call. `/listen` goes back to every message, and the **Every message** switch beside each channel in its **Discord channels** does the same.
- **Remove,** or turning **Private** off, opens the channel again.

Everywhere else, a private bot:
- **Answers nowhere else in your servers.** Its name or its role in another channel calls on nothing, and an @mention of your app there goes to a bot that isn't private. It answers you in its own channel and the direct messages, as every bot does.
- **Saves no team memories** and changes none. It reads them while its **Team memories** switch is on.
- **Shares nothing with your other bots:** with [Messages](/docs/how-to/let-bots-work-together/), no bot can message it, and it messages none. It can't be in a chat room, and leaves the rooms it's in when you make it private.
- **Moves a conversation** only to another of its own channels.

With **Reads**, it reads the memories of each bot you switch on there, marked with that bot's name in its search, and their conversations in your servers' channels: a public bot's in the channels everyone there sees, and a private bot's in its own channels. Not their chats with you, their dreams, or their subagents. It can't change or forget any of them, and none of them reads it back.

What the wall doesn't cover:
- **Your own chats.** What you tell your public bot can reach its memories, which the private bot reads, as anyone in a public channel could draw out of it.
- **herdr.** Its agents are on your machine, and every bot herdr is on for sees them. The private bot's settings say so when herdr is on for it.
- **An MCP server** is one connection for every bot it's on for. Turn a server that keeps data, such as a memory server, on for one of the two bots only.
- **Who sees each channel.** All of a private bot's channels share its memory, so give it channels the same people see. For moderators and members, make two private bots. The moderators' bot can read the members' bot, since moderators see the members' channels, but not the other way.

## What works in Discord

- **A reply** shows the bot typing the whole time it works on it: while it thinks, runs tools, and writes, but not while a request waits for your OK. Typing shows as your app, such as "fxbot is typing", since Discord has none for a webhook. Discord keeps it up for 10 seconds at a time, so it can stay a few seconds after the reply ends. The words come in one message that grows, at most every 1.2 seconds, with **Stop** until the turn ends. As it runs tools, the message lists each call in small text, with a short hint of what it's for, such as the search words or the page, and ⏳, then ✓ or ✗: the last 8. A call that saves or writes words, such as a memory or a page, shows its tool alone. Once the message is done, the list folds to one line, such as "Used web_search, web_read ×2", and the words after the tools come in a new one.
- **Formatting:** Discord's own Markdown. A table comes as a code block, and a small heading as a bold line. Links show no previews.
- **Tags:** in a server's channels, a bot that writes @ and the name of someone who's spoken there, by their username, display name, or nickname, tags them. Discord notifies someone only for a tag in a new message, and a reply grows by edits, so once the reply's done a short "cc" message tags those it named after its first words. @everyone, @here, and roles are never tags, and nor is anything in your bots' own channels or the direct messages. A `#channel` a bot writes is a link.
- **Moving a conversation:** a bot can take a channel's conversation to another channel of the server, such as a help channel, when it's better had there. It posts there, tagging the people it brings, with its summary of what was said and what's next, and its conversation there starts with that summary. It won't move one into a channel another bot answers every message in, a private bot's, or one not everyone sees that it wasn't picked for. To say when, tell the bot, or save it as a memory, such as "When a talk in #general turns into one person's setup, move it to #bot-help."
- **Commands:** type `/stop`, `/bots`, `/help`, `/fresh`, or `/compact` as a message, or pick one from Discord's list when you type `/`. The list has `/bots` in the direct messages, `/listen` and `/mentions` in a server's channels, and the rest in both (`/compact` since discord 0.1.1), and in a server it shows only to those who can manage the server. Only your commands count: anyone else's is told so, to them alone. If the list doesn't show them, or shows commands that aren't these, which another program gave your app, reload Discord: fxbot clears those when it connects. "stop" alone stops the bot too.
- **A reply to a message,** yours, a bot's, or anyone's, brings that message to the bot with yours, so "what does this mean?" comes with what "this" is.
- **Files you send** go with your message, as in the [gateways README](https://github.com/iammrduncan/fxbot/tree/main/plugins/gateways#in-a-chat-app). Anything else becomes a line the bot reads.
- **Files a bot saves** in the turn follow its reply, up to 20 MiB, Discord's limit. A bigger one comes as a line.
- **A page** comes as an HTML file, so everyone in the channel can read it: open it in a browser. Its images come in it, and it loads nothing else. What a page keeps or sends to the bot works only in fxbot.
- **Requests:** with [Permissions](/docs/how-to/choose-what-a-bot-can-do-alone/) on **Ask**, a bot's request to use a tool comes with **Allow once**, **Always allow**, and **Deny**. However you answer it, in Discord or in the app, its message loses its buttons and says how it ended. A press that changes nothing, such as one on a request already answered, says why, to you alone.
- **A message you send while fxbot is off** comes when it's back, if it's from the last day.
- **Your messages show in fxbot as yours,** "via Discord".

These stay in the app:
- A turn you start in fxbot.
- A reply's steps, its thinking and tool calls.
- The computer's screen, and calls.
- A turn no person started, such as a routine's report, until you turn on **Send what bots do on their own** in **Settings** › **Gateways**.

## Turn it off for a while

To have no one in Discord use your bots, such as overnight, switch **gateways** off, under **Installed** in **Plugins**. Discord stops with it, and so does Telegram:
- Your app's bot goes offline, and what anyone says goes unanswered.
- A reply being written in a channel stops, and so does a subagent working for one, which reports to no one. It's in the bot's list of subagents as stopped.
- They stay off through a restart of fxbot, and **Installed** says each needs gateways.

Switch **gateways** on again, and they connect. What you sent the bots meanwhile, from the last day, is answered then, as after any outage, but not what others said in a server's channels. To keep one bot out of Discord and leave the rest, switch **discord** off in that bot's settings instead.

## Unpair, or use a new token

- **Unpair**, in the Gateways tab, forgets your account. The bots stop answering in Discord until you pair again. The channels stay.
- **A new token:** on the app's **Bot** page, press **Reset Token**. Paste the new one in **Settings** › **Discord**, and the plugin connects with it.

## When it doesn't work

The Gateways tab says what's wrong, beside Discord:
- **"Discord doesn't accept this token":** reset it on the **Bot** page, and paste the new one.
- **"Public Bot is on":** turn it off on the **Bot** page. If Discord says a private application can't have a default authorization link, set **Install Link** to **None** on the app's **Installation** page first. While it's on, the bots answer, get roles, and list channels only in servers you own.
- **"Turn on Message Content Intent":** turn it on on the **Bot** page. Until then, only the direct messages work.
- **"Add the bot to a server you own"** or **"None of the bot's servers is yours":** follow the link, and add the bot to a server you made.
- **A bot doesn't answer in a channel:** pair first, and for anyone but you, turn on **Answer others in its servers**. The app's bot needs to see the channel and write there. Without Message Content Intent, it reads only the messages that @mention it.
- **"Give the bot Manage Roles":** see [Each bot's role](#each-bots-role).
- **"Discord refused a webhook for Ada":** the app's bot can't make webhooks, so Ada has no channel of her own yet. In your server's **Server Settings** › **Roles**, pick the role named after your app, and turn on **Manage Webhooks**. Her channel gets its webhook within a minute. In a server channel where Discord refuses one, the bots still answer, as your app, each message headed with the bot's name, and the plugin asks again after 10 minutes.
- **"Your bots are in My bots, the first of your servers the bot joined":** the bot is in more than one of your servers. Remove it from the ones you don't want it in.
- **"Stopped on 8 Dec: Ada moved to another fxbot":** a bot that was in Discord moved to another fxbot, which connects with this app now. An app connects to one fxbot at a time. Press **Connect again** only once the other fxbot no longer uses it. See [Move a bot to another fxbot](/docs/how-to/move-a-bot-to-another-fxbot/#discord).

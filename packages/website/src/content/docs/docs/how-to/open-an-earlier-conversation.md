---
title: "Open an earlier conversation"
description: "A bot's panel lists the conversations it has had besides its chat with you: its earlier chats, and those plugins started for it. Open one to read it, and write in it to carry it on."
---

A bot's panel lists the conversations it has had besides its chat with you, under **Past sessions**: its earlier chats, which `/fresh`, `/compact`, or a change of provider left behind, and the ones plugins started for it, such as a Discord channel's, a subagent's, a routine's run, a chat room's, a call's, and a dream's. Open one to see what was said and done, and write in it to carry it on. Since fxbot 0.15.0.

1. In the bot's chat, open its panel with the button at the top right, on **Details**.
2. Under **Edit**, **Past sessions** lists them, newest first. **Show more** shows more.
3. Choose one. It opens as a chat, with every message, the bot's thinking, and its tool calls. The arrow at the top goes back to the bot's chat.
4. To carry it on, write in it as you would in the bot's chat.

## What the list shows

Each conversation shows its title, then what it was and when something was last said in it, such as **Chat · Dec 5** or **Subagents · Curie · 13 min ago**:

- **Chat** is one of the bot's earlier chats with you. A plugin's conversation shows the plugin's name, with the name it gave the conversation, such as a subagent's name or a Discord channel.
- **The title** is a few words the bot writes about the conversation, once it has ended or been quiet for 10 minutes, and again after 20 more messages. Until then, the conversation's first words show.
- A conversation with nothing said in it isn't listed, and neither is the bot's chat with you.

Each title is one short request to the bot's model, with up to 6,000 characters of the conversation: its start, a few messages from its middle, and its end. fxbot writes three a minute, across all your bots, so after an upgrade the older conversations get theirs over a while.

## Writing in one

- **Your chat with the bot goes on apart.** Nothing you write in an earlier conversation shows there, and nothing there changes.
- **In one of its earlier chats,** the bot is told you opened it again, and has the summary that chat began from, if it began from one. It has the tools it has everywhere, but not the ones for its chat with you alone, such as making routines, changing its soul, or starting subagents.
- **In a plugin's conversation,** such as a Discord channel's, what you write and the bot's replies stay in fxbot: nothing goes to Discord, a call, or a room, and the bot is told so. It isn't sent the tools that act there. But the bot remembers it there: when it next answers in that channel, what you wrote is part of the conversation it reads, and it could bring it up.
- **When the bot is busy there,** such as answering someone in the Discord channel, your message waits for it to finish, then runs. Something that comes in there while the bot answers you waits for your turn the same way.
- **`/compact`** in a Discord channel's conversation sums it up, and the channel's conversation goes on from the summary, in a new session, as `/compact` in the channel does: this one stays as it is, with a **Compacted** line at its end, and the channel is told. Since gateways 0.2.0 and fxbot 0.19.0.
- **Stop,** where the send button is while the box is empty, stops the bot's turn in the conversation.

## When you can't write in one

A conversation goes on only on the provider it began on. When the bot has moved to another provider since, the conversation opens to read, and says why where the message box was, such as "This conversation ran on OpenRouter, and Atlas is on Ollama on this machine now." It still reads in full, even when that provider is gone.

A chat from before fxbot 0.4.0 doesn't say which provider it ran on, so it opens to read too.

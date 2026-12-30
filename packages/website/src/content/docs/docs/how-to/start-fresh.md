---
title: "Start a chat over with /fresh"
description: "/fresh starts a bot's chat over toward what you write next: the bot summarizes the chat, keeping what bears on your words, and your message starts the new chat."
---

`/fresh` starts a bot's chat over toward what you write next. The bot summarizes the chat so far, keeping what bears on your words, and your message starts the new chat. Use it when a chat has drifted, or when you want the bot's full attention on something new without losing what it knows about you.

It's built into every bot's chat since fxbot 0.10.0. Before that, it came from the fresh plugin: see [When you still have the fresh plugin](#when-you-still-have-the-fresh-plugin).

1. In a bot's chat, type `/fresh` and where you want to go, such as `/fresh let's plan the Lisbon trip`. Typing `/` lists it with the bot's skills.
2. Send it. The bot's model writes the summary, which takes as long as a reply, and the message shows **Thinking…** meanwhile.

The chat then shows a **Started over** card, which opens to the summary, then your message without `/fresh`, and the bot's answer. The old chat stays above the card, and the bot finds what was said there with `chat_history`. Every page open on the bot follows to the new chat. The old chat is in **Past sessions** in the bot's panel too, to open and carry on: see [Open an earlier conversation](/docs/how-to/open-an-earlier-conversation/).

<img class="shot dark:sl-hidden" src="/shots/fresh-desktop-light.png" width="1024" height="800" alt="Atlas's chat, with /fre typed in the message box and fresh offered above it" />
<img class="shot light:sl-hidden" src="/shots/fresh-desktop-dark.png" width="1024" height="800" alt="Atlas's chat, with /fre typed in the message box and fresh offered above it" />

## What the summary keeps

- who you are, and the preferences and rules you set, each rule in your own words
- the facts, decisions, and open tasks that bear on what you wrote, with exact names, numbers, dates, paths, and links
- what was done, apart from what was only suggested

It leaves out the threads that don't bear on your words, in at most 600 words. `/fresh` alone starts over with what still matters, and sends nothing. The whole request is `freshAsk` in fxbot's [source](https://github.com/iammrduncan/fxbot/blob/main/packages/sdk/src/history.ts).

## Compact the chat instead, with /compact

`/compact` shortens the chat to a summary and carries on from it, with nothing sent: use it when a long chat has grown slow or costly, and you aren't changing topic. It's idle compaction, now, since fxbot 0.11.1.

1. Type `/compact`, alone, or with what the summary must keep, such as `/compact keep the budget numbers`. What follows it isn't sent to the bot.
2. Send it. The bot's model writes the summary, as for `/fresh`.

The chat shows a **Compacted** card, which opens to the summary and the last messages word for word, as idle compaction keeps them, each with its time. Your next message starts from there. A chat with no messages yet answers "There's nothing to compact yet."

The summary keeps your requests and instructions in your words, what was decided and why, facts about you and your work, and each open task and where it stands, with when each was said or done, in at most 1,500 words. The request is `idleAsk` in fxbot's [source](https://github.com/iammrduncan/fxbot/blob/main/packages/sdk/src/history.ts), with your words after `/compact` added.

## When it doesn't start over

- **A chat with no messages yet:** your words go to it as they are.
- **A plugin's chat,** such as a routine's run: `/fresh` and `/compact` are ordinary text there. A chat room starts over as a whole, with chat rooms 0.5.0: see [Start a room over](/docs/how-to/talk-in-a-room/#start-a-room-over).
- **A bot's conversation in a Discord channel:** `/compact` there, or in that conversation opened from **Past sessions**, sums it up, and the channel's conversation goes on from the summary, with gateways 0.2.0 and fxbot 0.19.0. See [Others in your server](/docs/how-to/talk-with-your-bots-on-discord/#others-in-your-server).

## When you still have the fresh plugin

On fxbot 0.10.0 and newer, the fresh plugin shows **Unsupported** in **Plugins**, since `/fresh` is built in. Remove it there. It kept nothing, so nothing is lost, and `/fresh` works the same.

## Troubleshooting

- **"Not sent: The chat could not be summarized".** The bot's provider didn't answer the summary, within 2 minutes at most. Nothing moved: choose **Retry** once the provider answers.
- **A long wait.** The summary is one request to the bot's model, over the whole chat. A reverse proxy in front of fxbot must allow a request that long, as a provider switch already needs.

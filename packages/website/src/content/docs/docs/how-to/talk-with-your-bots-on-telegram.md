---
title: "Talk with your bots on Telegram"
description: "Make a bot in Telegram's @BotFather, paste its token in fxbot, and pair your account. Each of your bots becomes a Telegram contact of its own, with its name and face, and answers only you."
---

With the gateways and telegram plugins, you talk with your bots in Telegram, on your phone or your computer. The bot you make in @BotFather is the main chat, and each of your fxbot bots gets a Telegram contact of its own, with its name and face. A message to a contact goes to its bot's chat in fxbot, the same one you see in the app, and the reply comes back to the contact.

fxbot asks Telegram for new messages, and Telegram never connects to fxbot. Your messages, the bots' replies, and the files you send each other pass through Telegram.

1. Make a bot in Telegram, below.
2. Add **gateways**, then **telegram**, from **Plugins**, on **Browse**. They aren't in **Essentials**. They need fxbot 0.15.0 or newer.
3. Paste the bot's token in **Settings** › **Telegram**. **Settings** › **Gateways** then says Telegram is connected, as your bot.
4. Pair your account, and make each bot's contact, below.

## Make a bot

1. In Telegram, open [@BotFather](https://t.me/BotFather) and send `/newbot`.
2. Give the bot a name, such as "My fxbot", and a username that ends in "bot", such as `my_fxbot`.
3. BotFather answers with the bot's token, which looks like `123456789:AAH…`. Copy it.

A token works in one program at a time, so give each fxbot a bot of its own. While another program uses the same token, the Gateways tab says so.

## Pair your account

In **Settings** › **Gateways**, press **Pair** beside Telegram. It shows a code, good once for 10 minutes, with a link and its QR code. Then do one of these:
- Scan the QR code with your phone. Telegram opens your bot: press **Start**.
- Open the link on the computer you use Telegram on, and press **Start**.
- Send the bot the code.

The bot answers "Paired with fxbot." and lists your bots. From then on it answers only your Telegram account. A message from anyone else gets no answer and never reaches a bot. The tab counts them.

## Make each bot's contact

Once you've paired, the main chat asks for each bot's contact, one at a time:
1. "Make Ada's contact" comes with a button. Press it.
2. Telegram's window opens with Ada's name and a username, such as `ada_my_fxbot`, which you can change. Confirm it there.
3. "Ada's contact is ready" comes with **Open Ada**. Open it, and press **Start**, since a Telegram bot can't write to you first.

Then the main chat asks for the next one. Each contact has its bot's name and face, and answers only you. A rename in fxbot renames the contact, and a new look gives it the new face the next time the app is open.

The contacts are Telegram's managed bots. Your main bot makes them, and you own them, in @BotFather. That needs **Bot Management Mode** on the main bot, which the plugin turns on. If Telegram refuses, the Gateways tab says to turn it on in @BotFather's Mini App, and the plugin sees it within a minute.

Telegram caps how many bots one account owns, your main bot and the contacts among them. Past the cap, Telegram's window refuses, and the rest of your bots stay in the main chat.

To keep a bot out of Telegram, switch **telegram** off under **Plugins** in its settings. It gets no contact, and the main chat doesn't answer as it. A contact it already had stays, and says how to turn telegram back on if you write there. To keep a bot out of every chat app at once, switch **gateways** off for it instead.

## The main chat

Until a bot's contact is made, or until you press **Start** in it, its messages come in the main chat, under its name: "**Ada:** …".

In the main chat, a message that starts with a bot's name, such as "Ada, what's on today?", goes to that bot, and anything else to your default bot. If Telegram is off for your default bot, it goes to the first bot in your sidebar that Telegram is on for.

## What works in Telegram

- **A reply** shows the bot typing the whole time it works on it: while it thinks, runs tools, and writes, but not while a request waits for your OK. The words come in one message that grows about once a second, with **Stop** until the turn ends. As it runs tools, the message lists each call in small text, with a short hint of what it's for, such as the search words or the page, and ⏳, then ✓ or ✗: the last 8. A call that saves or writes words, such as a memory or a page, shows its tool alone. Once the message is done, the list folds to one line, such as "Used web_search, web_read ×2", and the words after the tools come in a new one.
- **Formatting:** bold, italic, strikethrough, code, code blocks, links, and quotes. A heading is a bold line, a list item a "•" line, and a table a code block. Links show no previews.
- **Commands:** `/stop`, `/bots`, `/help`, `/fresh`, and `/compact` are in the menu of each chat, for you only. "stop" alone stops the bot too.
- **A reply to a message** brings that message to the bot with yours, or only the part you quoted, so "what does this mean?" comes with what "this" is.
- **Files you send:** photos, an album as one message, PDFs, and text files go with your message, as in the [gateways README](https://github.com/iammrduncan/fxbot/tree/main/plugins/gateways#in-a-chat-app). Anything else becomes a line the bot reads, and so does a file over 20 MB, which Telegram doesn't let a bot download.
- **Files a bot saves** in the turn follow its reply, up to 50 MB. An image up to 10 MB comes as a photo.
- **A page** comes as an HTML file: open it in a browser. Its images come in it, and it loads nothing else. What a page keeps or sends to the bot works only in fxbot.
- **Requests:** with [Permissions](/docs/how-to/choose-what-a-bot-can-do-alone/) on **Ask**, a bot's request to use a tool comes with **Allow once**, **Always allow**, and **Deny**. However you answer it, in Telegram or in the app, its message loses its buttons and says how it ended.
- **Your messages show in fxbot as yours,** "via Telegram".

These stay in the app:
- A turn you start in fxbot.
- A reply's steps, its thinking and tool calls.
- The computer's screen, and calls.
- A turn no person started, such as a routine's report, until you turn on **Send what bots do on their own** in **Settings** › **Gateways**.

## Turn it off for a while

Switch **gateways** off, under **Installed** in **Plugins**, and Telegram stops with it, and so does Discord: fxbot stops asking Telegram for messages, and a reply being written stops. They stay off through a restart, and start again when you turn **gateways** on. Telegram keeps what you sent meanwhile for a day, and the bots answer it then.

## Unpair, or use a new token

- **Unpair**, in the Gateways tab, forgets your account. The bots stop answering in Telegram until you pair again. The contacts stay.
- **A new token:** in @BotFather, send `/revoke` and choose your bot. Paste the new token in **Settings** › **Telegram**, and the plugin connects with it. The contacts keep their own tokens.
- **A contact you delete** in @BotFather is forgotten, and the main chat asks for a new one.

## When it doesn't work

The Gateways tab says what's wrong, beside Telegram:
- **"That isn't a bot token"** or **"Telegram doesn't accept this token":** copy it again from @BotFather, or make a new one.
- **"Another program is using @my_fxbot's token":** another fxbot, or another program, polls the same bot. Give each its own bot.
- **"You've blocked @ada_my_fxbot in Telegram":** unblock it, and its messages come back to its contact. Until then they come in the main chat.
- **"A webhook was set on this bot":** the plugin removed it, keeping the messages it held. A program that set it no longer gets them.

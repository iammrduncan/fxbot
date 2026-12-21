---
title: "Give bots logins, cards, and keys"
description: "Keep your logins, cards, contact details, and keys in the vault, which bots use by name without their model seeing a password or a card's number, and fill a bot's form when it needs one it doesn't have."
---

Keep your logins, cards, contact details, and keys in the vault. A bot uses one by name: fxbot types a login into the page open in the bot's computer, and puts a key in one command's environment, and the bot's model never sees the password, the card's number, or the key. When a bot needs one it doesn't have, it asks with a form in its chat in fxbot, and you fill it there.

1. Add **vault** from **Plugins**, on **Browse**. It needs fxbot 0.17.0 or newer.
2. For bots to sign in to sites and run commands with keys, [give them a computer](/docs/how-to/give-bots-a-computer/), version 0.8.0 or newer.
3. For bots to pay with a card, add **permissions** too, version 0.2.2 or newer: it asks you about each card fill. Without it, a card isn't typed.

## Add an item

Open **Settings** › **Vault**, and choose **Add an item**. Pick its kind, give it a name your bots will use, such as **GitHub**, and fill in its fields:

| Kind | What a bot reads | What fxbot types, and a bot never reads |
| --- | --- | --- |
| **Login** | its sites, such as `https://github.com`, and the username | the password |
| **Card** | the name on it, and its last four digits | the number, the expiry, and the security code |
| **Contact details** | name, email, phone, and address | nothing |
| **Key** | its variable, such as `GITHUB_TOKEN`, and the hosts it's for | the key |

A login types only on its sites, so list each address you sign in at, one a line. A **hint**, such as "for work purchases", is for the bot to read. **Bots that may use it** starts with every bot picked.

To change one, choose **Edit**. A secret field shows **Set. Type to replace it.**, and a card's number its last four digits: leave it empty to keep it. To change which items one bot may use, open the bot's settings: under **Vault**, each item has a switch for that bot alone.

<img class="shot dark:sl-hidden" src="/shots/vault-desktop-light.png" width="832" height="984" alt="Settings › Vault: a form Sprout asked for waits at the top, then four items, a GitHub login, Home's contact details, a Visa card ending 4242, and a Weather key, each with Edit and Remove, and Add an item" />
<img class="shot light:sl-hidden" src="/shots/vault-desktop-dark.png" width="832" height="984" alt="Settings › Vault: a form Sprout asked for waits at the top, then four items, a GitHub login, Home's contact details, a Visa card ending 4242, and a Weather key, each with Edit and Remove, and Add an item" />

## Ask a bot to sign in

Tell the bot what to do, such as "sign in to GitHub and open my pull requests". It opens the page in its computer's browser, finds the boxes, and asks fxbot to type its **GitHub** login into them. fxbot checks the page is on one of the login's sites, as the browser reports it, types the username and the password, and presses the button the bot named. The bot hears what was typed and where the page went, never the password.

The vault's tools are in your own turns: your messages in fxbot and your direct messages with a bot in a chat app, your routines, and your calls with it. A turn in a chat app's channel, your own message there included, a turn another bot's message started or joined, and a subagent's work get none of them. `trusted`, in the vault's settings, lists the plugins whose turns count as yours: `routines, phone` at first.

## Fill a bot's form

When a bot needs a login, a card, contact details, a key, or a one-time code it doesn't have, it asks with a form. The form shows in the bot's chat in fxbot, under its last message, with a plain heading, such as **Ada asks for a login for github.com**, why it asks, and where what you type will go. It also waits under **Waiting** in **Settings** › **Vault**, for when you come from a chat app.

<img class="shot dark:sl-hidden" src="/shots/vault-form-desktop-light.png" width="1024" height="800" alt="Sprout's chat: asked to order a seed catalogue, Sprout says it needs the garden club's login, and its form waits below, with the site, a username, a password, Save to the vault, Fill in, and Decline" />
<img class="shot light:sl-hidden" src="/shots/vault-form-desktop-dark.png" width="1024" height="800" alt="Sprout's chat: asked to order a seed catalogue, Sprout says it needs the garden club's login, and its form waits below, with the site, a username, a password, Save to the vault, Fill in, and Decline" />

- Type the values, or pick one you saved under **Use one you saved**, which gives this bot that item.
- **Save to the vault** keeps them, for this bot. It starts checked for a login or a key, and unchecked for a card. Left unchecked, they're kept for this chat only, for a day, or until fxbot restarts.
- Choose **Fill in**, or **Decline**.

The bot hears that you filled it or declined, and goes on. When it asked with the page open, fxbot types what you filled into that page at once, if the page is still there. A one-time code is typed and never kept. A form left a day closes, and the bot hears so.

In Telegram or Discord, a bot that needs one tells you its form is waiting in fxbot: open fxbot there, on your phone through [web pairing](/docs/how-to/pair-another-device/). A password you type in the chat app isn't taken as the form's answer, and bots are told never to ask for one there.

## Pay with a card

Every card fill asks you first, on permissions' card, whatever the bot's mode: **Ada wants to pay with Visa on shop.example.com**, with the site the browser is on. A checkout often takes the number in a frame from its payment provider, and the card says so. Answer it in fxbot, or in the chat app where the bot is working. **Deny** types nothing.

## Use a key in a command

A bot runs a command with keys in its environment for that command alone, such as `GITHUB_TOKEN` from your **GitHub token** key. The next command doesn't have it. Permissions' card and its reviewer see the command and the key's name, never the key.

## What the bot sees

What a bot's tools bring back has each value in the vault replaced, such as `[vault: GitHub password]`: a command's output, a page's address, and the text of a page, as it is, in base64, or in an address. A bot's model sees that, as do Guard, permissions, its chat's history, and the console.

## What masking can't reach

- **Screenshots.** A card's number or an address in a visible box reaches a model that reads the bot's screen. Password boxes show dots.
- **The site.** What's typed into a page belongs to that site and its scripts, and its own records of it.
- **Commands.** A command given a key can send it anywhere it reaches. Permissions asks about the command, and Guard's policy blocks sending your secrets somewhere you didn't name, but neither is a wall.
- **Values under 4 characters,** such as a card's security code, which would hide every such number.
- **The computer's own files.** A command's output stays in its log on the computer as it was printed, and the browser keeps its history.

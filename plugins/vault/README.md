# vault

A plugin for [fxbot](https://fxbot.sh): your logins, cards, contact details, and keys, which your bots use by name without their model seeing a password, a card's number, or a key. fxbot types a login into the page open in the bot's computer, and puts a key in one command's environment. A bot that needs one it doesn't have asks with a form in its chat in fxbot, and you fill it there.

Add it from **Plugins**, where fxbot's list has it. It runs inside fxbot: read its code there before you add it. It needs fxbot 0.17.0 or newer. Filling pages and running commands need the [computer](../computer/) 0.8.0 or newer. Card fills need [permissions](../permissions/) 0.2.2 or newer, which asks you about each one. See [Give bots logins, cards, and keys](https://fxbot.sh/docs/how-to/give-bots-logins-cards-and-keys/).

This is a seatbelt, not a wall. What's typed into a page belongs to that site and its scripts, and a command given a key can send it anywhere it reaches.

## Items

Each item has a name, a hint the bot reads, such as "for work purchases", and the bots it's for.

| Kind | The bot reads | fxbot types, and the bot never reads |
| --- | --- | --- |
| Login | its sites, such as `https://github.com`, and the username | the password |
| Card | the name on it, and its last four digits | the number, the expiry, and the security code |
| Contact | name, email, phone, and address | nothing |
| Key | its variable, such as `GITHUB_TOKEN`, and the hosts it's for | the value |

An item added in **Settings** › **Vault** is for the bots picked there, every bot at first. One saved from a bot's form is for that bot alone. A bot's settings have a switch for each item, which changes that bot alone.

A login keeps no key for two-step codes: a bot asks for each code with a form.

## The tools

Four, offered only in the owner's own turns: when the running turn's `from` (core's `turn`, since 0.17.0) is empty, or holds only plugins in `trusted`. A turn from a chat app's channel, the owner's own message there included, another bot's message, or a subagent gets none, and a message from someone else that joins the owner's turn takes them from its next request.

| Tool | What it does |
| --- | --- |
| `vault_items` | Lists the items this bot may use, with what it may read of each. It's `safe`, so Permissions runs it without asking. |
| `vault_fill` | Types an item into the page open in the bot's browser: each field into an `@e` ref of its last snapshot, then, with `submit`, presses one. Offered while the bot's computer is on. |
| `vault_run` | Runs one bash command with keys in its environment, for that command alone. Offered while the bot's computer is on. |
| `vault_ask` | Asks the owner with a form in the bot's chat in fxbot. It answers at once. It's `safe`. |

`vault_fill` and `vault_run` are risky calls, so Permissions' mode applies to them as to any other. Its card and its reviewer see the item's name and the command, never a value, since none is in the input.

The vault also adds a line to each bot's instructions: never ask anyone for a password, a card's number, a one-time code, or a key in a chat, and never type one someone writes there.

## Filling a page

Before anything is typed:
- The item is for this bot.
- The page the browser has open, as the browser reports it, is https, or on the computer itself (`localhost`).
- A login's page is on one of its sites, matched by scheme, host, and port. A key's is on one of its hosts.
- A login, a key, or a code is typed only into the page's own fields. A field inside a frame, which may be another site's, gets nothing. A card's may be in a frame, as a checkout's payment provider's often is, and its card says so.
- A card fill has the owner's yes: see **Cards**, below.

The computer's `type` sends agent-browser one batch as its input, never on a command line: before each field and before the press, a wait that the page is still on that origin, then the field. A page that leaves stops the rest. The bot hears what was typed and where the page went, never a value.

For a minute after a fill, the bot's commands that read a page's fields or run its scripts (`agent-browser eval`, `get value`, `get html`, `batch`, and DevTools) are refused.

## Masking

Every tool's result, from any plugin, passes a `tool.after` hook before Guard, Permissions, the model, the history, and the console get it. Each saved value, each value kept for a chat, and each one-time code of the last day, at 4 characters or more, is replaced by `[vault: GitHub password]`. It's matched as it is, URL-encoded, JSON-escaped, HTML-escaped, and in base64, and a card's number also in groups of four. Images aren't masked: a card's number in a visible field reaches a model that reads screenshots.

## Cards

Every card fill asks, whatever the bot's mode, through Permissions' card, in the app and in a chat app where only the owner's press counts: "Ada wants to pay with Visa on shop.example.com", with the site the browser reports. Without Permissions, a card isn't typed. The fill then types only on the page the owner said yes to.

## Forms

`vault_ask({ kind, name, why, site?, variable?, fill?, submit? })`, where `kind` is `login`, `card`, `contact`, `key`, or `code`, a one-time code that's typed and never kept. With `fill`, the form's values are typed into the page as soon as they're filled, on the page the browser had when the bot asked.

The form is a card in the bot's chat in the app, and under **Waiting** in **Settings** › **Vault**, with a plain heading, such as "Ada asks for a login for github.com", and a line saying where the values go. The owner types new values, or picks a saved item of that kind for that site, which gives this bot the item. **Save to the vault** starts checked for a login or a key, and unchecked for a card. Left off, the values stay in memory, for that chat only, for a day, until fxbot restarts.

Filling it, declining it, or a day passing tells the bot: the first two by a message from the owner, via Vault, that starts its next turn, and expiry by a note in its chat. A form is answered only in the app: a value typed in a chat app is never taken as one.

## Keys in commands

`vault_run({ command, env, timeout? })`, where `env` maps each variable to a key, such as `{ "GITHUB_TOKEN": "GitHub token" }`. The values reach the command over its input, which exports them, so they're on no command line and in no request the container engine keeps. The command's log on the computer is removed when it ends, and its output is masked.

## Settings

| Setting | Default | |
| --- | --- | --- |
| `trusted` | `routines, phone` | Plugins whose turns are the owner's own, and get the tools |

## Storage

The secret fields are sealed with AES-256-GCM, with the item's id bound in, under a key the vault makes once and keeps in its sealed secrets. Values kept for a chat, and one-time codes, are only in memory. A bot moved to another fxbot takes nothing from the vault.

| Table | |
| --- | --- |
| `items` | Each item: its kind, name, hint, sites, plain fields, sealed fields, bots, and when it was made and last used |
| `asks` | The forms bots asked for, for 30 days: what was asked, where to type it, and whether it was filled, declined, or expired. Never a value |

## Routes

Under `/api/plugins/vault`. No answer holds a secret field: an item says which are set, and a card its last four digits.

| Route | |
| --- | --- |
| `GET /items`, `POST /items`, `PUT /items/:id`, `DELETE /items/:id` | The items. A secret field left empty in a `PUT` keeps its value |
| `GET /bots/:bot`, `PUT /bots/:bot/items/:id` | A bot's switches |
| `GET /asks`, `POST /asks/:id` | The open forms, and the owner's answer: `{ answer: "fill", values, save, name, sites }`, `{ answer: "fill", use }`, or `{ answer: "decline" }` |

## Files

| File | |
| --- | --- |
| `plugin.json` | Its name, its parts, and its setting |
| `fxbot/server.ts` | Items, sealing, masking, the tools, cards, forms, and the routes |
| `fxbot/migrations/0001_vault.sql` | `items` and `asks` |
| `fxbot/page.jsx` | The form in a bot's chat, the Vault tab, and a bot's switches |
| `fxbot/page.js` | `page.jsx`, built |
| `package.json` | `"type": "module"`, for the server code |

Build `page.js` from this folder with:

```sh
npx rolldown fxbot/page.jsx --format cjs -e react -e react/jsx-runtime -e @fxbot/app --file fxbot/page.js
```

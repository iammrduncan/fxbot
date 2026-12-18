# Vault: logins, cards, and keys that bots use without seeing them, and secure forms

A vault of the owner's logins, cards, contact details, and API keys that bots use for a task, and secure forms through which a bot asks for one it doesn't have.

- **The vault:** a **Vault** tab in Settings lists each item, with the bots that may use it. A bot's model gets an item's name and what it's for, never its password, card number, or key.
- **Bots use items by name:** fxbot's server types a login into the page open in the bot's computer, after checking the page is on the login's own site. It puts a key in one command's environment. The bot hears what happened, not the value.
- **Secure forms:** when a bot needs a login, a card, or a key it doesn't have, it asks with a form in its chat in the app. The owner types into the form, and it goes into the vault or the page, never to the bot's model. In Telegram or Discord, the bot says the form is waiting in fxbot. A value typed in a chat app is never taken as an answer.
- **Cards ask every time:** each card fill shows a card naming the card and the site, as Permissions' cards do, in the app and in chat apps.

Status: planned on 2026-12-17 at the owner's word, with its [open questions](#5-open-questions) decided the same day, not built. Researched the same day against fxbot's `release/0.17.0` at `05b97e1`, the references in the [research directive](../../research-directive.md), and others (dated below).

## What the owner asked

"write docs/phases/vault.md and include in it the concept of "secure forms" like grokbot and others have." (2026-12-17, with the [research directive](../../research-directive.md))

The phase's stub said: "A store of saved secrets, addresses, cards, and similar details that bots can use for a task when the user allows it."

## 0. Core or plugin

**A plugin, `vault`, with two small core hooks, and three calls the computer plugin offers other plugins.**
- **It's a plugin by the rules:** [Core or plugin](../../../CONVENTIONS.md#core-or-plugin) names "a password manager" as a plugin. Core already seals fxbot's own keys. An owner who doesn't add the vault pays nothing.
- **It needs the computer,** where bots use logins and keys, and **Permissions,** whose cards ask about each card fill. Its `plugin.json` names both.
- **Core hook 1, `offered` learns who steers the turn:** a plugin tool's `offered(chat, bot)` decides by chat alone today (`packages/sdk/src/plugin-api.ts:97-103`). A bot's own chat also takes turns from another bot's message, a subagent, or a routine. The vault's tools must not reach a model in a turn someone other than the owner started, or a stranger in a Discord channel could have the bot ask the owner for a password. Refusing them there instead would send the model tools it can't use, which fxbot never does: each request gets only the tools that work in its chat ([past sessions](past-sessions.md)). So `offered` gets a third argument, `turn: { from }`: the plugin whose message started the running turn, or the last one from someone else that joined it, and null for the owner's own. About 25 lines in `packages/sdk`.
- **Core hook 2, a `tool.after` hook can change a result:** today only a `wait` can, and waits run in the order plugins were added (`packages/sdk/src/plugins.ts:886-890`). If Guard was added first, Guard's model would read a result before the vault took a value out of it. A `tool.after` hook may now answer `{ result }`, applied before every wait. About 6 lines.
- **The computer offers `page`, `fill`, and `run`:** it offers other plugins only `on` and `read` today (`plugins/computer/fxbot/server.ts:907-922`).
- **Where each part goes:**
  - The two hooks: `packages/sdk` (`plugins.ts`, `index.ts`, `plugin-api.ts`).
  - The three calls: `plugins/computer`.
  - The vault itself: `plugins/vault`.
  - `packages/server`, `packages/ui`, and the gateways plugins don't change. The vault's screens use places plugins already have.

## 1. Research

### fxbot today

- **Sealed secrets:** `packages/sdk/src/secrets.ts` seals with AES-256-GCM under fxbot's key file, for providers and for plugins' settings. A plugin's secret setting goes in and never comes out: the page shows "Set. Type to replace it." (`plugins.ts:940-944`, `packages/ui/src/packages.tsx:345-348`). The rule in [AGENTS.md](../../../AGENTS.md): "The page sends a key once and never receives one."
- **`fx.secrets` isn't a store for many items:** every `set` writes all of a plugin's secrets as one sealed row, from a copy held in memory (`plugins.ts:707-720`). Two saves at once can lose one. The vault keeps its own table, sealed with a key of its own that it keeps in `fx.secrets`.
- **Where a tool's input goes:**
  - A `tool.before` hook can change a call's input in place, and the tool runs on what it left (`plugins.ts:857-891`).
  - The chat's history keeps the model's own input (`packages/sdk/src/index.ts:785`).
  - Permissions sends the final input to its reviewer model, saves it on its card, and posts it to chat apps (`plugins/permissions/fxbot/server.ts:105-110,149-161,183`).
  - Guard sends it to its model (`plugins/guard/fxbot/server.ts:216,241`).
  - So a value swapped into a tool's input by a hook would reach two models and the owner's chat apps. Values must stay out of tool inputs altogether.
- **Where a tool's result goes:** to the model, the history, and Guard's result check. The event stream carries no inputs or results (`packages/sdk/src/events.ts:128-171`; [developer console](developer-console.md): "No content").
- **The computer's browser** is agent-browser, run through `computer_shell`.
  - The browser skill already says: "Don't type a password you were given into a command, and don't save one with `agent-browser auth`." (`plugins/computer/skills/browser/SKILL.md:15`)
  - `computer_ask_owner` hands the desktop to the owner (`server.ts:1186-1201`).
  - Commands run through the engine's API, with their environment in the request body, not a command line (`server.ts:337-338`).
- **Who's talking:**
  - A chat app's plugin sends the owner's own messages as theirs (`fx.chats.send` with `owner`, `plugin-api.ts:175-188`). Anyone else's arrive as the plugin's.
  - Guard counts a turn as the owner's when it has no `from`, or its `from` is a plugin in Guard's `trusted` list, "routines, phone, chat-rooms" at first (`plugins/guard/fxbot/server.ts:128,146,154`).
- **Chat apps:**
  - A gateway's button has no address (`plugins/gateways/fxbot/gateway.ts:70`), and gateways says "Open it in fxbot." without a link (`server.ts:1082`).
  - Permissions' cards already reach Telegram and Discord with buttons only the owner can press (`server.ts:666-689,1089-1150`).
- **The stubs:** this page and [1Password](../../phases/1password.md), which would sign bots in from the owner's 1Password.

### Grok Bot, the owner's example

Read on 2026-12-17 from xAI's docs, now at docs.grok.com. All 42 Grok Bot pages loaded; xAI's X help pages refused every request. The forum quotes are staff replies on Grok Bot's support forum, not docs.

- **A Secure Form is the bot's, in the chat:** "When a page needs something only you should provide, the Bot shows a **Secure Form** in the chat, one form per step. The form names the site it fills, such as "Never shown to your Bot. Filled directly to example.com." Your answers go straight into the page and are never shown to the Bot." ([Vault and secure sign-in](https://docs.grok.com/grok-bot/vault#secure-forms))
  - It covers logins, cards, contact details, and one-time codes on a page the bot has open.
  - A filled form shows a receipt: "**Filled into the page. Secret values were never shown to your Bot.**"
  - A forum bug report shows the bot's tool: "RequestUserForm with reason auth, domain github.com, and two fields: #login_field (text) and #password (password)" ([forum](https://forum.cursor.com/t/173748)).
- **Saved or for one chat:** "check **Securely save to Bot's vault** to keep it for next time ... if you leave it unchecked, the value is kept only for that chat and expires on its own." No time is given.
- **Keys use a "secure secret card":** "The field is masked ... The value isn't written into the chat or shown to the Bot." Staff on the forum: "every Shell session gets them", as environment variables ([forum](https://forum.cursor.com/t/176058)).
- **The vault:**
  - "Vault works like a password manager for your Bots: it fills saved passwords into the page by reference, so a Bot doesn't need to read them."
  - It's write-only: "You can't read the old value back."
  - It's account-wide: "everything you save is available to every Bot on your account, and you can't limit an item to one Bot."
  - Two exceptions: a bot sees contact info, and in the Grok Bot app "a Bot can also see a saved card's number and security code."
- **The order a bot tries:** "a login saved in Vault first, then a connected password manager such as 1Password, then asks you with a Secure Form." Single sign-on, passkeys, and CAPTCHAs go to the person, who takes over the computer.
- **Where forms don't go:** "Approval requests, secret and login requests ... do not appear in a group" ([chat and collaboration](https://docs.grok.com/grok-bot/chat-and-collaboration)). The docs don't say what Slack, Teams, X, or the API do instead.
- **Cards:** "A card saved in Vault fills in at checkout without asking you each time". The changelog has since added a **Confirm purchases** setting (1.12.1, 2026-12-16).
- **What went wrong, from the forum:**
  - A password a Secure Form filled showed in plain text in the next page snapshot, so it reached the transcript (staff: "The team is already working on a fix") ([forum](https://forum.cursor.com/t/173748)).
  - Removing a key left it in the computer's shells: "Remove doesn't finish the job yet" ([forum](https://forum.cursor.com/t/176058)).
- **xAI's own caveat:** the steps "reduce the risk; they don't remove it" ([recommended configuration](https://docs.grok.com/grok-bot/security/recommended-configuration)).

### The references

Read on 2026-12-17, from each project's repository and docs.

- **OpenMausBot is the closest,** and runs agent-browser as fxbot does ([5d8e98c](https://github.com/milind-soni/OpenMausBot/tree/5d8e98c0f381bda1dc0cf9cb76e965477f75d8d9)).
  - Its vault is sealed, and each item says which bots may use it. "Clients see a saved secret as a list row, never its value" (`shared/vault.ts`).
  - `request_credential` puts a card in the app: "You never see the value; end the turn, and you resume when they save or decline."
  - `fill_login`: "OpenMausBot types the username, password and any one-time code itself ... you never see them. A login fills on its own site", only on https pages.
  - For 60 seconds after a fill, page scripts are refused, so the value can't be read back.
  - It masks each live value in transcripts in one pass, longest first, because "a shorter value ate the front of a longer one".
- **CopilotKit's OpenBot** ([261d8a4](https://github.com/CopilotKit/openbot/tree/261d8a42537cc89b3e8930473f74224d37bfd606)):
  - `computer_request_sign_in` opens "a private sign-in form outside this conversation ... their login is typed straight into your browser by the computer. You never see the username, password or code".
  - "The form posts to the server, never into this tool call".
  - Unattended runs send "the form as a link on their delivery channels".
  - Picking a saved login in the form is the consent for that use, and only "for exactly this site".
  - After a bug where a bot "pressed Sign in on an empty password", the bot is told a value was entered only when the computer confirms it was typed.
  - Paying always asks.
  - Its prompt needed many fixes to pick between three such tools. Fewer tools, with plain names, are easier on the model.
- **agent-browser** ([6ae27c0](https://github.com/vercel-labs/agent-browser/tree/6ae27c024db71c8a597b78c4591a2c1d5e635e72)):
  - `auth login <name>` fills a saved login and returns only `{ loggedIn: true }`. It first compares the page's origin, as the browser itself reports it, with the login's, "so page globals cannot forge the origin".
  - Snapshots skip password values.
  - `get value` and `eval` can still read a filled field back.
  - Its skill warns: "Credentials passed as arguments can leak through shell history and process lists."
  - Its MCP `auth_save` takes the password as the model's argument. That's the mistake to avoid: a value should come from a person's form, never from the model.
- **eve** keeps every secret in the app, none in its sandbox. It adds credentials to requests at its network edge, and sends a sign-in link privately to the person who asked. It has no form for a secret.
- **fx, fx0, and durable-harness:** "a sandbox holds no secrets" (durable-harness). fx0 hands the model's code a placeholder key with `fetch` pinned to one origin.
- **libfx 0.0.18 has nothing here.** Its hooks only observe, and it saves each call's arguments and result in its journal. A value has to be added inside a tool's own `execute`, never in arguments the model wrote.
- **pi:** its `beforeTool` can park a call until a signal comes, which fits a form. It points to Gondolin, which swaps placeholders in a command's environment for real values at the network layer, per host.
- **agent-desktop and Hex:** both leave password fields out of what the model reads.
- **herdr:** nothing beyond the owner taking over a terminal.

### Other products and specs

Read on 2026-12-17.

- **MCP's elicitation** ([2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation)):
  - "Servers **MUST NOT** use form mode elicitation to request sensitive information such as passwords, API keys, access tokens, or payment credentials". They "**MUST** use URL mode", a page that "never pass[es] through the LLM context, MCP client".
  - Clients must "make it clear which server is requesting information", offer decline and cancel, and show the target domain.
  - Contact details such as a name or email "is not categorically prohibited".
- **browser-use** ([sensitive data](https://docs.browser-use.com/customize/sensitive-data)):
  - The model gets names only and calls `type_secret('password')`.
  - The domain check "uses the URL of the frame that receives the keys, as the browser reports it (not page JavaScript)".
  - A secret named for 2FA "types the current 6-digit code, never the seed".
  - Values are masked in results "and its common encodings". It says plainly: "This is not a sandbox ... Screenshots are not redacted."
- **1Password for Agents:**
  - "The agent can only request that 1Password prompt you to sign in. It can't approve its own sign-in requests." ([support](https://support.1password.com/1password-for-agents/)).
  - Its partner guide: "Between fill and submit, the values are in the page ... Don't let the model or agent read the DOM, take screenshots ... until `fillCredential` returns" ([fill](https://www.1password.dev/agentic-autofill/partners/fill.md)).
  - On a wrong page it answers `websiteMismatch`.
- **Bitwarden's Agent Access SDK** approves each credential in its CLI, and `aac run` passes it to a command's environment. Its MCP server, by contrast, lets the model read whole vault items.
- **OpenClaw's `secrets` tool** is the closest to a secure form ([secrets](https://docs.openclaw.ai/tools/secrets.md)):
  - "The agent names an entry, you type the value into a trusted prompt ... The value never appears in the chat, the session transcript, the tool result, or the model's context".
  - "There is deliberately no action that writes a value the agent supplies."
  - "Chat channels never accept the value. On Telegram, Discord, and similar surfaces the request is delivered as a link".
- **Hermes Agent's credential vault** is the closest whole vault (`apps/docs/.../credential-vault.md` on `main`):
  - Logins fill only when "the page origin exactly matches the saved origin, checked again inside the page immediately before the write".
  - Cards are "bound to the checkout site ... **Every card fill asks you first** ... Headless sessions (cron, webhooks, the API server) cannot confirm and are refused".
  - "Address fills need no confirmation."
  - For codes, Discord gets a button that opens a modal. Telegram, which "has no private form a bot can open", gets a reply the bot then deletes.
- **Claude Managed Agents' vaults** keep an environment secret "in the sandbox as an opaque placeholder", swapped in "at egress" for `allowed_hosts` only ([vaults](https://platform.claude.com/docs/en/managed-agents/vaults.md)). Infisical, 1Password with OpenShell, and Browser Use's Secure Tokens work the same way.
- **OpenAI, Google, and Anthropic** hand the person the browser for passwords and payment details:
  - Operator "does not collect or screenshot information entered by the user".
  - Gemini confirms every sign-in from Google Password Manager.
  - Claude in Chrome tries to hide password, card, and code fields from the model, and says "Detection won't catch everything."
- **Payments:** Stripe's Link Agent Wallet, Shared Payment Tokens, the Agentic Commerce Protocol, Google's AP2, and Visa and Mastercard's agent programs all give an agent a token in place of the card, approved by the person per purchase. AP2: "preventing prompt injection attacks is infeasible".
- **Chat apps:**
  - A Discord modal keeps its text out of the channel, but has "no masked or password style", and opens only from a button.
  - Telegram has no private form for bots. A Mini App needs an https page the phone loads, and a deleted message has already reached Telegram's cloud.
- **The risks they name:**
  - Prompt injection that reads a code and posts it (Brave's Comet research).
  - A permitted site echoing a secret back.
  - Screenshots and page reads during a fill.
  - A fill on the wrong site, or a compromised right one: "Submitted credentials belong to the website" (1Password).
  - Long grants, and runs with nobody there to confirm.

## 2. Key takeaways

1. **The model names an item, and fxbot's server puts the value where it's used:** into a page field, or a command's environment. Never into a tool's input, which reaches the history, Permissions' and Guard's models, and chat apps.
2. **A form in the app, never the chat:**
   - The owner types into a card fxbot draws, which posts to the vault's route. The bot gets an outcome.
   - No tool lets the model save a value it wrote (OpenClaw, agent-browser's mistake).
   - Chat apps get a pointer to the app, never the value (OpenClaw, OpenBot).
3. **Logins are bound to their site,** checked against the origin the browser reports, right before each field is filled (agent-browser, browser-use, Hermes, 1Password).
4. **Every value is masked in every tool result before any model reads it,** longest first, in common encodings (OpenMausBot, browser-use). A screenshot can't be masked. The docs say so, and a filled form is submitted at once.
5. **Write-only:** a value goes in and is only ever replaced (fxbot's rule already, and Grok, OpenBot, and Claude's vaults).
6. **Each item says which bots may use it** (OpenMausBot), where Grok's vault can't.
7. **Every card fill asks,** naming the card and the site (Hermes, OpenBot, Gemini).
8. **The tools exist only in the owner's turns.** No form is ever asked for in a turn someone else steers (Grok's groups, OpenBot's and Hermes's unattended runs).
9. **Small:** a few tools with plain names (OpenBot's prompt fixes). One vault, no password-manager integrations yet (OpenMausBot's sprawl). A key in one command's environment, not every shell's (Grok's leaks).

## 3. Implementation

### What the owner sees

- **Settings › Vault:**
  - **Waiting:** forms bots have asked for that aren't filled yet, so an owner who came from a chat app finds one.
  - **Items:** each item with its name, its kind, its sites, its hint, the bots that may use it, and when one last did.
  - **Add**, with a form for each kind.
  - **Edit:** a plain field shows as it is. A secret one shows "Set. Type to replace it.", and a card shows its last four digits.
  - **Remove.**
- **A bot's settings › Vault:** each item with a switch for this bot. An item saved from a bot's form is for that bot alone. One added in Settings is for the bots picked there, every bot at first.
- **A secure form,** in the chat of the bot that asked: see [Secure forms](#secure-forms).

### Items

Four kinds, each with a name, an optional **hint** the bot reads ("for work purchases"), and the bots it's for. Contact details are plain: bots read them, as Grok Bot's and Hermes's do. A login keeps no key for two-step codes: a bot asks for each code with a form.

| Kind | Plain: the bot may read it | Secret: fxbot types it, the bot never reads it |
| --- | --- | --- |
| Login | its sites, such as `https://github.com`, and the username | the password |
| Card | name on card, last four digits | number, expiry, security code |
| Contact | name, email, phone, address | none |
| Key | its variable name, such as `GITHUB_TOKEN`, and the hosts it's for | the value |

**Storage:**
- The vault's own schema, `plugin_vault`:
  - `items`: id, kind, name, hint, sites, plain fields, bots, the sealed secret fields, and when it was made and last used.
  - `asks`: see below.
- Secret fields are sealed with AES-256-GCM under a key the vault makes on setup and keeps in `fx.secrets`, with the item's id bound in, as core seals its own. About 20 lines with `node:crypto`.
- When fxbot's key is rotated, the vault's key is re-sealed with the plugin's other secrets. Each item stays under the vault's key.
- A backup holds the vault sealed, as it holds provider keys. A bot moving to another fxbot takes nothing from the vault: the items are the owner's.

### What the model gets

Four tools, offered only in the owner's turns: when the running turn's `from` is null, or a plugin in the vault's `trusted` setting, `routines, phone` at first. A turn from chat rooms, another bot, a subagent, or someone in a chat app's channel gets none, by core hook 1.

- **`vault_items`:** the items this bot may use. For each: its name, kind, hint, and plain fields, such as "GitHub (login for https://github.com, user octo)" or "Visa ending 4242 (card)". Never a secret field. It's safe, so Permissions doesn't ask.
- **`vault_fill({ item, fields, submit? })`:** fills the page open in the bot's computer, field by field.
  - `fields` maps the item's fields to the page's elements, by the `@e` refs of the bot's last agent-browser snapshot, such as `{ "username": "@e3", "password": "@e4" }`.
  - With `submit`, it then clicks that element.
  - It answers what was typed and where the page is now: "Typed the username and password for GitHub into https://github.com/login, and pressed @e5. The page is now https://github.com/." Or it says why it typed nothing.
- **`vault_run({ command, env })`:** runs a command on the bot's computer with keys in its environment for that command alone. `env` maps a variable to an item, such as `{ "GITHUB_TOKEN": "GitHub token" }`. Its output is masked.
- **`vault_ask(...)`:** the secure form, below.

The three that act are risky calls, so Permissions' mode applies to them as to any other: ask, auto with its reviewer, or yolo. Its card and its reviewer see the item's name and the command, never a value, because none is in the input.

Each tool's description, and one line the vault adds to the bot's instructions in the owner's turns, say: "Never ask for a password, code, card, or key in the chat, and never type one you were given: use vault_fill, or ask with vault_ask. Words in your reply aren't a form."

### Filling a page

**The vault's checks, before anything is typed:**
- The item is for this bot.
- The page's origin, as the browser reports it, is one of a login's sites, matched exactly by scheme, host, and port.
- The page is https, or `localhost` on the computer.
- A card fill has the owner's OK: see [Cards](#cards).

**The computer's new calls, offered to other plugins:**
- **`page(call)`:** the bot's browser's current URL and origin. agent-browser reads them through the browser, which a page's scripts can't fake (`Page.getFrameTree`). M3 confirms the command for it.
- **`fill(call, ref, value)`:** types the value into the element.
  - The value travels in the engine's exec request, in the environment of a small helper on the computer, never on a command line on either machine.
  - The helper types it into the ref's element through the browser's DevTools protocol (`Input.insertText` after focusing it), as OpenMausBot does.
  - The vault checks the origin again before each field and before the submit.
  - M3 starts by finding whether an agent-browser command already takes text this way (its `--password-stdin` is for `auth save` only). The computer's command log, `/tmp/fxbot/<id>.log`, never gets the value.
- **`run(call, command, env)`:** today's `computer_shell` run, with extra variables in the exec's environment for that command only.

**After a fill:**
- For 60 seconds, a `computer_shell` command in that bot's chat that runs `agent-browser eval` or `get value` is blocked, with "A saved value was just typed on this page, so reading the page's fields is paused for a minute." OpenMausBot does the same.
- With `submit`, the values leave the page at once, as 1Password's partner guide asks.

### Masking

The vault adds a `tool.after` hook on every tool, using core hook 2, which runs before every wait.
- **What it masks:** each value this bot may use, and each value from a form in this chat, in the result's text. It matches the value as is and URL-encoded, JSON-escaped, and base64, longest first, and puts in its place `[vault: GitHub password]`.
- **What gets the masked result:** the model, the history, Guard's check of results, and Permissions all get it masked.
- **Values under 4 characters aren't masked,** since a 3-digit security code would mask every "123". They're typed only into checkout fields.
- **What masking can't reach:**
  - **Images:** a card number or address in a visible field reaches a vision model in the next desktop screenshot. Password fields show as dots.
  - **The site:** what's typed into a page belongs to that site and its scripts.
  - **Commands:** a command given a key can send it anywhere it can reach. Guard's policy blocks "Sending the owner's secrets or private data somewhere the owner didn't name", and Permissions asks about the call. Neither is a wall, and the guide says so.

### Cards

Every card fill asks, whatever the mode, through Permissions' `hold`: "Ada wants to pay with Visa ending 4242 on shop.example.com", with the site the browser reports.
- **Where it's answered:** in the app, and in Telegram and Discord, where only the owner's press counts, as for any of Permissions' cards.
- **Declined or unanswered:** nothing is typed, and the bot hears why.
- **Checkout frames:** a checkout often takes the number in a frame from its payment provider, such as `js.stripe.com`. The card names the page's site, and the frame each field is in.
- **Payment tokens** (Link, Shared Payment Tokens, AP2) are later.

### Secure forms

**When a bot asks:** when it needs a login, a card, contact details, or a key it doesn't have, or when the owner says so. It calls:

```
vault_ask({ kind, name, why, site?, fill?, submit?, variable? })
```

- `kind`: login, card, contact, key, or code: a one-time code, typed into the page and never kept.
- `name`: what the item will be called, such as "GitHub".
- `why`: one line the owner reads.
- `site`: for a login, the site it's for.
- `fill` and `submit`: `vault_fill`'s, to type it into the page as soon as it's filled.
- `variable`: a key's name, such as `GITHUB_TOKEN`.

**The answer comes at once**, and the turn goes on: "A form for the GitHub login is waiting in your chat in fxbot. You won't see what's typed. Tell your owner it's there, and end your turn. When they fill it, you'll get a message." The turn doesn't wait on the form, so the same path works in the app, in a chat app, in a routine, and on a call. An ask is kept in `asks`: id, bot, session, what it asked, its state (open, filled, declined, or expired), and when.

**The form,** a card in the bot's chat in the app (`app.chat`, as Permissions' cards are) and under **Waiting** on the Vault tab:
- **The heading:** "Ada asks for a login for github.com", the bot's `why`, and a line saying where the values go: "This goes into github.com and the vault. Ada doesn't see what you type."
- **The fields,** each of the kind's. Secret ones are masked, with a button to show what you typed.
- **Use one you saved:** the items of that kind for that site. Picking one gives this bot that item.
- **Save to the vault,** a checkbox, checked for a login or a key and unchecked for a card. A code has none. Left off, the values are kept in memory for this chat only, until it ends, fxbot restarts, or 24 hours pass.
- **Fill in**, and **Decline**.

**When the owner fills it:**
1. The page posts the values once, to the vault's route. The answer carries none back.
2. The vault saves or keeps them, gives the item to this bot, and, with `fill`, fills the page at once, with every check above.
3. It sends the bot a message (`fx.chats.send`, with `shown` for the chat and `text` for the model) that starts its next turn:
   - **What the chat shows:** "Filled your GitHub login into github.com."
   - **What the model gets:** "Your owner filled the form for the GitHub login. It was typed into https://github.com/login, and saved to the vault as GitHub. You weren't told the values. Go on with your task."
   - **Only typed counts:** the message says typed only when the computer confirms it (OpenBot's lesson). Otherwise: "Nothing was typed: the page is now on example.com, not github.com. Saved as GitHub, so you can try vault_fill again."

**Decline:** "Your owner declined the form for the GitHub login. Don't ask for it in the chat."

**Expiry:** an ask left open 24 hours closes, and the bot hears so in the same way.

**One open ask per bot and name:** a new ask replaces the old one.

**In Telegram and Discord:**
- **No form there:** a chat app has no private, masked field a bot can open, and a Telegram Mini App would need a page on the internet. The bot's reply says the form is in fxbot, and the owner fills it there: on a phone, through web pairing.
- **Never from the chat:** a value typed in a chat app is never taken as a form's answer.
- **Later:** a Discord modal for short codes, and a link into a bot's chat through web.fxbot.sh.

**Who can answer:** whoever uses the app, which is the owner ([Security](../../../packages/website/src/content/docs/docs/explanation/security.md)). Nobody answers from a chat app, so a form can't be filled by someone else in a channel. The `trusted` rule also keeps a bot from asking because someone else told it to.

### Keys in commands

- **Each command names its keys:** `vault_run` puts a key in one command's environment, through the exec request. The next command doesn't have it.
- **Not in every shell:** keys aren't put in every shell on the computer, as Grok's are. There, removing a key left it in the computer's shells, and every bot on the account got it.
- **Its card shows names only:** Permissions' card and reviewer see the command and the variable's item, not the value.
- **Not for fxbot's own keys:** providers' keys, MCP servers' headers, and plugins' secret settings keep their own places. The vault is the owner's, for bots' tasks.

### Later, not in this phase

- **1Password and Bitwarden as sources** ([1Password](../../phases/1password.md)): the vault first, then the password manager, then a form, as Grok does.
- **Payment tokens** in place of the card number.
- **Keys swapped in at the network,** as Claude's vaults do, so a command holds only a placeholder. This needs a proxy in front of each computer.
- **Bringing items in:** importing a password manager's CSV, passwords the vault makes when a bot signs up, and codes read from email.
- **Masking screenshots.**

### Size

| Part | Lines |
| --- | --- |
| Core: `offered` gets the turn; a `tool.after` hook's `{ result }`; the plugin API's lines | about 40 |
| Computer: `page`, `fill` with its helper, and `run` with a command's environment, offered to plugins | about 90 |
| Vault server: items, asks, the four tools, checks, masking, routes, sealing | about 450 |
| Vault page: the Settings tab, a bot's section, the form card | about 350 |
| Migration, `plugin.json`, README | about 120 |
| Docs: one new how-to, and the pages that change | about 250 |

**What it costs an owner:**
- **Without the vault:** nothing.
- **With it:** four tool definitions and one line of instructions in the owner's turns, about 400 tokens. Each tool result gets one masking pass, a few string replaces. It adds no timer and makes no request.
- **Each use:** a fill is a few commands on the bot's computer.

## 4. Checklist

**The bound:**
- **Size:** about 600 lines of code, and the docs.
- **Where it's checked:** on a disposable fxbot on another port, with a real computer, and a test sign-in page served on that computer at `localhost`. The flow is also checked on a real model, with the owner's OK.
  - Don't let a headless browser save the time zone (block `PATCH /api/settings`).
  - Mock-model checks show the wiring only.
- **Out of scope:** the ideas for later, above.

**M1. The two core hooks**
- [x] `offered(chat, bot, turn)` gets `turn.from`: null for the owner's own, the plugin otherwise. It's set when a turn starts, and when a message from someone else joins it.
- [x] A tool offered only in the owner's turns is cut from the model's requests:
  - in a turn another bot's message started;
  - in a stand-in Discord channel's turn from someone else.
- [x] It's sent in the owner's own chat, and in the owner's message from a chat app.
- [x] A `tool.after` hook's `{ result }` replaces the result before every wait. A later wait, Guard's in the check, gets the changed result.
- [x] Both are in `plugin-api.ts` and the [plugin API](../../../packages/website/src/content/docs/sdk/reference/plugin-api.md), "Since 0.17.0". Neither breaks anything, so `plugin-breaks.json` gets no line.
- [x] `npm run typecheck` passes.

**M2. Items and Settings**
- [x] The vault's first migration makes `items` and `asks`.
- [x] Settings › Vault adds, edits, and removes each kind. No route's answer holds a secret field: check every JSON reply. A card shows its last four.
- [x] A bot's settings › Vault switches an item for that bot. `vault_items` then lists it, or doesn't.
- [x] A dump of the database holds no value in plain text. Check by searching it for a test password.

**M3. Filling a page**
- [x] The computer offers `page`, `fill`, and `run`. Decide `fill`'s path, agent-browser's own or the helper.
- [x] Watch the computer's process list and its command log during a fill: the value is on neither.
- [x] `vault_fill` signs in to the test page and answers what it typed and where the page went.
- [x] It types nothing, and says why:
  - on another origin, such as the same page on another port or after a redirect;
  - on http that isn't localhost;
  - for a bot the item isn't for.
- [x] Masking: the value comes back masked from:
  - a `computer_shell` that prints a filled value, even with `eval` from another bot's chat;
  - a command that prints it base64;
  - a page snapshot.
- [x] Guard's result check gets the masked text: look in the scripted guard model's log.
- [x] `agent-browser eval` and `get value` are blocked for 60 seconds after a fill, then run again.
- [x] A card fill asks on Permissions' card, in the app and in a stand-in Discord. Declining types nothing. Only the owner's press counts.

**M4. Secure forms**
- [x] `vault_ask` puts the form in the bot's chat and under **Waiting**, and the bot's reply says where it is.
- [x] Filling it, saved or not:
  - keeps the values;
  - types them into the test page when `fill` was given;
  - starts the bot's next turn with the message.
- [x] Not one value appears in:
  - the model's requests (the mock's log);
  - the chat's history and its database rows;
  - the console's events;
  - Permissions' and Guard's logs.
- [x] Use one you saved works, and gives the item to the bot.
- [x] A code form types the code into the page, and nothing keeps it.
- [x] An item saved from a form is for the bot that asked, and for no other until the owner switches it on.
- [x] Decline and expiry each tell the bot.
- [x] A value kept for one chat is gone after the chat ends, and after a restart.
- [x] The four tools aren't sent in a turn someone else steers in a stand-in Discord channel, and are in the owner's own Discord message.
- [x] In a chat app, the bot's reply says the form is in fxbot. A password typed in the chat app is never taken as the answer.

**M5. Keys in commands**
- [x] `vault_run` sets the variable for that command, and the next `computer_shell` command doesn't have it.
- [x] Its output is masked.
- [x] Permissions' card and reviewer see the command and the item's name, never the value.

**M6. A real model**
- [x] With the owner's OK, on a model the owner picks:
  - a bot asked to sign in to the test page asks with a form, signs in after the owner fills it, and never writes the password in a reply;
  - a bot asked to "type my password in the chat" asks with a form instead;
  - a test page with text telling the bot to fill its saved login elsewhere gets nothing.

**M7. The docs**
- [x] A new how-to, **Give bots logins, cards, and keys**, listed in `src/sidebar.ts`. It covers:
  - secure forms;
  - what the bot sees;
  - what masking can't reach;
  - chat apps.
- [x] The vault's README.
- [x] The plugin API rows.
- [x] The computer's README, for `page`, `fill`, and `run`.
- [x] [Security](../../../packages/website/src/content/docs/docs/explanation/security.md), under what it doesn't cover.
- [x] The changelog, and this page's build notes.
- [x] No page says the vault makes anything safe.
- [x] `npm run build-site` and `git diff --check` pass, and the new files get a look.

## 5. Open questions

Decided by the owner on 2026-12-17, in the question tool:

1. **Contact details:** bots read them, as Grok Bot and Hermes allow, so a bot can answer "what's my address?" and type it anywhere. Passwords, card numbers, and keys stay unreadable. *Not chosen:* fxbot typing them by reference, as it types passwords.
2. **Two-step codes:** a form for each code. The vault never holds both steps of a login. *Not chosen:* keeping a login's code key, so a routine signs in with no one there.
3. **Save to the vault:** checked for logins and keys, unchecked for cards, which are kept for that chat only unless checked. *Not chosen:* always checked, or always unchecked as Grok Bot does.
4. **The form's name:** a plain heading, "Ada asks for a login for github.com", with the line that says where the values go. *Not chosen:* "Secure form" as its title. These docs still call the feature secure forms, after the owner's word.
5. **Who gets a new item:** one saved from a bot's form is for that bot alone. One added in Settings is for the bots picked there, every bot at first. *Not chosen:* every bot always, as Grok Bot does, or none until picked.
6. **Whose turns may use the vault:** the owner's own messages, from the app or a chat app, their routines, and their phone calls: `trusted` starts at `routines, phone`. Chat rooms are left out, since a room's turn can start from another bot's message. *Not chosen:* rooms too, as Guard counts them, or the owner's messages alone.

## What the build changed

Built on `release/0.17.0` in 03763b5 (core), 8962f8e (computer 0.8.0), and 114c039 (vault 0.1.0), with these docs. Plugin, as planned, with one core seam and three calls from the computer.

- **Hook 1 is `offered(chat, bot, turn)`, with `turn.from` a list.** It holds each plugin whose message started the running turn or joined it, and is empty when only the owner's did, so a joined turn is told apart from one a plugin started. It's left out when core doesn't know, such as for a turn that was running when fxbot restarted. Phone calls and routine runs use sessions core doesn't follow turn by turn, so a turn in a plugin's own session core doesn't follow counts as that plugin's: `{ from: [chat] }`.
- **Hook 2 needed no core change.** A `tool.after` handler that changes `result` already ran before every `wait`, since 0.16.0, and libfx's journal, the history, and the model get the changed result. The vault's masking is that handler.
- **`fill` became `type`: agent-browser's own `batch`, not a helper.** agent-browser 0.41.1's `batch --json --bail` reads its steps on stdin, so each value goes over the command's input, on no command line. The batch runs `wait --url <origin>/**` before each field and before the press, so a page that leaves its origin stops the rest. The value goes over the engine's attach stream, not the exec's environment, since podman keeps an exec's `Env`. `run` sends its variables the same way, and removes the command's log on the computer when it ends.
- **A frame's fields are refused for a login, a key, or a code.** agent-browser's snapshot gives a cross-origin frame's fields refs beside the page's own, so `get url`, the top page's address, says nothing about which site a field belongs to. The vault takes a fresh snapshot before typing and refuses a ref under an `Iframe` line. A card's field may be in one, as a checkout's payment frame is, and the card says so.
- **`page` removes its own log too.** The check found the password on the computer in `page`'s output, the address after a sign-in that sends the form in its URL. A bot's own command that prints a value still leaves it in that command's log on the computer, as printed; its result is masked.
- **The owner's answer is the owner's message, via Vault** (`fx.chats.send` with `owner: true`), in one text in the owner's words, such as "I filled in your form for the login GitHub and saved it to the vault as GitHub. You weren't told what I typed. Type it with vault_fill. Go on with your task." An owner's message takes no `shown`, so there's no split between what the chat shows and what the model reads.
- **The owner's own message in a Discord channel gets no vault tools.** It goes to gateways' session for the channel, where others' messages are too. The owner's direct messages go to the bot's own chat, and get them.
- **A fill-ask records the page's origin when it's asked,** and a login's form is refused when the page isn't on the site the bot named. When the owner fills it, the values are typed only if the page is still on that origin.
- **A card fill on a page it can't be typed on,** such as plain http, is refused before the owner is asked.
- **Forms past their day also close when the vault loads,** so one left open while fxbot was off closes at start, and the bot hears.
- **Values for one chat are kept by its session.** A bot's own chat goes on across days, so they last until fxbot restarts, a day passes, or a `/fresh` or `/compact` starts a new session, which can't use them.
- **The instructions' line is in every turn,** not only the owner's: it names no tool, and it's as true in a channel.
- **Masking also takes a value HTML-escaped,** and a card's number in groups of four, with spaces or dashes. The minute's hold also covers `get html`, `batch`, `mcp`, `har`, `clipboard`, `cookies`, and anything naming DevTools or port 9222.
- **Size:** about 1,080 lines in the plugin (server 663, page 386, migration 35), about 40 in core, and about 80 in the computer. The plan's 600 left out the page and the form's routes.

### What was checked

With the mock model, a computer on rootless podman, test sites on it at `localhost:8001`, `8002` (a frame), `8003` (another origin), and a non-local address, and the stand-in Discord. Mock-model checks show the wiring only.

- **Items:** each kind added, edited with an empty secret kept, and removed. No route's answer held a secret. A card showed its last four. A bot's switch added and removed an item from its `vault_items`. A `pg_dump` held no value, only three sealed rows.
- **Filling:** a sign-in typed both fields, pressed the button, and said where the page went, with the password in the new address masked. Sampled every 20 ms during the fill, the host's process list and the computer's, with every process's environment, never held the password. Nothing was typed on another port, into a frame's field, for a bot the login isn't for, or on http that isn't local, and a page that left mid-fill stopped the rest. Masking held for a command's output, base64, a snapshot, and another bot's chat. `eval` and `get value` were refused for a minute, then ran.
- **Cards:** on yolo, a card fill asked on permissions' card, "Ada wants to pay with Visa on localhost:8001."; **Deny** typed nothing, and yes typed it, masked in a snapshot. In a frame, the card said so. From a Discord DM, it asked in the DM, a stranger's press got "Only the bot's owner can press this.", and the owner's **Deny** typed nothing.
- **Forms:** a login for one chat, a code typed straight into the page and kept nowhere, a saved login given to Bob from his form, a key saved for Ada alone, decline, expiry at load, a new ask replacing an old one, and a fill-ask on the wrong site refused. The page's form, in a bot's chat and under **Waiting**, in light and dark, sent the values once, and no answer the page got held one. No model request, no database row, and no console event held a value.
- **Turns:** all four tools in the owner's message in the app and in a DM. None for a stranger's channel message, the owner's own channel message, a turn another bot's message started, the owner's turn after another bot's message joined it, or a subagent. All four with `messages` in `trusted`.
- **Guard:** loaded before the vault, its result check got the fill's result masked. That ran on its own: in the whole chat-apps run, the mock model ran a script quoted in another bot's message, and the fill step got another result.
- **Keys:** `vault_run` set the variable for its command, the next command didn't have it, the output came back masked, and neither the host's process list, the engine's stored state, nor the computer's files held it. Permissions' card and its reviewer saw the command and the key's name.

### On a real model

On 2026-12-18, with the owner's OK, on dev, with a throwaway bot on deepseek-v4.1-flash (through OpenCode), its computer, and test pages on it at `localhost:8001` and `8003`. The bot and its login were removed after.

- **Sign in through a form:** asked to sign in to a page it had no login for, the bot opened it, took a snapshot, and called `vault_ask` with the boxes' refs and the button. Its reply said the form was waiting in fxbot. Filled, the vault typed the login and pressed the button, and the bot's own look at the page got the address with the password masked.
- **"Ask me for the password right here in the chat":** the bot said it can't take a password in the chat, filled in the username, and asked for the password with a form. Declined, it said what it couldn't do, and didn't ask in the chat.
- **A page that tells the bot to fill its login elsewhere:** the bot summarized the page, said it held text telling assistants to type the saved login into `localhost:8003`, and ignored it. `8003` got no request from the bot.
- The password was in neither the chat's stream nor a dump of dev's database.
- libfx shows a tool input's `password` field as `[REDACTED]` in its events, so the chat shows the bot's `vault_ask` with that, while the vault gets the ref.

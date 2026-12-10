# Telegram and Discord: the first two gateways

The owner talks to their bots from Telegram or Discord. Each chat app is a small plugin on [Gateways](gateways.md), which does what every chat app shares: pairing, which bot a message is for, following replies, cards, Stop, and files. The two plugins are only their apps.

- **Telegram:**
  - **Setup:** the owner makes a bot with Telegram's @BotFather and pastes its token. Its chat is the main chat.
  - **Places:** each fxbot bot is a Telegram contact of its own, with its name and face. The pasted bot makes each one with Telegram's managed bots, once the owner confirms it in Telegram.
  - **Connection:** fxbot asks Telegram for new messages with long polling, one poll for each of those bots.
- **Discord:**
  - **Setup:** the owner makes an app in Discord's Developer Portal, pastes its token, and adds it to a server of their own.
  - **Connection:** fxbot holds Discord's gateway, a WebSocket it opens.
  - **Places:** each fxbot bot gets a channel in that server, where it writes with its own name and face. The direct messages with the Discord bot are the main chat.
- **Both dial out, with no dependencies:** Telegram is plain `fetch`, and Discord is `fetch` with Node's own `WebSocket`.

Status: planned on 2026-12-03 at the owner's word, and **built on 2026-12-04** on `release/0.15.0`, after [Gateways](gateways.md), the day the owner answered its open questions. It was checked against stand-in Telegram and Discord servers, so those checks are wiring only. The checks with real accounts, [T0](#4-checklist) and the ones the human runs, come next, with the owner ([What the build changed](#what-the-build-changed)). Researched on 2026-12-03:
- **Telegram:** the Bot API at 10.5 (2026-11-22), from core.telegram.org's API, changelog, FAQ, and features pages. For errors and caps the docs don't spell out, the source of Telegram's own Bot API server (`tdlib/telegram-bot-api`). Managed bots, once the owner chose them, were read again on 2026-12-04, from the same pages and Telegram's pages on [managed bots](https://core.telegram.org/api/bots/managed-bots) and [links](https://core.telegram.org/api/links).
- **Discord:** Discord's docs repository at `0a2391b` (2026-12-02), and Node 22's docs.
- **How others connect these two apps:**
  - OpenClaw at `6d6b1a8fe`, Hermes Agent at `9394b567`, eve at `9a8da11`
  - the Chat SDK's Telegram and Discord adapters at 4.45.0
  - Pi p2 at `4fcd17e`
- **The directive's other references** have nothing on these two apps ([Gateways](gateways.md#the-references)).
- **Not run against Telegram or Discord.** No token was used, so what's below comes from the docs and the source. What only a real account can show is in the checklist's [first part](#4-checklist).

## What the owner asked

The stub, kept whole:
- "**Telegram:** the owner makes a bot with Telegram's @BotFather and pastes its token in the plugin's settings. 'Just a bot token,' as OpenClaw puts it, makes it the quickest to set up. The plugin long-polls Telegram's Bot API, so it needs only outgoing connections. A reply grows by editing its message, and a card that waits for the owner comes as inline buttons."
- "**Discord:** the owner makes an application with a bot user in Discord's developer portal and pastes its token. The plugin holds Discord's gateway, an outgoing WebSocket. The owner talks to their bots in direct messages, or in a private server with a channel for each bot."
- "**Pairing:** each pairs the owner's own account with a code from fxbot, and answers no one else, as [Gateways](gateways.md) sets out."

Then, on 2026-12-03: "use @docs/research-directive.md and plan out @docs/phases/gateways.md and @docs/phases/telegram-and-discord.md in depth."

The research changes one thing in the stub. Discord's "direct messages, or a private server" are both in the plan, because a Discord bot can't message someone it shares no server with. The owner makes a server either way, so each bot gets a channel there, and the direct messages are the main chat.

On 2026-12-04 the owner answered the open questions ([below](#5-open-questions)). One answer changes the plan: each fxbot bot is its own Telegram contact, made with managed bots, rather than a topic in one chat.

## 0. Core or plugin

**Plugins: `telegram` and `discord`. Each names `gateways` under `needs`, with `{ "gateway": 1 }`. Core gets nothing beyond [Gateways](gateways.md#core-three-hooks-0150)' hooks.**
- **Each is only its app:** the connection, the places, how a message looks there, buttons, and files. That's the split phone makes with its carriers: `phone-signalwire` is only the line.
- **The token is a sealed setting of the plugin's own** (`isSecret`), as phone-signalwire's is, and a new token reconnects through the `settings` hook.
  - fxbot's providers, which keep keys too, put a key only in request headers (`fx.providers.fetch` and `socket`).
  - Telegram's token goes in the address of every request. Discord's goes in the first message on its gateway.
  - Either way, the token stays on the server.
  - Each Telegram contact has a token of its own, which the plugin fetches from Telegram and keeps with `fx.secrets`, as Discord's webhooks keep theirs.
- **No dependencies.** Node 22 has `fetch`, `FormData`, `Blob`, and `WebSocket`, and no plugin in `plugins/` has runtime dependencies today. The libraries cost far more than they'd save:
  - **grammY** would save about 200 lines of Telegram's transport, for 10 packages.
  - **discord.js** is 25 packages and about 18 MB.
  - **OpenClaw** wrote its own Discord client rather than use it, and polls Telegram with plain `fetch`.
- **No page.** Each plugin's settings form in Plugins takes its token. Settings › **Gateways** shows its status and pairing, and its places.

## 1. Research

### Telegram

**New messages, without a public address** ([getUpdates](https://core.telegram.org/bots/api#getupdates)):
- **Two ways in, never both:** `getUpdates` long polling, or a webhook. Telegram keeps an update up to 24 hours until a bot confirms it, by asking from a higher `offset`.
- **The poll:** Telegram's server caps `timeout` at 50 seconds (`LONG_POLL_MAX_TIMEOUT`).
- **Starting without an offset:** update ids count up, but after a week with no updates the next one is random. So a run starts without an offset, which gets the oldest unconfirmed updates.
- **Errors:**
  - A second poller on one token gets 409, "terminated by other getUpdates request". So does polling while a webhook is set. `deleteWebhook` clears it, and keeps waiting updates unless it's told to drop them.
  - A revoked token gets 401.
  - Too many requests get 429, with `retry_after` in seconds.
- **Checking a token:** `getMe` answers the bot's id and username, and since 10.5, whether topics are on.

**Pairing:**
- **The link:** `https://t.me/<bot>?start=<code>` opens the bot with a **Start** button, even for someone who started it before. The bot gets `/start <code>`. The code can be up to 64 characters of `A-Z a-z 0-9 _ -`.
- **The sender:** in a private chat, `from.id` is the account's id, set by Telegram. Ids fit in a JavaScript number.
- **Strangers:** anyone can find a bot by its username and write to it, and the bot gets every message in private chats. Telegram has no setting that locks an ordinary bot to its owner. Managed bots can be locked, so the lock has to be fxbot's.

**A place for each bot,** four ways:
- **(a) A Telegram bot for each fxbot bot,** each made in @BotFather:
  - Each has its own token, name, and avatar.
  - That's one poll for each, and each one opened once by the owner, since a bot can't write first.
- **(a′) The same, made from one token with managed bots** (9.6, [managed bots](https://core.telegram.org/bots/features#managed-bots)):
  - **Turning it on:** the bot becomes a manager with `setMySettings(can_manage_bots: true)`, or with Bot Management Mode in @BotFather. `getMe` says whether it is one.
  - **Making one:** a link, `https://t.me/newbot/<manager>/<username>?name=<name>`, opens Telegram's window with the name and username filled in, and the owner can change both. Telegram adds "bot" to a username that doesn't end in it.
  - **What the manager hears:** a `managed_bot` update, with the account that made the bot (`user`) and the new bot (`bot`). The same update comes when a managed bot's token or owner changes. It doesn't say which link made the bot.
  - **The new bot:** `getManagedBotToken` hands over its token, and `replaceManagedBotToken` makes a new one. It's "fully owned by the user that created it", who still manages it in @BotFather.
  - **The lock:** `setManagedBotAccessSettings` with `is_access_restricted` lets only its owner, and up to 10 others, use it.
  - **Its name and face:** `setMyName`, and `setMyProfilePhoto` with a static JPG.
  - **Limits:** Telegram's sample config caps an account at 20 bots, or 40 with Premium, and the live numbers may differ. Past the cap, making one fails with `BOT_CREATE_LIMIT_EXCEEDED`.
  - It's from April 2026, and it still means one poll for each bot.
- **(b) One bot, with a topic for each fxbot bot:**
  - **How:** topics in private chats came in 9.3, bots make them with `createForumTopic` since 9.4, and since 10.5 a bot turns them on itself with `setMySettings` (`has_topics_enabled`). `allows_users_to_create_topics: false` keeps the list to the bot's own.
  - **A topic's look:** its name is 1–128 characters, with one of six icon colors or a custom emoji, and no photo.
  - **Messages:** sending to a topic is `message_thread_id`. A message outside every topic is in General.
  - **A deleted topic:** Telegram sends no update. A send to it fails.
- **(c) One chat,** where each message names the bot.

**Showing a reply as it's written:**
- **`sendMessageDraft`** (9.3, every bot since 9.5) animates a draft for 30 seconds, which then has to be sent as a real message.
  - Since 10.3, `can_stop` shows a Stop button, and the bot gets `stopped_message_generation`.
  - Drafts share a limit with typing: 20 in 5 seconds and 40 in 30, for each chat.
  - "Not all Telegram clients currently support rendering multiple live drafts" in one topic.
- **`editMessageText`** edits a sent message. An edit with nothing new answers 400, "message is not modified".
- **No documented rate for edits.** The FAQ says to send about one message a second in a chat, and a 429 says how long to wait.
- **Lengths:** a message holds 4096 characters after formatting, and a caption 1024.

**Formatting:**
- **HTML** needs only `<`, `>`, and `&` escaped. It has bold, italic, underline, strikethrough, spoilers, links, code, code blocks with a language, and quotes, expandable ones too.
- **MarkdownV2** needs 18 characters escaped outside code, which a model's text breaks easily.
- **A bad tag fails the whole message** with 400. Sent again with no `parse_mode`, as plain text, it can't fail that way.
- **Plain messages have no headings, lists, or tables.**
- **Rich messages** (10.1) take GitHub-flavored Markdown, tables included.

**Buttons, typing, and commands:**
- **Inline buttons** carry 1–64 bytes of `callback_data`, and since 9.4 a `style` (success, danger, or primary).
- **A press:** the app shows a spinner until `answerCallbackQuery`, which can show a short message. An answer that comes too late fails with "query is too old".
- **Typing:** `sendChatAction` shows typing for "5 seconds or less", in a topic with `message_thread_id`.
- **Commands:** `setMyCommands` can show the menu in one chat only (`BotCommandScopeChat`).

**Files:**
- **In:** a bot downloads files of up to 20 MB, with `getFile`, from `https://api.telegram.org/file/bot<token>/<path>`.
  - A photo comes in several sizes, and a document with its name and type.
  - Several photos sent together come as separate messages with one `media_group_id`.
- **Out:** uploads take up to 10 MB for a photo and 50 MB for anything else, as `multipart/form-data`.

### Discord

**The gateway** (`events/gateway.mdx`):
- **Connecting:** `GET /gateway/bot` gives the address, and how many new sessions are left today. Then `?v=10&encoding=json`, with plain JSON and no compression.
- **Heartbeats:** Hello gives the interval, and the first heartbeat goes after a random part of it. No ACK between two heartbeats means the connection is dead. Close it with any code but 1000 or 1001, then resume.
  - Node 22's `WebSocket` refuses to close with 1001, but takes 4000. That was tried on this machine.
- **Identify and resume:** Identify sends the token and the intents. READY answers a session id and an address to resume at. A resume (op 6) replays what was missed.
- **Close codes:** 4004 (a bad token), 4010–4013, and 4014 (an intent that isn't on) mean stop. 4007 and 4009 mean a new session. The rest mean resume.
- **"An app gets 1000 IDENTIFY calls per 24 h."** At the limit, Discord ends every session, resets the bot's token, and emails the owner. Resuming doesn't count.
- **Sending:** 120 events in 60 seconds, each at most 4096 bytes.

**Intents:**
- **The bits:** servers `1<<0`, server messages `1<<9`, direct messages `1<<12`, and message content `1<<15`. Interactions need no intent.
- **Message content is privileged.** Without it, a message's text, files, and buttons come empty, except in direct messages to the bot, mentions of it, and replies to it. So direct messages work without it, and a channel for each bot needs it.
- **Since 2026-06-10, an app under 10,000 users just switches it on.** That's **Bot › Privileged Gateway Intents** in the portal.
  - `PATCH /applications/@me` can set the `_LIMITED` flag (`1<<19`). That's documented, not tried.
  - Asking for an intent that isn't on closes the connection with 4014.

**Where a bot can talk:**
- **A bot can't write to someone it shares no server with** (50278).
- **Bots can't make servers,** since 2025-07-15.
- **So the owner makes a server, and adds the bot with a link:**
  - The link is `https://discord.com/oauth2/authorize?client_id=<app>&scope=bot+applications.commands&permissions=<bits>&integration_type=0`.
  - With **Public Bot** off, only the app's owner can add it to a server.
- **`GET /applications/@me`** answers the app's id, owner, `bot_public`, and `flags`.

**A channel and a face for each bot:**
- **The channel:** `POST /guilds/{id}/channels` makes a text channel, with Manage Channels, and permission overwrites that hide it from everyone else. A server holds 500 channels.
- **The face:** `POST /channels/{id}/webhooks` makes a webhook with a name and an avatar given as image data (`data:image/png;base64,…`), with Manage Webhooks. Its token is a secret. Webhooks post and edit messages with `?wait=true`.
- **Buttons on a webhook's messages:** "Application-owned webhooks can always send components," and a webhook's `application_id` is "the bot/OAuth2 application that created this webhook". So a webhook the bot makes should send working buttons. The docs imply this and don't say it outright.
- **Typing** shows the Discord bot's name, not the webhook's.

**Buttons, without a public address:**
- **Over the gateway:** interactions come over the gateway unless the app sets an Interactions Endpoint URL, never both. The Chat SDK's adapter says the same: "For resident gateway-only apps, leave the Interactions Endpoint URL unset."
- **Answering:** within 3 seconds, by `POST /interactions/{id}/{token}/callback`. Type 6 acknowledges with nothing shown, and type 4 with the ephemeral flag answers only the presser.
- **Buttons:** five to a row, a `custom_id` of 1–100 characters, and styles grey, green, and red.

**Replies:**
- **No streaming API.** A reply grows by editing, and only a new message notifies. A message holds 2000 characters.
- **Rate limits** come in each response's headers (`X-RateLimit-Remaining`, `-Reset-After`), and a 429 has `retry_after`. Discord says not to hard-code them.
- **Typing** (`POST /channels/{id}/typing`) lasts 10 seconds.
- **Formatting:**
  - Discord shows most Markdown: bold, italic, strikethrough, headings to `###`, lists, quotes, code, code blocks, and links. It has no tables.
  - `allowed_mentions: { parse: [] }` keeps a message from pinging anyone, on each create and each edit.
  - The `SUPPRESS_EMBEDS` flag hides link previews.

**Files and history:**
- **Size:** 20 MiB a file since 2026-09-03, for bots and webhooks, as `multipart/form-data` with `payload_json`.
- **Downloading:** a file's address is signed and expires, so it's downloaded when it comes.
- **Voice messages** are an audio file with `IS_VOICE_MESSAGE`.
- **History:** Discord doesn't replay what a new session missed. `GET /channels/{id}/messages?after=` reads it, with Read Message History.

### How others connect these two apps

- **OpenClaw** (`6d6b1a8fe`):
  - **Telegram:**
    - It goes out as HTML, with one plain-text fallback on "can't parse entities". "Message is not modified" counts as done.
    - Edits are about 1 second apart, and splits are at 4000 characters.
    - It tried `sendMessageDraft` for answers and replaced it with "durable message edits ... so generated replies no longer flicker through draft-to-message transitions that look like duplicates" (`CHANGELOG/2026.4.29.md`).
    - Rich messages are opt-in, since "some current ... clients render accepted rich messages as unsupported".
    - Approvals are inline buttons with compact data (`tga1:`).
    - Typing is renewed every 4 seconds.
    - A 401 loop "can trigger Telegram abuse enforcement and bot deletion", so it backs off from 1 second to 5 minutes.
    - In topics, General takes sends without `message_thread_id`, and typing with it.
  - **Discord:**
    - Its own gateway client is 470 lines on `ws`, with no discord.js. It prefers resuming, and identifies fresh after 3 failed resumes. Backoff is up to 30 seconds.
    - Edits are 1.2 seconds apart.
    - Its recommended setup is a private server with a channel for each agent. Its docs tell the owner to turn on the server's **Direct Messages** privacy setting, because "Discord must let the bot DM you".
    - Webhooks give subagent threads their own names and faces, and it falls back to the bot when one fails.
- **Hermes Agent** (`9394b567`):
  - **Telegram:**
    - It sends MarkdownV2 through a 792-line converter. Escaping "took 4096 down to 4 on dense punctuation".
    - Edits are 0.8 seconds apart, doubling on flood control.
    - After a 409, "Telegram holds its getUpdates session ~30s", and dropping pending updates "silently discarded every message sent during the conflict". It keeps them now.
    - With streaming on, which it isn't by default, it prefers drafts and falls back to edits. Its code notes that topics in private chats often refuse drafts.
  - **Discord:** it reads the app's owner from `GET /applications/@me`. Button views wait 300 seconds.
- **eve** (`9a8da11`):
  - **Telegram:** webhooks, plain text ("Markdown shows as typed"), and splits at 4096. Buttons carry compact ids (`eve:<base36>`) kept in its own state.
  - **Discord:** direct messages and mentions come only over the gateway, through a separate relay process. Its gateway connection is 255 lines on Node's own `WebSocket`. "Messages sent while the relay is down are lost."
- **The Chat SDK** (4.45.0):
  - **Telegram:** `mode: "polling"` needs "no public endpoint", and deletes a webhook first. Edits are at least 1.1 seconds apart in private chats. Drafts are off by default, since Telegram's apps show them differently.
  - **Discord:** its adapter is on discord.js.
- **Pi p2** (`4fcd17e`):
  - A Discord bot on discord.js, in server channels only.
  - It reads each channel's history from a cursor after it was down.
  - Typing is refreshed every 8 seconds.

## 2. Key takeaways

1. **Telegram: one long poll for each token,** with a 50-second timeout and no saved offset.
   - A 409 means another program polls the token. Wait, and never drop what's waiting.
   - A 401 stops until the token changes.
2. **Telegram: each bot is a contact of its own, made from one token with managed bots,** as the owner chose. The owner confirms each one in Telegram. The plugin fetches its token, gives it the bot's name and face, and locks it to the owner. That's a poll for each.
3. **Edit, about once a second, rather than draft.** OpenClaw dropped drafts for answers after they flickered and duplicated, and the Chat SDK leaves them off by default. So a reply grows by editing, as the stub says, and as the owner chose.
4. **Telegram HTML, not MarkdownV2,** with plain text when Telegram refuses it.
5. **Discord: a small gateway client that resumes before it identifies,** since too many new sessions in a day resets the owner's token. Stop on the close codes that say so, and say why.
6. **Discord needs a server the owner makes.** A channel and a webhook for each bot gives each its own name and face. The direct messages are the main chat.
7. **Discord's buttons come over the gateway.** Whether a bot-made webhook's buttons come too is implied by the docs, so it's the first thing to try.
8. **Neither needs a library,** and both fit in about 1,200 lines.

## 3. Implementation

### `telegram` 0.1.0

A plugin in `plugins/telegram/`:
- `minFxbot` 0.15.0, and `needs: { "gateways": { "gateway": 1 } }`
- one migration and no page. Pairing and where messages came from are gateways', and what a poll has handled lasts only the run. The migration keeps the contacts:
  - `contacts (bot, telegram_id, username, name, photo, asked_at)`, with the newest JPG gateways gave as `photo`
  - each contact's token is kept with `fx.secrets`, by its Telegram id
- one setting: `token`, **The token @BotFather gave your bot**, `isSecret`. That bot is the main chat, and it makes the contacts.

`FXBOT_TELEGRAM_API`, read once at start, points it at another address than `https://api.telegram.org`, for checks only, as phone-signalwire's plan did with `FXBOT_PHONE_RELAY`.

**The connection:**
- **`call(method, params)`** is a POST to `/bot<token>/<method>`, as JSON, or as `FormData` with a file, with a 60-second timeout. It reads `ok`, `error_code`, `description`, and `retry_after`.
  - The token is in the address, so an error names only the method, the code, and Telegram's description. Never the address.
- **At start, and when the token changes:**
  - The token's shape is checked: digits, a colon, the secret, at most 80 characters.
  - `getMe` gives the bot's username, for the status, "Connected as @my_fxbot, with 2 contacts", and whether it can manage bots. If it can't, `setMySettings(can_manage_bots: true)` turns that on. If Telegram refuses, the status says to turn on Bot Management Mode in @BotFather.
  - `getWebhookInfo`: a webhook set on the token is removed with `deleteWebhook`, keeping what waits, and the status says so.
- **The polls:** one for the main bot, and one for each contact, with its own token. Each is `getUpdates` with `timeout: 50` and `allowed_updates: ["message", "callback_query", "my_chat_member"]`, with `managed_bot` too for the main bot, then again from the last `update_id` + 1.
  - The first poll has no offset, so it gets what waited while fxbot was off.
  - Ids already handled in this run are skipped.
- **Errors:**
  - **409:** "Another program is using this token, such as another fxbot. Give each its own bot." It tries again a minute later.
  - **401:** "Telegram doesn't accept this token. Make a new one with /token in @BotFather." The main bot stops until the token changes. A contact's 401 means it's gone, as below.
  - **429:** it waits `retry_after`.
  - **Anything else:** it backs off from 1 second to 5 minutes, with jitter.
- **`fx.signal`** ends every poll when the plugin unloads.
- **`my_chat_member`** says when the owner blocks the main bot or a contact, and the status says so.

**Places: a contact for each bot, which the owner confirms in Telegram.**
- **The main chat, `""`,** is the owner's chat with the main bot, the one whose token they pasted. Its id is the owner's account, which gateways gives through `owner`. Then `setMyCommands`, for that chat only, lists `/stop`, `/bots`, `/help`, `/fresh`, and `/compact`.
- **`place(bot)`** answers the bot's own id as its place, at once, and keeps its name and JPG in `contacts`.
  - **With a contact,** a new name is `setMyName` with the contact's token, and a new look is `setMyProfilePhoto`.
  - **Without one,** the plugin asks for it in the main chat: "Make Ada's contact," with a button to `https://t.me/newbot/<main bot>/<username>?name=Ada`. The username it suggests joins the bot's name and the main bot's, such as `ada_my_fxbot`, within Telegram's 32 characters. The owner can change it in Telegram's window.
  - **One link at a time,** since Telegram doesn't say which link made a bot. The next bot's link comes once this one's contact is made.
- **A `managed_bot` update,** on the main bot's poll:
  - **From anyone but the owner** that `owner` named, it's ignored, and no token is fetched. Before pairing, every one is. Nothing in the link is secret, so anyone could make a bot that the owner's bot manages.
  - **For a contact it knows,** the contact's token changed, so `getManagedBotToken` fetches it again.
  - **For a new bot,** it's the asked bot's contact:
    - `getManagedBotToken` fetches its token, kept with `fx.secrets`, and its id and username go in `contacts`.
    - `setManagedBotAccessSettings` with `is_access_restricted` locks it to the owner.
    - With the contact's own token: `setMyName`, `setMyProfilePhoto` with the JPG, and `setMyCommands` as in the main chat.
    - Its poll starts. The main chat says "Ada's contact is ready," with an **Open Ada** button to `https://t.me/<username>`, since a bot can't write first. Then it asks for the next.
- **Until a bot's contact is made,** its messages go to the main chat, starting with its name in bold. The owner names the bot there to write to it, as gateways routes the main chat.
- **A contact that's gone,** such as one the owner deleted in @BotFather, gets 401 on its token. The plugin forgets it, its messages go to the main chat, and the main chat asks for a new one.
- **Telegram's cap on bots,** 20 for an account in its sample config, or 40 with Premium, counts the main bot. Past it, Telegram's window refuses, and the rest stay in the main chat.

**Messages in:**
- **Only a private chat's messages go to `heard`:** `chat.type` is `private`, and `from.id` is the chat's id.
  - `from` is the account's id, and `name` their name.
  - `place` is the bot's id for a message to its contact, or `""` for one to the main bot.
  - `id` is the chat's id and the message's, joined by a dot.
  - `text` is the text or the caption, and `at` the message's `date`.
- **`/start <code>`** goes as the code alone, as Telegram's link brings it.
- **A bare `/start`,** which Telegram sends when the owner first opens a contact, goes to `heard` as it is, and gateways answers it as `/help`.
- **Files** are `Got`s whose `bytes()` runs `getFile` and downloads, on the server only:
  - **What's sent:** the largest size of a photo, and a document with its name and type. Voice, audio, and video go too, and gateways says them in a line.
  - **Size:** a file over 20 MB, which Telegram doesn't give bots, comes as a line instead.
  - **Albums:** messages with one `media_group_id` are held for a second and go as one.
- **A press:**
  - The owner's goes to `pressed`, and `answerCallbackQuery` shows what it answers.
  - Anyone else's gets an empty answer.
  - "query is too old" is ignored.

**Messages out:**
- **`put`** keeps each message's newest version. It sends at most one request a second to each chat, since Telegram asks for about one a second in a chat. Each contact is a chat of its own, and so is the main chat.
  - **A new key** is `sendMessage`. **One it has seen** is `editMessageText`, with its buttons.
  - **"message is not modified"** counts as done.
  - **A message that can't be edited,** such as one the owner deleted, is sent as new.
  - **A 429** waits `retry_after`. The newest version of a message is never dropped.
- **Text is the bot's Markdown turned into Telegram's HTML** (about 110 lines):
  - Bold, italic, strikethrough, code, code blocks with their language, links, and quotes.
  - Headings as bold lines, lists as "• " lines, and a table as a code block.
  - Link previews off.
  - If Telegram still refuses it, the same text goes plain.
- **Buttons** are one row of inline buttons:
  - `callback_data` is `f1:` and the button's id, so a later version of the plugin can tell its own.
  - `tone` is `style: "success"` or `"danger"`.
- **`typing`** is `sendChatAction` in the bot's chat, at most once every 4 seconds.
- **`file`:**
  - An image up to 10 MB goes with `sendPhoto`. Anything else, and a bigger image, goes with `sendDocument`, up to 50 MB (`fileMax`).
  - A caption over 1024 characters goes as its own message.
- **`textMax`** is 4000.

**Pairing:**
- **The link:** `pairing(code)` gives `https://t.me/<main bot>?start=<code>`, without the dash.
- **The steps:** "Open the link on the phone or computer you use Telegram on, and press Start. Or send the bot this code."

**Not in 0.1.0:**
- drafts
- rich messages
- topics, which the plan had before the owner chose contacts
- reactions
- a local Bot API server, which lifts the 20 MB cap and would be a second program to run

### `discord` 0.1.0

A plugin in `plugins/discord/`:
- `minFxbot` 0.15.0, and `needs: { "gateways": { "gateway": 1 } }`
- one migration, and no page
- one setting: `token`, **The token of your Discord app's bot, from Bot › Reset Token**, `isSecret`

`FXBOT_DISCORD_API`, read once at start, points it at another address than `https://discord.com/api/v10`, for checks only. The gateway's address comes from that API.

**What it checks, at start and when the token changes:**
- **`GET /applications/@me`:** the app's id, name, owner, `bot_public`, and `flags`.
  - A 401: "Discord doesn't accept this token. Reset it on the Bot page of the Developer Portal." It stops until the token changes.
- **Public Bot on:** the status warns, "Public Bot is on, so anyone could add this bot to a server. Turn it off on the Bot page."
- **Message content off** (neither `1<<18` nor `1<<19` in `flags`):
  - It sets `1<<19` with `PATCH /applications/@me`.
  - If Discord refuses, the status says "Turn on Message Content Intent on the Bot page", and it connects for direct messages only until then.
- **The server:**
  - The status shows the install link, with `permissions=536988688`: View Channels, Send Messages, Manage Channels, Manage Webhooks, Embed Links, Attach Files, and Read Message History.
  - Once paired, the plugin uses the server the bot is in that the owner owns (`owner_id`). If there are several, it uses the one it joined first, and the status names it.

**The gateway,** about 220 lines, on Node's `WebSocket`:
- **Connecting:** `GET /gateway/bot`, then `?v=10&encoding=json`.
- **Heartbeats:** the first after a random part of the interval, then on it. A missing ACK closes with 4000 and resumes.
- **Identify:**
  - Intents 37377: servers, server messages, direct messages, and message content.
  - Intents 4097 without message content: servers and direct messages.
- **Resume first:** after a drop, op 7, a close that allows it, or op 9 with `true`, so Discord replays what was missed.
  - **A new session only when Discord says so:** op 9 with `false`, 4007, 4009, or three failed resumes.
  - **Pacing:** new sessions follow `session_start_limit` and back off from 1 second to 5 minutes, so it never identifies in a loop.
- **Close codes that stop:**
  - 4004: the token is refused.
  - 4013 and 4014: the intents. 4014 connects again for direct messages only, and says to turn message content on.
  - 4010–4012.
  - Each says why in the status.
- **`fx.signal`** closes it when the plugin unloads.

**Places: a channel for each bot in the owner's server, with the bot's own name and face.**
- **The channels:**
  - Once paired, the plugin makes a category, **fxbot**, once.
  - In it, a text channel for each bot, named after it (`#ada`), with the topic "Ada, from fxbot".
  - Each is seen only by the owner and the bot: View Channel is denied to `@everyone` and allowed to the bot.
- **The face:**
  - In each channel, a webhook named after the bot, with the avatar gateways gives, as image data. Discord refuses a webhook name with "discord" or "clyde" in it, so those words are left out of one.
  - The bot's messages there go through the webhook, so each shows with its own name and face.
  - The webhook's token is kept with `fx.secrets`, and its id in `webhooks`.
- **Changes:** a new name renames the channel and the webhook, and a new look sets the webhook's avatar.
- **The main chat, `""`,** is the owner's direct messages with the Discord bot (`POST /users/@me/channels`), with the account gateways gives through `owner`.
- **A send to a channel that's gone** throws `gone`.
- **Without a server,** every place is `""`.
- **If a bot-made webhook's buttons don't reach the app** (T0 shows it), messages with buttons go as the Discord bot, with the bot's name in bold.

**Messages in:**
- **`MESSAGE_CREATE`** goes to `heard` when it's in the owner's direct messages or one of fxbot's channels, and not from a bot or a webhook. The plugin's own messages come back as those.
  - `from` is the author's id, and `name` their name.
  - `place` is the channel's id, or `""`.
  - `id` is the message's id, `text` its content, and `at` its time.
- **Files:** each attachment is a `Got` downloaded from its signed address as gateways takes it. A voice message is an audio file, which gateways says in a line.
- **Missed messages:** after a new session, rather than a resume, the plugin reads each place's messages since the last one it saw (`GET /channels/{id}/messages?after=`).
  - It reads up to 50 from the last 24 hours, and hands the owner's to `heard` in order, as Pi p2 does.
  - The last id seen in each place is kept in `seen`.
- **`INTERACTION_CREATE`** for a button:
  - **The owner's** goes to `pressed`. The plugin answers within Discord's 3 seconds with type 6, which shows nothing, since gateways' `put` changes the message. A refusal, such as "This card has closed", goes only to them, as an ephemeral answer.
  - **Anyone else's** gets an ephemeral "This bot is private."

**Messages out:**
- **`put`** keeps each message's newest version, with a queue for each channel:
  - **Pace:** a create or an edit at most every 1.2 seconds, following the rate-limit headers, and `retry_after` on a 429.
  - **Route:** through the bot's webhook in its channel (`?wait=true&with_components=true`, and edits at `/webhooks/{id}/{token}/messages/{id}`), and as the Discord bot in the direct messages.
  - **On every create and edit:** `allowed_mentions: { parse: [] }`, so a reply never pings anyone, and `SUPPRESS_EMBEDS`, so links show no previews.
- **Markdown goes as the bot wrote it,** since Discord shows most of it, with three changes (about 40 lines):
  - a table goes in a code block
  - a heading past `###` is a bold line
  - a `---` line is dropped
- **Buttons** are one action row:
  - `custom_id` is `f1:` and the button's id.
  - `tone` yes is green, no is red, and the rest are grey.
- **`typing`** is `POST /channels/{id}/typing`, at most once every 8 seconds.
- **`file`** uploads with `files[0]` and `payload_json`, through the webhook or as the bot, up to 20 MiB (`fileMax`).
- **`textMax`** is 1900.

**Commands:** typed `/stop`, `/fresh`, and the rest go as text, if Discord sends them as text when the app has no command by that name (T0 shows it). If it doesn't, the plugin registers `/stop`, `/bots`, `/help`, `/fresh`, and `/compact` as the app's commands, in direct messages and the server, and hands each to `heard` as its text. That's about 30 lines.

**Pairing:** `pairing(code)` has no link, since Discord has none that carries text. Its steps, in Markdown:
1. "Make a server in Discord for your bots: **Add a Server › Create My Own**."
2. "Add the bot to it: [Add to server](<the install link>)."
3. "Find the bot in the server's member list, choose **Message**, and send it this code."
4. "If the bot doesn't answer, turn on **Direct Messages** in the server's **Privacy Settings**."

**Tables,** in `0001_discord.sql`:
- `webhooks (channel, id)`
- `seen (channel, message_id)`

### What the owner sees

**Telegram:**
1. In Telegram they open @BotFather, send `/newbot`, and give a name and a username ending in "bot", such as @my_fxbot. BotFather answers with a token.
2. In fxbot they add **Gateways** and **Telegram** from Plugins, and paste the token in Telegram's settings. **Settings › Gateways** says "Telegram: connected as @my_fxbot".
3. **Pair** shows a QR. They scan it, Telegram opens the bot, and they press **Start**.
4. Telegram says "Paired with fxbot," then "Make Ada's contact," with a button. They press it, and Telegram's window shows Ada's name and a username. They confirm it.
5. "Ada's contact is ready," with **Open Ada**. Ada is in their chat list, with the name and face Ada has in fxbot, and they press **Start** there. Then the same for Cy.

**Discord:**
1. In Discord's Developer Portal they make an application. On its **Bot** page they press **Reset Token** and copy the token, and turn **Public Bot** off.
2. In fxbot they add **Gateways** and **Discord**, and paste the token.
3. **Settings › Gateways › Pair** shows the steps: make a server, add the bot with the link, and send it the code in a direct message.
4. The bot answers "Paired with fxbot." The server has an **fxbot** category with `#ada` and `#cy`, and in `#ada` Ada answers with her own name and face.

### Docs

- **How-tos:**
  - `how-to/talk-with-your-bots-on-telegram.md` and `how-to/talk-with-your-bots-on-discord.md`, listed in `src/sidebar.ts`.
  - Each covers:
    - making the bot or the app
    - adding the plugins
    - pairing
    - what works there, and what stays in the app, such as pages and the computer
    - unpairing, and making a new token
    - that the messages pass through Telegram or Discord
  - Telegram's says how each bot's contact is made, that one bot token works in one fxbot at a time, and that Telegram caps the bots an account owns, the main bot included.
- **Each plugin's README.**
- **`plugins-registry.json`:** an entry for each.
- **`CHANGELOG.md`** under `## Unreleased`.
- **The README's Phases list.**
- **`AGENTS.md`'s plugin list.**

### Size

| Part | Lines |
| --- | --- |
| Telegram: the connection, and a poll for each bot | ~130 |
| Telegram: contacts, with managed bots, their faces, and the lock | ~120 |
| Telegram: migration | ~10 |
| Telegram: messages in, with files and albums | ~90 |
| Telegram: messages out, with the pace | ~90 |
| Telegram: Markdown to HTML | ~110 |
| **Telegram in all** | **~550** |
| Discord: REST, with the pace and rate limits | ~110 |
| Discord: the gateway | ~220 |
| Discord: the checks at start, places, and webhooks | ~120 |
| Discord: messages in, missed messages, and presses | ~110 |
| Discord: messages out, Markdown, and buttons | ~90 |
| Discord: migration | ~10 |
| **Discord in all** | **~660** |
| **Both** | **~1,210**, and ~1,960 with [Gateways](gateways.md#size) |

**Where to cut:**
- If Telegram passes 650 lines, cut before going on. The first things to go are albums and the HTML's tables, which go as plain text.
- If Discord passes 800, the first things to go are missed messages, and the webhooks. Without webhooks, every message goes as the Discord bot, with the bot's name in bold.

## 4. Checklist

**The bound:** `telegram` 0.1.0 and `discord` 0.1.0, on [Gateways](gateways.md) 0.1.0, which is built first, and their docs.
- **Done:** when every box below is ticked, or says why not.
- **Commits,** on the open release branch: Telegram, Discord, then the docs.
- **On dev:** each plugin is written in a copy and landed in one write, with no call or subagent running on dev.

**First, with the owner's go-ahead,** since it uses their Telegram and Discord accounts:
- **What it is:** two short scripts in the scratchpad, not committed, which the owner runs with `!`, typing the token at a hidden prompt. Neither keeps it.
- **What comes of it:** each answer goes in this doc. A "no" changes the plan before more is built.
- **Without the go-ahead:** the plugins are built against the fakes below, and these stay unticked, with why.
- **Not run yet:** on 2026-12-04 the owner asked for the build first, and tries it with their own accounts after. So these stay unticked until then, and what they show goes in [What the build changed](#what-the-build-changed).

T0, Telegram, with a bot made in @BotFather. The contacts it makes are the owner's, to delete in @BotFather afterwards:
- [ ] `setMySettings(can_manage_bots: true)` works on an ordinary bot, and `getMe` then says so.
- [ ] The `t.me/newbot/…` link opens Telegram's window with the name and username filled in. Once the owner confirms it, the poll gets `managed_bot` with the owner as `user`.
- [ ] `getManagedBotToken` gives a token that polls. `setMyName` and `setMyProfilePhoto` with a JPG show in the owner's chat list.
- [ ] `setManagedBotAccessSettings` locks it. If the owner has a second account at hand, note what a message from it gets.
- [ ] Whether the new contact can write to the owner before they press **Start** in its chat.
- [ ] A contact takes messages, typing, and edits once a second for a minute with no 429, while a second contact does the same.
- [ ] HTML with a code block and a quote shows right on the owner's phone.
- [ ] An inline button's press reaches the contact's poll.
- [ ] A photo and a document go both ways.
- [ ] The phone notifies on a new message, and not on an edit.
- [ ] After the owner deletes a contact in @BotFather, note what its token gets, and whether the main bot hears `managed_bot`.

T0, Discord, with an app, and a server the owner made:
- [ ] The intents: whether `PATCH /applications/@me` sets message content, and what 4014 looks like without it.
- [ ] The bot can answer the owner's direct message.
- [ ] A channel hidden from `@everyone`, and a webhook with a name and a PNG avatar.
- [ ] A button on the webhook's message reaches the gateway as an interaction.
- [ ] Edits every 1.2 seconds for a minute, through the webhook, with what the rate-limit headers say.
- [ ] Whether a typed `/fresh` arrives as a message.
- [ ] `GET /channels/{id}/messages?after=` reads a message sent while the script was off.

**T1. Telegram 0.1.0.** Its checks run against a fake Bot API in the scratchpad, through `FXBOT_TELEGRAM_API`.
- **The fake:** a small local HTTP server, not committed. It answers the methods above, hands out updates from a script, and returns 409, 401, 429, and parse errors on cue. It keeps every request.
- **The setting:** a disposable fxbot, with the mock model and gateways.
- [x] `plugins/telegram/` with its README, and `npm run typecheck` passes.
- [x] **The connection:**
  - A bad token's shape and a 401 stop, with the status's words.
  - A 409 shows "Another program", and polling picks up again after it.
  - A 429 waits `retry_after`.
  - A webhook on the token is removed, keeping its updates.
  - A new token reconnects. Unloading ends every poll.
  - No log line holds a token.
- [x] **Pairing:**
  - `/start <code>` from the link pairs.
  - The commands are set for the owner's chat only.
  - A stranger's message and press get nothing.
- [x] **Contacts:**
  - The main bot is made a manager. When the fake refuses, the status says to turn on Bot Management Mode.
  - Each bot's link comes in the main chat, one at a time, with its name and a username of at most 32 characters.
  - The owner's `managed_bot` makes the asked bot's contact. Its token is fetched and kept with `fx.secrets`, the lock is set, its name, photo, and commands are set with its own token, its poll starts, and **Open Ada** comes.
  - A stranger's `managed_bot` is ignored, and no token is fetched.
  - A `managed_bot` for a known contact fetches its token again.
  - A rename is `setMyName`, and a new look `setMyProfilePhoto`.
  - Until its contact is made, a bot's messages come in the main chat with its name.
  - A 401 on a contact's token sends its messages to the main chat, which asks for a new contact.
  - After a restart, the contacts' polls start again, and the asked link still works.
  - A bare `/start` in a contact gets gateways' `/help`.
- [x] **Messages in:**
  - Text, a caption, an album of three photos as one message, and a document, all checked against gateways' caps.
  - A 25 MB file comes as a line.
- [x] **Messages out:**
  - **A reply of 9,000 characters:** at most one request a second to its chat, while a second contact replies at its own pace. Its newest version comes last, split outside a code block.
  - **Markdown:** a heading, a list, a table, a link, and a code block come out as the HTML above. A parse error resends it plain.
  - **Buttons:** Stop, and a card's three, with their styles. A press answers.
  - **Files:** a 12 MB image goes as a document.

**T2. Discord 0.1.0.** Its checks run against a fake REST API and gateway in the scratchpad, through `FXBOT_DISCORD_API`.
- **The fake:** a small local HTTP and WebSocket server, not committed. It sends Hello, READY, messages, and presses from a script. It drops connections, sends op 7 and op 9, and closes with each code on cue. It keeps every frame and request.
- [x] `plugins/discord/` with its migration and README, and `npm run typecheck` passes.
- [x] **The gateway:**
  - Heartbeats, and a missing ACK resumes.
  - Op 7 and a dropped connection resume, and the fake's replayed message arrives once.
  - Op 9 with `false` and 4009 identify again, paced.
  - 4004 stops with the status's words. 4014 connects for direct messages only.
  - A new token reconnects. Unloading closes it.
  - No log line holds the token.
- [x] **The checks at start:**
  - Public Bot's warning.
  - Message content set through `PATCH`, and its words when the fake refuses.
  - The install link with its permissions.
- [x] **Pairing:** the code in a direct message pairs. A stranger's message gets nothing, and their press "This bot is private."
- [x] **Places:**
  - The category, and a hidden channel and a webhook with the avatar for each bot.
  - A rename renames both.
  - A deleted channel is made again.
  - With no server, every place is the direct messages.
- [x] **Messages in:**
  - A message from the plugin's own webhook is skipped.
  - Attachments go as files.
  - After a new session, the fake's missed messages arrive in order, once.
- [x] **Messages out:**
  - **A reply of 5,000 characters,** through the webhook: creates and edits 1.2 seconds apart, paced by the fake's headers and a 429. `allowed_mentions` and `SUPPRESS_EMBEDS` are on each one.
  - **Markdown:** a table goes as a code block.
  - **Buttons:** a press is answered with type 6 within 3 seconds.
  - **Files:** a 21 MiB file comes as a line.

**T3. Docs and checks**
- [x] The docs in [Docs](#docs).
- [x] `npm run typecheck`, `npm run build-site`, and `git diff --check` pass. The new files have been looked over.
- [x] Built size against [Size](#size), in "What the build changed".
- [x] The fakes' checks are reported as wiring only.

**The human runs these,** on dev, from their phone, with their own bots and models, once the three plugins' folders are added to dev. The agent watches dev's log and database while they do:
- Pair Telegram from the QR, then make each bot's contact from the main chat. Each shows with its own name and face.
- In Ada's chat, ask something that takes a tool. Watch typing, the working line, and the answer as a new message. In fxbot, the question shows as theirs, via Telegram.
- Press **Stop** on a long reply, and type "stop" on another.
- Send a photo and a PDF. Ask a bot to make a file.
- In `ask` mode, answer a card in Telegram. Answer another in the app, and watch Telegram's buttons go.
- Do the same in Discord: pairing, a bot's channel, a card, Stop, and a file.
- From a second account, write to each bot, and see nothing come back.
- Turn on **Send what bots do on their own**, which starts off, and let a routine run.

## 5. Open questions

**Decided by the owner on 2026-12-04:**
- **Telegram: topics in one bot, or each fxbot bot as its own contact?** Each bot is its own contact, made from the one token with managed bots. Topics are out. Making each Telegram bot by hand in @BotFather was the other way to contacts, and wasn't chosen.
- **Discord: each bot with its own name and face, through webhooks?** Yes, through webhooks. If T0 shows their buttons don't work, messages with buttons go as the Discord bot.
- **Telegram's rich messages:** HTML now, and rich messages once the owner's Telegram apps show them.
- **Telegram's drafts:** edits, about once a second.

## What the build changed

Built on 2026-12-04 on `release/0.15.0`, in four commits: gateways' fixes, Telegram, Discord, and these docs. No real Telegram or Discord account has run it yet, so [T0](#4-checklist) is still to do. Both plugins are as planned, with these differences.

**Telegram:**
- **A message's id has the Telegram bot's id in it:** `<bot>.<chat>.<message>`. A private chat's id is the person's account, for every bot, so the owner's chats with two contacts share one, and their message numbers overlap.
- **The first contact's link comes 3 seconds after pairing,** after "Paired with fxbot." and the list of bots, which it raced before.
- **A `managed_bot` that comes before gateways names the owner waits up to 5 seconds for it.** After a restart, the first poll brought one that had waited, before gateways' first `owner`, and the contact wasn't made.
- **Bot Management Mode is checked again each minute** while it's off, so the plugin sees it soon after the owner turns it on in @BotFather's Mini App.
- **A request Telegram can't be reached for goes again twice,** 2 and 4 seconds later, so a short drop in the network doesn't lose a message's newest version.
- **A 404 is a refused token,** as a 401 is, since Telegram answers 404, not 401, to a token it can't read.
- **The status says more:**
  - whose contact waits for the owner to confirm it
  - a blocked bot
  - a webhook it removed
  - each contact's trouble
  - when all is well, "@my_fxbot, with 2 contacts"

  The 409's words name the bot, and a refused token's say where to paste a new one.
- **Markdown to HTML is 39 lines,** not about 110: one pass over the lines, and a regular expression for each inline mark.

**Discord:**
- **`webhooks` is kept by bot:** `webhooks (bot, channel, id)`, not `(channel, id)`. Gateways doesn't give `place` a bot's old place, so the plugin finds a bot's channel and webhook by the bot.
- **`seen` keeps only the owner's direct messages and fxbot's channels,** the places missed messages are read from.
- **The pace counts from the end of the request before,** 1.2 seconds, not from its start. A channel's creates and edits share one rate limit, and so do a webhook's. The checks measured at least 1.2 seconds between requests, and the longer wait the headers asked for.
- **A press is answered at once,** with type 6, and then goes to `pressed`, so Discord's 3 seconds never wait on gateways. A refusal follows as an ephemeral follow-up, only when the message itself doesn't show what happened: "Stopping.", "Allowed", "Always allowed", and "Denied" show in the message.
- **A stranger's press counts in the tab,** with their messages: after "This bot is private.", it goes to `pressed` with no button.
- **A bot in the direct messages gets its channel once the bot joins a server,** within a minute, through gateways' new check, below. Before, a bot placed before there was a server stayed in the direct messages.
- **While Discord isn't connected,** a place waits up to 15 seconds, once for each outage. Then a bot with a channel keeps it, and one without stays in the direct messages, so an outage doesn't hold up every bot's place.
- **New sessions are paced from the one before:** one that comes sooner than the pause after the last waits, and the pause doubles, up to 5 minutes. A WebSocket that can't be opened, or a frame that isn't JSON, counts as a drop.
- **A request Discord can't be reached for goes again twice,** as Telegram's do.
- **A 401 from the API stops it before it identifies,** with 4004's words, as when the token is reset in the Developer Portal.
- **The install link adds the bot to a server,** with `integration_type=0`, not to the owner's account.
- **Commands are typed as text,** as planned, until T0 shows whether Discord sends a typed `/fresh`. The plugin registers no commands.
- **The status says more:** when none of the bot's servers is the owner's, and which one it uses when it's in several of theirs.

**Gateways 0.1.0,** which isn't released yet, for both apps:
- **The pairing steps are Markdown:** a line each, with bold and `https` links, so Discord's carry the install link.
- **A connected app's note shows under its status,** such as Public Bot's warning, not only a disconnected app's problem.
- **A file the app can't download becomes a line the bot reads,** "[Not sent: …]", with why, rather than failing the message.
- **A bot in the main chat is asked for its place again each minute,** so an app can give it one later.

**Found on dev, after the build:**
- **With no token, the status says where to get one,** such as "Make a bot with /newbot in @BotFather, and paste its token in Settings › Plugins › telegram". Before, it said "Connecting to Telegram…" or "Connecting to Discord…", and stayed that way.

**Sizes:**

| Part | Built | Planned |
| --- | --- | --- |
| Telegram: the connection, and a poll for each bot | 218 lines, with the header, types, and pace | ~130 |
| Telegram: contacts, with managed bots, their faces, and the lock | 101 | ~120 |
| Telegram: migration | 11 | ~10 |
| Telegram: messages in, with files and albums | 58 | ~90 |
| Telegram: messages out, the status, and the contract | 105 | ~90 |
| Telegram: Markdown to HTML | 39 | ~110 |
| **Telegram in all** | **532**, `server.ts` 521 | **~550** |
| Discord: the header, constants, and types | 70 | |
| Discord: REST, with the pace and rate limits | 50 | ~110 |
| Discord: the gateway | 119 | ~220 |
| Discord: the checks at start, places, and webhooks | 88 | ~120 |
| Discord: messages in, missed messages, and presses | 54 | ~110 |
| Discord: messages out, the status, and the contract | 114 | ~90 |
| Discord: Markdown | 25 | |
| Discord: migration | 13 | ~10 |
| **Discord in all** | **533**, `server.ts` 520 | **~660** |
| Gateways' fixes | 59 lines added and 15 removed, `page.js` among them | |
| **Both** | **about 1,065** | **~1,210** |

Neither came near where the plan would have cut: 650 lines for Telegram, and 800 for Discord.

**What ran:** throwaway fxbots with the mock model, gateways, permissions, and the probe plugin from [Gateways](gateways.md#what-the-build-changed), which saves files and sends messages as the owner. Two stand-ins, in the scratchpad and not committed:
- **A stand-in Bot API:** a strict HTML parser (Telegram's tags, their nesting, and escapes), managed bots, files to download, and 401, 409, 429, parse errors, and blocks on cue. It keeps every request.
- **A stand-in Discord:** its API, and a gateway on a WebSocket with sessions, heartbeats, and resumes that replay. A server with channels and webhooks, rate-limit headers, and drops, op 7, op 9, and close codes on cue. It keeps every request and frame.

These checks are wiring only. They show the plugins do what the plan says against stand-ins built from the same docs, not that Telegram and Discord answer as the docs say.

The checks:
- **Telegram,** 85 checks, and `toHtml` on samples, against the stand-in's parser:
  - **The connection:**
    - A bad token's shape stops before reaching Telegram, and a 401 stops, each with the status's words, and nothing polls with it.
    - A 409 names the bot, and polling picks up again a minute later.
    - A webhook on the token is removed, and the update it held comes.
    - A 429 waits its `retry_after`.
    - A new token reconnects, and the old token's poll ends.
    - Stopping fxbot and turning the plugin off end every poll, and there's one poll at a time for each token, all along.
    - No log line holds a token.
  - **Pairing:**
    - The link opens the main bot with the code, without its dash, and `/start <code>` pairs.
    - The commands are set for the owner's chat only.
    - A stranger's message and press get nothing, and reach no bot.
  - **Contacts:**
    - The main bot is made a manager, and its poll asks for `managed_bot`. When the stand-in refused, the status said to turn on Bot Management Mode, and the plugin saw it turned on a minute later.
    - Ada's link comes after gateways' own words, with her name and a username of at most 32 characters, one link at a time, and the tab says a contact waits.
    - A stranger's `managed_bot` is ignored, and no token is fetched.
    - The owner's fetches the token, locks the contact, sets its name and commands with its own token, and starts its poll. **Open Ada** comes, then Cy's link.
    - A new look is `setMyProfilePhoto` with the JPG, and a rename is `setMyName`.
    - Until its contact is made, or started, a bot's messages come in the main chat with its name. Once it's started, they come in the contact.
    - A bare `/start` in a contact gets gateways' `/help` there.
    - After a restart, the contacts' polls start again, and the link asked for before still works.
    - A `managed_bot` for a known contact fetches its token again.
    - A 401 on a contact's token sends its messages to the main chat, which asks for a new contact.
    - Blocking the main bot shows in the status.
  - **Messages in:**
    - Text goes to the bot as the owner's, via Telegram.
    - A photo with a caption goes as its largest size, an album of three as one message, and a document as a file.
    - A 25 MB file comes as a line, and isn't fetched.
  - **Messages out:**
    - **A reply of about 9,500 characters:** 14 requests to its chat, at least a second apart, while a second contact replied at its own pace. Every paragraph once, in order, in 3 messages within 4,096 characters, with the code block whole, inside `<pre>` in each message it's in.
    - Typing at most once every 4 seconds.
    - A heading, a list, a table, a link, and a code block come out as Telegram's HTML, with link previews off. A parse error resends it plain.
    - A message that can't be edited is sent as new. A 429 waits, and the newest version still comes.
    - **Buttons:** Stop has its style, its press answers, and the reply stops. A card's three buttons have their styles, its words are HTML, and Allow once runs the call.
    - **Files:** an image goes with `sendPhoto`, and a 12 MB one as a document.
- **Discord,** 62 checks:
  - **The checks at start:**
    - A refused token stops, with the status's words.
    - Public Bot's warning.
    - Message content is asked for with `PATCH`. When the stand-in refused, the status said to turn it on, and the gateway connected for direct messages only (4097).
    - A new token reconnects, with message content set (37377).
  - **The gateway:**
    - Heartbeats on Hello's interval. A missing ACK resumes, without identifying again.
    - Op 7 resumes. A dropped connection resumes, and the message replayed from while it was down is answered once.
    - Op 9 with `false`, then 4009, identify again, paced (18 and 4 seconds apart).
    - 4014 identifies again for direct messages only, and the status says to turn message content on.
    - 4004 stops after one identify, and so does the API's 401, before any. Each waits for a new token.
    - Turning the plugin off closes the gateway. No log line holds the token, or a webhook's.
  - **Pairing:**
    - The steps carry the install link, with its permissions.
    - The code in a direct message pairs, and the status names the owner's server.
    - A stranger's message gets nothing. Their press gets "This bot is private.", to them alone, and the tab counts both.
  - **Places:**
    - One **fxbot** category, with a channel for each bot, hidden from `@everyone` and seen by the bot, and a webhook named after its bot.
    - A new look sets the webhook's avatar, as PNG data.
    - A rename renames the channel (`#ada-lovelace`) and the webhook.
    - A deleted channel is made again, with a webhook, and the message goes there.
    - With no server, a bot's place is the direct messages, and the status says to add the bot to a server, with the link. Once it's in one, the bot gets its channel within a minute.
  - **Messages in:**
    - A message in a bot's channel is answered there, through its webhook, and the webhook's own messages are skipped.
    - An image goes as a file, downloaded from its address. A voice message is a line, and isn't downloaded.
    - After a new session, the messages sent while there was none are answered, in order, once.
  - **Messages out:**
    - In the direct messages, a reply goes as the Discord bot, with its bot's name in bold.
    - **A reply of about 5,700 characters,** through the webhook:
      - 10 requests, at least 1.2 seconds apart, and the wait the headers asked for
      - a 429 waited its `retry_after`
      - `allowed_mentions` and `SUPPRESS_EMBEDS` on every create and edit
      - every paragraph once, in order, in 4 messages within 2,000 characters, split outside the code block
    - Typing at most once every 8 seconds.
    - A table goes as a code block, a `####` heading as a bold line, and `---` is dropped.
    - **Buttons:**
      - Stop is red. Its press is answered with type 6 within 3 seconds, and the reply stops.
      - A card's three buttons are green, grey, and red. Allow once runs the call.
      - A press on a closed card gets its refusal as an ephemeral follow-up.
    - **Files:** a file goes through the webhook with `payload_json`, and one of 21 MiB comes as a line.

**What only a person can check:** everything with a real account. That's T0, and what the human runs, above.

**Later: each app's own switch, and the Discord bot's face** (2026-12-06):
- **A bot an app is off for stays out of it.** Since 0.15.0 a bot's settings switch every plugin, telegram and discord too, but gateways asked only its own switch. So a bot with discord off still got a channel, and the direct messages answered as the default bot. It came up while the owner set up one bot alone on Discord, with discord off for their other six.
  - Each app now offers `on(bot)`, its own `fx.bots.on`. Gateways gives places and the main chat only to bots both are on for, and a message in the place of a bot the app is off for says how to turn it on.
  - The main chat answers as the default bot, or, when the app is off for it, the first bot in the sidebar the app is on for. `/bots` and `/help` name that one.
- **The Discord bot wears the face of the bot its direct messages answer as.** The owner asked: "is it possible for the bot to use it's bot avatar as the avatar for its discord bot? Any changes to the bots avatar automatically updates the avatar on discord?" (2026-12-06). Each channel's webhook already had its bot's face.
  - Gateways gives each app, at each sync, the bot its main chat answers as, with that bot's face once the page has drawn it (`main`). Discord sets it with `PATCH /users/@me`, once for each look. `faces` (`0002_faces.sql`) keeps the look set on each bot user, so a restart sends nothing, and another token's bot gets the face too.
  - Discord documents no limit on avatar changes. People report about one every 5 to 10 minutes, past which Discord refuses with 50035, "You are changing your avatar too fast", so a refused change goes again 10 minutes later. A refusal's log line now carries the field's own words.
  - Telegram's main bot keeps the photo the owner gave it in @BotFather: `main` is optional, and telegram doesn't offer it.
- **Checked** on a throwaway fxbot against the stand-in Discord, 20 checks. With discord off for the default bot and one other, only the third gets a channel and the direct messages, and a message there naming one of the others goes to it as written. `/bots` and `/help` name the one that answers. Its face goes on the Discord bot with the page's first drawing, and again only for a new look, not after a restart. A switch's change shows at the next sync, and a refusal as too fast is logged and waits.
  - The chat apps' suites from their build pass again on the change: T1's 85 checks, T2's 62, and gateways' 88.
  - Not checked with a real Discord account, and Discord's real limit on avatar changes wasn't measured.

**Later: the install link, as a link** (2026-12-07): after pasting their bot's token, the owner asked: "Can it generate the install link with that token for me to add the bot to my server? For the enabled bot?"
- It did, but not as a link. Until the bot was in a server, Discord's status on the Gateways tab gave the address itself, in plain text, with the sentence's period after it, which a copy could take along. Only **Pair**'s steps had it as **Add to server**.
- The tab now reads a status's **bold** and [links](https://…) as it reads the steps', and Discord's two notes link their own words: "Add the bot to a server you own" and "Add it to one you own".
- It's the app's link, one for all the bots. The direct messages answer as the bot they're for, as above.
- **Checked** on a throwaway fxbot against the stand-in Discord, in Chromium, 8 checks: the status's words link to the install link and open a new tab, with no address on the page; the steps' link and bold words are as before; and the note goes once the bot is in a server.

**Later: others in its servers** (2026-12-07): the owner added the Discord bot to a server with other people and wrote, "the bot shoudl answer anyone... if added.. but this said it will only answer me?", about the tab's "Pair your own account, so your bots answer only you." Then, after an @mention in the server got nothing, "boo". The gateways plan had left [groups with other people](gateways.md#0-core-or-plugin) out, from the owner's own stub.
- **Decided by the owner on 2026-12-07,** in the question tool:
  - **Who:** anyone in the servers the bot is in, which only the owner can add it to while Public Bot is off.
  - **Where:** when a message @mentions the bot or replies to it, and every message in channels the owner chooses. Not others' direct messages.
  - **What it can use:** everything it has for the owner, with what needs approval waiting for the owner.
  - **Conversations:** one for each channel, apart from the bot's chat with the owner.
- **Built:**
  - Gateways has a switch for each app with other people, **Answer others** (`others` on `owners`, `0002_others.sql`), off until the owner turns it on. The owner is answered in the servers' channels either way.
  - **A room** is a bot's conversation in a channel: a session of gateways' own (`fx.chats.newSession`), apart from the bot's chat, followed while it's in use and kept across a restart (`rooms`). Its first message says where the bot is and that others are there, and each message says who wrote it, the owner marked. What was said there that didn't call on the bot comes along with the next message that does, up to 20, kept in memory.
  - A message calls on a bot with an @mention of the app's bot or its role, a reply to it, or a bot's name first. `/listen`, from the owner, answers every message in a channel (`listening`), and `/mentions` goes back. `/fresh`, `/help`, and `/stop` are the owner's too, with no mention needed. A message from anyone else goes as written.
  - **Stop** in a room cancels the room's turn, and only the owner's press counts, on it and on a card. Anyone else's press is told "Only the bot's owner can press this."
  - Permissions' review in **Auto** judges an action by the owner's own words in the bot's chat, never a plugin session's, so what someone else asks in a channel mostly comes to the owner as a card there.
  - **Tools for the chat they're in** (also 2026-12-07): in a channel, subagents' and routines' tools refused, since subagents started only in the bot's own chat, a chat room, or a call, and routines only in its own chat. The owner's rule is that a bot's model never sees a tool it can't use, so a tool now says which chats it's offered in, and each request leaves out the rest: see [Plugins and add-ons](addons.md#what-the-build-changed). Subagents start in a channel too (subagents 0.4.0), through gateways' `roomOf` and `wake`, and a report comes back to the channel's conversation, which shows it in the channel, unnamed for the main bot.
  - **Found on the way:** a message Discord's REST API returns has no `guild_id`, which only the gateway's events carry, so after a new session a missed message in a bot's channel went to the main chat. The catch-up now gives each bot's channel its server. The stand-in returns fetched messages as Discord does.
  - The main bot writes unnamed in a channel, since the app's bot wears its face. Another bot's messages start with its name.
  - Discord hands over every message in its servers' channels, not in threads, which need a permission the install link doesn't ask for (`shared` on `heard`, with the place `#<channel>`), and writes there as the app's bot. The tab lists the conversations.
- **Checked** on a throwaway fxbot against the stand-in Discord, with the mock model, 35 checks: nothing before pairing; with Others off, only the owner, in a room apart from the bot's chat; with it on, a stranger's mention, reply, and a bot's name first, with what was said before; Bob's own room, named; the owner's `/listen`, `/mentions`, and `/fresh`, and a stranger's `/listen` as words; Stop and a card answered only by the owner; a stranger's direct message ignored; a restart; a bot moved to another provider, whose room starts over; and the tab's switch and list.
  - Not checked with a real Discord account, or with a real model in a busy channel.

**Later: typing the whole turn, and Discord's command list** (2026-12-07): with the bot in a server, the owner asked: "The entire time that [the bot] is thinking, calling tools, responding, etc. Discord should show [the bot] typing indicator." Then, of `/listen`: "I cannot find where to set [the bot]'s channel for the discord where he responds to every message in that channel", and "theres noe `/listen` or `/mentions` command listed when I type them in discord."
- **Typing** showed only until a reply's first words, and again while tools ran after them. Gateways now asks for it the whole turn, every 4 seconds, while the bot thinks, runs tools, and writes, but not while a card of the turn waits for the owner. It asks again a second after each new message of the turn, since a new message from the bot takes typing down in Discord and Telegram, and at once when a card is answered.
  - Discord shows it at most once every 5 seconds, not 8, so two turns in one channel leave no gap in its 10 seconds, and at once after a new message of its own. Telegram goes at once after one too.
  - Typing shows the app's bot's name and face ([above](#discord)), so Discord leaves it out in another bot's channel, whose webhook writes as that bot.
  - Only a new message takes Discord's typing down, so it can stay a few seconds after a reply's last edit.
- **Discord's command list:** Discord lists only the commands an app gives it, and the plugin gave none, so `/listen` worked only when typed in full. The plugin now gives Discord the list when it connects, and again only when it differs from Discord's, since Discord counts the commands it makes each day.
  - The list has `/listen` and `/mentions` in servers, `/compact` and `/bots` in the direct messages, and `/stop`, `/fresh`, and `/help` in both. In a server only those who can manage it see them (`default_member_permissions` "32").
  - The owner's pick goes to gateways as if they'd typed it, and gateways answers in the channel as before. Meanwhile Discord shows "thinking" to the owner alone, and it's taken away after.
  - Anyone else's pick gets "Only the bot's owner can use this.", to them alone. One before pairing says the bot isn't paired. `/listen` in a bot's own channel says it's for the servers' other channels.
- **Checked** on a throwaway fxbot against the stand-in Discord, with the mock model:
  - Typing came within 2 seconds of the owner's message, and lasted through a 37-second turn with no gap: 9 seconds of thinking, a tool, 9 more, then 16 seconds of words. It came again a second after each new message, and not after the turn.
  - None showed while a card waited 12 seconds, and it came again 5 ms after the press. It showed in the main bot's channel and not in Bob's, and in a room through a 12-second wait.
  - The list's 7 commands went to Discord once, and not again after a restart. The owner's `/listen`, `/mentions`, `/help`, `/stop`, and `/fresh` worked from the list, and a stranger's was refused.
  - The chat apps' suites ran again, with typing's new spacing.
  - Not checked with a real Discord account: how soon Discord's apps show the list, and how the typing looks.

**Later: a channel of a bot's own, and another program's commands** (2026-12-07): the owner asked, "how do I tell it to treat a discord channel as one long converationa nd for it to always respond in that channel for every message. `/listen` still doesn't show up... no setting in ui to assign it to a channel. what gives?" With it came a screenshot of `/status` from the app's list, which Discord answered "Unknown Integration". fxbot has no `/status`: another program had given the app its commands, and Discord's app still showed those.
- **A bot's settings pick its channels.** Under **Discord channels**, gateways' section in a bot's settings (`app.botSettings`) lists the channels where the bot answers every message, each with **Remove**, and **Add a channel…** offers the rest, with another bot's marked. The section shows for each paired app that's on for the bot and lists its places.
  - A listening place is now a bot's own (`bot` on `listening`, `0003_listening_bot.sql`). Everyone's messages there go to that bot, unless one starts with another bot's name. While the app is off for that bot, the place waits for a call again, rather than passing to another bot. A row from before has no bot, and goes to the bot the main chat answers as.
  - `/listen` gives the place to the bot that answers there, or to one whose name comes first, and its note names that bot. `/help` says whether the bot it's for answers every message there.
  - The place hears it each time, as with `/listen`: "Ada answers every message here now", and when it's taken back, "Ada answers here only when a message @mentions it…".
  - The Gateways tab's text says where to pick them, and its list has the places a bot answers every message in before there's a conversation there.
  - The contract gains `sharedPlaces()`, which Discord gives: its servers' text and announcement channels, by category and place, not fxbot's own channels or threads. Gateways' routes are `GET /listening` and `POST /listening/:gateway`, with `{ place, bot }`, or `bot: null` to take a place back.
- **Another program's commands:** the plugin's list already replaced the app's whole list, but didn't say so, and a server's own commands, which another program can make, stayed beside fxbot's. Now the plugin logs the commands its list replaced by name, and clears each server's own once a start, logged by name too. Discord's apps can keep showing an old list until they're reloaded, which the how-to says.
- **Checked** on a throwaway fxbot against the stand-in Discord, with the mock model, 55 checks, and the 11 other chat-app suites again, which passed but for one check of typing's order that failed without this change too:
  - Another program's `/status` gave way to fxbot's 7 commands, and a server's `/model` was cleared, each logged by name, and not set again after a restart.
  - A bot's settings listed the server's text channels in order, without the bots' own or a voice channel. A channel picked for one bot was said there, with "only yours" while Others was off. Then the owner's message there, calling no one, was that bot's, and a stranger's got nothing.
  - With Others on, a stranger's was that bot's, in one conversation with the owner's before it. One starting with the other bot's name went to the other bot, and `/help` said which bot answered every message.
  - The owner's `/listen` gave a channel to the main bot, and a named one to that bot. Moving a channel from one bot to another, and **Remove**, each said so there, and removing it again said nothing.
  - Refused: a voice channel, a bot's own channel, an unknown bot, a missing bot, and an app that isn't running. A bot the app was off for wasn't offered, a pick for it was refused, and its channel waited for a call until the app was on for it again.
  - After a restart, each channel kept its bot, and its conversation went on.
  - In the page: a bot's settings showed its channel and offered the other, marked as the other bot's. Picking it and **Remove** each worked without sending the form. The section stayed clear of the Save bar at the form's end, on a desktop and a phone, light and dark, with no page errors.
  - Not checked with a real Discord account: whether reloading Discord's app drops the old list.

**Later: a reply's message, and switching it all off** (2026-12-07). The owner sent a screenshot of a reply in a channel to someone's message, "@[the bot] can you explain to me what this means?", answered "no image or text came through with that message", and wrote: "also look into this. It should work..." And: "Ok I need a silence switch on gateways that disables everything confidently. At night I'm turning [the bot] off basically on discord so that no one does antyhing while I'm not watching as we check and test everything out here. I basically want to turn off gateways and make sure that turns it off for all related plugins etc... Cna you confirm thats how it works?"
- **A reply brings the message it replies to.** The contract's `heard` gains `replyTo`, `{ name, text }`. Discord gives the message Discord sends along with a reply, as people read it, and Telegram the replied-to message, or only the part the owner quoted. Gateways adds it after the message's words, as `(In reply to Eve: "…")`, cut at 2,000 characters, in a channel's conversation and in a bot's own chat.
- **Switching gateways off stopped nothing else.** Discord stayed connected, handing each message to nothing, and on a start, a plugin whose need was switched off loaded anyway. Now:
  - **Core** (`plugins.ts`): a plugin runs only while each plugin it needs, not optionally, runs. The owner's switch stops those that need it, which say "It needs gateways, which isn't running." under **Installed**, and starts them again when it's on. A reload or an update leaves them running. On a start, one whose need is off waits the same way. No break: `fx.need` already answered null while a need didn't run.
  - **Gateways**, stopping, cancels the turn in each room active in the last hour, and a message waiting for one, since nothing would show their replies.
  - **Subagents:** one started in a chat app's channel stops once gateways isn't running, at its next tool call or the next sweep, "Gateways was turned off…", and a batch of those reports to no one. It stays in the bot's list.
  - On again, Discord's catch-up answers the owner's own messages from the last day, as after an outage, and Telegram gets the owner's from its 24-hour queue. A server's other channels aren't caught up, so no one else's is answered. The catch-up ran before gateways told Discord its owner, a second after it loaded, so after a restart it could skip the direct messages: it now waits for the owner too, 10 seconds at most.
- **Typing first again:** typing the whole turn started a turn's typing a tick late, after its first words reached the app. It goes at once again, as g3b's check says.
- **Checked** on a throwaway fxbot against the stand-in Discord and Telegram, with the mock model, 21 checks:
  - A reply in a channel, one in the owner's direct messages to the bot's words, one in Telegram, and one with a part quoted each reached the bot with the message, or the part.
  - With a turn waiting on the model in one channel and a subagent at work for another, switching gateways off stopped Discord and Telegram, each saying why: Discord's connection closed, and Telegram asked for no more messages. The turn sent no request after its tool. The subagent stopped before its tool ran, said why, and reported nowhere.
  - After a restart, both stayed stopped, and the log said why. Switched on, both connected. A new message was answered, and so was the owner's direct message from while it was off, but not a stranger's channel message from then.
  - The 14 other suites passed too: the chat apps', typing's, past sessions', and the team memories check. One of them found that a reply whose message came without its text, which a stand-in sent, dropped the message, so the plugin reads a missing text as none.

**Later: a channel's earlier messages, from Discord** (2026-12-07). The owner wrote: "on discord especially. [the bot] needs like the last x number of messages/attachments in the channel on the question to him. I think it does this already but just confirming." It did in part. A bot got the messages there that hadn't called on a bot since the last one that did, up to 20, as text. Gateways kept them in memory, so a restart, a reload, or Discord being off lost them, and with Others off it kept no one else's. Their files were "(files)" at most. Decided by the owner on 2026-12-07, in the question tool: 20 by default, with images.
- The contract gains `recent(place, { before, after, limit })`, which Discord gives from the channel's history: people's messages, not a bot's or a webhook's, by the nickname last seen for each, since a fetched message carries none.
- With a message that calls on a bot, gateways reads those since the last message that bot's room got there (`last` on `rooms`, `0004_rooms_last.sql`): the newest of them, up to the new `earlier` setting, 20 by default, 0 to 100, and on a first call the newest before it. Each comes with who wrote it and when, the owner marked, and whom it replied to. Their images go after the message's own files, the newest first while they fit in 8 files and 6 MB, each named in its line as attached, and other files are named as not sent. They reach the bot's library as a message's files do, the bot's own. An app without `recent`, or one that refuses, gets the messages gateways kept, as before.
- With Others off, it reads only the owner's messages there, as before, since no one else reaches a bot then. A room from before this has no `last`, so its next call reads the newest before it, as a first does.
- **Checked** on a throwaway fxbot against the stand-in Discord, with the mock model, 15 checks: messages said while fxbot was stopped, an image among them, reached the first call after a restart, with who wrote each and the owner marked, and none of the bot's own. The next call had only those since, by the nickname seen, and a call to the other bot was among them. `earlier` at 2 gave the newest two, and at 0 none. When Discord refused, the bot got the messages gateways kept, and the log said why. With Others off, the owner's call read the owner's line and not a stranger's.

**Later: tags in a server's channels** (2026-12-07). The owner wrote: "[the bot] did good in replying and tagging folks, but its tags didn't actually tag people...". The bot wrote "@" and a person's display name, which Discord shows as words: a tag is `<@id>`. And every message went with `allowed_mentions: { parse: [] }`, so even a tag notified no one. Discord notifies only for the tags in a new message, by community reports, as its docs don't say, and a reply grows by edits, so a tag in its later words wouldn't notify anyone. Asked in the question tool whether a reply in a shared channel should wait until it's done, the owner answered on 2026-12-07: "Name them inline on post, follow up with cc @xyz @abc post. keep streaming cause its good".
- Discord keeps, in memory, each name of each person seen in a server: their username, display name, and nickname, from each message there, the people it mentions or replies to, and what a bot reads before a message. Not a bot. A name two people share tags no one.
- In a server's other channels, a bot's `@name` for one of those, outside code, becomes `<@id>`, the longest name first. A new message notifies those it tags, and an edit no one. Two seconds after the channel's last message is done, without **Stop** and with nothing newer, one message tags those an edit tagged, `cc @Eve`, once each. @everyone, @here, and roles stay words, and a bot's own channel and the direct messages are as written.
- **Checked** on a throwaway fxbot against the stand-in Discord, with the mock model, 12 checks: a reply streamed in 12-character pieces tagged a stranger by nickname in its first words and the owner by display name in an edit, and left `@nobody`, `@everyone`, and `` `@eve` `` as words. Its first message notified the stranger alone and its edits no one, and a `cc` after it tagged the owner alone, once. A reply that tagged by handle in its first words had no `cc`, and the direct messages were as written. With the earlier messages, the other suites' calls now read what was said before them, the owner's call to another bot among it, and the stand-in model runs a message's own script, the last.

**Later: moving a conversation to another channel** (2026-12-07). The owner told the bot in a server's channel: "If a topic starts getting into implementation details vs group discussion redirect user to pick up the conversation with you in #bot-help. I'll add a tool for you to tag the user in that channel etc to continue conversation as well as a compacted summary of what to carry on.", and asked: "add this functionality so [the bot] can take conversation and redirect it to #bot-help channel/session."
- **Gateways** gains a tool, `gateways_move`, offered only in a conversation in a place others are in (`offered: chat === "gateways"`), so no other chat's model is sent it. It takes the channel, the people to bring, by the handles their messages show, and a summary. It posts in that channel of the same server as the bot, `@eve picking this up from #general:` and the summary, a new message, so the tags notify. The bot's conversation there, made if it has none, starts with the summary, and the intro a new one gets, through `fx.chats.pill` with `inContext`, which its next turn there reads. The tool says what it did, and tells the bot to say in a line where the conversation goes on. Not to the same channel, one the app can't write in, which it lists those of, or one another bot answers every message in. It goes through the bot's mode, as it posts.
- **Discord** links a `#channel` a bot writes in a server's channels, `<#id>`, as it tags an `@name`, outside code, and a name two channels share links neither.
- When to move is the owner's to say: in a memory, or in what they tell the bot.
- **Checked** on a throwaway fxbot against the stand-in Discord, with the mock model, 14 checks: the tool was offered in #general's conversation and not in the bot's own chat. A move to #bot-help posted `<@eve's id> picking this up from <#general>:` and the summary there, a new message notifying Eve alone, and the bot said so in #general. Eve's next message in #bot-help came with the summary and the intro, and nothing of #general's conversation. A `#channel` the bot wrote was a link, and one not there or in code stayed words. A move to #general itself, to `#nowhere`, which listed the channels, and to #random, where Bob answers every message, were refused, and nothing was posted there.

**Later: a plugin and one it needs, changed at once** (2026-12-07). Landing a change to gateways and Discord in dev left Discord off: "It needs gateways, which isn't running." Each local plugin loads again a moment after its files change, and Discord's load came while gateways was down for its own, so it refused, as a plugin now runs only while each one it needs runs, and nothing started it after. A plugin that loads again now starts those that need it and wait, as switching it on does. Checked on a throwaway fxbot with copies of the two plugins: both changed at once left Discord off before the fix, and after it, in three rounds, both at once, Discord first, and gateways first, Discord ran and connected each time, and answered the owner. Switching gateways off still stopped Discord, and on again started it.

**Later: a reply's tool calls, as they go** (2026-12-07). The owner: "I'd liek tos ee what [the bot] is doing (tool calls etc) rolled up to an edited message as it is working so folks see what he is doing." A message showed only "Working… (3 tools)" after its tools, and nothing for tools before any words. Decided by the owner on 2026-12-07, in the question tool: each call's tool with a short hint, not a call's words that it saves or writes ("Name + short what"), and once it's done, one line ("Fold to one line").
- **Gateways** follows `tool_start` and `tool_end`, with each call's name, input, and `isError`. The message a call comes in lists it, in Discord's small text, `-# 🔧 web_search · neural amp modeler profiles ⏳`, then ✓ or ✗, the last 8 after a line for those before. The hint is the first of `query`, `q`, `url`, `path`, and `command` its input has, without `https://`, its Markdown, or a tag's `@`, cut at 60 characters, and none for a tool whose name ends in save, write, edit, html, data, forget, remember, send, prompt, keys, post, move, or start. A call before any words makes the message, and a message within 1,000 characters of what the app takes ends first, so the list fits. Once the message is done, its list is one line, `-# 🔧 Used web_search, web_read ×2`, with how many failed. The words after the tools come in a new message, as before.
- **Telegram** shows a `-# ` line in italics.
- **Checked** on a throwaway fxbot against the stand-in Discord, with the mock model: 13 checks, from ⏳ to ✓ and ✗, the hint and its cut, a save's words kept out, the last 8, the fold and its counts, a named bot, and Telegram's italics. The gateways suite's stand-in app, which takes 1,000 characters, found the list always pushed into a message of its own, while the room it kept was a fixed 1,000: it's now at most half of what the app takes, and the list keeps to what fits. That suite's two checks on the call line pass.

**Later: anyone's Stop in a channel** (2026-12-08). The owner: "who can click this stop? anyone in channel should be able to imo... unlike an approval that requires my approval, this stop should let anyone kill a runaway agent." Stop took only the owner's press everywhere.
- **Gateways** takes a room's Stop, `stop:<bot>:<room>`, from anyone whose press comes from the room's own place, and names them when the turn ends: `Stopped by Eve.`, from a press in the last minute, without Markdown, `@`, or `#` in the name. The owner's press still says `Stopped.`. A bot's own chat's Stop, and a card's buttons, stay the owner's. `pressed` takes the press's `place` and the presser's `name`.
- **Discord** hands gateways a Stop pressed in a server's channel by anyone, with the channel and their nickname, else their display name, else their username, and tells a press gateways refuses "Only the bot's owner can press this.", to them alone.
- **Checked** against the stand-in Discord: the others suite's Stop checks, now anyone's press stopping a channel's turn with their name, the owner's still `Stopped.`, and a room's Stop pressed in another channel, or the bot's own chat's Stop with its id made up, refused.

**Later: an image that isn't what Discord says it is** (2026-12-08). The owner: "billy no worky", with Billy's answer to "@Billy rank the build" in a server's channel: "Couldn't send that to Billy: image.png is not the image/webp it says it is". The message had no file. One of the channel's earlier messages had a pasted image that Discord gave as `image/webp`, and its bytes weren't WebP. The library checks each image by its bytes, so it refused the whole message.
- **Gateways** reads each file it fetches by its bytes, as the library checks them: an image goes as the PNG, JPEG, GIF, or WebP its bytes are, whatever type the app gave. An image, PDF, or text file whose bytes aren't one is left out, with a line that says so, `[Not sent: image.png, image, 1.2 MB. It isn't a PNG, JPEG, GIF, or WebP.]`, and the message goes. This holds for a message's own files and for the earlier messages' images.
- **Checked:** the new check named a PNG's bytes and JPEG, GIF, and WebP headers by their types, and AVIF and HTML as none; `npm run typecheck`; dev loaded gateways with it. Not checked: the image itself, which only the bot's token can fetch from Discord (unsealing the token here to read the channel was blocked), or a run against the stand-in Discord. The owner calling on Billy there again is the check.

### Fixes before the release (2026-12-09)

From the release review. Each was checked against the stand-in Discord on throwaway fxbots with the mock model, which shows the wiring, not a real model.

- **No new channel each minute when Discord refuses a webhook.** `place()` made the bot's channel, then its webhook. When Discord refused the webhook, it made another channel at the next sync, a minute later. It now finds the bot's channel in the fxbot category by its topic before making one, and the status says "Discord refused a webhook for Neo … Give the bot Manage Webhooks", until a webhook is made.
  - Checked: with webhooks refused, three syncs left Neo one channel, the webhook asked for each time, and the status saying why. Allowed again, the same channel got the webhook, and the note went.
- **Connect again makes no second role.** A role Discord had with a bot's name, which fxbot no longer tracked, got a twin. Before making one, it now takes a role with the bot's exact name that isn't Discord's own, an integration's, @everyone, or tracked.
  - Checked: Ada moved to a second fxbot and back, then Connect again. There's one Ada role, the one she had, tracked again.
- **A channel whose webhook Discord refuses.** Each message there asked for the webhook again, and went out as the app with no name. Now a refusal is kept for 10 minutes, and the app writes there with the bot's name heading each message, as `**Ada:** …`. It's Discord's own, in `put`, since only Discord knows it went without a webhook.
  - Found while checking: a message in those 10 minutes cleared the refusal, so the one after asked again. Fixed, and checked: two messages, one ask.
- **A bot imported into an fxbot with its own Discord app gets a channel there.** The import took the old fxbot's webhook, in a channel of the old app's server. Now an fxbot whose Discord connects with another app leaves the old webhook and roles behind, and with `holds`, a new contract method, Gateways asks Discord for the bot's place again.
  - Checked with two fxbots and two apps: Ada imported into the second gets a channel of her own in its server, with its own webhook, and its Gateways has her new channel.
- **Messages say Settings › Discord,** and Telegram's and Phone's say Settings › Telegram and Settings › Phone, where they said "Settings › Plugins › discord", a tab that's gone. See [add-ons](addons.md).
- **Public Bot:** see [private channels](private-channels.md#fixes-before-the-release-2026-12-09).

### Fixes after the release (2026-12-10)

- **A message in a channel while the bot answers there joins its reply,** and **a page comes as a file:** see [Gateways](gateways.md#fixes-after-the-release-2026-12-10).

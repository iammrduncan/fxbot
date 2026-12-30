# Gateways: talk to your bots from the chat apps you already use

The owner talks to their bots from a chat app, such as Telegram or Discord, in the same conversation the app shows. A message from the chat app goes into the bot's own chat as the owner's, marked **via Telegram**, and the reply comes back as it's written. The bot's memory, tools, and computer are the same.

- **Plugins.** `gateways` holds what every chat app needs: pairing, which bot a message is for, following replies, cards that wait for the owner, Stop, and files. Each chat app is a small plugin on top of it, `telegram` and `discord` first ([Telegram and Discord](telegram-and-discord.md)), as `phone-signalwire` is on `phone`.
- **Only the owner gets in.** fxbot shows a code, the owner sends it from their account in the chat app, and from then on the gateway answers that account and no one else.
- **A place for each bot.** Each bot gets its own place in the chat app: a contact of its own in Telegram, and a channel in Discord. The main chat goes to the bot the owner names, or to the default bot.
- **Nothing connects in to fxbot.** Each chat app's plugin dials out, with Telegram's long polling or Discord's gateway WebSocket, and nothing on the machine opens to the internet.
- **Three small hooks in core:** a plugin sends the owner's own message, marked with where it came from; it follows a bot's own chat; and it presses the app's Stop. Permissions offers its cards to other plugins.

Status: planned on 2026-12-03 at the owner's word, and **built on 2026-12-04** on `release/0.15.0`, the day the owner answered its open questions. Checked with a stand-in chat app, since the real ones are [Telegram and Discord](telegram-and-discord.md)'s ([What the build changed](#what-the-build-changed)). Researched on 2026-12-03:
- **fxbot:** release/0.15.0 at `2d8a60f`. The plugin API, the chat's stream, permissions, phone, messages, and web pairing.
- **The products that lead with chat apps:**
  - OpenClaw at `6d6b1a8fe`
  - Hermes Agent at `9394b567`
  - eve at `9a8da11`, and Vercel's Chat SDK, which eve can bridge (`chat`, `@chat-adapter/telegram`, and `@chat-adapter/discord` 4.45.0 from npm)
- **The directive's other references:**
  - Pi at `4fcd17e`
  - openbot at `6bd98fd` and OpenDuet at `55f1ef1`
  - OpenDots at `521c8ce`, openmuse at `34007f1`, and OpenMausBot at `eb90596`
  - agent-desktop at `ae0ebde`, agent-browser at `6b86f23`, fx at `90b09cf`, fx0 at `ebc177e`, and durable-harness at `24a8871`
  - herdr at `e8d7d97`, herdr-app at `a020822`, and herdr-core at `81a2cb6`
  - the pages of Grok Bot, Herdr mobile, and hex
- **The two chat apps:** in [Telegram and Discord](telegram-and-discord.md).

## What the owner asked

People the owner sent fxbot to asked, "Any plans for Discord or Telegram?" ([first impressions](first-impressions.md), 2026-11-10). The owner kept the answer as two stubs: this one, for what every chat app shares, and [Telegram and Discord](telegram-and-discord.md), for the first two. Then, on 2026-12-03: "use @docs/research-directive.md and plan out @docs/phases/gateways.md and @docs/phases/telegram-and-discord.md in depth."

The stub's bar, which this plan keeps whole:
- **Only the owner gets in.** "fxbot has no login, so a gateway pairs the owner's account in that app once, with a code fxbot shows, and answers no one else."
- **One conversation.** "A message from the chat app goes to the bot's own chat as the owner's, marked with where it came from, and the reply goes back. The app shows both, and the bot's memory, tools, and computer are the same."
- **"A chat or channel for each bot,** or one where the owner names the bot."
- **"The reply as it's written,** where the app lets a message be edited, and files and images both ways."
- **What waits for the owner,** "such as a permissions card or a page's request, comes as buttons where the app has them, or a reply to answer. **Stop** ends a turn."
- **"No way in from outside."** Each gateway uses the app's own outgoing connection.

The research changes two of the stub's guesses:
- **A page's request doesn't wait on the server.** A page asks only while it's open in the app ([below](#fxbot-today)), so nothing waits in fxbot for a chat app to answer. Pages stay in the app. Permissions' cards are the one thing that waits on the server, and they come as buttons.
- **Core needs three hooks, not one.** The stub's hook sends the owner's message. A plugin also can't follow the bot's own chat or press Stop today.

On 2026-12-04 the owner answered the open questions ([below](#5-open-questions)). One answer changes this plan: **Send what bots do on their own** starts off. Another changes [Telegram and Discord](telegram-and-discord.md): in Telegram, each bot is a contact of its own.

## 0. Core or plugin

**Plugins: `gateways`, new, with `telegram` and `discord` on it, and a small change to `permissions`. Core gets three small hooks.**
- **Chat apps aren't what every bot needs,** so they're plugins. An owner who never adds one loads none of this code.
- **Why a shared plugin.** It follows the phone pattern:
  - What each app needs on its own is small: its connection, how a message looks there, its buttons, and its files.
  - Everything else is the same for every app, and it's most of the work: pairing, which bot a message is for, following replies, cards, Stop, and files.
  - So `gateways` does that once, and each app's plugin names `gateways` under `needs`, with `{ "gateway": 1 }`, and offers a small `Gateway` with `fx.provide`. That's how `phone-signalwire` names `phone` with `{ "line": 3 }`.
  - The owner's own rule, from phone, is that logic every provider needs goes in the shared plugin ([phone v2](phone-v2.md)).
  - Telegram and Discord are two real uses at once, so the shared layer isn't built ahead of its need. A later gateway for Slack, Signal, or email adds only its app.
- **Why core hooks.** Three things a gateway needs are closed to plugins today ([fxbot today](#fxbot-today)):
  - **Sending as the owner:** every plugin message is the plugin's.
  - **Following the bot's own chat:** a plugin can read only its own sessions.
  - **Stopping:** a plugin can stop only the turns it started.

  A plugin could reach all three through fxbot's own HTTP API at `fx.localUrl`, as web pairing's bridge does for paired devices. That would be the shortcut [CONVENTIONS](../../../CONVENTIONS.md#core-or-plugin) calls a missing hook. So each is a small addition to `fx.chats`, which other plugins can use too.
- **Why permissions changes, and core doesn't:**
  - Permissions holds the only call that waits for the owner, and its cards are its own.
  - It offers them to other plugins with `fx.provide`, as the computer offers `read` to web.
  - `gateways` names it as an optional need.
- **Not in this phase:**
  - **Chat rooms as places**, such as a Discord channel for a room. Chat rooms' `post` and `on` could carry them later.
  - **Voice notes**, which wait for [Voice memos](../../phases/voice-memos.md).
  - **Groups with other people.** A gateway answers only its owner.

## 1. Research

### fxbot today

- **A plugin's message is always the plugin's.** `fx.chats.send` delivers with `from` set to the plugin (`packages/sdk/src/index.ts`, `send`, l. 260). So:
  - The chat shows "From <label>" over it (`packages/ui/src/app.tsx`, `Said`).
  - `/fresh` and `/compact` run only for the owner's own messages (`index.ts`, l. 1036–1044).
  - `ownerSaid` leaves it out (`history.ts`).
  - Permissions treats its turn as background work, and its words neither answer a card nor lift what the owner refused (`plugins/permissions/fxbot/server.ts`, l. 190 and 196–206).
- **A plugin follows only its own sessions.**
  - `fx.chats.stream` answers 404 for the bot's own chat (`index.ts`, l. 262).
  - The page follows the own chat at `/api/profiles/:id/stream`. That stream ends with a `moved` line when the chat starts over, and `streamEnd` gives its newest line (`index.ts`, l. 1366–1380).
  - Phone v2 followed the own chat that way through `fx.localUrl`, until [phone v3](phone-v3.md) moved calls into a session of their own.
- **A plugin stops only its own turns.** `fx.chats.cancel` refuses a turn another plugin or the owner started (`index.ts`, l. 269–281). The app's Stop stops any turn (`stop`, l. 1224).
- **The stream** ([`StreamLine`](../../../packages/sdk/src/types.ts)):
  - `turn_start`, with `from` when a plugin sent the message, and `user_message` for a message that joined a running turn
  - `text_delta`, `reasoning_delta`, `tool_start` and `tool_end`, and `turn_end`, with `stopReason` and `error`
  - `pill` and `moved`
  - each with its `cursor`

  The page joins a turn's text runs with a blank line, and folds each run of steps under one line ("Ada is working…", then "Thought and used 3 tools").
- **What waits for the owner:**
  - **Permissions** is the only plugin that holds a call on the server: `tool.before` answers `wait`. Its cards are rows in its own table, `asks`, and its page polls them. Nothing else can read or answer them. A card's states are open, allowed, denied, expired, and closed. Its answers are once, always, deny, and dismiss (`plugins/permissions/fxbot/server.ts`, l. 223–252).
  - **Pages** ask only while a page is open in the app's reader (`plugins/pages/fxbot/page.jsx`).
  - **herdr's** questions come into the chat as text.
  - **Subagents** can't ask.
  - **`computer_ask_owner`** hands the desktop over, which only the app shows.
- **Files** ([`attach`](../../../packages/sdk/src/index.ts), `library.ts`):
  - A message carries up to 8 files:
    - images in PNG, JPEG, GIF, or WebP, up to 3.75 MiB each and 6 MiB in all
    - PDFs up to 8 MiB, whose text fxbot reads
    - UTF-8 text
  - The page shrinks photos before it sends them; the server can't.
  - A reply carries no files of its own. What a bot made in a turn is in the library, and the messages plugin finds it by `origin` and `savedAt` (`plugins/messages/fxbot/server.ts`, l. 233).
- **Nothing new is needed for the rest:**
  - **An outgoing connection:** web pairing holds a WebSocket to its relay with Node's global `WebSocket`, a ping, jittered backoff, and `fx.signal` (`plugins/web-pairing/fxbot/server.ts`, l. 113–225).
  - **A token:** it goes in an `isSecret` setting, sealed, as phone-signalwire's does.
  - **A code and a QR in Settings:** web pairing's tab shows both, from `qrcode-generator`.
  - **A bot's avatar:** a plugin's page can draw it with the app's own `Blob`.
- **Which bots a plugin reaches** is already the owner's choice: **All bots**, or the ones they pick, in Plugins (`plugins.ts`, `applies`).

### The references

**OpenClaw** (`6d6b1a8fe`), the product people compare fxbot with most:
- **One conversation.** By default, "direct messages from every channel converge on the agent's main session", and its web UI shows that session. A reply goes back where its message came from (`docs/channels/channel-routing.md`, l. 10–53, 211–219). Groups get sessions of their own.
- **Pairing.** A stranger who DMs the bot gets an 8-character code, valid for an hour, which the owner approves from the CLI or the Control UI (`src/pairing/`).
  - It also runs the other way, the way fxbot's stub asks for: the Control UI shows a code, and the user sends `link ABCD-EFGH` to the bot (`src/gateway/channel-link-codes.ts`, l. 3–77). The code:
    - lasts 10 minutes, in memory only
    - is one live code per target, at most 5 issued per 15 minutes
    - uses an alphabet without I, L, O, 0, or 1
    - is spent on first use
    - works only in a DM, and never reaches the model
- **Several agents.** One bot account per agent, or one bot routed by topic, channel, or Discord role. Discord webhooks give a name and avatar per agent, for subagent threads only, and fall back to a plain bot message (`extensions/discord/src/outbound-payload.ts`, l. 366–411).
- **Streaming.**
  - It edits one message about once a second (1000 ms on Telegram, 1200 ms on Discord).
  - It tried Telegram's `sendMessageDraft` for answers and replaced it with "durable message edits" after duplicates and flicker (`CHANGELOG/2026.4.29.md`, l. 195).
  - Since 2026.8.1 its default edits one status message while it works, and sends the final answer as a new message.
- **Cards.** Approvals are buttons with compact callback data, and expire in 30 minutes. A typed `/approve` works too.
- **Stop.** `/stop`, and plain stop words in many languages, abort at once, ahead of any queue (`src/auto-reply/reply/abort-trigger-text.ts`).
- **Size.** Its Telegram plugin is about 63,000 lines and its Discord one 66,000, on shared layers of over 120,000. Most of it is groups, many accounts, and fixes for past incidents.

**Hermes Agent** (`9394b567`):
- **A session per chat.** A Telegram DM is its own session. The CLI, TUI, and Desktop share one, and `/handoff telegram` moves it into a chat app (`website/docs/user-guide/sessions.md`, l. 266–292).
- **Strangers.** Its default sends them a pairing code. Once any allowlist is set it goes silent, because "spamming unknown contacts with pairing codes is both noisy and a potential info-leak" (`gateway/authz_mixin.py`, l. 952–994).
- **Discord's owner from the token alone:** `GET /applications/@me` names the app's owner (`plugins/platforms/discord/onboarding.py`, l. 58–74).
- **The adapter contract** is `connect`, `disconnect`, `send`, and `edit_message`, with drafts, approvals, and questions as optional methods that "degrade gracefully to plain text" (`gateway/platforms/ADDING_A_PLATFORM.md`, l. 106–140).
- **Lessons:**
  - Approvals that waited 60 s "failed closed before Telegram taps landed", so they wait 300 s now (`approval/context.py`, l. 326–336).
  - Streaming is off by default, edits every 0.8 s, and backs off on flood control.
  - Tool progress is off on Telegram, which it calls "a mobile inbox".

**eve** (`9a8da11`), and the **Chat SDK** it bridges:
- **Webhooks.** Every eve channel takes them, Telegram included (no `getUpdates`). Discord DMs need a separate relay process that holds the gateway.
- **A session per platform conversation,** apart from its web chat.
- **The shared layer is 107 lines** (`packages/eve/src/channel/surface.ts`). A platform gives only `typing`, `post`, and its requests as buttons (`show`, `settle`) or text (`showOne`).
- **Its Discord gateway client is 255 lines,** with no dependencies, on Node's global `WebSocket` (`packages/eve/src/public/channels/discord/gateway/connection.ts`).
- **No edit-streaming.** Replies post when done, split at 4096 characters on Telegram and 2000 on Discord. On Telegram, "Markdown shows as typed".
- **The Chat SDK's adapters dial out:**
  - Telegram's has `mode: "polling"`, and needs "no public endpoint".
  - Discord's README says interactions come "through either the Gateway or an Interactions Endpoint URL, not both". With the URL unset, buttons arrive over the gateway.
  - Edits go at least 1.1 s apart in Telegram private chats.

**Pi** (`4fcd17e`): its experimental p2 has a 3,192-line Discord plugin on discord.js (`apps/p2/plugins/discord`).
- **The same conversation.** A channel's new messages go into the session's main conversation as one input by a guest author, "Name · Discord", and only the final answer posts back (`apps/p2/docs/discord.md`, l. 39–82).
- **Commands.** `@Pi stop|status|compact` run at once.
- **Typing** is refreshed every 8 s.
- **Catching up.** After downtime it reads each channel's history from a cursor.
- **Pi's archived plan for WhatsApp, iMessage, Telegram, and Signal:** one bridge plugin per network, and a chat → session table (`apps/p3/docs/archive/base-inventory/base-inventory-opus.md`, l. 345–357).

**openbot** (`6bd98fd`) and **OpenDuet** (`55f1ef1`), which carries openbot's server source:
- **Pairing.** The app shows a one-time `link <code>`. It's valid for 10 minutes, sent in a DM, and works once, and a new code voids the old (`docs/configuration.md`, l. 1058–1112).
- **A code posted in a shared channel** is cancelled, and redacted before the text goes anywhere (OpenDuet `openbot/server/src/delivery/opentag-agent.ts`, l. 114–145).
- **Unlinked senders** are told how to link, and nothing runs.
- **A plain reply** answers an open question.
- **Transport:** Slack and Teams by webhooks to a public URL.

**OpenDots** (`521c8ce`), **OpenMausBot** (`eb90596`), and **Grok Bot**:
- **OpenDots:** Slack behind an allowlist, with approvals only in its web app. Provider errors never reach logs or Slack, since they can carry credentials (`src/server/slack-channel.ts`, l. 11–28).
- **OpenMausBot:** Slack in its hosted clouds only. A Slack reply never answers a card: Slack gets a link to the app.
- **Grok Bot:** X Chat, @-mentions on X, and Team Bots in Slack and Teams. A Slack approval card offers **Allow once**, **Deny**, and **View details**, and only the asker can answer it. A new message closes open cards, and "Stop now" ends work (docs.grok.com/grok-bot/approvals-security-and-privacy, /chat-and-collaboration).

**Nothing on chat apps:**
- fx and fx0.
- durable-harness, which does note that libfx takes a mid-turn steer at its next model request.
- agent-desktop and agent-browser, where Slack is only something they automate.
- openmuse, which never built its WhatsApp connector.
- herdr, which has only a one-way Telegram notify example, in a separate repo.
- herdr-app and herdr-core, which only link to a community Discord.
- Herdr mobile, which reaches herdr over SSH.
- hex, a dictation app.

## 2. Key takeaways

1. **One conversation is proven.** OpenClaw puts DMs from every app into the agent's main session, which its web UI shows. Pi p2 puts Discord input into the main conversation with where it came from. Hermes and eve keep a session per chat, which the stub rules out.
2. **The code goes from the app to the chat app,** as with OpenClaw's link code and openbot's `link <code>`:
   - It lasts 10 minutes, one is live at a time, and it's spent on use.
   - It's read before anything else, and never reaches the model.
   - Strangers get silence, as Hermes gives them once an allowlist is set.
3. **Both apps work with only outgoing connections:** Telegram's long polling, and Discord's gateway, with buttons coming over it when no endpoint is set. Run one connection per token.
4. **Stream by editing, about once a second, and start a new message when the reply goes on after its tools.** Then the phone notifies for the answer, not only for "Let me check." OpenClaw's default does the same: it edits a status message while it works, and sends the answer as a new message.
5. **Hide the steps.** Show typing, plus a short line while tools run, as OpenClaw's and Hermes's defaults do.
6. **Cards become buttons:**
   - Use compact ids, and check who pressed.
   - Give them minutes, not seconds: Hermes's 60 s failed.
   - The owner's own message closes a card, as permissions already does in the app and as Grok Bot does.
7. **Stop jumps the queue:** a **Stop** button on the growing reply, `/stop`, and "stop" alone.
8. **Files go both ways within each app's caps.** What can't go is said in words, as with OpenClaw's `[media unavailable]`.
9. **A shared layer is small when it holds the right parts.** eve's is 107 lines, and each platform gives only typing, a post, and buttons. Most of OpenClaw's and Hermes's size goes to groups, many accounts, and past incidents, which an owner-only gateway doesn't have.
10. **Keep tokens out of errors and logs.** Telegram's token sits in its URLs.

## 3. Implementation

### Core: three hooks (0.15.0)

In `packages/sdk/src/plugin-api.ts`, with the host in `index.ts` and the wiring in `plugins.ts`:

```ts
chats: {
  /** ... With `owner`, the message is the owner's own, sent from somewhere else, such as a chat app: it goes only to
   * the bot's own chat, shows as theirs with "via <label>" (the plugin's name without `label`), and hooks, /fresh,
   * /compact, steering, and ownerSaid treat it as theirs. It takes `text`, `files`, `messageId`, and `label`. Since 0.15.0. */
  send(bot: string, message: { text: string; /* … */ owner?: boolean }): Promise<{ messageId: string; sessionId: string; joined?: string }>;
  /** A session's lines as NDJSON, from `cursor` on, then each new one. Without `session`, since 0.15.0, the bot's own
   * chat, which ends with a `moved` line when the chat starts over. */
  stream(bot: string, session?: string, cursor?: number): Promise<ReadableStream<Uint8Array>>;
  /** The cursor of the newest line in the bot's own chat, or in one of the plugin's sessions, so a stream can start
   * there. Since 0.15.0. */
  end(bot: string, session?: string): Promise<number>;
  /** The app's Stop: stops the turn running in the bot's own chat, whoever started it. Since 0.15.0. */
  stop(bot: string): Promise<void>;
};
```

- **`owner`** delivers with no `from`, so every rule for the owner's messages applies. With it, `session`, `shown`, `steer`, `asked`, and `effort` are refused.
  - The `sent` row keeps `plugin` empty, `sender` the plugin, so `cancel` still knows it, and `via` the label.
  - `via` is a new column: migration `0023_sent_via.sql`, `alter table sent add column via text`.
  - `turn_start` and `user_message` lines carry `via`.
  - The model reads `[Wed, Dec 3, 2026, 2:04 PM PST, via Telegram]` where it reads the time alone today (`sentLine` in `history.ts`), so a bot knows the owner is in a chat app, where pages and the computer don't show. `unstamped`, which takes the stamp off for the page, learns the longer one.
- **`stream` and `end`** without a session are the page's own `profiles.stream` and `streamEnd`.
- **`stop`** is `profiles.stop`.
- **The page:** `client.ts` copies `via` onto a turn and a joined message, and `Said` shows "via Telegram" small over the owner's bubble, where a plugin's message shows "From".
- **About 45 lines,** with a migration of one line.
- **All three are additions,** so `plugin-breaks.json` gets no line. They need a `## Unreleased` section in `CHANGELOG.md`, with the migration under Before upgrading, and `minFxbot` 0.15.0 for the plugins that use them.

`owner` is for a plugin that carries the owner's own words from somewhere else, such as a chat app, and the mark says which plugin they came through.

### Permissions 0.2.0: its cards for other plugins

```ts
fx.provide({
  /** The open cards, for one bot or all. */
  asks(bot?: string): Promise<Ask[]>,
  /** The owner's answer, as the card's buttons give it. Null when it took, or why it didn't, such as "This card has closed". */
  answer(id: number, answer: "once" | "always" | "deny"): Promise<string | null>,
  /** Each card as it opens and as it ends. Returns a function that stops listening. */
  on(listener: (ask: Ask) => void): () => void,
});
type Ask = {
  id: number; bot: string; session: string; turn: string; tool: string;
  /** What the card shows: the command, or the call's input. */
  action: string;
  /** The words of Always: "Always allow this", or "Always allow computer_shell". */
  always: string;
  reason: string; background: boolean;
  state: "open" | "allowed" | "denied" | "expired" | "closed";
};
```

- **The answer route and `answer`** share one function, so a press in a chat app does exactly what a press in the app does.
- **`close` and the route** tell the listeners about each card that ends.
- **About 30 lines,** and the README says what it offers.

### `gateways` 0.1.0

A plugin in `plugins/gateways/`:
- `minFxbot` 0.15.0
- `needs: { "permissions": { "optional": true } }`
- a page and one migration
- one setting: `own`, **Send what bots do on their own**, off by default, as the owner decided

**The contract,** in `plugins/gateways/fxbot/gateway.ts`. A chat app's plugin names `gateways` with `{ "gateway": 1 }`, offers a `Gateway` with `fx.provide`, and gets `Gateways` back with `fx.need("gateways")`:

```ts
/** What a chat app's plugin offers gateways. Everything about the conversation is gateways'; this is only the app. */
export type Gateway = {
  /** Its name in fxbot, such as "Telegram". */
  label: string;
  /** Its own settings still to fill in, by name. Empty when it's ready. */
  missing(): string[];
  /** Whether it's connected, as whom ("@fxbot_ada_bot"), or what's wrong, in words for the owner. */
  status(): { connected: boolean; as?: string; problem?: string };
  /** How the owner sends a pairing code here: a link that carries it, if the app has one, and the steps. */
  pairing(code: string): { link?: string; steps: string };
  /** The owner's account here once paired, and null after Unpair. Gateways calls it at start and on each change. The
   * main chat is with them, and an app that must check an account itself, such as Telegram's for a new contact, checks
   * against it. */
  owner(account: string | null): void;
  /** The most Markdown one message takes here, with room for what formatting adds. */
  textMax: number;
  /** The largest file it sends, in bytes. */
  fileMax: number;
  /** The bot's place: made, renamed, or found, and its id. "" is the main chat. A place that waits on the owner, such
   * as a Telegram contact they confirm, answers its id at once, and the app shows its messages in its main chat until
   * it's made. `avatar` is the bot's face: a PNG for Discord's webhooks, and a JPG for Telegram's photos. */
  place(bot: { id: string; name: string; color: string; avatar?: { png: Buffer; jpg: Buffer } }): Promise<string>;
  /** Shows a message, given whole each time: new under a new key, edited under one it has seen. The app keeps to its
   * own pace, and the newest version of a message wins. `id` is the app's id for a message an earlier run showed. It
   * answers the app's id once that version or a newer one shows, and throws an error with `gone: true` when the place
   * is gone, such as a deleted channel. */
  put(key: string, message: { place: string; text: string; buttons?: Button[]; id?: string }): Promise<string>;
  /** Sends a file to the place, with a line to go with it. */
  file(place: string, file: { name: string; type: string; bytes: Buffer }, caption?: string): Promise<void>;
  /** Shows that the bot is working, for a few seconds. */
  typing(place: string): void;
};
/** `id` is gateways', up to 32 letters, digits, and colons, so it fits each app's button data. */
export type Button = { id: string; label: string; tone?: "yes" | "no" };
/** A file the owner sent, fetched only when gateways takes it. */
export type Got = { name: string; type: string; size: number; bytes(): Promise<Buffer> };

/** What gateways offers each chat app's plugin. */
export type Gateways = {
  /** A message in a private chat, from anyone: gateways decides whether it pairs, runs, or is ignored. `at` is when it
   * was sent, in milliseconds. */
  heard(gateway: string, message: { from: string; name: string; place: string; id: string; text: string; files: Got[]; at: number }): Promise<void>;
  /** A button pressed: what to say back, briefly, such as "Allowed". */
  pressed(gateway: string, press: { from: string; button: string }): Promise<string>;
};
```

`gateway` is the chat app plugin's name, from `fx.dependents()`. A plugin that needs another version of the contract is listed, with words that it needs updating, as phone lists an old carrier.

**Pairing:**
- **Pair** in the page makes a code: 8 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, shown as `ABCD-EFGH`.
  - It lasts 10 minutes, kept in memory, and one is live for each chat app.
  - It's spent on use, and at most 5 are made in 15 minutes.
- **The page shows the code** with the chat app's `pairing(code)`: Telegram's link opens the bot with the code in it, and shows as a QR. Discord's steps say to send it in a DM.
- **While a chat app has no owner,** a message whose text is the live code, in any case and with or without its dash, is compared in constant time. If it matches:
  - its sender becomes the owner, kept in `owners`, and the app learns it through `owner`
  - the code is spent
  - it gets "Paired with fxbot." and a list of the bots and their places, which are made then
- **Every other message to an unpaired app is ignored,** and its text never reaches a bot.
- **Once paired, only the owner's account is answered.**
  - Anyone else gets silence. Their messages aren't kept, and the page counts them.
  - Every button press checks the presser too.
- **Unpair** forgets the owner, and tells the app `owner(null)`. The places stay, quiet, until the owner pairs again.

**Places:**
- **Each bot the plugin is on for** (**All bots**, or the ones picked in Plugins) gets a place in each paired app, from `place(bot)`, kept in `places`.
- **Changes are checked every minute** from `fx.bots.list()`, which costs no request:
  - A renamed bot's place is renamed.
  - A new bot gets a place.
  - A bot the plugin is off for keeps its place, which says how to turn it on if the owner writes there.
  - A place that's gone, which `put` says, is made again once, and the message is put there.
  - A message from a place gateways doesn't know is routed as the main chat's are.
- **The main chat is `""`:** the owner's chat with the Telegram bot whose token they pasted, or the DM with Discord's bot.
  - A message there that starts with a bot's name ("Ada, …", "Ada: …", or "@Ada …") goes to that bot.
  - Others go to the default bot.
  - A reply there starts with its bot's name in bold.

**A message in.** `heard` from the owner, at the bot of its place:
- **Commands, when they are the whole message:**
  - `/stop`, or only "stop", is `fx.chats.stop(bot)`, at once.
  - `/bots` answers each bot and its place.
  - `/help` answers what works here, and so does `/start`, which Telegram sends when the owner first opens a chat.
  - Everything else goes to the bot as typed, so `/fresh`, `/compact`, and a skill's `/name` work as in the app.
- **Files, up to 8,** each checked before it's fetched:
  - Images (PNG, JPEG, GIF, or WebP) up to 3.75 MiB each and 6 MiB in all, PDFs up to 8 MiB, and text files up to 1 MiB go as `files`.
  - Anything else goes as a line in the text, so the bot and the owner both see it: "[Not sent: song.mp3, audio, 4.1 MB. fxbot takes images, PDFs, and text.]"
  - A voice message is one of those, until [Voice memos](../../phases/voice-memos.md).
- **Sent with:**

  ```ts
  fx.chats.send(bot, { owner: true, label, text, files, messageId: `${gateway}-${id}` })
  ```

  A message the app hands over again gets the same `messageId`, and core runs nothing new for it. The app's id uses only letters, digits, `.`, `_`, and `-`, as core's `messageId` must.
  - Its `messageId` and place go in `origins`, so the reply goes back there.
  - A bare `/fresh` or `/compact` that went through is answered "Started fresh." or "Compacted."
  - A send that fails is answered in the place: "Couldn't send that to Ada: …".
  - While fxbot is still starting, a send is tried again for up to 30 seconds.
  - A message that arrives more than 5 minutes after it was sent, such as one the chat app kept while fxbot was off, starts with when it was sent, in the owner's time zone: "(Sent at 2:04 PM.)".

**A reply out.** `gateways` follows each bot's own chat, from `fx.chats.end(bot)` on, while any app is paired. It re-opens the stream on a `moved` line or a dropped connection, from the cursor it reached.
- **Which turns a chat app shows:**
  - A turn its own message started, or joined (a `user_message` with its `messageId`), in the place the message came from.
  - With `own` on, a turn no person started: a routine, a subagent's report, herdr, another bot's message, a page's Send, or phone's work after a call. That's a `turn_start` with a `from`, in its bot's place.
  - Not a turn the owner started in the app, which they're looking at already.
- **How a turn looks**, which is the app's chat without the steps:
  - Until its first text, the place shows typing, refreshed every few seconds.
  - The first text opens a message, which notifies.
    - As text comes, the message is put again whole, and the app edits it at its own pace.
    - While the turn runs, the message has a **Stop** button.
  - When tools run after some text, the message gets a last line, "Working… (3 tools)". The text after them starts a new message, so the answer notifies too.
  - Text past `textMax` goes on in a new message.
    - It's split at a blank line, or else at a line.
    - It's never split inside a code block: the block is closed, and opened again in the next message.
  - **At the end,** the Stop button and the working line go.
    - An error ends the last message with "⚠️ " and its words.
    - A stopped turn ends with "Stopped."
  - Reasoning isn't sent.
- **Then the files the bot saved in the turn:** library items not uploaded, saved since its `turn_start`, as messages finds them.
  - Images go as images, and text, PDFs, and other files as documents.
  - A page is a line, since it shows only in fxbot: "Ada made a page, “Trip plan”. Open it in fxbot."
  - A file past the app's cap is a line too: "report.pdf is too big for Telegram. It's in Ada's library."
- **Markdown goes to the app as the bot wrote it,** and each app's plugin turns it into what its app shows ([Telegram and Discord](telegram-and-discord.md)).

**Cards.** With permissions added, `on` brings each card.
- **An open card goes to each app that shows its turn,** by `turn`, in its bot's place:
  - "**Ada wants to use computer_shell**", then the `action` in a code block and the `reason`
  - buttons **Allow once** (yes), `always`, and **Deny** (no)
- **A press** checks the owner, calls `answer`, and the app says what happened.
- **When a card ends anywhere,** its message loses its buttons and ends with how. That's answered in the app or in another chat app, expired, closed because the owner wrote instead, or closed because the turn ended. It reads "Allowed", "Always allowed", "Denied", "Expired: not done", or "Closed".
- **The owner's own message in that place closes the card,** as it does in the app, and the bot reads what they wrote.
- **The messages of open cards are kept in `cards`,** so they can be closed after a restart.
- **Without permissions,** nothing waits for the owner, and gateways shows no cards.

**After a restart:**
- `owners`, `places`, `origins`, and `cards` are tables. Codes are in memory, and lapse.
- Each follower starts at its chat's newest line, so nothing is sent twice. What a turn writes after the restart goes in a new message.
- Telegram hands out an update again until it's confirmed. A message sent again runs nothing new, by its `messageId`.
- Discord's plugin catches up on what it missed ([Telegram and Discord](telegram-and-discord.md)).

**The page,** a **Gateways** tab in Settings:
- **For each chat app added:**
  - its status: "Connected as @fxbot_ada_bot", what's missing, or what's wrong
  - its owner: **Pair**, which shows the code, the app's link and its QR, and the steps until the app is paired; then the account's name and **Unpair**. The QR comes from `qrcode-generator`, bundled into `page.js` as web pairing's is.
  - how many messages from others were ignored
- **Send what bots do on their own,** the `own` setting.
- **Each bot's place in each app.** Which bots get one is the plugin's own bot choice, in Plugins.
- **With no chat app added:** "Add Telegram or Discord from Plugins," with a link to the list.
- **Avatars:**
  - While the app is open, the page draws each bot with the app's `Blob` onto a canvas, as a 512-pixel PNG, and as a JPG on white, since Telegram takes only a JPG for a bot's photo.
  - It sends both to `/avatars` once for each look.
  - `place` gets them, for the apps that show a face: Discord's webhooks and Telegram's contacts.
  - That's about 45 lines, and no new dependency.

**Tables,** in `0001_gateways.sql`:
- `owners (gateway, account, name, at)`
- `places (gateway, bot, place, name)`
- `origins (message_id, gateway, place, at)`, kept 30 days
- `cards (ask, gateway, place, shown)`

### What the owner sees

1. They add **Gateways**, then **Telegram**, from Plugins, and paste the token @BotFather gave them in Telegram's settings ([Telegram and Discord](telegram-and-discord.md)).
2. **Settings › Gateways › Pair** shows a QR. They scan it with their phone, Telegram opens the bot, and they press **Start**. Telegram says "Paired with fxbot," and asks to make each bot's contact. They make Ada's and Cy's, and each is in their chat list with its own name and face.
3. In Ada's chat in Telegram they write, "what's on my calendar tomorrow?" In fxbot, Ada's chat shows the question as theirs, "via Telegram", and Ada's answer.
4. In Telegram, typing shows while Ada works. "Let me check." appears, then "Working… (2 tools)", and the answer arrives as a new message, with a **Stop** button until it's done.
5. Ada wants to run a command. The card shows in Telegram with **Allow once**, **Always allow**, and **Deny**. They press **Allow once**, and the card says "Allowed", in the app too.
6. That evening, Cy's routine runs. They turned on **Send what bots do on their own**, which starts off, so its report comes to Cy's chat in Telegram.

### Docs

- **[Plugin API](../../../packages/website/src/content/docs/sdk/reference/plugin-api.md):** `owner` on `send`, `stream` and `end` for the own chat, and `stop`.
- **`plugins/gateways/README.md`:** what it does, its tab, and the contract, for anyone writing a gateway for another app.
- **`plugins/permissions/README.md`:** what it offers other plugins.
- **`CHANGELOG.md` under `## Unreleased`:** the hooks, gateways, and the migration.
- **The README's Phases:** this phase.
- **`AGENTS.md`'s plugin list,** and `plugins-registry.json`'s entry for gateways, with a note that it's for chat apps' plugins.
- **The how-tos** come with each app, in [Telegram and Discord](telegram-and-discord.md).

### Size

| Part | Lines |
| --- | --- |
| Core: `owner`, the own chat's stream, `end`, `stop`, and the page's "via" | ~45, and a one-line migration |
| Permissions: `fx.provide`, and the shared answer | ~30 |
| Gateways' server: the contract, pairing, places, messages in, replies out, cards, files | ~450 |
| Gateways' page: the tab, the QR, the avatars | ~200 |
| Gateways' migration | ~20 |
| **In all** | **~750** |

If gateways' server passes 600 lines, cut before going on. The first things to go are `/bots` and `/help`, the avatars, and the main chat's routing by name, which would send everything there to the default bot.

## 4. Checklist

**The bound:** core's three hooks, permissions 0.2.0, and gateways 0.1.0, checked with a stand-in chat app. The real apps, and every check against them, are [Telegram and Discord](telegram-and-discord.md)'s. Build this phase first. It's done when every box below is ticked, or says why not. Commit on the open release branch, in this order: core; permissions; gateways; docs.

**G1. Core**
- [x] `fx.chats.send` takes `owner`, as [above](#core-three-hooks-0150), with migration `0023_sent_via.sql`. `stream` and `end` take no session for the own chat, and `stop` is the app's Stop.
- [x] The page shows "via <label>" over the owner's bubble. The model reads `[<time>, via <label>]`.
- [x] Checked on a disposable fxbot, with the mock model and a scratch plugin that isn't committed. A message sent with `owner`:
  - shows as the owner's, via its label
  - starts the chat over with `/fresh`
  - is in `ownerSaid`
  - closes an open permissions card ("wrote to you instead")
  - joins a running turn as the owner's messages do
- [x] Checked the same way, with no session:
  - `stream` follows the own chat through a `/fresh`, ending with `moved`
  - `end` matches `streamEnd`
  - `stop` stops a turn the owner started in the app
- [x] The Plugin API reference, and `## Unreleased` in `CHANGELOG.md`, with the migration under Before upgrading.

**G2. Permissions 0.2.0**
- [x] `fx.provide` with `asks`, `answer`, and `on`, as [above](#permissions-020-its-cards-for-other-plugins). The answer route uses the same function.
- [x] Checked with a scratch plugin:
  - a card from `ask` mode is listed
  - `answer("once")` lets the call run
  - `on` hears it open, and end as allowed, denied, expired, or closed
  - the app's own buttons still work
- [x] Version 0.2.0, and the README.

**G3. Gateways 0.1.0**
- [x] `plugins/gateways/`: `plugin.json`, `fxbot/gateway.ts` (the contract), `fxbot/server.ts`, `fxbot/page.jsx` built to `page.js` by the command in its README with `qrcode-generator` bundled, the migration, and the README. Written in a copy and landed in one write, with no call or subagent running on dev. Dev doesn't load gateways, so it was written in place, and each later change landed in one write while no check loaded it.
- [x] A stand-in chat app in the scratchpad, not committed. It names gateways with `{ "gateway": 1 }`, records every `put`, `file`, and `typing`, and hands in messages and presses from a script. With it, on a disposable fxbot with the mock model, checked:
  - **Pairing:**
    - The code pairs from its sender, once, and is spent.
    - A wrong code, an expired one, and a message before pairing are ignored and reach no bot.
    - After pairing, a stranger's message and press get nothing, and are counted.
    - The stand-in hears `owner` when the code pairs, again at start, and `null` on Unpair.
    - Unpair works.
  - **Places:**
    - Each bot gets a place, and a rename renames it.
    - The plugin's bot choice in Plugins decides which bots get one.
    - In the main chat, a bot's name routes the message, and anything else goes to the default bot.
  - **Messages in:**
    - The owner's message shows in fxbot as theirs, via the label.
    - `/stop` and "stop" stop a running turn, including one started in the app.
    - `/fresh` and `/compact` work, and a message handed in twice runs once.
    - `/start` alone answers as `/help` does.
  - **Files in:**
    - An image, a PDF, and a text file go as files.
    - A ZIP and a voice note go as lines.
    - The caps hold.
  - **Replies out:**
    - The puts for one turn show typing first, then text growing in one message with a Stop button.
    - After a tool, the text goes on in a new message.
    - Long text splits outside a code block.
    - The end drops the button, and an error or a stop says so.
  - **Which turns:**
    - A turn started in the app isn't shown.
    - A routine's isn't shown while `own` is off, which is how it starts, and is shown once it's on.
  - **Files out:** a file a bot saves in a turn is sent, a page is a line, and a file past the cap is a line.
  - **Cards:**
    - In `ask` mode, a card comes with three buttons, and a press answers it.
    - A card answered in the app loses its buttons and says so.
    - The owner's message closes it.
  - **A restart:** after a restart of the server, a reply to a message sent before it still goes to its place.
- [x] These checks are wiring only, with a stand-in. The real ones are [Telegram and Discord](telegram-and-discord.md)'s.

**G4. Docs and checks**
- [x] The docs in [Docs](#docs).
- [x] `npm run typecheck` (which runs `check-plugins.mjs`), `npm run build`, `npm run build-site`, and `git diff --check` pass. The new files have been looked over.
- [x] Built size against [Size](#size), in "What the build changed".

## 5. Open questions

**Decided by the owner on 2026-12-04:**
- **What else goes to a chat app?** What bots do on their own goes too, behind the `own` setting, which starts off.
- **Should what the owner types in the app show in the chat app too?** No. That conversation, and its cards, stay in the app.
- **Steps in a chat app:** hidden, with the "Working… (3 tools)" line.
- **Chat rooms as places:** in a later phase.
- **A page's request:** not in this phase. Only permissions' cards go to chat apps.

## What the build changed

Built on 2026-12-04 on `release/0.15.0`, the day its open questions were answered, in four commits: core (`5ebb521`), permissions (`fd0fd6a`), gateways, and these docs. Core and permissions are as planned. Gateways is as planned, with these differences:
- **What the plan didn't list:**
  - **Three columns:**
    - `owners.ignored`, the count of messages and presses from others since pairing, which the tab shows.
    - `places.look`, the look whose face a place was given, so a restart doesn't send every face again.
    - `cards.text`, what a card's message says, so a card closed after a restart keeps its words above how it ended.
  - **A table, `follows`:** how far each bot's chat has been followed.
- **A follower waits for fxbot to start, then goes on from where it got to.**
  - `fx.chats.end` and `stream` refuse until fxbot has started, and plugins start first.
  - A follower that started at 0 sent every old reply again after a restart.
  - One that started at the chat's end missed a reply that ended while fxbot restarted, since a server told to stop lets its turns finish, for up to 30 seconds.
  - So `follows` keeps each bot's place in its chat, after each turn's end, and a follower goes on from there in the same chat.
  - What it catches up on shows only where a chat app's message started it, so a plugin turned off for a day doesn't send a day of routine reports when it's turned on again.
  - The [Plugin API](../../../packages/website/src/content/docs/sdk/reference/plugin-api.md#turns) reference now says the Turns calls refuse until fxbot has started.
- **A reply is followed before its message is sent.**
  - A message waits until its bot's follower knows where to start.
  - It wakes a follower that's waiting, even one between two reads, so the reply goes on at once.
- **A turn's files count from when its message came in,** by the database's clock. A follower a few seconds behind missed a file the bot saved before the follower reached the turn.
- **The apps hear their owner within a second of starting,** from a check each second. Core's `dependents` event comes when a plugin that needs gateways is added, updated, or removed, but not as plugins start. So a chat app that started after gateways heard nothing until the next check.
- **How a turn ends:**
  - libfx ends a turn on a provider's HTTP error as refused, with the error as its words, so the message adds "⚠️ The model's provider refused this." under them.
  - A turn that fails for good ends with ⚠️ and the error's words. An example is a model answering 500 until fxbot stops it after 5 minutes.
- **The main chat routes only to bots gateways is on for.**
  - "Cyrus, …" for a bot it's off for goes to the default bot as written.
  - A message in that bot's own chat says where to turn gateways on for it: **Settings** › **Gateways**, the tab's **Bots**.
- **Two commands answer with something useful:**
  - `stop` with nothing running says "Ada isn't working on anything."
  - `/bots` lists each bot and where it is.
- **"Always allowed"** shows when Always was pressed in the chat app. Permissions' `on` says `allowed` for both of its yes answers, so a card answered Always in fxbot reads "Allowed" in the chat app.
- **The bots' faces:**
  - Kept in memory, by bot and look.
  - Drawn by the page from both the sidebar and the tab, so a phone, whose sidebar is closed, sends them too.
  - Framed by where their pixels are, since masks hide parts of what an SVG's own box counts, and a pumpkin in a beanie came out low and to the left.
  - They go to the places on the next minute's check, or at once when they arrive.
- **`own` is a setting with Off and On,** in the tab's Settings, as phone's on-off settings are, rather than a second switch of its own.
- **No chat app is named as if its plugin were here:** the tab without one says "Add a chat app's plugin from Plugins", and fxbot's list describes gateways without naming Telegram or Discord. Its entry there has no docs link, since the how-tos come with each app.
- **Sizes:**

  | Part | Built | Planned |
  | --- | --- | --- |
  | Core | 111 lines added and 58 removed in the SDK and page, 53 more, and a one-line migration | ~45 |
  | Permissions | 55 lines added and 15 removed in `server.ts` | ~30 |
  | Gateways' server | `server.ts` 590 lines and `gateway.ts` 49. That's under the 600 that would have cut `/bots`, `/help`, the faces, and routing by name | ~450 |
  | Gateways' page | `page.jsx` 202 lines, and `page.js` 13 KB gzipped, most of it qrcode-generator | ~200 |
  | Gateways' migration | 48 lines, with comments, for 5 tables | ~20 |
  | **In all** | **about 990** | **~750** |

**What ran:** throwaway fxbots with the mock model and the main tree's code. Two scratch plugins that aren't committed ran too:
- a probe, which calls the new hooks and gives a tool that saves files
- a stand-in chat app, which records every `put`, `file`, `typing`, and `owner`, and hands in messages and presses from a script

The checks:
- **Core,** 29 checks, and 3 in the page:
  - A message sent with `owner`:
    - It showed as the owner's with "via Probe app", and the model read `[Fri, Dec 4, 2026, 12:06 AM CST, via Probe app]`.
    - It started the chat over with `/fresh`, and was in `ownerSaid`.
    - It closed an open card ("wrote to you instead"), and joined a running turn.
  - With no session:
    - `stream` followed the own chat through a `/fresh` to its `moved` line.
    - `end` matched `streamEnd`.
    - `stop` stopped a turn started in the app.
  - In Chromium, the page showed "via Telegram" over the bubble.
- **Permissions,** 21 checks:
  - A card from `ask` mode was listed, in the app's words.
  - `answer("once")` and `answer("deny")` did what the buttons do.
  - `on` heard cards open, and end as allowed, denied, expired (a background card, after a minute), and closed.
  - The app's own buttons still worked, and told `on`.
- **Gateways,** 107 checks, one or more for each box of the checklist:
  - **Pairing:**
    - The code is 8 characters, shown as ABCD-EFGH, and a new one replaces the old.
    - It pairs from its sender, in any case, without its dash, and after `/start`, once, and is then spent.
    - Ignored, reaching no bot:
      - the old code
      - a wrong one
      - one past its 10 minutes
      - a message before pairing
    - After pairing, a stranger's messages and press get nothing, and are counted.
    - The stand-in heard `owner`:
      - `null` within a few seconds of starting
      - its account when the code paired, and again after a restart
      - `null` on Unpair
    - After Unpair, nothing is answered. At most 5 codes are made in 15 minutes.
  - **Places:**
    - Each bot gets one, and a rename renames it.
    - A bot gateways is off for gets none, and once it's turned on, it gets one.
    - The place of a bot it's turned off for says where to turn it on.
    - A place that's gone is made again, once.
    - In the main chat, "Cy, …", "@Cy …", and "ada: …" route by name, and anything else goes to the default bot. A bot it's off for isn't routed to.
  - **Messages in:**
    - A message shows in fxbot as the owner's, via Stand-in, and the model reads `[<time>, via Stand-in]`.
    - One 10 minutes late starts with when it was sent.
    - `/stop` and "stop" stop a turn, including one started in the app, which the chat app never showed. With nothing running, it says so.
    - `/fresh` starts the chat over, and the same message handed in again does nothing. `/compact` sums up and goes on.
    - A message handed in twice runs once.
    - `/start` alone answers as `/help` does, and `/bots` lists the bots.
  - **Files in:**
    - An image, a PDF, and a text file go as files.
    - A ZIP and a voice note go as lines.
    - Only the files taken are fetched.
    - The caps hold: size, 6 MB of images, and 8 files.
  - **Replies out:**
    - Typing shows first. Then the text grows in one message with Stop, and the end drops the button.
    - After a tool, the text goes on in a new message. The first one said "Working… (1 tool)" while the tool ran.
    - Long text goes on in new messages within `textMax`:
      - split outside code: a code block that's split is closed and opened again
      - nothing lost, and no line split
    - The Stop button stops a turn, and its message says so.
    - A provider's refusal ends with ⚠️ under its words.
    - A model answering 500 until fxbot stopped it, after 5 minutes, ended with ⚠️ and the error. Typing showed the whole time.
  - **Which turns:**
    - A turn started in the app isn't shown.
    - A routine's report isn't shown while `own` is off, which is how it starts. It's shown in its bot's place once `own` is on.
  - **Files out:** a file saved in the turn is sent, and only that one. A page is a line, and so is a file past the cap.
  - **Cards:**
    - In `ask` mode, a card comes to the place with three buttons. A stranger's press does nothing. The owner's press answers it, and the call runs.
    - Its message loses its buttons and says how it ended, whether it was answered in the chat app or in fxbot.
    - The owner's message closes it, and the bot reads what they wrote.
  - **A restart:**
    - A reply underway when fxbot was stopped went to its place before fxbot stopped, since fxbot lets its turns finish.
      - Once fxbot was back, nothing was sent again, and no place was made again.
    - A turn cut off by a kill went on once fxbot was back.
      - Its reply went to its place, and nothing else was sent again.
  - **The page,** in Chromium, light and dark:
    - The tab shows the app, connected, and `own` in its settings, off.
    - **Pair** shows the code, the steps, the app's link, and its QR code. Once paired, the tab says with whom, and lists each bot's chat there.
    - The page sends each bot's face once for its look, as a 512-pixel PNG and a JPG, and a reload sends none again.
    - **Unpair** forgets the owner.
    - The page logs no errors.
- **What only a person can check:** a real chat app, which is [Telegram and Discord](telegram-and-discord.md)'s.

**Later, 2026-12-06:** the contract's optional `on` and `main`, so a chat app's own switch keeps a bot out of it, and Discord's bot wears the face of the bot its main chat answers as. See [Telegram and Discord](telegram-and-discord.md#what-the-build-changed).

**Later, 2026-12-07:** a status's words, like the pairing steps', take **bold** and [links](https://…), so Discord's install link is a link. See [Telegram and Discord](telegram-and-discord.md#what-the-build-changed).

**Later, 2026-12-07:** others, where an app has them: a switch for each app, and a conversation for each place and bot, apart from the bot's chat, at the owner's word. See [Telegram and Discord](telegram-and-discord.md#what-the-build-changed).

### Fixes before the release (2026-12-09)

From the release review. Each was checked against the stand-in Discord on throwaway fxbots with the mock model, which shows the wiring, not a real model.

- **A conversation that stops being followed ends its reply.** `/fresh` in a channel, picking another bot for the channel, or switching Gateways off for a bot stopped following the conversation, but its reply kept typing until it ended, kept its Stop, and the turn ran on. Now `/fresh` and a new pick end the message with "Stopped.", stop typing, and cancel the turn. Gateways off ends the message with "The rest is in fxbot.", with no Stop, and the turn goes on to its end in fxbot.
  - Checked for each, with a slow reply: typing had shown, and stopped. The message had no Stop and ended as above. With `/fresh` and a pick, the turn ended before its reply would have.
- **`holds` in the contract.** A chat app's plugin can say it no longer has a bot's place, and gateways asks it for the place again. Discord uses it for a bot imported from an fxbot with another Discord app, whose place was a channel there: see [Telegram and Discord](telegram-and-discord.md#fixes-before-the-release-2026-12-09). It's optional. Left out, a place is kept until `put` says it's gone, as before.

### Fixes after the release (2026-12-10)

The owner's, from Billy in Discord after 0.15.0 (gateways 0.1.1, pages 0.5.1). Each was checked against the stand-in Discord on a throwaway fxbot with the mock model, which shows the wiring, not a real model, on a clone without the fix first, where each failed.

- **A message in a channel while the bot answers there joins its reply.** A room's messages went to its session without `steer`, so each waited for a turn of its own: talking while the bot worked left a run of turns, each answering after the one before ended. The owner's messages in a bot's own chat already joined, as they do in fxbot. Now a room's do too: the reply being written stops, and the turn goes on with the new message, after a tool that's running. One with an image is the next turn, as libfx can't add an image to a running turn. A subagent's report (`wake`) still waits for the turn, as the contract says.
  - Phone sends without `steer` since a plugin session's steers failed now and then with `ConflictingIdentity` (2026-11-25). That was OpenCode's reply ids, fixed in `1373a4a` (2026-12-01), so it doesn't hold here. The checks ran on the mock model, so a real model's steers in a channel are still to see.
  - Checked: the owner's second message in a channel, sent while the first's reply was being written, was answered 2.4 seconds later, in the same turn (one reply for both in the session), and the first reply stopped before its end. Someone else's joined the owner's turn the same way. In the bot's own channel, as before. Without the fix, the second waited 13 seconds for the first reply to end, and got a turn of its own.
- **A card answered with Always allow ends "Always allowed".** It said "Allowed", since gateways marked it after permissions' `answer` came back, and the card hears it ended before that. It's marked before now. Found with Always allow on a long action, fixed in permissions 0.2.1 ([permissions](permissions.md#what-the-build-changed)).
- **A page comes to a chat app as a file.** It came as a line, "Ada made a page, “Trip plan”. Open it in fxbot.", which no one else in a channel can do. Now pages offers `file(bot, id)` to a plugin that names it under `needs`: the page's newest version as a document that opens alone, with a charset, the frame's rules as a meta tag, the shim, and its images embedded, as the frame embeds them. Gateways sends that, as the bot, with "A page, “Trip plan”. Open the file in a browser to read it.", or "Ada made a page, …" where the bot's name heads its messages. Without pages, or past the app's limit, it's the line, as before.
  - Checked: in a channel, the page came from Ada's webhook as `Plan at a glance.html`, `text/html`, with the line, its image as a data URL and no `library:` left, and in the direct messages with Ada's name. Opened alone in headless Chromium, the title's quotes and dash read right (UTF-8), the image drew, the page's script ran, `fxpage.get` answered "This page is open on its own, so it can't reach fxbot.", and a `fetch` to the internet was refused by the page's rules. Without the fix, both came as the line. Telegram sends it through the same `file`, which wasn't checked with a page.

### Fixes after 0.18.0 (2026-12-30)

The owner's, from Jilly on the owner's own server after 0.18.0 (gateways 0.2.0, discord 0.1.1, fxbot 0.19.0): `/compact` in her #hackers conversation did nothing, and the conversation was never compacted while idle. Checked against a stand-in chat app on a throwaway fxbot with the mock model, which shows the wiring, not a real model.

- **What was wrong.** A room's conversation could only start over, with `/fresh`, which keeps nothing. Core's `/compact` and idle compaction cover a bot's own chat, so in a channel `/compact` reached the bot as text, and Discord listed it only in the direct messages. Typed in that conversation from **Past sessions**, it reached the bot as text too. Each message to the room went to one session that only grew, and only libfx's own compaction, near the model's window, ever shortened it: on Jilly's model, a window of 1,000,000 tokens with 384,000 for output, that's past 550,000. The bot said, from its own earlier words, that it was out of room long before that.
- **Core: `fx.chats.summary(bot, session, { keep?, idle?, minTokens? })`** (0.19.0). The handoff text for one of the plugin's sessions, as `/compact` or idle compaction writes it for a bot's own chat: the heading with what it covers, the summary, the last messages word for word, and the line that it's for reference. `keep` is the owner's words after `/compact`. With `idle`, the owner's compaction model writes it, as for an own chat. With `minTokens`, it's null for a shorter session. Core's idle compaction and it share `sizeOf` and `summaryOf`, taken out of `compactIdle`, which logs as before.
- **Gateways 0.2.0: compacting a room.** `compactRoom` sums up the room's session, starts a new one, shared as the room is, and keeps the summary in `rooms.handoff` (migration `0006_rooms_handoff`), which the next message to the room, or a plugin's `wake`, gets after the place's intro, and then clears. A message to the room meanwhile waits for it, and `/fresh` meanwhile wins: the room isn't moved. The owner's `/compact` in the place answers "Compacting…", then "Compacted: … goes on from a summary." or why not, and is refused while the bot works there. Typed from **Past sessions**, the `message` hook takes it (`{ handled: true }`), compacts after the hook's seconds, and says how it went in the place and with a pill in that conversation. Idle compaction, by `fx.compaction()`, each minute: a room with no handoff waiting, no message for the owner's minutes, and at least the owner's size, one at a time, the longest idle first, once for each idle spell, and quietly. On fxbot before 0.19.0 there's no `fx.chats.summary`, so `/compact` there says it needs 0.19.0 and idle compaction skips rooms.
- **A session libfx has no checkpoint for is summarized from its messages.** On the owner's install, the first sweep compacted five rooms and failed Billy's #bot-help, 508 messages, with "libfx checkpoint is unavailable": a checkpoint carries the session's images and holds at most 4 MiB (`maxCheckpointBytes` in libfx's engine.js, and its README). `summaryOf` now summarizes the stored messages on the bot's own model then, as it does for a compaction model on another provider, so a bot's own chat with many images compacts while idle too. `startOver`, for `/fresh` and `/compact` in a bot's own chat, already did. Checked: a chat with two 2.9 MB images logged the same libfx error, then "Jilly's chat had no checkpoint to summarize (libfx checkpoint is unavailable), so its messages are summarized." and was compacted, from one request with the transcript.
- **Discord 0.1.1** lists `/compact` in a server's channels too.
  - Checked: `/compact the pears above all` in a channel moved the room to a new session with a handoff covering both earlier turns (the summary request read the session's checkpoint: 6 messages) and keeping the owner's words. The next message's request was the new session's first, with the intro and the summary ahead of the owner's words, and the one after carried neither. Typed from the conversation's page, it answered `handled`, sent nothing to the model but the summary, moved the room, said so in the place, and left a **Compacted** pill on the old session. While a slow reply ran, `/compact` was refused with "Jilly is working here." A message sent 1.5 s into a 6 s summary waited 4.7 s and went to the new session with the summary. A plugin's `wake` into a compacted room carried the intro and summary, then cleared it. With idle compaction at 5 minutes, room and own chat aged 10 minutes: at 1,000,000 tokens neither was compacted (no model request in 75 s); at 1,000, both were, the room with "[plugin gateways] Compacted Jilly's conversation in #general in Test while idle." and the own chat with core's line as before, naming its model. A second `/compact` at once answered "Couldn't compact …: There's nothing to compact yet." and kept the summary waiting.

# gateways

A plugin for [fxbot](https://fxbot.sh): talk with your bots from the chat apps you already use, such as Telegram and Discord. Each bot gets its own chat there. Its replies, the files it makes, its requests, and a **Stop** button come back to you, and only your account is answered.

Gateways is the part every chat app shares. Add it with a chat app's own plugin, which connects to that app: gateways alone shows nothing. Add both from **Plugins**. They run inside fxbot: read their code there before you add them. It needs fxbot 0.15.0 or newer.

## The Gateways tab

In **Settings** › **Gateways**, for each chat app added:
- Whether it's connected, and as whom, or what it still needs.
- **Pair:** a code, good once for 10 minutes, with the app's link and its QR code. Send it to the app's bot from your own account, and that account becomes the only one answered. **Unpair** forgets it.
- How many messages from anyone else were ignored. They never reach a bot, and aren't kept.
- Each bot's chat there. Which bots get one is the tab's **Bots** choice, all of them or those you pick, and each chat app's own switch, under **Plugins** in a bot's settings.

And **Send what bots do on their own**, which starts off: with it on, a turn no person started, such as a routine's report, a subagent's, or another bot's message, shows in its bot's chat there too.

While the app is open, the page draws each bot's face once for each look, and sends it to the chat apps that show one.

## In a chat app

- **Each bot's own chat** answers as that bot. In the main chat, a message that starts with a bot's name ("Ada, …", "Ada: …", or "@Ada …") goes to that bot, and anything else to your default bot, or, when the app is off for it, the first bot in your sidebar the app is on for.
- **Your message shows in fxbot as yours,** "via Telegram", and the bot reads it with that. A message the app kept while fxbot was off starts with when you sent it.
- **A reply to a message** brings that message to the bot after yours, as `(In reply to Eve: "…")`, cut at 2,000 characters.
- **Commands,** when they're the whole message: `/stop`, or only "stop", stops the bot. `/bots` lists your bots, and `/help` or `/start` says what works. Anything else goes to the bot as typed, so `/fresh`, `/compact`, and a skill's `/name` work as in the app.
- **Files:** up to 8 images (PNG, JPEG, GIF, or WebP, up to 3.75 MB each and 6 MB in all), PDFs up to 8 MB, and text files up to 1 MB go with the message. Anything else becomes a line the bot reads, such as "[Not sent: song.mp3, audio, 4.1 MB. fxbot takes images, PDFs, and text.]".
- **A reply:** the bot shows as typing the whole time it works on it, while it thinks, runs tools, and writes, but not while a card waits for you. Its words come in one message that grows, with **Stop** until the turn ends. As tools run, the message lists each call, in Discord's small text (`-# `, italics in Telegram), as `🔧 <tool> · <hint> ⏳`, then ✓ or ✗, the last 8 that fit: the hint is the first of `query`, `q`, `url`, `path`, and `command` in its input, cut at 60 characters, and none for a tool whose name ends in save, write, edit, or another word that writes. Done, the list folds to one line, `🔧 Used web_search, web_read ×2`, and the words after the tools come in a new message. Long text goes on in another message, split outside code blocks. The steps aren't sent.
- **Files a bot saves** in the turn follow its reply. A page, with pages 0.5.1 or newer added, is an HTML file to open in a browser, with its images: "A page, “Trip plan”. Open the file in a browser to read it." It loads nothing else, and what it keeps or sends works only in fxbot. A file too big for the app is a line, and so is a page without pages.
- **Requests,** with Permissions added: a bot's request to use a tool comes with **Allow once**, **Always allow**, and **Deny**. However it's answered, in the app or in the chat app, its message loses its buttons and says how it ended. A card for what a tool brought back, which a plugin such as Guard holds with Permissions 0.2.2, is "**Ada found instructions in what computer_shell brought back**", with the words, and **Let it read** and **Withhold**. It ends "Read" or "Withheld".

A turn you start in fxbot stays in fxbot.

**Switched off,** gateways stops the chat apps' plugins with it, and they start again when it's on: fxbot 0.15.0 stops a plugin while one it needs isn't running. Gateways ends the turns in the places others are in, and a message waiting for one, since nothing would show their replies.

**Others,** where an app has other people, such as a Discord server's channels:
- **The owner is answered there,** and everyone else once the owner turns on **Answer others** for the app in the tab. A message is answered when it calls on a bot, with an @mention, a reply, the bot's name first, or the app's own way of calling a bot, such as Discord's roles (`called`). In a place the owner gives a bot, every message is: the owner picks it in the bot's settings, under **Discord channels** for Discord, or types `/listen` there for the bot that answers there, or for one whose name comes first. Everyone's messages there go to that bot, unless one starts with another bot's name. While the app is off for that bot, the place waits for a call.
- **Each place is a conversation of its own for each bot,** a session of gateways' apart from the bot's own chat, followed while it's in use. Each message that calls on a bot comes to it with who wrote it, the owner marked, after what was said there since the last one it got: read from the app when it offers `recent`, so a restart loses none, the newest 20, with their images within the usual caps, and none of a bot's, or else those gateways kept since it started. With Others off, only the owner's. The `earlier` setting, 0 to 100, says how many. A message that comes while the bot answers there joins that turn (`steer`), as the owner's do in fxbot: a reply being written stops, and the turn goes on with it, after a tool that's running. One with an image is the next turn. The bot has its usual tools there, but for routines and its soul, which change only in its own chat, and a card waits for the owner's press. A subagent it starts there reports back there.
- **`gateways_move` moves a conversation to another place of the same server,** offered only in a conversation in a place others are in. It takes the channel, the people to bring, by their handles, and a summary. It posts there as the bot, `@eve picking this up from #general:` and the summary, and the bot's conversation there starts with the summary, which its next turn there reads. Not to a place another bot answers every message in, nor one some people there can't see that the bot wasn't picked for. A private bot's goes only to another of its own places. It needs the app to offer `sharedPlaces`.
- **A place some people there can't see,** as the app says with `private`, has no bot until the owner picks one: a bot answers there only where it was picked, so a new private place stays closed. The owner's first call there is told so, once, and anyone else's is kept as context. A place the app says nothing of counts as one.
- **The wall,** for a bot that's private (fxbot 0.15.0, [Keep a private channel private](https://fxbot.sh/docs/how-to/talk-with-your-bots-on-discord/#keep-a-private-channel-private)): a place picked for it is its alone. A message there that starts with another bot's name is its, the owner's `/listen` for another bot there is refused, and no other bot moves a conversation in. It answers every message there, or, after the owner's `/mentions` there or the switch in its **Discord channels**, only those that call on it, keeping the rest as context, until `/listen`. Its name in any other place calls on nothing, and a mention there goes to the main chat's bot, or, when that one is private, the first bot that isn't. Picking a place for it ends the other bots' conversations there.
- **Guard,** when it's added (gateways 0.1.2): before a bot reads a message someone else sent, Guard's `screen` is asked about it, about the earlier lines from others that come with it, about the message it replies to, and about its text files up to 12,000 characters. A message it holds doesn't reach the bot, which says "I can't help with that." in the place, an earlier line it holds comes as "[a message Guard held back]", a reply's message as "(In reply to a message Guard held back.)", and a file as a line that says it wasn't sent. A PDF or a longer text file from someone else isn't sent while Guard reads others' messages, since Guard can't read it first. The message an owner's own message replies to is asked about too. A person Guard has made quiet gets no answer, and their lines are left out, until the owner clears them on Guard's tab. The owner's own words aren't asked about. Without Guard, nothing changes.
- **Shared conversations:** a bot's conversation in a place everyone there sees is a shared session (`fx.chats.newSession(bot, { shared })`), which a private bot that reads that bot finds with `chat_history`. Gateways marks each at each sync, as the app says of its place. In a walled place, the private bot's own conversation is shared, for the bots that read it, and another bot's ends.
- **The owner's commands there:** `/listen`, `/mentions`, `/fresh`, `/compact`, `/help`, and `/stop`, and only the owner's press on a card counts. **Stop** under a reply there takes anyone's press in that place, so anyone can stop a runaway turn, and the reply ends `Stopped by` and their name.
- **Compacting a conversation in a place** (gateways 0.2.0, fxbot 0.19.0): the owner's `/compact` there, or typed in that conversation from the bot's **Past sessions** in fxbot, sums it up and goes on in a new session, as `/compact` does in a bot's own chat. Words after it say what the summary keeps above all. Idle compaction, Settings › General in fxbot, does the same for each place's conversation once it has had no message for that many minutes and is at least that long. The bot's next message there comes after the place's intro and the summary (`fx.chats.summary`). Not while the bot works there. On an older fxbot, `/compact` there says it needs 0.19.0.
- Direct messages from anyone else still get nothing.
- **Other plugins reach a room through gateways:** `roomOf(session)` says whether a session is one, and `wake(session, message)` sends a plugin's message into it, such as a subagent's report, which the bot answers in the room's place.

## For a chat app's plugin

A chat app's plugin gives only the app: its connection, how a message looks there, its buttons, and its files. It names gateways under `needs` with `{ "gateway": 1 }`, offers a `Gateway` with `fx.provide`, and reads `Gateways` with `fx.need("gateways")` at each use. The contract is in `fxbot/gateway.ts`:

```ts
type Gateway = {
  label: string;                                     // "Telegram"
  missing(): string[];                               // its settings still to fill in
  status(): { connected: boolean; as?: string; problem?: string; stopped?: boolean };  // problem: words, with **bold** and [links](https://…)
  resume?(): Promise<void>;                          // connects again after it stopped itself
  pairing(code: string): { link?: string; steps: string };
  owner(account: string | null): void;               // the paired account, at start and on each change
  on?(bot: string): boolean;                         // whether the app's plugin is on for the bot
  others?: string;                                   // where it has other people, such as "in its servers"
  sharedPlaces?(): { place: string; where: string; private?: boolean }[];  // those places, for a bot's settings
  voices?: boolean;                                  // it writes each bot as itself in those places, given put's `as`
  recent?(place: string, range: { before: string; after?: string; limit: number }): Promise<Earlier[]>;  // a place's earlier messages
  textMax: number;                                   // the most Markdown one message takes
  fileMax: number;                                   // the largest file it sends, in bytes
  place(bot: { id: string; name: string; color: string; avatar?: { png: Buffer; jpg: Buffer } }): Promise<string>;  // "" is the main chat
  holds?(place: string): boolean;                    // whether it still has that bot's place
  put(key: string, message: { place: string; text: string; buttons?: Button[]; id?: string; as?: { id: string; name: string } }): Promise<string>;
  file(place: string, file: { name: string; type: string; bytes: Buffer }, caption?: string, as?: { id: string; name: string }): Promise<void>;
  typing(place: string): void;
};
type Gateways = {
  heard(gateway: string, message: { from: string; name: string; place: string; id: string; text: string; files: Got[]; at: number;
    shared?: { where: string; handle: string; mentioned: boolean; private?: boolean; called?: string };  // shared: a place others are in
    replyTo?: { name: string; text: string } }): Promise<void>;      // the message it replies to
  pressed(gateway: string, press: { from: string; button: string; place?: string; name?: string }): Promise<string>;
  roomOf(session: string): Promise<{ gateway: string; place: string; bot: string; where: string } | null>;  // for other plugins,
  wake(session: string, message: { text: string; label?: string; messageId?: string }): Promise<void>;     // such as subagents
};
```

- **Hand gateways every private message,** from anyone, with `heard`. Gateways pairs, ignores, or sends it, so a plugin never decides who the owner is. `id` must be unique in the app, in letters, digits, `.`, `_`, and `-`, such as `<chat>.<message>`: a message handed over again with the same id runs nothing new.
- **`put` gets each message whole, every time,** under its key: new under a new key, an edit under one it has seen. Keep to the app's own pace, and show the newest version. Throw an error with `gone: true` when the place is gone, and gateways makes it again.
- **`on`, if the plugin offers it, is its own `fx.bots.on`.** Gateways gives a place, and the main chat, only to the bots both plugins are on for. A message in the place of a bot the app is off for gets how to turn it on.
- **`others`, if offered, says where the app has other people,** and messages from those places come to `heard` with `shared`: where they are, such as "#general in My server", the sender's handle there, and whether the message calls on the bot. Hand over every one, since one that doesn't call on a bot is what the bot reads before the next that does. `put`, `file`, and `typing` get that place back.
- **`replyTo`, with a reply, is the message it replies to:** who wrote it, by the name people there see, and its words as people read them, or only the part the owner quoted.
- **`recent`, if offered, gives a place's messages before `before`,** after `after` when it's given, the newest `limit`, oldest first: people's, not a bot's, each with `from`, `name`, `handle`, `id`, `text`, `files`, `at`, and `replyTo`, as `heard` gets them. It throws when it can't, and gateways uses those it kept.
- **`sharedPlaces`, if offered, lists those places,** with the same `place` and `where`, for the owner to pick one in a bot's settings, for the bot to answer every message there. Gateways says so in the place, and again when it's taken back.
- **`private`, in `shared` and in each of `sharedPlaces`, says some people there can't see the place,** such as a Discord channel hidden from @everyone. Left out, gateways counts the place as private, so only a bot picked for it answers there. Since fxbot 0.15.0.
- **`voices`, if true, says the app writes each bot as itself in the places others are in,** with its name and face, as Discord does through each channel's webhook. Then `put` and `file` get the bot that writes there in `as`, and gateways heads none of its messages with its name. A message without `as` is gateways' own, such as a note or a command's answer, for the app to write as itself. Where the app can't write as the bot, such as a channel whose webhook Discord refused, the plugin heads the message with the bot's name itself. Since fxbot 0.15.0.
- **`called`, in `shared`, is the bot a message calls by the app's own way of naming one,** such as an @mention of the bot's role in Discord, or a reply to what it wrote: the bot's id. Gateways answers with that bot, as if the message started with its name. An @mention of the app, or a reply to it, goes in `mentioned`, and calls the place's own bot. Since fxbot 0.15.0.
- **`place` answers `""` for a bot with no place of its own,** whose messages then go to the main chat. Gateways asks such a bot's place again each minute, so the app can give it one later, as Discord does once its bot is in a server.
- **`holds`, if offered, says whether the app still has a bot's place,** such as its channel and that channel's webhook. Gateways asks for the place again when it doesn't, as after a bot comes in from another fxbot whose place was made by another app. Left out, a place is kept until `put` throws `gone`. Since fxbot 0.15.0.
- **Markdown comes as the bot wrote it,** and the plugin turns it into what its app shows.
- **A reply underway when fxbot restarts** is put again from its start, under the same keys. Keep the keys you've seen, with their messages, in a table of your own, and it comes as edits rather than new messages.
- **A button's `id`** is up to 32 letters, digits, and colons. Hand a press to `pressed` with the presser's account, and show what it answers. For a place others are in, add the place it was pressed in and the presser's name, so its Stop takes anyone's press there.
- **`stopped`, in `status`, says the plugin stopped itself,** as Discord does when a bot moves to another fxbot with its app. The tab shows its problem with **Connect again**, which calls `resume` through `POST /api/plugins/gateways/resume/<gateway>`. Since fxbot 0.15.0.

A plugin that needs another version of the contract is listed in the tab as needing an update.

## Moving a bot

A bot moving to another fxbot takes its places in the chat apps and where it got to in each, its conversations in places others are in, and the places it answers every message in, with whether each answers every message or only calls. On the new fxbot, a place another bot there already answers every message in keeps that bot. The owner's pairing with an app comes too, for an app the new fxbot isn't paired with. Since fxbot 0.15.0.

## Tables

In the plugin's own schema, `plugin_gateways`, from `fxbot/migrations/0001_gateways.sql`:
- `owners`: each chat app's paired account, and how many messages from others it ignored
- `places`: each bot's chat in each app
- `origins`: where each message from a chat app came from, so its reply goes back there, kept 30 days
- `follows`: how far each bot's chat has been followed, so a restart sends what it missed, and nothing twice
- `cards`: the message showing each open request in each app, so it can be closed after a restart

From `0002_others.sql`, `0003_listening_bot.sql`, and `0004_rooms_last.sql`:
- `owners.others`: whether each app answers others in its shared places
- `rooms`: each bot's conversation in each place others are in, and the app's id for the last message it got there
- `listening`: the places where a bot answers every message, and which bot: null for one `/listen` set before places had bots, which goes to the bot the main chat answers as

From `0005_listening_every.sql`, `listening.every`: false for a private bot's place set to answer only the messages that call on it.

Pairing codes are kept in memory only, and lapse on a restart. Removing the plugin drops the schema.

## Building

`fxbot/page.js` is `fxbot/page.jsx` bundled with [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), whose license is in `fxbot/page-licenses.txt`. Run these in this folder, in a checkout of fxbot, which has rolldown, after changing `page.jsx`:

```sh
npm ci
npx rolldown fxbot/page.jsx --format cjs -e react -e react/jsx-runtime -e @fxbot/app --file fxbot/page.js
```

---
title: "The client"
description: "@fxbot/sdk/client is a typed client for an fxbot server's HTTP API, for a page or a script."
---

`@fxbot/sdk/client` is a typed client for an fxbot server's [HTTP API](/sdk/reference/http-api/), for a page or a script.

```ts
import { applyLine, createClient, type Turn } from "@fxbot/sdk/client";

const client = createClient({ baseUrl: "http://127.0.0.1:8787" });
let turns: Turn[] = [];
for await (const line of client.stream(botId, { signal })) turns = applyLine(turns, line);
```

It imports nothing from `@fxbot/sdk`'s main entry, so a browser bundle can take it. See [Build a page on the client](/sdk/how-to/web-page/).

## createClient

`createClient(options?)` returns a `Client`.

| Option | Type | Default | What it does |
| --- | --- | --- | --- |
| `baseUrl` | `string` | `""`, the page's own origin | The server's origin, such as `http://127.0.0.1:8787`. A script needs it. |
| `onVersion` | `(version: string) => void` | None | Hears the version in each answer's `x-fxbot-version` header, so a page can notice a new release |

- Each call asks `<baseUrl>/api/...` with `fetch`, sends JSON, and resolves to the JSON answer.
- A call that fails throws an `Error` with the server's message. When the server can't be reached, the message is `unreachable`: "Cannot reach the server." An answer that isn't fxbot's JSON, such as a proxy's error page or web pairing's "Not connected to your fxbot.", gives its words and HTTP status when they're one short line of text, else `unreachable` and the status (since 0.11.1). The `Error` carries no status of its own.
- The client holds no keys or tokens. A key goes to the server once, in `providers.add` or `providers.update`, and comes back only as `hasKey`. Header values and OAuth clients go up once, in `plugins.setSecrets`.
- The server refuses a write with 403 when the request's `Origin` header names another host than its `Host`. A browser sends `Origin`, so a page on another origin gets 403 for every write. Node's `fetch` sends no `Origin`, so a script's writes pass. The server sends no CORS headers.

## Calls

Each call is one route of the [HTTP API](/sdk/reference/http-api/). They mirror [the fxbot object](/sdk/reference/server-api/), which has the rules for each.

### Health and updates

| Call | Route | Returns |
| --- | --- | --- |
| `health()` | `GET /api/health` | `{ ok: true, version }` |
| `update.get()` | `GET /api/update` | `UpdateStatus` |
| `update.start()` | `POST /api/update` | `UpdateStatus` |

### Bots

| Call | Route | Returns |
| --- | --- | --- |
| `profiles.list()` | `GET /api/profiles` | `Profile[]`, without `handoff`, which `profiles.get(id)` has, since 0.11.1 |
| `profiles.get(id)` | `GET /api/profiles/<id>` | `Profile` |
| `profiles.create(fields)` | `POST /api/profiles` | `Profile` |
| `profiles.stop(id, session?)` | `POST /api/profiles/<id>/stop`, or with `session`, `/api/profiles/<id>/sessions/<session>/stop` | `{ ok: true }` |
| `profiles.update(id, fields)` | `PATCH /api/profiles/<id>` | `Profile` |
| `profiles.order(ids)` | `PUT /api/profiles/order` | `Profile[]` |
| `profiles.remove(id)` | `DELETE /api/profiles/<id>` | `{ ok: true }` |
| `profiles.earlier(id)` | `GET /api/profiles/<id>/earlier` | `Turn[]` |
| `profiles.skills(id)` | `GET /api/profiles/<id>/skills` | `BotSkill[]` |
| `profiles.sessions(id, query?)` | `GET /api/profiles/<id>/sessions?before=&limit=` | `{ sessions: PastSession[], next }`. Since 0.15.0 |
| `profiles.session(id, session)` | `GET /api/profiles/<id>/sessions/<session>` | `PastSession`. Since 0.15.0 |
| `profiles.exportCounts(id)` | `GET /api/profiles/<id>/export` | `MoveCounts`. Since 0.15.0 |
| `profiles.export(id, passphrase, onStep?)` | `POST /api/profiles/<id>/export` | `{ file, size, name }`, for `moves.url`. Since 0.15.0 |
| `profiles.back(id)` | `POST /api/profiles/<id>/back` | `Profile`. Since 0.15.0 |
| `profiles.memories.list(id, query?)` | `GET /api/profiles/<id>/memories?query=` | `Memory[]` |
| `profiles.memories.add(id, text)` | `POST /api/profiles/<id>/memories` | `Memory` |
| `profiles.memories.update(id, memoryId, text)` | `PATCH /api/profiles/<id>/memories/<memoryId>` | `Memory` |
| `profiles.memories.remove(id, memoryId)` | `DELETE /api/profiles/<id>/memories/<memoryId>` | `{ ok: true }` |
| `profiles.memories.share(id, memoryId)` | `POST /api/profiles/<id>/memories/<memoryId>/share` | `Memory`. Since 0.10.0 |
| `memories.list(query?)` | `GET /api/memories?query=` | `Memory[]`: the team's. Since 0.10.0 |
| `memories.add(text)` | `POST /api/memories` | `Memory`. Since 0.10.0 |
| `memories.update(memoryId, text)` | `PATCH /api/memories/<memoryId>` | `Memory`. Since 0.10.0 |
| `memories.remove(memoryId)` | `DELETE /api/memories/<memoryId>` | `{ ok: true }`. Since 0.10.0 |

`profiles.memories.list` and `memories.list` take the search as a string. An empty one lists the newest.

### Moving a bot

A bot's file between fxbots, as in [Move a bot to another fxbot](/docs/how-to/move-a-bot-to-another-fxbot/). Since 0.15.0.

| Call | Route | Returns |
| --- | --- | --- |
| `moves.url(file)` | | `<baseUrl>/api/moves/<file>`, synchronous: an export's file, for a link the browser downloads, once |
| `moves.upload(blob, onProgress?)` | `PUT /api/moves` | `{ file, size }` |
| `moves.preview(file, passphrase)` | `POST /api/moves/<file>/preview` | `MovePreview` |
| `moves.import(file, passphrase, leaveOut?, onStep?)` | `POST /api/moves/<file>/import` | `{ bot, notes }` |
| `moves.remove(file)` | `DELETE /api/moves/<file>` | `{ ok: true }` |

- `profiles.export` and `moves.import` read the route's progress as it comes, and call `onStep` with each `MoveStep`. They resolve to its result, and throw its error. A stream that ends without either throws "The server stopped before it finished."
- `moves.upload` sends a `Blob`, such as a picked `File`, as it is read. With `onProgress`, in a page, it calls it with the bytes sent and the size as they go.
- `leaveOut` names the plugins whose parts stay behind, those whose `problem` the preview showed.
- `MoveCounts`, `MoveStep`, and `MovePreview` are in the [server API's types](/sdk/reference/server-api/#types).

### Chat

| Call | Route | Returns |
| --- | --- | --- |
| `send(id, message, options?)` | `POST /api/profiles/<id>/messages`, or with `{ session }`, `/api/profiles/<id>/sessions/<session>/messages`, since 0.15.0 | `{ messageId, sessionId }`, and `joined`, the running turn's `messageId`, when the message joined it |
| `stream(id, options?)` | `GET /api/profiles/<id>/stream?cursor=` | An async generator of `StreamLine` |

`send` resolves once the server has stored the message. The reply arrives on the stream.

### Settings

| Call | Route | Returns |
| --- | --- | --- |
| `settings.get()` | `GET /api/settings` | `Settings` |
| `settings.update(fields)` | `PATCH /api/settings` | `Settings` |
| `settings.embedding()` | `GET /api/settings/embedding` | `EmbeddingStatus` |

`settings.update` also takes `local`: `cpu`, `gpu`, or `off`. It asks the machine to run its local embedder that way, in an install made by `setup.sh`.

### Providers and sign-ins

| Call | Route | Returns |
| --- | --- | --- |
| `providers.list()` | `GET /api/providers` | `Provider[]` |
| `providers.add(provider)` | `POST /api/providers` | `Provider` |
| `providers.update(id, fields)` | `PATCH /api/providers/<id>` | `Provider` |
| `providers.remove(id)` | `DELETE /api/providers/<id>` | `{ ok: true }` |
| `providers.models(id)` | `GET /api/providers/<id>/models` | `Model[]` |
| `providers.teams(id)` | `GET /api/providers/<id>/teams` | `Team[]` |
| `providers.catalog()` | `GET /api/providers/catalog` | `Catalog` |
| `providers.local()` | `GET /api/providers/local` | `LocalServer[]` |
| `signIns.start(kind, provider?, way?)` | `POST /api/sign-ins` | `SignIn` |
| `signIns.get(id)` | `GET /api/sign-ins/<id>` | `SignInStatus` |
| `signIns.code(id, code)` | `POST /api/sign-ins/<id>/code` | `SignInStatus` |
| `signIns.cancel(id)` | `DELETE /api/sign-ins/<id>` | `{ ok: true }` |

A sign-in: for a `device` one, show `userCode` and `verificationUrl`; for `redirect`, open `url`, which comes back to the page's own address; for `paste`, open `url`, and send the code it shows with `signIns.code`. Then call `signIns.get` until the status is `done` or `failed`. `way: "paste"` asks OpenRouter for a code even where it could come back.

### Library

| Call | Route | Returns |
| --- | --- | --- |
| `library.list({ q?, profileId?, kind?, before?, limit? })` | `GET /api/library?q=&profile=&kind=&before=&limit=` | `LibraryPage` |
| `library.get(id)` | `GET /api/library/<id>` | `LibraryItem` |
| `library.remove(id)` | `DELETE /api/library/<id>` | `{ ok: true }` |

A file itself is read through its item's `url`, `/api/library/<id>/file`.

### Plugins and OAuth

| Call | Route | Returns |
| --- | --- | --- |
| `plugins.list()` | `GET /api/plugins` | `Plugin[]` |
| `plugins.search(q, { kind?, everything? })` | `GET /api/plugins/search?q=&kind=&everything=1` | `McpSearch` |
| `plugins.searchSkills(q)` | `GET /api/plugins/search?q=&kind=skill` | `SkillSearch` |
| `plugins.preview(ref)` | `POST /api/plugins/preview` | `SkillPreview` for a skill ref, `PackagePreview` for a repo ref, else `McpPreview` |
| `plugins.add(ref, hash)` | `POST /api/plugins` | `Plugin` |
| `plugins.update(id, hash)` | `POST /api/plugins/<id>/update` | `Plugin` |
| `plugins.change(id, fields)` | `PATCH /api/plugins/<id>` | `Plugin` |
| `plugins.remove(id)` | `DELETE /api/plugins/<id>` | `{ ok: true }` |
| `plugins.setSecrets(id, secrets)` | `PUT /api/plugins/<id>/secrets` | `Plugin` |
| `plugins.forBot(profileId, pluginId, enabled)` | `PUT /api/profiles/<profileId>/plugins/<pluginId>` | `Plugin` |
| `plugins.readSkill(id, file?)` | `GET /api/plugins/<id>/skills?file=` | `string` |
| `plugins.signIn(id)` | `POST /api/plugins/<id>/sign-in` | `OAuthAttempt` |
| `plugins.searchPackages(q)` | `GET /api/plugins/search?q=&kind=package` | `PackageSearch` |
| `plugins.configure(id, settings)` | `PUT /api/plugins/<id>/settings` | `PackagePlugin` |
| `plugins.log(id)` | `GET /api/plugins/<id>/log` | `string[]` |
| `plugins.contents(id)` | `GET /api/plugins/<id>/contents` | `PackagePreview` |
| `plugins.pages()` | `GET /api/plugins/pages` | `PluginPage[]` |
| `oauth.get(attemptId)` | `GET /api/oauth/attempts/<attemptId>` | `OAuthStatus` |
| `oauth.paste(attemptId, address)` | `POST /api/oauth/attempts/<attemptId>/paste` | `OAuthStatus` |

After `plugins.signIn`, open the attempt's `url`, then call `oauth.get` until the status is `done` or `failed`. The browser's `Origin` decides where the sign-in comes back to.

## stream

```ts
stream(id: string, options?: { cursor?: number; session?: string; past?: boolean; signal?: AbortSignal; onConnection?: (connected: boolean, why?: string) => void; onCaughtUp?: () => void }): AsyncGenerator<StreamLine>
```

| Option | Default | What it does |
| --- | --- | --- |
| `cursor` | `0` | Where to start. 0 replays the whole chat. |
| `session` | None | The session `cursor` is in. When the chat has moved from it since, the stream is the `moved` line alone. Since 0.5.0. |
| `past` | `false` | `session` is one of the bot's past sessions, from `profiles.sessions`: the stream is that session's, which never moves. Since 0.15.0. |
| `signal` | None | Stops the stream. The generator then returns. |
| `onConnection` | None | Hears `true` on each connection, and `false` when one drops, with why: the server's error, the words or HTTP status of what answered in its place, or `unreachable` when nothing did. `why` since 0.11.1. |
| `onCaughtUp` | None | Hears each connection catch up: every line the chat had when it opened has been yielded, so the lines before were the replay |

- It yields every line of the bot's chat from `cursor` on, then each new line, until `signal` aborts.
- It skips blank lines, which the server sends to keep a quiet stream open.
- It keeps the `cursor` of the last line it read. When the connection drops, the server answers with an error, or the stream ends, it waits 2 seconds and asks again from that cursor. The server ends the stream at once for a bot with no chat yet, so the client asks again every 2 seconds until the chat starts.
- It hides a line whose `epoch` is lower than one it has already seen, as libfx's rule says.
- A `moved` line, when the chat starts over, is the last it yields: a cursor of the old session means nothing in the new one. Read the bot again, and stream its new `sessionId` from 0.
- Each connection's `x-fxbot-version` header goes to `onVersion`. Its `x-fxbot-end` header, the chat's newest cursor, says when to call `onCaughtUp`. A server without it is caught up at once.
- A page can hold the replay's lines and show them together at `onCaughtUp`, so a chat opens at its end instead of scrolling past each turn as it arrives. fxbot's own page does.

## applyLine

`applyLine(turns, line)` folds one stream line into a list of turns, one per message, and returns a new list. It doesn't change the list it was given.

| Line | What it changes |
| --- | --- |
| A line without `messageId`, such as `idle` | Nothing |
| `turn_start`, `turn_resume` | Moves the turn to the end of the list and starts it again: an empty `reply` and `parts`, `done: false`, and no `note` or `unsent`. `text` comes from the line's `input` when it is a string, and `files` from the line's `files`. A turn that runs again after a crash sends its reply again from the start. |
| `text_delta` | Adds `delta` to `reply`, and to the last part when it is text, or else to a new text part. Separate text parts are joined in `reply` with a blank line. |
| `reasoning_delta` | Adds `delta` to the last part when it is reasoning, or else to a new reasoning part |
| `tool_start` | Adds a tool part with its `id`, `name`, and `input`, or `inputPreview` for a large input |
| `user_message` | Adds a `user` part to the running turn, `{ type: "user", id, text, files?, from? }`, and drops the turn the page made for that message. |
| `tool_end` | Ends the tool part of the same `id`, with `output` from `content` and `error` from `isError`. A tool that started before the replay's cursor is added here. |
| `turn_end` | Sets `done`. `note` is `Error: <message>` for an error, or `Stopped: <stopReason>` when the reason isn't `end_turn`. A tool still running is marked done. |
| `pill` | Adds an entry for the pill, once, right after the turn its `after` names and any pills already after it, or first for none: `messageId` `pill-<id>`, `done`, and `pill`. One whose turn isn't in the list goes last. Since 0.12.0. |
| Any other type | Nothing |

A line for a message not in the list adds a turn for it.

## Types

```ts
type Turn = {
  messageId: string;
  text: string; // the message
  files?: Upload[];
  reply: string; // the reply's text alone
  parts?: Part[]; // the reply step by step, in order
  done: boolean;
  note?: string; // an error, or why it stopped
  unsent?: boolean; // for a page: a message the server never took
  pill?: Pill; // a plugin's pill in the middle of the chat, with no message or reply, since 0.12.0
};

type Pill = {
  id: number;
  after: string | null; // the messageId of the turn it follows, or null for the chat's start
  label: string; // its words
  text?: string; // what it holds
  open?: string; // a path in the app it opens beside the chat
  from: string; // the plugin that added it
  inContext?: boolean; // whether the model reads it
};

type Part =
  | { type: "reasoning"; text: string }
  | { type: "text"; text: string }
  | { type: "tool"; id: string; name: string; input?: unknown; inputPreview?: string; output?: string; error?: boolean; done: boolean };
```

A turn from `profiles.earlier` has `reply` and no `parts`.

## Stream lines

`StreamLine` is one line of a bot's NDJSON stream, as far as fxbot reads it. libfx writes more types and fields.

| Field | Type | What it is |
| --- | --- | --- |
| `type` | `string` | The line's type |
| `messageId` | `string` | The turn it belongs to |
| `input` | `unknown` | The message on `turn_start`, or a tool's arguments on `tool_start` |
| `text` | `string` | A message's words, on `user_message` |
| `files` | `Upload[]` | A message's files, on `turn_start` |
| `delta` | `string` | New text, on `text_delta` and `reasoning_delta` |
| `id` | `string` | A tool call's id, which pairs `tool_start` with `tool_end` |
| `name` | `string` | A tool's name |
| `inputPreview` | `string` | A preview of a tool's input, in place of a large `input` |
| `content` | `string` | A tool's result, on `tool_end` |
| `isError` | `boolean` | Whether the tool failed, on `tool_end` |
| `stopReason` | `string` | Why the turn ended, on `turn_end`, such as `end_turn` |
| `error` | `{ message: string }` | Why the turn failed, on `turn_end` |
| `cursor` | `number` | Where to start again to get the lines after this one |
| `epoch` | `number` | The lease epoch of the line's writer |
| `sessionId` | `string` | On `moved`: the session the chat started over in |
| `pill` | `Pill` | On `pill`: a plugin's pill. It has no `cursor`. Since 0.12.0. |

The types `applyLine` reads:

| Type | When |
| --- | --- |
| `turn_start` | A turn starts |
| `turn_resume` | A turn a stopped process left open runs again |
| `text_delta` | More of the reply's text |
| `reasoning_delta` | More of the model's reasoning |
| `tool_start` | A tool call starts |
| `tool_end` | A tool call ends |
| `turn_end` | A turn ends |
| `pill` | A plugin added a pill, with `fx.chats.pill`: once a stream has caught up, or right after the end of the turn it follows on replay, and at once while a stream is open. fxbot's own. Since 0.12.0. |

libfx writes other types too, such as `turn_yield` and `idle`. `applyLine` passes over them, and over `moved`, fxbot's own last line of a chat that started over, by a provider switch or a plugin's `startOver`, with the new `sessionId`. Since 0.5.0.

## Exports

| Export | What it is |
| --- | --- |
| `createClient` | Makes a client |
| `applyLine` | Folds a stream line into a list of turns |
| `unreachable` | `"Cannot reach the server."`, the message of a call that got no answer |
| `colors`, `shapes`, `moods`, `heads`, `faces`, `outfits`, `tints`, `kinds`, `itemKinds`, `embeddingKinds`, `maxPinned`, `effortLadder`, `effortKinds`, `effortFor`, `pluginReaches` | The same tables and functions as `@fxbot/sdk`'s. See [Exports](/sdk/reference/server-api/#exports). |
| `pluginIcon(key)` | A plugin's icon from its `iconKey`: `path`, a closed curve in a 100 by 100 box; `turn`, in degrees; and `light` and `dark`, each four colors: the tile's two stops, then the shape's two. The tile is a rounded square, `rx` 24, with a gradient turned by `turn`, and the shape's gradient is turned 90 degrees more. Since 0.5.0. |
| `iconSeed(key)` | The 32-bit number a key seeds its icon with. |

The types are `Client`, `ClientOptions`, `StreamOptions`, `Turn`, `Part`, `PluginIcon`, and `Tones`, and the shared types that `@fxbot/sdk` exports too, such as `Profile`, `Provider`, `Settings`, and `StreamLine`.

---
title: "HTTP API"
description: "The routes fxbot's server answers under /api. Each one calls the fxbot object, which has the rules for its input."
---

The routes fxbot's server answers under `/api`. Each one calls [the fxbot object](/sdk/reference/server-api/), which has the rules for its input.

For typed calls from a page or a script, use [the client](/sdk/reference/client/).

## Rules

- The server listens on `FXBOT_HOST`, default `127.0.0.1`, at `FXBOT_PORT`, default 8787. See [Configuration](/docs/reference/configuration/).
- Every answer has the header `x-fxbot-version`, the running version.
- A write, any method but `GET` and `HEAD`, whose `Origin` header names another host than the request's `Host` header gets 403, `{ "error": "This request came from another site." }`. A request with no `Origin` header, such as one from `curl` or Node's `fetch`, passes. The server sends no CORS headers.
- A route that reads a body takes a JSON object. Anything else gets 400, "body must be a JSON object". A body is at most 1 MiB, and a message's at most 12 MiB. A larger one gets 413. A bot's file, sent to `PUT /api/moves`, is the one body that isn't JSON, and has no limit.
- An error comes back as JSON, `{ "error": "<message>" }`, with the SDK's `status`, or 500 for an unexpected one, which the server logs. An error after an answer has started, as in a stream, closes the connection.
- A path or method the server doesn't serve gets 404, `not found`, or 405, `method not allowed`.
- A JSON answer over 1 KB is gzipped when the request accepts gzip. A `GET`'s answer has a weak `ETag` and `Cache-Control: no-cache`, so a request with a matching `If-None-Match` gets 304 and no body, as a browser's cache asks. A plugin's JSON gets the same, unless it set its own `Cache-Control` or `ETag`. Since 0.11.1.
- A bot id is 12 hex characters. Most routes under `/api/profiles/<id>` get 400 for another shape, and 404 for an unknown bot.

## Status codes

| Status | When |
| --- | --- |
| 200 | Done |
| 201 | Made: a bot, a memory, a provider, a sign-in, a plugin, or an OAuth sign-in |
| 202 | An update was asked for |
| 304 | A library file, or since 0.11.1 a `GET`'s JSON answer, whose ETag matches `If-None-Match` |
| 400 | Bad input, or a request fxbot refuses |
| 403 | A write from another site |
| 404 | No such route, or a missing bot, provider, memory, library item, plugin, or sign-in |
| 405 | A method the path doesn't take |
| 409 | A plugin changed since its preview, a skill is already added, or an update is running. Since 0.15.0, a message to a bot that moved to another fxbot, and a bot's file that can't be imported here. |
| 413 | A body over its limit |
| 500 | An unexpected error |
| 502 | A service fxbot asked failed |

## Health and updates

| Method | Path | Body or query | Answer |
| --- | --- | --- | --- |
| `GET` | `/api/health` | | `{ "ok": true, "version": "<version>" }` |
| `GET` | `/api/update` | | `UpdateStatus` |
| `POST` | `/api/update` | | 202 and `UpdateStatus`. Asks the machine to update to the newest release the check found. |

`UpdateStatus` is `{ version, latest, canUpdate, updating, wontRun }`. `canUpdate` is true only in an install made by `setup.sh`, where `FXBOT_CONTROL` is set. `updating` is `{ to, steps, error? }` while an update runs, or after one failed, else `null`. `wontRun` names the running plugins that wouldn't run on `latest`, since 0.7.0. `POST` gets 400 outside such an install, and when the running version is the newest, and 409 while an update runs.

## Plugins

| Method | Path | Body or query | Answer |
| --- | --- | --- | --- |
| `GET` | `/api/plugins` | | `Plugin[]` |
| `GET` | `/api/plugins/search` | `q`, `kind` (`mcp`, `skill`, or `package`), `everything=1` | `McpSearch`, `SkillSearch` for `kind=skill`, or `PackageSearch` for `kind=package` |
| `POST` | `/api/plugins/preview` | `{ "ref": PluginRef }` | `McpPreview`, `SkillPreview` for a skill, or `PackagePreview` for a package |
| `POST` | `/api/plugins` | `{ "ref": PluginRef, "hash": "<preview's hash>" }` | 201 and `Plugin` |
| `POST` | `/api/plugins/<id>/update` | `{ "hash": "<preview's hash>" }` | `Plugin` |
| `PATCH` | `/api/plugins/<id>` | Any of `enabled`, `bots` (`all` or `each`), `allowed` (tool names) | `Plugin` |
| `DELETE` | `/api/plugins/<id>` | | `{ "ok": true }` |
| `PUT` | `/api/plugins/<id>/secrets` | Any of `headers` (name to value), `clientId`, `clientSecret` | `Plugin` |
| `GET` | `/api/plugins/<id>/skills` | `?file=`, default `SKILL.md` | `{ "text": "<file>" }` |
| `POST` | `/api/plugins/<id>/sign-in` | | 201 and `OAuthAttempt`. The request's `Origin` is where the sign-in comes back to. |
| `PUT` | `/api/plugins/<id>/settings` | A package's settings, name to value, `""` for its default | `PackagePlugin`. Secrets never come back. |
| `GET` | `/api/plugins/<id>/log` | | `{ "lines": [...] }`, a package's recent log |
| `GET` | `/api/plugins/<id>/contents` | | `PackagePreview`, an installed package's page, from the files it runs |
| `GET` | `/api/plugins/pages` | | `PluginPage[]`: each running package's page code and CSS, by URL |
| `GET` | `/api/plugins/<name>/files/<path>` | | A package's page code or CSS, and nothing else of its files. A pinned package's is kept for good, under its commit. |
| Any | `/api/plugins/<name>/<path>` | | The package's own route. See [Plugin API](/sdk/reference/plugin-api/#routes). |
| `PUT` | `/api/profiles/<id>/plugins/<pluginId>` | `{ "enabled": true }` | `Plugin`. Turns the plugin on or off for one bot. |

`PluginRef` is `{ url, transport?, headers?, allowLocal? }`, `{ registry, version?, allowLocal?, from? }`, `{ skill, from? }`, or `{ repo, from? }`: see [Plugins](/sdk/reference/server-api/#plugins).

A plugin's id is 12 hex characters, and anything else after `/api/plugins/` is a package's name, but for `GET /api/plugins/pages`, `/api/plugins/search`, and `POST /api/plugins/preview`, which are fxbot's own. A package named `pages` has the rest of `/api/plugins/pages/`. Until Settings' `unvetted` is true, search answers only from fxbot's lists, and preview and add refuse anything else with 400.

## OAuth

| Method | Path | Body or query | Answer |
| --- | --- | --- | --- |
| `GET` | `/api/oauth/callback` | The authorization server's `?state=&code=` | An HTML page: 200, "Connected. You can close this tab.", or 400, "Sign-in failed: …" |
| `GET` | `/api/oauth/attempts/<attemptId>` | | `OAuthStatus` |
| `POST` | `/api/oauth/attempts/<attemptId>/paste` | `{ "address": "<the page's address>" }` | `OAuthStatus` |

`GET /callback`, outside `/api`, answers the same page, for a loopback redirect to the server's own port on this machine.

## Settings

| Method | Path | Body or query | Answer |
| --- | --- | --- | --- |
| `GET` | `/api/settings` | | `Settings` |
| `PATCH` | `/api/settings` | Any of `defaultProvider`, `defaultProfile`, `unvetted`, `onboardingStep`, `onboarded`, `timeZone`, `turnsAtOnce`, `idleCompactMinutes`, `idleCompactTokens`, `compactProvider`, `compactModel`, `embedder`, `embeddingProvider`, `embeddingModel`, `messageVectors`, and `local` | `Settings` |
| `GET` | `/api/settings/embedding` | | `EmbeddingStatus` |

- `local` is `cpu`, `gpu`, or `off`. It asks the machine to run its local embedder that way. Outside an install made by `setup.sh`, it gets 400.
- `EmbeddingStatus` adds what the machine runs to the SDK's status. `local` is the machine's embedder, or `null` outside an install made by `setup.sh`. `switching` is a change it hasn't finished, or why one failed. `canSwitch` is whether `local` can be asked for. When the machine runs no embedder while Settings asks for `local`, `error` says so.

## Providers

| Method | Path | Body or query | Answer |
| --- | --- | --- | --- |
| `GET` | `/api/providers` | | `Provider[]` |
| `POST` | `/api/providers` | `NewProvider`: `kind`, an entry's id, and any of `name`, `baseUrl`, `apiKey`, `serviceAccount`, `fields`, `modelIds`, `model`, `contextWindow` | 201 and `Provider` |
| `PATCH` | `/api/providers/<id>` | Any of `name`, `baseUrl`, `apiKey`, `serviceAccount`, `modelIds`, `model`, `contextWindow`, `teamId` | `Provider` |
| `DELETE` | `/api/providers/<id>` | | `{ "ok": true }` |
| `GET` | `/api/providers/<id>/models` | | `Model[]` |
| `GET` | `/api/providers/<id>/teams` | | `Team[]` |
| `GET` | `/api/providers/catalog` | | `Catalog`: `{ providers, more, container }`, the entries this fxbot can run and models.dev's other hosts |
| `GET` | `/api/providers/local` | | `LocalServer[]`: `{ kind, baseUrl }` for each local server that answered at its usual address |

A key goes up in `apiKey`, and Vertex AI's service account in `serviceAccount`. On `PATCH`, an empty `apiKey` removes the key of a provider at an address, such as a custom one, and is refused for one that needs a key. No answer carries either: a `Provider` has `hasKey` and `signedIn`.

## Sign-ins

| Method | Path | Body or query | Answer |
| --- | --- | --- | --- |
| `POST` | `/api/sign-ins` | `kind`: an entry with a sign-in, such as `chatgpt`, `grok`, `vercel`, `openrouter`, `huggingface`, or `orcarouter`. `provider`, optional: a provider of that kind to sign in again. `way`, optional: `paste`, for a code in place of a way back. | 201 and `SignIn`: `{ id, way, verificationUrl?, userCode?, url?, expiresAt }` |
| `GET` | `/api/sign-ins/<id>` | | `SignInStatus`: `{ status, provider?, error? }`, with `status` `waiting`, `done`, or `failed` |
| `GET` | `/api/sign-ins/<id>/callback` | `code` and `state`, from OpenRouter | Done: 303 to `/`, or to `/settings/providers` once first-run setup is over. Failed: a small page that says why, with a link back. |
| `POST` | `/api/sign-ins/<id>/code` | `code`: the one OpenRouter's page showed | `SignInStatus` |
| `DELETE` | `/api/sign-ins/<id>` | | `{ "ok": true }` |

OpenRouter comes back to `/api/sign-ins/<id>/callback` on the page's own origin, which the request's `Origin` names, when that's HTTPS or on localhost.

## Library

| Method | Path | Body or query | Answer |
| --- | --- | --- | --- |
| `GET` | `/api/library` | `q`, `profile` (a bot id), `kind` (`image` or `document`), `before` (a page's `next`), `limit` (1 to 100, default 60) | `LibraryPage`: `{ items, next }` |
| `GET` | `/api/library/<id>` | | `LibraryItem` |
| `DELETE` | `/api/library/<id>` | | `{ "ok": true }` |
| `GET` | `/api/library/<id>/file` | `?download=1` | The file's bytes |
| `GET` | `/api/library/<id>/text` | | A document's text, as `text/plain`: for a PDF, what fxbot read from it. Since 0.10.0. |
| `GET` | `/api/profiles/<id>/uploads/<sha256>.<ext>` | | The bytes of an image, at its address from before the library |

A file's answer has these headers:

| Header | Value |
| --- | --- |
| `content-type` | An image's type, `application/pdf` for a PDF, or `text/plain; charset=utf-8` for every other document |
| `x-content-type-options` | `nosniff` |
| `content-security-policy` | `default-src 'none'; style-src 'unsafe-inline'; sandbox` |
| `cache-control` | `private, no-cache` |
| `etag` | The SHA-256 of its bytes, in quotes. A matching `If-None-Match` gets 304 with no body. |
| `content-disposition` | With `?download=1`, and always for a PDF: `attachment`, with the item's name |

## Bots

| Method | Path | Body or query | Answer |
| --- | --- | --- | --- |
| `GET` | `/api/profiles` | | `Profile[]`, without each bot's `handoff` since 0.11.1: read one bot for it |
| `POST` | `/api/profiles` | `name`, and any of `instructions`, `model`, `provider`, `shape`, `color`, `mood`, `head`, `face`, `outfit`, `tint` | 201 and `Profile` |
| `GET` | `/api/profiles/<id>` | | `Profile` |
| `PATCH` | `/api/profiles/<id>` | Any of the fields, `pinned`, and since 0.15.0 `teamMemories`, `private`, and `reads`, checked as [the fxbot object](/sdk/reference/server-api/)'s `profiles.update` checks them | `Profile` |
| `PUT` | `/api/profiles/order` | `ids`, bot ids in the owner's order | `Profile[]`, every bot in its new order. Bots it doesn't name keep theirs. Since 0.7.0. |
| `DELETE` | `/api/profiles/<id>` | | `{ "ok": true }` |
| `POST` | `/api/profiles/<id>/stop` | | `{ "ok": true }`. Stops the turn running in the bot's own chat, if one runs. Since 0.6.0. |
| `GET` | `/api/profiles/<id>/earlier` | | `Turn[]`: the chats before the current one |
| `GET` | `/api/profiles/<id>/skills` | | `BotSkill[]`: the bot's skills, then its plugins' commands, with `command: true` |
| `GET` | `/api/profiles/<id>/memories` | `?query=&limit=` | `Memory[]` |
| `POST` | `/api/profiles/<id>/memories` | `{ "text": "<fact>" }` | 201 and `Memory` |
| `PATCH` | `/api/profiles/<id>/memories/<memoryId>` | `{ "text": "<fact>" }` | `Memory` |
| `DELETE` | `/api/profiles/<id>/memories/<memoryId>` | | `{ "ok": true }` |
| `POST` | `/api/profiles/<id>/memories/<memoryId>/share` | | `Memory`, now the team's. Since 0.10.0. |
| `GET` | `/api/memories` | `?query=&limit=` | `Memory[]`: the team's, which every bot reads. Since 0.10.0. |
| `POST` | `/api/memories` | `{ "text": "<fact>" }` | 201 and `Memory` |
| `PATCH` | `/api/memories/<memoryId>` | `{ "text": "<fact>" }` | `Memory` |
| `DELETE` | `/api/memories/<memoryId>` | | `{ "ok": true }` |

## Chat

| Method | Path | Body or query | Answer |
| --- | --- | --- | --- |
| `POST` | `/api/profiles/<id>/messages` | `Message`: `text`, `messageId`, and optional `files`, each `{ name, type, data }` with `data` in base64. At most 12 MiB. | `{ messageId, sessionId }`, once the message is stored |
| `GET` | `/api/profiles/<id>/stream` | `cursor`, default 0, and `session`, the session the cursor is in | NDJSON lines, from the cursor on, then each new one, and `{"type":"moved","sessionId":"<new>"}` last when the chat starts over. A `session` the chat has moved from answers that line alone. |

The stream:

- answers 200 with `content-type: application/x-ndjson` and `cache-control: no-store`, the `x-fxbot-version` header, and `x-fxbot-end`, the cursor of the chat's newest line when the stream opened. The lines up to it are the replay.
- is gzipped, flushed after each line, when the request accepts gzip
- replays the chat's lines from `cursor`, then stays open for new ones. 0 replays the whole chat. Each line's `cursor` is where to ask again to get the lines after it.
- sends a blank line every 25 seconds, which a client skips. A connection whose device went away without closing it ends once a write to it fails, and a proxy that cuts quiet connections keeps it open. Since 0.11.1.
- ends at once for a bot with no chat yet, or whose provider is gone
- stops when the client closes the connection
- gets 400 for a `cursor` that isn't a whole number

The lines' fields are in [Stream lines](/sdk/reference/client/#stream-lines).

```sh
curl -N "http://127.0.0.1:8787/api/profiles/<id>/stream?cursor=0"
```

## Past sessions

A bot's past sessions are its own chats that ended and the sessions plugins started for it, such as a chat app's channel or a subagent. The owner reads and writes in them apart from the bot's chat. Since 0.15.0.

| Method | Path | Body or query | Answer |
| --- | --- | --- | --- |
| `GET` | `/api/profiles/<id>/sessions` | `before`, the `next` of the page before, and `limit`, 20 by default and at most 50 | `{ "sessions": PastSession[], "next": string \| null }`, newest first by their last message, each with something said in it, but the bot's current chat |
| `GET` | `/api/profiles/<id>/sessions/<session>` | | `PastSession`, with `handoff` when an own chat kept the summary it began from. 404 for a session that isn't one of the bot's past sessions. |
| `GET` | `/api/profiles/<id>/sessions/<session>/stream` | `cursor`, default 0 | NDJSON lines, as the chat's stream gives them, with its headers, gzip, and blank lines. A past session never moves. |
| `POST` | `/api/profiles/<id>/sessions/<session>/messages` | `Message`, as the chat's | `{ messageId, sessionId }`, once the message is stored. It waits for a turn running in the session to end. 409, saying why, for a session that can't be written in, such as one that ran on another provider. |
| `POST` | `/api/profiles/<id>/sessions/<session>/stop` | | `{ "ok": true }`. Stops the turn running in the session. |

`PastSession` is in the [server API's types](/sdk/reference/server-api/#types).

## Moving a bot

A bot moves to another fxbot on the same release as one file, locked with a passphrase. The old fxbot makes it and sends it once; the new one takes it, previews it, and imports it. See [Move a bot to another fxbot](/docs/how-to/move-a-bot-to-another-fxbot/). Since 0.15.0.

| Method | Path | Body or query | Answer |
| --- | --- | --- | --- |
| `GET` | `/api/profiles/<id>/export` | | `MoveCounts`: what the bot's file would hold |
| `POST` | `/api/profiles/<id>/export` | `{ "passphrase": "<at least 12 characters>" }` | Progress, then `{ "result": { "file", "size", "name" } }`. From then on the bot is moved: it runs nothing here, and its messages get 409. |
| `GET` | `/api/moves/<file>` | | The file, as `application/octet-stream`, with `content-disposition` naming it, such as `ada-2026-12-08.fxbot`. It's removed once sent, so it downloads once. |
| `PUT` | `/api/moves` | The file's bytes, streamed to disk | 201 and `{ "file", "size" }` |
| `POST` | `/api/moves/<file>/preview` | `{ "passphrase" }` | `MovePreview`: what it brings, and what stops it. Nothing changes. |
| `POST` | `/api/moves/<file>/import` | `{ "passphrase", "leaveOut": ["<plugin>", …] }` | Progress, then `{ "result": { "bot", "notes" } }`: the bot's id, and what the owner should know. The file is removed. |
| `DELETE` | `/api/moves/<file>` | | `{ "ok": true }` |
| `POST` | `/api/profiles/<id>/back` | | `Profile`: a moved bot, back to run here. 400 for a bot that hasn't moved. |

- **A file** is named by 32 hex characters. One that isn't here, or was made or sent more than an hour ago, gets 404, "That file isn't here. Files are kept for an hour."
- **A wrong passphrase,** or a damaged file, gets 400, "The passphrase is wrong, or the file is damaged."
- **The import** refuses, with 409 and the reasons, what the preview's `blocks` name, and each plugin with a `problem` that `leaveOut` doesn't name. One that fails partway removes what it made, and the file stays for another try.
- **Progress** is NDJSON, `application/x-ndjson`, and its status is 200 once it begins. Each line is a `MoveStep`, `{ "step", "done"?, "of"? }`: `plugins`, `chats`, `library`, and `records`, then a plugin's name for its own part, then `done`. `done` counts what's finished of `of`. The last line is `{ "result": … }`, or `{ "error": "<message>", "status": <code> }`, such as 400 for a short passphrase or 409 for a bot that moved already. A blank line every 15 seconds keeps a quiet step's connection open.

`MoveCounts`, `MoveStep`, and `MovePreview` are in the [server API's types](/sdk/reference/server-api/#types).

The `fxbot bot` [commands](/docs/reference/commands/#fxbot-bot) call these routes, with `curl -T <file>` to send a file.

## Outside /api

`GET /callback` finishes an MCP sign-in, as above. A `GET` or `HEAD` of every other path serves the page from `packages/ui/dist/`: the file at that path, or `index.html`, so the app's routes load. Any other method gets 405. Without a build, it gets 404, `{ "error": "no build in packages/ui/dist/; run npm run build" }`.

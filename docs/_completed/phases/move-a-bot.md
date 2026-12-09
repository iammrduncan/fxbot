# Moving a bot: one bot to another fxbot

A bot can move to another fxbot, one that has bots of its own, and carry on there as it was.

- **All of it.** Its settings and look, every chat word for word, so it carries on mid-thought, its memories, library, pages, soul, routines, dreams, subagents, its chat apps, its keys, and its computer's home.
- **One file, locked with a passphrase the owner picks.** Export from the bot's settings or with `fxbot bot export`. Import from the new-bot page or with `fxbot bot import`.
- **A move, not a copy.** Once the file is made, the bot stops on the old fxbot: no turns, chat apps, routines, or calls. It shows there as moved until the owner deletes it, or brings it back if the move went wrong.
- **Nothing on the new fxbot changes** except what the bot brings with it.
- **Core, with two plugin hooks,** so each plugin brings its own part.

Status: built on 2026-12-08 on `release/0.15.0`, at the owner's word, and checked on disposable fxbots with the mock model and stand-ins. The checklist has the results, and **What the build changed**, at the end, what differs from the plan. The owner's own move, with real models, Discord, and Telegram, is next. Planned and researched the same day against:
- **fxbot** at `e69e1df`, with libfx 0.0.18 and `@workflow/world-postgres` 5.1.0 as installed, and dev's database, read only, for row shapes.
- **The references:** hermes-agent at `9394b567`, openclaw at `6d6b1a8fe`, OpenMausBot at `eb90596`, pi at `4fcd17e`, fx (libfx) at `90b09cf`, eve at `9a8da11`, and durable-harness at `24a8871`. openbot, OpenDuet, openmuse, OpenDots, and fx0 have nothing on this.

## What the owner asked

"I'm going to migrate [a bot] to a different fxbot instance. We need a way to do this... How can we export [it] and import [it] to a new fxbot instance and get all [its] pages, library, chat sessions, memories, everything ported over?" (2026-12-08). The owner's answers to the questions that followed are in [section 5](#5-decisions).

If the new fxbot were empty, or could be wiped, nothing would need building. `fxbot backup` on the old machine and `fxbot restore` on the new one move the whole fxbot, every bot with it. This phase is for an fxbot that has bots of its own to keep.

## 0. Core or plugin

**Core, with two new plugin hooks: `bot.export` and `bot.import`.**
- **What a move must read is core:** chats that last, files, memory, and sealed secrets ([Core or plugin](../../../CONVENTIONS.md#core-or-plugin)). That means the World's runs, the library's bytes, and keys sealed under the instance's own key. A plugin can't reach any of these, and shouldn't.
- **Each plugin keeps its own data,** in tables only it knows. So each one adds its own part to the file through `bot.export`, and takes it back through `bot.import`. A plugin that isn't added costs nothing.
- **The core names no plugin.** It writes each plugin's parts under that plugin's name, and hands them back to the plugin of that name.

## 1. Research

### fxbot today

**Moving a whole fxbot already works.** `fxbot backup` and `fxbot restore` move the database dump, the data folder, and the secret key together. Nothing moves one bot.

**A bot is a `profiles` row plus everything that hangs off it:**
- `messages`, `memories`, `sent`, `pills`, `own_chats`, `session_titles`, `plugin_sessions`, and `profile_plugins`. Each is deleted with the bot by `on delete cascade`.
- `library_tags`, whose `profile_id` is set to null when the bot goes.
- Its chats are runs in the `workflow` schema, through Workflow's Postgres World. One libfx session is one run, `wrun_<ULID>`. Its rows are in `workflow_runs`, `workflow_events`, `workflow_event_slots`, `workflow_steps`, and `workflow_stream_chunks`. On dev, libfx leaves the World's other tables empty.
- A bot's runs are its own chat (`profiles.session_id`), its chats that ended (`own_chats`), and its plugins' sessions (`plugin_sessions`).

**Chats can be copied between Worlds; fxbot has done it.** 0.4.0 moved every chat from libfx's files into Postgres through the World's own calls, keeping each run's id, each event's slot, and each line's cursor ([move-sessions.ts](../../../packages/sdk/src/move-sessions.ts)):
- It gets around the World's refusal of a `run_created` more than a day old by setting the clock to the run's start for that one call (`move-sessions.ts:16-33`).
- It checks that each event lands in its own slot, and that every line arrived.

Two conditions carry over to this phase:
- **The same libfx and World on both sides.** libfx refuses a journal from a newer libfx (`FxJournalVersionError`). eve says only the version that started a run can replay it.
- **The same provider id.** Every session belongs to the libfx agent `p-<provider id>` (`providers.ts:374`), and that name is written into its log. Under another provider id, a turn goes to an agent that doesn't exist and never runs. Migration 0025 reads the provider back from that name.

**Which ids can be kept:**

| Id | Its shape | Kept on import? |
| --- | --- | --- |
| A bot (`profiles.id`) | Random 12 hex (`store.ts:10`) | Yes. A clash is practically impossible, except with the same bot imported before. |
| A run (session id) | ULID (`wrun_` + 26 characters) | Yes |
| A provider | Random 12 hex | Yes |
| A libfx message (`message_id`) | Inside the copied run | Yes |
| A library item | Random 12 hex, unique by `sha256` (`library.ts:106-110`) | Only when the new fxbot doesn't already hold the same bytes under another id |
| `messages.id`, `memories.id` | `bigserial` | No. Both fxbots count from 1. |

What refers to the new ids:
- **`messages.id`:** `memories.message_id` and `session_titles.through`.
- **`memories.id`:** dreams' `changes.target`, as `mem:<id>`.

**Sealed secrets** are AES-256-GCM under the instance's key, with the row's id bound in (`secrets.ts:8-19`). A key can be opened with the old fxbot's key and sealed again under the new one, with the same id. A provider signed in with OAuth holds a refresh token (`providers.ts:31,258`). Some services replace it at each refresh, which signs out any other holder of the old one.

**Memory vectors catch up by themselves.** The embedder redoes any memory or message whose `embedded_with` isn't the model in use (`embeddings.ts:144-149`). So vectors can travel as they are, even when the new fxbot embeds with another model.

**Team memories** have no `profile_id`, and `by_bot` names the bot that saved them (migration 0017).

**Plugins are never told about a bot's life.** The hooks are `message`, `instructions`, `tool.*`, `turn.*`, `library.removed`, `settings`, and `dependents` (`plugin-api.ts:9-30`). Deleting a bot stops its turns and deletes its row (`index.ts:1392-1396`), and plugins aren't told. Most of them do check `fx.bots.on(bot)` before they act:
- phone (`server.ts:477,741`)
- computer (`:800-802`)
- routines (`:211,427`)
- gateways, which sets the bots that chat apps carry from it (`:112,607`)
- subagents (`:255,283`)

**What each plugin keeps for a bot:**

| Plugin | Per bot | Shared, or the fxbot's |
| --- | --- | --- |
| pages | `pages`, `versions`, `saved`. A page's id is a library item's. | — |
| routines | `routines`, `runs`. A run's files are library links. | — |
| soul | `souls`, `versions` | — |
| dreams | `turns`, `nights`, `skills`, `changes`. Changes name memories as `mem:<id>`. | — |
| subagents | `subagents`, with their sessions | — |
| permissions | `modes`, `rules`, `asks` | `reviewer` |
| phone | `bots` (its voice), `callbacks`, `calls` | The line, `chosen`, `voice`, the owner's number |
| gateways | `places`, `follows`, `rooms`, `listening` | `owners` (the owner's pairing with each app), `origins`, `cards` |
| discord | `webhooks`, and each webhook's token in its secrets | The app's token, `seen`, `faces` |
| telegram | `contacts`: the bot's own Telegram bot, with its token in its secrets | The owner's main Telegram bot |
| chat-rooms | `members`, `sessions` | `rooms`, `messages`, `memories`: each room is shared by its bots |
| computer | The volume `fxbot-computer-<bot id>`, its home at `/root` (`server.ts:473,530,655`) | `install`, rooms' computers |
| herdr | `watches`, `bots` | Machines, workspaces, panes |
| messages | `roles`; messages to and from other bots | `conversations` |
| web | `calls`, a 30-day log | `picks` |
| mermaid, phone-signalwire, web-pairing | — | Their settings and secrets |

**The computer** already reads and writes files with the engine's archive call (`server.ts:358,384`), which works on a stopped container. It holds the whole answer in memory, so a home of some gigabytes needs a streamed call.

**The server** caps a request body at 12 MiB (`packages/server/src/index.ts:172`), so the file needs a route of its own. Nothing on the API asks for a sign-in: the owner's network is the boundary, so the `fxbot` command can call it on the machine.

### The references

**hermes-agent: `hermes profile export` and `import`, from the CLI and its dashboard** (`hermes_cli/profiles.py:2118,2149`):
- **The file:** a `.tar.gz` of the profile's folder: config, soul, memories, skills, cron jobs, and sessions. It has no manifest and no format version.
- **Secrets:** left out at any depth (`:165-192`). That includes the tool's `home` folder, since it holds gh, git, ssh, and npm logins (`:188`). Browser profiles and gateway pairing are left out too. Text is scrubbed for anything that looks like a key.
- **On import:** an existing name is refused, and `--name` renames. The archive is unpacked into hidden staging under a lock, then published in one step. Absolute links are refused.
- **Copying:** a clone leaves out cron jobs, sessions, and channel credentials, so two gateways don't both answer (`:89-99`).

**openclaw: no per-agent export.** It backs up the whole install, and its `migrate` brings things in from other agents:
- **The backup:** a `.tar.gz` with `manifest.json`, `schemaVersion: 1`, the runtime's version, and every path (`src/infra/backup-create.ts:221-260`).
- **Restore:** only into a fresh folder, never in place. Its docs warn that channel logins may need linking again (`docs/cli/backup.md:351-360`).
- **Encryption, for offsite copies:**
  - scrypt (N=32768, r=8, p=1) gives a master key, and HKDF a key for each object.
  - AES-256-GCM runs in 1 MiB segments. Each segment's nonce carries its number and a "last" flag, so it streams in constant memory and a cut-off file is caught (`src/storage/encryption.ts:3-4,70-104`).
  - A small plain header names the version and parameters.
- **migrate:** shows a plan first. It refuses conflicts without `--overwrite`, carries secrets only when asked, and backs up first (`docs/cli/migrate.md:100-123`). It warns that two agents must not keep using the same refresh grant (`:249`).

**OpenMausBot: a per-bot "team backup", and a locked whole-folder backup:**
- **Team backup** (`server/team-backup.ts`): JSON, `format: "openmaus.backup", version: 1`, up to 50 MiB.
  - Import only adds, and never overwrites.
  - Every id is new and remapped, and a name that's taken becomes "Name 2".
  - Imported bots land with their computer, browser, and connectors off.
  - A failed import removes only what it made.
- **Workspace backup:**
  - Locked with a password of at least 12 characters: scrypt N=2^17, then AES-256-GCM with one tag for the whole file.
  - So nothing can be checked until the whole file has been read to disk.
  - A backup from a newer app is refused (`workspace-backup.ts:631-641`).
  - Restoring pauses routines and webhooks.

**pi:** sessions are JSONL with a version in the header, and older ones are moved up as they load. `/import` keeps the session's id.

**libfx and eve:**
- libfx can checkpoint an engine as opaque bytes up to 4 MiB. A checkpoint from another libfx, tool set, or model raises a mismatch. A journal from a newer libfx throws.
- eve strands a run that another version started.
- Neither can export a session.

## 2. Key takeaways

1. **Copy the chats through the World, don't rebuild them.** Only a copy keeps what the model saw, images included, and lets a chat carry on. fxbot already ships that copy, `move-sessions.ts`. The `messages` table is a lossy record: text cut to 64 KiB, and no images or replay state.
2. **The same release on both sides,** as the owner chose. Then the World, libfx, and every table match, and nothing is converted.
3. **Keep ids.** The bot, its runs, and its provider keep theirs. Old library ids become another name for an item the new fxbot already has. Only the two `bigserial` ids get new values, with a map.
4. **Add, never overwrite.** A bot whose id is already there is refused, unless that bot is the moved one on its own old fxbot.
5. **One file:** a small plain header, then the rest locked in 1 MiB segments, as openclaw does. It streams both ways, catches a cut-off file, and a home of some gigabytes never has to fit in memory.
6. **Show what's coming before importing:** what comes, what can't, and why (openclaw's plan, OpenMausBot's summary).
7. **Stop the old bot when it leaves.** Two fxbots on one chat app's token, or one refresh token, fight each other.
8. **Every plugin's import replaces what it holds for the bot,** so an import that failed partway can simply run again.

## 3. Implementation

### The file

`<name>-<date>.fxbot`, made by the SDK's new `move.ts`.
- **The header,** in the clear: a line `fxbot-bot 1`, then one JSON line with the scrypt settings (N=2^17, r=8, p=1), the salt, and the nonce prefix.
- **The rest,** locked with a key that scrypt makes from the passphrase:
  - AES-256-GCM in 1 MiB segments. Each nonce is the prefix, the segment's number, and a flag on the last one, and the header is bound in.
  - A wrong passphrase fails on the first segment. A cut-off file fails at its end.
- **Inside,** gzipped: a run of entries, each a JSON line `{ "name", "size" }` and then its bytes. The first entry is `manifest.json`:
  - the fxbot version, and the last core migration
  - each plugin with a part: its version and last migration
  - the bot's id and name, and when the file was made
  - counts for the preview
- **Then the entries:**
  - `core/<table>.jsonl` for each table above.
  - `runs/<run id>.jsonl`: the run's events, then each stream's lines.
  - `library/<sha256>`: each item's bytes, with its row in `core/library.jsonl`.
  - `secrets.json`: the keys it carries, opened, inside the locked part.
  - `plugins/<name>/<part>`: each plugin's parts.
- **Passphrase:** at least 12 characters, typed twice. fxbot keeps no copy, and the file can't be opened without it.

### Export

`fxbot.profiles.export(id, passphrase)` in the SDK, in this order:
1. **Stop and hold:** stop the bot's turns, as deleting does, and refuse new ones while the export runs.
2. **Core rows:** the bot's rows in every table above. The team memories it saved come along as its own memories (owner, 2026-12-08).
3. **Its runs,** read through the World's own calls (`events.list`, `streams.list`, `streams.getChunks`). The page-by-page reading moves out of `move-sessions.ts` into one function both use.
4. **Library items:** those tagged for the bot, with their bytes.
5. **Its providers,** with ids:
   - the provider it uses, and any other that its past chats or plugin sessions name and that still exists here.
   - API keys are opened and carried. A provider signed in with OAuth comes without its tokens, and the owner signs in again on the new fxbot (owner, 2026-12-08).
6. **MCP servers and skills it has on,** with their definitions. A server's settings and keys come opened.
7. **Its switches** (`profile_plugins`), by plugin name.
8. **The plugins:** `bot.export` for each plugin, which adds its parts.
9. **Close the file**, then mark the bot moved (see below). A failed export leaves the bot as it was, and removes the half-made file.

The file is made in `<data>/moves/`, locked, and removed once it's downloaded, or after an hour.

### Import

`fxbot.moves.preview(file, passphrase)`, then `fxbot.moves.import(file, passphrase, { leaveOut })`.

**The preview** lists what comes: chats, messages, memories, library items and their size, pages, routines, the computer's home and its size, providers, MCP servers, and skills. It also lists what can't come, and why. Some of it blocks the import:
- **Another fxbot release:** "Update both to the same release first." Nothing more is read.
- **A bot with its id is here already:** "This bot was imported here before. Delete it first." On the old fxbot itself, a moved bot is replaced instead, which is how a bot comes back from a move that went wrong.
- **A plugin with a part that isn't added here,** or added at another version: "Add or update *pages* here first, or import without its part." That's a checkbox.
- **The computer isn't set up here:** "Set up the computer first, or import without the home."

Some of it is only noted:
- **Chat rooms it shares with other bots** stay on the old fxbot. Its own sessions in them come along as past sessions it can read (owner, 2026-12-08).
- **herdr:** set its machines again here.
- **Code plugins it had on that aren't here:** they can only be added from Plugins.
- **Discord:** the old fxbot's Discord stops (see below). If this fxbot's Discord isn't connected, it connects with the app token in the file.
- **A provider whose id is here already:** it's the same provider, as after a restore from a backup, so this fxbot's entry and key stay.

**The import** runs in this order:
1. **The runs,** written through the World's calls, with `move-sessions.ts`'s clock and slot checks. A run whose events are all there already is skipped. One left partway is removed and written again.
2. **The library:** bytes already here keep their item, and the old id becomes another name for it, in a new table `library_ids`. So every link in the bot's chats, pages, and routines still opens. New bytes come with their own id.
3. **Core rows, in one transaction:**
   - its providers, with their keys sealed under this fxbot's key
   - the bot itself
   - its messages and memories, with new ids, mapped
   - `session_titles`, `own_chats`, `plugin_sessions`, `pills`, `sent`, and `library_tags`
   - its switches, for the plugins that are here
   - the MCP servers and skills it uses that aren't here: added, and on for it alone.
4. **The plugins:** `bot.import` for each plugin with a part, with the maps of old to new memory and message ids.

If a step fails, the import removes what it made: the bot, which takes its core rows with it, its runs, the library items no other bot holds, and the providers, servers, and skills it added. Plugins' rows that were already written are harmless, and a second import replaces them. The import is a move, so the bot starts at once: its routines, chat apps, and computer (owner, 2026-12-08).

### The bot on the old fxbot

- **Moved:** a migration adds `profiles.moved_at`. Once the file is made, the bot:
  - runs no turns; the core refuses them.
  - counts as off for every plugin: `fx.bots.on` answers false. So its chat apps, routines, calls, subagents, and computer stop, as they do for a bot with a plugin switched off.
  - keeps its computer's home until the owner deletes it.
- **In the page:**
  - It's dimmed in the sidebar.
  - Its chat reads "Moved to another fxbot on 8 Dec" and takes no messages.
  - Two buttons: **Delete** and **Bring back**, which clears `moved_at`.
- **Discord stops on the old fxbot** when the moved bot was in Discord (owner, 2026-12-08). The Discord app goes with it, since one app's events reach every fxbot connected with its token.
  - Discord's `bot.export` handler stops the connection there.
  - Settings › Discord says why, with **Connect again**.
  - The old fxbot's other bots leave Discord with it, and the export says so before it runs.

### The plugin API

Two hooks in `HookEvents`, called once for each plugin, each with its own event:

```ts
/** A bot is moving to another fxbot: put what the plugin keeps for it in `parts`, by name, as JSON, or bytes as a
 *  stream for a big one. Since <release>. */
"bot.export": { bot: string; parts: Record<string, unknown | ReadableStream<Uint8Array>> };
/** A bot arrived from another fxbot, with the parts this plugin put there. Replace what the plugin holds for the bot,
 *  so an import can run again. Its memories and messages have new ids: old to new. Since <release>. */
"bot.import": { bot: string; parts: Record<string, () => Promise<unknown | ReadableStream<Uint8Array>>>; memories: Map<number, number>; messages: Map<number, number> };
```

Nothing is removed from the plugin API, so `plugin-breaks.json` gets no line. Each plugin that adds handlers raises its `minFxbot` to the release.

### The plugins' parts

| Plugin | Brings | Leaves |
| --- | --- | --- |
| pages | Pages, versions, saved | — |
| routines | Routines and their runs, on at once | — |
| soul | Its soul and versions | — |
| dreams | Turns, nights, skills, and changes, with `mem:<id>` mapped | — |
| subagents | Its subagents | — |
| permissions | Its modes and rules | Asks, which end with the move |
| phone | Its voice and callbacks, and its calls' records | The line and the owner's number: the new fxbot's own |
| gateways | Its places, follows, rooms, and `/listen` places, and the owner's pairing for an app the new fxbot isn't paired with | Origins and cards |
| discord | Its webhooks and their tokens, and the app's token, set only if the new fxbot's Discord has none | `seen`, `faces` |
| telegram | Its own Telegram bot, with the token. The new fxbot answers on it, and the old one stops, since the bot is off there. | The owner's main Telegram bot |
| computer | Its home: the computer is stopped, then `/root` is read as a stream. On import, the computer is made stopped, with the home put in. | — |
| chat-rooms | A room where it's the only bot, whole. Its own sessions in shared rooms, as past sessions it can read. | Rooms it shares with other bots |
| herdr, messages, web | — | Machines, talks with other bots, the web log |

### The page

- **The bot's settings,** at the bottom, **Move to another fxbot**:
  - The counts and sizes, and what stops here once the file is made, Discord included.
  - The passphrase twice, then **Export**, with progress.
  - Then **Download**.
- **The new-bot page,** **Import a bot**:
  - Pick the file, which uploads with progress.
  - Then the passphrase, the preview, and **Import**, with progress.
  - Then the bot opens.
- **Big files:** through web pairing they may be slow; the commands take any size.

### Commands

In the server install's `deploy/fxbot` and the app's `fxbot.ts`. Both call the running fxbot on its own port, through the API below:
- `fxbot bot export <name or id> [file]`: asks for the passphrase twice, shows progress, and writes the file in the current folder.
- `fxbot bot import <file>`: asks for the passphrase, prints the preview, asks to go on, and imports.

### HTTP API

- `POST /api/profiles/:id/export` `{ passphrase }` → NDJSON progress, ending with `{ file, size }`.
- `GET /api/moves/:file` → the file, once.
- `PUT /api/moves` with the file as the body, streamed to disk, without the 12 MiB cap → `{ file }`.
- `POST /api/moves/:file/preview` `{ passphrase }` → the preview.
- `POST /api/moves/:file/import` `{ passphrase, leaveOut }` → NDJSON progress, ending with `{ bot }`.
- `POST /api/profiles/:id/back` → brings a moved bot back.

The client gets the same calls. The passphrase is sent once, and never answered back.

### Docs

- **A how-to:** `move-a-bot-to-another-fxbot.md`, with the page and the commands, what comes and what doesn't, and Discord. It says the computer's home carries its browser's sign-ins, and to keep the file and passphrase as carefully as the bot's keys.
- **Reference:** the commands, the HTTP API, the client, and the plugin API's two hooks.
- **SDK reference:** `profiles.export` and `moves`.
- **Also:** `CHANGELOG.md`, with migration `0026` under Before upgrading, the README's Phases line, and each changed plugin's README.

### Size

| Part | Lines |
| --- | --- |
| `move.ts`: the file, export, import, preview, rollback | about 450 |
| `move-sessions.ts`: one run-copying function shared with the move | about 20 changed |
| Migration `0026`: `moved_at`, `library_ids` | about 10 |
| The core: moved bots, `fx.bots.on`, the library's other names | about 40 |
| The server's routes and the client | about 70 |
| The plugin API's hooks | about 20 |
| The plugins' handlers, about 15 to 40 each | about 300 |
| The page | about 220 |
| The two commands | about 100 |
| Docs | about 180 |

About 1,200 lines of code. That's large, and most of it is the plugins' parts and the page.

Not in this phase:
- **Copying a bot.** Owner, 2026-12-08: a move.
- **Moving between releases.**
- **Moving several bots at once,** or a chat room with all its bots.
- **Moving straight between two fxbots over the network.** A file goes by hand, so nothing on the internet connects in to fxbot.

## 4. Checklist

**The bound:**
- About 1,200 lines of code, and the docs. Built: about 2,330, and 290 of docs. **Size**, at the end, says where it grew.
- Checked on two disposable fxbots on this machine, each with its own Postgres, data folder, key, and port, on the same release. Discord and Telegram against stand-ins, for wiring only. Then the owner's own move.
- Out of scope: what's under **Not in this phase**.

**M0. Proof: a chat moves and carries on**
- [x] On fxbot A, a bot with a chat of a few turns, an image, and a tool call. Its runs and rows copied into fxbot B by hand, through `move-sessions.ts`'s shared reader and writer: 1 run of 14 lines, and 7 messages with their 6 vectors.
- [x] On B, the chat shows as it did, line for line, and a new message carries on: the model is sent the 10 messages before it. With the mock model. B's replay ends with one more line, libfx's `idle`, which B writes itself when it resumes the session at its start.
- [ ] The same with one real model: not run. This machine has no model keys. The owner's move is the first run on a real model.
- [x] With B's provider under another id, and none under A's: the message is taken, and the turn never reaches the model. That confirms the same-id rule.

**M1. The file**
- [x] A 3 GB entry is written in 85 s, and read back the same in 18 s, at a peak of 206 MiB of memory each way. Skipping it takes 16 s. A wrong passphrase fails in 215 ms. A changed byte and a file cut short each fail with "The passphrase is wrong, or the file is damaged."

**M2. Export and import in the core**
- [x] Everything core moves, in 39 checks and then 23 more:
  - runs, messages, and memories. A team memory the bot saved comes as its own, the owner's team memory stays behind, and B's team memories get none.
  - vectors, kept, and a second embedder catching up with its own model.
  - library items: all 3 of the bot's ids open on B, one through its other name.
  - its provider, with the key sealed again on B.
  - an MCP server with its key, on for it alone, whose tool answers on B.
  - switches, past sessions, titles, and pills.
- [x] The preview's refusals: a short or wrong passphrase, a damaged file, another release, the same bot already there, a plugin not added on B or at another version, and a computer not set up, or still holding the bot on a shared engine. Each blocking one refuses the import, and **Import without its part** brings the rest: without the computer's home, the import took 0.4 s, the 3 MB home skipped.
- [x] A failure forced at each step (the runs, the library, the providers, the bot's rows, and a plugin's part) leaves B as it was, counted table by table, and the import then runs cleanly.
- [x] The old bot: moved, its turns refused, `fx.bots.on` false, so its Discord, Telegram, routines, and subagents stop. **Bring back** works. Its file brought back into A replaces the moved bot, and after **Delete**, its file imported into A again brings it back with its chat as it was.

**M3. The plugins**
- [x] Each row of the table above, through `bot.export` and `bot.import`, on A and B: 28 checks, for soul, pages, routines, dreams, subagents, permissions, phone, chat rooms, gateways, Discord, and Telegram.
- [x] The computer's home: a file, a browser cookie file, and 3 MB of random bytes in `/root` on A are on B, the same, in a computer B made stopped, as its own. Both fxbots used one rootless podman, as two fxbots on one machine would.
- [x] A routine runs on B at its time, and not on A.
- [x] Stand-in Discord: A stops connecting, says why, and offers **Connect again**. B connects with the carried token, and the moved bot answers in its channel through its webhook, from B. Wiring only.
- [x] Stand-in Telegram: A stops polling the bot's own Telegram bot, and B polls it, never both at once. The bot answers there from B. Wiring only.

**M4. The page and the commands**
- [x] Export and import from the page, in headless Chromium, in 9 checks: the counts, two passphrases, the download, the moved state in the sidebar and chat, the upload, a wrong passphrase, the preview, **Import**, and **Bring back**.
- [x] `fxbot bot export` and `fxbot bot import`, in 13 checks: the server install's command on a disposable compose project made from this branch's image, and the app's command from a checkout, a bot going both ways between them.
- [x] Through web pairing locally: the web app and its Worker under `wrangler dev`, a browser paired by link, and fxbot's page in its frame. 100 MB went up in 2.9 s and came down in 2.7 s, about 35 MB/s, all on one machine.

**M5. Docs**
- [x] The pages under **Docs**, `CHANGELOG.md`, the README's Phases line, and the plugins' READMEs and `minFxbot`: a **Moving a bot** section in each of the 12 plugins' READMEs, and each requires fxbot 0.15.0.

**The owner runs these:**
- The real move, from the old fxbot to the new one, with a real model, real Discord, and real Telegram.
- A week on the new fxbot: the chats carry on, and nothing runs twice.

## 5. Decisions

Decided by the owner on 2026-12-08:
1. **The new fxbot has bots of its own,** so this phase, not a whole-fxbot backup.
2. **A move:** the export switches the old bot off. The owner deletes it when they're happy.
3. **Keys come along,** sealed in the file with a passphrase the owner picks, and asked for at import.
4. **Both:** buttons in the page and `fxbot bot` commands.
5. **The bot's provider comes along with its id,** so every chat carries on word for word. There may then be two entries for one service.
6. **Both fxbots on the same release;** a file from another one is refused.
7. **On at once:** on the new fxbot, its routines, chat apps, and computer start right away.
8. **One Discord app on both,** and "on export discord is disabled for the old instance."

9. **Team memories the bot saved come along as its own memories.** It keeps what it learned, and the new fxbot's other bots don't get them. On the old fxbot they stay the team's.
10. **Chat rooms it shares with other bots stay** on the old fxbot. Its own sessions in them come along as past sessions it can read. A room where it's the only bot comes along whole.
11. **A provider signed in with OAuth comes without its tokens,** and the owner signs in again on the new fxbot. Some services replace the refresh token at each refresh, so two fxbots holding one would sign each other out.

No questions are open.

## What the build changed

- **The file's entries are named by kind, and framed.** Each entry is a JSON line `{ "name" }`, then its bytes in frames, each a 4-byte length and that many bytes, ended by a frame of 0. So a stream of unknown length, such as a computer's home, goes as it comes. In order: the manifest, each plugin's JSON parts, the providers, switches, MCP servers, and skills with their keys, the runs, the library items and their bytes, the rows, then the plugins' streams.
- **The plugins' parts come first.** `bot.export` runs before the file is written, and Discord stops as it adds its part. So an export that fails after that leaves Discord stopped, until the owner presses **Connect again**. The bot is marked moved only once the file is whole.
- **`bot.import` also previews.** The hook takes `preview`, `problems`, and `notes`. In a preview, a plugin reads its JSON parts, writes nothing, and says what would stop the import, such as the computer's engine, and what the owner should know, such as Discord's and Telegram's notes. The plan had the core decide those.
- **`fx.configure`** sets a plugin's own settings, as the owner does in Plugins. Discord uses it to take the carried app token on an fxbot whose Discord has none.
- **The gateway contract gets `stopped` and `resume()`,** and gateways a route, `POST /resume/:gateway`, for **Connect again**. Discord keeps its stop in a table of its own, migration `0003`, so it holds across restarts.
- **The computer's home goes through a holder.** Podman answers a stopped container's archive with paths from `/`, and writes an archive into a stopped container's own layer, under the volume, where the computer never sees it. So both ways go through a small running container, `fxbot-computer-<bot>-home`, with the volume at `/root` and no network, removed when it's done.
- **The preview doesn't give the home's size.** Measuring it would mean reading the whole home. The counts give the core's size.
- **A shared engine is a problem, not a takeover.** Two fxbots on one machine can share one podman. While the old fxbot still holds the bot's computer there, the preview says so, and the import won't replace it: delete the bot on the old fxbot and restart it, or import without the home.
- **A room's computer stays.** A room that comes whole comes without its computer's home: the computer carries only the bot's own.
- **Telegram's contact answers once Telegram is set up.** The bot's own Telegram bot runs under the owner's main one, so on an fxbot without Telegram set up, the preview says it answers once it is.
- **An MCP server comes with the tools the owner allowed,** beyond the read-only ones, and only if the new fxbot takes it. One that isn't in fxbot's lists needs unvetted plugins allowed there, or it's left out, with a note.
- **A failed import removes what the core made,** with the library items no other bot holds. Plugins' rows already written stay, and a second import replaces them.
- **The download's name is kept beside the file,** so it holds across a restart within the hour.
- **Two more routes:** `GET /api/profiles/:id/export` gives the counts, for the settings section and `fxbot bot export`, and `DELETE /api/moves/:file` drops an uploaded file that wasn't imported.
- **`fxbot bot` runs as root in the app's command,** unlike its other commands, since it only calls fxbot's API on this machine.
- **The server's command reads JSON with Node in fxbot's container,** since a server may have no Node or jq. Each script ends cleanly and says why on stderr, since podman's compose adds an error line of its own to a command that fails.
- **Fixed during the checks:**
  - The undo of a failed import left a library item behind, held by a tag that outlived its bot.
  - An MCP server lost the tools the owner allowed beyond the read-only ones.
  - The commands said "1 chats".
- **The checks:** with the mock model and stand-ins, on throwaway fxbots. The check fxbots said 0.14.0, since `package.json` trails the release branch, and ran the plugins as local ones. M0's real model wasn't run: this machine has no model keys.
- **Size:** about 2,330 lines of code, against the plan's 1,200, and 290 of docs, against 180. Where it grew:
  - `move.ts` and `move-file.ts`: 829, against 450, with the preview, the undo, and the streams.
  - The plugins' handlers: 525, against 300, with their previews and notes.
  - The two commands: 285, against 100, with progress, the preview, and leaving parts out.
  - The core around it: 180, against 40.
  - The page: 288, against 220.
  - The server and client: 120, against 70.

### Fixes before the release (2026-12-09)

From the release review. Each was checked on throwaway fxbots with the mock model, which shows the wiring, not a real model.

- **A bot moved back stays in the private bots' Reads.** Taking the moved copy's place deleted it as a deleted bot is, which took it out of every bot's Reads. Replacing it now leaves Reads alone, since the same id comes back, and an import that fails after replacing it takes the bot out of Reads then.
  - Checked: Mira, private, reads Ada. Ada moves to a second fxbot and back. Mira still reads her, and Mira's model is still told so. Deleting Ada still takes her out of Mira's Reads.
- **A moved bot's past sessions say it moved.** They showed a message box, and sending failed with 409. Now each says "Ada moved to another fxbot. Bring it back from its chat to carry this on here." in the box's place.
  - Checked: before the move, a past session on Ada's provider takes a message. After it, both her past sessions say she moved, and a message there is still refused.
- **Bring back asks first.** It brought the bot back at one click, and a bot still running on the other fxbot then ran on both: two Telegram pollers missing messages, and routines firing twice. It now asks "Bring Ada back? Delete it on the other fxbot first, or it runs on both.", as Delete beside it asks.
  - Checked in Chromium: Cancel leaves Ada moved, and OK brings her back.
- **An export's Download survives a reload.** The file's link lived only in the page, so a reload before Download lost it, while the server kept the file for an hour. The browser now keeps the link for that hour, and forgets it once the file is downloaded.
  - Checked in Chromium: export Ada from her settings, reload, and Download is still there. It downloads her file, and after another reload the section says she moved.
- **A computer never set up doesn't stop a move.** With the computer plugin added but its engine never set up, as on a Linux app that hasn't run its setup, every export was refused with "The computer isn't set up on this machine". Now the computer's part refuses only when an engine was set up, by a setting, the machine's setup, or a socket that's there, and doesn't answer now. With none, the file has no computer's part.
  - Checked on a throwaway fxbot whose computer plugin couldn't set itself up: Ada exports, her file brings no home, and it imports again.

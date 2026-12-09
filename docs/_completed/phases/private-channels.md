# Private channels: a wall between a server's private and public channels

A Discord server often has public channels and private ones, such as a channel for members only. What's said in a private channel must not leak into what a bot says in the public ones: not through its memories, its dreams, its chat history, or anything else it keeps.

- **Two bots, one Discord app.** A public bot answers in the public channels. A **private** bot answers only in the private channels picked for it, every message or only when called, as the owner picks for each, and no other bot answers there.
- **The private bot reads the public one,** never the other way: the public bot's memories, and its conversations in the channels everyone sees. Nothing the private bot does reaches the public bot.
- **One switch makes a bot private,** in its settings. fxbot then keeps it out of everything bots share: team memories, messages between bots, and chat rooms.
- **Mostly gateways,** with a small core part: the switch, and reading the other bot.

Status: built on 2026-12-09 on `release/0.15.0`, at the owner's word, and checked on disposable fxbots with the mock model and the stand-in Discord. The checklist has the results, and **What the build changed**, at the end, what differs from the plan. The owner's own check, on their server with real models, is next. Planned on 2026-12-08. The owner's decisions are in [section 5](#5-decisions). Researched against fxbot at `7380f6f` on `release/0.15.0` and the references named in [The references](#the-references).

## What the owner asked

"Plan a configurable wall for [the] Discord gateway. We want 'private channels' that isolate memories, dreams, etc. from [the] rest of [the] channels. So for example we have a members-only channel that our bot is in: things discussed there must not leak into [the] broader channel.

Right now [the] same bot is in both [the] public and [the] private channel. [An] easy way would be [a] second bot in private channels [other] than the one in public channels. Is this supported today with one Discord key, or do I have to add a second key? If we want [the] same bot in both, how complicated would it be to do?

The more I think on it, I lean towards two bots for pure isolation, but for [the] second bot to be able to read [the] context of [the] public bot." (2026-12-08)

### The short answers

1. **One key is enough, and fxbot takes only one.** Today one fxbot holds one Discord app, with one token, and every one of its bots answers through it. Two bots in one server work today: each gets a channel of its own, and the owner picks, in each bot's settings, the channels it answers every message in. But the wall has holes today, listed in [Two bots today](#two-bots-today-the-holes). For example, a message that starts with the public bot's name goes to the public bot even in the private bot's channel, and the private bot answers in a public channel when a message there starts with its name. A second key would only matter for a second fxbot, and nothing would connect the two bots then.
2. **One bot behind both is a much bigger job.** Every place a bot keeps something would need a label for the wall, and every read would filter on it. That covers its memories, chat history, library, dreams, skills, its computer's files (a second computer, really), its pages, and the data of every plugin, including other people's plugins, which would leak until they learned the label. That's about 1,500 to 2,500 lines and a break in the plugin API. A bot that forgets the label in one place leaks. See [One bot behind both](#one-bot-behind-both-what-it-would-take).
3. **Two bots, with the private one reading the public one,** is this phase: about 360 lines. Two bots already share none of their memories, chats, library, dreams, skills, or computers. The work is closing the paths between them, and adding the one-way read.

## 0. Core or plugin

**Mostly a plugin change, in gateways and discord (and a little in messages and chat rooms), with a small core part.**
- **The wall in a server is gateways':** which bot answers where. Gateways already decides that, and only gateways knows which places are channels others are in.
- **The switch is core:** `private` on the bot. It has to be core for two reasons:
  - Team memories are core, and a private bot must not save one, since every bot reads them.
  - The plugins that pass things between bots, messages and chat rooms, must honor the switch, and the bot's record is the one place every plugin can read through `fx.bots`.
- **Reading the public bot is core:** its memories and its chat history are core data, read by core's `memory_search` and `chat_history`. The model already knows those tools. A new tool from a plugin would need two new plugin API reads of another bot's data, and the model would have to learn a third tool.
- **The plugin API grows by additions only:** `private` and `reads` on a bot, and a session's `shared` mark. Nothing breaks.

## 1. Research

### fxbot today

**One Discord app for the whole fxbot.** The discord plugin has one setting, `token` (`plugins/discord/plugin.json`). Every bot speaks through that app:
- In its own channel, in an **fxbot** category, each bot writes through a webhook, with its own name and face.
- In the server's other channels, the app's own account writes, wearing the face of the default bot. A reply is headed `**Name:**` when the bot isn't the one the main chat answers as (`plugins/gateways/fxbot/server.ts:768`).
- A Discord app has one bot user, so a second account in Discord would take a second app, and the plugin holds one token.

**Who answers in a server's channel** (`sharedNow`, `server.ts:281`):
1. A message that starts with a bot's name ("Ada, …", "Ada: …", "@Ada …") goes to that bot, wherever it is, among every bot the app is on for (`server.ts:288`).
2. Else, in a channel the owner gave a bot, under **Discord channels** in its settings or with `/listen`, every message goes to that bot (`server.ts:297`).
3. Else, an @mention of the app or a reply to it goes to the bot the main chat answers as: the default bot (`server.ts:305`, `mainOf` at `:114`).
4. Else, the message is kept as context for the next call.

With a call, the bot gets the channel's earlier messages, up to the `earlier` setting (20), read from Discord (`earlierIn`, `server.ts:359`). Its conversation there is a session of gateways' own, apart from its own chat (`roomFor`, `server.ts:460`). `gateways_move` posts a summary in another channel and carries on there (`server.ts:403`). It's refused only where another bot answers every message (`server.ts:440`).

**What a bot keeps, and who reads it:**

| What | Whose | Where it comes back |
| --- | --- | --- |
| Memories | The bot's own (`memories.ts:24`) | Its newest are in its instructions on every turn, in every chat, its channel conversations included. `memory_search` finds the rest. |
| Team memories | Every bot's (`profile_id` null) | Every bot with team memories on reads them on every turn. A bot saves one with `memory_save` and `team: true` (`memories.ts:201`), or changes one with `replaces`. |
| Chat history | The bot's own, across all of its sessions: its own chat, its channel conversations, subagents', dreams' (`history.ts:129`) | `chat_history`, in any chat |
| Library | The bot's own, by `library_tags.profile_id` (`library.ts:212`) | `library_search`, in any chat |
| Dreams | The bot's own: each turn, in its own chat and in plugins' sessions such as channels (dreams' README, "The day") | Memories and skills, which then come back everywhere |
| Computer, soul, skills, pages, routines, subagents | The bot's own | Its own chats |

So **two bots share nothing of their own.** One bot in both channels carries the private one's talk everywhere: its memories, dreams, and history reach its answers in public.

**What passes between bots:**
- **Team memories:** one bot's save, every bot's read.
- **Messages** (`plugins/messages`): any bot the plugin is on for reaches any other (`server.ts:83`). A reply goes back to the sender's chat.
- **Chat rooms** (`plugins/chat-rooms`): bots in one room read each other.
- **Gateways' routing:** above.
- **herdr:** the bots it's on for drive the same agents on the owner's machine, and read their screens.

#### Two bots today: the holes

With a public bot, Ada, and a private one, Eve, who answers every message in `#members`:

| Path | What happens today |
| --- | --- |
| "Ada, …" in `#members` | Goes to Ada, with `#members`' last 20 messages. Ada's memories, dreams, and history now hold them. |
| "Eve, …" in `#general` | Goes to Eve, who answers in public with her memories, which hold `#members`' talk. |
| An @mention in a private channel no bot was given | Goes to the default bot. |
| Eve's `gateways_move` to a channel no bot answers every message in | Posts her summary there. |
| Eve saves or changes a team memory | Every bot reads it, Ada too. |
| Eve messages Ada, or answers Ada's message | Her words land in Ada's chat. |
| Eve and Ada in one chat room | Each reads what the other says. |
| Eve and Ada both on herdr | Eve can type into an agent whose screen Ada reads. |

### One bot behind both: what it would take

The wall would be a label, such as "members", on every session of the bot, and on everything a turn in that session makes. Every read would then filter by the label of the session it's in:
- **Core:** memories (a label column, its instructions per label, `memory_search`), chat history, the library, past sessions and titles, pills, the instructions' soul and skills, subagents' sessions (which inherit their parent's label), and routines (which label is the bot's own chat?).
- **The computer:** one home per label, which is a second computer, since a file written in private is a file read in public.
- **Every plugin that keeps something:** dreams (a night per label, and skills per label), pages, subagents, phone, herdr, and anyone else's plugin. The plugin API would carry the label in every hook and every store, which breaks it. A plugin that doesn't know the label leaks.
- **The model:** its instructions would differ by label, so it would never see one bot's whole mind. That's two bots in effect, under one name.

That's about 1,500 to 2,500 lines, spread through every part, and one missed read is a leak. Two bots get the same wall from what fxbot already keeps apart. And the private bot can take the public bot's name and face, so people in the server see one bot either way.

### The references

Read at: OpenMausBot `eb90596`, eve `9a8da11`, pi `4fcd17e`, openbot `6bd98fd`, OpenDots `521c8ce`, OpenDuet `55f1ef1`, openmuse `34007f1`, fx (libfx) `90b09cf`, fx0 `ebc177e`, durable-harness `24a8871`, agent-desktop `ae0ebde`, hex, openclaw `6d6b1a8fe`, hermes-agent `9394b567`, Discord's API docs `0a2391b`, and Grok Bot's docs on 2026-12-08.

**OpenMausBot is the closest: one bot, with a wall by audience.**
- **Its rule:** "A turn reads only inputs whose audience includes everyone who will see its answer, and writes only into its own audience" (`docs/team-cloud.md:453`). In code that's two lines: `mayRead(input, turn) = input === "team" || input === turn`, and `writesInto(turn) = turn` (`server/audience.ts:33-42`).
- **Audiences:** there are three, the team, a room, and one member. Each has a memory layer of its own, in a folder beside the bot's, never inside it (`server/audience.ts:60-67`).
- **Where the rule is checked:** in recall, session search, the recent-work brief, logs, routines, exports, and notifications (`docs/team-cloud.md:461-481`). In a turn that isn't the team's, the sandbox also mounts the team's notes and skills read-only (`:488-494`).
- **Upkeep:** memory upkeep follows the rule: "A room fewer people can see than the bot never feeds it" (`docs/memory.md:173-186`).
- **The only way up is by hand:** a signed click, "Save to team memory" (`docs/team-cloud.md:690-700`).
- **It lists its own leaks,** which are what one bot behind both has to close (`docs/team-cloud.md:1100-1140`):
  - what it keeps per bot instead of per audience
  - files a room's turn writes beside the team's notes
  - a shell that reads every conversation's folder when there's no sandbox
- **Two weak spots:**
  - On personal installs, a private chat reaches a room through session search, shown only with a chip (`docs/memory.md:399-409`).
  - Its Slack doesn't tell private channels from public ones (`docs/team-slack.md:39`).

**eve scopes memory by a key the model never sees.**
- **Each memory slot has a scope:** per caller, per tenant, or per space (a channel). The provider gets the scope's key from trusted data (`docs/memory/index.mdx:90-146`).
- **Filtering:** a null scope turns the slot off and "never falls back to a shared scope" (`:119-120`), and the key filters inside the store's query, "not after a global search" (`docs/patterns/multi-tenant-memory.md:66-67`).
- **Discord:** a space has a `visibility`, and a missing one means "not public" (`docs/channels/index.mdx:30-53`). For Discord, eve marks only direct messages and private threads private. A server's channel stays unknown, since "their messages don't say" (`packages/eve/src/public/channels/discord/audience.ts:20-38`).
- **Its own caveat:** "eve can't remove what an earlier assistant response already said … Use separate sessions when participants need hard isolation" (`docs/memory/index.mdx:381-387`).

**Grok Bot gives each bot its own memory, but warns that bots aren't a wall.**
- **Memory:** "Each Bot has its own memory" (docs.grok.com, Bots).
- **The warning:** "Your Bots aren't separated from each other", since they share one computer. "Do not use separate Bots as a security boundary" (How Grok Bot works; Approvals, security, and privacy).
- **What fxbot differs in:** each bot's computer is a container of its own, with its own home volume (`fxbot-computer-<bot>-home`, computer's README). The checklist confirms that one bot's computer can't reach the other's.

**pi's p4 design:**
- **Visibility:** workspaces form a tree, and what's above flows down. A private session hides people from above (`apps/p4/docs/target-api.md:84, 1236-1242`). Discord is one workspace per channel (`things-decisions.md:66-69`).
- **Between agents:** one agent reads another through a shared "conversations" node. That's two-way by design: "seeing the same node is the consent; hiding it cuts a session off both ways" (`:62-65`). There's no one-way read.

**openbot:**
- **Memory is per person:** "a Bot-formed memory still reaches only the Bot that formed it" (`docs/architecture.md:370-390`).
- **In a group,** each bot has its own thread over a shared transcript (`:189`).
- **Nothing per channel.**

**Nothing on this:**
- OpenDots and openmuse: one owner each.
- OpenDuet: its memory is CopilotKit Intelligence's.
- libfx: a session is one stream, with no memory.
- fx0, agent-desktop, and hex.
- durable-harness: closest is its `JournalReader`, "a read-only follower of a session's journal … never writes" (`packages/pi-world/README.md:99-102`). That's one-way reading at the level of a session.

**Discord's API docs:**
- **One app has one bot user:** the application object has one `bot` (`resources/application.mdx:26`). A second account in Discord takes a second app and token.
- **There's no private flag on a server's text channel.** Privacy is in the permission overwrites, such as a deny of View Channel for `@everyone` (`resources/channel.mdx:112`). Only private threads say so outright (`:76`).
- **A member's own overwrite applies last** (`topics/permissions.mdx:123-132`). So a second app could be shut out of a channel in Discord itself. One app can't be shut out for one bot and not the other.
- **Administrator skips every overwrite** (`:46, 147-156`).

**openclaw splits direct messages from groups, which puts a private channel on the public side.**
- **Routing:** a binding routes a channel, a server, or a role to an agent, and the most specific match wins (`src/routing/resolve-route.ts:578-594`).
  - Two agents on one token work, but "no per-agent sender identity" (`docs/concepts/multi-agent.md:274`).
  - One instance takes several Discord tokens, and its quick start suggests one bot per agent (`:198`, `:353-429`).
- **The memory rule:** MEMORY.md "only auto-loads in DM sessions; guild channels do not load it" (`docs/channels/discord/setup.md:300`; `src/agents/workspace.ts:838-859`).
  - The rule stops only the loading. `memory_search` still returns the file's hits in a channel (`extensions/memory-core/src/session-search-visibility.ts:151-155`). So a wall has to cover the tools too, not only the instructions.
- **Its Knowledge plugin is the closest to a wall:**
  - The host gives each session an audience: the owner's own chat, or the conversation, which is a partition of its own (`src/plugins/memory-audience.ts:354-381`).
  - A group reads and saves only its own partition, unless the admin grants "Can read", or "Can read and save", of the private one. There's deliberately no save-only grant (`docs/plugins/knowledge/stores-and-access.md:77-117`).
- **Between agents, reads are two-way:**
  - Session tools see every agent's sessions by default (`tools.sessions.visibility: "all"`).
  - `agentToAgent.allow` must match both sides (`src/plugin-sdk/session-visibility.ts:131-138, 209-221`).
  - Its own trust model says the default lets an agent "list, read, search, and message every agent's sessions" (`docs/gateway/security/trust-model.md:17`).
- **No privacy from Discord's permissions:** nothing reads a channel's privacy from them. A members-only channel is a "channel", like a public one.

**hermes-agent has a one-way read, but no wall by channel.**
- **One token per profile.** A shared token routes by server, channel, thread, and user, with a missing target refused rather than sent to the default (`website/docs/user-guide/multi-profile-gateways.md:834-944`).
- **Its outbound rule:** a profile sends through the shared bot only to the chats routed to it (`:946-971`).
- **The one-way read:**
  - `session_search(profile=…)` reads another profile's sessions, but only from the default profile. Any other is refused: "this profile may only search its own sessions" (`tools/session_search_tool.py:734-773`).
  - A bare session id never falls through to another profile's store (`:794-808`).
- **No wall by channel:** memory goes into every session, groups included, and a review after each turn can save from any chat (`agent/agent_init.py:1120-1167`, `agent/background_review.py`).
- **It isn't a boundary, by its own account:** "Profiles are not tenants" (`SECURITY.md:214-226`).
- **Leaks it had:**
  - One profile reading the default profile's transcripts (issue 87779).
  - The default profile's chats leaking into a named profile's store (`sessions.md:878-890`).

## 2. Key takeaways

1. **The rule, from OpenMausBot:** a turn reads only what everyone who sees its answer may see, and writes only where the same people see it. Here:
   - The private bot reads the public bot.
   - The public bot reads nothing of the private bot's.
   - Nothing moves up by itself.
2. **Two bots give the wall almost for free.** fxbot already keeps each bot's memories, chats, library, dreams, skills, and computer apart. Two bots use those walls, and the work is only the paths between bots.
   - One bot behind both is what OpenMausBot built, and its own list of leaks shows the cost: every store needs the label.
   - Grok's warning, that bots sharing a computer aren't a wall, doesn't hold here: each fxbot computer is a container with its own home.
3. **The wall must cover the tools, not only the instructions.** openclaw keeps MEMORY.md out of a channel's instructions, but its `memory_search` still finds it there. Here the public bot's tools reach nothing of the private bot's, since they're separate bots.
4. **Route by trusted data, and fail closed:**
   - The bot that answers comes from gateways' tables, never from the model.
   - A message to a private bot outside its channels goes nowhere, rather than to the default.
   - A channel whose privacy isn't known counts as private (eve).
   - Discord says nothing outright, so the guard works it out from `@everyone`'s overwrite.
5. **A one-way read is a refusal on one side,** as hermes does it: only the private bot's tools take the public bot's name, and the public bot can't be made private while it's read.
6. **A private bot writes only where its own people are.** That's hermes' outbound rule, and here it covers:
   - `gateways_move`
   - team memories
   - messages between bots
   - chat rooms
7. **One Discord app is enough.** Every reference routes several agents through one token. A second token buys only a second face in Discord, and fxbot's webhooks can give a bot its own face already.
8. **The wall can't undo the past** (eve says the same). The public bot's memories from before the wall are cleaned up by hand: the steps are in the how-to.

## 3. Implementation

### The private switch (core)

A bot's settings get a **Private** section, beside its memory settings:
- **Private:** "What it hears stays with it. It answers in chat apps only in the channels picked for it, and no other bot answers there. It saves no team memories, and other bots can't message it or share a room with it."
- **Reads:** one other bot, or none. Only a bot that isn't private can be picked: "It can read Ada's memories and her conversations in channels everyone sees, never the other way."

In core:
- **`profiles.private`** (boolean) and **`profiles.reads`** (another bot's id, or null), in migration `0027_private_bots.sql`. Turning `private` off clears `reads`. A bot that some private bot reads can't be made private.
- **Team memories:** a private bot reads them while its **Team memories** switch is on, as now, and never writes one:
  - `memory_save` is sent to it without `team`, as for a bot with team memories off (`memories.ts:170`).
  - A `replaces` or `memory_forget` that names a team memory is refused: "Eve is private, so she can't change the team's memories."
  - The owner's own team memories, in **Settings** › **Memory**, are unchanged.
- **`fx.bots`** returns `private` and `reads` with each bot, so plugins can honor them.

### Reading the public bot (core)

A private bot with **Reads: Ada** finds what Ada knows, read-only, through the tools it already has:
- **`memory_search`** also searches Ada's memories, each marked `Ada's`. Their ids can't be changed or forgotten from Eve's tools, which take only Eve's own.
- **`chat_history`** takes `of: "Ada"`, to search Ada's conversations in **shared** sessions only: those where others were there to see them, such as her channel conversations. Not her own chat with the owner, her dreams, or her subagents. `around` reads a message of those sessions and its neighbours.
- **Eve's instructions** say so in one line: "You can read Ada's memories with memory_search, marked Ada's, and her conversations in channels everyone sees with chat_history and of: "Ada". Read-only: nothing you do reaches Ada."
- **A shared session** is a plugin's session marked shared when it's made: `fx.chats.newSession(bot, { label, shared: true })`, or later with `fx.chats.share(session, on)`. `plugin_sessions.shared` holds it. Gateways marks its rooms shared.

Ada's memories come from all of her chats, her own chat with the owner included. They're already in her instructions in every public channel, so anyone there can draw them out of her. So Eve reading them shows people in `#members` nothing more than people in `#general` can get.

### The wall in gateways

A place a private bot is given is walled: it's that bot's alone.
- **A private bot answers only in its places:** the channels picked for it under **Discord channels**, and the owner's own chats with it (its channel, and the direct messages). Its name in any other channel routes nothing to it, and it's never the bot a mention falls back to: `mainOf` skips private bots in shared places.
- **Every message, or only when called** (decided, question 5). A channel picked for a private bot starts at every message, as picking a channel does today. The owner's `/mentions` there switches it to calls only, and `/listen` back, and the bot's **Discord channels** shows which, with a switch. The channel stays walled either way:
  - **Every message:** the private bot answers each one.
  - **Only when called:** it answers `@Eve …`, `Eve, …`, a mention of the app, or a reply to one of its messages. The rest is kept as context for its next call, as in any channel.
  - **Kept in gateways' `listening`,** with a new column, `every`. Today `/mentions` deletes the place's row. In a walled place it sets `every` to false and keeps the row, so the place stays the private bot's.
- **No other bot answers in its places:**
  - A message there that starts with another bot's name is the private bot's: it answers it when it answers every message there, and keeps it as context when it answers only calls.
  - The owner's `/listen` there for another bot is refused: "#members is Eve's, who is private."
  - `gateways_move` into it is refused, as it is today for a channel another bot answers every message in.
- **Walling a place ends the other bots' conversations there,** as `/fresh` does, and unmarks them shared, so no private bot reads them through `chat_history`.
- **A private bot's `gateways_move`** goes only to its own places.
- **A private bot can't be given a channel another private bot has.**
- **One private bot for each audience.** All of a private bot's channels share one memory, so they should be seen by the same people. For moderators and members, make two private bots. The how-to says so. fxbot doesn't compare who can see each channel.
- **It writes there with its own name and face** (decided, question 3): see [Discord](#discord), below. Its replies carry no `**Name:**` heading.
- **The owner sees the wall** in the private bot's **Discord channels**: "Only Eve answers here. Eve is private, so she answers nowhere else in your servers."

**The guard** (decided, question 2): a bot that isn't private answers no call in a channel that `@everyone` can't see, unless the owner picked it for that channel. The wall then follows the server's own permissions, so a new private channel, or one the owner forgot to pick, is closed until someone answers for it:
- **Discord says which channels `@everyone` can't see,** with `private: true` (see [Discord](#discord), below).
- **The first refused call by the owner** says once in that channel: "Ada isn't private, so she doesn't answer in a channel not everyone here can see. Pick her for it in her settings, or make a private bot for it."
- **Someone else's call** is kept as context, as a message that calls on no bot is now.

### Discord

**A private bot's own face in its channels** (decided, question 3). In each channel walled for it, the private bot writes through a webhook of its own, with its name and face, as each bot does in its own channel today:
- **Gateways tells the app** with a new optional method in the contract, `wall?(place, bot | null)`. It's called when a place is walled for a bot, with the bot's name, color, and face. It's called with null when the place opens again, or when the bot stops being private.
- **Discord makes the webhook** in that channel with the bot's name and face. It keeps it in a new table, `0004_walls.sql`: the channel, the bot, and the webhook's id, with its token sealed as the bot's own webhook's is. A null removes it.
- **What goes through the webhook:** `put` and `file` for that channel, with **Stop** and the cards' buttons, as in the bot's own channel.
- **Kept up to date:** a rename or a new look changes the webhook as it does the bot's own.
- **What stays the app's:**
  - Typing still shows as the app, since Discord has no typing for a webhook.
  - A command's answer, shown to one person, comes from the app.
- **A reply to the webhook's message is a call.** That matters in a channel set to calls only. Today `mentioned` checks only the app's own account (`plugins/discord/fxbot/server.ts:493`), so it also checks the webhook of a walled channel. `recent` already leaves webhooks' messages out of the earlier messages, as it does the app's.
- **A channel deleted in Discord** takes its webhook, which is made again at the bot's next message there, as its own channel's is.
- **Moving the private bot** takes these webhooks, as its own one moves.

**Visibility, for the guard** (decided, question 2):
- **What it reads:** each channel's visibility, worked out from the `@everyone` role's permissions and the channel's overwrite for `@everyone`, the role whose id is the server's.
  - Discord already sends both, in `GUILD_CREATE` and in the role and channel updates. The plugin keeps the channel objects whole, and today it keeps only roles' names.
- **What it passes:** `private: true` in `heard`'s `shared`, and in each of `sharedPlaces()`.

### Messages and chat rooms

- **Messages (0.5.0) leaves private bots out, both ways:** a private bot isn't among those another can reach, isn't listed by `messages_bots`, and gets none of the plugin's tools or instructions. A reply would carry its words to the sender, so reaching it one way isn't safe either.
- **Chat rooms don't offer a private bot,** and a room that has one when it's made private takes it out, saying so in the room.
- **herdr isn't walled:** it drives agents on the owner's machine, which the owner chose. The Private section says, when herdr is on for the bot: "herdr is on for Eve: its agents are shared with your other bots there."
- **The owner's own chats aren't walled either.** What the owner tells a bot in its own chat can reach its memories, and so whoever it talks with, as for every bot today. The public bot's memories come partly from the owner's chats with it, so the private bot reads those too.
- **An MCP server is one connection for every bot it's on for.** A server that keeps data, such as a memory server, turned on for both bots is a path between them. The how-to says to turn such a server on for one of them only.

### Moving a bot

A private bot moves with `private`. `reads` moves only when that bot is on the new fxbot by the same id, and is cleared otherwise (`move.ts:173`, `:452`).

### Setting it up

The how-to has these steps, for an owner whose one bot answers in both channels today:
1. **Make the private bot.** Its name and face are what people see in its channels. Copy the public bot's soul, if it has one. Pick its provider.
2. **Make it private,** with **Reads** set to the public bot. Turn on gateways and discord for it.
3. **Pick its channels** under **Discord channels**: the private ones. Walling them ends the public bot's conversations there.
4. **Clean up what the public bot already heard there.** The wall can't undo the past:
   - Read the public bot's memories, and forget what came from the private channel.
   - Its dreams' journal shows each memory's sources, and **Undo** takes one back.
   - Its chat history keeps those conversations: `chat_history` can still find them for it. There's no delete for a past conversation yet: see [Not in this phase](#not-in-this-phase).

### Data

Core, `packages/sdk/src/migrations/0027_private_bots.sql`:
```sql
alter table profiles add column private boolean not null default false;
alter table profiles add column reads text references profiles on delete set null check (reads <> id);
alter table plugin_sessions add column shared boolean not null default false;
```

Gateways, `0005_listening_every.sql`, for a walled place set to calls only:
```sql
alter table listening add column every boolean not null default true;
```
Its rooms and listening places already say which bot answers where. At its start, it marks its existing rooms shared.

Discord, `0004_walls.sql`: each walled channel's webhook, by channel and bot.

### Plugin API

Additions, so no line in `plugin-breaks.json`:
- **`Profile.private` and `Profile.reads`,** from `fx.bots.get` and `fx.bots.list`.
- **`fx.chats.newSession(bot, { shared })`** and **`fx.chats.share(session, on)`.**
- **Gateway contract:** `private?: boolean` in `heard`'s `shared` and in each of `sharedPlaces()`, and an optional `wall?(place, bot)`. All optional, so the contract stays version 1, and Telegram needs nothing.

### HTTP API and client

`PATCH /api/profiles/:id` takes `private` and `reads`, and refuses:
- `reads` on a bot that isn't private, or naming itself, a private bot, or no bot.
- `private` on a bot that a private bot reads.

`Profile` in `@fxbot/sdk/client` gets both fields.

### The page

- The bot's settings: the **Private** section, with the switch, **Reads**, and the herdr line.
- Gateways' **Discord channels**, in a private bot's settings: the wall's line, and each channel's switch between every message and only when called.
- A private bot shows a small lock beside its name in the sidebar, so the owner knows which one they're talking to.

### Docs

- **How-to:** a new section in "Talk with your bots on Discord", **Keep a private channel private**: the setup steps above, what the wall closes, and what it can't undo.
- **Reference:**
  - The plugin API: `private`, `reads`, `shared`, and `share`.
  - The HTTP API and the client: the two fields.
  - The gateway contract: `private`.
- **READMEs:** gateways (**Others**, the wall, and the contract's `wall` and `private`), discord (visibility, and the private bot's webhooks), messages, and chat rooms.
- **`CHANGELOG.md`:** under `## Unreleased`, with migration 0027.
- **This doc** moves to `docs/_completed/phases/` with **What the build changed**.

### Size

| Part | Lines |
| --- | --- |
| Core: migration, store, profile checks, team memories, `memory_search`, `chat_history`'s `of`, the instructions' line, `shared` and `share`, move | about 130 |
| The page: the Private section, the lock | about 50 |
| Gateways: the wall, `mainOf`, moves, walling a place, every message or only calls, marking rooms shared, the heading, the line and the switch in Discord channels | about 85 |
| Discord: visibility, for the guard | about 25 |
| Discord: the private bot's webhooks in its channels, a reply to one as a call, and moving them | about 55 |
| Messages and chat rooms | about 15 |
| **In all** | **about 360**, and the docs |

### Not in this phase

- **One bot behind both:** see [One bot behind both](#one-bot-behind-both-what-it-would-take).
- **A second Discord app on one fxbot,** so the private bot has an account of its own in Discord. In its channels it writes through webhooks with its own name and face, but typing and a command's answers are the app's.
- **Deleting a past conversation,** so what the public bot heard before the wall is gone from its history.
- **Reading more than one bot,** or a private bot reading the public bot's library.
- **Telegram groups,** which gateways doesn't answer in yet. The wall would hold there too, through the same `shared` and `private`.

## 4. Checklist

**The bound:**
- About 360 lines of code, and the docs.
- Checked on a disposable fxbot on this machine, with its own Postgres, data folder, key, and port. Discord against the stand-in from the gateways checks, with a server that has a public channel and a private one, two people, and the owner. The mock model for the wiring, and one real model for M2's reads.
- Out of scope: what's under **Not in this phase**.

**M0. The holes, recorded before any change**
- [x] On the disposable fxbot, with today's code: Ada, and Eve answering every message in `#members`. Each row of [Two bots today](#two-bots-today-the-holes) that applies, recorded as it happens.

**M1. The switch, in core**
- [x] Migration 0027 applies on a copy of a 0.14.0 database and on 0.15.0's.
- [x] `PATCH /api/profiles/:id`: each refusal above, and `private` off clears `reads`.
- [x] A private bot's `memory_save` has no `team`. A `replaces` or `memory_forget` of a team memory is refused. It still reads team memories with its switch on.
- [x] `fx.bots.get` and `fx.bots.list` return `private` and `reads`.

**M2. Reading the public bot**
- [x] Eve's `memory_search` finds Ada's memories, marked, and her own. Eve can't change or forget Ada's.
- [x] Eve's `chat_history` with `of: "Ada"` finds Ada's channel conversations, and not her own chat, dreams, or subagents. `around` reads only those.
- [x] Ada's tools find nothing of Eve's, and a bot without `reads` can't use `of`.
- [ ] With one real model: Eve, asked in `#members` what Ada told someone in `#general`, finds it with `chat_history` and says it. Not run: this machine has no model keys. The mock model's call of the same tool found it.

**M3. The wall in gateways**
- [x] Every row of the M0 table is closed, recorded with the same steps.
- [x] Walling `#members` ends Ada's conversation there and unmarks it shared.
- [x] Eve's replies in `#members` come through her webhook, with her name and face, **Stop**, and a card's buttons. Her name in `#general` routes nothing, and an @mention there goes to Ada.
- [x] Opening `#members` again, or turning Eve's switch off, removes her webhook there. A rename and a new look change it.
- [x] `/mentions` in `#members`: Eve answers `@Eve …`, `Eve, …`, a mention of the app, and a reply to her webhook's message, and keeps the rest as context. "Ada, …" there stays context. Ada still can't answer there, and `/listen` brings back every message. The switch in Eve's **Discord channels** does the same.
- [x] The guard: in a channel `@everyone` can't see, which no bot was given, a call to Ada is refused with the one line, and a call by someone else is kept as context. With Ada picked for it, she answers there.
- [x] Moving Eve to another fxbot: `private` comes, and `reads` is cleared when Ada isn't there.
- [ ] Ada's computer and Eve's: a file in one isn't in the other, and a server listening in one can't be reached from the other. Record how each tried. Not run: the computer can't be loaded as root on this machine, and nothing in this phase changed it. Each bot has had a computer of its own since the computer plugin began.

**M4. Messages and chat rooms**
- [x] Ada can't reach Eve with `messages_send`, and Eve has no messages tools. `messages_bots` leaves her out.
- [x] A new room doesn't offer Eve, and making a room's bot private takes it out.

**M5. The page and the docs**
- [x] The Private section, Reads, the herdr line, the lock, and the line in Discord channels, in Chromium, light and dark.
- [x] The docs listed above. `npm run typecheck`, `npm run build`, `npm run build-site`, and `git diff --check` pass.

**The owner checks these:**
- The setup on their own server: the private bot answers in the members' channel, the public bot doesn't, and the private one knows what the public one said.
- Cleaning up what the public bot heard before the wall.

## 5. Decisions

Decided by the owner on 2026-12-08, in the question tool:

1. **What the private bot reads of the public one:** its memories and its channel conversations (recommended). Not the public bot's newest memories in the private bot's instructions.
2. **Which channels are behind the wall:** those picked for a private bot, and every channel `@everyone` can't see, through the guard (recommended).
3. **How the private bot looks in its channels:** with its own name and face, through a webhook in each of them (not the recommended answer, which was writing as the app). About 50 lines in discord. Typing still shows as the app.
4. **The release:** 0.15.0 (recommended), on `release/0.15.0`, with core's migration 0027. Gateways and discord stay 0.1.0, since neither is released yet. Messages goes to 0.5.0. It reads `private` when fxbot gives it, so its `minFxbot` stays 0.12.0. Chat rooms stays 0.7.0, which is also unreleased.
5. **When the private bot answers in its channels** (asked the same day, after the plan): the owner picks for each channel, every message or only when called, with `/listen` and `/mentions` or the switch in its **Discord channels** (recommended). A channel picked starts at every message. About 20 lines in gateways and discord, and gateways' migration 0005.

Decided by the owner on 2026-12-09, after the first use, in the question tool:

6. **Reads takes any number of bots, private ones too** ("Any bot, private ones too"). A private bot's own conversations in its channels are shared, for the bots that read it. Nothing reads a bot back.
7. **Each bot gets a role to @mention it by** ("A role named Eve", recommended), since a webhook isn't in Discord's `@` list.
8. **The owner's design for Discord, built at once** ("Build it now", recommended): the app is plain fxbot, named and pictured by the owner in the Developer Portal ("You, in the Developer Portal", recommended), so `@fxbot` calls a channel's own bot, the one picked for it or the default. Every bot gets a role, and writes through a webhook with its own name and face, everywhere in the server, so "fxbot is typing" shows while it works and it's clear who answered. It replaces decision 3's webhook for each private bot's channel.

## What the build changed

- **Neutral words for the bots.** The plan's copy says "she" for Eve. The app, the bots' notes, and the docs say "it", and the checks named the private bot Mira, since the stand-in Discord's stranger is "eve".
- **The gateway contract takes `walls(list)`,** the whole list of walled places at each sync, as `main()` takes its bot, in place of the plan's `wall?(place, bot | null)` for each change. So an app that restarts, or missed a change, gets every wall again at the next sync, and a webhook isn't left behind. Gateways also syncs at once when a message comes from a place whose wall changed since, so a bot made private writes there as itself from its next message, not a minute later.
- **Shared conversations are reconciled at each sync:** a room in a place everyone there sees is shared, a room in a walled place or one some people can't see isn't, and a room whose place the app doesn't know now stays as it was. Rooms made before the build get their mark at the first sync, as the plan's "at its start" said.
- **A private bot's memories have no Share.** Sharing one would put what it heard behind the wall into every bot's instructions, so its memories' **Share with every bot** is gone, and `POST /api/profiles/:id/memories/:memory/share` refuses: "Mira is private, so its memories stay its own."
- **The guard skips the owner's commands,** so `/listen` there picks a bot for a hidden channel. The owner's refused call says its line once for each channel until fxbot restarts, and anyone else's is kept as context.
- **A private bot named in a place that isn't its own counts as not named,** so the message is read as one that names no one: it waits as context, or goes to the place's bot. The owner's `Mira, /listen` there still picks the place for Mira.
- **A walled place stays its private bot's while the app is off for that bot:** no one answers there, and the owner's first message there says how to turn the app on for it.
- **`offered(chat, bot)`** gets the bot, `{ id, private }`, so messages can leave a private bot's model without its tools. `offered` is new in 0.15.0, so this adds to it and breaks nothing.
- **`chat_history`'s `of`** is in the tool's schema for every bot, and dropped, with the tool view's `changed` map, for a bot that reads no one. A bot that sends it anyway is told it reads no other bot's conversations.
- **The Discord webhook is made once.** A reply and a sync could each make a wall's webhook at the same moment, so making one waits on the walls' changes, one at a time. One that Discord refuses leaves the app to write, and logs why.
- **A wall's webhook deleted in Discord** is made again at the next message, and that message goes through the new one.
- **Moving Eve takes her walls' webhooks,** which the old fxbot forgets as the file is made, so that fxbot doesn't remove them from Discord when it stops answering as her. On the new fxbot, a channel walled there for another bot keeps that bot.
- **Chat rooms take a private bot out** each minute, before each of a room's turns, and before an edit or a call, with a note in the room. An edit that still lists it leaves it out without a word, and one that adds a private bot is refused.
- **Fixed during the checks:** none in fxbot's code. The checks' own expectations missed that Discord shows a `#channel` a bot writes as a link, and that search results bold the matching words.
- **The checks,** on disposable fxbots from the work branch, each with its own Postgres, data folder, key, and port, with the mock model and the stand-in Discord, which gained @everyone's role, hidden channels, and deleting a webhook:
  - **M0,** on the code before the change: all seven rows of [Two bots today](#two-bots-today-the-holes) that a check can reach happened as the table says. herdr's row wasn't run.
  - **M1:** migration 0027, with gateways' 0005 and discord's 0004, applied on a database made by 0.14.0 and on one made by 0.15.0 before the change, and both plugins loaded again. Each refusal of `PATCH /api/profiles/:id`, and the memory tools' refusals and views, as listed.
  - **M2 to M4:** 77 checks, all passed, of the rows closed, the wall, calls only, the guard, the webhooks, moving Mira with her walls to a second fxbot, messages, and chat rooms.
  - **M5:** the page in Chromium, desktop and phone, light and dark: the Private section, Reads offering only bots that aren't private, the herdr line from a stand-in plugin named herdr, the locks in the sidebar, Share gone from a private bot's memories, Ada's refusal shown in her section, the line and the **Every message** switch in Mira's **Discord channels**, Ada's channels without Mira's, and Mira's face reaching her webhook, then changing with a new look. No page errors.
  - **Not run:** a real model (no keys here), the computers (not loaded as root), a card's buttons through the webhook (the same `put` as **Stop**, which ran), and the owner's own server.
- **Size:** about 700 lines of code, against the plan's 360, and 80 of docs. Where it grew:
  - Core: 204, against 130, with the profile checks, the tool views, and `chat_history`'s reads.
  - The page: 80, against 50.
  - Gateways: 213, against 85, with the walls' sync, the shared marks, the move's rules, and the route's refusals.
  - Discord: 151, against 80, with the webhooks' life: made, renamed, given a new face, deleted, made again, and moved.
  - Messages and chat rooms: 51, against 15, with taking a bot out of its rooms.

### After the first use (2026-12-09)

What the owner's first private bots showed, and decisions 6 to 8, built the same day:

- **A private bot answered as the bot it reads.** Bots were never told their own name, so one that read another's memories, full of "I'm …", took that name. Every bot's instructions now start with "Your name is Mira.", and the Reads note says the memories it reads are theirs, and who it is.
- **Reads is a list** (core's migration 0028, `reads text[]`), with a switch for each other bot in the Private section, a private bot with a line on what reading it means. Each private bot keeps the bot it read. `memory_search` marks each read bot's memories with its name, `chat_history`'s `of` takes any of their names, and a bot deleted leaves every list. A bot another reads can now be made private.
- **A private bot's own conversations in its channels are shared,** so a bot that reads it finds them with `chat_history`. Another bot's conversation there still ends when the channel is picked, and is unmarked.
- **Discord, the owner's way** (discord's migration 0005):
  - **Each bot writes as itself in every channel** of the servers, through one webhook for each channel, each message with the bot's name and the face of its own channel's webhook, on Discord's CDN, by the hash Discord gives when the face is set. A private bot's webhook in its channel became that channel's. A message with no bot, such as a note or a command's answer, is the app's.
  - **Each bot has a role** in each of the app's servers, named after it, mentionable, granting nothing, and given to no one: an @mention of it, or a reply to what the bot wrote, calls that bot (`called`). An @mention of the app calls the channel's own bot. Roles take Manage Roles, which the install link doesn't ask for: the link stays as it was, the Gateways tab asks for it, and the plugin tries again at the next role change in the server or 10 minutes on. A role someone deletes is made again, a rename renames it, and a bot that goes loses it. Moving a bot takes its roles.
  - **The app keeps its own name and face,** set by the owner in the Developer Portal, and no longer wears the default bot's. Typing shows as the app everywhere, since Discord has none for a webhook.
  - **The app's name and face are its bot user's,** on the Developer Portal's **Bot** page (Username and Icon), not General Information's, which the owner changed first and which shows only when adding the app to a server. The guide said General Information, and now says the Bot page. A new name there reaches the Gateways tab's status at once (`USER_UPDATE`), not only at the next connect. The version before set the bot user's avatar to the default bot's face, so an app that ran it keeps that face until the owner sets an icon there.
  - **A bot's own channel's webhook that someone deleted is made again** when its place is next set, as a server channel's already was. Before, Discord's "Unknown Webhook" stopped the bot's place there for good, and with it the face its messages in other channels take from that webhook. The owner's first default bot showed it, once the app could see its channel again.
  - **No name heads a bot's messages** in the servers' channels, since each comes with the bot's own name. The direct messages still head each with its bot's name.
  - **A card closes through the channel's webhook** when the app can't edit it, since it was written as the bot.
- **The gateway contract** adds `voices`, `put`'s and `file`'s `as`, and `heard`'s `shared.called`, and drops `main` and `walls`, which only Discord used. Gateways is unreleased, so nothing breaks.
- **The checks,** on disposable fxbots from the work branch, with the mock model and the stand-in Discord, which gained roles, a webhook's own name and face for each message, its face's hash, and Discord's refusal to edit another's message:
  - **Migrations:** 0028 and discord's 0005 on a database the code before them made, with Mira walled in a hidden channel: her reads kept as a list, the wall's webhook became the channel's, its token sealed again, and her messages there went through it with her own name, and her face once the page drew it, through two restarts. 10 checks, all passed.
  - **Discord and Reads:** 96 checks, all passed: the earlier ones, with what changed, and Reads for two bots, a private one too, each bot told its name, the roles asked for and then made, a call by role and by a reply, typing as the app, a role and a webhook deleted in Discord made again, a rename, and moving Mira with her role.
  - **The page:** 23 checks, all passed, in Chromium, desktop and phone, light and dark: the Reads switches, Ada made private while Mira reads her, and Mira's face from the page reaching her messages in a server channel, then changing with a new look. No page errors.
  - **Not run:** a real model, the owner's own server, Discord's real roles and CDN, and a card closed through a channel's webhook.

### Fixes before the release (2026-12-09)

From the release review. Each was checked on throwaway fxbots with the mock model, which shows the wiring, not a real model.

- **Only a reader's model requests are rewritten for chat_history.** Its view always dropped `of`, so every model request of every bot was read and written again, images and all. chat_history's own definition is now the plain one, and a private bot that reads others gets `of` and their names added: a tool view can `add` fields now, beside `drop`.
  - Checked by hand: a request with nothing to change goes to the provider as it was given, and a reader's gets `of` beside the fields it had.
  - Checked on a throwaway fxbot: a plain bot's chat_history has no `of`. Mira's has it, naming Ada, and her call with `of` reaches the tool, though the tool libfx was given doesn't list it.
- **While Discord's Public Bot is on, the app answers only in the owner's own servers.** It took messages and made the bots' roles in every server it was in. While Public Bot is on, Discord now takes messages from others, makes roles, and lists channels to pick only in servers the owner made. With it off, as the how-to says to set it, every server the app is in counts. The status still says to turn Public Bot off, and the how-to says what happens until then.
  - Found while checking: the roles came only at the next minute's sync after pairing, since they're fitted before the owner is known. They're fitted again as soon as the owner is.
  - Checked against the stand-in Discord, Public Bot on, in the owner's server and a stranger's: the roles come in the owner's only. A call in the stranger's server gets no answer and reaches no model, and its channels aren't offered to pick. The owner's server answers as before.

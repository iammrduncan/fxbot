# Chat rooms v2: a room is a bot chat with several bots, and its calls work like one

A room looks and works like a bot's own chat, with several bots in it. A room's call works like a call with one bot.

- **The same chat:**
  - **Replies:** each one shows its thinking, its tool calls with their views from plugins, cards, and folds, under the bot's face and name.
  - **What the owner sent:** files, skill chips, and plugins' tags.
  - **Around the chat:** pills with their plugin's icon, summaries, Copy and Retry, older messages loading as you scroll up, and the chat's own scroller.
- **The same box:** `@` to tag, plus `$` for a skill, files to attach, drafts kept, **Make the box tall**, Stop, `/compact`, and the controls plugins put beside the paperclip.
- **A message while a bot answers** joins that bot's turn when it's meant for it, as in a bot's own chat.
- **Who answers** gains a third choice: **Only when tagged**.
- **A side panel,** as a bot's chat has: a **Room** tab with the room's bots, memories, and settings, then a tab for each bot with its own panel parts, such as its computer and subagents.
- **Plugins' places reach a room:** what a plugin puts in a bot chat's header, above its box, beside its paperclip, or in its panel shows in a room too, when the plugin says it works there. The room twins go.
- **The vault in a room:** in a turn the owner's own message started, a bot can use the vault and ask with a secure form, shown in the room.
- **A room's call:** "Let me check." before a tool, no answer said over the owner while they're still talking, the goodbye at the end of the lead's turn, the call room opened beside the room, and a check that phone is on for each bot.

Status: planned on 2026-11-27 at the owner's word, refreshed on 2026-12-19 with its [open questions](#5-open-questions) decided the same day, not built.
- **fxbot:** a bot's chat and a room were compared feature by feature on 2026-11-27 at `2baf293`, and again on 2026-12-19 at `release/0.17.0`'s `76d8cb3`, from the code, read-only. Lines below are `76d8cb3`'s.
- **References:** each one in the [research directive](../research-directive.md) with a repository was cloned and searched on 2026-11-27, and pulled and searched again on 2026-12-19, OpenMausBot and OpenBot most closely. OpenClaw and Hermes were read too.
- **Products:** text and voice products were read on 2026-11-27, and again on 2026-12-19 for what changed (dated below).
- Nothing of it has run.

## What the owner asked

- "chat rooms should really support and look like individual bot chats just with multiple bots... It shoul support all features of main bot threads too (pills, side bars, skills, etc...)" (2026-11-27)
- On a room call: "I did a room call and it was better. but when I said by it didn't hang up like a single bot call does. Go ahead and plan out the phase for better room-multibot-calls and chat-room-like-bot-chats..." (2026-11-27)
- On 2026-12-19: "fully update and plan out the chatrooms v2 phase", with the four choices in [section 5](#5-open-questions).

## 0. Core or plugin

**The chat-rooms and phone plugins, with small additions to what core gives plugins.**
- **A room stays chat-rooms':** its own timeline of messages, its bots' sessions, who answers, tags, memories, and start-overs.
- **A room call stays phone's.**
- **Core already draws a bot's chat.** It gives plugins the parts it's built from, rather than plugins copying them, as the conventions ask ([Core or plugin](../../CONVENTIONS.md#core-or-plugin)).
  - **What's given today:** `ui.Reply` and `applyLine`, enough for a turn's steps. Phone's call chat already draws a session with them.
  - **What isn't yet:** the timeline, the box, the panel, and places that know a room.

**What core adds,** each additive, so no line in `plugin-breaks.json`:
- **`ui.Thread`,** the chat's timeline, taking turns from several bots. Each turn may name its bot, and a speaker's face and name show where the speaker changes.
- **`ui.ChatBox`,** the chat's box, taken out of `app.tsx` as a component: skills, files, drafts, tall, Stop, the composer places, and the format bar. A plugin gives it the skills, a draft key, and what sending does, and may put its own box in it, as the `@` box.
- **`ui.SidePanel`,** one frame for every side panel: resizable on a computer, a sheet on a phone. It replaces the three copies core has today. Plus **`ui.BotParts`,** the parts plugins put in a bot's panel, for one bot.
- **Places in a room:** a plugin's `header`, `chat`, `composer`, or `botPanel` part says it works in a room with `{ room: true }`. In a room it gets `{ bot, room }`, `room` being `{ id, name, members, sessions }`.
- **A route with `beside` may open beside another,** so a call room opens beside its room.
- **The owner's words in a plugin's session:** `fx.chats.send` with `owner: true` and `session`. The turn it starts is the owner's, as a tool's `offered` and the hooks see it. Chat rooms marks the turns the owner's message started, so the vault works there.
- **The drawing parts** behind those: `Said`, `TurnReply`, `Files`, `Handoff`, `CopyButton`, `Fold`, and `PillEntry`, exported for the plugins that need them.

**No migration in core, and no server change.** Chat rooms adds a migration of its own.

## 1. Research

### fxbot today

#### Built since 2026-11-27

- **The room call's goodbye works:**
  - The room call's note ends with the goodbye line, `roomCallNote = roomNote + sidekick + byeNote` (`plugins/phone/fxbot/call.ts:114-117`, `15c14f8`). It tells whichever bot answers, not only the lead.
  - `phone_hang_up` hangs up only after the owner's latest words match a list of goodbye words (`byeWords`, `call.ts:68-72`; the check at `plugins/phone/fxbot/server.ts:705`). Bob had hung up on the owner's first "How's it going?" over SIP on 2026-11-27.
  - In a room, the call ends once that bot's reply is saved and said: `hangUpAfter` sets `goodbyeBot` (`call.ts:588-594`), and the line waits up to 30 seconds for the words to finish. The 60-second fallback stays.
  - Quiet never ends a call (`call.ts:561-571`, `3736651`).
- **"Still working on it."** plays on a room call too, when the room is busy for 20 seconds with nothing said (`call.ts:567`). **"One moment."** plays after 3 seconds, in the lead's voice (`call.ts:514`).
- **Call me for a room:** the room's call menu has it, through the default carrier (phone `page.jsx:141`, `server.ts:737-753`). It's untried on a real call.
- **The call room has the room's summary, memories, and computer,** and a late subagent report goes to the room (chat-rooms `server.ts:136-140, 191-198, 248-252, 328`).
- **Chat rooms 0.7.0** (`57ba631`, `2ae8dcc`, `4009268`, `8e0909c`):
  - It refuses private bots, and removes one made private, with a note.
  - It leaves out a bot switched off.
  - It moves a room with the only bot in it.
  - It offers its tools only in rooms.

#### Still missing in a room

- **Replies are text only.** A reply uses only its turn's `text_delta` and `turn_end` lines (chat-rooms `server.ts:482-495`). So no thinking, tool calls, plugin tool views, cards, or folds reach the room.
  - **Text across a tool call** is joined with nothing between (`reply += line.delta`, 486): "Let me check.The build…". Phone splits sentences only at a space after the punctuation (`call.ts:151`), so a room call says both as one.
- **Nothing links a room message to the turn that wrote it.**
  - Each bot has its own session in a room (`sessions`: `room`, `bot`, `session`, `cursor`, `seen`; `0001_rooms.sql:7-8`).
  - The turn's id is made at `server.ts:440`, but `say()` doesn't keep it (219-224, 513).
  - A start-over deletes the sessions' rows (551, 599).
- **The room's stream** (`/rooms/:id/stream`, 864-881) sends the whole room on every connect, with no cursor. Each reply event is its whole text so far (487-488). The whole room goes again on Edit (782), and when a private bot is removed (731).
- **The box** is chat-rooms' own ProseMirror box (`composer.jsx`).
  - The post route takes text only (`server.ts:833`).
  - It has no `$` skills or chips, files, drafts, tall, or composer places.
  - `/` lists only `/fresh` (`composer.jsx:40`).
- **Around it:**
  - There's no side panel or library (`RoomScreen`, `page.jsx:464-569`). So the computer's and subagents' panel parts never show in a room.
  - Core draws its places only in a bot's chat: `header` at `app.tsx:944`, `chat` at 1013, `composer` at 1058, and `botPanel` at `bot-panel.tsx:54`.
  - Three plugins add a room twin through chat-rooms' slots:
    - phone's `RoomCall`, `RoomTalkBar`, and `RoomCallBar` (phone `page.jsx:730-732`);
    - the computer's `RoomComputer` (computer `page.jsx:816`);
    - permissions' `RoomCards` (permissions `page.jsx:398`).
  - Subagents' panel and its working bar, and the vault's form cards, show only in a bot's own chat.
  - The sidebar entry has no preview, pin, or menu (chat-rooms `page.jsx:155-164`). A bot's has all three.
- **The timeline:**
  - The owner's bubbles have no files, skill chips, or plugins' `said` tags (`page.jsx:433-444`).
  - There's no Copy, and Retry only puts a failed send back in the box (`composer.jsx:121-124`).
  - Pills are drawn again without their plugin's icon (`page.jsx:411-427`).
  - Everything loads at once, with no paging.
  - A message sent while a bot is answering replaces the queue (`queues.set`, `server.ts:633`). The answering bot reads it only in a later turn.
- **No vault in a room.** The vault's tools are offered only in the owner's turns, and its `trusted` starts at `routines, phone` (vault `server.ts:66`). Every room turn is chat-rooms' (`from: ["chat-rooms"]`), so no vault tool or form comes up in a room. That was decided for the vault on 2026-12-17, because a room's turn can start from another bot's message ([vault](../_completed/phases/vault.md#5-open-questions), decision 6).
- **A bot's Past sessions** lists its room sessions as "Chat rooms" (`bot-panel.tsx:122-123`). The owner can open one and write in it, and chat-rooms ignores those turns (`server.ts:484`). It's the one place a room turn's thinking and tools can be seen today.

#### A room call against a one-bot call

- **The call can't see turns.** A one-bot call reads the bot's session (`read()`, `call.ts:478`). A room call follows the room's events (`rooms.on`, 445-448), which carry replies' text but no turns or tools. So:
  - no "Let me check." in code before a tool, only the room note asking each bot to say it;
  - the goodbye waits for the reply to be saved, not the turn's end.
- **Answers aren't held** while the owner is still talking (`!o.room`, `call.ts:287`).
- **Phone may be off** for one of the room's bots. The room branch of `begin()` (`server.ts:461-475`) doesn't check `fx.bots.on`, so that bot gets no call note and can't hang up.
- **The call's chat beside** is phone's plain-text copy of the call room (phone `page.jsx:607-697`), read from chat-rooms' stream route.
- **Call me for a room** has no **Open the call's chat**: `/calls/live` sends `open` only for a call with a session (`server.ts:772`), and a room call has none (489).
- **The summary** is asked once (`server.ts:275-294`), where a one-bot call asks twice (252-256).
- **Already alike:**
  - each bot's voice (`room.ts:87-93`);
  - cut-in (`call.ts:295-308, 504-509`);
  - the thinking level;
  - the pill after;
  - the bar's subagents;
  - the recap of what came before.

#### What core has, and gives

- **A bot's chat** is `Chat`, `app.tsx:685-1115`.
  - Its box is the form at 1034-1108, about 75 lines, plus about 75 lines of state and handlers (689-705, 784-803, 862-895, 963-968).
  - Paging, 20 turns at a time, and scroll anchoring live in `Chat` (714-746), not in `Thread`.
- **`Thread`** (`app.tsx:1217-1280`, 64 lines) takes one `name` and `color` for the whole thread. There's no speaker for each turn.
  - Since 2026-11-27, a turn's steps fold under one line, "Bob is working…" (`steps.tsx:21-93`, `2ca82c2`), and `Said` takes `via` (`app.tsx:1144`).
- **The drawing parts:**
  - These are in `app.tsx`: `Said` (1139-1157), `TurnReply` (1185-1209), `Files` (1284-1323), `Handoff` (1326-1353), and `CopyButton` (1356-1373), with `JoinedMessages` (1162-1182) and the bubble colors (1123-1135).
  - `PillEntry` and `Fold` are already in `fold.tsx` (14-65).
- **The side panel's frame is copied three times:** `BotPanel` (`bot-panel.tsx:47-90`), `BesidePanel` (`beside.tsx:48-83`), and the dock (`dock.tsx:27-64`, new since 2026-11-27).
- **Beside** still refuses a route with `beside` (`beside.tsx:29, 53`), and the docs say it "never opens beside another" (`plugin-api.md:346`).
- **The page API** (`plugins.tsx`):
  - `setup(app)` at 187-208 has `route`, `sidebar`, `nav`, `composer`, `toolView`, `settings`, `botSettings`, `botPanel`, `libraryItem`, `chat`, `header`, `box`, `fold`, `said`, `mention`, `codeBlock`, and `slot`.
  - `ui` (106-131) has the shadcn parts, `Streamdown`, `Header`, `Blob`, `PluginIcon`, `Reply`, `ModelField`, `ThinkingField`, `useReorder`, and the format bar.
  - None of the parts above is in `ui`, and neither is the skill picker or `Place`.
- **The SDK already does much of a room's box:**
  - **Skills:** core attaches a `$name` skill to a message for each bot that has it, in a plugin's session too (`skills.invoked`, `index.ts:1370`; `skills.ts:242-246`). So a room's `$skill` reaches each bot it wakes that has it, with no new code.
  - **Files:** `fx.chats.send` takes up to 8 (`index.ts:1297`), as base64 `data`, and keeps them in the bot's library, tagged to the session.
  - **Steering:** a plugin's message with `steer` joins the running turn in its session (1384-1402). One with an image waits instead.
  - **`/fresh` and `/compact`** run only in a bot's own chat (1320-1325), so a room's `/compact` is chat-rooms' own.
  - **Stop:** a room stops a bot's turn with `fx.chats.cancel(bot, session)` (`plugin-api.ts:214`).
  - **Lines:** a session's stream carries `turn_start`, `turn_resume`, `user_message`, `text_delta`, `reasoning_delta`, `tool_start`, `tool_end`, `turn_end`, and `pill` (`types.ts:474-505`). `applyLine` folds them into turns, and joins text across a tool call with a blank line (`client.ts:446`).
  - **Whose turn:** `offered(chat, bot, turn)` gets `turn.from`, none for the owner's own (`index.ts:417-423`). `owner: true` is the owner's own words, but only in the bot's own chat (`index.ts:298-305`).

### The references

- **OpenMausBot** (`milind-soni/OpenMausBot`, read at `54ab8e3` on 2026-11-27 and at `b6acc9fb6` on 2026-12-19) does most of this phase, and is the one to follow:
  - **A group is drawn with the one-bot chat's rows** (`src/components/GroupView.tsx` 196-330):
    - tools through the one-bot chat's `ToolActivity` (`RoomToolChip`, 89-112);
    - runs folded in `ActivityRun`;
    - the one `Composer` as its box (`bot-access/RoomComposer.tsx` 8-12), with the call bar above it.
    - Each row carries `from: { botId, name, color }`.
    - A new cluster starts when the speaker changes (line 244), under a label with the face, the name in the bot's color, and "→" whoever it's addressed to (`RoomClusterLabel.tsx` 42-68).
    - A tool run gets no label of its own when the same bot's words follow it (220, 229).
  - **Who answers is a room setting** (`src/lib/room-responder.ts`): the lead, everyone, only when mentioned, or Auto. Auto is a small classifier with a 0.6 floor, falling back to the lead (`server/decider/room-routing.ts` 5, 88-98). Its 1.5 s limit is a default since `d7ece5d3b` (2026-12-07), 5 s on Workers AI.
  - **Speakers take turns, and the room says so:** "Queued · waiting for {name} ({position} of {of})" (`server/room-queue.ts`; `en.json:6107`).
  - **A message typed while a bot speaks** reaches that bot only if it names it, or names no one and the bot leads (`server/room-steer-addressee.ts` 11-19). Since `fa0d6f24d` (2026-12-12), the room says why a steer stayed queued: it was for another bot, the turn ended, or the engine can't take a message mid-turn.
  - **Room calls** are now in `GroupCallBody.tsx`:
    - half-duplex, each reply in its bot's voice (2-3);
    - a cut-in empties the queue and stops the room's turn (171-184);
    - a tool's spoken line is said while no reply has come (381-387);
    - hanging up is the button only (415-421, 480). A room call still has no spoken goodbye: "Rooms don't speak yet" (`docs/voice-mode.md:113`).
  - **One-bot live calls** hang up only when the owner's whole utterance asks, "hang up" or "end the call", perhaps with "okay", "bye", or "thanks" (`server/live-call.ts` 213-231). Then one goodbye, and the line closes 4 s later (`GOODBYE_MS`, `live-call-controller.ts:28`). The idle hang-up waits while the bot works (474-480).
  - **Since 2026-12-03:**
    - calls run in a slim bar over the chat, with the chat in view (`TurnsCallBar.tsx`, `0dc408a86`);
    - the pause that ends the owner's turn is a setting, 1.7 s by default (`5afa39662`);
    - bots may tag each other for 6 hops, up from 3 (`1d420c6c5`);
    - a bot may leave a quiet reaction instead of a reply (`353e60b9a`).
- **OpenBot** (`CopilotKit/openbot`, at `4fcb0fdd` on 2026-12-19) moved the same way since 2026-11-27:
  - group lines draw each tool call as a one-bot chat does (`BotTurnSteps` over `ToolRow`, `turn-steps.tsx` 117-200, `aaffb662`);
  - a group uses the one-bot `MessageScroller` and `Composer` (`4346b870`).
  - In shared conversations, a bot answers only when @named. Only the person who asked can Stop or approve, and a queued line says "Waiting for its turn".
  - Its face and name are on every line, not clustered. Voice is one bot's only.
  - OpenDuet, openmuse, and OpenDots are now OpenBot skins, no longer kept.
- **eve** (`vercel/eve`, at `4075e918`):
  - A bot that passes leaves no trace (`status: "deferred"`).
  - A reply posts only if nothing came after what the bot read (`reply` with `after`).
  - Since 2026-11-27, its board skill says to answer `no_reply` when another agent only acknowledges, "so two agents don't keep answering each other".
- **Pi** (`earendil-works/pi`, at `f7244729b`) matches a bot's name anywhere, but not as a possessive ("Pi's"). In its voice room only a mention interrupts. Its new p4 Chat mode has several people and one agent.
- **fx0 and Pi** fold tool runs. Questions and approvals never fold. fx groups live tool calls into one row (`5ad761e54`).
- **Hex** records a meeting as separate tracks, and merges a speaker's lines within 3 s in its transcript. It has added speaker diarization since, and nothing on agents.
- **Grok Bot** (its docs are now at docs.grok.com):
  - In groups, "the participating Bots decide who should respond"; @ or Reply picks one, and a direct message "can redirect the current turn".
  - "Voice chat works with one Bot at a time, not in group chats."
  - It keeps approvals, drafts, and bot-to-bot messages out of groups.
- **Hermes** (`NousResearch/hermes-agent`, at `db233300`):
  - A group is answered by everyone, the lead, who hands work on ("Ada gave this to Linus"), or auto, a cheap model call that falls back to everyone.
  - It caps a group at 6 members, 3 rounds, and 10 messages, with Continue.
  - In voice, one agent says "Checking that now." once at a tool's start or after 0.7 s, then "Still working on it." after 4 s, at most every 10 s. A strict stop phrase, as the whole utterance, hangs up.
- **OpenClaw** (`openclaw/openclaw`, at `c982a0c41`; its broadcast groups are marked experimental, `docs/channels/broadcast-groups.md`):
  - Several agents answer one message, each in its own session. Mention gating picks the mentioned ones, and all of them when no one is mentioned.
  - Up to 4 rounds and 32 turns follow. In each later round, an agent gets a digest of the others' final replies, 4,000 characters each and 16,000 in all, and answers only with something new (108-128).
  - Tool calls aren't shared. A call asks "Hello? Are you still there?" before it hangs up on silence, and a running consult pauses the idle timer (`b683a4a04`, 2026-12-16).
- **Nothing on rooms** in durable-harness, agent-browser, agent-desktop, or herdr.

### Products

- **Several agents in one conversation:**
  - **ChatGPT's group chats are retired.** Since 2026-07-09 no one can create or join one, and existing ones stay readable ([OpenAI help](https://help.openai.com/en/articles/12703475-group-chats), read 2026-12-19). Copilot Groups has one assistant with several people.
  - **Most groups answer only when tagged:**
    - Teams' agents with their own identity join chats and channels, are @mentioned, and stream their replies there (Microsoft's December 2026 post, 2026-12-04).
    - Open WebUI's channels answer only on an @mention, and draw a model's tool calls and reasoning as in a one-model chat. A model reads the 50 latest messages, each labeled with its author ([docs](https://docs.openwebui.com/features/channels/)).
    - Google's team minis are invited to a Chat space and @mentioned (2026-12-09).
    - OpenClaw and OpenBot, above, do the same.
  - **Claude in Slack group DMs** reads every top-level message and may reply without a mention (Anthropic's changelog, beta, 2026-10-02).
  - **A model picking the speaker:** LobeHub, AutoGen's selector, and Microsoft Agent Framework let a supervisor model pick each speaker. That costs a request and a wait each turn. Models are poor at it:
    - GPT-4o is near chance at telling who's addressed, with only about 20% of turns naming anyone (Inoue, 2025).
    - Eight models failed, with no examples, at deciding whether to speak at each pause ("Speak or Stay Silent", arXiv 2603.11409, revised 2026-11-24).
  - **What the next agent sees:** Microsoft Agent Framework filters "function calls, function results, approval payloads" out before passing a turn on, so bots see each other's words, not their tools. OpenClaw shares final replies only.
  - **A message sent while an agent works:** Replit steers it into the running turn by default, and Queue is a setting; a shortcut sends one the other way ([docs](https://docs.replit.com/features/agent/steer-and-queue-messages.md), read 2026-12-19).
  - **Drawing a group with one-agent parts:**
    - assistant-ui's Speaker Identity draws each turn under a badge, a name, and a detail such as the model.
    - MUI X Chat groups a run of one author's messages, with the face on the first only.
- **Voice:**
  - Pipecat, LiveKit Agents, ElevenLabs, Vapi, and Retell hand on with a deliberate tool, `transfer_to_agent(agent, reason)` or the like. Retell's transfer keeps the call and the transcript, and the new agent speaks in its own voice.
  - **Ending a call:**
    - Vapi warns against ending a call on a bare "bye". Since 2026-11-16 it always says the message before a transfer or hang-up in full, and since 2026-12-14 new assistants get an end-call tool ([what's new](https://docs.vapi.ai/whats-new), read 2026-12-19).
    - LiveKit and Retell wait for the goodbye to finish speaking before cutting the line.
    - Several check in on silence, and pause the timer while the agent works.
  - **One voice, or several:**
    - ElevenLabs' multi-voice is still one agent switching voices by tag, with an event for each switch since 2026-11-30, and up to 30 fillers since 2026-11-23 (its changelog).
    - OpenAI's GPT-Live fixes a session's voice at startup. Vapi and Retell can't yet put it in a hand-off between agents.
    - Google says Gemini Live keeps talking through tool calls, with no stock "let me look that up" (2026-12-16, its own post).
  - **None puts several voiced agents with real tools on one live call,** answering in turn. fxbot's room call already does. The nearest found, ZEGOCLOUD's group voice with several characters, has a set speaking order and no tools.
  - A speech-to-speech model can't change voice after its first audio (OpenAI Agents SDK), so room calls stay text in the middle, as they are.

## 2. Key takeaways

1. **Draw a room with the bot chat's own parts,** each turn under its speaker, with the face and name only where the speaker changes. OpenMausBot and OpenBot both moved to this, and assistant-ui and MUI X draw groups the same way. A separate, simpler room view is what this phase removes.
2. **The room's table stays the timeline;** each bot message gains its turn's lines.
   - Notes, summaries, pills, and plugins' messages live only in the room's table. So making the room a set of sessions that core shows would cost more for the same result.
   - Chat rooms already opens one reader for each turn. It keeps every line of it now, not only the text.
3. **Bots see each other's words, not their tools,** as now, and as Agent Framework and OpenClaw do. Only the page shows a bot's tools.
4. **Core gives the parts, plugins compose them.** `Thread`, the box, the panel, and places that work in a room know nothing of rooms beyond a `room` prop.
   - A part shows in a room only when its plugin says so, since one written for a bot's own chat would show the lead's own-chat state there, such as soul's meeting card or phone's one-bot bar.
   - `room` has the shape the twins already read: `{ id, name, members }`, plus each bot's room session.
5. **Hanging up is built:** the bot says goodbye and uses `phone_hang_up`, which works only after the owner's goodbye words. No reference voices a goodbye on a call with several agents. What's left is the room call seeing turns.
6. **A room call needs the room's turns:** which bot's turn is running, its tools, and its end. That gives "Let me check." in code, held answers, and the goodbye at the turn's end.
7. **Who answers stays the owner's setting.** No model picks the speaker, given the cost and how poor models are at it. **Only when tagged** is the default nearly everywhere else, so it's offered as a third choice.
8. **A message meant for the bot that's answering joins its turn,** as in a bot's own chat, OpenMausBot's rule, and Replit's default. One meant for another bot waits its turn.
9. **The owner's words count as the owner's in a room too.** A turn the owner's message started is theirs. One another bot's tag started isn't. So the vault can work in a room without opening it to a bot's tag.

## 3. Implementation

### Core: the parts a room composes

- **`ui.Thread`,** in a new `thread.tsx`, with the parts it draws, so `plugins.tsx` can export them with no import cycle with `app.tsx`:
  - It takes `turns` and an optional `who(turn)` that gives a turn's bot `{ id, name, color, shape }`. Where the speaker changes, the turn's reply shows that bot's face and name in its color, and its steps fold under "Ada is working…". With no `who`, it's a bot's chat, as now.
  - A turn with no text draws no bubble, so a reply after another bot's is just the reply.
  - Paging and scroll anchoring move into it from `Chat` (714-746): `older()` loads the next page as you scroll up.
- **`ui.ChatBox`** (`app.tsx:1034-1108` and its state, as a component of its own, which the bot's chat uses too):
  - It takes `skills` (a list, or how to get one), a draft key, `onSend(text, files)`, `running` with `onStop`, a placeholder, `stuck` (why it can't send), and an optional `box` (chat-rooms' `@` box).
  - It brings the `$` list and skill chips, attachments by picker, paste, and drop, drafts, **Make the box tall**, Stop, the format bar, and the composer places.
  - `useSkillPicker` takes a skills source in place of one bot's id (`skill-picker.tsx:25, 38`).
- **`ui.SidePanel` and `ui.BotParts`:**
  - **`ui.SidePanel`** is the one frame `BotPanel`, `BesidePanel`, and the dock all use: resizable on a computer, a sheet on a phone.
  - **`ui.BotParts`** draws every plugin's `botPanel` part for one bot.
- **Places in a room:**
  - `app.header`, `app.chat`, `app.composer`, and `app.botPanel` take `{ room: true }`. A part registered with it shows in a room. One without it doesn't.
  - In a room, the part gets `bot`, the room's lead or the bot it's about, and `room`, `{ id, name, members, sessions }`. `sessions` maps each bot to its room session.
  - **`ui.Place`** draws a place's parts, so a plugin's page can put them where they go.
- **Beside:** `beside.tsx`'s two refusals of a route with `beside` go, so a call room opens beside its room. The plugin API page's "never opens beside another" goes with them.
- **The owner's words in a plugin's session:**
  - `fx.chats.send(bot, { session, owner: true, text, files, messageId, label })` sends the owner's own words to one of the plugin's sessions.
  - The turn is the owner's: `turn.from` is empty, and `turn.start` has no `from`. The page doesn't show it in the bot's own chat.
  - As in a bot's own chat, it joins a turn running in that session when the turn takes messages. Joining doesn't make the turn the owner's: a turn the plugin started stays the plugin's.
  - Today `owner` refuses `session` (`index.ts:302`).
- **The drawing parts on `ui`:** `Said`, `TurnReply`, `Files`, `Handoff`, `CopyButton`, `Fold`, and `PillEntry`.

### Chat rooms 0.8.0: a room drawn as a chat

- **Each message's turn** (`migrations/0007_turns.sql`):
  - A bot message gains its `session`, its turn's `turn` (messageId), and `lines` (jsonb): the turn's stream lines, with each run of `text_delta` and `reasoning_delta` merged into one.
  - Lines past 256 KB in a turn keep their tool's name and lose its output.
  - Older messages keep their text, and show as now.
- **The stream:**
  - The running turn's lines go to the page as they come, as `{ type: "line", bot, line }` events. The page folds them with `applyLine`, and draws a message's kept lines the same way.
  - It takes a `cursor`, the last message id seen. A reconnect sends what's new, and the running turn's lines so far.
  - `GET /rooms/:id/messages?before=` gives the page before it, 20 messages at a time.
- **The page:**
  - It uses `ui.Thread`, with `who` naming each message's bot. The owner's message starts a turn. Each bot's reply after it is a turn of its own, with no text.
  - Notes and plugins' pills draw as pills, with their plugin's icon. A summary draws as a `Handoff`.
  - Copy copies a reply. Retry on a reply that failed asks that bot again.
  - The queue line, such as "Mr Robot is next", stays above the box.
- **The box:**
  - It's `ui.ChatBox`, with chat-rooms' `@` box inside it.
  - **Skills:** the `$` list has every skill any of the room's bots has. A picked skill goes as `$name` in the text, and core gives it to each bot it wakes that has it.
  - **Files:** the post route takes files, and passes them to each bot it wakes, with `fx.chats.send`.
  - **Drafts** are kept by room.
  - **`/`** lists `/fresh` and a new `/compact`, which summarizes the room with its last messages word for word and starts over from it at once, as idle compaction does.
  - **Stop** stops the running turn and empties the queue.
- **Who answers:** `untagged` gains `tagged`, **Only when tagged**. A message that tags no one then gets no answer, and the room says so once above the box. New rooms still start with the lead.
- **A message while a bot answers:**
  - It goes to that bot at once, with `owner: true`, if it tags that bot, or tags no one and that bot leads, and joins its running turn. Every turn chat-rooms starts takes messages (`steer`), so it can.
  - Otherwise it waits in the queue. The room says why, as OpenMausBot does: "Waiting for Ada to finish".
  - One with an image waits too, since an image can't join a turn.
- **Turns the owner's message started** go with `owner: true`. Those are the lead's, everyone's, or each bot the owner tagged. A turn a bot's tag started goes as chat-rooms', as now.
- **The side panel,** `ui.SidePanel` with tabs:
  - **Room:** the bots, with each one's line and **Remove**, **+ Add a bot**, the room's memories, and its settings (who answers, the reply limit). It takes the place of the Memories and Edit dialogs.
  - **One tab for each bot,** with that bot's `ui.BotParts`, such as its computer and its subagents.
- **The sidebar entry** gains the last message's start, a pin, and a menu with **Rename**, **Settings**, and **Delete**.
- **Pills from core:** a `pill` line in one of the room's sessions, from `fx.chats.pill` on that session, puts the pill in the room.

### The plugins' parts in a room

Each part below registers with `{ room: true }`, reads `room` when it's there, and loses its room twin. Each plugin raises its `minFxbot` to the release these parts ship in.
- **Phone:** `CallMenu` in the header calls the room, and `TalkBar` and `CallBar` show the room's call. `RoomCall`, `RoomTalkBar`, and `RoomCallBar` go.
- **Computer:** its header part has the room's computer switch, and `ComputerButton` opens the room's computer. `BotScreen` shows in each bot's tab. `RoomComputer` goes.
- **Permissions:** `Cards` shows the cards of the room's sessions above the box. `RoomCards` goes. `ModeButton` stays a bot's own.
- **Subagents:** `Panel` shows in each bot's tab, and `Working` shows the runs a room session started (`room_session`).
- **Vault:** `Cards` shows the forms the room's sessions asked for. Its tools need no change: a room turn the owner's message started has an empty `from`, as its `offered` wants.

### Phone: a room's call like a bot's

- **Turns in a room call:** chat-rooms' events carry each turn's lines, so a room call follows its turns as a one-bot call does:
  - **"Let me check."** when a tool starts with nothing said.
  - **The goodbye** hangs up at the end of the goodbye bot's turn, once its words have played.
- **Answers are held** while the owner is mid-words, as on a one-bot call: `!o.room` goes.
- **When a call starts,** it checks that phone is on for each of the room's bots. If one is off, the call says which, and that bot isn't on it.
- **The call's chat beside** is the call room itself, opened beside the room. Phone's own copy goes.
- **Call me for a room** gets **Open the call's chat**, to the call room.
- **The summary** is asked again once if it doesn't come, as on a one-bot call.

### What the owner sees

- **In a room:** the same chat as a bot's, with each reply under its bot's face and name, its thinking and tools folded, and the same box. The panel on the right has the room, then each bot.
- **Each plugin's parts** show in rooms: the computer's button beside the paperclip, permissions' cards and the vault's forms above the box, and phone's call menu in the header.
- **Asking in the middle:** "@Ada, also check the logs" while Ada answers reaches Ada's turn at once. "@Bob, you next" waits until she's done.
- **On a room's call:** "Let me check." before a tool, "Still working on it." during one, and no answer over the owner. "Okay, bye" gets one goodbye from the bot that answers, then the call ends.

### Docs, when it's built

- **[Talk with several bots in a room](../../packages/website/src/content/docs/docs/how-to/talk-in-a-room.md):**
  - the chat, the box, and the panel;
  - who answers, with **Only when tagged**;
  - asking in the middle, and `/compact`;
  - the vault in a room;
  - calls.
- **[The plugin API reference](../../packages/website/src/content/docs/sdk/reference/plugin-api.md):**
  - `ui.Thread`, `ui.ChatBox`, `ui.SidePanel`, `ui.BotParts`, `ui.Place`, and the drawing parts;
  - `{ room: true }` and `room` on places;
  - a beside route opening beside;
  - `owner` with `session`.
- **The READMEs:** chat-rooms', phone's, the vault's, and those of each plugin whose room twin goes.
- **`CHANGELOG.md`:** under `## Unreleased`, chat-rooms' migration and each plugin's new `minFxbot`.
- **The README's Phases:** this entry, and this doc's "What the build changed". The vault's phase doc gets a line under its decision 6.

### Size

| Part | Lines |
| --- | --- |
| Core: `thread.tsx`'s parts moved out of `app.tsx` (about 230), plus speakers, turns with no text, and paging (about 70 new) | about 300 |
| Core: `ChatBox` moved out of `Chat` (about 150), plus its props (about 30 new) | about 180 |
| Core: one `SidePanel` frame for three (about 50 fewer), `BotParts`, `Place`, places in a room, beside | about 60 new |
| Core: `owner` in a plugin's session | about 20 |
| Chat rooms: turns and lines, the stream's cursor and pages, files and skills, `/compact`, steering, Only when tagged, owner turns | about 280 |
| Chat rooms: the page on core's parts, the panel, the sidebar entry | about 260 new, with about 300 of its own copies gone |
| Phone: following room turns, held answers, the checks, beside, Open the call's chat, the summary's retry | about 115 new, with about 150 of its room copies gone |
| Computer, permissions, subagents, vault: their parts in a room | about 20 each |
| Docs: the pages above | about 200 |

**What it costs an owner:**
- **Without chat rooms:** nothing. Core's parts move, and the page does what it did.
- **With it:** each bot reply keeps its turn's lines, at most 256 KB, and the room's stream sends them as they come. No timer and no request is added.

### Not in this phase

- **A model that picks who answers:** OpenMausBot's and Hermes's Auto. Who answers stays the owner's setting.
- **Rounds of bots answering each other's replies** from a digest, as OpenClaw does. Tags and the reply limit already let bots hand work on.
- **Quiet reactions** in place of a reply, as OpenMausBot has.
- **Each bot answering in its own part of the screen:** that's comparing, not a conversation.
- **Bots reading each other's tool calls.**
- **A room session in a bot's Past sessions opening its room.** It opens as a session the owner can write in, which chat-rooms ignores, as today.
- **A full-duplex room call** with a speech-to-speech model.
- **Approvals by voice:** they stay on the screen.

## 4. Checklist

**The bound:**
- **Size:** about 900 lines of new code in core and the plugins, about 380 moved out of `app.tsx`, about 500 removed, and the docs.
- **Where it's checked:** on a disposable check fxbot on another port, in Chromium, desktop light and phone dark, with two mock bots and the fake voices.
  - Don't let a headless browser save the time zone (block `PATCH /api/settings`).
  - Mock-model checks show the wiring only. The real checks are on dev, with the owner's OK.
- **Out of scope:** the list above.

**M1. Core's parts,** each checked in a bot's chat first, unchanged
- [ ] `thread.tsx` holds `Thread` and its parts. A bot's chat looks and pages as before.
- [ ] `ui.Thread` with `who`: a face and name where the speaker changes, and none between one bot's turns. Without `who`, a bot's chat as now.
- [ ] `ui.ChatBox` in a bot's chat: skills, files, drafts, tall, Stop, the format bar, and the composer places, as before.
- [ ] `ui.SidePanel` frames the bot's panel, beside, and the dock, each as before on a computer and a phone.
- [ ] A part with `{ room: true }` shows in a room with `{ bot, room }`. One without it doesn't.
- [ ] A beside route opens beside one.
- [ ] `owner: true` with `session`: the turn's `from` is empty, a tool offered only in the owner's turns is sent, and it doesn't show in the bot's own chat. Without `owner`, the same message's turn is the plugin's.
- [ ] An owner's message to a session with a plugin's turn running joins it, and that turn's `from` stays the plugin's.
- [ ] Each is in `plugin-api.ts` and the plugin API page, "Since" the release it ships in. Nothing breaks, so `plugin-breaks.json` gets no line.
- [ ] `npm run typecheck` and `npm run build` pass.

**M2. Chat rooms 0.8.0**
- [ ] A reply shows its thinking and tools, a plugin's tool view, and a card, folded under the bot's face and name. Text across a tool call has its break.
- [ ] A message's kept lines draw after a reload, and messages from before 0.8.0 still show as text.
- [ ] A reconnect mid-turn sends what's new and the running turn's lines so far. Older messages load as you scroll up.
- [ ] The owner's message with a file and a `$skill`: each woken bot gets the file, and the skill if it has it.
- [ ] Drafts kept, tall, Stop, `@` chips, `/fresh`, and `/compact`.
- [ ] Who answers: **Only when tagged** answers a tagged message only, and says so once for an untagged one.
- [ ] A message tagging the bot that's answering joins its turn. One tagging another waits, and the room says why. One with an image waits.
- [ ] A turn the owner's message started has an empty `from`. One a bot's tag started is chat-rooms'.
- [ ] The panel: the Room tab with bots, memories, and settings, and each bot's tab with its parts.
- [ ] The sidebar's preview, pin, and menu.
- [ ] A pill from a plugin, and one from `fx.chats.pill` on a room session, each with its plugin's icon.

**M3. The plugins' parts in a room**
- [ ] Phone's call menu and bars, the computer's switch, button, and screen, permissions' cards, subagents' panel and runs, and the vault's forms all show in a room, with their room twins gone.
- [ ] Soul's meeting card and permissions' mode button don't show in a room.
- [ ] A vault form asked in a turn the owner's message started shows in the room, and filling it carries on that bot's turn there. In a turn a bot's tag started, the vault's tools aren't sent.
- [ ] Each plugin's `minFxbot` is raised, and `scripts/check-plugins.mjs` passes.

**M4. A room's call,** on the check fxbot with the fake voices and the mock model
- [ ] "Let me check." when a tool starts with nothing said, and "Still working on it." during one.
- [ ] No answer over the owner mid-words.
- [ ] "Okay, bye": the goodbye plays, then the call ends at that turn's end, well within the 60 s fallback. "How's it going?" doesn't end it.
- [ ] A bot phone is off for: the call says so, and that bot isn't on it.
- [ ] The call room opens beside the room, from the app and from Call me.
- [ ] The summary is asked again once.

**M5. On dev, with the owner's OK**
- [ ] A room with two of the owner's bots, on their real models: replies with their tools, a file and a skill, a message joining a running turn, and a vault form. The owner's to try too.
- [ ] A real room call: the goodbye, the quick word, and no answer over the owner. The owner's to try too.
- [ ] **Call me for a room** on the owner's phone line. The owner's to try.

**M6. The docs**
- [ ] The pages listed above, and this doc's build notes.
- [ ] `npm run build-site` and `git diff --check` pass, and the new files get a look.

**M7. The repo and dev**
- [ ] `npm run typecheck`, `npm run build`, and each plugin's `page.js` rebuilt and committed.
- [ ] Core, chat-rooms, phone, and the other plugins committed each on its own on the open release branch.
- [ ] Dev updated: each plugin's files landed in one write with no turn or call running, the API restarted, each plugin's `loaded` line seen, and `npm run build` for web pairing.

## 5. Open questions

Decided by the owner on 2026-12-19, in the question tool:

1. **Who answers a plain message:** a third choice, **Only when tagged**, beside the lead and everyone. New rooms still start with the lead. *Not chosen:* no change, or **Only when tagged** as the default for new rooms.
2. **A message while a bot answers:** it joins that bot's running turn if it tags that bot, or tags no one and that bot leads, as OpenMausBot does. Otherwise it waits in the queue. *Not chosen:* always waiting, as now, or always joining the running turn.
3. **The vault in a room:** in a turn the owner's own message started, with the form shown in the room. A turn another bot's tag started never gets it. This changes the vault's decision 6 of 2026-12-17 for rooms, with a small core addition. *Not chosen:* keeping rooms out.
4. **The side panel:** a **Room** tab, then a tab for each bot. *Not chosen:* one list, with a folded section for each bot.

Settled since the plan was written:
- **A `$skill` in a room** goes to each bot it wakes that has it: core already attaches a skill that way, in a plugin's session too.
- **Hanging up** is the bot's, from the note, and works only after the owner's goodbye words: built in Phone 0.2.0 on 2026-11-27 (`1efab93`), and on the owner's calls since ([Phone v3](../_completed/phases/phone-v3.md)). No call ends on quiet.

import type { Sql } from "postgres";
import type { LibraryItem, Memory, Profile, Upload } from "./types.ts";

// What a plugin's server code gets. A plugin's `server` module exports one function, which fxbot calls with this API
// when the plugin loads, and which may return a cleanup for when it unloads. Plugin authors import these types from
// `@fxbot/sdk`; the import is types only, so Node erases it.

// A hook's event. A handler changes the event's fields in place, and the next handler sees the change.
export type HookEvents = {
  /** Before a message runs: change `text` and `files`, or answer `{ handled: true }` and no turn runs. */
  message: { bot: string; session: string; text: string; files: Upload[]; from?: string; asked?: string };
  /** Each time a chat opens: add, change, or remove entries. */
  instructions: { bot: string; session: string; instructions: string[] };
  /** Before every tool call: change `input`, or answer `{ block: reason }`, which the model gets as a failed call, or
   * `{ wait }`, for what takes longer than a hook may. `callId` holds across a restart, and `safe` is the tool's own word
   * that it only reads, or writes the bot's own notes. `label` is the session's, from `newSession`, or null. Since 0.9.0. */
  "tool.before": { bot: string; session: string; label: string | null; messageId: string; callId: string; tool: string; description: string; input: unknown; safe: boolean };
  /** After it: change `result`, or answer `{ wait }`, for what takes longer than a hook may. A call that failed has
   * `error` instead. `callId` and `safe` are as before the call. Since 0.16.0. */
  "tool.after": { bot: string; session: string; label: string | null; messageId: string; callId: string; tool: string; description: string; input: unknown; safe: boolean; result?: unknown; error?: string };
  /** Once libfx accepts the prompt, or in a bot's own chat, when a turn it waited behind ends. Only observes. */
  "turn.start": { bot: string; session: string; messageId: string; text: string; from?: string; asked?: string };
  /** When the turn ends, with its reply, or `error` when it failed, or `cancelled` when it was stopped. Only observes. */
  "turn.end": { bot: string; session: string; messageId: string; text: string; reply: string; error?: string; cancelled?: boolean; from?: string; asked?: string };
  /** An item left the library, for every bot. It reaches every running plugin, and only observes. Since 0.7.0. */
  "library.removed": { id: string };
  /** The plugin's settings changed. */
  settings: { settings: Record<string, string> };
  /** A plugin that needs this one was added, updated, or removed: the ones that need it now. */
  dependents: { dependents: Dependent[] };
  /** A bot is moving to another fxbot: put what the plugin keeps for it in `parts`, by name. A part is JSON, or, for a
   * big one such as a folder, a function that answers a stream of its bytes, called once the file reaches it. Runs once
   * for every running plugin, on or off for the bot. Since 0.15.0. */
  "bot.export": { bot: string; parts: Record<string, unknown> };
  /** A bot arrived from another fxbot with the parts this plugin put there, each read by calling it: JSON, or a stream
   * for a part that was one, read before the next. Replace what the plugin holds for the bot, so an import that failed
   * partway can run again. Its memories and messages have new ids here: `memories` and `messages` map old to new. In a
   * `preview`, the JSON parts can be read, a stream can't, and nothing is written: push to `problems` what would stop
   * the import, such as a missing setup, and to `notes` what the owner should know, in a short sentence each.
   * Since 0.15.0. */
  "bot.import": {
    bot: string;
    parts: Record<string, () => Promise<unknown>>;
    memories: Map<number, number>;
    messages: Map<number, number>;
    preview?: boolean;
    problems: string[];
    notes: string[];
  };
  /** Each event in fxbot's stream, as it happens, for a plugin that watches, such as the console: libfx's own, and
   * what plugins log and emit. Only observes, and never changes the event. A bot's events reach only the plugins on
   * for it. With no plugin listening, fxbot makes none. Since 0.16.0. */
  event: FxbotEvent;
};

/** An event in fxbot's stream. `source` is where it comes from: libfx's for a bot's chats, named by the first part of
 * their type (`turn`, `step`, `model`, `tool`, `permission`, `wait`, `mcp`, `delegation`, `journal`), and
 * `plugin.<name>` for a plugin's: its `log` lines, what it `emit`s, and its model requests through `fx.models.ask` and
 * `fx.providers.fetch`. A `model.end` and a plugin's `model.request` carry `usage`, `ms`, `firstMs` (to the first
 * output), and `speed`: output tokens a second as the provider's server timed them (`server`, from a reply's
 * `time_info`, which Cerebras sends), and as fxbot saw them arrive (`wall`). Since 0.16.0. */
export type FxbotEvent = {
  /** In order, from 1 at each start of fxbot. */
  id: number;
  /** Milliseconds since the epoch. */
  at: number;
  source: string;
  type: string;
  bot: string | null;
  session: string | null;
  data: Record<string, unknown>;
};
// A message hook handles the message, or starts the bot's own chat over from a summary that answers `ask`, and then the
// message goes to the new chat.
// A tool.before hook's `wait` runs after every hook, with no time limit but the call's own, on the final input. It answers
// `{ block: reason }`, or nothing, and the call runs.
// A tool.after hook's `wait` runs after every hook, on a call that didn't fail, with the result as the hooks left it. It
// answers `{ result }`, the result the model reads, or nothing, and the result stands; the next wait sees what it
// answered. One that throws fails the call with its message, so a broken check never lets a result through. Since 0.16.0.
export type HookAnswers = {
  message: { handled: true } | { startOver: { ask: string } };
  "tool.before": { block: string } | { wait: (call: { input: unknown }) => Promise<{ block: string } | void> };
  "tool.after": { wait: (call: { result: unknown }) => Promise<{ result: unknown } | void> };
};
export type Hook<E extends keyof HookEvents> = (event: HookEvents[E]) => unknown;

// A tool for bots, named `<plugin>_<name>` when they see it. `bot` and `session` are the chat's that called it,
// `label` the session's, from `newSession`, or null in a bot's own chat, and `messageId` the message whose turn it's in.
export type PluginTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** Running a call twice is harmless, so a call cut off by a crash runs again. */
  idempotent: boolean;
  /** It only reads, or writes the bot's own notes, and reaches nothing outside. Since 0.6.0. */
  safe?: boolean;
  /** Whether bots are offered it in a chat: "own", a bot's own chat with the owner, the name of the plugin that started
   * the session, such as "chat-rooms", or "past", a session the owner opened again from the bot's past sessions: one of
   * the bot's own chats that ended, or a plugin's session while the owner's turn runs there, which reaches no place of the
   * plugin's. A tool that works only in some chats says which, so a bot's model isn't sent it anywhere else. Left out,
   * it's offered in every chat. Since 0.15.0: an older fxbot offers it everywhere. `bot` is the bot the chat is for, with
   * whether it's private, so a tool that passes things between bots can leave a private one out.
   * `turn`, since 0.17.0, is who the chat's running turn is from: `from` lists the plugins whose messages started it or
   * joined it, such as "gateways" for someone in a chat app's channel, and is empty when only the owner's did, in the
   * app or through a chat app's direct messages. In a plugin's own session where fxbot doesn't follow each turn, as in
   * routines' runs, it's that plugin. It's left out when fxbot doesn't know, as for a turn picked up again after a
   * restart, and in a bot's own chat between turns, so a tool only for the owner's turns says no then. An older fxbot
   * never gives it. */
  offered?: (chat: string, bot: { id: string; private: boolean }, turn?: { from: string[] }) => boolean;
  execute: (input: any, call: { bot: string; session: string; label: string | null; messageId: string; signal: AbortSignal }) => unknown;
};

// A plugin that needs this one, with what it asked of it: its block under `needs` in its plugin.json. `api` is what it
// provides, or null while it isn't running.
export type Dependent = { name: string; version: string; needs: Record<string, unknown>; api: Record<string, unknown> | null };

// A route under `/api/plugins/<plugin>/`, such as `/rooms/:id`. `params` holds the named parts.
export type PluginRoute = (request: Request, params: Record<string, string>) => Response | Promise<Response>;

// A WebSocket the page opened to one of the plugin's sockets. Binary messages come as a Buffer, text as a string.
export type PluginSocket = {
  send(data: string | Uint8Array): void;
  close(code?: number, reason?: string): void;
  onmessage: ((data: Buffer | string) => void) | null;
  onclose: (() => void) | null;
  /** Bytes queued to send and not yet sent, for flow control. */
  readonly bufferedAmount: number;
};
// A socket under `/api/plugins/<plugin>/`, such as `/desktop/:bot`, with the request that opened it.
export type PluginSocketHandler = (socket: PluginSocket, request: Request, params: Record<string, string>) => unknown;

/** How a job the machine does as root went: asked and not taken yet, working, done, or failed and why. For
 * `computer-exit`, since 0.15.0, `said` is the last lines it printed, as it goes, and `at` when it ended. */
export type MachineJob = { state: "asked" | "working" | "done" | "failed"; error?: string; said?: string[]; at?: string };
/** Where the computers reach the internet from, as the computer's setup script's `--exit` sets it: `config` is a
 * WireGuard file's text, `node` a Tailscale exit node, and `dns` up to three addresses, comma-separated. Since 0.15.0. */
export type ComputerExit =
  | { way: "wireguard"; config: string; dns?: string }
  | { way: "tailscale"; node: string; loginServer?: string; dns?: string }
  | { way: "isolated"; dns?: string }
  | { way: "off" | "show" };
/** The machine's fxbot command, in an install made by setup.sh, for the computer plugin: `computer` sets up its engine,
 * and `computer-exit`, since 0.15.0, sets the computers' exit. */
export type PluginMachine = {
  ask(job: "computer"): void;
  ask(job: "computer-exit", exit: ComputerExit): void;
  /** How the job went, or null when it was never asked for. */
  status(job: "computer" | "computer-exit"): MachineJob | null;
};

export type PluginApi = {
  /** The plugin's name, its id in fxbot. */
  name: string;
  on<E extends keyof HookEvents>(event: E, handler: Hook<E>): void;
  tool(tool: PluginTool): void;
  route(method: string, path: string, handler: PluginRoute): void;
  /** A WebSocket at `/api/plugins/<plugin><path>`, for a two-way stream a route can't carry. */
  socket(path: string, handler: PluginSocketHandler): void;
  /** Postgres, in the plugin's own schema, `plugin_<name>`, which its migrations made. */
  sql: Sql;
  /** Its settings, with secrets opened. Kept up to date in place. */
  settings: Record<string, string>;
  /** Sets some of its settings, as the owner does in Plugins: "" goes back to the default. Its settings hook runs. For a
   * setting that came with a bot from another fxbot, such as a chat app's token. Since 0.15.0. */
  configure(values: Record<string, string>): Promise<void>;
  bots: {
    list(): Promise<Profile[]>;
    get(id: string): Promise<Profile>;
    /** Whether this plugin is on for the bot. Since 0.6.0. */
    on(id: string): boolean;
  };
  chats: {
    /** A session of the plugin's own for a bot, on its current provider. `label` names it, up to 80 characters, and
     * each of its tool calls gets it. Since 0.9.0. `effort` is the thinking level its turns ask for, such as `high`, in
     * place of the bot's: the model's nearest lower level when it doesn't offer that one. Since 0.10.0. `shared`, since
     * 0.15.0, marks it as a conversation others were there to see, such as one in a chat app's channel everyone sees:
     * a private bot that reads this bot reads it with chat_history. */
    newSession(bot: string, options?: { label?: string; effort?: string; shared?: boolean }): Promise<string>;
    /** Marks one of the plugin's sessions as shared, or not, as `newSession` does. Since 0.15.0. */
    share(session: string, on: boolean): Promise<void>;
    /** A summary of one of the plugin's sessions, for a session of its own that goes on from it, as /compact gives a
     * bot's own chat one: a heading that says what it covers, the summary, the last messages word for word, and a line
     * that it's for reference. `keep` is what it keeps above all, up to 4,000 characters, as words after /compact say.
     * With `idle`, it's written as idle compaction writes one, by the model the owner picked for that, if any. With
     * `minTokens`, it's null for a session whose text is shorter, at 4 bytes a token, as idle compaction measures. It
     * can take 2 minutes. Since 0.19.0. */
    summary(bot: string, session: string, options?: { keep?: string; idle?: boolean; minTokens?: number }): Promise<string | null>;
    /** A message, as the owner's are sent, marked as the plugin's. Without `session`, it goes to the bot's own chat.
     * `shown` is what the chat shows of it, when that isn't `text`, which the model gets, and `label` who it says it's
     * from, in place of the plugin. With `steer`, a message to the own chat joins a turn that's running, and answers
     * that turn's id as `joined`, and its own turn takes messages the same way. One with an image waits instead. Since 0.6.0.
     * Since 0.9.0, `steer` works the same in a session of the plugin's own.
     * `asked` is the owner's own words this message carries on, which the plugin quotes from a chat of theirs, such as
     * what they asked the bot that sent it. Hooks get it with the message and its turn. Since 0.7.0.
     * `effort` is the thinking level of the turn the message starts, such as `low`, in place of the session's or the
     * bot's; a turn it joins keeps its own. Since 0.12.0.
     * With `owner`, the message is the owner's own, which the plugin brings from somewhere else, such as a chat app: it
     * goes to the bot's own chat, shows as theirs with "via <label>", or the plugin's name without `label`, and hooks,
     * /fresh, /compact, joining a running turn, and `ownerSaid` treat it as theirs. The bot reads the label after the
     * time the message was sent. It takes only `text`, `files`, `messageId`, and `label`. Since 0.15.0. */
    send(bot: string, message: { text: string; shown?: string; label?: string; steer?: boolean; files?: Upload[]; session?: string; messageId?: string; asked?: string; effort?: string; owner?: boolean }): Promise<{ messageId: string; sessionId: string; joined?: string }>;
    /** A session's lines as NDJSON, from `cursor` on, then each new one. Without `session`, since 0.15.0, the bot's own
     * chat, as the app follows it: it ends with a `moved` line when the chat starts over, and at once when the bot has
     * no chat yet. */
    stream(bot: string, session?: string, cursor?: number): Promise<ReadableStream<Uint8Array>>;
    /** The cursor of the newest line in the bot's own chat, or in one of the plugin's sessions, 0 for none, so a stream
     * can start after it. Since 0.15.0. */
    end(bot: string, session?: string): Promise<number>;
    /** The app's Stop: stops the turn running in the bot's own chat, whoever started it. A message that hadn't joined it
     * runs next. Since 0.15.0. */
    stop(bot: string): Promise<void>;
    /** A pill in the middle of the bot's own chat, or of one of the plugin's sessions, after its newest turn: `label`, up
     * to 80 characters, is its words, `text`, up to 8,000, what it holds, and `open` a path in the app it opens beside
     * the chat, such as `/phone/calls/14`. Without `open`, it unfolds to show its text. With `inContext`, the model gets
     * its text ahead of the chat's next turn, once, and it's in the chat's history from then on, as messages are. The
     * bot's `chat_history` finds it. Since 0.12.0. */
    pill(bot: string, pill: { label: string; text?: string; open?: string; inContext?: boolean; session?: string }): Promise<{ id: number }>;
    /** The owner's newest messages in the bot's own chat, oldest first: no plugin's, and no other bot's. Since 0.6.0. */
    ownerSaid(bot: string, limit: number): Promise<string[]>;
    /** Stops the turn running in one of the plugin's own sessions, if one runs: it ends `cancelled`. With no session,
     * the one running in the bot's own chat, if this plugin started it. Since 0.6.0. */
    cancel(bot: string, session?: string): Promise<void>;
  };
  models: {
    /** One tool-free request, on the bot's provider and model unless `provider` and `model` name others. It answers the
     * text, and throws on a failure or after `timeoutMs`, 60 seconds by default. Keys stay on the server. Since 0.6.0.
     * `effort` is the thinking level, such as `low`, lowered to one the model offers, as a bot's is; on a server that
     * speaks Chat Completions, it's the request's `reasoning_effort`. Left out, or empty, the model's own default runs.
     * `maxOutputTokens` is the most it may write, reasoning included, on such a server. Both since 0.16.0. */
    ask(bot: string, request: { instructions: string; text: string; provider?: string; model?: string; effort?: string; maxOutputTokens?: number; timeoutMs?: number }): Promise<string>;
  };
  /** The providers the owner added, and requests to them with their keys, which stay on the server. A plugin brings
   * entries of its own to the Add provider page with `providers` in its plugin.json: catalog entries with
   * `models: "none"`, such as a voice service. Since 0.12.0. */
  providers: {
    /** Each provider added, with no key: its id, the catalog entry it came from (`kind`), its name, the entry's, and the
     * address it was added with, if it has one. */
    list(): Promise<{ id: string; kind: string; name: string; label: string; baseUrl: string | null }[]>;
    /** A request to one of the provider's own addresses (its base URL's, its key check's, or its entry's `hosts`), with
     * its key or sign-in added as its entry says. A ChatGPT or Grok plan has no API for it. */
    fetch(id: string, url: string, init?: RequestInit): Promise<Response>;
    /** A WebSocket to one of the provider's own addresses, opened with its key in the headers, once it's open. */
    socket(id: string, url: string, protocols?: string | string[]): Promise<WebSocket>;
  };
  /** The added plugins that need this one, each with its block for this one, and what it provides. */
  dependents(): Dependent[];
  /** Offers an object to the plugins that need this one: they get it with fx.need, and this one reads theirs in
   * fx.dependents(). Since 0.5.0. */
  provide(api: Record<string, unknown>): void;
  /** What a plugin named under this one's needs provides, or null while it isn't running. Read it at each use: an
   * update or a reload replaces it. Since 0.5.0. */
  need<T = Record<string, unknown>>(name: string): T | null;
  library: {
    /** An item's bytes, if it is tagged for the bot. */
    read(bot: string, id: string): Promise<{ name: string; type: string; bytes: Buffer }>;
    /** Saves to the bot's library, tagged for the chat, through the library's checks: an image, UTF-8 text, or, since 0.10.0,
     * a PDF, whose text fxbot reads. */
    save(item: { bot: string; session: string; name: string; type: string; bytes: Buffer }): Promise<LibraryItem>;
    /** Changes a document a bot made, in place: its id and tags stay, this chat gets a tag, and it comes to the top. It
     * refuses an image, an upload (a bot's document the owner sends becomes one), an item not tagged for the bot, one
     * another bot holds too, and text another item holds. Since 0.7.0. */
    replace(item: { bot: string; session: string; id: string; name: string; type: string; bytes: Buffer }): Promise<LibraryItem>;
    /** The items saved in one chat of the bot, newest first. Since 0.6.0. */
    list(bot: string, session: string): Promise<LibraryItem[]>;
  };
  skills: {
    /** The files of the skill the bot sees by that name, besides SKILL.md. None when it has no such skill. */
    files(bot: string, name: string): { path: string; text: string }[];
    /** The skills this plugin gives one bot, in place of those it gave before, each a SKILL.md's name, description,
     * and body. They reach the bot's catalog, its skill tool, and its / list while the plugin is on for it, and go when
     * the plugin unloads, so the plugin keeps them and sets them again in its setup. Since 0.5.0. */
    set(bot: string, skills: { name: string; description: string; instructions: string }[]): void;
  };
  /** The bots' memories, kept as the bot's own, as its memory tools keep them. Since 0.5.0. */
  memories: {
    /** One of the bot's memories, or null when it has none by that id. */
    get(bot: string, id: string): Promise<Memory | null>;
    /** Saves a memory as the bot's, as memory_save does: with `replaces`, that memory's text changes. `existed`: the
     * same text was saved already. `merged`: the replaced memory now said what another did, so it went into that one. */
    save(bot: string, memory: { text: string; replaces?: string }): Promise<{ memory: Memory; existed: boolean; merged: boolean }>;
    /** Deletes one. A missing one throws with status 404. */
    remove(bot: string, id: string): Promise<void>;
  };
  /** The owner's time zone, such as Europe/Berlin: Settings › General's, or the machine's. Read it at each use. Since 0.6.0. */
  timeZone(): string;
  /** Idle compaction's setting, from Settings › General: `idleMinutes` a chat sits idle before it's compacted, 0 when
   * it's off, and the model that writes a summary, `provider` and `model`, or "" for each bot's own. Read it at each
   * use. Since 0.10.0. `minTokens`, since 0.11.0, is how long a chat must be before it's compacted, in tokens at 4 bytes
   * of text each. */
  compaction(): Promise<{ idleMinutes: number; minTokens: number; provider: string; model: string }>;
  /** The machine's fxbot command, for a job only root can do; null in a checkout, which has none. */
  machine: PluginMachine | null;
  /** Values the plugin makes itself, such as keys of its own, sealed beside its settings and never shown. `get` answers
   * null for a name it never set, and `set` with null removes one. A name is up to 64 letters, digits, `.`, `_`, or
   * `-`, and a value up to 64 KiB. Since 0.8.0. */
  secrets: { get(name: string): Promise<string | null>; set(name: string, value: string | null): Promise<void> };
  /** The server's own address on its machine, such as `http://127.0.0.1:8787`, for requests to fxbot's own API. Since 0.8.0. */
  localUrl: string;
  /** Writes to the plugin's log, which shows on its row in Plugins, and in the event stream. */
  log(...parts: unknown[]): void;
  /** Puts an event in fxbot's stream, from `plugin.<name>`: a `type` of up to 64 letters, digits, `.`, `_`, or `-`,
   * and JSON `data` up to 16 KiB, whose `bot` and `session`, if it names them, are the event's. Nothing happens while
   * no plugin listens. Since 0.16.0. */
  emit(type: string, data?: Record<string, unknown>): void;
  /** Aborts when the plugin unloads. */
  signal: AbortSignal;
};

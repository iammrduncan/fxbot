import type { FxAgentTool, FxResumeTurn, FxSessionPromptInput, FxTurn } from "libfx";
import { createArchives } from "./archive.ts";
import type { ToolView } from "./bot-tools.ts";
import { createEmbeddings, type EmbeddingSettings } from "./embeddings.ts";
import { compactAsk, compactCommand, createHistory, freshAsk, freshCommand, idleAsk, listed, sentLine, summarize, switchAsk, unstamped, when } from "./history.ts";
import { createLibrary, pdf } from "./library.ts";
import { createMcp } from "./mcp.ts";
import { createMemories } from "./memories.ts";
import { createPast } from "./past.ts";
import { createMove, type MoveProgress } from "./move.ts";
import { began } from "./move-sessions.ts";
import type { PluginMachine } from "./plugin-api.ts";
import { createEvents } from "./events.ts";
import { createPlugins } from "./plugins.ts";
import { createCatalog } from "./catalog.ts";
import { createProviders } from "./providers.ts";
import { createRegistry } from "./registry.ts";
import { createReleases } from "./releases.ts";
import { openSessions } from "./sessions.ts";
import { readKey } from "./secrets.ts";
import { createSkills } from "./skills.ts";
import { createStore, isId, type ProviderRecord, type StoredProfile } from "./store.ts";
import { colors, effortFor, effortKinds, faces, heads, maxPinned, moods, outfits, shapes, tints, type BotSkill, type Plugin, type PluginRef, type RepoRef, type PluginSecrets, type Fields, type LibraryQuery, type Message, type NewProvider, type Profile, type ProfileUpdate, type ProviderUpdate, type Settings, type StreamLine, embeddingKinds, type SkillRef, type Upload } from "./types.ts";

export type * from "./types.ts";
export type * from "./plugin-api.ts";
export { colors, effortFor, effortKinds, effortLadder, embeddingKinds, faces, heads, itemKinds, kinds, maxPinned, moods, outfits, pluginReaches, shapes, tints } from "./types.ts";
export { readKey, rotateSecrets } from "./secrets.ts";
export { compareVersions, isStable, isVersion, releasesUrlFor } from "./releases.ts";

export type FxbotOptions = {
  /** fxbot's Postgres. Every record lives there, and keys and tokens only sealed. */
  databaseUrl: string;
  /** 32 bytes that seal the keys and tokens: a Buffer, or the base64 text of the key file. */
  secretKey: Buffer | string;
  /** fxbot's Vercel OAuth app, for signing in with a Vercel account, in place of the one the providers list names. */
  vercelClientId?: string;
  /** fxbot's Hugging Face OAuth app, a public one with no secret, in place of the one the providers list names. */
  hfClientId?: string;
  /** Plugins' files, and libfx's sessions from before 0.4.0, which move into Postgres on the first start. Default `data`. */
  dataDir?: string;
  /** Where a backup goes before migrations run: the database and `dataDir`. Default `backups`. */
  backupsDir?: string;
  /** The running version, from the root package.json. */
  version?: string;
  /** Where the newest stable release is read, in the shape of GitHub's `releases/latest`. None: no check. */
  releasesUrl?: string;
  /** For sign-ins, model lists, key checks, and MCP servers; replaced in checks. */
  fetch?: typeof fetch;
  /** The server's own origin on this machine, for MCP sign-ins with a loopback redirect. Default `http://127.0.0.1:8787`. */
  localUrl?: string;
  /** The project's published client ID metadata document, for MCP sign-ins that use one. */
  clientMetadataUrl?: string;
  /** The MCP registry that registry entries come from, mirrored hourly for search. Default GitHub's, `https://api.mcp.github.com`. */
  registryUrl?: string;
  /** The official MCP registry, searched only when asked to search everything. Default `https://registry.modelcontextprotocol.io`. */
  everythingUrl?: string;
  /** The site that publishes fxbot's own lists, `mcp-registry.json`, `skills-registry.json`, `plugins-registry.json`, and `providers-registry.json`, read hourly. Default fxbot's, `https://fxbot.sh`. Until a read succeeds, the lists this release shipped with. */
  listsUrl?: string;
  /** Mirror the registry at start and hourly. Default true; checks turn it off and sync by hand. */
  syncRegistry?: boolean;
  /** The machine's local embedder, an OpenAI-style API such as `http://embed:8080/v1`, for memory search. None: no local embedder. */
  embedUrl?: string;
  /** Plugin folders to load at start, unpinned, for writing a plugin in a checkout. */
  pluginDirs?: string[];
  /** Take a `pg_dump` + `tar` backup before migrating an existing DB. Default true; hosts that manage backups set false. */
  backupBeforeMigrate?: boolean;
  /** Watch `pluginDirs` for live hot-reloads. Default true; embedded hosts set false. */
  watchPluginDirs?: boolean;
  /** Optional allowlist filter invoked before loading or adding any plugin package. */
  allowPlugin?: (name: string, source: { repo?: string; path?: string; local?: string }) => boolean;
  /** Optional Postgres pool caps for embedded hosts sharing a Postgres instance. */
  maxConnections?: { store?: number; world?: number; plugin?: number };
  /** The machine's fxbot command, which does a job only root can do when a plugin asks. None in a checkout. */
  machine?: PluginMachine;
};

// Bad input fails with `status` 400 and a missing bot with 404, so a server can answer with the same status.
const fail = (status: 400 | 404 | 409 | 502, message: string): never => {
  throw Object.assign(new Error(message), { status });
};
// A skill is named by its skills.sh id; a server by its address or its registry entry.
const isSkill = (ref: PluginRef): ref is SkillRef => typeof (ref as SkillRef | undefined)?.skill === "string";
// A plugin by its GitHub repository and folder.
const isRepo = (ref: PluginRef): ref is RepoRef => typeof (ref as RepoRef | undefined)?.repo === "string";

// libfx's limits for one prompt's images.
const maxImage = 3.75 * 2 ** 20;
const maxImages = 6 * 2 ** 20;
// A PDF in a message is the text fxbot read from it, up to this many characters, then where to read the rest. The PDF
// itself is in the library, and library_read reads on from a character, as Postgres counts them: by code point.
const pdfShown = 60_000;
function pdfBlock(name: string, text: string, id: string) {
  if (!text) return `File: ${name} (library:${id})\nThis PDF has no text fxbot could read: its pages may be scanned images.`;
  const points = [...text];
  if (points.length <= pdfShown) return `File: ${name} (library:${id})\n${text}`;
  const n = pdfShown.toLocaleString("en-US");
  return `File: ${name} (library:${id})\n${points.slice(0, pdfShown).join("")}\n\n[The PDF goes on: this is ${n} of ${points.length.toLocaleString("en-US")} characters. Read the rest with library_read library:${id}, from ${pdfShown}.]`;
}

// What a bot feels and wears, each from its list.
const looks = { mood: moods, head: heads, face: faces, outfit: outfits, tint: tints };

// Create needs only a name; the rest start empty, and the look a brown circle. Update takes any of them. Other keys
// are ignored.
function fields(input: Partial<Fields>, create: boolean): Partial<Fields> {
  const out: Partial<Fields> = create ? { instructions: "", model: "", provider: "", effort: "", shape: "circle", color: "brown", mood: "bright", head: "none", face: "none", outfit: "none", tint: "own" } : {};
  for (const key of ["name", "instructions", "model", "provider"] as const) {
    const value: unknown = input[key];
    if (value === undefined) continue;
    if (typeof value !== "string") return fail(400, `${key} must be a string`);
    out[key] = key === "instructions" ? value : value.trim();
    if (key !== "instructions" && out[key]!.length > 200) fail(400, `${key} is over 200 characters`);
  }
  if (input.effort !== undefined) out.effort = typeof input.effort === "string" && /^[A-Za-z0-9._-]{0,64}$/.test(input.effort.trim()) ? input.effort.trim() : fail(400, "effort must be a level's name, such as high, or empty for the model's own");
  if (input.shape !== undefined) out.shape = shapes.includes(input.shape) ? input.shape : fail(400, `shape must be one of ${shapes.join(", ")}`);
  if (input.color !== undefined) out.color = input.color in colors ? input.color : fail(400, `color must be one of ${Object.keys(colors).join(", ")}`);
  for (const [key, list] of Object.entries(looks) as [keyof typeof looks, readonly string[]][]) {
    const value = input[key];
    if (value !== undefined) Object.assign(out, { [key]: list.includes(value) ? value : fail(400, `${key} must be one of ${list.join(", ")}`) });
  }
  if ((create || out.name !== undefined) && !out.name) fail(400, "name is required");
  if (Buffer.byteLength(out.instructions ?? "") > 64 * 1024) fail(400, "instructions are over 64 KiB");
  return out;
}

// Postgres for the records and libfx's sessions, one libfx agent per provider, and a durable chat with each bot. Turns a stopped process left open run again at once.
export async function createFxbot(options: FxbotOptions) {
  const { databaseUrl, secretKey, vercelClientId, dataDir = "data", backupsDir = "backups", version = "0.0.0", fetch = globalThis.fetch } = options;
  const key = typeof secretKey === "string" ? readKey(secretKey) : secretKey;
  const store = await createStore({
    databaseUrl,
    dataDir,
    backupsDir,
    backupBeforeMigrate: options.backupBeforeMigrate,
    maxConnections: options.maxConnections?.store,
  });
  const sessions = await openSessions(store.sql, {
    databaseUrl,
    dataDir,
    backupsDir,
    backupBeforeMigrate: options.backupBeforeMigrate,
    backedUp: store.backedUp,
    turnsAtOnce: (await store.settings.get()).turnsAtOnce,
    maxPoolSize: options.maxConnections?.world,
  }).catch(async (error) => {
    await store.close();
    throw error;
  });
  // How many turns each bot has running in this process, for `busy`.
  const running = new Map<string, number>();
  const count = (id: string, by: number) => running.set(id, (running.get(id) ?? 0) + by);
  // And how many of each bot's calls a plugin's `wait` is holding, for `waiting`.
  const held = new Map<string, number>();
  const holding = (id: string, by: number) => held.set(id, (held.get(id) ?? 0) + by);
  const withBusy = (profile: StoredProfile): Profile => ({ ...profile, busy: (running.get(profile.id) ?? 0) > 0, waiting: (held.get(profile.id) ?? 0) > 0 });
  // Bots that moved to another fxbot, which run nothing here (move.ts), and those being exported now, which start no turn.
  const away = new Set((await store.sql<{ id: string }[]>`select id from profiles where moved_at is not null`).map((row) => row.id));
  const leaving = new Set<string>();
  const here = (profile: StoredProfile) =>
    profile.movedAt || leaving.has(profile.id)
      ? fail(409, profile.movedAt ? `${profile.name} moved to another fxbot. Bring it back from its chat to use it here.` : `${profile.name} is being exported to another fxbot.`)
      : profile;
  const releases = createReleases({ version, url: options.releasesUrl, fetch });
  // Memory search's vectors: from the machine's local embedder, a provider's /embeddings, or none.
  const embeddings = createEmbeddings({ sql: store.sql, fetch, localUrl: options.embedUrl?.replace(/\/+$/, ""), target: (id) => providers.embeddingsTarget(id) });
  // The owner's time zone, kept here so plugins and the times bots read need no query. Empty is the machine's.
  let { timeZone } = await store.settings.get();
  // The machine's, when it's one Intl can use: with TZ set but empty, Node's is "Etc/Unknown", and that's UTC instead.
  const machineZone = (() => {
    const found = Intl.DateTimeFormat().resolvedOptions().timeZone;
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: found });
      return found;
    } catch {
      return "UTC";
    }
  })();
  const zone = () => timeZone || machineZone;
  const history = createHistory(store.sql, embeddings, zone);
  const memories = createMemories(store.sql, embeddings);
  const library = createLibrary(store.sql);
  // MCP servers' tools join every agent, and the skill tool once there are skills. A change to them makes the agents
  // again, one change at a time.
  const registryUrl = options.registryUrl ?? "https://api.mcp.github.com";
  const everythingUrl = options.everythingUrl ?? "https://registry.modelcontextprotocol.io";
  const lists = (options.listsUrl ?? "https://fxbot.sh").replace(/\/+$/, "");
  const registry = createRegistry({
    sql: store.sql,
    fetch,
    mirrorUrl: registryUrl,
    everythingUrl,
    fxbotUrl: `${lists}/mcp-registry.json`,
    fxbotSkillsUrl: `${lists}/skills-registry.json`,
    fxbotPluginsUrl: `${lists}/plugins-registry.json`,
    fxbotBreaksUrl: `${lists}/plugin-breaks.json`,
    // GitHub's registry is mirrored while unvetted plugins show, or while a server from it is installed, for its marks.
    mirrorWanted: async () =>
      (await store.settings.get()).unvetted ||
      (await store.plugins.list()).some((p) => p.kind === "mcp" && typeof (p.source as { registry?: unknown })?.registry === "string" && ((p.source as { from?: string }).from ?? "github") === "github"),
  });
  if (options.syncRegistry !== false) void registry.sync();
  const mcp = await createMcp({
    store,
    secretKey: key,
    fetch,
    localUrl: options.localUrl ?? "http://127.0.0.1:8787",
    clientMetadataUrl: options.clientMetadataUrl,
    findEntry: registry.lookup,
    onChange: () => void retool(),
    reserved: () => packages.names(),
  });
  const archives = createArchives({ fetch });
  const skills = await createSkills({
    store,
    archives,
    fromOf: (skill) => (registry.ourSkill(skill) ? "fxbot" : "skills.sh"),
    onChange: () => void retool(),
    carried: () => packages.carried(),
  });
  // Plugins load before the agents, so their tools are there from the start. Every tool passes through their hooks.
  // A plugin that starts turns from its setup is told to wait: the agents come after it.
  let ready = false;
  const started = () => ready || fail(400, "fxbot is still starting. Start turns after setup.");
  // Before the plugins, which bring entries of their own to it as they load.
  const catalog = createCatalog({ url: `${lists}/providers-registry.json`, fetch, sync: options.syncRegistry !== false });
  // fxbot's event stream, for the plugins that listen: libfx's events name their session, and fxbot its bot, once it
  // knows the session.
  const events = createEvents((session) => {
    const known = sessionBots.get(session);
    if (!known) void botOf(session).catch(() => {});
    return known?.bot;
  });
  const packages = await createPlugins({
    events,
    store,
    hold: holding,
    databaseUrl,
    secretKey: key,
    dataDir,
    archives,
    dirs: options.pluginDirs ?? [],
    watchPluginDirs: options.watchPluginDirs,
    allowPlugin: options.allowPlugin,
    maxConnections: options.maxConnections?.plugin,
    taken: () => mcp.prefixes(),
    listedOwner: registry.listedOwner,
    listedDocs: registry.listedDocs,
    listedTier: registry.listedTier,
    version,
    breaks: registry.breaks,
    chatOf: async (sessionId) => {
      const found = await chatOf(sessionId);
      return found && { chat: found.here, private: found.profile?.private === true, turn: found.turn };
    },
    onChange: () => void retool(),
    host: {
      bots: { list: async () => (await store.profiles.list()).map(withBusy), get: async (id) => withBusy(await get(id)) },
      away: (bot) => away.has(bot),
      // The providers come after the plugins, so these answer once fxbot has started.
      providers: {
        list: async () => (started(), providers.forPlugins()),
        fetch: async (id, url, init, plugin) => (started(), providers.request(id, url, init, plugin)),
        socket: async (id, url, protocols) => (started(), providers.socket(id, url, protocols)),
        bring: (plugin, entries) => catalog.bring(plugin, entries),
        drop: (plugin) => catalog.drop(plugin),
      },
      library: {
        read: (bot, id) => library.readFor(bot, id),
        save: ({ bot, session, name, type, bytes }) => library.save({ profileId: bot, sessionId: session, origin: "generated", name, type, bytes }),
        replace: ({ bot, session, ...item }) => library.replace({ profileId: bot, sessionId: session, ...item }),
        list: async (bot, session) => (await library.list({ profileId: bot, sessionId: session, limit: 100 })).items,
      },
      skills: { files: (bot, name) => skills.files(bot, name) },
      // A bot's memories, kept as its own: an unknown bot is 404.
      memories: {
        get: async (bot, id) => (await get(bot), memories.get(bot, id)),
        save: async (bot, memory) => (await get(bot), memories.save(bot, memory)),
        remove: async (bot, id) => (await get(bot), memories.remove(bot, id)),
      },
      // One tool-free request, on the bot's provider and model, or the ones named.
      models: {
        async ask(bot, { instructions, text, provider, model, effort, maxOutputTokens, timeoutMs = 60_000 }, plugin) {
          started();
          if (effort !== undefined && (typeof effort !== "string" || !/^[A-Za-z0-9._-]{0,64}$/.test(effort.trim()))) fail(400, "effort must be a level's name, such as low, or empty for the model's own");
          if (maxOutputTokens !== undefined && !(Number.isInteger(maxOutputTokens) && maxOutputTokens > 0 && maxOutputTokens <= 1_000_000)) fail(400, "maxOutputTokens must be a whole number of tokens, 1 to 1,000,000");
          const profile = await get(bot);
          const record = await providers.get(provider ?? profile.provider);
          const options = { ...(await providers.options(record)), hooks: events.hooks({ source: `plugin.${plugin}`, bot }) };
          const id = model ?? (provider ? record.model : await modelFor(profile));
          return summarize(options, await askedAt(record, options, id, effort?.trim() ?? "", maxOutputTokens), [instructions], text, undefined, undefined, timeoutMs);
        },
      },
      machine: options.machine ?? null,
      localUrl: options.localUrl ?? "http://127.0.0.1:8787",
      timeZone: zone,
      async compaction() {
        const { idleCompactMinutes: idleMinutes, idleCompactTokens: minTokens, compactProvider: provider, compactModel: model } = await store.settings.get();
        return { idleMinutes, minTokens, provider, model };
      },
      chats: {
        async newSession(plugin, bot, { label, effort, shared = false } = {}) {
          started();
          const profile = here(await get(bot));
          if (!profile.provider) fail(400, "This bot has no provider.");
          if (label !== undefined && (typeof label !== "string" || !label.trim() || label.length > 80)) fail(400, "label must be 1 to 80 characters");
          if (effort !== undefined && (typeof effort !== "string" || !/^[A-Za-z0-9._-]{1,64}$/.test(effort.trim()))) fail(400, "effort must be a level's name, such as high");
          if (typeof shared !== "boolean") fail(400, "shared must be true or false");
          const id = await (await providers.agentFor(profile.provider, "")).newSessionId();
          const kept = { label: label?.trim() ?? null, effort: effort?.trim() ?? null, plugin };
          await store.sql`insert into plugin_sessions (id, profile_id, provider, plugin, label, effort, shared) values (${id}, ${bot}, ${profile.provider}, ${plugin}, ${kept.label}, ${kept.effort}, ${shared})`;
          sessionsKept.set(id, kept);
          return id;
        },
        // A summary of one of the plugin's sessions, for a session that goes on from it, as /compact gives a bot's own
        // chat one; or null for a session shorter than `minTokens`.
        async summary(plugin, bot, session, { keep = "", idle = false, minTokens } = {}) {
          started();
          const profile = here(await get(bot));
          await pluginSession(plugin, profile, session);
          if (typeof keep !== "string" || keep.length > 4000) fail(400, "keep must be up to 4,000 characters");
          if (typeof idle !== "boolean") fail(400, "idle must be true or false");
          if (minTokens !== undefined && (!Number.isInteger(minTokens) || minTokens < 0)) fail(400, "minTokens must be a whole number");
          const size = await sizeOf(bot, session);
          if (!size) fail(400, "There's nothing to compact yet.");
          if (minTokens !== undefined && size < minTokens * 4) return null;
          const settings = await store.settings.get();
          const { text: summary } = await summaryOf(profile, session, compactAsk(keep.trim()), size, idle ? settings : undefined);
          const words = await history.lastWords(bot, session, 6000);
          return [
            `Earlier conversation, ${idle ? `summarized after ${settings.idleCompactMinutes} minutes idle` : "compacted when the owner asked"}${await covering(bot, session)}:`,
            summary,
            ...(words ? [`The last messages, word for word:\n${words}`] : []),
            "This summary is for reference. Don't act on it by itself: answer the next message.",
          ].join("\n\n");
        },
        // A session of the plugin's own, marked as one others were there to see, or not.
        async share(plugin, session, on) {
          if (typeof on !== "boolean") fail(400, "on must be true or false");
          const changed = await store.sql`update plugin_sessions set shared = ${on} where id = ${session} and plugin = ${plugin}`;
          if (!changed.count) fail(404, "That isn't one of this plugin's sessions.");
        },
        ownerSaid: async (bot, limit) => (await get(bot), history.ownerSaid(bot, limit)),
        // With `owner`, the owner's own message, which the plugin brings from somewhere else, such as a chat app.
        async send(plugin, bot, { text, shown, label, steer, files, session, messageId = crypto.randomUUID(), asked, effort, owner }) {
          started();
          if (owner === undefined || owner === false) return deliver(bot, { text, files, messageId }, { session, from: plugin, shown, label, steer, asked, effort });
          if (owner !== true) fail(400, "owner must be true or false");
          if ([session, shown, steer, asked, effort].some((value) => value !== undefined)) fail(400, "A message of the owner's takes only text, files, messageId, and label.");
          if (label !== undefined && (typeof label !== "string" || !/^[^\]\n]{1,80}$/.test(label.trim()))) fail(400, "label must be 1 to 80 characters, on one line");
          return deliver(bot, { text, files, messageId }, { via: { plugin, label: label?.trim() || plugin } });
        },
        // Without a session, the bot's own chat, as the page follows it.
        async stream(plugin, bot, session, cursor = 0) {
          started();
          if (!session) return ownStream(bot, cursor);
          const profile = await get(bot);
          await pluginSession(plugin, profile, session);
          if (!Number.isInteger(cursor) || cursor < 0) fail(400, "cursor must be a whole number");
          return (await lines(profile, session, cursor)).pipeThrough(new TextEncoderStream());
        },
        async end(plugin, bot, session) {
          started();
          if (!session) return ownEnd(bot);
          await pluginSession(plugin, await get(bot), session);
          return sessions.end(session);
        },
        stop: async (bot) => (started(), stopOwn(bot)),
        async cancel(plugin, bot, session) {
          started();
          const profile = await get(bot);
          if (session) await pluginSession(plugin, profile, session);
          else {
            const running = profile.sessionId ? working.get(profile.sessionId)?.[0] : undefined;
            const messageId = running?.messageId ?? resumed.get(profile.sessionId!)?.messageId;
            if (!messageId) return;
            const sender = running?.sent.from ?? senders.get(`${bot}:${messageId}`);
            if (sender !== plugin) fail(409, "That turn isn't this plugin's.");
          }
          await (await open(profile, session ?? profile.sessionId!)).cancel();
        },
        // A pill in the middle of a chat, after its newest turn. It's found by chat_history as the plugin's, and each
        // stream of the chat open now shows it at once.
        async pill(plugin, bot, { label, text = "", open: path, inContext = false, session } = {} as never) {
          started();
          let profile = await get(bot);
          if (typeof label !== "string" || !label.trim() || label.length > 80) fail(400, "label must be 1 to 80 characters");
          if (typeof text !== "string" || text.length > 8000) fail(400, "text must be up to 8,000 characters");
          if (path !== undefined && (typeof path !== "string" || path.length > 300 || !/^\/(?!\/|api\/)\S*$/.test(path))) fail(400, "open must be a path in the app, such as /phone/calls/1");
          if (typeof inContext !== "boolean") fail(400, "inContext must be true or false");
          if (session) await pluginSession(plugin, profile, session);
          else if (!profile.sessionId) {
            if (!profile.provider) fail(400, "This bot has no provider.");
            profile = (await store.profiles.claimSession(bot, await (await providers.agentFor(profile.provider, "")).newSessionId())) ?? fail(404, "profile not found");
          }
          const sessionId = session ?? profile.sessionId!;
          const [last] = await store.sql<{ messageId: string }[]>`select message_id from messages
            where profile_id = ${bot} and session_id = ${sessionId} and role = 'user' and message_id not like 'pill-%' order by id desc limit 1`;
          const [row] = await store.sql<PillRow[]>`insert into pills (profile_id, session_id, after, plugin, label, text, open, in_context)
            values (${bot}, ${sessionId}, ${last?.messageId ?? null}, ${plugin}, ${label.trim()}, ${text}, ${path ?? null}, ${inContext})
            returning id, after, plugin, label, text, open, in_context`;
          await store.sent.save(bot, `pill-${row.id}`, { input: text || row.label, files: [], plugin });
          await history.record(bot, sessionId, `pill-${row.id}`, "user", text ? `${row.label}\n${text}` : row.label);
          for (const heard of pillsHeard.get(sessionId) ?? []) heard(pillLine(row));
          return { id: row.id };
        },
      },
      async addServer({ url, headers, transport, allowLocal }) {
        const ref = { url, headers, allowLocal, ...(transport ? { transport } : {}) };
        return (await mcp.add(ref, (await mcp.preview(ref)).hash)).id;
      },
      changeServer: (id, input) => mcp.change(id, input),
      serverForBot: (profileId, id, enabled) => mcp.forBot(profileId, id, enabled),
      removeServer: (id) => mcp.remove(id),
    },
  });
  await packages.start();
  // After the start too, since the published list may have landed during it.
  const recheck = () => void packages.recheck().catch((error) => console.error("Could not check plugins against fxbot's list:", error));
  registry.onBreaks(recheck);
  recheck();
  // What each tool call answered, kept for history until the stream says it ended: the stream has only a preview.
  const answers = new Map<string, unknown>();
  const keepAnswer = (tool: FxAgentTool): FxAgentTool => {
    if (tool.providerExecuted) return tool;
    const { execute } = tool;
    return { ...tool, execute: async (input, context) => {
      const answer = await execute(input, context);
      answers.set(context.executionId, answer);
      return answer;
    } };
  };
  // fxbot's own tools are safe: they read, or write the bot's own notes. An MCP tool never is: a server's readOnlyHint is
  // its own word, and a read can carry data out in its query.
  const toolsNow = async () =>
    [...[history.tool, ...memories.tools, ...library.tools, ...(skills.any() ? [skills.tool] : [])].map((tool) => packages.wrap(tool, true)), ...(await mcp.tools()).map((tool) => packages.wrap(tool)), ...packages.tools()].map(keepAnswer);
  // The bot each session is for, and its chat: "own", the bot's own, or the plugin that started it. So its model is sent
  // that bot's tools alone, and only those offered there. Each session is opened for its bot below, and one a restart
  // left running is found by its row, as is one of the bot's own chats that ended.
  const sessionBots = new Map<string, { bot: string; chat: string }>();
  // The sessions a turn the owner sent from the bot's past sessions runs in, each with its message.
  const ownersTurns = new Map<string, string>();
  async function botOf(sessionId: string) {
    if (!sessionBots.has(sessionId)) {
      const [row] = await store.sql<{ bot: string; chat: string }[]>`select profile_id as bot, plugin as chat from plugin_sessions where id = ${sessionId}
        union all select id, 'own' from profiles where session_id = ${sessionId}
        union all select profile_id, 'own' from own_chats where id = ${sessionId} limit 1`;
      if (row) sessionBots.set(sessionId, row);
    }
    return sessionBots.get(sessionId);
  }
  // The chat a session is, as a tool's `offered` takes it. One of the bot's own chats that ended is the chat "past", and
  // so is any session while a turn the owner sent it from the bot's past sessions runs there.
  async function chatOf(sessionId: string) {
    const { bot, chat } = (await botOf(sessionId)) ?? {};
    if (!bot || !chat) return undefined;
    const profile = await store.profiles.get(bot);
    return { bot, profile, here: ownersTurns.has(sessionId) || (chat === "own" && profile?.sessionId !== sessionId) ? "past" : chat, turn: turnOf(sessionId, chat) };
  }
  // Who a session's running turn is from, as a tool's `offered` takes it: the plugins whose messages started it or joined
  // it, none when only the owner's did. Only its plugin sends to a plugin's own session, so a turn there that fxbot
  // doesn't follow, as when the plugin doesn't steer in it, is the plugin's. Undefined when fxbot doesn't know, as for a
  // turn in a bot's own chat picked up again after a restart.
  function turnOf(sessionId: string, chat: string): { from: string[] } | undefined {
    if (ownersTurns.has(sessionId)) return { from: [] };
    const running = working.get(sessionId)?.[0];
    if (!running) return chat === "own" ? undefined : { from: [chat] };
    if (running.unknown) return undefined;
    return { from: [...new Set([running.sent.from, ...(running.joined ?? [])].filter((from): from is string => Boolean(from)))] };
  }
  // What a session's model is sent of the agents' tools: none of a plugin, MCP server, or skill that's off for its bot,
  // none a plugin doesn't offer in its chat, memory tools that say what the bot reaches of the team's memories and other
  // bots', and chat_history's `of` only for a private bot that reads others.
  async function toolsFor(sessionId: string): Promise<ToolView | undefined> {
    const found = await chatOf(sessionId);
    if (!found) return undefined;
    const { bot, profile, here, turn } = found;
    const reach = await memories.reachOf(bot);
    return {
      hidden: new Set([...packages.offFor(bot), ...packages.notIn(here, { id: bot, private: profile?.private === true }, turn), ...mcp.offFor(bot), ...skills.offFor(bot)]),
      changed: new Map([...memories.view(reach), ...history.view(reach.reads.map((r) => r.name))]),
    };
  }
  const providers = await createProviders({ store, secretKey: key, durability: sessions.durability, vercelClientId, hfClientId: options.hfClientId, catalog, fetch, tools: await toolsNow(), toolsFor, events });
  const past = createPast({ store, providers });
  // What waits on a session: for its turns to end, or for the owner's turn there to.
  const waiters = new Map<string, Set<() => void>>();
  const waitOn = (sessionId: string) => new Promise<void>((done) => (waiters.get(sessionId) ?? waiters.set(sessionId, new Set()).get(sessionId)!).add(done));
  function wake(sessionId: string) {
    for (const done of waiters.get(sessionId) ?? []) done();
    waiters.delete(sessionId);
  }
  async function quiet(sessionId: string) {
    while (live.has(sessionId)) await waitOn(sessionId);
  }
  // A plugin's message to a session where the owner's turn runs goes after it, so its turn has the plugin's tools.
  async function afterOwner(sessionId: string) {
    while (ownersTurns.has(sessionId)) await waitOn(sessionId);
  }
  function unmark(sessionId: string, messageId?: string | null) {
    if (!messageId || ownersTurns.get(sessionId) !== messageId) return;
    ownersTurns.delete(sessionId);
    wake(sessionId);
  }
  // Vectors that rows lack, from where Settings says, in the background.
  embeddings.nudge();
  let retooling = Promise.resolve();
  // Before the agents start, their tools are read when they're made.
  function retool() {
    if (!ready) return Promise.resolve();
    retooling = retooling.then(async () => providers.retool(await toolsNow())).catch((error) => console.error("Could not give the agents their new tools:", error));
    return retooling;
  }
  mcp.connect();
  ready = true;

  // The commands every bot's chat has, in the composer's / list, with the plugins'.
  const coreCommands = [
    { name: "fresh", description: "Start the chat over toward what you write next" },
    { name: "compact", description: "Shorten the chat to a summary and carry on from it; words after it say what to keep" },
  ];
  // A start-over's summary, a switch's, idle compaction's, or /fresh's, follows the bot's own instructions in the chat it
  // began, the bot's own: not in a room's session, a subagent's, or another plugin's, which never had that chat.
  // A bot is told its own name first: without it, one that reads another bot's memories took that bot's name.
  const instructionsFor = (profile: StoredProfile, sessionId = profile.sessionId) =>
    [
      `Your name is ${profile.name}.`,
      profile.instructions,
      profile.handoff && sessionId === profile.sessionId ? `${profile.handoff}\n\nSearch earlier messages with chat_history.` : "",
    ].filter(Boolean);

  // What a bot reads in a session the owner opened from its past sessions: one of its own chats that ended, or a session
  // a plugin started, whose place the turn doesn't reach.
  const pastNotes = {
    own: "This is one of your earlier chats with the owner, which they opened again to carry on. Your current chat with them goes on separately.",
    plugin: "The owner opened this conversation in fxbot and writes to you here. What you say now shows only to them, in fxbot: nothing reaches the conversation's place, such as a chat app, a call, or a room.",
  };

  // Each message a bot reads starts with when it was sent, so it can tell what's old: a chat can sit for days, and what
  // it said then reads as if it came just before.
  const sentNote = "Each message starts with when it was sent, in brackets, in the owner's time zone. The newest message's time is about now; what's older may be out of date.";
  // What a private bot that reads others is told.
  const readNote = (self: string, names: string[]) =>
    `You can read the memories of ${listed(names)} with memory_search, each marked with its bot's name, and their conversations in chat apps' channels with chat_history and of: the bot's name. ` +
    `They're theirs, not yours: you are ${self}. Read-only: nothing you do reaches them.`;

  async function modelFor(profile: StoredProfile) {
    if (!profile.provider) return fail(400, "This bot has no provider. Add one in Settings, then pick it in the bot's settings.");
    return profile.model || (await providers.get(profile.provider)).model;
  }

  // libfx keeps no model or instructions for a session, so every open passes them, and the bot for its tools. After the
  // bot's own instructions come its memories, in 2% of the model's context window, then the team's, in 1%, unless
  // they're off for the bot, and its skills, in 1%, at 4 characters a token, or 8,000 characters each when the window is
  // unknown (4,000 for the team's). libfx takes at most 64 KiB in all, so the memories get no more than what the rest
  // leaves. They change only when a memory does, so the prompt cache holds.
  // Plugins' instructions hooks change the list last.
  // A plugin session's label, which each of its tool calls gets: read once, and null for a bot's own chat.
  // And its thinking level, which takes the bot's place there, or null for the bot's, and the plugin that started it.
  const sessionsKept = new Map<string, { label: string | null; effort: string | null; plugin: string | null }>();
  async function sessionOf(sessionId: string) {
    if (!sessionsKept.has(sessionId))
      sessionsKept.set(sessionId, (await store.sql<{ label: string | null; effort: string | null; plugin: string }[]>`select label, effort, plugin from plugin_sessions where id = ${sessionId}`)[0] ?? { label: null, effort: null, plugin: null });
    return sessionsKept.get(sessionId)!;
  }

  // The level a chat's model thinks at: the session's or the bot's, as the model offers it, on a provider libfx sends one
  // for, else none, and the model's own default runs. One that's lowered says so in the log, once for each bot and model.
  const lowered = new Set<string>();
  async function effortOf(profile: StoredProfile, model: string, level: string) {
    if (!level || !model) return undefined;
    const record = await providers.get(profile.provider).catch(() => null);
    if (!record || !effortKinds.includes(record.kind)) return undefined;
    const efforts = (await providers.models(profile.provider).catch(() => [])).find((m) => m.id === model)?.efforts;
    const runs = effortFor(level, efforts);
    const key = `${profile.id} ${model} ${level}`;
    if (runs !== level && !lowered.has(key)) {
      lowered.add(key);
      console.log(`${profile.name}'s thinking level ${level} runs as ${runs ?? "the model's own default"} on ${model}, which offers ${efforts?.length ? efforts.join(", ") : "no levels"}.`);
    }
    return runs;
  }
  // The model a plugin's one request runs, at the thinking level it asked for, lowered to one the model offers, as a
  // bot's is. A provider libfx sends levels for gets libfx's own. Any other is a server that speaks Chat Completions,
  // which gets it as the request's `reasoning_effort`: as asked when the model's list doesn't name its levels, as for
  // a model models.dev doesn't know. No level is the model's own default, and sends nothing. Such a server also gets
  // `most`, the most it may write, as the request's output limit: Cerebras holds a request's whole limit against the
  // key's tokens a minute, and with none sent, held about 16,000 for a 100-token review on the demo.
  async function askedAt(record: ProviderRecord, options: Record<string, unknown>, model: string, level: string, most?: number) {
    if (!model) return model;
    type Custom = { models?: Record<string, object> };
    const custom = options.provider && typeof options.provider === "object" ? (options.provider as Custom) : undefined;
    const set = (fields: object) => {
      const now = options.provider as Custom;
      const models = now.models ?? {};
      options.provider = { ...now, models: { ...models, [model]: { ...models[model], ...fields } } };
    };
    if (custom && most) set({ maxOutputTokens: most });
    if (!level) return model;
    const efforts = (await providers.models(record.id).catch(() => [])).find((m) => m.id === model)?.efforts;
    if (effortKinds.includes(record.kind)) {
      const runs = effortFor(level, efforts);
      return runs ? { id: model, effort: runs } : model;
    }
    if (!custom) return model;
    const runs = efforts?.length ? effortFor(level, efforts) : level;
    if (!runs) return model;
    set({ reasoningEfforts: { [runs]: { reasoning_effort: runs } } });
    return { id: model, effort: runs };
  }

  async function open(profile: StoredProfile, sessionId: string, messageId?: string, level?: string, earlier?: { own: boolean; handoff: string | null }) {
    const model = await modelFor(profile);
    const agent = await providers.agentFor(profile.provider, model);
    const window = await providers.contextWindow(profile.provider, model).catch(() => undefined);
    const share = (part: number) => (window ? Math.floor(window * part * 4) : 8000);
    let instructions = instructionsFor(profile, sessionId);
    // A turn the owner sends from the bot's past sessions says where it is, and an own chat's handoff goes with it.
    if (earlier) instructions.push(earlier.own ? [pastNotes.own, earlier.handoff].filter(Boolean).join("\n\n") : pastNotes.plugin);
    let room = 64 * 1024 - Buffer.byteLength(instructions.join("\n\n"));
    let catalog = skills.catalog(profile.id, share(0.01));
    const size = (text: string) => Buffer.byteLength(text) + (instructions.length ? 2 : 0);
    if (size(sentNote) <= room) {
      instructions.push(sentNote);
      room -= Buffer.byteLength(sentNote) + 2;
    }
    if (!catalog || size(catalog) > room) catalog = "";
    else room -= size(catalog);
    let memory = await memories.section(profile.id, Math.max(0, Math.min(share(0.02), room - 2)));
    if (memory && size(memory) > room) memory = "";
    if (memory) room -= size(memory);
    let team = profile.teamMemories ? await memories.teamSection(Math.max(0, Math.min(window ? share(0.01) : 4000, room - 2))) : "";
    if (team && size(team) > room) team = "";
    // A private bot that reads other bots is told so.
    const { reads } = profile.private && profile.reads.length ? await memories.reachOf(profile.id) : { reads: [] };
    let read = reads.length ? readNote(profile.name, reads.map((r) => r.name)) : "";
    if (read && size(read) > room) read = "";
    if (read) room -= size(read);
    if (memory) instructions.push(memory);
    if (team) instructions.push(team);
    if (read) instructions.push(read);
    if (catalog) instructions.push(catalog);
    if (packages.hooked("instructions")) {
      const event = { bot: profile.id, session: sessionId, instructions };
      await packages.run("instructions", event);
      instructions = (Array.isArray(event.instructions) ? event.instructions : []).filter((entry) => typeof entry === "string" && entry);
    }
    if (Buffer.byteLength(instructions.join("\n\n")) > 64 * 1024) fail(400, "instructions are over 64 KiB");
    const session = await sessionOf(sessionId);
    const effort = await effortOf(profile, model, level ?? session.effort ?? profile.effort);
    sessionBots.set(sessionId, { bot: profile.id, chat: session.plugin ?? "own" });
    return agent.session(sessionId, { model: effort ? { id: model, effort } : model || undefined, instructions, context: { bot: profile.id, messageId, label: session.label } });
  }

  // A bot's `private` and `reads`, checked against the other bots: only a private bot reads others, any number of them,
  // private ones too, but not itself (the owner's call, 2026-12-09). Turning `private` off clears `reads`.
  async function privacy(profile: StoredProfile, input: ProfileUpdate): Promise<{ private?: boolean; reads?: string[] }> {
    if (input.private === undefined && input.reads === undefined) return {};
    if (input.private !== undefined && typeof input.private !== "boolean") fail(400, "private must be true or false");
    if (input.reads !== undefined && input.reads !== null && !(Array.isArray(input.reads) && input.reads.every((id) => typeof id === "string")))
      fail(400, "reads must be a list of bots' ids");
    const alone = input.private ?? profile.private;
    const asked = input.reads === undefined ? undefined : [...new Set(input.reads ?? [])];
    if (asked?.length && !alone) fail(400, `Only a private bot reads others. Make ${profile.name} private first.`);
    const reads = !alone ? [] : (asked ?? profile.reads);
    for (const id of asked ?? []) {
      if (id === profile.id) fail(400, `${profile.name} can't read itself.`);
      if (!(await store.profiles.get(id))) fail(400, "There's no such bot to read.");
    }
    return { private: alone, reads };
  }

  async function get(id: string) {
    if (!isId(id)) fail(400, "profile id must be 12 hex characters");
    return (await store.profiles.get(id)) ?? fail(404, "profile not found");
  }

  // A provider for chats: one that serves chat models, not a voice service a plugin brought.
  async function provider(id: string) {
    if (id) {
      const record = await providers.get(id);
      if (!providers.servesChat(record)) fail(400, `${record.name} serves no chat model.`);
    }
    return id;
  }

  // A message's files as libfx prompt blocks: images as images that name their library item, and each text file as
  // text under its name, the way libfx hands the model a resource. libfx counts a prompt of resources alone as empty.
  // Every file is checked against libfx's limits before any is saved; then each goes into the library, tagged for the
  // bot and its chat. The record is saved before the prompt, so the stream finds it when the turn starts.
  // A message with files or named skills is blocks: its text, each skill's instructions, then each file. What it sent
  // is kept, since libfx's stream shows only a plain-text prompt.
  async function attach(profile: StoredProfile, sessionId: string, text: string, messageId: string, files: Upload[], skilled: ReturnType<typeof skills.invoked>, plugin?: string, shown?: string, sender?: string, via?: string): Promise<FxSessionPromptInput> {
    const checked = await Promise.all(
      files.map(async ({ name, type, data }) => {
        if (typeof name !== "string" || typeof type !== "string" || typeof data !== "string") return fail(400, "each file needs a name, a type, and base64 data");
        const bytes = Buffer.from(data, "base64");
        return { name, bytes, ...(await library.check({ name, type, bytes })) };
      }),
    );
    const images = checked.filter((file) => file.kind === "image");
    if (images.some((file) => file.bytes.length > maxImage)) fail(400, "An image can be at most 3.75 MiB.");
    if (images.reduce((sum, file) => sum + file.bytes.length, 0) > maxImages) fail(400, "A message's images can be at most 6 MiB together.");
    const blocks: Exclude<FxSessionPromptInput, string>[number][] = [...(text.trim() ? [{ type: "text" as const, text }] : []), ...skilled];
    const sent: Upload[] = [];
    for (const { name, type, bytes, kind, text: content } of checked) {
      const item = await library.save({ profileId: profile.id, sessionId, origin: "uploaded", name, type, bytes }, { kind, type, text: content });
      blocks.push(kind === "image" ? { type: "image", mimeType: type, data: bytes.toString("base64"), sourceRef: `library:${item.id}` } : { type: "text", text: type === pdf ? pdfBlock(name, content, item.id) : `File: ${name}\n${content}` });
      sent.push({ name, type, url: item.url });
    }
    await saveSent(profile.id, messageId, { input: shown ?? text, files: sent, plugin, via }, sender);
    return blocks;
  }

  // Each turn's reply is saved after the turn ends, and close waits for the saves.
  const saving = new Set<Promise<void>>();
  type Sent = { text: string; from?: string; steer?: boolean; asked?: string };
  const senders = new Map<string, string>(
    (await store.sql<{ profileId: string; messageId: string; sender: string }[]>`select profile_id, message_id, sender from sent where sender is not null`).map(
      (row) => [`${row.profileId}:${row.messageId}`, row.sender] as const,
    ),
  );
  async function saveSent(id: string, messageId: string, sent: { input: string; files: Upload[]; plugin?: string | null; via?: string | null }, sender?: string) {
    await store.sent.save(id, messageId, sent);
    if (sent.plugin) byPlugin.add(`${id}:${messageId}`);
    if (sent.via) viaSent.add(`${id}:${messageId}`);
    if (!sender) return;
    const [saved] = await store.sql<{ sender: string }[]>`update sent set sender = coalesce(sender, ${sender}) where profile_id = ${id} and message_id = ${messageId} returning sender`;
    if (saved?.sender) senders.set(`${id}:${messageId}`, saved.sender);
  }
  type Stoppable = { cancel(): Promise<void> };
  function finish({ id, provider }: { id: string; provider: string }, chat: Stoppable, sessionId: string, turn: FxTurn | FxResumeTurn, sent: Sent = { text: "" }, reader?: "own" | "next") {
    const key = turn.messageId ? turnKey(sessionId, turn.messageId) : undefined;
    if (key && readers.has(key)) return;
    if (key) readers.set(key, turn);
    // After turn.end, so a plugin hears a turn end before the one behind it starts.
    const done = saveReply(id, provider, chat, sessionId, turn, sent, reader)
      .catch((error) => console.error("Could not save a reply:", error))
      .then(() => {
        const next = reader && working.get(sessionId)?.[0];
        if (next) begun(id, sessionId, next);
      });
    saving.add(done);
    void done.finally(() => {
      if (key && readers.get(key) === turn) readers.delete(key);
      saving.delete(done);
    });
  }

  // The turns of each bot's own chat, by session, the running one first: whose each is, and whether a message may join
  // it. A plugin's turn takes messages only when it asked to: routines' told turn, with its tools off, mustn't.
  // `joined` holds the plugins whose messages joined it, and `unknown` marks a turn not sent from here, as one picked up
  // again after a restart.
  type Working = { messageId: string; sent: Sent; steerable: boolean; started?: boolean; joined?: string[]; unknown?: boolean };
  const working = new Map<string, Working[]>();
  const readers = new Map<string, FxTurn | FxResumeTurn>();
  const turnKey = (sessionId: string, messageId: string) => `${sessionId}:${messageId}`;
  const workingOn = (id: string, messageId: string, sent: Sent): Working => ({ messageId, sent, steerable: sent.from ? Boolean(sent.steer) : !byPlugin.has(`${id}:${messageId}`) });
  function drop(sessionId: string, messageId: string | null) {
    const rest = (working.get(sessionId) ?? []).filter((t) => t.messageId !== messageId);
    void (rest.length ? working.set(sessionId, rest) : working.delete(sessionId));
  }
  const begun = (id: string, sessionId: string, turn: Working) => void (turn.started || packages.observe("turn.start", { bot: id, session: sessionId, messageId: turn.messageId, ...heard(turn.sent) }), (turn.started = true));
  // Messages sent to join a turn and not in one yet, by id. One that came too late, or was left when a turn stopped, runs
  // as the next turn, which only a "next" reader reads: whichever finds it first, once.
  const steers = new Map<string, Sent & { session: string }>();
  // The turns picked up at start, which name themselves before their first event does.
  const resumed = new Map<string, FxResumeTurn>();
  async function readNext(id: string, sessionId: string) {
    const profile = await store.profiles.get(id);
    if (!profile) return;
    const chat = await open(profile, sessionId);
    finish(profile, chat, sessionId, chat.resume(), undefined, "next");
  }
  const heard = ({ text, from, asked }: Sent) => ({ text, ...(from ? { from } : {}), ...(asked ? { asked } : {}) });

  // Every session with a turn running, in any chat of any bot, so a bot or a provider that goes can end them. Each keeps
  // the session it was opened with: an agent that's closing waits for its turns, opens no session, and can still cancel
  // through one it opened already.
  type Live = { bot: string; provider: string; chat: Stoppable; messageId?: string | null; turns: number; heardAt: number; inTool: boolean };
  const live = new Map<string, Live>();
  async function stopTurns(which: (turn: Live) => boolean) {
    for (const turn of live.values()) if (which(turn)) await turn.chat.cancel().catch((error) => console.error("Could not stop a turn:", error));
  }
  // libfx retries a provider that refuses for as long as it's let, which is for ever, with the bot silent. A turn that's
  // heard nothing for 5 minutes on a provider still refusing ends, and says why. A slow model refuses nothing.
  const stuck = new Map<string, string>();
  const stuckAfter = 5 * 60_000;
  const sweep = setInterval(() => {
    for (const turn of live.values()) {
      const status = providers.refusing(turn.provider);
      if (!status || turn.inTool || !turn.messageId || Date.now() - turn.heardAt < stuckAfter || stuck.has(turn.messageId)) continue;
      stuck.set(turn.messageId, `The provider kept refusing this, with HTTP ${status}, so it was stopped after 5 minutes.`);
      void stopTurns((other) => other === turn);
    }
  }, 30_000);
  sweep.unref();
  async function saveReply(id: string, provider: string, chat: Stoppable, sessionId: string, turn: FxTurn | FxResumeTurn, sent: Sent, reader?: "own" | "next") {
    let reply = "";
    let failed: string | undefined;
    let cancelled = false;
    let mine = reader !== "next";
    // The turn's thinking and tool calls go into history as they end, so they read in the order they happened.
    let thinking = "";
    let thoughts = 0;
    const calls = new Map<string, { name: string; input: unknown }>();
    const remember = (key: string, role: "thinking" | "tool", text: string) =>
      history.record(id, sessionId, `${turn.messageId}:${key}`, role, text).catch((error) => console.error("Could not save a step:", error));
    const thought = async () => {
      if (thinking.trim()) await remember(`thinking:${++thoughts}`, "thinking", thinking);
      thinking = "";
    };
    // A search that saved its own results would find them the next time.
    const called = async (callId: string, call: { name: string; input: unknown }, result: string) => {
      answers.delete(callId);
      if (call.name !== "chat_history") await remember(callId, "tool", `${call.name} ${JSON.stringify(call.input ?? {})}\n${result}`);
    };
    // A "next" reader keeps a turn only if it's a steer's: any other has a reader of its own. A turn that fails at once
    // shows no events, so this comes again after them.
    const enter = () => {
      count(id, 1);
      const entry = live.get(sessionId) ?? { bot: id, provider, chat, turns: 0, heardAt: 0, inTool: false };
      live.set(sessionId, Object.assign(entry, { messageId: turn.messageId, turns: entry.turns + 1, heardAt: Date.now() }));
    };
    const claim = () => {
      const steer = turn.messageId ? steers.get(turn.messageId) : undefined;
      if (!steer) return false;
      steers.delete(turn.messageId!);
      sent = steer;
      enter();
      working.set(sessionId, [workingOn(id, turn.messageId!, sent), ...(working.get(sessionId) ?? [])]);
      begun(id, sessionId, working.get(sessionId)![0]);
      return (mine = true);
    };
    if (mine) enter();
    try {
      for await (const event of turn) {
        if (event.type === "user_message" && event.id) steers.delete(event.id);
        if (!mine && turn.messageId && !claim()) return;
        // A turn resumed at start wasn't sent from here.
        if (reader && turn.messageId && !working.get(sessionId)?.some((t) => t.messageId === turn.messageId)) working.set(sessionId, [{ ...workingOn(id, turn.messageId, sent), started: true, unknown: true }, ...(working.get(sessionId) ?? [])]);
        if (event.type === "reasoning_delta") thinking += event.delta;
        else await thought();
        if (event.type === "text_delta") reply += event.delta;
        if (event.type === "tool_start") calls.set(event.id, { name: event.name, input: event.input ?? event.inputPreview });
        if (event.type === "tool_end") {
          const answer = answers.has(event.id) ? answers.get(event.id) : event.content;
          await called(event.id, calls.get(event.id) ?? { name: event.name, input: undefined }, typeof answer === "string" ? answer : (JSON.stringify(answer, (key, value) => (key === "data" ? "[data]" : value)) ?? ""));
          calls.delete(event.id);
        }
        Object.assign(live.get(sessionId) ?? {}, { messageId: turn.messageId, heardAt: Date.now(), inTool: calls.size > 0 });
      }
      if (!mine && !claim()) return;
      // A turn libfx ends as failed, or as refused, which is how a provider's HTTP error ends one, with the error as its text.
      const end = await turn.result;
      cancelled = end.stopReason === "cancelled";
      if (cancelled && turn.messageId) failed = stuck.get(turn.messageId);
      if (end.stopReason === "error" || end.stopReason === "refused") failed = ("error" in end && end.error?.message) || reply.trim() || `The turn ended as ${end.stopReason}.`;
      // A provider that refused the key, as libfx ends a turn on a 401 with no words of its own, says which, and what to do.
      const status = end.stopReason === "refused" ? providers.refusing(provider) : undefined;
      const said = /\b40[13]\b/.exec(keyRefused.test(failed ?? "") ? failed! : "")?.[0];
      if (turn.messageId && (status === 401 || status === 403 || said)) refusedKey.set(turn.messageId, (failed = await keyWords(provider, status ?? Number(said))));
    } catch (error) {
      if (mine && turn.messageId && readers.has(turnKey(sessionId, turn.messageId)) && readers.get(turnKey(sessionId, turn.messageId)) !== turn) return;
      if (mine && turn.messageId) packages.observe("turn.end", { bot: id, session: sessionId, messageId: turn.messageId, ...heard(sent), reply, error: (error as Error).message });
      return;
    } finally {
      if (mine) {
        // At once, so a plugin's message that waited for the owner's turn goes on.
        unmark(sessionId, turn.messageId);
        await thought();
        for (const [callId, call] of calls) await called(callId, call, "[stopped]");
        count(id, -1);
        const entry = live.get(sessionId);
        if (entry && !--entry.turns) live.delete(sessionId);
        if (!live.has(sessionId)) wake(sessionId);
        if (resumed.get(sessionId) === turn) resumed.delete(sessionId);
        drop(sessionId, turn.messageId);
        if ([...steers.values()].some((steer) => steer.session === sessionId)) void readNext(id, sessionId).catch((error) => console.error("Could not read a steered turn:", error));
      }
    }
    if (turn.messageId && readers.has(turnKey(sessionId, turn.messageId)) && readers.get(turnKey(sessionId, turn.messageId)) !== turn) return;
    if (turn.messageId) packages.observe("turn.end", { bot: id, session: sessionId, messageId: turn.messageId, ...heard(sent), reply, ...(failed ? { error: failed } : {}), ...(cancelled ? { cancelled } : {}) });
    if (!reply.trim() || !turn.messageId) return;
    await history.record(id, sessionId, turn.messageId, "assistant", reply);
    // A reply in a plugin's session isn't the bot's own chat's.
    if ((await store.profiles.get(id))?.sessionId === sessionId) await store.profiles.update(id, { preview: reply.trim().replace(/\s+/g, " ").slice(0, 160) });
  }

  // libfx's turn_start carries a prompt only when it was plain text, so the saved one goes back in, with the plugin
  // that sent it, if one did.
  const keyRefused = /authentication failed[^"]*\b40[13]\b/i;
  // The turns that ended on a refused key, by message, as this process saw them. A turn's last line can stream out before
  // its end is kept, so a line that ends a turn as refused asks the bot's provider what it last refused with.
  const refusedKey = new Map<string, string>();
  async function refusedNow(line: StreamLine, bot: string) {
    const message = line.error?.message ?? "";
    const said = keyRefused.test(message) ? Number(/\b40[13]\b/.exec(message)?.[0]) : undefined;
    if (line.stopReason !== "refused" && !said) return undefined;
    const provider = (await store.profiles.get(bot))?.provider ?? "";
    const status = said ?? providers.refusing(provider);
    return status === 401 || status === 403 ? keyWords(provider, status) : undefined;
  }
  // A 401 is the key; a 403 can be the key's permissions, or an account out of credit or quota.
  async function keyWords(provider: string, status: number) {
    const named = provider ? await providers.describe(provider).catch(() => null) : null;
    const label = named?.label ?? "The provider";
    // A name of its own, not one like 0.7.0's defaults, "OpenRouter key" or "ChatGPT plan".
    const own = named && !named.name.toLowerCase().includes(named.label.toLowerCase()) && !/ (key|plan|account)$/i.test(named.name);
    const whose = own ? `${named.name}'s` : "this provider's";
    return status === 403
      ? `${label} refused ${whose} key (HTTP 403): it may lack a permission, or the account may need credit or be over its quota. Check the account, or replace the key in Settings › Providers.`
      : `${label} rejected ${whose} key. Replace it in Settings › Providers.`;
  }
  const byPlugin = new Set((await store.sent.byPlugins()).map((row) => `${row.profileId}:${row.messageId}`));
  // The owner's messages sent through a plugin, such as a chat app, whose lines say which.
  const viaSent = new Set(
    (await store.sql<{ profileId: string; messageId: string }[]>`select profile_id, message_id from sent where via is not null`).map((row) => `${row.profileId}:${row.messageId}`),
  );
  // A message of the owner's that carried pills to the model stays the owner's, but its chat shows its own words too,
  // from `sent`, not what the model read.
  const carriedPills = new Set(
    (await store.sql<{ profileId: string; givenWith: string }[]>`select distinct profile_id, given_with from pills where given_with is not null`).map((row) => `${row.profileId}:${row.givenWith}`),
  );
  function withSent(id: string) {
    let rest = "";
    const fill = async (part: string) => {
      const line: StreamLine | null =
        part.includes('"turn_start"') || part.includes('"user_message"') || (part.includes('"turn_end"') && (stuck.size || refusedKey.size || part.includes('"refused"') || keyRefused.test(part))) ? JSON.parse(part) : null;
      // A turn fxbot ended, for a provider that kept refusing, says so.
      const why = line?.type === "turn_end" && stuck.get(line.messageId!);
      if (why) return JSON.stringify({ ...line, error: { name: "Error", message: why } }) + "\n";
      // A key the provider refused says which provider, and what to do.
      const refusal = line?.type === "turn_end" && (refusedKey.get(line.messageId!) ?? (await refusedNow(line, id)));
      if (refusal) return JSON.stringify({ ...line, error: { ...line?.error, message: refusal } }) + "\n";
      // A message that joined a turn has a line of its own, named by `id`.
      // The time a message starts with is the bot's: the page shows the message as it was written.
      if (line?.type === "user_message") {
        const joined = line.id ? await store.sent.get(id, line.id) : null;
        return JSON.stringify(joined ? { ...line, text: joined.input, files: joined.files, ...(joined.plugin ? { from: joined.plugin } : {}), ...(joined.via ? { via: joined.via } : {}) } : { ...line, text: unstamped(line.text ?? "") }) + "\n";
      }
      const key = `${id}:${line?.messageId}`;
      const sent = line?.type === "turn_start" && (line.input === undefined || byPlugin.has(key) || carriedPills.has(key) || viaSent.has(key)) && (await store.sent.get(id, line.messageId!));
      if (!sent) return line?.type === "turn_start" && typeof line.input === "string" ? JSON.stringify({ ...line, input: unstamped(line.input) }) + "\n" : part + "\n";
      const { plugin, via, ...saved } = sent;
      return JSON.stringify({ ...line, ...saved, ...(plugin ? { from: plugin } : {}), ...(via ? { via } : {}) }) + "\n";
    };
    return new TransformStream<string, string>({
      async transform(chunk, out) {
        const parts = (rest + chunk).split("\n");
        rest = parts.pop()!;
        for (const part of parts) out.enqueue(await fill(part));
      },
      flush: (out) => (rest ? out.enqueue(rest) : undefined),
    });
  }

  async function lines(profile: StoredProfile, sessionId: string, cursor: number) {
    return (await open(profile, sessionId))
      .stream(cursor)
      .pipeThrough(new TextDecoderStream() as TransformStream<Uint8Array, string>)
      .pipeThrough(withSent(profile.id))
      .pipeThrough(await withPills(profile.id, sessionId, cursor));
  }

  // Pills (docs/_completed/phases/phone-v3.md): a stream gives each of its chat's once, by the client's applyLine placed after the
  // turn it follows. One that follows no turn comes first, from the chat's start. Replayed, one comes after its turn's
  // end, or, when that came before the cursor, once the stream has caught up. Added while the stream is open, at once.
  type PillRow = { id: number; after: string | null; plugin: string; label: string; text: string; open: string | null; inContext: boolean };
  const pillLine = (r: PillRow) =>
    JSON.stringify({ type: "pill", pill: { id: r.id, after: r.after, label: r.label, ...(r.text ? { text: r.text } : {}), ...(r.open ? { open: r.open } : {}), from: r.plugin, ...(r.inContext ? { inContext: true } : {}) } }) + "\n";
  const pillsHeard = new Map<string, Set<(line: string) => void>>();
  async function withPills(profileId: string, sessionId: string, cursor: number) {
    const pills = await store.sql<PillRow[]>`select id, after, plugin, label, text, open, in_context from pills
      where profile_id = ${profileId} and session_id = ${sessionId} order by id`;
    const given = new Set<number>();
    let heard: ((line: string) => void) | undefined;
    let quiet: NodeJS.Timeout | undefined;
    const leave = () => {
      clearTimeout(quiet);
      const all = pillsHeard.get(sessionId);
      if (heard) all?.delete(heard);
      if (all && !all.size) pillsHeard.delete(sessionId);
      heard = undefined;
    };
    const give = (out: TransformStreamDefaultController<string>, rows: PillRow[]) => {
      for (const r of rows) if (!given.has(r.id)) (given.add(r.id), out.enqueue(pillLine(r)));
    };
    // The rest, once the replay has gone quiet: libfx gives a session's stored lines at once, then waits. It isn't asked
    // for the newest line's cursor: asking a session that a turn was starting in raced its own writing, and turns failed
    // with ConflictingIdentity, in phone's calls on the owner's dev (2026-11-25).
    const settle = (out: TransformStreamDefaultController<string>) => {
      clearTimeout(quiet);
      if (given.size < pills.length)
        quiet = setTimeout(() => {
          try {
            give(out, pills);
          } catch {
            leave();
          }
        }, 100);
    };
    return new TransformStream<string, string>({
      start(out) {
        if (cursor === 0) give(out, pills.filter((r) => r.after === null));
        settle(out);
        heard = (line) => {
          try {
            out.enqueue(line);
          } catch {
            leave();
          }
        };
        (pillsHeard.get(sessionId) ?? pillsHeard.set(sessionId, new Set()).get(sessionId)!).add(heard);
      },
      transform(chunk, out) {
        out.enqueue(chunk);
        if (pills.length && chunk.includes('"turn_end"')) {
          const id = (JSON.parse(chunk) as StreamLine).messageId;
          give(out, pills.filter((r) => r.after === id));
        }
        settle(out);
      },
      flush: () => leave(),
    });
  }
  // In-context pills a chat hasn't given the model yet, as they go ahead of a message.
  const pending = (profileId: string, sessionId: string) =>
    store.sql<PillRow[]>`select id, after, plugin, label, text, open, in_context from pills
      where profile_id = ${profileId} and session_id = ${sessionId} and in_context and given_with is null order by id`;
  const pillText = (rows: PillRow[]) => rows.map((r) => `[From ${r.plugin}, ${r.label}:]${r.text ? `\n${r.text}` : ""}`).join("\n\n");

  // One start-over of a bot's own chat at a time. A send to that chat, and a provider switch, wait for the one running;
  // a start-over a message asked for holds it until that message is in the new chat, so one sent meanwhile lands after.
  const moving = new Map<string, Promise<void>>();
  const deliveries = new Map<string, Set<Promise<void>>>();
  async function admit(id: string) {
    while (moving.has(id)) await moving.get(id);
    let resolve!: () => void;
    const promise = new Promise<void>((done) => (resolve = done));
    const all = deliveries.get(id) ?? deliveries.set(id, new Set()).get(id)!;
    all.add(promise);
    return () => {
      all.delete(promise);
      if (!all.size) deliveries.delete(id);
      resolve();
    };
  }
  async function hold(id: string) {
    while (moving.has(id)) await moving.get(id);
    let release!: () => void;
    moving.set(id, new Promise<void>((done) => (release = done)));
    await Promise.all(deliveries.get(id) ?? []);
    return () => (moving.delete(id), release());
  }

  // Starts the bot's own chat over: a new session, whose handoff is a summary of the chat so far that answers `ask`.
  // The provider that ran the chat summarizes its session from its checkpoint, or else `provider` summarizes the stored
  // messages, after the earlier handoff. A turn still running in the old session is cancelled first, and each open
  // stream of the chat ends with a moved line. A provider switch is one: it moves the bot to `provider`.
  async function startOver(profile: StoredProfile, options: { ask: string; heading: (from: string, to: string) => string; provider?: string; model?: string; tail?: boolean }) {
    const { ask, heading, provider = profile.provider, model = profile.model, tail = false } = options;
    const [from, to] = [await providers.get(profile.provider).catch(() => null), await providers.get(provider)];
    const previous = profile.handoff ? [profile.handoff] : [];
    if (from) await (await open(profile, profile.sessionId!)).cancel().catch(() => {});
    let summary: string;
    // When the model itself failed, asking the same provider and model again from the transcript only doubles the wait.
    let failed: { model: string; error: Error } | undefined;
    try {
      if (!from) throw new Error("the old provider is gone");
      const oldModel = await modelFor(profile);
      const checkpoint = await (await providers.agentFor(from.id, oldModel)).session(profile.sessionId!).checkpoint();
      summary = await summarize(await providers.options(from), oldModel, instructionsFor(profile), ask, checkpoint).catch((error: Error) => {
        failed = { model: oldModel, error };
        throw error;
      });
    } catch {
      const newModel = model || to.model || fail(400, `Pick a model for ${to.name} first: the old provider could not summarize the chat.`);
      if (failed && from?.id === to.id && failed.model === newModel) fail(502, `The chat could not be summarized: ${failed.error.message}`);
      const known = (await providers.models(to.id).catch(() => [])).find((m) => m.id === newModel);
      const transcript = await history.transcript(profile.id, profile.sessionId!, ((to.contextWindow ?? known?.contextWindow ?? 32_000) * 4) / 2);
      summary = await summarize(await providers.options(to), newModel, [profile.instructions].filter(Boolean), ask, undefined, [...previous, transcript].join("\n\n"))
        .catch((error: Error) => fail(502, `The chat could not be summarized: ${error.message}`));
    }
    // With `tail`, as /compact asks, the last messages word for word, as idle compaction's summary has them.
    const words = tail ? await history.lastWords(profile.id, profile.sessionId!, 6000) : "";
    const rest = tail ? [...(words ? [`The last messages, word for word:\n${words}`] : []), "This summary is for reference. Don't act on it by itself: answer the next message."] : [];
    return restart(profile, provider, model, [`${heading(from?.name ?? "a removed provider", to.name)}${await covering(profile.id, profile.sessionId!)}:`, summary, ...rest].join("\n\n"));
  }
  // What a summary covers, and when it was written, for its heading: a bot reads it as old as it is.
  async function covering(id: string, sessionId: string) {
    const span = await history.span(id, sessionId);
    return ` (${span ? `from ${span.first} to ${span.last}; ` : ""}written ${when(new Date(), zone())})`;
  }
  // The bot's own chat, begun again: a new session on `provider`, whose handoff goes in the bot's instructions. Each
  // open stream of the chat ends with a moved line.
  async function restart(profile: StoredProfile, provider: string, model: string, handoff: string) {
    // In-context pills the old chat never gave the model go with its handoff.
    const left = profile.sessionId ? await pending(profile.id, profile.sessionId) : [];
    if (left.length) handoff = `${handoff}\n\n${pillText(left)}`;
    if (Buffer.byteLength([profile.instructions, `${handoff}\n\nSearch earlier messages with chat_history.`].filter(Boolean).join("\n\n")) > 64 * 1024)
      fail(400, "The bot's instructions and handoff are over 64 KiB.");
    if (left.length) await store.sql`update pills set given_with = 'handoff' where id in ${store.sql(left.map((r) => r.id))}`;
    const sessionId = await (await providers.agentFor(provider, "")).newSessionId();
    const saved = (await store.profiles.update(profile.id, { provider, model, sessionId, handoff })) ?? fail(404, "profile not found");
    // The chat it leaves is one of the bot's past sessions, with the provider it ran on and the handoff it began from.
    if (profile.sessionId)
      await store.sql`insert into own_chats (id, profile_id, provider, handoff) values (${profile.sessionId}, ${profile.id}, ${profile.provider}, ${profile.handoff ?? null}) on conflict (id) do nothing`
        .catch((error: Error) => console.error(`Could not keep ${profile.name}'s chat in its past sessions: ${error.message}`));
    for (const stream of following.get(profile.id) ?? []) stream.move(sessionId);
    return saved;
  }

  // libfx makes a bot's own chat in the World at its first message, under the id the chat got when it began, and
  // world-postgres refuses to make one whose id is more than a day old (validateUlidTimestamp). So a chat that started
  // over and then had no message for a day could take none. A message to a chat the World hasn't made, whose id is more
  // than half a day old, first moves it to a new id, with its messages, pills, and uploads' tags, in one transaction. Its
  // handoff stays, and each open stream of the chat ends with a moved line. If that fails, the message goes as before.
  async function renew(profile: StoredProfile) {
    const old = profile.sessionId;
    if (!old?.startsWith("wrun_") || Date.now() - began(old) < 12 * 60 * 60_000) return profile;
    try {
      if ((await store.sql`select 1 from workflow.workflow_runs where id = ${old}`).length) return profile;
      const sessionId = await (await providers.agentFor(profile.provider, "")).newSessionId();
      const moved = await store.sql.begin(async (sql) => {
        if (!(await sql`update profiles set session_id = ${sessionId} where id = ${profile.id} and session_id = ${old} returning id`).length) return false;
        for (const table of ["messages", "pills", "library_tags"]) await sql`update ${sql(table)} set session_id = ${sessionId} where profile_id = ${profile.id} and session_id = ${old}`;
        return true;
      });
      if (moved) {
        console.log(`${profile.name}'s chat had no message for ${Math.floor((Date.now() - began(old)) / 3_600_000)} hours after it began, so it moves to a new id, with what it had.`);
        for (const stream of following.get(profile.id) ?? []) stream.move(sessionId);
      }
      return await get(profile.id);
    } catch (error) {
      console.error(`Could not move ${profile.name}'s chat to a new id: ${(error as Error).message}`);
      return profile;
    }
  }

  // Idle compaction. Every minute, a bot's own chat that has had no message for the owner's setting, and whose text is
  // at least the owner's size, 30,000 tokens unless set, at 4 bytes a token, is summarized and begun again from the
  // summary and its last messages, so the owner's next message reads those and not the whole chat. Not while a turn of
  // the bot runs, it waits on the owner, or its chat is starting over. One bot at a time, and once for each idle spell:
  // `tried` keeps the newest message each bot was looked at for, and the size it was held to, so a failure isn't tried
  // again until a new one comes, and a chat too short is looked at again when the owner lowers the size. A message to
  // the chat while its summary is written calls it off, and the chat stays as it was.
  const tried = new Map<string, string>();
  const compacting = new Map<string, AbortController>();
  let sweeping = false;
  async function idleSweep() {
    if (sweeping) return;
    sweeping = true;
    try {
      const settings = await store.settings.get();
      if (!settings.idleCompactMinutes) return;
      const idle = await store.sql<{ id: string; last: string }[]>`select p.id, m.last::text as last from profiles p
        cross join lateral (select max(id) as last, max(created_at) as at from messages where profile_id = p.id and session_id = p.session_id) m
        where p.session_id is not null and coalesce(p.provider, '') <> '' and p.moved_at is null and m.at < now() - make_interval(mins => ${settings.idleCompactMinutes}) order by m.at`;
      for (const { id, last } of idle) if (tried.get(id) !== `${last}@${settings.idleCompactTokens}`) await compactIdle(id, last, settings).catch((error: Error) => console.error(`Could not compact a chat while idle: ${error.message}`));
    } finally {
      sweeping = false;
    }
  }
  // A chat's length, its own or a plugin's session: its text, what was said, thought, and called, as history keeps it,
  // and the documents the owner sent in it, as the messages carried them. A checkpoint carries the bytes of its images
  // too, so a short chat with a photo or a few screenshots would count as long.
  async function sizeOf(id: string, sessionId: string) {
    const [{ size }] = await store.sql<{ size: number }[]>`select (
        (select coalesce(sum(octet_length(text)), 0) from messages where profile_id = ${id} and session_id = ${sessionId})
        + (select coalesce(sum(octet_length(case when l.type = ${pdf} then left(l.text, ${pdfShown}) else l.text end)), 0)
           from library l join library_tags t on t.item_id = l.id
           where t.profile_id = ${id} and t.session_id = ${sessionId} and l.kind = 'document' and l.origin = 'uploaded')
      )::int as size`;
    return size;
  }
  // A summary of a bot's chat, its own or a plugin's session on its provider now. With `settings`, by the model the owner
  // picked for compaction, unless its window is known and smaller than the chat, at 4 bytes a token; else by the bot's
  // own. The chat's own provider reads its checkpoint, under any of its models. Another reads the stored messages, and
  // so does the chat's own when libfx has no checkpoint to give, as for a long chat whose images pass its 4 MiB.
  async function summaryOf(profile: StoredProfile, sessionId: string, ask: string, size: number, settings?: Pick<Settings, "compactProvider" | "compactModel">, signal?: AbortSignal) {
    const own = await modelFor(profile);
    const chat = await providers.get(profile.provider);
    const checkpoint = await (await providers.agentFor(chat.id, own))
      .session(sessionId)
      .checkpoint()
      .catch((error: Error) => void console.log(`${profile.name}'s chat had no checkpoint to summarize (${error.message}), so its messages are summarized.`));
    let by = { provider: chat, model: own };
    if (settings?.compactProvider && settings.compactModel) {
      const window = await providers.contextWindow(settings.compactProvider, settings.compactModel).catch(() => undefined);
      const tokens = Math.ceil(size / 4);
      if (window && window < tokens) console.log(`${profile.name}'s chat, about ${tokens.toLocaleString("en-US")} tokens, is more than ${settings.compactModel} takes (${window.toLocaleString("en-US")}), so ${own} summarizes it.`);
      else by = { provider: await providers.get(settings.compactProvider), model: settings.compactModel };
    }
    const handoff = profile.handoff && sessionId === profile.sessionId ? [profile.handoff] : [];
    const text =
      by.provider.id === chat.id && checkpoint
        ? await summarize(await providers.options(chat), by.model, instructionsFor(profile, sessionId), ask, checkpoint, undefined, 120_000, signal)
        : await summarize(await providers.options(by.provider), by.model, [profile.instructions].filter(Boolean), ask, undefined,
            [...handoff, await history.transcript(profile.id, sessionId, (((await providers.contextWindow(by.provider.id, by.model).catch(() => undefined)) ?? 32_000) * 4) / 2)].join("\n\n"),
            120_000, signal);
    return { text, model: by.model };
  }
  async function compactIdle(id: string, last: string, settings: Pick<Settings, "idleCompactMinutes" | "idleCompactTokens" | "compactProvider" | "compactModel">) {
    const idle = (profile: StoredProfile | null | undefined): profile is StoredProfile => {
      const now = profile && withBusy(profile);
      return Boolean(now && !now.busy && !now.waiting && now.sessionId && !moving.has(id));
    };
    if (!idle(await store.profiles.get(id))) return;
    tried.set(id, `${last}@${settings.idleCompactTokens}`);
    const call = new AbortController();
    compacting.set(id, call);
    const done = await hold(id);
    try {
      // Read again under the hold: a message may have come meanwhile.
      const profile = await store.profiles.get(id);
      if (call.signal.aborted || !profile?.sessionId || withBusy(profile).busy || withBusy(profile).waiting) return;
      const [{ newest }] = await store.sql<{ newest: string | null }[]>`select max(id)::text as newest from messages where profile_id = ${id} and session_id = ${profile.sessionId}`;
      if (newest !== last) return;
      const size = await sizeOf(id, profile.sessionId);
      if (size < settings.idleCompactTokens * 4) return;
      const { text: summary, model: by } = await summaryOf(profile, profile.sessionId, idleAsk, size, settings, call.signal);
      if (call.signal.aborted) return;
      const words = await history.lastWords(id, profile.sessionId, 6000);
      const handoff = [
        `Earlier conversation, summarized after ${settings.idleCompactMinutes} minutes idle${await covering(id, profile.sessionId)}:`,
        summary,
        ...(words ? [`The last messages, word for word:\n${words}`] : []),
        "This summary is for reference. Don't act on it by itself: answer the next message.",
      ].join("\n\n");
      if (call.signal.aborted) return;
      await restart(profile, profile.provider, profile.model, handoff);
      console.log(`Compacted ${profile.name}'s chat while idle, from ${Math.round(size / 1024).toLocaleString("en-US")} KB of text, with ${by}.`);
    } catch (error) {
      if (!call.signal.aborted) throw error;
    } finally {
      compacting.delete(id);
      done();
    }
  }
  const idleTimer = setInterval(() => void idleSweep().catch((error: Error) => console.error(`Idle compaction: ${error.message}`)), 60_000);
  idleTimer.unref();
  // Titles for the bots' past sessions, a few each minute (past.ts).
  const titleTimer = setInterval(() => void past.sweep().catch((error: Error) => console.error(`Titling past sessions: ${error.message}`)), 60_000);
  titleTimer.unref();

  async function switchProvider(profile: StoredProfile, next: string, model: string) {
    compacting.get(profile.id)?.abort();
    const done = await hold(profile.id);
    try {
      return await startOver((await store.profiles.get(profile.id)) ?? profile, {
        provider: next,
        model,
        ask: switchAsk,
        heading: (from, to) => `Earlier conversation, summarized when this bot moved from ${from} to ${to}`,
      });
    } finally {
      done();
    }
  }

  // The open streams of each bot's own chat. A start-over writes a moved line to each, naming the new session, and
  // ends it.
  const following = new Map<string, Set<{ move: (sessionId: string) => void }>>();
  function follow(id: string, source: ReadableStream<Uint8Array>) {
    const reader = source.getReader();
    const streams = following.get(id) ?? following.set(id, new Set()).get(id)!;
    let closed = false;
    const entry = { move: (_: string) => {} };
    const leave = () => (streams.delete(entry), streams.size || following.delete(id));
    return new ReadableStream<Uint8Array>({
      start(controller) {
        entry.move = (sessionId) => {
          leave();
          if (closed) return;
          closed = true;
          controller.enqueue(new TextEncoder().encode(JSON.stringify({ type: "moved", sessionId }) + "\n"));
          controller.close();
          void reader.cancel().catch(() => {});
        };
        streams.add(entry);
      },
      async pull(controller) {
        const { done, value } = await reader.read().catch(() => ({ done: true, value: undefined }));
        if (closed) return;
        if (!done) return controller.enqueue(value!);
        closed = true;
        leave();
        controller.close();
      },
      cancel() {
        closed = true;
        leave();
        return reader.cancel();
      },
    });
  }

  // Every line of the bot's chat from `cursor` on as NDJSON, staying open for new ones. Cancel it to stop.
  // A bot with no session yet, or whose provider is gone, has nothing to replay, so its stream ends at once. When the
  // chat starts over, the stream ends with a moved line naming the new session. `session` is the one `cursor` is
  // in, and a chat that moved from it since answers that line alone. The page's, and since 0.15.0 a plugin's.
  async function ownStream(id: string, cursor = 0, session?: string): Promise<ReadableStream<Uint8Array>> {
    const profile = await get(id);
    if (!Number.isInteger(cursor) || cursor < 0) fail(400, "cursor must be a whole number");
    if (session && profile.sessionId && session !== profile.sessionId)
      return new ReadableStream({ start: (c) => (c.enqueue(new TextEncoder().encode(JSON.stringify({ type: "moved", sessionId: profile.sessionId }) + "\n")), c.close()) });
    if (!profile.sessionId || !providers.has(profile.provider)) return new ReadableStream({ start: (controller) => controller.close() });
    return follow(id, (await lines(profile, profile.sessionId, cursor)).pipeThrough(new TextEncoderStream()));
  }
  // The cursor of the newest line in the bot's chat, 0 for none. A stream opened after asking replays up to it, then
  // follows, so a page can show the replay at once.
  async function ownEnd(id: string) {
    const profile = await get(id);
    return profile.sessionId && providers.has(profile.provider) ? sessions.end(profile.sessionId) : 0;
  }
  // One of the bot's past sessions, as the bot with the provider it ran on while that's added: a session runs only on
  // its own provider's agent. Its lines from `cursor` on, then each new one, with no moved line; the cursor of its
  // newest line; and Stop for the turn running in it, whoever started that.
  async function pastOne(id: string, session: string) {
    const profile = await get(id);
    const of = (await past.of(profile, session)) ?? fail(404, "session not found");
    return of.provider && of.provider !== profile.provider && providers.has(of.provider) ? { ...profile, provider: of.provider } : profile;
  }
  async function pastStream(id: string, session: string, cursor = 0): Promise<ReadableStream<Uint8Array>> {
    if (!Number.isInteger(cursor) || cursor < 0) fail(400, "cursor must be a whole number");
    return (await lines(await pastOne(id, session), session, cursor)).pipeThrough(new TextEncoderStream());
  }
  const pastEnd = async (id: string, session: string) => (await pastOne(id, session), sessions.end(session));
  const stopPast = async (id: string, session: string) => (await open(await pastOne(id, session), session)).cancel();

  // Stops the turn running in the bot's own chat, whoever started it. A message that hadn't joined it runs next.
  async function stopOwn(id: string) {
    const profile = await get(id);
    if (profile.sessionId) await (await open(profile, profile.sessionId)).cancel();
  }

  // A plugin's session, which must be its own, for this bot, on the bot's provider now.
  async function pluginSession(plugin: string, profile: StoredProfile, session: string) {
    const [row] = await store.sql<{ provider: string; plugin: string }[]>`select provider, plugin from plugin_sessions where id = ${session} and profile_id = ${profile.id}`;
    if (row?.plugin !== plugin) fail(404, "session not found");
    if (row.provider !== profile.provider) fail(409, "This session started on the bot's earlier provider. Make a new one.");
  }

  // A message to a bot's own chat, or to a plugin's session for it. Resolves once libfx has stored the prompt; the reply
  // arrives on the stream. libfx takes at most 8 images, 3.75 MiB each and 6 MiB together. A plugin's message names it,
  // and can show other words and another name in the chat than the model gets, and the owner's words it carries on. One
  // the owner sent through a plugin, such as a chat app, is theirs, and `via` says which. One the owner sends to a session
  // from the bot's past sessions is `earlier`: it waits for a turn running there, joins none, and none joins it.
  async function deliver(id: string, { text, messageId, files = [] }: Message, { session, from, shown, label, steer, asked, effort, via, earlier }: { session?: string; from?: string; shown?: string; label?: string; steer?: boolean; asked?: string; effort?: string; via?: { plugin: string; label: string }; earlier?: boolean } = {}) {
    // A message to the bot's own chat calls off an idle compaction, and waits for any other start-over of it.
    if (!session) {
      compacting.get(id)?.abort();
      while (moving.has(id)) await moving.get(id);
    }
    let profile = here(await get(id));
    if (!Array.isArray(files) || files.length > 8) fail(400, "files must be a list of at most 8");
    if (typeof text !== "string" || (!text.trim() && !files.length)) fail(400, "text is required");
    if (typeof messageId !== "string" || !/^[\w.-]{1,128}$/.test(messageId)) fail(400, "messageId must be 1 to 128 letters, digits, '.', '_', or '-'");
    if (asked !== undefined && (typeof asked !== "string" || asked.length > 8000)) fail(400, "asked must be text, up to 8,000 characters");
    if (effort !== undefined && (typeof effort !== "string" || !/^[A-Za-z0-9._-]{1,64}$/.test(effort.trim()))) fail(400, "effort must be a level's name, such as low");
    if (!(await modelFor(profile))) fail(400, "No model. Pick a default model for this bot's provider in Settings, or give the bot one.");
    // One of the bot's past sessions, on the provider it ran on.
    let pastOf: { own: boolean; handoff: string | null } | undefined;
    if (session && earlier) {
      const of = (await past.of(profile, session)) ?? fail(404, "session not found");
      const why = await past.why(profile, of.provider);
      if (why) fail(409, why);
      pastOf = { own: of.own, handoff: of.handoff };
    } else if (session) await pluginSession(from!, profile, session);
    // Saved before the prompt, so a restart still finds the session and every upload knows its chat. A concurrent
    // first send keeps the id already saved.
    else if (!profile.sessionId) profile = (await store.profiles.claimSession(id, await (await providers.agentFor(profile.provider, "")).newSessionId())) ?? fail(404, "profile not found");
    let sessionId = session ?? profile.sessionId!;
    const by = { ...(from ? { from } : {}), ...(asked?.trim() ? { asked } : {}) };
    let done: (() => void) | undefined;
    // /fresh at the start of the owner's message to the bot's own chat starts the chat over, aimed at the rest of it.
    let startOverAsk: string | undefined;
    let compact = false;
    if (!session && !from && freshCommand.test(text)) {
      text = text.replace(freshCommand, "").trim();
      startOverAsk = freshAsk(text.slice(0, 4000));
    } else if (!session && !from && compactCommand.test(text)) {
      // /compact: the same, from a summary of the whole chat, and nothing goes to the new one.
      startOverAsk = compactAsk(text.replace(compactCommand, "").trim().slice(0, 4000));
      text = "";
      compact = true;
    }
    // Plugins may change the message, or handle it themselves, and then no turn runs. A plugin may start the bot's own
    // chat over too, when /fresh didn't.
    if (packages.hooked("message")) {
      const event = { bot: id, session: sessionId, text, files, ...by };
      const answer = await packages.run("message", event);
      if (answer?.handled) return { messageId, sessionId, handled: true as const };
      ({ text, files } = event);
      if (typeof text !== "string" || !Array.isArray(files)) fail(400, "A plugin left this message without text or files.");
      if (answer?.startOver && !session) startOverAsk ??= answer.startOver.ask;
    }
    // Starting over: only a chat with messages, and only once for a message, so a retry of one that went through runs
    // nothing new.
    if (startOverAsk !== undefined) {
      done = await hold(id);
      try {
        profile = await get(id);
        const [{ any, seen }] = await store.sql<{ any: boolean; seen: boolean }[]>`select
          exists (select 1 from messages where profile_id = ${id} and session_id = ${profile.sessionId}) as any,
          exists (select 1 from messages where profile_id = ${id} and message_id = ${messageId} and role = 'user') as seen`;
        if (compact && !any) fail(400, "There's nothing to compact yet.");
        if (any && !seen)
          profile = await startOver(profile, { ask: startOverAsk, tail: compact, heading: () => (compact ? "Earlier conversation, compacted when the owner asked" : "Earlier conversation, summarized when the chat started over") });
        sessionId = profile.sessionId!;
      } catch (error) {
        done();
        throw error;
      }
    } else if (!session) done = await admit(id);
    try {
      if (!session) {
        profile = await renew(startOverAsk === undefined ? await get(id) : profile);
        sessionId = profile.sessionId!;
      }
      return await prompt();
    } finally {
      done?.();
    }
  async function prompt() {
    // A plugin that took everything out of the message leaves nothing to send.
    if (!text.trim() && !files.length) return { messageId, sessionId, handled: true as const };
    // A skill named as $name, or /name at the start, goes with the message, so the bot has it without asking.
    const skilled = skills.invoked(id, text);
    const input = files.length || skilled.length ? await attach(profile, sessionId, text, messageId, files, skilled, label ?? from, shown, from ?? via?.plugin, via?.label) : text;
    if ((from || via) && input === text) await saveSent(id, messageId, { input: shown ?? text, files: [], plugin: from && (label ?? from), via: via?.label }, from ?? via?.plugin);
    const names = files.length ? `\n[files: ${files.map((f) => f.name).join(", ")}]` : "";
    const sent: Sent = { text, ...by, steer };
    // What the bot reads starts with when it was sent. History, hooks, and the page keep the message as it was.
    const at = sentLine(new Date(), zone(), via?.label);
    const read: typeof input = typeof input === "string" ? `${at}\n${input}` : [{ type: "text", text: at }, ...input];
    try {
      // A message to a chat with a turn running joins it, when the turn takes messages and this one may: the owner's
      // always, and a plugin's that asks, in the bot's own chat or a session of the plugin's own, unless it has an image,
      // since an image ends the running turn. libfx runs it as the next turn if the running one ended meanwhile, so it's
      // read either way. Nothing is read when it joined.
      if (session && !pastOf) await afterOwner(sessionId);
      const running = pastOf || (from && (!steer || files.some((f) => f.type.startsWith("image/")))) ? undefined : working.get(sessionId)?.[0];
      if (running?.steerable && running.messageId !== messageId) {
        const chat = await open(profile, sessionId, messageId);
        steers.set(messageId, { ...sent, session: sessionId });
        // Only text joins a turn, so a skill goes as text. libfx would end the turn for it, as for an image.
        const joining = Array.isArray(read) ? read.map((block) => (block.type === "resource" ? { type: "text" as const, text: block.resource.text } : block)) : read;
        // A reader on each side of it. One reads from the stream's end, and a steer that came too late can start its turn
        // at once, which the one after it would miss. The one before it ends first if the chat has gone quiet.
        const before = chat.resume();
        await before.accepted;
        finish(profile, chat, sessionId, before, sent, "next");
        await chat.steer(joining, { messageId }).catch((error) => {
          steers.delete(messageId);
          throw error;
        });
        if (from) (running.joined ??= []).push(from);
        finish(profile, chat, sessionId, chat.resume(), sent, "next");
        await history.record(id, sessionId, messageId, "user", text + names);
        return { messageId, sessionId, joined: running.messageId };
      }
      // A plugin's session is followed as the bot's own chat is when the plugin steers in it, so a later steer finds its turn.
      const own = session && !steer ? undefined : workingOn(id, messageId, sent);
      if (own && !readers.has(turnKey(sessionId, messageId)) && !working.get(sessionId)?.some((t) => t.messageId === messageId)) working.set(sessionId, [...(working.get(sessionId) ?? []), own]);
      // The owner's message to a past session waits for a turn running there, such as a chat app's, then runs alone, with
      // the chat "past"'s tools.
      if (pastOf) {
        await quiet(sessionId);
        ownersTurns.set(sessionId, messageId);
      }
      // A messageId the session already accepted runs nothing new and resolves to the same ids. A message's own thinking
      // level is its turn's.
      const chat = await open(profile, sessionId, messageId, effort?.trim(), pastOf);
      // In-context pills the chat hasn't given the model go ahead of a message that starts a turn, once. The chat still
      // shows the message alone, from `sent`.
      const carried = await pending(id, sessionId);
      const block = carried.length ? `${pillText(carried)}\n\n` : "";
      const turn = chat.prompt(block ? (typeof read === "string" ? `${block}${read}` : [{ type: "text" as const, text: block }, ...read]) : read, { messageId });
      const accepted = await turn.accepted;
      const settled = await Promise.race([turn.result, Promise.resolve(null)]);
      if (settled?.repeated) {
        if (own) drop(sessionId, messageId);
        unmark(sessionId, messageId);
        return accepted;
      }
      if (carried.length) {
        await store.sql`update pills set given_with = ${messageId} where id in ${store.sql(carried.map((r) => r.id))} and given_with is null`;
        if (!from && input === text) await store.sent.save(id, messageId, { input: shown ?? text, files: [] });
        carriedPills.add(`${id}:${messageId}`);
      }
      await history.record(id, accepted.sessionId, messageId, "user", text + names);
      if (readers.has(turnKey(accepted.sessionId, messageId)) || working.get(sessionId)?.some((entry) => entry.messageId === messageId && entry !== own)) return accepted;
      // A turn behind another starts when that one ends.
      const first = own ? working.get(sessionId)?.[0] : workingOn(id, messageId, sent);
      if (first?.messageId === messageId) begun(id, accepted.sessionId, first);
      finish(profile, chat, accepted.sessionId, turn, sent, own && "own");
      return accepted;
    } catch (error) {
      if (!session || steer) drop(sessionId, messageId);
      unmark(sessionId, messageId);
      // libfx throws a TypeError or RangeError for a prompt it refuses, such as an image whose bytes are not its type.
      throw error instanceof TypeError || error instanceof RangeError ? Object.assign(error, { status: 400 }) : error;
    }
  }
  }

  // Until the owner turns on unvetted plugins, only the ones in fxbot's lists can be looked at and added. Ones already
  // installed keep working and updating.
  const vetted = async () => !(await store.settings.get()).unvetted;
  async function allowed(ref: PluginRef) {
    if (!(await vetted())) return;
    const listed = isRepo(ref)
      ? registry.ourPackage(String(ref.repo))
      : isSkill(ref)
        ? registry.ourSkill(ref.skill)
        : "registry" in ref && ref.from === "fxbot" && (await registry.lookup(String(ref.registry), "fxbot"));
    if (!listed) fail(400, "This plugin isn't on fxbot's list. To add it, turn on Show unlisted plugins in Plugins, on Browse.");
  }
  // A plugin with its label, as the list gives it. The packages come along so a server a plugin brought gets none.
  async function labeled<P extends Promise<Plugin>>(plugin: P): Promise<Awaited<P>> {
    const one = await plugin;
    return (await registry.tiered([one, ...packages.list().filter((p) => p.id !== one.id)]))[0] as Awaited<P>;
  }

  // A turn left open by a process that died waits for the session's next prompt unless resumed.
  for (const profile of await store.profiles.list()) {
    if (!profile.sessionId || !providers.has(profile.provider)) continue;
    const session = await open(profile, profile.sessionId).catch(() => null);
    if (!session) continue;
    const turn = session.resume();
    resumed.set(profile.sessionId, turn);
    finish(profile, session, profile.sessionId, turn, undefined, "own");
  }

  const move = createMove({
    sql: store.sql,
    world: sessions.world,
    version,
    dataDir,
    secretKey: key,
    getProfile: (id) => store.profiles.get(id),
    removeProfile: (id) => removeBot(id, true),
    stopTurns: (bot) => stopTurns((turn) => turn.bot === bot),
    leaving,
    away,
    providers,
    plugins: packages,
    forBot: (kind, bot, id, on) => (kind === "mcp" ? mcp.forBot(bot, id, on) : kind === "skill" ? skills.forBot(bot, id, on) : packages.forBot(bot, id, on)),
    servers: {
      preview: (ref) => mcp.preview(ref as never),
      add: (ref, hash) => mcp.add(ref as never, hash),
      setSecrets: (id, input) => mcp.setSecrets(id, input),
      change: (id, input) => mcp.change(id, input),
      remove: (id) => mcp.remove(id),
    },
    skills: {
      preview: (ref) => skills.preview(ref as never),
      add: (ref, hash) => skills.add(ref as never, hash),
      change: (id, input) => skills.change(id, input),
      remove: (id) => skills.remove(id),
    },
  });
  async function removeBot(id: string, replaced = false) {
    await stopTurns((turn) => turn.bot === id);
    await store.profiles.remove(id, replaced);
    away.delete(id);
  }

  return {
    profiles: {
      // A bot's memories: newest first, or matches for `query`, and the owner's own additions and changes.
      memories: {
        list: async (id: string, query?: { query?: string; limit?: number }) => (await get(id), memories.list(id, query)),
        add: async (id: string, text: unknown) => (await get(id), memories.add(id, text)),
        update: async (id: string, memoryId: string, text: unknown) => (await get(id), memories.update(id, memoryId, text)),
        remove: async (id: string, memoryId: string) => (await get(id), memories.remove(id, memoryId)),
        // Makes one of the bot's memories the team's: it leaves the bot's own list. Not a private bot's, which stay its own.
        async share(id: string, memoryId: string) {
          const profile = await get(id);
          if (profile.private) fail(400, `${profile.name} is private, so its memories stay its own. Add one for every bot in Settings › Memory instead.`);
          return memories.share(id, memoryId);
        },
      },
      list: async () => (await store.profiles.list()).map(withBusy),
      get: async (id: string) => withBusy(await get(id)),
      async create(input: Partial<Fields>) {
        const values = fields(input, true) as Fields;
        values.provider = await provider(values.provider || (await store.settings.get()).defaultProvider);
        return withBusy(await store.profiles.create(values));
      },
      // A new provider for a bot with a chat runs the switch. A new provider without a new model follows its default.
      // `private` and `reads` are checked against the other bots (privacy, below).
      async update(id: string, input: ProfileUpdate) {
        const profile = await get(id);
        if (input.pinned !== undefined) {
          if (typeof input.pinned !== "boolean") fail(400, "pinned must be true or false");
          if (!(await store.profiles.pin(id, input.pinned))) fail(400, `Up to ${maxPinned} bots can be pinned. Unpin one first.`);
        }
        if (input.teamMemories !== undefined && typeof input.teamMemories !== "boolean") fail(400, "teamMemories must be true or false");
        const { provider: next, ...values } = { ...fields(input, false), ...(input.teamMemories === undefined ? {} : { teamMemories: input.teamMemories }), ...(await privacy(profile, input)) };
        if (next === undefined || next === profile.provider) return withBusy((await store.profiles.update(id, values))!);
        await provider(next);
        if (!next && profile.sessionId) fail(400, "A bot with a chat needs a provider. Pick another one instead.");
        const model = values.model ?? "";
        const saved = (await store.profiles.update(id, { ...values, model: profile.model }))!;
        return withBusy((await (profile.sessionId ? switchProvider(saved, next, model) : store.profiles.update(id, { provider: next, model })))!);
      },
      // The owner's order for some bots, such as the sidebar's list after a drag. Ids it doesn't know change nothing, and
      // it answers the whole list in its new order.
      async order(ids: unknown) {
        if (!Array.isArray(ids) || ids.length > 1000 || !ids.every((one) => typeof one === "string") || new Set(ids).size !== ids.length) fail(400, "ids must be a list of bot ids, each once");
        await store.profiles.order(ids as string[]);
        return (await store.profiles.list()).map(withBusy);
      },
      async remove(id: string) {
        await get(id);
        await removeBot(id);
      },
      // Moves the bot to another fxbot: one file, locked with the owner's passphrase, which the other fxbot imports
      // (move.ts). Once the file is made, the bot runs nothing here, until it's deleted or brought back.
      export: (id: string, passphrase: unknown, progress?: MoveProgress) => move.export(id, passphrase, progress),
      // What its file would hold, before it's made.
      exportCounts: (id: string) => move.counts(id),
      // A moved bot, back to run here as before.
      async back(id: string) {
        const profile = await get(id);
        if (!profile.movedAt) fail(400, `${profile.name} hasn't moved.`);
        await store.sql`update profiles set moved_at = null where id = ${id}`;
        away.delete(id);
        return withBusy(await get(id));
      },
      // Stops the turn running in the bot's own chat, whoever started it (stopOwn), or in one of its past sessions.
      stop: (id: string, session?: string) => (session ? stopPast(id, session) : stopOwn(id)),
      // A page of the bot's past sessions, newest first, with the `before` of the next (past.ts), and one of them.
      sessions: async (id: string, query?: { before?: string; limit?: number }) => past.list(await get(id), query),
      session: async (id: string, session: string) => (await past.get(await get(id), session)) ?? fail(404, "session not found"),
      // The bot's skills, for the $ and / picker in its chat.
      // Its skills, then its plugins' commands, for the $ and / list.
      // Then the commands: core's, then the plugins', leaving out one that has a core command's name.
      skills: async (id: string): Promise<BotSkill[]> => (
        await get(id),
        [...skills.listFor(id), ...[...coreCommands, ...packages.commands(id).filter((c) => !coreCommands.some((own) => own.name === c.name))].map((c) => ({ ...c, command: true as const }))]
      ),
      // The bot's chats before its current one, which a provider switch leaves behind.
      async earlier(id: string) {
        const profile = await get(id);
        return history.earlier(id, profile.sessionId);
      },
    },

    settings: {
      get: async (): Promise<Settings> => ({ ...(await store.settings.get()), ...(await embeddings.settings()) }),
      // Any of the fields. A new remote source embeds a test string first, and keeps the old one if that fails.
      async update(input: Partial<Settings>) {
        if (input.defaultProvider !== undefined) {
          if (typeof input.defaultProvider !== "string") fail(400, "defaultProvider must be a string");
          await store.settings.save({ defaultProvider: await provider(input.defaultProvider.trim()) });
        }
        // The bot a launch at / opens: 400 for an id that isn't one, 404 for no such bot.
        if (input.defaultProfile !== undefined) {
          if (typeof input.defaultProfile !== "string") fail(400, "defaultProfile must be a string");
          if (input.defaultProfile) await get(input.defaultProfile);
          await store.settings.save({ defaultProfile: input.defaultProfile });
        }
        // The owner's time zone, which plugins read. An empty one is the machine's.
        if (input.timeZone !== undefined) {
          if (typeof input.timeZone !== "string") fail(400, "timeZone must be a string");
          const zone = input.timeZone.trim();
          try {
            if (zone) new Intl.DateTimeFormat("en", { timeZone: zone });
          } catch {
            fail(400, "That isn't a time zone.");
          }
          await store.settings.save({ timeZone: zone });
          timeZone = zone;
        }
        // How many turns run at once. The queue reads it when fxbot starts.
        if (input.turnsAtOnce !== undefined) {
          if (!Number.isInteger(input.turnsAtOnce) || input.turnsAtOnce < 4 || input.turnsAtOnce > 100) fail(400, "Turns at once must be a whole number from 4 to 100.");
          await store.settings.save({ turnsAtOnce: input.turnsAtOnce });
        }
        // Idle compaction: 0 for off, or 5 minutes to a day. The model that writes the summary: "" for each bot's own, or
        // one of a provider's, which is the provider's default until another is picked.
        if (input.idleCompactMinutes !== undefined) {
          const minutes = input.idleCompactMinutes;
          if (!Number.isInteger(minutes) || (minutes !== 0 && (minutes < 5 || minutes > 1440))) fail(400, "Idle compaction is 0, for off, or a whole number of minutes from 5 to 1,440.");
          await store.settings.save({ idleCompactMinutes: minutes });
        }
        // How long a chat must be before it's compacted while idle: 1,000 to 1,000,000 tokens.
        if (input.idleCompactTokens !== undefined) {
          const tokens = input.idleCompactTokens;
          if (!Number.isInteger(tokens) || tokens < 1000 || tokens > 1_000_000) fail(400, "Idle compaction's size is a whole number of tokens from 1,000 to 1,000,000.");
          await store.settings.save({ idleCompactTokens: tokens });
        }
        if (input.compactProvider !== undefined || input.compactModel !== undefined) {
          const now = await store.settings.get();
          if (input.compactProvider !== undefined && typeof input.compactProvider !== "string") fail(400, "compactProvider must be a string");
          if (input.compactModel !== undefined && typeof input.compactModel !== "string") fail(400, "compactModel must be a string");
          const chosen = input.compactProvider === undefined ? now.compactProvider : input.compactProvider.trim();
          const record = chosen ? await providers.get(await provider(chosen)) : null;
          let model = input.compactModel?.trim() ?? (chosen === now.compactProvider ? now.compactModel : "");
          if (record && !model) model = record.model || fail(400, `Pick a model of ${record.name} to summarize with.`);
          if (model.length > 200) fail(400, "compactModel must be at most 200 characters");
          await store.settings.save({ compactProvider: chosen, compactModel: record ? model : "" });
        }
        // First-run setup: a step, as `<word>`, or `<word>:<what it's working on>`, and finishing it, which can't be undone.
        if (input.onboardingStep !== undefined) {
          if (typeof input.onboardingStep !== "string" || !/^[a-z-]{0,32}(:[a-z0-9,-]{1,2000})?$/.test(input.onboardingStep)) fail(400, "That isn't a step.");
          await store.settings.save({ onboardingStep: input.onboardingStep });
        }
        if (input.onboarded === true) await store.settings.save({ onboarded: true });
        // Showing unvetted plugins fills the mirror of GitHub's registry for search.
        if (input.unvetted !== undefined) {
          if (typeof input.unvetted !== "boolean") fail(400, "unvetted must be true or false");
          await store.settings.save({ unvetted: input.unvetted });
          if (input.unvetted) void registry.sync();
        }
        const now = await embeddings.settings();
        const next: EmbeddingSettings = { ...now };
        if (input.embedder !== undefined) next.embedder = ["local", "remote", "off"].includes(input.embedder) ? input.embedder : fail(400, "embedder must be local, remote, or off");
        if (input.messageVectors !== undefined)
          next.messageVectors = Number.isInteger(input.messageVectors) && input.messageVectors >= 0 && input.messageVectors <= 100_000 ? input.messageVectors : fail(400, "messageVectors must be a whole number from 0 to 100,000");
        if (input.embeddingModel !== undefined) {
          if (typeof input.embeddingModel !== "string" || input.embeddingModel.trim().length > 200) fail(400, "embeddingModel must be at most 200 characters");
          next.embeddingModel = input.embeddingModel.trim();
        }
        if (input.embeddingProvider !== undefined) {
          if (typeof input.embeddingProvider !== "string") fail(400, "embeddingProvider must be a string");
          next.embeddingProvider = input.embeddingProvider.trim();
          if (next.embeddingProvider && !(embeddingKinds as readonly string[]).includes((await providers.get(next.embeddingProvider)).kind)) fail(400, "That provider serves no embeddings.");
        }
        if (next.embedder === "remote" && (!next.embeddingProvider || !next.embeddingModel)) fail(400, "Pick a provider and an embedding model for remote vectors.");
        const changed = (Object.keys(next) as (keyof EmbeddingSettings)[]).some((field) => next[field] !== now[field]);
        if (changed) {
          const source = (["embedder", "embeddingProvider", "embeddingModel"] as const).some((field) => next[field] !== now[field]);
          if (source && next.embedder === "remote")
            await embeddings.test(next).catch((error: Error) => fail(400, `The embedding model didn't answer: ${error.message}`));
          await embeddings.save(next);
        }
        return this.get();
      },
      // How far memory search's vectors have got. The server adds what the machine runs.
      embedding: embeddings.status,
    },

    providers: {
      list: () => providers.list(),
      add: (input: NewProvider) => providers.add(input),
      update: (id: string, input: ProviderUpdate) => providers.update(id, input),
      remove: (id: string) => providers.remove(id, () => stopTurns((turn) => turn.provider === id)),
      models: (id: string) => providers.models(id),
      teams: (id: string) => providers.teams(id),
      // What the Add provider page offers, and whether fxbot runs in a container, where localhost is its own.
      catalog: () => providers.catalog(Boolean(options.machine)),
      // The local servers that answer at their usual address on this machine.
      local: () => providers.local(),
    },

    signIns: {
      // `origin` is the page's, checked against the address the server was reached at, for a sign-in that comes back to it.
      start: (input: { kind: string; provider?: string; way?: string }, origin?: string) => providers.signIns.start(input ?? {}, origin),
      get: (id: string) => providers.signIns.get(id),
      cancel: (id: string) => providers.signIns.cancel(id),
      callback: (id: string, query: URLSearchParams) => providers.signIns.callback(id, query),
      code: (id: string, code: unknown) => providers.signIns.code(id, code),
    },

    // Resolves once libfx has stored the prompt; the reply arrives on the stream. With `session`, to one of the bot's past
    // sessions.
    send: (id: string, message: Message, options: { session?: string } = {}) => deliver(id, message, options.session ? { session: options.session, earlier: true } : {}),

    // Every line of the bot's chat from `cursor` on, then each new one (ownStream).
    stream: (id: string, cursor = 0, session?: string) => ownStream(id, cursor, session),
    // The cursor of the newest line in the bot's chat, 0 for none (ownEnd).
    streamEnd: (id: string) => ownEnd(id),
    // The same for one of the bot's past sessions, which never moves.
    sessionStream: (id: string, session: string, cursor = 0) => pastStream(id, session, cursor),
    sessionEnd: (id: string, session: string) => pastEnd(id, session),

    // Every bot's files in one place. `file` and `upload` (an image's URL from before the library) return the bytes,
    // or null bytes when `ifNoneMatch` already names them.
    // Bots' files on their way between fxbots (move.ts): an export's to download, and one sent here to import.
    moves: {
      upload: (body: AsyncIterable<Uint8Array>) => move.upload(body),
      download: (file: unknown) => move.download(file),
      remove: (file: unknown) => move.remove(file),
      preview: (file: unknown, passphrase: unknown) => move.preview(file, passphrase),
      import: (file: unknown, passphrase: unknown, options?: { leaveOut?: unknown }, progress?: MoveProgress) => move.import(file, passphrase, options, progress),
    },
    library: {
      list: (query: LibraryQuery) => library.list(query),
      get: (id: string) => library.get(id),
      file: (id: string, ifNoneMatch?: string) => library.file(id, ifNoneMatch),
      text: (id: string) => library.text(id),
      upload: (id: string, name: string, ifNoneMatch?: string) => (isId(id) ? library.upload(name, ifNoneMatch) : fail(404, "not found")),
      remove: async (id: string) => (await library.remove(id), packages.libraryRemoved(id)),
    },
    // The team's memories, which every bot reads: newest first, or matches for `query`, and the owner's additions and
    // changes. A bot's own are under profiles.
    memories: {
      list: (query?: { query?: string; limit?: number }) => memories.list(null, query),
      add: (text: unknown) => memories.add(null, text),
      update: (id: string, text: unknown) => memories.update(null, id, text),
      remove: (id: string) => memories.remove(null, id),
    },

    // Plugins: MCP servers, skills, and packages, one list. Adding one takes the `hash` its preview showed, and fails if
    // it changed since. Secrets are write-only; a listed plugin says only whether it holds them. Each plugin returned
    // carries its label, as in the list.
    plugins: {
      // With what the registry says about each server now: its details, and a mark when it has a newer version, or is
      // deprecated or gone. Skills and packages carry their marks from the hourly check of their repositories.
      list: async (): Promise<Plugin[]> => registry.tiered([...(await registry.decorate(await mcp.list())), ...skills.list(), ...packages.list()]),
      // fxbot's list and GitHub's registry, and with `everything`, the official one's own search too. Skills: fxbot's
      // skills list, then skills.sh's.
      // Until unvetted plugins show, only fxbot's lists, and no registry is asked.
      async search(q: unknown, options: { kind?: unknown; everything?: boolean }) {
        const only = await vetted();
        if (options.kind === "skill") return registry.searchSkills(q, only);
        if (options.kind === "package") return registry.searchPackages(q);
        return registry.search(q, { ...options, vetted: only });
      },
      preview: async (ref: PluginRef) => (await allowed(ref), isRepo(ref) ? packages.preview(ref) : isSkill(ref) ? skills.preview(ref) : mcp.preview(ref)),
      add: async (ref: PluginRef, hash: string) => (await allowed(ref), labeled(isRepo(ref) ? packages.add(ref, hash) : isSkill(ref) ? skills.add(ref, hash) : mcp.add(ref, hash))),
      update: (id: string, hash: unknown) => labeled(packages.has(id) ? packages.update(id, hash) : skills.has(id) ? skills.update(id, hash) : mcp.update(id, hash)),
      change: (id: string, input: { enabled?: boolean; bots?: "all" | "each"; allowed?: string[] }) =>
        labeled(packages.has(id) ? packages.change(id, input) : skills.has(id) ? skills.change(id, input) : mcp.change(id, input)),
      remove: (id: string) => (packages.has(id) ? packages.remove(id) : skills.has(id) ? skills.remove(id) : mcp.remove(id)),
      setSecrets: (id: string, input: PluginSecrets) => labeled(mcp.setSecrets(id, input)),
      // A bot's own switch, which wins over the plugin's `bots`: on for a plugin for chosen bots, or off for one for all.
      async forBot(profileId: string, pluginId: string, enabled: boolean) {
        await get(profileId);
        return labeled(packages.has(pluginId) ? packages.forBot(profileId, pluginId, enabled) : skills.has(pluginId) ? skills.forBot(profileId, pluginId, enabled) : mcp.forBot(profileId, pluginId, enabled));
      },
      // A plugin's recent log lines and errors.
      log: (id: string) => packages.log(id),
      // An installed package's page, from the files it runs.
      contents: (id: string) => packages.contents(id),
      // A plugin's settings. Secrets are write-only.
      configure: (id: string, settings: Record<string, unknown>) => labeled(packages.configure(id, settings)),
      // One of an installed skill's files, to read on its page.
      readSkill: (id: string, file: unknown) => skills.read(id, file),
      // Checks the skills' and plugins' repositories now, as the hourly check does, and marks what changed there.
      check: async () => (await skills.check(), await packages.check()),
      wontRun: (next: string) => packages.wontRun(next),
      // What the page loads for packages, and their own routes, under `/api/plugins/<name>/`.
      pages: () => packages.pages(),
      file: (name: string, path: string) => packages.file(name, path),
      handle: (name: string, request: Request, path: string) => packages.handle(name, request, path),
      socket: (name: string, path: string) => packages.socket(name, path),
    },

    // OAuth sign-in to an MCP server: start with the page's origin, then poll. The browser comes back to that origin's
    // `/api/oauth/callback`, or the person pastes the address of the page a loopback redirect could not load.
    oauth: mcp.oauth,

    // The running version, and the newest stable release when it is newer.
    release: releases.get,

    // Waits for the turns this process started and the saves of their replies, with the plugins, MCP servers, and
    // skills they use still there, then stops those and lets Postgres go.
    async close(closeOptions?: { timeoutMs?: number }) {
      clearInterval(sweep);
      clearInterval(idleTimer);
      clearInterval(titleTimer);
      const drain = providers.close();
      if (closeOptions?.timeoutMs && closeOptions.timeoutMs > 0) {
        let timer: NodeJS.Timeout | undefined;
        await Promise.race([
          drain,
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, closeOptions.timeoutMs);
          }),
        ]).finally(() => clearTimeout(timer));
      } else {
        await drain;
      }
      await Promise.all(saving);
      await packages.close();
      embeddings.close();
      releases.close();
      registry.close();
      skills.close();
      await mcp.close();
      await sessions.close();
      await store.close();
    },
  };
}

export type Fxbot = Awaited<ReturnType<typeof createFxbot>>;

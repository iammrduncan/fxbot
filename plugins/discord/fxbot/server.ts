import type { PluginApi } from "@fxbot/sdk";
import type { Button, Earlier, Gateway, Gateways, Got } from "../../gateways/fxbot/gateway.ts";

// discord: Discord for gateways (docs/_completed/phases/telegram-and-discord.md). It's only the app. The owner's direct
// messages with the Discord bot are the main chat, and each fxbot bot gets a channel in the owner's server, where it
// speaks through a webhook with its own name and face. In the servers' other channels, it hands gateways everyone's
// messages, which it answers when the owner lets it, and each bot writes there through the channel's webhook, with its
// name and face, and has a role that an @mention calls it by. The app keeps the name and face the owner gave it in
// Discord's Developer Portal, such as fxbot, and an @mention of it calls the channel's own bot (fxbot 0.15.0, the
// owner's design). Pairing, which bot a message is for, replies, cards, and Stop are gateways'. Every connection goes
// out: Discord's gateway over a WebSocket, and its API.

// Another address than Discord's, read once at start, for checks only. The gateway's address comes from it.
const api = (process.env.FXBOT_DISCORD_API || "https://discord.com/api/v10").replace(/\/+$/, "");
const second = 1000;
const minute = 60 * second;
const MiB = 1024 * 1024;
// View Channels, Send Messages, Manage Channels, Manage Webhooks, Embed Links, Attach Files, and Read Message History.
const permissions = "536988688";
const view = "1024";
// View Channels and Administrator as bits, for whether @everyone sees a channel.
const viewChannel = 1024n;
const administrator = 8n;
// Discord's permission bits, a string of a number.
const bits = (value?: string) => (value && /^\d+$/.test(value) ? BigInt(value) : undefined);
// Servers, server messages, direct messages, and message content; or without message content.
const intents = { all: 37377, direct: 4097 };
const content = { on: 1 << 18, limited: 1 << 19 };
const ephemeral = 64;
// The commands Discord lists when the owner types "/". In a server only those who can manage it see them (1 << 5), and
// only the owner's use counts anywhere. `contexts`: 0 a server, 1 the bot's direct messages.
const commands = [
  { name: "listen", description: "Answer every message in this channel", contexts: [0] },
  { name: "mentions", description: "Answer only messages that call on the bot in this channel", contexts: [0] },
  { name: "stop", description: "Stop what the bot is doing", contexts: [0, 1] },
  { name: "fresh", description: "Start the bot's conversation here over", contexts: [0, 1] },
  { name: "help", description: "What works here", contexts: [0, 1] },
  { name: "compact", description: "Sum up the bot's conversation here and go on", contexts: [0, 1] },
  { name: "bots", description: "Your bots, and where each one is", contexts: [1] },
].map((c) => ({ ...c, type: 1, integration_types: [0], default_member_permissions: "32" }));
const quiet = { allowed_mentions: { parse: [] }, flags: 4 };
// Close codes that stop until the token changes.
const stops: Record<number, string> = {
  4004: "Discord doesn't accept this token. Reset it on the Bot page of the Developer Portal, and paste it in Settings › Discord.",
  4010: "Discord refused the shard it was sent.",
  4011: "Discord says this bot is in too many servers for one connection.",
  4012: "Discord refused the gateway's version.",
  4013: "Discord refused the intents it was sent.",
};
// What a press did, which its message shows, so it isn't said again.
const shownByMessage = new Set(["Stopping.", "Allowed", "Always allowed", "Denied"]);

type User = { id: string; username: string; global_name?: string | null; bot?: boolean };
type Overwrite = { id: string; type: number | string; allow: string; deny: string };
type Channel = { id: string; type: number; name?: string; topic?: string | null; parent_id?: string | null; position?: number; permission_overwrites?: Overwrite[] };
// `role` is the bot's own role there, which an @mention can name, `roles` every role's name, and `everyone` what the
// @everyone role may do, as Discord's permission bits.
type Guild = { id: string; name: string; owner_id: string; joined_at: string; channels: Map<string, Channel>; roles: Map<string, string>; role?: string; everyone?: bigint };
type Role = { id: string; name: string; permissions?: string; managed?: boolean; tags?: { bot_id?: string } };
type Attachment = { filename: string; content_type?: string; size: number; url: string };
type Message = {
  id: string;
  channel_id: string;
  guild_id?: string;
  author: User;
  content: string;
  timestamp: string;
  webhook_id?: string;
  attachments?: Attachment[];
  type?: number;
  member?: { nick?: string | null };
  mentions?: User[];
  mention_roles?: string[];
  referenced_message?: Message | null;
};
type Interaction = { id: string; token: string; type: number; data?: { custom_id?: string; name?: string }; user?: User; member?: { user: User; nick?: string | null }; channel_id?: string; guild_id?: string };
type Application = { id: string; name: string; bot_public: boolean; flags: number };
// A bot's channel, and the webhook it speaks through there, with its face's hash on Discord, once known, which its
// messages elsewhere show (null for none).
type Hook = { bot: string; channel: string; id: string; token: string; avatar?: string | null };
// A server channel's webhook, which every bot writes through there, each message with its own name and face.
type Voice = { channel: string; id: string; token: string };
// A bot's role in one of the owner's servers, which an @mention calls it by.
type BotRole = { guild: string; bot: string; id: string; name: string };
type Upload = { name: string; type: string; bytes: Buffer };

class Refused extends Error {
  status: number;
  code: number;
  constructor(what: string, status: number, code: number, words: string) {
    super(`Discord refused ${what}: ${words}`);
    [this.status, this.code] = [status, code];
  }
}
// Discord's "Invalid Form Body" says what's wrong under `errors`, field by field, such as "You are changing your avatar
// too fast. Try again later."
function fieldError(errors: unknown): string | undefined {
  if (!errors || typeof errors !== "object") return undefined;
  const own = (errors as { _errors?: { message?: string }[] })._errors?.[0]?.message;
  return own ?? Object.values(errors).map(fieldError).find(Boolean);
}
const refused = (error: unknown, status: number, ...codes: number[]) => error instanceof Refused && error.status === status && (!codes.length || codes.includes(error.code));
const gone = (message: string) => Object.assign(new Error(message), { gone: true });
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((done) => {
    const timer = setTimeout(done, Math.max(0, ms));
    signal?.addEventListener("abort", () => (clearTimeout(timer), done()), { once: true });
  });

export default async function setup(fx: PluginApi) {
  const gateways = () => fx.need<Gateways>("gateways");
  const token = () => (fx.settings.token ?? "").trim();
  const hooks = new Map<string, Hook>();
  for (const row of await fx.sql<{ bot: string; channel: string; id: string; avatar: string | null }[]>`select bot, channel, id, avatar from webhooks`) {
    const secret = await fx.secrets.get(`webhook-${row.id}`);
    if (secret) hooks.set(row.bot, { ...row, avatar: row.avatar ?? undefined, token: secret });
  }
  // Each server channel's webhook, by channel. A private bot's webhook in its channel, from before, is that channel's.
  const voices = new Map<string, Voice>();
  for (const row of await fx.sql<{ channel: string; id: string }[]>`select channel, id from voices`) {
    let secret = await fx.secrets.get(`voice-${row.id}`);
    if (!secret && (secret = await fx.secrets.get(`wall-${row.id}`))) await fx.secrets.set(`voice-${row.id}`, secret).then(() => fx.secrets.set(`wall-${row.id}`, null));
    if (secret) voices.set(row.channel, { ...row, token: secret });
  }
  // Each bot's role in each of the app's servers, by server and bot.
  const roles = new Map((await fx.sql<BotRole[]>`select guild, bot, id, name from roles`).map((r) => [`${r.guild}:${r.bot}`, r]));
  const seen = new Map((await fx.sql<{ channel: string; message_id: string }[]>`select channel, message_id from seen`).map((r) => [r.channel, r.message_id]));
  // When a bot moved to another fxbot with this app, which connects there now: Discord stays stopped here until the
  // owner connects again (fxbot 0.15.0).
  let stoppedFor: { name: string; at: Date } | null = (await fx.sql<{ name: string; at: Date }[]>`select name, at from stopped`)[0] ?? null;
  const stoppedWords = () =>
    `Stopped on ${new Date(stoppedFor!.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}: **${stoppedFor!.name}** moved to another fxbot, which connects to Discord with this app now. An app connects to one fxbot at a time, so connect again here only once the other doesn't use it.`;
  let owner: string | null = null;
  let dm: string | null = null;
  // Tokens are in the addresses of webhooks and of answers to presses, so they're taken out of anything that could
  // reach a log.
  const scrub = (text: string) =>
    [token(), ...[...hooks.values(), ...voices.values()].map((h) => h.token)].reduce<string>((out, secret) => (secret ? out.split(secret).join("<token>") : out), text).replace(/(\/(?:webhooks|interactions)\/\d+\/)[^/?\s]+/g, "$1<token>");
  const log = (what: string) => (error: Error) => fx.log(scrub(`${what}: ${error.message}`));

  // The API, as JSON, or as a form with a file. Rate limits are kept from Discord's headers, for a channel's or a
  // webhook's messages together and for anything else by its route. A 429 waits as long as Discord says, and a request
  // Discord can't be reached for goes again twice.
  const limits = new Map<string, { left: number; reset: number }>();
  const bucket = (path: string) => {
    const p = path.split("?")[0];
    return (/^\/channels\/(\d+)\/messages(?:\/\d+)?$/.exec(p) ?? /^\/webhooks\/(\d+)\/[^/]+(?:\/messages\/\d+)?$/.exec(p))?.[1] ?? p;
  };
  async function rest<T>(method: string, path: string, body?: unknown, opts: { file?: Upload; bot?: boolean } = {}): Promise<T> {
    const what = scrub(`${method} ${path.split("?")[0]}`);
    const route = bucket(path);
    for (let tries = 0; ; tries++) {
      const limit = limits.get(route);
      if (limit && limit.left <= 0) await sleep(limit.reset - Date.now(), fx.signal);
      let payload: string | FormData | undefined = body === undefined ? undefined : JSON.stringify(body);
      if (opts.file) {
        payload = new FormData();
        payload.append("payload_json", JSON.stringify(body ?? {}));
        payload.append("files[0]", new Blob([new Uint8Array(opts.file.bytes)], { type: opts.file.type }), opts.file.name);
      }
      const headers = { ...(opts.bot === false ? {} : { authorization: `Bot ${token()}` }), ...(typeof payload === "string" ? { "content-type": "application/json" } : {}) };
      let res: Response;
      try {
        res = await fetch(api + path, { method, headers, body: payload, signal: AbortSignal.any([fx.signal, AbortSignal.timeout(opts.file ? 5 * minute : minute)]) });
      } catch (error) {
        if (tries < 2 && !fx.signal.aborted) {
          await sleep(2 ** tries * 2 * second, fx.signal);
          continue;
        }
        const why = (error as { cause?: { code?: string } }).cause?.code ?? (error as Error).message;
        throw new Error(`Couldn't reach Discord for ${what}: ${scrub(why)}`);
      }
      const [left, after] = [res.headers.get("x-ratelimit-remaining"), res.headers.get("x-ratelimit-reset-after")];
      if (left !== null && after !== null) limits.set(route, { left: Number(left), reset: Date.now() + Number(after) * second });
      const answer = (res.status === 204 ? null : await res.json().catch(() => null)) as { code?: number; message?: string; retry_after?: number; errors?: unknown } | null;
      if (res.ok) return answer as T;
      if (res.status === 429 && tries < 5) {
        await sleep((answer?.retry_after ?? 1) * second, fx.signal);
        continue;
      }
      const field = fieldError(answer?.errors);
      throw new Refused(what, res.status, answer?.code ?? 0, scrub(`${answer?.message ?? `HTTP ${res.status}`}${field ? `: ${field}` : ""}`));
    }
  }

  // The app, checked at start and when the token changes: Public Bot, and message content, turned on if it's off.
  let app: Application | null = null;
  let me: User | null = null;
  let full = true;
  let problem = "";
  let generation = 0;
  let ws: WebSocket | null = null;
  async function connect() {
    const mine = ++generation;
    ws?.close(1000);
    [ws, app, me, problem, full, session, ready, dm, pause, identified] = [null, null, null, "", true, null, false, null, second, 0];
    guilds.clear();
    if (!token()) return void (problem = "Make an app in Discord's Developer Portal, and paste its bot's token in Settings › Discord.");
    if (stoppedFor) return void (problem = stoppedWords());
    for (let wait = second; mine === generation && !fx.signal.aborted; wait = Math.min(wait * 2, 5 * minute)) {
      try {
        let got = await rest<Application>("GET", "/applications/@me");
        if (!(got.flags & (content.on | content.limited)))
          got = await rest<Application>("PATCH", "/applications/@me", { flags: got.flags | content.limited }).catch((error) => (log("Couldn't turn on message content")(error), got));
        if (mine !== generation) return;
        [app, full] = [got, Boolean(got.flags & (content.on | content.limited))];
        void listCommands(got.id).catch(log("Couldn't give Discord the commands"));
        return void open(mine);
      } catch (error) {
        if (refused(error, 401)) return void (problem = stops[4004]);
        problem = `Couldn't connect to Discord: ${(error as Error).message}`;
        await sleep(wait, fx.signal);
      }
    }
  }
  // Discord's list of the commands, set only when it isn't what Discord has, since it counts the ones it makes each day.
  // It replaces any another program gave the app, which only fxbot answers as now.
  async function listCommands(id: string) {
    const have = await rest<{ name: string; description: string; contexts?: number[] | null; default_member_permissions?: string | null }[]>("GET", `/applications/${id}/commands`);
    const same = (c: (typeof commands)[number]) => have.some((h) => h.name === c.name && h.description === c.description && String(h.contexts ?? []) === String(c.contexts) && h.default_member_permissions === c.default_member_permissions);
    if (have.length === commands.length && commands.every(same)) return;
    await rest("PUT", `/applications/${id}/commands`, commands);
    const others = have.filter((h) => !commands.some((c) => c.name === h.name)).map((h) => `/${h.name}`);
    fx.log(`Gave Discord the commands to list${others.length ? `, in place of ${others.join(", ")}` : ""}.`);
  }
  // A server's own commands for the app, which fxbot never makes: another program's, which Discord lists there beside
  // fxbot's, and which fxbot doesn't answer. Cleared once for each server while it runs.
  const cleared = new Set<string>();
  async function clearServerCommands(guild: { id: string; name: string }) {
    if (!app || cleared.has(`${app.id}:${guild.id}`)) return;
    cleared.add(`${app.id}:${guild.id}`);
    const have = await rest<{ name: string }[]>("GET", `/applications/${app.id}/guilds/${guild.id}/commands`);
    if (!have.length) return;
    await rest("PUT", `/applications/${app.id}/guilds/${guild.id}/commands`, []);
    fx.log(`Cleared ${have.map((h) => `/${h.name}`).join(", ")} from ${guild.name}: another program gave the Discord app those commands there.`);
  }
  const install = () => `https://discord.com/oauth2/authorize?client_id=${app?.id ?? ""}&scope=bot+applications.commands&permissions=${permissions}&integration_type=0`;

  // The gateway: one connection, resumed after a drop so Discord replays what was missed, and a new session only when
  // Discord says so, paced so it never identifies in a loop.
  let session: { id: string; url: string } | null = null;
  let seq: number | null = null;
  let ready = false;
  let resumes = 0;
  let pause = second;
  let identified = 0;
  const guilds = new Map<string, Guild>();
  const pending = new Set<string>();
  async function open(mine: number) {
    if (mine !== generation || fx.signal.aborted) return;
    let url = session?.url;
    if (!url) {
      // At most one new session in `pause`, which doubles while they come that fast, up to 5 minutes.
      const since = Date.now() - identified;
      if (since >= pause) pause = second;
      else {
        await sleep(pause - since, fx.signal);
        pause = Math.min(pause * 2, 5 * minute);
      }
      identified = Date.now();
      try {
        const bot = await rest<{ url: string; session_start_limit: { remaining: number; reset_after: number } }>("GET", "/gateway/bot");
        if (bot.session_start_limit.remaining <= 0) {
          problem = "Discord's limit of new connections for today is reached. It connects again when the limit resets.";
          await sleep(bot.session_start_limit.reset_after, fx.signal);
        }
        url = bot.url;
      } catch (error) {
        if (refused(error, 401)) return void (problem = stops[4004]);
        problem = `Couldn't connect to Discord: ${(error as Error).message}`;
        return void open(mine);
      }
      if (mine !== generation || fx.signal.aborted) return;
    }
    let socket: WebSocket;
    try {
      socket = new WebSocket(`${url.replace(/\/+$/, "")}/?v=10&encoding=json`);
    } catch (error) {
      [problem, session] = [`Couldn't connect to Discord: ${(error as Error).message}`, null];
      return void open(mine);
    }
    ws = socket;
    let beat: ReturnType<typeof setInterval> | undefined;
    let first: ReturnType<typeof setTimeout> | undefined;
    let acked = true;
    const send = (op: number, d: unknown) => socket.readyState === WebSocket.OPEN && socket.send(JSON.stringify({ op, d }));
    const heartbeat = () => {
      // No ACK since the last one: the connection is dead. 4000 keeps the session to resume.
      if (!acked) return socket.close(4000);
      acked = false;
      send(1, seq);
    };
    socket.onmessage = (event) => {
      let frame: { op: number; d: any; s?: number | null; t?: string };
      try {
        frame = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const { op, d, s, t } = frame;
      if (s != null) seq = s;
      if (op === 10) {
        first = setTimeout(() => (heartbeat(), (beat = setInterval(heartbeat, d.heartbeat_interval))), d.heartbeat_interval * Math.random());
        if (session) send(6, { token: token(), session_id: session.id, seq });
        else send(2, { token: token(), intents: full ? intents.all : intents.direct, properties: { os: process.platform, browser: "fxbot", device: "fxbot" } });
      } else if (op === 11) acked = true;
      else if (op === 1) send(1, seq);
      else if (op === 7) socket.close(4000);
      else if (op === 9) {
        if (!d) [session, seq] = [null, null];
        socket.close(4000);
      } else if (op === 0 && t) void dispatch(t, d).catch(log(`Couldn't handle Discord's ${t}`));
    };
    socket.onclose = (event) => {
      clearTimeout(first);
      clearInterval(beat);
      ready = false;
      if (ws === socket) ws = null;
      if (mine !== generation || fx.signal.aborted) return;
      if (stops[event.code]) return void (problem = stops[event.code]);
      if (event.code === 4014) {
        if (!full) return void (problem = "Discord refused the intents it was sent, even without message content.");
        full = false;
      }
      if ([4007, 4009, 4014].includes(event.code) || resumes >= 3) [session, seq] = [null, null];
      if (session) resumes++;
      // Discord asks for 1 to 5 seconds before a new session.
      void sleep(session ? resumes * second : (1 + 4 * Math.random()) * second, fx.signal).then(() => open(mine));
    };
  }
  fx.signal.addEventListener("abort", () => ws?.close(1000), { once: true });

  async function dispatch(t: string, d: any) {
    if (t === "READY") {
      [me, session, ready, resumes, problem, until] = [d.user, { id: d.session_id, url: d.resume_gateway_url }, true, 0, "", 0];
      guilds.clear();
      pending.clear();
      for (const g of d.guilds ?? []) pending.add(g.id);
      // A new session: what came in while there was none is read from each place, once the servers are in, and the
      // owner, whom gateways tells each second, is known, for the direct messages: 10 seconds at most.
      void (async () => {
        for (let i = 0; (pending.size || !owner) && i < 100; i++) await sleep(100, fx.signal);
        await catchUp();
      })().catch(log("Couldn't read the messages missed"));
    } else if (t === "RESUMED") [ready, resumes, problem, until] = [true, 0, "", 0];
    // A new name or picture given on the Developer Portal's Bot page, for the status line.
    else if (t === "USER_UPDATE" && d.id === me?.id) me = { ...me, ...d };
    else if (t === "GUILD_CREATE" || t === "GUILD_UPDATE") {
      const known = guilds.get(d.id);
      const roles: Role[] | undefined = d.roles;
      guilds.set(d.id, {
        id: d.id,
        name: d.name,
        owner_id: d.owner_id,
        joined_at: d.joined_at ?? known?.joined_at ?? "",
        channels: d.channels ? new Map(d.channels.map((c: Channel) => [c.id, c])) : (known?.channels ?? new Map()),
        roles: roles ? new Map(roles.map((r) => [r.id, r.name])) : (known?.roles ?? new Map()),
        role: roles ? roles.find((r) => r.tags?.bot_id && r.tags.bot_id === me?.id)?.id : known?.role,
        everyone: roles ? bits(roles.find((r) => r.id === d.id)?.permissions) : known?.everyone,
      });
      pending.delete(d.id);
      if (t === "GUILD_CREATE") void clearServerCommands(d).catch(log(`Couldn't check ${d.name}'s commands`));
      if (t === "GUILD_CREATE") fitRoles();
    } else if (t === "GUILD_DELETE") {
      if (!d.unavailable) guilds.delete(d.id);
      pending.delete(d.id);
    } else if (t === "GUILD_ROLE_CREATE" || t === "GUILD_ROLE_UPDATE") {
      const guild = guilds.get(d.guild_id);
      const role: Role = d.role;
      guild?.roles.set(role.id, role.name);
      if (guild && role.id === guild.id) guild.everyone = bits(role.permissions);
      // Perhaps the owner gave the app Manage Roles: the bots' roles are tried again at once.
      if (rolesRefused) (rolesRefused = 0), fitRoles();
    } else if (t === "GUILD_ROLE_DELETE") {
      guilds.get(d.guild_id)?.roles.delete(d.role_id);
      if ([...roles.values()].some((r) => r.id === d.role_id)) fitRoles();
    }
    else if (t === "CHANNEL_CREATE" || t === "CHANNEL_UPDATE") guilds.get(d.guild_id)?.channels.set(d.id, d);
    else if (t === "CHANNEL_DELETE") guilds.get(d.guild_id)?.channels.delete(d.id);
    else if (t === "MESSAGE_CREATE") await message(d);
    else if (t === "INTERACTION_CREATE") await press(d);
  }

  // The server: the one the bot is in that the owner owns, the first it joined if there are several. Its servers come
  // just after the gateway's READY.
  const owned = () => [...guilds.values()].filter((g) => owner && g.owner_id === owner).sort((a, b) => a.joined_at.localeCompare(b.joined_at));
  // Where the bots answer others, have roles, and can be picked for a channel: every server the app is in, or only the
  // owner's own while Public Bot is on, since then anyone could add the app to a server of theirs.
  const trusted = () => (app && !app.bot_public ? [...guilds.values()] : owned());
  // While the gateway connects, a place waits for it, up to 15 seconds until it's ready again, so an outage doesn't
  // hold up every bot's place. Undefined while it isn't connected.
  let until = 0;
  async function server() {
    until ||= Date.now() + 15 * second;
    while ((!ready || pending.size) && Date.now() < until && !fx.signal.aborted) await sleep(100, fx.signal);
    return ready && me ? (owned()[0] ?? null) : undefined;
  }
  async function direct() {
    if (!owner) throw new Error("Discord isn't paired.");
    return (dm ??= (await rest<{ id: string }>("POST", "/users/@me/channels", { recipient_id: owner })).id);
  }

  // Places: a channel for each bot, in an fxbot category, hidden from everyone but the owner and the bot, and a webhook
  // there with the bot's name and face. Without a server, every bot is in the direct messages, and gateways asks again
  // each minute, so each gets its channel once the bot is in a server.
  const channelName = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 90) || "bot";
  // Discord refuses a webhook's name with "discord" or "clyde" in it.
  const hookName = (name: string) => name.replace(/discord|clyde/gi, "").replace(/\s+/g, " ").trim().slice(0, 80) || "fxbot";
  async function place(bot: { id: string; name: string; color: string; avatar?: { png: Buffer; jpg: Buffer } }) {
    const guild = await server();
    const hook = hooks.get(bot.id);
    // While Discord isn't connected, a bot with a channel keeps it, and one without stays in the direct messages.
    if (guild === undefined && hook) throw new Error("Discord isn't connected.");
    if (!guild || !me) return "";
    const topic = `${bot.name}, from fxbot`;
    const category = [...guild.channels.values()].find((c) => c.type === 4 && c.name?.toLowerCase() === "fxbot");
    // Without its webhook, its channel is the one this app made for it, by its topic, so a channel whose webhook Discord
    // refused isn't made again each minute, and a moved bot finds its channel here.
    let channel =
      (hook && guild.channels.get(hook.channel)) ||
      [...guild.channels.values()].find(
        (c) => c.type === 0 && category && c.parent_id === category.id && c.topic === topic && !hookIn(c.id) && c.permission_overwrites?.some((o) => o.id === me!.id && (bits(o.allow) ?? 0n) & viewChannel),
      );
    if (!channel) {
      const fxbotCategory = category ?? (await rest<Channel>("POST", `/guilds/${guild.id}/channels`, { name: "fxbot", type: 4 }));
      guild.channels.set(fxbotCategory.id, fxbotCategory);
      const overwrites = [
        { id: guild.id, type: 0, deny: view },
        { id: me.id, type: 1, allow: view },
      ];
      channel = await rest<Channel>("POST", `/guilds/${guild.id}/channels`, { name: channelName(bot.name), type: 0, parent_id: fxbotCategory.id, topic, permission_overwrites: overwrites });
      guild.channels.set(channel.id, channel);
    } else if (channel.name !== channelName(bot.name)) {
      channel = await rest<Channel>("PATCH", `/channels/${channel.id}`, { name: channelName(bot.name), topic });
      guild.channels.set(channel.id, channel);
    }
    // Its face's hash is kept, for its messages in the servers' other channels. A webhook someone deleted is made again.
    const face = bot.avatar ? { avatar: `data:image/png;base64,${bot.avatar.png.toString("base64")}` } : {};
    let kept = hook?.channel === channel.id;
    if (hook && kept) {
      try {
        const { avatar = null } = await rest<{ avatar?: string | null }>("PATCH", `/webhooks/${hook.id}`, { name: hookName(bot.name), ...face });
        if (hook.avatar !== avatar) await fx.sql`update webhooks set avatar = ${avatar} where bot = ${bot.id}`;
        hook.avatar = avatar;
      } catch (error) {
        if (!refused(error, 404, 10015)) throw error;
        kept = false;
      }
    }
    if (!kept) {
      const made = await rest<{ id: string; token: string; avatar?: string | null }>("POST", `/channels/${channel.id}/webhooks`, { name: hookName(bot.name), ...face }).catch((error) => {
        hooksRefused.set(bot.id, bot.name);
        throw error;
      });
      hooksRefused.delete(bot.id);
      await fx.secrets.set(`webhook-${made.id}`, made.token);
      if (hook) await fx.secrets.set(`webhook-${hook.id}`, null);
      await fx.sql`insert into webhooks (bot, channel, id, avatar) values (${bot.id}, ${channel.id}, ${made.id}, ${made.avatar ?? null})
        on conflict (bot) do update set channel = excluded.channel, id = excluded.id, avatar = excluded.avatar`;
      hooks.set(bot.id, { bot: bot.id, channel: channel.id, id: made.id, token: made.token, avatar: made.avatar ?? null });
    }
    return channel.id;
  }
  const hookIn = (channel: string) => [...hooks.values()].find((h) => h.channel === channel);
  // The bots whose channel's webhook Discord refused at the last try, by name, for the status line.
  const hooksRefused = new Map<string, string>();
  // The servers' text and announcement channels, which the owner can pick for a bot to answer every message in, in
  // Discord's order: by category, then place. Not fxbot's own channels, nor threads.
  // A channel's messages before one, for what a bot reads with it: people's, as gateways gets them, by the nickname last
  // seen for each, since a fetched message carries none.
  async function recent(place: string, range: { before: string; after?: string; limit: number }): Promise<Earlier[]> {
    const channel = place.slice(1);
    const guild = [...guilds.values()].find((g) => g.channels.has(channel));
    if (!place.startsWith("#") || !guild) throw new Error("It isn't one of the servers' channels now.");
    const got = await rest<Message[]>("GET", `/channels/${channel}/messages?before=${range.before}&limit=${Math.min(Math.max(range.limit, 1), 100)}`);
    for (const m of got) for (const user of [m.author, ...(m.mentions ?? [])]) met(guild.id, user);
    return got
      .filter((m) => !m.author.bot && !m.webhook_id && (m.type === undefined || m.type === 0 || m.type === 19) && (!range.after || BigInt(m.id) > BigInt(range.after)))
      .sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1))
      .map((m) => ({
        from: m.author.id,
        name: nicks.get(m.author.id) || m.author.global_name || m.author.username,
        handle: `@${m.author.username}`,
        id: m.id,
        text: readable({ ...m, content: m.content ?? "" }, guild),
        files: filesOf(m),
        at: Date.parse(m.timestamp),
        replyTo: replyOf(m, guild),
      }));
  }
  // Whether @everyone can't see a channel: the @everyone role's permissions, then the channel's overwrite for it. Discord
  // copies a category's overwrites into each channel synced with it. Undefined until the server's roles are known,
  // which gateways counts as hidden.
  function hidden(g: Guild, c: Channel) {
    if (g.everyone === undefined) return undefined;
    if (g.everyone & administrator) return false;
    const over = c.permission_overwrites?.find((o) => o.id === g.id);
    const can = over ? (g.everyone & ~(bits(over.deny) ?? 0n)) | (bits(over.allow) ?? 0n) : g.everyone;
    return (can & viewChannel) === 0n;
  }
  function sharedPlaces() {
    const order = (g: Guild, c: Channel) => [c.parent_id ? (g.channels.get(c.parent_id)?.position ?? 0) + 1 : 0, c.position ?? 0];
    return trusted()
      .sort((a, b) => a.name.localeCompare(b.name))
      .flatMap((g) =>
        [...g.channels.values()]
          .filter((c) => (c.type === 0 || c.type === 5) && !hookIn(c.id))
          .sort((a, b) => {
            const [x, y] = [order(g, a), order(g, b)];
            return x[0] - y[0] || x[1] - y[1];
          })
          .map((c) => ({ place: `#${c.id}`, where: `#${c.name ?? "a channel"} in ${g.name}`, private: hidden(g, c) })),
      );
  }

  // Each bot's role in each of the app's servers, named for it and anyone's to @mention, which calls it there. Made,
  // renamed, and removed with the bots, each minute, and made again when someone deleted it, or named again when
  // someone renamed it. It grants nothing, and no one is given it. It takes Manage Roles, which the install link doesn't ask for:
  // until the owner gives it, Settings says so, and the plugin tries again each 10 minutes.
  let rolesRefused = 0;
  let roleWork = Promise.resolve();
  const fitRoles = () => void (roleWork = roleWork.then(fitRolesNow).catch(log("Couldn't update the bots' roles")));
  const roleName = (name: string) => name.trim().slice(0, 100) || "fxbot";
  async function fitRolesNow() {
    if (!ready || !me || Date.now() < rolesRefused + 10 * minute) return;
    const bots = (await fx.bots.list()).filter((b) => fx.bots.on(b.id) && !b.movedAt);
    for (const guild of trusted()) {
      if (guild.roles.size < 1) continue;
      try {
        for (const bot of bots) {
          const had = roles.get(`${guild.id}:${bot.id}`);
          const name = roleName(bot.name);
          if (had && guild.roles.get(had.id) === name) continue;
          const role =
            had && guild.roles.has(had.id)
              ? await rest<Role>("PATCH", `/guilds/${guild.id}/roles/${had.id}`, { name })
              : ((await untracked(guild, name)) ?? (await rest<Role>("POST", `/guilds/${guild.id}/roles`, { name, mentionable: true, permissions: "0" })));
          guild.roles.set(role.id, role.name);
          roles.set(`${guild.id}:${bot.id}`, { guild: guild.id, bot: bot.id, id: role.id, name });
          await fx.sql`insert into roles (guild, bot, id, name) values (${guild.id}, ${bot.id}, ${role.id}, ${name})
            on conflict (guild, bot) do update set id = excluded.id, name = excluded.name`;
        }
        // A bot that's gone, moved, or off for Discord loses its role.
        for (const r of [...roles.values()].filter((r) => r.guild === guild.id && !bots.some((b) => b.id === r.bot))) {
          await rest("DELETE", `/guilds/${guild.id}/roles/${r.id}`).catch((error) => (refused(error, 404) ? undefined : Promise.reject(error)));
          await forgetRole(r);
        }
      } catch (error) {
        if (!refused(error, 403)) throw error;
        rolesRefused = Date.now();
        return log("Couldn't make the bots' roles, so it tries again in 10 minutes")(error as Error);
      }
    }
    rolesRefused = 0;
  }
  // A role named for a bot that no bot's role here is, such as one fxbot forgot when its bot moved away and back, or the
  // one a failed export left: not the app's own, another app's, or a booster's.
  async function untracked(guild: Guild, name: string) {
    if (![...guild.roles.values()].includes(name)) return undefined;
    const all = await rest<Role[]>("GET", `/guilds/${guild.id}/roles`);
    return all.find((r) => r.name === name && !r.managed && !r.tags && r.id !== guild.id && ![...roles.values()].some((t) => t.guild === guild.id && t.id === r.id));
  }
  async function forgetRole(r: BotRole) {
    roles.delete(`${r.guild}:${r.bot}`);
    await fx.sql`delete from roles where guild = ${r.guild} and bot = ${r.bot}`;
  }
  const roleTimer = setInterval(fitRoles, minute);
  fx.signal.addEventListener("abort", () => clearInterval(roleTimer));

  // Messages in: the owner's direct messages, fxbot's channels, and the servers' other channels, not a bot's or a
  // webhook's, which is how the plugin's own come back.
  async function message(m: Message) {
    if (m.author.bot || m.webhook_id) return;
    if (m.guild_id && !hookIn(m.channel_id)) return shared(m);
    const place = m.guild_id ? m.channel_id : "";
    if (!m.guild_id && m.author.id === owner) dm = m.channel_id;
    if ((m.guild_id || m.author.id === owner) && (!seen.has(m.channel_id) || BigInt(m.id) > BigInt(seen.get(m.channel_id)!))) {
      seen.set(m.channel_id, m.id);
      await fx.sql`insert into seen (channel, message_id) values (${m.channel_id}, ${m.id}) on conflict (channel) do update set message_id = excluded.message_id`;
    }
    await gateways()
      ?.heard("discord", { from: m.author.id, name: m.author.global_name || m.author.username, place, id: m.id, text: m.content, files: filesOf(m), at: Date.parse(m.timestamp), replyTo: replyOf(m) })
      .catch(log("Couldn't hand a message to gateways"));
  }
  // A message in one of the servers' other channels, from anyone there, for gateways to answer when the owner lets it.
  // Its place is the channel's id after "#", and it calls on the bot with an @mention of it or its role, or a reply to it.
  // Only people's own messages, and replies: not a join, a pin, or a boost. Not in a thread, which isn't one of the
  // server's channels, since writing there takes a permission the install link doesn't ask for.
  async function shared(m: Message) {
    if (!me || (m.type !== undefined && m.type !== 0 && m.type !== 19)) return;
    const guild = guilds.get(m.guild_id!);
    const channel = guild?.channels.get(m.channel_id);
    if (!guild || !channel || !trusted().includes(guild)) return;
    met(guild.id, m.author, m.member?.nick);
    for (const user of [...(m.mentions ?? []), m.referenced_message?.author]) met(guild.id, user);
    // An @mention of the app, or a reply to it, calls the channel's own bot. One of a bot's role, or a reply to what it
    // wrote through the channel's webhook, by the name it wrote under, calls that bot.
    const mentioned = Boolean(m.mentions?.some((u) => u.id === me!.id) || (guild.role && m.mention_roles?.includes(guild.role)) || m.referenced_message?.author?.id === me.id);
    const byRole = m.mention_roles?.map((id) => [...roles.values()].find((r) => r.guild === guild.id && r.id === id)?.bot).find(Boolean);
    const voice = voices.get(m.channel_id);
    const wrote = voice && m.referenced_message?.webhook_id === voice.id ? m.referenced_message.author?.username : undefined;
    const called = byRole ?? (wrote ? (await fx.bots.list()).find((b) => hookName(b.name) === wrote)?.id : undefined);
    const where = `#${channel.name ?? "a channel"} in ${guild.name}`;
    await gateways()
      ?.heard("discord", {
        from: m.author.id,
        name: m.member?.nick || m.author.global_name || m.author.username,
        place: `#${m.channel_id}`,
        id: m.id,
        text: readable(m, guild),
        files: filesOf(m),
        at: Date.parse(m.timestamp),
        shared: { where, handle: `@${m.author.username}`, mentioned, private: hidden(guild, channel), ...(called ? { called } : {}) },
        replyTo: replyOf(m, guild),
      })
      .catch(log("Couldn't hand a message to gateways"));
  }
  // Who's been seen in each server, by each name they go by there: their handle, display name, and nickname, for a bot's
  // @name to tag them. Not a bot. A name two people share tags no one. Kept in memory, from each message and what a bot
  // reads before one, the 2,000 names seen first in each server.
  const people = new Map<string, Map<string, string | null>>();
  const nicks = new Map<string, string>();
  function met(guild: string, user?: User | null, nick?: string | null) {
    if (!user || user.bot || user.id === me?.id) return;
    if (nick) nicks.set(user.id, nick);
    const names = people.get(guild) ?? new Map<string, string | null>();
    people.set(guild, names);
    for (const name of [user.username, user.global_name, nick]) {
      const key = name?.trim().toLowerCase();
      if (!key || key.length < 2 || (!names.has(key) && names.size >= 2000)) continue;
      names.set(key, names.has(key) && names.get(key) !== user.id ? null : user.id);
    }
  }
  // A bot's words with each @name of someone seen there as a tag, and each #name of one of the server's channels as a
  // link, outside code, the longest name first. @everyone, @here, and a role stay words.
  function tag(text: string, guild: string) {
    const names = people.get(guild) ?? new Map<string, string | null>();
    const rooms = new Map<string, string | null>();
    for (const c of guilds.get(guild)?.channels.values() ?? []) {
      const key = c.name?.toLowerCase();
      if (key) rooms.set(key, rooms.has(key) ? null : c.id);
    }
    const pattern = (map: Map<string, string | null>) =>
      [...map].filter(([, id]) => id).map(([name]) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((a, b) => b.length - a.length).join("|");
    const [who, where] = [pattern(names), pattern(rooms)];
    const at = who && new RegExp(`(?<![\\p{L}\\p{N}_])@(${who})(?![\\p{L}\\p{N}_])`, "giu");
    const hash = where && new RegExp(`(?<![\\p{L}\\p{N}_&</#])#(${where})(?![\\p{L}\\p{N}_-])`, "giu");
    const ids = new Set<string>();
    const out = text
      .split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/)
      .map((part, i) => {
        if (i % 2) return part;
        if (at)
          part = part.replace(at, (all, name: string) => {
            const id = names.get(name.toLowerCase());
            return id ? (ids.add(id), `<@${id}>`) : all;
          });
        if (hash) part = part.replace(hash, (all, name: string) => (rooms.get(name.toLowerCase()) ? `<#${rooms.get(name.toLowerCase())}>` : all));
        return part;
      })
      .join("");
    return { text: out, ids };
  }
  // The message a reply is to, as people read it, when Discord sends it along: not when it was deleted.
  const replyOf = (m: Message, guild?: Guild) => {
    const to = m.referenced_message;
    return to?.author ? { name: to.author.global_name || to.author.username, text: readable({ ...to, content: to.content ?? "" }, guild ?? guilds.get(m.guild_id ?? "")) } : undefined;
  };
  // A message's words as people read them: each mention by its name, a custom emoji by its, and the bot's own gone.
  function readable(m: Message, guild?: Guild) {
    const users = new Map((m.mentions ?? []).map((u) => [u.id, u.global_name || u.username]));
    return m.content
      .replace(/<@!?(\d+)>( ?)/g, (all, id: string, space: string) => (id === me?.id ? "" : users.has(id) ? `@${users.get(id)}${space}` : all))
      .replace(/<@&(\d+)>( ?)/g, (all, id: string, space: string) => (id === guild?.role ? "" : guild?.roles.has(id) ? `@${guild.roles.get(id)}${space}` : all))
      .replace(/<#(\d+)>/g, (all, id: string) => (guild?.channels.get(id)?.name ? `#${guild.channels.get(id)!.name}` : all))
      .replace(/<a?:(\w+):\d+>/g, ":$1:")
      .trim();
  }
  // A message's files, each fetched only when gateways takes it.
  const filesOf = (m: Message): Got[] =>
    (m.attachments ?? []).map((a) => ({
      name: a.filename,
      type: a.content_type?.split(";")[0] ?? "application/octet-stream",
      size: a.size,
      bytes: async () => {
        const res = await fetch(a.url, { signal: AbortSignal.any([fx.signal, AbortSignal.timeout(2 * minute)]) }).catch(() => null);
        if (!res?.ok) throw new Error(`Couldn't download it from Discord${res ? ` (HTTP ${res.status})` : ""}.`);
        return Buffer.from(await res.arrayBuffer());
      },
    }));
  // After a new session, each place's messages since the last one seen: up to 50 from the last day, oldest first. A
  // resume needs none of this, since Discord replays what it missed.
  async function catchUp() {
    const mine = owner ? await direct().catch(() => null) : null;
    const places = [...new Set([mine, ...[...hooks.values()].map((h) => h.channel)])].filter((c): c is string => Boolean(c && seen.has(c)));
    for (const channel of places) {
      // A fetched message doesn't say which server it's in, as the gateway's do, so a bot's channel gives its own.
      const guild = channel === mine ? undefined : [...guilds.values()].find((g) => g.channels.has(channel))?.id;
      if (channel !== mine && !guild) continue;
      const missed = await rest<Message[]>("GET", `/channels/${channel}/messages?after=${seen.get(channel)}&limit=50`).catch((error) => (log("Couldn't read the messages missed")(error), []));
      missed.sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
      for (const m of missed) if (Date.now() - Date.parse(m.timestamp) < 24 * 60 * minute) await message({ ...m, guild_id: guild });
    }
  }

  // A press: answered within Discord's 3 seconds, with nothing shown, since gateways changes its message. Stop under a
  // reply in a server's channel takes anyone's press there, so anyone can stop a runaway turn. Every other button is
  // the owner's, and anyone else's press is told so.
  async function press(i: Interaction) {
    if (i.type === 2) return command(i);
    if (i.type !== 3) return;
    const user = i.member?.user ?? i.user;
    const id = i.data?.custom_id ?? "";
    const answer = (body: unknown) => rest("POST", `/interactions/${i.id}/${i.token}/callback`, body, { bot: false }).catch(log("Couldn't answer a press"));
    const tell = (content: string) => app && rest("POST", `/webhooks/${app.id}/${i.token}`, { content: content.slice(0, 1900), flags: ephemeral }, { bot: false }).catch(log("Couldn't answer a press"));
    const anyone = Boolean(i.guild_id && i.channel_id) && /^f1:stop:[^:]+:\d+$/.test(id);
    if (!user || (user.id !== owner && !anyone) || !id.startsWith("f1:")) {
      await answer({ type: 4, data: { content: "Only the bot's owner can press this.", flags: ephemeral } });
      if (user) await gateways()?.pressed("discord", { from: user.id, button: "" }).catch(() => "");
      return;
    }
    await answer({ type: 6 });
    const by = { place: i.channel_id ? `#${i.channel_id}` : undefined, name: i.member?.nick || user.global_name || user.username };
    const said = (await gateways()?.pressed("discord", { from: user.id, button: id.slice(3), ...by }).catch((error: Error) => error.message)) ?? "";
    if (said && !shownByMessage.has(said)) await tell(said);
    else if (!said && user.id !== owner) await tell("Only the bot's owner can press this.");
  }

  // A command from Discord's list goes to gateways as the owner's typed one, and gateways answers in the channel. Until
  // then Discord shows "thinking" to the owner alone. Anyone else's is told it's the owner's.
  async function command(i: Interaction) {
    const user = i.member?.user ?? i.user;
    const channel = i.channel_id;
    const name = i.data?.name ?? "";
    if (!user || !channel || !app || !commands.some((c) => c.name === name)) return;
    const answer = (data: unknown, type = 4) => rest("POST", `/interactions/${i.id}/${i.token}/callback`, { type, data }, { bot: false });
    const tell = (content: string) => answer({ content, flags: ephemeral }).catch(log("Couldn't answer a command"));
    if (user.id !== owner) return tell(owner ? "Only the bot's owner can use this." : "This bot isn't paired with fxbot yet. Pair it in fxbot's Settings › Gateways.");
    const guild = i.guild_id ? guilds.get(i.guild_id) : undefined;
    const others = Boolean(i.guild_id && !hookIn(channel));
    const room = others ? guild?.channels.get(channel) : undefined;
    if (!others && (name === "listen" || name === "mentions")) return tell("That's for your servers' other channels. Here the bot answers every message of yours.");
    if (others && (!guild || !room)) return tell("The bot answers in a server's channels, not in threads.");
    await answer({ flags: ephemeral }, 5);
    if (!i.guild_id) dm = channel;
    const said = { from: user.id, id: i.id, text: `/${name}`, files: [], at: Date.now() };
    await gateways()
      ?.heard(
        "discord",
        others
          ? { ...said, name: i.member?.nick || user.global_name || user.username, place: `#${channel}`, shared: { where: `#${room!.name ?? "a channel"} in ${guild!.name}`, handle: `@${user.username}`, mentioned: true } }
          : { ...said, name: user.global_name || user.username, place: i.guild_id ? channel : "" },
      )
      .catch(log("Couldn't hand a command to gateways"));
    await rest("DELETE", `/webhooks/${app.id}/${i.token}/messages/@original`, undefined, { bot: false }).catch(log("Couldn't clear a command's answer"));
  }

  // Messages out. Each channel's requests one after another, 1.2 seconds after the one before ended, through
  // the bot's webhook in its channel, and as the Discord bot in the direct messages and the servers' other channels. An id from put is the channel's and
  // the message's, so a later run edits it.
  const queues = new Map<string, { queue: Promise<unknown>; last: number }>();
  function paced<T>(channel: string, work: () => Promise<T>): Promise<T> {
    const q = queues.get(channel) ?? { queue: Promise.resolve(), last: 0 };
    queues.set(channel, q);
    const run = q.queue.then(async () => {
      await sleep(q.last + 1200 - Date.now(), fx.signal);
      try {
        return await work();
      } finally {
        q.last = Date.now();
      }
    });
    q.queue = run.catch(() => {});
    return run;
  }
  async function target(place: string, as?: { id: string; name: string }): Promise<{ channel: string; hook?: Hook | Voice; as?: { username: string; avatar_url?: string }; named?: string }> {
    if (!place) return { channel: await direct() };
    // A channel others are in, where the Discord bot writes gateways' own notes, and each bot writes through the
    // channel's webhook, with its own name and face.
    if (place.startsWith("#")) {
      const channel = place.slice(1);
      if (!as) return { channel };
      // One at a time, so a channel's webhook is made once. One Discord refused leaves the app to write, with the bot's
      // name heading the message, and isn't asked for again for 10 minutes.
      await (voiceWork = voiceWork.then(() =>
        voices.has(channel) || Date.now() < (voicesRefused.get(channel) ?? 0) + 10 * minute
          ? undefined
          : voiceUp(channel).then(
              () => void voicesRefused.delete(channel),
              (error) => (voicesRefused.set(channel, Date.now()), log("Couldn't make a channel's webhook")(error)),
            ),
      ));
      const voice = voices.get(channel);
      return voice ? { channel, hook: voice, as: await speaker(as) } : { channel, named: as.name };
    }
    const hook = hookIn(place);
    if (!hook) throw gone("That bot's channel is gone.");
    return { channel: place, hook };
  }

  // Each server channel's webhook, made the first time a bot writes there, and again when someone deleted it. A message
  // through it takes the bot's name, and its face from the bot's own channel's webhook, on Discord's CDN.
  let voiceWork = Promise.resolve();
  const voicesRefused = new Map<string, number>();
  async function voiceUp(channel: string) {
    const made = await rest<{ id: string; token: string }>("POST", `/channels/${channel}/webhooks`, { name: "fxbot" });
    await fx.secrets.set(`voice-${made.id}`, made.token);
    await fx.sql`insert into voices (channel, id) values (${channel}, ${made.id}) on conflict (channel) do update set id = excluded.id`;
    voices.set(channel, { channel, id: made.id, token: made.token });
  }
  async function forgetVoice(voice: Voice) {
    voices.delete(voice.channel);
    await fx.sql`delete from voices where channel = ${voice.channel} and id = ${voice.id}`;
    await fx.secrets.set(`voice-${voice.id}`, null);
  }
  async function speaker(as: { id: string; name: string }) {
    const hook = hooks.get(as.id);
    // A face from before its hash was kept is asked for once.
    if (hook && hook.avatar === undefined) {
      hook.avatar = (await rest<{ avatar?: string | null }>("GET", `/webhooks/${hook.id}`).catch(() => ({ avatar: undefined }))).avatar ?? null;
      await fx.sql`update webhooks set avatar = ${hook.avatar} where bot = ${as.id}`;
    }
    const cdn = new URL(api).hostname === "discord.com" ? "https://cdn.discordapp.com" : new URL(api).origin;
    return { username: hookName(as.name), ...(hook?.avatar ? { avatar_url: `${cdn}/avatars/${hook.id}/${hook.avatar}.png` } : {}) };
  }
  const row = (buttons?: Button[]) =>
    buttons?.length ? [{ type: 1, components: buttons.slice(0, 5).map((b) => ({ type: 2, style: b.tone === "yes" ? 3 : b.tone === "no" ? 4 : 2, label: b.label.slice(0, 80), custom_id: `f1:${b.id}` })) }] : [];
  const shown = new Map<string, { channel: string; message: string }>();
  // When each channel last showed typing. A new message from the Discord bot takes it down, so the next goes at once.
  const typed = new Map<string, number>();
  async function put(key: string, m: { place: string; text: string; buttons?: Button[]; id?: string; as?: { id: string; name: string } }, again = false): Promise<string> {
    const [channel0, message0] = (m.id ?? "").split(":");
    const earlier = shown.get(key) ?? (message0 ? { channel: channel0, message: message0 } : undefined);
    const { channel, hook, as, named } = await target(m.place, m.as);
    // In the servers' other channels, a bot's @names tag people. A new message notifies those it tags, and an edit no one.
    const guild = m.place.startsWith("#") ? [...guilds.values()].find((g) => g.channels.has(channel)) : undefined;
    const said = named ? `**${named}:** ${m.text}` : m.text;
    const { text, ids } = guild ? tag(toDiscord(said), guild.id) : { text: toDiscord(said), ids: new Set<string>() };
    const body = { content: text, ...quiet, components: row(m.buttons) };
    const base = hook ? `/webhooks/${hook.id}/${hook.token}` : `/channels/${channel}`;
    if (guild) owe(channel, false);
    try {
      const id = await paced(channel, async () => {
        if (earlier?.channel === channel)
          try {
            // A bot's message closed without saying whose, such as a card, is edited through the channel's webhook.
            const voice = !hook && voices.get(channel);
            await rest("PATCH", `${base}/messages/${earlier.message}${hook ? "?with_components=true" : ""}`, body, { bot: !hook }).catch((error) =>
              voice && refused(error, 403, 50005) ? rest("PATCH", `/webhooks/${voice.id}/${voice.token}/messages/${earlier.message}?with_components=true`, body, { bot: false }) : Promise.reject(error),
            );
            const t = tagged.get(key);
            if (t) t.named = ids;
            return earlier.message;
          } catch (error) {
            // One the owner deleted is sent as new.
            if (!refused(error, 404, 10008)) throw error;
          }
        const users = [...ids].slice(0, 100);
        const made = (await rest<{ id: string }>("POST", hook ? `${base}?wait=true&with_components=true` : `${base}/messages`, { ...body, ...as, ...(users.length ? { allowed_mentions: { parse: [], users } } : {}) }, { bot: !hook })).id;
        if (guild) tagged.set(key, { channel, pinged: new Set(users), named: ids });
        if (tagged.size > 2000) tagged.delete(tagged.keys().next().value!);
        typed.delete(channel);
        return made;
      });
      shown.set(key, { channel, message: id });
      if (shown.size > 2000) shown.delete(shown.keys().next().value!);
      if (guild) owe(channel, !m.buttons?.length);
      return `${channel}:${id}`;
    } catch (error) {
      // A channel's webhook someone deleted in Discord is made again.
      if (hook && !("bot" in hook) && !again && refused(error, 404, 10015)) return (await forgetVoice(hook), put(key, m, true));
      if (m.place && refused(error, 404, 10003, 10015)) throw gone(m.place.startsWith("#") ? "That channel is gone." : "That bot's channel is gone.");
      throw error;
    }
  }
  // A tag an edit added notified no one, as a reply grows by edits. So 2 seconds after a channel's last message is done,
  // without a Stop, with nothing new since, one message names those: "cc @Eve".
  const tagged = new Map<string, { channel: string; pinged: Set<string>; named: Set<string> }>();
  const owing = new Map<string, ReturnType<typeof setTimeout>>();
  function owe(channel: string, done: boolean) {
    clearTimeout(owing.get(channel));
    owing.delete(channel);
    if (done) owing.set(channel, setTimeout(() => void cc(channel).catch(log("Couldn't name those a reply tagged")), 2000));
  }
  async function cc(channel: string) {
    owing.delete(channel);
    const owed = new Set<string>();
    for (const t of tagged.values()) {
      if (t.channel !== channel) continue;
      for (const id of t.named) if (!t.pinged.has(id)) owed.add(id);
      for (const id of t.named) t.pinged.add(id);
    }
    const users = [...owed].slice(0, 100);
    if (!users.length) return;
    await paced(channel, () => rest("POST", `/channels/${channel}/messages`, { content: `cc ${users.map((id) => `<@${id}>`).join(" ")}`, allowed_mentions: { parse: [], users }, flags: 4 }));
    typed.delete(channel);
  }
  async function file(place: string, f: Upload, caption?: string, who?: { id: string; name: string }) {
    const { channel, hook, as } = await target(place, who);
    await paced(channel, () => rest("POST", hook ? `/webhooks/${hook.id}/${hook.token}?wait=true` : `/channels/${channel}/messages`, { ...(caption ? { content: caption.slice(0, 1900) } : {}), ...as, ...quiet }, { file: f, bot: !hook }));
  }
  // Typing lasts 10 seconds, and gateways asks every 4. It shows the app's name, such as "fxbot is typing", since
  // Discord has no typing for a webhook.
  function typing(place: string) {
    void target(place)
      .then(({ channel }) => {
        if (Date.now() - (typed.get(channel) ?? 0) < 5 * second) return;
        typed.set(channel, Date.now());
        return rest("POST", `/channels/${channel}/typing`);
      })
      .catch(() => {});
  }

  function status() {
    if (!app || !me || !ready) return { connected: false, problem: problem || "Connecting to Discord…", ...(stoppedFor ? { stopped: true } : {}) };
    const servers = owned();
    const notes = [
      app.bot_public && "Public Bot is on, so anyone could add this bot to a server. Turn it off on the Bot page",
      !full && "Turn on Message Content Intent on the Bot page. Until then, only direct messages work",
      !guilds.size && `[Add the bot to a server you own](${install()})`,
      owner && guilds.size && !servers.length && `None of the bot's servers is yours. [Add it to one you own](${install()})`,
      servers.length > 1 && `Your bots are in ${servers[0].name}, the first of your servers the bot joined`,
      rolesRefused && "Give the bot Manage Roles, in your server's Settings › Roles, so each of your bots has a role to @mention it by",
      hooksRefused.size &&
        `Discord refused a webhook for ${[...hooksRefused.values()].join(", ")}, so ${hooksRefused.size === 1 ? "that bot has" : "those bots have"} no channel here yet. Give the bot Manage Webhooks, in your server's Settings › Roles`,
    ].filter(Boolean);
    return { connected: true, as: `@${me.username}${servers[0] ? ` in ${servers[0].name}` : ""}`, ...(notes.length ? { problem: `${notes.join(". ")}.` } : {}) };
  }


  // A bot moving to another fxbot takes its webhook, and this app when the bot is in Discord: the other fxbot connects
  // with its token, and this one stops, since an app's messages reach every fxbot connected with it (fxbot 0.15.0).
  fx.on("bot.export", async ({ bot, parts }) => {
    const hook = hooks.get(bot);
    const carried = token() && fx.bots.on(bot) ? token() : null;
    // Its roles go with it, and are forgotten here, so this fxbot doesn't remove them. The channels' webhooks stay.
    const mine = [...roles.values()].filter((r) => r.bot === bot);
    if (!hook && !carried && !mine.length) return;
    parts.discord = {
      webhook: hook ? { channel: hook.channel, id: hook.id, token: hook.token } : null,
      token: carried,
      roles: mine.map((r) => ({ guild: r.guild, id: r.id, name: r.name })),
    };
    for (const r of mine) await forgetRole(r);
    if (!carried) return;
    const { name } = await fx.bots.get(bot);
    [stoppedFor] = await fx.sql<{ name: string; at: Date }[]>`insert into stopped (name) values (${name})
      on conflict (only_one) do update set name = excluded.name, at = now() returning name, at`;
    ++generation;
    ws?.close(1000);
    [ws, app, me, ready, problem] = [null, null, null, false, stoppedWords()];
    fx.log(`Stopped: ${name} moved to another fxbot with this Discord app.`);
  });
  fx.on("bot.import", async ({ bot, parts, preview, notes }) => {
    const part = (await parts.discord?.()) as { webhook: Omit<Hook, "bot"> | null; token: string | null; roles?: Omit<BotRole, "bot">[] } | undefined;
    if (!part) return;
    if (preview) {
      if (part.token && (!token() || stoppedFor)) notes.push("Discord here connects with the Discord app it brings.");
      else if (part.token && token() !== part.token) notes.push("Discord here keeps its own app, so it answers in a channel of its own there.");
      return;
    }
    const old = hooks.get(bot);
    if (old) await fx.secrets.set(`webhook-${old.id}`, null);
    await fx.sql`delete from webhooks where bot = ${bot}`;
    hooks.delete(bot);
    // Its webhook and roles are the app's it brings. With another app here, the bot gets a channel of its own from it.
    if (token() && token() !== part.token) return;
    if (part.webhook) {
      await fx.sql`insert into webhooks (bot, channel, id) values (${bot}, ${part.webhook.channel}, ${part.webhook.id})`;
      await fx.secrets.set(`webhook-${part.webhook.id}`, part.webhook.token);
      hooks.set(bot, { bot, ...part.webhook });
    }
    // Its roles, in each server where it has none here.
    for (const r of part.roles ?? []) {
      if (roles.has(`${r.guild}:${bot}`)) continue;
      await fx.sql`insert into roles (guild, bot, id, name) values (${r.guild}, ${bot}, ${r.id}, ${r.name})`;
      roles.set(`${r.guild}:${bot}`, { ...r, bot });
    }
    // The app comes with the bot when Discord here has none, or has this app stopped for a bot that moved away before.
    if (!part.token || (token() && !(stoppedFor && token() === part.token))) return;
    await fx.sql`delete from stopped`;
    stoppedFor = null;
    if (token() === part.token) void connect();
    else await fx.configure({ token: part.token });
  });
  const gateway: Gateway = {
    label: "Discord",
    holds: (place) => Boolean(hookIn(place)),
    missing: () => (token() ? [] : ["token"]),
    status,
    async resume() {
      await fx.sql`delete from stopped`;
      stoppedFor = null;
      void connect();
    },
    pairing: () => ({
      steps: [
        "1. Make a server in Discord for your bots: **Add a Server › Create My Own**.",
        `2. Add the bot to it: [Add to server](${install()}).`,
        "3. Find the bot in the server's member list, choose **Message**, and send it this code.",
        "4. If the bot doesn't answer, turn on **Direct Messages** in the server's **Privacy Settings**.",
      ].join("\n"),
    }),
    owner: (account) => {
      if (account === owner) return;
      dm = null;
      owner = account;
      // The owner's own servers are known now: while Public Bot is on, the bots' roles are only there.
      fitRoles();
    },
    on: (bot) => fx.bots.on(bot),
    others: "in its servers",
    sharedPlaces,
    voices: true,
    recent,
    textMax: 1900,
    fileMax: 20 * MiB,
    place,
    put,
    file,
    typing,
  };
  fx.provide(gateway);
  let connected = token();
  fx.on("settings", () => {
    if (token() === connected) return;
    connected = token();
    void connect();
  });
  void connect();
}

// The bot's Markdown, which Discord shows most of, with what it doesn't: a table goes in a code block, a heading past
// ### is a bold line, and a --- line is dropped. Code blocks are left as they are.
export function toDiscord(markdown: string) {
  const lines = markdown.split("\n");
  const out: string[] = [];
  let fence = "";
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const opens = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (opens && line.trim().startsWith(fence)) fence = "";
      out.push(line);
    } else if (opens) {
      fence = opens;
      out.push(line);
    } else if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] ?? "")) {
      const table: string[] = [];
      for (; i < lines.length && /^\s*\|/.test(lines[i]); i++) table.push(lines[i]);
      i--;
      out.push("```", ...table, "```");
    } else if (/^#{4,6}\s/.test(line)) out.push(`**${line.replace(/^#+\s+/, "")}**`);
    else if (!/^\s*(?:[-*_]\s*){3,}$/.test(line)) out.push(line);
  }
  return out.join("\n");
}

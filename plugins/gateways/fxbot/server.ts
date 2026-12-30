import { randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import type { PluginApi, Profile, Upload } from "@fxbot/sdk";
import type { Button, Earlier, Gateway, Got } from "./gateway.ts";

// Gateways: the owner's bots in chat apps, such as Telegram and Discord. Each chat app's plugin gives only the app: its
// connection, how a message looks there, its buttons, and its files (gateway.ts). This does the rest, once for every
// app: pairing, which bot a message is for, following replies, cards, Stop, and files
// (docs/_completed/phases/gateways.md).

type Line = { type: string; messageId?: string; id?: string; from?: string; via?: string; delta?: string; stopReason?: string; error?: { message: string }; cursor?: number; epoch?: number; sessionId?: string; name?: string; input?: unknown; inputPreview?: string; isError?: boolean };
type Ask = { id: number; kind?: "call" | "result"; bot: string; turn: string; tool: string; action: string; always: string; reason: string; quote?: string; state: string };
type Permissions = { asks(bot?: string): Promise<Ask[]>; answer(id: number, answer: string): Promise<string | null>; on(listener: (ask: Ask) => void): () => void };
type Pages = { file?(bot: string, id: string): Promise<{ name: string; type: string; bytes: Buffer } | null> };
// Guard, when it's running: whether a bot may read what people other than the owner said.
type Guard = { screen?(ask: { bot: string; where: string; person: string; lines: { name: string; text: string; person: string }[] }): Promise<{ held: number[]; reason: string; quiet: boolean; tell?: string; screens?: boolean }> };
// A line said before a message that calls on a bot: who wrote it, and what, apart, so Guard can be asked about it.
type Said = { head: string; name: string; person: string; text: string; owner: boolean; files: Got[]; tail: string };
const line = (e: Said) => `${e.head}: ${e.text}${e.tail}`.slice(0, 2000);
type Place = { gateway: string; bot: string; place: string; name: string; look: string | null };
type Face = { look: string; png: Buffer; jpg: Buffer };
// A bot's conversation in a place others are in, such as a server's channel, apart from its own chat.
// `handoff` is the summary a compacted conversation goes on from, which the bot gets ahead of its next message there.
type Room = { id: number; gateway: string; place: string; bot: string; session: string; where: string; cursor: number; at: Date; handoff: string | null };
type Heard = { from: string; name: string; place: string; id: string; text: string; files: Got[]; at: number; shared?: { where: string; handle: string; mentioned: boolean; private?: boolean; called?: string }; replyTo?: { name: string; text: string } };
// The owner's /compact, alone or with what the summary keeps above all after it.
const compactWord = /^\s*\/compact(?=\s|$)/i;
// The message a reply is to, as a line after its words, cut at 2,000 characters, or nothing.
function replying(m: Heard) {
  if (!m.replyTo) return [];
  const text = m.replyTo.text.trim() || "(files)";
  return [`(In reply to ${m.replyTo.name || "a message"}: "${text.length > 2000 ? `${text.slice(0, 2000)}…` : text}")`];
}
// A message shown in a place: what it says and its buttons now, and the app's id once it has one. One put at a time.
// `made` runs once the app has made it a new message.
type Shown = { key: string; gateway: string; place: string; text: string; buttons?: Button[]; id?: string; as?: { id: string; name: string }; busy?: boolean; again?: boolean; remade?: boolean; made?: () => void };
// A turn shown in one place: the bot, whether its name heads each message, the message it's writing and that one's
// words, the tools run since them, whether the next words start a new message, and its typing, until it's over.
type View = { gateway: string; place: string; bot: Profile; named: boolean; room?: number; turn: string; n: number; open?: Shown; words: string; calls: Call[]; after: boolean; since: number; typing?: NodeJS.Timeout; over?: boolean };
// A tool call a message shows: its tool, a short hint of what it's for, and how it's going.
type Call = { id: string; name: string; hint: string; state: "run" | "ok" | "err" };
const marks = { run: "⏳", ok: "✓", err: "✗" };
// A call that saves or writes words shows its tool alone, so those words stay out of the chat.
const writes = /(?:^|_)(?:save|write|edit|html|data|forget|remember|send|prompt|keys|post|move|start)$/;
// Search words, a page's address, a path, or a command, cut at 60 characters, from the first of these the input has.
function hintOf(name: string, input: unknown) {
  if (writes.test(name) || !input || typeof input !== "object") return "";
  const value = ["query", "q", "url", "path", "command"].map((key) => (input as Record<string, unknown>)[key]).find((v) => typeof v === "string" && v.trim());
  if (typeof value !== "string") return "";
  const text = value.replace(/^https?:\/\//, "").replace(/\s+/g, " ").replace(/[`*_~|<>\\]/g, "").replace(/@/g, "@\u200b").trim();
  return text.length > 60 ? `${text.slice(0, 59)}…` : text;
}
// While the message is live, a line for each call, the last 8 that fit in `room`; once it's done, one line of the tools
// it used.
function callLines(calls: Call[], live: boolean, room: number) {
  if (!live) {
    const counts = new Map<string, number>();
    for (const c of calls) counts.set(c.name, (counts.get(c.name) ?? 0) + 1);
    const failed = calls.filter((c) => c.state === "err").length;
    const line = `-# 🔧 Used ${[...counts].map(([name, n]) => (n > 1 ? `${name} ×${n}` : name)).join(", ")}${failed ? `, ${failed} failed` : ""}`;
    return line.length > room ? `${line.slice(0, Math.max(0, room - 1))}…` : line;
  }
  const lines: string[] = [];
  let used = 30;
  for (const c of calls.slice(-8).reverse()) {
    const line = `-# 🔧 ${c.name}${c.hint ? ` · ${c.hint}` : ""} ${marks[c.state]}`;
    if (used + line.length + 1 > room && lines.length) break;
    (used += line.length + 1), lines.unshift(line);
  }
  return [...(calls.length > lines.length ? [`-# … and ${calls.length - lines.length} before`] : []), ...lines].join("\n");
}

const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const minute = 60_000;
const MiB = 2 ** 20;
const images = ["image/png", "image/jpeg", "image/gif", "image/webp"];
// What a file's bytes say it is, as the library checks it. An app's type for a file can be wrong: Discord gave an
// image.png as image/webp, which its bytes weren't.
const imageOf = (b: Buffer) =>
  b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    ? "image/png"
    : b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
      ? "image/jpeg"
      : b.subarray(0, 4).toString("latin1") === "GIF8"
        ? "image/gif"
        : b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP"
          ? "image/webp"
          : "";
const isText = (b: Buffer) => {
  try {
    return !new TextDecoder("utf-8", { fatal: true }).decode(b).includes("\0");
  } catch {
    return false;
  }
};
const texty = /\.(txt|md|markdown|csv|tsv|json|jsonl|ya?ml|toml|ini|log|xml|html?|css|[cm]?[jt]sx?|py|rb|go|rs|java|c|h|cpp|sh|sql)$/i;
// The longest text file from someone else Guard is asked about. A longer one, or a PDF, which Guard can't read, doesn't go
// to a bot while Guard reads others' messages.
const fileChars = 12_000;
// A file whose bytes are fetched once, for Guard and then for the bot.
const once = (got: Got): Got => {
  let bytes: Promise<Buffer> | undefined;
  return { ...got, bytes: () => (bytes ??= got.bytes()) };
};
const json = (body: unknown, status = 200) => Response.json(body, { status });
const size = (bytes: number) => (bytes >= MiB ? `${(bytes / MiB).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const lookOf = (b: Profile) => [b.shape, b.color, b.mood, b.head, b.face, b.outfit, b.tint].join(" ");
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((done) => {
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), done()), { once: true });
  });
function safe<T>(call: () => T, fallback: T) {
  try {
    return call();
  } catch {
    return fallback;
  }
}

export default async function setup(fx: PluginApi) {
  const own = () => (fx.settings.own ?? "").trim().toLowerCase() === "on";
  // The chat apps: the plugins that need gateways with { "gateway": 1 }. One that needs another version is listed only
  // to say it needs updating.
  const apps = () => fx.dependents().filter((d) => d.needs.gateway !== undefined);
  const running = () => new Map(apps().filter((d) => d.needs.gateway === 1 && typeof (d.api as Partial<Gateway> | null)?.put === "function").map((d) => [d.name, d.api as unknown as Gateway]));
  const say = async (g: Gateway, place: string, text: string) => void (await g.put(`note:${randomUUID()}`, { place, text }).catch((error) => fx.log(`${g.label} couldn't show a message: ${error.message}`)));
  // The bots an app answers as: those gateways is on for, and the app's own plugin too.
  const reaches = (g: Gateway, bot: string) => fx.bots.on(bot) && safe(() => g.on?.(bot) ?? true, true);
  // The bot an app's main chat answers as when a message names none: the default bot, or else the first one there.
  const mainOf = (g: Gateway, bots: Profile[]) => {
    const here = bots.filter((b) => reaches(g, b.id));
    return here.find((b) => b.isDefault) ?? here[0];
  };
  const noBot = (g: Gateway) => `No bot answers here yet: in fxbot, turn on Gateways and ${g.label} for a bot, under Plugins in its settings.`;
  // In a place others are in, a mention calls on the main chat's bot, but never a private one, which answers only in its
  // own places (docs/_completed/phases/private-channels.md).
  const sharedMain = (g: Gateway, bots: Profile[]) => mainOf(g, bots.filter((b) => !b.private));

  // Each app's owner, once paired. An app hears its owner when it starts, and on each change.
  const owners = new Map((await fx.sql<{ gateway: string; account: string }[]>`select gateway, account from owners`).map((row) => [row.gateway, row.account]));
  // Which apps answer others in their shared places, and the places where a bot answers every message: which bot, or
  // null for the one the main chat answers as.
  const others = new Set((await fx.sql<{ gateway: string }[]>`select gateway from owners where others`).map((row) => row.gateway));
  const rows = await fx.sql<{ gateway: string; place: string; bot: string | null; every: boolean }[]>`select gateway, place, bot, every from listening`;
  const listening = new Map(rows.map((row) => [`${row.gateway}:${row.place}`, row.bot]));
  // The places whose private bot answers only the messages that call on it.
  const callsOnly = new Set(rows.filter((row) => !row.every).map((row) => `${row.gateway}:${row.place}`));
  // The bot that answers every message in a place, if one does: its own while the app is on for it, or the main chat's
  // for a place /listen set before places had bots.
  const listenerOf = (g: Gateway, key: string, bots: Profile[]) => {
    if (!listening.has(key)) return undefined;
    const id = listening.get(key);
    return id ? bots.find((b) => b.id === id && reaches(g, b.id)) : sharedMain(g, bots);
  };
  // The private bot a place was picked for, if one was: the place is its alone, whether the app is on for it or not.
  const wallOf = (key: string, bots: Profile[]) => {
    const id = listening.get(key);
    return id ? bots.find((b) => b.id === id && b.private) : undefined;
  };
  // Why a bot can't be picked for a place: it's another private bot's.
  const takenBy = (key: string, bot: Profile, bots: Profile[]) => {
    const wall = wallOf(key, bots);
    return wall && wall.id !== bot.id ? `It's ${wall.name}'s, who is private: no other bot answers there.` : "";
  };
  // A bot to answer every message in a place, or for a private bot, with `every` false, only those that call on it, or
  // none, said there. A private bot's place is walled, and the walls are synced before it says so.
  async function setListener(g: Gateway, gateway: string, place: string, bot: Profile | null, every = true) {
    const key = `${gateway}:${place}`;
    const othersOff = others.has(gateway) ? "" : ", but only yours, since Others is off";
    if (bot) {
      await fx.sql`insert into listening (gateway, place, bot, every) values (${gateway}, ${place}, ${bot.id}, ${every})
        on conflict (gateway, place) do update set bot = excluded.bot, every = excluded.every`;
      listening.set(key, bot.id);
      if (every) callsOnly.delete(key);
      else callsOnly.add(key);
      if (!bot.private) return say(g, place, `${bot.name} answers every message here now${othersOff}. /mentions goes back to those that call on it.`);
      await sync();
      return say(
        g,
        place,
        every
          ? `${bot.name} answers every message here now${othersOff}. Only ${bot.name} answers here, since it's private. /mentions makes it answer only those that call on it.`
          : `${bot.name} answers here only when a message @mentions it, replies to it, or starts with its name${othersOff}. Only ${bot.name} answers here, since it's private. /listen makes it answer every message.`,
      );
    }
    const was = listenerOf(g, key, await fx.bots.list());
    await fx.sql`delete from listening where gateway = ${gateway} and place = ${place}`;
    listening.delete(key);
    callsOnly.delete(key);
    void sync();
    return say(g, place, `${was?.name ?? "The bot"} answers here only when a message @mentions it, replies to it, or starts with its name.`);
  }
  const told = new WeakMap<object, string | null>();
  function tell() {
    for (const [name, g] of running()) {
      const account = owners.get(name) ?? null;
      if (told.get(g) === account) continue;
      told.set(g, account);
      safe(() => g.owner(account), undefined);
    }
  }

  // Pairing codes, in memory: one live for each app, 8 characters for 10 minutes, spent on use, at most 5 in 15 minutes.
  const codes = new Map<string, { code: string; until: number }>();
  const made = new Map<string, number[]>();
  const dashed = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;
  // The live code, in any case, with or without its dash, after Telegram's /start too, compared in constant time.
  function matches(gateway: string, text: string) {
    const live = codes.get(gateway);
    const typed = /^(?:\/start\s+)?([a-z0-9]{4})-?([a-z0-9]{4})$/i.exec(text.trim());
    return Boolean(live && live.until > Date.now() && typed && timingSafeEqual(Buffer.from((typed[1] + typed[2]).toUpperCase()), Buffer.from(live.code)));
  }

  // A message from a chat app: it pairs, it's ignored, or it goes to a bot as the owner's.
  async function heard(gateway: string, m: Heard) {
    const g = running().get(gateway);
    if (!g) return;
    const account = owners.get(gateway);
    if (m.shared) return account ? shared(gateway, g, account, { ...m, shared: m.shared }) : undefined;
    if (!account) {
      if (!matches(gateway, m.text)) return;
      codes.delete(gateway);
      await fx.sql`insert into owners (gateway, account, name) values (${gateway}, ${m.from}, ${m.name})
        on conflict (gateway) do update set account = excluded.account, name = excluded.name, ignored = 0, at = now()`;
      owners.set(gateway, m.from);
      tell();
      await say(g, m.place, "Paired with fxbot.");
      await sync();
      return say(g, m.place, await listed(gateway, g));
    }
    if (m.from !== account) return void (await fx.sql`update owners set ignored = ignored + 1 where gateway = ${gateway}`);

    // The bot: its place's, or in the main chat or a place gateways doesn't know, the one whose name starts the message,
    // or else the default bot.
    const bots = await fx.bots.list();
    const [row] = m.place ? await fx.sql<Place[]>`select * from places where gateway = ${gateway} and place = ${m.place}` : [];
    let bot = row && bots.find((b) => b.id === row.bot);
    let text = m.text;
    if (bot && !fx.bots.on(bot.id)) return say(g, m.place, `Gateways is off for ${bot.name}. Turn it on for ${bot.name} in fxbot's Settings › Gateways.`);
    if (bot && !reaches(g, bot.id)) return say(g, m.place, `${g.label} is off for ${bot.name}. Turn it on under Plugins in ${bot.name}'s settings in fxbot.`);
    const main = mainOf(g, bots);
    if (!bot) {
      const on = bots.filter((b) => reaches(g, b.id));
      for (const each of [...on].sort((a, b) => b.name.length - a.name.length)) {
        const name = new RegExp(`^\\s*(?:@${escaped(each.name)}\\s+|${escaped(each.name)}\\s*[,:]\\s*)`, "i").exec(text);
        if (name) [bot, text] = [each, text.slice(name[0].length)];
        if (name) break;
      }
      bot ??= main;
      if (!bot) return say(g, m.place, noBot(g));
    }

    // Commands, when they're the whole message. Everything else goes as typed, so /fresh and a skill's /name work.
    const command = text.trim().toLowerCase().replace(/@\w+$/, "");
    if (/^\/?stop[.!]?$/.test(command)) {
      if ((await fx.bots.get(bot.id)).busy) return fx.chats.stop(bot.id);
      return say(g, m.place, `${bot.name} isn't working on anything.`);
    }
    if (command === "/bots") return say(g, m.place, await listed(gateway, g));
    if (command === "/help" || /^\/start(\s|$)/.test(command)) return say(g, m.place, help(bot, main ?? bot));

    const { files, notes } = await intake(m.files ?? []);
    // A message the app kept while fxbot was off says when it was sent. A command stays at the start.
    const late = Date.now() - m.at > 5 * minute && !text.trimStart().startsWith("/") ? `(Sent at ${sentAt(m.at)}.)\n` : "";
    const words = [late + text, ...replying(m), ...notes].filter((part) => part.trim()).join("\n");
    if (!words.trim() && !files.length) return;
    const messageId = `${gateway}-${m.id}`;
    const [first] = await fx.sql`insert into origins (message_id, gateway, place) values (${messageId}, ${gateway}, ${m.place}) on conflict (message_id) do nothing returning message_id`;
    // Its reply is followed from before it's sent.
    followAll(bots);
    await followers.get(bot.id)?.ready;
    try {
      await sendSoon(bot.id, { owner: true, label: g.label, text: words, files, messageId });
    } catch (error) {
      return say(g, m.place, `Couldn't send that to ${bot.name}: ${(error as Error).message}`);
    }
    followers.get(bot.id)?.nudge();
    const bare = /^\/(fresh|compact)$/i.exec(text.trim());
    if (bare && first) await say(g, m.place, bare[1].toLowerCase() === "fresh" ? "Started fresh." : "Compacted.");
  }
  // Files fxbot takes go along, each checked before it's fetched. Anything else is a line, so the bot sees it too.
  async function intake(gots: Got[]) {
    const files: Upload[] = [];
    const notes: string[] = [];
    let pictures = 0;
    for (const got of gots) {
      const kind = images.includes(got.type) ? "image" : got.type === "application/pdf" ? "pdf" : got.type.startsWith("text/") || texty.test(got.name) ? "text" : "";
      const cap = { image: 3.75 * MiB, pdf: 8 * MiB, text: MiB, "": 0 }[kind];
      const why = !kind
        ? "fxbot takes images, PDFs, and text."
        : files.length >= 8
          ? "fxbot takes 8 files at a time."
          : got.size > cap || (kind === "image" && pictures + got.size > 6 * MiB)
            ? `fxbot takes ${{ image: "images up to 3.75 MB, and 6 MB in all", pdf: "PDFs up to 8 MB", text: "text files up to 1 MB" }[kind]}.`
            : "";
      const what = /^(audio|video|image|text)\//.exec(got.type)?.[1] ?? (kind === "pdf" ? "PDF" : "file");
      if (why) notes.push(`[Not sent: ${got.name}, ${what}, ${size(got.size)}. ${why}]`);
      if (why) continue;
      const bytes = await got.bytes().catch((error: Error) => void notes.push(`[Not sent: ${got.name}, ${what}, ${size(got.size)}. ${error.message}]`));
      if (!bytes) continue;
      // An image goes as the type its bytes are, and a file that isn't what it says is left out, so it can't stop the
      // message, such as an earlier message's image the owner never sent.
      const type = kind === "image" ? imageOf(bytes) : kind === "text" && !got.type.startsWith("text/") ? "text/plain" : got.type;
      const not = { image: type ? "" : "It isn't a PNG, JPEG, GIF, or WebP.", pdf: bytes.subarray(0, 5).toString("latin1") === "%PDF-" ? "" : "It isn't a PDF.", text: isText(bytes) ? "" : "It isn't UTF-8 text.", "": "" }[kind];
      if (not) notes.push(`[Not sent: ${got.name}, ${what}, ${size(got.size)}. ${not}]`);
      if (not) continue;
      if (kind === "image") pictures += got.size;
      files.push({ name: got.name, type, data: bytes.toString("base64") });
    }
    return { files, notes };
  }

  // Others. In a place other people are in, such as a server's channel, a bot has a conversation of its own, apart from
  // its own chat: a room. The owner is answered there, and everyone else once the owner turns on Others for the app. A
  // message is answered when it calls on the bot, with an @mention, a reply, or its name first, or anywhere the owner
  // typed /listen. Any other waits, with when and who wrote it, as what was said before the next one the bot gets, up
  // to 20.
  // One message at a time in each place, in the order they came, so a room is made once.
  const before = new Map<string, Said[]>();
  const inOrder = new Map<string, Promise<void>>();
  function shared(gateway: string, g: Gateway, account: string, m: Heard & { shared: NonNullable<Heard["shared"]> }) {
    const key = `${gateway}:${m.place}`;
    const run = (inOrder.get(key) ?? Promise.resolve()).then(() => sharedNow(gateway, g, account, key, m)).catch((error) => fx.log(`Couldn't take a message from ${m.shared.where}: ${error.message}`));
    inOrder.set(key, run);
    void run.finally(() => inOrder.get(key) === run && inOrder.delete(key));
    return run;
  }
  // A message no bot answers waits, with when and who wrote it, kept for the 200 places spoken in last.
  function wait(key: string, who: string, m: Heard, owner: boolean, gateway: string) {
    const said = [...(before.get(key) ?? []), { head: `[${sentAt(m.at)}] ${who}`, name: m.name, person: `${gateway}:${m.from}`, text: m.text.trim() || "(files)", owner, files: [], tail: "" }].slice(-20);
    before.delete(key);
    before.set(key, said);
    if (before.size > 200) before.delete(before.keys().next().value!);
  }
  // The places the owner was told once that a bot doesn't answer there, since some people there can't see it.
  const warned = new Set<string>();
  async function sharedNow(gateway: string, g: Gateway, account: string, key: string, m: Heard & { shared: NonNullable<Heard["shared"]> }) {
    const mine = m.from === account;
    if (!mine && !others.has(gateway)) return;
    const who = `${m.name} (${m.shared.handle}${mine ? ", your owner" : ""})`;
    const bots = await fx.bots.list();
    let text = m.text;
    let bot: Profile | undefined;
    for (const each of bots.filter((b) => reaches(g, b.id)).sort((a, b) => b.name.length - a.name.length)) {
      const name = new RegExp(`^\\s*(?:@${escaped(each.name)}\\s+|${escaped(each.name)}\\s*[,:]\\s*)`, "i").exec(text);
      if (name) [bot, text] = [each, text.slice(name[0].length)];
      if (name) break;
    }
    // A bot the app says it calls, such as by its role in Discord, anywhere in the message.
    bot ??= m.shared.called ? bots.find((b) => b.id === m.shared.called && reaches(g, b.id)) : undefined;
    // The owner's commands need no call.
    let command = mine && (/^\/(listen|mentions|fresh|help|stop)$/i.test(text.trim()) || compactWord.test(text));
    const listener = listenerOf(g, key, bots);
    // A place a private bot was picked for is its alone: a message there is its, whichever bot it names, and it answers
    // every one, or only those that call on it, as the owner set. Its name anywhere else calls on nothing, but the owner's
    // /listen, which picks it for the place.
    const wall = wallOf(key, bots);
    // A bot made private, or not, since the last sync: the walls are synced before it answers, so its conversations
    // here are marked shared or not as they should be.
    if ((wall && reaches(g, wall.id) ? wall.id : undefined) !== wallsGiven.get(key)) await sync();
    const here = m.shared.where.includes(" in ") ? m.shared.where.slice(0, m.shared.where.indexOf(" in ")) : m.shared.where;
    if (bot && wall && bot.id !== wall.id) {
      if (command) return say(g, m.place, `${here} is ${wall.name}'s, who is private: no other bot answers here.`);
      [bot, text, command] = [undefined, m.text, false];
    }
    if (bot?.private && !wall) {
      if (command && text.trim().toLowerCase() === "/listen") {
        const taken = takenBy(key, bot, bots);
        return taken ? say(g, m.place, taken) : setListener(g, gateway, m.place, bot);
      }
      [bot, text, command] = [undefined, m.text, false];
    }
    if (wall) {
      if (!bot && callsOnly.has(key) && !m.shared.mentioned && !command) return wait(key, who, m, mine, gateway);
      if (!reaches(g, wall.id)) {
        if (!mine || warned.has(`off:${key}`)) return;
        warned.add(`off:${key}`);
        return say(g, m.place, `${g.label} is off for ${wall.name}, who answers here. Turn it on under Plugins in ${wall.name}'s settings in fxbot.`);
      }
      bot = wall;
    } else {
      // A place a bot answers every message in is that bot's, unless a message names another.
      if (!bot && !m.shared.mentioned && !listener && !command) return wait(key, who, m, mine, gateway);
      bot ??= listener ?? sharedMain(g, bots);
      if (!bot) return mine ? say(g, m.place, noBot(g)) : undefined;
      // The guard: in a place some people there can't see, a bot answers only where it was picked, so the wall holds
      // for a place the owner forgot. A place whose app doesn't say counts as one.
      if (m.shared.private !== false && !command && listener?.id !== bot.id) {
        if (!mine || warned.has(key)) return wait(key, who, m, mine, gateway);
        warned.add(key);
        return say(g, m.place, `${bot.name} isn't private, so it doesn't answer in a channel not everyone here can see. Pick ${bot.name} for ${here} in its settings in fxbot, or make a private bot for it.`);
      }
    }

    // The owner's commands, when they're the whole message. Anyone else's go as typed.
    const typed = text.trim().toLowerCase();
    if (mine && /^\/?stop[.!]?$/.test(typed)) {
      const [room] = await fx.sql<Room[]>`select * from rooms where gateway = ${gateway} and place = ${m.place} and bot = ${bot.id}`;
      if (room && [...turns.values()].some((views) => views.some((v) => v.room === room.id))) return fx.chats.cancel(bot.id, room.session);
      return say(g, m.place, `${bot.name} isn't working on anything here.`);
    }
    if (mine && typed === "/listen") return setListener(g, gateway, m.place, bot);
    if (mine && typed === "/mentions") return wall ? setListener(g, gateway, m.place, wall, false) : setListener(g, gateway, m.place, null);
    if (mine && typed === "/fresh") {
      for (const row of await fx.sql<Room[]>`delete from rooms where gateway = ${gateway} and place = ${m.place} and bot = ${bot.id} returning *`) endRoom(row);
      before.delete(key);
      return say(g, m.place, `Started fresh: ${bot.name}'s next message here starts a new conversation.`);
    }
    if (mine && compactWord.test(typed)) {
      const [room] = await fx.sql<Room[]>`select * from rooms where gateway = ${gateway} and place = ${m.place} and bot = ${bot.id}`;
      if (!room) return say(g, m.place, `${bot.name} has no conversation here to compact yet.`);
      if (busyRoom(room.id)) return say(g, m.place, `${bot.name} is working here. Compact once it's done, or /stop it first.`);
      await say(g, m.place, `Compacting ${bot.name}'s conversation here…`);
      // Messages here meanwhile wait behind this one, so they go to the conversation that goes on.
      return compactRoom(room, { keep: text.replace(compactWord, "").trim().slice(0, 4000) }).then(
        (done) => say(g, m.place, done ? `Compacted: ${bot.name}'s conversation here goes on from a summary.` : `${bot.name}'s conversation here started over meanwhile, so it wasn't compacted.`),
        (error) => say(g, m.place, `Couldn't compact ${bot.name}'s conversation here: ${(error as Error).message}`),
      );
    }
    if (mine && typed === "/help") return say(g, m.place, sharedHelp(gateway, g, bot, m.shared.where, wall ? !callsOnly.has(key) : listenerOf(g, key, bots)?.id === bot.id, Boolean(wall)));

    const messageId = `${gateway}-${m.id}`;
    const [first] = await fx.sql`insert into origins (message_id, gateway, place) values (${messageId}, ${gateway}, ${m.place}) on conflict (message_id) do nothing returning message_id`;
    if (!first) return;
    const earlier = await earlierIn(gateway, g, account, key, m, bot);
    // With Guard running, what others said goes to it first: a message it holds doesn't reach the bot, which says so in
    // the place, and an earlier line it holds is left out. The owner's own words aren't asked about. What comes with a
    // message is: the message it replies to, which anyone may have written, and someone else's text files, read here
    // first. A PDF, or a text file too long to ask about, from someone else stays out, since Guard can't read it.
    const guard = fx.need<Guard>("guard");
    let reply = replying(m);
    let gots = m.files ?? [];
    const left: string[] = [];
    if (typeof guard?.screen === "function") {
      const others = earlier.said.flatMap((e, i) => (e.owner ? [] : [i]));
      const extra: { name: string; text: string; person: string; got?: Got }[] = reply.length ? [{ name: `the message it replies to, from ${m.replyTo?.name || "someone"}`, text: reply.join("\n"), person: "" }] : [];
      const unread: Got[] = [];
      if (!mine) {
        gots = gots.map(once);
        for (const got of gots) {
          const kind = got.type === "application/pdf" ? "pdf" : got.type.startsWith("text/") || texty.test(got.name) ? "text" : "";
          if (kind === "pdf") unread.push(got);
          if (kind !== "text" || got.size > MiB) continue;
          // One that can't be fetched or isn't text, the bot doesn't get either.
          const bytes = await got.bytes().catch(() => undefined);
          if (!bytes || !isText(bytes)) continue;
          const content = bytes.toString("utf8");
          if (content.length > fileChars) unread.push(got);
          else extra.push({ name: `${m.name}'s file ${got.name}`, text: content, person: `${gateway}:${m.from}`, got });
        }
      }
      const asked = [
        ...(mine ? [] : [{ name: m.name, text: m.text.trim() || "(files)", person: `${gateway}:${m.from}` }]),
        ...others.map((i) => ({ name: earlier.said[i].name, text: earlier.said[i].text, person: earlier.said[i].person })),
        ...extra.map(({ name, text, person }) => ({ name, text, person })),
      ];
      const verdict = asked.length ? await guard.screen({ bot: bot.id, where: `${m.shared.where} on ${g.label}`, person: mine ? "" : `${gateway}:${m.from}`, lines: asked }).catch((error: Error) => void fx.log(`Guard couldn't screen a message from ${m.shared.where}: ${error.message}`)) : undefined;
      const held = new Set(verdict?.held ?? []);
      if (!mine && held.has(0)) {
        const tell = verdict?.tell ?? (verdict?.quiet ? "" : "I can't help with that.");
        if (tell) await g.put(`note:${randomUUID()}`, { place: m.place, text: `${g.voices || wall || mainOf(g, bots)?.id === bot.id ? "" : `**${bot.name}:** `}${tell}`, as: { id: bot.id, name: bot.name } }).catch((error) => fx.log(`${g.label} couldn't show a message: ${error.message}`));
        return;
      }
      const dropped = others.filter((_, j) => held.has(j + (mine ? 0 : 1)));
      for (const i of dropped) earlier.lines[i] = line({ ...earlier.said[i], text: "[a message Guard held back]", tail: "" });
      const gone = new Set(dropped.flatMap((i) => earlier.said[i].files));
      earlier.images = earlier.images.filter((f) => !gone.has(f));
      const base = (mine ? 0 : 1) + others.length;
      const heldExtra = extra.filter((_, j) => held.has(base + j));
      if (heldExtra.some((e) => !e.got)) reply = ["(In reply to a message Guard held back.)"];
      const out = new Set([...heldExtra.flatMap((e) => (e.got ? [e.got] : [])), ...(verdict?.screens ? unread : [])]);
      for (const got of gots.filter((f) => out.has(f)))
        left.push(`[Not sent: ${got.name}. ${unread.includes(got) ? `With Guard on, a PDF or a text file over ${fileChars.toLocaleString("en-US")} characters from someone else doesn't go to a bot: Guard can't read it first.` : "Guard held it back."}]`);
      gots = gots.filter((f) => !out.has(f));
    }
    const { files, notes } = await intake([...gots, ...earlier.images]);
    notes.unshift(...left);
    await compactions.get(`${gateway}:${m.place}:${bot.id}`)?.catch(() => {});
    for (let tries = 0; ; tries++) {
      const { room, fresh } = await roomFor(gateway, g, m.place, bot, m.shared.where, tries > 0, wall ? true : m.shared.private === false);
      const intro = fresh || room.handoff ? `${await introFor(gateway, g, m.shared.where)}${room.handoff ? `${room.handoff}\n\n` : ""}` : "";
      const context = earlier.lines.length ? `Said in ${m.shared.where} ${earlier.since ? "since the last message you got from there" : "before this"}:\n${earlier.lines.join("\n")}\n\n` : "";
      const words = [`${intro}${context}${who}: ${text}`, ...reply, ...notes].join("\n");
      const f = followRoom(room);
      await f.ready;
      try {
        // fxbot's page, where the owner can open the conversation, shows it without the intro, which is for the bot.
        const shown = [`${context}${who}: ${text}`, ...reply, ...notes].join("\n");
        // One that comes while the bot answers here joins that turn, as the owner's do in fxbot: a reply being written
        // stops, and the turn goes on with it, after a tool that's running. One with an image is the next turn.
        await sendSoon(bot.id, { session: room.session, label: `${m.name} on ${g.label}`.slice(0, 80), text: words, shown, files, messageId, steer: true });
        await fx.sql`update rooms set at = now(), last = ${m.id}, handoff = case when session = ${room.session} then null else handoff end where id = ${room.id}`;
        return f.nudge();
      } catch (error) {
        const why = (error as Error).message;
        // A session the bot can't go on with, since its provider changed, gets a new one, once.
        if (tries === 0 && /session not found|earlier provider/i.test(why)) continue;
        fx.log(`Couldn't send a message from ${m.shared.where} to ${bot.name}: ${why}`);
        return mine ? say(g, m.place, `Couldn't send that to ${bot.name}: ${why}`) : undefined;
      }
    }
  }
  // What was said in a place before a message that calls on a bot, since the last one the bot got there: the newest of
  // them, up to the earlier setting, read from the app, each with who wrote it and when, and their images, which go
  // after the message's own files, the newest first while they fit. An app that can't give them has those gateways kept
  // since it started, without files. With Others off, only the owner's.
  function earlierLimit() {
    const value = Number((fx.settings.earlier ?? "").trim() || "20");
    return Number.isInteger(value) && value >= 0 && value <= 100 ? value : 20;
  }
  async function earlierIn(gateway: string, g: Gateway, account: string, key: string, m: Heard & { shared: NonNullable<Heard["shared"]> }, bot: Profile) {
    const kept = before.get(key) ?? [];
    before.delete(key);
    const limit = earlierLimit();
    const [room] = await fx.sql<{ last: string | null }[]>`select last from rooms where gateway = ${gateway} and place = ${m.place} and bot = ${bot.id}`;
    const since = Boolean(room?.last);
    const of = (said: Said[], images: Got[]) => ({ said, lines: said.map(line), images, since });
    if (!limit) return of([], []);
    let got: Earlier[];
    try {
      if (!g.recent) throw new Error("");
      got = await g.recent(m.place, { before: m.id, ...(room?.last ? { after: room.last } : {}), limit });
    } catch (error) {
      if ((error as Error).message) fx.log(`${g.label} couldn't give what was said in ${m.shared.where} before a message, so it has what gateways kept: ${(error as Error).message}`);
      return of(kept.slice(-limit), []);
    }
    // With Others off, only the owner's, as no one else reaches a bot then.
    got = got.filter((e) => e.from === account || others.has(gateway)).slice(-limit);
    // The images that fit beside the message's own files: 8 files and 6 MB of images in all.
    let room8 = 8 - (m.files?.length ?? 0);
    let bytes = 6 * MiB - (m.files ?? []).filter((f) => images.includes(f.type)).reduce((sum, f) => sum + f.size, 0);
    const taken = new Set<Got>();
    for (const file of got.flatMap((e) => e.files).reverse()) {
      if (room8 <= 0 || !images.includes(file.type) || file.size > Math.min(3.75 * MiB, bytes)) continue;
      taken.add(file);
      room8--;
      bytes -= file.size;
    }
    const said = got.map((e): Said => {
      const files = e.files.map((f) => (taken.has(f) ? ` [${f.name}, attached]` : ` [${f.name}, ${f.type}, not sent]`)).join("");
      const reply = e.replyTo ? ` (replying to ${e.replyTo.name || "a message"})` : "";
      return { head: `[${sentAt(e.at)}] ${e.name} (${e.handle}${e.from === account ? ", your owner" : ""})${reply}`, name: e.name, person: `${gateway}:${e.from}`, text: e.text.trim(), owner: e.from === account, files: e.files.filter((f) => taken.has(f)), tail: files };
    });
    return of(said, got.flatMap((e) => e.files).filter((f) => taken.has(f)));
  }
  // What a bot is told at the start of its conversation in a place others are in.
  async function introFor(gateway: string, g: Gateway, where: string) {
    const [owner] = await fx.sql<{ name: string }[]>`select name from owners where gateway = ${gateway}`;
    return `This conversation is in ${where} on ${g.label}, where other people are too, apart from your own chat with your owner. Each message comes with who wrote it: ${owner?.name || "your owner"} is your owner, and anyone else is someone else there. Everyone there sees what you write.\n\n`;
  }

  // A bot moves its conversation in a place to another of the same server, such as a help channel: it posts there,
  // tagging the people it brings, with its summary, which its conversation there gets ahead of its next turn. Offered
  // only in those conversations. Not to a place another bot answers every message in.
  fx.tool({
    name: "move",
    offered: (chat) => chat === fx.name,
    description:
      "Move this conversation to another channel of this server, such as a help channel, when it's better had there. " +
      "It posts there as you, tagging the people you bring, with your summary of what was said and decided and what's next, and your conversation there starts with that summary. " +
      "Then tell them here, in a line, that it goes on there, naming the channel, such as #bot-help.",
    inputSchema: {
      type: "object",
      properties: {
        to: { type: "string", description: "The channel, such as #bot-help" },
        people: { type: "array", minItems: 1, maxItems: 10, items: { type: "string" }, description: "Who to bring, each by the @handle their messages here show, such as @eve" },
        summary: { type: "string", description: "What was said and decided, and what's next, in a few lines: posted there, and kept for you there" },
      },
      required: ["to", "people", "summary"],
    },
    idempotent: false,
    async execute(input: { to?: unknown; people?: unknown; summary?: unknown }, call) {
      const [room] = await fx.sql<Room[]>`select * from rooms where session = ${call.session}`;
      if (!room) return "This isn't a conversation in a chat app's channel, so there's nothing to move.";
      const g = running().get(room.gateway);
      if (!g) return "The chat app isn't running now.";
      if (!g.sharedPlaces) return `${g.label} can't move a conversation to another place.`;
      const name = String(input.to ?? "").trim().replace(/^#/, "");
      const summary = String(input.summary ?? "").trim().slice(0, 1500);
      const people = (Array.isArray(input.people) ? input.people : []).map((p) => handleOf(String(p))).filter(Boolean).slice(0, 10);
      if (!name || !summary || !people.length) return "Give the channel, at least one person, and a summary.";
      const from = /^#\S+/.exec(room.where)?.[0] ?? room.where;
      const server = room.where.slice(from.length).replace(/^ in /, "");
      const here = safe(() => g.sharedPlaces!(), []).filter((p) => p.where.slice(p.where.indexOf(" in ") + 4) === server);
      const target = here.find((p) => p.where.toLowerCase() === `#${name} in ${server}`.toLowerCase());
      if (!target) return `There's no #${name} in ${server} that ${g.label} can write in. Its channels there: ${here.map((p) => p.where.slice(0, p.where.indexOf(" in "))).join(", ") || "none"}.`;
      const to = target.where.slice(0, target.where.indexOf(" in "));
      if (target.place === room.place) return `This is ${to}.`;
      const bots = await fx.bots.list();
      const bot = bots.find((b) => b.id === call.bot);
      if (!bot) return "This bot isn't there now.";
      const key = `${room.gateway}:${target.place}`;
      const wall = wallOf(key, bots);
      // A private bot moves only to its own places, and no other bot to one of those.
      if (bot.private && wall?.id !== bot.id) {
        const own = here.filter((p) => wallOf(`${room.gateway}:${p.place}`, bots)?.id === bot.id && p.place !== room.place).map((p) => p.where.slice(0, p.where.indexOf(" in ")));
        return `${bot.name} is private, so it moves a conversation only to its own channels${own.length ? `: ${own.join(", ")}` : ", and it has no other here"}.`;
      }
      if (wall && wall.id !== bot.id) return `${to} is ${wall.name}'s, who is private, so the conversation can't go on there with you.`;
      const listener = listenerOf(g, key, bots);
      if (listener && listener.id !== bot.id) return `${to} is ${listener.name}'s: every message there goes to ${listener.name}, so the conversation can't go on there with you.`;
      if (!bot.private && target.private !== false && listener?.id !== bot.id) return `${to} isn't a channel everyone there can see, and ${bot.name} wasn't picked for it, so it doesn't answer there.`;
      const posted = `${people.join(" ")} picking this up from ${from}:\n\n${summary}`;
      try {
        await g.put(`move:${randomUUID()}`, { place: target.place, text: `${g.voices || wall || mainOf(g, bots)?.id === bot.id ? "" : `**${bot.name}:** `}${posted}`, as: { id: bot.id, name: bot.name } });
      } catch (error) {
        return `Couldn't post in ${to}: ${(error as Error).message}`;
      }
      const { room: there, fresh } = await roomFor(room.gateway, g, target.place, bot, target.where, false, wall ? true : target.private === false);
      const intro = fresh ? await introFor(room.gateway, g, target.where) : "";
      await fx.chats.pill(bot.id, { session: there.session, label: `Moved here from ${from}`.slice(0, 80), text: `${intro}You moved a conversation here from ${from}, and wrote here:\n${posted}`.slice(0, 8000), inContext: true });
      return `Posted in ${to}, tagging ${people.join(" ")}, and your conversation there starts with your summary. Now tell them here, in a line, that it goes on in ${to}.`;
    },
  });
  // A person as a tag's words: the @handle a message here shows, as "Eve (@eve)" gives it, or else the name given.
  const handleOf = (person: string) => {
    const name = (/\(@([^)\s]+)\)/.exec(person)?.[1] ?? person.trim().replace(/^@/, "")).trim().slice(0, 80);
    return name ? `@${name}` : "";
  };

  // A bot's room in a place, made with a session of its own the first time, or again when `renew` says so. Its session is
  // shared when everyone there sees the place, or it's a private bot's own place, so a private bot that reads this bot
  // reads it. A bot that isn't private keeps what it hears in a place some people can't see.
  async function roomFor(gateway: string, g: Gateway, place: string, bot: Profile, where: string, renew: boolean, shared: boolean) {
    const [found] = await fx.sql<Room[]>`select * from rooms where gateway = ${gateway} and place = ${place} and bot = ${bot.id}`;
    if (found && !renew) {
      if (found.where !== where) await fx.sql`update rooms set "where" = ${where} where id = ${found.id}`;
      return { room: { ...found, where }, fresh: false };
    }
    const session = await fx.chats.newSession(bot.id, { label: `${g.label} ${where}`.slice(0, 80), shared });
    const [room] = await fx.sql<Room[]>`insert into rooms (gateway, place, bot, session, "where") values (${gateway}, ${place}, ${bot.id}, ${session}, ${where})
      on conflict (gateway, place, bot) do update set session = excluded.session, "where" = excluded."where", cursor = 0, at = now() returning *`;
    stopRoom(room.id);
    sharedRooms.set(room.id, shared);
    return { room, fresh: true };
  }
  const sharedHelp = (gateway: string, g: Gateway, bot: Profile, where: string, every: boolean, walled = false) =>
    [
      `In ${where}, ${walled ? `only ${bot.name} answers, since it's private. It answers` : `${bot.name} answers`} ${every ? "every message" : "a message that @mentions it, replies to it, or starts with its name"}, ${others.has(gateway) ? "from you or anyone else here" : `but only yours, since Others is off for ${g.label} in fxbot's Settings › Gateways`}.`,
      "It has a conversation of its own here, apart from its chat with you, and everyone here sees what it writes.",
      "Only you can use these: /listen to answer every message here, which a bot's settings in fxbot can set too, /mentions for only those that call on it, /fresh to start its conversation here over, /compact to sum it up and go on, with what to keep after it if you like, and stop to stop it.",
    ].join("\n");
  // While fxbot is still starting, a send is tried again for up to 30 seconds.
  async function sendSoon(bot: string, message: Parameters<PluginApi["chats"]["send"]>[1]) {
    for (let tries = 0; ; tries++) {
      try {
        return await fx.chats.send(bot, message);
      } catch (error) {
        if (tries >= 30 || !/still starting/.test((error as Error).message)) throw error;
        await sleep(1000, fx.signal);
      }
    }
  }
  function sentAt(at: number) {
    const zone = safe(() => fx.timeZone(), "") || undefined;
    const day = (when: number) => new Intl.DateTimeFormat("en-US", { timeZone: zone, dateStyle: "medium" }).format(when);
    const time = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(at);
    return day(at) === day(Date.now()) ? time : `${time} on ${day(at)}`;
  }
  async function listed(gateway: string, g: Gateway) {
    const all = await fx.bots.list();
    const bots = all.filter((b) => reaches(g, b.id));
    if (!bots.length) return noBot(g);
    const main = mainOf(g, all);
    const placed = new Map((await fx.sql<Place[]>`select * from places where gateway = ${gateway}`).map((p) => [p.bot, p.place]));
    return ["Your bots here:", ...bots.map((b) => `- ${b.name}${b.id === main?.id ? ", the default" : ""}: ${placed.get(b.id) ? "in its own chat" : `here, when a message starts "${b.name}, …"`}`)].join("\n");
  }
  const help = (bot: Profile, main: Profile) =>
    [
      `You're writing to ${bot.name} through fxbot.`,
      `In the main chat, a message that starts with a bot's name, such as "${bot.name}, …", goes to that bot, and anything else to ${main.name}.`,
      "/stop, or stop alone, stops the bot. /fresh starts its chat over, and /compact sums it up and goes on. /bots lists your bots.",
      "Images, PDFs, and text files go with a message. Replies, the files a bot makes, and its requests come back here.",
    ].join("\n");

  // A button: Stop, or a card's answer, from the owner. A Stop in a place others are in takes anyone's press there too,
  // so anyone can stop a runaway turn, and its reply says who did.
  const always = new Set<number>();
  const stoppers = new Map<string, { name: string; at: number }>();
  async function pressed(gateway: string, { from, button, place, name }: { from: string; button: string; place?: string; name?: string }) {
    const account = owners.get(gateway);
    const owner = Boolean(account) && account === from;
    const [what, id, answer] = button.split(":");
    if (what === "stop" && answer) {
      const [room] = /^\d+$/.test(answer) ? await fx.sql<Room[]>`select * from rooms where id = ${Number(answer)} and bot = ${id} and gateway = ${gateway}` : [];
      if (!room || (!owner && (!place || room.place !== place))) return "";
      const who = (name ?? "").replace(/[`*_~|<>\\@#\[\]]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
      if (!owner) stoppers.set(room.session, { name: who || "someone", at: Date.now() });
      return fx.chats.cancel(room.bot, room.session).then(() => "Stopping.", (error) => error.message as string);
    }
    if (!owner) {
      if (account) await fx.sql`update owners set ignored = ignored + 1 where gateway = ${gateway}`;
      return "";
    }
    if (what === "stop") return fx.chats.stop(id).then(() => "Stopping.", (error) => error.message as string);
    if (what !== "card") return "";
    const perms = fx.need<Permissions>("permissions");
    // Before the answer, since the card hears it's ended before the answer comes back.
    if (answer === "always") always.add(Number(id));
    const said = perms ? await perms.answer(Number(id), answer) : "Permissions isn't running.";
    if (said) return said;
    return (results.has(Number(id)) ? { once: "Read", deny: "Withheld" } : { once: "Allowed", always: "Always allowed", deny: "Denied" })[answer as "once"] ?? "";
  }

  // Places. Each bot a paired app answers as gets one there, and a renamed bot's is renamed, checked every minute and
  // after a pairing from fx.bots.list(), which costs no request. A face from the page goes to the places of its look,
  // and each app hears which bot its main chat answers as, with that bot's face.
  // One sync at a time, each after the one before, so a pairing's always sees its owner.
  const faces = new Map<string, Face>();
  let syncs = Promise.resolve();
  const sync = () => (syncs = syncs.then(syncNow).catch((error) => fx.log(`Couldn't update the bots' places: ${error.message}`)));
  async function syncNow() {
    await fx.sql`delete from origins where at < now() - interval '30 days'`;
    const bots = await fx.bots.list();
    followAll(bots);
    for (const [name, g] of running()) {
      if (!owners.has(name)) continue;
      const rows = new Map((await fx.sql<Place[]>`select * from places where gateway = ${name}`).map((row) => [row.bot, row]));
      for (const bot of bots.filter((b) => reaches(g, b.id))) {
        const row = rows.get(bot.id);
        const face = faces.get(bot.id)?.look === lookOf(bot) ? faces.get(bot.id) : undefined;
        // A bot in the main chat is asked again, since the app may have a place for it now, such as a Discord server. So is
        // one whose place the app says isn't its own, such as a channel another Discord app made.
        if (row?.place && row.name === bot.name && (!face || row.look === face.look) && safe(() => g.holds?.(row.place) ?? true, true)) continue;
        await make(name, g, bot, face).catch((error) => fx.log(`${g.label} couldn't make ${bot.name}'s place: ${error.message}`));
      }
      await walls(name, g, bots).catch((error) => fx.log(`Couldn't update ${g.label}'s private places: ${error.message}`));
    }
  }
  // Walls: each place a private bot was picked for. Another bot's conversation in one ends, as /fresh ends it, and is no
  // longer shared. The bot's own there is shared, for the bots that read it. Every other room is shared while everyone
  // there sees its place, as the app says, and stays as it was while the app doesn't know the place.
  const sharedRooms = new Map<number, boolean>();
  // The walls at each app's last sync, by place key: the bot's id.
  const wallsGiven = new Map<string, string>();
  async function walls(gateway: string, g: Gateway, bots: Profile[]) {
    const walled = [...listening.keys()]
      .filter((key) => key.startsWith(`${gateway}:`))
      .flatMap((key) => {
        const bot = wallOf(key, bots);
        return bot ? [{ place: key.slice(gateway.length + 1), bot }] : [];
      });
    for (const key of [...wallsGiven.keys()]) if (key.startsWith(`${gateway}:`)) wallsGiven.delete(key);
    for (const w of walled) if (reaches(g, w.bot.id)) wallsGiven.set(`${gateway}:${w.place}`, w.bot.id);
    const places = new Map(safe(() => g.sharedPlaces?.() ?? [], []).map((p) => [p.place, p]));
    for (const room of await fx.sql<Room[]>`select * from rooms where gateway = ${gateway}`) {
      const wall = walled.find((w) => w.place === room.place);
      if (wall && wall.bot.id !== room.bot) {
        await fx.sql`delete from rooms where id = ${room.id}`;
        endRoom(room);
        sharedRooms.delete(room.id);
        await fx.chats.share(room.session, false).catch(() => {});
        continue;
      }
      const known = places.get(room.place);
      if (!known) continue;
      const shared = wall ? true : known.private === false;
      if (sharedRooms.get(room.id) === shared) continue;
      await fx.chats.share(room.session, shared);
      sharedRooms.set(room.id, shared);
    }
  }
  async function make(gateway: string, g: Gateway, bot: Profile, face?: Face) {
    const place = await g.place({ id: bot.id, name: bot.name, color: bot.color, ...(face ? { avatar: { png: face.png, jpg: face.jpg } } : {}) });
    await fx.sql`insert into places (gateway, bot, place, name, look) values (${gateway}, ${bot.id}, ${place}, ${bot.name}, ${face?.look ?? null})
      on conflict (gateway, bot) do update set place = excluded.place, name = excluded.name, look = coalesce(excluded.look, places.look)`;
    return place;
  }
  // A place the app says is gone is made again, once for each message, and the turns showing there move with it.
  async function remake(gateway: string, place: string) {
    const [row] = await fx.sql<Place[]>`delete from places where gateway = ${gateway} and place = ${place} returning *`;
    const g = running().get(gateway);
    if (!row || !g || !place) return place;
    const moved = await make(gateway, g, await fx.bots.get(row.bot));
    for (const views of turns.values()) for (const v of views) if (v.gateway === gateway && v.place === place) v.place = moved;
    return moved;
  }

  // Replies. Each bot's own chat is followed from its newest line while any app is paired: again after a move, from
  // its start, and after a stream that ended, from where it was.
  // Each follower says when it knows where to start, and a message sent to a bot with no chat yet wakes its follower.
  type Follower = { stop: AbortController; ready: Promise<void>; nudge: () => void; nap?: AbortController; poked?: boolean; last?: number };
  const followers = new Map<string, Follower>();
  // Each room is followed while it's in use: from before a message goes to it until 15 minutes after its last line, once
  // no turn of it shows anywhere.
  const roomFollowers = new Map<number, Follower>();
  function followRoom(room: Room) {
    const known = roomFollowers.get(room.id);
    if (known) return ((known.last = Date.now()), known);
    let begin = () => {};
    const f: Follower = { stop: new AbortController(), ready: new Promise((done) => (begin = done)), nudge: () => ((f.poked = true), f.nap?.abort()), last: Date.now() };
    roomFollowers.set(room.id, f);
    void follow(room.bot, f, begin, room).finally(() => roomFollowers.get(room.id) === f && roomFollowers.delete(room.id));
    return f;
  }
  function stopRoom(id: number) {
    roomFollowers.get(id)?.stop.abort();
    roomFollowers.delete(id);
  }
  // A room's conversation that ends while its bot may be working, as /fresh and a private bot's pick end one: its turn
  // stops, and each place showing it stops typing, with no Stop left on its message, since no one follows it now.
  function endRoom(room: Room) {
    endViews((v) => v.room === room.id, "Stopped.");
    stopRoom(room.id);
    void fx.chats.cancel(room.bot, room.session).catch(() => {});
  }
  // Whether a turn of a room's bot is being shown in its place now.
  const busyRoom = (id: number) => [...turns.values()].some((views) => views.some((v) => v.room === id));
  // A room's conversation, compacted: summed up, then gone on with in a new session, whose first message starts with the
  // place's intro and the summary. By the owner's /compact, with what to keep above all, or while idle, when it's at
  // least `minTokens` long. A message to the room meanwhile waits for it. Answers whether it was compacted. fxbot before
  // 0.19.0 can't sum up a plugin's session.
  const compactions = new Map<string, Promise<boolean>>();
  function compactRoom(room: Room, how: { keep?: string; idle?: boolean; minTokens?: number }) {
    const key = `${room.gateway}:${room.place}:${room.bot}`;
    const job = (compactions.get(key) ?? Promise.resolve(false))
      .catch(() => false)
      .then(async () => {
        if (typeof fx.chats.summary !== "function") throw new Error("it needs fxbot 0.19.0 or newer.");
        const [now] = await fx.sql<Room[]>`select * from rooms where id = ${room.id}`;
        if (!now) return false;
        const handoff = await fx.chats.summary(now.bot, now.session, how);
        if (handoff === null) return false;
        const label = `${running().get(now.gateway)?.label ?? now.gateway} ${now.where}`.slice(0, 80);
        const session = await fx.chats.newSession(now.bot, { label, shared: sharedRooms.get(now.id) ?? false });
        // A /fresh meanwhile ended the room, and its next message starts a conversation of its own.
        const [moved] = await fx.sql<Room[]>`update rooms set session = ${session}, handoff = ${handoff}, cursor = 0 where id = ${now.id} and session = ${now.session} returning *`;
        if (!moved) return false;
        stopRoom(now.id);
        return true;
      });
    compactions.set(key, job);
    void job.finally(() => compactions.get(key) === job && compactions.delete(key)).catch(() => {});
    return job;
  }
  // The owner's /compact in a room's conversation, from the bot's past sessions in fxbot, compacts it as in its place. A
  // hook has seconds, so it runs after, and says how it went in the place and in that conversation.
  fx.on("message", async (event) => {
    if (event.from || !compactWord.test(event.text)) return;
    const [room] = await fx.sql<Room[]>`select * from rooms where session = ${event.session} and bot = ${event.bot}`;
    if (!room) return;
    const g = running().get(room.gateway);
    const name = (await fx.bots.get(room.bot)).name;
    const tell = async (label: string, text: string) => {
      await fx.chats.pill(room.bot, { session: room.session, label, text }).catch((error) => fx.log(`Couldn't say how compacting went: ${(error as Error).message}`));
      if (g) await say(g, room.place, text);
    };
    if (busyRoom(room.id)) {
      await tell("Not compacted", `${name} is working in ${room.where}. Compact once it's done.`);
      return { handled: true };
    }
    void compactRoom(room, { keep: event.text.replace(compactWord, "").trim().slice(0, 4000) }).then(
      (done) =>
        done
          ? tell("Compacted", `Compacted: ${name}'s conversation in ${room.where} goes on from a summary, in a session of its own.`)
          : tell("Not compacted", `${name}'s conversation in ${room.where} started over meanwhile, so it wasn't compacted.`),
      (error) => tell("Not compacted", `Couldn't compact ${name}'s conversation in ${room.where}: ${(error as Error).message}`),
    );
    return { handled: true };
  });
  // Idle compaction, by the owner's setting in fxbot's Settings › General, as for a bot's own chat: each room with no
  // message for its minutes, and at least its size of text, at 4 bytes a token, is compacted, one at a time, the longest
  // idle first. Once for each idle spell: `tried` keeps the session, the last message's time, and the size each room was
  // held to, so a failure isn't tried again until a message comes. Not while its bot works there.
  const tried = new Map<number, string>();
  let sweeping = false;
  async function idleSweep() {
    if (sweeping || typeof fx.chats.summary !== "function" || typeof fx.compaction !== "function") return;
    sweeping = true;
    try {
      const { idleMinutes, minTokens } = await fx.compaction();
      if (!idleMinutes) return;
      const live = running();
      const idle = await fx.sql<Room[]>`select * from rooms where handoff is null and at < now() - make_interval(mins => ${idleMinutes}) order by at`;
      for (const room of idle) {
        const mark = `${room.session}@${new Date(room.at).getTime()}@${minTokens}`;
        const g = live.get(room.gateway);
        if (tried.get(room.id) === mark || !g || !reaches(g, room.bot) || busyRoom(room.id)) continue;
        tried.set(room.id, mark);
        const name = (await fx.bots.get(room.bot).catch(() => null))?.name ?? room.bot;
        await compactRoom(room, { idle: true, minTokens: minTokens || 30_000 }).then(
          (done) => done && fx.log(`Compacted ${name}'s conversation in ${room.where} while idle.`),
          (error) => fx.log(`Couldn't compact ${name}'s conversation in ${room.where} while idle: ${(error as Error).message}`),
        );
      }
    } finally {
      sweeping = false;
    }
  }
  // Ends the views of the turns being shown that `which` picks, each with `note`.
  function endViews(which: (v: View) => boolean, note: string) {
    for (const [turn, views] of turns) {
      if (!views.some(which)) continue;
      for (const v of views.filter(which)) finish(v, note);
      const left = views.filter((v) => !which(v));
      if (left.length) turns.set(turn, left);
      else turns.delete(turn);
    }
  }
  const idle = () => {
    for (const [id, f] of roomFollowers)
      if (Date.now() - (f.last ?? 0) > 15 * minute && ![...turns.values()].some((views) => views.some((v) => v.room === id))) stopRoom(id);
  };
  function followAll(bots: Profile[]) {
    const wanted = new Set(owners.size ? bots.filter((b) => fx.bots.on(b.id)).map((b) => b.id) : []);
    // A bot no longer followed, such as one gateways was switched off for, stops typing where its own chat's turn shows.
    // The turn goes on in fxbot.
    for (const [bot, f] of followers)
      if (!wanted.has(bot)) (f.stop.abort(), followers.delete(bot), endViews((v) => v.bot.id === bot && v.room === undefined, "The rest is in fxbot."));
    for (const bot of wanted) {
      if (followers.has(bot)) continue;
      let begin = () => {};
      const f: Follower = { stop: new AbortController(), ready: new Promise((done) => (begin = done)), nudge: () => ((f.poked = true), f.nap?.abort()) };
      followers.set(bot, f);
      void follow(bot, f, begin);
    }
  }
  async function follow(bot: string, f: Follower, begin: () => void, room?: Room) {
    const stop = f.stop.signal;
    // Where the chat ends now, asked again each second until fxbot has started, since a plugin starts first. A room's
    // session that can't be read, such as one from the bot's earlier provider, stops its follower after 5 tries, and
    // the next message to the room makes it a new one.
    let end = -1;
    for (let tries = 1; end < 0 && !stop.aborted; tries++) {
      end = await fx.chats.end(bot, room?.session).catch(async () => (await sleep(1000, stop), -1));
      if (end < 0 && room && tries >= 5) f.stop.abort();
    }
    if (stop.aborted) return begin();
    let session = room ? room.session : ((await fx.bots.get(bot).catch(() => null))?.sessionId ?? null);
    // From where it got to before, in the same chat, so a reply that ended while fxbot restarted still goes, and nothing
    // goes twice. Up to the end it found, it sends only replies to messages from a chat app.
    const [kept] = room
      ? await fx.sql<{ session: string | null; cursor: number }[]>`select session, cursor from rooms where id = ${room.id}`
      : await fx.sql<{ session: string | null; cursor: number }[]>`select session, cursor from follows where bot = ${bot}`;
    let cursor = kept && kept.session === session && kept.cursor <= end ? kept.cursor : end;
    let caught = end;
    await keep(bot, session, cursor, room);
    begin();
    let [failing, epoch] = [false, 0];
    while (!stop.aborted && !fx.signal.aborted) {
      let [read, moved] = [0, false];
      try {
        const reader = (await fx.chats.stream(bot, room?.session, cursor)).pipeThrough(new TextDecoderStream() as TransformStream<Uint8Array, string>).getReader();
        const quit = () => void reader.cancel().catch(() => {});
        stop.addEventListener("abort", quit, { once: true });
        try {
          let rest = "";
          for (let next = await reader.read(); !next.done; next = await reader.read()) {
            const parts = (rest + next.value).split("\n");
            rest = parts.pop()!;
            for (const part of parts.filter((p) => p.trim())) {
              const line = JSON.parse(part) as Line;
              read++;
              f.last = Date.now();
              if (line.type === "moved") {
                [session, cursor, epoch, caught, moved] = [line.sessionId ?? null, 0, 0, -1, true];
                await keep(bot, session, 0);
                continue;
              }
              cursor = line.cursor ?? cursor;
              // libfx's rule: a line whose epoch is lower than one before it is hidden.
              if (line.epoch !== undefined && line.epoch < epoch) continue;
              epoch = line.epoch ?? epoch;
              await seen(bot, session, line, cursor <= caught).catch((error) => fx.log(`A reply couldn't go to a chat app: ${error.message}`));
              if (line.type === "turn_end") await keep(bot, session, cursor, room);
            }
          }
        } finally {
          stop.removeEventListener("abort", quit);
        }
        failing = false;
      } catch (error) {
        if (!failing && !stop.aborted) fx.log(`Couldn't follow a bot's chat: ${(error as Error).message}`);
        failing = true;
      }
      if (moved || stop.aborted) continue;
      if (!f.poked) {
        const nap = (f.nap = new AbortController());
        const wake = () => nap.abort();
        stop.addEventListener("abort", wake, { once: true });
        await sleep(read ? 1000 : 5000, nap.signal);
        stop.removeEventListener("abort", wake);
      }
      f.poked = false;
      if (room) continue;
      const now = (await fx.bots.get(bot).catch(() => null))?.sessionId ?? null;
      if (now !== session) {
        [session, cursor, epoch, caught] = [now, 0, 0, -1];
        await keep(bot, session, 0);
      }
    }
  }
  async function keep(bot: string, session: string | null, cursor: number, room?: Room) {
    try {
      if (room) await fx.sql`update rooms set cursor = ${cursor} where id = ${room.id} and session = ${room.session}`;
      else await fx.sql`insert into follows (bot, session, cursor) values (${bot}, ${session}, ${cursor}) on conflict (bot) do update set session = excluded.session, cursor = excluded.cursor`;
    } catch (error) {
      fx.log(`Couldn't keep how far a chat was followed: ${(error as Error).message}`);
    }
  }

  // The turns being shown, by messageId, each with its views. A turn shown nowhere has none.
  const turns = new Map<string, View[]>();
  // The open cards, with their turns, which don't show typing while one waits.
  const asking = new Map<number, string>();
  const originOf = async (messageId: string) => (await fx.sql<{ gateway: string; place: string; at: Date }[]>`select gateway, place, at from origins where message_id = ${messageId}`)[0];
  // `catching` is a line from before the follower started, which shows only where a chat app's message started it.
  async function seen(bot: string, session: string | null, line: Line, catching = false) {
    const turn = line.messageId;
    if (!turn) return;
    let views = turns.get(turn);
    if (line.type === "turn_start" || line.type === "turn_resume" || !views) {
      // A turn that runs again sends its reply again from the start, in new messages.
      for (const v of views ?? []) finish(v, "");
      views = await where(bot, turn, line, catching);
      turns.set(turn, views);
      if (views.length) await cardsOf(bot, turn);
    }
    if (line.type === "user_message" && line.id) {
      // A message from a chat app that joined this turn: the turn shows there from here. The words after it, anywhere,
      // start a new message.
      const origin = await originOf(line.id);
      if (origin && running().has(origin.gateway) && !views.some((v) => v.gateway === origin.gateway && v.place === origin.place)) {
        views.push(await view(origin.gateway, origin.place, bot, turn, origin.at.getTime()));
        await cardsOf(bot, turn);
      }
      for (const v of views) v.after ||= Boolean(v.open);
    } else if (line.type === "text_delta" && line.delta) {
      for (const v of views) write(v, line.delta);
    } else if (line.type === "tool_start") {
      for (const v of views) called(v, line);
    } else if (line.type === "tool_end") {
      for (const v of views) {
        const call = v.calls.find((c) => c.id === line.id);
        if (call) (call.state = line.isError ? "err" : "ok"), show(v, true);
      }
    } else if (line.type === "turn_end") {
      turns.delete(turn);
      // Someone other than the owner who pressed Stop in the last minute is named.
      const by = session ? stoppers.get(session) : undefined;
      if (session) stoppers.delete(session);
      const stopped = by && Date.now() - by.at < minute ? `Stopped by ${by.name}.` : "Stopped.";
      // A provider's HTTP error ends a turn as refused, with the error as its words.
      const note = line.error ? `⚠️ ${line.error.message}` : line.stopReason === "refused" ? "⚠️ The model's provider refused this." : line.stopReason === "cancelled" ? stopped : line.stopReason && line.stopReason !== "end_turn" ? `Stopped: ${line.stopReason}.` : "";
      for (const v of views) finish(v, note);
      if (views.length && session) await files(views, session).catch((error) => fx.log(`Couldn't send a turn's files: ${error.message}`));
    }
  }
  // Where a turn shows: where its message came from, such as a room's place, or, with `own` on, a turn no person started,
  // in its bot's place in each paired app. Not a turn the owner started in the app, which they're looking at.
  async function where(bot: string, turn: string, line: Line, catching: boolean): Promise<View[]> {
    const origin = await originOf(turn);
    if (origin) return running().has(origin.gateway) ? [await view(origin.gateway, origin.place, bot, turn, origin.at.getTime())] : [];
    if (catching || line.type !== "turn_start" || !line.from || !own()) return [];
    const rows = await fx.sql<Place[]>`select * from places where bot = ${bot}`;
    const live = running();
    return Promise.all(rows.filter((row) => owners.has(row.gateway) && live.has(row.gateway) && reaches(live.get(row.gateway)!, bot)).map((row) => view(row.gateway, row.place, bot, turn)));
  }
  // `since` is when the turn began, for its files: when its message was recorded, or else now.
  async function view(gateway: string, place: string, bot: string, turn: string, since = Date.now()): Promise<View> {
    const [[row], [room], profile] = await Promise.all([
      fx.sql<Place[]>`select * from places where gateway = ${gateway} and bot = ${bot}`,
      fx.sql<Room[]>`select * from rooms where gateway = ${gateway} and place = ${place} and bot = ${bot}`,
      fx.bots.get(bot),
    ]);
    // In a room the app's own account writes, so the bot's name heads its messages only when the account isn't the bot
    // the main chat answers as, and the app doesn't write each bot as itself (`voices`).
    const g = running().get(gateway);
    const bots = await fx.bots.list();
    const named = room ? !g || (!g.voices && wallOf(`${gateway}:${place}`, bots)?.id !== bot && mainOf(g, bots)?.id !== bot) : place === "" || place !== row?.place;
    const v = { gateway, place, bot: profile, named, room: room?.id, turn, n: 0, words: "", calls: [], after: false, since } as View;
    typing(v, 0);
    return v;
  }
  // The bot types in the view's place the whole turn, while it thinks, runs tools, and writes, but while a card of the
  // turn waits for the owner: now, and every 4 seconds. A new message from the bot takes the app's typing down, so a
  // second after each it types again, and every 4 seconds from then. Now is at once, before the turn's first words.
  function typing(v: View, wait = 4000) {
    clearTimeout(v.typing);
    if (v.over) return;
    const type = () => {
      if (![...asking.values()].includes(v.turn)) safe(() => running().get(v.gateway)?.typing(v.place), undefined);
      typing(v);
    };
    if (wait) v.typing = setTimeout(type, wait);
    else type();
  }
  function write(v: View, delta: string) {
    if (v.after && v.open) finish(v, "", false);
    v.after = false;
    v.words += delta;
    const g = running().get(v.gateway);
    if (!g) return;
    // Past what the app takes, the words go on in a new message: at a blank line, or else a line, outside code.
    const room = Math.max(500, g.textMax - (v.named ? v.bot.name.length + 8 : 0) - 40);
    while (v.words.length > room) {
      const [head, rest] = split(v.words, room);
      v.words = head;
      finish(v, "", false);
      v.words = rest;
    }
    show(v, true);
  }
  // A tool call, shown in the view's message, which is made if it isn't yet. A message near what the app takes ends
  // first, and the calls go in a new one.
  function called(v: View, line: Line) {
    const g = running().get(v.gateway);
    if (v.open && g && v.words.length > g.textMax - Math.min(1000, g.textMax / 2)) finish(v, "", false);
    v.calls.push({ id: line.id ?? "", name: line.name ?? "tool", hint: hintOf(line.name ?? "", line.input), state: "run" });
    v.after = true;
    show(v, true);
  }
  // The view's message, made if it isn't yet: its words, and while the turn runs a Stop button, and its tool calls, each
  // as it goes, and once it's done, one line of the tools it used.
  function show(v: View, live: boolean, note = "") {
    v.open ??= { key: `${v.turn}:${v.place}:${++v.n}`, gateway: v.gateway, place: v.place, text: "", made: () => typing(v, 1000), ...(v.room ? { as: { id: v.bot.id, name: v.bot.name } } : {}) };
    const head = v.named ? `**${v.bot.name}:**${!v.words && v.calls.length ? "\n" : " "}` : "";
    const room = (running().get(v.gateway)?.textMax ?? 2000) - head.length - v.words.length - note.length - 4;
    const calls = v.calls.length ? `${v.words ? "\n\n" : ""}${callLines(v.calls, live, room)}` : "";
    v.open.text = `${head}${v.words}${calls}${(v.words || calls) && note ? "\n\n" : ""}${note}`;
    v.open.buttons = live ? [{ id: v.room ? `stop:${v.bot.id}:${v.room}` : `stop:${v.bot.id}`, label: "Stop", tone: "no" }] : undefined;
    put(v.open);
  }
  // The message is done: no Stop, and its calls as one line. At the turn's end, a note says how it ended.
  function finish(v: View, note: string, end = true) {
    if (v.open || note) show(v, false, note);
    if (end) (v.over = true), clearTimeout(v.typing);
    [v.open, v.words, v.calls] = [undefined, "", []];
  }
  function put(s: Shown) {
    if (s.busy) return void (s.again = true);
    s.busy = true;
    void (async () => {
      do {
        s.again = false;
        const g = running().get(s.gateway);
        if (!g) break;
        try {
          const made = !s.id;
          s.id = await g.put(s.key, { place: s.place, text: s.text, ...(s.buttons ? { buttons: s.buttons } : {}), ...(s.id ? { id: s.id } : {}), ...(s.as ? { as: s.as } : {}) });
          if (made) s.made?.();
        } catch (error) {
          if (!(error as { gone?: boolean }).gone || s.remade) fx.log(`${g.label} couldn't show a message: ${(error as Error).message}`);
          else [s.remade, s.again, s.id, s.place] = [true, true, undefined, await remake(s.gateway, s.place)];
        }
      } while (s.again);
      s.busy = false;
    })();
  }
  // At `max` or before: after a blank line, or else a line. A code block open there is closed, and opened again after.
  function split(text: string, max: number): [string, string] {
    const cut = text.lastIndexOf("\n\n", max) > max / 2 ? text.lastIndexOf("\n\n", max) + 2 : text.lastIndexOf("\n", max) > max / 2 ? text.lastIndexOf("\n", max) + 1 : max;
    const head = text.slice(0, cut).replace(/\s+$/, "");
    const fences = head.match(/^ {0,3}(`{3,}|~{3,}).*$/gm) ?? [];
    if (fences.length % 2 === 0) return [head, text.slice(cut)];
    const opener = fences.at(-1)!.trim();
    return [`${head}\n${/^[`~]+/.exec(opener)![0]}`, `${opener}\n${text.slice(cut)}`];
  }
  // The files a bot saved in the turn, in each place that showed it. A page goes as a file to open in a browser, as
  // pages makes it, so everyone there can read it, or else as a line, as does a file past the app's limit.
  async function files(views: View[], session: string) {
    const bot = views[0].bot;
    const since = Math.min(...views.map((v) => v.since));
    const saved = (await fx.library.list(bot.id, session)).filter((item) => item.origin !== "uploaded" && new Date(item.savedAt).getTime() >= since).reverse();
    for (const item of saved) {
      const page =
        item.type === "text/html"
          ? await Promise.resolve()
              .then(() => fx.need<Pages>("pages")?.file?.(bot.id, item.id) ?? null)
              .catch((error) => (fx.log(`Pages couldn't make ${item.name} a file: ${error.message}`), null))
          : null;
      for (const v of views) {
        const g = running().get(v.gateway);
        if (!g) continue;
        const as = v.room ? { id: bot.id, name: bot.name } : undefined;
        const title = item.name.replace(/\.html$/, "");
        if (page && page.bytes.length <= g.fileMax)
          await g.file(v.place, page, `${v.named ? `${bot.name} made a page` : "A page"}, “${title}”. Open the file in a browser to read it.`, as).catch((error) => say(g, v.place, `Couldn't send ${item.name}: ${error.message}`));
        else if (item.type === "text/html") await say(g, v.place, `${bot.name} made a page, “${title}”. Open it in fxbot.`);
        else if (item.size > g.fileMax) await say(g, v.place, `${item.name} is too big for ${g.label}. It's in ${bot.name}'s library.`);
        else await g.file(v.place, await fx.library.read(bot.id, item.id), v.named ? bot.name : undefined, as).catch((error) => say(g, v.place, `Couldn't send ${item.name}: ${error.message}`));
      }
    }
  }

  // Cards. With permissions added, each card of a turn shown in an app goes there with its buttons, and when it ends
  // anywhere, its message loses them and says how. Its message is kept, so a restart can still close it.
  let perms: Permissions | null = null;
  let unlisten: (() => void) | null = null;
  function listen() {
    const offered = fx.need<Permissions>("permissions");
    const now = typeof offered?.on === "function" ? offered : null;
    if (now === perms) return;
    unlisten?.();
    [perms, unlisten] = [now, now?.on((ask) => void carded(ask).catch((error) => fx.log(`Couldn't show a card: ${error.message}`))) ?? null];
    if (now) void resync().catch((error) => fx.log(`Couldn't check the cards: ${error.message}`));
  }
  async function resync() {
    const open = new Set((await perms!.asks()).map((ask) => ask.id));
    for (const row of await fx.sql<{ ask: number }[]>`select distinct ask from cards`) if (!open.has(row.ask)) await ended(row.ask, "Closed");
  }
  // A turn that starts showing somewhere may have a card open already.
  const cardsOf = async (bot: string, turn: string) => {
    for (const ask of perms ? await perms.asks(bot) : []) if (ask.turn === turn) await carded(ask);
  };
  // A card that ends while its message is on its way is closed once it's there.
  const carding = new Set<string>();
  const over = new Map<number, string>();
  // A result's card, which another plugin, such as Guard, holds until the owner lets the bot read it: since
  // Permissions 0.2.2.
  const results = new Set<number>();
  async function carded(ask: Ask) {
    if (ask.kind === "result") results.add(ask.id);
    const how = results.has(ask.id) ? { allowed: "Read", denied: "Withheld", expired: "Expired: withheld" } : { allowed: always.has(ask.id) ? "Always allowed" : "Allowed", denied: "Denied", expired: "Expired: not done" };
    if (ask.state !== "open") over.set(ask.id, how[ask.state as keyof typeof how] ?? "Closed");
    if (ask.state !== "open") return ended(ask.id, over.get(ask.id)!);
    asking.set(ask.id, ask.turn);
    const name = (await fx.bots.get(ask.bot).catch(() => null))?.name ?? "A bot";
    for (const v of turns.get(ask.turn) ?? []) {
      const g = running().get(v.gateway);
      const key = `${ask.id}:${v.gateway}`;
      if (!g || carding.has(key) || (await fx.sql`select 1 from cards where ask = ${ask.id} and gateway = ${v.gateway}`).length) continue;
      carding.add(key);
      const action = ask.action.length > g.textMax - 600 ? `${ask.action.slice(0, g.textMax - 600)}…` : ask.action;
      const fence = "`".repeat(Math.max(3, ...[...action.matchAll(/`+/g)].map((run) => run[0].length + 1)));
      const quote = ask.quote ? `${fence}\n${ask.quote}\n${fence}` : "";
      const text =
        ask.kind === "result"
          ? `**${name} ${ask.quote ? "found instructions in" : "couldn't check"} what ${ask.tool} brought back**${quote ? `\n${quote}` : ""}${ask.reason ? `\n${ask.reason}` : ""}`
          : `**${name} wants to use ${ask.tool}**\n${fence}\n${action}\n${fence}${ask.reason ? `\n${ask.reason}` : ""}`;
      const buttons: Button[] =
        ask.kind === "result"
          ? [
              { id: `card:${ask.id}:once`, label: "Let it read", tone: "yes" },
              { id: `card:${ask.id}:deny`, label: "Withhold", tone: "no" },
            ]
          : [
              { id: `card:${ask.id}:once`, label: "Allow once", tone: "yes" },
              { id: `card:${ask.id}:always`, label: ask.always },
              { id: `card:${ask.id}:deny`, label: "Deny", tone: "no" },
            ];
      const id = await g.put(`card:${ask.id}`, { place: v.place, text, buttons, ...(v.room ? { as: { id: v.bot.id, name: v.bot.name } } : {}) }).catch((error) => void fx.log(`${g.label} couldn't show a card: ${error.message}`));
      if (id) await fx.sql`insert into cards (ask, gateway, place, shown, text) values (${ask.id}, ${v.gateway}, ${v.place}, ${id}, ${text}) on conflict do nothing`;
      carding.delete(key);
      if (over.has(ask.id)) await ended(ask.id, over.get(ask.id)!);
    }
  }
  async function ended(ask: number, how: string) {
    const turn = asking.get(ask);
    asking.delete(ask);
    for (const v of turn ? (turns.get(turn) ?? []) : []) typing(v, 0);
    setTimeout(() => over.delete(ask), 10 * minute).unref();
    for (const row of await fx.sql<{ gateway: string; place: string; shown: string; text: string }[]>`delete from cards where ask = ${ask} returning *`) {
      const g = running().get(row.gateway);
      await g?.put(`card:${ask}`, { place: row.place, id: row.shown, text: `${row.text}\n\n${how}` }).catch((error) => fx.log(`${g.label} couldn't close a card: ${error.message}`));
    }
  }

  // For other plugins, such as subagents: the room a session is, if it's one, and a plugin's message into it, such as a
  // subagent's report, which the bot answers in the room's place. It waits for a turn that's running there.
  async function roomOf(session: string) {
    const [room] = await fx.sql<Room[]>`select * from rooms where session = ${session}`;
    return room ? { gateway: room.gateway, place: room.place, bot: room.bot, where: room.where } : null;
  }
  async function wake(session: string, message: { text: string; label?: string; messageId?: string }) {
    const [room] = await fx.sql<Room[]>`select * from rooms where session = ${session}`;
    if (!room) throw new Error("That session isn't a room's.");
    if (typeof message?.text !== "string" || !message.text.trim()) throw new Error("text is required");
    const messageId = message.messageId ?? `gateways-${randomUUID()}`;
    await fx.sql`insert into origins (message_id, gateway, place) values (${messageId}, ${room.gateway}, ${room.place}) on conflict (message_id) do nothing`;
    await compactions.get(`${room.gateway}:${room.place}:${room.bot}`)?.catch(() => {});
    const [now] = await fx.sql<Room[]>`select * from rooms where id = ${room.id}`;
    const g = running().get(room.gateway);
    const lead = now?.handoff && g ? `${await introFor(room.gateway, g, room.where)}${now.handoff}\n\n` : "";
    const f = followRoom(now ?? room);
    await f.ready;
    await sendSoon(room.bot, { session: now?.session ?? session, text: `${lead}${message.text}`, label: message.label?.slice(0, 80), messageId });
    await fx.sql`update rooms set at = now(), handoff = case when ${Boolean(lead)} and session = ${now?.session ?? session} then null else handoff end where id = ${room.id}`;
    f.nudge();
  }

  fx.provide({ heard, pressed, roomOf, wake });
  fx.on("dependents", () => (tell(), void sync()));
  // Each second, permissions and the apps as they are now, since core tells gateways of an app added, updated, or
  // removed, but not of one starting. Each minute, the places.
  let ticks = 0;
  const timer = setInterval(() => {
    listen();
    tell();
    idle();
    if (ticks % 60 === 30) void idleSweep().catch((error) => fx.log(`Idle compaction: ${(error as Error).message}`));
    if (ticks++ % 60 === 0) void sync();
  }, 1000);
  listen();
  tell();
  void sync();

  // The page: each app, its owner, and its code; the setting; the faces it has; and pairing.
  fx.route("GET", "/state", async () => {
    const bots = await fx.bots.list();
    const paired = await fx.sql<{ gateway: string; name: string; ignored: number; at: Date }[]>`select gateway, name, ignored, at from owners`;
    const places = await fx.sql<Place[]>`select * from places order by name`;
    const rooms = await fx.sql<Room[]>`select * from rooms order by at desc limit 200`;
    const live = running();
    const list = apps().map((d) => {
      const g = live.get(d.name);
      const owner = paired.find((row) => row.gateway === d.name);
      const code = codes.get(d.name);
      const shown = g && code && code.until > Date.now() ? { code: dashed(code.code), until: code.until, ...safe(() => g.pairing(dashed(code.code)), { steps: "" }) } : null;
      return {
        name: d.name,
        label: g?.label ?? d.name,
        update: d.needs.gateway === 1 ? null : `${d.name} needs an update: it's for another version of gateways.`,
        running: Boolean(g),
        missing: g ? safe(() => g.missing(), []) : [],
        status: g ? safe(() => g.status(), { connected: false, problem: "It couldn't say how it is." }) : { connected: false },
        owner: owner ? { name: owner.name, at: owner.at, ignored: owner.ignored } : null,
        code: shown,
        places: places.filter((p) => p.gateway === d.name && (!g || reaches(g, p.bot))).map((p) => ({ bot: p.bot, name: p.name, main: p.place === "" })),
        // Where the app has other people, if it does, whether its bots answer them, and the bots' conversations there.
        others: g ? (safe(() => g.others, undefined) ?? null) : null,
        othersOn: others.has(d.name),
        rooms: rooms.filter((r) => r.gateway === d.name).map((r) => ({ id: r.id, bot: r.bot, where: r.where, listening: g ? listenerOf(g, `${r.gateway}:${r.place}`, bots)?.id === r.bot : false })),
        // The places a bot answers every message in that it has no conversation in yet.
        listening: g ? listened(d.name, g, bots, rooms).filter((p) => p.bot && !rooms.some((r) => r.gateway === d.name && r.place === p.place && r.bot === p.bot)) : [],
      };
    });
    return json({ own: own(), permissions: Boolean(perms), faces: Object.fromEntries([...faces].map(([bot, face]) => [bot, face.look])), apps: list });
  });
  fx.route("POST", "/resume/:gateway", async (_request, { gateway }) => {
    const g = running().get(gateway);
    if (!g?.resume) return json({ error: "That chat app isn't running." }, 404);
    await g.resume();
    return json({ ok: true });
  });
  fx.route("POST", "/pair/:gateway", async (_request, { gateway }) => {
    const g = running().get(gateway);
    if (!g) return json({ error: "That chat app isn't running." }, 404);
    if (owners.has(gateway)) return json({ error: `${g.label} is paired already. Unpair it first.` }, 409);
    const recent = (made.get(gateway) ?? []).filter((at) => at > Date.now() - 15 * minute);
    if (recent.length >= 5) return json({ error: "That's 5 codes in 15 minutes. Try again in a few minutes." }, 429);
    made.set(gateway, [...recent, Date.now()]);
    codes.set(gateway, { code: Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join(""), until: Date.now() + 10 * minute });
    return json({ ok: true });
  });
  // Others: whether the app's bots answer people other than the owner in its shared places.
  fx.route("POST", "/others/:gateway", async (request, { gateway }) => {
    const { on } = (await request.json().catch(() => ({}))) as { on?: unknown };
    if (typeof on !== "boolean") return json({ error: "on must be true or false." }, 400);
    if (!owners.has(gateway)) return json({ error: "Pair your own account first." }, 409);
    await fx.sql`update owners set others = ${on} where gateway = ${gateway}`;
    if (on) others.add(gateway);
    else others.delete(gateway);
    return json({ ok: true });
  });
  // The places a bot answers every message in, in an app, with their names: the app's, or else the bot's conversation
  // there, as the place may be gone.
  function listened(gateway: string, g: Gateway, bots: Profile[], rooms: Room[]) {
    const names = new Map(safe(() => g.sharedPlaces?.() ?? [], []).map((p) => [p.place, p.where]));
    return [...listening.keys()]
      .filter((key) => key.startsWith(`${gateway}:`))
      .map((key) => {
        const place = key.slice(gateway.length + 1);
        const where = names.get(place) ?? rooms.find((r) => r.gateway === gateway && r.place === place)?.where ?? "a channel";
        return { place, where, bot: listenerOf(g, key, bots)?.id ?? wallOf(key, bots)?.id ?? null, every: !callsOnly.has(key) };
      });
  }
  // For a bot's settings: each paired app with places others are in, the bots it's on for, and its places, with the bot
  // that answers every message in each, or null.
  fx.route("GET", "/listening", async () => {
    const bots = await fx.bots.list();
    const rooms = await fx.sql<Room[]>`select * from rooms order by at desc limit 200`;
    const list = [...running()]
      .filter(([name, g]) => owners.has(name) && typeof g.sharedPlaces === "function")
      .map(([name, g]) => {
        const every = listened(name, g, bots, rooms);
        const places = safe(() => g.sharedPlaces!(), []);
        return {
          name,
          label: g.label,
          othersOn: others.has(name),
          bots: bots.filter((b) => reaches(g, b.id)).map((b) => b.id),
          places: [
            ...places.map((p) => {
              const picked = every.find((e) => e.place === p.place);
              return { ...p, bot: picked?.bot ?? null, every: picked?.every ?? true };
            }),
            ...every.filter((e) => !places.some((p) => p.place === e.place)),
          ],
        };
      });
    return json({ apps: list });
  });
  // A bot to answer every message in a place, or null for none: it says so there. A private bot's place is its alone, and
  // with `every` false, it answers only the messages there that call on it.
  fx.route("POST", "/listening/:gateway", async (request, { gateway }) => {
    const { place, bot, every = true } = (await request.json().catch(() => ({}))) as { place?: unknown; bot?: unknown; every?: unknown };
    if (typeof place !== "string" || !place || (bot !== null && typeof bot !== "string")) return json({ error: "place, and bot or null, are required." }, 400);
    if (typeof every !== "boolean") return json({ error: "every must be true or false." }, 400);
    const g = running().get(gateway);
    if (!g) return json({ error: "That chat app isn't running." }, 404);
    if (!owners.has(gateway)) return json({ error: "Pair your own account first." }, 409);
    if (bot === null) {
      if (listening.has(`${gateway}:${place}`)) await setListener(g, gateway, place, null);
      return json({ ok: true });
    }
    const bots = await fx.bots.list();
    const found = bots.find((b) => b.id === bot);
    if (!found) return json({ error: "There's no such bot." }, 404);
    if (!reaches(g, found.id)) return json({ error: `${g.label} is off for ${found.name}.` }, 409);
    if (!safe(() => g.sharedPlaces?.() ?? [], []).some((p) => p.place === place)) return json({ error: `That isn't one of ${g.label}'s channels now.` }, 404);
    const key = `${gateway}:${place}`;
    const taken = takenBy(key, found, bots);
    if (taken) return json({ error: taken }, 409);
    if (!every && !found.private) return json({ error: "Only a private bot's channel answers only calls. For another bot, remove the channel." }, 400);
    if (listening.get(key) !== found.id || callsOnly.has(key) === every) await setListener(g, gateway, place, found, every);
    return json({ ok: true });
  });
  fx.route("POST", "/unpair/:gateway", async (_request, { gateway }) => {
    await fx.sql`delete from owners where gateway = ${gateway}`;
    owners.delete(gateway);
    others.delete(gateway);
    codes.delete(gateway);
    tell();
    void sync();
    return json({ ok: true });
  });
  // A bot's face, drawn by the page for one look, as a PNG and as a JPG on white.
  fx.route("POST", "/avatars", async (request) => {
    const { bot, look, png, jpg } = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    if (typeof bot !== "string" || typeof look !== "string" || typeof png !== "string" || typeof jpg !== "string") return json({ error: "bot, look, png, and jpg are required." }, 400);
    const face = { look, png: Buffer.from(png, "base64"), jpg: Buffer.from(jpg, "base64") };
    if (face.png.length < 8 || face.png.readUInt32BE(0) !== 0x89504e47 || face.jpg.length < 4 || face.jpg.readUInt16BE(0) !== 0xffd8) return json({ error: "png must be a PNG, and jpg a JPEG." }, 400);
    faces.set(bot, face);
    void sync();
    return json({ ok: true });
  });


  // A bot moving to another fxbot takes its places in the chat apps and where it got to in each, its conversations in
  // places others are in, and the places it answers every message in. The owner's pairing with an app comes too, for an
  // app that fxbot isn't paired with (fxbot 0.15.0). Rows go as JSON, and rooms come back under that fxbot's ids.
  type Moved = Record<string, unknown>;
  const asRows = async (query: PromiseLike<readonly object[]>) => ((await query) as { row: Moved }[]).map((r) => r.row);
  const putRows = async (sql: Pick<typeof fx.sql, "unsafe">, table: string, rows: Moved[], tail = "") => {
    if (!rows.length) return [];
    const cols = Object.keys(rows[0]).map((c) => `"${c}"`).join(", ");
    return sql.unsafe(`insert into ${table} (${cols}) select ${cols} from jsonb_populate_recordset(null::${table}, $1::text::jsonb) ${tail}`, [JSON.stringify(rows)]);
  };
  fx.on("bot.export", async ({ bot, parts }) => {
    const part = {
      places: await asRows(fx.sql`select to_jsonb(p) as row from places p where bot = ${bot}`),
      follows: await asRows(fx.sql`select to_jsonb(f) as row from follows f where bot = ${bot}`),
      rooms: await asRows(fx.sql`select to_jsonb(r) - 'id' as row from rooms r where bot = ${bot}`),
      listening: await asRows(fx.sql`select to_jsonb(l) as row from listening l where bot = ${bot}`),
      owners: await asRows(fx.sql`select to_jsonb(o) as row from owners o where gateway in (select gateway from places where bot = ${bot})`),
    };
    if (part.places.length || part.follows.length || part.rooms.length || part.listening.length) parts.gateways = part;
  });
  fx.on("bot.import", async ({ bot, parts, preview }) => {
    const part = (await parts.gateways?.()) as Record<"places" | "follows" | "rooms" | "listening" | "owners", Moved[]> | undefined;
    if (preview || !part) return;
    let heardIn: { gateway: string; place: string; every: boolean }[] = [];
    let pairings: { gateway: string; account: string; others: boolean }[] = [];
    await fx.sql.begin(async (sql) => {
      for (const table of ["places", "follows", "rooms", "listening"]) await sql.unsafe(`delete from ${table} where bot = $1`, [bot]);
      await putRows(sql, "places", part.places);
      await putRows(sql, "follows", part.follows);
      await putRows(sql, "rooms", part.rooms);
      // A place another bot here answers every message in keeps that bot.
      heardIn = (await putRows(sql, "listening", part.listening, "on conflict do nothing returning gateway, place, every")) as unknown as typeof heardIn;
      pairings = (await putRows(sql, "owners", part.owners, "on conflict do nothing returning gateway, account, others")) as unknown as typeof pairings;
    });
    for (const [key, to] of listening) if (to === bot) (listening.delete(key), callsOnly.delete(key));
    for (const row of heardIn) {
      listening.set(`${row.gateway}:${row.place}`, bot);
      if (row.every === false) callsOnly.add(`${row.gateway}:${row.place}`);
    }
    for (const row of pairings) {
      owners.set(row.gateway, row.account);
      if (row.others) others.add(row.gateway);
    }
    tell();
    void sync();
  });
  // Stopping, for a switch or an update, ends what runs in the rooms, the conversations other people are in, where no
  // one would see it now: a turn, and a message waiting for one.
  return async () => {
    clearInterval(timer);
    unlisten?.();
    for (const f of [...followers.values(), ...roomFollowers.values()]) f.stop.abort();
    for (const views of turns.values()) for (const v of views) (v.over = true), clearTimeout(v.typing);
    for (const room of await fx.sql<Room[]>`select * from rooms where at > now() - interval '1 hour'`) await fx.chats.cancel(room.bot, room.session).catch(() => {});
  };
}

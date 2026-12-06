import { randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import type { PluginApi, Profile, Upload } from "@fxbot/sdk";
import type { Button, Gateway, Got } from "./gateway.ts";

// Gateways: the owner's bots in chat apps, such as Telegram and Discord. Each chat app's plugin gives only the app: its
// connection, how a message looks there, its buttons, and its files (gateway.ts). This does the rest, once for every
// app: pairing, which bot a message is for, following replies, cards, Stop, and files
// (docs/_completed/phases/gateways.md).

type Line = { type: string; messageId?: string; id?: string; from?: string; via?: string; delta?: string; stopReason?: string; error?: { message: string }; cursor?: number; epoch?: number; sessionId?: string };
type Ask = { id: number; bot: string; turn: string; tool: string; action: string; always: string; reason: string; state: string };
type Permissions = { asks(bot?: string): Promise<Ask[]>; answer(id: number, answer: string): Promise<string | null>; on(listener: (ask: Ask) => void): () => void };
type Place = { gateway: string; bot: string; place: string; name: string; look: string | null };
type Face = { look: string; png: Buffer; jpg: Buffer };
// A message shown in a place: what it says and its buttons now, and the app's id once it has one. One put at a time.
type Shown = { key: string; gateway: string; place: string; text: string; buttons?: Button[]; id?: string; busy?: boolean; again?: boolean; remade?: boolean };
// A turn shown in one place: the bot, whether its name heads each message, the message it's writing and that one's
// words, the tools run since them, and whether the next words start a new message.
type View = { gateway: string; place: string; bot: Profile; named: boolean; turn: string; n: number; open?: Shown; words: string; tools: number; after: boolean; since: number; typing: NodeJS.Timeout };

const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const minute = 60_000;
const MiB = 2 ** 20;
const images = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const texty = /\.(txt|md|markdown|csv|tsv|json|jsonl|ya?ml|toml|ini|log|xml|html?|css|[cm]?[jt]sx?|py|rb|go|rs|java|c|h|cpp|sh|sql)$/i;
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

  // Each app's owner, once paired. An app hears its owner when it starts, and on each change.
  const owners = new Map((await fx.sql<{ gateway: string; account: string }[]>`select gateway, account from owners`).map((row) => [row.gateway, row.account]));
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
  async function heard(gateway: string, m: { from: string; name: string; place: string; id: string; text: string; files: Got[]; at: number }) {
    const g = running().get(gateway);
    if (!g) return;
    const account = owners.get(gateway);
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

    // Files fxbot takes go along, each checked before it's fetched. Anything else is a line, so the bot sees it too.
    const files: Upload[] = [];
    const notes: string[] = [];
    let pictures = 0;
    for (const got of m.files ?? []) {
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
      if (kind === "image") pictures += got.size;
      files.push({ name: got.name, type: kind === "text" && !got.type.startsWith("text/") ? "text/plain" : got.type, data: bytes.toString("base64") });
    }
    // A message the app kept while fxbot was off says when it was sent. A command stays at the start.
    const late = Date.now() - m.at > 5 * minute && !text.trimStart().startsWith("/") ? `(Sent at ${sentAt(m.at)}.)\n` : "";
    const words = [late + text, ...notes].filter((part) => part.trim()).join("\n");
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

  // A button: Stop, or a card's answer, from the owner only.
  const always = new Set<number>();
  async function pressed(gateway: string, { from, button }: { from: string; button: string }) {
    const account = owners.get(gateway);
    if (account !== from) {
      if (account) await fx.sql`update owners set ignored = ignored + 1 where gateway = ${gateway}`;
      return "";
    }
    const [what, id, answer] = button.split(":");
    if (what === "stop") return fx.chats.stop(id).then(() => "Stopping.", (error) => error.message as string);
    if (what !== "card") return "";
    const perms = fx.need<Permissions>("permissions");
    const said = perms ? await perms.answer(Number(id), answer) : "Permissions isn't running.";
    if (said) return said;
    if (answer === "always") always.add(Number(id));
    return { once: "Allowed", always: "Always allowed", deny: "Denied" }[answer] ?? "";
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
        // A bot in the main chat is asked again, since the app may have a place for it now, such as a Discord server.
        if (row?.place && row.name === bot.name && (!face || row.look === face.look)) continue;
        await make(name, g, bot, face).catch((error) => fx.log(`${g.label} couldn't make ${bot.name}'s place: ${error.message}`));
      }
      const main = mainOf(g, bots);
      const worn = main && faces.get(main.id)?.look === lookOf(main) ? faces.get(main.id) : undefined;
      safe(() => g.main?.(main ? { id: main.id, name: main.name, ...(worn ? { look: worn.look, avatar: { png: worn.png, jpg: worn.jpg } } : {}) } : null), undefined);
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
  type Follower = { stop: AbortController; ready: Promise<void>; nudge: () => void; nap?: AbortController; poked?: boolean };
  const followers = new Map<string, Follower>();
  function followAll(bots: Profile[]) {
    const wanted = new Set(owners.size ? bots.filter((b) => fx.bots.on(b.id)).map((b) => b.id) : []);
    for (const [bot, f] of followers) if (!wanted.has(bot)) (f.stop.abort(), followers.delete(bot));
    for (const bot of wanted) {
      if (followers.has(bot)) continue;
      let begin = () => {};
      const f: Follower = { stop: new AbortController(), ready: new Promise((done) => (begin = done)), nudge: () => ((f.poked = true), f.nap?.abort()) };
      followers.set(bot, f);
      void follow(bot, f, begin);
    }
  }
  async function follow(bot: string, f: Follower, begin: () => void) {
    const stop = f.stop.signal;
    // Where the chat ends now, asked again each second until fxbot has started, since a plugin starts first.
    let end = -1;
    while (end < 0 && !stop.aborted) end = await fx.chats.end(bot).catch(async () => (await sleep(1000, stop), -1));
    if (stop.aborted) return begin();
    let session = (await fx.bots.get(bot).catch(() => null))?.sessionId ?? null;
    // From where it got to before, in the same chat, so a reply that ended while fxbot restarted still goes, and nothing
    // goes twice. Up to the end it found, it sends only replies to messages from a chat app.
    const [kept] = await fx.sql<{ session: string | null; cursor: number }[]>`select session, cursor from follows where bot = ${bot}`;
    let cursor = kept && kept.session === session && kept.cursor <= end ? kept.cursor : end;
    let caught = end;
    await keep(bot, session, cursor);
    begin();
    let [failing, epoch] = [false, 0];
    while (!stop.aborted && !fx.signal.aborted) {
      let [read, moved] = [0, false];
      try {
        const reader = (await fx.chats.stream(bot, undefined, cursor)).pipeThrough(new TextDecoderStream() as TransformStream<Uint8Array, string>).getReader();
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
              if (line.type === "turn_end") await keep(bot, session, cursor);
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
      const now = (await fx.bots.get(bot).catch(() => null))?.sessionId ?? null;
      if (now !== session) {
        [session, cursor, epoch, caught] = [now, 0, 0, -1];
        await keep(bot, session, 0);
      }
    }
  }
  async function keep(bot: string, session: string | null, cursor: number) {
    try {
      await fx.sql`insert into follows (bot, session, cursor) values (${bot}, ${session}, ${cursor}) on conflict (bot) do update set session = excluded.session, cursor = excluded.cursor`;
    } catch (error) {
      fx.log(`Couldn't keep how far a chat was followed: ${(error as Error).message}`);
    }
  }

  // The turns being shown, by messageId, each with its views. A turn shown nowhere has none.
  const turns = new Map<string, View[]>();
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
      for (const v of views) if (v.open) (v.tools++, (v.after = true), show(v, true));
    } else if (line.type === "turn_end") {
      turns.delete(turn);
      // A provider's HTTP error ends a turn as refused, with the error as its words.
      const note = line.error ? `⚠️ ${line.error.message}` : line.stopReason === "refused" ? "⚠️ The model's provider refused this." : line.stopReason === "cancelled" ? "Stopped." : line.stopReason && line.stopReason !== "end_turn" ? `Stopped: ${line.stopReason}.` : "";
      for (const v of views) finish(v, note);
      if (views.length && session) await files(views, session).catch((error) => fx.log(`Couldn't send a turn's files: ${error.message}`));
    }
  }
  // Where a turn shows: where its message came from, or, with `own` on, a turn no person started, in its bot's place in
  // each paired app. Not a turn the owner started in the app, which they're looking at.
  async function where(bot: string, turn: string, line: Line, catching: boolean): Promise<View[]> {
    const origin = line.via || line.type !== "turn_start" ? await originOf(turn) : undefined;
    if (origin) return running().has(origin.gateway) ? [await view(origin.gateway, origin.place, bot, turn, origin.at.getTime())] : [];
    if (catching || line.type !== "turn_start" || !line.from || !own()) return [];
    const rows = await fx.sql<Place[]>`select * from places where bot = ${bot}`;
    const live = running();
    return Promise.all(rows.filter((row) => owners.has(row.gateway) && live.has(row.gateway) && reaches(live.get(row.gateway)!, bot)).map((row) => view(row.gateway, row.place, bot, turn)));
  }
  // `since` is when the turn began, for its files: when its message was recorded, or else now.
  async function view(gateway: string, place: string, bot: string, turn: string, since = Date.now()): Promise<View> {
    const [row] = await fx.sql<Place[]>`select * from places where gateway = ${gateway} and bot = ${bot}`;
    const v = { gateway, place, bot: await fx.bots.get(bot), named: place === "" || place !== row?.place, turn, n: 0, words: "", tools: 0, after: false, since } as View;
    // Typing until the first words, and while tools run after them, refreshed every few seconds.
    const typing = () => void ((!v.open || v.after) && safe(() => running().get(gateway)?.typing(v.place), undefined));
    typing();
    v.typing = setInterval(typing, 4000);
    return v;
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
  // The view's message, made if it isn't yet: its words, and while the turn runs a Stop button, and after tools, the
  // working line.
  function show(v: View, live: boolean, note = "") {
    v.open ??= { key: `${v.turn}:${v.place}:${++v.n}`, gateway: v.gateway, place: v.place, text: "" };
    const working = live && v.after && v.tools ? `\n\nWorking… (${v.tools} ${v.tools === 1 ? "tool" : "tools"})` : "";
    v.open.text = `${v.named ? `**${v.bot.name}:** ` : ""}${v.words}${working}${v.words && note ? "\n\n" : ""}${note}`;
    v.open.buttons = live ? [{ id: `stop:${v.bot.id}`, label: "Stop", tone: "no" }] : undefined;
    put(v.open);
  }
  // The message is done: no Stop, no working line. At the turn's end, a note says how it ended.
  function finish(v: View, note: string, end = true) {
    if (v.open || note) show(v, false, note);
    if (end) clearInterval(v.typing);
    [v.open, v.words, v.tools] = [undefined, "", 0];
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
          s.id = await g.put(s.key, { place: s.place, text: s.text, ...(s.buttons ? { buttons: s.buttons } : {}), ...(s.id ? { id: s.id } : {}) });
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
  // The files a bot saved in the turn, in each place that showed it: a page as a line, since it shows only in fxbot,
  // and a file past the app's limit too.
  async function files(views: View[], session: string) {
    const bot = views[0].bot;
    const since = Math.min(...views.map((v) => v.since));
    const saved = (await fx.library.list(bot.id, session)).filter((item) => item.origin !== "uploaded" && new Date(item.savedAt).getTime() >= since).reverse();
    for (const item of saved)
      for (const v of views) {
        const g = running().get(v.gateway);
        if (!g) continue;
        if (item.type === "text/html") await say(g, v.place, `${bot.name} made a page, “${item.name.replace(/\.html$/, "")}”. Open it in fxbot.`);
        else if (item.size > g.fileMax) await say(g, v.place, `${item.name} is too big for ${g.label}. It's in ${bot.name}'s library.`);
        else await g.file(v.place, await fx.library.read(bot.id, item.id), v.named ? bot.name : undefined).catch((error) => say(g, v.place, `Couldn't send ${item.name}: ${error.message}`));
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
  async function carded(ask: Ask) {
    if (ask.state !== "open") over.set(ask.id, { allowed: always.has(ask.id) ? "Always allowed" : "Allowed", denied: "Denied", expired: "Expired: not done" }[ask.state] ?? "Closed");
    if (ask.state !== "open") return ended(ask.id, over.get(ask.id)!);
    const name = (await fx.bots.get(ask.bot).catch(() => null))?.name ?? "A bot";
    for (const v of turns.get(ask.turn) ?? []) {
      const g = running().get(v.gateway);
      const key = `${ask.id}:${v.gateway}`;
      if (!g || carding.has(key) || (await fx.sql`select 1 from cards where ask = ${ask.id} and gateway = ${v.gateway}`).length) continue;
      carding.add(key);
      const action = ask.action.length > g.textMax - 600 ? `${ask.action.slice(0, g.textMax - 600)}…` : ask.action;
      const fence = "`".repeat(Math.max(3, ...[...action.matchAll(/`+/g)].map((run) => run[0].length + 1)));
      const text = `**${name} wants to use ${ask.tool}**\n${fence}\n${action}\n${fence}${ask.reason ? `\n${ask.reason}` : ""}`;
      const buttons: Button[] = [
        { id: `card:${ask.id}:once`, label: "Allow once", tone: "yes" },
        { id: `card:${ask.id}:always`, label: ask.always },
        { id: `card:${ask.id}:deny`, label: "Deny", tone: "no" },
      ];
      const id = await g.put(`card:${ask.id}`, { place: v.place, text, buttons }).catch((error) => void fx.log(`${g.label} couldn't show a card: ${error.message}`));
      if (id) await fx.sql`insert into cards (ask, gateway, place, shown, text) values (${ask.id}, ${v.gateway}, ${v.place}, ${id}, ${text}) on conflict do nothing`;
      carding.delete(key);
      if (over.has(ask.id)) await ended(ask.id, over.get(ask.id)!);
    }
  }
  async function ended(ask: number, how: string) {
    setTimeout(() => over.delete(ask), 10 * minute).unref();
    for (const row of await fx.sql<{ gateway: string; place: string; shown: string; text: string }[]>`delete from cards where ask = ${ask} returning *`) {
      const g = running().get(row.gateway);
      await g?.put(`card:${ask}`, { place: row.place, id: row.shown, text: `${row.text}\n\n${how}` }).catch((error) => fx.log(`${g.label} couldn't close a card: ${error.message}`));
    }
  }

  fx.provide({ heard, pressed });
  fx.on("dependents", () => (tell(), void sync()));
  // Each second, permissions and the apps as they are now, since core tells gateways of an app added, updated, or
  // removed, but not of one starting. Each minute, the places.
  let ticks = 0;
  const timer = setInterval(() => {
    listen();
    tell();
    if (ticks++ % 60 === 0) void sync();
  }, 1000);
  listen();
  tell();
  void sync();

  // The page: each app, its owner, and its code; the setting; the faces it has; and pairing.
  fx.route("GET", "/state", async () => {
    const paired = await fx.sql<{ gateway: string; name: string; ignored: number; at: Date }[]>`select gateway, name, ignored, at from owners`;
    const places = await fx.sql<Place[]>`select * from places order by name`;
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
      };
    });
    return json({ own: own(), permissions: Boolean(perms), faces: Object.fromEntries([...faces].map(([bot, face]) => [bot, face.look])), apps: list });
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
  fx.route("POST", "/unpair/:gateway", async (_request, { gateway }) => {
    await fx.sql`delete from owners where gateway = ${gateway}`;
    owners.delete(gateway);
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

  return () => {
    clearInterval(timer);
    unlisten?.();
    for (const f of followers.values()) f.stop.abort();
    for (const views of turns.values()) for (const v of views) clearInterval(v.typing);
  };
}

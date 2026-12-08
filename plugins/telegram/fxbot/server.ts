import { randomUUID } from "node:crypto";
import type { PluginApi } from "@fxbot/sdk";
import type { Button, Gateway, Gateways, Got } from "../../gateways/fxbot/gateway.ts";

// telegram: Telegram for gateways (docs/_completed/phases/telegram-and-discord.md). It's only the app. The bot the owner
// made in @BotFather is the main chat, and each fxbot bot is a Telegram contact of its own, which that bot makes with
// Telegram's managed bots once the owner confirms it there. Pairing, which bot a message is for, replies, cards, and
// Stop are gateways'. Every connection goes out: a long poll for each Telegram bot, with plain fetch.

// Another address than Telegram's, read once at start, for checks only.
const api = (process.env.FXBOT_TELEGRAM_API || "https://api.telegram.org").replace(/\/+$/, "");
const second = 1000;
const minute = 60 * second;
const MB = 1024 * 1024;
const commands = [
  { command: "stop", description: "Stop what the bot is doing" },
  { command: "bots", description: "Your bots, and where each one is" },
  { command: "help", description: "What works here" },
  { command: "fresh", description: "Start the bot's chat over" },
  { command: "compact", description: "Sum up the chat and go on" },
];

type User = { id: number; is_bot?: boolean; first_name?: string; last_name?: string; username?: string; can_manage_bots?: boolean };
type File = { file_id: string; file_name?: string; mime_type?: string; file_size?: number };
type Message = {
  message_id: number;
  date: number;
  chat: { id: number; type: string };
  from?: User;
  text?: string;
  caption?: string;
  media_group_id?: string;
  photo?: File[];
  document?: File;
  voice?: File;
  audio?: File;
  video?: File;
  video_note?: File;
  animation?: File;
  reply_to_message?: Message;
  quote?: { text: string };
};
type Update = {
  update_id: number;
  message?: Message;
  callback_query?: { id: string; from: User; data?: string };
  my_chat_member?: { chat: { id: number; type: string }; new_chat_member: { status: string } };
  managed_bot?: { user: User; bot: User };
};
// Each fxbot bot's contact: asked for, made, or gone, with the newest JPG gateways gave as its face.
type Contact = { bot: string; name: string; photo: Buffer | null; telegram_id: string | null; username: string | null; asked_at: Date | null };
// One of the owner's Telegram bots, the main one or a contact, and its chat with the owner: a request a second, in order.
type Tg = { token: string; id: number; username: string; place: string; stop: AbortController; queue: Promise<unknown>; last: number; typed: number; trouble: string; blocked: boolean; reachable?: boolean };

class Refused extends Error {
  code: number;
  description: string;
  retry?: number;
  constructor(method: string, code: number, description: string, retry?: number) {
    super(`Telegram refused ${method}: ${description}`);
    [this.code, this.description, this.retry] = [code, description, retry];
  }
}
const refused = (error: unknown, code: number, words?: RegExp) => error instanceof Refused && error.code === code && (!words || words.test(error.description));
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((done) => {
    const timer = setTimeout(done, Math.max(0, ms));
    signal?.addEventListener("abort", () => (clearTimeout(timer), done()), { once: true });
  });

export default async function setup(fx: PluginApi) {
  const gateways = () => fx.need<Gateways>("gateways");
  const token = () => (fx.settings.token ?? "").trim();
  let main: Tg | null = null;
  const live = new Map<string, Tg>();
  const rows = new Map((await fx.sql<Contact[]>`select * from contacts`).map((row) => [row.bot, row]));
  let owner: string | null = null;
  let ownerAt = 0;
  let problem = "";
  let manager = false;
  let hooked = false;
  // The token is in every address, so it's taken out of anything that could reach a log.
  const scrub = (text: string) => [token(), main?.token, ...[...live.values()].map((tg) => tg.token)].reduce<string>((out, secret) => (secret ? out.split(secret).join("<token>") : out), text);
  const log = (what: string) => (error: Error) => fx.log(scrub(`${what}: ${error.message}`));

  // A method, as JSON, or as a form with a file. An error names the method and Telegram's words, never the address.
  type Upload = { field: string; name: string; type: string; bytes: Buffer };
  async function call<T>(tg: { token: string }, method: string, params: Record<string, unknown> = {}, opts: { file?: Upload; signal?: AbortSignal; wait?: number } = {}): Promise<T> {
    let body: string | FormData = JSON.stringify(params);
    if (opts.file) {
      body = new FormData();
      for (const [key, value] of Object.entries(params)) body.append(key, typeof value === "string" ? value : String(JSON.stringify(value)));
      body.append(opts.file.field, new Blob([new Uint8Array(opts.file.bytes)], { type: opts.file.type }), opts.file.name);
    }
    const signal = AbortSignal.any([fx.signal, AbortSignal.timeout(opts.wait ?? minute), ...(opts.signal ? [opts.signal] : [])]);
    let res: Response;
    try {
      res = await fetch(`${api}/bot${tg.token}/${method}`, { method: "POST", ...(opts.file ? {} : { headers: { "content-type": "application/json" } }), body, signal });
    } catch (error) {
      const why = (error as { cause?: { code?: string; message?: string } }).cause;
      throw new Error(`Couldn't reach Telegram for ${method}: ${scrub(why?.code ?? why?.message ?? (error as Error).message)}`);
    }
    const answer = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; error_code?: number; description?: string; parameters?: { retry_after?: number } } | null;
    if (answer?.ok) return answer.result as T;
    throw new Refused(method, answer?.error_code ?? res.status, scrub(answer?.description ?? `HTTP ${res.status}`), answer?.parameters?.retry_after);
  }
  // A request in a chat, a second after the one before, as Telegram asks. A 429 waits as long as Telegram says, and the
  // same request goes again, as it does twice when Telegram can't be reached, so the newest version of a message isn't
  // dropped.
  function paced<T>(tg: Tg, work: () => Promise<T>): Promise<T> {
    const run = tg.queue.then(async () => {
      for (let tries = 0; ; tries++) {
        await sleep(tg.last + second - Date.now(), fx.signal);
        tg.last = Date.now();
        try {
          return await work();
        } catch (error) {
          const lost = !(error instanceof Refused) && tries < 2;
          if ((!refused(error, 429) && !lost) || fx.signal.aborted) throw error;
          await sleep(lost ? 2 ** tries * 2 * second : ((error as Refused).retry ?? 5) * second, fx.signal);
        }
      }
    });
    tg.queue = run.catch(() => {});
    return run;
  }

  // Connecting: the main bot, its contacts, and a poll for each. Again when the token changes.
  let session = 0;
  async function connect() {
    const mine = ++session;
    for (const tg of [main, ...live.values()]) tg?.stop.abort();
    [main, problem, manager, hooked] = [null, "", false, false];
    live.clear();
    const tok = token();
    if (!tok) return void (problem = "Make a bot with /newbot in @BotFather, and paste its token in Settings › Plugins › telegram.");
    if (!/^\d+:[\w-]+$/.test(tok) || tok.length > 80) return void (problem = "That isn't a bot token. @BotFather's look like 123456789:AAH… Paste it again in Settings › Plugins › telegram.");
    for (let wait = second; mine === session && !fx.signal.aborted; wait = Math.min(wait * 2, 5 * minute)) {
      try {
        const me = await call<User>({ token: tok }, "getMe");
        const can = await manages({ token: tok }, me);
        const hook = await call<{ url?: string }>({ token: tok }, "getWebhookInfo");
        if (hook.url) await call({ token: tok }, "deleteWebhook", { drop_pending_updates: false }).then(() => (hooked = true));
        const kept = await Promise.all([...rows.values()].map(async (row) => [row, row.telegram_id && !(await away(row.bot)) ? await fx.secrets.get(`contact-${row.telegram_id}`) : null] as const));
        if (mine !== session) return;
        [main, manager, problem, checked] = [tgOf(tok, me, ""), can, "", Date.now()];
        poll(main);
        for (const [row, contact] of kept) if (contact) start(row, contact);
        return void settle();
      } catch (error) {
        if (refused(error, 401) || refused(error, 404)) return void (problem = "Telegram doesn't accept this token. Make a new one with /token in @BotFather, and paste it in Settings › Plugins › telegram.");
        problem = `Couldn't connect to Telegram: ${(error as Error).message}`;
        await sleep(wait, fx.signal);
      }
    }
  }
  // Whether the main bot can make contacts: turned on here, or by the owner in @BotFather's Mini App, which the main
  // poll checks again each minute until it can.
  const manages = async (tg: { token: string }, me: User) => me.can_manage_bots === true || (await call(tg, "setMySettings", { can_manage_bots: true }).then(() => true, () => false));
  let checked = Date.now();
  const tgOf = (tok: string, me: User, place: string): Tg => ({ token: tok, id: me.id, username: me.username ?? "", place, stop: new AbortController(), queue: Promise.resolve(), last: 0, typed: 0, trouble: "", blocked: false });
  function start(row: Contact, tok: string) {
    const tg = tgOf(tok, { id: Number(row.telegram_id), username: row.username ?? "" }, row.bot);
    live.set(row.bot, tg);
    poll(tg);
    return tg;
  }

  // One long poll for each bot, from what waited while fxbot was off. Each update is handled once, and confirmed by the
  // next poll.
  function poll(tg: Tg) {
    const wanted = ["message", "callback_query", "my_chat_member", ...(tg.place ? [] : ["managed_bot"])];
    void (async () => {
      const handled: number[] = [];
      let offset: number | undefined;
      for (let wait = second; !tg.stop.signal.aborted && !fx.signal.aborted; ) {
        try {
          const updates = await call<Update[]>(tg, "getUpdates", { timeout: 50, allowed_updates: wanted, ...(offset === undefined ? {} : { offset }) }, { signal: tg.stop.signal, wait: 70 * second });
          [wait, tg.trouble] = [second, ""];
          if (tg === main && !manager && Date.now() - checked > minute) {
            checked = Date.now();
            if ((manager = await manages(tg, await call<User>(tg, "getMe")))) settle();
          }
          if (tg === main && Date.now() - looked > minute) void contacts().catch(log("Couldn't check the contacts"));
          for (const u of updates) {
            offset = u.update_id + 1;
            if (handled.includes(u.update_id)) continue;
            handled.push(u.update_id);
            if (handled.length > 500) handled.shift();
            await update(tg, u).catch(log("Couldn't handle an update from Telegram"));
          }
        } catch (error) {
          if (tg.stop.signal.aborted || fx.signal.aborted) return;
          if (refused(error, 401)) {
            if (!tg.place) problem = "Telegram doesn't accept this token any more. Make a new one with /token in @BotFather, and paste it in Settings › Plugins › telegram.";
            else void forget(tg.place).catch(log("Couldn't forget a contact"));
            return;
          }
          if (refused(error, 409)) {
            tg.trouble = `Another program is using @${tg.username}'s token, such as another fxbot. Give each its own bot`;
            await sleep(minute, tg.stop.signal);
          } else if (refused(error, 429)) await sleep(((error as Refused).retry ?? 5) * second, tg.stop.signal);
          else {
            if (wait === second) log(`Couldn't get @${tg.username}'s messages`)(error as Error);
            await sleep(wait * (0.5 + Math.random()), tg.stop.signal);
            wait = Math.min(wait * 2, 5 * minute);
          }
        }
      }
    })();
  }
  async function update(tg: Tg, u: Update) {
    if (u.message) return message(tg, u.message);
    if (u.callback_query) return press(tg, u.callback_query);
    // Gateways names the owner a second or so after fxbot starts, and these are only the owner's.
    for (let i = 0; !owner && i < 50 && !fx.signal.aborted; i++) await sleep(100);
    const member = u.my_chat_member;
    if (member?.chat.type === "private" && String(member.chat.id) === owner) tg.blocked = member.new_chat_member.status === "kicked";
    if (u.managed_bot && !tg.place) return managed(u.managed_bot);
  }

  // The owner, from gateways: the main chat is theirs. Each bot's commands are set for their chat only.
  const set = new Set<string>();
  function settle() {
    if (!owner) return;
    for (const tg of [main, ...live.values()]) {
      if (!tg || set.has(`${tg.id}:${owner}`)) continue;
      set.add(`${tg.id}:${owner}`);
      void call(tg, "setMyCommands", { commands, scope: { type: "chat", chat_id: Number(owner) } }).catch(log(`Couldn't set @${tg.username}'s commands`));
    }
    void ask();
  }

  // Contacts. Each bot's is asked for in the main chat, one at a time, since Telegram doesn't say which link made a
  // bot: a link to Telegram's own window, with its name and a username filled in. The owner confirms it there, and the
  // main bot hears the new bot, which only the owner made counts.
  let asking = Promise.resolve();
  const ask = () => (asking = asking.then(askNow).catch(log("Couldn't ask for a contact")));
  async function askNow() {
    if (!main || !owner || !manager) return;
    // After gateways' own words on pairing.
    await sleep(ownerAt + 3 * second - Date.now(), fx.signal);
    for (const row of [...rows.values()].filter((r) => !r.telegram_id))
      if (!(await fx.bots.get(row.bot).catch(() => null))) {
        rows.delete(row.bot);
        await fx.sql`delete from contacts where bot = ${row.bot}`;
      }
    const waiting = [...rows.values()].filter((r) => !r.telegram_id).sort((a, b) => a.name.localeCompare(b.name));
    if (!waiting.length || waiting.some((r) => r.asked_at)) return;
    const next = waiting[0];
    next.asked_at = new Date();
    await fx.sql`update contacts set asked_at = now() where bot = ${next.bot}`;
    const link = `https://t.me/newbot/${main.username}/${username(next.name, main.username)}?name=${encodeURIComponent(next.name)}`;
    await say(`Make ${next.name}'s contact. The button opens Telegram's window with ${next.name}'s name and a username, which you can change. Confirm it there.`, `Make ${next.name}'s contact`, link);
  }
  // The bot's name joined to the main bot's, such as ada_my_fxbot, within Telegram's 32 characters, ending in "bot".
  function username(name: string, mainName: string) {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^[_0-9]+|_+$/g, "") || "fxbot";
    const tail = mainName.toLowerCase().endsWith("bot") && mainName.length <= 24 ? mainName.toLowerCase() : "bot";
    return `${slug.slice(0, 31 - tail.length)}_${tail}`.replace(/_+/g, "_");
  }
  async function managed({ user, bot }: { user: User; bot: User }) {
    if (!owner || String(user.id) !== owner) return fx.log(`Ignored a bot made with @${main?.username} as its manager by someone who isn't the owner.`);
    const known = [...rows.values()].find((r) => r.telegram_id === String(bot.id));
    const row = known ?? [...rows.values()].find((r) => !r.telegram_id && r.asked_at);
    if (!row || !main) return fx.log(`@${bot.username} was made with @${main?.username} as its manager, with no contact asked for. It's left alone.`);
    const tok = await call<string>(main, "getManagedBotToken", { user_id: bot.id });
    await fx.secrets.set(`contact-${bot.id}`, tok);
    if (known) {
      live.get(row.bot)?.stop.abort();
      return void start(row, tok);
    }
    [row.telegram_id, row.username, row.asked_at] = [String(bot.id), bot.username ?? "", null];
    await fx.sql`update contacts set telegram_id = ${row.telegram_id}, username = ${row.username}, asked_at = null where bot = ${row.bot}`;
    await call(main, "setManagedBotAccessSettings", { user_id: bot.id, is_access_restricted: true }).catch(log(`Couldn't lock @${row.username} to the owner`));
    const tg = start(row, tok);
    await call(tg, "setMyName", { name: row.name.slice(0, 64) }).catch(log(`Couldn't name @${row.username}`));
    if (row.photo) await photo(tg, row.photo);
    settle();
    await say(`${row.name}'s contact is ready. Open it and press Start, and ${row.name} answers there.`, `Open ${row.name}`, `https://t.me/${row.username}`);
    void ask();
  }
  const photo = (tg: Tg, jpg: Buffer) =>
    call(tg, "setMyProfilePhoto", { photo: { type: "static", photo: "attach://face" } }, { file: { field: "face", name: "face.jpg", type: "image/jpeg", bytes: jpg } }).catch(log(`Couldn't set @${tg.username}'s photo`));
  // A contact Telegram no longer takes the token of, such as one deleted in @BotFather: its messages go to the main
  // chat, which asks for a new one.
  async function forget(bot: string) {
    const tg = live.get(bot);
    const row = rows.get(bot);
    if (!tg || !row) return;
    tg.stop.abort();
    live.delete(bot);
    await fx.secrets.set(`contact-${tg.id}`, null);
    [row.telegram_id, row.username, row.asked_at] = [null, null, null];
    await fx.sql`update contacts set telegram_id = null, username = null, asked_at = null where bot = ${bot}`;
    fx.log(`${row.name}'s contact @${tg.username} is gone from Telegram. Its messages go to the main chat until a new one is made.`);
    void ask();
  }

  // A place is a bot's id, or "" for the main chat. A bot whose contact isn't made, or can't write to the owner yet,
  // shows in the main chat, under its name.
  function route(place: string): Tg {
    const tg = place ? live.get(place) : undefined;
    if (tg && tg.reachable !== false && !tg.blocked) return tg;
    if (!main || !owner) throw new Error(main ? "Telegram isn't paired." : "Telegram isn't connected.");
    return main;
  }
  const named = (tg: Tg, place: string) => (tg === main && place && rows.get(place) ? `**${rows.get(place)!.name}:** ` : "");
  const alive = (tg: Tg) => !tg.stop.signal.aborted;
  async function place(bot: { id: string; name: string; color: string; avatar?: { png: Buffer; jpg: Buffer } }) {
    const row = rows.get(bot.id);
    const jpg = bot.avatar?.jpg ?? row?.photo ?? null;
    const tg = live.get(bot.id);
    if (!row) await fx.sql`insert into contacts (bot, name, photo) values (${bot.id}, ${bot.name}, ${jpg})`;
    else if (row.name !== bot.name || (jpg && !row.photo?.equals(jpg))) await fx.sql`update contacts set name = ${bot.name}, photo = ${jpg} where bot = ${bot.id}`;
    if (tg && row && row.name !== bot.name) await call(tg, "setMyName", { name: bot.name.slice(0, 64) }).catch(log(`Couldn't rename @${tg.username}`));
    if (tg && bot.avatar && !row?.photo?.equals(bot.avatar.jpg)) await photo(tg, bot.avatar.jpg);
    rows.set(bot.id, { ...(row ?? { bot: bot.id, telegram_id: null, username: null, asked_at: null }), name: bot.name, photo: jpg });
    void ask();
    return bot.id;
  }

  // Messages in: only a private chat's, from the account it's with. An album comes as one message, a second after its
  // last photo.
  const albums = new Map<string, { messages: Message[]; timer?: ReturnType<typeof setTimeout> }>();
  async function message(tg: Tg, m: Message) {
    if (m.chat.type !== "private" || !m.from || m.from.is_bot || m.from.id !== m.chat.id) return;
    if (tg.place && String(m.from.id) === owner) tg.reachable = true;
    if (!m.media_group_id) return hand(tg, [m]);
    const key = `${tg.id}:${m.media_group_id}`;
    const album = albums.get(key) ?? { messages: [] };
    clearTimeout(album.timer);
    album.messages.push(m);
    album.timer = setTimeout(() => (albums.delete(key), void hand(tg, album.messages).catch(log("Couldn't hand an album to gateways"))), second);
    albums.set(key, album);
  }
  async function hand(tg: Tg, messages: Message[]) {
    const [first] = messages;
    const from = first.from!;
    await gateways()
      ?.heard("telegram", {
        from: String(from.id),
        name: [from.first_name, from.last_name].filter(Boolean).join(" ") || from.username || "",
        place: tg.place,
        // Every contact's chat with the owner has the owner's id, and numbers its own messages.
        id: `${tg.id}.${first.chat.id}.${first.message_id}`,
        text: (messages.map((m) => m.text ?? m.caption ?? "").find(Boolean) ?? "").replace(/^\/start\s+(\S+)$/, "$1"),
        files: messages.flatMap((m) => files(tg, m)),
        at: first.date * second,
        replyTo: replyOf(first),
      })
      .catch(log("Couldn't hand a message to gateways"));
  }
  // The message a reply is to, or the part of it the owner quoted.
  function replyOf(m: Message) {
    const to = m.reply_to_message;
    const name = to?.from ? [to.from.first_name, to.from.last_name].filter(Boolean).join(" ") || to.from.username || "" : "";
    return to ? { name, text: m.quote?.text ?? to.text ?? to.caption ?? "" } : undefined;
  }
  function files(tg: Tg, m: Message): Got[] {
    const one = (f: File | undefined, name: string, type: string): Got[] => (f ? [{ name: f.file_name ?? name, type: f.mime_type ?? type, size: f.file_size ?? 0, bytes: () => download(tg, f) }] : []);
    return [
      ...one(m.photo?.at(-1), `photo-${m.message_id}.jpg`, "image/jpeg"),
      ...one(m.document, "file", "application/octet-stream"),
      ...one(m.voice, "voice.ogg", "audio/ogg"),
      ...one(m.audio, "audio.mp3", "audio/mpeg"),
      ...one(m.video, "video.mp4", "video/mp4"),
      ...one(m.video_note, "video.mp4", "video/mp4"),
      ...one(m.animation, "animation.mp4", "video/mp4"),
    ];
  }
  async function download(tg: Tg, f: File) {
    if ((f.file_size ?? 0) > 20 * MB) throw new Error("Telegram doesn't give bots files over 20 MB.");
    const { file_path } = await call<{ file_path?: string }>(tg, "getFile", { file_id: f.file_id });
    const res = await fetch(`${api}/file/bot${tg.token}/${file_path}`, { signal: AbortSignal.any([fx.signal, AbortSignal.timeout(2 * minute)]) }).catch(() => null);
    if (!res?.ok) throw new Error(`Couldn't download a file from Telegram${res ? ` (HTTP ${res.status})` : ""}.`);
    return Buffer.from(await res.arrayBuffer());
  }
  // A press goes to gateways, which answers only the owner's.
  async function press(tg: Tg, q: { id: string; from: User; data?: string }) {
    const g = gateways();
    const said = q.data?.startsWith("f1:") && g ? await g.pressed("telegram", { from: String(q.from.id), button: q.data.slice(3) }).catch((error: Error) => error.message) : "";
    await call(tg, "answerCallbackQuery", { callback_query_id: q.id, ...(said ? { text: said.slice(0, 200) } : {}) }).catch((error) => {
      if (!refused(error, 400, /too old|invalid/i)) log("Couldn't answer a press")(error);
    });
  }

  // Messages out. Each message's newest version, in Telegram's HTML, or as plain text if Telegram refuses that. An id
  // from put is the Telegram bot's id and the message's, so a later run edits it in the same chat.
  const shown = new Map<string, { tg: Tg; message: number }>();
  const markup = (buttons?: Button[]) =>
    buttons?.length ? { inline_keyboard: [buttons.map((b) => ({ text: b.label, callback_data: `f1:${b.id}`, ...(b.tone ? { style: b.tone === "yes" ? "success" : "danger" } : {}) }))] } : undefined;
  async function put(key: string, m: { place: string; text: string; buttons?: Button[]; id?: string }): Promise<string> {
    const [bot, message] = (m.id ?? "").split(":").map(Number);
    const earlier = shown.get(key) ?? (message ? { tg: [main, ...live.values()].find((tg) => tg?.id === bot), message } : undefined);
    const tg = earlier?.tg && alive(earlier.tg) ? earlier.tg : route(m.place);
    try {
      const id = await paced(tg, () => show(tg, named(tg, m.place) + m.text, markup(m.buttons), earlier?.tg === tg ? earlier.message : undefined));
      shown.set(key, { tg, message: id });
      if (shown.size > 2000) shown.delete(shown.keys().next().value!);
      return `${tg.id}:${id}`;
    } catch (error) {
      // A contact the owner hasn't started yet can't write first: the main chat shows it until they do.
      if (tg.place && !earlier && refused(error, 403)) return ((tg.reachable = false), put(key, m));
      if (tg.place && refused(error, 401)) return (await forget(tg.place), put(key, m));
      throw error;
    }
  }
  async function show(tg: Tg, text: string, buttons: unknown, message?: number): Promise<number> {
    for (let html = true, tries = 0; ; tries++) {
      const params = { chat_id: Number(owner), text: html ? toHtml(text) : text, ...(html ? { parse_mode: "HTML" } : {}), link_preview_options: { is_disabled: true }, ...(buttons ? { reply_markup: buttons } : {}) };
      try {
        if (message === undefined) {
          const made = (await call<{ message_id: number }>(tg, "sendMessage", params)).message_id;
          tg.typed = 0;
          return made;
        }
        await call(tg, "editMessageText", { ...params, message_id: message });
        return message;
      } catch (error) {
        if (refused(error, 400, /not modified/i)) return message!;
        if (tries > 2 || !(error instanceof Refused)) throw error;
        if (html && refused(error, 400, /parse|entit|tag/i)) html = false;
        else if (message !== undefined && refused(error, 400, /to edit not found|can't be edited|message_id_invalid/i)) message = undefined;
        else throw error;
      }
    }
  }
  // A message of the plugin's own in the main chat, with a button to a link.
  const say = (text: string, label: string, url: string) => paced(main!, () => show(main!, text, { inline_keyboard: [[{ text: label, url }]] }));
  async function file(place: string, f: { name: string; type: string; bytes: Buffer }, caption?: string) {
    const tg = route(place);
    const words = caption ?? (named(tg, place) ? rows.get(place)!.name : undefined);
    const send = (kind: "photo" | "document") =>
      paced(tg, () => call(tg, kind === "photo" ? "sendPhoto" : "sendDocument", { chat_id: Number(owner), ...(words && words.length <= 1024 ? { caption: words } : {}) }, { file: { field: kind, name: f.name, type: f.type, bytes: f.bytes }, wait: 5 * minute }));
    // A photo Telegram won't take as one, such as one too long or too wide, goes as a file.
    if (/^image\/(jpeg|png)$/.test(f.type) && f.bytes.length <= 10 * MB) await send("photo").catch((error) => (refused(error, 400) ? send("document") : Promise.reject(error)));
    else await send("document");
    if (words && words.length > 1024) await put(`caption:${randomUUID()}`, { place, text: words });
  }
  function typing(place: string) {
    const tg = (() => {
      try {
        return route(place);
      } catch {
        return null;
      }
    })();
    if (!tg || Date.now() - tg.typed < 4 * second) return;
    tg.typed = Date.now();
    void call(tg, "sendChatAction", { chat_id: Number(owner), action: "typing" }).catch(() => {});
  }

  function status() {
    if (problem || !main) return { connected: false, problem: problem || "Connecting to Telegram…" };
    const asked = [...rows.values()].find((r) => !r.telegram_id && r.asked_at);
    const notes = [
      main.trouble,
      asked && `To give ${asked.name} a contact, press its button in @${main.username}'s chat, and confirm it in Telegram`,
      !manager && `Turn on Bot Management Mode for @${main.username} in @BotFather's Mini App, so it can make each bot's contact. Until then, every bot is in its chat`,
      main.blocked && `You've blocked @${main.username} in Telegram`,
      hooked && "A webhook was set on this bot. It's removed, and the messages it held are kept",
      ...[...live.values()].map((tg) => tg.trouble || (tg.blocked && `You've blocked @${tg.username} in Telegram`)),
    ].filter(Boolean);
    return { connected: !main.trouble, as: `@${main.username}, with ${live.size} ${live.size === 1 ? "contact" : "contacts"}`, ...(notes.length ? { problem: `${notes.join(". ")}.` } : {}) };
  }

  const gateway: Gateway = {
    label: "Telegram",
    missing: () => (token() ? [] : ["token"]),
    status,
    pairing: (code) => ({
      ...(main ? { link: `https://t.me/${main.username}?start=${code.replace("-", "")}` } : {}),
      steps: "Open the link on the phone or computer you use Telegram on, and press Start. Or send the bot this code.",
    }),
    owner: (account) => {
      [owner, ownerAt] = [account, Date.now()];
      settle();
    },
    on: (bot) => fx.bots.on(bot),
    textMax: 4000,
    fileMax: 50 * MB,
    place,
    put,
    file,
    typing,
  };

  // A bot that moved to another fxbot is polled there, so its contact here stops, until it's brought back: checked at
  // each connect and each minute (fxbot 0.15.0). Two programs polling one Telegram bot each miss messages.
  const away = async (bot: string) => Boolean((await fx.bots.get(bot).catch(() => null))?.movedAt);
  let looked = Date.now();
  async function contacts() {
    looked = Date.now();
    for (const row of [...rows.values()]) {
      if (!row.telegram_id || !main) continue;
      const tg = live.get(row.bot);
      if (await away(row.bot)) {
        tg?.stop.abort();
        live.delete(row.bot);
      } else if (!tg) {
        const tok = await fx.secrets.get(`contact-${row.telegram_id}`);
        if (tok && !live.has(row.bot)) start(row, tok);
      }
    }
  }
  // A bot moving to another fxbot takes its contact, with its token, and the contact stops here.
  fx.on("bot.export", async ({ bot, parts }) => {
    const row = rows.get(bot);
    const tok = row?.telegram_id ? await fx.secrets.get(`contact-${row.telegram_id}`) : null;
    if (!row || !tok) return;
    parts.telegram = { contact: { ...row, photo: row.photo?.toString("base64") ?? null }, token: tok };
    live.get(bot)?.stop.abort();
    live.delete(bot);
  });
  fx.on("bot.import", async ({ bot, parts, preview, notes }) => {
    const part = (await parts.telegram?.()) as { contact: Omit<Contact, "photo"> & { photo: string | null }; token: string } | undefined;
    if (!part) return;
    if (preview)
      return void notes.push(
        main ? `Its Telegram contact, @${part.contact.username}, answers from here.` : `Its Telegram contact, @${part.contact.username}, answers from here once Telegram is set up here.`,
      );
    const row: Contact = { ...part.contact, bot, photo: part.contact.photo ? Buffer.from(part.contact.photo, "base64") : null, asked_at: null };
    live.get(bot)?.stop.abort();
    live.delete(bot);
    await fx.sql`delete from contacts where bot = ${bot}`;
    await fx.sql`insert into contacts (bot, telegram_id, username, name, photo) values (${bot}, ${row.telegram_id}, ${row.username}, ${row.name}, ${row.photo})`;
    await fx.secrets.set(`contact-${row.telegram_id}`, part.token);
    rows.set(bot, row);
    if (main) start(row, part.token);
  });
  fx.provide(gateway);
  let connected = token();
  fx.on("settings", () => {
    if (token() === connected) return;
    connected = token();
    void connect();
  });
  void connect();
}

// The bot's Markdown as Telegram's HTML: bold, italic, strikethrough, code, code blocks with their language, links, and
// quotes. Telegram has no headings, lists, or tables, so a heading is a bold line, a list item a "• " line, and a table a
// code block.
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function inline(text: string) {
  const codes: string[] = [];
  const out = escape(text.replace(/`([^`\n]+)`/g, (_, code: string) => `\u0000${codes.push(`<code>${escape(code)}</code>`) - 1}\u0000`))
    .replace(/\[([^\]\n]+)\]\(((?:https?|tg|mailto):[^\s)]+)\)/g, (_, label: string, href: string) => `<a href="${href.replace(/"/g, "&quot;")}">${label}</a>`)
    .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*|__(?=\S)(.+?)(?<=\S)__/g, (_, a?: string, b?: string) => `<b>${a ?? b}</b>`)
    .replace(/~~(?=\S)(.+?)(?<=\S)~~/g, "<s>$1</s>")
    .replace(/(?<![\w*])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![\w*])|(?<![\w_])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![\w_])/g, (_, a?: string, b?: string) => `<i>${a ?? b}</i>`);
  return out.replace(/\u0000(\d+)\u0000/g, (_, i: string) => codes[Number(i)]);
}
export function toHtml(markdown: string) {
  const lines = markdown.split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = /^ {0,3}(`{3,}|~{3,})\s*([\w+#.-]*)/.exec(line);
    if (fence) {
      const body: string[] = [];
      for (i++; i < lines.length && !lines[i].trimStart().startsWith(fence[1]); i++) body.push(lines[i]);
      out.push(`<pre>${fence[2] ? `<code class="language-${fence[2]}">` : "<code>"}${escape(body.join("\n"))}</code></pre>`);
      continue;
    }
    const group = (test: RegExp) => {
      const taken: string[] = [];
      for (; i < lines.length && test.test(lines[i]); i++) taken.push(lines[i]);
      i--;
      return taken;
    };
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] ?? "")) out.push(`<pre>${escape(group(/^\s*\|/).join("\n"))}</pre>`);
    else if (/^\s*>/.test(line)) out.push(`<blockquote>${group(/^\s*>/).map((l) => inline(l.replace(/^\s*>\s?/, ""))).join("\n")}</blockquote>`);
    else if (/^#{1,6}\s/.test(line)) out.push(`<b>${inline(line.replace(/^#+\s+/, ""))}</b>`);
    // Discord's small text, which a message's tool calls are in, as italics.
    else if (/^-#\s/.test(line)) out.push(`<i>${inline(line.replace(/^-#\s+/, ""))}</i>`);
    else if (/^\s*(?:[-*_]\s*){3,}$/.test(line)) out.push("");
    else out.push(inline(line.replace(/^(\s*)[-*+]\s+/, "$1• ")));
  }
  return out.join("\n");
}

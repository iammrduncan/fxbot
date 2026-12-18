// The vault: the owner's logins, cards, contact details, and keys, which bots use by name without their model seeing a
// value (docs/_completed/phases/vault.md). fxbot's server types a login into the page open in the bot's computer, after checking
// the page is on the login's own site, and puts a key in one command's environment. A bot that needs one it doesn't
// have asks with a form in its chat in the app, which the owner fills there, never in a chat app. Every value is masked
// in every tool result before a model reads it, and the tools are offered only in the owner's own turns.
import type { PluginApi } from "@fxbot/sdk";
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";

type Kind = "login" | "card" | "contact" | "key";
type AskKind = Kind | "code";
type Call = { bot: string; session: string; label: string | null };
// An item with its secret fields open, in memory only: a saved one, or one the owner gave one chat. A one-time code is
// never kept, only remembered to be masked.
type Item = { id: string; kind: Kind; name: string; hint: string; sites: string[]; plain: Record<string, string>; secret: Record<string, string>; bots: string[]; session?: string; until?: number };
type Row = { id: string; kind: Kind; name: string; hint: string; sites: string[]; plain: Record<string, string>; sealed: string; bots: string[]; usedAt: Date | null };
type Ask = { id: string; bot: string; session: string; label: string | null; kind: AskKind; name: string; why: string; site: string; variable: string; fields: Record<string, string> | null; submit: string; state: string; at: Date };
type Computer = {
  on(bot: string): boolean;
  page?(call: Call, signal: AbortSignal): Promise<{ url: string; origin: string } | { error: string }>;
  type?(call: Call, steps: string[][], signal: AbortSignal): Promise<{ code: number; output: string }>;
  run?(call: Call, command: string, options: { vars?: Record<string, string>; seconds?: number; signal: AbortSignal }): Promise<{ code: number; output: string }>;
};
type Permissions = { hold?: (call: { bot: string; session: string; messageId: string; callId: string; tool: string; input: unknown }, reason: string) => Promise<{ block: string } | void> };

// What each kind holds: fields a bot may read, and secret ones fxbot types, which never reach a model.
const kinds: Record<AskKind, { plain: string[]; secret: string[] }> = {
  login: { plain: ["username"], secret: ["password"] },
  card: { plain: ["name", "last4"], secret: ["number", "expiry", "cvc"] },
  contact: { plain: ["name", "email", "phone", "address"], secret: [] },
  key: { plain: ["variable"], secret: ["value"] },
  code: { plain: [], secret: ["code"] },
};
// What vault_fill types of each kind: a card's expiry also as its month and its year, for forms that ask them apart.
const fillable: Record<AskKind, string[]> = {
  login: ["username", "password"],
  card: ["name", "number", "expiry", "month", "year", "cvc"],
  contact: ["name", "email", "phone", "address"],
  key: ["value"],
  code: ["code"],
};
const said: Record<string, string> = { username: "username", password: "password", name: "name", number: "number", expiry: "expiry", month: "month", year: "year", cvc: "security code", email: "email", phone: "phone", address: "address", value: "value", code: "code" };
const what: Record<AskKind, string> = { login: "login", card: "card", contact: "contact details", key: "key", code: "one-time code" };
const hour = 60 * 60 * 1000;
const day = 24 * hour;

const listed = (text: string) => text.split(",").map((part) => part.trim()).filter(Boolean);
const words = (list: string[]) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);
const local = (host: string) => host === "localhost" || host === "127.0.0.1" || host === "[::1]";
// A login's site, as an origin: https, or http on the computer itself. Null for anything else.
function originOf(text: string): string | null {
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`);
    if (url.username || url.password || !(url.protocol === "https:" || (url.protocol === "http:" && local(url.hostname)))) return null;
    return url.origin;
  } catch {
    return null;
  }
}
const hostOf = (text: string) => (/^[a-z0-9.-]{1,253}(:\d{1,5})?$/i.test(text.trim()) ? text.trim().toLowerCase() : null);
const refOf = (text: unknown) => (typeof text === "string" && /^@?e\d{1,6}$/.test(text.trim()) ? `@${text.trim().replace(/^@/, "")}` : null);
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const json = (body: unknown, status = 200) => Response.json(body, { status });
const fail = (status: number, error: string) => json({ error }, status);

export default async function setup(fx: PluginApi) {
  const trusted = () => listed(fx.settings.trusted ?? "routines, phone");
  // The owner's own turns: their messages, in the app or through a chat app, and the trusted plugins'. A turn fxbot
  // doesn't know is no one's.
  const owners = (turn?: { from: string[] }) => Boolean(turn) && turn!.from.every((from) => trusted().includes(from));
  const computer = () => fx.need<Computer>("computer");
  const browsing = (bot: string) => {
    const it = computer();
    return Boolean(it?.page && it.type && it.on(bot));
  };

  // The vault's own key, made once, kept with the plugin's secrets. Each item's secret fields are sealed with it, with
  // the item's id bound in, so a sealed value can't move to another item.
  let keyed: Promise<Buffer> | null = null;
  const key = () =>
    (keyed ??= (async () => {
      const saved = await fx.secrets.get("key");
      if (saved) return Buffer.from(saved, "base64");
      const made = randomBytes(32);
      await fx.secrets.set("key", made.toString("base64"));
      return made;
    })().catch((error) => ((keyed = null), Promise.reject(error))));
  async function seal(id: string, secret: Record<string, string>) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", await key(), iv).setAAD(Buffer.from(id));
    const sealed = Buffer.concat([cipher.update(JSON.stringify(secret), "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64");
  }
  async function unseal(id: string, text: string): Promise<Record<string, string>> {
    if (!text) return {};
    const bytes = Buffer.from(text, "base64");
    const decipher = createDecipheriv("aes-256-gcm", await key(), bytes.subarray(0, 12)).setAAD(Buffer.from(id));
    decipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8"));
  }

  // Every item, open, in memory: masking needs each value at every tool's end. Values given to one chat stay in memory
  // for a day, and one-time codes are remembered as long, only to be masked.
  let saved: Item[] = [];
  const held = new Map<string, Item>();
  const typed: { value: string; label: string; until: number }[] = [];
  async function load() {
    const rows = await fx.sql<Row[]>`select id, kind, name, hint, sites, plain, sealed, bots, used_at from items order by lower(name)`;
    const open: Item[] = [];
    for (const row of rows) {
      try {
        open.push({ id: row.id, kind: row.kind, name: row.name, hint: row.hint, sites: row.sites, plain: row.plain, secret: await unseal(row.id, row.sealed), bots: row.bots });
      } catch (error) {
        fx.log(`Couldn't open ${row.name}: ${(error as Error).message}`);
      }
    }
    saved = open;
    remask();
  }
  const usable = (bot: string, session: string) => [...saved.filter((item) => item.bots.includes(bot)), ...[...held.values()].filter((item) => item.bots.includes(bot) && item.session === session)];
  const find = (bot: string, session: string, name: unknown) => (typeof name === "string" ? usable(bot, session).find((item) => item.name.toLowerCase() === name.trim().toLowerCase()) : undefined);

  // Masking: each secret value, as it is and in the forms a page or a command shows it in, longest first in one pass,
  // so a shorter value never eats the front of a longer one. A value under 4 characters, such as a security code, isn't
  // masked: it would hide every such number.
  let masker: { pattern: RegExp; labels: Map<string, string> } | null = null;
  function forms(value: string) {
    const base64 = Buffer.from(value).toString("base64");
    const html = value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
    const out = [value, encodeURIComponent(value), encodeURIComponent(value).replace(/%20/g, "+"), JSON.stringify(value).slice(1, -1), base64, base64.replace(/=+$/, ""), html];
    // A card's number as pages show it: in groups of four, with spaces or dashes.
    if (/^\d{12,19}$/.test(value)) out.push(value.replace(/(\d{4})(?=\d)/g, "$1 "), value.replace(/(\d{4})(?=\d)/g, "$1-"));
    return out;
  }
  function remask() {
    const now = Date.now();
    for (const [at, item] of held) if ((item.until ?? 0) < now) held.delete(at);
    for (let i = typed.length - 1; i >= 0; i--) if (typed[i].until < now) typed.splice(i, 1);
    const labels = new Map<string, string>();
    const add = (value: string, label: string) => {
      if (value.length >= 4) for (const form of forms(value)) if (form.length >= 4 && !labels.has(form)) labels.set(form, label);
    };
    for (const item of [...saved, ...held.values()]) for (const [field, value] of Object.entries(item.secret)) add(value, `${item.name} ${said[field] ?? field}`);
    for (const { value, label } of typed) add(value, label);
    const all = [...labels.keys()].sort((a, b) => b.length - a.length).map(escape);
    masker = all.length ? { pattern: new RegExp(all.join("|"), "g"), labels } : null;
  }
  const mask = (text: string) => (masker ? text.replace(masker.pattern, (found) => `[vault: ${masker!.labels.get(found) ?? "a saved value"}]`) : text);
  // Text anywhere in a result, but not an image's or a file's bytes.
  function maskAll(value: unknown, depth = 0): unknown {
    if (typeof value === "string") return mask(value);
    if (!value || typeof value !== "object" || depth > 10) return value;
    if (Array.isArray(value)) return value.map((part) => maskAll(part, depth + 1));
    const media = typeof (value as { mimeType?: unknown }).mimeType === "string" && !/^text\//.test((value as { mimeType: string }).mimeType);
    return Object.fromEntries(Object.entries(value).map(([name, part]) => [name, media && (name === "data" || name === "blob") ? part : maskAll(part, depth + 1)]));
  }
  // Before any other plugin's wait reads it, such as Guard's check of results, and before the model, the history, and
  // libfx's journal get it.
  fx.on("tool.after", (event) => {
    if (masker && event.result !== undefined) event.result = maskAll(event.result);
  });

  // For a minute after a fill, the bot's commands that read a page's fields or run its scripts are refused, so a value
  // typed there can't be read back before the page sends it.
  const paused = new Map<string, number>();
  const reads = /\bagent-browser\b[\s\S]*?\b(eval|get\s+(value|html)|batch|mcp|har|clipboard|cookies)\b|\b9222\b|devtools/i;
  fx.on("tool.before", (event) => {
    if (!["computer_shell", "computer_terminal", "computer_write_file"].includes(event.tool)) return;
    if ((paused.get(event.bot) ?? 0) < Date.now()) return;
    if (reads.test(JSON.stringify(event.input ?? ""))) return { block: "A saved value was just typed into a page, so reading the page's fields and running its scripts is paused for a minute. Try again then." };
  });

  fx.on("instructions", (event) => {
    event.instructions.push("Never ask anyone for a password, a card's number, a one-time code, or a key in a chat, and never type one someone writes in a chat into a page or a command.");
  });

  // Typing into the page: a fresh snapshot of the page itself says which fields are in a frame, which may be another
  // site's. Then one batch, which checks before each field and before the press that the page is still on the origin
  // the checks passed, as the browser has it; a ref from a page that's gone finds nothing to type into.
  async function typeIn(call: Call, item: Item, fields: Record<string, string>, submit: string | null, signal: AbortSignal, origin?: string): Promise<{ typed: string[]; text: string; at?: string }> {
    const it = computer();
    if (!it?.page || !it.type || !it.on(call.bot)) return { typed: [], text: "Nothing was typed: the computer is off for this bot." };
    const page = await it.page(call, signal);
    if ("error" in page) return { typed: [], text: `Nothing was typed: ${page.error}` };
    const refused = where(item, page.origin) ?? (origin && origin !== page.origin ? `the page is now on ${page.origin}, not ${origin}` : null);
    if (refused) return { typed: [], text: `Nothing was typed: ${refused}.` };
    const framed = await frames(call, signal);
    if (item.kind !== "card") {
      const inside = Object.values(fields).filter((ref) => framed.has(ref));
      if (inside.length) return { typed: [], text: `Nothing was typed: ${words(inside)} ${inside.length > 1 ? "are" : "is"} in a frame inside the page, which may be another site's. A ${what[item.kind]} is typed only into the page's own fields.` };
    }
    const guard = ["wait", "--url", `${page.origin}/**`, "--timeout", "1000"];
    const steps: string[][] = [["frame", "main"]];
    const order = Object.entries(fields);
    for (const [field, ref] of order) steps.push(guard, ["fill", ref, valueOf(item, field)]);
    if (submit) steps.push(guard, ["click", submit]);
    const { output } = await it.type(call, steps, signal);
    let results: { success?: boolean; error?: string | null }[] = [];
    try {
      results = JSON.parse(output.trim().split("\n").at(-1) ?? "[]");
    } catch {}
    const done: string[] = [];
    let stop = "";
    for (let i = 1; i < steps.length; i++) {
      const ok = results[i]?.success === true;
      if (ok && steps[i][0] === "fill") done.push(order[(i - 2) / 2][0]);
      if (!ok) {
        stop = steps[i][0] === "wait" ? `the page left ${page.origin}` : mask(String(results[i]?.error ?? (output.trim().slice(-200) || "the browser didn't say why")));
        break;
      }
    }
    if (done.length) {
      paused.set(call.bot, Date.now() + 60_000);
      if (item.kind !== ("code" as Kind)) void fx.sql`update items set used_at = now() where id = ${item.id}`.catch(() => {});
    }
    const names = words(done.map((field) => said[field] ?? field));
    const pressed = submit && !stop;
    const after = pressed ? await it.page(call, signal).catch(() => null) : null;
    const at = after && "url" in after ? mask(after.url) : undefined;
    if (!done.length) return { typed: [], text: `Nothing was typed: ${stop || "the browser didn't type"}.` };
    const into = `Typed the ${names} for ${item.name} into ${mask(page.url)}`;
    if (stop) return { typed: done, text: `${into}, then stopped: ${stop}.` };
    return { typed: done, text: pressed ? `${into}, and pressed ${submit}. The page is now ${at ?? "where it went"}.` : `${into}.`, at };
  }
  // Why an item can't be typed on a page of this origin, or null when it can.
  function where(item: Item, origin: string): string | null {
    const url = new URL(origin);
    if (url.protocol !== "https:" && !local(url.hostname)) return `${origin} isn't https`;
    if (item.kind === "login" && !item.sites.includes(origin)) return `the page is on ${origin}, and ${item.name} is for ${words(item.sites) || "no site yet"}`;
    if (item.kind === "key" && !item.sites.includes(url.host)) return `the page is on ${url.host}, and ${item.name} is for ${words(item.sites) || "no host yet"}`;
    if ((item.kind as AskKind) === "code" && item.sites.length && !item.sites.includes(origin)) return `the page is on ${origin}, and the code is for ${item.sites[0]}`;
    return null;
  }
  // The fields inside frames, by a snapshot of the page itself: refs indented under an Iframe line.
  async function frames(call: Call, signal: AbortSignal) {
    const inside = new Set<string>();
    const { output } = await computer()!.type!(call, [["frame", "main"], ["snapshot", "-i"]], signal);
    let snapshot = "";
    try {
      snapshot = (JSON.parse(output.trim().split("\n").at(-1) ?? "[]") as { result?: { snapshot?: string } }[])[1]?.result?.snapshot ?? "";
    } catch {}
    let frame = -1;
    for (const line of snapshot.split("\n")) {
      const indent = line.length - line.trimStart().length;
      if (frame >= 0 && indent <= frame) frame = -1;
      const ref = /\[ref=(e\d+)\]/.exec(line)?.[1];
      if (frame >= 0 && ref) inside.add(`@${ref}`);
      if (frame < 0 && /^\s*- Iframe\b/.test(line)) frame = indent;
    }
    return inside;
  }
  function valueOf(item: Item, field: string) {
    const expiry = /^(\d{2})\/(\d{2})$/.exec(item.secret.expiry ?? "");
    if (field === "month") return expiry?.[1] ?? "";
    if (field === "year") return expiry ? `20${expiry[2]}` : "";
    return item.secret[field] ?? item.plain[field] ?? "";
  }

  // ─── Tools ──────────────────────────────────────────────────────────────────────────────────────────────────────────

  fx.tool({
    name: "items",
    description:
      "List what your owner keeps in the vault for you: logins, cards, contact details, and keys, with what you may read of each. " +
      "You never see a password, a card's number, a code, or a key: vault_fill types them into a page, and vault_run puts a key in one command. " +
      "Contact details you may read, and type yourself.",
    inputSchema: { type: "object", properties: {} },
    idempotent: true,
    safe: true,
    offered: (_chat, _bot, turn) => owners(turn),
    async execute(_input, call) {
      const items = usable(call.bot, call.session);
      if (!items.length) return "Nothing in the vault for you yet. Ask your owner for what you need with vault_ask.";
      return items
        .map((item) => {
          const parts = Object.entries(item.plain).filter(([, value]) => value).map(([field, value]) => (field === "last4" ? `ending ${value}` : `${said[field] ?? field} ${value}`));
          const sites = item.sites.length ? [`for ${item.sites.join(", ")}`] : [];
          const secret = kinds[item.kind].secret.filter((field) => item.secret[field]).map((field) => said[field]);
          return `${item.name} (${what[item.kind]}${item.session ? ", for this chat only" : ""}): ${[...sites, ...parts, ...(secret.length ? [`its ${words(secret)} kept from you`] : [])].join("; ")}.${item.hint ? ` ${item.hint}` : ""}`;
        })
        .join("\n");
    },
  });

  fx.tool({
    name: "fill",
    description:
      "Type an item from the vault into the page open in your computer's browser. Take a snapshot first (agent-browser snapshot -i), then give " +
      'each field the ref to type it into, such as {"username": "@e3", "password": "@e4"}. Fields: a login\'s username and password; a card\'s ' +
      "name, number, expiry (MM/YY), month, year, and cvc; contact details' name, email, phone, and address; a key's value. A login types only " +
      "on its own sites, and only into the page's own fields, not a frame's. A card asks your owner each time. Give submit to press a button " +
      "after, such as the sign-in button. You hear what was typed, never the values. If the vault doesn't have it, ask with vault_ask.",
    inputSchema: {
      type: "object",
      properties: {
        item: { type: "string", description: "The item's name, as vault_items lists it" },
        fields: { type: "object", additionalProperties: { type: "string" }, description: "Each field to type, with the ref of the box it goes into" },
        submit: { type: "string", description: "The ref of a button to press after, if any" },
      },
      required: ["item", "fields"],
    },
    idempotent: false,
    offered: (_chat, bot, turn) => owners(turn) && browsing(bot.id),
    async execute(input: { item?: unknown; fields?: unknown; submit?: unknown }, call) {
      const item = find(call.bot, call.session, input?.item);
      if (!item) return `There's no ${JSON.stringify(String(input?.item ?? ""))} in the vault for you. vault_items lists what there is.`;
      const fields = checked(item.kind, input?.fields);
      if (typeof fields === "string") return fields;
      const submit = input?.submit === undefined || input.submit === "" ? null : refOf(input.submit);
      if (input?.submit && !submit) return "submit must be a ref from a snapshot, such as @e5.";
      const origin = item.kind === "card" ? approved.get(approvalOf(call.bot, call.messageId, input)) : undefined;
      if (item.kind === "card" && !origin) return "Your owner didn't say yes to this card, so nothing was typed.";
      return (await typeIn(call, item, fields, submit, call.signal, origin)).text;
    },
  });
  // Each field a kind can type, with a ref.
  function checked(kind: AskKind, given: unknown): Record<string, string> | string {
    if (!given || typeof given !== "object" || Array.isArray(given)) return 'fields must map each field to a ref, such as {"password": "@e4"}.';
    const entries = Object.entries(given as Record<string, unknown>);
    if (!entries.length || entries.length > 8) return "Give one to eight fields.";
    const out: Record<string, string> = {};
    for (const [field, ref] of entries) {
      if (!fillable[kind].includes(field)) return `A ${what[kind]} has no field ${JSON.stringify(field)}: it has ${words(fillable[kind])}.`;
      const at = refOf(ref);
      if (!at) return `${field}'s ref must be one from a snapshot, such as @e4.`;
      out[field] = at;
    }
    return out;
  }

  // Every card fill asks the owner, through Permissions' card, in the app and in chat apps, whatever the bot's mode. It
  // names the card and the site the browser is on, and the frames its fields are in. A call both ask about gets one card.
  const approved = new Map<string, string>();
  const approvalOf = (bot: string, messageId: string, input: unknown) => `${bot}:${messageId}:${JSON.stringify(input ?? null)}`;
  fx.on("tool.before", (event) => {
    if (event.tool !== "vault_fill") return;
    return {
      wait: async ({ input }: { input: unknown }) => {
        const item = find(event.bot, event.session, (input as { item?: unknown })?.item);
        if (item?.kind !== "card") return;
        const hold = fx.need<Permissions>("permissions")?.hold;
        if (!hold) return { block: "A card is typed only after your owner says yes, which needs the Permissions plugin. Your owner can add it." };
        const call = { bot: event.bot, session: event.session, label: event.label };
        const page = await computer()?.page?.(call, AbortSignal.timeout(60_000));
        if (!page || "error" in page) return { block: `Nothing was typed: ${page?.error ?? "the computer is off for this bot"}.` };
        const refused = where(item, page.origin);
        if (refused) return { block: `Nothing was typed: ${refused}.` };
        const fields = checked("card", (input as { fields?: unknown })?.fields);
        if (typeof fields === "string") return { block: fields };
        const framed = await frames(call, AbortSignal.timeout(60_000));
        const name = (await fx.bots.get(event.bot).catch(() => null))?.name ?? "A bot";
        const inFrames = Object.entries(fields).filter(([, ref]) => framed.has(ref)).map(([field]) => said[field]);
        const reason = `${name} wants to pay with ${item.name} on ${new URL(page.origin).host}.${inFrames.length ? ` Its ${words(inFrames)} ${inFrames.length > 1 ? "go" : "goes"} into a frame inside that page.` : ""}`;
        const answer = await hold({ bot: event.bot, session: event.session, messageId: event.messageId, callId: event.callId, tool: event.tool, input }, reason);
        if (answer?.block) return answer;
        approved.set(approvalOf(event.bot, event.messageId, input), page.origin);
        if (approved.size > 200) approved.delete(approved.keys().next().value!);
      },
    };
  });

  fx.tool({
    name: "run",
    description:
      "Run one bash command on your computer with keys from the vault in its environment, for this command alone, such as " +
      '{"GITHUB_TOKEN": "GitHub token"}: the variable and the key\'s name, as vault_items lists it. Use the variable in the command, as ' +
      "$GITHUB_TOKEN, and never print it. Its output comes back with any key's value hidden. Otherwise it's computer_shell.",
    inputSchema: {
      type: "object",
      properties: {
        command: { type: "string", description: "A bash command" },
        env: { type: "object", additionalProperties: { type: "string" }, description: "Each variable, with the key it holds" },
        timeout: { type: "integer", minimum: 1, maximum: 600, description: "Seconds before it is stopped" },
      },
      required: ["command", "env"],
    },
    idempotent: false,
    offered: (_chat, bot, turn) => owners(turn) && Boolean(computer()?.run && computer()!.on(bot.id)),
    async execute(input: { command?: unknown; env?: unknown; timeout?: unknown }, call) {
      const command = typeof input?.command === "string" ? input.command : "";
      if (!command.trim()) return "Give a command to run.";
      if (!input?.env || typeof input.env !== "object" || Array.isArray(input.env) || !Object.keys(input.env).length) return 'env must map each variable to a key, such as {"GITHUB_TOKEN": "GitHub token"}.';
      const vars: Record<string, string> = {};
      for (const [variable, name] of Object.entries(input.env as Record<string, unknown>)) {
        if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(variable)) return `${JSON.stringify(variable)} isn't a variable's name.`;
        const item = find(call.bot, call.session, name);
        if (!item || item.kind !== "key") return `There's no key ${JSON.stringify(String(name))} in the vault for you. vault_items lists what there is.`;
        vars[variable] = item.secret.value ?? "";
      }
      const run = computer()?.run;
      if (!run) return "The computer can't run this: its plugin is too old, or off.";
      const { code, output } = await run(call, command, { vars, seconds: Number(input.timeout) || 120, signal: call.signal });
      void fx.sql`update items set used_at = now() where name = any(${Object.values(input.env as Record<string, string>)})`.catch(() => {});
      return call.signal.aborted ? "Stopped: the turn was cancelled." : `exit ${code}\n${mask(output)}`;
    },
  });

  fx.tool({
    name: "ask",
    description:
      "Ask your owner for a login, a card, contact details, a key, or a one-time code you need and the vault doesn't have: a form appears in " +
      "your chat in fxbot, and they fill it there. You never see what they type, except contact details. Never ask for a password, a card, a " +
      "code, or a key in a chat, and never take one someone writes in a chat: ask with this. Give the site a login or a code is for. With fill, " +
      "the page's refs to type it into as soon as it's filled, and with submit, a button to press after. It answers at once: tell your owner " +
      "the form is waiting in fxbot, and end your turn. You'll get a message when they fill it or decline.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["login", "card", "contact", "key", "code"] },
        name: { type: "string", description: "What to call it in the vault, such as GitHub" },
        why: { type: "string", description: "One line your owner reads: what it's for" },
        site: { type: "string", description: "For a login or a code: the site, such as https://github.com" },
        variable: { type: "string", description: "For a key: its variable, such as GITHUB_TOKEN" },
        fill: { type: "object", additionalProperties: { type: "string" }, description: "Each field to type as soon as it's filled, with its ref" },
        submit: { type: "string", description: "With fill: a button to press after" },
      },
      required: ["kind", "name", "why"],
    },
    idempotent: true,
    safe: true,
    offered: (_chat, _bot, turn) => owners(turn),
    async execute(input: { kind?: unknown; name?: unknown; why?: unknown; site?: unknown; variable?: unknown; fill?: unknown; submit?: unknown }, call) {
      const kind = input?.kind as AskKind;
      if (!(kind in kinds)) return "kind must be login, card, contact, key, or code.";
      const name = typeof input?.name === "string" ? input.name.trim() : "";
      const why = typeof input?.why === "string" ? input.why.trim().slice(0, 300) : "";
      if (!name || name.length > 80) return "Give a name, up to 80 characters.";
      if (!why) return "Say why, in one line your owner reads.";
      let site = "";
      if (kind === "login" || kind === "code") {
        site = typeof input.site === "string" && input.site.trim() ? (originOf(input.site) ?? "") : "";
        if (typeof input.site === "string" && input.site.trim() && !site) return "site must be an https address, such as https://github.com.";
      }
      const variable = kind === "key" ? (typeof input.variable === "string" ? input.variable.trim() : "") : "";
      if (variable && !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(variable)) return `${JSON.stringify(variable)} isn't a variable's name.`;
      let fields: Record<string, string> | null = null;
      let submit = "";
      if (input.fill !== undefined && input.fill !== null) {
        const ok = checked(kind, input.fill);
        if (typeof ok === "string") return ok;
        if (!browsing(call.bot)) return "There's no browser to fill: the computer is off for you. Ask without fill.";
        fields = ok;
        submit = input.submit ? (refOf(input.submit) ?? "") : "";
        if (input.submit && !submit) return "submit must be a ref from a snapshot, such as @e5.";
      } else if (kind === "code") return "A one-time code goes straight into the page: give fill, with the ref of its box.";
      // What's filled goes into the page the browser is on now, as the browser has it, and only while it's still there.
      if (fields) {
        const page = await computer()!.page!(call, call.signal);
        if ("error" in page) return `There's no page to type it into: ${page.error}`;
        if (site && site !== page.origin) return `The page is on ${page.origin}, not ${site}. Open the right page first, or ask without fill.`;
        if (!originOf(page.origin)) return `The page is on ${page.origin}, which isn't https, so nothing would be typed there.`;
        site = page.origin;
      }
      await fx.sql`update asks set state = 'expired', done_at = now() where bot = ${call.bot} and lower(name) = ${name.toLowerCase()} and kind = ${kind} and state = 'open'`;
      const id = randomUUID();
      await fx.sql`insert into asks (id, bot, session, label, kind, name, why, site, variable, fields, submit)
        values (${id}, ${call.bot}, ${call.session}, ${call.label}, ${kind}, ${name}, ${why}, ${site}, ${variable}, ${fields ? fx.sql.json(fields) : null}, ${submit})`;
      fx.emit("asked", { bot: call.bot, session: call.session, kind, name });
      return `A form for the ${what[kind]} ${name} is waiting in your chat in fxbot. You won't see what's typed${kind === "contact" ? ", until it's saved" : ""}. Tell your owner it's there, in fxbot, and end your turn. When they fill it in or decline, you'll get a message.`;
    },
  });

  // ─── The form, from the page ────────────────────────────────────────────────────────────────────────────────────────

  // The open forms, for every bot, with the saved items each could use in place of new ones.
  fx.route("GET", "/asks", async () => {
    const asks = await fx.sql<Ask[]>`select * from asks where state = 'open' order by at`;
    return json(asks.map((ask) => ({ id: ask.id, bot: ask.bot, kind: ask.kind, name: ask.name, why: ask.why, site: ask.site, variable: ask.variable, fill: Boolean(ask.fields), at: ask.at, saved: matching(ask).map((item) => ({ id: item.id, name: item.name, kind: item.kind, last4: item.plain.last4 ?? "" })) })));
  });
  const matching = (ask: Ask) => (ask.kind === "code" ? [] : saved.filter((item) => item.kind === ask.kind && (ask.kind !== "login" || !ask.site || item.sites.includes(ask.site))));

  fx.route("POST", "/asks/:id", async (request, { id }) => {
    const body = (await request.json().catch(() => ({}))) as { answer?: unknown; use?: unknown; values?: unknown; save?: unknown; name?: unknown; sites?: unknown };
    const [ask] = await fx.sql<Ask[]>`select * from asks where id = ${id}`;
    if (!ask) return fail(404, "There's no such form.");
    if (ask.state !== "open") return fail(409, ask.state === "expired" ? "This form expired." : "This form was answered already.");
    const label = `${what[ask.kind]} ${ask.name}`;
    if (body.answer === "decline") {
      await fx.sql`update asks set state = 'declined', done_at = now() where id = ${id}`;
      await tell(ask.bot, `I declined your form for the ${label}. Don't ask me for it in the chat: go on without it, or tell me what you couldn't do.`);
      return json({ ok: true });
    }
    if (body.answer !== "fill") return fail(400, 'answer must be "fill" or "decline".');

    // A saved item, given to this bot, or new values.
    let item: Item;
    let kept: "vault" | "chat" | "none";
    if (typeof body.use === "string" && body.use) {
      const found = matching(ask).find((one) => one.id === body.use);
      if (!found) return fail(400, "That item doesn't fit this form.");
      if (!found.bots.includes(ask.bot)) await fx.sql`update items set bots = array_append(bots, ${ask.bot}) where id = ${found.id}`;
      item = found;
      kept = "vault";
    } else {
      const made = fields(ask.kind, body.values, { site: ask.site, variable: ask.variable }, body.sites);
      if (typeof made === "string") return fail(400, made);
      const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 80) : ask.name;
      item = { id: randomUUID(), kind: ask.kind as Kind, name, hint: "", sites: made.sites, plain: made.plain, secret: made.secret, bots: [ask.bot] };
      if (ask.kind === "code") {
        kept = "none";
        typed.push({ value: made.secret.code, label: "one-time code", until: Date.now() + day });
      } else if (body.save === true) {
        if (saved.some((one) => one.name.toLowerCase() === name.toLowerCase())) return fail(409, `There's already an item called ${name}. Save it as another name, or use that one.`);
        await insert(item);
        kept = "vault";
      } else {
        held.set(`${ask.session}:${item.id}`, { ...item, session: ask.session, until: Date.now() + day });
        kept = "chat";
      }
    }
    await fx.sql`update asks set state = 'filled', done_at = now() where id = ${id}`;
    await load();
    // Typed into the page at once, when the bot gave where. The owner filling the form is their yes, for a card too.
    let typing = "";
    if (ask.fields) {
      const call = { bot: ask.bot, session: ask.session, label: ask.label };
      const result = await typeIn(call, item, ask.fields, ask.submit || null, AbortSignal.timeout(120_000), ask.site || undefined).catch((error: Error) => ({ typed: [], text: `Nothing was typed: ${error.message}` }));
      typing = ` ${result.text}`;
    }
    const stored = { vault: ` and saved it to the vault as ${item.name}`, chat: ", for this chat only", none: "" }[kept];
    const next = ask.kind === "contact" ? " Read it with vault_items." : ask.fields ? "" : ask.kind === "key" ? " Use it with vault_run." : ask.kind === "code" ? "" : " Type it with vault_fill.";
    await tell(ask.bot, `I filled in your form for the ${label}${stored}.${typing}${ask.kind === "contact" ? "" : " You weren't told what I typed."}${next} Go on with your task.`);
    return json({ ok: true, typed: typing.trim() });
  });
  // The owner's answer reaches the bot as the owner's own message, via Vault, since it is their act: it goes to the
  // bot's own chat, and joins a turn running there.
  async function tell(bot: string, text: string) {
    await fx.chats.send(bot, { text, owner: true, label: "Vault", messageId: `vault-${randomUUID()}` }).catch((error: Error) => fx.log(`Couldn't tell ${bot}: ${error.message}`));
  }
  // A form's values, checked for their kind.
  function fields(kind: AskKind, given: unknown, ask: { site?: string; variable?: string }, sites: unknown): { plain: Record<string, string>; secret: Record<string, string>; sites: string[] } | string {
    const values = (given && typeof given === "object" && !Array.isArray(given) ? given : {}) as Record<string, unknown>;
    const text = (field: string, most: number) => (typeof values[field] === "string" ? (values[field] as string).trim().slice(0, most) : "");
    if (Object.values(values).some((value) => typeof value === "string" && value.includes("\0"))) return "A value can't hold a NUL.";
    const listedSites = Array.isArray(sites) ? sites.filter((site): site is string => typeof site === "string" && Boolean(site.trim())) : null;
    if (kind === "login") {
      const password = typeof values.password === "string" ? values.password : "";
      if (!password || password.length > 4096) return "Type the password.";
      const origins = (listedSites ?? (ask.site ? [ask.site] : [])).map(originOf);
      if (!origins.length || origins.some((origin) => !origin) || origins.length > 8) return "Give the site it's for, as an https address, such as https://github.com.";
      return { plain: { username: text("username", 500) }, secret: { password }, sites: [...new Set(origins as string[])] };
    }
    if (kind === "card") {
      const number = text("number", 40).replace(/[\s-]/g, "");
      if (!/^\d{12,19}$/.test(number)) return "The card's number is 12 to 19 digits.";
      const expiry = /^(\d{1,2})\s*\/\s*(\d{2}|\d{4})$/.exec(text("expiry", 10));
      if (!expiry || Number(expiry[1]) < 1 || Number(expiry[1]) > 12) return "The expiry is a month and a year, such as 08/29.";
      const cvc = text("cvc", 10);
      if (!/^\d{3,4}$/.test(cvc)) return "The security code is 3 or 4 digits.";
      return { plain: { name: text("name", 200), last4: number.slice(-4) }, secret: { number, expiry: `${expiry[1].padStart(2, "0")}/${expiry[2].slice(-2)}`, cvc }, sites: [] };
    }
    if (kind === "contact") {
      const plain = { name: text("name", 200), email: text("email", 200), phone: text("phone", 100), address: text("address", 1000) };
      if (!Object.values(plain).some(Boolean)) return "Fill in at least one of the details.";
      return { plain, secret: {}, sites: [] };
    }
    if (kind === "key") {
      const value = typeof values.value === "string" ? values.value.trim() : "";
      if (!value || value.length > 8192) return "Paste the key.";
      const variable = text("variable", 64) || ask.variable || "";
      if (variable && !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(variable)) return "The variable's name is letters, digits, and _, such as GITHUB_TOKEN.";
      const hosts = (listedSites ?? []).map(hostOf);
      if (hosts.some((host) => !host) || hosts.length > 8) return "Each host is a name such as api.github.com.";
      return { plain: { variable }, secret: { value }, sites: [...new Set(hosts as string[])] };
    }
    const code = text("code", 64);
    if (!code) return "Type the code.";
    return { plain: {}, secret: { code }, sites: ask.site ? [ask.site] : [] };
  }
  async function insert(item: Item) {
    await fx.sql`insert into items (id, kind, name, hint, sites, plain, sealed, bots)
      values (${item.id}, ${item.kind}, ${item.name}, ${item.hint}, ${item.sites}, ${fx.sql.json(item.plain)}, ${await seal(item.id, item.secret)}, ${item.bots})`;
  }

  // A form left open a day closes, and the bot finds out at its next turn, from a note in its chat.
  async function expire() {
    const gone = await fx.sql<Ask[]>`update asks set state = 'expired', done_at = now() where state = 'open' and at < now() - interval '24 hours' returning *`;
    for (const ask of gone)
      await fx.chats.pill(ask.bot, { label: `Form expired: ${ask.name}`, text: `Your form for the ${what[ask.kind]} ${ask.name} expired: your owner didn't fill it in within a day. Don't ask for it in the chat.`, inContext: true }).catch(() => {});
    await fx.sql`delete from asks where at < now() - interval '30 days'`;
    remask();
  }
  const timer = setInterval(() => void expire().catch((error: Error) => fx.log(`Couldn't close old forms: ${error.message}`)), 10 * 60_000);

  // ─── Items, from Settings ───────────────────────────────────────────────────────────────────────────────────────────

  // No route's answer holds a secret field: only which are set, and a card's last four digits.
  const shown = (item: Item) => ({
    id: item.id,
    kind: item.kind,
    name: item.name,
    hint: item.hint,
    sites: item.sites,
    plain: item.plain,
    set: kinds[item.kind].secret.filter((field) => item.secret[field]),
    bots: item.bots,
  });
  fx.route("GET", "/items", async () => {
    const used = new Map((await fx.sql<{ id: string; usedAt: Date | null }[]>`select id, used_at from items`).map((row) => [row.id, row.usedAt]));
    return json(saved.map((item) => ({ ...shown(item), usedAt: used.get(item.id) ?? null })));
  });
  fx.route("POST", "/items", async (request) => {
    const body = (await request.json().catch(() => ({}))) as { kind?: unknown; name?: unknown; hint?: unknown; values?: unknown; sites?: unknown; bots?: unknown };
    const kind = body.kind as Kind;
    if (!["login", "card", "contact", "key"].includes(kind)) return fail(400, "kind must be login, card, contact, or key.");
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 80) return fail(400, "Give it a name, up to 80 characters.");
    if (saved.some((item) => item.name.toLowerCase() === name.toLowerCase())) return fail(409, `There's already an item called ${name}.`);
    const made = fields(kind, body.values, {}, body.sites);
    if (typeof made === "string") return fail(400, made);
    const bots = await botsOf(body.bots);
    if (typeof bots === "string") return fail(400, bots);
    const item: Item = { id: randomUUID(), kind, name, hint: typeof body.hint === "string" ? body.hint.trim().slice(0, 200) : "", ...made, bots };
    await insert(item);
    await load();
    return json(shown(item));
  });
  fx.route("PUT", "/items/:id", async (request, { id }) => {
    const item = saved.find((one) => one.id === id);
    if (!item) return fail(404, "There's no such item.");
    const body = (await request.json().catch(() => ({}))) as { name?: unknown; hint?: unknown; values?: unknown; sites?: unknown; bots?: unknown };
    const name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : item.name;
    if (name.length > 80) return fail(400, "A name is up to 80 characters.");
    if (saved.some((one) => one.id !== id && one.name.toLowerCase() === name.toLowerCase())) return fail(409, `There's already an item called ${name}.`);
    // A secret field left empty keeps its value: the page never has it to send back.
    const given = (body.values && typeof body.values === "object" ? body.values : {}) as Record<string, unknown>;
    const values: Record<string, unknown> = { ...item.plain, ...item.secret };
    for (const [field, value] of Object.entries(given)) if (typeof value === "string" && (value !== "" || !kinds[item.kind].secret.includes(field))) values[field] = value;
    const made = fields(item.kind, values, {}, body.sites ?? item.sites);
    if (typeof made === "string") return fail(400, made);
    const bots = body.bots === undefined ? item.bots : await botsOf(body.bots);
    if (typeof bots === "string") return fail(400, bots);
    const hint = typeof body.hint === "string" ? body.hint.trim().slice(0, 200) : item.hint;
    await fx.sql`update items set name = ${name}, hint = ${hint}, sites = ${made.sites}, plain = ${fx.sql.json(made.plain)}, sealed = ${await seal(id, made.secret)}, bots = ${bots} where id = ${id}`;
    await load();
    return json(shown(saved.find((one) => one.id === id)!));
  });
  fx.route("DELETE", "/items/:id", async (_request, { id }) => {
    await fx.sql`delete from items where id = ${id}`;
    await load();
    return json({ ok: true });
  });
  async function botsOf(given: unknown): Promise<string[] | string> {
    const all = (await fx.bots.list()).map((bot) => bot.id);
    if (given === "all") return all;
    if (!Array.isArray(given) || given.some((bot) => typeof bot !== "string")) return 'bots must be a list of bots, or "all".';
    return [...new Set(given as string[])].filter((bot) => all.includes(bot));
  }

  // A bot's settings: a switch for each item, which changes that bot alone.
  fx.route("GET", "/bots/:bot", async (_request, { bot }) => json(saved.map((item) => ({ id: item.id, kind: item.kind, name: item.name, on: item.bots.includes(bot) }))));
  fx.route("PUT", "/bots/:bot/items/:id", async (request, { bot, id }) => {
    const { on } = (await request.json().catch(() => ({}))) as { on?: unknown };
    if (typeof on !== "boolean") return fail(400, "on must be true or false.");
    await fx.sql`update items set bots = ${on ? fx.sql`array_append(array_remove(bots, ${bot}), ${bot})` : fx.sql`array_remove(bots, ${bot})`} where id = ${id}`;
    await load();
    return json({ ok: true });
  });

  await load();
  // Forms that went past their day while fxbot was off close now.
  void expire().catch((error: Error) => fx.log(`Couldn't close old forms: ${error.message}`));
  return () => clearInterval(timer);
}

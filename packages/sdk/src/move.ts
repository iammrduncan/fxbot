import { randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { deserialize, serialize } from "node:v8";
import { checkPassphrase, readMove, writeMove, type Entry, type ReadEntry } from "./move-file.ts";
import { eventPages, forget, streamsOf, writeRun, type RunPart, type World } from "./move-sessions.ts";
import type { HookEvents } from "./plugin-api.ts";
import type { MoveCounts, MovePreview, MoveStep } from "./types.ts";
import type { Held } from "./providers.ts";
import { createSecrets } from "./secrets.ts";
import type { ProviderRecord, Sql, StoredProfile } from "./store.ts";

// Moving a bot to another fxbot (docs/_completed/phases/move-a-bot.md). The export writes one file, locked with the owner's
// passphrase (move-file.ts), and marks the bot moved, so it runs nothing here. The import reads it on the other fxbot,
// which must run the same release: the bot, its chats copied through the World as they are, so they carry on, its rows
// with new ids where Postgres counts them, its library, its providers under their own ids, and each plugin's part.
//
// The file, in order: manifest.json; each plugin's JSON parts, part/<plugin>/<part>; carried.json, its providers,
// switches, MCP servers, and skills, with their keys; each run, run/<id>, a page of it in each entry; each library
// item, item/<id> and bytes/<id>; the rows, rows/<table>, in the order they're written; then the plugins' streams,
// stream/<plugin>/<part>.

const format = 1;
const hour = 60 * 60 * 1000;
const page = 500;
// The tables of a bot's own rows, in the order an import writes them: pills before the messages that name them, and
// messages before what names their ids.
const tables = ["profiles", "pills", "messages", "memories", "sent", "own_chats", "plugin_sessions", "session_titles", "library_tags"] as const;
type Table = (typeof tables)[number];
type Row = Record<string, unknown>;

export type MoveProgress = (step: MoveStep) => void;
type Manifest = {
  format: number;
  fxbot: string;
  migration: string;
  world: string;
  bot: { id: string; name: string };
  made: string;
  counts: MoveCounts;
  plugins: { name: string; version: string; migration: string | null; parts: { name: string; stream: boolean }[] }[];
};
type Carried = {
  providers: { record: ProviderRecord; held?: Held; signIn: boolean }[];
  switches: { kind: string; name: string; on: boolean }[];
  servers: { name: string; source: Row; config: Row; allowed?: string[] | null; headers?: Record<string, string>; own?: { client_id: string; client_secret?: string } }[];
  skills: { name: string; source: { skill: string; from?: string } }[];
};

type PluginRef = { id: string; kind: string; name: string; source: Row; config: Row; bots: string; enabled: boolean; allowed: string[] | null };

export type MoveDeps = {
  sql: Sql;
  world: World;
  version: string;
  dataDir: string;
  secretKey: Buffer;
  getProfile(id: string): Promise<StoredProfile | null>;
  removeProfile(id: string): Promise<void>;
  stopTurns(bot: string): Promise<void>;
  leaving: Set<string>;
  away: Set<string>;
  providers: { carried(id: string): Promise<{ record: ProviderRecord; held?: Held; signIn: boolean }>; adopt(record: ProviderRecord, held?: Held): Promise<void>; remove(id: string, stop: () => Promise<void>): Promise<void> };
  plugins: {
    exported(bot: string): Promise<{ name: string; parts: Record<string, unknown> }[]>;
    imported(name: string, event: HookEvents["bot.import"]): Promise<void>;
    level(name: string): Promise<{ version: string; migration: string | null } | undefined>;
  };
  // Each kind's per-bot switch, and adding an MCP server or a skill as the owner would.
  forBot(kind: string, bot: string, id: string, on: boolean): Promise<unknown>;
  servers: {
    preview(ref: Row): Promise<{ hash: string }>;
    add(ref: Row, hash: string): Promise<{ id: string }>;
    setSecrets(id: string, input: { headers?: Record<string, string>; clientId?: string; clientSecret?: string }): Promise<unknown>;
    change(id: string, input: { bots: "each"; allowed?: string[] }): Promise<unknown>;
    remove(id: string): Promise<void>;
  };
  skills: {
    preview(ref: Row): Promise<{ hash: string; error?: string }>;
    add(ref: Row, hash: string): Promise<{ id: string }>;
    change(id: string, input: { bots: "each" }): Promise<unknown>;
    remove(id: string): Promise<void>;
  };
};

const fail = (status: number, message: string): never => {
  throw Object.assign(new Error(message), { status });
};

export function createMove(deps: MoveDeps) {
  const { sql, world } = deps;
  const dir = join(deps.dataDir, "moves");
  const pluginSecrets = createSecrets(sql, deps.secretKey, "plugin_secrets");
  // A file's name for its download is kept beside it, as <file>.name, for the hour the file is.
  const nameOf = (file: string) => join(dir, `${file}.name`);
  const pathOf = (file: unknown) => (typeof file === "string" && /^[0-9a-f]{32}$/.test(file) ? join(dir, `${file}.fxbot`) : fail(404, "That file isn't here. Files are kept for an hour."));
  const newFile = () => randomBytes(16).toString("hex");

  // Files and parts older than an hour go.
  async function sweep() {
    const now = Date.now();
    for (const name of await readdir(dir).catch(() => [] as string[])) {
      const path = join(dir, name);
      const at = await stat(path).then((s) => s.mtimeMs, () => now);
      if (now - at > hour) await rm(path, { force: true });
    }
  }
  setInterval(() => void sweep(), 10 * 60 * 1000).unref();

  // Insertable columns, by table: not generated.
  const known = new Map<string, Set<string>>();
  async function columns(table: string) {
    if (!known.has(table))
      known.set(table, new Set((await sql<{ name: string }[]>`select column_name as name from information_schema.columns where table_schema = 'public' and table_name = ${table} and is_generated = 'NEVER'`).map((r) => r.name)));
    return known.get(table)!;
  }
  // Rows as JSON, with their columns' own names, which store.ts's names don't change inside a value.
  const rows = async (query: PromiseLike<readonly object[]>) => ((await query) as { row: Row }[]).map((r) => r.row);
  async function put(tx: Sql, table: string, list: Row[]) {
    if (!list.length) return;
    const have = await columns(table);
    const cols = Object.keys(list[0]).filter((c) => have.has(c)).map((c) => `"${c}"`).join(", ");
    await tx.unsafe(`insert into ${table} (${cols}) select ${cols} from jsonb_populate_recordset(null::${table}, $1::text::jsonb)`, [JSON.stringify(list)]);
  }

  async function level() {
    const [{ migration }] = await sql<{ migration: string }[]>`select max(id) as migration from fxbot_migrations`;
    const [{ was }] = await sql<{ was: string | null }[]>`select obj_description(to_regnamespace('workflow'), 'pg_namespace') as was`;
    return { fxbot: deps.version, migration, world: was ?? "" };
  }

  // A bot's chats: its own, the ones it ended, its plugins' sessions, and any its messages name, that the World holds.
  const runsOf = async (bot: string) =>
    (
      await sql<{ id: string }[]>`select s.id from (select session_id as id from profiles where id = ${bot}
        union select id from own_chats where profile_id = ${bot} union select id from plugin_sessions where profile_id = ${bot}
        union select distinct session_id from messages where profile_id = ${bot}) s
      where s.id is not null and exists (select 1 from workflow.workflow_runs r where r.id = s.id) order by s.id`
    ).map((r) => r.id);

  // The plugins, MCP servers, and skills a bot reaches, from their switches.
  async function reached(bot: string) {
    const all = await sql<(PluginRef & { on: boolean })[]>`select p.id, p.kind, p.name, p.source, p.config, p.bots, p.enabled, p.allowed,
      coalesce(s.enabled, p.bots = 'all') as on from plugins p left join profile_plugins s on s.plugin_id = p.id and s.profile_id = ${bot} order by p.created_at`;
    return all;
  }

  async function carriedOf(profile: StoredProfile): Promise<Carried> {
    const ids = (
      await sql<{ id: string }[]>`select distinct x.id from (select ${profile.provider || null}::text as id union select provider from own_chats where profile_id = ${profile.id}
        union select provider from plugin_sessions where profile_id = ${profile.id}) x join providers p on p.id = x.id`
    ).map((r) => r.id);
    const providers = [];
    for (const id of ids) providers.push(await deps.providers.carried(id));
    const all = await reached(profile.id);
    // A package's own MCP servers come with the package.
    const packaged = new Set(all.flatMap((p) => (p.kind === "package" ? (((p.config as { servers?: string[] }).servers ?? []) as string[]) : [])));
    const servers: Carried["servers"] = [];
    for (const p of all.filter((p) => p.kind === "mcp" && p.on && p.enabled && !packaged.has(p.id))) {
      const secret = await pluginSecrets.get<{ headers?: Record<string, string>; own?: { client_id: string; client_secret?: string } }>(p.id).catch(() => undefined);
      // Its tools the owner allowed beyond the read-only ones come too: null is the read-only ones.
      servers.push({ name: p.name, source: p.source, config: p.config, allowed: p.allowed, ...(secret?.headers ? { headers: secret.headers } : {}), ...(secret?.own ? { own: secret.own } : {}) });
    }
    const skills = all.filter((p) => p.kind === "skill" && p.on && p.enabled).map((p) => ({ name: p.name, source: p.source as Carried["skills"][number]["source"] }));
    return { providers, switches: all.map((p) => ({ kind: p.kind, name: p.name, on: p.on })), servers, skills };
  }

  async function* rowEntries(bot: string): AsyncGenerator<Entry> {
    const out = (table: Table, list: Row[]) => ({ name: `rows/${table}`, data: JSON.stringify(list) });
    yield out("profiles", (await rows(sql`select to_jsonb(p) as row from profiles p where id = ${bot}`)).map((r) => ({ ...r, moved_at: null, pinned_at: null, position: null })));
    yield out("pills", await rows(sql`select to_jsonb(p) as row from pills p where profile_id = ${bot} order by id`));
    for (let after = 0; ; ) {
      const list = await rows(sql`select to_jsonb(m) - 'tsv' as row from messages m where profile_id = ${bot} and id > ${after} order by id limit ${page}`);
      if (!list.length) break;
      yield out("messages", list);
      after = Number(list.at(-1)!.id);
    }
    // The team memories it saved come as its own.
    for (let after = 0; ; ) {
      const list = await rows(sql`select to_jsonb(m) - 'tsv' - 'key' as row from memories m where (profile_id = ${bot} or (profile_id is null and by_bot = ${bot})) and id > ${after} order by id limit ${page}`);
      if (!list.length) break;
      yield out("memories", list.map((r) => ({ ...r, profile_id: bot, by_bot: null })));
      after = Number(list.at(-1)!.id);
    }
    for (const table of ["sent", "own_chats", "plugin_sessions", "session_titles", "library_tags"] as const)
      yield out(table, await rows(sql`select to_jsonb(t) as row from ${sql(table)} t where profile_id = ${bot}`));
  }

  // What a bot's file would hold: its chats, messages, memories, and library items with their bytes.
  async function countsOf(id: string): Promise<MoveCounts> {
    const runs = await runsOf(id);
    const [row] = await sql<Omit<MoveCounts, "chats">[]>`select
      (select count(*)::int from messages where profile_id = ${id}) as messages,
      (select count(*)::int from memories where profile_id = ${id} or (profile_id is null and by_bot = ${id})) as memories,
      (select count(*)::int from library l where exists (select 1 from library_tags t where t.item_id = l.id and t.profile_id = ${id})) as items,
      (select coalesce(sum(size), 0)::float8 from library l where exists (select 1 from library_tags t where t.item_id = l.id and t.profile_id = ${id})) as bytes`;
    return { chats: runs.length, ...row };
  }

  // ---- Export ----

  async function exportBot(id: string, passphrase: unknown, progress: MoveProgress = () => {}) {
    checkPassphrase(passphrase);
    const profile = (await deps.getProfile(id)) ?? fail(404, "profile not found");
    if (profile.movedAt) fail(409, `${profile.name} moved to another fxbot already. Bring it back first to export it again.`);
    if (deps.leaving.has(id)) fail(409, `${profile.name} is being exported already.`);
    deps.leaving.add(id);
    await mkdir(dir, { recursive: true });
    await sweep();
    const file = newFile();
    const path = pathOf(file);
    try {
      await deps.stopTurns(id);
      progress({ step: "plugins" });
      const plugins = await deps.plugins.exported(id);
      const runs = await runsOf(id);
      const carried = await carriedOf(profile);
      const items = await sql<{ id: string }[]>`select l.id from library l where exists (select 1 from library_tags t where t.item_id = l.id and t.profile_id = ${id}) order by l.id`;
      const manifest: Manifest = {
        format,
        ...(await level()),
        bot: { id, name: profile.name },
        made: new Date().toISOString(),
        counts: await countsOf(id),
        plugins: await Promise.all(
          plugins.map(async ({ name, parts }) => ({
            name,
            ...((await deps.plugins.level(name)) ?? { version: "", migration: null }),
            parts: Object.entries(parts).map(([part, value]) => ({ name: part, stream: typeof value === "function" })),
          })),
        ),
      };
      const entries = async function* (): AsyncGenerator<Entry> {
        yield { name: "manifest.json", data: JSON.stringify(manifest) };
        for (const { name, parts } of plugins) for (const [part, value] of Object.entries(parts)) if (typeof value !== "function") yield { name: `part/${name}/${part}`, data: JSON.stringify(value ?? null) };
        yield { name: "carried.json", data: JSON.stringify(carried) };
        let done = 0;
        for (const runId of runs) {
          progress({ step: "chats", done: done++, of: runs.length });
          for await (const part of streamsOf(world, runId)) yield { name: `run/${runId}`, data: serialize(part) };
          for await (const part of eventPages(world, runId)) yield { name: `run/${runId}`, data: serialize(part) };
        }
        done = 0;
        for (const item of items) {
          progress({ step: "library", done: done++, of: items.length });
          const [row] = await rows(sql`select to_jsonb(l) - 'tsv' - 'data' as row from library l where id = ${item.id}`);
          const [{ data }] = await sql<{ data: Buffer }[]>`select data from library where id = ${item.id}`;
          yield { name: `item/${item.id}`, data: JSON.stringify(row) };
          yield { name: `bytes/${item.id}`, data };
        }
        progress({ step: "records" });
        yield* rowEntries(id);
        for (const { name, parts } of plugins)
          for (const [part, value] of Object.entries(parts)) {
            if (typeof value !== "function") continue;
            progress({ step: name });
            const stream = (await (value as () => Promise<ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>>)()) as AsyncIterable<Uint8Array>;
            yield { name: `stream/${name}/${part}`, data: stream };
          }
      };
      const size = await writeMove(`${path}.part`, passphrase, entries());
      await rename(`${path}.part`, path);
      await sql`update profiles set moved_at = now() where id = ${id}`;
      deps.away.add(id);
      const name = `${profile.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "bot"}-${manifest.made.slice(0, 10)}.fxbot`;
      await writeFile(nameOf(file), name);
      progress({ step: "done" });
      return { file, size, name };
    } catch (error) {
      await rm(`${path}.part`, { force: true });
      throw error;
    } finally {
      deps.leaving.delete(id);
    }
  }

  // ---- Preview and import ----

  // The file's manifest, the plugins' JSON parts, and what it carries, read from the start, with the entry after them.
  async function opening(file: unknown, passphrase: unknown) {
    const path = pathOf(file);
    await stat(path).catch(() => fail(404, "That file isn't here. Files are kept for an hour."));
    const reading = await readMove(path, passphrase as string);
    const it = reading.entries[Symbol.asyncIterator]();
    const cursor = { current: undefined as ReadEntry | undefined };
    const next = async () => (cursor.current = (await it.next()).value as ReadEntry | undefined);
    try {
      await next();
      if (cursor.current?.name !== "manifest.json") fail(400, "This file has no manifest: it isn't a bot's file.");
      const manifest = await cursor.current!.json<Manifest>();
      if (manifest.format !== format) fail(400, "This file was made by a newer fxbot. Update this one first.");
      await next();
      const parts = new Map<string, Map<string, unknown>>();
      while (cursor.current?.name.startsWith("part/")) {
        const [, plugin, part] = cursor.current.name.split("/");
        (parts.get(plugin) ?? parts.set(plugin, new Map()).get(plugin)!).set(part, await cursor.current.json());
        await next();
      }
      if (cursor.current?.name !== "carried.json") fail(400, "The file is damaged: it has no list of what it carries.");
      const carried = await cursor.current!.json<Carried>();
      await next();
      return { manifest, parts, carried, cursor, next, close: () => reading.close() };
    } catch (error) {
      reading.close();
      throw error;
    }
  }

  async function previewOf(manifest: Manifest, parts: Map<string, Map<string, unknown>>, carried: Carried): Promise<MovePreview> {
    const here = await level();
    const blocks: string[] = [];
    const notes: string[] = [];
    if (manifest.fxbot !== here.fxbot || manifest.migration !== here.migration || manifest.world !== here.world)
      blocks.push(`This file is from fxbot ${manifest.fxbot}${manifest.fxbot === here.fxbot ? " with other migrations" : ""}, and this is ${here.fxbot}. Update both to the same release first.`);
    const existing = await deps.getProfile(manifest.bot.id);
    const replaces = Boolean(existing?.movedAt);
    if (existing && !replaces) blocks.push(`This fxbot has ${existing.name} already: it was imported here before. Delete it first to import it again.`);
    const all = await reached("");
    const providers = [];
    for (const p of carried.providers) {
      const [there] = await sql<{ id: string }[]>`select id from providers where id = ${p.record.id}`;
      providers.push({ id: p.record.id, name: p.record.name, kind: p.record.kind, here: Boolean(there), signIn: p.signIn });
    }
    const servers = carried.servers.map((s) => ({ name: s.name, here: all.some((p) => p.kind === "mcp" && sameServer(p, s)) }));
    const skills = carried.skills.map((s) => ({ name: s.name, here: all.some((p) => p.kind === "skill" && (p.source as { skill?: string }).skill === s.source.skill) }));
    const packages = carried.switches.filter((s) => s.kind === "package" && s.on && !all.some((p) => p.kind === "package" && p.name === s.name));
    if (packages.length) notes.push(`It had ${packages.map((p) => p.name).join(", ")} on, which ${packages.length > 1 ? "aren't" : "isn't"} added here. Add ${packages.length > 1 ? "them" : "it"} from Plugins to use ${packages.length > 1 ? "them" : "it"} again.`);
    for (const p of providers.filter((p) => p.signIn)) notes.push(`Sign in to ${p.name} again here, from Providers: sign-ins don't travel.`);
    const plugins: MovePreview["plugins"] = [];
    for (const plugin of manifest.plugins) {
      const level = await deps.plugins.level(plugin.name);
      let problem: string | undefined;
      if (!level) problem = `Add ${plugin.name} here first, or import without its part.`;
      else if (level.version !== plugin.version || level.migration !== plugin.migration)
        problem = `${plugin.name} is ${level.version} here and ${plugin.version} there. Update one so both run the same version, or import without its part.`;
      else if (!blocks.length) {
        const problems: string[] = [];
        const own = parts.get(plugin.name) ?? new Map();
        await deps.plugins.imported(plugin.name, {
          bot: manifest.bot.id,
          parts: Object.fromEntries(plugin.parts.map((p) => [p.name, async () => (p.stream ? fail(400, "A stream can't be read in a preview.") : own.get(p.name))])),
          memories: new Map(),
          messages: new Map(),
          preview: true,
          problems,
          notes,
        });
        if (problems.length) problem = problems.join(" ");
      }
      plugins.push({ name: plugin.name, ...(problem ? { problem } : {}), parts: plugin.parts.map((p) => p.name) });
    }
    return { bot: manifest.bot, made: manifest.made, fxbot: manifest.fxbot, counts: manifest.counts, blocks, replaces, providers, servers, skills, plugins, notes };
  }

  const sameServer = (p: PluginRef, s: Carried["servers"][number]) => {
    const a = p.source as { registry?: string; url?: string };
    const b = s.source as { registry?: string; url?: string };
    return a.registry ? a.registry === b.registry : (p.config as { url?: string }).url === (s.config as { url?: string }).url;
  };

  async function preview(file: unknown, passphrase: unknown) {
    const open = await opening(file, passphrase);
    try {
      return await previewOf(open.manifest, open.parts, open.carried);
    } finally {
      open.close();
    }
  }

  async function importBot(file: unknown, passphrase: unknown, options: { leaveOut?: unknown } = {}, progress: MoveProgress = () => {}) {
    const leaveOut = Array.isArray(options.leaveOut) ? options.leaveOut.filter((n): n is string => typeof n === "string") : [];
    const open = await opening(file, passphrase);
    const { manifest, parts, carried, cursor, next } = open;
    const bot = manifest.bot.id;
    const made = { runs: [] as string[], items: [] as string[], aliases: [] as string[], providers: [] as string[], profile: false, servers: [] as string[], skills: [] as string[] };
    const notes: string[] = [];
    try {
      const look = await previewOf(manifest, parts, carried);
      if (look.blocks.length) fail(409, look.blocks.join(" "));
      const stopped = look.plugins.filter((p) => p.problem && !leaveOut.includes(p.name));
      if (stopped.length) fail(409, stopped.map((p) => p.problem).join(" "));
      if (look.replaces) await deps.removeProfile(bot);
      notes.push(...look.notes);
      try {
        // Its chats, through the World, each page of a run in an entry of its own.
        let done = 0;
        while (cursor.current?.name.startsWith("run/")) {
          const runId = cursor.current.name.slice(4);
          progress({ step: "chats", done: done++, of: manifest.counts.chats });
          made.runs.push(runId);
          await writeRun(sql, world, runId, (async function* (): AsyncGenerator<RunPart> {
            while (cursor.current?.name === `run/${runId}`) {
              yield deserialize(await cursor.current.bytes()) as RunPart;
              await next();
            }
          })());
        }
        // Its library: bytes held here already keep their item, and the old id becomes another name for it.
        const items = new Map<string, string>();
        done = 0;
        while (cursor.current?.name.startsWith("item/")) {
          progress({ step: "library", done: done++, of: manifest.counts.items });
          const row = await cursor.current.json<Row & { id: string; sha256: string }>();
          await next();
          if (cursor.current?.name !== `bytes/${row.id}`) fail(400, "The file is damaged: an item has no bytes.");
          const data = await cursor.current!.bytes();
          await next();
          const [there] = await sql<{ id: string }[]>`select id from library where sha256 = ${row.sha256}`;
          if (there) {
            items.set(row.id, there.id);
            if (there.id !== row.id && (await sql`insert into library_ids (id, item_id) values (${row.id}, ${there.id}) on conflict do nothing returning id`).length) made.aliases.push(row.id);
            continue;
          }
          const [taken] = await sql<{ id: string }[]>`select id from library where id = ${row.id} union select id from library_ids where id = ${row.id}`;
          const id = taken ? randomBytes(6).toString("hex") : row.id;
          await sql.begin(async (t) => {
            const tx = t as unknown as Sql;
            const have = await columns("library");
            const fields = Object.fromEntries(Object.entries({ ...row, id, data }).filter(([c]) => have.has(c)));
            await tx`insert into library ${tx(fields)}`;
            if (id !== row.id) await tx`insert into library_ids (id, item_id) values (${row.id}, ${id})`;
          });
          items.set(row.id, id);
          made.items.push(id);
          if (id !== row.id) made.aliases.push(row.id);
        }
        // Its providers, under the ids its chats name. One here by that id is the same provider, and stays as it is.
        for (const p of carried.providers) {
          if ((await sql`select 1 from providers where id = ${p.record.id}`).length) continue;
          await deps.providers.adopt(p.record, p.held);
          made.providers.push(p.record.id);
        }
        // Its rows, in one transaction, with new ids where Postgres counts them.
        progress({ step: "records" });
        const memories = new Map<number, number>();
        const messages = new Map<number, number>();
        const pills = new Map<number, number>();
        let reads: string[] = [];
        const pill = (id: unknown) => (typeof id === "string" && /^pill-\d+$/.test(id) ? `pill-${pills.get(Number(id.slice(5))) ?? id.slice(5)}` : id);
        await sql.begin(async (t) => {
          const tx = t as unknown as Sql;
          const fresh = async (sequenceOf: string, n: number) =>
            (await tx<{ id: string }[]>`select nextval(pg_get_serial_sequence(${sequenceOf}, 'id'))::text as id from generate_series(1, ${n})`).map((r) => Number(r.id));
          while (cursor.current?.name.startsWith("rows/")) {
            const table = cursor.current.name.slice(5) as Table;
            if (!tables.includes(table)) fail(400, `The file is damaged: it has rows for ${table}.`);
            let list = await cursor.current.json<Row[]>();
            await next();
            if (!list.length) continue;
            // The bots it reads, if it's private, are read here only when they're here by the same ids (below). A file
            // made before reads was a list has one id, or none.
            if (table === "profiles")
              (reads = (Array.isArray(list[0].reads) ? list[0].reads : [list[0].reads]).filter((id): id is string => typeof id === "string")),
                (list = list.map((r) => ({ ...r, id: bot, moved_at: null, pinned_at: null, position: null, reads: [] })));
            if (table === "pills" || table === "messages" || table === "memories") {
              const ids = await fresh(table, list.length);
              const map = table === "pills" ? pills : table === "messages" ? messages : memories;
              list = list.map((r, i) => (map.set(Number(r.id), ids[i]), { ...r, id: ids[i] }));
            }
            if (table === "messages" || table === "sent") list = list.map((r) => ({ ...r, message_id: pill(r.message_id) }));
            if (table === "memories") list = list.map((r) => ({ ...r, message_id: r.message_id == null ? null : (messages.get(Number(r.message_id)) ?? null) }));
            if (table === "session_titles") list = list.map((r) => ({ ...r, through: messages.get(Number(r.through)) ?? 0 }));
            if (table === "library_tags") list = list.map((r) => ({ ...r, item_id: items.get(String(r.item_id)) ?? r.item_id }));
            for (let at = 0; at < list.length; at += page) await put(tx, table, list.slice(at, at + page));
            if (table === "profiles") made.profile = true;
          }
        });
        if (!made.profile) fail(400, "The file is damaged: it has no bot.");
        if (reads.length) await sql`update profiles set reads = array(select id from profiles where id = any(${reads}) and id <> ${bot} order by id) where id = ${bot} and private`;
        // Its switches, for what's here, then the MCP servers and skills it had that aren't, as the owner adds them.
        const all = await reached("");
        for (const s of carried.switches) {
          const p = all.find((p) => p.kind === s.kind && p.name === s.name);
          if (p) await deps.forBot(p.kind, bot, p.id, s.on).catch(() => {});
        }
        for (const s of carried.servers) {
          if (all.some((p) => p.kind === "mcp" && sameServer(p, s))) continue;
          try {
            const source = s.source as { registry?: string; version?: string; from?: string };
            const config = s.config as { url: string; transport: string; headers: string[]; allowLocal: boolean };
            const ref = source.registry
              ? { registry: source.registry, version: source.version, from: source.from, allowLocal: config.allowLocal }
              : { url: config.url, transport: config.transport, headers: config.headers, allowLocal: config.allowLocal };
            const { id } = await deps.servers.add(ref, (await deps.servers.preview(ref)).hash);
            made.servers.push(id);
            if (s.headers || s.own) await deps.servers.setSecrets(id, { ...(s.headers ? { headers: s.headers } : {}), ...(s.own ? { clientId: s.own.client_id, clientSecret: s.own.client_secret } : {}) });
            await deps.servers.change(id, { bots: "each", ...(s.allowed ? { allowed: s.allowed } : {}) });
            await deps.forBot("mcp", bot, id, true);
          } catch (error) {
            notes.push(`Couldn't add the MCP server ${s.name}: ${(error as Error).message}`);
          }
        }
        for (const s of carried.skills) {
          if (all.some((p) => p.kind === "skill" && (p.source as { skill?: string }).skill === s.source.skill)) continue;
          try {
            const ref = { skill: s.source.skill, ...(s.source.from ? { from: s.source.from } : {}) };
            const page = await deps.skills.preview(ref);
            if (page.error) throw new Error(page.error);
            const { id } = await deps.skills.add(ref, page.hash);
            made.skills.push(id);
            await deps.skills.change(id, { bots: "each" });
            await deps.forBot("skill", bot, id, true);
          } catch (error) {
            notes.push(`Couldn't add the skill ${s.name}: ${(error as Error).message}`);
          }
        }
        // The plugins, each with its own parts. A stream part is read from the file where it is, so one left out, or
        // left unread, is skipped.
        for (const plugin of manifest.plugins) {
          if (leaveOut.includes(plugin.name)) continue;
          progress({ step: plugin.name });
          const own = parts.get(plugin.name) ?? new Map();
          const stream = async (part: string) => {
            while (cursor.current && cursor.current.name !== `stream/${plugin.name}/${part}`) {
              await cursor.current.skip();
              await next();
            }
            if (!cursor.current) fail(400, `The file ends before ${plugin.name}'s ${part}.`);
            // The file moves on only when another part is asked for, after this one is read.
            return Readable.toWeb(Readable.from(cursor.current!.chunks)) as ReadableStream<Uint8Array>;
          };
          await deps.plugins.imported(plugin.name, {
            bot,
            parts: Object.fromEntries(plugin.parts.map((p) => [p.name, () => (p.stream ? stream(p.name) : Promise.resolve(own.get(p.name)))])),
            memories,
            messages,
            problems: [],
            notes: [],
          });
        }
      } catch (error) {
        await undo(bot, made);
        throw error;
      }
      progress({ step: "done" });
      await rm(pathOf(file), { force: true });
      return { bot, notes };
    } finally {
      open.close();
    }
  }

  // What a failed import made goes. Plugins' rows stay, harmless, and a second import replaces them.
  async function undo(bot: string, made: { runs: string[]; items: string[]; aliases: string[]; providers: string[]; profile: boolean; servers: string[]; skills: string[] }) {
    const quietly = async (run: () => Promise<unknown>) => void (await run().catch((error: Error) => console.error(`Undoing an import: ${error.message}`)));
    if (made.profile) await quietly(() => sql`delete from profiles where id = ${bot}`);
    // A bot it replaced is gone with it, so the bots that read that one stop reading it.
    await quietly(() => sql`update profiles set reads = array_remove(reads, ${bot}) where ${bot} = any(reads) and not exists (select 1 from profiles where id = ${bot})`);
    for (const runId of made.runs) await quietly(() => forget(sql, runId));
    await quietly(() => sql`delete from library_ids where id = any(${made.aliases})`);
    // The bot's tags outlive it, with no bot: an item the import made goes unless another bot has it since.
    await quietly(() => sql`delete from library l where id = any(${made.items}) and not exists (select 1 from library_tags t where t.item_id = l.id and t.profile_id is not null)`);
    for (const id of made.providers) await quietly(() => deps.providers.remove(id, async () => {}));
    for (const id of made.servers) await quietly(() => deps.servers.remove(id));
    for (const id of made.skills) await quietly(() => deps.skills.remove(id));
  }

  return {
    counts: async (id: string) => ((await deps.getProfile(id)) ?? fail(404, "profile not found")) && countsOf(id),
    export: exportBot,
    preview,
    import: importBot,
    // A file the page or the command sends, to preview and import. Answers its id.
    async upload(body: AsyncIterable<Uint8Array>) {
      await mkdir(dir, { recursive: true });
      await sweep();
      const file = newFile();
      const path = pathOf(file);
      try {
        await pipeline(body, createWriteStream(`${path}.part`, { mode: 0o600 }));
        await rename(`${path}.part`, path);
      } catch (error) {
        await rm(`${path}.part`, { force: true });
        throw error;
      }
      return { file, size: (await stat(path)).size };
    },
    // An export's file, to download once.
    async download(file: unknown) {
      const path = pathOf(file);
      const size = await stat(path).then((s) => s.size, () => fail(404, "That file isn't here. Files are kept for an hour."));
      return { path, size, name: await readFile(nameOf(file as string), "utf8").catch(() => "bot.fxbot") };
    },
    async remove(file: unknown) {
      await rm(pathOf(file), { force: true });
      await rm(nameOf(file as string), { force: true });
    },
  };
}

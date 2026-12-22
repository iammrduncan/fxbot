import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { migrate, type MigrateOptions } from "./migrate.ts";
import { maxPinned, type Fields, type Profile, type Sent, type Settings } from "./types.ts";

// The settings the settings row keeps itself. Memory search's are embeddings.ts's.
type Kept = "defaultProvider" | "defaultProfile" | "unvetted" | "timeZone" | "turnsAtOnce" | "onboarded" | "onboardingStep" | "idleCompactMinutes" | "idleCompactTokens" | "compactProvider" | "compactModel";

export const isId = (id: string) => /^[0-9a-f]{12}$/.test(id);
export const newId = () => randomBytes(6).toString("hex");

export type Sql = postgres.Sql;
export type ProviderRecord = {
  id: string;
  kind: string;
  name: string;
  baseUrl: string | null;
  model: string;
  contextWindow: number | null;
  teamId: string | null;
  fields: Record<string, string>;
  modelIds: string[] | null;
};
export type PluginRecord<Config = unknown> = {
  id: string;
  kind: string;
  name: string;
  source: unknown;
  config: Config;
  approvedHash: string;
  enabled: boolean;
  bots: "all" | "each";
  allowed: string[] | null;
  status: string | null;
};
// A profile as stored. Whether its bot is busy or waiting is known only to the running process.
export type StoredProfile = Omit<Profile, "busy" | "waiting">;

// Every record fxbot owns, in tables its migrations make (migrate.ts). libfx's sessions are beside them (sessions.ts).
// Each change is one statement or one transaction, so concurrent requests cannot interleave a read-modify-write.
export async function createStore({
  databaseUrl,
  dataDir,
  backupsDir,
  backupBeforeMigrate,
  maxConnections,
}: MigrateOptions & { maxConnections?: number }) {
  // Column names convert between snake_case and camelCase. Values do not, so stored JSON comes back as it went in.
  const sql = postgres(databaseUrl, {
    ...(maxConnections ? { max: maxConnections } : {}),
    onnotice: () => {},
    transform: { column: { from: postgres.toCamel, to: postgres.fromCamel } },
  });
  const backedUp = await migrate(sql, { databaseUrl, dataDir, backupsDir, backupBeforeMigrate }).catch(async (error) => {
    await sql.end();
    throw error;
  });
  const one = <T>(rows: readonly T[]) => rows[0] ?? null;
  const profile = (rows: readonly StoredProfile[]) => one(rows);
  const columns = sql`id, name, instructions, coalesce(provider, '') as provider, model, effort, shape, color, mood, head, face, outfit, tint, session_id, handoff, preview, pinned_at is not null as pinned,
    exists (select 1 from settings where default_profile = profiles.id) as is_default, team_memories, moved_at::text as moved_at, private, reads`;

  return {
    sql,
    // Whether this start backed up before migrating.
    backedUp,
    profiles: {
      // Pinned bots first, then the rest, each in the owner's order, and those without one in the order they were pinned,
      // or by name.
      list: async (): Promise<StoredProfile[]> => sql<StoredProfile[]>`select ${columns} from profiles order by pinned_at is null, position nulls last, pinned_at, lower(name), id`,
      get: async (id: string) => profile(await sql<StoredProfile[]>`select ${columns} from profiles where id = ${id}`),
      create: async (fields: Fields) =>
        profile(await sql<StoredProfile[]>`insert into profiles (id, name, instructions, provider, model, effort, shape, color, mood, head, face, outfit, tint, pinned_at)
          values (${newId()}, ${fields.name}, ${fields.instructions}, ${fields.provider || null}, ${fields.model}, ${fields.effort}, ${fields.shape}, ${fields.color}, ${fields.mood}, ${fields.head}, ${fields.face}, ${fields.outfit}, ${fields.tint},
            case when exists (select 1 from profiles) then null else now() end)
          returning ${columns}`)!,
      update: async (id: string, fields: Partial<Fields & { sessionId: string | null; handoff: string | null; preview: string; teamMemories: boolean; private: boolean; reads: string[] }>) => {
        const values = { ...fields, ...(fields.provider === undefined ? {} : { provider: fields.provider || null }) };
        // A body with nothing fxbot reads changes nothing.
        if (!Object.keys(values).length) return profile(await sql<StoredProfile[]>`select ${columns} from profiles where id = ${id}`);
        return profile(await sql<StoredProfile[]>`update profiles set ${sql(values)} where id = ${id} returning ${columns}`);
      },
      // A concurrent first send keeps the id already saved.
      claimSession: async (id: string, sessionId: string) =>
        profile(await sql<StoredProfile[]>`update profiles set session_id = coalesce(session_id, ${sessionId}) where id = ${id} returning ${columns}`),
      // A pinned bot keeps its place. A new pin needs a free one of the `maxPinned`, checked in the same statement. A bot
      // that's pinned or unpinned goes to the end of its group, leaving its place in the other.
      pin: async (id: string, pinned: boolean) =>
        pinned
          ? (await sql`update profiles set position = case when pinned_at is null then null else position end, pinned_at = coalesce(pinned_at, now()) where id = ${id}
              and (pinned_at is not null or (select count(*) from profiles where pinned_at is not null) < ${maxPinned}) returning id`).length > 0
          : (await sql`update profiles set position = case when pinned_at is null then position else null end, pinned_at = null where id = ${id}`, true),
      // The owner's order for the bots given, from 1. The others keep theirs.
      order: async (ids: string[]) => void (await sql`update profiles set position = x.n from unnest(${ids}::text[]) with ordinality as x(id, n) where profiles.id = x.id`),
      // The bots that read it stop reading it, unless it's `replaced` by a copy of itself with the same id, as a bot
      // moved back is.
      remove: async (id: string, replaced = false) =>
        void (await sql.begin(async (tx) => {
          if (!replaced) await tx`update profiles set reads = array_remove(reads, ${id}) where ${id} = any(reads)`;
          await tx`delete from profiles where id = ${id}`;
        })),
      usingProvider: async (provider: string) => Number((await sql`select count(*) from profiles where provider = ${provider}`)[0].count),
    },
    // The default provider and bot. Memory search's fields are embeddings.ts's.
    settings: {
      // A summary model whose provider was removed is gone with it: each bot's own writes the summary.
      get: async (): Promise<Pick<Settings, Kept>> => {
        const row = one(await sql<{ defaultProvider: string | null; defaultProfile: string | null; unvetted: boolean; timeZone: string | null; turnsAtOnce: number; onboardingStep: string | null; onboardedAt: Date | null; idleCompactMinutes: number; idleCompactTokens: number; compactProvider: string | null; compactModel: string }[]>`
          select default_provider, default_profile, unvetted, time_zone, turns_at_once, onboarding_step, onboarded_at, idle_compact_minutes, idle_compact_tokens, compact_provider, compact_model from settings`);
        return {
          defaultProvider: row?.defaultProvider ?? "",
          defaultProfile: row?.defaultProfile ?? "",
          unvetted: row?.unvetted ?? false,
          timeZone: row?.timeZone ?? "",
          turnsAtOnce: row?.turnsAtOnce ?? 32,
          onboarded: Boolean(row?.onboardedAt),
          onboardingStep: row?.onboardingStep ?? "",
          idleCompactMinutes: row?.idleCompactMinutes ?? 30,
          idleCompactTokens: row?.idleCompactTokens ?? 30_000,
          compactProvider: row?.compactProvider ?? "",
          compactModel: row?.compactProvider ? row.compactModel : "",
        };
      },
      save: async (fields: Partial<Pick<Settings, Kept>>) => {
        const values = {
          ...(fields.defaultProvider !== undefined ? { defaultProvider: fields.defaultProvider || null } : {}),
          ...(fields.defaultProfile !== undefined ? { defaultProfile: fields.defaultProfile || null } : {}),
          ...(fields.unvetted !== undefined ? { unvetted: fields.unvetted } : {}),
          ...(fields.timeZone !== undefined ? { timeZone: fields.timeZone || null } : {}),
          ...(fields.turnsAtOnce !== undefined ? { turnsAtOnce: fields.turnsAtOnce } : {}),
          ...(fields.onboardingStep !== undefined ? { onboardingStep: fields.onboardingStep || null } : {}),
          ...(fields.idleCompactMinutes !== undefined ? { idleCompactMinutes: fields.idleCompactMinutes } : {}),
          ...(fields.idleCompactTokens !== undefined ? { idleCompactTokens: fields.idleCompactTokens } : {}),
          ...(fields.compactProvider !== undefined ? { compactProvider: fields.compactProvider || null } : {}),
          ...(fields.compactModel !== undefined ? { compactModel: fields.compactModel } : {}),
          ...(fields.onboarded ? { onboardedAt: new Date() } : {}),
        };
        await sql`insert into settings ${sql({ id: 1, ...values })} on conflict (id) do update set ${sql(values)}`;
      },
      clearDefaultProvider: async (id: string) => void (await sql`update settings set default_provider = null where default_provider = ${id}`),
    },
    providers: {
      list: async () => sql<ProviderRecord[]>`select id, kind, name, base_url, model, context_window, team_id, fields, model_ids from providers order by created_at, id`,
      get: async (id: string) => one(await sql<ProviderRecord[]>`select id, kind, name, base_url, model, context_window, team_id, fields, model_ids from providers where id = ${id}`),
      save: async (record: ProviderRecord, tx: Sql = sql) => {
        await tx`insert into providers (id, kind, name, base_url, model, context_window, team_id, fields, model_ids)
          values (${record.id}, ${record.kind}, ${record.name}, ${record.baseUrl}, ${record.model}, ${record.contextWindow}, ${record.teamId}, ${tx.json(record.fields ?? {})}, ${record.modelIds?.length ? tx.array(record.modelIds) : null})
          on conflict (id) do update set kind = excluded.kind, name = excluded.name, base_url = excluded.base_url, model = excluded.model,
          context_window = excluded.context_window, team_id = excluded.team_id, fields = excluded.fields, model_ids = excluded.model_ids`;
        return record;
      },
      update: async (record: ProviderRecord, tx: Sql = sql) =>
        (await tx`update providers set kind = ${record.kind}, name = ${record.name}, base_url = ${record.baseUrl}, model = ${record.model}, context_window = ${record.contextWindow}, team_id = ${record.teamId},
          fields = ${tx.json(record.fields ?? {})}, model_ids = ${record.modelIds?.length ? tx.array(record.modelIds) : null} where id = ${record.id} returning id`).length > 0,
      remove: async (id: string) => void (await sql`delete from providers where id = ${id}`),
    },
    plugins: {
      list: async () => sql<PluginRecord[]>`select id, kind, name, source, config, approved_hash, enabled, bots, allowed, status from plugins order by created_at, id`,
      create: async (r: PluginRecord) =>
        void (await sql`insert into plugins (id, kind, name, source, config, approved_hash, enabled, bots, allowed, status)
          values (${r.id}, ${r.kind}, ${r.name}, ${sql.json(r.source as postgres.JSONValue)}, ${sql.json(r.config as postgres.JSONValue)}, ${r.approvedHash}, ${r.enabled}, ${r.bots}, ${r.allowed && sql.json(r.allowed)}, ${r.status})`),
      update: async (id: string, fields: Partial<Pick<PluginRecord, "config" | "enabled" | "bots" | "allowed" | "status" | "source" | "approvedHash">>) => {
        const { config, allowed, source, ...rest } = fields;
        const values = {
          ...rest,
          ...(config === undefined ? {} : { config: sql.json(config as postgres.JSONValue) }),
          ...(allowed ? { allowed: sql.json(allowed) } : {}),
          ...(source === undefined ? {} : { source: sql.json(source as postgres.JSONValue) }),
        };
        if (Object.keys(values).length) await sql`update plugins set ${sql(values)} where id = ${id}`;
      },
      remove: async (id: string) => void (await sql`delete from plugins where id = ${id}`),
      // Each bot's own switch for a plugin, on or off (botSwitches).
      switches: async () => sql<{ profileId: string; pluginId: string; enabled: boolean }[]>`select profile_id, plugin_id, enabled from profile_plugins`,
      // A bot's switch, or with null none, so the bot follows the plugin's `bots`.
      forBot: async (profileId: string, pluginId: string, enabled: boolean | null) =>
        void (enabled === null
          ? await sql`delete from profile_plugins where profile_id = ${profileId} and plugin_id = ${pluginId}`
          : await sql`insert into profile_plugins values (${profileId}, ${pluginId}, ${enabled})
              on conflict (profile_id, plugin_id) do update set enabled = excluded.enabled`),
    },
    sent: {
      get: async (id: string, messageId: string): Promise<Sent | null> =>
        one(await sql<Sent[]>`select input, files, plugin, via from sent where profile_id = ${id} and message_id = ${messageId}`),
      save: async (id: string, messageId: string, { input, files, plugin = null, via = null }: Sent) =>
        void (await sql`insert into sent (profile_id, message_id, input, files, plugin, via) values (${id}, ${messageId}, ${input}, ${sql.json(files)}, ${plugin}, ${via})
          on conflict do nothing`),
      // The messages plugins sent, whose turn_start lines name them.
      byPlugins: async () => sql<{ profileId: string; messageId: string }[]>`select profile_id, message_id from sent where plugin is not null`,
    },
    close: () => sql.end({ timeout: 5 }),
  };
}

export type Store = Awaited<ReturnType<typeof createStore>>;

// Each bot's own switch for each plugin, read once and kept as it changes. A bot without one follows the plugin's
// `bots`: "all" reaches it, and "each" doesn't. A switch that says the same as `bots` is dropped, so going from "all" to
// "each" and back keeps both the bots switched off from all and those switched on for each. Packages, servers, and skills
// each keep their own.
export async function botSwitches(store: Store) {
  const by = new Map<string, Map<string, boolean>>();
  const of = (pluginId: string) => by.get(pluginId) ?? by.set(pluginId, new Map()).get(pluginId)!;
  for (const { profileId, pluginId, enabled } of await store.plugins.switches()) of(pluginId).set(profileId, enabled);
  const switched = (pluginId: string, on: boolean) => [...(by.get(pluginId) ?? [])].flatMap(([bot, value]) => (value === on ? [bot] : []));
  return {
    reaches: (pluginId: string, bots: "all" | "each", bot: string) => by.get(pluginId)?.get(bot) ?? bots === "all",
    on: (pluginId: string) => switched(pluginId, true),
    off: (pluginId: string) => switched(pluginId, false),
    async set(profileId: string, pluginId: string, bots: "all" | "each", enabled: boolean) {
      const own = enabled === (bots === "all") ? null : enabled;
      await store.plugins.forBot(profileId, pluginId, own);
      if (own === null) by.get(pluginId)?.delete(profileId);
      else of(pluginId).set(profileId, own);
    },
    forget: (pluginId: string) => void by.delete(pluginId),
  };
}

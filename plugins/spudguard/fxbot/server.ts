import { createCipheriv, randomBytes } from "node:crypto";
import type { PackagePlugin, PluginApi } from "@fxbot/sdk";
import { actions, run, type Result } from "./bridge.ts";
import { request, tools } from "./tools.ts";
import { watch } from "./watch.ts";

const nameOf = (command: string) => command.replaceAll("-", "_");
const protectedTools = new Set(actions.map((command) => `spudguard_${nameOf(command)}`));
const denied = "This request needs advisory mode and Permissions enabled for this bot.";
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

// fx.need alone says nothing about this bot's switch. fxbot's own plugin list reports
// the same on/off lists its tool.before dispatcher uses. Never call a card's answer API.
async function permissionsOn(fx: PluginApi, bot: string) {
  if (fx.settings.mode !== "advisory" || !fx.need("permissions") || !fx.bots.on(bot)) return false;
  try {
    const response = await fetch(`${fx.localUrl}/api/plugins`, { signal: AbortSignal.any([fx.signal, AbortSignal.timeout(3000)]), redirect: "error" });
    if (!response.ok) return false;
    const list = await response.json() as PackagePlugin[];
    const plugin = list.find((item) => item.kind === "package" && item.name === "permissions");
    return plugin?.enabled === true && plugin.parts.hooks.includes("tool.before") &&
      (plugin.bots === "all" ? !plugin.off.includes(bot) : plugin.bots === "each" && plugin.on.includes(bot));
  } catch {
    return false;
  }
}

// Bind the call to the same settings and Permissions instance while the owner considers a card.
function guard(fx: PluginApi) {
  let revision = 0;
  const pending = new WeakMap<object, { revision: number; permissions: object; bot: string; tool: string }>();
  fx.on("settings", () => revision++);
  fx.on("tool.before", async ({ tool, bot, safe }) => {
    if (!protectedTools.has(tool)) return;
    const permissions = fx.need("permissions");
    const version = revision;
    if (safe || !permissions || !(await permissionsOn(fx, bot))) return { block: denied };
    return { wait: async ({ input }: { input: unknown }) => {
      if (!input || typeof input !== "object") return { block: denied };
      pending.set(input, { revision: version, permissions, bot, tool });
    } };
  });
  return async (input: object, bot: string, command: string) => {
    const seen = pending.get(input);
    pending.delete(input);
    if (!seen || seen.bot !== bot || seen.tool !== `spudguard_${nameOf(command)}` || !(await permissionsOn(fx, bot)) ||
        seen.permissions !== fx.need("permissions") || seen.revision !== revision) throw new Error(denied);
  };
}

async function cache(fx: PluginApi, { data, demo }: Result) {
  const counts: Record<string, number> = {};
  for (const key of ["online", "stale", "blackbox_recording", "recording_gaps"]) {
    const n = data[key];
    if (typeof n === "number" && Number.isSafeInteger(n) && n >= 0) counts[key] = n;
  }
  await fx.sql`insert into snapshots (demo, counts) values (${demo}, ${fx.sql.json(counts)})
    on conflict (demo) do update set counts = excluded.counts, seen_at = now()`;
}

async function saveDraft(fx: PluginApi, key: Buffer, bot: string, result: Result) {
  if (result.data.applied !== false) throw new Error("Missing draft confirmation.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(JSON.stringify([bot, result.demo, result.command])));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(result)), cipher.final()]);
  const sealed = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
  await fx.sql.begin(async (sql) => {
    await sql`delete from advisory_notes where created_at < now() - interval '30 days'`;
    await sql`insert into advisory_notes (demo, bot, kind, sealed) values (${result.demo}, ${bot}, ${result.command}, ${sealed})`;
  });
}

function answer(result: Result) {
  // libfx limits a tool result to 64 KiB. Never pass off a truncated dossier as complete.
  const text = JSON.stringify(result);
  if (Buffer.byteLength(text) > 63 * 1024) throw new Error("This result is too large for chat. Narrow the case list or open SpudGuard.");
  return text;
}

export default async function setup(fx: PluginApi) {
  const check = guard(fx);
  const saved = await fx.secrets.get("draft-key");
  const key = saved ? Buffer.from(saved, "base64") : randomBytes(32);
  if (!saved) await fx.secrets.set("draft-key", key.toString("base64"));

  for (const tool of tools) {
    const { command, description, properties = {}, required = [] } = tool;
    const safe = !actions.includes(command);
    fx.tool({
      name: nameOf(command),
      description,
      inputSchema: { type: "object", properties, required, additionalProperties: false },
      safe,
      idempotent: safe,
      offered: (chat) => chat === "own" && (safe || (fx.settings.mode === "advisory" && !!fx.need("permissions"))),
      async execute(input, call) {
        const args = request(tool, input);
        if (!safe) await check(input, call.bot, command);
        const result = await run(fx, args, call.signal);
        if (command === "overview") await cache(fx, result).catch(() => fx.log("Couldn't cache the latest fleet counts."));
        if (command === "advisory-note" || command === "propose-window") {
          await saveDraft(fx, key, call.bot, result).catch(() => { throw new Error("Couldn't save the draft in fxbot."); });
        }
        return answer(result);
      },
    });
  }

  // Read-only routes. No arbitrary command, body, path or argument list can cross this boundary.
  for (const command of ["status", "overview", "cases", "case-detail", "sensors", "blackbox-storage", "brief", "playbooks", "resources", "render-resource-dropin"]) {
    const tool = tools.find((item) => item.command === command)!;
    fx.route("GET", command === "case-detail" ? "/case-detail/:id" : `/${command}`, async (req, { id }) => {
      const options = new URL(req.url).searchParams;
      const fields = command === "case-detail" ? { case_id: id }
        : command === "cases" ? { limit: 100, ...(options.has("severity") ? { severity: options.get("severity") } : {}) }
        : command === "render-resource-dropin" ? Object.fromEntries([...options].map(([key, value]) => [key, /^\d{1,8}$/.test(value) ? Number(value) : null]))
        : {};
      let args;
      try {
        args = request(tool, fields);
      } catch {
        return json({ error: "Check the case, filter or resource limits.", execution_authority: "none" }, 400);
      }
      try {
        const result = await run(fx, args, req.signal);
        if (command === "overview") await cache(fx, result).catch(() => fx.log("Couldn't cache the latest fleet counts."));
        return json(result);
      } catch {
        return json({ error: "Unavailable. Check the helper, connection and data source.", execution_authority: "none" }, 503);
      }
    });
  }

  return watch(fx);
}

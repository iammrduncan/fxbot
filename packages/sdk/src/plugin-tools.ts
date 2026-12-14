import { randomUUID } from "node:crypto";
import type { FxAgentTool } from "libfx";
import type { createRegistry } from "./registry.ts";
import { pluginReaches, type Plugin, type PluginRequest, type PluginRef } from "./types.ts";

type Card = PluginRequest["card"];
const key = (c: Card) => c.kind + ":" + (c.kind === "skill" ? c.id : c.name);
const installed = (c: Card, p: Plugin) => c.kind === "mcp" ? p.kind === "mcp" && (p.source?.registry === c.name || p.url === c.url)
  : c.kind === "skill" ? p.kind === "skill" && p.source.skill === c.id : p.kind === "package" && p.name === c.name;

// The bot can propose a pick. Only the owner's review supplies the hash and starts installation.
// Requests expire without a timer, and never survive a restart.
export function pluginTools(registry: Pick<ReturnType<typeof createRegistry>, "search" | "searchPackages" | "searchSkills">,
  list: () => Promise<Plugin[]>, add: (ref: PluginRef, hash: string) => Promise<Plugin>) {
  const pending = new Map<string, PluginRequest>();
  function requests() {
    for (const [id, request] of pending) if (request.expires <= Date.now()) pending.delete(id);
    return [...pending.values()];
  }

  async function catalog(q: string): Promise<Card[]> {
    const [skills, servers] = await Promise.all([registry.searchSkills(q, true), registry.search(q, { vetted: true })]);
    return [...registry.searchPackages(q).cards, ...skills.cards, ...servers.cards].filter(c => c.from === "fxbot");
  }

  async function find(id: string) {
    const query = id.startsWith("mcp:") ? id.slice(4) : "";
    return (await catalog(query)).find(c => key(c) === id);
  }

  const search: FxAgentTool = {
    name: "search_plugins",
    description: "List your installed plugins and search fxbot's vetted packages, skills and MCP servers. Use a short keyword or omit it to browse. Use the exact id to request installation.",
    inputSchema: { type: "object", properties: { query: { type: "string", maxLength: 100 } }, additionalProperties: false },
    idempotent: true,
    async execute(input: { query?: unknown }, call) {
      const bot = (call.context as { bot?: string } | undefined)?.bot;
      if (!bot) return "Open a bot chat first.";
      const q = typeof input?.query === "string" ? input.query.trim().slice(0, 100) : "";
      const plugins = (await list()).filter(p => pluginReaches(p, bot));
      const mine = requests().filter(r => r.bot === bot);
      return {
        installed: plugins.map(p => ({ name: p.name, kind: p.kind, enabled: p.enabled })),
        catalog: (await catalog(q)).map(c => ({
          id: key(c), name: c.kind === "mcp" ? c.title || c.name : c.name, description: c.description?.slice(0, 300),
          installed: plugins.some(p => installed(c, p)), pending: mine.some(r => key(r.card) === key(c)),
        })),
      };
    },
  };
  const install: FxAgentTool = {
    name: "install_plugin",
    description: "Start installing one vetted plugin by id from search_plugins, only when asked. Tell the owner to review it in fxbot under Plugins. Pending is not installed. Check search_plugins after approval. Never request passwords or tokens.",
    inputSchema: { type: "object", properties: { id: { type: "string", maxLength: 256 } }, required: ["id"], additionalProperties: false },
    idempotent: false,
    async execute(input: { id?: unknown }, call) {
      const bot = (call.context as { bot?: string } | undefined)?.bot;
      const id = input?.id;
      if (!bot || typeof id !== "string" || id.length > 256) return "Choose an id from search_plugins.";
      const card = await find(id);
      if (!card || (card.kind === "mcp" && (card.local || !card.url))) return "Choose a vetted package, skill or remote MCP server from search_plugins.";
      if ((await list()).some(p => installed(card, p))) return "Already installed. The owner can check access in Plugins.";
      if (call.signal.aborted) return "Cancelled.";
      const mine = requests().filter(r => r.bot === bot);
      if (!mine.some(r => key(r.card) === id)) {
        if (mine.length >= 5 || pending.size >= 50) return "Review pending requests in Plugins first.";
        const request = randomUUID();
        pending.set(request, { id: request, bot, card: structuredClone(card), expires: Date.now() + 30 * 60_000 });
      }
      return "Pending owner approval for up to 30 minutes. Open Plugins in fxbot and review the request. Adding a plugin applies to all bots by default.";
    },
  };
  return {
    search, install, requests,
    dismiss: (id: string) => pending.delete(id),
    async approve(id: string, hash: string) {
      const request = requests().find(r => r.id === id);
      if (!request || typeof hash !== "string" || !hash) throw Object.assign(new Error("Review a current request first."), { status: 409 });
      const c = request.card;
      const current = await find(key(c));
      if (!current || JSON.stringify(current) !== JSON.stringify(c)) {
        pending.delete(id);
        throw Object.assign(new Error("The catalog changed. Request the plugin again."), { status: 409 });
      }
      if ((await list()).some(p => installed(c, p))) {
        pending.delete(id);
        throw Object.assign(new Error("This plugin is already installed."), { status: 409 });
      }
      if (request.expires <= Date.now() || !pending.delete(id)) throw Object.assign(new Error("This request has ended."), { status: 409 });
      const ref: PluginRef = c.kind === "package" ? { repo: c.ref, from: "fxbot" }
        : c.kind === "skill" ? { skill: c.id, from: "fxbot" } : { registry: c.name, from: "fxbot" };
      return add(ref, hash);
    },
  };
}

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ExternalLinkIcon, LoaderCircleIcon, PuzzleIcon, SearchIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { pluginReaches, type Plugin, type PluginRequest, type McpCard, type PluginMark, type McpPreview, type McpPlugin, type OAuthAttempt, type OAuthStatus, type PackagePlugin, type Profile, type SkillCard } from "@fxbot/sdk/client";
import { AddressDialog, bearer, EntryDialog, heading, hint, hostOf, Information, InstalledServer, label, Results, signsIn, useSearch } from "./mcp-add.tsx";
import { PluginIcon } from "./plugin-icon.tsx";
import { Blob } from "./blob.tsx";
import { client } from "./client.ts";
import { go } from "./nav.ts";
import { Essentials } from "./add-plugins.tsx";
import { DocsLink, PluginDialog, PluginSettings, RepoForm, usePackageSearch, type PluginTarget } from "./packages.tsx";
import { loadPlugins } from "./plugins.tsx";
import { blurb } from "@/lib/utils";
import { InstalledSkill, SkillDialog, SkillResults, SkillSettings, useSkillSearch } from "./skills.tsx";

// Past this many, the page says how many tools reach the bots: each one's schema rides along with every message.
const toolBudget = 40;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

// What a plugin carries: code, MCP servers, and skills, in any mix.
function carries(plugin: Plugin) {
  if (plugin.kind === "mcp") return "MCP server";
  if (plugin.kind === "skill") return "Skill";
  return [plugin.code && "Code", plugin.servers.length && plural(plugin.servers.length, "MCP server"), plugin.skills.length && plural(plugin.skills.length, "skill")].filter(Boolean).join(" · ");
}

// Under a plugin's name: what it carries, how a server is and how many of its tools bots get, and which bots.
function summary(plugin: Plugin, profiles: Profile[] | null) {
  if (!plugin.enabled) return `${carries(plugin)} · Off`;
  if (plugin.kind === "package" && (plugin.unsupported || plugin.error)) return `Off: ${plugin.unsupported || plugin.error}`;
  // A removed bot's switch doesn't count.
  const count = (ids: string[]) => profiles?.filter((p) => ids.includes(p.id)).length ?? ids.length;
  const bots = plugin.bots === "all" ? (count(plugin.off) ? `All bots but ${count(plugin.off)}` : "All bots") : plural(count(plugin.on), "bot");
  const tools = plugin.kind === "mcp" && plugin.tools.length ? `${plugin.tools.filter((t) => plugin.allowed.includes(t.name)).length} of ${plugin.tools.length} tools` : "";
  return [carries(plugin), plugin.kind === "mcp" ? plugin.status : "", tools, bots].filter(Boolean).join(" · ");
}
const markText: Record<Plugin["kind"], Record<Exclude<PluginMark["kind"], "needs">, string>> = {
  mcp: { update: "Update available", deprecated: "Deprecated", removed: "Removed from the registry" },
  skill: { update: "Update available", deprecated: "Deprecated", removed: "Removed from its repository" },
  package: { update: "Update available", deprecated: "Deprecated", removed: "Removed from its repository" },
};

type Tab = "installed" | "browse";
// A card in fxbot's picks: a plugin from one of its three lists.
type Card = { key: string; name: string; iconKey: string; carries: string; description: string; added: boolean; open: () => void };
// What an installed package's page reads first: where it comes from, as Browse names it.
const targetOf = (addon: PackagePlugin): PluginTarget => ({
  ref: "repo" in addon.source ? `${addon.source.repo}${addon.source.path ? `/${addon.source.path}` : ""}` : addon.source.local,
  from: "repo" in addon.source ? addon.source.from : "fxbot",
  name: addon.name,
  iconKey: addon.iconKey,
  description: addon.description,
  docs: addon.docs,
});

// A plugin's tab in Settings, after /settings/: a package's by its name, which is unique, and any other's by its id.
export const pluginTab = (addon: Plugin) => `plugins/${addon.kind === "package" ? addon.name : addon.id}`;

// Plugins in the order of their names, wherever they're listed.
const byName = (a: Plugin, b: Plugin) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

// The installed plugins, in the order of their names, kept up to date, for the Plugins screen and Settings' tabs.
// `owned` maps each MCP server a package brought to that package: it follows it, and shows in its tab rather than as a
// row or a tab of its own.
export function useInstalled() {
  const [addons, setAddons] = useState<Plugin[] | null>(null);
  const [error, setError] = useState("");
  const load = () => client.plugins.list().then((list) => (setAddons(list.sort(byName)), setError("")), (e: Error) => setError(e.message));
  useEffect(() => void load(), []);
  // A server's status changes by itself while it connects.
  useEffect(() => {
    if (!addons?.some((a) => a.status === "Connecting")) return;
    const again = setTimeout(load, 1500);
    return () => clearTimeout(again);
  }, [addons]);
  const replace = (next: Plugin) => setAddons((all) => all?.map((a) => (a.id === next.id ? next : a)) ?? null);
  // A package added, removed, turned on or off, or updated changes what the page loads, and its servers' state.
  const packages = (addons ?? []).flatMap((a) => (a.kind === "package" ? [`${a.id}:${a.enabled}:${a.bots}:${a.on.join()}:${a.version}:${a.parts.page}:${a.error ?? ""}`] : [])).join(" ");
  useEffect(() => void (addons && (loadPlugins(), load())), [packages]);
  const owned = new Map((addons ?? []).flatMap((a) => (a.kind === "package" ? a.servers.map((id) => [id, a] as const) : [])));
  return { addons, setAddons, error, setError, load, replace, owned };
}

// One list of plugins. Installed has one row each: its name opens its page, as Browse shows one, with a switch, and
// its settings are in its tab in Settings. Browse shows fxbot's picks, the plugins it vets, leaving out those added,
// then the switch for unvetted plugins. With it on, Browse also searches the public MCP registries and skills.sh, and
// adds a server by address or a package from GitHub.
export function PluginsPage({ profiles }: { profiles: Profile[] | null }) {
  const { addons, setAddons, error, setError, load, replace, owned } = useInstalled();
  const [requests, setRequests] = useState<PluginRequest[]>([]);
  const [review, setReview] = useState<PluginRequest | null>(null);
  useEffect(() => {
    const refresh = () => void client.plugins.requests().then(setRequests, (e: Error) => setError(e.message));
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  const forget = (id: string) => setRequests(all => all.filter(r => r.id !== id));
  const [unvetted, setUnvetted] = useState(false);
  const [asked, setAsked] = useState(0);
  const [query, setQuery] = useState("");
  const [everything, setEverything] = useState(false);
  const [chosen, setChosen] = useState<Tab | null>(null);
  const [entry, setEntry] = useState<McpCard | null>(null);
  const [skill, setSkill] = useState<SkillCard | null>(null);
  const [plugin, setPlugin] = useState<PluginTarget | null>(null);
  const [byAddress, setByAddress] = useState(false);
  const [infoId, setInfoId] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState<McpPlugin | null>(null);
  const search = useSearch(query, everything, asked);
  const skillSearch = useSkillSearch(query, asked);
  const packageSearch = usePackageSearch(query);
  useEffect(() => void client.settings.get().then((settings) => setUnvetted(settings.unvetted), () => {}), []);
  // Unvetted plugins are a setting, for every search here. Once it's saved, the searches ask again.
  const vet = (on: boolean) =>
    void client.settings.update({ unvetted: on }).then(
      (saved) => (setUnvetted(saved.unvetted), setAsked((n) => n + 1)),
      (e: Error) => setError(e.message),
    );
  const info = addons?.find((a) => a.id === infoId);
  const settingsOf = (addon: Plugin) => () => go(`/settings/${pluginTab(addon)}`);
  const servers = (addons ?? []).flatMap((a) => (a.kind === "mcp" ? [a] : []));
  const reaching = servers.filter((a) => a.enabled).reduce((n, a) => n + a.tools.filter((t) => a.allowed.includes(t.name)).length, 0);
  // Installed first when there is anything installed, else Browse.
  const tab = chosen ?? (addons?.length ? "installed" : "browse");
  const words = query.trim().toLowerCase();
  const mine = (addons ?? []).filter(
    (a) =>
      !owned.has(a.id) &&
      (!words ||
        (a.kind === "mcp" ? [a.name, a.source?.registry ?? "", hostOf(a.url)] : a.kind === "skill" ? [a.name, a.source.skill, a.description] : [a.name, a.description]).some((text) =>
          text.toLowerCase().includes(words),
        )),
  );
  const added = new Set(servers.flatMap((a) => [a.url, ...(a.source ? [a.source.registry] : [])]));
  const skillsAdded = new Set((addons ?? []).flatMap((a) => (a.kind === "skill" ? [a.source.skill] : [])));
  // A package by its name: no two added share one, and a local plugin has no repository to match.
  const packagesAdded = new Set((addons ?? []).flatMap((a) => (a.kind === "package" ? [a.name] : [])));
  // fxbot's picks from its three lists, as one list: packages, then servers, then skills, without those added.
  const listed: Card[] = [
    ...(packageSearch.result?.cards ?? []).map((c) => ({ key: `p:${c.ref}`, name: c.name, iconKey: c.iconKey, carries: "", description: c.description, added: packagesAdded.has(c.name), open: () => setPlugin({ ref: c.ref, from: "fxbot", name: c.name, iconKey: c.iconKey, description: c.description, docs: c.docs }) })),
    ...(search.result?.cards ?? []).filter((c) => c.from === "fxbot").map((c) => ({ key: `m:${c.name}`, name: c.title || c.name, iconKey: c.iconKey, carries: "MCP server", description: c.description, added: added.has(c.name), open: () => setEntry(c) })),
    ...(skillSearch.result?.cards ?? []).filter((c) => c.from === "fxbot").map((c) => ({ key: `s:${c.id}`, name: c.name, iconKey: c.iconKey, carries: "Skill", description: c.description ?? "", added: skillsAdded.has(c.id), open: () => setSkill(c) })),
  ];
  const picks = listed.filter((pick) => !pick.added);
  const publicServers = { ...search, result: search.result && { ...search.result, cards: search.result.cards.filter((c) => c.from !== "fxbot") } };
  const publicSkills = { ...skillSearch, result: skillSearch.result && { ...skillSearch.result, cards: skillSearch.result.cards.filter((c) => c.from !== "fxbot") } };
  const onAdded = (addon: Plugin, error = "") => {
    if (review) forget(review.id);
    setReview(null);
    setEntry(null);
    setSkill(null);
    setPlugin(null);
    setByAddress(false);
    setAddons((all) => [...(all ?? []), addon].sort(byName));
    setError(error);
    setQuery("");
    setChosen("installed");
    if (addon.kind === "mcp" && addon.auth === "oauth") setSigningIn(addon);
  };

  return (
    <>
      <header className="box-content flex h-14 shrink-0 items-center gap-2 px-3 pt-[env(safe-area-inset-top)]">
        <SidebarTrigger />
        <h1 className="flex-1 font-medium">Plugins</h1>
      </header>
      <main className="flex flex-1 flex-col overflow-y-auto px-4 pb-6">
        <div className="mx-auto grid w-full max-w-xl gap-3">
          {requests.map(request => {
            const { id, bot, card, expires } = request;
            return expires > Date.now() && (
              <section key={id} className="grid gap-2 rounded-lg border p-3">
                <h2 className={heading}>{profiles?.find(p => p.id === bot)?.name ?? "A bot"} requested {card.name}</h2>
                <p className={hint}>Adding this {card.kind === "mcp" ? "MCP server" : card.kind} makes it available to all bots by default. Review before adding.</p>
                <div className="flex gap-2">
                  <Button onClick={() => setReview(request)} aria-label={`Review ${card.name}`}>Review</Button>
                  <Button variant="outline" onClick={() => void client.plugins.dismiss(id).then(() => forget(id), (e: Error) => setError(e.message))} aria-label={`Dismiss ${card.name}`}>Dismiss</Button>
                </div>
              </section>
            );
          })}
          <div className="relative">
            <SearchIcon className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input enterKeyHint="search" aria-label="Search plugins" placeholder="Search plugins" className="pl-8" value={query} onChange={(e) => setQuery(e.target.value)} />
            {(search.busy || skillSearch.busy) && words && <LoaderCircleIcon className="absolute top-2.5 right-3 size-4 animate-spin text-muted-foreground" />}
          </div>
          <Tabs value={tab} onValueChange={(next) => setChosen(next as Tab)}>
            <TabsList className="w-full">
              <TabsTrigger value="installed">Installed{words && addons?.length ? <span className="text-muted-foreground tabular-nums">{mine.length}</span> : null}</TabsTrigger>
              <TabsTrigger value="browse">Browse{words ? <span className="text-muted-foreground tabular-nums">{picks.length}</span> : null}</TabsTrigger>
            </TabsList>
          </Tabs>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {tab === "installed" && addons?.length === 0 && (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <PuzzleIcon />
                </EmptyMedia>
                <EmptyTitle>No plugins yet</EmptyTitle>
                <EmptyDescription>A plugin gives your bots more: instructions for a kind of task, tools from a service, or new parts of fxbot.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent className="flex-row justify-center">
                <Button onClick={() => setChosen("browse")}>Browse plugins</Button>
              </EmptyContent>
            </Empty>
          )}
          {tab === "installed" && Boolean(addons?.length) && mine.length === 0 && (
            <p className="text-sm text-muted-foreground">
              None of yours match.{" "}
              {picks.length ? (
                <button type="button" className="text-foreground underline underline-offset-4" onClick={() => setChosen("browse")}>
                  {picks.length} in Browse
                </button>
              ) : null}
            </p>
          )}
          {tab === "installed" && mine.length > 0 && (
            <ul className="divide-y rounded-xl border">
              {mine.map((addon) => (
                <li key={addon.id} className="flex items-center gap-3 py-2.5 pr-3 pl-3">
                  <PluginIcon iconKey={addon.iconKey} size={32} />
                  <div className="min-w-0 flex-1">
                    <p className="flex min-w-0 items-baseline gap-2">
                      <button type="button" className="truncate font-medium underline-offset-4 outline-none hover:underline focus-visible:underline" onClick={() => setInfoId(addon.id)}>
                        {addon.name}
                      </button>
                      {addon.kind === "package" && addon.unsupported && <span className="shrink-0 text-xs text-destructive">Unsupported</span>}
                      {addon.mark?.kind === "needs" && <span className="shrink-0 text-xs text-muted-foreground">Needs fxbot {addon.mark.version}</span>}
                      {addon.mark && addon.mark.kind !== "needs" && <span className={`shrink-0 text-xs ${addon.mark.kind === "update" ? "text-muted-foreground" : "text-destructive"}`}>{markText[addon.kind][addon.mark.kind]}</span>}
                    </p>
                    {blurb(addon.kind === "mcp" ? addon.info?.description : addon.description) && (
                      <p className="line-clamp-2 text-sm text-muted-foreground">{blurb(addon.kind === "mcp" ? addon.info?.description : addon.description)}</p>
                    )}
                    <p className="truncate text-xs text-muted-foreground">{summary(addon, profiles)}</p>
                  </div>
                  <Switch aria-label={`Use ${addon.name}`} checked={addon.enabled} onCheckedChange={(enabled) => client.plugins.change(addon.id, { enabled }).then(replace, (e: Error) => setError(e.message))} />
                </li>
              ))}
            </ul>
          )}
          {tab === "installed" && reaching > toolBudget && (
            <p className="text-sm text-muted-foreground">
              {reaching} tools reach your bots. Past {toolBudget}, every message carries more, since each tool's description goes with it. Allow fewer in each server's tab in Settings.
            </p>
          )}
          {tab === "browse" && (
            <div className="grid gap-6">
              {!words && <Essentials added={(addons ?? []).map((addon) => addon.name)} onOpen={(card) => setPlugin({ ref: card.ref, from: card.from, name: card.name, iconKey: card.iconKey, description: card.description, docs: card.docs })} onChange={() => void load()} />}
              <section className="grid gap-2">
                <h2 className={heading}>fxbot's picks</h2>
                {picks.map((pick) => (
                  <button
                    key={pick.key}
                    type="button"
                    onClick={pick.open}
                    className="flex w-full min-w-0 gap-3 rounded-lg border p-3 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <PluginIcon iconKey={pick.iconKey} />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="flex min-w-0 items-baseline gap-2">
                        <span className="truncate font-medium">{pick.name}</span>
                        {pick.carries && <span className="shrink-0 text-xs text-muted-foreground">{pick.carries}</span>}
                      </span>
                      {pick.description && <span className="line-clamp-2 text-sm text-muted-foreground">{blurb(pick.description)}</span>}
                      <span className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                        <Badge>fxbot</Badge>
                      </span>
                    </span>
                  </button>
                ))}
                {picks.length === 0 && (
                  <p className="text-sm text-muted-foreground">{words ? "None of fxbot's picks you haven't added match." : listed.length ? "You've added all of fxbot's picks." : "Loading fxbot's picks…"}</p>
                )}
              </section>
              <section className="grid gap-2">
                <label className="flex items-center justify-between gap-3 text-sm font-medium">
                  Show unvetted plugins
                  <Switch checked={unvetted} onCheckedChange={vet} />
                </label>
                <p className="text-sm text-muted-foreground">
                  fxbot shows the plugins it vets, tagged fxbot. Turn this on to also browse GitHub's MCP registry and skills.sh, and to add any MCP server by its address or any plugin by its repository. fxbot doesn't vet those: read what each one does before you add it.
                </p>
              </section>
              {unvetted && (
                <>
                  <section className="grid gap-2">
                    <h2 className={heading}>
                      MCP servers <span className={hint}>from GitHub's registry, unvetted</span>
                    </h2>
                    <Results search={publicServers} everything={everything} onEverything={setEverything} added={added} onOpen={setEntry} onAddress={() => setByAddress(true)} />
                  </section>
                  <section className="grid gap-2">
                    <h2 className={heading}>
                      Skills <span className={hint}>from skills.sh, unvetted</span>
                    </h2>
                    <SkillResults search={publicSkills} words={words} added={skillsAdded} onOpen={setSkill} />
                  </section>
                  <section className="grid gap-2">
                    <h2 className={heading}>
                      From GitHub <span className={hint}>any repository or folder with plugin.json, unvetted</span>
                    </h2>
                    <RepoForm onOpen={setPlugin} />
                  </section>
                </>
              )}
            </div>
          )}
        </div>
      </main>
      {review?.card.kind === "package" && <PluginDialog request={review.id} target={{ ...review.card, from: "fxbot" }} onAdded={onAdded} onClose={() => setReview(null)} />}
      {review?.card.kind === "skill" && <SkillDialog request={review.id} card={review.card} onAdded={onAdded} onClose={() => setReview(null)} />}
      {review?.card.kind === "mcp" && <EntryDialog request={review.id} card={review.card} onAdded={onAdded} onClose={() => setReview(null)} />}
      {entry && <EntryDialog card={entry} onAdded={onAdded} onClose={() => setEntry(null)} />}
      {skill && <SkillDialog card={skill} onAdded={onAdded} onClose={() => setSkill(null)} />}
      {byAddress && <AddressDialog onAdded={onAdded} onClose={() => setByAddress(false)} />}
      {plugin && <PluginDialog target={plugin} onAdded={onAdded} onClose={() => setPlugin(null)} />}
      {info?.kind === "package" && <PluginDialog target={targetOf(info)} installed={{ id: info.id, onSettings: settingsOf(info) }} onClose={() => setInfoId(null)} />}
      {info?.kind === "skill" && <InstalledSkill addon={info} onSettings={settingsOf(info)} onClose={() => setInfoId(null)} />}
      {info?.kind === "mcp" && <InstalledServer addon={info} onSettings={settingsOf(info)} onClose={() => setInfoId(null)} />}
      {signingIn && <SignIn addon={signingIn} onClose={() => (setSigningIn(null), void load())} />}
    </>
  );
}

// A plugin's tab in Settings: all of it on one page, its switch, what it draws in Settings, then what its kind has.
export function PluginTab({ addon, installed, profiles, children }: { addon: Plugin; installed: ReturnType<typeof useInstalled>; profiles: Profile[] | null; children?: ReactNode }) {
  const { addons, load, replace, owned, setError } = installed;
  const [signingIn, setSigningIn] = useState<McpPlugin | null>(null);
  const removed = () => (go("/plugins"), void load());
  const description = addon.kind === "mcp" ? addon.info?.description : addon.description;
  const bots = <BotsChoice addon={addon} profiles={profiles} onChange={replace} />;
  const server = (one: McpPlugin) => <ServerSettings key={one.id} addon={one} owner={owned.get(one.id)} profiles={profiles} onChange={replace} onSignIn={() => setSigningIn(one)} onRemoved={removed} />;
  const servers = addon.kind === "package" ? (addons ?? []).flatMap((a) => (a.kind === "mcp" && addon.servers.includes(a.id) ? [server(a)] : [])) : [];
  return (
    <>
      <div className="flex items-center gap-3">
        <PluginIcon iconKey={addon.iconKey} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-medium">{addon.name}</h2>
          {blurb(description) && <p className="text-sm text-muted-foreground">{blurb(description)}</p>}
          {addon.kind === "package" && addon.docs && <DocsLink docs={addon.docs} />}
        </div>
        <Switch aria-label={`Use ${addon.name}`} checked={addon.enabled} onCheckedChange={(enabled) => client.plugins.change(addon.id, { enabled }).then(replace, (e: Error) => setError(e.message))} />
      </div>
      {children}
      {addon.kind === "mcp" && server(addon)}
      {addon.kind === "skill" && <SkillSettings addon={addon} bots={bots} onChange={replace} onRemoved={removed} />}
      {addon.kind === "package" && <PluginSettings addon={addon} bots={bots} servers={servers.length ? servers : null} onChange={replace} onRemoved={removed} />}
      {signingIn && <SignIn addon={signingIn} onClose={() => (setSigningIn(null), void load())} />}
    </>
  );
}

// One server: its sign-in or key, which bots have it, and which of its tools they get. Changes save as they are made.
// A package's server follows the package's switch and bots, and goes with it: it shows in the package's tab, named.
function ServerSettings({
  addon,
  owner,
  profiles,
  onChange,
  onSignIn,
  onRemoved,
}: {
  addon: McpPlugin;
  owner?: PackagePlugin;
  profiles: Profile[] | null;
  onChange: (addon: Plugin) => void;
  onSignIn: () => void;
  onRemoved: () => void;
}) {
  const [keys, setKeys] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState("");
  const saved = (work: Promise<Plugin>) => (setError(""), work.then(onChange, (e: Error) => setError(e.message)));
  const change = (fields: Pick<Partial<McpPlugin>, "bots" | "allowed">) => (onChange({ ...addon, ...fields }), saved(client.plugins.change(addon.id, fields)));
  const allow = (name: string, on: boolean) => change({ allowed: on ? [...addon.allowed, name] : addon.allowed.filter((n) => n !== name) });
  const allowed = addon.tools.filter((t) => addon.allowed.includes(t.name)).length;
  const saveKeys = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const headers = Object.fromEntries(Object.entries(keys!).filter(([, v]) => v.trim()).map(([n, v]) => [n, n === "Authorization" ? bearer(v) : v.trim()]));
    client.plugins.setSecrets(addon.id, { headers }).then((next) => {
      onChange(next);
      setKeys(null);
    }, (e: Error) => setError(e.message));
  };
  async function remove() {
    if (!confirm(`Remove ${addon.name}? Its tools leave every bot.`)) return;
    await client.plugins.remove(addon.id).then(onRemoved, (e: Error) => setError(e.message));
  }

  return (
    <div className={owner ? "grid gap-5 rounded-xl border p-3" : "grid gap-5"}>
      <p className="text-sm text-muted-foreground">
        {owner && <span className="font-medium text-foreground">{addon.name} · </span>}
        {hostOf(addon.url)} · {addon.status}
      </p>
      {addon.auth !== "none" && keys === null && (
        <div className="flex items-center justify-between gap-3">
          <p className={heading}>
            {addon.auth === "oauth" ? "Sign-in" : "Key"} <span className={hint}>{addon.signedIn ? (addon.auth === "oauth" ? "Signed in" : "Saved") : "Not set"}</span>
          </p>
          <Button size="sm" variant={addon.signedIn ? "outline" : "default"} onClick={addon.auth === "oauth" ? onSignIn : () => setKeys(Object.fromEntries(addon.headers.map((h) => [h, ""])))}>
            {addon.auth === "oauth" ? (addon.signedIn ? "Sign in again" : "Sign in") : addon.signedIn ? "Replace" : "Add key"}
          </Button>
        </div>
      )}
      {keys && (
        <form onSubmit={saveKeys} className="grid gap-2">
          {Object.keys(keys).map((name, i) => (
            <Input key={name} type="password" autoComplete="off" autoFocus={i === 0} aria-label={name} placeholder={name === "Authorization" ? "API key" : name} value={keys[name]} onChange={(e) => setKeys({ ...keys, [name]: e.target.value })} />
          ))}
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={!Object.values(keys).some((v) => v.trim())}>
              Save
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setKeys(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {addon.source && <FromRegistry addon={addon} onChange={onChange} />}

      {owner ? <p className="text-sm text-muted-foreground">Part of {owner.name}: it follows its switch and its bots.</p> : <BotsChoice addon={addon} profiles={profiles} onChange={onChange} />}

      <section className="grid gap-2">
        <div className="flex items-center justify-between gap-3">
          <h3 className={heading}>
            Tools {addon.tools.length > 0 && <span className={hint}>{allowed} of {addon.tools.length} allowed</span>}
          </h3>
          {addon.tools.length > 0 && (
            <div className="flex">
              <Button size="xs" variant="ghost" onClick={() => change({ allowed: addon.tools.map((t) => t.name) })}>
                All
              </Button>
              <Button size="xs" variant="ghost" onClick={() => change({ allowed: [] })}>
                None
              </Button>
            </div>
          )}
        </div>
        {addon.tools.length === 0 && <p className="text-sm text-muted-foreground">{addon.signedIn || addon.auth === "none" ? "It lists no tools yet." : "Its tools show once it is signed in."}</p>}
        <ul className="grid">
          {addon.tools.map((tool) => (
            <li key={tool.name}>
              <label className="flex items-start gap-3 rounded-md py-1.5 text-sm">
                <Checkbox className="mt-0.5" checked={addon.allowed.includes(tool.name)} onCheckedChange={(on) => allow(tool.name, on === true)} />
                <span className="min-w-0 flex-1">
                  <span className="font-mono text-[0.8rem]">{tool.name}</span>
                  {tool.readOnly && <span className="text-muted-foreground"> · read-only</span>}
                  {tool.description && <span className="line-clamp-1 block text-muted-foreground">{tool.description}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </section>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!owner && (
        <Button variant="ghost" size="sm" className="justify-self-start self-start text-destructive" onClick={remove}>
          Remove
        </Button>
      )}
    </div>
  );
}

// A list of switches, one to a row, as Installed lists plugins. A row runs from its name to its switch and lights up
// while the pointer is on any of it, or its switch has the keyboard, so a switch far from its name is plainly that
// name's. A click anywhere on the row flips it.
const switchList = "divide-y overflow-hidden rounded-xl border";
const switchRow = "flex items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-muted has-focus-visible:bg-muted";

// Which bots have a plugin: all of them but those switched off, or those switched on. Each bot's switch is the one in
// its settings. Changes save as they are made.
function BotsChoice({ addon, profiles, onChange }: { addon: Plugin; profiles: Profile[] | null; onChange: (addon: Plugin) => void }) {
  const [error, setError] = useState("");
  const saved = (work: Promise<Plugin>) => (setError(""), work.then(onChange, (e: Error) => setError(e.message)));
  // A switch that says what All bots or Choose already does is kept as none, as fxbot keeps it.
  const forBot = (id: string, on: boolean) => {
    const all = addon.bots === "all";
    const own = (ids: string[], kept: boolean) => [...ids.filter((b) => b !== id), ...(kept ? [id] : [])];
    onChange({ ...addon, on: own(addon.on, on && !all), off: own(addon.off, !on && all) });
    saved(client.plugins.forBot(id, addon.id, on));
  };
  const choose = (bots: Plugin["bots"]) => (onChange({ ...addon, bots }), saved(client.plugins.change(addon.id, { bots })));
  return (
    <section className="grid gap-2">
      <div className="flex items-center justify-between gap-3">
        <h3 className={heading}>Bots</h3>
        <Tabs value={addon.bots} onValueChange={(bots) => choose(bots as Plugin["bots"])}>
          <TabsList>
            <TabsTrigger value="all">All bots</TabsTrigger>
            <TabsTrigger value="each">Choose</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <p className="text-sm text-muted-foreground">
        {addon.bots === "all" ? "Every bot has it, new ones too, but those switched off here or in their settings." : "Only the bots switched on here or in their settings."}
      </p>
      {profiles?.length ? (
        <ul className={switchList}>
          {profiles.map((p) => (
            <li key={p.id}>
              <label className={switchRow}>
                <Blob {...p} size={24} />
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <Switch checked={pluginReaches(addon, p.id)} onCheckedChange={(on) => forBot(p.id, on)} />
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

// A server from a registry: what the registry says about it now, and when there is a newer version, the newer page
// with what changed, which needs the owner's Update before anything moves.
function FromRegistry({ addon, onChange }: { addon: McpPlugin; onChange: (addon: Plugin) => void }) {
  const [next, setNext] = useState<McpPreview | null>(null);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState("");
  const source = addon.source!;
  const look = () => (
    setLooking(true),
    setError(""),
    client.plugins.preview({ registry: source.registry, allowLocal: addon.allowLocal, from: source.from }).then(setNext, (e: Error) => setError(e.message)).finally(() => setLooking(false))
  );
  const update = () => client.plugins.update(addon.id, next!.hash).then((moved) => (setNext(null), onChange(moved)), (e: Error) => setError(e.message));
  const changes = next
    ? [
        next.info && next.info.version !== source.version && `Version ${source.version} → ${next.info.version}`,
        next.url !== addon.url && `Address ${hostOf(addon.url)} → ${hostOf(next.url)}`,
        next.auth !== addon.auth && `Sign-in: ${signsIn[addon.auth]} → ${signsIn[next.auth]}`,
        next.headers.map((h) => h.name).join() !== addon.headers.join() && `Headers: ${addon.headers.join(", ") || "none"} → ${next.headers.map((h) => h.name).join(", ") || "none"}`,
      ].filter(Boolean)
    : [];
  return (
    <section className="grid gap-2">
      <h3 className={heading}>From the registry</h3>
      {addon.mark?.kind === "deprecated" && <p className="text-sm text-destructive">The registry marks it deprecated. It still works, but may stop.</p>}
      {addon.mark?.kind === "removed" && <p className="text-sm text-destructive">The registry no longer lists it. It still works as added.</p>}
      {addon.info ? <Information info={{ ...addon.info, version: source.version }} /> : <p className="text-sm text-muted-foreground">Added as {source.registry} {source.version}.</p>}
      {addon.mark?.kind === "update" && !next && (
        <Button size="sm" variant="outline" className="justify-self-start" disabled={looking} onClick={look}>
          {looking && <LoaderCircleIcon className="animate-spin" />}
          Update to {addon.mark.version}
        </Button>
      )}
      {next && (
        <div className="grid gap-2 rounded-lg border p-3 text-sm">
          {next.local ? (
            <p>Its newer version runs only on this machine, which comes with plugins.</p>
          ) : (
            <>
              <p className="font-medium">What changes</p>
              {changes.length ? (
                <ul className="grid gap-1 text-muted-foreground">
                  {changes.map((change) => (
                    <li key={String(change)}>{change}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">Only its version.</p>
              )}
              <div className="flex gap-2">
                <Button size="sm" onClick={update}>
                  Update
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setNext(null)}>
                  Cancel
                </Button>
              </div>
            </>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

// Opens the server's sign-in page in a tab, then waits. A loopback redirect cannot load on a phone, so the person
// pastes the address of the page that failed instead. When signing in cannot start, the person's own OAuth app can
// stand in for one fxbot registers.
function SignIn({ addon, onClose }: { addon: McpPlugin; onClose: () => void }) {
  const [attempt, setAttempt] = useState<OAuthAttempt | null>(null);
  const [status, setStatus] = useState<OAuthStatus>({ status: "waiting" });
  const [address, setAddress] = useState("");
  const [cannotStart, setCannotStart] = useState(false);
  const [own, setOwn] = useState({ clientId: "", clientSecret: "" });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    client.plugins.signIn(addon.id).then(setAttempt, (e: Error) => (setCannotStart(true), setStatus({ status: "failed", error: e.message })));
  }, [addon.id, tries]);
  useEffect(() => {
    if (!attempt || status.status !== "waiting") return;
    const timer = setInterval(() => client.oauth.get(attempt.id).then((next) => next.status !== "waiting" && setStatus(next), () => {}), 1500);
    return () => clearInterval(timer);
  }, [attempt, status.status]);
  const paste = (event: FormEvent) => (event.preventDefault(), client.oauth.paste(attempt!.id, address).then(setStatus, (e: Error) => setStatus({ status: "waiting", error: e.message })));
  const withOwn = (event: FormEvent) => (
    event.preventDefault(),
    client.plugins.setSecrets(addon.id, own).then(
      () => (setCannotStart(false), setStatus({ status: "waiting" }), setTries((n) => n + 1)),
      (e: Error) => setStatus({ status: "failed", error: e.message }),
    )
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogTitle>Sign in to {addon.name}</DialogTitle>
        <DialogDescription>
          {attempt?.mode === "paste"
            ? "Approve fxbot on the page that opens. Unless this is the computer fxbot runs on, the page it sends you to will not load: copy that page's address, and paste it here."
            : "Approve fxbot on the page that opens. It comes back here by itself."}
        </DialogDescription>
        {!attempt && status.status === "waiting" && <LoaderCircleIcon className="animate-spin text-muted-foreground" />}
        {attempt && status.status === "waiting" && (
          <div className="grid gap-3">
            <a href={attempt.url} target="_blank" rel="noopener noreferrer" className={buttonVariants({ className: "justify-self-start" })}>
              Open the sign-in page <ExternalLinkIcon />
            </a>
            {attempt.mode === "paste" && (
              <form onSubmit={paste} className="grid gap-2">
                <label className={label}>
                  Address of the page that did not load
                  <Input value={address} placeholder="http://127.0.0.1:8787/callback?code=…" onChange={(e) => setAddress(e.target.value)} />
                </label>
                <Button type="submit" variant="outline" className="justify-self-start" disabled={!address.trim()}>
                  Finish signing in
                </Button>
              </form>
            )}
          </div>
        )}
        {status.status === "done" && <p className="text-sm">Connected. {addon.name}'s tools are ready for your bots.</p>}
        {status.error && (
          <p role="alert" className="text-sm text-destructive">
            {status.error}
          </p>
        )}
        {cannotStart && (
          <form onSubmit={withOwn} className="grid gap-2 border-t pt-3">
            <p className="text-sm text-muted-foreground">Or sign in with your own OAuth app, registered with {addon.name}.</p>
            <Input aria-label="Client id" placeholder="Client id" value={own.clientId} onChange={(e) => setOwn({ ...own, clientId: e.target.value })} />
            <Input aria-label="Client secret" type="password" autoComplete="off" placeholder="Client secret, if it has one" value={own.clientSecret} onChange={(e) => setOwn({ ...own, clientSecret: e.target.value })} />
            <Button type="submit" variant="outline" className="justify-self-start" disabled={!own.clientId.trim()}>
              Sign in with it
            </Button>
          </form>
        )}
        {status.status !== "waiting" && (
          <Button className="justify-self-start" onClick={onClose}>
            Done
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}

// A bot's settings list the plugins that are on, each with a switch for this bot alone, whether the plugin is for all
// bots or chosen ones. A package's servers follow the package, so they aren't listed. A plugin that reaches the bot
// while one it needs doesn't says so.
export function BotPlugins({ profileId }: { profileId: string }) {
  const [all, setAll] = useState<Plugin[]>([]);
  const [error, setError] = useState("");
  useEffect(() => void client.plugins.list().then((list) => setAll(list.sort(byName)), () => {}), []);
  const owned = new Set(all.flatMap((a) => (a.kind === "package" ? a.servers : [])));
  const addons = all.filter((a) => a.enabled && !owned.has(a.id));
  if (!addons.length) return null;
  const reaches = (addon?: Plugin) => Boolean(addon?.enabled && pluginReaches(addon, profileId));
  const missing = (addon: Plugin) => (addon.kind === "package" && reaches(addon) ? addon.needs.filter((name) => !reaches(all.find((a) => a.name === name))) : []);
  const set = (addon: Plugin, on: boolean) =>
    client.plugins.forBot(profileId, addon.id, on).then((next) => setAll((list) => list.map((a) => (a.id === next.id ? next : a))), (e: Error) => setError(e.message));
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1.5 text-sm font-medium">Plugins</legend>
      <p className="text-sm text-muted-foreground">A switch here changes this bot alone.</p>
      <ul className={switchList}>
        {addons.map((addon) => (
          <li key={addon.id}>
            <label className={switchRow}>
              <span className="min-w-0 flex-1">
                {addon.name}
                {missing(addon).length > 0 && <span className="block text-xs text-muted-foreground">Needs {missing(addon).join(" and ")} on this bot</span>}
              </span>
              <Switch checked={reaches(addon)} onCheckedChange={(on) => set(addon, on)} />
            </label>
          </li>
        ))}
      </ul>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </fieldset>
  );
}

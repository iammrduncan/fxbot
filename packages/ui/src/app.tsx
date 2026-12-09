import { Fragment, Suspense, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { ArrowLeftIcon, ArrowUpIcon, CheckIcon, ChevronRightIcon, CopyIcon, FileTextIcon, LayoutDashboardIcon, LockIcon, Maximize2Icon, MessageCircleDashedIcon, Minimize2Icon, PanelRightIcon, PaperclipIcon, PencilIcon, PinIcon, PinOffIcon, PlusIcon, PuzzleIcon, SettingsIcon, SquareIcon, StarIcon, Trash2Icon, XIcon } from "lucide-react";
import { Attachment, AttachmentAction, AttachmentActions, AttachmentContent, AttachmentGroup, AttachmentMedia, AttachmentTitle, AttachmentTrigger } from "@/components/ui/attachment";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button, buttonVariants } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ContextMenu, ContextMenuCheckboxItem, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupButton } from "@/components/ui/input-group";
import { Message, MessageContent, MessageFooter } from "@/components/ui/message";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  useSidebar,
} from "@/components/ui/sidebar";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { effortFor, effortKinds, maxPinned, unreachable, type Color, type Fields, type PastSession, type Profile, type Provider, type Shape, type Turn, type Upload } from "@fxbot/sdk/client";
import { client } from "./client.ts";
import { useReorder } from "./reorder.ts";
import { maxFiles, maxTogether, readFile, sizeOf } from "./attachments.ts";
import { Blob } from "./blob.tsx";
import { BotForm } from "./bot-form.tsx";
import { ImportBot, MoveBot } from "./move-bot.tsx";
import { BotPrivate } from "./private-bot.tsx";
import { LookDialog, type BotLook } from "./look-picker.tsx";
import { Fold, PillEntry, type Folded } from "./fold.tsx";
import { Onboarding } from "./onboarding.tsx";
import { BesideHost, BesidePanel, useBeside } from "./beside.tsx";
import { BotPanel, kindOf, usePanel } from "./bot-panel.tsx";
import { SidebarGutter, sidebarWidth, useWidth } from "./resize.tsx";
import { BotMemories } from "./memories.tsx";
import { PluginsPage, BotPlugins } from "./plugins-page.tsx";
import { LibraryPage } from "./library.tsx";
import { Reply } from "./steps.tsx";
import { follow, go } from "./nav.ts";
import { Header } from "./header.tsx";
import { BotsProvider, FormatBar, FormatButton, loadPlugins, MessageBox, Place, SaidMarkdown, useFold, usePluginNav, usePluginRoute } from "./plugins.tsx";
import { ModelField } from "./providers.tsx";
import { draftOf, keepDraft } from "./drafts.ts";
import { reload, useNewVersion } from "./pwa.ts";
import { SettingsScreen } from "./settings.tsx";
import { PluginIcon } from "./plugin-icon.tsx";
import { useTurnStream } from "./use-turn-stream.ts";
import { keepForSplash } from "./splash.ts";
import { leadingSkills, SkillChips, SkillMenu, useSkillPicker } from "./skill-picker.tsx";

export function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const update = () => setPath(location.pathname);
    addEventListener("popstate", update);
    return () => removeEventListener("popstate", update);
  }, []);

  // The sidebar's list. Forms bump `version` after a change; a failed load retries.
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  // Why the list can't be read, or "" while it can.
  const [offline, setOffline] = useState("");
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((v) => v + 1);
  // A launch at / opens the default bot's chat: a fresh load only, not a reload or Back, and only until the first list
  // arrives, so / later in the visit is Home.
  const launch = useRef(location.pathname === "/" && ["navigate", undefined].includes((performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type));
  useEffect(() => {
    let stopped = false;
    const load = () =>
      client.profiles.list().then(
        (list) => {
          if (stopped) return;
          const start = launch.current && location.pathname === "/" && list.find((p) => p.isDefault);
          launch.current = false;
          // Replaced, so Back leaves the app, and set with the list, so Home never paints.
          if (start) (history.replaceState(null, "", `/profiles/${start.id}`), setPath(location.pathname));
          setProfiles(list);
          setOffline("");
          // The next launch's first screen shows one of them (splash.ts).
          keepForSplash(list);
        },
        (error: Error) => {
          if (stopped) return;
          setOffline(error.message);
          setTimeout(load, 3000);
        },
      );
    load();
    return () => {
      stopped = true;
    };
  }, [version]);
  // A busy bot hops in the sidebar until its turn ends, so the list is read again while any is busy.
  useEffect(() => {
    if (!profiles?.some((p) => p.busy)) return;
    const again = setTimeout(refresh, 2000);
    return () => clearTimeout(again);
  }, [profiles]);

  // Plugins' page code, once; the Plugins page loads it again after a change.
  useEffect(() => void loadPlugins(), []);
  // The owner's time zone, from the first browser that opens fxbot. After that, only Settings › General changes it.
  useEffect(() => {
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    void client.settings.get().then(
      (settings) => {
        setFirstRun(settings.onboarded ? null : settings.onboardingStep || "choose");
        if (!settings.timeZone) void client.settings.update({ timeZone }).catch(() => {});
      },
      () => setFirstRun(null),
    );
  }, []);
  const pluginRoute = usePluginRoute(path);
  const [sidebarPx] = useWidth("sidebar");

  const [creating, setCreating] = useState(false);
  const created = (profile: Profile) => {
    setCreating(false);
    refresh();
    go(`/profiles/${profile.id}`);
  };

  const [, top, id, sub, session] = path.split("/");
  // Settings listed plugins at /settings/plugins before 0.15.0: an old link opens Plugins, at its own address.
  useEffect(() => {
    if (path === "/settings/plugins") (history.replaceState(null, "", "/plugins"), dispatchEvent(new PopStateEvent("popstate")));
  }, [path]);
  // The app paints once its first screen is whole: the bots, and on a chat its messages. Until then it's laid out but
  // hidden, so nothing flashes in as it loads. After that, a chat hides only its own messages while it loads.
  // Where first-run setup is up to, null once it's over, and undefined until the settings are read.
  const [firstRun, setFirstRun] = useState<string | null>();
  const [chatShown, setChatShown] = useState(false);
  const onChat = top === "profiles" && Boolean(id) && (sub === undefined || (sub === "sessions" && Boolean(session)));
  const whole = (profiles !== null || Boolean(offline)) && (firstRun !== undefined || Boolean(offline)) && (!onChat || chatShown);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (whole) setShown(true);
  }, [whole]);
  // The first screen, kept out of React's way (main.tsx), goes once the app shows.
  useEffect(() => {
    if (shown || whole) document.querySelector("body > .splash")?.remove();
  }, [shown, whole]);
  // A screen that never says it's whole still shows.
  useEffect(() => {
    const late = setTimeout(() => setShown(true), 3000);
    return () => clearTimeout(late);
  }, []);
  let screen: ReactNode;
  // First-run setup, at / while it's open, on its own with no sidebar. A bot made some other way ends it, except its
  // own, for the screen after it.
  const onboarding = path === "/" && Boolean(firstRun) && profiles !== null && (profiles.length === 0 || firstRun!.startsWith("plugins"));
  if (onboarding) screen = <Onboarding step={firstRun!} profiles={profiles!} onStep={setFirstRun} onRefresh={refresh} onDone={(bot) => (setFirstRun(null), bot && go(`/profiles/${bot}`))} />;
  else if (path === "/") screen = <Home profiles={profiles} offline={offline} onNew={() => setCreating(true)} />;
  // /addons is where Plugins was before 0.4.0, and /settings/plugins where Settings listed them before 0.15.0.
  else if (path === "/plugins" || path === "/addons" || path === "/settings/plugins") screen = <PluginsPage profiles={profiles} />;
  else if (top === "settings") screen = <SettingsScreen tab={path.split("/").slice(2).join("/")} profiles={profiles} />;
  else if (path === "/library") screen = <LibraryPage profiles={profiles} />;
  else if (top === "profiles" && id && sub === "edit") screen = <ProfileForm key={id} id={id} onSaved={refresh} />;
  else if (top === "profiles" && id && sub === undefined) screen = <Chat key={id} id={id} profiles={profiles} onChange={refresh} onShown={() => setChatShown(true)} />;
  // One of the bot's past sessions, to read and write in (docs/_completed/phases/past-sessions.md).
  else if (top === "profiles" && id && sub === "sessions" && session) screen = <Chat key={`${id}/${session}`} id={id} past={session} profiles={profiles} onChange={refresh} onShown={() => setChatShown(true)} />;
  else if (pluginRoute) screen = pluginRoute.beside ? <BesideHost>{pluginRoute.screen}</BesideHost> : pluginRoute.screen;
  else screen = <Header title="Not found" />;

  return (
    <BotsProvider value={profiles}>
      <TooltipProvider>
        <SidebarProvider className={shown || whole ? undefined : hidden} style={{ "--sidebar-width": sidebarWidth(sidebarPx) } as CSSProperties}>
          {!onboarding && <BotSidebar profiles={profiles} offline={offline} active={id} onNew={() => setCreating(true)} onChange={refresh} />}
          {/* An installed app draws under the notch and the home indicator (viewport-fit=cover), so each edge pads by its
              inset. The left one belongs to the sidebar while it is open beside the page. */}
          <SidebarInset className="h-dvh overflow-hidden pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] md:peer-data-[state=expanded]:pl-0">
            {screen}
          </SidebarInset>
          <NewBot open={creating} onOpenChange={setCreating} onCreated={created} />
        </SidebarProvider>
      </TooltipProvider>
    </BotsProvider>
  );
}

// The create dialog: a name and a look, with the new bot watching as you choose.
function NewBot({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (open: boolean) => void; onCreated: (profile: Profile) => void }) {
  // Or a bot from another fxbot, from the file its settings made (move-bot.tsx).
  const [importing, setImporting] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(opened) => (onOpenChange(opened), opened || setImporting(false))}>
      <DialogContent aria-describedby={undefined} className="gap-0 p-0 sm:max-w-3xl">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle className="text-lg">{importing ? "Import a bot" : "New bot"}</DialogTitle>
        </DialogHeader>
        {importing ? (
          <div className="h-[min(70dvh,34rem)] overflow-y-auto px-4 py-6 sm:px-6">
            <ImportBot onImported={(profile) => (setImporting(false), onCreated(profile))} onCancel={() => setImporting(false)} />
          </div>
        ) : (
        <BotForm
          id="new-bot"
          className="grid h-[min(70dvh,34rem)] content-start gap-6 overflow-y-auto px-4 pb-6 sm:px-6 @2xl:pt-6"
          onCreated={onCreated}
          footer={(disabled) => (
            <DialogFooter className="mx-0 mb-0 px-6 py-4">
              <Button type="button" variant="ghost" className="rounded-full sm:mr-auto" onClick={() => setImporting(true)}>
                Import a bot
              </Button>
              <DialogClose asChild>
                <Button variant="outline" className="rounded-full">
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" form="new-bot" className="rounded-full" disabled={disabled}>
                Create
              </Button>
            </DialogFooter>
          )}
        />
        )}
      </DialogContent>
    </Dialog>
  );
}

function BotSidebar({ profiles, offline, active, onNew, onChange }: { profiles: Profile[] | null; offline: string; active?: string; onNew: () => void; onChange: () => void }) {
  const { setOpenMobile } = useSidebar();
  // The open bot's eyes follow the pointer, and so do the eyes of the bot under it.
  const [hovered, setHovered] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    follow(event);
    setOpenMobile(false);
  };
  const watch = (id: string) => ({ onPointerEnter: () => setHovered(id), onPointerLeave: () => setHovered(null) });
  // The default bot wears a star here, and nowhere else. size-3!: the list's button sizes every svg in it as an icon.
  const blob = (profile: Profile, size: number, className = "") => (
    <span className="relative grid shrink-0">
      <Blob {...profile} size={size} follow={profile.id === active || profile.id === hovered} className={className} />
      {profile.isDefault && (
        <span role="img" aria-label="Default bot" title="Default bot" className={`absolute -right-1 -bottom-1 grid place-items-center rounded-full bg-background shadow-sm ${size > 48 ? "size-6" : "size-5"}`}>
          <StarIcon className={`fill-amber-400 text-amber-500 ${size > 48 ? "size-3.5!" : "size-3!"}`} />
        </span>
      )}
    </span>
  );
  const done = (work: Promise<unknown>) => work.then(() => (setProblem(""), onChange()), (e: Error) => setProblem(e.message));
  const pin = (profile: Profile, pinned: boolean) => done(client.profiles.update(profile.id, { pinned }));
  // The order a drag left, shown until the list comes back with it.
  const [moved, setMoved] = useState<Profile[] | null>(null);
  useEffect(() => setMoved(null), [profiles]);
  const shown = moved ?? profiles;
  // Pinned bots sit on top, large and centered; the rest are the list. A drag orders either.
  const pinned = shown?.filter((p) => p.pinned) ?? [];
  const rest = shown?.filter((p) => !p.pinned) ?? [];
  const full = pinned.length >= maxPinned;
  const reorder = (ids: string[]) => {
    const byId = new Map((shown ?? []).map((p) => [p.id, p]));
    const group = ids.map((id) => byId.get(id)!).filter(Boolean);
    setMoved(group[0]?.pinned ? [...group, ...rest] : [...pinned, ...group]);
    // An order the server didn't keep goes back to the list's.
    void done(client.profiles.order(ids).catch((error: Error) => (setMoved(null), Promise.reject(error))));
  };
  const pins = useReorder(reorder, "x");
  const rows = useReorder(reorder);
  const remove = (profile: Profile) =>
    confirm(`Delete ${profile.name}? Its library items stay in the library, and its conversation files stay on the server.`) &&
    void done(client.profiles.remove(profile.id).then(() => profile.id === active && go("/")));
  // What a right-click, or a long press, offers for a bot.
  const menu = (profile: Profile) => (
    <ContextMenuContent className="w-48">
      <ContextMenuItem onSelect={() => (setOpenMobile(false), go(`/profiles/${profile.id}/edit`))}>
        <PencilIcon />
        Edit
      </ContextMenuItem>
      <ContextMenuItem disabled={!profile.pinned && full} onSelect={() => void pin(profile, !profile.pinned)}>
        {profile.pinned ? <PinOffIcon /> : <PinIcon />}
        {profile.pinned ? "Unpin" : "Pin"}
        {!profile.pinned && full && <span className="ml-auto text-xs text-muted-foreground">{maxPinned} are</span>}
      </ContextMenuItem>
      <ContextMenuCheckboxItem checked={profile.isDefault} onCheckedChange={(on) => void done(client.settings.update({ defaultProfile: on === true ? profile.id : "" }))}>
        <StarIcon />
        Default bot
      </ContextMenuCheckboxItem>
      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" onSelect={() => remove(profile)}>
        <Trash2Icon />
        Delete
      </ContextMenuItem>
    </ContextMenuContent>
  );
  const newVersion = useNewVersion();
  const pluginNav = usePluginNav();
  return (
    <Sidebar className="bg-sidebar pl-[env(safe-area-inset-left)]">
      <SidebarHeader className="flex-row items-center justify-end pt-[calc(0.5rem+env(safe-area-inset-top))]">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="icon" aria-label="New bot" className="size-10 rounded-full bg-background shadow-sm" onClick={() => (onNew(), setOpenMobile(false))}>
              <PlusIcon />
            </Button>
          </TooltipTrigger>
          <TooltipContent>New bot</TooltipContent>
        </Tooltip>
      </SidebarHeader>
      <SidebarContent>
        {offline && <p className="px-4 text-sm text-destructive">{offline}</p>}
        {pinned.length > 0 && (
          <SidebarGroup aria-label="Pinned">
            <div ref={pins.list} className="flex justify-center gap-1">
              {pinned.map((profile) => (
                <ContextMenu key={profile.id} onOpenChange={(opened) => opened && pins.cancel()}>
                  <ContextMenuTrigger asChild>
                    <div {...pins.item(profile.id)} className="group/pin relative w-24 min-w-0 rounded-2xl select-none data-lifted:bg-sidebar-accent data-lifted:shadow-md">
                      <a
                        href={`/profiles/${profile.id}`}
                        onClick={open}
                        {...watch(profile.id)}
                        data-active={profile.id === active || undefined}
                        className="grid justify-items-center gap-1.5 rounded-2xl px-1 pt-3 pb-2 hover:bg-sidebar-accent data-active:bg-sidebar-accent"
                      >
                        {/* Bigger than the list's 40, and three still fit across. */}
                        {blob(profile, 64, profile.movedAt ? "opacity-50" : "")}
                        <span className={`flex w-full items-center justify-center gap-1 text-sm ${profile.movedAt ? "text-muted-foreground" : ""}`}>
                          <span className="truncate">{profile.name}</span>
                          {profile.private && <LockIcon aria-label="Private" className="size-3 shrink-0 text-muted-foreground" />}
                        </span>
                      </a>
                      <button
                        type="button"
                        aria-label={`Unpin ${profile.name}`}
                        onClick={() => void pin(profile, false)}
                        className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-background text-muted-foreground shadow-sm transition-opacity group-hover/pin:opacity-100 hover:text-foreground focus-visible:opacity-100 md:opacity-0"
                      >
                        <PinOffIcon className="size-3.5" />
                      </button>
                    </div>
                  </ContextMenuTrigger>
                  {menu(profile)}
                </ContextMenu>
              ))}
            </div>
          </SidebarGroup>
        )}
        {problem && <p className="px-4 text-xs text-destructive">{problem}</p>}
        <SidebarGroup>
          <SidebarMenu ref={rows.list}>
            {rest.map((profile) => (
              <ContextMenu key={profile.id} onOpenChange={(opened) => opened && rows.cancel()}>
                <ContextMenuTrigger asChild>
                  <SidebarMenuItem {...rows.item(profile.id)} className="rounded-md select-none data-lifted:bg-sidebar-accent data-lifted:shadow-md">
                    <SidebarMenuButton asChild size="lg" isActive={profile.id === active} className="h-auto gap-3 py-2 pr-9">
                      <a href={`/profiles/${profile.id}`} onClick={open} {...watch(profile.id)}>
                        {/* size-10!: the sidebar button sizes every svg in it as an icon. */}
                        {blob(profile, 40, `size-10! ${profile.movedAt ? "opacity-50" : ""}`)}
                        <span className="grid min-w-0 gap-0.5 leading-tight">
                          <span className={`flex items-center gap-1 text-base ${profile.movedAt ? "text-muted-foreground" : ""}`}>
                            <span className="truncate">{profile.name}</span>
                            {profile.private && <LockIcon aria-label="Private" className="size-3.5! shrink-0 text-muted-foreground" />}
                          </span>
                          <span className="truncate text-muted-foreground">{profile.movedAt ? "Moved to another fxbot" : (profile.preview ?? "No messages yet")}</span>
                        </span>
                      </a>
                    </SidebarMenuButton>
                    <SidebarMenuAction showOnHover aria-label={`Pin ${profile.name}`} title={full ? `Up to ${maxPinned} bots can be pinned` : undefined} disabled={full} onClick={() => void pin(profile, true)} className="top-1/2! -translate-y-1/2 disabled:opacity-0">
                      <PinIcon />
                    </SidebarMenuAction>
                  </SidebarMenuItem>
                </ContextMenuTrigger>
                {menu(profile)}
              </ContextMenu>
            ))}
          </SidebarMenu>
        </SidebarGroup>
        <Place pick={(places) => places.sidebar} props={{}} />
      </SidebarContent>
      <SidebarFooter className="pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
        {/* A new build is waiting (pwa.ts). The page stays on its own build until this reloads it. */}
        {newVersion && (
          <div className="flex items-center gap-2 rounded-md bg-sidebar-accent py-1 pr-1 pl-3 text-sm">
            <span className="flex-1">New version</span>
            <Button size="sm" onClick={reload}>
              Reload
            </Button>
          </div>
        )}
        {/* One row: Settings, then the full library behind a bento button, then plugins. */}
        <div className="flex items-center gap-1">
          <SidebarMenu className="flex-1">
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={location.pathname === "/settings" || location.pathname.startsWith("/settings/")}>
                <a href="/settings" onClick={open}>
                  <SettingsIcon />
                  Settings
                </a>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <a
                href="/library"
                onClick={open}
                aria-label="Library"
                aria-current={location.pathname === "/library" ? "page" : undefined}
                className={buttonVariants({ variant: "ghost", size: "icon", className: "shrink-0 aria-[current=page]:bg-sidebar-accent" })}
              >
                <LayoutDashboardIcon />
              </a>
            </TooltipTrigger>
            <TooltipContent>Library</TooltipContent>
          </Tooltip>
          {pluginNav.map(({ plugin, label, href, icon: Icon, iconKey }) => (
            <Tooltip key={href}>
              <TooltipTrigger asChild>
                <a
                  href={href}
                  onClick={open}
                  aria-label={label}
                  aria-current={location.pathname === href ? "page" : undefined}
                  className={buttonVariants({ variant: "ghost", size: "icon", className: "shrink-0 aria-[current=page]:bg-sidebar-accent" })}
                >
                  {Icon ? <Icon className="size-4" /> : <PluginIcon iconKey={iconKey} size={20} />}
                  <span className="sr-only">{plugin}</span>
                </a>
              </TooltipTrigger>
              <TooltipContent>{label}</TooltipContent>
            </Tooltip>
          ))}
          <Tooltip>
            <TooltipTrigger asChild>
              <a
                href="/plugins"
                onClick={open}
                aria-label="Plugins"
                aria-current={location.pathname === "/plugins" ? "page" : undefined}
                className={buttonVariants({ variant: "ghost", size: "icon", className: "shrink-0 aria-[current=page]:bg-sidebar-accent" })}
              >
                <PuzzleIcon />
              </a>
            </TooltipTrigger>
            <TooltipContent>Plugins</TooltipContent>
          </Tooltip>
        </div>
      </SidebarFooter>
      <SidebarGutter />
    </Sidebar>
  );
}

const label = "grid gap-1.5 text-sm font-medium";

// Thinking levels in plain words. A model's own word for one shows as it is.
const effortNames: Record<string, string> = { none: "Off", minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max" };
const effortName = (level: string) => effortNames[level] ?? level;

// How hard a bot's model thinks: the model's own default, or one of the levels the model offers, from its provider's
// list. A model that offers none shows nothing here, unless the bot has a level from before, which can be cleared. A
// level the model lacks says what runs instead, as the server lowers it.
function ThinkingField({ provider, model, kind, value, onChange }: { provider: string; model: string; kind: string; value: string; onChange: (level: string) => void }) {
  const [efforts, setEfforts] = useState<string[] | undefined>();
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let gone = false;
    setLoaded(false);
    const found = !provider || !model ? Promise.resolve(undefined) : client.providers.models(provider).then((list) => list.find((m) => m.id === model)?.efforts, () => undefined);
    found.then((list) => !gone && (setEfforts(list), setLoaded(true)));
    return () => {
      gone = true;
    };
  }, [provider, model]);
  if (!loaded || (!efforts?.length && !value)) return null;
  const runs = effortFor(value, efforts);
  return (
    <label className={label}>
      Thinking
      <NativeSelect className="w-full" value={value} onChange={(e) => onChange(e.target.value)}>
        <NativeSelectOption value="">Model's default</NativeSelectOption>
        {(efforts ?? []).map((level) => (
          <NativeSelectOption key={level} value={level}>
            {effortName(level)}
          </NativeSelectOption>
        ))}
        {value && !efforts?.includes(value) && <NativeSelectOption value={value}>{`${effortName(value)}: ${runs ? `runs as ${effortName(runs)}` : "not offered"} on this model`}</NativeSelectOption>}
      </NativeSelect>
      <span className="font-normal text-muted-foreground">
        {effortKinds.includes(kind) ? "How hard it thinks before it answers. Higher is slower, and costs more." : "How hard it thinks before it answers. For this provider, it takes effect with a coming update."}
      </span>
    </label>
  );
}

const Problem = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="mx-auto w-full max-w-3xl rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
    {children}
  </p>
);

function Home({ profiles, offline, onNew }: { profiles: Profile[] | null; offline: string; onNew: () => void }) {
  const some = Boolean(profiles?.length);
  return (
    <>
      <Header title="fxbot" />
      {offline && (
        <div className="px-4">
          <Problem>{offline} Retrying…</Problem>
        </div>
      )}
      <Empty className="flex-1">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <MessageCircleDashedIcon />
          </EmptyMedia>
          <EmptyTitle>{profiles === null ? "fxbot" : some ? "Pick a bot" : "No bots yet"}</EmptyTitle>
          <EmptyDescription>{some ? "Choose one from the list, or make another." : "Make a bot to start a conversation."}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={onNew}>New bot</Button>
        </EmptyContent>
      </Empty>
    </>
  );
}

function ProfileForm({ id, onSaved }: { id: string; onSaved: () => void }) {
  const [fields, setFields] = useState<Fields>({ name: "", instructions: "", model: "", provider: "", effort: "", shape: "circle", color: "brown", mood: "bright", head: "none", face: "none", outfit: "none", tint: "own" });
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [providers, setProviders] = useState<Provider[]>([]);
  const [bot, setBot] = useState<Profile | null>(null);
  // Where the bot's chat lives now, so a move to another provider can warn first.
  const [chat, setChat] = useState<{ provider: string; sessionId: string | null }>({ provider: "", sessionId: null });
  useEffect(() => {
    // A voice service a plugin brought serves no chat model, so it's no bot's provider.
    client.providers.list().then((list) => setProviders(list.filter((p) => p.chat !== false)), () => {});
    client.profiles.get(id).then(
      (profile) => {
        const { name, instructions, model, provider, effort, shape, color, mood, head, face, outfit, tint, sessionId } = profile;
        setBot(profile);
        setFields({ name, instructions, model, provider, effort, shape, color, mood, head, face, outfit, tint });
        setChat({ provider, sessionId });
        setLoaded(true);
      },
      (e: Error) => setError(e.message),
    );
  }, [id]);

  const nameOf = (provider: string) => providers.find((p) => p.id === provider)?.name ?? "another provider";
  const moving = Boolean(chat.sessionId && fields.provider !== chat.provider);
  // A look saves by itself, so whatever else is half typed here stays half typed.
  async function saveLook({ shape, color, mood, head, face, outfit, tint }: BotLook) {
    const look = { shape, color, mood, head, face, outfit, tint };
    setBot(await client.profiles.update(id, look));
    setFields((now) => ({ ...now, ...look }));
    onSaved();
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (moving && !confirm(`Moving ${fields.name} to ${nameOf(fields.provider)} starts a new chat. The current one is summarized and carried over, and ${fields.name} can search it.`)) return;
    setBusy(true);
    setError("");
    try {
      const saved = await client.profiles.update(id, fields);
      onSaved();
      go(`/profiles/${saved.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm(`Delete ${fields.name}? Its library items stay in the library, and its conversation files stay on the server.`)) return;
    try {
      await client.profiles.remove(id);
      onSaved();
      go("/");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const set = (key: keyof Fields) => (event: { target: { value: string } }) => setFields({ ...fields, [key]: event.target.value });
  const providerModel = providers.find((p) => p.id === fields.provider)?.model;
  return (
    <>
      <Header title={`Edit ${fields.name || "bot"}`} />
      <main className="flex-1 overflow-y-auto px-4 py-6">
        <form onSubmit={save} className="mx-auto grid max-w-xl gap-5">
          {loaded && (
            <div className="grid justify-items-center gap-3">
              <Blob {...fields} provider={undefined} size={112} follow />
              <LookDialog name={fields.name} look={fields} onSave={saveLook} />
            </div>
          )}
          <label className={label}>
            Name
            <Input required maxLength={200} value={fields.name} onChange={set("name")} disabled={!loaded} />
          </label>
          <label className={label}>
            Provider
            <NativeSelect className="w-full" value={fields.provider} onChange={(e) => setFields({ ...fields, provider: e.target.value, model: "" })} disabled={!loaded}>
              {(!fields.provider || !chat.sessionId) && <NativeSelectOption value="">None</NativeSelectOption>}
              {providers.map((p) => (
                <NativeSelectOption key={p.id} value={p.id}>
                  {p.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {moving && <span className="font-normal text-muted-foreground">Moving starts a new chat that carries a summary of this one.</span>}
          </label>
          <label className={label}>
            Model
            <ModelField id="bot" provider={fields.provider} value={fields.model} onChange={(model) => setFields({ ...fields, model })} placeholder={`Default: ${providerModel || "none set in Settings"}`} />
          </label>
          <ThinkingField
            provider={fields.provider}
            model={fields.model || providerModel || ""}
            kind={providers.find((p) => p.id === fields.provider)?.kind ?? ""}
            value={fields.effort}
            onChange={(effort) => setFields({ ...fields, effort })}
          />
          <label className={label}>
            Instructions
            <Textarea rows={8} className="max-h-[50dvh]" value={fields.instructions} onChange={set("instructions")} disabled={!loaded} />
          </label>
          <BotPlugins profileId={id} />
          {bot && <Place pick={(places) => places.botSettings} props={{ bot }} />}
          {error && <Problem>{error}</Problem>}
          {/* Clear of an iPhone's home indicator, as the message box is. */}
          <div className="sticky -bottom-6 flex justify-between gap-2 border-t bg-background pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <Button type="submit" disabled={busy || !loaded}>
              {busy && moving ? "Summarizing the chat…" : "Save"}
            </Button>
            <Button type="button" variant="destructive" onClick={remove} disabled={!loaded}>
              Delete
            </Button>
          </div>
        </form>
        {/* A form of its own, after the bot's: each change to a memory is saved as it's made. */}
        {bot && (
          <section aria-labelledby="memories" className="mx-auto mt-10 grid max-w-xl gap-3">
            <h2 id="memories" className="font-medium">
              Memories
            </h2>
            <BotMemories profile={bot} version={0} onChange={(saved) => (setBot(saved), onSaved())} />
          </section>
        )}
        {bot && <BotPrivate profile={bot} onChange={(saved) => (setBot(saved), onSaved())} />}
        {bot && <MoveBot profile={bot} onMoved={(moved) => (setBot(moved), onSaved())} />}
      </main>
    </>
  );
}

const newMessageId = () => Date.now().toString(36) + Math.random().toString(36).slice(2);
// Laid out but not painted, and not clickable. Not `invisible`: buttons transition every property, and a transition
// from hidden shows them a frame after the rest.
const hidden = "pointer-events-none opacity-0";
// How many turns a chat shows when it opens, and adds each time it's scrolled to the top.
const turnsAtOnce = 20;

// True once `ready` and the element's content has held its height for 100 ms with every image loaded, or 1.5 s after
// `ready`, whichever is first. Content can grow after its first render, as lazy code and images load.
function useSettled(element: { current: HTMLElement | null }, ready: boolean) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!ready || settled) return;
    const start = performance.now();
    let frame = 0;
    let height = -1;
    let since = start;
    const check = (now: number) => {
      const view = element.current;
      const size = view?.scrollHeight ?? 0;
      const loaded = !view || [...view.querySelectorAll("img")].every((img) => img.complete);
      if (size !== height || !loaded) {
        height = size;
        since = now;
      }
      if (now - since >= 100 || now - start >= 1500) setSettled(true);
      else frame = requestAnimationFrame(check);
    };
    frame = requestAnimationFrame(check);
    return () => cancelAnimationFrame(frame);
  }, [ready, settled]);
  return settled;
}

// A bot's chat, or with `past`, one of its past sessions, which the owner reads and writes in as a chat. The bot's chat
// goes on beside it. A past session shows no earlier chats, and no plugin's places in its header or box.
function Chat({ id, past, profiles, onChange, onShown }: { id: string; past?: string; profiles: Profile[] | null; onChange: () => void; onShown: () => void }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const [profileVersion, setProfileVersion] = useState(0);
  // Its unsent message, kept until it's sent (drafts.ts), and a past session's apart from the bot's chat.
  const draftKey = past ? `${id}/${past}` : id;
  const [draft, setDraft] = useState(() => draftOf(draftKey));
  useEffect(() => keepDraft(draftKey, draft), [draftKey, draft]);
  const [pastSession, setPastSession] = useState<PastSession | null>(null);
  const [attached, setAttached] = useState<Upload[]>([]);
  const attachedNow = useRef(attached);
  const updateAttached = (files: Upload[]) => {
    attachedNow.current = files;
    setAttached(files);
  };
  const [notice, setNotice] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const skills = useSkillPicker(id, box, draft, setDraft);
  const skillNames = new Set(skills.skills.filter((s) => !s.command).map((s) => s.name));
  // A chat that started over, here or on another page, is read again: its new session, and its handoff.
  const reread = () => setProfileVersion((version) => version + 1);
  const moved = (sessionId?: string) => {
    if (sessionId) setProfile((current) => current && { ...current, sessionId });
    reread();
  };
  const session = past ?? profile?.sessionId ?? null;
  const { turns, setTurns, connected, lost, ready } = useTurnStream(id, session, moved, Boolean(past));
  // The turns there when the chat caught up, which aren't scroll anchors: see Thread.
  const replayed = useRef<Set<string> | null>(null);
  if (ready && !replayed.current) replayed.current = new Set(turns.map((turn) => turn.messageId));
  const following = useRef(session);
  following.current = session;
  // A long chat shows its newest turns, and more each time it's scrolled near its top, or while they all fit. Turns
  // that arrive later are added below, so `from` holds still.
  const viewport = useRef<HTMLDivElement>(null);
  const [from, setFrom] = useState<number | null>(null);
  const first = from ?? Math.max(0, turns.length - turnsAtOnce);
  useEffect(() => {
    if (ready && from === null) setFrom(first);
  }, [ready]); // Once, when the chat so far has arrived.
  // Earlier chats, above the handoff once the chat's own turns all show, the same way: their newest, then more. All of
  // them at once was up to 200 turns to draw before the chat showed.
  const [earlierFrom, setEarlierFrom] = useState<number | null>(null);
  const more = () => {
    if (first > 0) setFrom(Math.max(0, first - turnsAtOnce));
    else if (earlierFirst > 0) setEarlierFrom(Math.max(0, earlierFirst - turnsAtOnce));
  };
  const showEarlier = () => {
    const view = viewport.current;
    if (view && view.scrollTop < view.clientHeight / 2) more();
  };
  useEffect(() => {
    const view = viewport.current;
    if (view && view.scrollHeight <= view.clientHeight) more();
  });
  useEffect(() => {
    replayed.current = null;
    setFrom(null);
    setEarlierFrom(null);
  }, [session]);
  const panel = usePanel();
  const beside = useBeside();
  // A provider switch starts a new chat. The earlier ones stay readable above the handoff, though the bot now sees only
  // their summary and its chat_history search.
  const [earlier, setEarlier] = useState<Turn[]>([]);
  const earlierFirst = earlierFrom ?? Math.max(0, earlier.length - turnsAtOnce);
  const switched = Boolean(profile?.handoff) && !past;
  const [earlierRead, setEarlierRead] = useState(false);
  useEffect(() => {
    if (switched) client.profiles.earlier(id).then(setEarlier, () => {}).finally(() => setEarlierRead(true));
  }, [id, switched, profile?.sessionId]);
  // The handoff the chat began from: the bot's, or a past own chat's that was kept.
  const handoff = past ? pastSession?.handoff : profile?.handoff;
  // A bot with no provider cannot send: it points to Settings instead of offering the composer. Nor can a past session
  // that ran on another provider, which says why in the composer's place.
  const why = past ? pastSession?.why : undefined;
  // A bot moved to another fxbot runs nothing here: its chat reads as it was, with Bring back and Delete in the box's
  // place.
  const away = !past && profile?.movedAt ? profile : null;
  const stuck = !profile || !profile.provider || Boolean(away) || (Boolean(past) && (!pastSession || Boolean(why)));
  const [awayProblem, setAwayProblem] = useState("");
  // A bot still running on the other fxbot would run on both, so it asks first, as Delete beside it does.
  const bringBack = () =>
    away &&
    confirm(`Bring ${away.name} back? Delete it on the other fxbot first, or it runs on both.`) &&
    client.profiles.back(id).then(
      (back) => (setProfile(back), setAwayProblem(""), onChange()),
      (e: Error) => setAwayProblem(e.message),
    );
  const removeAway = () =>
    away &&
    confirm(`Delete ${away.name}? Its library items stay in the library. The other fxbot keeps the bot it imported.`) &&
    void client.profiles.remove(id).then(
      () => (onChange(), go("/")),
      (e: Error) => setAwayProblem(e.message),
    );

  // On a narrow screen the box's buttons fold behind one, and open in a row above the text, so the text has the width.
  const [tools, setTools] = useState(false);
  // The box made tall, for reading and editing a long message, which it offers once the message is a few lines long.
  const [tall, setTall] = useState(false);
  // Counted without the blank lines around the words, which Messages' box keeps as empty paragraphs, so a box left with
  // only line breaks doesn't count as long; emptied, the box is small again.
  const words = draft.trim();
  const long = tall || words.includes("\n") || words.length > 80;
  useEffect(() => {
    if (!words) setTall(false);
  }, [words]);

  // The box starts one line tall and grows with its text up to its max height, where it scrolls; made tall, its class
  // sets its height. Only the app's textarea: a plugin's box grows on its own, and one measured as it mounts, before its
  // styles, would keep a height too short.
  useLayoutEffect(() => {
    if (!(box.current instanceof HTMLTextAreaElement)) return;
    box.current.style.height = "auto";
    box.current.style.height = tall ? "" : `${box.current.scrollHeight}px`;
  }, [draft, tall]);

  // Keeps trying, so the chat comes back on its own when the server does.
  useEffect(() => {
    let stopped = false;
    const load = () =>
      client.profiles.get(id).then(
        (loaded) => {
          if (stopped) return;
          setProfile(loaded);
          setError("");
        },
        (e: Error) => {
          if (stopped) return;
          setError(e.message);
          setTimeout(load, 3000);
        },
      );
    load();
    return () => {
      stopped = true;
    };
  }, [id, profileVersion]);

  // The sidebar shows each bot's latest reply and whether it is busy, so the list is read again once the server has
  // taken a message, and as replies finish.
  const finished = turns.filter((turn) => turn.done).length;
  const running = turns.some((turn) => !turn.done);
  // A past session, read again as its turns end, for its title.
  useEffect(() => {
    if (past) client.profiles.session(id, past).then(setPastSession, (e: Error) => setError(e.message));
  }, [id, past, finished]);
  useEffect(() => {
    if (finished) onChange();
  }, [finished]); // Only the count matters; onChange is a new function on every render.
  // And when a turn starts that the owner didn't send, such as an agent's answer or another bot's message, so the bot
  // shows busy, and what waits on that, such as a plugin's cards, looks sooner.
  useEffect(() => {
    if (running) onChange();
  }, [running]);

  // An unsent turn keeps its files' data, so Retry sends them again.
  async function send(text: string, messageId: string, files: Upload[]) {
    const pending = { messageId, text, files, reply: "", done: false };
    setTurns((all) => (all.some((t) => t.messageId === messageId) ? all.map((t) => (t.messageId === messageId ? pending : t)) : [...all, pending]));
    try {
      const { sessionId, handled } = await client.send(id, { text, messageId, files: files.map(({ name, type, data }) => ({ name, type, data })) }, past ? { session: past } : {});
      if (handled) setTurns((all) => all.map((t) => (t.messageId === messageId ? { ...t, done: true, handled } : t)));
      // A message that started the chat over answers from the new session. A past session never moves.
      if (past) {
      } else if (following.current && following.current !== sessionId) moved(sessionId);
      else setProfile((current) => current && { ...current, sessionId });
      onChange();
    } catch (e) {
      const note = `Not sent: ${(e as Error).message}`;
      setTurns((all) => all.map((t) => (t.messageId === messageId && !t.done ? { ...t, done: true, note, unsent: true } : t)));
    }
  }

  // Picked skills go first, as $name, which the server sends along with the message.
  function submit(event: { preventDefault(): void }) {
    event.preventDefault();
    if ((!draft.trim() && !attached.length && !skills.picked.length) || stuck) return;
    send([...skills.picked.map((name) => `$${name}`), draft].filter((part) => part.trim()).join(" "), newMessageId(), attached);
    setDraft("");
    updateAttached([]);
    skills.setPicked([]);
    skills.close();
    setNotice("");
    setTall(false);
    setTools(false);
  }

  // From the picker, a paste, or a drop. The list is copied first, since the browser empties it after the event.
  async function attach(files: File[]) {
    const read = await Promise.allSettled(files.map(readFile));
    const problems = read.flatMap((result) => (result.status === "rejected" ? [(result.reason as Error).message] : []));
    // What fits beside what's attached already, in the order they came.
    const current = attachedNow.current;
    let total = current.reduce((sum, file) => sum + sizeOf(file), 0);
    const left: string[] = [];
    const added = read.flatMap((result) => {
      if (result.status !== "fulfilled") return [];
      if (total + sizeOf(result.value) > maxTogether) return (left.push(result.value.name), []);
      total += sizeOf(result.value);
      return [result.value];
    });
    if (left.length)
      problems.push(`A message's files can be at most 8.5 MiB together, so ${left.join(", ")} ${left.length === 1 ? "wasn't added. Send it" : "weren't added. Send them"} in another message.`);
    if (current.length + added.length > maxFiles) problems.push(`A message takes at most ${maxFiles} files.`);
    updateAttached([...current, ...added].slice(0, maxFiles));
    setNotice(problems.join(" "));
  }

  const offline = error || (!connected && (lost || unreachable));
  // The chat paints once it's whole: its lines, the turns from before a provider switch, and the code, diagrams, and
  // images that finish after the first render. Until then it's hidden. A chat that can't load shows what there is, with the problem.
  // Earlier chats are waited for only when they show at once, above a chat short enough to show whole.
  const whole = Boolean(error) || (profile !== null && (!session || ready || !connected) && (!switched || earlierRead || first > 0));
  const settled = useSettled(viewport, whole);
  // While the chat loads, its bot bounces where the chat will be, after a moment, so a slow link isn't a blank page.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (settled) return;
    const later = setTimeout(() => setSlow(true), 400);
    return () => clearTimeout(later);
  }, [settled]);
  useEffect(() => {
    if (settled) onShown();
  }, [settled]); // Once; onShown is a new function on every render.
  // A chat whose lines are still arriving isn't empty: it shows its messages' place, without the greeting.
  const empty = turns.length === 0 && earlier.length === 0 && (ready || !profile?.sessionId);
  return (
    <div className="flex min-h-0 flex-1">
      <div data-chat className="relative flex min-w-0 flex-1 flex-col">
        {!settled && slow && profile && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden="true">
            <Blob {...profile} size={72} busy />
          </div>
        )}
        {/* The sidebar already shows which bot this is, and whether it is busy, so the name stays only for screen readers.
            A past session's header names it, with a way back to the bot's chat. */}
        <Header
          lead={
            past && (
              <a href={`/profiles/${id}`} onClick={follow} aria-label={`Back to ${profile?.name ?? "the bot"}'s chat`} className={buttonVariants({ variant: "ghost", size: "icon" })}>
                <ArrowLeftIcon />
              </a>
            )
          }
          title={
            past ? (
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="truncate">{pastSession?.title ?? "…"}</span>
                {pastSession && <span className="max-w-[40%] shrink-0 truncate text-sm font-normal text-muted-foreground">{kindOf(pastSession)}</span>}
              </span>
            ) : (
              <span className="sr-only">{profile?.name ?? "Chat"}</span>
            )
          }
        >
          {profile && !past && <Place pick={(places) => places.header} props={{ bot: profile }} />}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Bot panel" aria-expanded={panel.open && !beside.path} onClick={() => (beside.path ? (beside.close(), panel.setOpen(true)) : panel.setOpen(!panel.open))}>
                <PanelRightIcon />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Details and library</TooltipContent>
          </Tooltip>
        </Header>
        {offline && (
          <div className="px-4">
            <Problem>{offline} Retrying…</Problem>
          </div>
        )}
        <MessageScrollerProvider autoScroll>
          {/* The composer keeps its place in the tree, so it keeps focus when the first turn arrives. */}
          <div
            className={`flex min-h-0 flex-1 flex-col ${empty ? "justify-center gap-6 pb-[15dvh]" : ""} ${settled ? "" : hidden}`}
            onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
            onDrop={(e) => {
              if (!e.dataTransfer.files.length || stuck) return;
              e.preventDefault();
              attach([...e.dataTransfer.files]);
            }}
          >
            {empty ? (
              <>
                {handoff && (
                  <div className="px-4">
                    <Handoff text={handoff} />
                  </div>
                )}
                {profile && !profile.provider ? (
                  <div className="grid justify-items-center gap-3 px-4 text-center">
                    <h2 className="text-2xl font-semibold">{profile.name} has no provider</h2>
                    <p className="text-muted-foreground">Add a provider in Settings, then pick it in the bot's settings.</p>
                    <div className="flex gap-2">
                      <a href="/settings/providers" onClick={follow} className={buttonVariants()}>
                        Settings
                      </a>
                      <a href={`/profiles/${id}/edit`} onClick={follow} className={buttonVariants({ variant: "outline" })}>
                        Edit bot
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className="grid justify-items-center gap-4">
                    {profile && <Blob {...profile} size={112} follow busy={running} className={away ? "opacity-50" : ""} />}
                    <h2 className="text-center text-2xl font-semibold">{away ? `${away.name} moved to another fxbot` : profile ? `Talk to ${profile.name}` : "Loading…"}</h2>
                  </div>
                )}
              </>
            ) : (
              <MessageScroller className="flex-1">
                <MessageScrollerViewport ref={viewport} onScroll={showEarlier}>
                  <MessageScrollerContent className="mx-auto w-full max-w-3xl gap-6 px-4 py-4">
                    {first === 0 && <Thread turns={earlier.slice(earlierFirst)} name={profile?.name} color={profile?.color} skills={skillNames} />}
                    {first === 0 && handoff && <Handoff text={handoff} />}
                    <Thread turns={turns.slice(first)} name={profile?.name} color={profile?.color} skills={skillNames} retry={(turn) => send(turn.text, turn.messageId, turn.files ?? [])} anchored={(messageId) => ready && !replayed.current?.has(messageId)} />
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton />
              </MessageScroller>
            )}
            {/* A plugin's part of the chat, above the message box, such as a call waiting for an answer. `reload` reads
                the bot again, so a chat a plugin started is followed. */}
            {profile && (
              <div className="mx-auto grid w-full max-w-3xl gap-2 px-4 pb-2 empty:hidden">
                <Place pick={(places) => places.chat} props={{ bot: profile, reload: reread }} />
              </div>
            )}
            {why && <p className="mx-auto w-full max-w-3xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-sm text-muted-foreground">{why}</p>}
            {away && (
              <div className="mx-auto grid w-full max-w-3xl gap-3 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-sm">
                <p className="text-muted-foreground">
                  {away.name} moved to another fxbot on {new Date(away.movedAt!).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}, and runs nothing here. Bring it back to use it here again,
                  or delete it once it's settled there.
                </p>
                {awayProblem && <Problem>{awayProblem}</Problem>}
                <div className="flex gap-2">
                  <Button type="button" onClick={() => void bringBack()}>
                    Bring back
                  </Button>
                  <Button type="button" variant="destructive" onClick={removeAway}>
                    Delete
                  </Button>
                </div>
              </div>
            )}
            <form ref={form} onSubmit={submit} className={`relative mx-auto w-full max-w-3xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] ${why || away ? "hidden" : ""}`}>
              <SkillMenu picker={skills} />
              {notice && <p className="px-4 pb-2 text-sm text-destructive">{notice}</p>}
              {/* Wraps so the files take the first row and the text and buttons the second; the buttons stay at the bottom as the text grows. */}
              <InputGroup className="h-auto flex-wrap items-end rounded-3xl bg-background px-1">
                {(attached.length > 0 || skills.picked.length > 0) && (
                  <div className="order-first flex w-full flex-wrap gap-2 px-2 pt-2">
                    {skills.picked.length > 0 && <SkillChips names={skills.picked} remove={(name) => skills.setPicked((all) => all.filter((n) => n !== name))} />}
                    {attached.length > 0 && <Files files={attached} remove={(i) => updateAttached(attachedNow.current.toSpliced(i, 1))} />}
                  </div>
                )}
                {/* The format bar, above the text, for the box in this form, the app's or a plugin's (format-bar.tsx). */}
                <Suspense fallback={null}>
                  <FormatBar within={form} className="order-first px-1 pt-1.5" />
                </Suspense>
                {/* The buttons, mounted once: beside the text on a wide screen, and on a narrow one a row above it, shown by +. */}
                <InputGroupAddon align="inline-start" className={`pb-1.5 ${tools ? "max-sm:w-full max-sm:justify-start max-sm:pt-2 max-sm:pb-0" : "max-sm:hidden"}`}>
                  <input ref={picker} type="file" multiple hidden onChange={(e) => attach([...(e.target.files ?? [])]).then(() => (e.target.value = ""))} />
                  <InputGroupButton size="icon-sm" className="rounded-full" disabled={stuck} aria-label="Attach files" onClick={() => picker.current?.click()}>
                    <PaperclipIcon />
                  </InputGroupButton>
                  <Suspense fallback={null}>
                    <FormatButton />
                  </Suspense>
                  {profile && !past && <Place pick={(places) => places.composer} props={{ bot: profile, setDraft, attach: (files: File[]) => void attach(files) }} />}
                </InputGroupAddon>
                <InputGroupAddon align="inline-start" className="pb-1.5 sm:hidden">
                  <InputGroupButton size="icon-sm" className="rounded-full" aria-label={tools ? "Hide the buttons" : "More: attach files and more"} aria-expanded={tools} onClick={() => setTools(!tools)}>
                    {tools ? <XIcon /> : <PlusIcon />}
                  </InputGroupButton>
                </InputGroupAddon>
                <MessageBox
                  bot={profile}
                  ref={box}
                  rows={1}
                  aria-label="Message"
                  className={tall ? "h-[45dvh] max-h-[45dvh] min-h-0 py-3 sm:h-[60dvh] sm:max-h-[60dvh]" : "max-h-48 min-h-0 py-3"}
                  placeholder={profile ? (stuck ? "No provider yet" : `Message ${profile.name}${skills.skills.length ? ", or $ for a skill" : ""}`) : "Loading…"}
                  value={draft}
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={skills.open}
                  aria-controls="skill-picker"
                  aria-activedescendant={skills.open && skills.matches.length ? `skill-option-${skills.active}` : undefined}
                  onChange={(e) => (setDraft(e.target.value), skills.track(e.target.value, e.target.selectionStart))}
                  onFocus={() => void skills.load()}
                  onBlur={() => skills.close()}
                  onKeyDown={(e) => skills.key(e) || (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && (!touch || e.metaKey || e.ctrlKey) && submit(e))}
                  onPaste={(e) => {
                    if (!e.clipboardData.files.length) return;
                    // Text pasted with a picture of itself, as from a spreadsheet, keeps the text as well.
                    if (!e.clipboardData.getData("text/plain")) e.preventDefault();
                    attach([...e.clipboardData.files]);
                  }}
                  disabled={stuck}
                />
                <InputGroupAddon align="inline-end" className={`pb-1.5 ${long ? "flex-col justify-between self-stretch pt-1.5" : ""}`}>
                  {long && (
                    <InputGroupButton size="icon-sm" className="rounded-full" aria-label={tall ? "Make the box small" : "Make the box tall"} aria-pressed={tall} onClick={() => setTall(!tall)}>
                      {tall ? <Minimize2Icon /> : <Maximize2Icon />}
                    </InputGroupButton>
                  )}
                  {/* With a turn running, a message joins it, and an empty box can stop it. */}
                  {running && !draft.trim() && !attached.length && !skills.picked.length ? (
                    <InputGroupButton variant="default" size="icon-sm" className="rounded-full" aria-label="Stop" onClick={() => void client.profiles.stop(id, past).catch(() => {})}>
                      <SquareIcon className="fill-current" />
                    </InputGroupButton>
                  ) : (
                    <InputGroupButton type="submit" variant="default" size="icon-sm" className="rounded-full" disabled={stuck || (!draft.trim() && !attached.length && !skills.picked.length)} aria-label="Send">
                      <ArrowUpIcon />
                    </InputGroupButton>
                  )}
                </InputGroupAddon>
              </InputGroup>
            </form>
          </div>
        </MessageScrollerProvider>
      </div>
      {beside.path ? <BesidePanel path={beside.path} close={beside.close} /> : profile && <BotPanel profile={profile} profiles={profiles} panel={panel} version={finished} />}
    </div>
  );
}

// A touch screen's Return makes a new line, as Shift+Enter does on a computer, so a long message can be written in lines;
// its send button sends, and so does Cmd or Ctrl+Enter, as on a keyboard plugged into a tablet.
const touch = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

// A message's bubble: the bot's hue, only as dark as white text needs, so it's at least 4.5:1 by WCAG and Lc 75 by APCA.
// Bots' own colors are mid-tones, picked for their blobs, and on amber, green, and teal neither white nor black reads.
const bubbles: Record<Color, string> = {
  black: "#1f1f1f",
  brown: "#9b6a3f",
  red: "#d83b43",
  orange: "#cb4f04",
  amber: "#a86800",
  green: "#0b8840",
  teal: "#108576",
  blue: "#2b72e5",
  purple: "#8757f1",
  pink: "#d1368e",
  gray: "#767676",
};

// What the owner or a plugin said, as a turn's opening or where it joined one, in the bot's own color. Skills the
// message starts with show as chips. A folded message, opened, isn't the owner's, so it sits on the other side, in grey.
function Said({ text, files, from, via, color, skills, folded }: { text: string; files?: Upload[]; from?: string; via?: string; color?: Color; skills: Set<string>; folded?: boolean }) {
  const named = leadingSkills(text, skills);
  return (
    <Message align={folded ? "start" : "end"}>
      <MessageContent>
        {(from || via) && <p className={`text-xs text-muted-foreground ${folded ? "" : "text-right"}`}>{from ? `From ${from}` : `via ${via}`}</p>}
        {named.skills.length ? <SkillChips className="flex-wrap justify-end" names={named.skills} /> : null}
        {files?.length ? <Files className="flex-wrap justify-end" files={files} /> : null}
        {named.rest && (
          <Bubble align={folded ? "start" : "end"} variant="muted">
            <BubbleContent className="said-md" data-color={color && !folded ? "" : undefined} style={color && !folded ? { background: bubbles[color], color: "#ffffff" } : undefined}>
              <SaidMarkdown text={named.rest} />
            </BubbleContent>
          </Bubble>
        )}
      </MessageContent>
    </Message>
  );
}

type Joined = Extract<NonNullable<Turn["parts"]>[number], { type: "user" }>;

// Messages that joined a turn, in place: each run a plugin folds is one pill, and the rest show as said.
function JoinedMessages({ messages, color, skills }: { messages: Joined[]; color?: Color; skills: Set<string> }) {
  const fold = useFold();
  const folds = (message: Joined) => Boolean(message.id && fold.message(message.id));
  const runs: Joined[][] = [];
  for (const message of messages) {
    const last = runs.at(-1);
    if (last && folds(message) && folds(last[0])) last.push(message);
    else runs.push([message]);
  }
  return runs.map((run, i) =>
    folds(run[0]) ? (
      <Fold key={i} items={run.map((message) => ({ name: message.from, bot: fold.message(message.id!)?.bot }))}>
        {run.map((message, j) => (
          <Said key={j} {...message} skills={skills} folded />
        ))}
      </Fold>
    ) : (
      <Said key={i} {...run[0]} color={color} skills={skills} />
    ),
  );
}

// A turn's reply with its actions.
function TurnReply({ turn, name, color, skills, retry }: { turn: Turn; name?: string; color?: Color; skills: Set<string>; retry?: () => void }) {
  return (
    <Message>
      <MessageContent>
        <Reply turn={turn} name={name} said={(messages) => <JoinedMessages messages={messages} color={color} skills={skills} />} />
        {turn.handled && <p className="text-sm text-muted-foreground">A plugin took this message.</p>}
        {turn.note && (
          <p className="text-sm text-destructive">
            {turn.note}{" "}
            {turn.unsent && retry && (
              <Button size="xs" variant="outline" onClick={retry}>
                Retry
              </Button>
            )}
          </p>
        )}
        {turn.done && turn.reply && (
          <MessageFooter>
            <CopyButton text={turn.reply} />
          </MessageFooter>
        )}
      </MessageContent>
    </Message>
  );
}

// A chat's turns: the person's message as the scroll anchor, then the reply. What a plugin folds is one pill between the
// things said to the owner: a run of turns folded whole, and perhaps one whose message alone folds, since its reply is for
// the owner. The owner's words inside a turn keep it in view, so they never go into a pill.
// `anchored` says which of the owner's messages the scroller brings to the top as they arrive: only what came after the
// chat caught up. A message from before, whose turn a plugin's fold swaps for a pill once the plugins load, would
// otherwise pull a chat that opened at its end back up to it.
function Thread({ turns, name, color, skills, retry, anchored }: { turns: Turn[]; name?: string; color?: Color; skills: Set<string>; retry?: (turn: Turn) => void; anchored?: (messageId: string) => boolean }) {
  const fold = useFold();
  const runs: { folded: Turn[]; shown?: Turn }[] = [];
  for (const turn of turns) {
    const how = fold.message(turn.messageId);
    const whole = how?.fold === "turn" && !turn.parts?.some((part) => part.type === "user" && !part.from);
    const last = runs.at(-1);
    if (!how) runs.push({ folded: [], shown: turn });
    else if (last?.folded.length && !last.shown) (last.folded.push(turn), (last.shown = whole ? undefined : turn));
    else runs.push({ folded: [turn], shown: whole ? undefined : turn });
  }
  // What a pill counts of a turn: its message, and if it folded whole, what joined it and what it sent. Such a turn ends by
  // answering what started it, unless that was the last it sent.
  const counted = (turn: Turn, shown?: Turn) => {
    const how = fold.message(turn.messageId);
    const items: Folded[] = [{ name: turn.from, bot: how?.bot }];
    if (turn === shown) return items;
    let last: Folded | undefined;
    for (const part of turn.parts ?? []) {
      const joined = part.type === "user" && part.id ? fold.message(part.id) : undefined;
      if (part.type === "user" && joined) items.push({ name: part.from, bot: joined.bot });
      const sent = part.type === "tool" ? fold.tool(part) : undefined;
      if (sent) items.push((last = { sent: true, ...sent }));
    }
    if (turn.done && turn.reply.trim() && !(last && (last.bot ? last.bot === how?.bot : last.name === turn.from))) items.push({ sent: true, name: turn.from, bot: how?.bot });
    return items;
  };
  return runs.map(({ folded, shown }) => {
    const first = folded[0];
    // A plugin's pill, in the middle of the chat.
    if (!first && shown?.pill)
      return (
        <MessageScrollerItem key={shown.messageId} messageId={shown.messageId}>
          <PillEntry pill={shown.pill} />
        </MessageScrollerItem>
      );
    return (
      <Fragment key={(first ?? shown)!.messageId}>
        {first && (
          <MessageScrollerItem messageId={`${first.messageId}-fold`}>
            <Fold items={folded.flatMap((turn) => counted(turn, shown))} busy={folded.some((turn) => turn !== shown && !turn.done)}>
              {folded.map((turn) => (
                <Fragment key={turn.messageId}>
                  <Said text={turn.text} files={turn.files} from={turn.from} via={turn.via} skills={skills} folded />
                  {turn !== shown && <TurnReply turn={turn} name={name} color={color} skills={skills} />}
                </Fragment>
              ))}
            </Fold>
          </MessageScrollerItem>
        )}
        {!first && shown && (shown.text || shown.files?.length) ? (
          <MessageScrollerItem messageId={`${shown.messageId}-user`} scrollAnchor={anchored?.(shown.messageId) ?? false}>
            <Said text={shown.text} files={shown.files} from={shown.from} via={shown.via} color={color} skills={skills} />
          </MessageScrollerItem>
        ) : null}
        {shown && (
          <MessageScrollerItem messageId={`${shown.messageId}-reply`}>
            <TurnReply turn={shown} name={name} color={color} skills={skills} retry={retry && (() => retry(shown))} />
          </MessageScrollerItem>
        )}
      </Fragment>
    );
  });
}

// Files in the composer, as shadcn's Attachment chips with a remove button, or on a sent message, where images come
// first, at a readable size, and open larger in a dialog, and a text file opens its library file.
function Files({ files, remove, className = "" }: { files: Upload[]; remove?: (index: number) => void; className?: string }) {
  const image = (file: Upload) => Boolean(file.url) && file.type.startsWith("image/");
  const shown = remove ? files : [...files.filter(image), ...files.filter((file) => !image(file))];
  return (
    <AttachmentGroup className={className}>
      {shown.map((file, i) =>
        !remove && image(file) ? (
          <Dialog key={i}>
            <DialogTrigger className="flex-none cursor-zoom-in" aria-label={`Open ${file.name}`}>
              <img src={file.url} alt={file.name} className="max-h-48 max-w-48 rounded-xl border object-cover" />
            </DialogTrigger>
            <DialogContent aria-describedby={undefined} className="w-fit p-2 pt-11 sm:max-w-[calc(100%-4rem)]">
              <DialogTitle className="absolute top-4 right-12 left-3 truncate text-sm">{file.name}</DialogTitle>
              <img src={file.url} alt={file.name} className="max-h-[calc(100dvh-8rem)] max-w-[calc(100vw-3rem)] rounded-lg" />
            </DialogContent>
          </Dialog>
        ) : (
          <Attachment key={i} size="sm">
            {!remove && file.url && (
              <AttachmentTrigger asChild>
                <a href={file.url} target="_blank" rel="noreferrer" aria-label={`Open ${file.name}`} />
              </AttachmentTrigger>
            )}
            <AttachmentMedia variant={image(file) ? "image" : "icon"}>{image(file) ? <img src={file.url} alt="" /> : <FileTextIcon />}</AttachmentMedia>
            <AttachmentContent>
              <AttachmentTitle>{file.name}</AttachmentTitle>
            </AttachmentContent>
            {remove && (
              <AttachmentActions>
                <AttachmentAction type="button" aria-label={`Remove ${file.name}`} onClick={() => remove(i)}>
                  <XIcon />
                </AttachmentAction>
              </AttachmentActions>
            )}
          </Attachment>
        ),
      )}
    </AttachmentGroup>
  );
}

// The summary a provider switch carried over, folded at the top of the chat it started.
function Handoff({ text }: { text: string }) {
  const [first, ...summary] = text.split("\n\n");
  // Since 0.11.1 the heading ends with when the chat it sums up ran, and when it was written.
  const head = first.replace(/ \((?:from .+; )?written [^()]+\):$/, ":");
  const from = /moved from (.+) to .+:$/.exec(head)?.[1];
  const startedOver = /started over:$/.test(head);
  const idle = /summarized after \d+ minutes idle:$/.test(head);
  const compacted = /compacted when the owner asked:$/.test(head);
  return (
    <Collapsible className="mx-auto w-full max-w-3xl rounded-xl border px-3 py-2 text-sm">
      <div className="flex items-center gap-2">
        <CollapsibleTrigger className="group flex flex-1 items-center gap-2 text-left font-medium">
          <ChevronRightIcon className="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-90" />
          {idle ? "Compacted while idle" : compacted ? "Compacted" : startedOver ? "Started over" : `Continued from ${from ?? "an earlier chat"}`}
        </CollapsibleTrigger>
        {idle && (
          <span className="shrink-0 text-xs text-muted-foreground">
            Turn off in{" "}
            <a href="/settings" onClick={follow} className="underline underline-offset-4">
              Settings
            </a>
          </span>
        )}
      </div>
      <CollapsibleContent className="pt-2 whitespace-pre-wrap text-muted-foreground">{summary.join("\n\n")}</CollapsibleContent>
    </Collapsible>
  );
}


function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Copy" onClick={copy}>
          {copied ? <CheckIcon /> : <CopyIcon />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>Copy</TooltipContent>
    </Tooltip>
  );
}

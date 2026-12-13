import type {
  Plugin,
  BotSkill,
  McpPreview,
  PluginRef,
  PluginRequest,
  McpSearch,
  PluginSecrets,
  Catalog,
  Fields,
  LibraryItem,
  LibraryPage,
  LibraryQuery,
  LocalServer,
  Message,
  PastSession,
  Model,
  NewProvider,
  OAuthAttempt,
  OAuthStatus,
  PackagePlugin,
  PluginPage,
  PackagePreview,
  RepoRef,
  PackageSearch,
  Profile,
  ProfileUpdate,
  Provider,
  ProviderUpdate,
  Settings,
  SignIn,
  SignInStatus,
  SkillPreview,
  SkillRef,
  SkillSearch,
  StreamLine,
  Pill,
  Team,
  UpdateStatus,
  Upload,
  EmbeddingStatus,
  LocalEmbedder,
  Memory,
  MoveCounts,
  MovePreview,
  MoveStep,
} from "./types.ts";

export type * from "./types.ts";
export { colors, effortFor, effortKinds, effortLadder, embeddingKinds, faces, heads, itemKinds, kinds, maxPinned, moods, outfits, pluginReaches, shapes, tints } from "./types.ts";
export { iconSeed, pluginIcon, type PluginIcon, type Tones } from "./plugin-icon.ts";

export const unreachable = "Cannot reach the server.";

// What an answer that isn't fxbot's says: fxbot's own error, else the words of what answered in its place, such as web
// pairing's "Not connected to your fxbot.", when they're one short line, else its status. A proxy's error page is HTML.
function answered(status: number, text: string) {
  let error: unknown;
  try {
    error = JSON.parse(text)?.error;
  } catch {}
  if (typeof error === "string" && error) return error;
  const words = text.trim();
  if (words && words.length <= 200 && !/[\n<]/.test(words)) return `${words} (HTTP ${status})`;
  return `${unreachable} Something in front of it answered HTTP ${status}.`;
}

export type ClientOptions = {
  /** The server's origin. Default: the page's own. */
  baseUrl?: string;
  /** Hears the version the server names on each answer, so a page can notice a new one. */
  onVersion?: (version: string) => void;
};

export type StreamOptions = {
  /** Where to start: 0 replays the whole chat. */
  cursor?: number;
  /** The session `cursor` is in. When the chat has moved from it, the stream is the moved line alone. */
  session?: string;
  /** `session` is one of the bot's past sessions, which never moves. */
  past?: boolean;
  /** Stops the stream. */
  signal?: AbortSignal;
  /** Hears the connection drop and come back. A drop says why: the server's error, or what answered in its place, or
   * `unreachable` when nothing did. */
  onConnection?: (connected: boolean, why?: string) => void;
  /** Hears each connection catch up: every line the chat had when it opened has been yielded. */
  onCaughtUp?: () => void;
};

// A typed client for an fxbot server's /api routes, for a page or a script. It carries no credentials: secrets stay
// with the server, which calls the SDK. Each call throws an Error with the server's message, or `unreachable`.
export function createClient({ baseUrl = "", onVersion }: ClientOptions = {}) {
  async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${baseUrl}/api${path}`, {
        method,
        headers: { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new Error(unreachable);
    }
    const version = res.headers.get("x-fxbot-version");
    if (version) onVersion?.(version);
    // A body that is not JSON comes from something in front of fxbot, such as a proxy in front of a stopped server.
    const text = await res.text().catch(() => "");
    let data: T | null = null;
    try {
      data = JSON.parse(text);
    } catch {}
    if (!res.ok || data === null) throw new Error(answered(res.status, text));
    return data;
  }

  // A long step, such as moving a bot: its progress as it comes, then what it answers. The server sends NDJSON, a line
  // for each step, then `{ result }`, or `{ error }` once it has begun.
  async function progressed<T>(path: string, body: unknown, onStep?: (step: MoveStep) => void): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${baseUrl}/api${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    } catch {
      throw new Error(unreachable);
    }
    if (!res.ok || !res.body) {
      const text = await res.text().catch(() => "");
      throw new Error(answered(res.status, text));
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = "";
    for (;;) {
      const { done, value } = await reader.read().catch(() => ({ done: true, value: undefined }));
      const lines = (rest + (value ?? "")).split("\n");
      rest = done ? "" : lines.pop()!;
      for (const line of lines.filter((l) => l.trim())) {
        const got = JSON.parse(line) as MoveStep & { result?: T; error?: string };
        if (got.error) throw new Error(got.error);
        if ("result" in got) return got.result as T;
        onStep?.(got);
      }
      if (done) throw new Error("The server stopped before it finished. Look at the bot's state before trying again.");
    }
  }

  // Every line of a bot's chat from `cursor` on, then each new one, until `signal` aborts. After a dropped
  // connection it asks again from the last cursor it read, every 2 seconds. A `moved` line, when the chat starts over,
  // is the last: a cursor of the old session means nothing in the new one.
  async function* stream(id: string, { cursor = 0, session, past, signal, onConnection, onCaughtUp }: StreamOptions = {}): AsyncGenerator<StreamLine> {
    let epoch = 0;
    while (!signal?.aborted) {
      // Only a stream that couldn't open, or broke, is a lost connection. One the server closed, such as while a bot's
      // provider restarts, is opened again without saying so.
      let failed = false;
      let why = unreachable;
      try {
        const res = await fetch(
          past && session
            ? `${baseUrl}/api/profiles/${id}/sessions/${encodeURIComponent(session)}/stream?${new URLSearchParams({ cursor: String(cursor) })}`
            : `${baseUrl}/api/profiles/${id}/stream?${new URLSearchParams({ cursor: String(cursor), ...(session ? { session } : {}) })}`,
          { signal },
        );
        if (!res.ok || !res.body) {
          why = answered(res.status, await res.text().catch(() => ""));
          throw new Error(why);
        }
        const version = res.headers.get("x-fxbot-version");
        if (version) onVersion?.(version);
        onConnection?.(true);
        // The chat's newest line when the server opened the stream. A server without the header is caught up at once.
        const end = Number(res.headers.get("x-fxbot-end") ?? 0);
        let behind = true;
        const caughtUp = () => {
          if (!behind || cursor < end) return;
          behind = false;
          onCaughtUp?.();
        };
        caughtUp();
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let rest = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          const parts = (rest + value).split("\n");
          rest = parts.pop()!;
          for (const part of parts.filter(Boolean)) {
            const line: StreamLine = JSON.parse(part);
            cursor = line.cursor ?? cursor;
            // libfx's rule: hide a line whose epoch is lower than one before it.
            if (line.epoch !== undefined && line.epoch < epoch) {
              caughtUp();
              continue;
            }
            epoch = line.epoch ?? epoch;
            yield line;
            if (line.type === "moved") return;
            caughtUp();
          }
        }
      } catch {
        failed = true;
      }
      if (signal?.aborted) return;
      if (failed) onConnection?.(false, why);
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  return {
    health: () => call<{ ok: true; version: string }>("/health"),
    // The running version and the newest release. `start` updates to that release, where Settings can.
    update: {
      get: () => call<UpdateStatus>("/update"),
      start: () => call<UpdateStatus>("/update", "POST"),
    },
    profiles: {
      list: () => call<Profile[]>("/profiles"),
      get: (id: string) => call<Profile>(`/profiles/${id}`),
      create: (fields: Partial<Fields> & { name: string }) => call<Profile>("/profiles", "POST", fields),
      update: (id: string, fields: ProfileUpdate) => call<Profile>(`/profiles/${id}`, "PATCH", fields),
      // The owner's order for some bots: the whole list comes back in its new order.
      order: (ids: string[]) => call<Profile[]>("/profiles/order", "PUT", { ids }),
      // Stops the turn running in the bot's chat, or in one of its past sessions.
      stop: (id: string, session?: string) => call<{ ok: true }>(session ? `/profiles/${id}/sessions/${encodeURIComponent(session)}/stop` : `/profiles/${id}/stop`, "POST"),
      // The bot's past sessions, newest first, 20 at a time: `next` is the next page's `before`, or null at the end.
      sessions: (id: string, { before, limit }: { before?: string; limit?: number } = {}) =>
        call<{ sessions: PastSession[]; next: string | null }>(`/profiles/${id}/sessions?${new URLSearchParams({ ...(before ? { before } : {}), ...(limit ? { limit: String(limit) } : {}) })}`),
      // One of them, with the handoff an own chat began from, when it was kept.
      session: (id: string, session: string) => call<PastSession>(`/profiles/${id}/sessions/${encodeURIComponent(session)}`),
      remove: (id: string) => call<{ ok: true }>(`/profiles/${id}`, "DELETE"),
      // Moves the bot to another fxbot: one file, locked with the passphrase, to download from moves.url once. The bot
      // runs nothing here from then on. Since 0.15.0.
      export: (id: string, passphrase: string, onStep?: (step: MoveStep) => void) =>
        progressed<{ file: string; size: number; name: string }>(`/profiles/${id}/export`, { passphrase }, onStep),
      // What its file would hold: chats, messages, memories, and library items and their bytes. Since 0.15.0.
      exportCounts: (id: string) => call<MoveCounts>(`/profiles/${id}/export`),
      // A moved bot, back to run here. Since 0.15.0.
      back: (id: string) => call<Profile>(`/profiles/${id}/back`, "POST"),
      // Finished turns from the bot's chats before its current one, oldest first.
      earlier: (id: string) => call<Turn[]>(`/profiles/${id}/earlier`),
      // The bot's skills, for the $ and / picker.
      skills: (id: string) => call<BotSkill[]>(`/profiles/${id}/skills`),
      // What the bot keeps: newest first, or the matches for a search.
      memories: {
        list: (id: string, query = "") => call<Memory[]>(`/profiles/${id}/memories${query.trim() ? `?query=${encodeURIComponent(query.trim())}` : ""}`),
        add: (id: string, text: string) => call<Memory>(`/profiles/${id}/memories`, "POST", { text }),
        update: (id: string, memoryId: string, text: string) => call<Memory>(`/profiles/${id}/memories/${memoryId}`, "PATCH", { text }),
        remove: (id: string, memoryId: string) => call<{ ok: true }>(`/profiles/${id}/memories/${memoryId}`, "DELETE"),
        // Makes one the team's: it leaves the bot's list, and every bot reads it. Since 0.10.0.
        share: (id: string, memoryId: string) => call<Memory>(`/profiles/${id}/memories/${memoryId}/share`, "POST"),
      },
    },
    // A bot's file on its way between fxbots: sent here, previewed, and imported, or an export's to download. Files
    // are kept an hour. Since 0.15.0.
    moves: {
      // Sends the file, as it is read, with its progress in bytes where the page can tell.
      upload(file: Blob, onProgress?: (sent: number, size: number) => void) {
        if (typeof XMLHttpRequest === "undefined" || !onProgress)
          return fetch(`${baseUrl}/api/moves`, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: file }).then(
            async (res) => {
              const text = await res.text().catch(() => "");
              if (!res.ok) throw new Error(answered(res.status, text));
              return JSON.parse(text) as { file: string; size: number };
            },
            () => {
              throw new Error(unreachable);
            },
          );
        return new Promise<{ file: string; size: number }>((done, failed) => {
          const xhr = new XMLHttpRequest();
          xhr.open("PUT", `${baseUrl}/api/moves`);
          xhr.setRequestHeader("content-type", "application/octet-stream");
          xhr.upload.onprogress = (event) => onProgress(event.loaded, event.total || file.size);
          xhr.onerror = () => failed(new Error(unreachable));
          xhr.onload = () => {
            try {
              if (xhr.status >= 200 && xhr.status < 300) return done(JSON.parse(xhr.responseText));
            } catch {}
            failed(new Error(answered(xhr.status, xhr.responseText)));
          };
          xhr.send(file);
        });
      },
      preview: (file: string, passphrase: string) => call<MovePreview>(`/moves/${file}/preview`, "POST", { passphrase }),
      // The bot arrives, on at once. `leaveOut` names plugins whose parts stay behind.
      import: (file: string, passphrase: string, leaveOut: string[] = [], onStep?: (step: MoveStep) => void) =>
        progressed<{ bot: string; notes: string[] }>(`/moves/${file}/import`, { passphrase, leaveOut }, onStep),
      // An export's file, for a link the browser downloads. It's removed once downloaded.
      url: (file: string) => `${baseUrl}/api/moves/${file}`,
      remove: (file: string) => call<{ ok: true }>(`/moves/${file}`, "DELETE"),
    },
    // The team's memories, which every bot reads: newest first, or the matches for a search. Since 0.10.0.
    memories: {
      list: (query = "") => call<Memory[]>(`/memories${query.trim() ? `?query=${encodeURIComponent(query.trim())}` : ""}`),
      add: (text: string) => call<Memory>("/memories", "POST", { text }),
      update: (id: string, text: string) => call<Memory>(`/memories/${id}`, "PATCH", { text }),
      remove: (id: string) => call<{ ok: true }>(`/memories/${id}`, "DELETE"),
    },
    settings: {
      get: () => call<Settings>("/settings"),
      // Any of the fields. `local` asks the machine to run its local embedder on the CPU or a GPU.
      update: (settings: Partial<Settings> & { local?: LocalEmbedder }) => call<Settings>("/settings", "PATCH", settings),
      // How far memory search's vectors have got.
      embedding: () => call<EmbeddingStatus>("/settings/embedding"),
    },
    // A key goes to the server once and never comes back: a listed provider says only whether it holds one.
    providers: {
      list: () => call<Provider[]>("/providers"),
      add: (provider: NewProvider) => call<Provider>("/providers", "POST", provider),
      update: (id: string, fields: ProviderUpdate) => call<Provider>(`/providers/${id}`, "PATCH", fields),
      remove: (id: string) => call<{ ok: true }>(`/providers/${id}`, "DELETE"),
      models: (id: string) => call<Model[]>(`/providers/${id}/models`),
      teams: (id: string) => call<Team[]>(`/providers/${id}/teams`),
      // What the Add provider page offers.
      catalog: () => call<Catalog>("/providers/catalog"),
      // The local servers that answer at their usual address on the server's machine.
      local: () => call<LocalServer[]>("/providers/local"),
    },
    // A sign-in: show its link and code, or send the browser to its page, then poll until it is done or failed. `paste`
    // asks a sign-in that can come back to this page to show a code instead, which `code` sends.
    signIns: {
      start: (kind: string, provider?: string, way?: "paste") => call<SignIn>("/sign-ins", "POST", { kind, provider, way }),
      get: (id: string) => call<SignInStatus>(`/sign-ins/${id}`),
      cancel: (id: string) => call<{ ok: true }>(`/sign-ins/${id}`, "DELETE"),
      code: (id: string, code: string) => call<SignInStatus>(`/sign-ins/${id}/code`, "POST", { code }),
    },
    // Every bot's files, newest saved first. A file itself is read through the item's `url`.
    library: {
      list: ({ q, profileId, kind, before, limit }: LibraryQuery = {}) => {
        const params = new URLSearchParams(Object.entries({ q, profile: profileId, kind, before, limit }).flatMap(([key, value]) => (value === undefined || value === "" ? [] : [[key, String(value)]])));
        return call<LibraryPage>(`/library${params.size ? `?${params}` : ""}`);
      },
      get: (id: string) => call<LibraryItem>(`/library/${id}`),
      remove: (id: string) => call<{ ok: true }>(`/library/${id}`, "DELETE"),
    },
    // Plugins: MCP servers, skills, and packages. Preview one, then add it with the preview's hash. Header values and an OAuth
    // client go to the server once and never come back.
    plugins: {
      requests: () => call<PluginRequest[]>("/plugin-requests"),
      dismiss: (id: string) => call<void>(`/plugin-requests/${id}`, "DELETE"),
      approve: (id: string, hash: string) => call<Plugin>(`/plugin-requests/${id}`, "POST", { hash }),
      list: () => call<Plugin[]>("/plugins"),
      preview: <R extends PluginRef>(ref: R) => call<R extends SkillRef ? SkillPreview : R extends RepoRef ? PackagePreview : McpPreview>("/plugins/preview", "POST", { ref }),
      add: (ref: PluginRef, hash: string) => call<Plugin>("/plugins", "POST", { ref, hash }),
      // The registry's entries; `everything` also asks the official registry, unmoderated.
      search: (q: string, { kind, everything }: { kind?: string; everything?: boolean } = {}) =>
        call<McpSearch>(`/plugins/search?${new URLSearchParams({ q, ...(kind ? { kind } : {}), ...(everything ? { everything: "1" } : {}) })}`),
      // fxbot's skills list, then skills.sh's results for 2 characters or more.
      searchSkills: (q: string) => call<SkillSearch>(`/plugins/search?${new URLSearchParams({ q, kind: "skill" })}`),
      // fxbot's plugins list.
      searchPackages: (q: string) => call<PackageSearch>(`/plugins/search?${new URLSearchParams({ q, kind: "package" })}`),
      // One of an installed skill's files; SKILL.md by default.
      readSkill: (id: string, file?: string) => call<{ text: string }>(`/plugins/${id}/skills?${new URLSearchParams(file ? { file } : {})}`).then((r) => r.text),
      // Moves a plugin to the newer definition its page showed, with that page's hash.
      update: (id: string, hash: string) => call<Plugin>(`/plugins/${id}/update`, "POST", { hash }),
      change: (id: string, fields: { enabled?: boolean; bots?: "all" | "each"; allowed?: string[] }) => call<Plugin>(`/plugins/${id}`, "PATCH", fields),
      remove: (id: string) => call<{ ok: true }>(`/plugins/${id}`, "DELETE"),
      setSecrets: (id: string, secrets: PluginSecrets) => call<Plugin>(`/plugins/${id}/secrets`, "PUT", secrets),
      forBot: (profileId: string, pluginId: string, enabled: boolean) => call<Plugin>(`/profiles/${profileId}/plugins/${pluginId}`, "PUT", { enabled }),
      // Open `url`, then poll `oauth.get` until the status is done or failed.
      signIn: (id: string) => call<OAuthAttempt>(`/plugins/${id}/sign-in`, "POST"),
      // A plugin's settings: a value for each one named, or "" for its default. Secrets go in and never come back.
      configure: (id: string, settings: Record<string, string>) => call<PackagePlugin>(`/plugins/${id}/settings`, "PUT", settings),
      // A plugin's recent log lines and errors.
      log: (id: string) => call<{ lines: string[] }>(`/plugins/${id}/log`).then((r) => r.lines),
      // An installed package's page, from the files it runs, as Browse shows one before Add.
      contents: (id: string) => call<PackagePreview>(`/plugins/${id}/contents`),
      // The running packages' page code and CSS, for the page to load.
      pages: () => call<PluginPage[]>("/plugins/pages"),
    },
    oauth: {
      get: (id: string) => call<OAuthStatus>(`/oauth/attempts/${id}`),
      paste: (id: string, address: string) => call<OAuthStatus>(`/oauth/attempts/${id}/paste`, "POST", { address }),
    },
    // Resolves once the server has stored the message; the reply arrives on the stream.
    // `handled` says a plugin took the message, and no turn runs.
    // With `session`, to one of the bot's past sessions.
    send: (id: string, message: Message, { session }: { session?: string } = {}) =>
      call<{ messageId: string; sessionId: string; handled?: true }>(session ? `/profiles/${id}/sessions/${encodeURIComponent(session)}/messages` : `/profiles/${id}/messages`, "POST", message),
    stream,
  };
}

export type Client = ReturnType<typeof createClient>;

// A step of a reply, in the order it happened: thinking, text, or a tool call. A tool call has its input when it
// starts, or a preview of an input over 64 KiB, and its result when it ends.
export type Part =
  | { type: "user"; id?: string; text: string; files?: Upload[]; from?: string; via?: string }
  | { type: "reasoning"; text: string }
  | { type: "text"; text: string }
  | { type: "tool"; id: string; name: string; input?: unknown; inputPreview?: string; output?: string; error?: boolean; done: boolean };

// One message and its reply. `parts` is the reply step by step; `reply` is its text alone, the parts' text joined, and
// all a turn from an earlier chat has. `unsent` marks a message the server never took, which can be sent again.
// `from` names the plugin that sent the message, when one did, and `via` the one the owner sent it through, such as a
// chat app. `handled` is for a page: a plugin took the message.
// `pill` makes the entry a plugin's pill, in the middle of the chat, with no message or reply of its own.
export type Turn = { messageId: string; text: string; files?: Upload[]; reply: string; parts?: Part[]; done: boolean; note?: string; unsent?: boolean; from?: string; via?: string; handled?: true; pill?: Pill };

// Folds one stream line into a thread. Lines without a messageId, such as `idle`, change nothing.
export function applyLine(turns: Turn[], line: StreamLine): Turn[] {
  // A pill goes after the turn it follows and any pills already after it, once: the turn its message started, or joined.
  // One whose turn isn't here goes last.
  if (line.type === "pill" && line.pill) {
    const key = `pill-${line.pill.id}`;
    if (turns.some((turn) => turn.messageId === key)) return turns;
    const entry: Turn = { messageId: key, text: "", reply: "", done: true, pill: line.pill };
    const after = line.pill.after;
    let at = after === null ? 0 : turns.findLastIndex((turn) => turn.messageId === after || Boolean(turn.parts?.some((part) => part.type === "user" && part.id === after))) + 1;
    if (at === 0 && line.pill.after !== null) return [...turns, entry];
    while (turns[at]?.pill) at++;
    return turns.toSpliced(at, 0, entry);
  }
  const { messageId } = line;
  if (!messageId) return turns;
  const i = turns.findLastIndex((turn) => turn.messageId === messageId);
  const turn = turns[i] ?? { messageId, text: "", reply: "", done: false };
  if (line.type === "turn_start" || line.type === "turn_resume") {
    // Turns show in the order they start, so a message sent during the replay lands after it.
    // A turn that runs again after a crash sends its reply again from the start.
    const started = {
      ...turn,
      text: typeof line.input === "string" ? line.input : turn.text,
      files: line.files ?? turn.files,
      ...(line.from ? { from: line.from } : {}),
      ...(line.via ? { via: line.via } : {}),
      reply: "",
      parts: [],
      done: false,
      note: undefined,
      unsent: undefined,
    };
    return [...(i < 0 ? turns : turns.toSpliced(i, 1)), started];
  }
  const parts = turn.parts ?? [];
  // A message that joined this turn shows in place among its steps, and the page's own copy of it goes.
  if (line.type === "user_message") {
    if (parts.some((p) => p.type === "user" && p.id === line.id)) return turns;
    const part: Part = { type: "user", id: line.id, text: line.text ?? "", ...(line.files?.length ? { files: line.files } : {}), ...(line.from ? { from: line.from } : {}), ...(line.via ? { via: line.via } : {}) };
    const placed = i < 0 ? [...turns, { ...turn, parts: [part] }] : turns.with(i, { ...turn, parts: [...parts, part] });
    return line.id ? placed.filter((t) => t.messageId !== line.id) : placed;
  }
  const last = parts.at(-1);
  // Deltas of one kind in a row make one part; a tool call or the other kind starts the next.
  const add = (type: "text" | "reasoning", delta: string): Part[] =>
    last?.type === type ? parts.with(-1, { type, text: last.text + delta }) : [...parts, { type, text: delta }];
  let next: Turn;
  if (line.type === "text_delta" && line.delta) {
    next = { ...turn, reply: turn.reply + (last?.type === "text" || !turn.reply ? "" : "\n\n") + line.delta, parts: add("text", line.delta) };
  } else if (line.type === "reasoning_delta" && line.delta) {
    next = { ...turn, parts: add("reasoning", line.delta) };
  } else if (line.type === "tool_start" && line.id) {
    const call: Part = { type: "tool", id: line.id, name: line.name ?? "tool", input: line.input, inputPreview: line.inputPreview, done: false };
    next = { ...turn, parts: [...parts.filter((p) => !(p.type === "tool" && p.id === line.id)), call] };
  } else if (line.type === "tool_end" && line.id) {
    // A call that started before the replay's cursor ends without its start, so it is added here.
    const at = parts.findIndex((p) => p.type === "tool" && p.id === line.id);
    const ended = { output: line.content, error: line.isError === true, done: true };
    next = { ...turn, parts: at < 0 ? [...parts, { type: "tool", id: line.id, name: line.name ?? "tool", ...ended }] : parts.with(at, { ...(parts[at] as Part & { type: "tool" }), ...ended }) };
  } else if (line.type === "turn_end") {
    const note = line.error ? `Error: ${line.error.message}` : line.stopReason === "end_turn" ? undefined : `Stopped: ${line.stopReason}`;
    // A turn that ends with a tool still running, as on an error, leaves the tool ended too.
    next = { ...turn, done: true, note, parts: parts.map((p) => (p.type === "tool" && !p.done ? { ...p, done: true } : p)) };
  } else return turns;
  return i < 0 ? [...turns, next] : turns.with(i, next);
}

# Hosted computer: a bot's computer on Vercel Sandbox

A bot's computer can run on Vercel Sandbox instead of on the owner's machine. It's the same computer: the desktop the owner watches and takes over, the terminal, Chromium, the files, and every tool. Only the place it runs changes.

- **For an owner whose machine can't run the computer,** such as fxbot in a container, a Mac that can't run a VM, or WSL without systemd, or who would rather not give the computer root on their machine.
- **A switch the owner turns on.** The computer plugin gets a setting, **Where computers run**: **This machine** or **Vercel Sandbox**. Hosted computers need the owner's own Vercel account and token. Nothing changes until they pick it.
- **Nothing connects in to fxbot, and no token reaches the page.** fxbot's server dials out to Vercel, and carries the desktop and the terminal to the page over the plugin's own sockets, as it does from the engine today.
- **Files last between runs,** as they do today. A stopped sandbox keeps its files, and the next call resumes it.
- **One more plugin,** `computer-vercel`, like `phone-signalwire` for phone. The computer plugin gets a small seam for where a computer runs, and the engine on the machine becomes one place behind it.

Status: planned on 2026-12-02 at the owner's word, not built. Researched the same day against:
- **Vercel:** the Sandbox docs, `@vercel/sandbox` 5.1.0 and the `sandbox` CLI 5.1.0 from npm, and the 2026-11-30 changelog.
- **screen-relay:** vercel-labs/screen-relay at `136e016`.
- **The references:** eve at `f96304c`, durable-harness at `24a8871`, fx0 at `ebc177e`, agent-desktop at `43d839c`, agent-browser at `f25c7e6`, openmuse at `34007f1`, openbot at `54f25d7`, OpenMausBot at `2cdf1fd`, and Grok Bot's docs.
- **Other services:** E2B's `desktop-js` at `409068c`, and Daytona's docs and pricing.

Nothing was run against Vercel: that needs the owner's account, and it's the checklist's first milestone.

## What the owner asked

"oh hey fyi... https://vercel.com/changelog/stream-a-vercel-sandbox-desktop-to-your-browser In reference to our vercel agent sandbox stuff for computer..." Then, offered a plan: "yeah you can write hosted computer plan" (2026-12-02).

[Mac support](../_completed/phases/mac-support.md) had left it under **Not in this phase**: "A hosted computer (Vercel Sandbox, Daytona, E2B), for a machine where the computer can't run. That's a plan of its own, if the owner wants one."

## 0. Core or plugin

**Plugins: a seam in `computer` (0.7.0), and a new plugin, `computer-vercel`. No core change.**
- **The computer is a plugin,** and so is where it runs. Many owners never add a hosted computer, and they load none of its code.
- **As phone did with its carriers** ([phone v2](../_completed/phases/phone-v2.md)): a carrier plugin names `phone` under `needs`, with `{ "line": 3 }`, and offers a small `Provider` with `fx.provide`. Phone does everything else. Here, `computer-vercel` names `computer` with `{ "place": 1 }` and offers a `Place`. The computer keeps the tools, the rules, the desktop and terminal views, take-over, rooms, idle stops, and the image's steps.
- **The plugin API has what it needs** since 0.12.0:
  - `providers` in `plugin.json`, for the Vercel token on the Add provider page
  - `fx.providers.fetch`, which sends requests with the key and keeps it on the server
  - `fx.provide` and `fx.dependents()`
  - `fx.socket`, already the views' route
- **The token stays sealed in core.** The plugin calls Sandbox's REST API through `fx.providers.fetch`, so it never holds the key. That's why it doesn't use `@vercel/sandbox`: the SDK takes the token itself and has no fetch to pass instead (`dist/sandbox.d.ts`, 5.1.0).

## 1. Research

### fxbot today

- **The computer speaks the Docker API** over the engine's socket (`plugins/computer/fxbot/server.ts`):
  - **The image:** pull Debian trixie, run the steps in a container, and commit it (`make`, l. 356). The steps are the computer's own, then each plugin's `needs.setup`.
  - **A computer:** a container from that image, with `/root` in a volume of the same name (`start`, l. 544). It runs `session`: Xvnc on a unix socket, XFCE, the accessibility bus, and the tmux session `main`.
  - **Commands:** exec, with streamed output, through `fxbot-run`, which keeps a pid for a stop (`run`, l. 703).
  - **Files:** tar in and out (`put`, `fetchFile`).
  - **The views:** two exec streams the engine hands over. One is `socat STDIO UNIX-CONNECT:/tmp/fxbot/vnc.sock` for the desktop, and one is `tmux attach` with a TTY for the terminal (`hijack` and `view`, l. 1037–1120). `fx.socket` carries their bytes to noVNC and xterm.js in the page.
  - **Lifecycle:** computers are listed by label, stopped after `idleMinutes`, and removed on **Reset**.
- **What calls the computer from outside it** goes through the same calls: Web's `web_fetch` with `browser: true` uses `read` from `fx.provide` (l. 723).
- **About a dozen engine calls are all of it,** so one interface can stand in for them.

### Vercel Sandbox

From `@vercel/sandbox` 5.1.0 and vercel.com/docs/sandbox:
- **A sandbox is a Firecracker microVM.** `create` takes:
  - `name`, `image`, `architecture` (amd64 or arm64), and `resources.vcpus` (2 GB of memory each)
  - `timeout`, up to 15 `ports`, `networkPolicy`, `env`, `region` (iad1 by default), and `persistent`
  - `source`: a git repo, a tarball, or a snapshot
- **Commands:** `runCommand` takes `cmd`, `args`, `cwd`, `env`, `sudo`, `detached`, and `stdin`. It answers logs, `wait`, `kill`, and `writeStdin`. Stdin is a pipe, not a TTY, and log data is text, not binary (`validators.d.ts:313`).
- **A terminal:** `openInteractive()` answers a URL and a token for a PTY over a WebSocket. The CLI opens `${url}?token=`, sends `{type:"start", command, args, env, cwd, cols, rows}`, then raw input and `{type:"resize"}`. It gets binary output and `{type:"exit"}`. The server holds the token.
- **Files:** `writeFiles` (a gzipped tar), `readFile` and `readFileToBuffer`, and `mkDir`.
- **Images** come only from Vercel's Container Registry (VCR):
  - The default is `vercel/sandbox/universal`, Ubuntu 26.04.
  - Your own image is a Dockerfile, built and pushed with `vercel vcr build … --push`. It must be linux/amd64, and its ENTRYPOINT and CMD never run.
- **Files persist, and processes don't:**
  - A stopped sandbox, or one that timed out, is snapshotted on its own, and the next call resumes it.
  - Running processes aren't restored, so the desktop starts again on every resume. eve, agent-desktop, and durable-harness all do this.
  - Snapshots expire 30 days after their last use. A sandbox that can't resume is removed after 14 days.
- **Limits:**

  | Plan | Free use | Session cap | Most vCPUs | Concurrent sandboxes |
  | --- | --- | --- | --- | --- |
  | Hobby | 5 h of CPU, 420 GB-h of memory, and 20 GB of transfer a month | 45 minutes | 4 (8 GB) | 10 |
  | Pro | none: billed | 24 hours (resuming resets it) | 8 (16 GB) | 10,000 |

- **Pro prices:**
  - $0.128 per vCPU-hour, billed only while the CPU is active
  - $0.0212 per GB-hour of memory
  - $0.08 per GB-month of snapshots
  - Traffic on exposed ports is billed.
- **Network:** egress is open by default. A policy can deny all of it, or allow and deny by domain and CIDR, and it can change while the sandbox runs. No default blocks private ranges.
- **Ports are public:** "Anyone with the URL can reach the server" at an exposed port's `https://<sub>.vercel.run`, and a proxy's WebSocket "can close while the sandbox continues running".
- **Auth outside Vercel:** an access token, a team ID, and a project ID, so each owner needs a Vercel project.
  - **The CLI's own login** is Vercel's OAuth device flow, with scope `openid offline_access` and a first-party client, and its token reaches Sandbox.
  - **A third-party Sign in with Vercel app,** as fxbot's is, needs the **Sandboxes** permission, which is "currently in private beta". Whether fxbot's own sign-in token reaches Sandbox is unknown, and likely it doesn't.
- **The REST API** under the SDK is small, all at `https://api.vercel.com`, with `teamId` in the query (`dist/api-client/api-client.js`):
  - `POST /v2/sandboxes`, `GET /v2/sandboxes/sessions/{id}`
  - `…/cmd`, `…/cmd/{id}/logs`, `…/cmd/{id}/kill`, `…/cmd/{id}/stdin`
  - `…/fs/read`, `…/fs/write`, `…/fs/mkdir`
  - `…/interactive`, `…/snapshot`, `…/stop`, `…/extend-timeout`, `…/network-policy`
  - `GET /v2/sandboxes/snapshots`

  It's what the SDK calls, not a documented API, so a change to it lands in this plugin.

### screen-relay

From vercel-labs/screen-relay at `136e016` and the changelog of 2026-11-30:
- **What it is:** Apache-2.0. The prebuilt engine in Vercel's image links x264, so it's distributed under GPL-3.0.
- **What runs in the sandbox:**
  - Xvfb and XFCE, and a C++ engine that encodes the screen as H.264
  - its own protocol, `nsl1`, over a WebSocket, with acknowledgements for flow control
  - 1 to 40 Mbps, 60 fps and 1280×720 by default
  - input over `/control` or `POST /input`
- **No VNC, no WebRTC, and no relay service.** The browser decodes with WebCodecs and connects straight to the sandbox's public port.
- **Its token:** 64 hex characters that never expire, made again on each `up`. A link carries it as `#token=`.
  - Grants for watching or control can last up to an hour.
  - Up to 4 viewers, and one controls the input. **Take control** is `?take=1`, and **Release control** reconnects with `?view=1`.
- **A server can relay it.** The WebSocket names the token in its subprotocol, `bearer.<token>`. A request with no Origin passes (`src/engine/server/config.cpp:145-163, 271-272`), and its docs say to "route its requests through a server you control, which sends no Origin header and holds the token". The Host must be the `--public` address.
- **The image** `vercel-labs/screen-relay/sandbox-desktop:0.1.3` is Ubuntu 26.04 with XFCE and xdotool, runs as `ubuntu`, and is amd64 only. It has **no browser**.
- **What it would cost fxbot:**
  - a second viewer in the page, an H.264 decoder, beside noVNC
  - a public port on each sandbox, gated only by the token, and billed for its traffic: about 3.6 GB an hour at 8 Mbps while the screen moves
  - a desktop session of its own instead of the computer's `session`

### The references

- **eve** has the interface to copy (`packages/eve/src/shared/sandbox-session.ts:98-128`, `src/sandbox/provider.ts:142-222`):
  - A session runs and spawns commands, with streamed output and optional stdin. It reads, writes, and removes files, and it stops (keeping files) or is deleted.
  - A provider prepares a template, then `start`s a session idempotently by its id, `resume`s it (throwing when it's gone), and stops it after 5 idle minutes.
  - On Vercel, it makes one template snapshot, then one named persistent sandbox per session.
  - It has no live view: screenshots and recordings only.
- **durable-harness** keeps both of fxbot's rules:
  - The server sets up a relay inside the VM through the control plane, then dials the VM's own WebSockets at `domain(port)`, and checks a proof (`packages/harness-sandbox/src/relay/arm.ts`, `dial.ts`).
  - The VM never connects to the server, and never holds a key.
  - Files live on a Drive at `/workspace`. A VM is replaced before the plan's cap, and its timeout is extended to the turn's end plus an idle margin (`session.ts:421-422`).
- **openmuse** is the closest product: one E2B desktop per owner, paused after 15 idle minutes, keeping its disk (`apps/server/src/computer-backend.ts:14-27`, `computer-e2b-desktop.ts`). Its live view is E2B's stream URL in an iframe, with the VNC password in it, which its own docs call "a bearer secret". fxbot can't do that.
- **openbot** proxies the screen and terminal through its own server, over its own WebSocket, with a token for each computer (`docs/architecture.md:91,170`).
- **OpenMausBot** offers Boat in the cloud, whose desktop URL the page opens, token and all. Its own-VPS mode tunnels noVNC over SSH, and "never opens a public port on the VPS".
- **Grok Bot** runs one persistent computer per user, which that user's bots share, with a live view and take-over in a side panel.
- **fx0 has no sandbox,** and agent-desktop and agent-browser have no hosted view: agent-browser says "exposing the stream beyond the machine is the embedder's job".
- **Pi, Hex, OpenDuet, OpenDots, and herdr** have nothing on hosted computers.

### Other services, for a later plugin

- **E2B Desktop:**
  - $0.0504 per vCPU-hour and $0.0162 per GiB-hour.
  - Pause keeps memory and processes, or the disk only.
  - Runs are capped at 1 h on Hobby and 24 h on Pro.
  - A private sandbox's ports need the header `e2b-traffic-access-token`, which a browser can't send, so a server relays.
- **Daytona:**
  - The same prices, and computer use for Linux and Windows.
  - A private preview needs `x-daytona-preview-token`.
  - Auto-stop after 15 minutes, which preview traffic doesn't reset.
  - Its open-source repository has been archived since June 2026.
- **Either fits the same seam,** with its own plugin: `computer-e2b`, `computer-daytona`.

## 2. Key takeaways

1. **One seam, the size of what the computer asks of the engine:** make the base, start or resume a computer, run, put and get files, attach a two-way stream, stop, remove, and list. eve's interface is nearly this one.
2. **The desktop restarts on every resume,** on every service. That's what `session` does today when a container starts.
3. **Both views ride the PTY, so no port is public.**
   - **The terminal:** `openInteractive` is a PTY over a WebSocket that fxbot's server dials with a token it keeps.
   - **The desktop:** `socat` in raw mode makes the same PTY a clean pipe, which can carry VNC as the engine's exec does now. The page doesn't change: the same noVNC and xterm.js, and the same `session`.
4. **screen-relay is the fallback for a smooth picture,** not the default. Its H.264 is better for video, but it needs a public port, a second viewer, and its own desktop. If VNC over the PTY lags, it's the next step, and fxbot's server can relay it with the token kept there.
5. **The base is the computer's own steps on Vercel's Ubuntu, snapshotted,** as the engine commits a container now. There's no registry for the owner to push to, and no image for fxbot to publish.
6. **Ubuntu's `chromium` is a snap,** which a microVM doesn't run. The hosted steps install Chrome for Testing, through agent-browser.
7. **Keys stay in core.** The plugin calls the REST API through `fx.providers.fetch`, and never holds the token. The PTY's own tokens stay on the server too.
8. **fxbot counts idle time itself,** and sets each sandbox's timeout a few minutes past its next idle stop, extending it while it's used. A crashed fxbot then leaves nothing billing past its timeout.

## 3. Implementation

### The seam, in `computer` (0.7.0)

`plugins/computer/fxbot/place.ts`, with the engine's calls moved behind it in `engine.ts`:

```ts
/** Where computers run: the machine's engine, or a service a plugin offers with { "place": 1 }. */
export type Place = {
  /** Its name in Where computers run, such as "Vercel Sandbox". */
  label: string;
  /** Its own settings still to fill in, by name. Empty when it's ready. */
  missing(): string[];
  /** The base every computer starts from, made from these steps once and kept by `tag`. */
  base(tag: string, steps: Step[], files: File[], say: (line: string) => void): Promise<void>;
  /** A computer, made from the base or resumed, with `session` started. Files persist; processes don't. */
  start(key: string, spec: { tag: string; cpus: number; memoryMiB: number; screen: string; host: string; labels: Record<string, string> }): Promise<void>;
  stop(key: string): Promise<void>;
  /** Gone, with its files. */
  remove(key: string): Promise<void>;
  list(): Promise<{ key: string; running: boolean; labels: Record<string, string> }[]>;
  exec(key: string, cmd: string[], options: { timeout: number; env?: string[]; line?: (text: string) => void }): Promise<{ code: number; output: string }>;
  put(key: string, files: File[]): Promise<void>;
  get(key: string, path: string): Promise<Buffer>;
  /** A two-way stream to a command in the computer: the views' VNC and terminal. */
  attach(key: string, cmd: string[], tty: boolean): Promise<Pipe>;
};
export type Pipe = { send(bytes: Buffer): void; on(event: "data", f: (b: Buffer) => void): void; on(event: "close", f: () => void): void; close(): void; resize?(cols: number, rows: number): void };
```

- **The engine is the first place,** with today's code moved, not rewritten. Engine setup, `wake` for the Mac's VM, and the firewall stay engine-only.
- **Where computers run** is a new setting, `place`. Its options are **This machine** and each place a plugin offers, and it shows only when one is added. A bot's computer and a room's follow it.
- **Switching places** leaves the old computers where they are, with their files, and **This machine** finds them again. The computers list in Settings shows the current place's.
- **With a hosted place picked,** the computer doesn't set up an engine, and the Engine section shows the place: its name, what's missing, and its computers.
- **About 150 lines move,** and about 60 are new.

### `computer-vercel`

A plugin in `plugins/computer-vercel/`, `needs: { "computer": { "place": 1 } }`, and minFxbot 0.12.0.

- **The provider:** an entry **Vercel Sandbox** in its `plugin.json`:
  - `connect: "key"` and `baseUrl: "https://api.vercel.com"`, with `headers: { "Authorization": "Bearer {apiKey}" }` and `models: "none"`
  - `keyCheck: "https://api.vercel.com/v2/user"`
  - `keyPage: "https://vercel.com/account/settings/tokens"`, with steps that make a token scoped to one team
- **Its settings:** `team` and `project`, the IDs, which aren't secrets. Also `vcpus` (2 by default, which is 4 GB), and `network`: **No private addresses** (default) or **Open**.
- **Its REST client** (`sandbox.ts`, about 150 lines): the calls under "The REST API" above, through `fx.providers.fetch(id, url, init)`. It handles `teamId` in the query and `projectId` in the body, the NDJSON log stream for `line`, and gzipped tar for files, using computer's `tar` and `untar`, which it exports.
- **The place** (`place.ts`, about 150 lines):
  - **`base`:**
    - Makes a sandbox from `vercel/sandbox/universal`, amd64.
    - Runs the steps with `sudo`, then writes the computer's files. The steps are the same as on the engine, except Chromium comes from `agent-browser install` (Chrome for Testing) in place of the `chromium` package, and agent-browser's wrapper names its path.
    - Takes a snapshot, kept by `tag` in a table of its own, `bases`.
    - A snapshot that expired, or a new tag, is made again, with the steps' lines shown in Settings, as the image's build is now.
  - **`start`:**
    - Creates or resumes the persistent sandbox `fxbot-<install>-<key>`, from the base's snapshot, with `vcpus`, the network policy, and a timeout of `idleMinutes` plus 5.
    - Runs `sudo session` detached, with `SCREEN` and the desktop's environment, and waits for XFCE's terminal window, as `start` does now. It sets the hostname to the bot's name.
  - **`exec`:** `runCommand` with `sudo`, through `fxbot-run`, as now, so the bot is root and its home is `/root`. Output streams to `line`, and `kill` stops a command when the turn is cancelled.
  - **`attach`:**
    - Opens an interactive session and dials its WebSocket from the server, with the token in the address, which never leaves the server.
    - Starts `cmd` in it. For the desktop that's `socat STDIO,rawer UNIX-CONNECT:/tmp/fxbot/vnc.sock`, which turns the PTY's line handling off. The terminal's `{"cols","rows"}` becomes `{type:"resize"}`.
  - **Timeouts:**
    - Each call extends a running sandbox's timeout, at most once a minute.
    - `stop` stops it, which snapshots it.
    - `list` reads `fxbot-<install>-*` sandboxes.
  - **The network policy** denies the ranges the machine's firewall refuses today, the lists in `host/setup.sh`, unless `network` is **Open**.
- **The fallback for the desktop,** if VNC over the PTY doesn't hold up in M0, comes in two steps:
  - **First, websockify with a password:** websockify on one exposed port, with its BasicHTTPAuth plugin and a random password kept in the plugin's table. fxbot dials `domain(port)` with an `Authorization` header from the server.
  - **Then screen-relay,** if VNC lags at all. Its engine goes in the base, and `up --public` runs from `start`. fxbot dials `/stream` with `bearer.<token>` and no Origin, and the page gets screen-relay's viewer beside noVNC, for hosted computers only.
- **About 350 lines,** with the REST client.

### The page

- **Settings:** **Where computers run**, a drop-down in the computer plugin's tab, and the Engine section's hosted form: the place's name, what's missing, with a link to the provider page or its settings, and **Make the base again**.
- **Nothing else changes:** the views, the panel's small screen, and take-over are the same sockets.
- **About 40 lines** in `page.jsx`.

### What the owner sees and pays

- **On Hobby:**
  - Each run ends after 45 minutes, and the next call resumes it, desktop and all, in seconds.
  - The free use is 5 hours of active CPU and 420 GB-h of memory a month. A 2-vCPU computer uses 4 GB-h of memory each hour it runs, and up to 2 CPU-hours each hour it's busy, so CPU runs out first. M0 measures what an idle desktop uses.
- **On Pro:**
  - At most about $0.34 an hour for a 2-vCPU computer that's busy the whole time, and less while it idles, since CPU is billed only when active.
  - Its snapshot, a few GB, is about $0.30 a month.
- **Files a bot made,** its browser's sign-ins, and what it typed **live on Vercel.** The how-to says so, plainly, as a choice the owner makes.
- **A computer unused for 30 days** loses its snapshot, files and all, by Vercel's rule. The how-to says that too.

### Docs

- **`how-to/give-bots-a-computer.md`:** a section, **On Vercel Sandbox**:
  - the token, team, and project, and the two plugins
  - **Where computers run**, what lives on Vercel, the 45-minute runs on Hobby, and the 30 days
- **`reference/computer.md`:** **Where computers run**, `computer-vercel`'s settings, and what differs: Chrome for Testing, the network policy in place of the firewall, and the desktop starting again on resume.
- **Where the install says the computer can't run** (`how-to/install-on-your-computer.md`, `how-to/fix-an-install.md`): a line pointing at it.
- **The plugins:** `plugins/computer-vercel/README.md`, and an entry in `plugins-registry.json`.
- **`CHANGELOG.md`.**

### Size

| Part | Lines |
| --- | --- |
| The seam in `computer`: moved | about 150 |
| The seam in `computer`: new | about 60 |
| `computer-vercel`: REST client and place | about 300 |
| `computer-vercel`: `plugin.json`, its migration, the wiring | about 50 |
| The page | about 40 |
| Docs | about 150 |

Not in this phase:
- **E2B, Daytona,** and others: each a plugin of its own on the same seam, later.
- **A computer per bot in different places:** one place for every computer, for now.
- **Moving a computer's files between places.**
- **Sign in with Vercel** in place of a token, until its Sandboxes permission leaves private beta.

## 4. Checklist

**The bound:**
- **Size:** about 600 lines of code, and the docs.
- **Checked against a fake Sandbox here,** for wiring only, and against the owner's own Vercel account for everything that matters, with their go-ahead and their token.
- **Out of scope:** what's under **Not in this phase**.

**M0. Proofs, on the owner's account** (their token, team, and project; a few dollars at most, or free on Hobby)
- [ ] A sandbox from `vercel/sandbox/universal` runs the computer's steps with Chrome for Testing in place of `chromium`, and is snapshotted. A sandbox from that snapshot starts `session`, and `xdotool search --name '^main$'` finds the terminal window. Record the base's time and size, and a resume's time.
- [ ] `openInteractive` from a Node script on this machine: `tmux attach` works with input and resize.
- [ ] `socat STDIO,rawer UNIX-CONNECT:/tmp/fxbot/vnc.sock` over the same PTY: an RFB handshake, then noVNC through a local relay page. Measure the frame round trip, and a full-screen redraw, beside the engine's.
- [ ] A file written to `/root`, a stop, and a resume: the file is there. A process isn't.
- [ ] The REST calls with the token in a header from a plain `fetch`, as `fx.providers.fetch` will send them, and `/v2/user` for the key check. Whether fxbot's own Sign in with Vercel token reaches `/v2/sandboxes`: record what it answers.
- [ ] The network policy: a private address is refused, and a public site loads.
- [ ] **The decision:** VNC over the PTY, or websockify, or screen-relay, by the numbers. If screen-relay, measure its relay through a server too.

**M1. The seam, with the engine behind it**
- [ ] `place.ts` and `engine.ts`. The computer's every check on the engine passes as before: image build, a bot's computer, a room's, shell, files, the browser, `web_fetch` with `browser: true`, the views, take-over, idle stop, Reset, and the Mac's VM waking.
- [ ] **Where computers run** shows only once a place is offered.

**M2. `computer-vercel`, without the views**
- [ ] The provider entry, its key check, and the settings. A missing token, team, or project shows in Settings, and a call says so.
- [ ] The base, made and kept, and made again when another plugin's steps change.
- [ ] The tools on a hosted computer: shell with its output and a cancel, read and write, an image read, the browser, and `web_fetch`'s read.
- [ ] Against a fake Sandbox here for wiring, then on the owner's account.

**M3. The views**
- [ ] The desktop and terminal in the page from a hosted computer, by M0's decision. The small screen in a bot's panel, a take-over, and a hand-back.
- [ ] A view that the proxy closes opens again by itself.

**M4. Life and money**
- [ ] Idle stop, resume with the desktop back, and the timeout extended while used. A sandbox left by a killed fxbot stops at its timeout.
- [ ] A 45-minute cap on Hobby: the next call resumes it.
- [ ] Rooms' computers, and **Reset** removing a hosted computer and its files.
- [ ] Switching **Where computers run** back and forth: each place's computers keep their files.

**M5. Docs**
- [ ] The pages under **Docs**, the README's Phases line, and `CHANGELOG.md`.

**The human runs these:**
- A week of real use on a hosted computer: the picture over their network, a sign-in in its browser, and the bill.
- On a phone through web pairing.

## 5. Open questions

Each has a default the build follows unless the owner changes it.

1. **The desktop's stream.** *Default:* VNC over the PTY, with nothing public, the same page, and the same `session`, if M0 shows it's smooth enough. *The other way:* screen-relay's H.264 from the start, smoother for video, with a public port behind its token, a second viewer, and its own desktop session.
2. **A plugin of its own.** *Default:* `computer-vercel`, as `phone-signalwire` is, so owners who don't use it load none of it. *The other way:* Vercel inside `computer`, with its provider entry there.
3. **One place for every computer.** *Default:* yes, one setting. *The other way:* a place per bot, such as one bot on Vercel and the rest at home.
4. **A token, not a sign-in.** *Default:* a token, a team, and a project. *The other way:* the Vercel sign-in fxbot has for AI Gateway, once the Sandboxes permission is open to third-party apps.
5. **The base.** *Default:* the computer's steps on Vercel's Ubuntu image, snapshotted in the owner's project. *The other way:* fxbot publishes its computer as a public VCR image from the release workflow, so a first start skips the steps. That's faster, but a release would then push to Vercel.
6. **Its size.** *Default:* 2 vCPUs, which is 4 GB on Vercel. *The other way:* follow `cpus` and round `memoryMiB` up.
7. **Files when switching places.** *Default:* they stay where they were made. *The other way:* **Move my computers**, which copies each `/root` over.

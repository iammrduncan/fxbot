# Mac support

fxbot as an app on a Mac, and on Linux the same way, with nothing to learn about containers:
- **One line installs it:** `curl -fsSL https://fxbot.sh/install.sh | sh`, as the owner, with no `sudo` and no admin prompt. It unpacks one archive into `~/.fxbot`, starts fxbot, and opens it in the browser at `http://127.0.0.1:8787`, on the app's own first run: **Essentials**, a provider, and a first bot.
- **One command starts it:** `fxbot`. It runs in the background, comes back at login, and `fxbot stop` stops it.
- **No Docker, podman, or Compose for fxbot itself.** The archive holds Node, fxbot, Postgres 17 with pgvector, and llama.cpp's embedder, run as the owner's own processes.
- **The computer brings its own engine:**
  - On a Mac, a Linux VM that fxbot makes with Lima, on Apple's Virtualization framework, with no admin prompt. Inside it, the computer's setup runs as it does on Linux, podman included, and the owner never sees either.
  - On Linux, today's setup, with the owner's password once, which the one line asks for.
- **The browser is the app.** There's no desktop app. fxbot installs as an app from Chrome or Edge, or with Safari's **Add to Dock**, and on a phone through web pairing.
- **Checked on a real Mac,** by a Claude Code session there, from [a handoff](#the-mac-handoff).

Status: planned on 2026-11-09 as [Distribution](distribution.md)'s Mac part, with fxbot on the Mac itself and only the computer in a Lima VM. Replanned on 2026-11-30 at the owner's word: Linux too, from the same kind of archive; one line and one command; and no desktop app. So this phase now takes Distribution's Mac and Linux parts, and the Electron shell and Windows stay there. Not built.

Researched on 2026-11-30 against:
- the research directive's references
- Lima 2.3.0's release, binaries, and docs
- Apple's docs on the Virtualization framework
- podman 6, Apple's `container`, vfkit, krunkit and libkrun, Tart, Colima, and OrbStack for a Mac
- Firecracker, cloud-hypervisor, QEMU, libkrun, podman-static, pasta, slirp4netns, gvproxy, gVisor, Landlock, bubblewrap, nsjail, and Gondolin for Linux
- the current builds of Node, Postgres, pgvector, and llama.cpp
- how a page installs as an app from `127.0.0.1` in Chrome, Safari, and Firefox

Checked on this machine (Debian 13, x64, with KVM): the computer's VM, made by Lima 2.3.0 as a user, not root, with QEMU in place of Apple's framework ([Checked here](#checked-here)). That check found two bugs in the computer's setup, which [M0](#4-checklist) fixes. Nothing was run on a Mac. Where this plan says *likely*, it wasn't checked.

## What the owner asked

For operations, on 2026-11-07: "also what if user is on macos?"

On 2026-11-09: "I really want a fully baked mac install... tons of mac users in ths persona ... they need one line install and then access their agent. That sets up the application and the get robust going. When we are ready for mac section I can clone repo to my mac and open claude there and have it pick up a handoff from you so it can do automated testing etc..." Then: "Is it possible to only use lima vm for the "computer" portion of fxbot and just have normal fxbot installed natively on the mac? why do we need fxbot inside a lima vm itself? We just need that for the computer part yeah?"

On 2026-11-30: "lets focus on a mac release cause people want to use fxbot on their mac a lot. use @docs/research-directive.md to update the mac release phase and also take a look at container free isntallation etc... can we use things that are native to macos or linux to run computers etc or make it bundle podman in the app so things can run without people figuring out how to use docker/podman/compose etc? One line instlal, one command to start it, and they are off to the races. Works on linux and mac. No native applciation or desktop app... still focused on serving through browser and allowing PWA install."

So:
- **A Mac first, and Linux the same way:** one kind of archive, one line, and one command on both.
- **fxbot itself runs with no containers.**
- **The computer needs no engine the owner learns.** Its answer is in [Native, or bundled podman?](#native-or-bundled-podman): on a Mac, a VM made with Apple's own framework, holding podman; on Linux, the machine's own kernel and podman, set up with the password once.
- **No desktop app.** The browser and the installed page are the app. This drops Distribution's Electron shell (its M5), and with it, signing.
- **The plan before this one, fxbot itself in a VM on the Mac,** is dropped. It was kept on 2026-11-09 as the other way. The owner's question that day, and this one, ask for fxbot on the Mac with no containers.

## 0. Core or plugin

**Core: what fxbot needs to run** ([Core or plugin](../../CONVENTIONS.md#core-or-plugin)): install, updates, and starting. Almost all of it is packaging:
- `deploy/app/`: the one-line install, `install.sh`, and the `fxbot` command, `fxbot.ts`
- the release workflow's archives
- a few words in the server and the page, which say "an install made by setup.sh" where any install that updates is meant

**The computer plugin** keeps its job, its Docker API, and its setup script, with small changes:
- it finds the engine's socket from `FXBOT_COMPUTER_SOCKET`, as it reads `FXBOT_COMPUTER_NAME` today
- it asks the machine again when an engine that answered stops, so a VM stopped while idle starts again
- `host/setup.sh` gets [M0](#4-checklist)'s fixes

**No plugin API change and no `plugin-breaks.json` line.** Distribution planned `MachineJob.socket`, a new field, so the plugin could find a socket in a VM. An environment variable, read by fxbot's own plugin, does that with no change to the API. The computer's VM is the install's job, as the computer's setup is the release's `fxbot` command's job today (`deploy/fxbot`).

## 1. Research

### What changed since 2026-11-09

- **Lima 2.3.0** came out on 2026-11-06, 24 days ago, past the two weeks fxbot waits before taking a version.
  - Its Mac archives are 50.3 MB (arm64) and 37.8 MB (x64). 2.2.1's were 38.3 MB and 25.0 MB. The plan before had 2.2.1's sizes as 50 and 38.
  - **New:**
    - `networkOpts.hostLoopback: false`: on Apple's framework, the VM can't reach the Mac's loopback services through `host.lima.internal`.
    - Socket forwards go over the guest agent's channel instead of SSH (Lima PR #5653).
    - `limactl autostart` writes a LaunchAgent.
- **Lima's own `limactl` says it needs macOS 26.** Read from the binaries here, both of 2.3.0's Mac builds carry `LC_BUILD_VERSION` with `minos 26.0` and SDK 26.5, as 2.2.1's did. Lima's release job builds on `macos-26`, and its docs still say macOS 13.
  - Whether macOS 15 refuses to run it wasn't checked. macOS *likely* refuses a program built for a newer macOS.
  - So fxbot builds `limactl` from Lima's tag itself, for its own floor (below), and the handoff checks Lima's own build once.
- **Postgres:**
  - theseus-rs released 17.12.0 on 2026-11-12. Its Mac builds need macOS 15.0 (`minos 15.0`), and its Linux builds need glibc 2.36: its `libstdc++` needs `GLIBC_2.36`.
  - Since 17.11.1, its archives carry LLVM's JIT and PL/Python. The darwin-arm64 build unpacks to 261 MB, of which libLLVM is 118 MB. Without the JIT, Python, headers, and static libraries, it's about 76 MB, or 82 MB on Linux.
- **llama.cpp:**
  - Its releases changed. GitHub's "latest" is now v1.1.0 (2026-11-26), with no builds attached. The numbered builds (b12864 on 2026-11-30) are marked prerelease, so a `latest` URL no longer finds them.
  - Its Linux builds still need the system's `libgomp`, `libstdc++`, and OpenSSL 3. Its arm64 build needs glibc 2.38, which rules out Debian 12.
  - Its Mac builds need macOS 13.3. They are 17.0 MB (arm64, Metal) and 12.7 MB (x64).
- **Node:** 24.22.3 is LTS in maintenance until 2028-04-30, and 26.13.1 is the active LTS, until 2029-04-30. Both need macOS 13.5 and glibc 2.28.
- **The owner's decisions:** no desktop app, and Linux with the Mac.

### fxbot without containers

[Distribution](distribution.md#1-research) researched this on 2026-11-08 and checked it here. It still holds:
- **What ties the release to containers is its packaging,** not fxbot: an image, compose, systemd's units, and a system user. fxbot is a Node server. Plugins are files that Node imports into fxbot's own process, and MCP servers are remote.
- **Real Postgres, carried in a folder,** ran fxbot's migrations, world-postgres, `pg_dump`, and pgvector. It used 38 MB idle and started in 110 ms.
  - PGlite, Postgres in fxbot's own process, broke plugin schemas, live chats, graphile-worker, and overlapping transactions.
  - A single executable, from Bun or Node, only folds fxbot's own code into the runtime. Postgres, the embedder, and a VM stay programs of their own, so one folder holds everything with less.
- **The control folder is the seam.** The app asks the machine for updates, the embedder, and the computer by writing a file (`packages/server/src/control.ts`). A command that answers those files runs an install, whether it's bash around containers or TypeScript around processes.

What runs, by target, from what was read on 2026-11-30:

| Part | Pick | Mac | Linux |
| --- | --- | --- | --- |
| Node | 24.22.3, Node's own builds | 28–29 MB compressed | 31–32 MB compressed |
| fxbot | the server and SDK as source, production packages, the built page | 110 MB unpacked, 21 MB compressed | the same |
| Postgres | theseus-rs 17.12.0, trimmed, with pgvector 0.8.7 built against it | about 76 MB unpacked; macOS 15 or newer | about 82 MB unpacked; glibc 2.36 or newer |
| Embedder | `llama-server`, CPU, and Metal on Apple silicon | llama.cpp's own build, macOS 13.3 or newer | built by fxbot's workflow (below) |
| The computer's VM | `limactl` and its guest agent, built from Lima 2.3.0's tag | 34–37 MB, and a 7.4 MB guest agent | not needed |

**The floors that follow:**
- **macOS 15 (Sequoia) or newer,** from Postgres. macOS 15 runs on most Macs from 2018 on.
  - On an Intel Mac, the computer needs macOS 15.5. Debian 13's kernel needs it on Apple's framework (Lima's `pkg/driver/vz/vz_driver_darwin.go` at 2.2.1, read for the plan before).
- **glibc 2.36 or newer:** Debian 12 and 13, Ubuntu 24.04 and newer, Fedora 37 and newer, and the distros built on them.
  - Ubuntu 22.04 (2.35), RHEL 9 and its rebuilds (2.34), and Amazon Linux 2023 keep the container release, as do musl distros such as Alpine.

### Native, or bundled podman?

The owner's question. The computer needs a Linux kernel, a rootless engine for a user of its own, and a firewall matched by that user, which only root can set (`plugins/computer/host/setup.sh`). The plugin reaches the engine only through one socket that speaks the Docker API: images, containers, `exec` with a terminal, files as tar, and volumes (`plugins/computer/fxbot/server.ts`).

#### On a Mac

There's no Linux kernel, so every way is a VM, whether it's called native or bundled. Each, as read on 2026-11-30:

| Way | Version | Admin to install | Intel Macs | macOS | Docker API | Fit |
| --- | --- | --- | --- | --- | --- | --- |
| **Lima, on Apple's framework (`vz`)** | 2.3.0 | no: an archive, ad-hoc signed with the virtualization entitlement | yes | 13.5 by its docs (its build says 26, above) | through podman in the VM | **the way** |
| podman machine, "bundled podman" | 6.2.1 | yes: a `.pkg` into `/opt/podman`; hand-assembling its parts in a user folder is unproven | no: podman 6 dropped them | 13, or 14 for libkrun | yes | Fedora CoreOS guest (937 MB image), so the computer's setup and firewall would be redone |
| Apple's `container` | 1.7.1 | yes: a `.pkg` | no | 26 | no | one VM per container; its "machine" mounts the home folder read-write |
| krunkit, libkrun | 1.3.2, 1.19.8 | no, through Homebrew's tap | no | 14 | no | gives freed memory back; Lima's driver for it is experimental |
| vfkit | 0.6.4 | no | yes | the last three majors | no | a bare VM: fxbot would make its own disk and socket relay |
| Tart | 2.42.0 | — | no | 13 | no | FSL licence |
| Colima | 0.10.3 | no | yes | Lima's | yes | Lima with Docker inside; adds nothing |
| OrbStack | 2.2.5 | optional | yes | 14 | yes | closed; its terms forbid redistributing it, and work use is paid |

- **Lima is the one way with no admin rights, Intel Macs, no licence, and a Docker API.** The API comes from podman in a Debian VM, installed by the computer's own setup, unchanged from Linux. That's podman bundled, without the owner ever seeing it.
- **podman machine as the bundle** costs an admin prompt for podman's `.pkg` (OpenBot's way: it asks for the password, then makes a machine from the 937 MB image), drops Intel Macs, and runs a different distro. There, the computer's setup and firewall would be redone.
- **Memory:**
  - Apple's framework doesn't give memory freed inside the VM back to macOS. Apple's own `container` docs say so, and the balloon device can only be driven by hand.
  - Lima attaches the balloon device but never drives it. So the VM stays at its peak until it stops, and fxbot stops it when no computer runs.
  - libkrun gives freed memory back, but only on Apple silicon. That's for later, once Lima's driver for it leaves experimental.
- **The VM's network** (Lima's docs and PR #5581):
  - Lima's default network gives the VM `host.lima.internal`, 192.168.5.2, which leads to the Mac's `127.0.0.1`.
  - `hostLoopback: false` refuses it and 0.0.0.0, on Apple's framework only.
  - Every other address is dialled from the Mac's own network, its LAN included.
  - The computer's firewall, inside the VM, refuses all of them for the computers' user. It refuses private, CGNAT, link-local, loopback, ULA, and multicast addresses, and the VM's own link networks, and allows DNS.
  - Lima also forwards every port the VM listens on to the Mac's `127.0.0.1`, unless a rule says to ignore them.
- **Gondolin, Pi's sandbox,** runs libkrun on Apple silicon (its unreleased main, 2026-11-27) and QEMU on Intel, with an Alpine guest of about 110 MB. Its network is a stack of its own on the host that passes only HTTP, TLS, and SSH, from an allowlist. A computer needs apt, git, and any TCP, so the guest's own firewall, which passes everything but the host and its networks, fits it better.

#### On Linux

There's a Linux kernel already, so the question is whether anything avoids root:
- **Bundled podman doesn't.**
  - podman-static 6.2.1 (35.5 MB) has no `newuidmap`, which must be setuid, and no ids in `/etc/subuid`. Its README has the owner add both with `sudo`.
  - Ubuntu 24.04 and 26.04 refuse user namespaces to programs outside their AppArmor allow list, which names `/usr/bin/podman`. So a podman in the home folder can't run there.
  - podman's single-id mode makes every user in a container the same one.
- **Nothing rootless keeps a container off the LAN:**
  - pasta, slirp4netns, and gvproxy have no list of addresses to refuse.
  - Landlock limits ports, not addresses.
  - seccomp can't read a destination.
  - gVisor without root uses the host's network.
  - nftables needs root, or a user namespace, which Ubuntu blocks as above.
- **A VM as the user would avoid root only sometimes:**
  - Firecracker and cloud-hypervisor need a tap device, which needs root.
  - QEMU has no relocatable build, so it comes from the distro, as root.
  - libkrun publishes no binaries (Gondolin bundles one). Its network connects as the owner, so the refuse list would be a network stack of fxbot's own.
  - `/dev/kvm` is open to everyone on Fedora and Arch. On Debian and Ubuntu, only the user at the desk can open it (`uaccess`), so a server or an SSH session needs the `kvm` group, which root grants.
  - Many hosts have no KVM at all. Hetzner Cloud offers none, and Proxmox's default CPU type has no `vmx`. A rough guess is 30–50% of the machines fxbot is installed on (unchecked).
- **So on Linux, root once stays:** today's setup, which installs the distro's podman, makes the user, and writes the firewall, as it does for a release install now ([operations](../_completed/phases/operations.md)). The one line asks for the password, and the owner never touches podman.

### Checked here

On 2026-11-30, in a throwaway container on this machine (Debian 13, x64, KVM). Lima 2.3.0's Linux archive ran as a user, not root, with QEMU 10.0 in place of Apple's framework. `LIMA_HOME` was a folder whose name has a space, as `Application Support` does. The VM was made from a file like the Mac's below: Debian 13's cloud image pinned by Lima's template, 4 CPUs, 4 GiB, no mounts, and the computer's `host/setup.sh` run inside it unchanged.

| Check | Result |
| --- | --- |
| First start: download Debian 13's image (341 MB), boot, and run the computer's setup inside | 64 s, ready. The image took 23 s on this machine's network. |
| The engine's socket on the host, through `portForwards` (`guestSocket` to `{{.Dir}}/sock/engine.sock`) | Answers the Docker API (podman 5.4.2, API 1.41). The socket is the host user's own, mode 0600. |
| The computer plugin's calls through that socket, from a small script with its shapes: pull, create with `Init`, start, `PUT` and `GET` of a tar at `/`, `exec` with a terminal over an HTTP upgrade, stop, remove | All passed, in 2 s (after the `catatonit` fix below) |
| From a computer container in the VM: DNS, and `https://example.com` | Both work |
| From a computer container: the host's loopback at 192.168.5.2, the VM's DNS host on port 80, and a LAN address | All refused by the computer's firewall. The VM's own user did reach the host's loopback, so the firewall is what keeps computers off it. |
| A second start | **Hung.** The computer's firewall unit, ordered before `network-pre.target` with systemd's default dependencies, makes an ordering cycle with cloud-init's network stage. systemd drops that stage, cloud-init waits forever, and Lima never says the VM is ready. Any machine with cloud-init and the computer set up has the cycle. On a VPS it *likely* goes unnoticed, since the network comes up anyway. |
| A second start, with the unit at `DefaultDependencies=no`, as Debian's own `nftables.service` is | 12.8 s to ready, and the engine answered at 12.9 s. No cycle, cloud-init done. But M0's check found the firewall **failed** this way: it writes its rules before the root filesystem is writable. |
| M0's fixed setup, in fresh Debian 13 and Ubuntu 24.04 VMs: the unit also `After=local-fs.target` | Each set up, installed `catatonit`, and started a computer. Run again, it installed nothing. After a graceful stop and a start: ready in 23–24 s, no cycle, cloud-init done, and the firewall active, loaded before `systemd-networkd`. |
| DNS from a computer under Lima, with the firewall | Debian 13 resolves: pasta asks the VM's own resolver. Ubuntu 24.04's podman 4.9 hands the computer the upstream server, `192.168.5.3`, and Lima rewrites that to its host agent's port on `192.168.5.2`, which the firewall refuses. A real Ubuntu machine has no such rewrite. The Mac's VM is Debian. |
| Starting a computer on a fresh Debian 13 | **Fails:** "lookup init binary: catatonit: executable file not found". The setup installs podman with `--no-install-recommends`, which leaves out its init, and the plugin starts every computer with `Init: true`. This machine only works because it had `catatonit` already. Installing it fixed it. |
| What Lima forwards from the VM | Every port the VM listened on, to the host's `127.0.0.1`: systemd-resolved's 5353 and 5355, until a rule ignores them |
| Lima's `provision:` scripts | Run at every boot, not once, so the computer's setup ran again on each start |
| `limactl stop -f` | Lost a file the VM hadn't written to disk yet. Stop the VM gracefully. |
| The VM's IPv6 under QEMU | A route through `fec0::/64`, the old site-local range, which the refuse list doesn't name. Computers had no IPv6 route. |
| Memory | QEMU held 1.5 GiB after the setup and a computer's run, of the VM's 4 GiB |
| Lima's download cache | Outside `LIMA_HOME`: `~/.cache/lima` on Linux, `~/Library/Caches/lima` on a Mac, with Debian's image in it |

Not checked here, since they need a Mac: Apple's framework, `hostLoopback`, the socket over the guest agent's channel there, boot times, and memory on Apple silicon and Intel.

### One line and one command, elsewhere

| Project | Installs into | `PATH` | Runs in the background | Updates |
| --- | --- | --- | --- | --- |
| [Pi](https://github.com/earendil-works/pi) 1.7.0 | `~/.pi/agent/install/releases/<version>`, from `pi.dev/install.sh` | a folder already on `PATH`, such as `~/.local/bin`, or one line in the shell's file, after asking | no | `pi update` |
| [fx](https://fx.sh) 0.0.18 | `~/.local/bin`, from `fx.sh/setup.sh` | one line, without asking | no | `fx upgrade` |
| herdr-core (`hc`) 0.1.22 | `~/.local/bin`, checked against `latest.json`'s SHA-256 | none | yes: tries `loginctl enable-linger` on Linux, and prints the `sudo` command if refused | `hc update` |
| Bun 1.4.5, uv 0.13.10, Deno 2.9.8 | `~/.bun/bin`, `~/.local/bin`, `~/.deno/bin` | one line in the shell's file | no | their own command |
| Ollama 0.40.19 | Mac: an app in `/Applications`. Linux: `/usr/local`, with a system user and service, as root | — | yes | the script again |
| OpenBot 1.2.3 | a notarized DMG; no script | — | — | its own updater |
| [eve](https://eve.dev) 1.6.0 | `npx eve@latest init`, into a project | — | no | npm |

**What recurs:** the user's own folders, no root, a checksum, one line in the shell's file at most, and a command that updates itself. Only herdr-core keeps a service running, and it gets one without root through linger.

**Running at login, without root:**
- **A Mac:** a LaunchAgent in `~/Library/LaunchAgents`, started with `launchctl bootstrap gui/<uid>`. Since macOS 13, a "Background Items Added" notice shows once, and System Settings › **Login Items** can turn it off.
- **Linux:** a systemd user unit. Without linger, it runs only while the owner is logged in, and stops 10 s after the last session ends. With linger, it starts at boot.
  - polkit lets a user turn linger on for themselves with no password (`org.freedesktop.login1.set-self-linger`, allowed since systemd 249 or earlier).
  - Where polkit isn't installed, logind refuses it, and it needs `sudo`.

### The browser as the app

- **Chrome and Edge** treat `localhost`, `*.localhost`, `127.0.0.0/8`, and `::1` as secure, so a page from `http://127.0.0.1:8787` installs as an app (Chromium's `InstallableEvaluator`). The manifest needs a name, 192 and 512 px icons, `start_url`, and `display`, which fxbot's page has since the [PWA phase](../_completed/phases/pwa.md).
- **Safari 17 and newer:** **File › Add to Dock** works for any page. It reads the manifest, and WebKit trusts `127.0.0.1` for service workers. A service worker inside the Dock app wasn't checked.
- **Firefox** installs web apps only on Windows, and behind a setting on Linux. The page works there as a page.
- **`localhost` and `127.0.0.1` are different origins,** with their own installs and storage. fxbot uses `127.0.0.1` everywhere, as now.
- **On a phone:** web pairing, as now.

### The directive's references

- **[Pi](https://github.com/earendil-works/pi):** the install above. Its sandbox, Gondolin, is above.
- **[fx](https://github.com/vercel-labs/fx):** one Zig binary into `~/.local/bin`, Linux and Mac only. It runs no checksum.
- **[herdr-core](https://github.com/herdrdev/herdr-core):** a Rust runtime, one static binary on Linux and a signed `Herdr Core.app` on a Mac. Its docs say it "runs commands with your account's access. It is not a sandbox."
- **[eve](https://github.com/vercel/eve):** sandboxes from Vercel Sandbox, or Docker when it answers in 5 s, or just-bash, with no isolation, in dev only.
- **[OpenBot](https://github.com/CopilotKit/OpenBot):** uses Docker if it answers. Otherwise it installs podman 6.1.1's `.pkg` with an admin prompt and makes a rootful machine. Intel Macs must install Docker Desktop or Podman Desktop first.
- **[agent-desktop](https://github.com/vercel-labs/agent-desktop) and [agent-browser](https://github.com/vercel-labs/agent-browser):** native binaries for every OS, in one npm package. Nothing here needs them.

## 2. Key takeaways

1. **fxbot itself needs no container.** One archive per OS and CPU holds Node, fxbot, Postgres with pgvector, and `llama-server`, run as the owner. This was proven in Distribution's checks, and the parts are current.
2. **The computer needs a Linux kernel and a firewall that root controls.** So "native" means a VM made with Apple's framework on a Mac, and the machine's own kernel on Linux.
3. **On a Mac, Lima is the way:**
   - no admin, both CPUs, and no licence
   - podman inside it, set up by the computer's own setup, with nothing new for the owner to learn
   - checked here, with QEMU: the setup runs unchanged, the socket reaches the host, every call the plugin makes works through it, and the firewall holds
   - podman machine would mean an admin prompt, Apple silicon only, and a different distro
4. **On Linux, root once stays.** Nothing rootless keeps a container off the LAN, a bundled podman can't run on Ubuntu, and a VM as the user needs root or KVM that many hosts lack. The one line asks for the password once, and the owner never sees podman.
5. **The floors are macOS 15 and glibc 2.36.** Older Linux keeps the container release, which stays for hosting anyway.
6. **fxbot builds what doesn't fit:**
   - `limactl` for macOS 15, since Lima's own build says 26
   - `llama-server` for Linux with nothing from the system, since llama.cpp's own build needs `libgomp`, OpenSSL, and glibc 2.38 on arm64
   - Postgres, trimmed from 261 MB to about 76 MB
7. **The VM's settings follow what was checked:**
   - no mounts
   - `hostLoopback: false`
   - one rule that ignores every port
   - the setup run once by fxbot, not by Lima at each boot
   - a graceful stop
   - a stop after 30 idle minutes, since Apple's framework doesn't give memory back
8. **The browser is the app:** Chrome, Edge, and Safari install it from `127.0.0.1`, and phones pair.
9. **Two bugs in the computer's setup come first,** since every Mac VM and every fresh Linux machine meets them: the firewall unit's ordering cycle, and the missing `catatonit`.

## 3. Implementation

### The archive

One per target, attached to each GitHub release with `SHA256SUMS`: `fxbot-<version>-darwin-arm64.tar.gz`, `-darwin-x64`, `-linux-x64`, and `-linux-arm64`. Each unpacks to one version's folder:

```
<version>/
  node/          Node 24.22's own build, without npm, corepack, and headers
  app/           packages/server and packages/sdk as source, production node_modules, packages/ui/dist,
                 package.json, and deploy/app/fxbot.ts
  postgres/      theseus-rs 17.12.0, trimmed, with pgvector 0.8.7
  llama/         llama-server and its libraries
  computer/      the computer plugin's host/setup.sh, for Linux, and for the Mac's VM
  lima/          a Mac only: limactl and the guest agent for the Mac's CPU
```

- **Size:** about 100–140 MB compressed, and 330–380 MB unpacked (an estimate from the parts' sizes; M1 measures it).
- **Downloaded later, and only when needed:**
  - the embedder's model, 310 MB, on the first start, in the background, as now
  - on a Mac, Debian's image, 341 MB, when the computer is added
- **Postgres is trimmed** to `postgres`, `initdb`, `pg_ctl`, `pg_dump`, `pg_restore`, and `psql`, and their libraries, ICU included. It leaves out LLVM's JIT, PL/Python, PL/Perl, PL/Tcl, `include/`, and static libraries.
- **Archives are made with `--no-xattrs` and `--no-mac-metadata`,** so no Mac metadata files ride along. A file signed ad hoc is signed again (`codesign -f -s -`) after anything rewrites it.

### Where things live

The same on both OSes:

```
~/.fxbot/
  bin/fxbot      the command: a few lines of sh that run the current version's node on its fxbot.ts
  current        the version that runs, such as 0.15.0
  versions/      the archives, unpacked, the newest two kept
  data/          FXBOT_DATA
  db/            Postgres's data folder
  backups/       FXBOT_BACKUPS
  control/       FXBOT_CONTROL
  models/        the embedder's model
  lima/          a Mac's LIMA_HOME, with the computer's VM
  logs/
  secret.key, db.password    0600, made on the first start
```

- **One folder, with a short path:** Lima's sockets live under `LIMA_HOME`, and macOS caps a socket's path at 104 bytes. An update replaces `versions/` and nothing else.
- **`FXBOT_HOME`** puts it all elsewhere, for checks. **`FXBOT_SERVICE`** names the service something other than `sh.fxbot` or `fxbot`, so a check never replaces the owner's.

### The one line (`deploy/app/install.sh`)

`curl -fsSL https://fxbot.sh/install.sh | sh`, about 80 lines of POSIX sh, served by the site. It runs in macOS's own shell and Linux's `dash`. In order:
1. **As the owner.** As root, it stops: "Run it as yourself, without sudo."
2. **The machine:**
   - Darwin on arm64 or x86_64, macOS 15 or newer (`sw_vers -productVersion`)
   - or Linux on x86_64 or aarch64, glibc 2.36 or newer (`getconf GNU_LIBC_VERSION`)

   Anything else stops with what it found, and, on Linux, the container release's line: "This Linux has glibc 2.35, and the app needs 2.36 or newer: Debian 12, Ubuntu 24.04, Fedora 37, or newer. Host fxbot with containers instead: `curl -fsSL https://fxbot.sh/setup.sh | sudo bash`".
3. **The archive:**
   - the newest release, or `FXBOT_VERSION`, from `FXBOT_RELEASES_URL` for checks
   - checked against `SHA256SUMS` with `shasum -a 256` or `sha256sum`, before anything is unpacked
   - unpacked into `versions/<version>.partial`, then renamed
   - `current` written
4. **`fxbot` on `PATH`:**
   - a link in `~/.local/bin` when that's on `PATH`
   - otherwise one line in the shell's file, marked as fxbot's and written once: `~/.zshrc` for zsh, macOS's shell; `~/.bashrc`, or `~/.bash_profile` on a Mac; or fish's `conf.d`. That's as fx and Bun do.
5. **On Linux only, the computer:**

   ```
   fxbot's computer, where bots run commands and a browser, needs root once: it installs podman,
   adds a user for the computers, and a firewall that keeps them off this machine and your network.
   Set it up now? It asks for your password. [Y/n]
   ```

   - The answer is read from `/dev/tty`, since the script comes in on standard input.
   - Yes runs `sudo bash ~/.fxbot/versions/<version>/computer/setup.sh --user $USER`.
   - No, or no terminal, as when an agent runs it, leaves it for `fxbot computer on`, and says so.
   - A Mac asks nothing: its VM needs no password, and comes when **Essentials** adds the computer.
6. **`fxbot`,** which starts it and opens the browser.

**Run again,** it updates to the newest release, or repairs a broken one, and leaves `data/`, `db/`, and the key alone. The release's `setup.sh`, run on a Mac, says to use this line instead, in place of today's "fxbot runs on Linux".

### The `fxbot` command (`deploy/app/fxbot.ts`)

One TypeScript file, run by the archive's own Node.

| Command | What it does |
| --- | --- |
| `fxbot` | Starts fxbot in the background as a service of the owner's, if it isn't running. Waits for `/api/health`, then opens `http://127.0.0.1:8787` in the browser (`open`, or `xdg-open` when there's a display), and prints the address. |
| `fxbot stop` | Stops it, and turns off its start at login until the next `fxbot` |
| `fxbot status`, `fxbot logs`, `fxbot open` | What runs and whether it answers, the log, and the page |
| `fxbot update [<version>]` | As Settings' **Update** does (below) |
| `fxbot backup [<folder>]`, `fxbot restore <folder>` | The backup the migrations take (`pg_dump` and a tarball of `data/`), with the key beside it, and today's restore |
| `fxbot computer on\|off` | A Mac: makes or removes the computer's VM. Linux: runs the computer's setup, or its `--remove`, with `sudo` |
| `fxbot uninstall [--purge]` | Below |
| `fxbot run` | What the service runs: the parts, in the foreground |

**The service:**
- **A Mac:** `~/Library/LaunchAgents/sh.fxbot.plist`, with `RunAtLoad`, and `KeepAlive` when it exits with an error, started with `launchctl bootstrap gui/<uid>`.
- **Linux:** `~/.config/systemd/user/fxbot.service`, with `Restart=on-failure`, started with `systemctl --user enable --now`. `loginctl enable-linger` is tried, so fxbot runs with no one logged in and starts at boot. When polkit refuses it, `fxbot` says that fxbot runs while the owner is logged in, and gives the `sudo` command for always.
- **With no systemd user manager,** as in a container, `fxbot` runs `fxbot run` detached, with a pid file, and says it won't start at login.

**`fxbot run`:**
1. **First start:** the data folders, the key, and the password, then `initdb -U fxbot --auth=scram-sha-256 -E UTF8 --locale-provider=builtin --builtin-locale=C.UTF-8`. The locale doesn't depend on the OS, and a LaunchAgent starts with no `LANG`.
2. **Postgres:** `pg_ctl start -w` on a free loopback port, with `listen_addresses=127.0.0.1` and `unix_socket_directories=''`. That's TCP only, since a socket's path is capped at 103 bytes. When a `postmaster.pid` is left from a crash, it's handled first.
3. **The embedder,** unless it's off:
   - The model, EmbeddingGemma at Q8_0, is fetched by `fxbot` itself into `models/` and checked against its SHA-256.
   - Then `llama-server -m` runs on another loopback port, at lower priority, as the compose file runs it.
   - fxbot doesn't wait for it, as now.
4. **The server:** `node app/packages/server/src/index.ts`, with:
   - `FXBOT_DATABASE_URL` and `FXBOT_SECRET_KEY_FILE`
   - `FXBOT_DATA`, `FXBOT_BACKUPS`, and `FXBOT_CONTROL`
   - `FXBOT_EMBED_URL`
   - on a Mac, `FXBOT_COMPUTER_SOCKET`
   - `PATH` with `postgres/bin` first, so `pg_dump` is the archive's own

   It restarts 2 s after an exit nobody asked for, then up to 60 s apart.
5. **The control folder,** watched as `fxbot-control.path` watches it now, with each step written to the same status files:
   - `update.json`
   - `embedder.json`: `cpu` or `off`. `gpu` answers "on the GPU already" on Apple silicon, and "this install runs the embedder on the CPU" elsewhere.
   - `computer.json`
6. **Stopping**, on the service's signal:
   1. the server, given 90 s, as `stop_grace_period` gives it now
   2. `llama-server`
   3. `pg_ctl stop -m fast`
   4. on a Mac, `limactl stop`, gracefully

### The computer on a Mac

When the plugin asks the machine (`computer.json`), `fxbot run` answers:
1. **No VM yet:** `limactl create --name fxbot` with this file, then `limactl start fxbot`, with `LIMA_HOME=~/.fxbot/lima`:

   ```yaml
   vmType: vz
   images:          # Debian 13's dated genericcloud images, with their digests, then Debian's latest, as Lima's
                    # own template has them: Debian removes a dated image after some months
     - location: https://cloud.debian.org/images/cloud/trixie/<date>/debian-13-genericcloud-arm64-<date>.qcow2
       arch: aarch64
       digest: sha512:…
     - location: …amd64…
       arch: x86_64
       digest: sha512:…
     - location: https://cloud.debian.org/images/cloud/trixie/latest/debian-13-genericcloud-arm64.qcow2
       arch: aarch64
     - location: …amd64…
       arch: x86_64
   mounts: []       # nothing of the Mac's is shared
   containerd: { system: false, user: false }
   networkOpts:
     hostLoopback: false      # the VM can't reach the Mac's loopback through host.lima.internal
   portForwards:
     - guestSocket: /var/lib/fxbot-computer/run/engine.sock
       hostSocket: "{{.Dir}}/sock/engine.sock"
     - guestIP: 0.0.0.0       # and nothing else: no port the VM listens on reaches the Mac
       proto: any
       ignore: true
   ```

   CPUs, memory, and disk are Lima's defaults: up to 4 CPUs, up to 4 GiB (or half the Mac's, when that's less), and a 100 GiB disk that fills as it's used.
2. **The computer's setup inside,** once: `limactl shell fxbot sudo bash -s` with the archive's `computer/setup.sh` on its input.
   - This is the same script as on Linux.
   - It isn't a Lima `provision:` script: Lima runs those at every boot, and keeps the copy it was made with.
   - After an update brings a different script, it runs again.
3. **Then** it waits for the socket to answer, and writes `computer-status.json`: `done`.
   - The plugin finds the socket through `FXBOT_COMPUTER_SOCKET`, `~/.fxbot/lima/fxbot/sock/engine.sock`.
   - The forward connects inside the VM as root, so the script needs no `--user` there.
4. **A VM that's there but stopped** is started. That's what happens when the plugin asks again after the VM stopped.
5. **Idle:** with no computer running for 30 minutes, `limactl stop`. It starts again in about 13 s (checked here, with QEMU) on the next call.

Before the VM is made, the computer's section in Settings shows what it downloads: Debian's image, about 340 MB, then podman and the computer's own image, inside the VM. On an Intel Mac below macOS 15.5, the section says why the computer can't run, and the rest of fxbot runs.

### The computer on Linux

Today's setup, as root once:
- **When:** the one line asks for it, and `fxbot computer on` runs it later.
- **Where the app sees it:** when the plugin asks the machine and there's no engine, `computer-status.json` says `failed`: "The computer needs root once. In a terminal, run: fxbot computer on". Settings shows that, as it shows the `sudo` command in a checkout today.
- **The socket** is where the script puts it, `/var/lib/fxbot-computer/run/engine.sock`, which the plugin already looks for.
- **The owner's own service reaches it at once.**
  - `--user` adds the login to the engine's group. A running systemd user manager keeps the groups it started with, until the owner's last session ends.
  - So the script also gives the login access to the socket's folder that holds at once: *likely* an ACL with `setfacl`, from the `acl` package, which it installs. M3 checks it.
- **On a machine where the owner can't use `sudo`,** fxbot runs without the computer, and says so.

### Updates

Settings' **Update** and `fxbot update` do what `deploy/fxbot update` does, with folders where it has images:
1. Download the archive for this OS and CPU, and check it against the release's `SHA256SUMS`.
2. Unpack it to `versions/<to>.partial`, then rename it.
3. Stop the server, and start the new one. Wait up to 10 minutes for `/api/health`, since migrations may run.
4. When it answers, write `current`. The service's next start runs the new `fxbot.ts` too.
5. When it doesn't, go back:
   1. Stop the new one.
   2. Restore the backup the migrations took, when the migration count moved.
   3. Start the old one, and write `back` with the new one's last lines.
6. When the computer's script changed: on a Mac, it runs again in the VM. On Linux, Settings says to run `fxbot computer on` again.

Postgres stays at 17. A move to 18 is its own change, with `pg_upgrade`.

### Backup, restore, and moving from the container release

- `fxbot backup` writes `database.dump`, `data.tar.gz`, and `secret.key` (0600) into `~/fxbot-backups/<date>`, and says to keep the key apart when the folder goes anywhere else.
- `fxbot restore <folder>` restores one, whether the app made it or the container release's `sudo fxbot backup` did. Both run Postgres 17.
- That's the way across, both ways: from a server to a Mac, or from a Mac to an fxbot that's always on.

### Uninstall

`fxbot uninstall` asks once, `[y/N]`. Then:
1. It backs up into `~/fxbot-backups/<date>-uninstall`, unless `--purge`.
2. It stops fxbot, and removes the LaunchAgent or the user unit.
3. On a Mac, it deletes the VM. On Linux, it gives the computer's `sudo … --remove` command, and runs it when the owner says yes.
4. It removes `~/.fxbot` and its line in the shell's file.
5. It says what it kept, and how to install again and restore.
6. On a Mac, it names Lima's download cache, `~/Library/Caches/lima`, about 330 MB, to remove "if you don't use Lima for anything else".

With no terminal and no `--yes`, it stops, as on Linux today.

### The server and the page

- **Words:** "an install made by setup.sh" becomes "an install that updates itself", or "an install", in:
  - `packages/server/src/index.ts`: the embedder's and the update's 400s
  - `packages/ui/src/release.tsx`
  - `packages/ui/src/memory-search.tsx`
  - `control.ts`'s comments
- **Nothing else changes:**
  - `canUpdate` is true, since `FXBOT_CONTROL` is set.
  - `process.execPath` is the archive's Node, for world-postgres's bootstrap.
  - Plugins live in `data/`, outside `node_modules`, so Node strips their types.
  - The backup's `tar -czf … -C` runs on macOS's own `tar`.

### The computer plugin

- **`server.ts`:**
  - `sockets` starts with `process.env.FXBOT_COMPUTER_SOCKET` when it's set.
  - When an engine that answered stops answering, and the machine set it up, the plugin asks the machine again, at most once a minute. That's what starts a VM stopped while idle.
- **`host/setup.sh`, the fixes ([M0](#4-checklist)):**
  - The firewall unit gets `DefaultDependencies=no`, `Before=shutdown.target`, and `Conflicts=shutdown.target`, as Debian's `nftables.service` has. That ends the cycle with cloud-init. It also gets `After=local-fs.target`, since it writes its rules first.
  - With podman, it installs `catatonit` wherever the package manager leaves it out, as apt does with `--no-install-recommends`.
  - The refuse list adds `fec0::/10`, the old site-local range, which QEMU's network uses.
  - `--user`'s access to the socket holds at once (above).
- **Version:** the plugin's next patch, with `minFxbot` unchanged. An older fxbot sets no `FXBOT_COMPUTER_SOCKET`, and finds its socket as it does now.

### Building it

The release workflow gains a job with one runner per target:
- `ubuntu-24.04` and `ubuntu-24.04-arm`
- `macos-15` (Apple silicon) and `macos-15-intel`

Each:
1. **Downloads** Node 24.22.3 and theseus-rs Postgres 17.12.0, each checked against a SHA-256 in the workflow, and trims Postgres.
2. **Builds pgvector 0.8.7** against that Postgres with `make with_llvm=no`. On a Mac it also overrides `PG_SYSROOT`, since the archive's `pg_config` names the builder's Xcode.
3. **The embedder, from one pinned llama.cpp build number:**
   - **A Mac:** llama.cpp's own build, checked.
   - **Linux:** built in a `debian:12` container, so its floor is Debian 12's glibc, 2.36, as Postgres's is. The build sets `GGML_OPENMP=OFF`, `LLAMA_CURL=OFF`, `GGML_NATIVE=OFF`, `GGML_BACKEND_DL=ON`, and `GGML_CPU_ALL_VARIANTS=ON`, and links `libstdc++` statically. So it needs nothing from the system, and picks the CPU's best variant when it runs.
4. **A Mac: Lima.** It builds `limactl` and the guest agent for the Mac's CPU from Lima's `v2.3.0` tag, with `MACOSX_DEPLOYMENT_TARGET=15.0`. Lima's own `make` signs `limactl` ad hoc with its virtualization entitlement.
5. **Installs** production packages (`npm ci --omit=dev -w @fxbot/server`), and adds the built page and the computer's script.
6. **Starts it once:** `FXBOT_HOME` in a scratch folder, `fxbot run`, `/api/health`, and `create extension vector`.
7. **Uploads** the archive.

The publish job adds the four archives and `SHA256SUMS` to the release. GitHub's Mac runners can't run Apple's framework inside, so the VM is the handoff's to check.

### Hosting stays the container release's

As Distribution decided:
- **The site leads with the app:** the home page's first step, the tutorial, and the README's install, with this one line.
- **The container release stays** for an fxbot that's always on, on a server, reached from other devices, and for older Linux. Its `setup.sh` and its docs stay as they are, under **Host it**.
- A Linux server can run the app too, with linger, and a VPS without KVM loses nothing, since the computer on Linux uses no VM.
- **Windows:** WSL 2's Ubuntu 24.04 has glibc 2.39, so the Linux archive *likely* runs there as the container release does. The docs say so once the Windows check passes. A Windows install of its own stays in Distribution.

### The docs

- **New how-to:** **Install fxbot on your computer.** It covers:
  - the one line, and what it downloads
  - `fxbot` and the service
  - the computer by OS, with what each downloads and needs
  - installing the page as an app (Chrome, Edge, Safari's **Add to Dock**)
  - while the Mac sleeps
  - updates, backup and restore, moving from the container release, and uninstall
- **Changed:**
  - **Your first fxbot:** its **You need**, and its install, from the app
  - **The home page:** the install step and its **Machine** line, which can name a Mac and Linux once this ships ([first impressions](../_completed/phases/first-impressions.md) held platform names back until native installs land)
  - **The README's** install and Status
  - **`agent-setup.txt`:** a Mac and Linux, with the one line and its one question
  - **The computer's reference page:** the VM on a Mac
  - **Fix an install:** the floors' stops and what to do, and linger
  - **The commands reference:** the app's `fxbot`
  - **`CHANGELOG.md`**
- The container release's pages move under **Host it**, as Distribution planned.

### Not in this phase

- **A desktop app,** Electron or any other, and signing: dropped by the owner on 2026-11-30.
- **Windows' own install:** in Distribution.
- **A VM for the computer on Linux,** for a machine where root isn't wanted. It needs a network stack of fxbot's own and KVM, and the setup with root works everywhere.
- **libkrun on Apple silicon,** to give the VM's memory back. Later, once Lima's driver for it leaves experimental.
- **Postgres for macOS 13 and 14,** built by fxbot. The floor is macOS 15 unless the owner wants it lower ([question 4](#5-open-questions)).
- **Keeping the Mac awake.** While the Mac sleeps, so does fxbot: routines wait, and a phone can't reach it. The docs say so, and that a Mac that stays on, such as a Mac mini, keeps fxbot on time.

### Size

| Part | Lines |
| --- | --- |
| `install.sh` | about 80 |
| `fxbot.ts`: the service, the parts, the control folder, updates with a way back, backup, restore, uninstall | about 350 |
| The Mac's VM, in `fxbot.ts` | about 60 |
| The computer plugin and its setup | about 20 |
| The server's and page's words | about 10 |
| The workflow | about 150 |
| Docs | about 250 |

## 4. Checklist

Each milestone ships on its own. Check on this machine where it can be, in throwaway containers and Lima VMs, and on a Mac from the handoff where it can't.

**The bound:**
- **Size:** as above, about 670 lines of code and workflow, and the docs.
- **Out of scope:** what's under [Not in this phase](#not-in-this-phase).

**M0. The computer's setup, fixed** (a bug fix, which can ship first in a patch)
- [x] The firewall unit with `DefaultDependencies=no`, `After=local-fs.target`, and `Before=` and `Conflicts=shutdown.target`. In a Lima VM here, the computer set up, a second start is ready, with no "ordering cycle" in the journal and the table in place.
- [x] `catatonit` with podman, wherever it isn't already installed. On a fresh Debian 13 and Ubuntu 24.04, a computer starts.
- [x] `fec0::/10` refused: in the table, merged by nft with `fe80::/10` and `ff00::/8` into `fe80::` to the end. Computers have no IPv6 route under Lima, so it isn't reached from one.
- [x] `bash -n`, and the setup run twice on one machine changing nothing.
- [x] The computer plugin's version, 0.6.2, and `CHANGELOG.md`.

**M1. The archive runs** (Linux, here)
- [ ] `deploy/app/fxbot.ts`: the first start, `fxbot run`, `stop`, `status`, and `logs`, from a `linux-x64` archive built by the workflow's steps, with `FXBOT_HOME` in a scratch folder and `FXBOT_PORT` off 8787:
  - the key, the password, and `db/` made
  - fxbot answers, and a bot replies with the mock model
  - a memory found by meaning once `llama-server` has its model
  - `fxbot stop` leaves no process behind
- [ ] A server killed starts again. Everything killed, and the next start gets past `postmaster.pid`.
- [ ] The Linux `llama-server`, built in `debian:12`: `ldd` shows only glibc's libraries and the archive's own.
- [ ] The archive's size, recorded.
- [ ] The workflow builds the four archives, each started once on its runner, with `/api/health` and `create extension vector`.
- [ ] Checks pass: `npm run typecheck`, `sh -n deploy/app/install.sh` under `dash`, and `git diff --check`, plus a look over the new files.

**M2. One line, one command, updates** (Linux, here)
- [ ] In fresh Lima VMs here, as a user who isn't root, with the archive from a local file server through `FXBOT_RELEASES_URL`, the one line works on:
  - Debian 12
  - Debian 13
  - Ubuntu 24.04
  - Fedora

  Each shows the right archive, a changed byte refused before anything's unpacked, `fxbot` on `PATH`, the service running, and `/api/health`.
- [ ] Linger turned on with no password, and fxbot running after the user logs out and after a reboot.
- [ ] The stops:
  - root
  - Ubuntu 22.04 and Alma 9, for glibc
  - Alpine, for musl
  - a CPU it doesn't build for, from a `uname -m` stub

  Each stops with its words, and changes nothing.
- [ ] Run again changes nothing on a working install, and finishes a broken one.
- [ ] Settings' **Update** to a newer test release. A test release that fails to start comes back, with its database restored when it migrated.
- [ ] `fxbot backup`, and `restore` into a second install. A backup from the container release, made here, restores into the app.
- [ ] `fxbot uninstall`: **N** changes nothing. **y** keeps the backup and nothing else. `--purge` leaves nothing.
- [ ] Settings' and the page's words, read in the app.

**M3. The computer**
- [ ] Linux, in the VMs above:
  - the one line's question, with `sudo` (and **n**, and no terminal)
  - the owner's own service reaching the socket with no new login
  - a bot's computer running a command and opening Chromium
  - `curl` from it to the host's address and to a LAN address refused
- [ ] The Mac's VM file and its steps, run here with QEMU in place of `vz`:
  - no mounts
  - nothing forwarded but the socket: no "Forwarding" in Lima's log
  - the setup through `limactl shell`, not `provision:`
  - the plugin's calls through `FXBOT_COMPUTER_SOCKET`
  - the VM stopped after an idle time set short, and started again by the plugin's next call
- [ ] `FXBOT_COMPUTER_SOCKET` read by the plugin, and an older fxbot still finding its socket.

**M4. On a Mac**
- [ ] [The handoff](#the-mac-handoff)'s checks, run by Claude Code on the owner's Mac, with what it found and fixed committed on the release branch.

**M5. Docs**
- [ ] The how-to, and the changes above. `npm run build-site` checks their links.

**The human runs these:**
- The first minute as a newcomer sees it, on a Mac: the one line, the waits, and the app in the browser.
- A real logout and login, and the Mac asleep for 10 minutes or more.
- An Intel Mac, if the owner has one.
- Installing the page as an app from Safari and from Chrome, and using it for a day.

### The Mac handoff

For a Claude Code session on the owner's Mac, once M0 to M3 pass here and the owner has pushed the branch. The owner clones the repository on the Mac, opens Claude Code in it, and says: "Pick up the Mac handoff in docs/phases/mac-support.md."

**Read first:**
- `AGENTS.md` and `CONVENTIONS.md`
- this plan
- the code it names: `deploy/app/`, the workflow's archive job, and the computer's `host/setup.sh`

The repository's rules hold there too:
- commit on the release branch, by topic, and push only when the owner says
- nothing private in what's committed: no hostnames, home paths, or personal details
- report only what ran

**Keep the owner's Mac as it was:**
- **Use the check's own everything:** `FXBOT_HOME` in a folder under `$TMPDIR`, a port off 8787, and `FXBOT_SERVICE` set, so it never replaces the owner's `sh.fxbot`. If `fxbot.ts` lacks one of those inputs, adding it is the first fix.
- **Leave alone** the owner's own fxbot, Lima, VMs, Homebrew, shell files, and anything in `~/Library` that isn't the check's. Ask the owner before changing any of them.
- **When done,** run `fxbot uninstall --purge` for the check, then show that nothing's left:
  - `limactl list` under the check's `LIMA_HOME`
  - `launchctl print gui/$(id -u)/<the check's label>` answering that there's no such service
  - the check's folders gone

**Before it's released:** the archive is built on the Mac from the branch, by the workflow's own steps, with Go for Lima in a folder of the check's own. It's served from a local folder with its `SHA256SUMS`, and found through `FXBOT_RELEASES_URL`. The model is a small OpenAI-compatible mock of its own, added as a provider in the app's first run. No real keys.

**The checks,** each with its setup printed and exact fields matched:
1. **Lima's own build:** whether Lima 2.3.0's own `limactl` runs on this macOS (`sw_vers`, then `limactl --version`). The answer is recorded, since it decides whether fxbot keeps building its own.
2. **The one line,** fresh:
   - no question on a Mac
   - the archive checked, and with one byte changed, a stop before anything's unpacked
   - `fxbot` on `PATH`
   - the service running
   - the browser open on the app's first run
3. **Running:**
   - a chat with the mock
   - a memory found by meaning, with `llama-server` on Metal on Apple silicon (its log names the GPU)
   - `ps -o rss` of the parts at idle, recorded
4. **The page as an app:** Chrome's install, and Safari's **Add to Dock**. Each opens fxbot in a window of its own, with its service worker registered (`navigator.serviceWorker.controller`).
5. **The computer,** from **Essentials**. Its section shows the download, then:
   - **The VM:** made with fxbot's `limactl` on `vz`, with no mounts, `hostLoopback` off, and nothing forwarded but the socket.
   - **A bot's computer:** runs a command, opens Chromium, and reaches the internet.
   - **Refused from the computer:**
     - 192.168.5.2
     - the Mac's LAN address, on a port the Mac listens on for all addresses (`nc -l 0.0.0.0 <port>` for the check)
     - another LAN address
   - **IPv6:** whether the VM has an IPv6 route, recorded; if it does, the Mac's own IPv6 addresses refused too.
   - **Timings:** the VM's first start and a second start, recorded.
   - **Memory:** the VM's resident memory after a computer runs (`ps -o rss` of `limactl`'s VM process), recorded.
   - **Idle:** the VM stopped after an idle time set short, and started again by the next call.
6. **At login:**
   - The LaunchAgent started as at login (`launchctl kickstart`), and fxbot answering with nothing else done.
   - The "Background Items Added" notice, and how the item is named in **Login Items**, recorded.
7. **Sleep:** after the owner's sleep of 10 minutes, fxbot answers. The VM, if it ran, has a clock within 2 seconds of the Mac's (`date +%s` on both).
8. **Updates:** a test release to the next, through Settings' **Update**. Then back to the old one when the new one fails to start.
9. **Backup and restore:** `fxbot backup`, `restore` into a second check, and a backup from the container release restored into the app.
10. **Run again:** the line on a working install changes nothing.
11. **Uninstall:**
    - it keeps the backup
    - `--purge` leaves nothing of the check's: no VM, no LaunchAgent, no folder, and no line in `~/.zshrc`
    - Lima's cache is named
12. **Web pairing:** what **Reachability** says on the Mac, and a phone on the Mac's Wi-Fi and on cellular if the owner pairs one.
13. **An agent:** a fresh Claude Code session, given only `agent-setup.txt` (the branch's copy) and "set up fxbot on this Mac", installs it into the check's folders.
14. **The floors:** a `sw_vers` stub for macOS 14.6 stops the one line with its words. On an Intel answer from a `uname -m` stub, a stub for 15.4 lets fxbot run, and the computer's section says why it can't.
15. **Intel:** if the owner has an Intel Mac, checks 2, 5, and 11 there. If not, it stays a human check.

**Report back** in the session, and in this checklist: each check passed, failed (with its output), or not run (with why). Fixes are committed on the release branch, code apart from docs, and this plan gains **What the build changed**, with what the Mac taught. The owner pushes.

## 5. Open questions

Each has a default the build follows unless the owner changes it.

1. **Where it lives.** *Default:* `~/.fxbot` on both OSes: one path in the docs and the code, and short, as Lima's sockets need. *The other way:* each OS's own folders, as Distribution had them: `~/Library/Application Support/fxbot` and `~/.local/share/fxbot`, with the program apart.
2. **Start at login.** *Default:* yes. `fxbot` turns it on, and `fxbot stop` turns it off until the next `fxbot`. On Linux, with linger, it starts at boot too. *The other way:* only `fxbot autostart on`.
3. **The computer's question on Linux.** *Default:* the one line asks, `[Y/n]`, with the password, so **Essentials**' computer is ready on the first run. *The other way:* no question, and Settings shows `fxbot computer on` when the computer is added.
4. **The Mac's floor.** *Default:* macOS 15, from theseus-rs's Postgres. *The other way:* fxbot builds Postgres itself on the Mac runners for macOS 13.5, Node's floor: one more build step, about 10 minutes a release.
5. **Node 24 or 26.** *Default:* 24.22, LTS until April 2028, with M1's checks on it. The container image, on Node 22 until April 2027, moves to 24 in its own change. *The other way:* 26, the active LTS, until April 2029.
6. **`limactl`: built, or Lima's own.** *Default:* built from Lima's tag by fxbot's workflow, for macOS 15, since Lima's own says 26. If the handoff's first check shows Lima's own build runs on macOS 15, the workflow can take Lima's archive instead.
7. **The VM's size.** *Default:* Lima's defaults (up to 4 CPUs and 4 GiB), stopped after 30 idle minutes. *The other way:* a setting for memory, for Macs with 8 GB.
8. **Which release.** *Default:* M0 on the open branch now, and in a patch if the owner wants it sooner. The rest is the next minor's headline once M4 passes.

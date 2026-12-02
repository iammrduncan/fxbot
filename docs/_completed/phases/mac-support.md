# Mac support

fxbot as an app on a Mac, and on Linux and Windows the same way, with nothing to learn about containers:
- **One line installs it:** `curl -fsSL https://fxbot.sh/install.sh | sh`, as the owner, with no `sudo` and no admin prompt. It unpacks one archive into `~/.fxbot`, starts fxbot, and opens it in the browser at `http://127.0.0.1:8787`, on the app's own first run: **Essentials**, a provider, and a first bot.
  - On Windows, the same line runs in WSL 2's Ubuntu. Turning WSL on, when it's off, is the one step with an admin prompt: `wsl --install`, and a restart.
- **One command starts it:** `fxbot`. It runs in the background, comes back at login, and `fxbot stop` stops it.
- **No Docker, podman, or Compose for fxbot itself.** The archive holds Node, fxbot, Postgres 17 with pgvector, and llama.cpp's embedder, run as the owner's own processes.
- **The computer brings its own engine:**
  - On a Mac, a Linux VM that fxbot makes with Lima, on Apple's Virtualization framework, with no admin prompt. Inside it, the computer's setup runs as it does on Linux, podman included, and the owner never sees either.
  - On Linux, today's setup, with the owner's password once, which the one line asks for.
  - On Windows, the Linux way inside WSL 2, with the password of WSL's Ubuntu.
  - Lima only on a Mac: Linux and WSL 2 have a Linux kernel already.
- **It knows where it's installed.** In a Linux container or on a Mac that can't run a VM, fxbot installs and explains why the computer may be unavailable. On WSL 1, it asks you to switch the distro to WSL 2.
- **The browser is the app.** There's no desktop app. fxbot installs as an app from Chrome or Edge, or with Safari's **Add to Dock**, and on a phone through web pairing.
- **The site shows the install for each OS:** a switch for a Mac, Linux, and Windows on the home page, and a how-to with a section for each.
- **Checked on a real Mac and on Windows,** by a Claude Code session on each, from handoffs ([the Mac's](#the-mac-handoff), [Windows'](#the-windows-handoff)).

Status: planned on 2026-11-09 as [Distribution](../../phases/distribution.md)'s Mac part, with fxbot on the Mac itself and only the computer in a Lima VM. Replanned on 2026-11-30 at the owner's word: Linux too, from the same kind of archive; one line and one command; and no desktop app. Set on 2026-12-01, at the owner's word: Lima stays the Mac's, the install detects where it is, Windows runs the Linux line in WSL 2, and the site shows the install for a Mac, Linux, and Windows. So this phase takes all of Distribution's install, which it replaces. Built for 0.14.0: M1 to M4 on 2026-12-01, then the Mac's handoff (M5) and Windows' (M6) the same day, with what they found under [What the build changed](#what-the-build-changed). The owner called it done with two of M6's checks left: WSL's idle test with the Windows account's own `.wslconfig` and Startup folder, and a fresh Claude Code session running the agent install.

Researched on 2026-11-30 against:
- the research directive's references
- Lima 2.3.0's release, binaries, and docs
- Apple's docs on the Virtualization framework
- podman 6, Apple's `container`, vfkit, krunkit and libkrun, Tart, Colima, and OrbStack for a Mac
- Firecracker, cloud-hypervisor, QEMU, libkrun, podman-static, pasta, slirp4netns, gvproxy, gVisor, Landlock, bubblewrap, nsjail, and Gondolin for Linux
- the current builds of Node, Postgres, pgvector, and llama.cpp
- how a page installs as an app from `127.0.0.1` in Chrome, Safari, and Firefox

And on 2026-12-01, for the direction: Lima on Linux and on Windows, WSL 2's lifetime and its reach to Windows, and how an install tells a container, WSL, or a Mac that's a VM.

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

Later on 2026-11-30: "can lima be used on linux too just to keep code the same? and auto detect on instlal if it's already installing inside a vm so we don't run into hypervisor weirdness etc? would lima work on windows as well? wsl2?" The answer ([Lima on Linux and Windows too?](#lima-on-linux-and-windows-too), [Where it's installed](#where-its-installed), [Windows, through WSL 2](#windows-through-wsl-2)) was Lima on the Mac only, a check of where the install runs, and Windows as the Linux line inside WSL 2.

On 2026-12-01: "ok yeah just leave lima as mac only. Put instructions for windows/linux/mac on docs. On home page we can have install mac, linux, windows."

So, too:
- **Lima is the Mac's only.**
- **The install checks where it runs,** and leaves the computer out, with why, where it can't run.
- **Windows is in this phase,** as the Linux line in WSL 2. That takes Distribution's last part, a Windows install of its own.
- **The docs give each OS its steps, and the home page has an install for a Mac, Linux, and Windows.** That's where [first impressions](first-impressions.md) held platform names back until native installs land.

## 0. Core or plugin

**Core: what fxbot needs to run** ([Core or plugin](../../../CONVENTIONS.md#core-or-plugin)): install, updates, and starting. Almost all of it is packaging:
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

[Distribution](../../phases/distribution.md#1-research) researched this on 2026-11-08 and checked it here. It still holds:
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
- **So on Linux, root once stays:** today's setup, which installs the distro's podman, makes the user, and writes the firewall, as it does for a release install now ([operations](operations.md)). The one line asks for the password, and the owner never touches podman.

#### Lima on Linux and Windows too?

The owner's question, to keep the code the same. Lima runs on Linux (this plan's checks used it, with QEMU), but it isn't taken there:
- **It doesn't avoid root.** QEMU and its firmware are the distro's packages. On Debian and Ubuntu, `/dev/kvm` needs the `kvm` group for a server or an SSH session (above), which root grants. The password is still asked once, for different things.
- **Many hosts have no KVM,** and QEMU without it emulates every instruction, too slow for a desktop.
- **It adds a second kernel and its memory** to a machine that runs containers itself: QEMU held 1.5 GiB in the check here.
- **The code that matters is the same already.** The plugin speaks the Docker API to one socket on every OS, and the same `host/setup.sh` runs on Linux and inside the Mac's VM. Only the Mac's VM steps, about 60 lines of `fxbot.ts`, are the Mac's own.

On Windows, Lima's `wsl2` driver, experimental since Lima 0.18, runs the VM as a WSL 2 distro. It boots from a tar of the root filesystem, not Debian's cloud image, and supports few of Lima's settings ([Lima's docs](https://lima-vm.io/docs/config/vmtype/wsl2/)). WSL 2 is a Linux VM already, so Lima would only wrap it. [Windows, through WSL 2](#windows-through-wsl-2) uses it directly.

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

### Where it's installed

The owner asked for a check at install "so we don't run into hypervisor weirdness". Only the Mac makes a VM, so what matters differs by OS:
- **Linux in a VM is fine.** It's the usual case for a server, and nothing nests: containers need no virtualization. This machine is a KVM VM (`systemd-detect-virt` answers `kvm`), and runs computers.
- **Linux in a container is where the computer breaks.** In LXC (as Proxmox makes them), Docker, or podman, any of these may be missing: systemd as the first process, for the setup's units; user namespaces, for rootless podman; and nftables over the container's own network, for the firewall. Which of them an LXC container with nesting on allows wasn't checked.
  - `systemd-detect-virt --container` names it (`lxc`, `docker`, `podman`, …), or answers `none`.
  - Where there's no systemd, `/run/.containerenv` (podman) and `/.dockerenv` (Docker) do.
  - fxbot itself runs there, through `fxbot run` detached, as [below](#the-fxbot-command-deployappfxbotts).
- **WSL:** `systemd-detect-virt --container` answers `wsl`, and the kernel's release (`uname -r`) ends in `microsoft-standard-WSL2`. WSL 1's (`-Microsoft`) isn't a Linux kernel, but a layer on Windows', and podman doesn't run on it.
- **A Mac that's itself a VM,** in UTM or Parallels or a cloud Mac VM, *likely* can't run the computer's VM. Apple's framework gives nested virtualization only to Linux guests, from macOS 15 on M3 and newer.
  - `sysctl -n kern.hv_support` is 1 where the Mac can run VMs, as Docker's Mac docs long had it checked. `kern.hv_vmm_present` is 1 inside a VM.
  - One report on Apple's forums has `kern.hv_vmm_present` at 0 in a cloud Mac VM ([thread](https://developer.apple.com/forums/thread/738564)). So Lima failing to start is the last word, and the computer's section says why.
- **In each case, fxbot installs and runs.** Only the computer is left out, with why, and the rest of the app doesn't depend on it.

### Windows, through WSL 2

- **WSL 2 is Windows' own Linux VM,** on Hyper-V, with a real Linux kernel. So the Linux archive runs in it unchanged, where glibc is 2.36 or newer. Ubuntu 24.04, what `wsl --install` gives (*likely* a newer Ubuntu by then), has 2.39. The owner ran the container release on WSL 2.
- **libfx has no Windows build,** so a Windows-native fxbot isn't possible today anyway. Inside WSL 2, the Linux one runs.
- **Turning WSL on is the one admin step:** `wsl --install` in PowerShell as administrator, then a restart. Ubuntu asks for a username and password at its first start.
  - It needs Windows 10 2004 (build 19041) or newer, or Windows 11.
  - A Windows that's itself a VM needs nested virtualization for it.
- **systemd** is on in Ubuntu from `wsl --install` (*likely*: Ubuntu's WSL image turns it on in `/etc/wsl.conf`). Elsewhere, `[boot] systemd=true` in `/etc/wsl.conf`, then `wsl --shutdown`, turns it on. The service and the computer's setup both need it.
- **WSL stops a distro about 15 s after its last terminal closes,** even with systemd services running, and its VM later ([WSL discussion #9245](https://github.com/microsoft/WSL/discussions/9245)).
  - `.wslconfig`, in the Windows user's profile, turns both off: `instanceIdleTimeout=-1` under `[general]` (WSL 2.4.4 and newer) and `vmIdleTimeout=-1` under `[wsl2]` ([a guide to WSL's timeouts](https://github.com/greengorych/greengorych.io/blob/main/docs/posts/wsl-timeouts-whats-the-difference-and-how-to-use-them.md)).
  - They hold for every distro, not only fxbot's, and WSL reads them at its next start.
- **At Windows sign-in,** nothing starts WSL until something runs `wsl.exe`. A shortcut in the user's Startup folder that runs `wsl.exe -d <distro> --exec true` does, with no admin. With linger, systemd then starts fxbot's user service. Unchecked.
- **The browser:** Windows' `127.0.0.1:8787` reaches a listener on the distro's `127.0.0.1` through WSL's localhost forwarding, on by default, as the container release did when the owner checked it. Mirrored networking shares it outright. Edge and Chrome install the page as an app from there.
- **Windows from inside WSL:** interop runs `cmd.exe`, `powershell.exe`, and `explorer.exe` from WSL, and `wslpath` turns `%USERPROFILE%` into `/mnt/c/Users/<name>`. So `install.sh` does Windows' part itself, and there's no script for Windows.
- **The computer** takes the Linux way inside: `sudo` in Ubuntu is WSL's own root, not a Windows admin prompt.
  - Rootless podman runs on WSL 2 (*likely*). The firewall's nftables on WSL's kernel wasn't checked.
  - Under WSL's default NAT, Windows is the distro's gateway, a private address, which the firewall refuses. In mirrored mode, Windows' own `localhost` services are the distro's `127.0.0.1`, refused as loopback. Neither was checked.
- **Nothing here runs Windows,** so each of these is [the Windows handoff](#the-windows-handoff)'s to check.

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

- **Chrome and Edge** treat `localhost`, `*.localhost`, `127.0.0.0/8`, and `::1` as secure, so a page from `http://127.0.0.1:8787` installs as an app (Chromium's `InstallableEvaluator`). The manifest needs a name, 192 and 512 px icons, `start_url`, and `display`, which fxbot's page has since the [PWA phase](pwa.md).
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
   - **Lima stays the Mac's.** On Linux it would add root, KVM, and a second kernel for nothing, and the code that matters is shared already.
   - **On Windows, WSL 2 is the Linux.** The Linux archive and the Linux computer run inside it. The one line also does Windows' part through interop: it keeps WSL running, and starts it at sign-in. Lima's WSL driver is experimental, and would only wrap it.
   - **The install knows where it is.** A container on Linux or a Mac that can't run VMs can install fxbot and get an explanation about the computer. WSL 1 stops with the command to switch the distro to WSL 2.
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
8. **The browser is the app:** Chrome, Edge, and Safari install it from `127.0.0.1`, and phones pair. Windows' browsers reach it in WSL the same way.
   - **The site shows each OS:** a switch for a Mac, Linux, and Windows on the home page, and a how-to with a section for each.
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

`curl -fsSL https://fxbot.sh/install.sh | sh`, about 130 lines of POSIX sh, served by the site. It runs in macOS's own shell and Linux's `dash`. In order:
1. **As the owner.** As root, it stops: "Run it as yourself, without sudo."
2. **The machine:**
   - Darwin on arm64 or x86_64, macOS 15 or newer (`sw_vers -productVersion`)
   - or Linux on x86_64 or aarch64, glibc 2.36 or newer (`getconf GNU_LIBC_VERSION`)

   Anything else stops with what it found, and, on Linux, the container release's line: "This Linux has glibc 2.35, and the app needs 2.36 or newer: Debian 12, Ubuntu 24.04, Fedora 37, or newer. Host fxbot with containers instead: `curl -fsSL https://fxbot.sh/setup.sh | sudo bash`".

   **WSL,** from `uname -r`:
   - WSL 1 (`-Microsoft`) stops: "fxbot needs WSL 2. In PowerShell: `wsl --set-version <distro> 2`".
   - WSL 2 without systemd (no `/run/systemd/system`) stops with how to turn it on: `[boot] systemd=true` in `/etc/wsl.conf`, then `wsl --shutdown` in PowerShell, and the line again.
3. **The archive:**
   - the newest release, or `FXBOT_VERSION`, from `FXBOT_RELEASES_URL` for checks
   - checked against `SHA256SUMS` with `shasum -a 256` or `sha256sum`, before anything is unpacked
   - unpacked into `versions/<version>.partial`, then renamed
   - `current` written
4. **`fxbot` on `PATH`:**
   - a link in `~/.local/bin` when that's on `PATH`
   - otherwise one line in the shell's file, marked as fxbot's and written once: `~/.zshrc` for zsh, macOS's shell; `~/.bashrc`, or `~/.bash_profile` on a Mac; or fish's `conf.d`. That's as fx and Bun do.
5. **On Linux and WSL 2, the computer:**

   ```
   fxbot's computer, where bots run commands and a browser, needs root once: it installs podman,
   adds a user for the computers, and a firewall that keeps them off this machine and your network.
   Set it up now? It asks for your password. [Y/n]
   ```

   - The answer is read from `/dev/tty`, since the script comes in on standard input.
   - Yes runs `sudo bash ~/.fxbot/versions/<version>/computer/setup.sh --user $USER`.
   - No, or no terminal, as when an agent runs it, leaves it for `fxbot computer on`, and says so.
   - **In a container** (`systemd-detect-virt --container`, `/run/.containerenv`, or `/.dockerenv`, other than WSL), it doesn't ask. It says: "fxbot runs here, but its computer needs a machine or a VM of its own, not a container (lxc). `fxbot computer on` can try anyway."
   - A Mac asks nothing: its VM needs no password, and comes when **Essentials** adds the computer.
6. **On WSL 2, Windows' part,** through interop:

   ```
   Windows stops WSL soon after its last window closes, and fxbot with it.
   Keeping it running adds two settings to .wslconfig that apply to every WSL distro.
   Keep WSL running and start it when you sign in to Windows? [Y/n]
   ```

   - Yes adds `instanceIdleTimeout=-1` under `[general]` and `vmIdleTimeout=-1` under `[wsl2]` to `%USERPROFILE%\.wslconfig` and marks each with the distro and service that added it. Settings already in the file keep their values.
   - It adds `fxbot.lnk` to the Windows Startup folder, made with PowerShell, minimized, running `wsl.exe -d <this distro> --exec true`. The shortcut carries the same marker for uninstall.
   - It says that WSL reads the settings at its next start: after a restart, or `wsl --shutdown` in PowerShell.
   - No, or no terminal, leaves both, and says fxbot runs while a WSL window is open.
7. **`fxbot`,** which starts it and opens the browser.

**Run again,** it updates to the newest release, or repairs a broken one, and leaves `data/`, `db/`, and the key alone. The release's `setup.sh`, run on a Mac, says to use this line instead, in place of today's "fxbot runs on Linux".

### The `fxbot` command (`deploy/app/fxbot.ts`)

One TypeScript file, run by the archive's own Node.

| Command | What it does |
| --- | --- |
| `fxbot` | Starts fxbot in the background as a service of the owner's, if it isn't running. Waits for `/api/health`, then opens `http://127.0.0.1:8787` in the browser (`open`; `explorer.exe` under WSL; or `xdg-open` when there's a display), and prints the address. |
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
  - **Under WSL 2,** linger is how fxbot starts with the distro, since `wsl.exe` opens no login session. So when polkit refuses it, `fxbot` runs `sudo loginctl enable-linger $USER`, after saying why.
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

When the plugin asks the machine (`computer.json`), `fxbot run` first checks that the Mac can run the VM: `sysctl -n kern.hv_support` is 1, and an Intel Mac is on macOS 15.5 or newer. When it can't, `computer-status.json` says `failed`, with why: "This Mac can't run the computer's VM: it's a VM itself" when `kern.hv_vmm_present` is 1, or "virtualization isn't available on this Mac". The same holds when Lima fails to start the VM, with Lima's last line.

Otherwise it answers:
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
- **In a container,** `fxbot computer on` says what it found (`lxc`, `docker`, …) and why the computer may not work there, and asks `[y/N]` before it runs the setup.
- **Under WSL 2,** it's the same, with Ubuntu's `sudo`.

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
4. It removes `~/.fxbot` and its line in the shell's file. Under WSL 2, it also removes `fxbot.lnk` and fxbot's own lines in `.wslconfig`, and leaves the file's other lines.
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
- **Windows is the app in WSL 2** ([above](#windows-through-wsl-2)), and a Windows server hosts the container release in WSL 2, as now.

### The docs

- **The home page** (`src/home.tsx`) gets an install for each OS: a switch, **Mac**, **Linux**, and **Windows**, on the top's command and on the **Install it** step.
  - It's picked from the visitor's OS, where the browser tells it (`navigator.userAgentData.platform`, then the user agent), and is Mac otherwise, as the static page renders it.
  - Mac and Linux show the one line.
  - Windows shows two steps. First, when WSL is off: `wsl --install` in PowerShell as administrator, then a restart. Then the one line, in Ubuntu.
  - Under them: "On a server? Host it with containers", to the container release's how-to, beside "Or ask your AI agent".
  - The step's words, the computer's FAQ answer ("in a container on your machine"), and the facts name a Mac, Linux, and Windows, at the owner's word on 2026-12-01. [First impressions](first-impressions.md) held platform names back until native installs land, which is this phase.
  - `site.ts`'s `installCommand` becomes the app's line, and the container release's line becomes `hostCommand`.
- **New how-to:** **Install fxbot on your computer**, with a section for each OS:
  - **On a Mac:** what it needs (macOS 15, and 15.5 for the computer on Intel), the line, the computer's VM and its download, **Add to Dock** and Chrome's install, and what happens while the Mac sleeps.
  - **On Linux:** the glibc floor and the distros it names, the line and its question with the password, linger, and Chrome's or Edge's install.
  - **On Windows:** what it needs (Windows 10 2004 or 11), `wsl --install` and the restart, the line in Ubuntu with its two questions, the computer, and Edge's or Chrome's install.
  - Then, for all three: `fxbot` and its commands, updates, backup and restore, moving from the container release, and uninstall.
  - Each section links its stops to **Fix an install**.
- **Changed:**
  - **Your first fxbot:** its **You need**, and its install, from the app, with a step for each OS
  - **The README's** install and Status
  - **`agent-setup.txt`:** a Mac, Linux, and Windows, with the one line and its questions
  - **The computer's reference page:** the VM on a Mac
  - **Fix an install:** the floors' stops and what to do, linger, a container, WSL 1 and WSL without systemd, and a Mac that can't run the VM
  - **The commands reference:** the app's `fxbot`
  - **`CHANGELOG.md`**
- The container release's pages move under **Host it**, as Distribution planned.

### Not in this phase

- **A desktop app,** Electron or any other, and signing: dropped by the owner on 2026-11-30.
- **A Windows build of its own,** outside WSL: libfx has none, and WSL 2 is the Linux Windows brings. Distribution's Windows plan is replaced.
- **Lima on Linux or in WSL,** to keep one way everywhere ([above](#lima-on-linux-and-windows-too)).
- **A VM for the computer on Linux,** for a machine where root isn't wanted. It needs a network stack of fxbot's own and KVM, and the setup with root works everywhere.
- **A hosted computer** (Vercel Sandbox, Daytona, E2B), for a machine where the computer can't run. That's a plan of its own, [Hosted computer](../../phases/hosted-computer.md), planned on 2026-12-02.
- **libkrun on Apple silicon,** to give the VM's memory back. Later, once Lima's driver for it leaves experimental.
- **Postgres for macOS 13 and 14,** built by fxbot. The floor is macOS 15 unless the owner wants it lower ([question 4](#5-open-questions)).
- **Keeping the Mac awake.** While the Mac sleeps, so does fxbot: routines wait, and a phone can't reach it. The docs say so, and that a Mac that stays on, such as a Mac mini, keeps fxbot on time.

### Size

| Part | Lines |
| --- | --- |
| `install.sh`, with where it is and WSL's part | about 130 |
| `fxbot.ts`: the service, the parts, the control folder, updates with a way back, backup, restore, uninstall | about 370 |
| The Mac's VM, in `fxbot.ts` | about 70 |
| The computer plugin and its setup | about 20 |
| The server's and page's words | about 10 |
| The home page's switch | about 60 |
| The workflow | about 150 |
| Docs | about 320 |

## 4. Checklist

Each milestone ships on its own. Check on this machine where it can be, in throwaway containers and Lima VMs, and on a Mac from the handoff where it can't.

**The bound:**
- **Size:** as above, about 810 lines of code and workflow, and the docs.
- **Built and checked here:** M1 to M4. M5 and M6 are the handoffs, on the owner's Mac and Windows PC.
- **Out of scope:** what's under [Not in this phase](#not-in-this-phase).

**M0. The computer's setup, fixed** (a bug fix, which can ship first in a patch)
- [x] The firewall unit with `DefaultDependencies=no`, `After=local-fs.target`, and `Before=` and `Conflicts=shutdown.target`. In a Lima VM here, the computer set up, a second start is ready, with no "ordering cycle" in the journal and the table in place.
- [x] `catatonit` with podman, wherever it isn't already installed. On a fresh Debian 13 and Ubuntu 24.04, a computer starts.
- [x] `fec0::/10` refused: in the table, merged by nft with `fe80::/10` and `ff00::/8` into `fe80::` to the end. Computers have no IPv6 route under Lima, so it isn't reached from one.
- [x] `bash -n`, and the setup run twice on one machine changing nothing.
- [x] The computer plugin's version, 0.6.2, and `CHANGELOG.md`.

**M1. The archive runs** (Linux, here)
- [x] `deploy/app/fxbot.ts`: the first start, `fxbot run`, `stop`, `status`, and `logs`, from a `linux-x64` archive built by the workflow's steps, with `FXBOT_HOME` in a scratch folder and `FXBOT_PORT` off 8787:
  - the key, the password, and `db/` made
  - fxbot answers, and a bot replies with the mock model
  - a memory found by meaning once `llama-server` has its model
  - `fxbot stop` leaves no process behind
  - Passed on this machine, as a user that isn't root, with no systemd user manager (so fxbot ran detached): the key, the password, and `db/` made; a bot on the stub model replied; both memories got vectors from the embedder, under the container release's model name, and two queries that share no word with them each found the right one; after `fxbot stop`, no process of the install's was left.
- [x] A server killed starts again. Everything killed, and the next start gets past `postmaster.pid`.
  - Passed: the server killed with `-9` came back 2 seconds later; everything killed by its saved PID left `postmaster.pid`, and the next `fxbot` got past it.
- [x] The Linux `llama-server`, built in `debian:12`: `ldd` shows only glibc's libraries and the archive's own.
  - Passed after two fixes (below): `llama-server` and its CPU variants link only `libc` and `libm`, and the archive's own libraries, and need nothing newer than `GLIBC_2.36`. pgvector's `vector.so` needs `GLIBC_2.14`, and Postgres `GLIBC_2.34`.
- [x] The archive's size, recorded.
  - `linux-x64`: 109 MB compressed, 362 MB unpacked. A fresh database is 49 MB, and the embedder's model 296 MB on disk.
- [ ] The workflow builds the four archives, each started once on its runner, with `/api/health` and `create extension vector`.
  - Not run: the workflow runs only on GitHub, after a push. Once this workflow is on main, it can be started by hand (`workflow_dispatch`) on any branch, which builds the four archives as artifacts and publishes nothing. Here, `deploy/app/build.sh linux-x64`, the step each runner runs, built the archive the checks used; its start-once step skips root, since Postgres refuses it, and a runner isn't root.
- [x] Checks pass: `npm run typecheck`, `sh -n deploy/app/install.sh` under `dash`, and `git diff --check`, plus a look over the new files.
  - Passed: `npm run typecheck`, which now also checks `deploy/app` ("fxbot's plugins fit 0.14.0"); `sh -n` under `dash` and `shellcheck` on `install.sh`; `shellcheck` on `build.sh`; `git diff --check`.

**M2. One line, one command, updates** (Linux, here)
- [x] In fresh Lima VMs here, as a user who isn't root, with the archive from a local file server through `FXBOT_RELEASES_URL`, the one line works on:
  - Debian 12
  - Debian 13
  - Ubuntu 24.04
  - Fedora
  - Passed on Debian 12 (glibc 2.36), Debian 13 (2.41), Ubuntu 24.04 (2.39), and Fedora 43 (2.42): a changed byte stopped the line with nothing unpacked; the line took 8 to 15 s with no terminal; `fxbot` was on `PATH` in a new shell (through `~/.local/bin` on Fedora, and one line in `.bashrc` on the others), the user service active, and `/api/health` answering.

  Each shows the right archive, a changed byte refused before anything's unpacked, `fxbot` on `PATH`, the service running, and `/api/health`.
- [x] Linger turned on with no password, and fxbot running after the user logs out and after a reboot.
  - Passed: Lima's VMs turn linger on for their user at boot, so on Debian 13 it was turned off first; the line, over an SSH login, turned it on with no password. After a reboot, the service started before any login, and answered.
- [x] The stops:
  - root
  - Ubuntu 22.04 and Alma 9, for glibc
  - Alpine, for musl
  - a CPU it doesn't build for, from a `uname -m` stub
  - Passed, each in a throwaway container, with its words and nothing in the home folder after: root, Ubuntu 22.04 (glibc 2.35), Alma 9 (2.34), Alpine (musl), `riscv64` from a `uname -m` stub.

  Each stops with its words, and changes nothing.
- [x] Where it's installed:
  - In a podman container here, the one line installs and runs fxbot (detached, with no systemd user manager), asks no computer question, and says why. `fxbot computer on` there says what it found and asks first.
  - In the Lima VMs above, themselves VMs on a KVM VM, it asks the question as on any machine.
  - With a `uname -r` stub, WSL 1 stops with its words. WSL 2 with no `/run/systemd/system` stops with how to turn systemd on.
  - Passed: in a podman container, the line installed and ran fxbot detached, asked nothing about the computer, and said why; `fxbot computer on` named the container and asked first. In the Lima VMs, the question came as on any machine. WSL 1 and WSL 2 without systemd, from a `uname -r` stub, stopped with their words.
- [x] Run again changes nothing on a working install, and finishes a broken one.
  - Passed in each VM: the files' hashes and the service's process unchanged. With `bin/fxbot`, `current`, and part of the version's folder deleted, the line put them back.
- [x] Settings' **Update** to a newer test release. A test release that fails to start comes back, with its database restored when it migrated.
  - Passed in each VM, with check releases 0.90.1 to 0.90.3 (stable numbers, since Settings offers only stable releases): Settings offered 0.90.2, and **Update** ran it ("Getting", "Starting", "Running"). 0.90.3, which ran a migration and then exited, went back: the backup from before its migration restored, its table gone, the bot kept, and `back` with the release's last lines. Two bugs found on the way are fixed (below).
- [x] `fxbot backup`, and `restore` into a second install. A backup from the container release, made here, restores into the app.
  - Passed: a backup restored into a second install, on another port and service, with its bot and its key. A backup from a throwaway 0.13.0 container release, made as its `fxbot backup` makes one (`pg_dump -Fc` and a tarball of its data), restored into the app with `--key`, with its bot.
- [x] `fxbot uninstall`: **N** changes nothing. **y** keeps the backup and nothing else. `--purge` leaves nothing.
  - Passed: **N** left all 13 entries and the service; `--yes` kept `~/fxbot-backups/<date>-uninstall` and nothing else; `--purge` left no folder, unit, `PATH` line, or process. Fedora's cloud image has no `script`, so **N** ran on the other three.
- [x] Settings' and the page's words, read in the app.
  - Passed: in the app, **About** shows the version with no "setup.sh", and choosing **Local, on a GPU** on Linux shows the machine's answer under **Memory search**: "This install runs the embedder on the CPU."

**M3. The computer**
- [x] Linux, in the VMs above:
  - the one line's question, with `sudo` (and **n**, and no terminal)
  - the owner's own service reaching the socket with no new login
  - a bot's computer running a command and opening Chromium
  - `curl` from it to the host's address and to a LAN address refused
  - Passed on Debian 13: the line's question answered **y** set the computer up with `sudo`; **n** (Ubuntu 24.04) and no terminal (each VM) left it for `fxbot computer on`. The running service, whose process had only the login's old groups, reached the socket through the ACL. The computer's image built (1.18 GB). A bot's computer, from a stub model's `shell` call, ran a command as root and loaded `example.com` in Chromium; `curl` to the VM's fxbot through the gateway, the VM's own address, and two private addresses was refused, and the internet answered. Debian 12's podman, 4.3.1, is too old for the computer, as the setup says.
- [x] The Mac's VM file and its steps, run here with QEMU in place of `vz`:
  - no mounts
  - nothing forwarded but the socket: no "Forwarding" in Lima's log
  - the setup through `limactl shell`, not `provision:`
  - the plugin's calls through `FXBOT_COMPUTER_SOCKET`
  - the VM stopped after an idle time set short, and started again by the plugin's next call
  - Passed, with fxbot from the archive in a container standing in for the Mac (no systemd there, so it ran detached), `FXBOT_COMPUTER_VM=lima`, and the branch's plugin. The plugin's first look asked the machine, and fxbot made the VM: Debian 13's image, the start, and the setup through `limactl shell`, in 188 s. The VM's file has no mounts, no provision scripts, and only the socket forwarded: Lima's log has no TCP forward. The plugin reached the engine at `FXBOT_COMPUTER_SOCKET`. The image built, and a bot's computer ran a command as root and loaded `example.com` in Chromium; the Mac's loopback through `host.lima.internal` (fxbot's port and another), the VM's own address, and two private addresses were refused, and the internet answered. With the idle time at 2 minutes, the VM stopped once its computer did; Settings' look woke it, ready in 12 s, and the computer's start woke it, running in 18 s. QEMU held 1,191 MiB with a computer running. During a build, podman's API listed one more container with `external=true` than without, which is what keeps the VM up while the image builds. Three bugs found on the way are fixed (below).
- [x] `FXBOT_COMPUTER_SOCKET` read by the plugin, and an older fxbot still finding its socket.
  - Passed: the plugin used the Mac VM's socket from it (above); with no `FXBOT_COMPUTER_SOCKET`, as an older fxbot and the app on Linux run it, it found `/var/lib/fxbot-computer/run/engine.sock` on Debian 13, and dev's checkout found its own.
- [x] WSL's part, here, with stubs of `uname -r`, `systemd-detect-virt`, `cmd.exe`, `powershell.exe`, and `wslpath` on `PATH`, and a scratch folder as the Windows profile:
  - `.wslconfig`'s two keys written once, marked as fxbot's. An existing file keeps its own lines, and a key it already sets is left and named.
  - The shortcut's PowerShell command as planned.
  - The line run again changes nothing.
  - `fxbot uninstall` takes out only fxbot's lines and the shortcut.
  - Passed in Debian 12 as WSL 2, from those stubs, with no `/mnt/c`: `.wslconfig` kept its own `[wsl2]` and Windows line endings, and gained `vmIdleTimeout=-1` there and a `[general]` with `instanceIdleTimeout=-1`, each after fxbot's line; the shortcut's PowerShell command named the Startup folder, `wsl.exe`, and `-d Ubuntu --exec true`; the page opened through `explorer.exe`. Run again, nothing changed. A `.wslconfig` with `vmIdleTimeout=60000` kept it and said so. Uninstall took out only fxbot's lines and the shortcut, and left an empty `[general]`. The check found a bug, fixed (below).

**M4. Docs and the home page**
- [x] The how-to, with its three sections, and the changes above. `npm run build-site` checks their links.
  - Passed: **Install fxbot on your computer** and **Host it on a server** are new; the tutorial, **Fix an install**, the commands and computer references, `agent-setup.txt`, the README, and the container release's update, backup, uninstall, and go-back pages say which install each is. `npm run build-site`: all 16,425 links and assets in 132 pages resolve.
- [x] The home page's switch, in a browser here: each OS picked by a user agent of its own, Mac when there's none, and the right command for each. Light and dark, on a phone's width and a desktop's.
  - Passed: Windows, Linux, and a Mac's user agents each picked their own, and none, or Android's, picked Mac, at a desktop's and a phone's width, light and dark; with no script, Mac shows and the others switch. Windows shows `wsl --install` in PowerShell, then the line in Ubuntu.
- [x] `npm run typecheck` and `git diff --check` pass, plus a look over the new files.

**M5. On a Mac**
- [x] [The Mac handoff](#the-mac-handoff)'s checks, run by Claude Code on the owner's Mac, with what it found and fixed committed on the release branch.
  - Run on 2026-12-01 on an Apple silicon Mac (M4 Pro, 24 GB) with macOS 26.5.2, from the branch's archive built there as check releases 0.90.x, served from a local folder, with the mock model. The check's own `FXBOT_HOME` under `$TMPDIR`, port 8791, `FXBOT_SERVICE`, its own `ZDOTDIR`, and `PATH` without `~/.local/bin`, as on a new Mac. Essentials adds plugins at `main`'s HEAD, whose computer is 0.6.1, so the branch's computer came from `FXBOT_PLUGIN_DIRS`. The Chrome extension wasn't connected, so the page ran in the Mac's Chrome, headless, on a throwaway profile, through Playwright.
  1. **Lima's own build:** `limactl version 2.3.0` on macOS 26.5.2, `minos 26.0`. This Mac can't say whether it runs on macOS 15. macOS doesn't refuse a program or a library for its `minos` alone: `psql` and `limactl` stamped for 27.0 ran on 26.5, and so did libfx's addon. So it turns on whether Lima calls anything newer than 15, which wasn't checked. fxbot keeps building its own.
  2. **The one line, fresh:** passed. No question; one changed byte stopped it with nothing unpacked; 12 s; `fxbot` in a new zsh through the line in `.zshrc`; the LaunchAgent running; `/api/health`; `open` on the address.
  3. **Running:** passed. The first run, in the page: **Essentials**, the mock as a **Custom** provider, and a bot, which answered. Two memories got 768-number vectors under the container release's model name, and two queries that share no word with them each found the right one first. `llama-server` puts all 25 of 25 layers on `MTL0 (Apple M4 Pro)`, but its log, at the default verbosity, names no device: that came from the same program and flags run with `-lv 4`, and `--list-devices`. At idle: `fxbot run` 60 MB, the server 114 MB, `llama-server` 355 MB, `limactl` 40 MB, and Postgres 195 MB summed over its processes, which counts shared memory more than once.
  4. **The page as an app:** in Chrome, no installability errors, the manifest read, a secure context, and the service worker active and controlling the page (`navigator.serviceWorker.controller`); Settings offered **Install**. A window of its own from Chrome, and Safari's **Add to Dock**, are the owner's.
  5. **The computer:** passed.
     - **The VM:** `vz`, 4 CPUs, 4 GiB, `mounts: []`, `hostLoopback: false`. Lima's log has "Not forwarding" for each of the VM's 28 listeners, and only the engine's socket comes across. Lima's host agent listens on loopback for itself: SSH to the VM over vsock.
     - **A bot's computer** ran a command as root on Debian 13 (Linux 6.12, aarch64), loaded `example.com` in Chromium, and reached the internet.
     - **Refused, at once, from the computer:** 192.168.5.2 on fxbot's port and on 22; the Mac's LAN address on a port `nc` listened on for all addresses; the router; another private address; the VM's own address; Lima's DNS host, 192.168.5.3. `example.com:443` connected over the same test. From the VM's own user, the LAN address and the router connected and 192.168.5.2 didn't, so the firewall is what keeps computers off the LAN, and `hostLoopback` keeps the VM off the Mac's loopback.
     - **IPv6:** the VM has only `fe80::/64`, and a computer only link-local and multicast, so no IPv6 address is reached.
     - **Timings:** the first start 126 s: 29 s for `limactl create` with Debian's image, 52 s to ready, and 45 s for the setup inside. The computer's image, 1.2 GB, in about 95 s on a bot's first call. A second start 10 s, from Settings' look; a bot's command on a stopped VM answered in 12 s.
     - **The Mac:** `kern.hv_support: 1`, `kern.hv_vmm_present: 0`.
     - **Memory:** `phys_footprint`, what Activity Monitor shows, is 674 MB right after a boot, and 4,109 MB, all of the VM's 4 GiB, after the image's build with a computer running (`ps -o rss` says 746 MiB). The build's page cache touches it all, and Apple's framework keeps it until the VM stops.
     - **Idle:** with `FXBOT_COMPUTER_IDLE=2`, the VM stopped 2 minutes after its last use, and a bot's next command started it again.
  6. **At login:** passed. The plist bootstrapped as a login does, and fxbot answered 2 s later. macOS lists the item as **fxbot**, a legacy agent with no developer, `enabled, allowed, notified`. How the notice looked on screen is the owner's to see.
  7. **Sleep:** the owner's. Right after a boot, the VM's clock was 15 ms behind the Mac's. Debian's `systemd-timesyncd` synced with Debian's NTP pool about a minute after boot, and Lima's guest agent can set the time from the Mac's.
  8. **Updates:** passed after a fix. Settings' **Update** from 0.90.1 to 0.90.2 updated the machine in 6 s, but the page stayed on "Cannot reach the server." (below). `fxbot update` to 0.90.4 took 6 s. With the fix, Settings' **Update** to 0.90.5 reloaded the page once, 15 s after the click. 0.90.6, which migrated and exited, went back in 14 s: its table gone, the migrations back at 22, the bot and memories kept, and the reason shown.
  9. **Backup and restore:** passed. `fxbot backup` in 0.6 s, restored into a second install on another port and service: the bot, the provider, and the backup's key, with memories found by meaning once its embedder's model was there. A backup from the container release wasn't restored here: that needs a container release on the owner's podman VM, which the handoff leaves alone. The Linux check did it.
  10. **Run again:** passed. The program, the versions, the settings, the key, the plist, and `.zshrc` hashed the same, and the service kept its process.
  11. **Uninstall:** passed after a fix. With no terminal and no `--yes`, it stopped and changed nothing. `--yes` kept the backup in `~/fxbot-backups`. `--purge`, in 4.8 s, left no VM (`limactl list` under the check's `LIMA_HOME`: no instance), no service (`launchctl print`: could not find it), no folder, and no line in `.zshrc`. It named Lima's cache as 330 MB, which held 1.5 GB (fixed, below). One entry for the removed plist stays in macOS's background items (`sfltool dumpbtm`).
  12. **Web pairing:** **Reachability** said "Reachable from many networks, but not from phones on some carriers": UDP gets out and Cloudflare's STUN answered; one STUN answer, so it can't tell how the NAT maps ports; no global IPv6 address. A phone is the owner's.
  13. **An agent:** passed. A fresh session, given `agent-setup.txt` and the check's folders, installed it and checked it: `{"ok":true,"version":"0.90.5"}` and `running`. It found two lines to fix (below).
  14. **The floors:** passed. A `sw_vers` stub for 14.6 stopped the line with its words, and made nothing. An Intel stub on 15.4 passed the line's floor and went on to the `darwin-x64` archive. Node's x64 build under Rosetta, with that `sw_vers`, ran fxbot, and the computer's section said "On an Intel Mac, the computer's VM needs macOS 15.5 or newer, for Debian 13's kernel." A `sysctl` stub with `kern.hv_support: 0` and `kern.hv_vmm_present: 1` said "This Mac can't run the computer's VM: it's a VM itself."
  15. **Intel:** the owner has no Intel Mac here, so it stays a human check.

**M6. On Windows**
- [x] Built and installed the Linux archive on Windows with WSL 2. Checked the browser, the computer, update, backup, restore, and a redirected install. See [What Windows taught](#what-windows-taught).
- [x] Started the stopped distro from a workspace shortcut and verified scoped uninstall and cleanup.
- [ ] Run the idle test with the Windows account's `.wslconfig` and the shortcut in its Startup folder.
- [ ] Run the instructions in a fresh Claude Code session.

**The human runs these:**
- The first minute as a newcomer sees it, on a Mac and on Windows: the line (and `wsl --install` on Windows), the waits, and the app in the browser.
- A real logout and login, and the Mac asleep for 10 minutes or more. On Windows, a real sign-out and sign-in.
- An Intel Mac, if the owner has one.
- Installing the page as an app from Safari and Chrome on a Mac, and from Edge on Windows, and using it for a day.

### The Mac handoff

For a Claude Code session on the owner's Mac, once M0 to M4 pass here and the owner has pushed the branch. The owner clones the repository on the Mac, opens Claude Code in it, and says: "Pick up the Mac handoff in docs/phases/mac-support.md."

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
   - **The Mac:** `sysctl kern.hv_support kern.hv_vmm_present`, recorded.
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
14. **The floors:** a `sw_vers` stub for macOS 14.6 stops the one line with its words. On an Intel answer from a `uname -m` stub, a stub for 15.4 lets fxbot run, and the computer's section says why it can't. So does a `sysctl` stub answering `kern.hv_support: 0`, with `kern.hv_vmm_present: 1`.
15. **Intel:** if the owner has an Intel Mac, checks 2, 5, and 11 there. If not, it stays a human check.

**Report back** in the session, and in this checklist: each check passed, failed (with its output), or not run (with why). Fixes are committed on the release branch, code apart from docs, and this plan gains **What the build changed**, with what the Mac taught. The owner pushes.

### The Windows handoff

For a Claude Code session on the owner's Windows PC, once M0 to M4 pass here and the owner has pushed the branch. Claude Code runs on Windows itself, not inside WSL, since some checks restart WSL. The owner clones the repository, opens Claude Code in it, and says: "Pick up the Windows handoff in docs/phases/mac-support.md."

**Read first,** and **the repository's rules:** as the Mac handoff's, with `install.sh`'s WSL part added to the code.

**Keep the owner's Windows as it was:**
- **A distro of the check's own:** `fxbot-check`, made with `wsl --import` from Ubuntu 24.04's WSL image, with a user who isn't root. It's removed with `wsl --unregister` at the end. The owner's own distros aren't touched.
- **`.wslconfig`:** record whether it exists before the check. Put an existing file back byte for byte. If there was no file, verify that the check leaves none.
- **`wsl --shutdown` stops every distro,** the owner's too, so the session asks the owner before each one.
- **The check's own everything** inside the distro, as on the Mac: a port off 8787 and `FXBOT_SERVICE` set. The Startup shortcut gets the check's own name.

**Before it's released:** the `linux-x64` archive is built inside `fxbot-check` by the workflow's steps (`deploy/app/build.sh`), or, once the workflow with its hand-started run is on main, comes from a run on the branch. It's served from a folder with its `SHA256SUMS`, through `FXBOT_RELEASES_URL`, with the mock model, as on the Mac.

**The checks,** each with its setup printed and exact fields matched:
1. **Windows and WSL:** Windows' version and `wsl --version`, recorded.
2. **The line,** in `fxbot-check` (`wsl -d fxbot-check -- sh -c "…"`):
   - the Linux archive, checked
   - systemd found, and with it off in `/etc/wsl.conf`, a stop with its words
   - `fxbot` on `PATH`, the service running, and linger on
   - `/api/health` from Windows (`Invoke-WebRequest http://127.0.0.1:<port>/api/health`)
   - Windows' browser opened on the app's first run
3. **Kept running:**
   - the question
   - `.wslconfig` with its two lines, and its own kept
   - after a `wsl --shutdown` and one start of the distro, with every WSL window closed for 2 minutes, fxbot still answers from Windows
4. **At sign-in:** the shortcut in the Startup folder. After a `wsl --shutdown`, the shortcut run as Windows runs it, and fxbot answering with nothing else done.
5. **The computer,** with the line's `sudo`:
   - **A bot's computer** runs a command, opens Chromium, and reaches the internet.
   - **Refused from the computer:**
     - Windows at the distro's gateway
     - the PC's LAN address, on a port Windows listens on for all addresses (a PowerShell `TcpListener` for the check)
     - another LAN address
     - in mirrored mode, if the owner uses it, a service on Windows' own `127.0.0.1`
   - `uname -r`, WSL's networking mode, and podman's version, recorded.
6. **Updates, backup, and run again:** once each, as on Linux.
7. **Uninstall:** `fxbot uninstall --purge` removes the shortcut and fxbot's lines in `.wslconfig`, and leaves the rest. Then `wsl --unregister fxbot-check`, and the owner's `.wslconfig` compared with its copy.
8. **An agent:** a fresh Claude Code session, given only `agent-setup.txt` (the branch's copy) and "set up fxbot on this Windows PC, in the WSL distro fxbot-check", installs it.

**Report back** as the Mac handoff does, with what Windows taught in **What the build changed**.

## 5. Open questions

Each has a default the build follows unless the owner changes it.

1. **Where it lives.** *Default:* `~/.fxbot` on every OS: one path in the docs and the code, and short, as Lima's sockets need. *The other way:* each OS's own folders, as Distribution had them: `~/Library/Application Support/fxbot` and `~/.local/share/fxbot`, with the program apart.
2. **Start at login.** *Default:* yes. `fxbot` turns it on, and `fxbot stop` turns it off until the next `fxbot`. On Linux, with linger, it starts at boot too. *The other way:* only `fxbot autostart on`.
3. **The computer's question on Linux.** *Default:* the one line asks, `[Y/n]`, with the password, so **Essentials**' computer is ready on the first run. *The other way:* no question, and Settings shows `fxbot computer on` when the computer is added.
4. **The Mac's floor.** *Default:* macOS 15, from theseus-rs's Postgres. *The other way:* fxbot builds Postgres itself on the Mac runners for macOS 13.5, Node's floor: one more build step, about 10 minutes a release.
5. **Node 24 or 26.** *Default:* 24.22, LTS until April 2028, with M1's checks on it. The container image, on Node 22 until April 2027, moves to 24 in its own change. *The other way:* 26, the active LTS, until April 2029.
6. **`limactl`: built, or Lima's own.** *Default:* built from Lima's tag by fxbot's workflow, for macOS 15, since Lima's own says 26. If the handoff's first check shows Lima's own build runs on macOS 15, the workflow can take Lima's archive instead. *The handoff:* the owner's Mac runs macOS 26, so it couldn't say; fxbot keeps building its own.
7. **The VM's size.** *Default:* Lima's defaults (up to 4 CPUs and 4 GiB), stopped after 30 idle minutes. *The other way:* a setting for memory, for Macs with 8 GB.
8. **Which release.** *Default:* M0 on the open branch now, and in a patch if the owner wants it sooner. The rest is the next minor's headline once M5 and M6 pass.
9. **Windows' first step.** *Default:* the home page shows two steps on Windows: `wsl --install` in PowerShell as administrator, when WSL is off, then the line in Ubuntu. *The other way:* one PowerShell line, `irm https://fxbot.sh/install.ps1 | iex`, that turns WSL on when it's off and runs the line inside. It's one more script, checked only on Windows, and a restart and Ubuntu's first start still come between.
10. **Keeping WSL running.** *Default:* the line asks, then sets `.wslconfig`'s two idle timeouts, which hold for every distro, as Microsoft documents them. *The other way:* leave `.wslconfig` alone, and have the Startup shortcut keep a hidden `wsl.exe` running in fxbot's distro, which holds only that one.
11. **The computer in a container.** *Default:* the line doesn't ask there, and `fxbot computer on` tries after a warning, since an LXC container with nesting on might run it. *The other way:* `fxbot computer on` refuses in a container.

## What the build changed

M1 to M4 were built and checked on 2026-12-01. M5 ran on the owner's Mac and M6 ran on Windows the same day.

**What's there:**
- `deploy/app/install.sh`, the one line (205 lines), served at fxbot.sh/install.sh beside `setup.sh`.
- `deploy/app/fxbot.ts`, the command (about 1,000 lines, against the plan's 440): the service, the parts, the control folder, updates with a way back, backup and restore, the Mac's VM, and uninstall. Most of the difference is the cases below, each found by a check. `npm run typecheck` checks it now, through `deploy/app/tsconfig.json`.
- `deploy/app/build.sh`, an archive for one target, which the release workflow's new `archives` job runs on each OS's runner. Once it's on main, run by hand on a branch (`workflow_dispatch`), the workflow builds only the archives, as artifacts. `publish` attaches the four and `SHA256SUMS` to the release.
- The computer plugin (0.6.2, unreleased): `FXBOT_COMPUTER_SOCKET` first, and a stopped VM woken when a computer starts or Settings shows the computer, not when fxbot starts, so the Mac's VM doesn't boot at every login. Its setup's `--user` adds the ACL, and the `acl` package when `setfacl` is missing.
- The server's and page's words, the site, and the docs, as planned. The site's container line moved to **Host it on a server**.

**Decided while building:**
- **`FXBOT_DOWNLOADS_URL`,** beside `FXBOT_RELEASES_URL`, says where the archives are, for checks.
- **llama.cpp b12032.** b12033, the container release's, has no release with builds any more. On Linux, its web UI isn't built (fxbot runs it with `--no-webui`), so the build downloads nothing, and the CPU variants, which are modules, link `libstdc++` statically too: without that they needed the system's.
- **The embedder names its model as the container release's does** (`--alias`), so a backup moved across keeps its vectors.
- **Downloads use `curl`.** Node's `fetch` failed an assertion inside its HTTP client while writing a 110 MB archive to disk, and took the whole process down mid-update.
- **The way back** restores the first backup taken after the update began. And each start of a part is a part of its own: before that, a failed release's planned restart ran again beside the old one, migrated again, and the old one never came back.
- **A start after a stop in the middle** marks what was running for the app failed, so Settings never waits on it: an update, the embedder's switch, or the computer's setup. A Mac's VM that was set up is `done`, and wakes when it's needed.
- **The Mac's VM counts every running container,** the image's build ones included (podman's own API lists them with `external=true`). Counting only computers, a short idle time stopped the VM in the middle of the computer's image.
- **`fxbot` stops at once when its port is taken,** and says how to pick another. Lima's own VMs forward every port they listen on to the host's loopback, which is how the check found it, and why the Mac's VM file ignores them all.
- **A zombie is a stopped process.** In a container whose first process doesn't reap, such as `sleep` or `bash`, `fxbot stop` otherwise waited its full 160 seconds.
- **`install.sh` asks Windows for its folders from `C:` when it's there, and goes on when it isn't.** A missing `/mnt/c`, under `set -e`, ended the line silently before Windows' part.
- **WSL is the kernel's name, or `WSL_DISTRO_NAME`,** which WSL gives every process it starts.
- **On Alpine,** the line no longer points at `setup.sh`, which doesn't install there either.
- **Uninstall on Linux,** when it leaves the computer's setup, prints the line that takes it away, from the release's own script.

**What the checks taught:**
- Lima turns linger on for its user at every boot, so a check of fxbot's own `loginctl enable-linger` turns it off first. Over SSH on Debian 13, polkit allowed it with no password.
- Debian 12 runs the app, but its podman, 4.3.1, is too old for the computer, as the setup says.
- Settings offers only stable releases, so check releases have stable numbers (0.90.x).
- Not run here: the workflow on GitHub's runners (it needs a push), and anything on a Mac or on Windows, which the handoffs check.

**What the Mac taught** (M5, 2026-12-01):
- **`build.sh` on a Mac, three fixes:**
  - llama.cpp b12032's Mac archive has `llama-server` at the top of its folder, not in a `bin/`, so the copy found nothing. It's found by name now, with its `LICENSE`.
  - A Mac's `/bin/bash`, 3.2, takes an empty array for an unset one under `set -u`.
  - pgvector came out with `minos 26.0`, the macOS that built it. `MACOSX_DEPLOYMENT_TARGET=15.0` is set once for every Mac step. Built on the owner's Mac, the archive is 128 MB compressed and 379 MB unpacked.
- **The update's page:** Settings' **Update** reloads the page as soon as fxbot's port names the new version. The new release's server answered there, then the service restarted on it, so the reloaded page asked during that restart and stayed on "Cannot reach the server." The new server now proves itself on a free loopback port, and the page waits for the one restart. The running release carries out an update, so this holds from the release that has it.
- **The computer's section on a Mac** (Computer 0.6.2): while fxbot made or started the VM, it said Linux's words, a user of its own and fxbot starting again, and a failure showed Linux's `sudo` command. The status says `vm` now, and the section says what the VM downloads and how long it takes, why it didn't start, or that it stops while no computer runs.
- **Lima's cache holds about 1.5 GB,** not 330 MB: Lima 2.3.0 keeps Debian's image (322 MB) and the raw copy it converts for the VM (1.2 GB on disk). Uninstall says so, and only when the install made a VM.
- **`agent-setup.txt`:** an agent's own shell never has the line's `PATH`, so step 4 gives `~/.fxbot/bin/fxbot` first. Run again, the line updates a working install to the newest release; it said "changes nothing".
- **libfx's Mac addons** (`@libfx/libfx-darwin-arm64` and `-x64` 0.0.16) carry `minos 15.7.9`. macOS doesn't refuse a library for that alone, as the stamped copies showed, so they *likely* load on any macOS 15. Nothing ran on a Mac older than 26.5.
- **Essentials adds plugins at `main`'s HEAD,** so until this release is on `main`, a Mac gets Computer 0.6.1, which can't find the VM's socket. That ends with the release. Essentials' note for the computer, "then restarts fxbot", holds for the container release, not the app.
- **Memory search with no embedder yet,** as on a fresh install while its model downloads, answers without meaning, and nothing says so.
- **`launchctl bootout` returns before the service has stopped,** and a `bootstrap` then fails with error 5. `fxbot stop` waits for it, so only a hand-run sequence meets it.
- **Left to the owner:** the notice's look at install, a window of its own from Chrome and Safari's **Add to Dock**, the Mac asleep for 10 minutes, a phone paired, and an Intel Mac. After an uninstall, the background item's entry in **Login Items**, which `sfltool dumpbtm` still listed.

### What Windows taught

The handoff ran on Windows 11 build 26200.9974 with WSL 2.7.10.0. The disposable distro used Ubuntu 24.04.3, kernel `6.18.33.2-microsoft-standard-WSL2`, NAT networking, and Podman 4.9.3.

- **Windows checkouts need LF for the Linux scripts.** A Git archive made with `core.autocrlf=true` put CRLF into `install.sh` and the computer's entrypoints. The installer stopped at `set -eu`, and Podman started a computer whose desktop process exited immediately. Git now keeps LF in the shell scripts and the computer's extensionless entrypoints.
- **A redirected WSL command can still have `/dev/tty`.** A rerun through PowerShell hung at the keep-running question even with stdout and stderr redirected. The installer checks that stdout is a terminal before asking. An interactive run still asks both questions.
- **Uninstall needs to know which install opted in.** Previously, uninstall could remove another install's marked `.wslconfig` entries, even after the current install declined. The installer records its own opt-in, marks the settings and shortcut with its distro and service, and uses the Windows Startup known folder. Uninstall removes that install's entries and preserves values the owner has edited.
- **Uninstall restores a profile that started without `.wslconfig`.** It removes a file created by fxbot if it still contains only what the installer wrote. A simulated Windows profile confirmed cleanup after a first install, a rerun, and a partial write. The same checks preserved an existing file and edits to the file fxbot created.
- **WSL's distro argument in a shortcut needs no quotes.** The first trial shortcut used a quoted name and failed with `WSL_E_DISTRO_NOT_FOUND`. The same launcher succeeded with the unquoted name. [Microsoft WSL issue #9792](https://github.com/microsoft/WSL/issues/9792)

**Checks on Windows**

1. **Archive and systemd.** The release build produced a 119 MiB Linux x64 archive. Its health check and pgvector 0.8.7 passed. A mismatched SHA-256 stopped before unpacking. Ubuntu booted with systemd by default, and the installer printed its recovery steps with systemd off.
2. **The install.** The disposable user found `fxbot` on PATH in a new shell. The user service was active and enabled with `Linger=yes`. Windows got HTTP 200 from `/api/health`, Edge opened to **Essentials**, and a chat got a reply from the loopback mock provider.
3. **Keep running.** Declining worked on the real install. Accepting in an isolated profile added both settings in their sections and preserved CRLF and pre-existing settings, including another install's marker. A rerun kept the file byte for byte. The two-minute check with Windows reading the settings from the real profile is pending approval to change the shared configuration and restart WSL.
4. **At sign-in.** Windows read the trial shortcut's absolute `wsl.exe` target, named distro, and minimized window style. Running that shortcut from the workspace started the stopped distro, and fxbot answered Windows with no other launcher. The actual Startup folder check is pending.
5. **The computer.** The installer's sudo path set up rootless Podman and the firewall. The bot's computer ran a shell command, opened Example Domain in Chromium, and reached it over HTTPS. TCP connections to Windows through the WSL gateway, the PC's LAN address, and the LAN gateway were refused. An Ubuntu process outside the computer reached both Windows addresses through the same Windows listener. The host used NAT, so the mirrored-only check did not apply.
6. **Update and backup.** The Settings API updated 0.90.1 to 0.90.2 and retained the mock bot. A redirected installer rerun kept the service's PID and the bot. A backup and restore recovered the disposable bot after it was removed.
7. **Uninstall.** Two isolated profile cases confirmed that uninstall removed its own shortcut and settings, returned the simulated `.wslconfig` to its starting bytes, and preserved entries another install owned. Both disposable fxbot installs were purged and the distro was unregistered. The Windows account still had no `.wslconfig` or test shortcut in its Startup folder.
8. **Agent install.** The branch's `agent-setup.txt` install and health-check commands worked with redirected streams as a fresh Ubuntu user without sudo access. The test used the local release mirror and its own port. A separate Claude Code run is pending because the CLI was unavailable.

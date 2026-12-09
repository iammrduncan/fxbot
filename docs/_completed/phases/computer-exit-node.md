# Computer exit node: the computers' traffic out through WireGuard, Mullvad, or Tailscale, from a network of their own

The owner sets, on the machine, where the bots' computers reach the internet from: through a WireGuard tunnel to a VM of their own or to Mullvad, through a Tailscale exit node, or straight out from a network of their own. The machine holds it, outside the computers, so nothing a bot does inside its computer turns it off. When the way out goes down, the computers reach nothing, and their traffic never falls back to the machine's own connection.

- **Plugin:** the computer plugin's host setup script, and each install's `fxbot computer exit` command, which runs it as `on` and `off` do.
- **A network of their own:** with an exit set, the computers' engine runs in a Linux network namespace (a separate network stack, with its own interfaces, routes, and firewall). Its only way out is the exit.
- **WireGuard first:** the owner's own VM (a $5 DigitalOcean droplet, set up by a script that comes with the plugin), Mullvad, or any WireGuard VPN, from a WireGuard file.
- **Tailscale:** an exit node on the owner's tailnet, or a Mullvad exit node through Tailscale's add-on.

Status: planned on 2026-12-08 at the owner's word, with the open questions decided by default, **built on 2026-12-08**, then the questions answered by the owner the same day (below), which moved DNS to Cloudflare and added setting the exit from **Settings** › **Computer**, on `release/0.15.0` ([What the build changed](#what-the-build-changed)). Read against:
- **fxbot:** release/0.15.0 at `80c4e7c`: the computer plugin (`plugins/computer`, 0.6.3), its `host/setup.sh`, and the two `fxbot` commands (`deploy/fxbot`, `deploy/app/fxbot.ts`).
- **The references:** eve, fx, fx0, durable-harness, agent-browser, agent-desktop, OpenBot, OpenDuet, openmuse, OpenDots, OpenMausBot, Pi, openclaw, Hermes Agent, herdr, herdr-app, herdr-core, hex, and Grok Bot's pages, as cloned for earlier phases.
- **Prototypes, 2026-12-08:** a stand-in machine (Debian 13 under systemd, in a privileged container, with the computer's real setup) and a stand-in exit VM beside it.

## What the owner asked

On 2026-12-08: "lets go ahead and add exit node capability for computer. phase `computer-exit-node` which allows adding VPN/wireguard/tailscale tunnel to exit node but its done outside the container vs in the container so that the agent can't turn it off (like firewall etc). While we are at it we could probably do virtual network for it to go out of as well, completely isolating it. the exit node I want to do is wireguard to external VM. I have a $5 a month digital ocean I can use as exit node and wireguard to it. we should also support mullvad vpn"

## 0. Core or plugin

**Plugin: the computer's own.** The core never touches a computer. The computers' network already belongs to the computer plugin: its `host/setup.sh` makes their user and the firewall that keeps them to the internet. The exit changes that same user's systemd and firewall, so it goes in that script, as a mode beside `--remove`. A plugin of its own would have to know the computer's user, its systemd, and its firewall.

- **What changes:** the script, a second script for the owner's exit VM, the two `fxbot` commands (`computer exit`, beside `on` and `off`), the plugin's server code and page for **Settings** › **Computer**, and docs.
- **A core seam, for Settings:** the plugin API's `fx.machine`, the machine's `fxbot` command, has one job, `computer`. Setting the exit from the page needs a second, `computer-exit`, which the server writes as a request and the machine's command carries out as root, as it does `computer`. That's the smallest hook: no new route in the core, and no new way to reach root.
- **What doesn't:** the core's own pages, and every other plugin.

The exit is set on the machine, as root, out of the computers' reach: no bot and none of its tools can change it. The owner sets it with the command, or from **Settings** › **Computer**, which asks the machine.

## 1. Research

### fxbot today

- **Each computer** is a container that rootless podman runs, or rootless Docker, for the user `fxbot-computer`. The bot is root inside it, in a user namespace, with no hold on the machine's routes or firewall.
- **Its network** is pasta (podman 5) or slirp4netns. These programs run as `fxbot-computer` on the machine and make the computer's connections there, as their own. The script's nftables table matches that user (`meta skuid`): DNS to the machine's resolvers is let through, and so is the internet, but not the machine, its LAN, or its tailnet.
- **fxbot reaches a computer only through the engine's socket.** It uses it to exec commands, and to hijack an exec for the screen's VNC (through `socat` to a socket in the computer) and for the terminal. No port is published (`server.ts:1037-1119`), so the engine can move to another network namespace and the screen and terminal still work.
- **On a Mac,** the computers run in a Lima VM, Debian 13, which the same script sets up, piped in through `limactl shell`. In a release install, `deploy/fxbot` downloads the version's script. The app runs the copy it bundles (`computer/setup.sh`).

### The references

Each one's network egress (its traffic out), with evidence, gathered by a subagent from the clones and their docs:
- **Fixed policies:** eve's sandboxes are allow-all or deny-all, or rules on Vercel Sandbox (`sandbox-network-policy.ts`). fx's isolated runner is deny-all with an allow list (`isolated.zig:50-101`). durable-harness adds a proxy that injects secrets the VM never sees.
- **Proxies:**
  - agent-browser takes a `--proxy` and an allow list of domains, and says it "is not an operating-system firewall".
  - OpenBot runs a filtering proxy in each computer, chained to an upstream proxy the operator sets per bot, such as a residential one. It admits that a raw socket gets around it.
  - openmuse runs its Linux computer with `--network none`, and sends the browser through a proxy that lets public addresses only.
- **Namespaces:** OpenMausBot runs each turn in a namespace with loopback only, and a gate outside it lets public addresses only, over a unix socket. It skips nftables, because the namespace covers it. openclaw, Hermes Agent, and Modal offer no network at all, set by the operator and never by the agent.
- **Exits:**
  - Hermes Agent's community `hermes-vpn` plugin sends only the browser through a gluetun proxy, and the agent can switch exits.
  - Daytona runs VPN clients inside the sandbox.
  - Grok Bot's "local egress routing" goes out through a member's desktop. Set to "Always on", it refuses rather than fall back.
- **Claude Code and Codex:** a namespace, and an allow-listing proxy outside it.

None of them sends a sandbox's traffic through a VPN that's enforced outside it. Those that hold up keep the control outside, fail closed, and leave it to the operator.

### The tools

Checked by a second subagent, from primary sources:
- **WireGuard** ([wireguard.com/netns](https://www.wireguard.com/netns/)): an interface made in one namespace and moved to another keeps its UDP socket where it was made, so in the other one "the only way of accessing any network resources … will be via the WireGuard interface".
- **Mullvad:**
  - Its WireGuard files hold `Address = <IPv4>/32,<IPv6>/128` (the IPv6 in `fc00:bbbb:bbbb:bb01::/64`), `DNS = 10.64.0.1`, `AllowedIPs = 0.0.0.0/0, ::/0`, and an endpoint `IP:51820`. A file can carry `PostUp`/`PreDown` lines for a kill switch.
  - An account takes 5 devices.
  - Its `api.mullvad.net/wg/` endpoint, which registers a key against an account number, is still in its pfSense guide.
  - 10.64.0.1 is its DNS inside the tunnel.
  - It says nothing about whether its relays refuse private addresses, so fxbot refuses them itself.
- **Tailscale:**
  - tailscaled takes `--state`, `--socket`, `--tun`, and `--port`. Its rules (5210–5270, table 52, mark `0x80000`/`0xff0000`) are per namespace, so a second tailscaled in a namespace of its own doesn't clash with the machine's.
  - It marks its own sockets `0x80000`, and needs a real way out for them.
  - An exit node that goes offline is blackholed, not leaked. When tailscaled stops, though, it takes its routes away, and traffic would fall through, so fxbot's own rule has to refuse it.
  - `up` without an auth key prints a URL to sign in. `--accept-dns` defaults to true.
  - Mullvad's exit nodes through the add-on are peers under `mullvad.ts.net`, picked with `--exit-node`. Each device with access takes one of the add-on's 5 licenses.
- **pasta:**
  - `--netns PATH`, and `--runas` needs root or `CAP_SETUID`. As root without it, pasta becomes `nobody`.
  - `-T` and `-U` default to `auto`, which would splice the machine's loopback ports into the namespace, so they're `none`.
  - `--config-net` copies the machine's default interface, its addresses, and its routes.
- **DigitalOcean:**
  - Every droplet has a VPC address on `eth1`, and a metadata service at 169.254.169.254, which serves user-data with no authentication.
  - Its cloud firewall needs an inbound UDP rule for WireGuard.
  - Nothing in its docs covers forwarded traffic, so the VM refuses forwarding to private and link-local addresses itself.

### Prototypes on the stand-in machine (2026-12-08)

- **WireGuard:** the namespace held only a WireGuard interface, made in the machine's namespace and moved in, and `user@<uid>.service` got `NetworkNamespacePath=` in a drop-in.
  - A computer that rootless podman started through the API socket reached the internet. The stand-in VM's echo server saw it come from the tunnel's address, `10.66.66.2`.
  - The machine itself couldn't reach that echo server: its own traffic stays off the tunnel.
  - pasta took `default dev wg-fxbot`, with no gateway, as it is.
  - With the VM's end down, the computer reached nothing, and an image pull failed too.
- **A network of its own, out through pasta:**
  - Under systemd as root, `pasta --runas` failed two ways: Debian's AppArmor profile refuses `/run/netns/*`, and pasta drops to the user before it joins.
  - Started as the computers' user, with `AmbientCapabilities=CAP_SYS_ADMIN CAP_NET_ADMIN` and `--netns /proc/<user manager's pid>/ns/net` (a path the profile allows), it ran:
    - It made its connections as `fxbot-computer`, under the machine's firewall: the internet answered, and the LAN and the machine didn't.
    - It kept `CAP_SYS_ADMIN` while running, inside its own seccomp filter, with `NoNewPrivs`.

## 2. Key takeaways

1. **The namespace is what holds it.** In a namespace whose only interface is the tunnel, there is no route to leak through. No rule has to stay right, and nothing inside a computer reaches the machine's network to change.
2. **The whole engine moves, not each computer.** The engine, every computer's pasta, and the image pulls all run under the user's systemd. A drop-in puts that one service in the namespace, so the plugin's code and the containers don't change.
3. **WireGuard covers the owner's own VM, Mullvad, and most commercial VPNs with one path:** a WireGuard file. fxbot reads it and never runs its `PostUp` lines.
4. **Tailscale and the isolated network need a way out besides the tunnel.** pasta, run as the computers' user, gives one without turning on forwarding on the machine, which a rootful Docker's `FORWARD DROP` would break. Its connections are the computers' user's, so the machine's firewall applies as it does today.
5. **Fail closed, and refuse private addresses in every mode,** inside the namespace too: the exit's LAN, DigitalOcean's VPC and metadata, a tailnet's addresses, and Mullvad's internal ones. The one exception is the exit's DNS.
6. **DNS goes through the exit.** The machine's resolvers are unreachable from the namespace, and they'd leak which sites the computers look up. The engine and every computer read a `resolv.conf` that names the exit's DNS (the WireGuard file's, or Quad9's). It's bind-mounted for the user's systemd.

## 3. Implementation

### The command

| Command | What it does |
| --- | --- |
| `fxbot computer exit` | Says how the computers reach the internet now, and from which address and country, from `fxbot.sh/cdn-cgi/trace` asked through the exit |
| `fxbot computer exit wireguard <file>` | Through WireGuard, from a WireGuard file: the owner's VM's, Mullvad's, or another VPN's |
| `fxbot computer exit tailscale <exit node> [--login-server <url>]` | Through a Tailscale exit node. It prints a URL to sign the computers' own node in |
| `fxbot computer exit isolated` | A network of their own, straight out through the machine's connection, with no tunnel |
| `fxbot computer exit off` | Back to the machine's network, as before |

Each also takes `--dns <address>[,<address>]` in place of the default DNS. The command runs the version's `setup.sh` as root:
- **On Linux and in WSL 2 (the app):** with `sudo`, as `on` does.
- **On a Mac (the app):** inside the computer's VM. `limactl copy` takes the file in first, and the script removes the copy once it has read it.
- **On a server (the container release):** `sudo fxbot computer exit …`, from the downloaded script, with its output shown as it goes, since Tailscale prints a URL there.

Running computers stop when the exit changes, and start again on their bot's next call. An exit needs the computer set up first.

### `host/setup.sh --exit <how> [file|node]`

A mode like `--remove`: it runs only the exit's part, after checking that the computers' user exists. Everything is named from `--name`, so checks run beside a real install. With `fxbot-computer`:

| On the machine | What it is |
| --- | --- |
| `/etc/fxbot/fxbot-computer-exit/` (0700) | `how`, the WireGuard file as given (0600), `resolv.conf`, and `up.sh`, which brings the namespace up |
| `fxbot-computer-exit.service` | Oneshot, before `user@<uid>.service`: the namespace `fxbot-computer`, its way out, and its firewall. It stops by deleting the namespace |
| `user@<uid>.service.d/fxbot-computer-exit.conf` | `Requires=`/`After=` the above, `NetworkNamespacePath=/run/netns/fxbot-computer`, and `BindReadOnlyPaths=` for `resolv.conf` |
| `fxbot-computer-uplink.service` | Isolated and Tailscale only: pasta as `fxbot-computer`, joined to the namespace as `uplink0` |
| `fxbot-computer-tailscale.service` | Tailscale only: tailscaled in the namespace, with its state in `/var/lib/fxbot-computer-exit/` and its socket in `/run/fxbot-computer-exit/` |

**Each way out, inside the namespace:**
- **WireGuard:**
  - It's made as `fxexit<uid>` in the machine's namespace and configured there, so a hostname endpoint resolves.
  - `wg setconf` gets only WireGuard's own keys, stripped as `wg-quick strip` would. Address, DNS, MTU, and the `Pre`/`Post` lines are read or dropped, and never run.
  - Then it moves into the namespace as `exit0`, with its addresses, MTU, and default routes for IPv4 and, when it has an IPv6 address, IPv6.
- **Tailscale:**
  - `uplink0` from pasta, and tailscaled on `--tun=exit0 --port=0`.
  - Then `tailscale up --exit-node=<node> --hostname=<machine>-computers --accept-dns=false --accept-routes=false --shields-up --netfilter-mode=off`.
  - `exit off` logs the node out.
- **Isolated:** `uplink0` from pasta, and nothing else.

**The namespace's own firewall,** table `inet fxbot_exit`, loaded by `up.sh` and out of the computers' reach:
- **Out:** loopback is allowed.
  - Tailscale's own marked packets may leave by `uplink0`.
  - Otherwise, only `exit0` (or `uplink0` when isolated) goes out, and only to the exit's DNS on port 53, or to addresses that aren't private, link-local, multicast, CGNAT (`100.64.0.0/10`, a tailnet's), or ULA (`fc00::/7`).
  - Anything else is refused. When tailscaled stops and takes its routes, traffic that would fall back to `uplink0` is refused too.
- **In:** only replies, and loopback.

**DNS:**
- **The servers:** the WireGuard file's `DNS` line (Mullvad's 10.64.0.1), or `--dns`, or Cloudflare (1.1.1.1, 1.0.0.1). Quad9 until the owner chose Cloudflare on 2026-12-08.
- **Where they're written:** into `resolv.conf` in the exit's folder, which is bind-mounted for the user's systemd and tailscaled.
  - Where `/etc/resolv.conf` is a link into `/run` (systemd-resolved's or NetworkManager's), the folder it's in is covered instead. Those programs replace the file by renaming it, which would drop a bind mount on the file itself.
- **Who reads them:** podman's containers, rootless Docker's, and the engine's own image pulls.

**`--remove`** takes the exit away first. A plain rerun of the script, such as after an update, leaves the exit as it is: its files are its own.

### `host/exit-server.sh`: the owner's exit VM

For a fresh Debian or Ubuntu VM, such as a DigitalOcean droplet, run as root. Each run adds a client and prints its WireGuard file:
- **The server:**
  - It installs `wireguard-tools` and `nftables`, and turns on IPv4 forwarding.
  - It runs `wg-quick@fxbot`: `10.77.0.1/24` on UDP 51820, with a new key.
  - It masquerades the clients out of the default route's interface.
- **What the clients can't reach:**
  - Forwarding from the tunnel is refused to private, link-local (DigitalOcean's metadata), and CGNAT addresses, and to the VM's own addresses.
  - Clients can't reach the VM's own services through the tunnel: incoming traffic from them is replies only.
- **Each client:**
  - It gets a new key pair and the next address.
  - Its file has the VM's public IPv4 as the endpoint, `DNS = 1.1.1.1, 1.0.0.1`, and `AllowedIPs = 0.0.0.0/0, ::/0`. IPv6 goes into the tunnel and stops there, so nothing reaches the internet over IPv6 around it.
  - The printed file goes to `fxbot computer exit wireguard <file>`.

The owner opens UDP 51820 in the droplet's cloud firewall, when it has one.

### From Settings › Computer

Decided by the owner on 2026-12-08: the exit can be set from **Settings** › **Computer** too, through the same root requests `computer on` uses.

- **The plugin API:**
  - `fx.machine.ask("computer-exit", exit)`, where `exit` is `{ way: "wireguard", config, dns? }`, `{ way: "tailscale", node, loginServer?, dns? }`, `{ way: "isolated", dns? }`, or `{ way: "off" }` or `{ way: "show" }`.
  - `fx.machine.status("computer-exit")` is `{ state, error?, said?, at? }`: `said` is the script's last lines, and `at` is when it ended.
  - It's an addition, with nothing removed. On fxbot 0.14.0, `ask` throws for a job it doesn't know: the plugin catches that and says to update fxbot or use the command, so its `minFxbot` stays 0.10.0.
- **The request:** the server writes `computer-exit.json` into the control folder, readable only by its owner, with the WireGuard file base64-encoded. The page sends the file once, and never gets it back.
- **Who carries it out:**
  - **On a server,** `fxbot apply`. It takes each field only from its own characters, writes the file into a temporary file only root reads, runs the script, and deletes the file.
  - **On a Mac,** the app, in the computer's VM. Tailscale isn't there, so the page doesn't offer it.
  - **On Linux and in WSL 2,** the app has no root, so the request fails with the command to run.
  - **In a checkout run as root,** the plugin runs the script itself, as it does the setup. In a checkout run as another user, the page shows the command.
- **What it said:** the run's output goes to `computer-exit-status.json` as it comes, so Tailscale's URL to sign in shows in the page, as a link. `fxbot computer exit` writes the same file, so the page shows an exit set from the terminal too.
- **The page:**
  - The last run's lines and when it ended, with **Check**, which asks for `show`.
  - A choice of this machine's network, a network of their own, WireGuard with a file picker, or a Tailscale exit node and an optional control server, plus DNS.
  - **Set**, which asks first, since running computers stop.
- **Who can change it:** anyone signed in to fxbot, as with every setting there. The computers still can't reach fxbot's page or API, since the firewall refuses the machine.

### What it doesn't cover

- **fxbot's own requests:** models, the web plugin's providers, and chat apps leave from the machine as before. Only the computers go through the exit, including pages read in a bot's browser.
- **One exit per machine,** for every computer on it. An exit for each bot would take an engine for each, and isn't built.
- **Mullvad's API,** to make a key from an account number: Mullvad's own page makes the file, and fxbot takes that.

### Docs

- **A how-to,** `how-to/send-computers-through-a-vpn.md`: your own VM (with `exit-server.sh`), Mullvad, Tailscale, a network of their own, checking it, and turning it off.
- **The commands reference:** `fxbot computer exit`, for both installs.
- **The computer reference:** where the computers' traffic goes, and the exit's files on the machine.
- **The plugin's README:** the script's new mode and `exit-server.sh`.
- **The changelog** and this doc's build notes.

### Size

About 200 lines of shell in `setup.sh`, 70 in `exit-server.sh`, 30 in each `fxbot` command, and a how-to page.

## 4. Checklist

**The bound:** the exit's three ways out and `off`, checked on stand-in machines with the computer's real setup, against a stand-in WireGuard VM, Mullvad's file format, and a stand-in tailnet. It's done when every box below is checked, or said plainly to be the owner's.

**P1. The script**
- [x] `setup.sh --exit wireguard|tailscale|isolated|off`, and with no way out to show, as above. `--remove` takes the exit away.
- [x] `exit-server.sh`.
- [x] `bash -n` on both, and on `deploy/fxbot`.

**P2. The commands**
- [x] `fxbot computer exit …` in `deploy/fxbot` and `deploy/app/fxbot.ts`, on Linux and on a Mac. Run on the stand-in machine for Linux, from both commands. The Mac's path isn't run.
- [x] The plugin's version is 0.7.0, and its README. `plugins-registry.json`'s entry needed no change.

**P3. Checked on the stand-in machine,** with a computer started through the engine's socket:
- [x] **WireGuard, from `exit-server.sh`'s file,** with `exit-server.sh` run on the stand-in VM:
  - The computer reaches the internet, and the VM's echo service sees its tunnel address.
  - The machine's own traffic stays off the tunnel.
  - With the VM's WireGuard down, the computer and an image pull reach nothing.
  - The computer can't reach the VM's LAN, its own services, or 169.254.169.254 through the tunnel.
  - Inside the computer, as root, `ip route` changes and a `resolv.conf` naming another server don't get around it.
- [x] **A Mullvad-shaped file,** with IPv4 and IPv6 addresses, `DNS = 10.64.0.1`, and `PostUp`/`PreDown` kill-switch lines:
  - It comes up with both addresses, and DNS goes to 10.64.0.1.
  - The `PostUp` lines never run.
- [x] **After a reboot of the stand-in machine,** the exit is back before the first computer starts, with no command.
- [x] **Isolated:**
  - The computer reaches the internet, and not the LAN or the machine.
  - pasta runs as the computers' user.
- [ ] **Tailscale,** against a stand-in tailnet (Headscale, with a stand-in exit node). **Not run:** auto mode refused starting Headscale and tailscaled in the stand-ins, which would have reached Tailscale's public relays, and that's the owner's call. What ran instead is below.
  - The computers' node signs in.
  - The computer reaches the internet through the exit node.
  - With tailscaled stopped, the computer reaches nothing.
- [x] **Tailscale's kill switch, without Tailscale:** the namespace's firewall for Tailscale, loaded in the isolated namespace, refused unmarked HTTPS by the uplink, as the computers' traffic would be once tailscaled stops, and let HTTPS marked `0x80000`, as tailscaled marks its own, through.
- [x] **`off`:** the computer goes out the machine's network as before, and the namespace, units, and files are gone.
- [x] **A rerun of plain `setup.sh`** keeps the exit.
- [x] **Rootless Docker,** in place of podman: the WireGuard exit, with a pull through it, a computer at the VM's address, and the LAN refused.

**P5. From Settings › Computer** (decided by the owner on 2026-12-08)
- [x] `fx.machine`'s `computer-exit` job in the plugin API and the server's control folder.
- [x] `fxbot apply` and the app carry it out. `fxbot computer exit` in both installs writes its status. The app's side is typechecked only: its Mac path and its Linux refusal aren't run.
- [x] The plugin's `/exit` route, its checks, the status, and the checkout's own run as root.
- [x] The page's Exit block, built into `page.js`.
- [x] Checked on a stand-in server machine: a request with a WireGuard file, through `fxbot apply`, sets the exit and its status says the VM's address, the temporary file is gone, and `show` and `off` work the same way. A request with a bad field changes nothing.
- [x] Checked on a disposable fxbot: the route writes the request (mode 0600, the file base64-encoded) and refuses bad input, and the page shows a status the machine wrote, live while it runs, with a URL as a link.

**P4. Docs and checks**
- [x] The docs, as above.
- [x] `npm run typecheck`, `npm run build-site`, and `git diff --check`, from a clean clone.

**What only the owner can check:** their droplet, a real Mullvad account, their tailnet, and a Mac's VM.

## 5. Open questions

First decided by default on 2026-12-08, while the build ran, then answered by the owner in the question tool the same day:
1. **The default stays the machine's network.** Decided by the owner on 2026-12-08. `isolated` and the tunnels are a choice.
2. **DNS defaults to Cloudflare,** 1.1.1.1 and 1.0.0.1, when the WireGuard file names none, and for `isolated` and Tailscale. `exit-server.sh`'s files name it too. `--dns` changes it. Decided by the owner on 2026-12-08, in place of Quad9.
3. **Mullvad comes in as its WireGuard file,** or through Tailscale's add-on. Decided by the owner on 2026-12-08. A key made from an account number, through Mullvad's API, isn't built.
4. **One exit for all of a machine's computers.** Decided by the owner on 2026-12-08. One for each bot would need an engine for each.
5. **Set from Settings › Computer too,** through the machine's requests, where the machine can do it as root: a server, a Mac, and a checkout run as root. On Linux and in WSL 2, the app has no root, so the page says to run the command. Decided by the owner on 2026-12-08, in place of command-only. See [From Settings › Computer](#from-settings--computer).

## What the build changed

Built on 2026-12-08, as planned, with these differences and findings:
- **A bug from 0.13.0, fixed on the way.** `3c81766` took `compose=$install/compose.computer.yaml` out of `setup.sh`, which still uses `$compose`, under `set -u`. So in a release install, `sudo fxbot computer on` stopped with "compose: unbound variable" before it wrote `compose.computer.yaml`, and `off` stopped partway. On a stand-in release folder, release/0.15.0's script stopped at line 391, and the fixed one wrote the file and ran `fxbot up`.
- **The Tailscale stand-in wasn't run.** Auto mode refused Headscale and tailscaled in the stand-ins. Tailscale's sign-in, its exit node, and its DNS are checked only by reading, and by the kill-switch check above. The owner's tailnet is the first real run.
- **pasta, the uplink.** Under systemd as root, `--runas` can't join a root-owned namespace: pasta drops to the user first, and Debian's AppArmor profile for it refuses `/run/netns/*`. It runs as the computers' user instead, with `AmbientCapabilities=CAP_SYS_ADMIN CAP_NET_ADMIN`, joined through `/proc/<user manager's pid>/ns/net`. It keeps `CAP_SYS_ADMIN` while it runs, under its own seccomp filter and `NoNewPrivs`. Fedora's SELinux policy for pasta isn't checked.
- **DNS through a bind mount.** The user's systemd and tailscaled read the exit's `resolv.conf`. Where `/etc/resolv.conf` links into `/run`, the folder is covered, since systemd-resolved and NetworkManager replace the file by renaming. On the stand-in with its `resolv.conf` made a link to a resolved-style stub at 127.0.0.53, the user's systemd read Quad9, a pull and a computer got through, and it still read Quad9 after the stub was replaced by a rename.
- **IPv6 neighbour discovery** is let through the namespace's firewall both ways, for pasta's IPv6. With a WireGuard file that has an IPv6 address, the namespace gets an IPv6 default route.
- **`exit-server.sh`** checks the endpoint before it changes anything, refusing a private address without `--endpoint`, and adds ufw's rules where ufw is on (not run). Clients get a preshared key too.
- **What the stand-ins were:** Debian 13 under systemd in privileged podman containers, with podman 5.4.2 and passt 2025-05-03. One was the machine, with the computer's real setup. One was the exit VM, with `exit-server.sh`, and a stand-in Mullvad relay on a second WireGuard port with 10.64.0.1 forwarded to Quad9. The third was an echo host on 198.51.100.1, which says the address a request came from. Each computer was an Alpine container started through the engine's socket, as the plugin starts them.

What only the owner can check: their droplet, a real Mullvad account, their tailnet, and a Mac's VM.

### Setting it from Settings (2026-12-08, after the owner's answers)

- **What ran, end to end, on stand-ins.** A new pair: a stand-in server machine (Debian 13 under systemd, the computer's real setup, a stand-in release folder with this branch's `deploy/fxbot`, its files served as `file://`) and a stand-in exit VM with `exit-server.sh`. A disposable fxbot from the branch, on this machine with its own Postgres, shared the stand-in's control folder and reached its engine through the engine socket in its volume. In headless Chromium, in **Settings** › **Computer**:
  - A WireGuard file chosen in the page became a request, mode 600, with the file in base64. The stand-in's `fxbot apply` set the exit, left no temporary file, and the page showed what the script said: through WireGuard to the VM, the handshake, Cloudflare's DNS, and the address. A computer started there sent its traffic through the VM's tunnel.
  - **Check** asked for `show`, and the page showed the answer. With the VM's WireGuard stopped, the status failed with "They can't reach the internet now", and passed again once it was back.
  - `isolated` with `--dns 9.9.9.9`, then `off`, went the same way, and `off` left no namespace or exit files.
  - A bad exit node was refused in the page with why, and wrote no request. Hand-written requests with a bad way, no file, a file that isn't base64, or an exit node with a `;` each failed with why, and the exit stayed as it was.
  - A status the machine writes while Tailscale waits showed its URL as a link, live, with **Set** waiting; a failure showed once.
  - `fxbot computer exit` in the terminal wrote the same status.
- **The checkout run as root,** dev's case, ran the plugin's real server code inside the stand-in with a stub `fx` (`fx.machine` null): bad DNS, four DNS servers, a text that isn't a WireGuard file, a bad node, a bad control server, and no way were each refused with why. WireGuard, `show`, and `off` ran the script, a second request while one ran was refused, and the folder with the file was gone after.
- **Found and fixed while checking:** the status's last-20-lines slice gave nothing when there were fewer than 20 (bash's `${a[@]: -20}`); the script named the WireGuard file it read, which from Settings is a temporary one already gone; a request whose run stopped early, such as when the script didn't download, stayed in the control folder with the file's key, so `fxbot apply` now removes it whatever happens; and `justify-items-start` isn't in the app's CSS, so the block's buttons stretched. It uses the app's classes only. The plugin's other sections use that class in five places, which predates this work.
- **Tailscale's sign-in waits up to 10 minutes** (`tailscale up --timeout=10m`). The control service is a oneshot with no start timeout, so a sign-in nobody finishes would otherwise hold up every later request, updates too.
- **Not run:** the app's side, on a Mac and on Linux, which is typechecked only; Tailscale end to end, as before.

### Fixes before the release (2026-12-09)

From the release review.

- **A WireGuard file it can't use leaves the exit as it was.** The script took the exit down before reading a new file, and when the file failed a check, such as having no `Endpoint` or a bad `Address`, it ran `off`, which started the computers on the machine's own connection. Now it reads and checks the file into a folder only root reads before changing anything, and a file it refuses leaves the exit that was set: "… The computers' exit is as it was." The refusal no longer names the file, which from Settings is a temporary one.
- **An exit that doesn't come up leaves the computers stopped.** A new exit that failed to start ran `off` too. Now the user's systemd stays stopped, with the exit still required, and it says so: "the exit didn't come up, so the computers are stopped and reach nothing. Set an exit that works, or take it away: --exit off".
  - Checked on privileged Debian 13 stand-ins under systemd, with the script run as root, through the release's `fxbot computer exit`, and through a Settings request that `fxbot apply` takes. A good file set the exit. A file with no `Endpoint`, then one with a bad `Address`, were each refused with the exit unchanged: the same endpoint, and the user's systemd still in the exit's network. A second good file switched it. A file whose peer key isn't a key failed to start, and left the user's systemd stopped, with its start refused while the exit is down. Neither run left a temporary file or request.
  - The same runs on the script from before the fix took the exit away at each refusal.
  - The stand-ins' WireGuard peers were documentation addresses with nothing behind them, so a good file ended "They can't reach the internet now", as expected. An exit that carries traffic was checked when the exit was built.
- **The Linux app's Settings › Computer shows the command.** The app has no root on Linux, and refused every request from Settings, so the form there always failed. The app now gives the server `FXBOT_COMPUTER_EXIT`, and the page shows `fxbot computer exit wireguard <file>` to run in a terminal, with no form and no **Check**.
  - Checked in Chromium on a throwaway fxbot with that variable and a stand-in engine, light at 1280 and dark at 390 wide. The app's side is typechecked only.
- **The docs say the exit doesn't come with a backup.** It's the machine's, kept outside fxbot's data: [Back up](../../../packages/website/src/content/docs/docs/how-to/back-up.md), the app's [Move from the container release](../../../packages/website/src/content/docs/docs/how-to/install-on-your-computer.md), and the [VPN how-to](../../../packages/website/src/content/docs/docs/how-to/send-computers-through-a-vpn.md) say to set it again after a restore on a new machine.

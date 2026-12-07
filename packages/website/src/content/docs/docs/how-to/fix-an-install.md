---
title: "Fix an install that stopped"
description: "When the one line or setup.sh can't install fxbot, or the computer's setup can't make its engine, it stops and says why. Find the line it printed, and its fix."
---

When the one line, `install.sh`, can't install fxbot on your computer, it stops before it unpacks anything, and prints a line that starts with `fxbot install stopped:`. When `setup.sh` can't install fxbot on a server, it stops before it changes anything, with `fxbot setup stopped:`. The computer's setup, which runs when you add the computer, stops the same way, and **Settings** › **Computer** shows its line. Find that line below, fix what it names, and run the same command again: each picks up where it stopped.

## The app's line

**`Run it as yourself, without sudo.`** The line installs fxbot into your own folder, `~/.fxbot`, and runs it as you. Run it again without `sudo`: it asks for your password itself, only for the computer.

**`fxbot needs macOS 15 or newer, and this Mac has …`**. Update macOS in **System Settings** › **General** › **Software Update**, then run the line again.

**`fxbot runs on x64 and arm64 CPUs, and this one is …`**. A 32-bit Raspberry Pi OS is `armv7l`. On a Raspberry Pi 4 or 5, install the 64-bit Raspberry Pi OS.

**`This Linux has glibc …, and the app needs 2.36 or newer`**. Ubuntu 22.04, RHEL 9 and its rebuilds, and Amazon Linux 2023 are older than the app. [Host fxbot with containers](/docs/how-to/host-on-a-server/) there, with `setup.sh`, or move to Debian 12, Ubuntu 24.04, Fedora 37, or newer.

**`fxbot needs a Linux with glibc 2.36 or newer, and this one has another C library`**, such as Alpine's musl. Neither the app nor `setup.sh` installs on it. Use a distro with glibc, in a VM if you like.

**`fxbot needs WSL 2, and this is WSL 1`**. In PowerShell, move your distro to WSL 2, then open it again and run the line:

```powershell
wsl --set-version Ubuntu 2
```

**`fxbot needs systemd, which is off in this WSL distro`**. fxbot runs as a service of yours, through systemd. Add these lines to `/etc/wsl.conf`, run `wsl --shutdown` in PowerShell, then open Ubuntu again and run the line:

```ini
[boot]
systemd=true
```

**`fxbot runs on a Mac and Linux, and on Windows in WSL 2`**. On Windows itself, as in Git Bash, turn WSL on first: in PowerShell as administrator, `wsl --install`, then restart. Run the line in Ubuntu.

**`Couldn't find fxbot's newest release`**, or **`Couldn't download …`**. The line reads releases from GitHub. Check that this computer reaches `github.com`, then run it again.

**`The download didn't match its checksum, so nothing was unpacked.`** The download changed on its way, or broke off. Run the line again.

### After the line

**`fxbot runs while you're logged in`**. On Linux, fxbot keeps running when you log out, and starts at boot, with linger, which your system didn't let `fxbot` turn on. Turn it on with the command it printed:

```sh
sudo loginctl enable-linger $USER
```

**`This machine has no systemd user manager`**, as in a container. fxbot runs until it stops, and doesn't start at login: run `fxbot` again after a restart.

**`something else listens on port 8787`**. Another program listens where fxbot would, such as RStudio Server, or the container release on the same machine, so `fxbot` stops at once, before it starts anything. Run the line again with another port for fxbot:

```sh
curl -fsSL https://fxbot.sh/install.sh | FXBOT_PORT=8780 sh
```

It keeps that port in `~/.fxbot/fxbot.env`. Use it wherever these docs say 8787.

**`fxbot didn't answer at http://127.0.0.1:8787`**. fxbot started, but its server didn't answer in time. `fxbot logs` says why.

### The app's computer

**`fxbot runs in a container here`**. fxbot runs in a container, such as an LXC container on Proxmox, where the computer's setup needs systemd, user namespaces, and a firewall of its own that a container may not allow. Install fxbot on the machine itself, or in a VM, for the computer. `fxbot computer on` tries anyway, after asking.

**`The computer needs root once. In a terminal, run: fxbot computer on`**. On Linux and in WSL, the computer's setup runs as root, and you said no to it, or the line had no terminal to ask. Run `fxbot computer on`, and type your password.

**`This Mac can't run the computer's VM`**. The computer runs in a Linux VM, and this Mac can't run one: it's a VM itself, or virtualization isn't available on it. fxbot runs without the computer.

**`On an Intel Mac, the computer's VM needs macOS 15.5 or newer`**, for Debian 13's kernel. Update macOS, then press **Try again** in **Settings** › **Computer**.

## On the wrong system

**`this installs fxbot with containers, for a Linux server. On a Mac, install the app instead`**. `setup.sh` installs on a Linux machine. On a Mac, [install the app](/docs/how-to/install-on-your-computer/#on-a-mac), with the line it prints. **`fxbot runs on Linux`**, on Windows or another system: on Windows, run it in WSL 2's Ubuntu, with systemd on (below), or install the app there.

**`setup.sh installs through apt, dnf, zypper, or pacman`**. It runs on Debian, Ubuntu, Fedora, RHEL and its rebuilds, openSUSE, Arch, and the distros built on them. This system has none of those package managers.

**`this system installs software as a whole image`**. Fedora Silverblue and CoreOS, and openSUSE MicroOS, change only as whole images, so `setup.sh` can't add the packages fxbot needs. Use a distro that installs packages one at a time.

**`fxbot needs systemd`**. fxbot starts at boot, and updates from **Settings**, through systemd. In WSL, turn it on: add these lines to `/etc/wsl.conf`, run `wsl --shutdown` in Windows, then open Ubuntu again.

```ini
[boot]
systemd=true
```

**`fxbot's images are for x86_64 and arm64`**. A 32-bit Raspberry Pi OS is `armv7l`. On a Raspberry Pi 4 or 5, install the 64-bit Raspberry Pi OS.

## Another program listens on the port

**`another program listens on port 8787`**. fxbot listens on `127.0.0.1:8787`, and something else does already, such as RStudio Server. Install fxbot on another port:

```sh
curl -fsSL https://fxbot.sh/setup.sh | sudo FXBOT_PORT=8780 bash
```

It keeps that port for good, in `/opt/fxbot/.env`. Use it wherever these docs say 8787, such as `sudo tailscale serve --bg 8780`.

## Docker from snap

**`Docker here is a snap, which can't reach fxbot's folders`**. Ubuntu offers Docker as a snap, whose daemon reaches only home folders. Remove it, then run `setup.sh` again, which installs an engine that works:

```sh
sudo snap remove docker
curl -fsSL https://fxbot.sh/setup.sh | sudo bash
```

Or keep the snap for other things, and give fxbot podman: run `setup.sh` with `FXBOT_ENGINE=podman` in place of the second line.

## Not enough room

**`fxbot's images need 3 GB free in /var/lib`**. Free some space where the engine keeps its images, `/var/lib`, then run `setup.sh` again. The computer's image takes 1.2 GB more, later.

## A package that won't install

**`installing … would remove …, so nothing was installed`**. apt would remove a package to install one of fxbot's. `setup.sh` won't do that unasked. Read what apt would do, with the package it named, and decide:

```sh
sudo apt-get install --simulate podman
```

## Old package lists on Arch

**`pacman has no package lists`**, or **`pacman couldn't install …`**. `setup.sh` doesn't update an Arch system itself, since that upgrades everything on it. Update it first, then run `setup.sh` again:

```sh
sudo pacman -Syu
```

## No engine to install

**`this system's packages have no podman 4.9 or newer, and Docker publishes no docker-ce for it`**. Install podman or Docker yourself, and `setup.sh` uses it. On Amazon Linux 2023:

```sh
sudo dnf install docker
sudo systemctl enable --now docker
```

**`Docker's signing key … isn't the one it should be`**. `setup.sh` checks the key of Docker's repository before adding it. A key that doesn't match comes from somewhere else: a proxy, or a mirror. Nothing was installed. Run it again where `download.docker.com` is reached directly.

## The computer

### Ubuntu's own Docker

**`the computer needs podman 4.9 or newer, or a Docker that runs rootless`**, or **`dockerd-rootless.sh isn't installed`**. The computer runs on a second engine, rootless, for a user of its own. On Ubuntu 22.04, podman is too old for it, and Ubuntu's own `docker.io` has no way to run rootless. Docker's own `docker-ce` has one. Swap Ubuntu's Docker for it, keeping fxbot and its database:

```sh
sudo fxbot backup
sudo fxbot down
sudo apt-get remove docker.io docker-compose-v2 containerd runc
curl -fsSL https://fxbot.sh/setup.sh | sudo bash
```

`apt-get remove` keeps `/var/lib/docker`, where fxbot's database is, and takes Ubuntu's Compose too, whose files Docker's own would clash with, and `setup.sh` adds Docker's repository and installs `docker-ce`, as [Docker's own steps](https://docs.docker.com/engine/install/ubuntu/) do, then starts fxbot again. Then press **Try again** in **Settings** › **Computer**.

On Ubuntu 24.04, the computer needs nothing of this: it runs on rootless podman, beside Ubuntu's Docker. On Amazon Linux 2023, which has no podman and whose Docker can't run rootless, the computer can't run.

### An old podman

**`the computer needs podman 4.9 or newer, and this machine has podman 4.3.1`**, as Debian 12 has. The computer needs a newer one, or Docker's own `docker-ce`, which runs rootless.

**The app on your computer:** install `docker-ce`, as [Docker's steps for Debian](https://docs.docker.com/engine/install/debian/) say, then run `fxbot computer on` again, or press **Try again** in **Settings** › **Computer**. The computer's setup takes `docker-ce` and runs it rootless.

**The container release** runs fxbot itself on that podman. Move fxbot onto `docker-ce`, with its bots and chats:

```sh
sudo fxbot uninstall
curl -fsSL https://fxbot.sh/setup.sh | sudo FXBOT_ENGINE=docker bash
sudo fxbot restore /var/lib/fxbot/backups/<date>-uninstall
sudo fxbot up
```

The uninstall keeps a backup and the key. `setup.sh` installs `docker-ce` from Docker's repository, and the restore brings back what you had. A new install on Debian 12 gets `docker-ce` by itself.

### cgroups v1

**`this machine runs cgroups v1, and the computers' limits need v2`**. Without cgroups v2, each computer's limits on memory, CPU, and processes would do nothing. RHEL 8 and its rebuilds boot v1. Switch the kernel to v2, then restart:

```sh
sudo grubby --update-kernel=ALL --args=systemd.unified_cgroup_hierarchy=1
```

### No user namespaces

**`this machine keeps its users from making user namespaces`**. A rootless engine needs them. Arch's `linux-hardened`, and some hardened setups, turn them off. Turn them on:

```sh
echo 'kernel.unprivileged_userns_clone = 1' | sudo tee /etc/sysctl.d/90-fxbot-userns.conf
sudo sysctl --system
```

On a system that sets `user.max_user_namespaces` to 0, set it to `28633` the same way.

## fxbot doesn't answer after a start

**`fxbot did not answer`**, in the container release, and `sudo fxbot logs fxbot` shows `getaddrinfo EAI_AGAIN db`. The app can't find its database by name. On podman, the containers ask the network's own DNS server for names, and a firewall that denies incoming connections drops those asks:
- **ufw:** `sudo fxbot up` lets port 53 in on podman's network, marked `fxbot`. Run it again.
- **firewalld:** `sudo fxbot up` turns on `netavark-firewalld-reload.service`, which puts podman's rules back after each `firewall-cmd --reload`. Run it again.

---
title: "Give bots a computer"
description: "Each bot can have a Linux computer of its own, with a desktop you watch and take over, a terminal, a web browser, and files that last. The computer is a plugin."
---

Each bot can have a Linux computer of its own: a Debian machine where it is root, with a desktop, a terminal, Chromium, and files that last. A bot runs commands there, browses, works in desktop apps, and saves what it makes to its library. You watch its desktop as it works, and take it over when it needs you. The computer is a plugin, and the engine it runs in is set up once on the machine.

You need fxbot as [the app](/docs/how-to/install-on-your-computer/), on a Mac, on Linux, or on Windows in WSL 2, or as [the container release](/docs/how-to/host-on-a-server/), on Linux. On a Mac, the computer runs in a Linux VM that fxbot makes, with no password. On Linux and in WSL 2, the machine needs cgroups v2, as every distro the app and `setup.sh` install on has by default, and the computer runs on podman 4.9 or newer where the distribution has it, beside whichever engine fxbot runs on, or else on the machine's own Docker, run rootless, as on Debian 12 and Ubuntu 22.04 with Docker's own `docker-ce`.

1. Open **Plugins**, choose **Browse**, and choose **computer**. Read what runs inside fxbot, then choose **Add computer**. Its latest needs fxbot 0.10.0 or newer.
2. The computer's engine is set up: podman, or the machine's own Docker, run rootless for a user of its own, `fxbot-computer`, with a firewall that keeps its computers to the internet.
   - **The container release** sets it up by itself, in a minute or two, and fxbot starts again when it's done.
   - **The app on a Mac** makes the computer's VM and sets it up inside, which downloads about 340 MB the first time and takes a few minutes.
   - **The app on Linux or in WSL 2** uses the setup you said yes to when you installed it. If you said no, **Settings** › **Computer** says to run `fxbot computer on`, which asks for your password.

   **Settings** › **Computer** shows it working, then names the engine, such as `podman 5.4.2, rootless`.
3. The computer is on for every bot once added. To give it to some bots only, open **Settings** › **Computer**, and under **Bots** choose **Choose**, then switch it on for each bot that should have one.
4. Ask a bot to do something on its computer, such as "make a chart of these numbers with Python and save it to the library", or "find the opening hours on the library's site". To point it at the computer, choose the screen button beside the message box, which adds `$computer` to the message.

To have the computers reach the internet from somewhere other than your machine, such as a VM of your own or a VPN, see [Send the computers through a VPN](/docs/how-to/send-computers-through-a-vpn/).

A bot's first call makes the image its computers share, which takes a minute or two. After that a computer and its desktop start in about a second, and stop after 15 minutes without a call. Its home, `/root`, is kept, with the browser's sign-ins; programs a bot installs last until the computer is made again from a new image.

## Watch and take over

Open a bot's computer from the dot on its screen button, which shows while the computer runs, or with **Open computer** in the bot's settings or in **Settings**. Its screen has two tabs:

- **Desktop** shows the computer's screen as the bot works, with Chromium, a file manager, and a terminal window. It's for watching: a click there does nothing.
- **Terminal** is the same terminal as the window on the desktop, the one the bot types in with `computer_terminal`. What you type there reaches it too.

To use the desktop yourself, choose **Take over**. The mouse and keyboard are yours, and the bot's desktop and terminal tools wait; its shell and file tools go on. Choose **Hand back** when you're done. Closing the screen hands it back too. A computer someone watches doesn't stop while it's open.

When a bot needs you for something only you can do, such as a sign-in, a passkey, or a human check like an "I'm not a robot" box, it asks: the dot turns orange, and the computer's screen says what it needs. A bot doesn't try a human check itself: it hands it to you at once. Do it, then choose **Hand back**. The bot hears, looks at the screen, and carries on.

## Give a room a computer

With [chat rooms](/docs/how-to/talk-in-a-room/) added too, a room can have a computer of its own, which its bots share. It's part of the computer since its 0.5.0, so there's nothing more to add. Before that, it was the chat-rooms-computer plugin: update the computer first, then remove chat-rooms-computer, and each room keeps its computer.

1. In a room, choose the screen button at the top, beside **Edit**, and turn on **Computer**.
2. The room's bots now use the room's computer in the room, taking turns, as they take turns talking, and their own computers in their own chats. Its hostname is the room's name and `-computer`.
3. **Open** shows it, with an arrow where each bot last pointed. A skill, `room-computer`, teaches the bots to look before they act, to keep a browser tab of their own, and to say in the room what they did.

Turning it off stops it and keeps its files, for the next time it's on. Deleting the room deletes its computer. When a bot asks you for help on it, take over, do it, hand it back, and tag the bot in the room to go on.

## The browser

Chromium is on each computer's desktop. Bots drive it with [agent-browser](https://github.com/vercel-labs/agent-browser), and you see each page they open. It starts the first time a bot uses it.

## Look after the computers

- **Settings** › **Computer** lists each bot's computer, running or stopped, with its home's size. **Rebuild image** makes the image again from a new copy of Debian. **Delete all computers** deletes every computer and its home.
- A bot's settings, under **Computer**, have **Stop**, and **Reset**, which deletes that bot's computer and its home.
- Removing the plugin keeps the computers, their homes, and the engine. Delete the computers first, or, after removing it, run `sudo fxbot computer off` in the container release, or `fxbot computer off` in the app, which also removes the user, its firewall, and the engine's socket, or on a Mac, the computer's VM. In a checkout, run the setup script with `--remove`.

## When it goes differently

- **The setup failed.** Settings shows why, with **Try again**. [Fix an install that stopped](/docs/how-to/fix-an-install/#the-computer) has each reason and its fix, such as Ubuntu 22.04's `docker.io`, which can't run rootless, or a podman older than 4.9. On Ubuntu 24.04 it stops when no AppArmor profile lets the engine make user namespaces; install the engine from Ubuntu's or Docker's packages, which carry one.
- **The section shows a command.** fxbot runs from a checkout as a user other than root, so nothing it runs can set up the engine. Run the command on the machine, as root. Choose **Read the script** to see what it does first.
- **It says the engine runs as root.** The `engine` setting points at a root engine's socket, which the computer won't use. Clear the setting.
- **The image doesn't build.** The section shows the step that failed and its last lines, and the old image stays in use. A plugin's setup step may need the network: the computer's engine reaches the internet.
- **A bot can't reach something on your network.** That's the firewall: a computer reaches the internet only. See [The computer](/docs/reference/computer/) for what it refuses, and how to let one address through.
- **The desktop stays on Connecting….** The computer is starting, or its desktop stopped. Choose **Connect again**. If the screen says the computer is stopped, choose **Start it**.
- **Chinese, Japanese, or Korean text, or emoji, shows boxes.** The image has no fonts for them. A plugin that needs the computer can add them with a setup step, such as `apt-get install -y fonts-noto-cjk fonts-noto-color-emoji`.

For the tools, the skills, the settings, and what a computer reaches, see [The computer](/docs/reference/computer/).

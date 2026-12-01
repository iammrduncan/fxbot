---
title: "Your first fxbot"
description: "In this tutorial you install fxbot on your computer, make a bot, put fxbot on your phone, and chat with the bot there."
---

In this tutorial you install fxbot on your computer, make a bot, put fxbot on your phone, and chat with the bot there. On a server instead, [host it with containers](/docs/how-to/host-on-a-server/), then come back at [Set up fxbot](#set-up-fxbot).

You need:

- a computer of yours, on x86_64 or arm64:
  - a Mac with macOS 15 or newer
  - or Linux with glibc 2.36 or newer, such as Debian 12 or 13, Ubuntu 24.04 or newer, or Fedora 37 or newer
  - or Windows 10 version 2004 or newer, or Windows 11
- a phone, for the last part
- an account to sign in with, such as a ChatGPT plan or OpenRouter, or a key from a provider such as OpenAI or Groq

## Install fxbot

On a Mac, open Terminal. On Linux, open a terminal. On Windows, fxbot runs in WSL 2, Windows' own Linux: if you haven't turned it on, open PowerShell as administrator, run `wsl --install`, and restart Windows. Ubuntu opens, and asks for a username and a password of its own. Use Ubuntu's window from here on.

Run:

```sh
curl -fsSL https://fxbot.sh/install.sh | sh
```

It downloads fxbot, about 100 to 140 MB, and unpacks it into `~/.fxbot`, in your own folder. On Linux and Windows, it asks whether to set up the computer, where your bots run commands and a browser: press Enter, and type your password. On Windows, it also asks whether to keep WSL running when its window closes: press Enter. Then it starts fxbot, and ends with:

```
fxbot runs at http://127.0.0.1:8787
```

Ask it whether it's up:

```sh
fxbot status
```

It answers with the version and `running, answering at http://127.0.0.1:8787`. If your terminal says it doesn't know `fxbot`, open a new one first. In the background, fxbot downloads the model memory search uses, 310 MB.

If the line stops instead, it says why: [Fix an install that stopped](/docs/how-to/fix-an-install/#the-apps-line) has each reason and its fix.

## Open it

fxbot opens in your browser by itself, at `http://127.0.0.1:8787`, and shows **Set up fxbot**. If it didn't, open that address yourself.

## Set up fxbot

The first time you open it, fxbot shows **Essentials**: the plugins most people want, each with what it gives you. One of them, the computer, gives each bot a computer of its own. On a Mac, fxbot makes the Linux VM it runs in then, which downloads about 340 MB and takes a few minutes. On Linux and Windows, it uses the setup you said yes to. Web pairing, which puts fxbot on your phone, isn't among them: you'll add it at the end.

Tap **Set up Essentials**. fxbot adds them one by one, and moves on by itself. To pick your own instead, tap **Choose my own**, where they're already ticked, and untick what you don't want. Plugins you leave out are under **Plugins** for later.

<img class="shot dark:sl-hidden" src="/shots/setup-choose-desktop-light.png" width="1280" height="1000" alt="First-run setup, on Essentials: the plugins most people want, each with what it gives you" />
<img class="shot light:sl-hidden" src="/shots/setup-choose-desktop-dark.png" width="1280" height="1000" alt="First-run setup, on Essentials: the plugins most people want, each with what it gives you" />

### Connect a model

fxbot lists the providers it can connect to, with sign-ins first. Tap **ChatGPT and Codex**, under **Sign in**.

fxbot shows a code, and a QR of its link. Open the link, or scan the QR with your phone, sign in to ChatGPT, and enter the code. The page moves on by itself once you have.

With a key instead, tap the provider under **Use a key**, such as **OpenAI** or **OpenRouter**. Its card links to the page where its keys are made. Paste the key, and tap **Add**. fxbot checks the key with the provider before it keeps it.

Then pick the model your bots use, and tap **Continue**.

<img class="shot dark:sl-hidden" src="/shots/setup-provider-desktop-light.png" width="1280" height="800" alt="First-run setup, on Connect a model, with sign-ins first" />
<img class="shot light:sl-hidden" src="/shots/setup-provider-desktop-dark.png" width="1280" height="800" alt="First-run setup, on Connect a model, with sign-ins first" />

### Make a bot

Name the bot `Scout`, pick how it looks, or tap **Surprise me**, and tap **Create**. As you choose, the bot watches.

fxbot says where plugins live for later. Tap **Start chatting**, and Scout's chat opens.

If you leave partway, fxbot comes back to the same step. **Skip for now** skips the step it's on, and on the bot step, the last, it ends setup. Everything a step does is still there later: **Plugins** at the foot of the sidebar, **Settings** › **Providers**, and **New bot**.

<img class="shot dark:sl-hidden" src="/shots/setup-bot-desktop-light.png" width="1280" height="800" alt="First-run setup, on Make a bot, with the look picker" />
<img class="shot light:sl-hidden" src="/shots/setup-bot-desktop-dark.png" width="1280" height="800" alt="First-run setup, on Make a bot, with the look picker" />

## Put it on your phone

Before you say hello, put fxbot on your phone. Web pairing opens your fxbot at [web.fxbot.sh](https://web.fxbot.sh), on your phone, over a connection straight to it, away from home too.

1. In fxbot, open **Plugins**, find **Web pairing**, and add it.
2. On your phone, open web.fxbot.sh and install it:
   - **iPhone:** in Safari, tap **Share**, then **Add to Home Screen**. Open fxbot from the Home Screen.
   - **Android:** in Chrome, tap **Install app** in its menu, and open the app.
3. In fxbot, open **Settings** › **Web pairing**, and choose **Pair a device**. It shows a code and a QR code.
4. On your phone, in the app, choose **Pair a device**, and type the code. On Android, **Scan the QR code** scans it instead.
5. Both screens show six digits. Check they're the same, then choose **Approve** in fxbot.

The phone says **Paired**. Tap **Open**: your fxbot fills the screen, with your bots, plugins, and settings. Open Scout's chat.

To check it'll connect away from home, see **Settings** › **Web pairing** › **Reachability**. A network that won't connect directly has [other ways](/docs/how-to/when-a-device-cant-connect/).

## Chat

On your phone, send `Hello! What can you do?` with the send button: on a phone, Return starts a new line. The reply streams in as it is written, and the same chat on your computer shows it too.

Now close the app and open it again. The chat is still there, because it lives on your fxbot, not in the app. A reply still being written when you leave carries on without you.

## Give it instructions

Open the bot panel with the button at the top right of the chat, then **Edit**. Under **Instructions**, write `Answer in one short paragraph.` and tap **Save**. Ask Scout something else, and notice the shorter reply.

## What you have now

fxbot on your computer, paired with your phone, with a provider and a bot that keeps its chat. From here:

- [Install fxbot as an app](/docs/how-to/reach-it-from-your-computer/#install-it-as-an-app) on your computer, with a window of its own.
- See what else [the `fxbot` command](/docs/how-to/install-on-your-computer/) does: updates, backups, and more.
- [Add a skill](/docs/how-to/add-a-skill/) to give your bots instructions for a kind of task.
- [Add an MCP server](/docs/how-to/add-an-mcp-server/) to give your bots tools.
- [Pair another device](/docs/how-to/pair-another-device/), so a phone that loses its pairing can pair again from anywhere, or [reach it another way](/docs/how-to/reach-it/), such as Tailscale.
- Read about [bots, chats, memories, and the library](/docs/explanation/bots-and-chats/), and the [security model](/docs/explanation/security/).

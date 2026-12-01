---
title: "Update to a new release"
description: "For the container release, made by setup.sh. The app updates with fxbot update or Settings, and a checkout with git."
---

For the container release, an install made by `setup.sh`. The app on your computer updates from **Settings** too, or with `fxbot update`: see [Update](/docs/how-to/install-on-your-computer/#update). A checkout updates with git instead.

First, read the release's section of the [changelog](/docs/reference/changelog/). A release that adds migrations, bumps libfx, or needs a step by hand opens with **Before upgrading**.

## From Settings

When a newer release is out, **Settings** › **About** shows its notes and an **Update** button. If a plugin you run wouldn't run on it, a line above the button names it, as "Won't run on 0.8.0: …". Look for a newer version of that plugin first, or update anyway and it shows as **Unsupported** ([When it goes differently](/docs/how-to/add-a-plugin/#when-it-goes-differently)). Choose **Update**. The machine's `fxbot` command downloads the release, gives running chats 30 seconds to finish, and starts it, where any chat still running goes on, while the database keeps running. Settings shows each step, and the page reloads onto the new version once it answers.

## From a shell

```sh
sudo fxbot update
```

To install a particular release, such as a prerelease, name it:

```sh
sudo fxbot update 0.4.0-rc.1
```

## From 0.2

0.2 ran on the machine's own Node and Postgres, and its Settings can't move it into containers. Run `setup.sh` again:

```sh
curl -fsSL https://fxbot.sh/setup.sh | sudo bash
```

It stops 0.2, copies its database into `/var/lib/fxbot/backups/<date>-move-to-containers/`, restores that copy into the database container, and starts the containers on the same chats, key, and settings. The 0.2 files and database stay until you remove them. `sudo fxbot status` prints the commands.

## If it doesn't work

- **The new release didn't download.** fxbot stays on the running one, and says why.
- **Another update is running.** Settings says so. From a shell, the second update waits for the first.
- **The new release doesn't start.** Within 5 minutes, fxbot goes back to the release it was on, and restores the backup the new release took before its migrations, if it ran any. Settings shows why. Read more with `sudo fxbot logs fxbot`.
- **fxbot doesn't start after going back.** Read `sudo fxbot logs`, then [go back](/docs/how-to/go-back/) by hand.

What an update does, step by step, is in [Releases and updates](/docs/explanation/releases/).

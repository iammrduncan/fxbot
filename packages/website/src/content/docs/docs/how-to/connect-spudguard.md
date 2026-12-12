---
title: "Connect SpudGuard"
description: "Try a synthetic fleet, connect a SpudGuard console or a private door, then ask a bot about open cases and recording gaps."
---

Use the [SpudGuard plugin](/plugins/spudguard/) to check a fleet in fxbot. Start with a demo to see what a bot can read before giving it access to real evidence. You need fxbot 0.15.0 or newer and a Unix machine for the Rust helper.

## Try the demo

1. In a checkout of fxbot, build the helper with Rust 1.85 or newer.

   ```sh
   cd plugins/spudguard/rust
   cargo build --release --locked --offline
   ./target/release/spudguard-fxbot --demo overview
   ```

2. Install the built `spudguard-fxbot` executable at `/usr/local/bin/spudguard-fxbot` where fxbot runs. If fxbot runs in a container, you can instead run the [private door](#use-a-private-door) on the host with `--demo`.
3. In **Plugins** → **Browse**, add **SpudGuard**. Choose which bots should use it. In its settings, set `demo` to `true` and keep `mode` on `read-only`.
4. Open **SpudGuard** in the sidebar. Check for the demo label and open a case. In a bot's own chat, ask “What needs attention? Explain the first case and tell me which sensors have recording gaps.”

## Read a live console

Use a console listening on the same machine and in the same network namespace as the helper. For a direct connection, clear `door` and turn `demo` off. Set `console_url` to the console's numeric HTTP loopback origin including its port, without a trailing slash. Put its bearer value in the secret `console_token` setting. Keep credentials out of chats and files shared with bots.

Open the overview again and check the manager's status against the console. A working connection to the helper by itself says nothing about sensor freshness. A SpudGuard v1 live console can display cases in its own page without making its JSON case list available. For a case list and alerts in that setup, supply a private snapshot containing cases through the door. An offline store can show replays. Those never trigger case alerts.

Daily briefs, backup reports and resource readings also depend on the supplied reports. Missing data stays unknown.

## Use a private door

Run the helper as the same user as fxbot, with access only to the reports you intend to share. For example, to read a private snapshot, set `SPUDGUARD_SNAPSHOT` in the helper's environment to its absolute path. The file must be a regular file with mode `0600`. Start the door in the foreground in a dedicated folder.

```sh
mkdir -m 700 "$XDG_RUNTIME_DIR/spudguard"
spudguard-fxbot door --socket "$XDG_RUNTIME_DIR/spudguard/spudguard.sock" --read-only
```

Set `door` to the full socket path as fxbot sees it. Expand the variable yourself. For a container, provide only this socket folder and match the user IDs. Keep the socket at `0600`. A configured door owns its connection settings. If the door stops, fxbot reports the failure. Restart it only after checking for a stale socket from the previous process.

See the [plugin README](https://github.com/iammrduncan/fxbot/tree/main/plugins/spudguard) for report formats, helper settings and limits.

## Choose what reaches a bot

- For alerts, set `watch_bot` to the selected bot's ID and `poll_seconds` to a value from 60 to 3600. The first check can report existing high or critical cases and the latest quiet-day finding. Subsequent checks deduplicate them. Clear the bot ID to stop. Demo data never wakes a bot.
- For drafts or a spot inspection, add [Permissions](/docs/how-to/choose-what-a-bot-can-do-alone/), enable it for the same bot and choose **Ask**. Set `mode` to `advisory`. A door started with `--read-only` still blocks all three requests. A live inspection also needs a manager state directory and pull inbox on the door.
- Ask for a short maintenance proposal or a Line 3 note. Both stay in fxbot. For a requested inspection, check the latest Black-Box receipt before drawing a conclusion.

The plugin has no authority to approve or perform containment. A tool approval leaves Stage A3 hardware approval and Stage A4 holds in SpudGuard unchanged.

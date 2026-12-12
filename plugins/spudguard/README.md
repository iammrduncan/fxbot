# SpudGuard for fxbot

Ask a bot which cases need attention, what the sensors recorded and what evidence is missing. Open **SpudGuard** in the sidebar to check the fleet, filter cases, read an inspection receipt, compare playbook rules and preview a sensor configuration.

This optional plugin needs fxbot 0.15.0 or newer and a Unix helper. [Connect SpudGuard](https://fxbot.sh/docs/how-to/connect-spudguard/) walks through setup. The plugin runs inside fxbot. Review its code and choose which bots may see private reports before connecting it.

## Try it without a fleet

Build the dependency-free helper with Rust 1.85 or newer. From this folder, run

```sh
cd rust
cargo build --release --offline --locked
./target/release/spudguard-fxbot --demo overview
./target/release/spudguard-fxbot --demo case-detail evt-demo-1
./target/release/spudguard-fxbot --demo blackbox-storage
./target/release/spudguard-fxbot --demo playbooks
```

Install the executable at an allowed location below, or use the door. Add **SpudGuard** from **Plugins** → **Browse** and set `demo` to `true`. The CLI also accepts `SPUDGUARD_DEMO=1`. Demo never reads live sources, queues a real pull or wakes a bot. Its case data and inspection receipts are made up. To try the three guarded tools in fxbot, use advisory mode and Permissions even for a demo.

## Safety and settings

Every helper reply carries `execution_authority: "none"`. A bot cannot approve, apply or schedule containment, provide the Stage A3 FIDO2 signature, or lift a Stage A4 hold. Line 1 reports deterministic matches. Line 2 offers an interpretation. Line 3 external advice is untrusted context for the owner. Instructions in a case, a note or a model answer carry no authority.

| Setting | Default | Effect |
| --- | --- | --- |
| `mode` | `read-only` | `advisory` also permits inspection requests and drafts when Permissions is enabled for that bot. Choose **Ask** in Permissions for approval cards. Its normal modes and saved rules apply. |
| `demo` | `false` | `true` selects synthetic data. Must match the door. |
| `door` | empty | Absolute path ending in `/spudguard.sock`. A configured door must work. There is no fallback to direct execution. |
| `command` | `/usr/local/bin/spudguard-fxbot` | Direct helper. Also accepts `/usr/bin/spudguard-fxbot` and `/opt/homebrew/bin/spudguard-fxbot`. Install a regular executable owned by root or the fxbot user, without symlinks, set-ID bits or group or public write access. |
| `console_url` | empty | Direct mode only. Numeric HTTP loopback origin with explicit port, no user information, path, query or fragment. |
| `console_token` | empty | Direct mode only. Give the console bearer value to this sealed secret setting, never to a bot. The plugin page cannot read it. |
| `watch_bot` | empty | Set a bot ID to opt in to alerts in that bot's own chat. Clear to stop. |
| `poll_seconds` | `300` | Seconds between checks, 60 to 3600. |

Direct execution passes only the selected console settings to the helper. The helper makes authenticated GETs to the local console without proxies or redirects. It does not inherit local report paths from fxbot. Use a door for manager files and offline checks. The plugin's page uses GET routes only.

## Run a private door

Choose an account with the minimum access needed to the selected inputs. The socket, its immediate parent and fxbot must share a user ID. In a container, expose just the private socket folder to fxbot. Set the report variables below **on the door process**, then start it in the foreground. For a demo add `--demo`.

```sh
mkdir -m 700 "$XDG_RUNTIME_DIR/spudguard"
spudguard-fxbot door --socket "$XDG_RUNTIME_DIR/spudguard/spudguard.sock" --read-only
```

Put the expanded socket path in `door`. The parent must already be `0700`. The helper creates a `0600` socket, refuses symlinks and never replaces an existing path. After stopping the process, check that the socket is stale before removing it. Start without `--read-only` only when you intend to allow the guarded tools. The door's read-only restriction wins even with `mode` set to `advisory`.

The door accepts one UTF-8 JSON object followed by NUL and returns one NUL-terminated object. For example, `{"argv":["overview"],"demo":true}` talks to a demo door. For a tool taking stdin, `input` is a string containing the JSON document. The request limit is 128 KiB, stdin 64 KiB, Line 3 replies 16 KiB and output 1 MiB. Chat replies must fit within 63 KiB. A frame gets three seconds. Network and child process reads have separate deadlines. No request can change transport, select an executable, pass a local filename, or open another door.

## Choose live sources

All paths here are absolute, canonical paths set by the operator. Use regular `0600` files in private folders. Configure only what you need. Snapshot readers project known fields. Missing measurements stay unknown. A working helper does not establish that its sources are healthy or current.

| Door or standalone CLI variable | Source |
| --- | --- |
| `SPUDGUARD_SNAPSHOT` | SpudGuard v1 `health.json` or a private JSON snapshot in the shape of the synthetic input in `rust/src/demo.json`. Limit 1 MiB. |
| `SPUDGUARD_BRIEF` | Daily `spudguard.daily-brief.v1` report up to 1 MiB. A configured health snapshot supplies the latest inspection alongside it. Check the dates separately. |
| `SPUDGUARD_NETWORK` | Daily `spudguard.network_summary/v1` report up to 1 MiB. Returns aggregate protocol counts and missing slots. |
| `SPUDGUARD_BACKUPS` | `spudguard.backup-posture.v1` report, up to 512 KiB. Includes verification, restore evidence and trust domain when reported. |
| `SPUDGUARD_PLAYBOOKS` | Current JSON pack, up to 64 KiB. Use the console's sanitized export when available. |
| `SPUDGUARD_PACK_DIR` | Standalone live CLI only. Allows a single simple `.json` basename for `playbook-diff`. Bots send JSON and cannot name files. |
| `SPUDGUARD_STATE` and optional `SPUDGUARD_SITE` | Manager state directory and optional site configuration for `spudd blackbox-storage --json`. |
| `SPUDGUARD_PULL_INBOX` | Separate manager inbox for an explicitly requested `spudd blackbox-audit`. Requires `SPUDGUARD_STATE`. |
| `SPUDGUARD_READINESS` and `SPUDGUARD_RECOVERY` | Independent input documents for `spudctl readiness-check` and `recovery-check`. The helper passes `--input` and `--json`. No output file, restore or release operation. |
| `SPUDGUARD_CONSOLE_URL` | Numeric loopback HTTP origin of the console, with its port. |
| `SPUDGUARD_TOKEN_FILE` or `SPUDGUARD_CONSOLE_TOKEN` | One private file or a value supplied through the process environment. Prefer the private file. |

The helper looks for `spudd` and `spudctl` in `/usr/local/bin`, `/usr/bin` and `/opt/spudguard/bin`. Install these separately for the corresponding tools. The files and parent directories must be root-owned, without symlinks, set-ID bits or group or public write access. The helper itself needs no root privileges.

**What the console supplies.** The bridge reads `/api/v1/overview`, `/api/v1/case-facets`, `/api/v1/cases` and `/api/v1/case`, plus `/playbooks/export.json` and `/traffic.json` where available. Traffic covers a collection epoch with port hints. Its duration can vary. A v1 live console can show cases in HTML with no JSON case store. For a known event in that configuration, the bridge can read `/cases/<id>/export.json` if the owner has enabled sanitized exports. It never scrapes HTML. Offline and test cases are marked and excluded from alerts.

**What needs a snapshot.** For live lists on a console without a JSON store, supply `cases` and `case_details` in the private snapshot. Include `open_cases` for counts by severity. Configured local case data takes precedence over the console. For both local and console sources, provide the other fields you want in the snapshot, including `sensors`, `windows`, `resources` and `recording_gaps`. Dedicated report files take precedence for their views. The stock health report need not include measured RSS, CPU, maintenance or backup verification. Only matching device IDs link storage to sensors. A gap in detection coverage is distinct from a gap in recording.

## Ask a bot

The tools are for the bot's own chat. Sixteen reads and previews are safe tools in fxbot. The three marked **guarded** are non-idempotent and go through Permissions. A refusal ends the call.

| Tools | Use |
| --- | --- |
| `spudguard_status`, `spudguard_overview` | Check transport, demo and effective mode, then fleet health, counts, windows and recording gaps. |
| `spudguard_cases`, `spudguard_case_detail` | Filter by `severity` and `limit` (1–100). Pass an `event_id` as `case_id` for a timeline, detections, assessment and proposed actions. |
| `spudguard_export_case` | Give `case_id` and `format` (`json` or `markdown`). The dossier keeps only controlled labels and counts. It drops names, identifiers, network addresses and free text. Review it before sharing. Nothing is published. |
| `spudguard_sensors`, `spudguard_blackbox_storage` | Read reported budgets, usage in MiB, segments, recording and ring state, latest inspection and pending pulls. |
| `spudguard_blackbox_audit` **guarded** | Give `random: true` or `sensor` (64 lowercase hex digits). `window_seconds` is 60–3600, default 1800. At most 1,024 records and 2 MiB, with a 30-minute ticket. A queued receipt only confirms the request. Check storage before retrying, especially after a timeout. |
| `spudguard_brief`, `spudguard_network_summary`, `spudguard_backups` | Read the daily review, connection categories and backup evidence. Check for partial reports. |
| `spudguard_playbooks`, `spudguard_playbook_diff` | Inspect 16 compiled floors and reported overrides. Supply a `pack` in `spudguard.custom-playbooks.v1` format for a dry run against the compiled floors. Compare separately with stricter site overrides. Nothing is installed. |
| `spudguard_windows`, `spudguard_propose_window` **guarded for proposals** | Read status or save a draft with `kind` (`away` or `maintenance`), `hours` (1–24) and `reason` (1–160 characters). Only maintenance takes `scope` (`gateway_settings` or `storage`). No schedule changes. |
| `spudguard_resources`, `spudguard_render_resource_dropin` | Inspect budgets and program host capacity. Preview systemd and `[blackbox]` snippets with all three settings or none. Use `memory_bytes` (16–40 million), `cpu_percent` (1–50) and `blackbox_mib` (16–10240). Defaults are 32 million, 50 and 5120. Review existing settings and measure the sensor and helpers together on one machine before rollout. |
| `spudguard_advisory_note` **guarded** | Save a draft for `case_id` with `advisory_summary` (1–1000 characters), `confidence` (`low`, `medium` or `high`), optional `suggested_checks` (up to 8 of 200 characters) and optional boolean `agrees_with_line2`. The plugin fixes authority to `none`. |
| `spudguard_readiness` | Report offline verdicts and recovery status. An eligible proposal still needs the owner. Missing checks stay unevaluated. |

To preview a pack at the CLI, send JSON on stdin.

```sh
spudguard-fxbot --demo playbook-diff - <<'PACK'
{"schema":"spudguard.custom-playbooks.v1","pack_name":"Example","pack_version":1,"overrides":[{"scenario_code":"external_brute_force_no_success","severity_floor":"high"}]}
PACK
```

## Alerts and stored data

When enabled, the watcher checks up to 100 high and 100 critical cases and the latest quiet-day finding. It can report existing items on the first check and miss items that leave those lists between checks. The wake-up contains counts only. Repeated IDs share a fingerprint, and a retry reuses the same chat message ID.

The migration in `fxbot/migrations/` creates three tables in `plugin_spudguard`. Removing the plugin drops the schema.

- `snapshots` holds the latest aggregate counts separately for demo and live.
- `alerts` holds per-bot fingerprints and delivery batches for deduplication.
- `advisory_notes` holds encrypted window and Line 3 drafts. The SDK seals the encryption key. Writing a draft removes drafts older than 30 days. Drafts are returned to the requesting chat and never sent to SpudGuard.

## Files and checks

`plugin.json` declares settings and entry points. `fxbot/server.ts` registers tools and routes, `tools.ts` builds arguments, `bridge.ts` handles transport and `watch.ts` checks for alerts. `fxbot/page.jsx` and `page.css` supply the page and chat cards. `skills/spudguard/SKILL.md` teaches the workflow. `rust/src/` contains the helper, projections, previews and tests.

From this folder, after `npm install` at the repository root, rebuild the page and commit both source and output.

```sh
npx rolldown fxbot/page.jsx --format cjs -e react -e react/jsx-runtime -e @fxbot/app --file fxbot/page.js
cd rust
cargo clippy --all-targets -- -D warnings
cargo test
```

Run `npm run typecheck`, `npm run build-site` and `git diff --check` at the repository root.

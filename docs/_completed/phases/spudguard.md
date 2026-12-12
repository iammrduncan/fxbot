# SpudGuard

## Core or plugin

**Plugin.** Only owners who use SpudGuard need the reports, alert checks or helper. The existing plugin API covers tools, permissions, routes, settings, secrets, tables and the sidebar. The only addition to the SDK is an optional listing outside Essentials. The website uses the same list.

## What the build adds

[SpudGuard](../../../plugins/spudguard/README.md) brings sensor reports, case timelines, inspection receipts and advisory drafts into fxbot. The Rust helper is built separately and has no third-party crates. Owners can start with synthetic reports. A direct call runs only the installed helper with a restricted environment. Local manager access goes through a private door the owner starts.

The console and the manager expose different information. Case pages can exist without a JSON case list. A local snapshot can supply it. Offline evidence stays marked. The plugin reads allowlisted fields and excludes free text from shareable dossiers. A missing or partial reading never proves the fleet is healthy.

Permissions can review a spot inspection request or a draft. A draft never changes SpudGuard. The inspection is a bounded request to the manager and can finish later. Neither gives a bot response authority.

## Cost and removal

Without the plugin there is no helper, page code, database migration or timer. With it, the page bundle and styles load through the plugin API. Opening a view reads just the reports it displays. Ordinary messages and streaming make no SpudGuard calls. The optional watcher checks two severity lists and storage at each interval. Removing the plugin drops its schema. An owner who started a separate door also stops it.

## How to check it

- Build offline, run the helper tests and compare demo CLI replies with the same reads through a read-only door. Check that both transports refuse all three guarded calls in read-only mode.
- Try an offline case, a missing report, a refused pack and a pending pull. Check that no replay wakes a bot and that changing a setting during an approval blocks the call.
- With disposable data, check the narrow and wide sidebar, tool cards, permission prompts, alert retries and schema removal. Verify a real site's report availability separately before relying on it.

# Bots find and request plugins

Core. Finding and adding plugins belongs to the SDK. No plugin has to be installed first.

Ask a bot what it has or what could help. `search_plugins` returns the names and switches the bot can see and matches from fxbot's own lists, even when the owner browses other registries. It sends no credentials, settings or tool results. MCP search returns up to 20 results. Use a keyword to narrow it.

Ask the bot to install a pick. `install_plugin` accepts an exact catalog id, never a URL, header, repository or token supplied as a source. The call stages a request without fetching or executing third-party code. The owner opens **Plugins**, chooses **Review** and sees the usual package, skill or MCP preview. **Add** authorizes that preview once. New plugins apply to all bots by default. Account sign-in and selecting additional MCP tools stay with the owner. **Dismiss** cancels the request.

The SDK resolves the catalog entry again on approval, consumes the request once and uses the normal installer with the reviewed hash. A failed installation needs a fresh request. Pending requests live in memory for 30 minutes or until restart, up to five per bot and 50 in total. There is no background model call. Ask the bot to check again after approval.

Two tool definitions travel with model requests. The Plugins screen fetches requests on mount and window focus. No polling, migration or extra dependencies.

## Checks

Run `node --test scripts/plugin-tools.test.mjs`. On a disposable install, review and dismiss a request, approve another, then check Installed. Check that an expired request cannot install and that an unlisted URL is rejected with unvetted browsing on.

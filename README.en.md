# Clean sidebar

Keep DSH's left sidebar tidy by default: every registered plugin panel except **Plugins** is moved under **More** when the page loads. This is a local, client-only DSH bundle. It does not patch the installed app or disable/uninstall any plugin.

## What it does

- On page load or refresh, all currently registered sidebar panels other than the official **Plugins** entry are unpinned automatically and tucked under **More** (for example Scheduled Tasks, Code Review, Visual Studio, Skill Center, and Mnemon).
- Every plugin stays enabled and loads normally. Sessions, workspaces, Settings, and the footer are untouched. Open any panel from **More**.
- To put a panel back temporarily, open **More**, hover (or keyboard-focus) its row, and click the pin that appears on the right. As long as that entry is not re-registered and the sidebar is not reloaded, your pin is respected for the rest of the page session. Hovering a pinned row in the left sidebar reveals its pin again, so you can unpin it manually.
- If another sidebar entry is registered later, it is moved under **More** too on the next list update.

## How it works and its limits

The official sidebar owns an in-memory pin list and already exposes an unpin action in its UI. This bundle reads that official owner control and calls the same in-memory `setPinned(id, false)` for every panel except `plugins`. It does not replace or cover any renderer, hide DOM with CSS, alter the application source, or persist anything to local storage, a database, or config files.

1. The official pin state is memory-only and so is this tidy default. After a refresh or restart the tidy layout is applied again. A manual pin lasts for that page session only, unless its entry is re-registered or the sidebar reloads.
2. Because pins live in the official sidebar instance, disabling/removing this bundle does not undo pins immediately. Refresh the page or restart DSH after disabling it to restore the official all-pinned default.

## Privacy and scope

No host services, network access, dependencies, timers, commands, or telemetry. It never reads or uploads sessions, model output, accounts, or files. Only the left sidebar panel list is adjusted; the right sidebar, workspace list, and footer are not touched.

## Disable or remove

Open **Plugins**, find **Clean sidebar**, disable or remove it, then refresh the page (or restart DSH). Source lives in this directory; `engines.dsh` declares the compatible DSH range for the 0.3.0-rc.4 runtime used here.

## Files

- `client.js` — all behavior, a dependency-free client module.
- `index.js` — inert host half.
- `locale/zh.json`, `locale/en.json` — plugin-list title and description.
- `icon.svg` — original minimal sidebar-and-More glyph.
- `test/sidebar-clean.test.mjs` — automated behavior test with fake slots (not installed with the bundle).

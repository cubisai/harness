# Changelog

What changed in each CubiQ release. The app shows this list in **About CubiQ**, and each GitHub release uses its version's section as the release notes.

Maintainers: add a line under **Unreleased** as you go, then run `bun run release` (see README → Releases).

## [Unreleased]

## [0.2.1] - 2026-12-02

### ✨ New features

- Added update progress: the sidebar shows the download with a progress bar, then a 10-second countdown with Later and Restart.
- Added Check now and a live update status to Settings → Updates.

### 🛠️ Improvements

- CubiQ now restarts by itself to install a downloaded update once no agent is working; Later waits until you quit.
- Update checks, downloads and errors are written to logs/update.log in CubiQ's data folder.

## [0.2.0] - 2026-12-02

### ✨ New features

- Added plugin bundles: one reviewed install can bring apps, skills, connectors, automations, slash commands, rules and app themes together, with every part shown before Install or Update.
- Added plugin tools: plugins can give Claude, Codex and OpenCode their own tools and show the results as cards in the chat.
- Added app themes from plugins: preview a palette in Settings → Appearance, apply it, or go back to CubiQ's default.
- Added sign-in and saved credentials for connectors that come with a plugin, encrypted in the system keychain.
- Added plugin slash commands to the composer; picking one fills it in without sending.
- Added plugin rules that always ask before a tool runs, even with Full access.
- Added the Plugins page in Library: favourite, turn on or off, open, edit with Creator or uninstall each plugin, plus switches for built-in features.
- Added up to three apps in the sidebar, favourites first, with See all.
- Added more places for plugins: a centred window, floating widgets that dock in the top bar when minimised, a full page, a strip above the composer and a sidebar panel.
- Added widget, page, dock and tool templates to Creator.
- Added attachments: paste, drop or pick any file in chat and Creator, with images sent as images to Claude, Codex and OpenCode.
- Added a Creator switch to the composer's mode menu, with Creator chats listed next to your other chats.
- Added a draft picker in the thread sidebar to pick up a Creator draft where you left it.
- Added design review at desktop, tablet and mobile widths that jumps to the element with the problem.
- Added click-through playback for design flows that reports wrong and missing links.
- Added a schedule preview to automations that shows the next run times, including across daylight-saving changes.

### 🛠️ Improvements

- Creator is always ready in Creator chats on Claude, Codex and OpenCode, with clearer tool labels.
- Building from an approved design now uses exactly the approved files, and a missing approved file stops the build with a clear message.
- Messages sent while an agent is busy wait their turn, and a refused message stays in its own thread to retry.
- Composer drafts stay with the thread they were written in.
- Automations deliver each result once, even if CubiQ quits mid-run, and results that need a look come back in the Message Center after a restart.
- The notification bell stays in sync across projects and reloads.
- Terminals and dev servers keep working after an old process exits.
- Creator app checks use read-only connector calls and confirm an app recovers after Retry.
- Agents get shorter, more precise tool descriptions and Code Mode hints.
- Settings → Appearance shows CubiQ (default) when no plugin themes are installed.
- Updated dependencies.

### 🐛 Fixes

- Fixed Stop in Code Mode not stopping a running script right away, and stopped scripts changing results afterwards.
- Fixed a stopped turn affecting the next turn after Stop or a handoff.
- Fixed `run_code` breaking on OpenCode when the connection sent heartbeats.
- Fixed a withdrawn permission request being recorded as a denial.
- Fixed signed-in connectors losing their sign-in when a server briefly answered 429 or 503.
- Fixed a one-minute automation interval that showed in the preview but could not be saved.
- Fixed the browser being handed to the wrong agent, or Stop reaching the wrong turn, after a reload.
- Fixed design review missing images, `srcset` and CSS imports, and re-linting pages saved just before a turn.
- Fixed contrast on permission and question cards, and keyboard focus after closing Settings.
- Fixed a file dropped outside the composer navigating the window away.

## [0.1.3] - 2026-11-19

### Added

- One-line installers: `curl -fsSL https://raw.githubusercontent.com/cubisai/harness/main/scripts/install/install.sh | bash` on macOS and Linux, `irm https://raw.githubusercontent.com/cubisai/harness/main/scripts/install/install.ps1 | iex` on Windows
- Coding threads with Claude, Codex, OpenCode, Cursor, custom ACP agents and compatible model endpoints, with a choice of agent and model for each thread
- A changes panel for reviewing diffs, with git worktrees, commit, merge and push
- A browser and terminal inside the workspace, a Library for skills and MCP servers, memory, automations, and Creator mode apps
- Design mode: pages, app screens, mobile flows and slide decks on a live canvas, with kits, variants, comments and HTML, PNG or PDF export
- The About sheet shows these release notes, and opens on them once after an update
- When macOS blocks a project folder (Desktop, Documents, iCloud Drive…), CubiQ says which Privacy & Security switch to turn on and opens System Settings there

### Changed

- macOS builds without a Developer ID now update themselves: CubiQ downloads the release, checks its checksum and signature, and swaps the app when you restart
- The update card links to the incoming version's notes before you restart

# Local proof of concept · iteration 2

## Purpose

Exercise a real controller-oriented UI and one live addon source without waiting for CurseForge access. This is a local React/TypeScript application backed by a Node HTTP server. It supports installation into real WoW addon folders on a selected, verified local installation. It is not yet a Tauri desktop application or a public web service.

Use `npm ci && npm run dev`, then visit http://127.0.0.1:4173. The exact host is intentional: host/origin validation protects local filesystem APIs from cross-origin requests and DNS rebinding. API calls additionally require a per-process session token. No user authentication, GitHub login, or provider key is needed. GitHub's unauthenticated limits apply; release metadata is cached in memory for 15 minutes.

## Interface and controls

Discover, My addons, Activity, and Settings share one WoW version dropdown. Selection controls the displayed library, compatibility checks, and target sandbox. No separate windows are required.

| Input | Behavior |
| --- | --- |
| Arrow keys | Move between visible actionable controls by direction, outside text inputs |
| Tab / Shift+Tab | Sequential focus, contained within an open modal |
| Enter / Space | Activate focused buttons using normal browser semantics |
| Escape | Close keyboard/dialog, otherwise return to My addons |
| Standard gamepad D-pad / left stick | Directional focus with deadzone and repeat delay |
| Gamepad A / B | Select / back |
| Gamepad LB / RB | Switch screens when no modal is open |
| Gamepad Y | Check/update eligible packages for the selected variant |
| Keyboard icon beside search/path | Open an on-screen keyboard |

Gamepad support uses the browser's standard mapping. Some controllers require pressing a button before the browser exposes them. Nonstandard mappings are detected but not interpreted. Native adapters, controller-specific glyphs, Steam Input double-event suppression, and Steam Deck Gaming Mode testing are future work. Browser testing verifies keyboard actions, not physical gamepad behavior.

## Live data and compatibility

The curated catalog is in `server/catalog.ts`. The active provider implements `AddonProvider` in `server/providers.ts`. The provider returns normalized release information; compatibility selection is shared between client and server. Server-side validation is authoritative for installation.

Latest releases are fetched from GitHub's official API. `release.json`, if supplied by the author as a release asset, maps package filenames to supported flavors. Missing metadata or a missing flavor disables installation rather than treating a generic ZIP as Retail. This initial version checks the latest stable upstream release only: it does not search older releases for another variant. Real destinations additionally check the interface version derived from the installed Battle.net build.

BigWigs, WeakAuras, and AdvancedInterfaceOptions are initial discovery entries, not an endorsement or guarantee of support for every variant. Available versions change upstream. No addon archives are mirrored or committed to this repo. Remote release notes are rendered as text, never executable HTML.

CurseForge is a planned primary provider if API access is approved. There is no working CurseForge adapter, key, scraper, or fallback CDN guessing.

## Real WoW installations

Common roots are scanned on startup. Choose an installation under My addons → WoW installations → Use this installation. The selected target is shown above the addon list; other versions retain sandbox mode until selected. Choices persist across restarts and managed records are isolated by canonical installation path and variant. Selecting a target creates missing `Interface/AddOns` directories.

Battle.net `.build.info` supplies the active product and version. A fresh installation can be discovered without `Interface/AddOns` already existing. Real writes additionally require release metadata to declare the exact derived interface version, not just the client flavor. Publisher metadata is evidence of declared compatibility, not a guarantee that an addon will behave correctly in-game.

Real installs extract the package’s top-level addon folders into `Interface/AddOns`; they do not install executables or execute Lua. Only directories with a top-level TOC are eligible. Updates and removals touch only folders recorded in the managed package. Hashes detect manual edits and additions; modified/missing folders or unmanaged collisions stop the operation. `WTF` and other game files are preserved. Process detection refuses game writes when WoW is running or process detection is unavailable. A running game must also be closed before interrupted-write recovery.

Each real operation stages new folders on the game filesystem and journals a multi-folder replacement. Previous game folders are moved into the transaction area; the prior package remains in app storage for rollback. Failure recovery restores game folders and package state. Startup replays unfinished replacements. This is crash recovery, not a guarantee of durability against power loss or all filesystem faults. Run one server per data directory. Dependency resolution and ownership of shared folders across independently packaged addons remain future work; existing conflicting folders are rejected.

Automatic checks apply to selected destinations, including real game targets. They remain opt-in, skip pinned packages, and defer writes through the same game-process guard. No automatic updates are enabled merely by selecting a game.

## Sandbox and recovery

App metadata, downloaded package backups, and sandbox installs use `.thumbforge` by default. Real targets additionally write into their selected `Interface/AddOns` folders. `THUMBFORGE_DATA_DIR` can override that directory for isolated testing. Installs live at `sandbox/<variant>/<project>/files/`; a manifest records release identity, extracted top-level folders, and pin state. These packages are not written into `Interface/AddOns`.

Packages are size-bounded, inspected for unsafe paths/symlinks/encryption/case collisions, and checked for a packaged TOC layout before extraction. Executable file extensions are rejected. Packages are staged before replacement; the previous installed package is retained for rollback. A pending journal permits recovery if a replacement is interrupted between renames. Operations are serialized within one server process. This is an initial recovery design, not a claim of full transactional durability against power loss or filesystem faults.

Run only one server process per data directory. Sandboxes isolate projects, so actual shared-folder ownership and dependency conflicts in a real WoW installation are not solved yet. No downloaded Lua is executed by Thumbforge.

Pins prevent updates. Update-all returns per-project failures without stopping subsequent eligible updates. Automatic checks use the same update path, skip pinned packages, and run across sandbox variants while the tab remains open. Browser timer throttling can delay checks. There is no background daemon or scheduled closed-app task. Game-process detection now protects real target operations.

Removal deletes the selected sandbox package and its backup. Rollback requires a previous package created by an update; a first-time install has no previous version. Installed packages/settings persist; release cache, scan results, and activity history do not.

## Local scanning

Common platform roots and selected targets are scanned on startup; the user can also scan an absolute custom path. This is bounded discovery, not an exhaustive whole-device scan. Search is bounded to six directory levels and 2,500 visited directories. Symlink directory entries are skipped. Recognized folder names are `_forever_`, `_retail_`, `_classic_era_`, and `_classic_` (shown provisionally as Mists Classic). The latter can change with progression releases. The scan distinguishes folder-only candidates from products verified through Battle.net `.build.info`; only verified products can be selected as real destinations.

TOC files are parsed as text. Up to 500 immediate addon directories per candidate are examined, and TOCs larger than 1 MB are skipped. One representative TOC supplies display metadata; multi-folder grouping, addon adoption, fingerprint identification, and completeness warnings for every scan limit remain unfinished. No Lua or launcher files are executed.

## Validation performed

- TypeScript checking and production frontend build.
- Automated compatibility and TOC parsing checks.
- Archive tests for traversal, Windows path hazards, duplicate paths, executables, symlinks, invalid layouts, and declared expansion limits.
- Temporary-filesystem integration checks for read-only discovery and sandbox lifecycle, plus real-directory install/update/removal, multi-folder rollback, unmanaged conflicts, local edits, symlink rejection, and recovery after an injected replacement and recovery interruption.
- Live GitHub metadata and sandbox archive download through the local UI.
- Live BigWigs install through the UI into a fresh macOS WoW Forever installation; extracted addon TOCs verified on disk. In-game loading has not been tested.
- Browser checks for version switching, pinning, keyboard/modal navigation, and search.

Native Windows/Linux/macOS packaging, physical controller input, and Steam Deck runtime behavior are unverified. The browser interface can be inspected at handheld dimensions, but that does not replace real hardware testing.

## Next iteration

1. Replace the browser gamepad spike with a validated native input path; prove controller-only text/folder input and Steam Input behavior on handhelds.
2. Expand installation/build mapping, dependencies, safe adoption, and multi-provider folder ownership. Real writes are now available with conflict and modification checks.
3. Expand the curated catalog and release history handling, preserving explicit compatibility rules.
4. Add CurseForge as the primary discovery provider when approved, preserving source attribution and author distribution settings.

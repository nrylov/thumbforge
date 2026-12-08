# Local proof of concept · iteration 1

## Purpose

Exercise a real controller-oriented UI and one live addon source without waiting for CurseForge access. This is a local React/TypeScript application backed by a Node HTTP server. It is not yet a Tauri desktop application, a playable addon installer, or a public web service.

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

Latest releases are fetched from GitHub's official API. `release.json`, if supplied by the author as a release asset, maps package filenames to supported flavors. Missing metadata or a missing flavor disables installation rather than treating a generic ZIP as Retail. This initial version checks the latest stable upstream release only: it does not search older releases for another variant or validate compatibility with the exact installed game build.

BigWigs, WeakAuras, and AdvancedInterfaceOptions are initial discovery entries, not an endorsement or guarantee of support for every variant. Available versions change upstream. No addon archives are mirrored or committed to this repo. Remote release notes are rendered as text, never executable HTML.

CurseForge is a planned primary provider if API access is approved. There is no working CurseForge adapter, key, scraper, or fallback CDN guessing.

## Sandbox and recovery

All writes are confined to the app's data directory, `.thumbforge` by default. `THUMBFORGE_DATA_DIR` can override that directory for isolated testing. Installs live at `sandbox/<variant>/<project>/files/`; a manifest records release identity, extracted top-level folders, and pin state. These packages are not written into `Interface/AddOns`.

Packages are size-bounded, inspected for unsafe paths/symlinks/encryption/case collisions, and checked for a packaged TOC layout before extraction. Executable file extensions are rejected. Packages are staged before replacement; the previous installed package is retained for rollback. A pending journal permits recovery if a replacement is interrupted between renames. Operations are serialized within one server process. This is an initial recovery design, not a claim of full transactional durability against power loss or filesystem faults.

Run only one server process per data directory. Sandboxes isolate projects, so actual shared-folder ownership and dependency conflicts in a real WoW installation are not solved yet. No downloaded Lua is executed by Thumbforge.

Pins prevent updates. Update-all returns per-project failures without stopping subsequent eligible updates. Automatic checks use the same update path, skip pinned packages, and run across sandbox variants while the tab remains open. Browser timer throttling can delay checks. There is no background daemon, scheduled closed-app task, or game-process detection; these are not needed for the isolated sandbox and must precede real game-folder writes.

Removal deletes the selected sandbox package and its backup. Rollback requires a previous package created by an update; a first-time install has no previous version. Installed packages/settings persist; release cache, scan results, and activity history do not.

## Local scanning

The scan accepts an absolute path chosen by the user; suggested roots are shortcuts, not an automatic whole-device scan. Search is bounded to six directory levels and 2,500 visited directories. Symlink directory entries are skipped. Recognized folder names are `_forever_`, `_retail_`, `_classic_era_`, and `_classic_` (shown provisionally as Mists Classic). The latter can change with progression releases and is not a verified client identity. Exact game build and variant detection remain future work.

TOC files are parsed as text. Up to 500 immediate addon directories per candidate are examined, and TOCs larger than 1 MB are skipped. One representative TOC supplies display metadata; multi-folder grouping, addon adoption, fingerprint identification, and completeness warnings for every scan limit remain unfinished. No Lua or launcher files are executed.

## Validation performed

- TypeScript checking and production frontend build.
- Automated compatibility and TOC parsing checks.
- Archive tests for traversal, Windows path hazards, duplicate paths, executables, symlinks, invalid layouts, and declared expansion limits.
- Temporary-filesystem integration checks for read-only discovery and install → pin → update → rollback → recovery → removal.
- Live GitHub metadata and sandbox archive download through the local UI.
- Browser checks for version switching, pinning, keyboard/modal navigation, and search.

Native Windows/Linux/macOS packaging, physical controller input, and Steam Deck runtime behavior are unverified. The browser interface can be inspected at handheld dimensions, but that does not replace real hardware testing.

## Next iteration

1. Replace the browser gamepad spike with a validated native input path; prove controller-only text/folder input and Steam Input behavior on handhelds.
2. Improve real installation/build identity, dependencies, safe adoption, and shared-folder ownership before permitting game writes.
3. Expand the curated catalog and release history handling, preserving explicit compatibility rules.
4. Add CurseForge as the primary discovery provider when approved, preserving source attribution and author distribution settings.

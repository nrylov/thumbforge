# Local proof of concept · iteration 4

## Purpose

Exercise controller-oriented navigation, live GitHub repository search, and real WoW addon management. The proof of concept runs in the browser, with React/TypeScript and a loopback-only Node server. It can install addons into a selected, verified local WoW installation and supports ControllerForever through CurseForge’s official known-project API.

Use `npm ci && npm run dev`, then visit `http://127.0.0.1:4173`. Host and origin checks protect local filesystem APIs from cross-origin requests and DNS rebinding. Local API calls also require a per-process session token. GitHub uses its unauthenticated rate limits. For CurseForge, system `curl` and an authorized API key are required. Go to **Settings → Addon sources → Connect for this session**, or set `CURSEFORGE_API_KEY` in the server environment at startup. **Disconnect** clears the active key and cache. Thumbforge keeps credentials in backend memory and never saves them to disk or returns them to the browser.

## Interface and controls

Discover, My addons, Activity, and Settings share one WoW version dropdown. Selection controls the displayed library, compatibility checks, and real or sandbox destination. Discover and My addons default to **Rows** and share a browser-saved **Rows/Grid** preference. They offer source and category filters, sorting, and a cache-bypassing release refresh. My addons filters installed addons locally, shows installed versions, and flags local modifications. Addon details show the available release, rollback availability, and a per-addon automatic-update switch.

| Input | Behavior |
| --- | --- |
| Arrow keys | Move between visible actionable controls by direction, outside text inputs |
| Tab / Shift+Tab | Sequential focus, contained within an open modal |
| Enter / Space | Activate focused buttons using normal browser semantics |
| Enter in Discover search | Submit a GitHub search |
| Escape | Close keyboard/dialog, otherwise return to My addons |
| Standard gamepad D-pad / left stick | Directional focus with deadzone and repeat delay |
| Gamepad A / B | Select / back |
| Gamepad LB / RB | Switch screens when no modal is open |
| Gamepad Y | Check/update eligible packages for the selected variant |
| Keyboard icon beside search/path | Open an on-screen keyboard |

Gamepad support uses the browser's standard mapping. Some controllers require pressing a button before the browser exposes them. Nonstandard mappings are detected but not interpreted. Native adapters, controller-specific glyphs, Steam Input double-event suppression, and Steam Deck Gaming Mode testing are future work. Browser testing verifies keyboard actions, not physical gamepad behavior.

## Live data and compatibility

The local startup API returns the four starter entries defined in `server/catalog.ts` and any installed community addons. The GitHub and CurseForge adapters return normalized release information. The client displays compatibility and the server enforces it on installation. Release metadata is cached in memory for 15 minutes. Refresh bypasses that cache.

Discover searches public GitHub repositories when the user chooses **Search** or presses **Enter**. Use addon keywords, an exact `owner/repo`, or an HTTPS GitHub repository URL. Keyword search looks for WoW-related Lua repositories and returns up to 10 results per page over 10 pages. The server caches search results for five minutes. The UI discards stale responses and distinguishes no matches, partial results, and request errors. The CurseForge source filter shows known projects locally.

Use **Check release** on a community GitHub result to look up the latest stable release. A repository match gives no assurance that a packaged addon is available. GitHub releases require publisher-supplied `release.json` metadata matching the package and client flavor. The CurseForge adapter retrieves ControllerForever by known project ID `1715514` and maps publisher game-version-type metadata and version numbers to client flavors and interfaces. Both sources require the exact interface version derived from the installed Battle.net build for real destinations. The prototype checks the selected latest stable release. Selecting **Install** on a community result saves the source record locally so it remains available for updates after restart.

ControllerForever is featured in Discover. Its details link to the author’s project and prompt the user to enable WoW Forever’s built-in Gamepad UI. BigWigs, WeakAuras, and AdvancedInterfaceOptions are also in the starter collection. Compatibility and availability depend on upstream releases. Addon archives stay upstream and remote release notes render as text.

Full CurseForge search returns HTTP 403 with the current access and is pending approval. Known-project metadata and downloads work through authorized API requests. The adapter passes credentials to system `curl` through stdin headers, checks HTTPS redirect destinations against an allowlist, and requires a matching publisher SHA-1 checksum for downloads. Required external dependencies declared by CurseForge are shown in the details and block installation or update. [Provider details](providers.md)

## Real WoW installations

Common roots are scanned on startup. Choose an installation under My addons → WoW installations → Use this installation. The selected target is shown above the addon list; other versions retain sandbox mode until selected. Choices persist across restarts and managed records are isolated by canonical installation path and variant. Selecting a target creates missing `Interface/AddOns` directories.

Battle.net `.build.info` supplies the active product and version. A fresh installation can be discovered without `Interface/AddOns` already existing. Real writes additionally require release metadata to declare the exact derived interface version, not just the client flavor. Publisher metadata is evidence of declared compatibility, not a guarantee that an addon will behave correctly in-game.

Real installs extract the package’s top-level addon folders into `Interface/AddOns`; they do not install executables or execute Lua. Only directories with a top-level TOC are eligible. Updates and removals touch only folders recorded in the managed package. Hashes detect manual edits and additions; modified/missing folders or unmanaged collisions stop the operation. `WTF` and other game files are preserved. Process detection refuses game writes when WoW is running or process detection is unavailable. A running game must also be closed before interrupted-write recovery.

Each real operation stages new folders on the game filesystem and journals a multi-folder replacement. Previous game folders are moved into the transaction area; the prior package remains in app storage for rollback. Failure recovery restores game folders and package state. Startup replays unfinished replacements. This is crash recovery, not a guarantee of durability against power loss or all filesystem faults. Run one server per data directory. Dependency resolution and ownership of shared folders across independently packaged addons remain future work; existing conflicting folders are rejected.

Automatic checks apply to selected destinations, including real game targets. They require global opt-in, honor per-addon opt-outs and pins, and defer writes through the same game-process guard.

## Sandbox and recovery

App metadata, downloaded package backups, and sandbox installs use `.thumbforge` by default. Real targets additionally write into their selected `Interface/AddOns` folders. `THUMBFORGE_DATA_DIR` can override that directory for isolated testing. Installs live at `sandbox/<variant>/<project>/files/`; a manifest records release identity, extracted top-level folders, and pin state. These packages are not written into `Interface/AddOns`.

Packages are size-bounded, inspected for unsafe paths/symlinks/encryption/case collisions, and checked for a packaged TOC layout before extraction. Executable file extensions are rejected. Packages are staged before replacement; the previous installed package is retained for rollback. A pending journal permits recovery if a replacement is interrupted between renames. Operations are serialized within one server process. This is an initial recovery design, not a claim of full transactional durability against power loss or filesystem faults.

Run only one server process per data directory. Sandboxes isolate projects, so actual shared-folder ownership and dependency conflicts in a real WoW installation are not solved yet. No downloaded Lua is executed by Thumbforge.

Pins prevent updates. Update-all returns per-project failures without stopping subsequent eligible updates. Automatic checks use the same update path and run approximately every 15 minutes across variants while the tab remains open. Browser timer throttling can delay checks.

Removal deletes the selected sandbox package and its backup. Rollback is disabled until an update leaves a retained previous package, and when managed files are flagged as modified. Installed packages, settings, and the latest 100 activity entries persist. Release cache and scan results are rebuilt after restart.

## Local scanning

Common platform roots and selected targets are scanned on startup; the user can also scan an absolute custom path. This is bounded discovery, not an exhaustive whole-device scan. Search is bounded to six directory levels and 2,500 visited directories. Symlink directory entries are skipped. Recognized folder names are `_forever_`, `_retail_`, `_classic_era_`, and `_classic_` (shown provisionally as Mists Classic). The latter can change with progression releases. The scan distinguishes folder-only candidates from products verified through Battle.net `.build.info`; only verified products can be selected as real destinations.

TOC files are parsed as text. Up to 500 immediate addon directories per candidate are examined, and TOCs larger than 1 MB are skipped. One representative TOC supplies display metadata; multi-folder grouping, addon adoption, fingerprint identification, and completeness warnings for every scan limit remain unfinished. No Lua or launcher files are executed.

## Validation performed

- TypeScript checking and production frontend build.
- Automated compatibility and TOC parsing checks.
- Archive tests for traversal, Windows path hazards, duplicate paths, executables, symlinks, invalid layouts, and declared expansion limits.
- Temporary-filesystem integration checks for read-only discovery and sandbox lifecycle, plus real-directory install/update/removal, multi-folder rollback, unmanaged conflicts, local edits, symlink rejection, and recovery after an injected replacement and recovery interruption.
- Live GitHub metadata and sandbox archive download through the local UI.
- Live BigWigs install through the UI into a fresh macOS WoW Forever installation, with extracted addon TOCs verified on disk. The UI also downloaded and verified ControllerForever 3.9.65 from CurseForge and installed it alongside BigWigs on WoW Forever 1.60.1.71309. In-game loading is unverified.
- Browser checks for version switching, pinning, keyboard/modal navigation, and search.

Native packaging, physical controller input, and Steam Deck runtime behavior remain unverified. After macOS UI and core validation, the next hardware target is the ROG Xbox Ally X on Windows.

## Next iteration

1. Validate controller-only text and folder input on the ROG Xbox Ally X and Steam Deck, then decide the native input and packaging path.
2. Expand installation and build mapping, automatic dependency resolution, unmanaged-addon adoption, and shared-folder ownership checks.
3. Expand discovery coverage, add beta and alpha release channels, and implement manual ZIP import with compatibility checks.
4. Add full CurseForge catalog discovery after approval, preserving source attribution and author distribution settings.

## Download records and local browser experiment

Validated downloads now have metadata-only records in `.thumbforge/download-history.json`, capped at 200 entries. Each records source, project/release ID, version, filename, variant, selected destination, actual byte size, download time, and a SHA-256 digest. A download is not an installed addon; the installed-package manifests remain authoritative for updates and removal. Package limits are 128 MiB compressed, 128 MiB per extracted file, and 512 MiB total extraction.

A separate, local-only browser companion is being tested outside the tracked repository. It uses an ordinary headed browser with Show/Hide controls, pauses and brings the window forward for human verification, and records completed browser downloads separately. It does not solve or bypass CAPTCHAs. Its public-page parser and browser download flow pass local fixtures; live CurseForge search returned ten Questie results with the browser minimized. A live ControllerForever 3.9.65 download also succeeded through the rendered manual-download choice: a 15,054,402-byte ZIP was saved with project ID 1715514, file ID 10042850, and its SHA-256 digest in persistent history. The browser remained minimized without pending verification. This companion is not the shared app’s active catalog provider.

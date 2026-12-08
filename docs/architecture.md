# Architecture proposal

Status: long-term proposal; prove controller reliability before committing to the desktop shell.

The local proof of concept uses React/TypeScript plus a loopback-only Node server. It implements live GitHub repository search, a known-project CurseForge adapter, publisher compatibility checks, read-only scans, verified Battle.net installation selection, and sandbox and real AddOns transactions with hash-based modification checks and recovery journals. It also persists destination preferences, per-addon update policy, and the latest 100 activity entries. Rust, Tauri, SQLite, and native input are desktop proposals. [Prototype scope](proof-of-concept.md)

## Stack

Rust owns installation discovery, filesystem access, archive validation, provider networking, update jobs, and persistence. A Tauri desktop shell hosts React/TypeScript for accessible UI and a shared explicit focus/navigation model. SQLite holds installations, source identities, owned folders, release/channel policies, jobs, and recovery journals.

Tauri supplies platform-specific packaging tooling: https://v2.tauri.app/distribute/ . This does not guarantee that every CPU, distro, webview, controller, or Gaming Mode combination works. Build on native OS runners and publish only targets tested successfully. App signing/notarization and application self-updates are separate from addon updates.

A native gamepad adapter feeds semantic actions (move, confirm, back, tab, menu) into the same command layer used by keyboard and pointer input. Evaluate SDL or another maintained native input library in the spike. Do not rely exclusively on webview Gamepad API support. Verify Linux device permissions, Steam Input, Wayland/X11, and Steam Gaming Mode behavior. A controller stack that fails these gates requires revisiting the shell choice.

## Boundaries

- `desktop`: shell lifecycle, narrow validated IPC, capabilities, and accessibility integration.
- `ui`: screens, reusable controls, focus scopes, input prompts, and job state rendering.
- `core`: installation and addon models, policy resolution, update planning, and recovery.
- `games/wow`: client discovery, TOC parsing, variant mapping, and folder conventions.
- `providers`: independent adapters for search/details/releases/download resolution/identification. Providers declare capabilities and unavailable reasons.
- `platform`: paths, process detection, input, credential storage, and power events.

These are intended module boundaries, not existing directories or implemented interfaces.

## Identity and compatibility

An installation has a canonical root, game ID, variant, detected build/interface versions, and platform/prefix context. A managed addon is identified by installation plus provider plus provider project ID, and records release ID, channel, content hashes, folder ownership, and policy overrides. Display versions are informational, not ordering keys.

Release selection intersects game, variant, supported build/interface metadata, channel, pins, and dependencies. Unknown compatibility prompts for review rather than silently choosing another flavor. Source switching is explicit and must revalidate package ownership; similarly named projects are not automatically equivalent.

Provider identities remain namespaced. Deduplication requires trusted author/project links, not fuzzy titles. Fingerprints and TOC IDs can aid adoption but should expose confidence and conflicts.

## Transaction model

Plan → resolve dependencies → download → validate → stage → back up → journal → replace owned folders → commit database → clean up. Use an installation lock and bounded download concurrency. Multi-folder replacement is not inherently atomic; a durable journal and startup recovery must handle crashes between individual renames. Failure recovery restores backups or marks a recoverable state instead of falsely claiming success.

Validate canonical paths before writes and guard against path races. Track ownership per folder to avoid deleting another addon or a shared dependency. Enforce disk space and extraction limits; honor provider checksums when present without treating legacy hashes as proof of author identity. Never execute downloaded installers, Lua, or packaging hooks.

## Initial catalog

Keep stable starter catalog identities, provider project IDs, author credit, and upstream links in version control. Iteration 4 extends the four starter entries with public GitHub repository search. The loopback server caches pages for five minutes and uses GitHub repository IDs for community entries. Choosing install persists the source identity in the app data directory for later updates. The startup API includes community entries with installed packages.

Validate each selected asset using publisher metadata. Real installs require an exact match with the interface derived from the local build. Keep downloads upstream and cache release metadata in memory for 15 minutes, with an explicit manual refresh.

## Provider access and secrets

Adapters enforce rate limits, retries with jitter/Retry-After, caching, and provider-specific permissions. No scraping or guessed CDN URLs to bypass restrictions. Downloads go directly to approved URLs where permitted; validate schemes and redirects. Keep remote HTML away from privileged shell APIs.

For the prototype, a user connects an authorized CurseForge key in Settings for the server session or supplies `CURSEFORGE_API_KEY` in the server environment at startup. The local backend keeps the key in memory and passes it through system `curl` stdin headers. It checks HTTPS hosts on requests and redirects and requires a matching publisher SHA-1 checksum on downloads. Credentials stay out of files, frontend bundles, and logs. Full catalog search currently returns HTTP 403. Confirm the approved credential model before distribution. A hosted backend would add privacy, abuse prevention, and operating costs.

## Target matrix

| Target | Priority | Verification gate |
| --- | --- | --- |
| Windows x86_64 | First release | Handheld and desktop, native installer, real controller |
| Linux x86_64 | First release | Steam Deck Gaming/Desktop Modes and representative Linux distro |
| macOS arm64/x86_64 | Follow-up | Native/universal packaging, WoW discovery, controller, signing/notarization |
| Linux arm64 | Follow-up | Native build plus real-device runtime and dependency validation |
| Windows arm64 | Follow-up | Toolchain/webview/input support and real-device runtime |

The prototype’s first live install target is macOS WoW Forever. Windows hardware validation on the ROG Xbox Ally X follows macOS UI and core validation.

App CPU support does not imply that WoW runs natively on that CPU. Do not advertise untested architectures. Consider AppImage and distro packages first; evaluate Flatpak separately because sandboxed access to external games, Wine prefixes, and input devices affects UX.

## Validation strategy

Unit-test compatibility selection, policy precedence, archive validation, TOC parsing, folder ownership, and update recovery. Integration-test provider contracts with sanitized fixtures and opt-in live checks. Use temporary game trees for installation tests; never modify a developer's live addons as a test. Test controller flows, accessibility, and performance on real devices in addition to UI automation. CI packaging follows a working vertical slice; no placeholder workflow should imply shipping builds exist.

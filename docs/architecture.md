# Architecture proposal

Status: long-term proposal; prove controller reliability before committing to the desktop shell.

The current [local proof of concept](proof-of-concept.md) uses React/TypeScript plus a loopback-only Node server. It implements a GitHub provider interface, publisher-metadata compatibility checks, read-only scans, verified Battle.net installation selection, and sandbox/real AddOns folder package management with hash-based modification checks and recovery. Rust, Tauri, SQLite, native input, and real-game transactions below remain proposed.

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

Start with reviewed catalog metadata in version control: stable catalog identity, GitHub owner/repository, author credit and links, supported client variants, and release-asset matching rules. Do not treat the catalog as proof that a newly published release is compatible; validate each selected asset. Keep downloads upstream and cache metadata with rate-limit-aware refreshes. No CurseForge backend or credentials are required for the initial release.

## Provider access and secrets

Adapters enforce rate limits, retries with jitter/Retry-After, caching, and provider-specific permissions. No scraping or guessed CDN URLs to bypass restrictions. Downloads go directly to approved URLs where permitted; validate schemes and redirects. Keep remote HTML away from privileged shell APIs.

An embedded desktop API key cannot be kept secret. Decide credential architecture only after provider approval: an authorized rate-limited backend may be needed; user-supplied keys are an option only when explicitly permitted. Do not commit keys, place them in frontend bundles, or log them. A backend adds hosting, privacy, abuse, and operational costs and is not assumed to exist.

## Target matrix

| Target | Priority | Verification gate |
| --- | --- | --- |
| Windows x86_64 | First release | Handheld and desktop, native installer, real controller |
| Linux x86_64 | First release | Steam Deck Gaming/Desktop Modes and representative Linux distro |
| macOS arm64/x86_64 | Follow-up | Native/universal packaging, WoW discovery, controller, signing/notarization |
| Linux arm64 | Follow-up | Native build plus real-device runtime and dependency validation |
| Windows arm64 | Follow-up | Toolchain/webview/input support and real-device runtime |

App CPU support does not imply that WoW runs natively on that CPU. Do not advertise untested architectures. Consider AppImage and distro packages first; evaluate Flatpak separately because sandboxed access to external games, Wine prefixes, and input devices affects UX.

## Validation strategy

Unit-test compatibility selection, policy precedence, archive validation, TOC parsing, folder ownership, and update recovery. Integration-test provider contracts with sanitized fixtures and opt-in live checks. Use temporary game trees for installation tests; never modify a developer's live addons as a test. Test controller flows, accessibility, and performance on real devices in addition to UI automation. CI packaging follows a working vertical slice; no placeholder workflow should imply shipping builds exist.

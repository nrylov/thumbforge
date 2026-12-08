# Product requirements

## Audience and goals

Handheld users on SteamOS and other Linux gaming distributions, Windows handhelds, and desktop players using controllers, keyboards, mice, or touch. WoW is the first game; game-specific behavior must remain separable so additional games can be added later.

The initial parity target is discovery, install, import, update, uninstall, release-channel selection, version pinning, dependencies, changelogs, and automatic update settings for WoW addons. Cloud sync, modpacks, social features, advertising integrations, and support for other games require separate scope decisions.

Iteration 4 adds live public GitHub repository search to the starter collection and core management flows. Discover and My addons default to rows and share a saved grid option. Full CurseForge search, automatic dependency resolution, beta and alpha release channels, manual ZIP import, and unmanaged-addon adoption remain open. Native packaging and physical controller validation are also pending. [Prototype scope](proof-of-concept.md)

Use one game-version dropdown to switch the visible addon list and compatible discovery results, like CurseForge. “Separate libraries” means separate installation state behind this shared selector, not separate apps or windows.

## Main screens

1. **Library:** detected games and installations, client variant, location, last scan, and missing/offline drive states. First run offers a fast scan and manual selection; an expanded scan lets the user choose drives/folders and cancel.
2. **My addons:** current installation picker, search/filter/sort, update count, prominent Update all, and rows with installed/available versions, source, compatibility, and update state.
3. **Discover:** provider-aware search, categories, compatibility and channel filters, pagination, and clear unavailable-provider states. Distinguish empty results from a failed request.
4. **Addon details:** description, author, source, compatibility, release history/changelog, dependencies, install/update/remove, pin, and auto-update override. Sanitize remote content.
5. **Activity:** download queue, progress, per-addon results, retry/cancel where safe, and rollback history.
6. **Settings:** installations, provider access, input prompts, text scale, reduced motion, updates, backups, storage, and diagnostics.

Keep the active installation and client variant visible during browsing and confirmation. Never install a Retail file into another variant simply because it is newer.

## Controller interaction contract

- D-pad/left stick moves focus; confirm activates; back closes the current overlay or returns one level; bumpers switch major views. Actual glyphs follow the detected controller and can be overridden.
- A contextual footer shows available actions. Commands also have visible buttons; shortcuts do not hide functionality.
- Focus is always visible, restored after dialogs, and preserved when lists refresh. Virtualized lists must bring the focused item into view. No focus traps except intentional modal containment.
- Destructive actions use explicit confirmation and a safe initial selection. Bulk updates show the target installation and results per addon.
- Use large readable rows/cards, generous spacing, high contrast, and a distinctive focus outline at 1280×800 and 1280×720. Target 48 logical-pixel controls, adjustable text, and scrolling without tiny scrollbar manipulation.
- Search and folder selection must work without a physical keyboard. Validate Steam's keyboard and provide an in-app fallback if unavailable. Include an accessible folder picker/recent roots.
- Connect/disconnect controllers without losing state. Filter stick drift with deadzones and controlled repeat. Prevent double actions when Steam Input maps a gamepad to keyboard input.
- Keyboard traversal, screen-reader labels, pointer hover, and touch have equal access. Input changes may update prompts but must not rearrange content or steal focus.

Visual direction: restrained dark surfaces, clear typography, a single accent, calm motion, and artwork used sparingly. Desktop layouts can expose more information while keeping the same navigation structure.

## Installations and existing addons

Use bounded platform-specific discovery before optional user-selected deep scans. Include Battle.net locations, custom roots, Steam libraries, Proton compatdata, Lutris/Bottles/Wine prefixes, external drives, and macOS installations. Deduplicate canonical paths and report inaccessible paths without requiring administrator privileges.

Treat each install and client variant independently. Use local build metadata and publisher release metadata to verify compatibility. The prototype has validated the mapping for macOS WoW Forever `1.60.1.71309`. Additional builds and platforms require their own validation.

Scan TOC metadata as data, never execute Lua. Group package folders, embedded libraries, and dependencies correctly. Match through provider identifiers/fingerprints where supported; ambiguous or modified addons remain unmanaged until the user reviews them.

## Update policy and safety

- Manual updates are available per addon and across eligible addons in the active installation.
- Automatic updates are opt-in globally/per installation with per-addon overrides; pinning wins. Default to stable releases.
- Initially auto-update only while the app is running; closed-app scheduling requires an explicit later background service design.
- Pause writes while the game runs, or defer when process detection is uncertain. Resume/suspend and network recovery must not duplicate jobs.
- Stage and validate downloads, resolve dependencies, check ownership conflicts, back up owned folders, commit changes with a recovery journal, and retain a rollback option.
- Preserve WTF/SavedVariables and user settings. Uninstall removes owned addon folders only; deleting settings is a distinct future action.
- Reject archive traversal, symlink escapes, malicious links, excessive extraction sizes, and writes beyond approved installation roots.
- An addon may be installed, unmanaged, pinned, modified, incompatible, blocked by source, or failed. Explain each state and recovery action.

## Release acceptance

On a Windows handheld and Steam Deck in Gaming Mode, a player can discover/select an installation, adopt an existing addon, search a live provider, install a compatible package, update one/all, opt into updates, inspect failure details, roll back, and uninstall using only a controller. Repeat core flows with keyboard/mouse. Confirm no settings loss after interrupted writes, game-running deferral, and suspend/resume.

The first Windows handheld test target is the ROG Xbox Ally X, following macOS UI and core validation.

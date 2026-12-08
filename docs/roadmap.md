# Roadmap

Iteration 4 adds live GitHub repository search, per-result release checks, and a saved Rows/Grid preference. My addons filters installed packages locally. The prototype also supports experimental browser gamepad navigation, read-only scanning, and sandbox and real-game addon management. ControllerForever 3.9.65 installed alongside BigWigs on macOS WoW Forever 1.60.1.71309. After macOS UI and core validation, the next hardware target is Windows on the ROG Xbox Ally X. [Prototype scope and validation](proof-of-concept.md)

## 0. Foundations and access

- Confirm working name, select open-source license, and document supported targets.
- Keep curated GitHub releases and the ControllerForever known-project integration available while full CurseForge catalog access awaits approval. Confirm distribution terms for each provider.
- Test a Rust/Tauri shell with native controller events on Steam Deck Gaming Mode and Windows handheld hardware.
- Prove focus navigation, button prompts, text entry, folder selection, connect/disconnect, and keyboard/mouse coexistence.

Exit: controller-only navigation and input work reliably on both priority platforms; record limitations and decide the stack based on evidence.

## 1. Read-only local library

- Implement bounded scans, manual roots, Wine/Proton prefix discovery, and client identification.
- Parse TOCs safely, group addon folders, and show existing unmanaged addons.
- Build Library and My addons screens with readable handheld and desktop layouts.

Exit: representative fixtures plus real installations validate distinct client variants, custom paths, inaccessible folders, and removable drives. No game files are changed.

## 2. One complete provider path

- Resolve explicit GitHub packaged releases with verified compatibility.
- Implement download staging, archive checks, ownership, backups, journaling, and recovery.
- Install, identify, update, remove, and roll back a real package.

Exit: interrupted and malicious archives cannot escape the target or damage existing unrelated addons; recovery restores consistent state. Every flow works by controller.

## 3. Discover and manage

- Improve relevance and coverage in the live GitHub repository search, and expand source and category filters, sorting, and release details. Preserve author attribution, compatibility checks, and upstream links.
- Add full CurseForge catalog search after approval. Integrate additional authorized providers with distinct availability states.
- Add beta and alpha release channels, automatic dependency resolution, manual ZIP import, and unmanaged-addon adoption. The current CurseForge adapter blocks files with required external dependencies.
- Extend source conflict handling for a growing catalog while preserving individual and bulk updates, pins, and local modification warnings.

Exit: compatible releases are selected correctly across supported WoW variants; blocked downloads and ambiguous adoption have clear resolution paths.

## 4. Automatic updates and polish

- Extend the existing global opt-in, per-addon opt-out, and pin rules to desktop lifecycle events.
- Verify game-running deferral, offline operation, retries, suspend/resume, and persistent activity on target hardware.
- Audit accessibility, text scaling, focus restoration, input glyphs, performance, and power use.

Exit: successful acceptance flows from product.md on real handhelds and desktop input methods; no settings loss or duplicate writes during recovery.

## 5. Distribution

- Build Windows/Linux x86_64 packages with native CI runners and documented dependencies.
- Establish signing, release verification, safe app self-update design, and support diagnostics.
- Add macOS and ARM targets after native runtime/input/package validation.
- Publish a measured provider/variant/platform support matrix and known limitations.

Exit: installable packages pass clean-machine smoke tests; advertise only verified targets. Feature parity is assessed against an explicit WoW management checklist, not CurseForge's entire product suite.

## Decisions still needed

- Open-source license and contributor policy.
- GitHub rate-limit/cache strategy and optional authentication; provider-specific access and author-support obligations for later integrations.
- Real hardware test coverage and minimum OS versions.
- UI/input stack after the controller spike.
- Closed-app scheduling and later game support, after the initial release.

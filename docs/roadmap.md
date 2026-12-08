# Roadmap

A [local proof of concept](proof-of-concept.md) now implements the initial UI, experimental browser gamepad navigation, curated GitHub catalog, read-only scan, and sandbox plus real-game install/update/pin/rollback/automatic checks. macOS WoW Forever is the first live installation target. Milestones below describe the full desktop product; native input, broad cross-platform game integration, and distributable installers remain unfinished.

## 0. Foundations and access

- Confirm working name, select open-source license, and document supported targets.
- Define a curated GitHub addon catalog and investigate other providers' integration conditions. CurseForge approval is not a launch requirement.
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

- Ship searchable curated GitHub catalog entries with author attribution, verified release-asset selection, supported variants, and upstream links.
- Integrate additional approved providers and per-provider availability states as access permits.
- Add search/filter/sort, details/changelogs, release channels, dependencies, and existing-addon adoption.
- Support update one/all, pinning, modified-file warnings, and source conflict handling.

Exit: compatible releases are selected correctly across supported WoW variants; blocked downloads and ambiguous adoption have clear resolution paths.

## 4. Automatic updates and polish

- Add opt-in while-running update policies with per-addon overrides and pinned-version protection.
- Handle game-running deferral, offline operation, retries, suspend/resume, and activity history.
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

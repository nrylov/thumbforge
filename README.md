# Thumbforge

**Your addons. Within reach.**

[Project website](https://nrylov.github.io/thumbforge/)

A planned controller-first addon manager for handhelds and desktops, starting with World of Warcraft. Built for comfortable gamepad navigation, with equally capable keyboard, mouse, and touch interaction.

> Project inception: requirements and research only. No application, installers, or working provider integrations exist yet. Thumbforge is a working name; similar names exist and trademark/domain clearance has not been performed.

## Product direction

- Discover local game installations, including Steam/Proton and Wine prefixes, with manual folder selection as a fallback.
- Keep separate libraries for WoW Forever, Retail, Classic Era, and progression/other supported client variants.
- Discover compatible addons through approved providers; install, update individually or together, pin versions, and opt into automatic updates.
- Import existing addons without silently replacing local modifications; track dependencies and multi-folder packages.
- Use every core flow with a controller: predictable focus, readable handheld layouts, contextual button prompts, and no hover-only controls.
- Target Windows and Linux first; macOS next. Validate each operating system and CPU architecture independently.

Catalog coverage depends on provider access and author distribution permissions. “All addons” is a goal for discovery breadth, not a promise of universal download access. Feature parity refers initially to WoW addon management, not every game or service in CurseForge.

## Provider strategy

Start independently of CurseForge approval: use author-packaged GitHub releases and a curated searchable catalog, plus manual ZIP import. GitHub integration may use its public API; this is independence from the CurseForge API, not from all APIs. Add other providers after verifying access requirements. CurseForge is an optional later integration, not a launch dependency. CurseForge-exclusive addons may require manual downloads and may not support automatic updates.

## Project documents

- [Product requirements and controller UX](docs/product.md)
- [Architecture and platform proposal](docs/architecture.md)
- [Provider research and API access](docs/providers.md)
- [Implementation roadmap](docs/roadmap.md)

## Development

No toolchain is required to read this repository. The proposed implementation is a Rust core with a Tauri desktop shell and React/TypeScript UI, subject to a native controller proof of concept on real handheld hardware. No stack dependencies have been installed yet.

The next milestone is a controller navigation spike followed by read-only WoW installation and addon discovery. See the roadmap for acceptance criteria.

## License

License selection is pending. This repository does not yet grant an open-source license. The intent is to choose one before accepting external code contributions or publishing application code. Third-party addons retain their respective licenses and distribution permissions.

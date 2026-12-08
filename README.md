# Thumbforge

**Your addons. Within reach.**

[Project website](https://nrylov.github.io/thumbforge/)

A controller-first addon manager for handhelds and desktops, starting with World of Warcraft. This repository now contains a **runnable local proof of concept**, built with React/TypeScript and a loopback-only Node server. It uses live GitHub releases and makes no CurseForge API requests.

## Run the prototype

Requires Node.js 22 or newer and npm.

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:4173** (use this exact address, not `localhost`). The server binds only to your own computer. Press Ctrl+C in the terminal to stop it.

```sh
npm test       # Compatibility, archive safety, read-only scanning, sandbox lifecycle/recovery
npm run build  # Type-check and create a production frontend
npm start      # Serve the built frontend and local API
```

Do not expose this development server to a network. It is a local app prototype, not a hosted service.

## What works today

- One dropdown switches between WoW Forever, Retail, Classic Era, and Mists Classic, with a separate sandbox addon list for each.
- Search/filter a curated catalog of BigWigs, WeakAuras, and AdvancedInterfaceOptions. Fetch actual latest GitHub releases and select files only when publisher `release.json` metadata declares the selected variant.
- Download and extract real addon ZIPs into `.thumbforge/sandbox/` **instead of your game**. Packages are isolated per project and variant.
- Install, update one/all, pin/unpin, remove, and restore a retained previous sandbox version. Rolling back pins that version.
- Opt into update checks approximately every 15 minutes while the tab is open, subject to browser timer throttling. Pinned packages are skipped.
- Scan a supplied local folder for WoW installation candidates and read addon TOC metadata. Scans never modify game files; existing addons remain unmanaged.
- Navigate with keyboard, pointer, or experimental standard-mapped browser gamepads. On-screen keyboards support search and path entry.
- Preserve installed sandbox packages, pins, and auto-update preference across restarts. Activity history is session-only.

See [prototype scope and validation](docs/proof-of-concept.md) for limits and testing details. Native installers, actual game-folder writes, dependency resolution, manual ZIP import, full installation discovery, and native controller support are not implemented yet.

## Provider direction

GitHub releases and a curated searchable catalog let development proceed without CurseForge approval. **If approved, CurseForge is intended to become the primary catalog/provider**, with GitHub and other authorized sources available alongside it. Provider identities stay explicit; adding a provider must not silently replace an existing addon’s source. The implementation has a provider interface; only GitHub is active today.

Catalog coverage depends on provider access and author distribution permissions. CurseForge-exclusive addons may require manual downloads and may not support automatic updates. “All addons” is a long-term discovery goal, not a promise of universal download access.

## Product direction

Comfortable controller navigation, readable handheld layouts, automatic installation discovery, compatible downloads, individual/bulk updates, opt-in automation, backups, dependencies, and safe adoption of existing addons. Support Windows and Linux first, then validate macOS and additional architectures independently. Feature parity initially refers to WoW addon management, not every game or service in CurseForge.

The longer-term desktop proposal is a Rust core with a Tauri shell. This Node/browser prototype lets us validate UI and package behavior before committing to the native stack. Steam Deck Gaming Mode and real controller hardware still need testing.

## Project documents

- [Prototype scope, controls, and validation](docs/proof-of-concept.md)
- [Product requirements and controller UX](docs/product.md)
- [Architecture and platform proposal](docs/architecture.md)
- [Provider research and API access](docs/providers.md)
- [Implementation roadmap](docs/roadmap.md)

## License

License selection is pending. This repository does not yet grant an open-source license. Choose one before accepting external code contributions or distributing application releases. Third-party addons retain their own licenses and distribution permissions. Thumbforge remains a working name; trademark/domain clearance has not been performed.

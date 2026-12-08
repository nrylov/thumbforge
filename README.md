# Thumbforge

**Your addons. Within reach.**

[Project website](https://nrylov.github.io/thumbforge/)

A controller-first addon manager for handhelds and desktops, starting with World of Warcraft. Iteration 4 is a **runnable local proof of concept** with live GitHub discovery, compatible release installation, and ControllerForever through CurseForge. It runs in the browser with React/TypeScript and a loopback-only Node server.

## Run the prototype

Requires Node.js 22 or newer and npm. The CurseForge integration also requires system `curl`.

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

To install ControllerForever, open **Settings → Addon sources**, enter an authorized CurseForge API key, and choose **Connect for this session**. You can also provide `CURSEFORGE_API_KEY` in the server environment at startup. **Disconnect** clears the active connection. Thumbforge keeps the key in backend memory and never saves it to disk. GitHub releases work without a key.

## What works today

- One dropdown switches between WoW Forever, Retail, Classic Era, and Mists Classic, with separate managed libraries and sandbox destinations.
- Discover starts with ControllerForever (CurseForge project `1715514`), BigWigs, WeakAuras, and AdvancedInterfaceOptions. Enter addon keywords, an exact `owner/repo`, or a GitHub repository URL, then choose **Search** or press **Enter** to search public GitHub repositories. Results are paginated, and My addons filters installed addons locally.
- Choose **Check release** on a GitHub result to see whether the publisher supplies a compatible packaged release. A repository match can have no installable package for the selected client. Thumbforge saves the source when you choose to install a community result so an installed addon can be updated after restart.
- Browse and manage addons in **Rows** by default or switch to **Grid**. The browser remembers the layout. Source and category filters, sorting, and a cache-bypassing release refresh are also available.
- Automatically discover common local WoW roots and select a Battle.net-verified installation. Fresh installations without an `AddOns` folder are supported.
- Install real addon packages directly into the selected client’s `Interface/AddOns` folder. Unselected client variants retain an isolated sandbox.
- Install, update one/all, pin/unpin, remove, and restore a retained previous version. The library shows installed versions and flags locally modified files. Rollback is disabled when no previous version is retained or files are modified. Rolling back pins the restored version. Game writes require WoW to be closed and an exact publisher-declared interface match, and reject unmanaged folder conflicts or local modifications.
- Opt into automatic updates globally and exclude individual addons. Checks run approximately every 15 minutes while the tab is open, subject to browser timer throttling, and skip pinned addons.
- Scan a supplied local folder for WoW installation candidates and read addon TOC metadata. Scanning is read-only. Selecting a verified installation creates `Interface/AddOns` if needed; existing unmanaged addons are never replaced automatically.
- Navigate with keyboard, pointer, or experimental standard-mapped browser gamepads. On-screen keyboards support search and path entry.
- Preserve selected destinations, managed packages, pins, and update preferences across restarts. Activity retains the latest 100 entries on disk. Validated downloads also retain source, project/release identity, filename, destination, byte count, and SHA-256 in a separate 200-record history.
- ControllerForever 3.9.65 and BigWigs were installed into macOS WoW Forever 1.60.1.71309. In-game loading is unverified. The ControllerForever details explain how to enable WoW Forever’s built-in Gamepad UI and link to the author’s setup instructions.

Native packaging and physical controller testing, full CurseForge search, automatic dependency resolution, beta and alpha release channels, manual ZIP import, and unmanaged-addon adoption remain unfinished. [Prototype scope and validation](docs/proof-of-concept.md)

Package downloads are bounded to 128 MiB, with 128 MiB per extracted file and 512 MiB total extraction limits.

## Provider direction

GitHub is the only live search source. The CurseForge adapter supports ControllerForever through the official known-project API and blocks releases that declare required external dependencies. Full CurseForge catalog search returns HTTP 403 with the prototype’s access and awaits approval. With approved search access, CurseForge is intended to become the primary catalog provider alongside GitHub and other authorized sources. Provider identities stay explicit so an addon’s source cannot change silently.

Catalog coverage depends on provider access and author distribution permissions. CurseForge-exclusive addons may require manual downloads and may not support automatic updates. “All addons” is a long-term discovery goal, not a promise of universal download access.

## Product direction

Comfortable controller navigation, readable handheld layouts, automatic installation discovery, compatible downloads, individual/bulk updates, opt-in automation, backups, dependencies, and safe adoption of existing addons. Support Windows and Linux first, then validate macOS and additional architectures independently. Feature parity initially refers to WoW addon management, not every game or service in CurseForge.

The longer-term desktop proposal is a Rust core with a Tauri shell. The current UI and core validation runs on macOS. Windows controller and installation testing on the ROG Xbox Ally X follows, with Steam Deck Gaming Mode still to be validated.

## Project documents

- [Prototype scope, controls, and validation](docs/proof-of-concept.md)
- [Product requirements and controller UX](docs/product.md)
- [Architecture and platform proposal](docs/architecture.md)
- [Provider research and API access](docs/providers.md)
- [Implementation roadmap](docs/roadmap.md)

## License

License selection is pending. This repository does not yet grant an open-source license. Choose one before accepting external code contributions or distributing application releases. Third-party addons retain their own licenses and distribution permissions. Thumbforge remains a working name; trademark/domain clearance has not been performed.

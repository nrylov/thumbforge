# Addon provider research

Iteration 4 uses official GitHub APIs for live repository search and releases. ControllerForever uses the official known-project CurseForge integration. The other providers below are potential integration paths. Research and access status recorded December 8, 2026.

## Findings

There is no single unrestricted public catalog that guarantees discovery and downloads of every WoW addon. Alternatives combine hosting-provider integrations, catalog indexes, author-published releases, and local metadata reconciliation. A source-code repository is not necessarily an installable addon: prefer explicitly packaged release assets and never run repository build scripts.

| Source | Integration path | Coverage and open questions |
| --- | --- | --- |
| CurseForge | Official API lookup and downloads for ControllerForever, project `1715514` | Full project search returns HTTP 403 and awaits approval. Author distribution choices limit availability. Fingerprint-based adoption is unfinished. |
| GitHub | Official public repository search, exact repository lookup, and release APIs | Keyword results are repository matches. The release check requires a publisher-packaged ZIP and compatibility metadata. Public search is rate limited. |
| Wago Addons | Seek documented third-party integration/access terms | Existing managers integrate it, but this does not establish permission or commercial requirements for Thumbforge |
| WoWInterface | Investigate supported metadata/download interfaces and request terms | Existing managers support it; verify available endpoints, limits, and catalog use before implementation |
| TukUI | Investigate supported project/release API | Useful for author-hosted packages; narrow coverage and current access rules must be checked |
| Direct ZIP / local archive | Explicit user import and safe extraction | Can install without provider integration; no reliable update stream or compatibility guarantee without additional metadata |

### CurseForge

The official API supports project search, file metadata, download URLs, and fingerprint matching. Thumbforge uses provider release identifiers and compatibility metadata to select packages. [CurseForge API documentation](https://docs.curseforge.com/rest-api/)

ControllerForever metadata, changelogs, and archives resolve from its known project ID. The tested access returned HTTP 403 for full search. An authorized key can be connected or disconnected in **Settings → Addon sources** for the current server session, or supplied at startup through `CURSEFORGE_API_KEY`. Thumbforge does not write keys to disk, log them, or include them in the app bundle.

Local checks of public web search returned HTTP 403 in a direct request and a Cloudflare challenge in the browser. Jina Reader could read the public ControllerForever project page. The CurseForge search page fetched through Jina returned HTTP 200 with a “Just a moment” challenge and no results. Full search still requires approved API access. The prototype ships without a scraper adapter.

The Node adapter invokes system `curl` with default configuration disabled and passes credentials as stdin headers. It checks HTTPS URLs and redirects against explicit API and CDN host allowlists. A downloadable file must have a valid publisher SHA-1, and the downloaded archive must match it. The adapter maps the publisher’s game-version-type metadata to WoW variants and declared patch versions to interfaces. A real installation requires an exact local build-interface match. Files with required external dependencies are blocked until dependency resolution is implemented.

CurseForge's [distribution-toggle explanation](https://support.curseforge.com/support/solutions/articles/9000207877-world-of-warcraft-addons-faq-and-troubleshooting) says authors may restrict third-party access to project information and files. Thumbforge must show unavailable states honestly; an approved key is not a guarantee of catalog parity. Do not construct alternative download URLs to circumvent a missing/blocked API download.

Its [API application guide](https://support.curseforge.com/support/solutions/articles/9000208346-about-the-curseforge-api-and-how-to-apply-for-a-key) describes an application form, acceptance of developer terms, and review before key issuance. The application asks about the project and anticipated usage, including author consent and impact on infrastructure and earnings.

Prepare the application using the public repo, the product description below, estimated traffic once known, caching and rate-limit handling, and the treatment of author distribution permissions. Confirm production credential and distribution terms before shipping a desktop integration.

Suggested project description:

> Thumbforge is a controller-first desktop addon manager for handheld and desktop gaming on Windows and Linux, with macOS planned. It begins with World of Warcraft and aims to provide accessible browsing, compatible release selection, installation, and updates. It will respect author third-party distribution settings, display source attribution, cache metadata, apply rate limits, and avoid redistributing addon archives. We seek guidance on approved API authentication and distribution models for an open-source desktop application.

### How other open-source clients work

[WowUp's own provider guide](https://wowup.io/guide/get-addons/overview) documents separate Wago and CurseForge editions, alongside WowUp Hub and TukUI. It also accepts GitHub repositories with packaged addon release ZIPs and some direct links. A direct ZIP does not inherently supply an update source. This supports a multi-provider design rather than assuming one freely reusable catalog.

[instawow's repository](https://github.com/layday/instawow) describes multiple providers, a collated search catalog, reconciliation of existing addons, and GitHub packaged-release support. Its README includes historical CurseForge API migration concerns; those passages are historical context, not a substitute for current approval terms. Study designs and tests, but review licenses before reusing code or catalogs.

Wago has an [addon catalog](https://addons.wago.io/); a publicly visible listing alone does not establish API or redistribution rights. Contact the provider and verify integration conditions.

## Adopted initial integration strategy

1. Maintain live GitHub repository search, publisher release checks, and the ControllerForever known-project integration. Keep author attribution and upstream links. Download packages from upstream.
2. Expand discovery to full CurseForge search once approved. Keep GitHub and any other authorized sources available with explicit source identities and availability.
3. Investigate integration terms for Wago, WoWInterface, and TukUI. Add federated search as providers become available.
4. Measure catalog coverage by client variant, including missing sources, stale files, and blocked downloads. Manual ZIP import remains planned for packages without a supported provider.

WoW Forever’s CurseForge game-version-type ID is `88568`. The verified macOS client was `_forever_`, build `1.60.1.71309`, which derives interface `16001`. ControllerForever 3.9.65 installed successfully on that build. [Prototype validation](proof-of-concept.md)

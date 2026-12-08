# Addon provider research

Research date: December 8, 2026. Access and integration behavior must be reconfirmed before implementation. The local prototype now implements GitHub latest-release metadata and sandbox downloads. Other providers below remain potential integration paths.

## Findings

There is no single unrestricted public catalog that guarantees discovery and downloads of every WoW addon. Alternatives combine hosting-provider integrations, catalog indexes, author-published releases, and local metadata reconciliation. A source-code repository is not necessarily an installable addon: prefer explicitly packaged release assets and never run repository build scripts.

| Source | Integration path | Coverage and open questions |
| --- | --- | --- |
| CurseForge | Apply for official API access; search projects, list compatible releases, obtain download URLs, identify via fingerprints | Approval and author distribution choices limit availability; confirm exact permitted client/backend credential model |
| GitHub | Official release APIs and author-packaged ZIP assets | Useful first vertical slice; no authoritative universal WoW catalog, release flavor tagging varies, authentication/rate limits need handling |
| Wago Addons | Seek documented third-party integration/access terms | Existing managers integrate it, but this does not establish permission or commercial requirements for Thumbforge |
| WoWInterface | Investigate supported metadata/download interfaces and request terms | Existing managers support it; verify available endpoints, limits, and catalog use before implementation |
| TukUI | Investigate supported project/release API | Useful for author-hosted packages; narrow coverage and current access rules must be checked |
| Direct ZIP / local archive | Explicit user import and safe extraction | Can install without provider integration; no reliable update stream or compatibility guarantee without additional metadata |

### CurseForge

The official [API documentation](https://docs.curseforge.com/rest-api/) exposes the primitives needed for a manager: project search, file metadata, file download URLs, and fingerprint matching. Use provider release identifiers and compatibility metadata rather than comparing human-readable version strings.

CurseForge's [distribution-toggle explanation](https://support.curseforge.com/support/solutions/articles/9000207877-world-of-warcraft-addons-faq-and-troubleshooting) says authors may restrict third-party access to project information and files. Thumbforge must show unavailable states honestly; an approved key is not a guarantee of catalog parity. Do not construct alternative download URLs to circumvent a missing/blocked API download.

Its [API application guide](https://support.curseforge.com/support/solutions/articles/9000208346-about-the-curseforge-api-and-how-to-apply-for-a-key) describes an application form, acceptance of developer terms, and review before key issuance. The application asks about the project and anticipated usage, including author consent and impact on infrastructure and earnings.

Prepare the application using the public repo, the product description below, estimated traffic once known, caching/rate-limiting design, and an explicit account of distribution permission handling. Inspect current terms and obtain approval before committing to a proxy, bundled credentials, or user-key flow. No application has been submitted and no API access is claimed.

Suggested project description:

> Thumbforge is a controller-first desktop addon manager for handheld and desktop gaming on Windows and Linux, with macOS planned. It begins with World of Warcraft and aims to provide accessible browsing, compatible release selection, installation, and updates. It will respect author third-party distribution settings, display source attribution, cache metadata, apply rate limits, and avoid redistributing addon archives. We seek guidance on approved API authentication and distribution models for an open-source desktop application.

### How other open-source clients work

[WowUp's own provider guide](https://wowup.io/guide/get-addons/overview) documents separate Wago and CurseForge editions, alongside WowUp Hub and TukUI. It also accepts GitHub repositories with packaged addon release ZIPs and some direct links. A direct ZIP does not inherently supply an update source. This supports a multi-provider design rather than assuming one freely reusable catalog.

[instawow's repository](https://github.com/layday/instawow) describes multiple providers, a collated search catalog, reconciliation of existing addons, and GitHub packaged-release support. Its README includes historical CurseForge API migration concerns; those passages are historical context, not a substitute for current approval terms. Study designs and tests, but review licenses before reusing code or catalogs.

Wago has an [addon catalog](https://addons.wago.io/); a publicly visible listing alone does not establish API or redistribution rights. Contact the provider and verify integration conditions.

## Adopted initial integration strategy

1. Build a real install/update vertical slice against a small explicit set of author-published GitHub release assets, with verified flavor metadata.
2. Maintain a curated searchable catalog of upstream GitHub projects. Each entry records author attribution, upstream links, supported variants, and reviewed release-asset selection rules. Download packages from upstream; do not mirror archives. Unknown compatibility remains unknown until verified.
3. Investigate Wago, WoWInterface, and TukUI supported integrations and their author-permission/revenue requirements.
4. Add search over the curated catalog, then federated search as additional providers are supported, with per-source status, attribution, and honest coverage descriptions.
5. Measure a representative addon list per client variant; document missing sources, stale files, and blocked downloads rather than claiming universal coverage.

Exact Forever provider IDs, interface/build values, and directory names remain unverified in this repository. Validate against official provider responses and real client files before encoding mappings.

CurseForge must not gate initial development. If access is approved, the intended direction is to make it the primary catalog/provider, retaining GitHub and other supported sources. Its application information above is retained for reference only. This approach still uses GitHub APIs where useful; no CurseForge key is needed. Manual imports remain available for unsupported sources, without promising automatic updates.

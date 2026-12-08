import { archiveLimits } from '../src/model.ts';
import type { Release, ReleaseAsset, CatalogEntry } from '../src/model.ts';
import { curseforgeRelease, curseforgeDownload, clearCurseforgeCache } from './curseforge.ts';
import { githubRelease, limitedFetch, clearGithubCache } from './github.ts';
export interface AddonProvider {
  id: string;
  name: string;
  latestRelease(project: string): Promise<Release>;
  download?(asset: ReleaseAsset): Promise<Uint8Array>;
}
export const githubProvider: AddonProvider = {
  id: 'github',
  name: 'GitHub Releases',
  latestRelease: githubRelease,
};
// New integrations implement this boundary. Source identity stays explicit so
// adding a primary CurseForge provider cannot silently replace a GitHub package.
export const curseforgeProvider: AddonProvider = {
  id: 'curseforge',
  name: 'CurseForge',
  latestRelease: curseforgeRelease,
  download: curseforgeDownload,
};
export const providers: ReadonlyMap<string, AddonProvider> = new Map([
  [githubProvider.id, githubProvider],
  [curseforgeProvider.id, curseforgeProvider],
]);
export async function latestRelease(providerId: string, project: string, refresh = false) {
  if (refresh) {
    if (providerId === 'github') clearGithubCache(project);
    else if (providerId === 'curseforge') clearCurseforgeCache(project);
  }
  const provider = providers.get(providerId);
  if (!provider) throw new Error('This addon source is not available.');
  return provider.latestRelease(project);
}

export async function downloadAsset(providerId: string, asset: ReleaseAsset) {
  const provider = providers.get(providerId);
  if (!provider) throw new Error('Unavailable source.');
  return provider.download
    ? provider.download(asset)
    : limitedFetch(asset.browser_download_url, archiveLimits.downloadBytes);
}

export async function latestCatalogRelease(entry: CatalogEntry, refresh = false) {
  const match =
    entry.discovered && entry.provider === 'github' ? entry.id.match(/^github-(\d+)$/) : null;
  if (match) {
    const id = Number(match[1]);
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid repository identity.');
    if (refresh) clearGithubCache(entry.repo, id);
    return githubRelease(entry.repo, id);
  }
  return latestRelease(entry.provider, entry.repo, refresh);
}

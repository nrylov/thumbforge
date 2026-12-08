import type { Release } from '../src/model.ts';
import { githubRelease } from './github.ts';
export interface AddonProvider {
  id: string;
  name: string;
  latestRelease(project: string): Promise<Release>;
}
export const githubProvider: AddonProvider = {
  id: 'github',
  name: 'GitHub Releases',
  latestRelease: githubRelease,
};
// New integrations implement this boundary. Source identity stays explicit so
// adding a primary CurseForge provider cannot silently replace a GitHub package.
export const providers: ReadonlyMap<string, AddonProvider> = new Map([
  [githubProvider.id, githubProvider],
]);
export async function latestRelease(providerId: string, project: string) {
  const provider = providers.get(providerId);
  if (!provider) throw new Error('This addon source is not available.');
  return provider.latestRelease(project);
}

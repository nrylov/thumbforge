import { promises as fs, type Dirent } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { CatalogEntry } from '../src/model.ts';
export const catalog: CatalogEntry[] = [
  {
    id: 'controllerforever',
    name: 'ControllerForever',
    provider: 'curseforge',
    repo: '1715514',
    author: 'Diail',
    category: 'Controller',
    description:
      'Controller layouts, trigger layers, targeting and action wheels built for WoW Forever. A handheld essential.',
    color: '#c2f588',
    monogram: 'CF',
    website: 'https://www.curseforge.com/wow/addons/controllerforever',
    featured: true,
    setup:
      'Enable WoW Forever’s built-in Gamepad UI before using this addon. See the author’s project page for setup and bindings.',
  },
  {
    id: 'bigwigs',
    name: 'BigWigs',
    provider: 'github',
    repo: 'BigWigsMods/BigWigs',
    author: 'BigWigsMods',
    category: 'Encounters',
    description:
      'Modular encounter alerts and boss timers. Compatibility is checked against each published release.',
    color: '#bda0f6',
    monogram: 'BW',
  },
  {
    id: 'weakauras',
    name: 'WeakAuras',
    provider: 'github',
    repo: 'WeakAuras/WeakAuras2',
    author: 'WeakAuras',
    category: 'Interface',
    description:
      'Build custom visual alerts for supported clients. Available variants depend on the author’s release metadata.',
    color: '#f2b76c',
    monogram: 'WA',
  },
  {
    id: 'advanced-interface-options',
    name: 'AdvancedInterfaceOptions',
    provider: 'github',
    repo: 'Stanzilla/AdvancedInterfaceOptions',
    author: 'Stanzilla',
    category: 'Utilities',
    description:
      'Access additional interface settings and console variables from inside World of Warcraft.',
    color: '#85c9ba',
    monogram: 'AI',
  },
];

// Search results stay transient until the user installs one. Persist only entries
// that must survive restart so installed addons retain their source identity.
const pendingDiscoveries = new Map<string, CatalogEntry>();
let catalogLoaded = false;
function cleanDiscovery(entry: CatalogEntry): CatalogEntry {
  if (
    entry.provider !== 'github' ||
    !/^github-\d{1,20}$/.test(entry.id) ||
    !/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9_.-]{1,100}$/.test(entry.repo) ||
    ['.', '..'].includes(entry.repo.split('/')[1])
  ) {
    throw new Error('Invalid GitHub search result.');
  }
  return {
    id: entry.id,
    name: String(entry.name).slice(0, 160),
    repo: entry.repo,
    provider: 'github',
    author: String(entry.author).slice(0, 100),
    category: 'Community',
    description: String(entry.description || '').slice(0, 1000),
    color: '#8bb8ef',
    monogram: String(entry.monogram || 'GH').slice(0, 2),
    website: 'https://github.com/' + entry.repo,
    discovered: true,
  };
}
export function findCatalogEntry(id: string) {
  return catalog.find((entry) => entry.id === id) || pendingDiscoveries.get(id);
}
export function registerDiscoveries(entries: CatalogEntry[]) {
  return entries.map((raw) => {
    const entry = cleanDiscovery(raw);
    const sameIdentity = catalog.find((c) => c.id === entry.id);
    if (sameIdentity) {
      if (!sameIdentity.discovered) throw new Error('Conflicting addon identity.');
      Object.assign(sameIdentity, entry);
      return sameIdentity;
    }
    const known = catalog.find(
      (c) =>
        !c.discovered &&
        c.provider === 'github' &&
        c.repo.toLowerCase() === entry.repo.toLowerCase(),
    );
    if (known) return known;
    const collision = catalog.find((c) => c.id === entry.id);
    if (collision) throw new Error('Conflicting addon identity.');
    pendingDiscoveries.delete(entry.id);
    pendingDiscoveries.set(entry.id, entry);
    while (pendingDiscoveries.size > 500)
      pendingDiscoveries.delete(pendingDiscoveries.keys().next().value!);
    return entry;
  });
}
function catalogFile() {
  return path.join(
    path.resolve(process.env.THUMBFORGE_DATA_DIR || '.thumbforge'),
    'community-catalog.json',
  );
}
export async function initializeCatalog() {
  if (catalogLoaded) return;
  try {
    const saved = JSON.parse(await fs.readFile(catalogFile(), 'utf8'));
    if (!Array.isArray(saved) || saved.length > 500)
      throw new Error('Invalid saved community catalog.');
    for (const raw of saved) {
      const entry = cleanDiscovery(raw);
      if (
        !catalog.some(
          (c) =>
            c.id === entry.id ||
            (c.provider === 'github' && c.repo.toLowerCase() === entry.repo.toLowerCase()),
        )
      )
        catalog.push(entry);
    }
  } catch (e: any) {
    if (e.code !== 'ENOENT') throw e;
  }
  catalogLoaded = true;
}
export async function persistCatalogEntry(id: string) {
  const known = catalog.find((c) => c.id === id);
  if (known) return known;
  const entry = pendingDiscoveries.get(id);
  if (!entry) throw new Error('This search result has expired. Search again before installing.');
  let saved = catalog.filter((c) => c.discovered);
  let evicted: string | undefined;
  if (saved.length >= 500) {
    const referenced = await referencedCommunityIDs();
    evicted = saved.find((c) => !referenced.has(c.id))?.id;
    if (!evicted) throw new Error('The community catalog already tracks 500 installed projects.');
    saved = saved.filter((c) => c.id !== evicted);
  }
  const file = catalogFile(),
    temp = file + '.' + randomUUID() + '.tmp';
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(temp, JSON.stringify([...saved, entry], null, 2));
  await fs.rename(temp, file);
  if (evicted) {
    const index = catalog.findIndex((c) => c.id === evicted);
    if (index >= 0) catalog.splice(index, 1);
  }
  catalog.push(entry);
  pendingDiscoveries.delete(id);
  return entry;
}

async function referencedCommunityIDs() {
  const ids = new Set(catalog.filter((c) => c.discovered).map((c) => c.id)),
    referenced = new Set<string>();
  const base = path.dirname(catalogFile());
  async function variantDirectory(dir: string) {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (e: any) {
      if (e.code === 'ENOENT') return;
      throw e;
    }
    for (const item of entries) {
      if (item.isFile()) {
        const id = item.name.replace(/(?:\.transaction\.json|\.pending)$/, '');
        if (ids.has(id)) referenced.add(id);
      }
      if (item.isDirectory() && !item.isSymbolicLink() && ids.has(item.name)) {
        try {
          await fs.access(path.join(dir, item.name, 'manifest.json'));
          referenced.add(item.name);
        } catch (e: any) {
          if (e.code !== 'ENOENT') throw e;
        }
      }
    }
  }
  for (const v of ['forever', 'retail', 'classic', 'mists'])
    await variantDirectory(path.join(base, 'sandbox', v));
  let installs: Dirent[];
  try {
    installs = await fs.readdir(path.join(base, 'managed'), { withFileTypes: true });
  } catch (e: any) {
    if (e.code !== 'ENOENT') throw e;
    installs = [];
  }
  for (const install of installs.filter((i) => i.isDirectory() && !i.isSymbolicLink()))
    for (const v of ['forever', 'retail', 'classic', 'mists'])
      await variantDirectory(path.join(base, 'managed', install.name, v));
  return referenced;
}

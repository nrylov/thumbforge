import { archiveLimits } from '../src/model.ts';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import type { Installed, Variant, Release } from '../src/model.ts';
import { catalog } from './catalog.ts';
import { latestCatalogRelease, downloadAsset } from './providers.ts';
import { safeArchive, compatibleAsset } from './core.ts';
import { assertGameStopped, gameBuild } from './game.ts';
import { recordDownload } from './download-history.ts';
export const managedDataRoot = path.resolve(process.env.THUMBFORGE_DATA_DIR || '.thumbforge');
export const targets: Partial<Record<Variant, string>> = {};
const names: Record<Variant, string> = {
  forever: '_forever_',
  retail: '_retail_',
  classic: '_classic_era_',
  mists: '_classic_',
};
const store = (v: Variant, id: string) =>
  path.join(
    managedDataRoot,
    'managed',
    createHash('sha256').update(targets[v]!).digest('hex').slice(0, 20),
    v,
    id,
  );
async function exists(p: string) {
  try {
    await fs.lstat(p);
    return true;
  } catch (e: any) {
    if (e.code === 'ENOENT') return false;
    throw e;
  }
}
async function json(p: string, data: unknown) {
  await fs.mkdir(path.dirname(p), { recursive: true });
  const tmp = p + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(data, null, 2));
  await fs.rename(tmp, p);
}
async function readManifest(p: string): Promise<Installed | undefined> {
  try {
    return JSON.parse(await fs.readFile(path.join(p, 'manifest.json'), 'utf8'));
  } catch (e: any) {
    if (e.code === 'ENOENT') return;
    throw e;
  }
}
export async function addonDirectory(v: Variant, create = true) {
  const root = targets[v];
  if (!root) throw new Error('No WoW installation selected.');
  if ((await fs.realpath(root)) !== root)
    throw new Error('The selected WoW path has changed. Scan and select it again.');
  let p = root;
  for (const component of ['Interface', 'AddOns']) {
    p = path.join(p, component);
    if (create) {
      try {
        await fs.mkdir(p);
      } catch (e: any) {
        if (e.code !== 'EEXIST') throw e;
      }
    }
    const stat = await fs.lstat(p);
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw new Error('Interface/AddOns must contain real directories, not symbolic links.');
  }
  return p;
}
export async function configureTarget(v: Variant, input: string | null) {
  if (input === null) {
    delete targets[v];
    await json(path.join(managedDataRoot, 'targets.json'), targets);
    return;
  }
  if (!path.isAbsolute(input)) throw new Error('Choose an absolute game directory.');
  const root = await fs.realpath(input);
  if (path.basename(root) !== names[v])
    throw new Error('The game folder does not match the selected WoW version.');
  const build = await gameBuild(root, v);
  if (!build.interfaceVersion)
    throw new Error(
      'Could not verify this client using Battle.net .build.info. Choose a verified installation.',
    );
  const old = targets[v];
  targets[v] = root;
  try {
    await addonDirectory(v);
    await json(path.join(managedDataRoot, 'targets.json'), targets);
  } catch (e) {
    if (old) targets[v] = old;
    else delete targets[v];
    throw e;
  }
}
async function hashTree(root: string): Promise<string> {
  const hash = createHash('sha256');
  async function walk(p: string, rel: string) {
    const stat = await fs.lstat(p);
    if (stat.isSymbolicLink() || (!stat.isFile() && !stat.isDirectory()))
      throw new Error('Linked or special files inside addon folders cannot be managed.');
    if (stat.isDirectory()) {
      hash.update('dir:' + rel + '\0');
      for (const entry of (await fs.readdir(p)).sort())
        await walk(path.join(p, entry), rel + '/' + entry);
    } else {
      if (stat.size > archiveLimits.fileBytes)
        throw new Error('Addon files have changed beyond the supported size limit.');
      hash.update('file:' + rel + '\0');
      hash.update(await fs.readFile(p));
    }
  }
  await walk(root, '');
  return hash.digest('hex');
}
async function verifyOwned(addons: string, current: Installed | undefined) {
  if (!current) return;
  for (const folder of current.folders) {
    const p = path.join(addons, folder);
    if (!(await exists(p)))
      throw new Error(
        `${folder} is missing. Restore the folder before updating or removing this package.`,
      );
    if (!current.folderHashes?.[folder] || (await hashTree(p)) !== current.folderHashes[folder])
      throw new Error(
        `${folder} has changed outside Thumbforge. It will not be overwritten or deleted.`,
      );
  }
}
interface Journal {
  directory: string;
  phase: 'prepared' | 'replacing' | 'committed';
  oldFolders: string[];
  newFolders: string[];
  hadPackage: boolean;
}
async function recover(v: Variant, id: string) {
  const dest = store(v, id),
    file = dest + '.transaction.json';
  if (!(await exists(file))) return;
  const j: Journal = JSON.parse(await fs.readFile(file, 'utf8')),
    addons = await addonDirectory(v);
  if (
    path.dirname(j.directory) !== addons ||
    !path.basename(j.directory).startsWith('.thumbforge-')
  )
    throw new Error('Invalid recovery directory.');
  if (j.phase === 'replacing') {
    await assertGameStopped();
    for (const folder of new Set([...j.oldFolders, ...j.newFolders])) {
      if (!/^[^/\\.][^/\\]*$/.test(folder) || folder === '..')
        throw new Error('Invalid recovery folder.');
      const target = path.join(addons, folder),
        old = path.join(j.directory, 'old', folder),
        staged = path.join(j.directory, 'new', folder);
      if (await exists(old)) {
        await fs.rm(target, { recursive: true, force: true });
        await fs.rename(old, target);
      } else if (
        !j.oldFolders.includes(folder) &&
        j.newFolders.includes(folder) &&
        !(await exists(staged))
      )
        await fs.rm(target, { recursive: true, force: true });
    }
    if (j.hadPackage && (await exists(dest + '.previous'))) {
      await fs.rm(dest, { recursive: true, force: true });
      await fs.rename(dest + '.previous', dest);
    } else if (!j.hadPackage) await fs.rm(dest, { recursive: true, force: true });
  }
  await fs.rm(j.directory, { recursive: true, force: true });
  await fs.rm(file, { force: true });
}
export async function initializeManaged() {
  try {
    Object.assign(
      targets,
      JSON.parse(await fs.readFile(path.join(managedDataRoot, 'targets.json'), 'utf8')),
    );
  } catch (e: any) {
    if (e.code !== 'ENOENT') throw e;
  }
  for (const v of Object.keys(targets) as Variant[])
    for (const c of catalog) await recover(v, c.id);
}
export async function managedRecords(v: Variant) {
  const list: Installed[] = [];
  for (const c of catalog) {
    const i = await readManifest(store(v, c.id));
    if (i) {
      let health: Installed['health'] = { status: 'ok' };
      try {
        await verifyOwned(await addonDirectory(v, false), i);
      } catch (e) {
        health = { status: 'modified', message: (e as Error).message };
      }
      list.push({
        ...i,
        health,
        canRollback: !!(await readManifest(store(v, c.id) + '.previous')),
      });
    }
  }
  return list;
}
async function commit(
  v: Variant,
  id: string,
  next: Installed | undefined,
  source: string | undefined,
) {
  await assertGameStopped();
  const addons = await addonDirectory(v),
    dest = store(v, id),
    current = await readManifest(dest);
  await verifyOwned(addons, current);
  if (next && next.interfaceVersion !== (await gameBuild(targets[v]!, v)).interfaceVersion)
    throw new Error('The WoW build changed. Refresh releases before changing addons.');
  const oldFolders = current?.folders || [],
    newFolders = next?.folders || [];
  const existing = await fs.readdir(addons);
  for (const folder of newFolders) {
    const collision = existing.find((n) => n.toLowerCase() === folder.toLowerCase());
    if (collision && oldFolders.includes(collision) && collision !== folder)
      throw new Error(
        'Addon folder casing changed upstream; automatic replacement is unavailable.',
      );
    if (collision && !oldFolders.includes(collision))
      throw new Error(
        `${collision} already exists and is not owned by this package. Nothing was replaced.`,
      );
  }
  const directory = path.join(addons, '.thumbforge-' + randomUUID()),
    stage = dest + '.stage';
  const journal: Journal = {
    directory,
    phase: 'prepared',
    oldFolders,
    newFolders,
    hadPackage: !!current,
  };
  await fs.mkdir(path.join(directory, 'new'), { recursive: true });
  await fs.mkdir(path.join(directory, 'old'), { recursive: true });
  try {
    for (const folder of newFolders)
      await fs.cp(path.join(source!, folder), path.join(directory, 'new', folder), {
        recursive: true,
        errorOnExist: true,
        force: false,
      });
    await fs.rm(stage, { recursive: true, force: true });
    if (next) {
      await fs.mkdir(path.join(stage, 'files'), { recursive: true });
      await fs.cp(source!, path.join(stage, 'files'), { recursive: true });
      next.folderHashes = {};
      for (const folder of newFolders)
        next.folderHashes[folder] = await hashTree(path.join(directory, 'new', folder));
      await json(path.join(stage, 'manifest.json'), next);
    }
    // A previous successful backup is retained until this transaction has staged.
    await fs.rm(dest + '.previous', { recursive: true, force: true });
    await json(dest + '.transaction.json', journal);
    await assertGameStopped();
    journal.phase = 'replacing';
    await json(dest + '.transaction.json', journal);
    try {
      for (const folder of oldFolders)
        await fs.rename(path.join(addons, folder), path.join(directory, 'old', folder));
      for (const folder of newFolders)
        await fs.rename(path.join(directory, 'new', folder), path.join(addons, folder));
      if (current) await fs.rename(dest, dest + '.previous');
      if (next) await fs.rename(stage, dest);
      journal.phase = 'committed';
      await json(dest + '.transaction.json', journal);
    } catch (e) {
      await recover(v, id);
      throw e;
    }
    await recover(v, id);
  } finally {
    await fs.rm(stage, { recursive: true, force: true });
    if (!(await exists(dest + '.transaction.json')))
      await fs.rm(directory, { recursive: true, force: true });
  }
}
function verifyBuild(release: Release, v: Variant, assetName: string, interfaceVersion: number) {
  return release.metadata.some(
    (r) =>
      r.filename === assetName &&
      r.metadata.some(
        (m) =>
          m.flavor ===
            { forever: 'forever', retail: 'mainline', classic: 'classic', mists: 'mists' }[v] &&
          m.interface === interfaceVersion,
      ),
  );
}
export async function installManaged(id: string, v: Variant) {
  await assertGameStopped();
  const c = catalog.find((c) => c.id === id);
  if (!c) throw new Error('Unknown project.');
  const current = await readManifest(store(v, id));
  if (current?.pinned) throw new Error('Unpin this addon before updating.');
  if (current) await verifyOwned(await addonDirectory(v, false), current);
  const build = await gameBuild(targets[v]!, v),
    release = await latestCatalogRelease(c),
    asset = compatibleAsset(release, v, build.interfaceVersion);
  if (
    !asset ||
    !build.interfaceVersion ||
    !verifyBuild(release, v, asset.name, build.interfaceVersion)
  )
    throw new Error('The latest release does not declare support for this installed WoW build.');
  if (release.requiredDependencies?.length)
    throw new Error(
      'This release requires additional CurseForge dependencies: ' +
        release.requiredDependencies.join(', ') +
        '. Automatic dependency resolution is not yet available.',
    );
  if (current?.releaseId === release.id && current.assetName === asset.name) {
    await verifyOwned(await addonDirectory(v), current);
    return;
  }
  const archiveBytes = await downloadAsset(c.provider, asset);
  const files = safeArchive(archiveBytes);
  await recordDownload(
    {
      provider: c.provider,
      projectId: c.id,
      releaseId: release.id,
      version: release.tag,
      fileName: asset.name,
      variant: v,
      targetPath: targets[v],
    },
    archiveBytes,
  );
  const folders = [
    ...new Set(
      Object.keys(files)
        .filter((n) => n.includes('/'))
        .map((n) => n.split('/')[0]),
    ),
  ];
  if (
    folders.some(
      (n) =>
        n.startsWith('.') ||
        !Object.keys(files).some(
          (p) =>
            p.startsWith(n + '/') && p.split('/').length === 2 && p.toLowerCase().endsWith('.toc'),
        ),
    )
  )
    throw new Error('Each top-level addon folder must have a TOC file.');
  const source = path.join(managedDataRoot, 'downloads', randomUUID());
  await fs.mkdir(source, { recursive: true });
  try {
    for (const [name, data] of Object.entries(files)) {
      if (!name.includes('/') || name.endsWith('/')) continue;
      const output = path.join(source, name);
      await fs.mkdir(path.dirname(output), { recursive: true });
      await fs.writeFile(output, data, { flag: 'wx' });
    }
    await commit(
      v,
      id,
      {
        projectId: id,
        variant: v,
        releaseId: release.id,
        tag: release.tag,
        assetName: asset.name,
        folders,
        installedAt: new Date().toISOString(),
        pinned: false,
        autoUpdate: current?.autoUpdate,
        targetPath: targets[v],
        interfaceVersion: build.interfaceVersion,
      },
      source,
    );
  } finally {
    await fs.rm(source, { recursive: true, force: true });
  }
}
export async function pinManaged(id: string, v: Variant, pinned: boolean) {
  const dest = store(v, id),
    record = await readManifest(dest);
  if (!record) throw new Error('Addon is not installed.');
  await json(path.join(dest, 'manifest.json'), { ...record, pinned });
}
export async function removeManaged(id: string, v: Variant) {
  if (!(await readManifest(store(v, id)))) throw new Error('Addon is not installed.');
  await commit(v, id, undefined, undefined);
}
export async function rollbackManaged(id: string, v: Variant) {
  const dest = store(v, id),
    current = await readManifest(dest),
    previous = await readManifest(dest + '.previous');
  if (!previous) throw new Error('No previous version is available.');
  // Copy before commit replaces the retained backup.
  const source = path.join(managedDataRoot, 'downloads', randomUUID());
  await fs.mkdir(path.dirname(source), { recursive: true });
  await fs.cp(path.join(dest + '.previous', 'files'), source, { recursive: true });
  try {
    await commit(
      v,
      id,
      { ...previous, autoUpdate: current ? current.autoUpdate : previous.autoUpdate, pinned: true },
      source,
    );
  } finally {
    await fs.rm(source, { recursive: true, force: true });
  }
}

export async function setManagedAuto(id: string, v: Variant, value: boolean) {
  const dest = store(v, id),
    record = await readManifest(dest);
  if (!record) throw new Error('Addon is not installed.');
  await json(path.join(dest, 'manifest.json'), { ...record, autoUpdate: value });
}

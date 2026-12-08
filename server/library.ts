import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import type { Variant, Installed, AppState, Installation } from '../src/model.ts';
import { catalog, initializeCatalog } from './catalog.ts';
import { latestCatalogRelease, downloadAsset } from './providers.ts';
import { compatibleAsset, parseToc, safeArchive } from './core.ts';
import {
  targets,
  initializeManaged,
  managedRecords,
  installManaged,
  pinManaged,
  removeManaged,
  rollbackManaged,
  setManagedAuto,
} from './managed.ts';
import { gameBuild } from './game.ts';
import { recordDownload, readDownloadHistory } from './download-history.ts';
export { configureTarget } from './managed.ts';
export const dataRoot = path.resolve(process.env.THUMBFORGE_DATA_DIR || '.thumbforge');
let activity: AppState['activity'] = [];
let autoUpdate = false;
let activityWrite = Promise.resolve();
const root = (v: Variant, id: string) => path.join(dataRoot, 'sandbox', v, id);
async function exists(p: string) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}
async function atomicJSON(p: string, value: unknown) {
  await fs.mkdir(path.dirname(p), { recursive: true });
  const temp = `${p}.${randomUUID()}.tmp`;
  await fs.writeFile(temp, JSON.stringify(value, null, 2));
  await fs.rename(temp, p);
}
export async function initialize() {
  await fs.mkdir(dataRoot, { recursive: true });
  await initializeCatalog();
  await initializeManaged();
  await activityWrite;
  try {
    const saved = JSON.parse(await fs.readFile(path.join(dataRoot, 'activity.json'), 'utf8'));
    if (Array.isArray(saved)) activity = saved.slice(0, 100);
  } catch (e: any) {
    if (e.code !== 'ENOENT') throw e;
  }
  try {
    const settings = JSON.parse(await fs.readFile(path.join(dataRoot, 'settings.json'), 'utf8'));
    autoUpdate = settings.autoUpdate === true;
  } catch (e: any) {
    if (e.code !== 'ENOENT') throw e;
  }
  for (const v of ['forever', 'retail', 'classic', 'mists'] as Variant[])
    for (const c of catalog) {
      // A pending record only exists during a package replacement.
      const dest = root(v, c.id),
        backup = `${dest}.previous`,
        journal = `${dest}.pending`;
      if (await exists(journal)) {
        if (!(await exists(dest)) && (await exists(backup))) await fs.rename(backup, dest);
        await fs.rm(journal, { force: true });
      }
    }
}
export async function state(): Promise<AppState> {
  await activityWrite;
  const installed: Installed[] = [];
  for (const v of ['forever', 'retail', 'classic', 'mists'] as Variant[])
    for (const c of catalog) {
      if (targets[v]) continue;
      try {
        const record = JSON.parse(
          await fs.readFile(path.join(root(v, c.id), 'manifest.json'), 'utf8'),
        );
        installed.push({ ...record, canRollback: await exists(root(v, c.id) + '.previous') });
      } catch (e: any) {
        if (e.code !== 'ENOENT') throw e;
      }
    }
  for (const v of Object.keys(targets) as Variant[]) installed.push(...(await managedRecords(v)));
  return {
    installed,
    autoUpdate,
    activity,
    targets: { ...targets },
    downloads: await readDownloadHistory(),
  };
}
export function log(message: string, kind: AppState['activity'][number]['kind'] = 'info') {
  activity = [
    { id: randomUUID(), date: new Date().toISOString(), message, kind },
    ...activity,
  ].slice(0, 100);
  const snapshot = [...activity];
  activityWrite = activityWrite
    .then(() => atomicJSON(path.join(dataRoot, 'activity.json'), snapshot))
    .catch(() => {});
}
export async function setAuto(value: boolean) {
  autoUpdate = value;
  await atomicJSON(path.join(dataRoot, 'settings.json'), { autoUpdate });
}
export async function install(id: string, v: Variant, automatic = false) {
  if (automatic) {
    const record = (await state()).installed.find((i) => i.projectId === id && i.variant === v);
    if (
      !autoUpdate ||
      !record ||
      record.pinned ||
      record.autoUpdate === false ||
      record.health?.status === 'modified'
    )
      return;
  }

  if (targets[v]) {
    await installManaged(id, v);
    log(`${id} installed/updated in ${targets[v]}/Interface/AddOns.`, 'success');
    return;
  }
  const c = catalog.find((c) => c.id === id);
  if (!c) throw new Error('Unknown catalog project.');
  const current = (await state()).installed.find((i) => i.projectId === id && i.variant === v);
  if (current?.pinned) throw new Error('Unpin this addon before updating.');
  const release = await latestCatalogRelease(c),
    asset = compatibleAsset(release, v);
  if (!asset)
    throw new Error('This release does not declare compatibility with the selected WoW version.');
  if (release.requiredDependencies?.length)
    throw new Error(
      'This release requires additional CurseForge dependencies: ' +
        release.requiredDependencies.join(', ') +
        '. Automatic dependency resolution is not yet available.',
    );
  if (current?.releaseId === release.id && current.assetName === asset.name) return;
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
    },
    archiveBytes,
  );
  const dest = root(v, id),
    staging = `${dest}.stage-${randomUUID()}`,
    backup = `${dest}.previous`,
    journal = `${dest}.pending`;
  await fs.mkdir(path.join(staging, 'files'), { recursive: true });
  try {
    for (const [name, data] of Object.entries(files)) {
      const output = path.resolve(staging, 'files', name);
      if (!output.startsWith(path.resolve(staging, 'files') + path.sep))
        throw new Error('Invalid output path.');
      if (name.endsWith('/')) await fs.mkdir(output, { recursive: true });
      else {
        await fs.mkdir(path.dirname(output), { recursive: true });
        await fs.writeFile(output, data, { flag: 'wx' });
      }
    }
    const manifest: Installed = {
      projectId: id,
      variant: v,
      releaseId: release.id,
      tag: release.tag,
      assetName: asset.name,
      folders: [
        ...new Set(
          Object.keys(files)
            .filter((n) => n.includes('/'))
            .map((n) => n.split('/')[0]),
        ),
      ],
      installedAt: new Date().toISOString(),
      pinned: false,
      autoUpdate: current?.autoUpdate,
    };
    await atomicJSON(path.join(staging, 'manifest.json'), manifest);
    await fs.writeFile(journal, 'replace');
    if (await exists(dest)) {
      await fs.rm(backup, { recursive: true, force: true });
      await fs.rename(dest, backup);
    }
    try {
      await fs.rename(staging, dest);
    } catch (e) {
      if ((await exists(backup)) && !(await exists(dest))) await fs.rename(backup, dest);
      throw e;
    }
    await fs.rm(journal, { force: true });
    log(
      `${c.name} ${release.tag} ${current ? 'updated' : 'installed'} in the ${v} sandbox.`,
      'success',
    );
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
}
export async function pin(id: string, v: Variant, value: boolean) {
  if (targets[v]) return pinManaged(id, v, value);
  const file = path.join(root(v, id), 'manifest.json');
  const data = JSON.parse(await fs.readFile(file, 'utf8'));
  await atomicJSON(file, { ...data, pinned: value });
}
export async function remove(id: string, v: Variant) {
  if (targets[v]) {
    await removeManaged(id, v);
    log(`${id} removed from ${targets[v]}/Interface/AddOns.`, 'success');
    return;
  }
  await fs.rm(root(v, id), { recursive: true, force: true });
  await fs.rm(`${root(v, id)}.previous`, { recursive: true, force: true });
  log(`Removed ${id} from the ${v} sandbox.`, 'success');
}
export async function rollback(id: string, v: Variant) {
  if (targets[v]) {
    await rollbackManaged(id, v);
    log(`${id} restored and pinned.`, 'success');
    return;
  }
  const dest = root(v, id),
    backup = `${dest}.previous`,
    staging = `${dest}.rollback-${randomUUID()}`;
  if (!(await exists(backup))) throw new Error('No previous sandbox version is available.');
  // Keep the recovery backup intact until its replacement has committed.
  await fs.cp(backup, staging, { recursive: true });
  const manifest = JSON.parse(await fs.readFile(path.join(staging, 'manifest.json'), 'utf8'));
  const current = JSON.parse(await fs.readFile(path.join(dest, 'manifest.json'), 'utf8'));
  await atomicJSON(path.join(staging, 'manifest.json'), {
    ...manifest,
    autoUpdate: current.autoUpdate,
    pinned: true,
  });
  const previousCurrent = `${dest}.rollback-current`;
  await fs.writeFile(`${dest}.pending`, 'rollback');
  await fs.rename(dest, previousCurrent);
  try {
    await fs.rename(staging, dest);
  } catch (e) {
    await fs.rename(previousCurrent, dest);
    throw e;
  }
  await fs.rm(previousCurrent, { recursive: true, force: true });
  await fs.rm(`${dest}.pending`, { force: true });
  log(`Restored ${id}; pinned to prevent automatic re-updating.`, 'success');
}
const folders: Record<string, Variant> = {
  _retail_: 'retail',
  _forever_: 'forever',
  _classic_era_: 'classic',
  _classic_: 'mists',
};
// Folder names identify scan candidates only, not verified game builds.
export async function scan(
  input: string,
): Promise<{ installations: Installation[]; warnings: string[] }> {
  if (!path.isAbsolute(input)) throw new Error('Choose an absolute folder path.');
  const start = await fs.realpath(input),
    queue = [{ dir: start, depth: 0 }],
    installations: Installation[] = [],
    warnings: string[] = [];
  let visited = 0;
  while (queue.length) {
    const { dir, depth } = queue.shift()!;
    if (++visited > 2500) {
      warnings.push('Scan stopped at the 2,500-folder limit. Choose a narrower root.');
      break;
    }
    const variant = folders[path.basename(dir).toLowerCase()];
    const build = variant ? await gameBuild(dir, variant) : {};
    if (
      variant &&
      (build.interfaceVersion || (await exists(path.join(dir, 'Interface', 'AddOns'))))
    ) {
      const addons: Installation['addons'] = [];
      const addonRoot = path.join(dir, 'Interface', 'AddOns');
      for (const entry of (
        await fs.readdir(addonRoot, { withFileTypes: true }).catch(() => [])
      ).slice(0, 500)) {
        if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
        try {
          const p = path.join(addonRoot, entry.name);
          const names = await fs.readdir(p);
          const toc = names
            .filter((n) => n.toLowerCase().endsWith('.toc'))
            .sort(
              (a, b) => Number(b === `${entry.name}.toc`) - Number(a === `${entry.name}.toc`),
            )[0];
          if (!toc) continue;
          const tocPath = path.join(p, toc),
            stat = await fs.lstat(tocPath);
          if (!stat.isFile() || stat.size > 1024 * 1024) continue;
          addons.push({
            folder: entry.name,
            ...parseToc(await fs.readFile(tocPath, 'utf8'), entry.name),
          });
        } catch {
          warnings.push(`Could not read addon ${entry.name}.`);
        }
      }
      installations.push({ path: dir, variant, addons, ...build });
      continue;
    }
    if (depth >= 6) continue;
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const e of entries) {
        if (
          e.isDirectory() &&
          !e.isSymbolicLink() &&
          !['node_modules', '.git', 'Cache', 'WTF', 'AddOns'].includes(e.name)
        )
          queue.push({ dir: path.join(dir, e.name), depth: depth + 1 });
      }
    } catch {
      warnings.push(`Could not read ${dir}.`);
    }
  }
  return { installations, warnings: warnings.slice(0, 30) };
}
export function suggestedRoots() {
  return [
    ...new Set([
      ...(process.platform === 'win32'
        ? ['C:\\Program Files (x86)\\World of Warcraft', 'C:\\Program Files (x86)\\Battle.net']
        : []),
      ...(process.platform === 'darwin' ? ['/Applications/World of Warcraft'] : []),
      path.join(os.homedir(), '.steam', 'steam', 'steamapps', 'compatdata'),
      path.join(os.homedir(), '.local', 'share', 'Steam', 'steamapps', 'compatdata'),
      path.join(os.homedir(), 'Games'),
      path.join(os.homedir(), '.wine', 'drive_c', 'Program Files (x86)', 'World of Warcraft'),
    ]),
  ];
}

export async function setAddonAuto(id: string, v: Variant, value: boolean) {
  if (targets[v]) return setManagedAuto(id, v, value);
  const file = path.join(root(v, id), 'manifest.json'),
    record = JSON.parse(await fs.readFile(file, 'utf8'));
  await atomicJSON(file, { ...record, autoUpdate: value });
}

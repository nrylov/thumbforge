import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { zipSync, strToU8 } from 'fflate';
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'thumbforge-tests-'));
process.env.THUMBFORGE_DATA_DIR = path.join(temp, 'data');
const library = await import('../server/library.ts');
const { githubProvider } = await import('../server/providers.ts');
after(async () => {
  await fs.rm(temp, { recursive: true, force: true });
});
test('bounded local scan reads TOCs, ignores symlink addons, and leaves files unchanged', async () => {
  const root = path.join(temp, 'game'),
    addon = path.join(root, '_retail_', 'Interface', 'AddOns', 'MyAddon');
  await fs.mkdir(addon, { recursive: true });
  const text = '## Title: My real addon\n## Version: 2.0';
  await fs.writeFile(path.join(addon, 'MyAddon.toc'), text);
  await fs.symlink(addon, path.join(root, '_retail_', 'Interface', 'AddOns', 'LinkedAddon'), 'dir');
  const result = await library.scan(root);
  assert.equal(result.installations.length, 1);
  assert.equal(result.installations[0].variant, 'retail');
  assert.equal(result.installations[0].addons.length, 1);
  assert.equal(result.installations[0].addons[0].title, 'My real addon');
  assert.equal(await fs.readFile(path.join(addon, 'MyAddon.toc'), 'utf8'), text);
});
test('sandbox install, pin, update, rollback and interrupted replacement recovery', async () => {
  await library.initialize();
  const oldFetch = globalThis.fetch,
    oldLatest = githubProvider.latestRelease;
  let version = 1,
    fetches = 0;
  githubProvider.latestRelease = async () => ({
    id: String(version),
    tag: `v${version}`,
    publishedAt: '',
    url: '',
    body: '',
    assets: [
      {
        name: 'Addon.zip',
        size: 10,
        browser_download_url: 'https://github.com/example/addon/releases/download/v1/Addon.zip',
      },
    ],
    metadata: [{ filename: 'Addon.zip', metadata: [{ flavor: 'mainline', interface: 120200 }] }],
  });
  globalThis.fetch = (async () => {
    fetches++;
    return new Response(zipSync({ 'Addon/Addon.toc': strToU8(`## Version: ${version}`) }));
  }) as typeof fetch;
  try {
    await library.install('bigwigs', 'retail');
    let state = await library.state();
    assert.equal(state.installed[0].tag, 'v1');
    assert.equal(state.installed[0].variant, 'retail');
    await library.pin('bigwigs', 'retail', true);
    version = 2;
    await assert.rejects(() => library.install('bigwigs', 'retail'), /Unpin/);
    assert.equal(fetches, 1);
    await library.pin('bigwigs', 'retail', false);
    await library.install('bigwigs', 'retail');
    assert.equal((await library.state()).installed[0].tag, 'v2');
    await library.rollback('bigwigs', 'retail');
    state = await library.state();
    assert.equal(state.installed[0].tag, 'v1');
    assert.equal(state.installed[0].pinned, true);
    const dest = path.join(library.dataRoot, 'sandbox', 'retail', 'bigwigs');
    await fs.rm(`${dest}.previous`, { recursive: true, force: true });
    await fs.writeFile(`${dest}.pending`, 'replace');
    await fs.rename(dest, `${dest}.previous`);
    await library.initialize();
    assert.equal((await library.state()).installed[0].tag, 'v1');
    await library.remove('bigwigs', 'retail');
    assert.equal((await library.state()).installed.length, 0);
  } finally {
    globalThis.fetch = oldFetch;
    githubProvider.latestRelease = oldLatest;
  }
});
test('wrong variant is refused before a download or sandbox write', async () => {
  const old = githubProvider.latestRelease;
  githubProvider.latestRelease = async () => ({
    id: '1',
    tag: 'v1',
    publishedAt: '',
    url: '',
    body: '',
    assets: [],
    metadata: [],
  });
  try {
    await assert.rejects(() => library.install('bigwigs', 'forever'), /compatibility/);
    assert.equal((await library.state()).installed.length, 0);
  } finally {
    githubProvider.latestRelease = old;
  }
});

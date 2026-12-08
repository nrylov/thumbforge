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
test('managed installs choose the exact build asset when a release has multiple files for one flavor', async () => {
  const game = path.join(temp, 'multiple-assets', '_forever_');
  await fs.mkdir(game, { recursive: true });
  await fs.writeFile(
    path.join(game, '..', '.build.info'),
    'Active!DEC:1|Version!STRING:0|Product!STRING:0\n1|1.60.1.71309|wowf\n',
  );
  await library.configureTarget('forever', game);
  const previous = githubProvider.latestRelease,
    oldFetch = globalThis.fetch;
  githubProvider.latestRelease = async () => ({
    id: 'multi',
    tag: 'multi',
    url: '',
    body: '',
    publishedAt: '',
    assets: [
      {
        name: 'Old.zip',
        size: 1,
        browser_download_url: 'https://github.com/example/addon/releases/download/v1/old.zip',
      },
      {
        name: 'Current.zip',
        size: 1,
        browser_download_url: 'https://github.com/example/addon/releases/download/v1/current.zip',
      },
    ],
    metadata: [
      { filename: 'Old.zip', metadata: [{ flavor: 'forever', interface: 16000 }] },
      { filename: 'Current.zip', metadata: [{ flavor: 'forever', interface: 16001 }] },
    ],
  });
  globalThis.fetch = (async (input) => {
    assert.ok(String(input).endsWith('/current.zip'));
    return new Response(zipSync({ 'Addon/Addon.toc': strToU8('## Interface:16001') }));
  }) as typeof fetch;
  try {
    await library.install('bigwigs', 'forever');
    assert.equal(
      (await library.state()).installed.find((i) => i.projectId === 'bigwigs')?.assetName,
      'Current.zip',
    );
    await library.remove('bigwigs', 'forever');
  } finally {
    await library.configureTarget('forever', null);
    githubProvider.latestRelease = previous;
    globalThis.fetch = oldFetch;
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
test('fresh verified game is discovered without an AddOns directory; real install/update/remove preserves other data', async () => {
  const { configureTarget } = library;
  const root = path.join(temp, 'real-game'),
    game = path.join(root, '_forever_');
  await fs.mkdir(game, { recursive: true });
  await fs.writeFile(
    path.join(root, '.build.info'),
    'Active!DEC:1|Version!STRING:0|Product!STRING:0\n1|1.60.1.71309|wowf\n',
  );
  const found = await library.scan(root);
  assert.equal(found.installations[0].interfaceVersion, 16001);
  assert.equal(found.installations[0].addons.length, 0);
  await configureTarget('forever', game);
  const addons = path.join(game, 'Interface', 'AddOns');
  await fs.mkdir(path.join(game, 'WTF'));
  await fs.writeFile(path.join(game, 'WTF', 'settings.txt'), 'keep me');
  const oldFetch = globalThis.fetch,
    oldLatest = githubProvider.latestRelease;
  let version = 1,
    compatible = true;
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
    metadata: [
      {
        filename: 'Addon.zip',
        metadata: [{ flavor: 'forever', interface: compatible ? 16001 : 16000 }],
      },
    ],
  });
  globalThis.fetch = (async () =>
    new Response(
      zipSync({
        'Addon/Addon.toc': strToU8(`## Version: ${version}`),
        'Addon/main.lua': strToU8('payload ' + version),
        'Addon_Options/Options.toc': strToU8('## Title: Options'),
      }),
    )) as typeof fetch;
  try {
    await fs.mkdir(path.join(addons, 'Addon'));
    await fs.writeFile(path.join(addons, 'Addon', 'manual.txt'), 'not ours');
    await assert.rejects(() => library.install('bigwigs', 'forever'), /not owned/);
    assert.equal(await fs.readFile(path.join(addons, 'Addon', 'manual.txt'), 'utf8'), 'not ours');
    await fs.rm(path.join(addons, 'Addon'), { recursive: true });
    compatible = false;
    await assert.rejects(() => library.install('bigwigs', 'forever'), /installed WoW build/);
    compatible = true;
    await library.install('bigwigs', 'forever');
    assert.equal(await fs.readFile(path.join(addons, 'Addon', 'main.lua'), 'utf8'), 'payload 1');
    assert.equal((await library.state()).installed[0].targetPath, await fs.realpath(game));
    await library.setAuto(true);
    await library.setAddonAuto('bigwigs', 'forever', false);
    version = 2;
    await library.install('bigwigs', 'forever', true);
    assert.equal(await fs.readFile(path.join(addons, 'Addon', 'main.lua'), 'utf8'), 'payload 1');
    await library.setAddonAuto('bigwigs', 'forever', true);
    await library.setAuto(false);
    await fs.rename(path.join(game, 'Interface'), path.join(game, 'Interface-held'));
    assert.equal(
      (await library.state()).installed.find((i) => i.projectId === 'bigwigs')?.health?.status,
      'modified',
    );
    await assert.rejects(() => fs.access(path.join(game, 'Interface')));
    await fs.rename(path.join(game, 'Interface-held'), path.join(game, 'Interface'));
    await fs.writeFile(path.join(addons, 'Addon', 'main.lua'), 'local edit');
    version = 2;
    await assert.rejects(() => library.install('bigwigs', 'forever'), /changed outside/);
    await assert.rejects(() => library.remove('bigwigs', 'forever'), /changed outside/);
    assert.equal(await fs.readFile(path.join(addons, 'Addon', 'main.lua'), 'utf8'), 'local edit');
    await fs.writeFile(path.join(addons, 'Addon', 'main.lua'), 'payload 1');
    const rename = fs.rename;
    let failRecovery = false;
    fs.rename = (async (from, to) => {
      if (String(from).includes('/new/') && String(to).endsWith('/Addon_Options'))
        throw new Error('Injected replacement failure');
      if (failRecovery && String(from).includes('/old/'))
        throw new Error('Injected recovery interruption');
      return rename(from, to);
    }) as typeof fs.rename;
    try {
      await assert.rejects(
        () => library.install('bigwigs', 'forever'),
        /Injected replacement failure/,
      );
      assert.equal(await fs.readFile(path.join(addons, 'Addon', 'main.lua'), 'utf8'), 'payload 1');
      failRecovery = true;
      await assert.rejects(
        () => library.install('bigwigs', 'forever'),
        /Injected recovery interruption/,
      );
    } finally {
      fs.rename = rename;
    }
    await library.initialize();
    assert.equal(await fs.readFile(path.join(addons, 'Addon', 'main.lua'), 'utf8'), 'payload 1');
    assert.equal((await library.state()).installed[0].tag, 'v1');
    assert.equal(
      (await fs.readdir(addons)).some((n) => n.startsWith('.thumbforge-')),
      false,
    );
    await library.install('bigwigs', 'forever');
    assert.equal(await fs.readFile(path.join(addons, 'Addon', 'main.lua'), 'utf8'), 'payload 2');
    await library.setAddonAuto('bigwigs', 'forever', false);
    await library.rollback('bigwigs', 'forever');
    assert.equal(
      (await library.state()).installed.find((i) => i.projectId === 'bigwigs')?.autoUpdate,
      false,
    );
    assert.equal(await fs.readFile(path.join(addons, 'Addon', 'main.lua'), 'utf8'), 'payload 1');
    assert.equal((await library.state()).installed[0].pinned, true);
    await fs.mkdir(path.join(addons, 'Unrelated'));
    await fs.writeFile(path.join(addons, 'Unrelated', 'keep.txt'), 'keep');
    await library.remove('bigwigs', 'forever');
    assert.equal(await fs.readFile(path.join(game, 'WTF', 'settings.txt'), 'utf8'), 'keep me');
    assert.equal(await fs.readFile(path.join(addons, 'Unrelated', 'keep.txt'), 'utf8'), 'keep');
    assert.equal((await fs.readdir(addons)).includes('Addon'), false);
    assert.equal((await fs.readdir(addons)).includes('Addon_Options'), false);
    await library.initialize();
    assert.equal((await library.state()).targets.forever, await fs.realpath(game));
    assert.ok((await library.state()).activity.length > 0);
    assert.equal(
      (await library.state()).installed.some((i) => i.projectId === 'bigwigs'),
      false,
    );
  } finally {
    await configureTarget('forever', null);
    globalThis.fetch = oldFetch;
    githubProvider.latestRelease = oldLatest;
  }
});
test('real target rejects symlinked Interface directory', async () => {
  const root = path.join(temp, 'linked-game'),
    game = path.join(root, '_retail_'),
    external = path.join(temp, 'external');
  await fs.mkdir(game, { recursive: true });
  await fs.mkdir(external);
  await fs.writeFile(
    path.join(root, '.build.info'),
    'Active!DEC:1|Version!STRING:0|Product!STRING:0\n1|12.2.0.1|wow\n',
  );
  await fs.symlink(external, path.join(game, 'Interface'), 'dir');
  await assert.rejects(() => library.configureTarget('retail', game), /symbolic links/);
  assert.deepEqual(await fs.readdir(external), []);
});

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'thumbforge-catalog-'));
process.env.THUMBFORGE_DATA_DIR = directory;
const { registerDiscoveries, findCatalogEntry, persistCatalogEntry, initializeCatalog, catalog } =
  await import('../server/catalog.ts');
const result = {
  id: 'github-12345',
  name: 'Example',
  repo: 'ExampleAuthor/ExampleAddon',
  provider: 'github',
  author: 'ExampleAuthor',
  category: 'Community',
  description: 'A discovered WoW addon',
  color: '#000000',
  monogram: 'EA',
};
after(async () => {
  await fs.rm(directory, { recursive: true, force: true });
});
test('search results are transient until selected for installation; source metadata then survives reload', async () => {
  await initializeCatalog();
  const [entry] = registerDiscoveries([result]);
  assert.equal(entry.discovered, true);
  assert.equal(findCatalogEntry(entry.id)?.repo, 'ExampleAuthor/ExampleAddon');
  assert.equal(
    catalog.some((c) => c.id === entry.id),
    false,
  );
  await assert.rejects(() => fs.access(path.join(directory, 'community-catalog.json')));
  await persistCatalogEntry(entry.id);
  assert.equal(
    catalog.some((c) => c.id === entry.id),
    true,
  );
  const saved = JSON.parse(
    await fs.readFile(path.join(directory, 'community-catalog.json'), 'utf8'),
  );
  assert.equal(saved[0].repo, 'ExampleAuthor/ExampleAddon');
  assert.equal(saved[0].website, 'https://github.com/ExampleAuthor/ExampleAddon');
  await persistCatalogEntry(entry.id);
  assert.equal(catalog.filter((c) => c.id === entry.id).length, 1);
});
test('existing curated GitHub projects retain their original identities', () => {
  const [known] = registerDiscoveries([
    { ...result, id: 'github-999', repo: 'bigwigsmods/bigwigs' },
  ]);
  assert.equal(known.id, 'bigwigs');
  assert.equal(known.name, 'BigWigs');
});
test('discovered identifiers and repositories cannot become arbitrary filesystem paths or hosts', async () => {
  assert.throws(() => registerDiscoveries([{ ...result, id: '../escape' }]), /Invalid/);
  assert.throws(
    () => registerDiscoveries([{ ...result, repo: 'evil.example/repo/extra' }]),
    /Invalid/,
  );
  assert.throws(() => registerDiscoveries([{ ...result, provider: 'curseforge' }]), /Invalid/);
  await assert.rejects(() => persistCatalogEntry('github-777777'), /expired/);
});

test('stable community IDs survive renames, and a reused slug does not replace the installed identity', () => {
  const [renamed] = registerDiscoveries([{ ...result, repo: 'NewOwner/RenamedAddon' }]);
  assert.equal(renamed.id, result.id);
  assert.equal(findCatalogEntry(result.id)?.repo, 'NewOwner/RenamedAddon');
  const [different] = registerDiscoveries([
    { ...result, id: 'github-54321', repo: 'NewOwner/RenamedAddon' },
  ]);
  assert.equal(different.id, 'github-54321');
  assert.equal(findCatalogEntry(result.id)?.id, result.id);
});
test('unreferenced community entries are evicted at the limit without losing installed metadata', async () => {
  const retained = path.join(directory, 'sandbox', 'forever', result.id);
  await fs.mkdir(retained, { recursive: true });
  await fs.writeFile(path.join(retained, 'manifest.json'), '{}');
  while (catalog.filter((c) => c.discovered).length < 500) {
    const n = 100000 + catalog.length;
    catalog.push({
      ...result,
      id: 'github-' + n,
      repo: 'ExampleAuthor/Addon' + n,
      discovered: true,
    });
  }
  const [extra] = registerDiscoveries([
    { ...result, id: 'github-999999', repo: 'ExampleAuthor/NewAddon' },
  ]);
  await persistCatalogEntry(extra.id);
  assert.equal(catalog.filter((c) => c.discovered).length, 500);
  assert.ok(catalog.some((c) => c.id === result.id));
  assert.ok(catalog.some((c) => c.id === extra.id));
});

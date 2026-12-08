import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zipSync, strToU8 } from 'fflate';
import { compatibleAsset, parseToc, safeArchive } from '../server/core.ts';
import type { Release } from '../src/model.ts';
const release: Release = {
  id: '1',
  tag: 'v1',
  publishedAt: '',
  url: '',
  body: '',
  assets: [
    {
      name: 'Addon-v1.zip',
      size: 10,
      browser_download_url: 'https://github.com/test/test/releases/download/v1/a.zip',
    },
  ],
  metadata: [{ filename: 'Addon-v1.zip', metadata: [{ flavor: 'classic', interface: 11509 }] }],
};
test('compatibility requires explicit publisher metadata, not a generic ZIP name', () => {
  assert.equal(compatibleAsset(release, 'classic')?.name, 'Addon-v1.zip');
  assert.equal(compatibleAsset(release, 'retail'), undefined);
  assert.equal(compatibleAsset({ ...release, metadata: [] }, 'classic'), undefined);
  assert.equal(
    compatibleAsset(
      { ...release, metadata: release.metadata.map((m) => ({ ...m, nolib: true })) },
      'classic',
    ),
    undefined,
  );
});
test('metadata may declare multiple variants for one package', () => {
  const multi = {
    ...release,
    metadata: [
      {
        ...release.metadata[0],
        metadata: [
          { flavor: 'forever', interface: 16001 },
          { flavor: 'mainline', interface: 120200 },
        ],
      },
    ],
  };
  assert.ok(compatibleAsset(multi, 'forever'));
  assert.ok(compatibleAsset(multi, 'retail'));
  assert.equal(compatibleAsset(multi, 'mists'), undefined);
});
test('TOC parsing handles color tags and multiple interface fields without executing content', () => {
  assert.deepEqual(
    parseToc(
      '## Title: |cff00ff00Example|r\n## Version: v2\n## Interface: 120200, 120105\n## Interface-Classic: 11509\nprint("do not run")',
      'Fallback',
    ),
    { title: 'Example', version: 'v2', interfaces: ['120200', '120105', '11509'] },
  );
  assert.equal(parseToc('', 'Fallback').version, 'Unknown');
});
function archive(files: Record<string, string>) {
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}
test('valid multi-folder addon package is accepted', () => {
  const files = safeArchive(
    archive({
      'Addon/Addon.toc': '## Title: Test',
      'Addon/main.lua': 'print("hi")',
      'Addon_Options/Options.toc': '## Title: Options',
    }),
  );
  assert.equal(Object.keys(files).length, 3);
});
for (const unsafe of [
  '../Escape/file.lua',
  'Addon/../../Escape.lua',
  '/absolute/file.lua',
  'Addon\\escape.lua',
  'C:/escape.lua',
  'Addon/con.txt',
  'Addon/trailing. /a.lua',
])
  test(`rejects unsafe path ${unsafe}`, () =>
    assert.throws(() => safeArchive(archive({ 'Addon/Addon.toc': '', [unsafe]: 'no' })), /Unsafe/));
test('case-insensitive path collisions and executable payloads are rejected', () => {
  assert.throws(
    () =>
      safeArchive(archive({ 'Addon/Addon.toc': '', 'Addon/main.lua': '', 'Addon/MAIN.lua': '' })),
    /Duplicate/,
  );
  assert.throws(
    () => safeArchive(archive({ 'Addon/Addon.toc': '', 'Addon/setup.exe': '' })),
    /Executable/,
  );
});
test('requires installable TOC layout, rejects broken archive', () => {
  assert.throws(() => safeArchive(archive({ 'source/README.md': 'not packaged' })), /TOC/);
  assert.throws(() => safeArchive(new Uint8Array([1, 2, 3])), /Invalid/);
});
test('rejects Unix symlinks before extracting', () => {
  const zip = archive({ 'Addon/Addon.toc': '', 'Addon/link': '../../escape' }),
    v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  for (let p = 0; p + 46 < zip.length; p++)
    if (v.getUint32(p, true) === 0x02014b50) {
      v.setUint32(p + 38, 0xa1ff0000, true);
      break;
    }
  assert.throws(() => safeArchive(zip), /symbolic/);
});
test('declared expansion budget is enforced before decompression', () => {
  const zip = archive({ 'Addon/Addon.toc': '' }),
    v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  for (let p = 0; p + 46 < zip.length; p++)
    if (v.getUint32(p, true) === 0x02014b50) {
      v.setUint32(p + 24, 200 * 1024 * 1024, true);
      break;
    }
  assert.throws(() => safeArchive(zip), /expansion/);
});

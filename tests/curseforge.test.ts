import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  normalizeCurseRelease,
  setCurseforgeKey,
  curseforgeRequest,
  curseforgeDownload,
  curseforgeStatus,
  releaseNotesText,
} from '../server/curseforge.ts';
const project = {
  gameId: 1,
  allowModDistribution: true,
  links: { websiteUrl: 'https://www.curseforge.com/wow/addons/controllerforever' },
  latestFilesIndexes: [{ fileId: 10, gameVersion: '1.60.1', gameVersionTypeId: 88568 }],
};
const file = {
  id: 10,
  releaseType: 1,
  isAvailable: true,
  displayName: 'ControllerForever 1.0',
  fileDate: '2026-12-08T00:00:00Z',
  fileName: 'ControllerForever.zip',
  fileLength: 200,
  downloadUrl: 'https://edge.forgecdn.net/files/example.zip',
  hashes: [{ algo: 1, value: '0'.repeat(40) }],
  dependencies: [],
};
test('CurseForge normalization maps declared Forever version metadata and file checksum', () => {
  const r = normalizeCurseRelease(project, [file], 'notes');
  assert.equal(r.id, '10');
  assert.equal(r.assets[0].sha1, '0'.repeat(40));
  assert.deepEqual(r.metadata[0].metadata, [{ flavor: 'forever', interface: 16001 }]);
  assert.equal(r.body, 'notes');
});
test('distribution opt-outs, missing downloads, and wrong game are refused', () => {
  assert.throws(
    () => normalizeCurseRelease({ ...project, allowModDistribution: false }, [file], ''),
    /third-party/,
  );
  assert.throws(
    () => normalizeCurseRelease({ ...project, gameId: 432 }, [file], ''),
    /third-party/,
  );
  assert.throws(
    () => normalizeCurseRelease(project, [{ ...file, downloadUrl: null }], ''),
    /stable/,
  );
});
test('stable release selection excludes beta, unavailable and early access files; unknown flavor never guessed', () => {
  const r = normalizeCurseRelease(
    { ...project, latestFilesIndexes: [] },
    [
      file,
      { ...file, id: 11, releaseType: 2, fileDate: '2026-12-09' },
      { ...file, id: 12, isAvailable: false },
      { ...file, id: 13, isEarlyAccessContent: true },
    ],
    '',
  );
  assert.equal(r.id, '10');
  assert.deepEqual(r.metadata[0].metadata, []);
});
test('required dependencies stay explicit, embedded and optional dependencies do not block', () => {
  assert.deepEqual(
    normalizeCurseRelease(
      project,
      [
        {
          ...file,
          dependencies: [
            { modId: 1, relationType: 1 },
            { modId: 2, relationType: 2 },
            { modId: 3, relationType: 3 },
          ],
        },
      ],
      '',
    ).requiredDependencies,
    ['3'],
  );
});
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'thumbforge-curl-test-'));
const originalPath = process.env.PATH;
await fs.writeFile(
  path.join(temp, 'curl'),
  `#!/usr/bin/env node
process.stdin.resume();process.stdin.on('end',()=>{process.stdout.write(Buffer.from(process.env.CF_TEST_BODY||'','base64'));process.stdout.write('\\nTHUMBFORGE_HTTP:'+(process.env.CF_TEST_STATUS||'200'));process.stdout.write('\\nTHUMBFORGE_REDIRECT:'+(process.env.CF_TEST_REDIRECT||''));});\n`,
  { mode: 0o755 },
);
after(async () => {
  process.env.PATH = originalPath;
  delete process.env.CF_TEST_BODY;
  delete process.env.CF_TEST_STATUS;
  delete process.env.CF_TEST_REDIRECT;
  setCurseforgeKey('');
  await fs.rm(temp, { recursive: true, force: true });
});
test('transport keeps credentials session-only, restricts hosts, checks status/size/checksum', async () => {
  process.env.PATH = temp + path.delimiter + originalPath;
  setCurseforgeKey('test-only-secret-not-a-real-key');
  assert.equal(curseforgeStatus().configured, true);
  process.env.CF_TEST_BODY = Buffer.from('test response').toString('base64');
  assert.equal(
    new TextDecoder().decode(await curseforgeRequest('https://api.curseforge.com/v1/games', 100)),
    'test response',
  );
  await assert.rejects(() => curseforgeRequest('https://evil.example/file', 100), /host/);
  await assert.rejects(
    () => curseforgeRequest('https://api.curseforge.com@evil.example/file', 100),
    /host/,
  );
  await assert.rejects(
    () => curseforgeRequest('https://edge.forgecdn.net/file', 1, false),
    /size limit/,
  );
  process.env.CF_TEST_STATUS = '403';
  await assert.rejects(
    () => curseforgeRequest('https://api.curseforge.com/v1/games', 100),
    /denied/,
  );
  process.env.CF_TEST_STATUS = '302';
  process.env.CF_TEST_REDIRECT = 'https://evil.example/steal';
  await assert.rejects(
    () => curseforgeRequest('https://edge.forgecdn.net/start', 100, false),
    /host/,
  );
  process.env.CF_TEST_REDIRECT = 'https://mediafilez.forgecdn.net/repeat';
  await assert.rejects(
    () => curseforgeRequest('https://edge.forgecdn.net/start', 100, false),
    /Too many/,
  );
  delete process.env.CF_TEST_REDIRECT;
  process.env.CF_TEST_STATUS = '200';
  await assert.rejects(
    () =>
      curseforgeDownload({
        name: 'x.zip',
        size: 1,
        browser_download_url: 'https://edge.forgecdn.net/file',
      }),
    /checksum is required/,
  );
  await assert.rejects(
    () =>
      curseforgeDownload({
        name: 'addon.zip',
        size: 10,
        browser_download_url: 'https://edge.forgecdn.net/file',
        sha1: '0'.repeat(40),
      }),
    /checksum/,
  );
  assert.throws(() => setCurseforgeKey('line\nbreak'), /valid API key/);
  setCurseforgeKey('');
  await assert.rejects(
    () => curseforgeRequest('https://api.curseforge.com/v1/games', 100),
    /Connect/,
  );
});

test('release note HTML is displayed as readable text without active markup', () => {
  assert.equal(
    releaseNotesText('<p>Home &gt; &quot;Binds&quot;</p><ul><li>Use &#89; &amp; LT</li></ul>'),
    'Home > "Binds"\n• Use Y & LT',
  );
  assert.equal(
    releaseNotesText('&lt;script&gt;plain text&lt;/script&gt;'),
    '<script>plain text</script>',
  );
});

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { readDownloadHistory, recordDownload } from '../server/download-history.ts';

const previousDataDir = process.env.THUMBFORGE_DATA_DIR;
const source = {
  provider: 'github',
  projectId: 'example',
  releaseId: 'release-1',
  version: '1.0',
  fileName: 'Example.zip',
  variant: 'forever',
};

let directory: string;
let dataDir: string;
let historyFile: string;

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'thumbforge-download-history-'));
  dataDir = path.join(directory, 'data');
  historyFile = path.join(dataDir, 'download-history.json');
  process.env.THUMBFORGE_DATA_DIR = dataDir;
});

afterEach(async () => {
  if (previousDataDir === undefined) delete process.env.THUMBFORGE_DATA_DIR;
  else process.env.THUMBFORGE_DATA_DIR = previousDataDir;
  await fs.rm(directory, { recursive: true, force: true });
});

test('history survives a fresh module load and stores only download metadata', async () => {
  assert.deepEqual(await readDownloadHistory(), []);
  const input = {
    ...source,
    fileName: '../escape.zip',
    url: 'https://example.invalid/never-persist-this',
    apiKey: 'fixture-secret-never-persist-this',
  };
  await recordDownload(input, Buffer.from('abc'));

  const reloaded = await import(
    new URL('../server/download-history.ts?reload', import.meta.url).href
  );
  const history = await reloaded.readDownloadHistory();
  assert.equal(history.length, 1);
  const [download] = history;
  assert.equal(download.provider, source.provider);
  assert.equal(download.fileName, input.fileName);
  assert.equal(download.bytes, 3);
  assert.equal(download.sha256, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.ok(Number.isFinite(Date.parse(download.downloadedAt)));
  assert.deepEqual(await fs.readdir(directory), ['data']);
  assert.deepEqual(await fs.readdir(dataDir), ['download-history.json']);
  const persisted = await fs.readFile(historyFile, 'utf8');
  assert.deepEqual(JSON.parse(persisted), history);
  assert.doesNotMatch(persisted, /never-persist-this/);
});

test('concurrent writes preserve distinct downloads and retain the newest 200', async () => {
  await Promise.all(
    Array.from({ length: 205 }, (_, index) =>
      recordDownload({ ...source, releaseId: String(index) }, Buffer.from([index])),
    ),
  );

  const history = await readDownloadHistory();
  assert.deepEqual(
    history.map(({ releaseId }) => releaseId),
    Array.from({ length: 200 }, (_, index) => String(204 - index)),
  );
  assert.equal(new Set(history.map(({ id }) => id)).size, 200);
  assert.deepEqual(await fs.readdir(dataDir), ['download-history.json']);
});

test('a repeated download refreshes metadata while differing identity fields remain distinct', async () => {
  const targetPath = path.join(directory, 'game', 'Interface', 'AddOns');
  const differentSources = [
    { ...source, provider: 'curseforge' },
    { ...source, projectId: 'another-project' },
    { ...source, releaseId: 'release-2' },
    { ...source, fileName: 'Other.zip' },
    { ...source, variant: 'retail' },
    { ...source, targetPath },
  ];
  await recordDownload(source, Buffer.from('abc'));
  const [first] = await readDownloadHistory();
  await Promise.all(differentSources.map((input) => recordDownload(input, Buffer.from('abc'))));
  await recordDownload({ ...source, version: '1.0 revised' }, Buffer.from('defg'));

  const [replacement, ...remaining] = await readDownloadHistory();
  assert.equal(remaining.length, differentSources.length);
  assert.ok(remaining.every((download) => download.id !== first.id));
  assert.notEqual(replacement.id, first.id);
  assert.notEqual(replacement.sha256, first.sha256);
  assert.equal(replacement.version, '1.0 revised');
  assert.equal(replacement.bytes, 4);
  assert.ok(Date.parse(replacement.downloadedAt) >= Date.parse(first.downloadedAt));
  assert.equal(remaining[0].targetPath, targetPath);
});

test('invalid saved data gives a fixed error and a failed write does not stall later writes', async () => {
  await fs.mkdir(dataDir);
  await fs.writeFile(historyFile, '[invalid private content');
  await assert.rejects(readDownloadHistory, { message: 'Saved download history is invalid.' });
  await fs.writeFile(historyFile, '[{"fileName":"Example.zip"}]');
  await assert.rejects(recordDownload(source, Buffer.from('abc')), {
    message: 'Saved download history is invalid.',
  });
  await fs.writeFile(historyFile, '[]');
  await recordDownload(source, Buffer.from('abc'));
  assert.equal((await readDownloadHistory()).length, 1);
});

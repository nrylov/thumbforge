import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { createServer } from 'node:net';
import { once } from 'node:events';
import path from 'node:path';
import os from 'node:os';

test('local API rejects cross-origin/unauthenticated access and never logs malformed credential bodies', async () => {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = (listener.address() as { port: number }).port;
  await new Promise<void>((resolve) => listener.close(() => resolve()));
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'thumbforge-api-'));
  const child = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts', '--production'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      THUMBFORGE_DATA_DIR: directory,
      CURSEFORGE_API_KEY: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Test API server did not start.')), 15000);
      child.stdout.on('data', (chunk) => {
        if (chunk.toString().includes('Thumbforge:')) {
          clearTimeout(timeout);
          resolve();
        }
      });
      child.on('error', (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      child.on('exit', (code) => {
        clearTimeout(timeout);
        reject(new Error(`Test server exited: ${code}`));
      });
    });
    const base = `http://127.0.0.1:${port}`;
    const bootstrap = await fetch(base + '/api/bootstrap');
    assert.equal(bootstrap.status, 200);
    const { token } = await bootstrap.json();
    assert.equal((await fetch(base + '/api/state')).status, 403);
    assert.equal(
      (
        await fetch(base + '/api/state', {
          headers: { 'X-Thumbforge-Token': token, Origin: 'https://example.com' },
        })
      ).status,
      403,
    );
    const sensitive = 'do-not-store-this-sensitive-test-value';
    const result = await fetch(base + '/api/providers/curseforge', {
      method: 'POST',
      headers: { 'X-Thumbforge-Token': token, 'Content-Type': 'application/json' },
      body: '{"key":"' + sensitive + '"',
    });
    assert.equal(result.status, 400);
    assert.deepEqual(await result.json(), { error: 'Invalid JSON request.' });
    const state = await (
      await fetch(base + '/api/state', { headers: { 'X-Thumbforge-Token': token } })
    ).json();
    assert.ok(
      state.activity.some((a: { message: string }) => a.message === 'Invalid JSON request.'),
    );
    assert.equal(JSON.stringify(state).includes(sensitive), false);
    assert.equal(
      (await fs.readFile(path.join(directory, 'activity.json'), 'utf8')).includes(sensitive),
      false,
    );
    const status = await (
      await fetch(base + '/api/providers', { headers: { 'X-Thumbforge-Token': token } })
    ).json();
    assert.deepEqual(status, { curseforge: { configured: false, search: 'pending-approval' } });
  } finally {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await once(child, 'exit');
    }
    await fs.rm(directory, { recursive: true, force: true });
  }
});

import http from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { catalog, findCatalogEntry, registerDiscoveries, persistCatalogEntry } from './catalog.ts';
import { searchAddons } from './search.ts';
import { curseforgeStatus, testCurseforgeKey, setCurseforgeKey } from './curseforge.ts';
import { latestCatalogRelease } from './providers.ts';
import {
  initialize,
  state,
  install,
  pin,
  remove,
  rollback,
  scan,
  suggestedRoots,
  setAuto,
  log,
  dataRoot,
  configureTarget,
  setAddonAuto,
} from './library.ts';
import { variants, type Variant } from '../src/model.ts';
const port = Number(process.env.PORT || 4173),
  host = `127.0.0.1:${port}`,
  token = randomBytes(32).toString('hex');
await initialize();
const production = process.argv.includes('--production');
const vite = production
  ? null
  : await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
let mutation = Promise.resolve();
async function serialize<T>(fn: () => Promise<T>): Promise<T> {
  let result!: T;
  const run = mutation.then(async () => {
    result = await fn();
  });
  mutation = run.catch(() => {});
  await run;
  return result;
}
const server = http.createServer(async (req, res) => {
  const json = (status: number, data: unknown) => {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(JSON.stringify(data));
  };
  if (req.headers.host !== host) {
    json(403, { error: `Open http://${host} instead.` });
    return;
  }
  if (req.headers.origin && req.headers.origin !== `http://${host}`) {
    json(403, { error: 'Cross-origin access refused.' });
    return;
  }
  const url = new URL(req.url || '/', `http://${host}`);
  if (url.pathname === '/api/bootstrap' && req.method === 'GET') {
    json(200, { token });
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    const supplied = String(req.headers['x-thumbforge-token'] || '');
    if (
      !/^([a-f0-9]{64})$/.test(supplied) ||
      !timingSafeEqual(Buffer.from(supplied), Buffer.from(token))
    ) {
      json(403, { error: 'Reload Thumbforge to reconnect.' });
      return;
    }
    try {
      if (req.method === 'GET' && url.pathname === '/api/search') {
        const result = await searchAddons(
          url.searchParams.get('q') || '',
          Number(url.searchParams.get('page') || '1'),
        );
        json(200, { ...result, items: registerDiscoveries(result.items) });
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/catalog') {
        const current = await state();
        json(200, {
          catalog: catalog.filter(
            (c) => !c.discovered || current.installed.some((i) => i.projectId === c.id),
          ),
          providers: [
            { id: 'github', name: 'GitHub Releases', status: 'active' },
            {
              id: 'curseforge',
              name: 'CurseForge',
              status: curseforgeStatus().configured ? 'known-projects' : 'needs-key',
              message: 'Known project downloads supported. Full search awaits approved API access.',
            },
          ],
        });
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/providers') {
        json(200, { curseforge: curseforgeStatus() });
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/state') {
        json(200, await serialize(state));
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/installations') {
        const selected = (await state()).targets;
        const roots = [...new Set([...Object.values(selected), ...suggestedRoots()])];
        const found = await Promise.all(
          roots.map(async (root) => {
            try {
              return await scan(root!);
            } catch {
              return { installations: [], warnings: [] };
            }
          }),
        );
        json(200, {
          installations: [
            ...new Map(found.flatMap((r) => r.installations).map((i) => [i.path, i])).values(),
          ],
          warnings: found.flatMap((r) => r.warnings),
        });
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/roots') {
        json(200, { roots: suggestedRoots(), sandbox: dataRoot });
        return;
      }
      if (req.method === 'GET' && url.pathname.startsWith('/api/release/')) {
        const c = findCatalogEntry(url.pathname.split('/').pop() || '');
        if (!c) throw new Error('Unknown project.');
        json(200, await latestCatalogRelease(c, url.searchParams.get('refresh') === '1'));
        return;
      }
      if (req.method === 'POST') {
        let raw = '';
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 8192) throw new Error('Request too large.');
        }
        let body: any;
        try {
          body = JSON.parse(raw || '{}');
        } catch {
          throw new Error('Invalid JSON request.');
        }
        if (!body || typeof body !== 'object' || Array.isArray(body))
          throw new Error('Invalid request object.');
        if (url.pathname === '/api/providers/curseforge') {
          if (typeof body.key !== 'string') throw new Error('API key is required.');
          const result = await serialize(async () => {
            if (!body.key) {
              setCurseforgeKey('');
              return curseforgeStatus();
            }
            return testCurseforgeKey(body.key);
          });
          json(200, { curseforge: result });
          return;
        }
        if (url.pathname === '/api/scan') {
          if (typeof body.path !== 'string') throw new Error('Folder path is required.');
          json(200, await scan(body.path));
          return;
        }
        if (url.pathname === '/api/target') {
          if (
            !variants.some((v) => v.id === body.variant) ||
            (body.path !== null && typeof body.path !== 'string')
          )
            throw new Error('Invalid installation selection.');
          await serialize(() => configureTarget(body.variant, body.path));
          json(200, await state());
          return;
        }
        if (url.pathname === '/api/settings') {
          if (typeof body.autoUpdate !== 'boolean') throw new Error('Invalid update setting.');
          await serialize(() => setAuto(body.autoUpdate));
          json(200, await state());
          return;
        }
        if (!variants.some((v) => v.id === body.variant) || !findCatalogEntry(body.id))
          throw new Error('Unknown addon or variant.');
        const v = body.variant as Variant;
        await serialize(async () => {
          if (url.pathname === '/api/install') {
            await persistCatalogEntry(body.id);
            await install(body.id, v, body.automatic === true);
          } else if (url.pathname === '/api/addon-settings') {
            if (typeof body.autoUpdate !== 'boolean') throw new Error('Invalid update policy.');
            await setAddonAuto(body.id, v, body.autoUpdate);
          } else if (url.pathname === '/api/pin') {
            if (typeof body.pinned !== 'boolean') throw new Error('Invalid pin setting.');
            await pin(body.id, v, body.pinned);
          } else if (url.pathname === '/api/remove') await remove(body.id, v);
          else if (url.pathname === '/api/rollback') await rollback(body.id, v);
          else throw new Error('Unknown action.');
        });
        json(200, await state());
        return;
      }
      json(404, { error: 'Unknown endpoint.' });
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unexpected error';
      if (url.pathname !== '/api/search') log(message, 'error');
      json(400, { error: message });
    }
    return;
  }
  if (vite) {
    vite.middlewares(req, res, () => {
      res.writeHead(404);
      res.end();
    });
    return;
  }
  try {
    const requested = decodeURIComponent(url.pathname);
    const file = requested === '/' ? 'index.html' : requested.slice(1);
    const target = path.resolve('dist', file);
    if (!target.startsWith(path.resolve('dist') + path.sep)) throw new Error();
    const data = await fs.readFile(target);
    res.writeHead(200, {
      'Content-Type': target.endsWith('.js')
        ? 'text/javascript'
        : target.endsWith('.css')
          ? 'text/css'
          : target.endsWith('.svg')
            ? 'image/svg+xml'
            : 'text/html',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
});
server.listen(port, '127.0.0.1', () =>
  console.log(
    `Thumbforge: http://${host}\nSandbox: ${dataRoot}\nSelected game installations support real addon writes; unselected versions use the sandbox.`,
  ),
);

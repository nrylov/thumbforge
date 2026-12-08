import { archiveLimits } from '../src/model.ts';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import type { Release, ReleaseAsset } from '../src/model.ts';
let apiKey = process.env.CURSEFORGE_API_KEY || '';
const cache = new Map<string, { expires: number; release: Release }>();
export function clearCurseforgeCache(project: string) {
  cache.delete(project);
}
export const curseforgeStatus = () => ({
  configured: !!apiKey,
  search: 'pending-approval' as const,
});
export function setCurseforgeKey(value: string) {
  if (value && !/^[\x21-\x7e]{10,256}$/.test(value))
    throw new Error('Enter a valid API key without spaces or line breaks.');
  apiKey = value;
  cache.clear();
}
function allowedURL(input: string, api: boolean) {
  const url = new URL(input);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    (api
      ? url.hostname !== 'api.curseforge.com'
      : !['edge.forgecdn.net', 'mediafilez.forgecdn.net'].includes(url.hostname))
  )
    throw new Error('Unsupported CurseForge download host.');
  return url.href;
}
// curl matches the verified official API requests on this development host.
// The key travels only over stdin, never in arguments, URLs, files, or logs.
// Each redirect is checked against the same explicit host allowlist before sending credentials.
export async function curseforgeRequest(
  url: string,
  limit: number,
  api = true,
  redirects = 0,
): Promise<Uint8Array> {
  if (redirects > 3) throw new Error('Too many CurseForge download redirects.');
  if (!apiKey)
    throw new Error('Connect your CurseForge API key in Settings to use ControllerForever.');
  const endpoint = allowedURL(url, api),
    key = apiKey;
  return new Promise((resolve, reject) => {
    const child = spawn(process.platform === 'win32' ? 'curl.exe' : 'curl', [
      '--disable',
      '--silent',
      '--show-error',
      '--proto',
      '=https',
      '--connect-timeout',
      '15',
      '--max-time',
      '90',
      '--request',
      'GET',
      '--header',
      'Accept: application/json',
      '--header',
      '@-',
      '--url',
      endpoint,
      '--write-out',
      '\nTHUMBFORGE_HTTP:%{http_code}\nTHUMBFORGE_REDIRECT:%{redirect_url}',
    ]);
    const chunks: Buffer[] = [];
    let size = 0,
      stopped = false;
    const fail = (message: string) => {
      if (stopped) return;
      stopped = true;
      child.kill();
      reject(new Error(message));
    };
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit + 8192) fail('CurseForge response exceeds the download size limit.');
      else chunks.push(chunk);
    });
    child.stderr.resume();
    child.stdin.on('error', () => {});
    child.on('error', () =>
      fail('Could not launch curl. Install curl to enable the CurseForge integration.'),
    );
    child.on('close', (code) => {
      if (stopped) return;
      stopped = true;
      const all = Buffer.concat(chunks),
        marker = all.lastIndexOf('\nTHUMBFORGE_HTTP:');
      const status = marker >= 0 ? Number(all.subarray(marker + 17, marker + 20).toString()) : 0;
      if (code !== 0) {
        reject(
          new Error('CurseForge request failed or timed out. Check your connection and retry.'),
        );
        return;
      }
      if ([301, 302, 303, 307, 308].includes(status)) {
        const redirectMarker = all.lastIndexOf('\nTHUMBFORGE_REDIRECT:');
        if (redirectMarker < 0) {
          reject(new Error('Missing download redirect destination.'));
          return;
        }
        const location = all
          .subarray(redirectMarker + 21)
          .toString()
          .trim();
        resolve(curseforgeRequest(location, limit, api, redirects + 1));
        return;
      }
      if (status !== 200) {
        reject(
          new Error(
            status === 401 || status === 403
              ? 'CurseForge denied this request. Check API key access in Settings.'
              : status === 429
                ? 'CurseForge rate limit reached. Try again later.'
                : `CurseForge returned HTTP ${status}.`,
          ),
        );
        return;
      }
      const body = all.subarray(0, marker);
      if (body.length > limit) {
        reject(new Error('Download exceeds size limit.'));
        return;
      }
      resolve(body);
    });
    child.stdin.end('x-api-key: ' + key + '\n');
  });
}
async function api(endpoint: string) {
  const raw = await curseforgeRequest('https://api.curseforge.com/v1/' + endpoint, 4 * 1024 * 1024);
  try {
    return JSON.parse(new TextDecoder().decode(raw)).data;
  } catch {
    throw new Error('CurseForge returned an invalid JSON response.');
  }
}
const flavors: Record<number, string> = {
  88568: 'forever',
  517: 'mainline',
  67408: 'classic',
  79434: 'mists',
};
export function normalizeCurseRelease(project: any, files: any[], notes: string): Release {
  if (project?.gameId !== 1 || project.allowModDistribution === false)
    throw new Error('This project is not available for third-party WoW distribution.');
  const stable = files
    .filter(
      (f) =>
        f.releaseType === 1 &&
        f.isAvailable !== false &&
        !f.isEarlyAccessContent &&
        typeof f.downloadUrl === 'string',
    )
    .sort((a, b) => Date.parse(b.fileDate) - Date.parse(a.fileDate));
  const file = stable[0];
  if (!file) throw new Error('No downloadable stable release is available.');
  const versions = [
    ...(file.sortableGameVersions || []).map((v: any) => ({
      version: v.gameVersionName,
      type: v.gameVersionTypeId,
    })),
    ...(project.latestFilesIndexes || [])
      .filter((i: any) => i.fileId === file.id)
      .map((i: any) => ({ version: i.gameVersion, type: i.gameVersionTypeId })),
  ];
  const metadata = versions.flatMap(({ version, type }: any) => {
    const parts = typeof version === 'string' && version.match(/^(\d+)\.(\d+)\.(\d+)$/),
      flavor = flavors[type];
    return parts && flavor
      ? [
          {
            flavor,
            interface: Number(parts[1]) * 10000 + Number(parts[2]) * 100 + Number(parts[3]),
          },
        ]
      : [];
  });
  const sha1 = file.hashes?.find(
    (h: any) => h.algo === 1 && /^[a-f0-9]{40}$/i.test(h.value),
  )?.value;
  return {
    id: String(file.id),
    tag: file.displayName,
    publishedAt: file.fileDate,
    url: project.links?.websiteUrl || 'https://www.curseforge.com/wow/addons/controllerforever',
    body: notes,
    assets: [
      { name: file.fileName, size: file.fileLength, browser_download_url: file.downloadUrl, sha1 },
    ],
    metadata: [{ filename: file.fileName, metadata }],
    requiredDependencies: (file.dependencies || [])
      .filter((d: any) => d.relationType === 3)
      .map((d: any) => String(d.modId)),
  };
}
export function releaseNotesText(html: string) {
  const entities: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
  };
  return html
    .replace(/<br\s*\/?\s*>|<\/(?:p|div|li|ul|ol|h[1-6])>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '• ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (_, entity: string) => {
      if (entity.startsWith('#')) {
        const code =
          entity[1].toLowerCase() === 'x'
            ? parseInt(entity.slice(2), 16)
            : parseInt(entity.slice(1), 10);
        return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
      }
      return entities[entity.toLowerCase()] || '';
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 24000);
}
export async function curseforgeRelease(projectId: string): Promise<Release> {
  if (!/^\d+$/.test(projectId)) throw new Error('Invalid CurseForge project ID.');
  if (!apiKey)
    throw new Error('Connect your CurseForge API key in Settings to use ControllerForever.');
  const hit = cache.get(projectId);
  if (hit && hit.expires > Date.now()) return hit.release;
  const [project, files] = await Promise.all([
    api('mods/' + projectId),
    api('mods/' + projectId + '/files?pageSize=50'),
  ]);
  const normalized = normalizeCurseRelease(project, files, '');
  // Changelog is text in the UI. Never insert untrusted provider HTML.
  const rawNotes = await api(`mods/${projectId}/files/${normalized.id}/changelog`).catch(
    () => null,
  );
  normalized.body =
    typeof rawNotes === 'string'
      ? releaseNotesText(rawNotes)
      : 'Release notes unavailable. Visit the author’s project page for setup instructions.';
  cache.set(projectId, { expires: Date.now() + 15 * 60 * 1000, release: normalized });
  return normalized;
}
export async function curseforgeDownload(asset: ReleaseAsset) {
  if (!asset.sha1 || !/^[a-f0-9]{40}$/i.test(asset.sha1))
    throw new Error(
      'A valid publisher checksum is required before installing this CurseForge file.',
    );
  const data = await curseforgeRequest(
    asset.browser_download_url,
    archiveLimits.downloadBytes,
    false,
  );
  if (asset.sha1 && createHash('sha1').update(data).digest('hex') !== asset.sha1.toLowerCase())
    throw new Error(
      'The downloaded archive does not match the publisher checksum. Nothing was installed.',
    );
  return data;
}
export async function testCurseforgeKey(key: string) {
  const previous = apiKey;
  setCurseforgeKey(key);
  try {
    const release = await curseforgeRelease('1715514');
    return { configured: true, search: 'pending-approval', release: release.tag };
  } catch (e) {
    setCurseforgeKey(previous);
    throw e;
  }
}

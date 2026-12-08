import type { Release, ReleaseAsset } from '../src/model.ts';

const api = 'https://api.github.com';
const repoPattern = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?\/(?!\.{1,2}$)[\w.-]{1,100}$/i;
const assetPath = /^\/repositories\/[1-9]\d*\/releases\/assets\/[1-9]\d*$/;
const cache = new Map<string | number, { expires: number; release: Release }>();

export function clearGithubCache(repo: string, expectedRepositoryId?: number) {
  cache.delete(expectedRepositoryId ?? repo);
}

export async function limitedFetch(url: string, limit: number): Promise<Uint8Array> {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !['api.github.com', 'github.com'].includes(u.hostname))
    throw new Error('Unsupported upstream host.');
  const binaryAsset = u.origin === api && assetPath.test(u.pathname);
  const response = await fetch(url, {
    headers: {
      Accept: binaryAsset ? 'application/octet-stream' : 'application/vnd.github+json',
      'User-Agent': 'Thumbforge-POC',
    },
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) {
    if (response.status === 403 || response.status === 429)
      throw new Error(
        'GitHub rate limit or access restriction. Try again later; cached releases remain available.',
      );
    throw new Error(`GitHub returned ${response.status}.`);
  }
  if (Number(response.headers.get('content-length')) > limit)
    throw new Error('Download exceeds size limit.');
  const reader = response.body!.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) throw new Error('Download exceeds size limit.');
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function isGithubId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

async function verifyRepository(endpoint: string, expectedRepositoryId: number): Promise<string> {
  const raw: {
    id?: unknown;
    full_name?: unknown;
    private?: unknown;
    disabled?: unknown;
    visibility?: unknown;
  } | null = JSON.parse(new TextDecoder().decode(await limitedFetch(endpoint, 2 * 1024 * 1024)));
  if (
    raw?.id !== expectedRepositoryId ||
    raw.private !== false ||
    (raw.visibility !== undefined && raw.visibility !== 'public') ||
    raw.disabled === true ||
    typeof raw.full_name !== 'string' ||
    !repoPattern.test(raw.full_name)
  )
    throw new Error('GitHub could not verify this addon repository.');
  return raw.full_name;
}

function matchesReleaseUrl(value: unknown, repo: string, path: string, suffix: string): boolean {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    if (
      url.origin !== 'https://github.com' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return false;
    const prefix = `/${repo}/releases/${path}/`;
    const pathname = decodeURIComponent(url.pathname);
    return (
      pathname.slice(0, prefix.length).toLowerCase() === prefix.toLowerCase() &&
      pathname.slice(prefix.length) === suffix
    );
  } catch {
    return false;
  }
}

function identifiedReleaseAssets(
  raw: { tag_name?: unknown; html_url?: unknown; assets?: unknown },
  repo: string,
  endpoint: string,
): ReleaseAsset[] {
  const { tag_name: tag, html_url: url, assets } = raw;
  if (
    typeof tag !== 'string' ||
    !tag ||
    !matchesReleaseUrl(url, repo, 'tag', tag) ||
    !Array.isArray(assets)
  )
    throw new Error('GitHub returned an invalid release for this addon repository.');

  return assets.map((asset) => {
    if (
      !isGithubId(asset?.id) ||
      typeof asset.name !== 'string' ||
      !asset.name ||
      typeof asset.size !== 'number' ||
      !Number.isSafeInteger(asset.size) ||
      asset.size < 0 ||
      !matchesReleaseUrl(asset.browser_download_url, repo, 'download', `${tag}/${asset.name}`)
    )
      throw new Error('GitHub returned an invalid asset for this addon release.');
    return {
      name: asset.name,
      size: asset.size,
      browser_download_url: `${endpoint}/releases/assets/${asset.id}`,
    };
  });
}

export async function githubRelease(repo: string, expectedRepositoryId?: number): Promise<Release> {
  if (expectedRepositoryId !== undefined && !isGithubId(expectedRepositoryId))
    throw new Error('Invalid GitHub repository ID.');
  const key = expectedRepositoryId ?? repo;
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.release;

  // GitHub's numeric repository alias also serves releases and assets, including after renames.
  const endpoint =
    expectedRepositoryId === undefined ? `${api}/repos/${repo}` : `${api}/repositories/${key}`;
  const canonicalRepo =
    expectedRepositoryId === undefined
      ? undefined
      : await verifyRepository(endpoint, expectedRepositoryId);
  const raw = JSON.parse(
    new TextDecoder().decode(await limitedFetch(`${endpoint}/releases/latest`, 2 * 1024 * 1024)),
  );
  const assets: ReleaseAsset[] =
    canonicalRepo === undefined
      ? raw.assets.map((a: ReleaseAsset) => ({
          name: a.name,
          size: a.size,
          browser_download_url: a.browser_download_url,
        }))
      : identifiedReleaseAssets(raw, canonicalRepo, endpoint);
  const metadataAsset = assets.find((asset) => asset.name === 'release.json');
  let metadata = [];
  if (metadataAsset) {
    const manifest = JSON.parse(
      new TextDecoder().decode(await limitedFetch(metadataAsset.browser_download_url, 512 * 1024)),
    );
    if (Array.isArray(manifest.releases))
      metadata = manifest.releases.filter(
        (r: any) =>
          typeof r.filename === 'string' &&
          Array.isArray(r.metadata) &&
          r.metadata.every(
            (m: any) => typeof m.flavor === 'string' && Number.isFinite(m.interface),
          ),
      );
  }
  const release: Release = {
    id: String(raw.id),
    tag: String(raw.tag_name),
    publishedAt: String(raw.published_at),
    url: raw.html_url,
    body: String(raw.body || '').slice(0, 24000),
    assets,
    metadata,
  };
  cache.set(key, { expires: Date.now() + 15 * 60 * 1000, release });
  return release;
}

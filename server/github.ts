import type { Release } from '../src/model.ts';
const cache = new Map<string, { expires: number; release: Release }>();
export function clearGithubCache(repo: string) {
  cache.delete(repo);
}
export async function limitedFetch(url: string, limit: number): Promise<Uint8Array> {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !['api.github.com', 'github.com'].includes(u.hostname))
    throw new Error('Unsupported upstream host.');
  const response = await fetch(url, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Thumbforge-POC' },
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
export async function githubRelease(repo: string): Promise<Release> {
  const hit = cache.get(repo);
  if (hit && hit.expires > Date.now()) return hit.release;
  const raw = JSON.parse(
    new TextDecoder().decode(
      await limitedFetch(`https://api.github.com/repos/${repo}/releases/latest`, 2 * 1024 * 1024),
    ),
  );
  const metadataAsset = raw.assets?.find((a: { name: string }) => a.name === 'release.json');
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
    assets: raw.assets.map((a: any) => ({
      name: a.name,
      size: a.size,
      browser_download_url: a.browser_download_url,
    })),
    metadata,
  };
  cache.set(repo, { expires: Date.now() + 15 * 60 * 1000, release });
  return release;
}

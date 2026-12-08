import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearGithubCache, githubRelease, limitedFetch } from '../server/github.ts';

const api = 'https://api.github.com';

function repository(id: number, full_name: string) {
  return { id, full_name, private: false, disabled: false };
}

function release(repo: string, id: number, tag: string) {
  const path = tag.split('/').map(encodeURIComponent).join('/');
  const website = `https://github.com/${repo}/releases`;
  return {
    id,
    tag_name: tag,
    published_at: '2026-12-08T00:00:00Z',
    html_url: `${website}/tag/${path}`,
    assets: [
      {
        id: id + 10,
        name: 'Addon.zip',
        size: 3,
        browser_download_url: `${website}/download/${path}/Addon.zip`,
      },
    ],
  };
}

test('discovered releases and assets stay with the numeric repository after a rename', async (t) => {
  const repoId = 4001;
  const current = 'NewOwner/Renamed';
  const former = 'OldOwner/Addon';
  const latest = release(current, 501, 'bundle/v2+additional');
  const manifestPath = `/repositories/${repoId}/releases/assets/512`;
  const assetPath = `/repositories/${repoId}/releases/assets/511`;
  const metadata = [
    { filename: 'Addon.zip', metadata: [{ flavor: 'mainline', interface: 120000 }] },
  ];
  latest.assets.push({
    id: 512,
    name: 'release.json',
    size: 100,
    browser_download_url: `https://github.com/${current}/releases/download/bundle/v2%2Badditional/release.json`,
  });

  const fetchMock = t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input);
    assert.equal(url.origin, api);
    const accept = new Headers(init.headers).get('Accept');
    if (url.pathname === manifestPath || url.pathname === assetPath) {
      assert.equal(accept, 'application/octet-stream');
      return url.pathname === manifestPath
        ? Response.json({ releases: metadata })
        : new Response('zip');
    }
    assert.equal(accept, 'application/vnd.github+json');
    if (url.pathname === `/repositories/${repoId}`)
      return Response.json(repository(repoId, current));
    if (url.pathname === `/repositories/${repoId}/releases/latest`) return Response.json(latest);
    if (url.pathname === `/repos/${former}/releases/latest`)
      return Response.json(release(former, 601, 'wrong-repository'));
    throw new Error(`Unexpected URL ${input}`);
  });

  const resolved = await githubRelease(former, repoId);
  assert.equal(resolved.id, '501');
  assert.equal(resolved.url, latest.html_url);
  assert.equal(resolved.assets[0].browser_download_url, api + assetPath);
  assert.deepEqual(resolved.metadata, metadata);
  const data = await limitedFetch(resolved.assets[0].browser_download_url, 1024);
  assert.equal(new TextDecoder().decode(data), 'zip');
  assert.deepEqual(
    fetchMock.mock.calls.map(({ arguments: args }) => args[0]),
    [
      `${api}/repositories/${repoId}`,
      `${api}/repositories/${repoId}/releases/latest`,
      api + manifestPath,
      api + assetPath,
    ],
  );
});

test('unverifiable repository identity never falls back to the saved owner and name', async (t) => {
  const repoId = 4002;
  let upstream = Response.json(repository(4003, 'Owner/Addon'));
  const fetchMock = t.mock.method(globalThis, 'fetch', async (input: string) => {
    assert.equal(input, `${api}/repositories/${repoId}`);
    return upstream;
  });

  await assert.rejects(githubRelease('Owner/Addon', repoId), /could not verify/);
  upstream = Response.json(repository(repoId, 'Owner/..'));
  await assert.rejects(githubRelease('Owner/Addon', repoId), /could not verify/);
  upstream = Response.json({ ...repository(repoId, 'Owner/Addon'), private: true });
  await assert.rejects(githubRelease('Owner/Addon', repoId), /could not verify/);
  upstream = Response.json({ ...repository(repoId, 'Owner/Addon'), visibility: 'internal' });
  await assert.rejects(githubRelease('Owner/Addon', repoId), /could not verify/);
  upstream = new Response(null, { status: 404 });
  await assert.rejects(githubRelease('Owner/Addon', repoId), /GitHub returned 404/);
  await assert.rejects(githubRelease('Owner/Addon', -1), /Invalid GitHub repository ID/);
  assert.equal(fetchMock.mock.callCount(), 5);
});

test('latest release and asset paths must reference the verified public repository and tag', async (t) => {
  const repoId = 4004;
  const repo = 'Canonical/Addon';
  const latest = release(repo, 701, 'v1');
  let upstream = { ...latest, html_url: 'https://github.com/Other/Addon/releases/tag/v1' };
  const fetchMock = t.mock.method(globalThis, 'fetch', async (input: string) => {
    if (input === `${api}/repositories/${repoId}`) return Response.json(repository(repoId, repo));
    assert.equal(input, `${api}/repositories/${repoId}/releases/latest`);
    return Response.json(upstream);
  });

  await assert.rejects(githubRelease('Old/Addon', repoId), /invalid release/);
  upstream = {
    ...latest,
    assets: [
      {
        ...latest.assets[0],
        browser_download_url: 'https://github.com/Canonical/Addon/releases/download/v2/Addon.zip',
      },
    ],
  };
  await assert.rejects(githubRelease('Old/Addon', repoId), /invalid asset/);
  upstream = {
    ...latest,
    assets: [
      {
        ...latest.assets[0],
        browser_download_url:
          'https://github.com.example.org/Canonical/Addon/releases/download/v1/Addon.zip',
      },
    ],
  };
  await assert.rejects(githubRelease('Old/Addon', repoId), /invalid asset/);
  assert.equal(fetchMock.mock.callCount(), 6);
});

test('numeric release caches are isolated across repository IDs and built-in slug lookups', async (t) => {
  const repo = 'Shared/Addon';
  let firstReleaseId = 801;
  const fetchMock = t.mock.method(globalThis, 'fetch', async (input: string) => {
    switch (new URL(input).pathname) {
      case '/repositories/4005':
        return Response.json(repository(4005, repo));
      case '/repositories/4006':
        return Response.json(repository(4006, repo));
      case '/repositories/4005/releases/latest':
        return Response.json(release(repo, firstReleaseId, 'first'));
      case '/repositories/4006/releases/latest':
        return Response.json(release(repo, 802, 'second'));
      case `/repos/${repo}/releases/latest`:
        return Response.json(release(repo, 803, 'built-in'));
      default:
        throw new Error(`Unexpected URL ${input}`);
    }
  });

  const builtIn = await githubRelease(repo);
  assert.equal(builtIn.id, '803');
  assert.match(builtIn.assets[0].browser_download_url, /^https:\/\/github\.com\//);
  assert.equal((await githubRelease(repo, 4005)).id, '801');
  assert.equal((await githubRelease(repo, 4006)).id, '802');
  assert.equal((await githubRelease('Former/Name', 4005)).id, '801');
  assert.equal(fetchMock.mock.callCount(), 5);

  firstReleaseId = 804;
  clearGithubCache('Former/Name', 4005);
  assert.equal((await githubRelease(repo, 4005)).id, '804');
  assert.equal((await githubRelease(repo, 4006)).id, '802');
  assert.equal((await githubRelease(repo)).id, '803');
  assert.equal(fetchMock.mock.callCount(), 7);
});

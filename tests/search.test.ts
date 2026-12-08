import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchAddons } from '../server/search.ts';

function repository(id: number, owner: string, name: string, extra?: Record<string, unknown>) {
  return {
    id,
    name,
    owner: { login: owner },
    full_name: `${owner}/${name}`,
    html_url: `https://github.com/${owner}/${name}`,
    description: '  A World of Warcraft addon.  ',
    archived: false,
    disabled: false,
    fork: false,
    private: false,
    ...extra,
  };
}

function results(items: unknown[] = [], total = items.length, incomplete = false) {
  return Response.json({ items, total_count: total, incomplete_results: incomplete });
}

test('keyword search encodes input and scopes public GitHub repositories to WoW addons', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input);
    assert.equal(url.origin + url.pathname, 'https://api.github.com/search/repositories');
    assert.match(input, /%22%C3%A9preuve%22/);
    assert.equal(
      url.searchParams.get('q'),
      '"épreuve" "raid" "or" wow in:name,description,readme language:Lua archived:false is:public',
    );
    assert.equal(url.searchParams.get('page'), '2');
    assert.equal(url.searchParams.get('per_page'), '10');
    assert.equal(url.searchParams.size, 3);
    assert.equal(new Headers(init.headers).has('Authorization'), false);
    return results(
      [
        repository(317, 'AddonAuthors', 'RaidTools', {
          description: '  Épreuve is a World of Warcraft addon for raids or dungeons.  ',
        }),
      ],
      30,
      true,
    );
  });

  const response = await searchAddons(' Épreuve & "Raid" user:outsider OR -is:private ', 2);
  assert.deepEqual(response, {
    items: [
      {
        id: 'github-317',
        name: 'RaidTools',
        repo: 'AddonAuthors/RaidTools',
        provider: 'github',
        author: 'AddonAuthors',
        category: 'Community',
        description: 'Épreuve is a World of Warcraft addon for raids or dungeons.',
        color: '#8bb8ef',
        monogram: 'RT',
        website: 'https://github.com/AddonAuthors/RaidTools',
        discovered: true,
      },
    ],
    total: 30,
    page: 2,
    hasMore: true,
    incomplete: true,
    source: 'github',
    cached: false,
  });
  assert.equal(fetchMock.mock.callCount(), 1);
});

test('results omit invalid and duplicate repositories, forks, and disabled or archived repos', async (t) => {
  const project = repository(732, 'Ael', 'PartyFrames');
  t.mock.method(globalThis, 'fetch', async () =>
    results([
      project,
      repository(732, 'AnotherOwner', 'PartyFramesNewName'),
      repository(2, 'Owner', 'ForeignPartyFrames', {
        html_url: 'https://github.com.example.com/Owner/ForeignPartyFrames',
      }),
      repository(3, 'Owner', 'PartyFramesMismatch', { full_name: 'Other/PartyFramesMismatch' }),
      repository(4, 'Owner', '..', { description: 'These are party frames.' }),
      repository(5, 'Owner', 'PartyFramesForked', { fork: true }),
      repository(6, 'Owner', 'PartyFramesArchived', { archived: true }),
      repository(7, 'Owner', 'PartyFramesDisabled', { disabled: true }),
      repository(8, 'Owner', 'PartyFramesPrivate', { private: true }),
      repository(9, 'Owner', 'PartyFramesInvalidId', { id: '9' }),
    ]),
  );

  const response = await searchAddons('party frames', 1);
  assert.deepEqual(
    response.items.map(({ id, repo }) => ({ id, repo })),
    [{ id: 'github-732', repo: 'Ael/PartyFrames' }],
  );
  assert.equal(response.total, 10);
  assert.equal(response.hasMore, false);
});

test('README matches may provide WoW context, but addon keywords must match the name or description', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async (input: string) => {
    const query = new URL(input).searchParams.get('q');
    assert.match(query ?? '', /in:name,description,readme/);
    if (query?.startsWith('"questie"'))
      return results(
        [
          repository(100, 'openmap-world', 'openmap'),
          repository(101, 'social-diary', 'social_diary', { description: null }),
          repository(31859273, 'Questie', 'Questie', { description: 'A quest helper.' }),
          repository(102, 'Example', 'QuestTracker', { description: 'Adds Questie markers.' }),
        ],
        1011,
      );
    if (query?.startsWith('"weakauras"'))
      return results([
        repository(103, 'Hekili', 'hekili', { description: 'Priority Helper for The War Within' }),
        repository(104, 'WeakAuras', 'WeakAuras2', {
          description: 'Customizable graphics framework',
        }),
      ]);
    assert.match(query ?? '', /^"dbm"/);
    return results([repository(105, 'DeadlyBossMods', 'DeadlyBossMods')]);
  });

  const questie = await searchAddons('Questie', 1);
  assert.deepEqual(
    questie.items.map(({ repo }) => repo),
    ['Questie/Questie', 'Example/QuestTracker'],
  );
  assert.equal(questie.total, 1011);
  assert.equal(questie.hasMore, true);
  assert.deepEqual(
    (await searchAddons('WeakAuras', 1)).items.map(({ repo }) => repo),
    ['WeakAuras/WeakAuras2'],
  );
  assert.deepEqual(
    (await searchAddons('DBM', 1)).items.map(({ repo }) => repo),
    ['DeadlyBossMods/DeadlyBossMods'],
  );
  assert.equal(fetchMock.mock.callCount(), 3);
});

test('direct public repository lookup allows forks and reuses the canonical repository ID', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async (input: string) => {
    assert.equal(input, 'https://api.github.com/repos/author/forked-addon');
    return Response.json(repository(317, 'Author', 'Forked-Addon', { fork: true }));
  });

  const direct = await searchAddons('https://github.com/Author/Forked-Addon/', 1);
  assert.equal(direct.items[0].id, 'github-317');
  assert.equal(direct.items[0].website, 'https://github.com/Author/Forked-Addon');
  assert.equal(direct.total, 1);
  assert.equal(direct.hasMore, false);
  assert.equal(direct.cached, false);

  const repeated = await searchAddons('author/forked-addon', 1);
  assert.equal(repeated.cached, true);
  assert.deepEqual(repeated.items, direct.items);
  assert.equal(fetchMock.mock.callCount(), 1);
});

test('returns empty pages for missing repos and keyword results and caps pagination', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const url = new URL(input);
    if (url.pathname === '/repos/owner/missing') return new Response(null, { status: 404 });
    if (url.searchParams.get('page') === '10') return results([], 500);
    return results();
  });

  const empty = {
    items: [],
    total: 0,
    page: 1,
    hasMore: false,
    incomplete: false,
    source: 'github',
    cached: false,
  };
  assert.deepEqual(await searchAddons('owner/missing', 1), empty);
  assert.deepEqual(await searchAddons('keyword with no matches', 1), empty);
  assert.deepEqual(await searchAddons('quest log tracker', 10), { ...empty, total: 500, page: 10 });
});

test('validates search bounds and rejects noncanonical URLs before using GitHub', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => results());
  for (const query of ['a', 'x'.repeat(121)])
    await assert.rejects(searchAddons(query, 1), /between 2 and 120/);
  for (const page of [0, 11, NaN, 1.5])
    await assert.rejects(searchAddons('quest tracker', page), /between 1 and 10/);
  for (const query of [
    'https://github.com.example.com/owner/repo',
    'https://github.com/owner/repo/issues',
    'https://github.com/owner/..',
    'https://github.com@bad.example/owner/repo',
  ])
    await assert.rejects(searchAddons(query, 1), /Enter a GitHub repository URL/);
  await assert.rejects(searchAddons('user:some-user', 1), /Enter a repository name/);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('deduplicates requests in flight and expires cached pages after five minutes', async (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => results());
  const [first, second] = await Promise.all([
    searchAddons('Concurrent addon', 1),
    searchAddons(' concurrent   addon ', 1),
  ]);
  assert.deepEqual(first, second);
  assert.equal(first.cached, false);
  assert.equal(fetchMock.mock.callCount(), 1);

  now += 5 * 60 * 1000 - 1;
  assert.equal((await searchAddons('Concurrent addon', 1)).cached, true);
  now++;
  assert.equal((await searchAddons('Concurrent addon', 1)).cached, false);
  assert.equal(fetchMock.mock.callCount(), 2);
});

test('search cache retains at most 100 request pages', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => results());
  for (let query = 1; query <= 101; query++) await searchAddons(`capacity test ${query}`, 1);
  assert.equal((await searchAddons('capacity test 101', 1)).cached, true);
  assert.equal((await searchAddons('capacity test 1', 1)).cached, false);
  assert.equal(fetchMock.mock.callCount(), 102);
});

test('returns actionable errors for rate limits and retries unsuccessful searches', async (t) => {
  let status = 403;
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
    if (status === 200) return results();
    if (status === 201) return Response.json({ unexpected: 'shape' });
    return new Response(null, { status });
  });
  await assert.rejects(searchAddons('rate test', 1), /rate limited.*in a minute/);
  status = 429;
  await assert.rejects(searchAddons('rate test', 1), /rate limited.*in a minute/);
  status = 502;
  await assert.rejects(searchAddons('rate test', 1), /temporarily unavailable/);
  status = 201;
  await assert.rejects(searchAddons('rate test', 1), /invalid response/);
  status = 200;
  assert.equal((await searchAddons('rate test', 1)).cached, false);
  assert.equal(fetchMock.mock.callCount(), 5);
});

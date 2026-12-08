import type { CatalogEntry } from '../src/model.ts';
import { limitedFetch } from './github.ts';

const pageSize = 10;
const maxPage = 10;
const cacheDuration = 5 * 60 * 1000;
const cacheSize = 100;
const repoPattern = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?\/(?!\.{1,2}$)[\w.-]{1,100}$/i;

interface SearchPage {
  items: CatalogEntry[];
  total: number;
  hasMore: boolean;
  incomplete: boolean;
}

interface SearchResult extends SearchPage {
  page: number;
  source: 'github';
  cached: boolean;
}

const cache = new Map<string, { expires: number; result: SearchPage }>();
const pending = new Map<string, Promise<SearchPage>>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function repositoryNameWords(name: string): string[] {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').match(/[a-z0-9]+/gi) ?? [];
}

function repositoryEntry(raw: unknown, direct: boolean): CatalogEntry | undefined {
  if (!isRecord(raw) || !isRecord(raw.owner)) return;
  const { id, name, full_name, html_url, description, archived, disabled, fork } = raw;
  const author = raw.owner.login;
  if (
    typeof id !== 'number' ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    typeof name !== 'string' ||
    typeof author !== 'string' ||
    disabled === true ||
    raw.private === true ||
    (!direct && (archived === true || fork === true))
  )
    return;

  const repo = `${author}/${name}`;
  const website = `https://github.com/${repo}`;
  if (
    !repoPattern.test(repo) ||
    typeof full_name !== 'string' ||
    full_name.toLowerCase() !== repo.toLowerCase() ||
    typeof html_url !== 'string' ||
    html_url.toLowerCase() !== website.toLowerCase()
  )
    return;

  const [first = '', second = ''] = repositoryNameWords(name);
  const initials = second ? first[0] + second[0] : first.slice(0, 2);
  return {
    id: `github-${id}`,
    name,
    repo,
    provider: 'github',
    author,
    category: 'Community',
    description: typeof description === 'string' ? description.trim().slice(0, 500) : '',
    color: '#8bb8ef',
    monogram: initials.toUpperCase() || 'GH',
    website,
    discovered: true,
  };
}

function matchesKeywords(entry: CatalogEntry, terms: string[]): boolean {
  const name = entry.name.toLowerCase().replace(/[_.-]/g, '');
  const description = entry.description.toLowerCase();
  const acronym = repositoryNameWords(entry.name)
    .map((word) => word[0].toLowerCase())
    .join('');
  return terms.every(
    (term) =>
      name.includes(term.replace(/[_.-]/g, '')) || description.includes(term) || term === acronym,
  );
}

function emptyPage(): SearchPage {
  return { items: [], total: 0, hasMore: false, incomplete: false };
}

function searchRequest(query: string, page: number) {
  const urlMatch = query.match(/^https:\/\/github\.com\/([^/?#]+\/[^/?#]+)\/?$/i);
  const repo = urlMatch?.[1] ?? query;
  if (repoPattern.test(repo)) {
    return { url: `https://api.github.com/repos/${repo.toLowerCase()}` };
  }
  if (query.includes('://'))
    throw new Error('Enter a GitHub repository URL such as https://github.com/owner/repo.');

  const terms = query
    .replace(/(?:^|\s)-?[\w-]+:(?:"[^"]*"|\S*)/g, ' ')
    .replace(/[^\p{L}\p{N}_.-]+/gu, ' ')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((term) => /[\p{L}\p{N}]/u.test(term));
  if (!terms.length) throw new Error('Enter a repository name or addon keyword.');

  const keywords = terms.map((term) => `"${term}"`).join(' ');
  const params = new URLSearchParams({
    q: `${keywords} wow in:name,description,readme language:Lua archived:false is:public`,
    per_page: String(pageSize),
    page: String(page),
  });
  return { url: `https://api.github.com/search/repositories?${params}`, terms };
}

async function fetchSearchPage(
  url: string,
  terms: string[] | undefined,
  page: number,
): Promise<SearchPage> {
  let raw: unknown;
  try {
    const data = await limitedFetch(url, 2 * 1024 * 1024);
    raw = JSON.parse(new TextDecoder().decode(data));
  } catch (error) {
    if (error instanceof Error) {
      if (!terms && error.message === 'GitHub returned 404.') return emptyPage();
      if (error.message.startsWith('GitHub rate limit'))
        throw new Error('GitHub search is rate limited. Try again in a minute.', { cause: error });
    }
    throw new Error('GitHub search is temporarily unavailable. Try again later.', { cause: error });
  }

  if (!terms) {
    const entry = repositoryEntry(raw, true);
    return entry ? { ...emptyPage(), items: [entry], total: 1 } : emptyPage();
  }
  if (
    !isRecord(raw) ||
    !Array.isArray(raw.items) ||
    typeof raw.total_count !== 'number' ||
    !Number.isSafeInteger(raw.total_count) ||
    raw.total_count < 0 ||
    typeof raw.incomplete_results !== 'boolean'
  )
    throw new Error('GitHub search returned an invalid response. Try again later.');

  const items = new Map<string, CatalogEntry>();
  for (const repository of raw.items.slice(0, pageSize)) {
    const entry = repositoryEntry(repository, false);
    if (entry && !items.has(entry.id) && matchesKeywords(entry, terms)) items.set(entry.id, entry);
  }
  return {
    items: [...items.values()],
    // GitHub's count and page boundaries include README-only matches omitted above.
    total: raw.total_count,
    hasMore: page < maxPage && raw.total_count > page * pageSize,
    incomplete: raw.incomplete_results,
  };
}

export async function searchAddons(query: string, page: number): Promise<SearchResult> {
  query = query.trim();
  if (query.length < 2 || query.length > 120)
    throw new Error('Search must be between 2 and 120 characters.');
  if (!Number.isInteger(page) || page < 1 || page > maxPage)
    throw new Error(`Search page must be between 1 and ${maxPage}.`);

  const { url, terms } = searchRequest(query, page);
  const hit = cache.get(url);
  const cached = Boolean(hit && hit.expires > Date.now());
  let result: SearchPage;
  if (cached && hit) {
    cache.delete(url);
    cache.set(url, hit);
    result = hit.result;
  } else {
    cache.delete(url);
    let request = pending.get(url);
    if (!request) {
      request = fetchSearchPage(url, terms, page)
        .then((result) => {
          cache.set(url, { expires: Date.now() + cacheDuration, result });
          if (cache.size > cacheSize) {
            const oldest = cache.keys().next().value;
            if (oldest !== undefined) cache.delete(oldest);
          }
          return result;
        })
        .finally(() => pending.delete(url));
      pending.set(url, request);
    }
    result = await request;
  }
  return {
    ...result,
    items: !terms && page > 1 ? [] : result.items,
    page,
    source: 'github',
    cached,
  };
}

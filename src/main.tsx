import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Gamepad2,
  Grid2X2,
  List,
  ChevronLeft,
  ChevronRight,
  Layers,
  Search,
  Settings,
  History,
  ChevronDown,
  Check,
  Download,
  RefreshCw,
  FolderSearch,
  ExternalLink,
  Pin,
  Trash2,
  RotateCcw,
  X,
  Keyboard,
  ShieldCheck,
  LoaderCircle,
  AlertCircle,
  Package,
} from 'lucide-react';
import { api, connect } from './api';
import { useController } from './input';
import {
  variants,
  type Variant,
  type CatalogEntry,
  type Release,
  type AppState,
  type Installation,
  type Installed,
  type AddonSearchResponse,
} from './model';
import { compatibleAsset } from './compatibility';
import './style.css';
type Page = 'discover' | 'installed' | 'activity' | 'settings';
type View = 'rows' | 'grid';
type SearchState = { term: string; page: number } & (
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'done'; result: AddonSearchResponse }
);
const viewKey = 'thumbforge.addon-view.v1';
function savedView(): View {
  try {
    return localStorage.getItem(viewKey) === 'grid' ? 'grid' : 'rows';
  } catch {
    return 'rows';
  }
}
const pages: Page[] = ['discover', 'installed', 'activity', 'settings'];
const empty: AppState = {
  installed: [],
  autoUpdate: false,
  activity: [],
  targets: {},
  downloads: [],
};
const canFetchRelease = (c: CatalogEntry, curseforgeConnected: boolean) =>
  c.provider !== 'curseforge' || curseforgeConnected;
const canUpdate = (i: Installed) => !i.pinned && i.health?.status !== 'modified';
const displayTag = (c: CatalogEntry, tag: string) =>
  c.id === 'controllerforever' ? tag.replace(/^ControllerForever[\s_-]*(?=v?\d)/i, '') : tag;

function App() {
  const [page, setPage] = useState<Page>('discover'),
    [variant, setVariant] = useState<Variant>('forever'),
    [versionMenu, setVersionMenu] = useState(false),
    [catalog, setCatalog] = useState<CatalogEntry[]>([]),
    [releases, setReleases] = useState<Record<string, Release>>({}),
    [releaseErrors, setReleaseErrors] = useState<Record<string, string>>({}),
    [state, setState] = useState<AppState>(empty),
    [ready, setReady] = useState(false),
    [connectionError, setConnectionError] = useState(''),
    [busy, setBusy] = useState(''),
    [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null),
    [query, setQuery] = useState(''),
    [search, setSearch] = useState<SearchState | null>(null),
    [view, setView] = useState<View>(savedView),
    [pendingReleases, setPendingReleases] = useState<Set<string>>(new Set()),
    [category, setCategory] = useState('All addons'),
    [details, setDetails] = useState<CatalogEntry | null>(null),
    [scanOpen, setScanOpen] = useState(false),
    [scanPath, setScanPath] = useState(''),
    [roots, setRoots] = useState<string[]>([]),
    [sandbox, setSandbox] = useState(''),
    [installations, setInstallations] = useState<Installation[]>([]),
    [scanWarnings, setScanWarnings] = useState<string[]>([]),
    [confirm, setConfirm] = useState<CatalogEntry | null>(null),
    [keyboard, setKeyboard] = useState<'search' | 'path' | null>(null),
    [shift, setShift] = useState(false),
    [providerState, setProviderState] = useState({
      curseforge: { configured: false, search: 'pending-approval' },
    }),
    [keyInput, setKeyInput] = useState(''),
    [source, setSource] = useState('all'),
    [sort, setSort] = useState('recommended'),
    [libraryFilter, setLibraryFilter] = useState('all');
  const busyRef = useRef(false),
    searchSequence = useRef(0),
    releaseRequests = useRef(new Map<string, Promise<Release>>()),
    autoRef = useRef(false),
    curseforgeConnectedRef = useRef(false),
    stateRef = useRef(state),
    catalogRef = useRef(catalog);
  const curseforgeConnected = providerState.curseforge.configured;
  curseforgeConnectedRef.current = curseforgeConnected;
  stateRef.current = state;
  catalogRef.current = catalog;
  autoRef.current = state.autoUpdate;
  const currentVariant = variants.find((v) => v.id === variant)!;
  const targetPath = state.targets[variant];
  const selectedInterface = targetPath
    ? installations.find((i) => i.path === targetPath)?.interfaceVersion
    : undefined;
  const location = targetPath
    ? `${currentVariant.label} addon folder`
    : `${currentVariant.label} sandbox`;
  const modal = !!details || scanOpen || versionMenu || !!confirm || !!keyboard;
  const focusBefore = useRef<HTMLElement | null>(null);
  function clearSearch() {
    searchSequence.current++;
    setSearch(null);
    setQuery('');
    if (search && !catalog.some((c) => !c.discovered && c.category === category)) {
      setCategory('All addons');
    }
  }
  function editQuery(value: string) {
    if (value || !search) setQuery(value);
    else clearSearch();
  }
  async function searchGithub(value: string, nextPage = 1) {
    const term = value.trim();
    if (!term) return clearSearch();
    if (page !== 'discover' || source === 'curseforge' || !ready) return;
    const sequence = ++searchSequence.current;
    setSearch({ term, page: nextPage, status: 'loading' });
    try {
      const result = await api<AddonSearchResponse>(
        `search?q=${encodeURIComponent(term)}&page=${nextPage}`,
      );
      if (sequence !== searchSequence.current) return;
      setCatalog((current) => {
        const known = new Map(current.map((entry) => [entry.id, entry]));
        for (const entry of result.items) {
          if (!known.has(entry.id) || known.get(entry.id)?.discovered) known.set(entry.id, entry);
        }
        return [...known.values()];
      });
      setSearch({ term, page: result.page, status: 'done', result });
    } catch (e) {
      if (sequence === searchSequence.current) {
        setSearch({ term, page: nextPage, status: 'error', message: (e as Error).message });
      }
    }
  }
  function chooseView(next: View) {
    setView(next);
    try {
      localStorage.setItem(viewKey, next);
    } catch {}
  }
  function changeSearchPage(nextPage: number) {
    if (search?.status !== 'done') return;
    document.querySelector<HTMLButtonElement>('.view-toggle [aria-pressed="true"]')?.focus();
    void searchGithub(search.term, nextPage);
  }
  function resetFilters() {
    clearSearch();
    setCategory('All addons');
    setSource('all');
    setLibraryFilter('all');
  }
  function navigate(next: Page) {
    if (next === page) return;
    resetFilters();
    setPage(next);
  }
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [page, variant]);
  useEffect(() => {
    if (modal) {
      focusBefore.current = document.activeElement as HTMLElement;
      const t = setTimeout(
        () => document.querySelector<HTMLElement>('[role="dialog"] [data-nav]')?.focus(),
        0,
      );
      return () => clearTimeout(t);
    } else focusBefore.current?.focus({ preventScroll: true });
  }, [modal, details?.id, scanOpen, versionMenu, confirm?.id]);
  useEffect(() => {
    if (!keyboard) return;
    const t = setTimeout(
      () => document.querySelector<HTMLElement>('.virtual-keyboard [data-nav]')?.focus(),
      0,
    );
    return () => clearTimeout(t);
  }, [keyboard]);
  function fetchRelease(c: CatalogEntry, refresh = false) {
    const pending = releaseRequests.current.get(c.id);
    if (pending) return pending;
    const request = api<Release>(
      `release/${encodeURIComponent(c.id)}${refresh ? '?refresh=1' : ''}`,
    )
      .then((r) => {
        setReleases((v) => ({ ...v, [c.id]: r }));
        setReleaseErrors((v) => {
          const n = { ...v };
          delete n[c.id];
          return n;
        });
        return r;
      })
      .catch((e) => {
        const message = (e as Error).message;
        setReleaseErrors((v) => ({ ...v, [c.id]: message }));
        throw e;
      })
      .finally(() => {
        releaseRequests.current.delete(c.id);
        setPendingReleases(new Set(releaseRequests.current.keys()));
      });
    releaseRequests.current.set(c.id, request);
    setPendingReleases(new Set(releaseRequests.current.keys()));
    return request;
  }
  function openDetails(c: CatalogEntry) {
    setDetails(c);
    if (canFetchRelease(c, curseforgeConnected) && !releases[c.id] && !releaseErrors[c.id]) {
      void fetchRelease(c).catch(() => {});
    }
  }
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await connect();
        const [c, s, r, providers] = await Promise.all([
          api<{ catalog: CatalogEntry[] }>('catalog'),
          api<AppState>('state'),
          api<{ roots: string[]; sandbox: string }>('roots'),
          api<typeof providerState>('providers'),
        ]);
        if (!active) return;
        setCatalog(c.catalog);
        setState(s);
        setRoots(r.roots);
        setSandbox(r.sandbox);
        setProviderState(providers);
        setReady(true);
        await Promise.allSettled([
          ...c.catalog
            .filter(
              (entry) =>
                !entry.discovered && canFetchRelease(entry, providers.curseforge.configured),
            )
            .map((entry) => fetchRelease(entry)),
          api<{ installations: Installation[]; warnings: string[] }>('installations').then(
            (found) => {
              if (active) {
                setInstallations(found.installations);
                setScanWarnings(found.warnings);
              }
            },
          ),
        ]);
      } catch (e) {
        if (active) setConnectionError((e as Error).message);
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  async function run(label: string, fn: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(label);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setNotice({ text: (e as Error).message, error: true });
    } finally {
      try {
        setState(await api<AppState>('state'));
        const found = await api<{ installations: Installation[]; warnings: string[] }>(
          'installations',
        );
        setInstallations(found.installations);
        setScanWarnings(found.warnings);
      } catch {}
      busyRef.current = false;
      setBusy('');
    }
  }
  async function action(c: CatalogEntry, kind: string, pinned?: boolean) {
    await run(
      `${kind === 'install' ? 'Downloading' : kind === 'pin' ? 'Saving' : 'Working on'} ${c.name}`,
      async () => {
        await api(kind, { id: c.id, variant, ...(pinned !== undefined ? { pinned } : {}) });
        setNotice({
          text:
            kind === 'install'
              ? `${c.name} is ready in your ${location}.`
              : kind === 'pin'
                ? 'Version pin saved.'
                : kind === 'remove'
                  ? 'Addon removed from the selected destination.'
                  : 'Previous version restored and pinned.',
        });
      },
    );
  }
  async function updateAll(target?: Variant, automatic = false) {
    await run('Checking addon updates', async () => {
      const list = stateRef.current.installed.filter(
        (i) =>
          canUpdate(i) &&
          (!target || i.variant === target) &&
          (!automatic || i.autoUpdate !== false),
      );
      let updated = 0;
      let skippedSource = false;
      const failures: string[] = [];
      for (const i of list) {
        const c = catalogRef.current.find((c) => c.id === i.projectId);
        if (!c) continue;
        if (!canFetchRelease(c, curseforgeConnectedRef.current)) {
          skippedSource = true;
          continue;
        }
        try {
          const r = await fetchRelease(c, true);
          const asset = compatibleAsset(r, i.variant, i.interfaceVersion);
          if (asset && (r.id !== i.releaseId || asset.name !== i.assetName)) {
            await api('install', { id: i.projectId, variant: i.variant, automatic });
            updated++;
          }
        } catch (e) {
          failures.push(`${c.name}: ${(e as Error).message}`);
        }
      }
      const summary = failures.length
        ? `${updated} updated. ${failures.join(' ')}`
        : updated || skippedSource
          ? `${updated} addon${updated === 1 ? '' : 's'} updated.`
          : 'Your eligible addons are up to date.';
      setNotice({
        text: skippedSource
          ? `${summary} Connect CurseForge in Settings to check its addons.`
          : summary,
        error: failures.length > 0,
      });
    });
  }
  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(
      () => {
        if (autoRef.current && !busyRef.current) void updateAll(undefined, true);
      },
      15 * 60 * 1000,
    );
    return () => clearInterval(timer);
  }, [ready]);
  const controller = useController({
    back: () => {
      if (keyboard) setKeyboard(null);
      else if (confirm) setConfirm(null);
      else if (details) setDetails(null);
      else if (scanOpen) setScanOpen(false);
      else if (versionMenu) setVersionMenu(false);
      else navigate('installed');
    },
    tab: (d) => {
      if (!modal) navigate(pages[(pages.indexOf(page) + d + pages.length) % pages.length]);
    },
    update: () => {
      if (!modal && ready) void updateAll(variant);
    },
  });
  const installed = state.installed.filter((i) => i.variant === variant),
    updates = installed.filter((i) => {
      const c = catalog.find((entry) => entry.id === i.projectId);
      const r = releases[i.projectId];
      if (!c || !r || !canUpdate(i) || !canFetchRelease(c, curseforgeConnected)) return false;
      const asset = compatibleAsset(r, variant, selectedInterface);
      return !!asset && (r.id !== i.releaseId || asset.name !== i.assetName);
    });
  const githubSearchEnabled = page === 'discover' && source !== 'curseforge';
  const searchTerm = githubSearchEnabled ? '' : query.trim().toLowerCase();
  const filtersActive =
    !!searchTerm || category !== 'All addons' || source !== 'all' || libraryFilter !== 'all';
  const listEntries =
    page === 'installed'
      ? catalog.filter((c) => installed.some((i) => i.projectId === c.id))
      : search
        ? search.status === 'done'
          ? search.result.items.map((c) => catalog.find((entry) => entry.id === c.id) || c)
          : []
        : catalog.filter((c) => !c.discovered);
  const displayed = listEntries
    .filter(
      (c) =>
        (source === 'all' || c.provider === source) &&
        (libraryFilter === 'all' ||
          (libraryFilter === 'pinned' && installed.some((i) => i.projectId === c.id && i.pinned)) ||
          (libraryFilter === 'updates' && updates.some((i) => i.projectId === c.id))) &&
        (category === 'All addons' || c.category === category) &&
        `${c.name} ${c.description} ${c.author} ${c.category} ${c.provider}`
          .toLowerCase()
          .includes(searchTerm),
    )
    .sort((a, b) =>
      sort === 'az'
        ? a.name.localeCompare(b.name)
        : sort === 'updated'
          ? (Date.parse(releases[b.id]?.publishedAt || '') || 0) -
            (Date.parse(releases[a.id]?.publishedAt || '') || 0)
          : search
            ? 0
            : Number(!!b.featured) - Number(!!a.featured),
    );
  const refreshable = listEntries.filter(
    (c) =>
      canFetchRelease(c, curseforgeConnected) &&
      (!search || !!releases[c.id] || !!releaseErrors[c.id]),
  );
  async function doScan() {
    await run('Scanning folders · read only', async () => {
      const result = await api<{ installations: Installation[]; warnings: string[] }>('scan', {
        path: scanPath,
      });
      setInstallations(result.installations);
      setScanWarnings(result.warnings);
      setScanOpen(false);
      navigate('installed');
      setNotice({
        text: `Found ${result.installations.length} WoW installation candidate${result.installations.length === 1 ? '' : 's'}. Local addons stay unmanaged; no game files were changed.`,
      });
    });
  }
  const selectedRecord = details ? installed.find((i) => i.projectId === details.id) : undefined;
  const detailSourceAvailable = details ? canFetchRelease(details, curseforgeConnected) : false;
  const detailRelease = details && detailSourceAvailable ? releases[details.id] : undefined;
  const detailAsset = detailRelease && compatibleAsset(detailRelease, variant, selectedInterface);
  function renderAddon(c: CatalogEntry) {
    const sourceAvailable = canFetchRelease(c, curseforgeConnected),
      r = sourceAvailable ? releases[c.id] : undefined,
      asset = r && compatibleAsset(r, variant, selectedInterface),
      i = installed.find((i) => i.projectId === c.id),
      error = sourceAvailable ? releaseErrors[c.id] : undefined,
      pending = pendingReleases.has(c.id),
      needsUpdate = !!i && updates.includes(i);
    const status =
      i?.health?.status === 'modified'
        ? 'Local changes'
        : i?.pinned
          ? 'Pinned'
          : !sourceAvailable
            ? 'Needs API key'
            : pending
              ? 'Checking…'
              : error
                ? 'Release unavailable'
                : needsUpdate
                  ? 'Update available'
                  : asset
                    ? 'Compatible'
                    : r
                      ? 'No compatible release'
                      : 'Unchecked';
    const statusIcon = i?.pinned ? (
      <Pin size={13} />
    ) : pending ? (
      <LoaderCircle className="spin" size={13} />
    ) : asset && !error && i?.health?.status !== 'modified' ? (
      <Check size={14} />
    ) : null;
    return (
      <article className="addon-entry" key={c.id}>
        <div className="entry-identity">
          <div className="addon-logo" style={{ '--addon': c.color } as React.CSSProperties}>
            {c.monogram}
          </div>
          <div className="entry-info">
            <button
              data-nav
              className="card-title"
              title={c.name}
              aria-label={`Details for ${c.name}`}
              onClick={() => openDetails(c)}
            >
              {c.name}
            </button>
            <span className="entry-author" title={c.author}>
              by {c.author}
            </span>
            <p className="entry-description" title={c.description}>
              {c.description}
            </p>
          </div>
        </div>
        <div className="entry-source">
          <span>{c.provider === 'curseforge' ? 'CurseForge' : 'GitHub'}</span>
          <small>{c.category}</small>
        </div>
        <div
          className="entry-version installed-version"
          aria-label={`Installed version: ${i?.tag || 'not installed'}`}
        >
          <small>Installed</small>
          <span title={i?.tag}>{i ? displayTag(c, i.tag) : '—'}</span>
        </div>
        <div
          className="entry-version latest-version"
          aria-label={`Latest version: ${r?.tag || 'unknown'}`}
        >
          <small>Latest</small>
          <span title={r?.tag}>{r ? displayTag(c, r.tag) : '—'}</span>
        </div>
        <span
          className={`entry-status ${asset && !error && i?.health?.status !== 'modified' ? 'supported' : ''}`}
          title={
            i?.health?.message ||
            error ||
            (r && !asset
              ? `No release declares compatibility with ${currentVariant.label}.`
              : undefined)
          }
        >
          {statusIcon}
          {status}
        </span>
        <div className="entry-action">
          {!sourceAvailable ? (
            <button data-nav className="small-button" onClick={() => navigate('settings')}>
              Connect
            </button>
          ) : error || !r ? (
            <button
              data-nav
              className="small-button"
              disabled={!!busy || pending}
              onClick={() => void fetchRelease(c).catch(() => {})}
            >
              {pending ? 'Checking…' : error ? 'Retry' : 'Check release'}
            </button>
          ) : i && !needsUpdate ? (
            <button
              data-nav
              className="small-button"
              disabled={!!busy}
              onClick={() => openDetails(c)}
            >
              Manage
            </button>
          ) : asset ? (
            <button
              data-nav
              className="small-button install"
              disabled={!!busy}
              onClick={() => void action(c, 'install')}
            >
              {busy.includes(c.name) ? (
                <LoaderCircle size={15} className="spin" />
              ) : (
                <Download size={15} />
              )}
              {needsUpdate ? 'Update' : targetPath ? 'Install' : 'Try install'}
            </button>
          ) : (
            <button data-nav className="small-button" onClick={() => openDetails(c)}>
              Details
            </button>
          )}
        </div>
      </article>
    );
  }
  return (
    <div className="app" data-nav-scope>
      <aside className="sidebar" inert={modal}>
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            navigate('discover');
          }}
          data-nav
        >
          <span className="brand-mark">
            <Gamepad2 size={23} />
          </span>
          <span>
            thumbforge<small>THE ADDON WORKSHOP</small>
          </span>
        </a>
        <div className="nav-label">WORKSPACE</div>
        <nav aria-label="Main navigation">
          {(
            [
              { id: 'discover', label: 'Discover', Icon: Grid2X2 },
              { id: 'installed', label: 'My addons', Icon: Layers },
              { id: 'activity', label: 'Activity', Icon: History },
              { id: 'settings', label: 'Settings', Icon: Settings },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              data-nav
              className={`nav-item ${page === id ? 'selected' : ''}`}
              aria-current={page === id ? 'page' : undefined}
              onClick={() => navigate(id)}
            >
              <Icon size={19} />
              {label}
              {id === 'installed' && installed.length > 0 && (
                <span className="nav-count">{installed.length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="provider-indicator">
            <span />
            {curseforgeConnected ? 'CurseForge + GitHub' : 'GitHub Releases'}
          </div>
          <p>CurseForge catalog search awaits approval.</p>
          <div className="prototype-badge">
            PROOF OF CONCEPT <span>0.1</span>
          </div>
        </div>
      </aside>
      <div className="workspace" inert={modal}>
        <header className="topbar">
          <div className="context">
            <span className="game-icon">W</span>
            <div>
              <small>GAME VERSION</small>
              <button
                data-nav
                className="version-picker"
                aria-haspopup="dialog"
                onClick={() => setVersionMenu(true)}
              >
                {currentVariant.label}
                <ChevronDown size={16} />
              </button>
            </div>
          </div>
          <div className="topbar-right">
            <span className="safe-pill">
              <ShieldCheck size={15} />
              {targetPath ? 'WoW folder selected' : 'Sandbox mode'}
            </span>
            <button data-nav className="secondary compact" onClick={() => setScanOpen(true)}>
              <FolderSearch size={17} />
              Scan for WoW
            </button>
          </div>
        </header>
        <main id="main">
          <div className="page-heading">
            <div>
              <h1>
                {page === 'discover'
                  ? 'Discover addons'
                  : page === 'installed'
                    ? 'My addons'
                    : page === 'activity'
                      ? 'Activity'
                      : 'Settings'}
              </h1>
              <p>
                {page === 'discover'
                  ? 'Search GitHub by addon name, repository, or project URL.'
                  : page === 'installed'
                    ? `Manage addons for ${location}.`
                    : page === 'activity'
                      ? 'Install results, changes, and errors across your sessions.'
                      : 'Manage automatic updates, addon sources, and your local workspace.'}
              </p>
            </div>
            {page === 'installed' && (
              <button
                data-nav
                className="primary"
                disabled={!ready || !!busy}
                onClick={() => void updateAll(variant)}
              >
                <RefreshCw size={17} className={busy ? 'spin' : ''} />
                Update all{updates.length > 0 ? ` (${updates.length})` : ''}
              </button>
            )}
          </div>
          <div className="sandbox-notice">
            <ShieldCheck size={18} />
            <span>
              {targetPath ? (
                <>
                  <strong>Installing into WoW.</strong>
                  <span className="path">{targetPath}/Interface/AddOns</span>
                </>
              ) : (
                <>
                  <strong>Sandbox mode.</strong> Scan and select your WoW installation to install
                  into the game.
                </>
              )}
            </span>
          </div>
          {connectionError && (
            <div className="notice error" role="alert">
              <AlertCircle size={18} />
              {connectionError} Start the local server and reload.
            </div>
          )}
          {notice && (
            <div
              className={`notice ${notice.error ? 'error' : ''}`}
              role={notice.error ? 'alert' : 'status'}
            >
              <span>{notice.text}</span>
              <button aria-label="Dismiss message" data-nav onClick={() => setNotice(null)}>
                <X size={16} />
              </button>
            </div>
          )}
          {busy && (
            <div className="working" role="status">
              <LoaderCircle className="spin" size={17} />
              {busy}…
            </div>
          )}
          {(page === 'discover' || page === 'installed') && (
            <>
              <div className="library-toolbar">
                <form
                  className="search-form"
                  role="search"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (githubSearchEnabled) void searchGithub(query);
                  }}
                >
                  <div className="search-box">
                    <Search size={18} />
                    <input
                      data-nav
                      id="addon-search"
                      aria-label={
                        githubSearchEnabled
                          ? 'Search GitHub addons'
                          : page === 'installed'
                            ? 'Search installed addons'
                            : 'Filter known CurseForge addons'
                      }
                      placeholder={
                        githubSearchEnabled
                          ? 'Search GitHub for WoW addons'
                          : page === 'installed'
                            ? 'Filter installed addons'
                            : 'Filter known CurseForge addons'
                      }
                      value={query}
                      minLength={githubSearchEnabled ? 2 : undefined}
                      maxLength={githubSearchEnabled ? 120 : undefined}
                      onChange={(e) => editQuery(e.target.value)}
                    />
                    {(query || search) && (
                      <button
                        data-nav
                        type="button"
                        aria-label="Clear search"
                        onClick={() => {
                          clearSearch();
                          document.getElementById('addon-search')?.focus();
                        }}
                      >
                        <X size={16} />
                      </button>
                    )}
                    <button
                      data-nav
                      type="button"
                      aria-label="Open search keyboard"
                      onClick={() => setKeyboard('search')}
                    >
                      <Keyboard size={18} />
                    </button>
                  </div>
                  {githubSearchEnabled && (
                    <button
                      data-nav
                      className="primary search-submit"
                      type="submit"
                      disabled={
                        !ready ||
                        !query.trim() ||
                        (search?.status === 'loading' && search.term === query.trim())
                      }
                    >
                      Search
                    </button>
                  )}
                </form>
                <button
                  data-nav
                  className="secondary"
                  disabled={!ready || !!busy || !refreshable.length}
                  onClick={() =>
                    void run('Refreshing releases', async () => {
                      const result = await Promise.allSettled(
                        refreshable.map((c) => fetchRelease(c, true)),
                      );
                      const failed = result.filter((r) => r.status === 'rejected').length;
                      setNotice({
                        text: failed
                          ? `${result.length - failed} releases refreshed. ${failed} unavailable. Open an addon's details to see the error.`
                          : 'Release information refreshed.',
                        error: failed > 0,
                      });
                    })
                  }
                >
                  <RefreshCw size={16} />
                  Refresh
                </button>
                <button
                  data-nav
                  className="secondary sort-button"
                  onClick={() =>
                    setSort((s) =>
                      s === 'recommended' ? 'az' : s === 'az' ? 'updated' : 'recommended',
                    )
                  }
                >
                  Sort:{' '}
                  {sort === 'recommended'
                    ? search
                      ? 'Relevance'
                      : 'Recommended'
                    : sort === 'az'
                      ? 'Name'
                      : 'Recently released'}
                </button>
              </div>
              <div className="browse-filters">
                <div className="category-list" role="group" aria-label="Filter by category">
                  {[
                    ...new Set([
                      'All addons',
                      'Controller',
                      'Encounters',
                      'Interface',
                      'Utilities',
                      ...listEntries.map((c) => c.category),
                      category,
                    ]),
                  ].map((cat) => (
                    <button
                      data-nav
                      aria-pressed={category === cat}
                      key={cat}
                      onClick={() => setCategory(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <div className="source-filters">
                  <div
                    className="source-filter-group"
                    role="group"
                    aria-label="Filter by addon source"
                  >
                    {[
                      { id: 'all', label: 'All sources' },
                      { id: 'curseforge', label: 'CurseForge' },
                      { id: 'github', label: 'GitHub' },
                    ].map((s) => (
                      <button
                        data-nav
                        key={s.id}
                        aria-pressed={source === s.id}
                        onClick={() => {
                          if (s.id === 'curseforge' && search) {
                            searchSequence.current++;
                            setSearch(null);
                          }
                          setSource(s.id);
                        }}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  {page === 'installed' && (
                    <div
                      className="library-filters"
                      role="group"
                      aria-label="Filter by install status"
                    >
                      {[
                        { id: 'all', label: 'All installed' },
                        { id: 'updates', label: `Updates (${updates.length})` },
                        { id: 'pinned', label: 'Pinned' },
                      ].map((f) => (
                        <button
                          data-nav
                          key={f.id}
                          aria-pressed={libraryFilter === f.id}
                          onClick={() => setLibraryFilter(f.id)}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              {page === 'discover' && source === 'curseforge' && (
                <p className="provider-note">
                  Showing known CurseForge projects. Live search uses GitHub while CurseForge
                  catalog access is pending.
                </p>
              )}
              <div className="section-title results-heading">
                <div>
                  <h2 id="addon-results">
                    {page === 'discover'
                      ? search
                        ? `Results for “${search.term}”`
                        : 'The starter collection'
                      : targetPath
                        ? 'Installed addons'
                        : 'Sandbox addons'}
                  </h2>
                  <p className="results-summary" role="status">
                    {search?.status === 'done'
                      ? `${displayed.length} shown from page ${search.page} · ${search.result.total.toLocaleString()} GitHub matches${search.result.incomplete ? ' · Partial results' : ''}`
                      : search
                        ? 'GitHub repository search'
                        : `${displayed.length} addon${displayed.length === 1 ? '' : 's'} · ${currentVariant.label}`}
                  </p>
                </div>
                <div className="view-toggle" role="group" aria-label="Addon layout">
                  {(
                    [
                      { id: 'rows', label: 'Rows', Icon: List },
                      { id: 'grid', label: 'Grid', Icon: Grid2X2 },
                    ] as const
                  ).map(({ id, label, Icon }) => (
                    <button
                      data-nav
                      key={id}
                      aria-pressed={view === id}
                      onClick={() => chooseView(id)}
                    >
                      <Icon size={15} />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {!ready && !connectionError ? (
                <div className="empty" role="status">
                  <LoaderCircle className="spin" />
                  Connecting to the workshop…
                </div>
              ) : search?.status === 'loading' ? (
                <div className="empty" role="status">
                  <LoaderCircle className="spin" />
                  Searching GitHub for “{search.term}”…
                </div>
              ) : search?.status === 'error' ? (
                <div className="empty" role="alert">
                  <AlertCircle size={26} />
                  <h3>GitHub search unavailable</h3>
                  <p>{search.message}</p>
                  <button
                    data-nav
                    className="secondary"
                    onClick={() => void searchGithub(search.term, search.page)}
                  >
                    Retry search
                  </button>
                </div>
              ) : displayed.length ? (
                <div className={view === 'rows' ? 'addon-rows' : 'addon-grid'}>
                  {view === 'rows' && (
                    <div className="row-labels" aria-hidden="true">
                      <span>Addon</span>
                      <span>Source</span>
                      <span>Installed</span>
                      <span>Latest</span>
                      <span>Status</span>
                      <span>Action</span>
                    </div>
                  )}
                  {displayed.map(renderAddon)}
                </div>
              ) : (
                <div className="empty">
                  <Package size={34} />
                  {search?.status === 'done' ? (
                    <>
                      <h3>
                        {search.result.items.length
                          ? 'No matches on this page with these filters'
                          : 'No matching repositories on this page'}
                      </h3>
                      <p>
                        {search.result.items.length
                          ? 'Try another category or source.'
                          : 'Try another addon name or a broader search term.'}
                      </p>
                      {search.result.items.length > 0 && (
                        <button
                          data-nav
                          className="secondary"
                          onClick={() => {
                            setCategory('All addons');
                            setSource('all');
                          }}
                        >
                          Clear filters
                        </button>
                      )}
                    </>
                  ) : filtersActive ? (
                    <>
                      <h3>No matching addons</h3>
                      <p>
                        {libraryFilter === 'updates' && !updates.length
                          ? 'No eligible addons have a compatible update available for this version.'
                          : libraryFilter === 'pinned' && !installed.some((i) => i.pinned)
                            ? 'No addons are pinned for this version.'
                            : 'No addons match your current search and filters for this version.'}
                      </p>
                      <button
                        data-nav
                        className="secondary"
                        onClick={() => {
                          resetFilters();
                          document.getElementById('addon-search')?.focus();
                        }}
                      >
                        Clear filters
                      </button>
                    </>
                  ) : page === 'installed' ? (
                    <>
                      <h3>No addons installed here yet</h3>
                      <p>Install a compatible addon from Discover into the selected destination.</p>
                      <button data-nav className="secondary" onClick={() => navigate('discover')}>
                        Browse addons
                      </button>
                    </>
                  ) : (
                    <h3>No addons to show</h3>
                  )}
                </div>
              )}
              {search?.status === 'done' && (search.page > 1 || search.result.hasMore) && (
                <nav className="pagination" aria-label="Search result pages">
                  <button
                    data-nav
                    className="secondary"
                    disabled={search.page === 1}
                    onClick={() => changeSearchPage(search.page - 1)}
                  >
                    <ChevronLeft size={16} />
                    Previous
                  </button>
                  <span>Page {search.page}</span>
                  <button
                    data-nav
                    className="secondary"
                    disabled={!search.result.hasMore}
                    onClick={() => changeSearchPage(search.page + 1)}
                  >
                    Next
                    <ChevronRight size={16} />
                  </button>
                </nav>
              )}
              {page === 'discover' && (
                <p className="collection-note">
                  {search
                    ? 'GitHub repositories may lack a packaged release or compatibility data. '
                    : ''}
                  Installation requires a publisher-packaged release that declares support for{' '}
                  {currentVariant.label}.
                </p>
              )}
              {page === 'installed' && (
                <section className="local-section">
                  <div className="section-title">
                    <h2>
                      WoW installations <span className="read-only">LOCAL</span>
                    </h2>
                    <button data-nav className="text-button" onClick={() => setScanOpen(true)}>
                      Scan folders
                    </button>
                  </div>
                  {installations.length === 0 ? (
                    <p className="muted">
                      Scan a WoW folder or a Wine / Proton prefix to see local addon information.
                      Existing addons are never adopted or replaced automatically.
                    </p>
                  ) : (
                    installations
                      .filter((i) => i.variant === variant)
                      .map((i) => (
                        <div key={`${i.variant}:${i.path}`} className="local-install">
                          <div className="local-install-heading">
                            <h3>{currentVariant.label}</h3>
                            <span className="local-build">
                              {i.build
                                ? `Verified Battle.net build ${i.build}`
                                : 'Folder-based candidate · build unverified'}
                            </span>
                          </div>
                          <p className="path">{i.path}</p>
                          <button
                            data-nav
                            className="secondary"
                            disabled={!!busy || !i.interfaceVersion || targetPath === i.path}
                            onClick={() =>
                              void run('Selecting WoW installation', async () => {
                                setState(await api('target', { variant: i.variant, path: i.path }));
                                setNotice({ text: 'Installs now target this WoW addon folder.' });
                              })
                            }
                          >
                            {targetPath === i.path
                              ? 'Selected destination'
                              : 'Use this installation'}
                          </button>
                          {i.addons.length === 0 ? (
                            <p>No addon TOCs found.</p>
                          ) : (
                            <details className="local-addon-disclosure">
                              <summary data-nav>Addon folders ({i.addons.length})</summary>
                              <ul className="local-list">
                                {i.addons.map((a) => (
                                  <li key={a.folder}>
                                    <strong>{a.title}</strong>
                                    <span>{a.version}</span>
                                    <span>
                                      {installed.some(
                                        (record) =>
                                          record.folders.includes(a.folder) &&
                                          record.targetPath === i.path,
                                      )
                                        ? 'Managed by Thumbforge'
                                        : 'Unmanaged'}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </details>
                          )}
                        </div>
                      ))
                  )}
                  {installations.length > 0 &&
                    !installations.some((i) => i.variant === variant) && (
                      <p className="muted">
                        No scanned installations match this version. Switch the game version above
                        to view other scan results.
                      </p>
                    )}
                  {scanWarnings.map((w, i) => (
                    <p className="inline-error" key={i}>
                      {w}
                    </p>
                  ))}
                </section>
              )}
            </>
          )}
          {page === 'activity' && (
            <div className="activity-list">
              {state.activity.length ? (
                state.activity.map((a) => (
                  <div className="activity-row" key={a.id}>
                    {a.kind === 'error' ? (
                      <AlertCircle size={20} />
                    ) : a.kind === 'success' ? (
                      <Check size={20} />
                    ) : (
                      <History size={20} />
                    )}
                    <div>
                      <p>{a.message}</p>
                      <small>{new Date(a.date).toLocaleTimeString()}</small>
                    </div>
                    <span className={`activity-kind ${a.kind}`}>{a.kind}</span>
                  </div>
                ))
              ) : (
                <div className="empty">
                  <History size={32} />
                  <h3>Nothing to report yet.</h3>
                  <p>Install an addon to start your activity history.</p>
                </div>
              )}
            </div>
          )}
          {page === 'activity' && (
            <section className="download-history">
              <h2>Downloaded packages</h2>
              <p className="muted">
                Validated downloads retained in history. Check My addons for what is installed in
                each game version.
              </p>
              {state.downloads?.length ? (
                <div className="downloads-list">
                  {state.downloads.map((item) => (
                    <article key={item.id}>
                      <div>
                        <strong>
                          {catalog.find((c) => c.id === item.projectId)?.name || item.projectId}
                        </strong>
                        <span>
                          {item.version} · {item.provider === 'github' ? 'GitHub' : 'CurseForge'} ·{' '}
                          {variants.find((v) => v.id === item.variant)?.label || item.variant}
                        </span>
                      </div>
                      <div>
                        <span className="download-filename">{item.fileName}</span>
                        <small>
                          {(item.bytes / 1024 / 1024).toFixed(1)} MB ·{' '}
                          {new Date(item.downloadedAt).toLocaleString()}
                        </small>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="muted">
                  Future downloads appear here with their source, version, file identity, and
                  checksum. Existing installed addons remain tracked in My addons.
                </p>
              )}
            </section>
          )}
          {page === 'settings' && (
            <div className="settings-stack">
              <section className="settings-panel">
                <h2>Automatic updates</h2>
                <p>
                  Check installed, unpinned addons every 15 minutes while this browser tab is open.
                  Closed tabs do not schedule updates. There is no background service.
                </p>
                <button
                  data-nav
                  role="switch"
                  aria-checked={state.autoUpdate}
                  className="switch-row"
                  disabled={!ready || !!busy}
                  onClick={() =>
                    void run('Saving update settings', async () => {
                      setState(await api('settings', { autoUpdate: !state.autoUpdate }));
                    })
                  }
                >
                  <span>Update addons automatically</span>
                  <span className={`toggle ${state.autoUpdate ? 'on' : ''}`}>
                    <i />
                  </span>
                </button>
                <button
                  data-nav
                  className="secondary"
                  disabled={!!busy || !ready}
                  onClick={() => void updateAll()}
                >
                  Check all selected destinations now
                </button>
              </section>
              <section className="settings-panel">
                <h2>Addon sources</h2>
                <div className="source-setting">
                  <div>
                    <strong>GitHub Releases</strong>
                    <p>
                      Search WoW addon repositories and check their publisher-packaged releases.
                      Metadata is cached for 15 minutes to limit requests.
                    </p>
                  </div>
                  <span className="status-tag">ACTIVE</span>
                </div>
                <div className="source-setting">
                  <div>
                    <strong>CurseForge</strong>
                    <p>
                      ControllerForever downloads and updates use its known project ID. Full catalog
                      search awaits approved access.
                    </p>
                  </div>
                  <span className={`status-tag ${curseforgeConnected ? '' : 'pending'}`}>
                    {curseforgeConnected ? 'CONNECTED' : 'NEEDS KEY'}
                  </span>
                </div>
                <form
                  className="provider-connect"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run('Connecting CurseForge', async () => {
                      const result = await api<typeof providerState>('providers/curseforge', {
                        key: keyInput,
                      });
                      setProviderState(result);
                      setKeyInput('');
                      await Promise.allSettled(
                        catalog
                          .filter((c) => c.provider === 'curseforge')
                          .map((c) => fetchRelease(c)),
                      );
                      setNotice({
                        text: 'CurseForge connected for this server session.',
                      });
                    });
                  }}
                >
                  <label htmlFor="curseforge-key">API key</label>
                  <div className="path-input">
                    <input
                      data-nav
                      id="curseforge-key"
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      value={keyInput}
                      onChange={(e) => setKeyInput(e.target.value)}
                      placeholder="Paste your CurseForge API key"
                    />
                  </div>
                  <div className="dialog-actions">
                    <button
                      data-nav
                      type="submit"
                      className="primary"
                      disabled={!!busy || !keyInput.trim()}
                    >
                      Connect for this session
                    </button>
                    {curseforgeConnected && (
                      <button
                        data-nav
                        type="button"
                        className="secondary"
                        disabled={!!busy}
                        onClick={() =>
                          void run('Disconnecting CurseForge', async () => {
                            setProviderState(await api('providers/curseforge', { key: '' }));
                            const sourceEntries = catalog.filter(
                              (c) => c.provider === 'curseforge',
                            );
                            setReleases((r) => {
                              const next = { ...r };
                              sourceEntries.forEach((c) => delete next[c.id]);
                              return next;
                            });
                            setReleaseErrors((errors) => {
                              const next = { ...errors };
                              sourceEntries.forEach((c) => delete next[c.id]);
                              return next;
                            });
                            setNotice({ text: 'CurseForge disconnected for this server session.' });
                          })
                        }
                      >
                        Disconnect
                      </button>
                    )}
                  </div>
                  <p>
                    The local backend keeps this key in memory for the current server session.
                    Reconnect after restarting the server or set the backend{' '}
                    <code>CURSEFORGE_API_KEY</code> environment variable.
                  </p>
                </form>
              </section>
              <section className="settings-panel">
                <h2>Local workspace</h2>
                <p>Sandbox downloads and settings are stored here:</p>
                <code className="path">{sandbox || 'Connecting…'}</code>
                <p>
                  {targetPath
                    ? `Installs and updates target ${targetPath}/Interface/AddOns. Close WoW before changing addons. Only owned, unmodified folders are replaced.`
                    : 'No WoW installation selected for this version. Downloads stay in the sandbox.'}
                </p>
              </section>
              <section className="settings-panel">
                <h2>Input support</h2>
                <p>
                  Arrow keys move focus. Tab visits controls. Enter activates. Escape goes back.
                  Standard-mapped gamepads use D-pad / left stick, A to select, B to go back, LB /
                  RB to switch screens, and Y to update the selected version. On-screen keyboards
                  are available for search and paths.
                </p>
                <p>
                  Browser gamepad input is an experimental navigation spike. Native input and Steam
                  Deck Gaming Mode still require hardware validation.
                </p>
              </section>
            </div>
          )}
        </main>
        <footer className="input-footer">
          <span className="controller-state">
            <Gamepad2 size={16} />
            {controller === 'Keyboard & mouse'
              ? controller
              : 'Controller detected · ' +
                (controller.length > 40 ? controller.slice(0, 40) + '…' : controller)}
          </span>
          <div>
            <span>
              <kbd>A / ↵</kbd>Select
            </span>
            <span>
              <kbd>B / Esc</kbd>Back
            </span>
            <span>
              <kbd>LB / RB</kbd>Views
            </span>
            <span>
              <kbd>Y</kbd>Update all
            </span>
          </div>
        </footer>
      </div>
      {modal && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) {
              if (keyboard) setKeyboard(null);
              else {
                setDetails(null);
                setScanOpen(false);
                setVersionMenu(false);
                setConfirm(null);
              }
            }
          }}
        >
          <section
            className={`modal ${keyboard ? 'keyboard-modal' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="dialog-title"
          >
            {keyboard ? (
              <>
                <div className="modal-title">
                  <h2 id="dialog-title">
                    {keyboard === 'search' ? 'Search addons' : 'Folder path'}
                  </h2>
                  <button data-nav aria-label="Close keyboard" onClick={() => setKeyboard(null)}>
                    <X />
                  </button>
                </div>
                <div className="keyboard-value">
                  {keyboard === 'search' ? query : scanPath}
                  <span className="cursor">|</span>
                </div>
                <div className="virtual-keyboard">
                  {'1234567890qwertyuiopasdfghjklzxcvbnm/\\:.-_()[]+@~'.split('').map((key, i) => (
                    <button
                      data-nav
                      key={i}
                      onClick={() =>
                        keyboard === 'search'
                          ? setQuery((v) => v + (shift ? key.toUpperCase() : key))
                          : setScanPath((v) => v + (shift ? key.toUpperCase() : key))
                      }
                    >
                      {shift ? key.toUpperCase() : key}
                    </button>
                  ))}
                </div>
                <div className="keyboard-actions">
                  <button
                    data-nav
                    aria-pressed={shift}
                    className="secondary"
                    onClick={() => setShift((v) => !v)}
                  >
                    Shift {shift ? 'on' : 'off'}
                  </button>
                  <button
                    data-nav
                    className="secondary"
                    onClick={() =>
                      keyboard === 'search'
                        ? editQuery(query.slice(0, -1))
                        : setScanPath((v) => v.slice(0, -1))
                    }
                  >
                    Backspace
                  </button>
                  <button
                    data-nav
                    className="secondary"
                    onClick={() =>
                      keyboard === 'search' ? setQuery((v) => v + ' ') : setScanPath((v) => v + ' ')
                    }
                  >
                    Space
                  </button>
                  <button
                    data-nav
                    className="secondary"
                    onClick={() => (keyboard === 'search' ? clearSearch() : setScanPath(''))}
                  >
                    Clear
                  </button>
                  <button
                    data-nav
                    className="primary"
                    onClick={() => {
                      if (keyboard === 'search' && githubSearchEnabled) void searchGithub(query);
                      setKeyboard(null);
                    }}
                  >
                    {keyboard === 'search' && githubSearchEnabled ? 'Search' : 'Done'}
                  </button>
                </div>
                <p className="muted">Shift changes letter case. A physical keyboard also works.</p>
              </>
            ) : versionMenu ? (
              <>
                <div className="modal-title">
                  <h2 id="dialog-title">Choose your WoW version</h2>
                  <button
                    data-nav
                    aria-label="Close version picker"
                    onClick={() => setVersionMenu(false)}
                  >
                    <X />
                  </button>
                </div>
                <p className="muted">One workspace. A separate addon list for each version.</p>
                <div className="version-options">
                  {variants.map((v) => (
                    <button
                      data-nav
                      key={v.id}
                      aria-pressed={v.id === variant}
                      onClick={() => {
                        if (v.id !== variant) {
                          resetFilters();
                          setVariant(v.id);
                        }
                        setVersionMenu(false);
                      }}
                    >
                      <span className="game-icon">W</span>
                      <span>
                        {v.label}
                        <small>
                          {state.installed.filter((i) => i.variant === v.id).length} addons
                        </small>
                      </span>
                      {v.id === variant && <Check size={20} />}
                    </button>
                  ))}
                </div>
              </>
            ) : scanOpen ? (
              <>
                <div className="modal-title">
                  <h2 id="dialog-title">Find World of Warcraft</h2>
                  <button
                    data-nav
                    aria-label="Close scan dialog"
                    onClick={() => setScanOpen(false)}
                  >
                    <X />
                  </button>
                </div>
                <p className="muted">
                  Enter the WoW directory or a nearby parent folder. Scans are bounded to six levels
                  and 2,500 folders, skip symbolic links, and never write to your game.
                </p>
                <label className="field-label" htmlFor="scan-path">
                  Folder to scan
                </label>
                <div className="path-input">
                  <input
                    data-nav
                    id="scan-path"
                    placeholder="Absolute path to a folder"
                    value={scanPath}
                    onChange={(e) => setScanPath(e.target.value)}
                  />
                  <button
                    data-nav
                    aria-label="Open folder path keyboard"
                    onClick={() => setKeyboard('path')}
                  >
                    <Keyboard size={20} />
                  </button>
                </div>
                <div className="suggested-roots">
                  {roots.map((r) => (
                    <button data-nav key={r} onClick={() => setScanPath(r)}>
                      {r}
                    </button>
                  ))}
                </div>
                <p className="muted">
                  Detected folder names are candidates, not verified game builds. Local addons
                  remain unmanaged.
                </p>
                <button
                  data-nav
                  className="primary"
                  disabled={!!busy || !scanPath}
                  onClick={() => void doScan()}
                >
                  <FolderSearch size={18} />
                  {busy ? 'Scanning…' : 'Scan this folder'}
                </button>
              </>
            ) : confirm ? (
              <>
                <div className="modal-title">
                  <h2 id="dialog-title">Remove {confirm.name}?</h2>
                </div>
                <p className="muted">
                  This removes {confirm.name} from your {location}. Only its owned addon folders are
                  removed; game settings are preserved.
                </p>
                <div className="dialog-actions">
                  <button data-nav className="secondary" onClick={() => setConfirm(null)}>
                    Keep addon
                  </button>
                  <button
                    data-nav
                    className="danger"
                    disabled={!!busy}
                    onClick={() => {
                      const c = confirm;
                      setConfirm(null);
                      void action(c, 'remove');
                    }}
                  >
                    Remove addon
                  </button>
                </div>
              </>
            ) : (
              details && (
                <>
                  <div className="modal-title">
                    <div className="details-title">
                      <div
                        className="addon-logo"
                        style={{ '--addon': details.color } as React.CSSProperties}
                      >
                        {details.monogram}
                      </div>
                      <div>
                        <h2 id="dialog-title">{details.name}</h2>
                        <p>
                          by {details.author} ·{' '}
                          {details.provider === 'curseforge' ? 'CurseForge' : 'GitHub'}
                        </p>
                      </div>
                    </div>
                    <button
                      data-nav
                      aria-label="Close addon details"
                      onClick={() => setDetails(null)}
                    >
                      <X />
                    </button>
                  </div>
                  <p className="muted">{details.description}</p>
                  {details.setup && (
                    <div className="setup-callout">
                      <Gamepad2 size={20} />
                      <p>{details.setup}</p>
                    </div>
                  )}
                  {selectedRecord?.health?.message && (
                    <div className="notice error">{selectedRecord.health.message}</div>
                  )}
                  {detailRelease && (
                    <p className="release-summary">
                      Stable release · {new Date(detailRelease.publishedAt).toLocaleDateString()} ·{' '}
                      {(
                        (detailAsset?.size || detailRelease.assets[0]?.size || 0) /
                        1024 /
                        1024
                      ).toFixed(1)}{' '}
                      MB download
                    </p>
                  )}
                  {detailRelease?.requiredDependencies?.length ? (
                    <div className="notice error">
                      Additional required projects: {detailRelease.requiredDependencies.join(', ')}.
                      Dependency installation is not yet automated.
                    </div>
                  ) : null}
                  <div className="detail-facts">
                    <span>
                      Selected version<strong>{currentVariant.label}</strong>
                    </span>
                    <span>
                      Latest upstream release
                      <strong>
                        {detailRelease
                          ? displayTag(details, detailRelease.tag)
                          : pendingReleases.has(details.id)
                            ? 'Checking…'
                            : 'Unavailable'}
                      </strong>
                    </span>
                    <span>
                      Installed version
                      <strong>
                        {selectedRecord ? displayTag(details, selectedRecord.tag) : 'Not installed'}
                      </strong>
                    </span>
                  </div>
                  {detailSourceAvailable && detailRelease && !detailAsset && (
                    <p className="muted">
                      The publisher has no packaged release declaring support for{' '}
                      {currentVariant.label}
                      {selectedInterface ? ` (interface ${selectedInterface})` : ''}.
                    </p>
                  )}
                  {detailSourceAvailable && releaseErrors[details.id] && (
                    <p className="inline-error" role="alert">
                      {releaseErrors[details.id]}
                    </p>
                  )}
                  <div className="dialog-actions">
                    <a
                      data-nav
                      className="secondary"
                      href={details.website || `https://github.com/${details.repo}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <ExternalLink size={16} />
                      Author’s project
                    </a>
                    {detailSourceAvailable && releaseErrors[details.id] ? (
                      <button
                        data-nav
                        className="secondary"
                        disabled={pendingReleases.has(details.id)}
                        onClick={() => void fetchRelease(details).catch(() => {})}
                      >
                        Retry release check
                      </button>
                    ) : detailSourceAvailable ? (
                      <button
                        data-nav
                        className="primary"
                        disabled={
                          !!busy ||
                          !detailAsset ||
                          (!!selectedRecord && !updates.includes(selectedRecord))
                        }
                        onClick={() => void action(details, 'install')}
                      >
                        <Download size={17} />
                        {selectedRecord
                          ? 'Update addon'
                          : targetPath
                            ? 'Install into WoW'
                            : 'Install in sandbox'}
                      </button>
                    ) : (
                      <button
                        data-nav
                        className="primary"
                        onClick={() => {
                          setDetails(null);
                          navigate('settings');
                        }}
                      >
                        Connect CurseForge
                      </button>
                    )}
                  </div>
                  {selectedRecord && (
                    <div className="manage-actions">
                      <button
                        data-nav
                        className="secondary"
                        disabled={!!busy}
                        onClick={() => void action(details, 'pin', !selectedRecord.pinned)}
                      >
                        <Pin size={16} />
                        {selectedRecord.pinned ? 'Unpin version' : 'Pin version'}
                      </button>
                      <button
                        data-nav
                        className="secondary"
                        disabled={
                          !!busy ||
                          !selectedRecord.canRollback ||
                          selectedRecord.health?.status === 'modified'
                        }
                        title={
                          selectedRecord.canRollback
                            ? 'Restore the retained previous version'
                            : 'No previous version retained yet'
                        }
                        onClick={() => void action(details, 'rollback')}
                      >
                        <RotateCcw size={16} />
                        Roll back
                      </button>
                      <button
                        data-nav
                        className="text-button destructive"
                        disabled={!!busy}
                        onClick={() => {
                          setConfirm(details);
                          setDetails(null);
                        }}
                      >
                        <Trash2 size={16} />
                        Remove
                      </button>
                    </div>
                  )}
                  {selectedRecord && (
                    <div className="addon-policy">
                      <button
                        data-nav
                        role="switch"
                        aria-checked={selectedRecord.autoUpdate !== false}
                        className="switch-row"
                        disabled={!!busy}
                        onClick={() =>
                          void run('Saving addon policy', async () => {
                            await api('addon-settings', {
                              id: details.id,
                              variant,
                              autoUpdate: selectedRecord.autoUpdate === false,
                            });
                          })
                        }
                      >
                        <span>
                          Include in automatic updates
                          <small>
                            {selectedRecord.pinned
                              ? 'Version pin takes priority.'
                              : state.autoUpdate
                                ? 'Global automatic updates are enabled.'
                                : 'Enable automatic updates in Settings to activate this policy.'}
                          </small>
                        </span>
                        <span
                          className={`toggle ${selectedRecord.autoUpdate !== false ? 'on' : ''}`}
                        >
                          <i />
                        </span>
                      </button>
                      {!selectedRecord.canRollback && (
                        <p className="muted">
                          Rollback becomes available after the first update retains a previous
                          version.
                        </p>
                      )}
                    </div>
                  )}
                  <h3 className="changelog-heading">Release notes</h3>
                  <pre className="changelog">
                    {detailSourceAvailable
                      ? detailRelease
                        ? detailRelease.body || 'The publisher did not provide release notes.'
                        : pendingReleases.has(details.id)
                          ? 'Loading release details…'
                          : 'Release notes unavailable.'
                      : 'Connect CurseForge in Settings to load release notes.'}
                  </pre>
                </>
              )
            )}
            {busy && (
              <div className="working" role="status">
                <LoaderCircle className="spin" size={17} />
                {busy}…
              </div>
            )}
            {notice && (
              <div
                className={`notice ${notice.error ? 'error' : ''}`}
                role={notice.error ? 'alert' : 'status'}
              >
                {notice.text}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);

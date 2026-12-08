import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Gamepad2,
  Grid2X2,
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
} from './model';
import { compatibleAsset } from './compatibility';
import './style.css';
type Page = 'discover' | 'installed' | 'activity' | 'settings';
const pages: Page[] = ['discover', 'installed', 'activity', 'settings'];
const empty: AppState = { installed: [], autoUpdate: false, activity: [], targets: {} };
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
  function resetFilters() {
    setQuery('');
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
  async function fetchRelease(c: CatalogEntry, refresh = false) {
    try {
      const r = await api<Release>(`release/${c.id}${refresh ? '?refresh=1' : ''}`);
      setReleases((v) => ({ ...v, [c.id]: r }));
      setReleaseErrors((v) => {
        const n = { ...v };
        delete n[c.id];
        return n;
      });
      return r;
    } catch (e) {
      const message = (e as Error).message;
      setReleaseErrors((v) => ({ ...v, [c.id]: message }));
      throw e;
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
            .filter((entry) => canFetchRelease(entry, providers.curseforge.configured))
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
  const searchTerm = query.trim().toLowerCase();
  const filtersActive =
    !!searchTerm || category !== 'All addons' || source !== 'all' || libraryFilter !== 'all';
  const displayed = catalog
    .filter(
      (c) =>
        (page !== 'installed' || installed.some((i) => i.projectId === c.id)) &&
        (source === 'all' || c.provider === source) &&
        (page !== 'installed' ||
          libraryFilter === 'all' ||
          (libraryFilter === 'pinned' && installed.some((i) => i.projectId === c.id && i.pinned)) ||
          (libraryFilter === 'updates' && updates.some((i) => i.projectId === c.id))) &&
        (category === 'All addons' || c.category === category) &&
        `${c.name} ${c.description} ${c.author} ${c.category}`.toLowerCase().includes(searchTerm),
    )
    .sort((a, b) =>
      sort === 'az'
        ? a.name.localeCompare(b.name)
        : sort === 'updated'
          ? (Date.parse(releases[b.id]?.publishedAt || '') || 0) -
            (Date.parse(releases[a.id]?.publishedAt || '') || 0)
          : Number(!!b.featured) - Number(!!a.featured),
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
  function renderCard(c: CatalogEntry) {
    const sourceAvailable = canFetchRelease(c, curseforgeConnected),
      r = sourceAvailable ? releases[c.id] : undefined,
      asset = r && compatibleAsset(r, variant, selectedInterface),
      i = installed.find((i) => i.projectId === c.id),
      error = sourceAvailable ? releaseErrors[c.id] : undefined,
      needsUpdate = i && updates.includes(i);
    return (
      <article className={`addon-card ${c.featured ? 'featured-card' : ''}`} key={c.id}>
        {c.featured && (
          <span className="featured-label">
            <Gamepad2 size={14} /> HANDHELD ESSENTIAL
          </span>
        )}
        <div className="card-heading">
          <div className="addon-logo" style={{ '--addon': c.color } as React.CSSProperties}>
            {c.monogram}
          </div>
          <div className="source">
            <span className="source-dot" />
            {c.provider === 'curseforge' ? 'CurseForge' : 'GitHub'}
          </div>
        </div>
        <button data-nav className="card-title" onClick={() => setDetails(c)}>
          {c.name}
        </button>
        <p className="author">
          by {c.author}
          {i && <span className="installed-version"> · Installed {displayTag(c, i.tag)}</span>}
        </p>
        <p className="description">{c.description}</p>
        <div className="card-meta">
          <span>{c.category}</span>
          <span>
            {r
              ? displayTag(c, r.tag)
              : !sourceAvailable
                ? 'Needs API key'
                : error
                  ? 'Unavailable'
                  : 'Checking release…'}
          </span>
        </div>
        <div className="card-bottom">
          <span className={`compatibility ${asset ? 'supported' : ''}`}>
            {i?.health?.status === 'modified' ? (
              <>
                <AlertCircle size={14} />
                Local changes detected
              </>
            ) : i?.pinned ? (
              <>
                <Pin size={14} /> Pinned
              </>
            ) : asset ? (
              <>
                <Check size={15} /> Compatible release
              </>
            ) : r ? (
              <>
                <AlertCircle size={14} /> Not declared for this version
              </>
            ) : !sourceAvailable ? (
              'CurseForge disconnected'
            ) : error ? (
              'Could not fetch release'
            ) : (
              'Loading publisher metadata'
            )}
          </span>
          {!sourceAvailable ? (
            <button data-nav className="small-button" onClick={() => navigate('settings')}>
              Connect
            </button>
          ) : error ? (
            <button
              data-nav
              className="small-button"
              disabled={!!busy}
              onClick={() => void fetchRelease(c).catch(() => {})}
            >
              Retry
            </button>
          ) : (
            <button
              data-nav
              className={`small-button ${(!i || needsUpdate) && asset ? 'install' : ''}`}
              disabled={!!busy || !asset || (!!i && !needsUpdate)}
              onClick={() => void action(c, 'install')}
            >
              {busy.includes(c.name) ? (
                <LoaderCircle className="spin" size={16} />
              ) : i && !needsUpdate ? (
                <Check size={16} />
              ) : (
                <Download size={16} />
              )}{' '}
              {i ? (needsUpdate ? 'Update' : 'Installed') : targetPath ? 'Install' : 'Try install'}
            </button>
          )}
        </div>
        {error && <p className="inline-error">{error}</p>}
        {i?.health?.message && <p className="inline-error">{i.health.message}</p>}
        {i && (
          <div className="installed-tools">
            <button data-nav onClick={() => void action(c, 'pin', !i.pinned)}>
              <Pin size={14} />
              {i.pinned ? 'Unpin' : 'Pin version'}
            </button>
            <button data-nav disabled={!!busy} onClick={() => setDetails(c)}>
              Manage
            </button>
          </div>
        )}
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
                  ? 'Browse a curated collection of addons for your version of WoW.'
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
                <div className="search-box">
                  <Search size={18} />
                  <input
                    data-nav
                    id="addon-search"
                    aria-label={
                      page === 'installed' ? 'Search installed addons' : 'Search curated addons'
                    }
                    placeholder="Search addons, authors, or categories"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  <button
                    data-nav
                    aria-label="Open search keyboard"
                    onClick={() => setKeyboard('search')}
                  >
                    <Keyboard size={18} />
                  </button>
                </div>
                <button
                  data-nav
                  className="secondary"
                  disabled={!ready || !!busy}
                  onClick={() =>
                    void run('Refreshing releases', async () => {
                      const available = catalog.filter((c) =>
                        canFetchRelease(c, curseforgeConnected),
                      );
                      const result = await Promise.allSettled(
                        available.map((c) => fetchRelease(c, true)),
                      );
                      const failed = result.filter((r) => r.status === 'rejected').length;
                      const summary = failed
                        ? `${result.length - failed} releases refreshed. ${failed} unavailable. See the addon cards for details.`
                        : 'Release information refreshed.';
                      setNotice({
                        text:
                          available.length < catalog.length
                            ? `${summary} Connect CurseForge in Settings to refresh its addons.`
                            : summary,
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
                    ? 'Recommended'
                    : sort === 'az'
                      ? 'Name'
                      : 'Recently released'}
                </button>
                <span className="result-count">
                  {displayed.length} {displayed.length === 1 ? 'addon' : 'addons'}
                </span>
              </div>
              <div className="category-list" role="group" aria-label="Filter by category">
                {['All addons', 'Controller', 'Encounters', 'Interface', 'Utilities'].map((cat) => (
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
                      onClick={() => setSource(s.id)}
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
              <div className="section-title">
                <h2>
                  {page === 'discover'
                    ? 'The starter collection'
                    : targetPath
                      ? 'Installed addons'
                      : 'Sandbox addons'}
                </h2>
                <span>{currentVariant.label} · Curated sources</span>
              </div>
              {!ready && !connectionError ? (
                <div className="empty">
                  <LoaderCircle className="spin" />
                  Connecting to the workshop…
                </div>
              ) : displayed.length ? (
                <div className="addon-grid">{displayed.map(renderCard)}</div>
              ) : (
                <div className="empty">
                  <Package size={34} />
                  {filtersActive ? (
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
              {page === 'discover' && (
                <p className="collection-note">
                  Compatibility comes from the publisher’s release metadata. Missing support stays
                  unavailable. This collection does not represent the full WoW addon catalog.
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
                      Curated projects, author-packaged ZIPs, publisher compatibility metadata.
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
                        ? setQuery((v) => v.slice(0, -1))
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
                    onClick={() => (keyboard === 'search' ? setQuery('') : setScanPath(''))}
                  >
                    Clear
                  </button>
                  <button data-nav className="primary" onClick={() => setKeyboard(null)}>
                    Done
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
                        {detailRelease ? displayTag(details, detailRelease.tag) : 'Unavailable'}
                      </strong>
                    </span>
                    <span>
                      Installed version
                      <strong>
                        {selectedRecord ? displayTag(details, selectedRecord.tag) : 'Not installed'}
                      </strong>
                    </span>
                  </div>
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
                    {detailSourceAvailable ? (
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
                      ? detailRelease?.body ||
                        releaseErrors[details.id] ||
                        'Loading release details…'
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

export const archiveLimits = {
  downloadBytes: 128 * 1024 * 1024,
  fileBytes: 128 * 1024 * 1024,
  expandedBytes: 512 * 1024 * 1024,
} as const;
export const variants = [
  { id: 'forever', label: 'WoW Forever', flavor: 'forever' },
  { id: 'retail', label: 'WoW Retail', flavor: 'mainline' },
  { id: 'classic', label: 'Classic Era', flavor: 'classic' },
  { id: 'mists', label: 'Mists Classic', flavor: 'mists' },
] as const;
export type Variant = (typeof variants)[number]['id'];
export interface CatalogEntry {
  id: string;
  name: string;
  repo: string;
  provider: string;
  author: string;
  category: string;
  description: string;
  color: string;
  monogram: string;
  website?: string;
  featured?: boolean;
  discovered?: boolean;
  setup?: string;
}
export interface ReleaseAsset {
  name: string;
  size: number;
  browser_download_url: string;
  sha1?: string;
}
export interface Release {
  id: string;
  tag: string;
  publishedAt: string;
  url: string;
  body: string;
  assets: ReleaseAsset[];
  requiredDependencies?: string[];
  metadata: {
    filename: string;
    nolib?: boolean;
    metadata: { flavor: string; interface: number }[];
  }[];
}
export interface Installed {
  projectId: string;
  variant: Variant;
  releaseId: string;
  tag: string;
  assetName: string;
  folders: string[];
  installedAt: string;
  pinned: boolean;
  autoUpdate?: boolean;
  canRollback?: boolean;
  health?: { status: 'ok' | 'modified'; message?: string };
  targetPath?: string;
  interfaceVersion?: number;
  folderHashes?: Record<string, string>;
}
export interface LocalAddon {
  folder: string;
  title: string;
  version: string;
  interfaces: string[];
}
export interface Installation {
  path: string;
  variant: Variant;
  addons: LocalAddon[];
  build?: string;
  interfaceVersion?: number;
}
export interface Activity {
  id: string;
  date: string;
  message: string;
  kind: 'success' | 'error' | 'info';
}
export interface AppState {
  installed: Installed[];
  autoUpdate: boolean;
  activity: Activity[];
  targets: Partial<Record<Variant, string>>;
  downloads: DownloadRecord[];
}

export interface AddonSearchResponse {
  items: CatalogEntry[];
  total: number;
  page: number;
  hasMore: boolean;
  incomplete: boolean;
  source: 'github';
  cached: boolean;
}

export interface DownloadRecord {
  id: string;
  provider: string;
  projectId: string;
  releaseId: string;
  version: string;
  fileName: string;
  variant: string;
  targetPath?: string;
  bytes: number;
  sha256: string;
  downloadedAt: string;
}

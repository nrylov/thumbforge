import type { CatalogEntry } from '../src/model.ts';
export const catalog: CatalogEntry[] = [
  {
    id: 'bigwigs',
    name: 'BigWigs',
    provider: 'github',
    repo: 'BigWigsMods/BigWigs',
    author: 'BigWigsMods',
    category: 'Encounters',
    description:
      'Modular encounter alerts and boss timers. Compatibility is checked against each published release.',
    color: '#bda0f6',
    monogram: 'BW',
  },
  {
    id: 'weakauras',
    name: 'WeakAuras',
    provider: 'github',
    repo: 'WeakAuras/WeakAuras2',
    author: 'WeakAuras',
    category: 'Interface',
    description:
      'Build custom visual alerts for supported clients. Available variants depend on the author’s release metadata.',
    color: '#f2b76c',
    monogram: 'WA',
  },
  {
    id: 'advanced-interface-options',
    name: 'AdvancedInterfaceOptions',
    provider: 'github',
    repo: 'Stanzilla/AdvancedInterfaceOptions',
    author: 'Stanzilla',
    category: 'Utilities',
    description:
      'Access additional interface settings and console variables from inside World of Warcraft.',
    color: '#85c9ba',
    monogram: 'AI',
  },
];

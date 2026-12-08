import { promises as fs } from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Variant } from '../src/model.ts';
const products: Record<Variant, string[]> = {
  forever: ['wowf'],
  retail: ['wow'],
  classic: ['wow_classic_era'],
  mists: ['wow_classic'],
};
export async function gameBuild(root: string, variant: Variant) {
  try {
    const lines = (await fs.readFile(path.join(root, '..', '.build.info'), 'utf8'))
      .trim()
      .split(/\r?\n/);
    const fields = lines
      .shift()!
      .split('|')
      .map((x) => x.split('!')[0]);
    for (const line of lines) {
      const cells = line.split('|');
      const row = Object.fromEntries(fields.map((k, i) => [k, cells[i]]));
      if (row.Active === '1' && products[variant].includes(row.Product)) {
        const parts = row.Version?.split('.').map(Number);
        if (parts?.length >= 3 && parts.slice(0, 3).every(Number.isFinite))
          return {
            build: row.Version,
            interfaceVersion: parts[0] * 10000 + parts[1] * 100 + parts[2],
          };
      }
    }
  } catch {}
  return {};
}
export async function assertGameStopped() {
  const command = process.platform === 'win32' ? 'tasklist' : 'ps';
  const args = process.platform === 'win32' ? ['/FO', 'CSV', '/NH'] : ['-axo', 'comm='];
  let output: string;
  try {
    output = (await promisify(execFile)(command, args, { maxBuffer: 8 * 1024 * 1024 })).stdout;
  } catch {
    throw new Error(
      'Could not check whether WoW is running. Close WoW and retry after process detection is available.',
    );
  }
  if (
    output
      .split(/\r?\n/)
      .some((line) =>
        process.platform === 'win32'
          ? /^"Wow[^"\\]*\.exe"/i.test(line.trim())
          : /(?:^|\/)(?:World of Warcraft|Wow(?:Classic|-64)?)(?:\.exe)?$/i.test(line.trim()),
      )
  )
    throw new Error(
      'Close World of Warcraft before installing, updating, removing, or restoring addons.',
    );
}

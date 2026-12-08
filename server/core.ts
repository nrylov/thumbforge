import { archiveLimits } from '../src/model.ts';
import { unzipSync } from 'fflate';
export { compatibleAsset } from '../src/compatibility.ts';

export function parseToc(text: string, fallback: string) {
  const fields = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^##\s*([^:]+):\s*(.*)$/);
    if (m) fields.set(m[1].trim().toLowerCase(), m[2].trim());
  }
  const clean = (s: string) =>
    s
      .replace(/\|c[0-9a-f]{8}|\|r/gi, '')
      .replace(/\|T.*?\|t/g, '')
      .slice(0, 200);
  return {
    title: clean(fields.get('title') || fallback),
    version: clean(fields.get('version') || 'Unknown'),
    interfaces: [...fields]
      .filter(([k]) => k.startsWith('interface'))
      .flatMap(([, v]) => v.split(',').map((s) => s.trim())),
  };
}
export function safeArchive(bytes: Uint8Array): Record<string, Uint8Array> {
  if (bytes.length > archiveLimits.downloadBytes)
    throw new Error('Archive exceeds the 128 MiB download limit.');
  // Inspect central directory before extraction. Reject ZIP64, symlinks, encryption,
  // duplicate paths, and declared expansion beyond our memory/disk budget.
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let p = bytes.length - 22; p >= Math.max(0, bytes.length - 65557); p--) {
    if (
      view.getUint32(p, true) === 0x06054b50 &&
      p + 22 + view.getUint16(p + 20, true) === bytes.length
    ) {
      end = p;
      break;
    }
  }
  if (end < 0) throw new Error('Invalid ZIP directory.');
  const count = view.getUint16(end + 10, true);
  let pos = view.getUint32(end + 16, true);
  if (
    count === 65535 ||
    count > 5000 ||
    view.getUint16(end + 4, true) !== 0 ||
    view.getUint16(end + 6, true) !== 0
  )
    throw new Error('Unsupported ZIP layout.');
  let total = 0;
  const paths = new Set<string>();
  for (let i = 0; i < count; i++) {
    if (pos + 46 > bytes.length || view.getUint32(pos, true) !== 0x02014b50)
      throw new Error('Invalid ZIP entry.');
    const flags = view.getUint16(pos + 8, true),
      size = view.getUint32(pos + 24, true),
      n = view.getUint16(pos + 28, true);
    const name = new TextDecoder('utf-8', { fatal: true }).decode(
      bytes.subarray(pos + 46, pos + 46 + n),
    );
    const mode = view.getUint32(pos + 38, true) >>> 16;
    if (flags & 1 || (mode & 0xf000) === 0xa000)
      throw new Error('Encrypted files and symbolic links are not supported.');
    if (
      !name ||
      name.includes('\\') ||
      name.startsWith('/') ||
      /[\x00-\x1f:]/.test(name) ||
      name.split('/').some((p) => p === '..' || p === '.' || /[. ]$/.test(p)) ||
      name.split('/').some((p) => /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p))
    )
      throw new Error('Unsafe archive path.');
    const key = name.replace(/\/$/, '').toLowerCase();
    if (paths.has(key)) throw new Error('Duplicate archive path.');
    paths.add(key);
    total += size;
    if (size > archiveLimits.fileBytes || total > archiveLimits.expandedBytes)
      throw new Error('Archive expansion exceeds prototype limits.');
    pos += 46 + n + view.getUint16(pos + 30, true) + view.getUint16(pos + 32, true);
  }
  let actual = 0;
  const files = unzipSync(bytes, {
    filter(file) {
      if (
        file.originalSize > archiveLimits.fileBytes ||
        (actual += file.originalSize) > archiveLimits.expandedBytes
      )
        throw new Error('Archive expansion exceeds prototype limits.');
      if (!paths.has(file.name.replace(/\/$/, '').toLowerCase()))
        throw new Error('Archive directory mismatch.');
      return true;
    },
  });
  if (!Object.keys(files).some((n) => /^[^/]+\/[^/]+\.toc$/i.test(n)))
    throw new Error('No top-level addon folder with a TOC file was found.');
  // Only addon directories are materialized; never install executable payloads.
  for (const [name, data] of Object.entries(files)) {
    if (/\.(exe|dll|so|dylib|bat|cmd|ps1|sh|app)$/i.test(name))
      throw new Error('Executable payloads are not allowed in the prototype.');
    if (data.length > archiveLimits.fileBytes) throw new Error('Extracted file too large.');
  }
  return files;
}

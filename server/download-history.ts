import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { DownloadRecord } from '../src/model.ts';

type DownloadSource = Pick<
  DownloadRecord,
  'provider' | 'projectId' | 'releaseId' | 'version' | 'fileName' | 'variant' | 'targetPath'
>;

const maxRecords = 200;
let pendingWrite = Promise.resolve();

function historyPath() {
  return path.resolve(process.env.THUMBFORGE_DATA_DIR || '.thumbforge', 'download-history.json');
}

const textFields = ['id', 'provider', 'projectId', 'releaseId', 'version', 'fileName', 'variant'];
const recordFields = new Set([...textFields, 'targetPath', 'bytes', 'sha256', 'downloadedAt']);

function isDownloadRecord(value: unknown): value is DownloadRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    Object.keys(record).every((key) => recordFields.has(key)) &&
    textFields.every((key) => typeof record[key] === 'string') &&
    (record.targetPath === undefined || typeof record.targetPath === 'string') &&
    typeof record.bytes === 'number' &&
    Number.isSafeInteger(record.bytes) &&
    record.bytes >= 0 &&
    typeof record.sha256 === 'string' &&
    /^[a-f0-9]{64}$/.test(record.sha256) &&
    typeof record.downloadedAt === 'string' &&
    Number.isFinite(Date.parse(record.downloadedAt))
  );
}

async function readHistory(file: string): Promise<DownloadRecord[]> {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return [];
    throw error;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Saved download history is invalid.');
  }
  if (!Array.isArray(parsed) || !parsed.every(isDownloadRecord))
    throw new Error('Saved download history is invalid.');
  return parsed.slice(0, maxRecords);
}

export async function readDownloadHistory(): Promise<DownloadRecord[]> {
  const file = historyPath();
  await pendingWrite;
  return readHistory(file);
}

function sameDownload(record: DownloadRecord, next: DownloadRecord) {
  return (
    record.provider === next.provider &&
    record.projectId === next.projectId &&
    record.releaseId === next.releaseId &&
    record.fileName === next.fileName &&
    record.variant === next.variant &&
    record.targetPath === next.targetPath
  );
}

export function recordDownload(input: DownloadSource, bytes: Uint8Array): Promise<void> {
  const file = historyPath();
  const record: DownloadRecord = {
    id: randomUUID(),
    provider: input.provider,
    projectId: input.projectId,
    releaseId: input.releaseId,
    version: input.version,
    fileName: input.fileName,
    variant: input.variant,
    targetPath: input.targetPath,
    bytes: bytes.byteLength,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    downloadedAt: new Date().toISOString(),
  };

  const write = pendingWrite.then(async () => {
    const history = await readHistory(file);
    const updated = [record, ...history.filter((saved) => !sameDownload(saved, record))];
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temporary = `${file}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporary, JSON.stringify(updated.slice(0, maxRecords), null, 2), {
        flag: 'wx',
        mode: 0o600,
      });
      await fs.rename(temporary, file);
    } catch (error) {
      await fs.rm(temporary, { force: true }).catch(() => {});
      throw error;
    }
  });
  pendingWrite = write.catch(() => {});
  return write;
}

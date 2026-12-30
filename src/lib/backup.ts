import { db, updateSettings } from '../db';
import { todayISO } from './format';

export const BACKUP_FORMAT_VERSION = 1;
const PBKDF2_ITERATIONS = 100000;
const ENCRYPTION_SCHEME = 'AES-256-GCM+PBKDF2-HMAC-SHA256';

export interface BackupPayload {
  formatVersion: number;
  exportedAt: number;
  tables: Record<string, Record<string, unknown>[]>;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function isEncryptedBackupEnvelope(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return parsed?.encrypted === true;
  } catch {
    return false;
  }
}

/**
 * Encrypts backup JSON using AES-256-GCM + PBKDF2-HMAC-SHA256 (100,000 iterations).
 * Produces the EXACT same envelope format as the native Flutter SQLCipher app so
 * backups are 100% portable between iPhone PWA and native Android/iOS builds.
 */
export async function encryptBackupJson(plainJson: string, passphrase: string): Promise<string> {
  if (!passphrase) throw new Error('Passphrase cannot be empty.');
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const nonce = crypto.getRandomValues(new Uint8Array(12));

  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const aesKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const combined = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, enc.encode(plainJson))
  );
  // Web Crypto appends the 16-byte GCM authentication tag to the end of ciphertext
  const cipherText = combined.slice(0, combined.length - 16);
  const mac = combined.slice(combined.length - 16);

  return JSON.stringify(
    {
      encrypted: true,
      formatVersion: BACKUP_FORMAT_VERSION,
      scheme: ENCRYPTION_SCHEME,
      iterations: PBKDF2_ITERATIONS,
      salt: bytesToBase64(salt),
      nonce: bytesToBase64(nonce),
      ciphertext: bytesToBase64(cipherText),
      mac: bytesToBase64(mac),
    },
    null,
    2
  );
}

/**
 * Decrypts an AES-256-GCM + PBKDF2-HMAC-SHA256 backup envelope from either the PWA
 * or the native Flutter SQLCipher app. Throws on wrong passphrase or tampering.
 */
export async function decryptBackupJson(envelopeJson: string, passphrase: string): Promise<string> {
  const map = JSON.parse(envelopeJson) as Record<string, unknown>;
  if (map.encrypted !== true) return envelopeJson;

  const iterations = Number(map.iterations) || PBKDF2_ITERATIONS;
  const salt = base64ToBytes(String(map.salt));
  const nonce = base64ToBytes(String(map.nonce));
  const cipherText = base64ToBytes(String(map.ciphertext));
  const mac = base64ToBytes(String(map.mac));

  const combined = new Uint8Array(cipherText.length + mac.length);
  combined.set(cipherText, 0);
  combined.set(mac, cipherText.length);

  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const aesKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  const clear = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: nonce as BufferSource },
    aesKey,
    combined as BufferSource
  );
  return new TextDecoder().decode(clear);
}

// Normalize exported rows for cross-compatibility with Flutter SQLCipher schema
function normalizeForExport(table: string, rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map((r) => {
    const out = { ...r };
    if (table === 'promises' && 'limit' in out && !('limitAmount' in out)) {
      out.limitAmount = out.limit;
    }
    if (table === 'retirementPlan' && out.currentMonthlyExpense === 'auto') {
      out.currentMonthlyExpense = null;
    }
    if (table === 'healthProfile' && out.emergencyFund === 'auto') {
      out.emergencyFund = null;
    }
    if (table === 'settings' && out.dailyLine === 'auto') {
      out.dailyLine = null;
    }
    return out;
  });
}

// Normalize imported rows (supports both PWA backups and Flutter SQLCipher backups!)
function normalizeForImport(table: string, rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map((r) => {
    const out = { ...r };
    if (table === 'categories') out.archived = Boolean(out.archived);
    if (table === 'promises' && out.limit === undefined && out.limitAmount !== undefined) {
      out.limit = out.limitAmount;
    }
    if (table === 'retirementPlan' && out.currentMonthlyExpense === null) {
      out.currentMonthlyExpense = 'auto';
    }
    if (table === 'healthProfile') {
      out.tracksBudget = Boolean(out.tracksBudget);
      out.hasWill = Boolean(out.hasWill);
      if (out.emergencyFund === null) out.emergencyFund = 'auto';
    }
    if (table === 'categories' || table === 'transactions') {
      delete out.segment;
      delete out.head;
    }
    if (table === 'settings') {
      if (out.dailyLine === null) out.dailyLine = 'auto';
      out.roundUpEnabled = Boolean(out.roundUpEnabled);
      out.appLockEnabled = Boolean(out.appLockEnabled);
      out.privacyMode = Boolean(out.privacyMode);
      out.onboardingDone = Boolean(out.onboardingDone);
      for (const k of ['leaksIgnoredCategories']) {
        if (typeof out[k] === 'string') {
          out[k] = (out[k] as string).split('||').filter(Boolean);
        }
      }
    }
    return out;
  });
}

export async function buildBackupPayload(): Promise<BackupPayload> {
  const [
    categories,
    transactions,
    retirementPlan,
    healthProfile,
    goals,
    promises,
    streakCheckIns,
    fasts,
    calendarItems,
    settings,
  ] = await Promise.all([
    db.categories.toArray(),
    db.transactions.toArray(),
    db.retirementPlan.toArray(),
    db.healthProfile.toArray(),
    db.goals.toArray(),
    db.promises.toArray(),
    db.streakCheckIns.toArray(),
    db.fasts.toArray(),
    db.calendarItems.toArray(),
    db.settings.toArray(),
  ]);

  return {
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: Date.now(),
    tables: {
      categories: normalizeForExport('categories', categories as unknown as Record<string, unknown>[]).map(({ segment: _s, head: _h, ...rest }) => rest),
      transactions: (transactions as unknown as Record<string, unknown>[]).map(({ segment: _s, head: _h, ...rest }) => rest),
      retirementPlan: normalizeForExport('retirementPlan', retirementPlan as unknown as Record<string, unknown>[]),
      healthProfile: normalizeForExport('healthProfile', healthProfile as unknown as Record<string, unknown>[]),
      goals: goals as unknown as Record<string, unknown>[],
      promises: normalizeForExport('promises', promises as unknown as Record<string, unknown>[]),
      streakCheckIns: streakCheckIns as unknown as Record<string, unknown>[],
      fasts: fasts as unknown as Record<string, unknown>[],
      calendarItems: calendarItems as unknown as Record<string, unknown>[],
      settings: normalizeForExport('settings', settings as unknown as Record<string, unknown>[]),
    },
  };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function prepareBackupFile(passphrase?: string): Promise<{ file: File; filename: string; isEnc: boolean }> {
  const payload = await buildBackupPayload();
  const plain = JSON.stringify(payload, null, 2);
  const isEnc = Boolean(passphrase && passphrase.length > 0);
  const output = isEnc ? await encryptBackupJson(plain, passphrase!) : plain;
  const filename = `wealthpedia-backup-${todayISO()}.wpbak`;
  const file = new File([output], filename, { type: 'application/octet-stream' });
  return { file, filename, isEnc };
}

export async function prepareExcelFile(): Promise<{ file: File; filename: string }> {
  const XLSX = await import('xlsx');
  const payload = await buildBackupPayload();
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(payload.tables)) {
    const ws = XLSX.utils.json_to_sheet(rows.length ? (rows as object[]) : [{}]);
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  }
  const filename = `wealthpedia-export-${todayISO()}.xlsx`;
  const data = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const file = new File([data], filename, { type: mime });
  return { file, filename };
}

export async function shareFileOrDownload(file: File, title: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const canShareFiles =
      typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] });
    if (canShareFiles) {
      try {
        await navigator.share({ files: [file], title });
        return 'shared';
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return 'cancelled';
        }
        // Fall through to direct download on unsupported/error
      }
    }
  }
  downloadBlob(file, file.name);
  return 'downloaded';
}

export async function exportJsonBackup(passphrase?: string): Promise<string> {
  const { file, filename, isEnc } = await prepareBackupFile(passphrase);
  await shareFileOrDownload(
    file,
    isEnc ? 'Wealthpedia Encrypted Backup' : 'Wealthpedia Backup'
  );
  await updateSettings({ lastBackupAt: Date.now(), backupBannerDismissedAt: null });
  return filename;
}

export function validateBackupJson(raw: string): {
  valid: boolean;
  error?: string;
  payload?: BackupPayload;
  counts?: Record<string, number>;
} {
  try {
    const parsed = JSON.parse(raw) as Partial<BackupPayload>;
    if (!parsed || typeof parsed.formatVersion !== 'number' || !parsed.tables) {
      return { valid: false, error: 'Invalid backup file structure.' };
    }
    if (parsed.formatVersion > BACKUP_FORMAT_VERSION) {
      return {
        valid: false,
        error: `Backup version ${parsed.formatVersion} is newer than this app supports (${BACKUP_FORMAT_VERSION}).`,
      };
    }
    const tables = parsed.tables as Record<string, unknown>;
    const normalizedTables: Record<string, Record<string, unknown>[]> = {};
    const counts: Record<string, number> = {};
    for (const [k, v] of Object.entries(tables)) {
      if (k === 'netWorthSnapshots' || k === 'netWorthYearly') continue;
      if (Array.isArray(v)) {
        normalizedTables[k] = normalizeForImport(k, v as Record<string, unknown>[]);
        counts[k] = v.length;
      }
    }
    return {
      valid: true,
      payload: {
        formatVersion: parsed.formatVersion,
        exportedAt: Number(parsed.exportedAt) || Date.now(),
        tables: normalizedTables,
      },
      counts,
    };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Could not parse JSON backup.',
    };
  }
}

export async function restoreBackupPayload(payload: BackupPayload): Promise<void> {
  const t = payload.tables;
  await db.transaction(
    'rw',
    [
      db.categories,
      db.transactions,
      db.retirementPlan,
      db.healthProfile,
      db.goals,
      db.promises,
      db.streakCheckIns,
      db.fasts,
      db.calendarItems,
      db.settings,
    ],
    async () => {
      await Promise.all([
        db.categories.clear(),
        db.transactions.clear(),
        db.retirementPlan.clear(),
        db.healthProfile.clear(),
        db.goals.clear(),
        db.promises.clear(),
        db.streakCheckIns.clear(),
        db.fasts.clear(),
        db.calendarItems.clear(),
        db.settings.clear(),
      ]);
      if (t.categories?.length) await db.categories.bulkPut(t.categories as never[]);
      if (t.transactions?.length) await db.transactions.bulkPut(t.transactions as never[]);
      if (t.retirementPlan?.length) await db.retirementPlan.bulkPut(t.retirementPlan as never[]);
      if (t.healthProfile?.length) await db.healthProfile.bulkPut(t.healthProfile as never[]);
      if (t.goals?.length) await db.goals.bulkPut(t.goals as never[]);
      if (t.promises?.length) await db.promises.bulkPut(t.promises as never[]);
      if (t.streakCheckIns?.length) await db.streakCheckIns.bulkPut(t.streakCheckIns as never[]);
      if (t.fasts?.length) await db.fasts.bulkPut(t.fasts as never[]);
      if (t.calendarItems?.length) await db.calendarItems.bulkPut(t.calendarItems as never[]);
      if (t.settings?.length) await db.settings.bulkPut(t.settings as never[]);
    }
  );
}

export async function exportLedgerCsv(): Promise<string> {
  const txs = await db.transactions.orderBy('date').reverse().toArray();
  const escape = (v: string | number | null) => {
    const s = v === null ? '' : String(v);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const header = ['Date', 'Description', 'Amount', 'Category', 'Type', 'Verdict'];
  const lines = [
    header.join(','),
    ...txs.map((tx) =>
      [
        tx.date,
        tx.description,
        tx.amount.toFixed(2),
        tx.categoryName,
        tx.type,
        tx.verdict ?? '',
      ]
        .map(escape)
        .join(',')
    ),
  ];
  const filename = `wealthpedia-ledger-${todayISO()}.csv`;
  downloadBlob(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' }), filename);
  return filename;
}

export async function exportAllTablesExcel(): Promise<string> {
  const { file, filename } = await prepareExcelFile();
  await shareFileOrDownload(file, 'Wealthpedia Excel Export');
  return filename;
}

import { db, updateSettings } from '../db';
import { saveCategoryIconKey } from './categoryIcons';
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
      for (const k of [
        'appLockEnabled',
        'biometricsEnabled',
        'unlockMethod',
        'appLockPinHash',
        'weeklyHealthSummaryEnabled',
        'autoBackupEnabled',
        'backupBannerDismissedAt',
      ]) {
        delete out[k];
      }
      if (out.dailyLine === null) out.dailyLine = 'auto';
      out.roundUpEnabled = Boolean(out.roundUpEnabled);
      out.privacyMode = Boolean(out.privacyMode);
      out.onboardingDone = Boolean(out.onboardingDone);
      if ('moneyCalendarAlertsEnabled' in out) {
        out.moneyCalendarAlertsEnabled = Boolean(out.moneyCalendarAlertsEnabled);
      }
      if ('dailyEntryReminderEnabled' in out) {
        out.dailyEntryReminderEnabled = Boolean(out.dailyEntryReminderEnabled);
      }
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
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  type ExcelCell = import('write-excel-file/browser').Cell;
  type ExcelRow = import('write-excel-file/browser').Row;
  const payload = await buildBackupPayload();

  const toCell = (val: unknown): ExcelCell => {
    if (val === null || val === undefined) return { value: undefined };
    if (typeof val === 'number') return { value: val };
    if (typeof val === 'boolean') return { value: val };
    if (typeof val === 'string') return { value: val };
    return { value: JSON.stringify(val) };
  };

  const sheets = Object.entries(payload.tables).map(([name, rows]) => {
    const records = rows as Record<string, unknown>[];
    const headerSet = new Set<string>();
    for (const r of records) {
      if (r && typeof r === 'object') {
        for (const k of Object.keys(r)) headerSet.add(k);
      }
    }
    const headers = Array.from(headerSet);
    const data: ExcelRow[] = headers.length
      ? [
          headers.map((h): ExcelCell => ({ value: h, fontWeight: 'bold' })),
          ...records.map((r): ExcelRow => headers.map((h) => toCell(r?.[h]))),
        ]
      : [[{ value: 'No records' }]];
    return {
      sheet: name.slice(0, 31),
      data,
    };
  });

  const blob = await writeXlsxFile(sheets).toBlob();
  const filename = `wealthpedia-export-${todayISO()}.xlsx`;
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const file = new File([blob], filename, { type: mime });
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

export async function exportJsonBackup(passphrase?: string): Promise<string | null> {
  const { file, filename, isEnc } = await prepareBackupFile(passphrase);
  const result = await shareFileOrDownload(
    file,
    isEnc ? 'Wealthpedia Encrypted Backup' : 'Wealthpedia Backup'
  );
  if (result === 'cancelled') return null;
  await updateSettings({ lastBackupAt: Date.now() });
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
      db.promises,
      db.streakCheckIns,
      db.fasts,
      db.calendarItems,
      db.settings,
    ],
    async () => {
      const existingSettings = await db.settings.get('default');
      await Promise.all([
        db.categories.clear(),
        db.transactions.clear(),
        db.retirementPlan.clear(),
        db.healthProfile.clear(),
        db.promises.clear(),
        db.streakCheckIns.clear(),
        db.fasts.clear(),
        db.calendarItems.clear(),
        db.settings.clear(),
      ]);
      if (t.categories?.length) {
        await db.categories.bulkPut(t.categories as never[]);
        for (const cat of t.categories) {
          if (cat && typeof cat.id === 'string' && typeof cat.iconKey === 'string' && cat.iconKey.length > 0) {
            saveCategoryIconKey(cat.id, cat.iconKey);
          }
        }
      }
      if (t.transactions?.length) await db.transactions.bulkPut(t.transactions as never[]);
      if (t.retirementPlan?.length) await db.retirementPlan.bulkPut(t.retirementPlan as never[]);
      if (t.healthProfile?.length) await db.healthProfile.bulkPut(t.healthProfile as never[]);
      if (t.promises?.length) await db.promises.bulkPut(t.promises as never[]);
      if (t.streakCheckIns?.length) await db.streakCheckIns.bulkPut(t.streakCheckIns as never[]);
      if (t.fasts?.length) await db.fasts.bulkPut(t.fasts as never[]);
      if (t.calendarItems?.length) await db.calendarItems.bulkPut(t.calendarItems as never[]);
      if (t.settings?.length) {
        const merged = t.settings.map((row) => {
          if (existingSettings && row.id === 'default') {
            return {
              ...row,
              lastBackupAt: existingSettings.lastBackupAt ?? null,
              theme: existingSettings.theme,
              moneyCalendarAlertsEnabled: existingSettings.moneyCalendarAlertsEnabled,
              dailyEntryReminderEnabled: existingSettings.dailyEntryReminderEnabled,
              dailyEntryReminderTime: existingSettings.dailyEntryReminderTime,
            };
          }
          return row;
        });
        await db.settings.bulkPut(merged as never[]);
      }
    }
  );
}

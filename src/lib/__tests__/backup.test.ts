import { describe, expect, it } from 'vitest';
import {
  decryptBackupJson,
  encryptBackupJson,
  isEncryptedBackupEnvelope,
  validateBackupJson,
} from '../backup';

describe('Cross-compatible AES-256-GCM Encrypted Backups', () => {
  it('encrypts, decrypts, rejects wrong passphrase, and normalizes Flutter SQLCipher fields', async () => {
    const flutterStylePayload = JSON.stringify({
      formatVersion: 1,
      exportedAt: 1700000000000,
      tables: {
        categories: [{ id: 'c1', name: 'Groceries', type: 'Expense', archived: 0 }],
        promises: [{ id: 'p1', watchedCategory: 'Shopping', limitAmount: 10000, penalty: 2000 }],
        settings: [
          {
            id: 'default',
            dailyLine: null,
            roundUpEnabled: 1,
            appLockEnabled: 0,
            privacyMode: 0,
            onboardingDone: 1,
            creepIgnoredCategories: 'Travel||Gifts',
            leaksIgnoredCategories: '',
          },
        ],
      },
    });

    const enc = await encryptBackupJson(flutterStylePayload, 'Secret#2026');
    expect(isEncryptedBackupEnvelope(enc)).toBe(true);
    expect(enc).not.toContain('Groceries');

    const dec = await decryptBackupJson(enc, 'Secret#2026');
    const validated = validateBackupJson(dec);
    expect(validated.valid).toBe(true);
    expect((validated.payload!.tables.promises[0] as Record<string, unknown>).limit).toBe(10000);
    expect((validated.payload!.tables.settings[0] as Record<string, unknown>).dailyLine).toBe('auto');
    expect((validated.payload!.tables.settings[0] as Record<string, unknown>).roundUpEnabled).toBe(true);
    expect((validated.payload!.tables.settings[0] as Record<string, unknown>).creepIgnoredCategories).toEqual([
      'Travel',
      'Gifts',
    ]);

    await expect(decryptBackupJson(enc, 'WrongPass')).rejects.toThrow();
  });
});

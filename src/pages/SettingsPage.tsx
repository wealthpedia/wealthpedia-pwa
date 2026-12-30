import { useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Award,
  BookOpen,
  CalendarClock,
  ChevronRight,
  CloudDownload,
  CloudUpload,
  Droplets,
  Fingerprint,
  Flame,
  Handshake,
  Landmark,
  Lock,
  Mail,
  PieChart,
  ReceiptText,
  Repeat,
  Sparkles,
  Tag,
  Target,
  Trash2,
} from 'lucide-react';
import type { AppData } from './types';
import { clearAllData, hashPin, updateSettings } from '../db';
import { loadDemoData } from '../db/seed';
import { AppLockScreen } from '../components/AppLockScreen';
import {
  decryptBackupJson,
  exportAllTablesExcel,
  exportJsonBackup,
  exportLedgerCsv,
  isEncryptedBackupEnvelope,
  restoreBackupPayload,
  validateBackupJson,
  type BackupPayload,
} from '../lib/backup';
import { getCurrencyLocale } from '../lib/format';
import { useUIStore } from '../store/uiStore';

export function SettingsPage({ data }: { data: AppData }) {
  const { settings, categories, transactions } = data;
  const pushToast = useUIStore((s) => s.pushToast);
  const setRoute = useUIStore((s) => s.setRoute);

  const jsonRef = useRef<HTMLInputElement>(null);

  const [backupPreview, setBackupPreview] = useState<{ payload: BackupPayload; counts: Record<string, number> } | null>(null);
  const [previewLock, setPreviewLock] = useState(false);

  const activeCatCount = categories.filter((c) => !c.archived).length;
  const unlockMethod = settings.unlockMethod ?? 'pin';
  const hasSecret = Boolean(settings.appLockPinHash);

  const promptSetSecret = async (method: 'pin' | 'password') => {
    if (method === 'pin') {
      const val = window.prompt('Set a 4-digit PIN (4–6 digits):');
      if (val === null) return false;
      const cleaned = val.trim().replace(/\D/g, '');
      if (cleaned.length < 4 || cleaned.length > 6) {
        pushToast({ text: 'PIN must be 4 to 6 digits.', tone: 'warn' });
        return false;
      }
      await updateSettings({
        appLockEnabled: true,
        unlockMethod: 'pin',
        appLockPinHash: await hashPin(cleaned),
      });
      pushToast({ text: 'PIN saved and App lock enabled.', tone: 'ok' });
      return true;
    } else {
      const val = window.prompt('Set a password (at least 4 characters):');
      if (val === null) return false;
      const cleaned = val.trim();
      if (cleaned.length < 4) {
        pushToast({ text: 'Password must be at least 4 characters.', tone: 'warn' });
        return false;
      }
      await updateSettings({
        appLockEnabled: true,
        unlockMethod: 'password',
        appLockPinHash: await hashPin(cleaned),
      });
      pushToast({ text: 'Password saved and App lock enabled.', tone: 'ok' });
      return true;
    }
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="section-head-row" style={{ paddingTop: 2 }}>
        <h1 className="section-head-title" style={{ fontSize: 20 }}>Settings</h1>
        <span className="section-head-count">100% offline</span>
      </div>

      <div className="menu-group-card" role="navigation" aria-label="Wealth and planning">
        {[
          { id: 'ledger' as const, title: 'Ledger', sub: `${transactions.length} entries · Latest first`, icon: ReceiptText },
          { id: 'categories' as const, title: 'Categories', sub: `${activeCatCount} active`, icon: Tag },
          { id: 'calendar' as const, title: 'Money calendar', sub: 'Bills, salary, EMIs & SIPs', icon: CalendarClock },
          { id: 'goals' as const, title: 'Savings goals', sub: 'Targets & milestones', icon: Target },
          { id: 'auto-budget' as const, title: 'Budget', sub: 'Past 6 months average targets', icon: PieChart },
          { id: 'promises' as const, title: 'Promises', sub: 'Habit rules', icon: Handshake },
          { id: 'round-up' as const, title: 'Round Up', sub: 'Spare change', icon: Repeat },
          { id: 'streaks' as const, title: 'Streaks', sub: 'Daily heatmap', icon: Flame },
          { id: 'small-leaks' as const, title: 'Small leaks', sub: 'Micro spends', icon: Droplets },
          { id: 'retirement' as const, title: 'Retirement plan', sub: 'Corpus & SIP requirement', icon: Landmark },
          { id: 'health-score' as const, title: 'Health score', sub: 'Financial fitness checkup', icon: Activity },
          { id: 'monthly-score' as const, title: 'Money score', sub: 'Momentum · 5 pillars', icon: Award },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className="menu-group-row"
              onClick={() => setRoute(item.id)}
            >
              <span className="menu-group-left">
                <span className="menu-group-icon"><Icon size={17} /></span>
                <span>
                  <div className="menu-group-title">{item.title}</div>
                  <div className="menu-group-sub">{item.sub}</div>
                </span>
              </span>
              <ChevronRight size={17} className="text-muted" />
            </button>
          );
        })}
      </div>

      {/* Notifications */}
      <div className="set-section-label">Notifications</div>
      <div className="set-card">
        <div className="set-row">
          <div>
            <div className="set-row-title">Weekly health summary</div>
            <div className="set-row-sub">Every Sunday at 9:00 AM</div>
          </div>
          <button
            type="button"
            role="switch"
            className="set-switch"
            aria-label="Weekly health summary"
            aria-checked={Boolean(settings.weeklyHealthSummaryEnabled)}
            onClick={() =>
              updateSettings({
                weeklyHealthSummaryEnabled: !settings.weeklyHealthSummaryEnabled,
              })
            }
          >
            <span className="set-switch-thumb" />
          </button>
        </div>
        <div className="set-row">
          <div>
            <div className="set-row-title">Money Calendar alerts</div>
            <div className="set-row-sub">Notify 1 day before posting</div>
          </div>
          <button
            type="button"
            role="switch"
            className="set-switch"
            aria-label="Money Calendar alerts"
            aria-checked={Boolean(settings.moneyCalendarAlertsEnabled)}
            onClick={() =>
              updateSettings({
                moneyCalendarAlertsEnabled: !settings.moneyCalendarAlertsEnabled,
              })
            }
          >
            <span className="set-switch-thumb" />
          </button>
        </div>
      </div>

      {/* Security */}
      <div className="set-section-label">Security</div>
      <div className="set-card">
        <div className="set-row">
          <div className="set-row-left">
            <span className="set-row-icon"><Lock size={20} /></span>
            <div>
              <div className="set-row-title">App lock</div>
              <div className="set-row-sub">Require unlock on launch</div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            className="set-switch"
            aria-label="App lock"
            aria-checked={settings.appLockEnabled}
            onClick={async () => {
              if (!settings.appLockEnabled && !hasSecret) {
                await promptSetSecret(unlockMethod);
              } else {
                await updateSettings({ appLockEnabled: !settings.appLockEnabled });
              }
            }}
          >
            <span className="set-switch-thumb" />
          </button>
        </div>

        <div className="set-row-col">
          <div className="set-row-top">
            <div className="set-row-left">
              <span className="set-row-icon" style={{ fontWeight: 800, fontSize: 16, letterSpacing: 1 }}>
                ***
              </span>
              <div>
                <div className="set-row-title">Unlock method</div>
                <div className="set-row-sub">
                  {hasSecret
                    ? unlockMethod === 'pin'
                      ? '4-digit PIN set'
                      : 'Password set'
                    : unlockMethod === 'pin'
                      ? 'No PIN set'
                      : 'No password set'}
                </div>
              </div>
            </div>
            <div className="set-seg" role="group" aria-label="Unlock method">
              <button
                type="button"
                className={`set-seg-btn ${unlockMethod === 'pin' ? 'active' : ''}`}
                onClick={() => updateSettings({ unlockMethod: 'pin' })}
              >
                PIN
              </button>
              <button
                type="button"
                className={`set-seg-btn ${unlockMethod === 'password' ? 'active' : ''}`}
                onClick={() => updateSettings({ unlockMethod: 'password' })}
              >
                Password
              </button>
            </div>
          </div>
          <div className="set-links-row">
            <button
              type="button"
              className="set-link-btn"
              onClick={() => promptSetSecret(unlockMethod)}
            >
              {hasSecret
                ? unlockMethod === 'pin'
                  ? 'Change PIN'
                  : 'Change Password'
                : unlockMethod === 'pin'
                  ? 'Set PIN'
                  : 'Set Password'}
            </button>
            <button
              type="button"
              className="set-link-btn"
              onClick={() => setPreviewLock(true)}
            >
              Preview lock screen <ArrowRight size={14} />
            </button>
          </div>
        </div>

        <div className="set-row">
          <div className="set-row-left">
            <span className="set-row-icon"><Fingerprint size={20} /></span>
            <div>
              <div className="set-row-title">Biometrics</div>
              <div className="set-row-sub">Face ID or fingerprint</div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            className="set-switch"
            aria-label="Biometrics"
            aria-checked={Boolean(settings.biometricsEnabled)}
            onClick={() =>
              updateSettings({
                biometricsEnabled: !settings.biometricsEnabled,
                appLockEnabled: !settings.biometricsEnabled ? true : settings.appLockEnabled,
              })
            }
          >
            <span className="set-switch-thumb" />
          </button>
        </div>
      </div>

      {previewLock && (
        <AppLockScreen
          expectedHash={settings.appLockPinHash ?? ''}
          mode={unlockMethod}
          preview
          onUnlock={() => setPreviewLock(false)}
          onClosePreview={() => setPreviewLock(false)}
        />
      )}

      {/* Backup */}
      <div className="set-section-label">Backup</div>
      <div className="set-card">
        <div className="set-row">
          <div>
            <div className="set-row-title">Automatic backup</div>
            <div className="set-row-sub">Daily cloud sync at 2:00 AM</div>
          </div>
          <button
            type="button"
            role="switch"
            className="set-switch"
            aria-label="Automatic backup"
            aria-checked={Boolean(settings.autoBackupEnabled)}
            onClick={() =>
              updateSettings({
                autoBackupEnabled: !settings.autoBackupEnabled,
              })
            }
          >
            <span className="set-switch-thumb" />
          </button>
        </div>

        <button
          type="button"
          className="set-row-btn"
          onClick={async () => {
            const encrypted = window.confirm(
              'Save an encrypted backup (AES-256-GCM)?\nClick Cancel for a plain JSON backup.'
            );
            if (encrypted) {
              const pass = window.prompt(
                'Enter a passphrase (min 6 chars) to encrypt your backup (AES-256-GCM).\nCompatible with the native Wealthpedia Flutter SQLCipher app.'
              );
              if (pass === null) return;
              if (pass.length < 6) {
                pushToast({ text: 'Passphrase must be at least 6 characters.', tone: 'warn' });
                return;
              }
              const fn = await exportJsonBackup(pass);
              pushToast({ text: `Saved encrypted ${fn}`, tone: 'ok' });
            } else {
              const fn = await exportJsonBackup();
              pushToast({ text: `Saved ${fn}`, tone: 'ok' });
            }
          }}
        >
          <span className="set-row-left">
            <span className="set-row-icon"><CloudUpload size={20} /></span>
            <span>
              <div className="set-row-title">Back up now</div>
              <div className="set-row-sub">
                Last backup:{' '}
                {settings.lastBackupAt
                  ? new Date(settings.lastBackupAt).toLocaleDateString(getCurrencyLocale(), {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })
                  : 'Never'}
              </div>
            </span>
          </span>
          <ChevronRight size={18} className="text-muted" />
        </button>

        <input
          ref={jsonRef}
          type="file"
          accept=".json"
          style={{ display: 'none' }}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            let raw = await f.text();
            if (isEncryptedBackupEnvelope(raw)) {
              const pass = window.prompt('Enter the passphrase to decrypt this backup:');
              if (!pass) return;
              try {
                raw = await decryptBackupJson(raw, pass);
              } catch {
                pushToast({ text: 'Wrong passphrase or corrupted backup.', tone: 'err' });
                return;
              }
            }
            const res = validateBackupJson(raw);
            if (!res.valid || !res.payload || !res.counts) {
              pushToast({ text: res.error ?? 'Invalid backup file.', tone: 'err' });
              return;
            }
            setBackupPreview({ payload: res.payload, counts: res.counts });
          }}
        />
        <button
          type="button"
          className="set-row-btn"
          onClick={() => jsonRef.current?.click()}
        >
          <span className="set-row-left">
            <span className="set-row-icon"><CloudDownload size={20} /></span>
            <span>
              <div className="set-row-title">Restore from backup</div>
              <div className="set-row-sub">Recover from latest cloud snapshot</div>
            </span>
          </span>
          <ChevronRight size={18} className="text-muted" />
        </button>
      </div>

      {backupPreview && (
        <div className="banner banner-warn" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
          <strong>Restore preview (will replace all local data):</strong>
          <div className="row-wrap" style={{ fontSize: 13 }}>
            {Object.entries(backupPreview.counts).map(([k, v]) => (
              <span key={k} className="badge">{k}: {v}</span>
            ))}
          </div>
          <div className="row-wrap">
            <button
              className="btn btn-sm btn-primary"
              onClick={async () => {
                await restoreBackupPayload(backupPreview.payload);
                setBackupPreview(null);
                pushToast({ text: 'Backup restored successfully.', tone: 'ok' });
              }}
            >
              Replace all data &amp; restore
            </button>
            <button className="btn btn-sm btn-ghost" onClick={() => setBackupPreview(null)}>Cancel</button>
          </div>
        </div>
      )}

      {/* Help & Support */}
      <div className="set-section-label">Help &amp; Support</div>
      <div className="set-card">
        <button
          type="button"
          className="set-row-btn"
          onClick={() =>
            pushToast({
              text: 'All data stays offline on your device. Use Back up now regularly to keep a safe encrypted copy.',
              tone: 'info',
            })
          }
        >
          <span className="set-row-left">
            <span className="set-row-icon"><BookOpen size={20} /></span>
            <span>
              <div className="set-row-title">Help Centre</div>
              <div className="set-row-sub">Guides and frequently asked questions</div>
            </span>
          </span>
          <ChevronRight size={18} className="text-muted" />
        </button>

        <button
          type="button"
          className="set-row-btn"
          onClick={() => {
            window.location.href = 'mailto:support@wealthpedia.app';
          }}
        >
          <span className="set-row-left">
            <span className="set-row-icon"><Mail size={20} /></span>
            <span>
              <div className="set-row-title">Contact Wealthpedia</div>
              <div className="set-row-sub">support@wealthpedia.app</div>
            </span>
          </span>
          <ChevronRight size={18} className="text-muted" />
        </button>

        <div className="set-card-footer">
          Your financial information never leaves your device.
        </div>
      </div>

      <div className="card card-compact row-wrap" style={{ justifyContent: 'space-between' }}>
        <span className="text-muted" style={{ fontSize: 12.5 }}>Export spreadsheets</span>
        <div className="row-wrap">
          <button
            className="btn btn-sm"
            onClick={async () => {
              const fn = await exportLedgerCsv();
              pushToast({ text: `Exported ${fn}`, tone: 'ok' });
            }}
          >
            CSV
          </button>
          <button
            className="btn btn-sm"
            onClick={async () => {
              const fn = await exportAllTablesExcel();
              pushToast({ text: `Exported ${fn}`, tone: 'ok' });
            }}
          >
            Excel
          </button>
        </div>
      </div>

      {/* Data Reset */}
      <div className="card stack-sm">
        <div className="card-title">Demo data &amp; reset</div>
        <div className="row-wrap">
          <button
            className="btn"
            onClick={async () => {
              if (confirm('Replace current data with sample demo data?')) {
                await loadDemoData();
                pushToast({ text: 'Loaded demo dataset.', tone: 'ok' });
              }
            }}
          >
            <Sparkles size={15} /> Load sample demo data
          </button>
          <button
            className="btn btn-danger"
            onClick={async () => {
              if (confirm('Permanently delete ALL local data on this device? Export a backup first!')) {
                await clearAllData();
                pushToast({ text: 'All local data cleared.', tone: 'info' });
              }
            }}
          >
            <Trash2 size={15} /> Clear all data
          </button>
        </div>
      </div>
    </div>
  );
}

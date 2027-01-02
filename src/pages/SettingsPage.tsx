import { useRef, useState } from 'react';
import {
  Activity,
  Award,
  BookOpen,
  CalendarClock,
  ChevronRight,
  CloudDownload,
  CloudUpload,
  Droplets,
  FileSpreadsheet,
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
  Trash2,
} from 'lucide-react';
import type { AppData } from './types';
import { clearAllData, updateSettings } from '../db';
import { loadDemoData } from '../db/seed';
import { PinSetupModal } from '../components/AppLockOverlay';
import {
  disableAppLock,
  loadAppLockState,
  updateAppLockPrefs,
} from '../lib/appLock';
import {
  decryptBackupJson,
  isEncryptedBackupEnvelope,
  restoreBackupPayload,
  validateBackupJson,
  type BackupPayload,
} from '../lib/backup';
import {
  parseTransactionsCategoriesXlsx,
  replaceTransactionsAndCategories,
  type ExcelImportPreview,
} from '../lib/excelImport';
import { getCurrencyLocale } from '../lib/format';
import { formatTime12h, requestNotificationPermissionIfNeeded } from '../lib/notifications';
import { useUIStore } from '../store/uiStore';

export function SettingsPage({ data }: { data: AppData }) {
  const { settings, categories, transactions } = data;
  const pushToast = useUIStore((s) => s.pushToast);
  const setRoute = useUIStore((s) => s.setRoute);

  const jsonRef = useRef<HTMLInputElement>(null);
  const excelRef = useRef<HTMLInputElement>(null);

  const [backupPreview, setBackupPreview] = useState<{ payload: BackupPayload; counts: Record<string, number> } | null>(null);
  const [excelPreview, setExcelPreview] = useState<ExcelImportPreview | null>(null);
  const [lockState, setLockState] = useState(() => loadAppLockState());
  const [pinModal, setPinModal] = useState<'enable' | 'change-verify' | 'change-new' | 'disable-verify' | null>(null);

  const activeCatCount = categories.filter((c) => !c.archived).length;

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
            <div className="set-row-title">Money Calendar alerts</div>
            <div className="set-row-sub">Notify 1 day before posting</div>
          </div>
          <button
            type="button"
            role="switch"
            className="set-switch"
            aria-label="Money Calendar alerts"
            aria-checked={Boolean(settings.moneyCalendarAlertsEnabled)}
            onClick={async () => {
              const next = !settings.moneyCalendarAlertsEnabled;
              await updateSettings({ moneyCalendarAlertsEnabled: next });
              if (next) {
                const perm = await requestNotificationPermissionIfNeeded();
                if (perm === 'denied') {
                  pushToast({
                    text: 'Browser notifications are blocked. In-app alerts will still show on Dashboard.',
                    tone: 'warn',
                  });
                }
              }
            }}
          >
            <span className="set-switch-thumb" />
          </button>
        </div>
        <div className="set-row">
          <div>
            <div className="set-row-title">Daily entry reminder</div>
            <div className="set-row-sub">
              {settings.dailyEntryReminderEnabled
                ? `Every day at ${formatTime12h(settings.dailyEntryReminderTime ?? '20:00')}`
                : 'Remind you to log your daily entries'}
            </div>
          </div>
          <button
            type="button"
            role="switch"
            className="set-switch"
            aria-label="Daily entry reminder"
            aria-checked={Boolean(settings.dailyEntryReminderEnabled)}
            onClick={async () => {
              const next = !settings.dailyEntryReminderEnabled;
              await updateSettings({
                dailyEntryReminderEnabled: next,
                dailyEntryReminderTime: settings.dailyEntryReminderTime ?? '20:00',
              });
              if (next) {
                const perm = await requestNotificationPermissionIfNeeded();
                if (perm === 'denied') {
                  pushToast({
                    text: 'Browser notifications are blocked. In-app reminder will still show on Dashboard.',
                    tone: 'warn',
                  });
                }
              }
            }}
          >
            <span className="set-switch-thumb" />
          </button>
        </div>
        {settings.dailyEntryReminderEnabled && (
          <div className="set-row">
            <div>
              <div className="set-row-title">Reminder time</div>
              <div className="set-row-sub">If no entry is logged that day</div>
            </div>
            <input
              type="time"
              className="input num"
              aria-label="Daily reminder time"
              style={{ width: 120, padding: '6px 10px', fontSize: 13.5 }}
              value={settings.dailyEntryReminderTime ?? '20:00'}
              onChange={(e) => {
                if (e.target.value) {
                  updateSettings({ dailyEntryReminderTime: e.target.value });
                }
              }}
            />
          </div>
        )}
      </div>

      {/* Security & App Lock */}
      <div className="set-section-label">Security</div>
      <div className="set-card">
        <div className="set-row">
          <span className="set-row-left">
            <span className="set-row-icon"><Lock size={20} /></span>
            <span>
              <div className="set-row-title">App Lock</div>
              <div className="set-row-sub">4-digit PIN on this device</div>
            </span>
          </span>
          <button
            type="button"
            role="switch"
            className="set-switch"
            aria-label="App Lock"
            aria-checked={lockState.enabled}
            onClick={() => setPinModal(lockState.enabled ? 'disable-verify' : 'enable')}
          >
            <span className="set-switch-thumb" />
          </button>
        </div>
        {lockState.enabled && (
          <>
            <div className="set-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
              <div className="set-row-title">Auto-lock after</div>
              <div className="row-wrap" style={{ gap: 6 }}>
                {[
                  { sec: 0, label: 'Immediate' },
                  { sec: 60, label: '1 min' },
                  { sec: 300, label: '5 min' },
                  { sec: 900, label: '15 min' },
                ].map((opt) => (
                  <button
                    key={opt.sec}
                    type="button"
                    className={`btn btn-sm ${lockState.timeoutSeconds === opt.sec ? 'btn-primary' : ''}`}
                    onClick={() => setLockState(updateAppLockPrefs({ timeoutSeconds: opt.sec }))}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="set-row">
              <div>
                <div className="set-row-title">Hide in App Switcher</div>
                <div className="set-row-sub">Blur balances while backgrounded</div>
              </div>
              <button
                type="button"
                role="switch"
                className="set-switch"
                aria-label="Hide in App Switcher"
                aria-checked={lockState.hideInSwitcher}
                onClick={() =>
                  setLockState(updateAppLockPrefs({ hideInSwitcher: !lockState.hideInSwitcher }))
                }
              >
                <span className="set-switch-thumb" />
              </button>
            </div>
            <button
              type="button"
              className="set-row-btn"
              onClick={() => setPinModal('change-verify')}
            >
              <span className="set-row-title">Change PIN</span>
              <ChevronRight size={18} className="set-row-chevron" />
            </button>
          </>
        )}
      </div>

      {pinModal && (
        <PinSetupModal
          mode={pinModal === 'change-verify' || pinModal === 'disable-verify' ? 'verify' : 'setup'}
          title={
            pinModal === 'change-new'
              ? 'Create New 4-Digit PIN'
              : pinModal === 'disable-verify'
                ? 'Verify PIN to Turn Off'
                : undefined
          }
          onCancel={() => setPinModal(null)}
          onSuccess={() => {
            if (pinModal === 'change-verify') {
              setPinModal('change-new');
              return;
            }
            if (pinModal === 'disable-verify') {
              setLockState(disableAppLock());
              pushToast({ text: 'App Lock turned off.', tone: 'ok' });
            } else {
              setLockState(loadAppLockState());
              pushToast({
                text: pinModal === 'change-new' ? 'PIN updated.' : 'App Lock enabled.',
                tone: 'ok',
              });
            }
            setPinModal(null);
          }}
        />
      )}

      {/* Backup */}
      <div className="set-section-label">Backup</div>
      <div className="set-card">
        <button
          type="button"
          className="set-row-btn"
          onClick={() => setRoute('backup')}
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
          accept=".wpbak,application/octet-stream"
          style={{ display: 'none' }}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            if (!f.name.toLowerCase().endsWith('.wpbak')) {
              pushToast({ text: 'Only .wpbak backup files are supported.', tone: 'err' });
              return;
            }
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
              <div className="set-row-sub">Select a .wpbak backup file</div>
            </span>
          </span>
          <ChevronRight size={18} className="text-muted" />
        </button>

        <input
          ref={excelRef}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          style={{ display: 'none' }}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            if (!f.name.toLowerCase().endsWith('.xlsx')) {
              pushToast({ text: 'Only .xlsx Excel files are supported.', tone: 'err' });
              return;
            }
            try {
              const buf = await f.arrayBuffer();
              const preview = await parseTransactionsCategoriesXlsx(buf);
              setExcelPreview(preview);
            } catch (err) {
              pushToast({
                text: err instanceof Error ? err.message : 'Could not read Excel file.',
                tone: 'err',
              });
            }
          }}
        />
        <button
          type="button"
          className="set-row-btn"
          onClick={() => excelRef.current?.click()}
        >
          <span className="set-row-left">
            <span className="set-row-icon"><FileSpreadsheet size={20} /></span>
            <span>
              <div className="set-row-title">Import from Excel (.xlsx)</div>
              <div className="set-row-sub">Replace only Transactions &amp; Categories</div>
            </span>
          </span>
          <ChevronRight size={18} className="text-muted" />
        </button>
      </div>

      {excelPreview && (
        <div className="banner banner-warn" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
          <strong>Import preview (replaces ONLY Transactions &amp; Categories):</strong>
          <div style={{ fontSize: 12.5, lineHeight: 1.45 }}>
            Money Calendar, Promises, Settings, and all other data stay untouched.
          </div>
          <div className="row-wrap" style={{ fontSize: 13 }}>
            <span className="badge">Transactions: {excelPreview.transactions.length}</span>
            <span className="badge">Categories: {excelPreview.categories.length}</span>
            {excelPreview.dateRange && (
              <span className="badge">{excelPreview.dateRange.min} to {excelPreview.dateRange.max}</span>
            )}
            {excelPreview.skippedRows > 0 && (
              <span className="badge">Skipped: {excelPreview.skippedRows}</span>
            )}
          </div>
          <div className="row-wrap">
            <button
              className="btn btn-sm btn-primary"
              onClick={async () => {
                try {
                  await replaceTransactionsAndCategories(excelPreview);
                  const txCount = excelPreview.transactions.length;
                  const catCount = excelPreview.categories.length;
                  setExcelPreview(null);
                  pushToast({
                    text: `Imported ${txCount} transactions & ${catCount} categories.`,
                    tone: 'ok',
                  });
                } catch {
                  pushToast({ text: 'Failed to import Excel data.', tone: 'err' });
                }
              }}
            >
              Replace transactions &amp; categories
            </button>
            <button className="btn btn-sm btn-ghost" onClick={() => setExcelPreview(null)}>Cancel</button>
          </div>
        </div>
      )}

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
          onClick={() => setRoute('help-centre')}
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

import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  CloudUpload,
  Lock,
  ShieldCheck,
  Table2,
} from 'lucide-react';
import type { AppData } from './types';
import { exportAllTablesExcel, exportJsonBackup } from '../lib/backup';
import { getCurrencyLocale } from '../lib/format';
import { useUIStore } from '../store/uiStore';

type FormatId = 'wpbak' | 'excel';

interface FormatOption {
  id: FormatId;
  label: string;
  sub: string;
  icon: typeof Lock;
}

const FORMATS: FormatOption[] = [
  {
    id: 'wpbak',
    label: 'Encrypted backup (.wpbak)',
    sub: 'AES-256 protected · Save to iCloud Drive, Files, or Drive',
    icon: ShieldCheck,
  },
  {
    id: 'excel',
    label: 'Excel workbook (.xlsx)',
    sub: 'Readable spreadsheet · View or share anywhere',
    icon: Table2,
  },
];

export function BackupPage({ data }: { data: AppData }) {
  const { settings, transactions, categories, goals, calendarItems, promises } = data;
  const setRoute = useUIStore((s) => s.setRoute);
  const pushToast = useUIStore((s) => s.pushToast);

  const [selected, setSelected] = useState<FormatId>('wpbak');
  const [busy, setBusy] = useState(false);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [justBackedUp, setJustBackedUp] = useState(false);

  const activeCategories = useMemo(
    () => categories.filter((c) => !c.archived).length,
    [categories]
  );

  const approxKb = useMemo(() => {
    const bytes = new Blob([
      JSON.stringify({ transactions, categories, goals, calendarItems, promises, settings }),
    ]).size;
    return Math.max(1, Math.round(bytes / 1024));
  }, [transactions, categories, goals, calendarItems, promises, settings]);

  const lastBackupText = justBackedUp
    ? 'Last backup: Just now'
    : settings.lastBackupAt
      ? `Last backup: ${new Date(settings.lastBackupAt).toLocaleDateString(getCurrencyLocale(), {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })}`
      : 'Last backup: Never';

  const handleStart = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (selected === 'excel') {
        const fn = await exportAllTablesExcel();
        setDoneMsg(`Ready: ${fn} · Choose Save to Files → iCloud Drive in the Share sheet.`);
        setJustBackedUp(true);
        pushToast({ text: 'Excel workbook exported.', tone: 'ok' });
      } else {
        const pass = window.prompt(
          'Enter a passphrase (min 6 chars) to encrypt your .wpbak backup (AES-256-GCM).\nCompatible with the Wealthpedia Android/iOS app.'
        );
        if (pass === null) {
          setBusy(false);
          return;
        }
        const trimmed = pass.trim();
        if (trimmed.length < 6) {
          pushToast({ text: 'Passphrase must be at least 6 characters.', tone: 'warn' });
          setBusy(false);
          return;
        }
        const fn = await exportJsonBackup(trimmed);
        setJustBackedUp(true);
        setDoneMsg(`Ready: ${fn} (${approxKb} KB) · Choose Save to Files → iCloud Drive in the Share sheet.`);
        pushToast({ text: 'Encrypted .wpbak backup created.', tone: 'ok' });
      }
    } catch {
      pushToast({ text: 'Could not create backup. Please try again.', tone: 'err' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      {/* Header */}
      <header className="row-between" style={{ paddingTop: 2 }}>
        <button
          type="button"
          className="record-back-btn"
          aria-label="Back to settings"
          onClick={() => setRoute('settings')}
        >
          <ArrowLeft size={20} />
        </button>
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Back up now</h1>
        <div style={{ width: 40 }} aria-hidden="true" />
      </header>

      {/* Snapshot Summary Card */}
      <section className="card stack-sm" aria-label="Snapshot summary" style={{ borderRadius: 16 }}>
        <div className="row-between">
          <div className="row-wrap" style={{ gap: 10, flexWrap: 'nowrap' }}>
            <div className="bak-icon-box">
              <CloudUpload size={20} />
            </div>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700 }}>Data backup</div>
              <div className="text-muted" style={{ fontSize: 12.5 }}>{lastBackupText}</div>
            </div>
          </div>
          <span className="bak-size-pill num">{approxKb} KB</span>
        </div>

        <div className="bak-stats-grid">
          <div className="bak-stat-tile">
            <span className="bak-stat-label">Entries</span>
            <span className="bak-stat-val num">{transactions.length}</span>
          </div>
          <div className="bak-stat-tile">
            <span className="bak-stat-label">Categories</span>
            <span className="bak-stat-val num">{activeCategories}</span>
          </div>
          <div className="bak-stat-tile">
            <span className="bak-stat-label">Goals</span>
            <span className="bak-stat-val num">{goals.length}</span>
          </div>
        </div>
      </section>

      {/* Format */}
      <div className="stack-sm" style={{ gap: 8 }}>
        <div className="set-section-label" style={{ margin: '0 2px' }}>Backup format</div>
        <div className="set-card" role="radiogroup" aria-label="Backup format">
          {FORMATS.map((opt) => {
            const Icon = opt.icon;
            const active = selected === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                className="set-row-btn"
                onClick={() => setSelected(opt.id)}
              >
                <span className="set-row-left">
                  <span
                    className="set-row-icon"
                    style={{ color: active ? 'var(--accent-strong)' : 'var(--muted)' }}
                  >
                    <Icon size={20} />
                  </span>
                  <span>
                    <div className="set-row-title">{opt.label}</div>
                    <div className="set-row-sub">{opt.sub}</div>
                  </span>
                </span>
                <span className={`bak-radio ${active ? 'active' : ''}`} aria-hidden="true">
                  {active && <span className="bak-radio-dot" />}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Encryption Info */}
      <section className="card row-between" aria-label="Security" style={{ borderRadius: 16 }}>
        <div className="set-row-left">
          <span className="set-row-icon">
            <Lock size={20} />
          </span>
          <div>
            <div className="set-row-title">Save anywhere via Share Sheet</div>
            <div className="set-row-sub">
              Pick <strong>Save to Files → iCloud Drive</strong> or Google Drive when prompted
            </div>
          </div>
        </div>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ok)', flexShrink: 0 }}>
          AES-256
        </span>
      </section>

      {/* Inline confirmation banner */}
      {doneMsg && (
        <div className="record-save-toast" role="status">
          <CheckCircle2 size={18} />
          <span>{doneMsg}</span>
        </div>
      )}

      {/* Footer Action Bar */}
      <footer className="bak-actions">
        <button
          type="button"
          className="record-btn record-btn-cancel"
          onClick={() => setRoute('settings')}
        >
          Cancel
        </button>
        <button
          type="button"
          className="record-btn record-btn-save"
          disabled={busy}
          onClick={handleStart}
        >
          {busy ? 'Creating…' : 'Create & save'}
        </button>
      </footer>
    </div>
  );
}

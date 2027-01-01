import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  CloudUpload,
  Download,
  Lock,
  Share2,
  ShieldCheck,
  Table2,
} from 'lucide-react';
import type { AppData } from './types';
import { updateSettings } from '../db';
import {
  downloadBlob,
  prepareBackupFile,
  prepareExcelFile,
  shareFileOrDownload,
} from '../lib/backup';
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
    label: 'Excel export (.xlsx) — Export only',
    sub: 'Unencrypted spreadsheet · Cannot be restored into the app',
    icon: Table2,
  },
];

export function BackupPage({ data }: { data: AppData }) {
  const { settings, transactions, categories, calendarItems, promises } = data;
  const setRoute = useUIStore((s) => s.setRoute);
  const pushToast = useUIStore((s) => s.pushToast);

  const [selected, setSelected] = useState<FormatId>('wpbak');
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [readyFile, setReadyFile] = useState<{ file: File; title: string; kb: number } | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [justBackedUp, setJustBackedUp] = useState(false);

  const passphraseMismatch =
    confirmPassphrase.length > 0 && passphrase !== confirmPassphrase;
  const passphraseValid =
    passphrase.trim().length >= 6 && passphrase === confirmPassphrase;

  const activeCategories = useMemo(
    () => categories.filter((c) => !c.archived).length,
    [categories]
  );

  const approxKb = useMemo(() => {
    const bytes = new Blob([
      JSON.stringify({ transactions, categories, calendarItems, promises, settings }),
    ]).size;
    return Math.max(1, Math.round(bytes / 1024));
  }, [transactions, categories, calendarItems, promises, settings]);

  const lastBackupText = justBackedUp
    ? 'Last backup: Just now'
    : settings.lastBackupAt
      ? `Last backup: ${new Date(settings.lastBackupAt).toLocaleDateString(getCurrencyLocale(), {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })}`
      : 'Last backup: Never';

  const handlePrepare = async () => {
    if (busy) return;
    if (selected === 'wpbak') {
      if (passphrase.trim().length < 6) {
        pushToast({ text: 'Enter a passphrase of at least 6 characters.', tone: 'warn' });
        return;
      }
      if (passphrase !== confirmPassphrase) {
        pushToast({ text: 'Passphrases do not match.', tone: 'warn' });
        return;
      }
    }
    setBusy(true);
    setDoneMsg(null);
    setReadyFile(null);
    try {
      if (selected === 'excel') {
        const { file } = await prepareExcelFile();
        const kb = Math.max(1, Math.round(file.size / 1024));
        setReadyFile({ file, title: 'Wealthpedia Excel Export', kb });
      } else {
        const { file } = await prepareBackupFile(passphrase.trim());
        const kb = Math.max(1, Math.round(file.size / 1024));
        setReadyFile({ file, title: 'Wealthpedia Encrypted Backup', kb });
      }
    } catch {
      pushToast({ text: 'Could not prepare backup. Please try again.', tone: 'err' });
    } finally {
      setBusy(false);
    }
  };

  // Called with ZERO awaits before navigator.share so iOS Safari keeps the user gesture!
  const handleShare = async () => {
    if (!readyFile) return;
    const { file, title, kb } = readyFile;
    const result = await shareFileOrDownload(file, title);
    if (result === 'cancelled') return;
    if (selected === 'wpbak') {
      await updateSettings({ lastBackupAt: Date.now() });
      setJustBackedUp(true);
    }
    const isExcel = selected === 'excel';
    setDoneMsg(
      result === 'shared'
        ? `Saved ${file.name} (${kb} KB).`
        : `Downloaded ${file.name} (${kb} KB) to your Downloads folder.`
    );
    pushToast({
      text: result === 'shared'
        ? (isExcel ? 'Export shared / saved.' : 'Backup shared / saved.')
        : `Downloaded ${file.name}`,
      tone: 'ok',
    });
  };

  const handleDirectDownload = async () => {
    if (!readyFile) return;
    const { file, kb } = readyFile;
    downloadBlob(file, file.name);
    if (selected === 'wpbak') {
      await updateSettings({ lastBackupAt: Date.now() });
      setJustBackedUp(true);
    }
    setDoneMsg(`Downloaded ${file.name} (${kb} KB) to your Downloads folder.`);
    pushToast({ text: `Downloaded ${file.name}`, tone: 'ok' });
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

        <div className="bak-stats-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
          <div className="bak-stat-tile">
            <span className="bak-stat-label">Entries</span>
            <span className="bak-stat-val num">{transactions.length}</span>
          </div>
          <div className="bak-stat-tile">
            <span className="bak-stat-label">Categories</span>
            <span className="bak-stat-val num">{activeCategories}</span>
          </div>
        </div>
      </section>

      {/* Format */}
      <div className="stack-sm" style={{ gap: 8 }}>
        <div className="set-section-label" style={{ margin: '0 2px' }}>Backup or export format</div>
        <div className="set-card" role="radiogroup" aria-label="Backup or export format">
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
                onClick={() => {
                  setSelected(opt.id);
                  setReadyFile(null);
                  setDoneMsg(null);
                }}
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

      {/* Inline passphrase field (replaces window.prompt so mobile gestures work cleanly) */}
      {selected === 'wpbak' && (
        <section className="card stack-sm" style={{ borderRadius: 16 }}>
          <div className="row-between">
            <div className="row-wrap" style={{ gap: 8 }}>
              <Lock size={16} style={{ color: 'var(--accent-strong)' }} />
              <label htmlFor="bak-pass" style={{ fontSize: 14, fontWeight: 700 }}>
                Encryption passphrase
              </label>
            </div>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--ok)' }}>AES-256</span>
          </div>
          <input
            id="bak-pass"
            className="input"
            type="password"
            placeholder="Minimum 6 characters"
            value={passphrase}
            onChange={(e) => {
              setPassphrase(e.target.value);
              setReadyFile(null);
              setDoneMsg(null);
            }}
          />
          <input
            id="bak-pass-confirm"
            className="input"
            type="password"
            placeholder="Confirm passphrase"
            aria-label="Confirm passphrase"
            value={confirmPassphrase}
            onChange={(e) => {
              setConfirmPassphrase(e.target.value);
              setReadyFile(null);
              setDoneMsg(null);
            }}
          />
          {passphraseMismatch && (
            <p style={{ fontSize: 12, margin: 0, color: 'var(--err)', fontWeight: 600 }}>
              Passphrases do not match.
            </p>
          )}
          <p className="text-muted" style={{ fontSize: 12, margin: 0 }}>
            Remember this passphrase — you&apos;ll need it to restore your `.wpbak` file.
          </p>
        </section>
      )}

      {/* Prepared File Ready Banner with fresh-tap Share & Download buttons */}
      {readyFile && (
        <section className="card stack-sm" style={{ borderRadius: 16, borderColor: 'var(--ok)' }}>
          <div className="row-between">
            <div>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--ok)' }}>
                ✓ {selected === 'excel' ? 'Excel workbook ready' : 'Backup ready to save'}
              </div>
              <div className="text-muted" style={{ fontSize: 12.5 }}>
                {readyFile.file.name} · {readyFile.kb} KB
              </div>
            </div>
          </div>
          <div className="bak-actions">
            <button
              type="button"
              className="record-btn record-btn-save"
              style={{ gap: 6 }}
              onClick={handleShare}
            >
              <Share2 size={15} /> Save to Files
            </button>
            <button
              type="button"
              className="record-btn record-btn-cancel"
              style={{ gap: 6 }}
              onClick={handleDirectDownload}
            >
              <Download size={15} /> Download
            </button>
          </div>
        </section>
      )}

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
          disabled={busy || (selected === 'wpbak' && !passphraseValid)}
          onClick={handlePrepare}
        >
          {busy
            ? 'Preparing…'
            : readyFile
              ? selected === 'excel'
                ? 'Re-create export'
                : 'Re-create backup'
              : selected === 'excel'
                ? 'Prepare export'
                : 'Prepare backup'}
        </button>
      </footer>
    </div>
  );
}

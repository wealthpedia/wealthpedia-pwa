import { useRef, useState } from 'react';
import {
  Activity,
  CalendarClock,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Landmark,
  Lock,
  Plus,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import type { AppData } from './types';
import type { CategoryType, HeadType, SegmentType, ThemePreference } from '../types';
import { clearAllData, db, hashPin, updateSettings } from '../db';
import { loadDemoData } from '../db/seed';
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
import { applyImportPreview, parseExcelWorkbook, type ImportPreview } from '../lib/importExcel';
import { uuid } from '../lib/format';
import { useUIStore } from '../store/uiStore';

export function SettingsPage({ data }: { data: AppData }) {
  const { settings, categories } = data;
  const pushToast = useUIStore((s) => s.pushToast);
  const setRoute = useUIStore((s) => s.setRoute);

  const jsonRef = useRef<HTMLInputElement>(null);
  const excelRef = useRef<HTMLInputElement>(null);

  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<CategoryType>('Expense');
  const [newCatSeg, setNewCatSeg] = useState<SegmentType>('Variable');
  const [newCatHead, setNewCatHead] = useState<HeadType>('Want');

  const [pinInput, setPinInput] = useState('');
  const [excelPreview, setExcelPreview] = useState<ImportPreview | null>(null);
  const [backupPreview, setBackupPreview] = useState<{ payload: BackupPayload; counts: Record<string, number> } | null>(null);

  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const exists = categories.some((c) => c.name.toLowerCase() === newCatName.trim().toLowerCase());
    if (exists) {
      pushToast({ text: 'Category already exists.', tone: 'warn' });
      return;
    }
    const now = Date.now();
    await db.categories.add({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name: newCatName.trim(),
      type: newCatType,
      segment: newCatSeg,
      head: newCatHead,
      archived: false,
    });
    setNewCatName('');
    pushToast({ text: `Added category "${newCatName.trim()}".`, tone: 'ok' });
  };

  const handleSetPin = async () => {
    if (pinInput.length < 4 || pinInput.length > 6) {
      pushToast({ text: 'PIN must be 4 to 6 digits.', tone: 'warn' });
      return;
    }
    const h = await hashPin(pinInput);
    await updateSettings({ appLockEnabled: true, appLockPinHash: h });
    setPinInput('');
    pushToast({ text: 'App lock PIN enabled.', tone: 'ok' });
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="section-head-row" style={{ paddingTop: 2 }}>
        <h1 className="section-head-title" style={{ fontSize: 20 }}>Settings</h1>
        <span className="section-head-count">100% offline</span>
      </div>

      <div className="menu-group-card" role="navigation" aria-label="Wealth and planning">
        {[
          { id: 'calendar' as const, title: 'Money calendar', sub: 'Bills, salary, EMIs & SIPs', icon: CalendarClock },
          { id: 'goals' as const, title: 'Savings goals', sub: 'Targets & milestones', icon: Target },
          { id: 'net-worth' as const, title: 'Net worth', sub: 'Assets, liabilities & snapshots', icon: TrendingUp },
          { id: 'retirement' as const, title: 'Retirement plan', sub: 'Corpus & SIP requirement', icon: Landmark },
          { id: 'health-score' as const, title: 'Health score', sub: 'Financial fitness checkup', icon: Activity },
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

      {/* Appearance & Privacy */}
      <div className="card stack">
        <div className="card-title">Appearance &amp; privacy</div>
        <div className="form-grid form-grid-2">
          <div className="field">
            <label>Theme</label>
            <select
              className="select"
              value={settings.theme}
              onChange={(e) => updateSettings({ theme: e.target.value as ThemePreference })}
            >
              <option value="system">Follow device</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>
          <div className="field">
            <label>Working hours a month</label>
            <input
              className="input num"
              type="number"
              min={20}
              max={400}
              value={settings.workHoursPerMonth}
              onChange={(e) =>
                updateSettings({
                  workHoursPerMonth: Math.min(400, Math.max(20, Number(e.target.value) || 176)),
                })
              }
            />
          </div>
        </div>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={settings.privacyMode}
            onChange={(e) => updateSettings({ privacyMode: e.target.checked })}
          />
          <span>Privacy mode (hide all rupee amounts as ₹••••)</span>
        </label>

        <div className="divider" />
        <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
          <div className="row-wrap">
            <Lock size={17} className="text-muted" />
            <span style={{ fontSize: 14 }}>
              Local PIN lock: <strong>{settings.appLockEnabled ? 'Enabled' : 'Off'}</strong>
            </span>
          </div>
          {settings.appLockEnabled ? (
            <button
              className="btn btn-sm"
              onClick={() => updateSettings({ appLockEnabled: false, appLockPinHash: null })}
            >
              Disable PIN lock
            </button>
          ) : (
            <div className="row-wrap">
              <input
                className="input num"
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder="4–6 digit PIN"
                style={{ width: 140, minHeight: 38 }}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
              />
              <button className="btn btn-sm btn-primary" onClick={handleSetPin}>
                Enable
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Backup, Restore & Export */}
      <div className="card stack">
        <div className="card-title">Backup, restore &amp; export</div>
        <p className="text-muted" style={{ fontSize: 13.5 }}>
          Last backup:{' '}
          <strong>
            {settings.lastBackupAt
              ? new Date(settings.lastBackupAt).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })
              : 'Never'}
          </strong>
        </p>
        <div className="row-wrap">
          <button
            className="btn btn-primary"
            onClick={async () => {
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
            }}
          >
            <Lock size={16} /> Encrypted backup (AES-256)
          </button>

          <button
            className="btn"
            onClick={async () => {
              const fn = await exportJsonBackup();
              pushToast({ text: `Saved ${fn}`, tone: 'ok' });
            }}
          >
            <Download size={16} /> Plain JSON backup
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
          <button className="btn" onClick={() => jsonRef.current?.click()}>
            <Upload size={16} /> Restore backup
          </button>

          <button
            className="btn"
            onClick={async () => {
              const fn = await exportLedgerCsv();
              pushToast({ text: `Exported ${fn}`, tone: 'ok' });
            }}
          >
            Export CSV ledger
          </button>
          <button
            className="btn"
            onClick={async () => {
              const fn = await exportAllTablesExcel();
              pushToast({ text: `Exported ${fn}`, tone: 'ok' });
            }}
          >
            <FileSpreadsheet size={16} /> Export Excel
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
      </div>

      {/* Excel Workbook Import */}
      <div className="card stack">
        <div className="card-title">Import Wealthpedia Excel workbook</div>
        <p className="text-muted" style={{ fontSize: 13.5 }}>
          Parses &quot;Wealthpedia - Personal Finance OS.xlsx&quot; entirely on this device — nothing is uploaded.
        </p>
        <div className="row-wrap">
          <input
            ref={excelRef}
            type="file"
            accept=".xlsx,.xls"
            style={{ display: 'none' }}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const p = await parseExcelWorkbook(f);
                setExcelPreview(p);
              } catch (err) {
                pushToast({ text: err instanceof Error ? err.message : 'Failed to parse Excel.', tone: 'err' });
              }
            }}
          />
          <button className="btn" onClick={() => excelRef.current?.click()}>
            <FileSpreadsheet size={16} /> Pick .xlsx file
          </button>
        </div>

        {excelPreview && (
          <div className="banner banner-info" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
            <strong>Import preview:</strong>
            <div className="row-wrap">
              {Object.entries(excelPreview.counts).map(([k, v]) => (
                <span key={k} className="badge">{k}: {v}</span>
              ))}
            </div>
            {excelPreview.skipped.length > 0 && (
              <span className="text-warn" style={{ fontSize: 12.5 }}>
                {excelPreview.skipped.length} rows skipped.
              </span>
            )}
            <div className="row-wrap">
              <button
                className="btn btn-sm btn-primary"
                onClick={async () => {
                  await applyImportPreview(excelPreview);
                  setExcelPreview(null);
                  pushToast({ text: 'Workbook imported!', tone: 'ok' });
                }}
              >
                Replace all data &amp; import
              </button>
              <button className="btn btn-sm btn-ghost" onClick={() => setExcelPreview(null)}>Cancel</button>
            </div>
          </div>
        )}
      </div>

      {/* Categories */}
      <div className="card stack">
        <div className="card-title">Categories ({categories.length})</div>
        <form className="form-grid form-grid-3" onSubmit={addCategory}>
          <input className="input" placeholder="New category name" value={newCatName} onChange={(e) => setNewCatName(e.target.value)} required />
          <div className="row-wrap" style={{ flexWrap: 'nowrap' }}>
            <select className="select" value={newCatType} onChange={(e) => setNewCatType(e.target.value as CategoryType)}>
              <option value="Expense">Expense</option>
              <option value="Income">Income</option>
              <option value="Investment">Investment</option>
              <option value="Other">Other</option>
            </select>
            <select className="select" value={newCatSeg} onChange={(e) => setNewCatSeg(e.target.value as SegmentType)}>
              <option value="Variable">Variable</option>
              <option value="Fixed">Fixed</option>
            </select>
          </div>
          <div className="row-wrap" style={{ flexWrap: 'nowrap' }}>
            <select className="select" value={newCatHead} onChange={(e) => setNewCatHead(e.target.value as HeadType)}>
              <option value="Need">Need</option>
              <option value="Want">Want</option>
              <option value="Saving">Saving</option>
              <option value="none">None</option>
            </select>
            <button type="submit" className="btn btn-primary"><Plus size={16} /> Add</button>
          </div>
        </form>
        <div className="table-wrap" style={{ maxHeight: 340, overflowY: 'auto' }}>
          <table className="table">
            <thead>
              <tr><th>Name</th><th>Type</th><th>Segment</th><th>Head</th><th className="right">Status</th></tr>
            </thead>
            <tbody>
              {categories.map((c) => (
                <tr key={c.id} style={{ opacity: c.archived ? 0.55 : 1 }}>
                  <td><strong>{c.name}</strong></td>
                  <td>{c.type}</td>
                  <td>{c.segment}</td>
                  <td>{c.head === 'none' ? '—' : c.head}</td>
                  <td className="right">
                    <button
                      className="btn btn-sm btn-ghost"
                      onClick={() => db.categories.update(c.id, { archived: !c.archived, updatedAt: Date.now() })}
                    >
                      {c.archived ? 'Unarchive' : 'Archive'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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

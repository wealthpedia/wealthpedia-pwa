import { useRef, useState } from 'react';
import { FileSpreadsheet, ShieldCheck, Sparkles, Upload } from 'lucide-react';
import { loadDemoData, seedStarterCategoriesOnly } from '../db/seed';
import { applyImportPreview, parseExcelWorkbook, type ImportPreview } from '../lib/importExcel';
import { useUIStore } from '../store/uiStore';

export function OnboardingScreen() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const pushToast = useUIStore((s) => s.pushToast);

  const handleFile = async (file: File) => {
    setErr(null);
    setBusy(true);
    try {
      const p = await parseExcelWorkbook(file);
      setPreview(p);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not read workbook.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="centered-screen">
      <div className="onboarding-card">
        <div className="row-wrap" style={{ gap: 12 }}>
          <img src="./icon-192.png" alt="Wealthpedia logo" width={48} height={48} style={{ borderRadius: '50%' }} />
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.025em' }}>
              Wealthpedia
            </h1>
            <p className="text-muted" style={{ fontSize: 13.5 }}>
              Offline personal finance OS · Indian Rupees
            </p>
          </div>
        </div>

        <p style={{ color: 'var(--ink-2)', fontSize: 14.5 }}>
          Every record stays exclusively in your device&apos;s local database. No sign-in, no
          subscription, no servers, and no tracking.
        </p>

        {!preview ? (
          <div className="stack">
            <button
              id="btn-load-demo"
              className="btn btn-primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await loadDemoData();
                pushToast({ text: 'Loaded 15 months of sample Indian finance data.', tone: 'ok' });
                setBusy(false);
              }}
            >
              <Sparkles size={17} /> Load sample data to explore
            </button>

            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
            <button
              className="btn"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              <FileSpreadsheet size={17} /> Import Wealthpedia Excel workbook
            </button>

            <button
              className="btn btn-ghost"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await seedStarterCategoriesOnly();
                pushToast({
                  text: 'Starter categories added, including Goal Savings.',
                  tone: 'ok',
                });
                setBusy(false);
              }}
            >
              Start fresh with starter categories
            </button>

            {err && <div className="banner banner-err">{err}</div>}
          </div>
        ) : (
          <div className="stack">
            <div className="card card-compact" style={{ background: 'var(--surface-2)' }}>
              <div className="card-title" style={{ marginBottom: 8 }}>
                Import preview
              </div>
              <div className="stack-sm" style={{ fontSize: 13.5 }}>
                {Object.entries(preview.counts).map(([k, v]) => (
                  <div key={k} className="row-between">
                    <span className="text-muted">{k}</span>
                    <strong className="num">{v} rows</strong>
                  </div>
                ))}
                {preview.skipped.length > 0 && (
                  <div className="text-warn" style={{ marginTop: 6, fontSize: 12.5 }}>
                    {preview.skipped.length} rows skipped (missing dates/values or zero net worth).
                  </div>
                )}
              </div>
            </div>
            <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => setPreview(null)}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await applyImportPreview(preview);
                  pushToast({
                    text: `Imported ${preview.transactions.length} transactions.`,
                    tone: 'ok',
                  });
                  setBusy(false);
                }}
              >
                <Upload size={16} /> Replace all data &amp; import
              </button>
            </div>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 12.5,
            color: 'var(--muted)',
          }}
        >
          <ShieldCheck size={15} className="text-ok" />
          <span>Works offline after first install. Remember to export backups regularly.</span>
        </div>
      </div>
    </div>
  );
}

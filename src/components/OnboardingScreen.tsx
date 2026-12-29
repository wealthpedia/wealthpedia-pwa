import { useState } from 'react';
import { ShieldCheck, Sparkles } from 'lucide-react';
import { loadDemoData, seedStarterCategoriesOnly } from '../db/seed';
import { useUIStore } from '../store/uiStore';

export function OnboardingScreen() {
  const [busy, setBusy] = useState(false);
  const pushToast = useUIStore((s) => s.pushToast);

  return (
    <div className="centered-screen">
      <div className="onboarding-card">
        <div className="stack-sm">
          <img
            src="./wealthpedia-wordmark.png"
            alt="Wealthpedia"
            style={{ height: 42, width: 'auto', alignSelf: 'flex-start', objectFit: 'contain' }}
          />
          <p className="text-muted" style={{ fontSize: 13.5 }}>
            Offline personal finance OS · Indian Rupees
          </p>
        </div>

        <p style={{ color: 'var(--ink-2)', fontSize: 14.5 }}>
          Every record stays exclusively in your device&apos;s local database. No sign-in, no
          subscription, no servers, and no tracking.
        </p>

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
        </div>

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

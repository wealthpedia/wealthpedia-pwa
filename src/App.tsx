import { useEffect, useRef, useState } from 'react';
import { autoPostDueFixedCalendarItems, clearAllData, ensureBaseRows } from './db';
import { useWealthpediaData } from './hooks/useWealthpediaData';
import { disableAppLock, loadAppLockState } from './lib/appLock';
import { runScheduledNotificationChecks } from './lib/notifications';
import { useUIStore } from './store/uiStore';
import { AppLockOverlay } from './components/AppLockOverlay';
import { AppShell } from './components/AppShell';
import { EntryModal } from './components/EntryModal';
import { OnboardingScreen } from './components/OnboardingScreen';
import { DashboardPage } from './pages/DashboardPage';
import { CalendarPage } from './pages/CalendarPage';
import { InsightsPage } from './pages/InsightsPage';
import { MonthlyScorePage } from './pages/MonthlyScorePage';
import { StreaksPage } from './pages/StreaksPage';
import { LedgerPage } from './pages/LedgerPage';
import { SmallLeaksPage } from './pages/SmallLeaksPage';
import { PromisesPage } from './pages/PromisesPage';
import { RoundUpPage } from './pages/RoundUpPage';
import { AutoBudgetPage } from './pages/AutoBudgetPage';
import { RetirementPage } from './pages/RetirementPage';
import { HealthScorePage } from './pages/HealthScorePage';
import { CategoriesPage } from './pages/CategoriesPage';
import { BackupPage } from './pages/BackupPage';
import { HelpCentrePage } from './pages/HelpCentrePage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  const data = useWealthpediaData();
  const { route, pushToast } = useUIStore();
  const [locked, setLocked] = useState(() => loadAppLockState().enabled);
  const [hidden, setHidden] = useState(false);
  const hiddenAtRef = useRef<number | null>(null);

  useEffect(() => {
    const onVis = () => {
      const lockState = loadAppLockState();
      if (document.visibilityState === 'hidden') {
        if (lockState.enabled && lockState.hideInSwitcher) setHidden(true);
        if (hiddenAtRef.current === null) hiddenAtRef.current = Date.now();
      } else {
        setHidden(false);
        if (lockState.enabled && hiddenAtRef.current !== null) {
          const elapsedSec = (Date.now() - hiddenAtRef.current) / 1000;
          if (lockState.timeoutSeconds === 0 || elapsedSec >= lockState.timeoutSeconds) {
            setLocked(true);
          }
        }
        hiddenAtRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    let active = true;
    const runAutoPost = async () => {
      try {
        const res = await autoPostDueFixedCalendarItems();
        if (active && res.postedCount > 0) {
          pushToast({
            text:
              res.postedCount === 1
                ? `Auto-posted "${res.postedItems[0].description}" to Ledger`
                : `Auto-posted ${res.postedCount} fixed calendar items to Ledger`,
            tone: 'ok',
          });
        }
      } catch {
        // Ignore transient storage errors
      }
    };

    ensureBaseRows().then(() => {
      if (active) runAutoPost();
    });

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        runAutoPost();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [pushToast]);

  useEffect(() => {
    const pref = data?.settings.theme ?? 'system';
    const apply = () => {
      const dark =
        pref === 'dark' ||
        (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    };
    apply();
    if (pref === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [data?.settings.theme]);

  useEffect(() => {
    if (!data) return;
    const check = () => {
      runScheduledNotificationChecks(data.settings, data.calendarItems, data.transactions);
    };
    check();
    const timer = window.setInterval(check, 30_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [data]);

  if (!data) {
    return (
      <div className="centered-screen">
        <div className="text-muted">Loading Wealthpedia…</div>
      </div>
    );
  }

  if (locked) {
    return (
      <AppLockOverlay
        onUnlocked={() => setLocked(false)}
        onForgotReset={async () => {
          await clearAllData();
          disableAppLock();
        }}
      />
    );
  }

  if (!data.settings.onboardingDone && data.categories.length === 0) {
    return <OnboardingScreen />;
  }

  const renderPage = () => {
    switch (route) {
      case 'dashboard':
        return <DashboardPage data={data} />;
      case 'calendar':
        return <CalendarPage data={data} />;
      case 'insights':
        return <InsightsPage data={data} />;
      case 'monthly-score':
        return <MonthlyScorePage data={data} />;
      case 'streaks':
        return <StreaksPage data={data} />;
      case 'ledger':
        return <LedgerPage data={data} />;
      case 'small-leaks':
        return <SmallLeaksPage data={data} />;
      case 'promises':
        return <PromisesPage data={data} />;
      case 'round-up':
        return <RoundUpPage data={data} />;
      case 'auto-budget':
        return <AutoBudgetPage data={data} />;
      case 'retirement':
        return <RetirementPage data={data} />;
      case 'health-score':
        return <HealthScorePage data={data} />;
      case 'categories':
        return <CategoriesPage data={data} />;
      case 'backup':
        return <BackupPage data={data} />;
      case 'help-centre':
        return <HelpCentrePage />;
      case 'settings':
        return <SettingsPage data={data} />;
      default:
        return <DashboardPage data={data} />;
    }
  };

  return (
    <>
      <AppShell windowMonths={data.windowMonths}>
        {renderPage()}
        <EntryModal
          categories={data.categories}
          transactions={data.transactions}
          settings={data.settings}
        />
      </AppShell>
      {hidden && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9998,
            background: 'var(--bg)',
            backdropFilter: 'blur(20px)',
          }}
        />
      )}
    </>
  );
}

export default App;

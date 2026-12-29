import { useEffect } from 'react';
import { ensureBaseRows } from './db';
import { useWealthpediaData } from './hooks/useWealthpediaData';
import { useUIStore } from './store/uiStore';
import { AppShell } from './components/AppShell';
import { EntryModal } from './components/EntryModal';
import { OnboardingScreen } from './components/OnboardingScreen';
import { AppLockScreen } from './components/AppLockScreen';
import { DashboardPage } from './pages/DashboardPage';
import { CalendarPage } from './pages/CalendarPage';
import { InsightsPage } from './pages/InsightsPage';
import { WeeklyReviewPage } from './pages/WeeklyReviewPage';
import { MonthlyScorePage } from './pages/MonthlyScorePage';
import { StreaksPage } from './pages/StreaksPage';
import { LedgerPage } from './pages/LedgerPage';
import { SmallLeaksPage } from './pages/SmallLeaksPage';
import { CoolingOffPage } from './pages/CoolingOffPage';
import { GoalsPage } from './pages/GoalsPage';
import { PromisesPage } from './pages/PromisesPage';
import { RoundUpPage } from './pages/RoundUpPage';
import { AutoBudgetPage } from './pages/AutoBudgetPage';
import { RetirementPage } from './pages/RetirementPage';
import { HealthScorePage } from './pages/HealthScorePage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  const data = useWealthpediaData();
  const { route, unlocked, setUnlocked } = useUIStore();

  useEffect(() => {
    ensureBaseRows();
  }, []);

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

  if (!data) {
    return (
      <div className="centered-screen">
        <div className="text-muted">Loading Wealthpedia…</div>
      </div>
    );
  }

  if (data.settings.appLockEnabled && data.settings.appLockPinHash && !unlocked) {
    return (
      <AppLockScreen
        expectedHash={data.settings.appLockPinHash}
        onUnlock={() => setUnlocked(true)}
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
      case 'weekly-review':
        return <WeeklyReviewPage data={data} />;
      case 'monthly-score':
        return <MonthlyScorePage data={data} />;
      case 'streaks':
        return <StreaksPage data={data} />;
      case 'ledger':
        return <LedgerPage data={data} />;
      case 'small-leaks':
        return <SmallLeaksPage data={data} />;
      case 'cooling-off':
        return <CoolingOffPage data={data} />;
      case 'goals':
        return <GoalsPage data={data} />;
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
      case 'settings':
        return <SettingsPage data={data} />;
      default:
        return <DashboardPage data={data} />;
    }
  };

  return (
    <AppShell privacyMode={data.settings.privacyMode} windowMonths={data.windowMonths}>
      {renderPage()}
      <EntryModal
        categories={data.categories}
        transactions={data.transactions}
        settings={data.settings}
        hourlyRate={data.hourlyRate}
        preRetirementReturn={data.retirementPlan.preRetirementReturn}
        yearsToRetirement={data.yearsToRetirement}
        retireYear={data.retireYear}
      />
    </AppShell>
  );
}

export default App;

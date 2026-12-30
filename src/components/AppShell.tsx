import {
  ArrowLeft,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  LayoutGrid,
  Plus,
  Settings,
  Undo2,
  X,
} from 'lucide-react';
import type { RouteId } from '../types';
import { useUIStore } from '../store/uiStore';
import { updateSettings } from '../db';
import { formatMonthShort } from '../lib/format';

const ROUTE_TITLES: Partial<Record<RouteId, string>> = {
  calendar: 'Money calendar',
  'weekly-review': 'Weekly review',
  'monthly-score': 'Money score',
  streaks: 'Streaks',
  ledger: 'Ledger',
  'small-leaks': 'Small leaks',
  'cooling-off': 'Cooling-off jar',
  goals: 'Savings goals',
  promises: 'Promises',
  'round-up': 'Round Up',
  'auto-budget': 'Budget',
  retirement: 'Retirement plan',
  'health-score': 'Health score',
  categories: 'Categories',
};

const MAIN_TABS: { id: 'dashboard' | 'insights' | 'settings'; label: string; icon: typeof LayoutGrid }[] = [
  { id: 'dashboard', label: 'Overview', icon: LayoutGrid },
  { id: 'insights', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface AppShellProps {
  privacyMode: boolean;
  windowMonths: string[];
  children: React.ReactNode;
}

export function AppShell({ privacyMode, windowMonths, children }: AppShellProps) {
  const {
    route,
    lastTab,
    selectedMonth,
    toasts,
    setRoute,
    goBack,
    setSelectedMonth,
    openAddEntry,
    dismissToast,
  } = useUIStore();

  const isMainTab = route === 'dashboard' || route === 'insights' || route === 'settings';
  const activeNavTab: 'dashboard' | 'insights' | 'settings' = isMainTab ? route : lastTab;

  const monthIdx = windowMonths.indexOf(selectedMonth);
  const canPrev = monthIdx > 0;
  const canNext = monthIdx >= 0 && monthIdx < windowMonths.length - 1;

  const shiftMonth = (delta: number) => {
    const nextIdx = monthIdx + delta;
    if (nextIdx >= 0 && nextIdx < windowMonths.length) {
      setSelectedMonth(windowMonths[nextIdx]);
    }
  };

  if (route === 'categories' || route === 'calendar') {
    return (
      <div className="app-root">
        <main className="cat-page-shell">{children}</main>
        {toasts.length > 0 && (
          <div className="toast-stack" role="status" aria-live="polite">
            {toasts.map((t) => (
              <div key={t.id} className="toast">
                <span>{t.text}</span>
                <div className="row-wrap" style={{ gap: 6 }}>
                  {t.undoAction && (
                    <button
                      className="btn btn-sm"
                      style={{
                        background: 'rgba(255,255,255,0.14)',
                        color: '#fff',
                        borderColor: 'rgba(255,255,255,0.2)',
                      }}
                      onClick={async () => {
                        await t.undoAction?.();
                        dismissToast(t.id);
                      }}
                    >
                      <Undo2 size={14} /> Undo
                    </button>
                  )}
                  <button
                    className="icon-btn"
                    style={{ width: 32, height: 32, color: '#fff' }}
                    aria-label="Dismiss message"
                    onClick={() => dismissToast(t.id)}
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="app-root">
      <header className={`topbar ${isMainTab ? 'topbar-clean' : 'topbar-sub'}`}>
        <div className="topbar-inner">
          {isMainTab ? (
            <>
              <button
                id="btn-home-logo"
                className="wordmark-btn"
                aria-label="Wealthpedia Overview"
                onClick={() => setRoute('dashboard')}
              >
                <img
                  src="./wealthpedia-wordmark.png"
                  alt="Wealthpedia"
                  className="wordmark-img"
                />
              </button>

              {route === 'settings' ? (
                <button
                  id="btn-privacy-toggle"
                  className="icon-btn surface"
                  title={privacyMode ? 'Show amounts' : 'Hide amounts'}
                  aria-label={privacyMode ? 'Show amounts' : 'Hide amounts'}
                  onClick={() => updateSettings({ privacyMode: !privacyMode })}
                >
                  {privacyMode ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              ) : (
                <div className="month-pill" role="group" aria-label="Select month">
                  <button
                    type="button"
                    className="month-pill-btn"
                    aria-label="Previous month"
                    disabled={!canPrev}
                    onClick={() => shiftMonth(-1)}
                  >
                    <ChevronLeft size={15} strokeWidth={2.2} />
                  </button>
                  <span className="month-pill-label">
                    {formatMonthShort(selectedMonth).replace(/(\d{2})$/, `${selectedMonth.slice(0, 4)}`)}
                  </span>
                  <button
                    type="button"
                    className="month-pill-btn"
                    aria-label="Next month"
                    disabled={!canNext}
                    onClick={() => shiftMonth(1)}
                  >
                    <ChevronRight size={15} strokeWidth={2.2} />
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="topbar-sub-left">
                <button
                  id="btn-back"
                  className="icon-btn surface"
                  aria-label="Back"
                  onClick={goBack}
                >
                  <ArrowLeft size={20} />
                </button>
                <span className="topbar-sub-title">{ROUTE_TITLES[route] ?? 'Wealthpedia'}</span>
              </div>
              <button
                id="btn-privacy-toggle"
                className="icon-btn surface"
                title={privacyMode ? 'Show amounts' : 'Hide amounts'}
                aria-label={privacyMode ? 'Show amounts' : 'Hide amounts'}
                onClick={() => updateSettings({ privacyMode: !privacyMode })}
              >
                {privacyMode ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </>
          )}
        </div>
      </header>

      <main className="page-shell">{children}</main>

      {(route === 'dashboard' || route === 'ledger') && (
        <button
          id="fab-add-entry"
          className="fab-circle"
          aria-label="Add entry"
          title="Add entry"
          onClick={() => openAddEntry()}
        >
          <Plus size={28} strokeWidth={2.4} />
        </button>
      )}

      <nav className="bottom-nav" aria-label="Primary navigation">
        <div className="bottom-nav-inner">
          {MAIN_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeNavTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`nav-tab-${tab.id}`}
                type="button"
                className={`bottom-nav-item ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => setRoute(tab.id)}
              >
                <Icon size={21} strokeWidth={active ? 2.2 : 1.8} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {toasts.length > 0 && (
        <div className="toast-stack" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className="toast">
              <span>{t.text}</span>
              <div className="row-wrap" style={{ gap: 6 }}>
                {t.undoAction && (
                  <button
                    className="btn btn-sm"
                    style={{
                      background: 'rgba(255,255,255,0.14)',
                      color: '#fff',
                      borderColor: 'rgba(255,255,255,0.2)',
                    }}
                    onClick={async () => {
                      await t.undoAction?.();
                      dismissToast(t.id);
                    }}
                  >
                    <Undo2 size={14} /> Undo
                  </button>
                )}
                <button
                  className="icon-btn"
                  style={{ width: 32, height: 32, color: '#fff' }}
                  aria-label="Dismiss message"
                  onClick={() => dismissToast(t.id)}
                >
                  <X size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

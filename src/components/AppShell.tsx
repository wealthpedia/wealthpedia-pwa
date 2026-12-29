import { useEffect, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Clock,
  Droplets,
  Eye,
  EyeOff,
  Flame,
  Handshake,
  Landmark,
  LayoutDashboard,
  Menu,
  PiggyBank,
  Plus,
  Repeat,
  Settings,
  Sun,
  Target,
  TrendingUp,
  Undo2,
  X,
} from 'lucide-react';
import type { RouteId } from '../types';
import { useUIStore } from '../store/uiStore';
import { updateSettings } from '../db';

interface NavGroup {
  id: string;
  label: string;
  items: { id: RouteId; label: string; icon: typeof LayoutDashboard }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'insights',
    label: 'Insights',
    items: [
      { id: 'insights', label: 'Overview', icon: BarChart3 },
      { id: 'weekly-review', label: 'Weekly review', icon: Sun },
      { id: 'monthly-score', label: 'Monthly score', icon: Award },
      { id: 'streaks', label: 'Streaks', icon: Flame },
    ],
  },
  {
    id: 'spending',
    label: 'Spending',
    items: [
      { id: 'ledger', label: 'Ledger', icon: BookOpen },
      { id: 'small-leaks', label: 'Small leaks', icon: Droplets },
      { id: 'cooling-off', label: 'Cooling-off', icon: Clock },
    ],
  },
  {
    id: 'saving',
    label: 'Saving',
    items: [
      { id: 'goals', label: 'Savings goals', icon: Target },
      { id: 'promises', label: 'Promises', icon: Handshake },
      { id: 'round-up', label: 'Round Up', icon: Repeat },
    ],
  },
  {
    id: 'wealth',
    label: 'Wealth',
    items: [
      { id: 'net-worth', label: 'Net worth', icon: TrendingUp },
      { id: 'retirement', label: 'Retirement plan', icon: Landmark },
      { id: 'health-score', label: 'Health score', icon: Activity },
    ],
  },
];

function getRouteMeta(route: RouteId): { section: string | null; page: string; groupId: string | null } {
  if (route === 'dashboard') return { section: null, page: 'Dashboard', groupId: null };
  if (route === 'calendar') return { section: null, page: 'Money calendar', groupId: null };
  if (route === 'settings') return { section: null, page: 'Settings', groupId: null };
  for (const g of NAV_GROUPS) {
    const found = g.items.find((i) => i.id === route);
    if (found) return { section: g.label, page: found.label, groupId: g.id };
  }
  return { section: null, page: 'Dashboard', groupId: null };
}

interface AppShellProps {
  privacyMode: boolean;
  children: React.ReactNode;
}

export function AppShell({ privacyMode, children }: AppShellProps) {
  const { route, drawerOpen, toasts, setRoute, setDrawerOpen, openAddEntry, dismissToast } =
    useUIStore();
  const meta = getRouteMeta(route);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    insights: true,
    spending: true,
    saving: false,
    wealth: false,
  });

  useEffect(() => {
    if (meta.groupId) {
      setOpenGroups((prev) => (prev[meta.groupId!] ? prev : { ...prev, [meta.groupId!]: true }));
    }
  }, [meta.groupId]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, setDrawerOpen]);

  const toggleGroup = (id: string) =>
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <div>
      <header className="topbar">
        <div className="topbar-left">
          <button
            id="btn-menu"
            className="icon-btn"
            aria-label="Open navigation menu"
            onClick={() => setDrawerOpen(true)}
          >
            <Menu size={21} />
          </button>
          <button
            id="btn-home-logo"
            className="brand-btn"
            aria-label="Wealthpedia Dashboard"
            onClick={() => setRoute('dashboard')}
          >
            <img src="./icon-192.png" alt="" width={28} height={28} style={{ borderRadius: '50%' }} />
            <span>Wealthpedia</span>
          </button>
          <div className="breadcrumb" aria-live="polite">
            <span className="breadcrumb-sep">·</span>
            {meta.section ? (
              <>
                <span>{meta.section}</span>
                <span className="breadcrumb-sep">·</span>
              </>
            ) : null}
            <strong>{meta.page}</strong>
          </div>
        </div>
        <div className="topbar-right">
          <button
            id="btn-privacy-toggle"
            className="icon-btn"
            title={privacyMode ? 'Show amounts' : 'Hide amounts'}
            aria-label={privacyMode ? 'Show amounts' : 'Hide amounts'}
            onClick={() => updateSettings({ privacyMode: !privacyMode })}
          >
            {privacyMode ? <EyeOff size={19} /> : <Eye size={19} />}
          </button>
        </div>
      </header>

      {drawerOpen && (
        <>
          <div
            className="drawer-backdrop"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="drawer" role="dialog" aria-label="Navigation menu">
            <div className="drawer-header">
              <div className="row-wrap">
                <img src="./icon-192.png" alt="" width={28} height={28} style={{ borderRadius: '50%' }} />
                <span style={{ fontWeight: 700, fontSize: 16 }}>Wealthpedia</span>
              </div>
              <button
                id="btn-close-menu"
                className="icon-btn surface"
                aria-label="Close navigation menu"
                onClick={() => setDrawerOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <nav className="drawer-nav">
              <button
                id="nav-dashboard"
                className={`nav-item ${route === 'dashboard' ? 'active' : ''}`}
                onClick={() => setRoute('dashboard')}
              >
                <LayoutDashboard size={18} />
                <span>Dashboard</span>
              </button>
              <button
                id="nav-calendar"
                className={`nav-item ${route === 'calendar' ? 'active' : ''}`}
                onClick={() => setRoute('calendar')}
              >
                <CalendarClock size={18} />
                <span>Money calendar</span>
              </button>

              {NAV_GROUPS.map((g) => {
                const isOpen = !!openGroups[g.id];
                return (
                  <div key={g.id}>
                    <button
                      className="nav-group-btn"
                      aria-expanded={isOpen}
                      onClick={() => toggleGroup(g.id)}
                    >
                      <span>{g.label}</span>
                      {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    </button>
                    {isOpen &&
                      g.items.map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.id}
                            id={`nav-${item.id}`}
                            className={`nav-item child ${route === item.id ? 'active' : ''}`}
                            onClick={() => setRoute(item.id)}
                          >
                            <Icon size={17} />
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                  </div>
                );
              })}
            </nav>
            <div className="drawer-footer">
              <button
                id="nav-settings"
                className={`nav-item ${route === 'settings' ? 'active' : ''}`}
                onClick={() => setRoute('settings')}
              >
                <Settings size={18} />
                <span>Settings</span>
              </button>
              <div
                style={{
                  fontSize: 11.5,
                  color: 'var(--muted)',
                  padding: '6px 12px 2px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <PiggyBank size={13} />
                <span>100% offline · Local device DB</span>
              </div>
            </div>
          </aside>
        </>
      )}

      <main className="page-shell">{children}</main>

      <button
        id="fab-add-entry"
        className="fab"
        aria-label="Add entry"
        onClick={() => openAddEntry()}
      >
        <Plus size={19} strokeWidth={2.5} />
        <span>Add entry</span>
      </button>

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

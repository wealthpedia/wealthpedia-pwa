import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  Award,
  BookOpen,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  Droplets,
  Flame,
  Handshake,
  Landmark,
  PieChart,
  ReceiptText,
  Repeat,
  Sun,
  Table2,
  Target,
} from 'lucide-react';
import type { AppData } from './types';
import type { RouteId } from '../types';
import { useUIStore } from '../store/uiStore';
import { updateSettings } from '../db';
import { formatINR, formatMonth, formatMonthShort, round2 } from '../lib/format';
import { computeMonthlyTotals } from '../lib/ledger';
import { computeRegretInsights } from '../lib/worth';
import { computeLifestyleCreep } from '../lib/creep';
import { computeAnalyticsSnapshot, type AnalyticsRange } from '../lib/analytics';

const RANGE_OPTIONS: { key: AnalyticsRange; label: string }[] = [
  { key: '1m', label: '1M' },
  { key: '6m', label: '6M' },
  { key: '1y', label: '1Y' },
  { key: 'ytd', label: 'YTD' },
];

const EXPENSE_PIE_COLORS = [
  'var(--err)',
  'var(--accent-strong)',
  'var(--accent)',
  'var(--info)',
  'var(--muted)',
];
const INCOME_PIE_COLORS = [
  'var(--ok)',
  'var(--accent)',
  'var(--info)',
  'var(--accent-strong)',
  'var(--muted)',
];
const PIE_CIRC = 2 * Math.PI * 26;

const ANALYTICS_HUB: { id: RouteId; title: string; sub: string; icon: typeof Award }[] = [
  { id: 'auto-budget', title: 'Budget', sub: '6-mo avg targets', icon: PieChart },
  { id: 'monthly-score', title: 'Money score', sub: 'Momentum · 5 pillars', icon: Award },
  { id: 'weekly-review', title: 'Weekly review', sub: '60-sec check-in', icon: Sun },
  { id: 'streaks', title: 'Streaks', sub: 'Daily heatmap', icon: Flame },
  { id: 'ledger', title: 'Ledger', sub: 'All entries', icon: BookOpen },
  { id: 'small-leaks', title: 'Small leaks', sub: 'Micro spends', icon: Droplets },
  { id: 'cooling-off', title: 'Cooling-off', sub: 'Parked buys', icon: Clock },
  { id: 'calendar', title: 'Money calendar', sub: 'Bills & SIPs', icon: CalendarClock },
  { id: 'goals', title: 'Savings goals', sub: 'Targets', icon: Target },
  { id: 'promises', title: 'Promises', sub: 'Habit rules', icon: Handshake },
  { id: 'round-up', title: 'Round Up', sub: 'Spare change', icon: Repeat },
  { id: 'retirement', title: 'Retirement', sub: 'Corpus plan', icon: Landmark },
  { id: 'health-score', title: 'Health score', sub: 'Overall fitness', icon: Activity },
];

export function InsightsPage({ data }: { data: AppData }) {
  const {
    windowMonths,
    currentMonth,
    today,
    transactions,
    calendarItems,
    settings,
    hourlyRate,
    yearsToRetirement,
    retirementPlan,
  } = data;
  const { selectedMonth, setSelectedMonth } = useUIStore();
  const setRoute = useUIStore((s) => s.setRoute);
  const monthIdx = windowMonths.indexOf(selectedMonth);
  const canPrevMonth = monthIdx > 0;
  const canNextMonth = monthIdx >= 0 && monthIdx < windowMonths.length - 1;
  const privacy = settings.privacyMode;
  const [range, setRange] = useState<AnalyticsRange>('6m');
  const [catTab, setCatTab] = useState<'income' | 'expense'>('expense');
  const [showRateTable, setShowRateTable] = useState(false);

  const snapshot = useMemo(
    () =>
      computeAnalyticsSnapshot(
        transactions,
        calendarItems,
        selectedMonth,
        currentMonth,
        today,
        range
      ),
    [transactions, calendarItems, selectedMonth, currentMonth, today, range]
  );

  const regret = useMemo(
    () =>
      computeRegretInsights(
        transactions,
        hourlyRate,
        retirementPlan.preRetirementReturn,
        yearsToRetirement
      ),
    [transactions, hourlyRate, retirementPlan.preRetirementReturn, yearsToRetirement]
  );

  const creep = useMemo(
    () =>
      computeLifestyleCreep(
        transactions,
        calendarItems,
        currentMonth,
        settings.creepWindowMonths,
        settings.creepIgnoredCategories
      ),
    [transactions, calendarItems, currentMonth, settings.creepWindowMonths, settings.creepIgnoredCategories]
  );

  const monthlyTotals = useMemo(
    () => computeMonthlyTotals(transactions, windowMonths[0], windowMonths[windowMonths.length - 1]),
    [transactions, windowMonths]
  );

  const rateSeries = useMemo(
    () =>
      monthlyTotals.map((m) => ({
        month: m.month,
        label: formatMonthShort(m.month),
        rate: m.income > 0 ? Math.round(((m.income - m.expense) / m.income) * 1000) / 10 : 0,
        kept: round2(m.income - m.expense),
        income: m.income,
      })),
    [monthlyTotals]
  );

  const selectedRate = rateSeries.find((r) => r.month === selectedMonth)?.rate ?? 0;
  const totalInc = rateSeries.reduce((s, r) => s + r.income, 0);
  const totalKept = rateSeries.reduce((s, r) => s + r.kept, 0);
  const windowAvgRate = totalInc > 0 ? (totalKept / totalInc) * 100 : 0;
  const nonZeroRates = rateSeries.filter((r) => r.income > 0);
  const bestMonth = [...nonZeroRates].sort((a, b) => b.rate - a.rate)[0];
  const worstMonth = [...nonZeroRates].sort((a, b) => a.rate - b.rate)[0];

  const maxBarVal = Math.max(
    1,
    ...snapshot.bars.map((b) => Math.max(b.income, b.expense, b.invested))
  );
  const activeBreakdown =
    catTab === 'income' ? snapshot.incomeBreakdown : snapshot.expenseBreakdown;
  const activePalette = catTab === 'income' ? INCOME_PIE_COLORS : EXPENSE_PIE_COLORS;
  const activeColorVar = catTab === 'income' ? 'var(--ok)' : 'var(--err)';
  const countText =
    activeBreakdown.totalCount === 0
      ? 'No entries'
      : activeBreakdown.totalCount <= 5
        ? `Top ${activeBreakdown.totalCount} ${activeBreakdown.totalCount === 1 ? 'category' : 'categories'}`
        : 'Top 5 categories';

  let pieOffset = 0;

  return (
    <div className="stack" style={{ gap: 14 }}>
      {/* Page Title & Range Switcher */}
      <div className="an-head-row">
        <h1 className="section-head-title" style={{ fontSize: 20 }}>Analytics</h1>
        <div className="an-range-group" role="group" aria-label="Timeframe">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              className={`an-range-btn ${range === opt.key ? 'active' : ''}`}
              aria-pressed={range === opt.key}
              onClick={() => setRange(opt.key)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Statement Summary Card */}
      <section aria-label="Statement summary">
        <article className="an-card">
          <header className="an-stmt-head">
            <div style={{ minWidth: 0 }}>
              <div className="an-month-picker" role="group" aria-label="Select month">
                <button
                  type="button"
                  className="an-month-btn"
                  aria-label="Previous month"
                  disabled={!canPrevMonth}
                  onClick={() => canPrevMonth && setSelectedMonth(windowMonths[monthIdx - 1])}
                >
                  <ChevronLeft size={14} strokeWidth={2.2} />
                </button>
                <h2 className="an-month-label" style={{ margin: 0 }}>{snapshot.stmtTitle}</h2>
                <button
                  type="button"
                  className="an-month-btn"
                  aria-label="Next month"
                  disabled={!canNextMonth}
                  onClick={() => canNextMonth && setSelectedMonth(windowMonths[monthIdx + 1])}
                >
                  <ChevronRight size={14} strokeWidth={2.2} />
                </button>
              </div>
              <p className="an-card-sub">{snapshot.stmtPeriod}</p>
            </div>
            {snapshot.savedPct !== null && (
              <span
                className={`an-pill ${snapshot.savedPct >= 0 ? 'an-pill-ok' : 'an-pill-err'}`}
              >
                {snapshot.savedPct.toFixed(1)}% saved
              </span>
            )}
          </header>

          <div className="an-stmt-rows">
            <div className="an-stmt-row">
              <span className="an-stmt-label">Total income</span>
              <span className="an-stmt-val" style={{ color: 'var(--ok)' }}>
                {formatINR(snapshot.income, { privacy, signed: snapshot.income > 0 })}
              </span>
            </div>
            <div className="an-stmt-row">
              <span className="an-stmt-label">Total expenses</span>
              <span className="an-stmt-val" style={{ color: 'var(--err)' }}>
                {formatINR(snapshot.expense > 0 ? -snapshot.expense : 0, { privacy })}
              </span>
            </div>
            <div className="an-stmt-row">
              <span className="an-stmt-label">Total invested</span>
              <span className="an-stmt-val" style={{ color: 'var(--info)' }}>
                {formatINR(snapshot.invested, { privacy })}
              </span>
            </div>
          </div>

          <footer className="an-stmt-foot">
            <span className="an-stmt-foot-label">Net surplus</span>
            <span
              className="an-stmt-foot-val"
              style={snapshot.surplus < 0 && !privacy ? { color: 'var(--err)' } : undefined}
            >
              {formatINR(snapshot.surplus, { privacy })}
            </span>
          </footer>
        </article>
      </section>

      {/* Cashflow Trend Card */}
      <section aria-label="Cashflow trend">
        <article className="an-card">
          <header className="row-between" style={{ gap: 8 }}>
            <h2 className="an-card-title">Cashflow trend</h2>
            {snapshot.trendSavedPct !== null && (
              <span
                className={`an-pill ${snapshot.trendSavedPct >= 0 ? 'an-pill-ok' : 'an-pill-err'}`}
              >
                {snapshot.trendSavedPct >= 0 ? '+' : ''}
                {snapshot.trendSavedPct.toFixed(1)}% saved
              </span>
            )}
          </header>

          <div>
            <svg
              viewBox="0 0 326 118"
              className="an-trend-svg"
              role="img"
              aria-label="Bar chart comparing income, expenses, and investments"
            >
              <line x1="0" y1="18" x2="326" y2="18" stroke="var(--surface-2)" strokeWidth="1" />
              <line x1="0" y1="64" x2="326" y2="64" stroke="var(--surface-2)" strokeWidth="1" />
              <line x1="0" y1="110" x2="326" y2="110" stroke="var(--border-strong)" strokeWidth="1" />
              {snapshot.bars.map((b, i) => {
                const count = Math.max(1, snapshot.bars.length);
                const slotW = 326 / count;
                const groupW = 34;
                const x0 = Math.round(i * slotW + (slotW - groupW) / 2);
                const incH = b.income > 0 ? Math.max(3, Math.round((b.income / maxBarVal) * 92)) : 0;
                const expH = b.expense > 0 ? Math.max(3, Math.round((b.expense / maxBarVal) * 92)) : 0;
                const invH = b.invested > 0 ? Math.max(3, Math.round((b.invested / maxBarVal) * 92)) : 0;
                return (
                  <g key={`${b.label}-${i}`}>
                    {incH > 0 && (
                      <rect x={x0} y={110 - incH} width="10" height={incH} rx="3" fill="var(--ok)" />
                    )}
                    {expH > 0 && (
                      <rect x={x0 + 12} y={110 - expH} width="10" height={expH} rx="3" fill="var(--err)" />
                    )}
                    {invH > 0 && (
                      <rect x={x0 + 24} y={110 - invH} width="10" height={invH} rx="3" fill="var(--info)" />
                    )}
                  </g>
                );
              })}
            </svg>
            <div
              className="an-trend-labels"
              style={{ gridTemplateColumns: `repeat(${Math.max(1, snapshot.bars.length)}, minmax(0, 1fr))` }}
            >
              {snapshot.bars.map((b, i) => (
                <span
                  key={`${b.label}-${i}`}
                  className={`an-trend-label ${b.active ? 'active' : ''}`}
                >
                  {b.label}
                </span>
              ))}
            </div>
          </div>

          <div className="an-legend-row">
            <span className="an-legend-item">
              <span className="an-dot" style={{ background: 'var(--ok)' }} aria-hidden="true" />
              <span>Income</span>
            </span>
            <span className="an-legend-item">
              <span className="an-dot" style={{ background: 'var(--err)' }} aria-hidden="true" />
              <span>Expense</span>
            </span>
            <span className="an-legend-item">
              <span className="an-dot" style={{ background: 'var(--info)' }} aria-hidden="true" />
              <span>Investment</span>
            </span>
          </div>
        </article>
      </section>

      {/* Category Statement with Income / Expense Tabs & Top-5 Pie Chart */}
      <section aria-label="Category statement">
        <article className="an-card">
          <header className="row-between" style={{ alignItems: 'baseline', gap: 8 }}>
            <h2 className="an-card-title">Category statement</h2>
            <span className="an-card-sub" style={{ margin: 0, fontSize: 12, fontWeight: 500 }}>
              {countText}
            </span>
          </header>

          <div className="an-cat-tabs" role="tablist" aria-label="Category statement type">
            <button
              type="button"
              role="tab"
              aria-selected={catTab === 'income'}
              className={`an-cat-tab ${catTab === 'income' ? 'active' : ''}`}
              onClick={() => setCatTab('income')}
            >
              Income
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={catTab === 'expense'}
              className={`an-cat-tab ${catTab === 'expense' ? 'active' : ''}`}
              onClick={() => setCatTab('expense')}
            >
              Expense
            </button>
          </div>

          {activeBreakdown.items.length === 0 ? (
            <div className="text-muted" style={{ textAlign: 'center', padding: '18px 8px', fontSize: 13 }}>
              No {catTab} entries for this period.
            </div>
          ) : (
            <>
              <div className="stack-sm" style={{ padding: '4px 0' }}>
                <div className="an-pie-row">
                  <div className="an-pie-wrap">
                    <svg
                      viewBox="0 0 120 120"
                      className="an-pie-svg"
                      role="img"
                      aria-label={`${catTab === 'income' ? 'Income' : 'Expense'} top categories pie chart`}
                    >
                      <circle
                        cx="60"
                        cy="60"
                        r="26"
                        fill="none"
                        stroke="var(--surface-2)"
                        strokeWidth="52"
                      />
                      {activeBreakdown.items.map((item, idx) => {
                        const len = (item.pct / 100) * PIE_CIRC;
                        const dashOffset = -pieOffset;
                        pieOffset += len;
                        return (
                          <circle
                            key={item.name}
                            cx="60"
                            cy="60"
                            r="26"
                            fill="none"
                            stroke={activePalette[idx % activePalette.length]}
                            strokeWidth="52"
                            strokeDasharray={`${len.toFixed(2)} ${PIE_CIRC.toFixed(2)}`}
                            strokeDashoffset={dashOffset.toFixed(2)}
                          />
                        );
                      })}
                    </svg>
                  </div>

                  <div className="an-pie-legend">
                    {activeBreakdown.items.map((item, idx) => (
                      <div key={item.name} className="an-pie-legend-row">
                        <div className="an-pie-legend-left">
                          <span
                            className="an-dot-lg"
                            style={{ background: activePalette[idx % activePalette.length] }}
                            aria-hidden="true"
                          />
                          <span className="an-pie-legend-name">{item.shortName}</span>
                        </div>
                        <span className="an-pie-legend-pct">{item.pct.toFixed(1)}%</span>
                      </div>
                    ))}
                  </div>
                </div>

                <p className="an-pie-summary">
                  {activeBreakdown.items.length === 5
                    ? `Top five categories (${activeBreakdown.topFivePct.toFixed(1)}%)`
                    : `Top ${activeBreakdown.items.length} ${activeBreakdown.items.length === 1 ? 'category' : 'categories'} (${activeBreakdown.topFivePct.toFixed(1)}%)`}
                </p>
              </div>

              <div className="an-cat-list">
                {activeBreakdown.items.map((item, idx) => (
                  <div key={item.name} className="an-cat-row">
                    <div className="an-cat-row-left">
                      <span
                        className="an-dot"
                        style={{ background: activePalette[idx % activePalette.length] }}
                        aria-hidden="true"
                      />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.name}
                      </span>
                    </div>
                    <div className="an-cat-row-right">
                      <span className="an-cat-row-pct">{item.pct.toFixed(1)}%</span>
                      <span className="an-cat-row-amt" style={{ color: activeColorVar }}>
                        {catTab === 'income'
                          ? formatINR(item.amount, { privacy, signed: item.amount > 0 })
                          : formatINR(item.amount > 0 ? -item.amount : 0, { privacy })}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          <footer className="an-stmt-foot">
            <span className="an-card-sub" style={{ margin: 0, fontSize: 12.5, fontWeight: 600 }}>
              {catTab === 'income' ? 'Total income' : 'Total expenses'}
            </span>
            <span className="an-stmt-val" style={{ color: activeColorVar, fontSize: 14.5 }}>
              {catTab === 'income'
                ? formatINR(activeBreakdown.total, { privacy, signed: activeBreakdown.total > 0 })
                : formatINR(activeBreakdown.total > 0 ? -activeBreakdown.total : 0, { privacy })}
            </span>
          </footer>
        </article>
      </section>

      {/* Money Calendar vs One-Time Split */}
      <section aria-label="Money Calendar vs one-time breakdown" className="an-split-grid">
        <article className="an-split-card">
          <div className="an-split-head" style={{ color: 'var(--accent-strong)' }}>
            <Repeat size={15} />
            <span>Money Calendar</span>
          </div>
          <span className="an-split-val">{formatINR(snapshot.recurringAmount, { privacy })}</span>
          <span className="an-split-note">
            {snapshot.activeCalendarCount} active {snapshot.activeCalendarCount === 1 ? 'item' : 'items'}
          </span>
        </article>

        <article className="an-split-card">
          <div className="an-split-head" style={{ color: 'var(--ink-2)' }}>
            <ReceiptText size={15} />
            <span>One-time</span>
          </div>
          <span className="an-split-val">{formatINR(snapshot.onetimeAmount, { privacy })}</span>
          <span className="an-split-note">{snapshot.onetimeNote}</span>
        </article>
      </section>

      {/* Existing Tools & Metrics (kept below without removal) */}
      <section className="hub-grid" aria-label="All tools and views">
        {ANALYTICS_HUB.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className="hub-tile"
              onClick={() => setRoute(item.id)}
            >
              <span className="hub-tile-icon">
                <Icon size={17} strokeWidth={2.1} />
              </span>
              <span style={{ minWidth: 0 }}>
                <div className="hub-tile-title">{item.title}</div>
                <div className="hub-tile-sub">{item.sub}</div>
              </span>
            </button>
          );
        })}
      </section>

      {/* Regret Insights */}
      <section className="card stack">
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="card-title">Worth it? regret insights</h2>
            <p className="card-desc">Across {regret.ratedCount} rated expenses</p>
          </div>
        </div>
        <div className="kpi-grid-2">
          <div className="card card-compact" style={{ background: 'var(--surface-2)' }}>
            <div className="kpi-label">Regret rate</div>
            <div className="kpi-value">{Math.round(regret.regretRate * 100)}%</div>
            <div className="kpi-meta">{regret.regretCount} of {regret.ratedCount}</div>
          </div>
          <div className="card card-compact" style={{ background: 'var(--surface-2)' }}>
            <div className="kpi-label">Regretted spend</div>
            <div className="kpi-value text-err">{formatINR(regret.regrettedSpend, { privacy })}</div>
          </div>
        </div>
        {regret.categories.length > 0 && (
          <div className="stack">
            {regret.categories.map((c) => {
              const total = c.totalRated || 1;
              return (
                <div key={c.categoryName} className="stack-sm">
                  <div className="row-between" style={{ fontSize: 13.5 }}>
                    <strong>{c.categoryName}</strong>
                    <span className="text-muted num">
                      {c.regretCount} of {c.totalRated} regretted · {formatINR(c.regretAmount, { privacy })}
                    </span>
                  </div>
                  <div style={{ display: 'flex', height: 10, borderRadius: 999, overflow: 'hidden', background: 'var(--surface-3)' }}>
                    <div style={{ width: `${(c.worthItCount / total) * 100}%`, background: 'var(--ok)' }} />
                    <div style={{ width: `${(c.mehCount / total) * 100}%`, background: 'var(--warn)' }} />
                    <div style={{ width: `${(c.regretCount / total) * 100}%`, background: 'var(--err)' }} />
                  </div>
                </div>
              );
            })}
            <p className="text-muted" style={{ fontSize: 12.5 }}>
              Cut the categories with the longest red bar first.
            </p>
          </div>
        )}
      </section>

      {/* Lifestyle Creep */}
      <section className="card stack">
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div>
            <h2 className="card-title">Lifestyle creep alarm</h2>
            <p className="card-desc">
              {formatMonthShort(creep.recentStartMonth)}–{formatMonthShort(creep.recentEndMonth)} vs{' '}
              {formatMonthShort(creep.earlierStartMonth)}–{formatMonthShort(creep.earlierEndMonth)}
            </p>
          </div>
          <div className="seg-group">
            {([3, 6, 12] as const).map((w) => (
              <button
                key={w}
                className={`seg-btn ${settings.creepWindowMonths === w ? 'active' : ''}`}
                onClick={() => updateSettings({ creepWindowMonths: w })}
              >
                {w} mo
              </button>
            ))}
          </div>
        </div>

        {!creep.enoughHistory ? (
          <div className="banner banner-info">
            Not enough history before {formatMonth(creep.earlierEndMonth)} for this comparison. Try a shorter window.
          </div>
        ) : (
          <>
            <div className="kpi-grid-3">
              <div className="card card-compact" style={{ background: 'var(--surface-2)' }}>
                <div className="kpi-label">Income growth</div>
                <div className="kpi-value">
                  {creep.incomeGrowth !== null
                    ? `${creep.incomeGrowth >= 0 ? '+' : ''}${Math.round(creep.incomeGrowth * 100)}%`
                    : '—'}
                </div>
                <div className="kpi-meta">{formatINR(creep.incomeRecentAvg, { privacy })}/mo recent</div>
              </div>
              <div className="card card-compact" style={{ background: 'var(--surface-2)' }}>
                <div className="kpi-label">Spending growth</div>
                <div
                  className={`kpi-value ${
                    (creep.spendGrowth ?? 0) > (creep.incomeGrowth ?? 0) ? 'text-err' : 'text-ok'
                  }`}
                >
                  {creep.spendGrowth !== null
                    ? `${creep.spendGrowth >= 0 ? '+' : ''}${Math.round(creep.spendGrowth * 100)}%`
                    : '—'}
                </div>
                <div className="kpi-meta">{formatINR(creep.spendRecentAvg, { privacy })}/mo recent</div>
              </div>
              <div className="card card-compact" style={{ background: 'var(--surface-2)' }}>
                <div className="kpi-label">Verdict</div>
                <div style={{ fontWeight: 600, fontSize: 14.5, marginTop: 8 }}>
                  {(creep.spendGrowth ?? 0) > (creep.incomeGrowth ?? 0)
                    ? 'Spending is growing faster than income.'
                    : 'Spending is growing slower than income. No creep overall.'}
                </div>
              </div>
            </div>

            {creep.creeping.length > 0 && (
              <div className="stack">
                {creep.creeping.map((c) => (
                  <div key={c.categoryName} className="list-row" style={{ flexWrap: 'wrap' }}>
                    <div className="row-main">
                      <div className="row-title">
                        {c.categoryName}{' '}
                        {c.isNew
                          ? `— new: ${formatINR(c.recentAvg, { privacy })}/mo`
                          : `grew +${Math.round((c.growth ?? 0) * 100)}% while income grew ${creep.incomeGrowth !== null ? `${creep.incomeGrowth >= 0 ? '+' : ''}${Math.round(creep.incomeGrowth * 100)}%` : '0%'}`}
                      </div>
                      <div className="row-sub num">
                        {formatINR(c.earlierAvg, { privacy })} → {formatINR(c.recentAvg, { privacy })}/mo (+{formatINR(c.extra, { privacy })}/month)
                      </div>
                    </div>
                    <button
                      className="btn btn-sm"
                      onClick={() =>
                        updateSettings({
                          creepIgnoredCategories: [...settings.creepIgnoredCategories, c.categoryName],
                        })
                      }
                    >
                      Ignore
                    </button>
                  </div>
                ))}
                <div className="banner banner-warn">
                  Together these add <strong>{formatINR(creep.totalExtraPerMonth, { privacy })}</strong> a month, or{' '}
                  <strong>{formatINR(creep.totalExtraPerMonth * 12, { privacy })}</strong> a year.
                </div>
              </div>
            )}

            {creep.comingDown.length > 0 && (
              <div className="stack-sm">
                <div className="kpi-label">Coming down</div>
                <div className="row-wrap">
                  {creep.comingDown.map((c) => (
                    <span key={c.categoryName} className="badge badge-ok">
                      {c.categoryName}: {formatINR(c.extra, { privacy })}/mo
                    </span>
                  ))}
                </div>
              </div>
            )}

            <p className="text-muted" style={{ fontSize: 12.5 }}>
              Rule: flagged when recent ≥ {formatINR(500)}/mo, extra ≥ {formatINR(300)}/mo, and growth is ≥ 10 pp faster than income (or new).
              {creep.excludedBillCategories.length > 0
                ? ` Left out as periodic bills: ${creep.excludedBillCategories.join(', ')}.`
                : ''}
            </p>
            {settings.creepIgnoredCategories.length > 0 && (
              <div className="row-wrap">
                <span className="text-muted" style={{ fontSize: 12.5 }}>Ignored:</span>
                {settings.creepIgnoredCategories.map((cat) => (
                  <button
                    key={cat}
                    className="chip"
                    onClick={() =>
                      updateSettings({
                        creepIgnoredCategories: settings.creepIgnoredCategories.filter((x) => x !== cat),
                      })
                    }
                  >
                    {cat} ×
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {/* Savings rate */}
      <section className="card stack">
        <div className="row-between">
          <div>
            <h2 className="card-title">Savings rate</h2>
            <p className="card-desc">(income − expense) ÷ income · investments count as saved</p>
          </div>
          <button className="btn btn-sm btn-ghost" onClick={() => setShowRateTable((v) => !v)}>
            <Table2 size={14} /> {showRateTable ? 'Hide table' : 'Show figures'}
          </button>
        </div>
        <div className="kpi-grid-4">
          <div className="card card-compact" style={{ background: 'var(--surface-2)' }}>
            <div className="kpi-label">{formatMonthShort(selectedMonth)}</div>
            <div className="kpi-value">{selectedRate.toFixed(1)}%</div>
          </div>
          <div className="card card-compact" style={{ background: 'var(--surface-2)' }}>
            <div className="kpi-label">Window average</div>
            <div className="kpi-value">{windowAvgRate.toFixed(1)}%</div>
          </div>
          <div className="card card-compact" style={{ background: 'var(--surface-2)' }}>
            <div className="kpi-label">Best month</div>
            <div className="kpi-value text-ok">{bestMonth ? `${bestMonth.rate.toFixed(1)}%` : '—'}</div>
            <div className="kpi-meta">{bestMonth ? formatMonthShort(bestMonth.month) : ''}</div>
          </div>
          <div className="card card-compact" style={{ background: 'var(--surface-2)' }}>
            <div className="kpi-label">Weakest month</div>
            <div className="kpi-value text-err">{worstMonth ? `${worstMonth.rate.toFixed(1)}%` : '—'}</div>
            <div className="kpi-meta">{worstMonth ? formatMonthShort(worstMonth.month) : ''}</div>
          </div>
        </div>
        <div style={{ width: '100%', height: 220 }}>
          <ResponsiveContainer>
            <LineChart data={rateSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
              <YAxis unit="%" tick={{ fontSize: 11, fill: 'var(--muted)' }} width={46} />
              <Tooltip formatter={(v) => `${v}%`} />
              <Line type="monotone" dataKey="rate" stroke="var(--accent)" strokeWidth={2.5} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        {showRateTable && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Month</th><th className="right">Rate</th><th className="right">Kept</th></tr>
              </thead>
              <tbody>
                {[...rateSeries].reverse().map((r) => (
                  <tr key={r.month}>
                    <td>{formatMonthShort(r.month)}</td>
                    <td className="right num">{r.rate.toFixed(1)}%</td>
                    <td className="right num">{formatINR(r.kept, { privacy })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

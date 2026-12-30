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
  ChevronLeft,
  ChevronRight,
  Table2,
} from 'lucide-react';
import type { AppData } from './types';
import { useUIStore } from '../store/uiStore';
import { formatINR, formatMonthShort, round2 } from '../lib/format';
import { computeMonthlyTotals } from '../lib/ledger';
import { computeRegretInsights } from '../lib/worth';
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
  const monthIdx = windowMonths.indexOf(selectedMonth);
  const canPrevMonth = monthIdx > 0;
  const canNextMonth = monthIdx >= 0 && monthIdx < windowMonths.length - 1;
  const privacy = settings.privacyMode;
  const [range, setRange] = useState<AnalyticsRange>('1m');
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

  const regret = useMemo(() => {
    const monthSet = new Set(snapshot.months);
    const filtered = transactions.filter((tx) => monthSet.has(tx.date.slice(0, 7)));
    return computeRegretInsights(
      filtered,
      hourlyRate,
      retirementPlan.preRetirementReturn,
      yearsToRetirement
    );
  }, [transactions, snapshot.months, hourlyRate, retirementPlan.preRetirementReturn, yearsToRetirement]);

  const monthlyTotals = useMemo(
    () =>
      computeMonthlyTotals(
        transactions,
        snapshot.months[0],
        snapshot.months[snapshot.months.length - 1]
      ),
    [transactions, snapshot.months]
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

      {/* Regret Insights */}
      {(() => {
        const badCats = regret.categories
          .filter((c) => c.regretCount > 0)
          .sort((a, b) => b.regretAmount - a.regretAmount);
        const goodCats = regret.categories.filter(
          (c) => c.regretCount === 0 && c.totalRated > 0
        );
        const topCat = badCats[0];
        const ratePct = Math.round(regret.regretRate * 100);
        return (
          <section className="card stack regret-card">
            <div>
              <h2 className="regret-title">Worth it? regret insights</h2>
              <div className="regret-muted">
                {regret.ratedCount} rated expenses ·{' '}
                {snapshot.months.length === 1
                  ? formatMonthShort(snapshot.months[0])
                  : `${formatMonthShort(snapshot.months[0])}–${formatMonthShort(snapshot.months[snapshot.months.length - 1])}`}
              </div>
            </div>
            <div className="regret-hero">
              <div className="regret-muted">Regretted spend</div>
              <div className="regret-hero-amount">
                {formatINR(regret.regrettedSpend, { privacy })}
              </div>
              <div>
                <b>
                  {regret.regretCount} of {regret.ratedCount} expenses ({ratePct}%)
                </b>
              </div>
              {topCat && regret.regrettedSpend > 0 && (
                <div>
                  <b>
                    {topCat.categoryName} is{' '}
                    {Math.round((topCat.regretAmount / regret.regrettedSpend) * 100)}%
                  </b>{' '}
                  of it: {formatINR(topCat.regretAmount, { privacy })}
                </div>
              )}
            </div>
            {regret.ratedCount > 0 && (
              <div className="regret-legend">
                <span className="regret-legend-item">
                  <i className="regret-legend-dot worth" />
                  Worth it
                </span>
                <span className="regret-legend-item">
                  <i className="regret-legend-dot unsure" />
                  Unsure
                </span>
                <span className="regret-legend-item">
                  <i className="regret-legend-dot regret" />
                  Regret
                </span>
              </div>
            )}
            {badCats.map((c) => (
              <div key={c.categoryName}>
                <div className="regret-row-top">
                  <span>{c.categoryName}</span>
                  <span className="regret-row-amt">
                    {formatINR(c.regretAmount, { privacy })}
                  </span>
                </div>
                <div className="regret-muted regret-row-sub">
                  {c.regretCount} of {c.totalRated} regretted
                  {c.regretCount > 1
                    ? ` · ${formatINR(c.regretAmount / c.regretCount, { privacy })} per regret`
                    : ''}
                </div>
                <div
                  className="regret-bar"
                  role="img"
                  aria-label={`${c.worthItCount} worth it, ${c.mehCount} unsure, ${c.regretCount} regretted`}
                >
                  {c.worthItCount > 0 && (
                    <span className="regret-seg worth" style={{ flex: c.worthItCount }} />
                  )}
                  {c.mehCount > 0 && (
                    <span className="regret-seg unsure" style={{ flex: c.mehCount }} />
                  )}
                  {c.regretCount > 0 && (
                    <span className="regret-seg regret" style={{ flex: c.regretCount }} />
                  )}
                </div>
              </div>
            ))}
            {goodCats.length > 0 && (
              <div className="regret-clean">
                <strong className="regret-clean-title">
                  ✓ No regrets in {goodCats.length}{' '}
                  {goodCats.length === 1 ? 'category' : 'categories'}
                </strong>
                <div className="regret-muted">
                  {goodCats.map((c) => `${c.categoryName} ${c.totalRated}`).join(' · ')}
                </div>
              </div>
            )}
          </section>
        );
      })()}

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

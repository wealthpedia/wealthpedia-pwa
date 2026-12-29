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
  Clock,
  Droplets,
  Flame,
  Handshake,
  Landmark,
  Repeat,
  Sun,
  Table2,
  Target,
  TrendingUp,
} from 'lucide-react';
import type { AppData } from './types';
import type { RouteId } from '../types';
import { useUIStore } from '../store/uiStore';
import { updateSettings } from '../db';
import { addMonthsToMonth, formatINR, formatINRShort, formatMonth, formatMonthShort, round2 } from '../lib/format';
import { computeMonthlyTotals } from '../lib/ledger';
import { computeFutureValue, computeRegretInsights, formatLifeHours } from '../lib/worth';
import { computeLifestyleCreep } from '../lib/creep';

const ANALYTICS_HUB: { id: RouteId; title: string; sub: string; icon: typeof Award }[] = [
  { id: 'monthly-score', title: 'Monthly score', sub: 'Habit breakdown', icon: Award },
  { id: 'weekly-review', title: 'Weekly review', sub: '60-sec check-in', icon: Sun },
  { id: 'streaks', title: 'Streaks', sub: 'Daily heatmap', icon: Flame },
  { id: 'ledger', title: 'Ledger', sub: 'All entries', icon: BookOpen },
  { id: 'small-leaks', title: 'Small leaks', sub: 'Micro spends', icon: Droplets },
  { id: 'cooling-off', title: 'Cooling-off', sub: 'Parked buys', icon: Clock },
  { id: 'calendar', title: 'Money calendar', sub: 'Bills & SIPs', icon: CalendarClock },
  { id: 'goals', title: 'Savings goals', sub: 'Targets', icon: Target },
  { id: 'promises', title: 'Promises', sub: 'Habit rules', icon: Handshake },
  { id: 'round-up', title: 'Round Up', sub: 'Spare change', icon: Repeat },
  { id: 'net-worth', title: 'Net worth', sub: 'Assets & debt', icon: TrendingUp },
  { id: 'retirement', title: 'Retirement', sub: 'Corpus plan', icon: Landmark },
  { id: 'health-score', title: 'Health score', sub: 'Overall fitness', icon: Activity },
];

export function InsightsPage({ data }: { data: AppData }) {
  const {
    windowMonths,
    currentMonth,
    transactions,
    calendarItems,
    settings,
    usualIncome,
    hourlyRate,
    yearsToRetirement,
    retireYear,
    retirementPlan,
  } = data;
  const { selectedMonth } = useUIStore();
  const setRoute = useUIStore((s) => s.setRoute);
  const privacy = settings.privacyMode;
  const [showRateTable, setShowRateTable] = useState(false);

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

  const prevMonth = addMonthsToMonth(selectedMonth, -1);
  const computeSplit = (key: 'head' | 'segment') => {
    const cur = new Map<string, number>();
    const prev = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type !== 'Expense') continue;
      const m = tx.date.slice(0, 7);
      if (m !== selectedMonth && m !== prevMonth) continue;
      const raw = tx[key] as string;
      const label =
        key === 'head'
          ? !raw || raw === 'none' || raw === '-' || raw === '0'
            ? 'Unassigned'
            : raw
          : raw;
      const map = m === selectedMonth ? cur : prev;
      map.set(label, (map.get(label) ?? 0) + tx.amount);
    }
    const labels = [...new Set([...cur.keys(), ...prev.keys()])];
    return labels.map((label) => ({
      label,
      current: round2(cur.get(label) ?? 0),
      previous: round2(prev.get(label) ?? 0),
    }));
  };

  const headSplit = computeSplit('head');
  const segSplit = computeSplit('segment');
  const maxHead = Math.max(1, ...headSplit.flatMap((x) => [x.current, x.previous]));
  const maxSeg = Math.max(1, ...segSplit.flatMap((x) => [x.current, x.previous]));

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="section-head-row" style={{ paddingTop: 2 }}>
        <h1 className="section-head-title" style={{ fontSize: 20 }}>Analytics</h1>
        <span className="section-head-count">{formatMonth(selectedMonth)}</span>
      </div>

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
        <div className="kpi-grid-4">
          <div className="card card-compact" style={{ background: 'var(--surface-2)' }}>
            <div className="kpi-label">Regret rate</div>
            <div className="kpi-value">{Math.round(regret.regretRate * 100)}%</div>
            <div className="kpi-meta">{regret.regretCount} of {regret.ratedCount}</div>
          </div>
          <div className="card card-compact" style={{ background: 'var(--surface-2)' }}>
            <div className="kpi-label">Regretted spend</div>
            <div className="kpi-value text-err">{formatINR(regret.regrettedSpend, { privacy })}</div>
          </div>
          <div className="card card-compact" style={{ background: 'var(--surface-2)' }}>
            <div className="kpi-label">Work hours lost</div>
            <div className="kpi-value">{formatLifeHours(regret.regrettedSpend, hourlyRate)}</div>
          </div>
          <div className="card card-compact" style={{ background: 'var(--surface-2)' }}>
            <div className="kpi-label">By {retireYear} if invested</div>
            <div className="kpi-value text-info">{formatINRShort(regret.futureValueLost, privacy)}</div>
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
        <div className="divider" />
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <span className="text-muted" style={{ fontSize: 13 }}>
            Your hour is worth <strong>{formatINR(hourlyRate, { privacy })}</strong> (
            {formatINR(usualIncome, { privacy })} usual monthly income ÷ {settings.workHoursPerMonth} hrs).
            Future value uses {Math.round(retirementPlan.preRetirementReturn * 100)}% a year for {yearsToRetirement} years.
          </span>
          <label className="row-wrap" style={{ fontSize: 13 }}>
            <span>Work hrs/mo:</span>
            <input
              className="input num"
              type="number"
              min={20}
              max={400}
              style={{ width: 90, minHeight: 36 }}
              value={settings.workHoursPerMonth}
              onChange={(e) => {
                const v = Math.min(400, Math.max(20, Number(e.target.value) || 176));
                updateSettings({ workHoursPerMonth: v });
              }}
            />
          </label>
        </div>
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
                  <strong>{formatINR(creep.totalExtraPerMonth * 12, { privacy })}</strong> a year, which would be{' '}
                  <strong>
                    {formatINRShort(
                      computeFutureValue(
                        creep.totalExtraPerMonth * 12,
                        retirementPlan.preRetirementReturn,
                        yearsToRetirement
                      ),
                      privacy
                    )}
                  </strong>{' '}
                  by {retireYear} if invested instead.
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
              Rule: flagged when recent ≥ ₹500/mo, extra ≥ ₹300/mo, and growth is ≥ 10 pp faster than income (or new).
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

      {/* Need/Want/Saving & Fixed/Variable splits */}
      <div className="grid-2">
        <div className="card stack">
          <div className="card-title">Need, want or saving</div>
          {headSplit.map((h) => (
            <div key={h.label} className="stack-sm">
              <div className="row-between" style={{ fontSize: 13.5 }}>
                <strong>{h.label}</strong>
                <span className="num text-muted">
                  {formatINR(h.current, { privacy })} (prev {formatINR(h.previous, { privacy })})
                </span>
              </div>
              <div className="meter-track">
                <div className="meter-fill" style={{ width: `${(h.current / maxHead) * 100}%` }} />
              </div>
              <div className="meter-track" style={{ height: 5, opacity: 0.6 }}>
                <div className="meter-fill info" style={{ width: `${(h.previous / maxHead) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>

        <div className="card stack">
          <div className="card-title">Fixed or variable</div>
          {segSplit.map((s) => (
            <div key={s.label} className="stack-sm">
              <div className="row-between" style={{ fontSize: 13.5 }}>
                <strong>{s.label}</strong>
                <span className="num text-muted">
                  {formatINR(s.current, { privacy })} (prev {formatINR(s.previous, { privacy })})
                </span>
              </div>
              <div className="meter-track">
                <div className="meter-fill ok" style={{ width: `${(s.current / maxSeg) * 100}%` }} />
              </div>
              <div className="meter-track" style={{ height: 5, opacity: 0.6 }}>
                <div className="meter-fill info" style={{ width: `${(s.previous / maxSeg) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

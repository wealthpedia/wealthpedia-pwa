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
import { ChevronLeft, ChevronRight, Table2 } from 'lucide-react';
import type { AppData } from './types';
import { useUIStore } from '../store/uiStore';
import { formatINR, formatMonth, formatMonthShort, mean } from '../lib/format';
import { computeMoneyScore } from '../lib/score';
import { ScoreRing } from '../components/ScoreRing';

export function MonthlyScorePage({ data }: { data: AppData }) {
  const { windowMonths, currentMonth, transactions, settings, today } = data;
  const { selectedMonth: globalSelectedMonth } = useUIStore();
  const defaultScoreMonth =
    globalSelectedMonth === currentMonth && windowMonths.length >= 2
      ? windowMonths[windowMonths.length - 2]
      : globalSelectedMonth;
  const [selectedMonth, setSelectedMonth] = useState(defaultScoreMonth);
  const [showTable, setShowTable] = useState(false);
  const privacy = settings.privacyMode;

  const scores = useMemo(
    () =>
      windowMonths.map((m) =>
        computeMoneyScore(m, transactions, currentMonth, today)
      ),
    [windowMonths, transactions, currentMonth, today]
  );

  const idx = scores.findIndex((s) => s.month === selectedMonth);
  const current = scores[idx >= 0 ? idx : scores.length - 1];
  const prev = idx > 0 ? scores[idx - 1] : null;
  const validCompleted = scores.filter((s) => !s.isCurrent && !s.insufficientData);
  const fullAvg =
    validCompleted.length > 0
      ? Math.round(mean(validCompleted.map((s) => s.total)))
      : 0;
  const delta =
    prev && !current.insufficientData && !prev.insufficientData
      ? current.total - prev.total
      : null;

  const monthIdx = windowMonths.indexOf(selectedMonth);
  const canPrevMonth = monthIdx > 0;
  const canNextMonth = monthIdx >= 0 && monthIdx < windowMonths.length - 1;

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Money score</h1>
          <p className="page-subtitle">
            0–100 transaction-driven score across 5 behavioral pillars (no manual budgets).
          </p>
        </div>
      </div>

      <div className="card stack-sm">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 22 }}>
          <ScoreRing
            value={current.total}
            size={116}
            strokeWidth={10}
            label="Money score (Momentum)"
            color="var(--accent)"
          />
          <div className="stack-sm" style={{ flex: 1, minWidth: 160, alignItems: 'flex-start', textAlign: 'left' }}>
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
              <span className="an-month-label" style={{ margin: 0 }}>{formatMonth(selectedMonth)}</span>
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
            <div className="row-wrap">
              <span style={{ fontSize: 22, fontWeight: 700 }}>
                {current.insufficientData ? 'Building your Money Score' : current.band}
              </span>
              {current.isCurrent && (
                <span className="badge badge-info">
                  Day {current.elapsedDays} of {current.totalDays}
                </span>
              )}
              {current.provisional && !current.insufficientData && (
                <span className="badge badge-warn">Provisional</span>
              )}
            </div>
            <div className="text-muted" style={{ fontSize: 14 }}>
              {delta !== null && prev ? (
                <span className={delta >= 0 ? 'text-ok' : 'text-err'}>
                  {delta >= 0 ? `▲ +${delta}` : `▼ ${delta}`} vs {formatMonthShort(prev.month)}
                </span>
              ) : (
                'First comparable month'
              )}
              {fullAvg > 0 && (
                <>
                  {' '}
                  · Completed-month avg: <strong>{fullAvg}</strong>
                </>
              )}
            </div>
          </div>
        </div>
        <p className="text-muted" style={{ fontSize: 13.5, marginTop: 4 }}>
          {current.mainDriver}
        </p>
      </div>

      <div className="stack" style={{ gap: 12 }}>
        {current.pillars.map((p) => {
          const prevPillar = prev?.pillars.find((x) => x.key === p.key);
          const pd =
            p.available && prevPillar?.available
              ? Math.round(p.points - prevPillar.points)
              : null;
          const pct = p.available && p.max > 0 ? (p.points / p.max) * 100 : 0;
          return (
            <div key={p.key} className="card stack-sm">
              <div className="row-between">
                <div className="row-wrap" style={{ gap: 8 }}>
                  <div className="card-title">{p.label}</div>
                  {!p.available && (
                    <span className="badge badge-warn">Not enough data</span>
                  )}
                  {p.available && p.provisional && (
                    <span className="badge badge-info">Provisional</span>
                  )}
                </div>
                <div className="num" style={{ fontWeight: 700 }}>
                  {p.available ? `${Math.round(p.points)} / ${p.max}` : `— / ${p.max}`}{' '}
                  {pd !== null && (
                    <span
                      className={pd >= 0 ? 'text-ok' : 'text-err'}
                      style={{ fontSize: 12.5 }}
                    >
                      ({pd >= 0 ? `+${pd}` : pd})
                    </span>
                  )}
                </div>
              </div>
              <div className="meter-track">
                <div
                  className="meter-fill"
                  style={{
                    width: `${Math.min(100, Math.max(0, pct))}%`,
                    background: 'var(--accent)',
                  }}
                />
              </div>
              <div className="stack" style={{ gap: 6, marginTop: 4 }}>
                {p.subMeasures.map((sub) => (
                  <div
                    key={sub.key}
                    className="row-between"
                    style={{ alignItems: 'flex-start', gap: 12 }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{sub.label}</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>
                        {sub.explanation}
                      </div>
                    </div>
                    <div
                      className="num"
                      style={{
                        fontSize: 12.5,
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        color: sub.available ? undefined : 'var(--muted)',
                      }}
                    >
                      {sub.available
                        ? `${sub.points.toFixed(1)} / ${sub.max}`
                        : `— / ${sub.max}`}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {current.categoryBenchmarks.length > 0 && (
        <div className="card stack-sm">
          <div className="row-between">
            <div>
              <div className="card-title">Category benchmarks</div>
              <div className="card-desc">
                Prorated from the previous 3 completed months (no manual limits).
              </div>
            </div>
            <span className="badge badge-info">
              Day {current.elapsedDays}/{current.totalDays}
            </span>
          </div>
          <div className="table-wrap" style={{ marginTop: 6 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th className="right">Actual</th>
                  <th className="right">Expected</th>
                  <th className="right">Status</th>
                </tr>
              </thead>
              <tbody>
                {current.categoryBenchmarks.slice(0, 12).map((b) => (
                  <tr key={b.categoryName}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{b.categoryName}</div>
                      {b.status !== 'insufficient_history' && (
                        <div className="text-muted" style={{ fontSize: 11.5 }}>
                          3-mo avg {formatINR(b.avg3Month, { privacy })}/mo
                        </div>
                      )}
                    </td>
                    <td className="right num">
                      {formatINR(b.actualToDate, { privacy })}
                    </td>
                    <td className="right num">
                      {b.status === 'insufficient_history'
                        ? '—'
                        : formatINR(b.expectedToDate, { privacy })}
                    </td>
                    <td className="right">
                      {b.status === 'insufficient_history' ? (
                        <span className="badge">Needs 3 mo</span>
                      ) : (
                        <span
                          className={`badge ${
                            b.status === 'on_track'
                              ? 'badge-ok'
                              : b.status === 'watch'
                                ? 'badge-warn'
                                : 'badge-err'
                          }`}
                        >
                          {b.status === 'on_track'
                            ? 'On pace'
                            : b.status === 'watch'
                              ? 'Watch'
                              : 'Over'}{' '}
                          {b.variancePct !== null
                            ? `(${b.variancePct >= 0 ? '+' : ''}${b.variancePct.toFixed(0)}%)`
                            : ''}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <div className="card-title">13-month score trend</div>
          <button
            className="btn btn-sm btn-ghost"
            onClick={() => setShowTable((v) => !v)}
          >
            <Table2 size={14} /> {showTable ? 'Hide table' : 'Show figures'}
          </button>
        </div>
        <div style={{ width: '100%', height: 220 }}>
          <ResponsiveContainer>
            <LineChart
              data={scores.map((s) => ({ ...s, label: formatMonthShort(s.month) }))}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
              <YAxis
                domain={[0, 100]}
                tick={{ fontSize: 11, fill: 'var(--muted)' }}
                width={36}
              />
              <Tooltip />
              <Line
                type="monotone"
                dataKey="total"
                name="Money score"
                stroke="var(--accent)"
                strokeWidth={2.5}
                dot={{ r: 3 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        {showTable && (
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Month</th>
                  <th className="right">Score</th>
                  <th>Band</th>
                </tr>
              </thead>
              <tbody>
                {[...scores].reverse().map((s) => (
                  <tr key={s.month}>
                    <td>{formatMonthShort(s.month)}</td>
                    <td className="right num">
                      <strong>{s.insufficientData ? '—' : s.total}</strong>
                    </td>
                    <td>
                      {s.insufficientData
                        ? 'Building'
                        : `${s.band}${s.provisional ? ' (provisional)' : ''}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card stack-sm">
        <div className="card-title">How Money score is calculated</div>
        <p className="text-muted" style={{ fontSize: 13.5, lineHeight: 1.6 }}>
          • <strong>Monthly finality:</strong> Each month is scored strictly from its own actual
          transactions. The Dashboard defaults to the latest completed month; selecting the current
          month shows an in-progress preview.<br />
          • <strong>Savings efficiency (30 pts):</strong> Income retained after expenses.<br />
          • <strong>Spending discipline (25 pts):</strong> 3-mo category pace (15, lump-sum bills
          checked vs full monthly avg) &amp; spending trend vs income (10, rolling 30d vs prior 30d).<br />
          • <strong>Investment discipline (25 pts):</strong> Investment rate (10) &amp; monthly
          consistency across completed months (15).<br />
          • <strong>Income consistency (10 pts):</strong> Stability (CV) across completed months.<br />
          • <strong>Financial consistency (10 pts):</strong> Repeated positive savings across
          completed months.<br />
          • Missing data is normalized over available pillars and labeled provisional — never
          treated as zero or full marks.
        </p>
      </div>
    </div>
  );
}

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
import { Table2 } from 'lucide-react';
import type { AppData } from './types';
import { useUIStore } from '../store/uiStore';
import { formatMonth, formatMonthShort, mean } from '../lib/format';
import { computeRetirementPlan } from '../lib/retirement';
import { computeMonthlyScore } from '../lib/score';
import { ScoreRing } from '../components/ScoreRing';

export function MonthlyScorePage({ data }: { data: AppData }) {
  const { windowMonths, currentMonth, transactions, netWorthSnapshots, retirementPlan, today } = data;
  const { selectedMonth, setSelectedMonth } = useUIStore();
  const [showTable, setShowTable] = useState(false);

  const ret = useMemo(
    () => computeRetirementPlan(retirementPlan, transactions, currentMonth, today),
    [retirementPlan, transactions, currentMonth, today]
  );

  const scores = useMemo(
    () =>
      windowMonths.map((m) =>
        computeMonthlyScore(m, transactions, netWorthSnapshots, ret.monthlyInvestmentRequired, currentMonth)
      ),
    [windowMonths, transactions, netWorthSnapshots, ret.monthlyInvestmentRequired, currentMonth]
  );

  const idx = scores.findIndex((s) => s.month === selectedMonth);
  const current = scores[idx >= 0 ? idx : scores.length - 1];
  const prev = idx > 0 ? scores[idx - 1] : null;
  const fullAvg = Math.round(mean(scores.filter((s) => !s.isCurrent).map((s) => s.total)));
  const delta = prev ? current.total - prev.total : null;

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Monthly score</h1>
          <p className="page-subtitle">0–100 score recalculated live from your ledger and wealth data.</p>
        </div>
        <select
          className="select"
          style={{ width: 'auto' }}
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
        >
          {[...windowMonths].reverse().map((m) => (
            <option key={m} value={m}>{formatMonth(m)}</option>
          ))}
        </select>
      </div>

      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 22 }}>
        <ScoreRing value={current.total} size={116} strokeWidth={10} label="Monthly finance score" />
        <div className="stack-sm">
          <div className="row-wrap">
            <span style={{ fontSize: 22, fontWeight: 700 }}>{current.band}</span>
            {current.isCurrent && <span className="badge badge-info">so far</span>}
          </div>
          <div className="text-muted" style={{ fontSize: 14 }}>
            {delta !== null && prev ? (
              <span className={delta >= 0 ? 'text-ok' : 'text-err'}>
                {delta >= 0 ? `▲ +${delta}` : `▼ ${delta}`} vs {formatMonthShort(prev.month)}
              </span>
            ) : (
              'First month in window'
            )}{' '}
            · Full-month average: <strong>{fullAvg}</strong>
          </div>
        </div>
      </div>

      <div className="grid-2">
        {current.parts.map((p) => {
          const prevPart = prev?.parts.find((x) => x.key === p.key);
          const pd = prevPart ? p.points - prevPart.points : null;
          return (
            <div key={p.key} className="card stack-sm">
              <div className="row-between">
                <div className="card-title">{p.label}</div>
                <div className="num" style={{ fontWeight: 700 }}>
                  {p.points} / {p.max}{' '}
                  {pd !== null && (
                    <span className={pd >= 0 ? 'text-ok' : 'text-err'} style={{ fontSize: 12.5 }}>
                      ({pd >= 0 ? `+${pd}` : pd})
                    </span>
                  )}
                </div>
              </div>
              <div className="meter-track">
                <div
                  className={`meter-fill ${p.points / p.max >= 0.8 ? 'ok' : p.points / p.max >= 0.5 ? 'info' : 'warn'}`}
                  style={{ width: `${(p.points / p.max) * 100}%` }}
                />
              </div>
              <p className="text-muted" style={{ fontSize: 13 }}>{p.explanation}</p>
            </div>
          );
        })}
      </div>

      <div className="card">
        <div className="card-header">
          <div className="card-title">Score trend</div>
          <button className="btn btn-sm btn-ghost" onClick={() => setShowTable((v) => !v)}>
            <Table2 size={14} /> {showTable ? 'Hide table' : 'Show figures'}
          </button>
        </div>
        <div style={{ width: '100%', height: 220 }}>
          <ResponsiveContainer>
            <LineChart data={scores.map((s) => ({ ...s, label: formatMonthShort(s.month) }))}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: 'var(--muted)' }} width={36} />
              <Tooltip />
              <Line type="monotone" dataKey="total" name="Score" stroke="var(--accent)" strokeWidth={2.5} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        {showTable && (
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="table">
              <thead>
                <tr><th>Month</th><th className="right">Score</th><th>Band</th></tr>
              </thead>
              <tbody>
                {[...scores].reverse().map((s) => (
                  <tr key={s.month}>
                    <td>{formatMonthShort(s.month)}</td>
                    <td className="right num"><strong>{s.total}</strong></td>
                    <td>{s.band}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card stack-sm">
        <div className="card-title">How it&apos;s scored</div>
        <p className="text-muted" style={{ fontSize: 13.5 }}>
          • <strong>Savings rate (30 pts):</strong> Full marks at 40%+ of income kept.<br />
          • <strong>Need / Want balance (25 pts):</strong> Full marks when Want expenses are 30% or less of income; 0 at 50%+.<br />
          • <strong>Emergency cover (25 pts):</strong> Full marks at 6 months of expenses in Cash &amp; Bank + FD.<br />
          • <strong>Retirement track (20 pts):</strong> Non-goal investments vs your monthly retirement target.
        </p>
      </div>
    </div>
  );
}

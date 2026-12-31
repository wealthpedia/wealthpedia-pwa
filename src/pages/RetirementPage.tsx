import { useMemo } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AppData } from './types';
import { db } from '../db';
import { computeRetirementPlan } from '../lib/retirement';
import { formatINR, formatINRShort, getCurrencySymbol } from '../lib/format';

export function RetirementPage({ data }: { data: AppData }) {
  const { retirementPlan, transactions, currentMonth, today, settings } = data;
  const privacy = settings.privacyMode;

  const result = useMemo(
    () => computeRetirementPlan(retirementPlan, transactions, currentMonth, today),
    [retirementPlan, transactions, currentMonth, today]
  );

  const update = (patch: Partial<typeof retirementPlan>) =>
    db.retirementPlan.put({ ...retirementPlan, ...patch, id: 'default', updatedAt: Date.now() });

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Retirement plan</h1>
          <p className="page-subtitle">
            {result.yearsToRetirement.toFixed(1)} years to retirement · exact workbook-compatible formulas
          </p>
        </div>
      </div>

      <div className="kpi-grid-4">
        <div className="card card-compact">
          <div className="kpi-label">Corpus required</div>
          <div className="kpi-value">{formatINRShort(result.corpusRequired, privacy)}</div>
          <div className="kpi-meta">{formatINR(result.corpusRequired, { privacy })}</div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Covered by existing</div>
          <div className="kpi-value text-ok">{Math.round(result.coveredPercent)}%</div>
          <div className="kpi-meta">FV: {formatINRShort(result.futureValueExisting, privacy)}</div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Monthly investment needed</div>
          <div className="kpi-value text-info">
            {formatINR(result.monthlyInvestmentRequired, { privacy })}
          </div>
          <div className="kpi-meta">
            {result.surplusOrShortfall >= 0 ? 'Surplus!' : `Shortfall: ${formatINRShort(Math.abs(result.surplusOrShortfall), privacy)}`}
          </div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Monthly expense at retirement</div>
          <div className="kpi-value">{formatINR(result.expenseAfterRetirement, { privacy })}</div>
        </div>
      </div>

      <div className="card stack-sm">
        <div className="row-between">
          <span className="card-title">Future value of existing vs required corpus</span>
          <span className="num text-muted">{Math.round(result.coveredPercent)}%</span>
        </div>
        <div className="meter-track">
          <div className="meter-fill ok" style={{ width: `${result.coveredPercent}%` }} />
        </div>
      </div>

      <div className="card">
        <div className="card-title" style={{ marginBottom: 10 }}>Growth projection to retirement</div>
        <div style={{ width: '100%', height: 250 }}>
          <ResponsiveContainer>
            <LineChart data={result.yearlyProjection}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="year" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
              <YAxis tickFormatter={(v) => formatINRShort(Number(v), privacy)} tick={{ fontSize: 11, fill: 'var(--muted)' }} width={64} />
              <Tooltip formatter={(v) => formatINR(Number(v), { privacy })} />
              <Line type="monotone" dataKey="projected" name="Existing investments FV" stroke="var(--accent)" strokeWidth={2.5} dot={false} />
              <Line type="monotone" dataKey="corpus" name="Required corpus" stroke="var(--err)" strokeWidth={2} strokeDasharray="5 5" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card stack">
        <div className="card-title">Editable assumptions</div>
        <div className="form-grid form-grid-3">
          <div className="field">
            <label>Date of birth</label>
            <input
              className="input"
              type="date"
              value={retirementPlan.dateOfBirth ?? ''}
              onChange={(e) => update({ dateOfBirth: e.target.value || null })}
            />
          </div>
          <div className="field">
            <label>Retirement age</label>
            <input
              className="input num"
              type="number"
              inputMode="numeric"
              min={30}
              max={85}
              value={retirementPlan.retirementAge}
              onChange={(e) => update({ retirementAge: Number(e.target.value) || 58 })}
            />
          </div>
          <div className="field">
            <label>Life expectancy</label>
            <input
              className="input num"
              type="number"
              inputMode="numeric"
              min={50}
              max={105}
              value={retirementPlan.lifeExpectancy}
              onChange={(e) => update({ lifeExpectancy: Number(e.target.value) || 80 })}
            />
          </div>
          <div className="field">
            <label>Existing investment ({getCurrencySymbol()})</label>
            <input
              className="input num"
              type="number"
              inputMode="decimal"
              min={0}
              value={retirementPlan.existingInvestment}
              onChange={(e) => update({ existingInvestment: Number(e.target.value) || 0 })}
            />
          </div>
          <div className="field">
            <label>Inflation (%)</label>
            <input
              className="input num"
              type="number"
              inputMode="decimal"
              step="0.5"
              value={Math.round(retirementPlan.inflation * 1000) / 10}
              onChange={(e) => update({ inflation: (Number(e.target.value) || 0) / 100 })}
            />
          </div>
          <div className="field">
            <label>Pre-retirement return (%)</label>
            <input
              className="input num"
              type="number"
              inputMode="decimal"
              step="0.5"
              value={Math.round(retirementPlan.preRetirementReturn * 1000) / 10}
              onChange={(e) => update({ preRetirementReturn: (Number(e.target.value) || 0) / 100 })}
            />
          </div>
          <div className="field">
            <label>Post-retirement return (%, info only)</label>
            <input
              className="input num"
              type="number"
              inputMode="decimal"
              step="0.5"
              value={Math.round(retirementPlan.postRetirementReturn * 1000) / 10}
              onChange={(e) => update({ postRetirementReturn: (Number(e.target.value) || 0) / 100 })}
            />
          </div>
          <div className="field">
            <label>Monthly expense (blank = auto)</label>
            <input
              className="input num"
              type="number"
              inputMode="decimal"
              placeholder={`Auto (${Math.round(result.currentMonthlyExpense)})`}
              value={retirementPlan.currentMonthlyExpense === 'auto' ? '' : retirementPlan.currentMonthlyExpense}
              onChange={(e) =>
                update({
                  currentMonthlyExpense: e.target.value === '' ? 'auto' : Math.max(0, Number(e.target.value) || 0),
                })
              }
            />
          </div>
        </div>
        <p className="text-muted" style={{ fontSize: 12.5 }}>
          Note: matching the Excel workbook, post-retirement return is displayed as a reference assumption and does not alter the required corpus formula.
        </p>
      </div>
    </div>
  );
}

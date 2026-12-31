import { useMemo } from 'react';
import type { AppData } from './types';
import { db } from '../db';
import { computeHealthScore } from '../lib/health';
import { getCurrencySymbol } from '../lib/format';
import { ScoreRing } from '../components/ScoreRing';

export function HealthScorePage({ data }: { data: AppData }) {
  const { healthProfile, transactions, currentMonth } = data;

  const result = useMemo(
    () => computeHealthScore(healthProfile, transactions, currentMonth),
    [healthProfile, transactions, currentMonth]
  );

  const update = (patch: Partial<typeof healthProfile>) =>
    db.healthProfile.put({ ...healthProfile, ...patch, id: 'default', updatedAt: Date.now() });

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Financial health score</h1>
          <p className="page-subtitle">9 checks (8 scored) totaling 100 points across cash flow and protection.</p>
        </div>
      </div>

      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 22 }}>
        <ScoreRing value={result.total} size={116} strokeWidth={10} label="Financial health score" />
        <div className="stack-sm">
          <div style={{ fontSize: 22, fontWeight: 700 }}>{result.rating}</div>
          <div className="text-muted" style={{ fontSize: 14 }}>
            {result.total} out of 100 points
          </div>
        </div>
      </div>

      {result.topGaps.length > 0 && (
        <div className="card stack-sm">
          <div className="card-title">Most points left on the table</div>
          {result.topGaps.slice(0, 5).map((g) => (
            <div key={g.number} className="list-row">
              <div className="row-main">
                <div className="row-title">{g.question}</div>
                <div className="row-sub">{g.remark}</div>
              </div>
              <span className="badge badge-warn">
                +{g.max - g.score} pts possible
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="card stack">
        <div className="card-title">Your protection &amp; profile answers</div>
        <div className="form-grid form-grid-3">
          <div className="field">
            <label>Emergency fund ({getCurrencySymbol()})</label>
            <input
              className="input num"
              type="number"
              inputMode="decimal"
              min={0}
              value={healthProfile.emergencyFund === 'auto' ? 0 : healthProfile.emergencyFund}
              onChange={(e) => update({ emergencyFund: Number(e.target.value) || 0 })}
            />
          </div>
          <div className="field">
            <label>Life insurance cover ({getCurrencySymbol()})</label>
            <input
              className="input num"
              type="number"
              inputMode="decimal"
              min={0}
              value={healthProfile.lifeCover}
              onChange={(e) => update({ lifeCover: Number(e.target.value) || 0 })}
            />
          </div>
          <div className="field">
            <label>Health insurance cover ({getCurrencySymbol()})</label>
            <input
              className="input num"
              type="number"
              inputMode="decimal"
              min={0}
              value={healthProfile.healthCover}
              onChange={(e) => update({ healthCover: Number(e.target.value) || 0 })}
            />
          </div>
        </div>
        <div className="row-wrap" style={{ gap: 20 }}>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={healthProfile.tracksBudget}
              onChange={(e) => update({ tracksBudget: e.target.checked })}
            />
            <span>Tracks income &amp; expense monthly</span>
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={healthProfile.hasWill}
              onChange={(e) => update({ hasWill: e.target.checked })}
            />
            <span>Will written or family informed</span>
          </label>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Check</th>
                <th className="right">Answer</th>
                <th className="right">Ratio</th>
                <th className="right">Score</th>
              </tr>
            </thead>
            <tbody>
              {result.items.map((it) => (
                <tr key={it.number}>
                  <td className="text-muted">{it.number}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{it.question}</div>
                    <div className="text-muted" style={{ fontSize: 12 }}>{it.remark}</div>
                  </td>
                  <td className="right num">{it.answer}</td>
                  <td className="right num">{it.ratioLabel}</td>
                  <td className="right num">
                    <strong>{it.score}</strong> / {it.max}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

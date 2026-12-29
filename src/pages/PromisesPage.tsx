import { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { AppData } from './types';
import { addTransaction, db } from '../db';
import { evaluatePromise, getPromisePenaltyPrefix } from '../lib/promises';
import { formatINR, formatINRShort, formatMonthShort, getCurrencySymbol, uuid } from '../lib/format';
import { computeFutureValue } from '../lib/worth';
import { useUIStore } from '../store/uiStore';

export function PromisesPage({ data }: { data: AppData }) {
  const { promises, categories, transactions, currentMonth, today, settings, retirementPlan, yearsToRetirement, retireYear } = data;
  const privacy = settings.privacyMode;
  const pushToast = useUIStore((s) => s.pushToast);

  const expCats = categories.filter((c) => c.type === 'Expense' && !c.archived);
  const invCats = categories.filter((c) => c.type === 'Investment' && !c.archived);

  const [watched, setWatched] = useState('All spending');
  const [limit, setLimit] = useState('10000');
  const [penalty, setPenalty] = useState('2000');
  const [investIn, setInvestIn] = useState(invCats[0]?.name ?? 'PPF Account');

  const views = useMemo(
    () => promises.map((p) => evaluatePromise(p, transactions, currentMonth)),
    [promises, transactions, currentMonth]
  );

  const owedTotal = views.reduce((s, v) => s + v.unpaidMonths.length * v.promise.penalty, 0);
  const paidTotal = views.reduce((s, v) => s + v.penaltiesPaidAmount, 0);
  const keptTotal = views.reduce((s, v) => s + v.keptCount, 0);
  const brokenTotal = views.reduce((s, v) => s + v.brokenCount, 0);

  const makePromise = async (e: React.FormEvent) => {
    e.preventDefault();
    const l = Number(limit);
    const pen = Number(penalty);
    if (!(l > 0) || !(pen > 0) || !investIn) return;
    const exists = promises.find((p) => p.watchedCategory === watched);
    const now = Date.now();
    await db.promises.put({
      id: exists?.id ?? uuid(),
      createdAt: exists?.createdAt ?? now,
      updatedAt: now,
      watchedCategory: watched,
      limit: l,
      penalty: pen,
      investInCategory: investIn,
      sinceMonth: exists?.sinceMonth ?? currentMonth,
    });
    pushToast({ text: `Promise saved for ${watched}.`, tone: 'ok' });
  };

  const payPenalty = async (p: typeof promises[number], month: string) => {
    await addTransaction({
      date: today,
      description: getPromisePenaltyPrefix(p.watchedCategory, month),
      amount: p.penalty,
      categoryName: p.investInCategory,
      verdict: null,
      source: 'promise',
    });
    const fv = formatINRShort(
      computeFutureValue(p.penalty, retirementPlan.preRetirementReturn, yearsToRetirement),
      privacy
    );
    pushToast({
      text: `Promise kept. ${formatINR(p.penalty, { privacy })} logged into ${p.investInCategory}. Future you gets ${fv} by ${retireYear}.`,
      tone: 'ok',
    });
  };

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Promises</h1>
          <p className="page-subtitle">
            Set a monthly limit. Break it, and you pay yourself: the penalty goes into an investment and is logged in your Ledger.
          </p>
        </div>
      </div>

      <div className="kpi-grid-4">
        <div className="card card-compact">
          <div className="kpi-label">Owed to future you</div>
          <div className={`kpi-value ${owedTotal > 0 ? 'text-err' : 'text-ok'}`}>
            {formatINR(owedTotal, { privacy })}
          </div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Penalties paid</div>
          <div className="kpi-value text-info">{formatINR(paidTotal, { privacy })}</div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Months kept</div>
          <div className="kpi-value text-ok">{keptTotal}</div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Months broken</div>
          <div className="kpi-value">{brokenTotal}</div>
        </div>
      </div>

      <form className="card stack" onSubmit={makePromise}>
        <div className="card-title">Make a promise</div>
        <div className="form-grid form-grid-2">
          <div className="field">
            <label>Watched category</label>
            <select className="select" value={watched} onChange={(e) => setWatched(e.target.value)}>
              <option value="All spending">All spending</option>
              {expCats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Invest penalty into</label>
            <select className="select" value={investIn} onChange={(e) => setInvestIn(e.target.value)}>
              {invCats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Monthly limit ({getCurrencySymbol()})</label>
            <input className="input num" type="number" min="1" value={limit} onChange={(e) => setLimit(e.target.value)} required />
          </div>
          <div className="field">
            <label>Penalty amount ({getCurrencySymbol()})</label>
            <input className="input num" type="number" min="1" value={penalty} onChange={(e) => setPenalty(e.target.value)} required />
          </div>
        </div>
        <div className="banner banner-info">
          If <strong>{watched}</strong> goes over <strong>{formatINR(Number(limit) || 0, { privacy })}</strong> in a month,
          I&apos;ll put <strong>{formatINR(Number(penalty) || 0, { privacy })}</strong> into <strong>{investIn}</strong>.
        </div>
        <div>
          <button type="submit" className="btn btn-primary">Save promise</button>
        </div>
      </form>

      <div className="stack">
        {views.map((v) => (
          <div key={v.promise.id} className="card stack-sm">
            <div className="row-between">
              <div>
                <div className="card-title">{v.promise.watchedCategory}</div>
                <div className="card-desc">
                  Limit {formatINR(v.promise.limit, { privacy })} · Penalty {formatINR(v.promise.penalty, { privacy })} → {v.promise.investInCategory} · Kept streak: {v.keptStreak} mo
                </div>
              </div>
              <button
                className="icon-btn surface danger"
                aria-label="Delete promise"
                onClick={async () => {
                  if (confirm(`Remove promise on ${v.promise.watchedCategory}?`)) {
                    await db.promises.delete(v.promise.id);
                  }
                }}
              >
                <Trash2 size={15} />
              </button>
            </div>

            <div className="row-between" style={{ fontSize: 13.5 }}>
              <span>This month: <strong className="num">{formatINR(v.currentSpent, { privacy })}</strong></span>
              <span className={v.currentBroken ? 'text-err' : ''}>
                {v.currentBroken
                  ? 'Promise broken'
                  : `${formatINR(v.currentLeft, { privacy })} left before the promise breaks`}
              </span>
            </div>
            <div className="meter-track">
              <div
                className={`meter-fill ${v.currentBroken ? 'err' : v.currentRatio >= 0.8 ? 'warn' : 'ok'}`}
                style={{ width: `${Math.min(100, v.currentRatio * 100)}%` }}
              />
            </div>

            {v.unpaidMonths.length > 0 && (
              <div className="row-wrap" style={{ marginTop: 6 }}>
                {v.unpaidMonths.map((m) => (
                  <button
                    key={m}
                    className="btn btn-sm btn-primary"
                    onClick={() => payPenalty(v.promise, m)}
                  >
                    Pay {formatINR(v.promise.penalty, { privacy })} for {formatMonthShort(m)}
                  </button>
                ))}
              </div>
            )}

            {v.history.length > 0 && (
              <div className="row-wrap" style={{ marginTop: 6 }}>
                {v.history.map((h) => (
                  <span
                    key={h.month}
                    className={`badge ${
                      h.status === 'kept' ? 'badge-ok' : h.status === 'broken-paid' ? 'badge-warn' : 'badge-err'
                    }`}
                  >
                    {formatMonthShort(h.month)}: {h.status === 'kept' ? 'Kept' : h.status === 'broken-paid' ? 'Paid' : 'Unpaid'}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { AppData } from './types';
import { addTransaction, db } from '../db';
import { evaluatePromise, getPromisePenaltyPrefix } from '../lib/promises';
import { formatINR, formatMonthShort, getCurrencySymbol, uuid } from '../lib/format';
import { useUIStore } from '../store/uiStore';

export function PromisesPage({ data }: { data: AppData }) {
  const { promises, categories, transactions, currentMonth, today, settings } = data;
  const privacy = settings.privacyMode;
  const pushToast = useUIStore((s) => s.pushToast);

  const expCats = categories.filter((c) => c.type === 'Expense' && !c.archived);
  const invCats = categories.filter((c) => c.type === 'Investment' && !c.archived);

  const [watched, setWatched] = useState('');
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

  const canSubmit = Boolean(watched) && Number(limit) > 0 && Number(penalty) > 0 && Boolean(investIn);

  const resetForm = () => {
    setWatched('');
    setLimit('10000');
    setPenalty('2000');
    setInvestIn(invCats[0]?.name ?? 'PPF Account');
  };

  const makePromise = async (e: React.FormEvent) => {
    e.preventDefault();
    const l = Number(limit);
    const pen = Number(penalty);
    if (!watched || !(l > 0) || !(pen > 0) || !investIn) return;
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
    setWatched('');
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
    pushToast({
      text: `Promise kept. ${formatINR(p.penalty, { privacy })} logged into ${p.investInCategory}.`,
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
        <div>
          <h2 className="card-title" style={{ fontSize: 18 }}>Make a promise to future you</h2>
          <p className="card-desc" style={{ marginTop: 4 }}>
            If you go over the limit in a month, you pay the penalty into an investment.
          </p>
        </div>

        <div className="field" style={{ maxWidth: 260 }}>
          <label>If my spending on</label>
          <select className="select" value={watched} onChange={(e) => setWatched(e.target.value)} required>
            <option value="">Choose a category...</option>
            <option value="All spending">All spending</option>
            {expCats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
          </select>
        </div>

        <div className="form-grid form-grid-2">
          <div className="field">
            <label>goes over ({getCurrencySymbol()} a month)</label>
            <input className="input num" type="number" inputMode="decimal" min="1" value={limit} onChange={(e) => setLimit(e.target.value)} required />
          </div>
          <div className="field">
            <label>I&apos;ll invest ({getCurrencySymbol()})</label>
            <input className="input num" type="number" inputMode="decimal" min="1" value={penalty} onChange={(e) => setPenalty(e.target.value)} required />
          </div>
        </div>

        <div className="field">
          <label>into</label>
          <select className="select" style={{ maxWidth: 260 }} value={investIn} onChange={(e) => setInvestIn(e.target.value)} required>
            {invCats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
          </select>
          <p className="text-muted" style={{ fontSize: 12, margin: '4px 0 0' }}>
            Your Investment-type categories. To use FD or another option, add it in Categories with Type &quot;Investment&quot;.
          </p>
        </div>

        <div className="row-wrap" style={{ justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" className="btn" onClick={resetForm}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={!canSubmit}>Make the promise</button>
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
                {v.history.slice(0, 6).map((h) => (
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

      <div className="card card-compact stack-sm">
        <div className="card-title" style={{ fontSize: 14 }}>How Promises works</div>
        <p className="text-muted" style={{ fontSize: 12.5, lineHeight: 1.55 }}>
          • Choose a spending category (or <strong>All spending</strong>), set a monthly limit, and
          pick a penalty amount to invest into an Investment-type category.<br />
          • Wealthpedia tracks your spending each month against the limit automatically, starting
          from the month you create the promise.<br />
          • Staying within the limit keeps your promise and grows your <strong>Kept streak</strong>{' '}
          month by month.<br />
          • Going over the limit marks that month as broken. Tap <strong>Pay</strong> to log the
          penalty into your chosen Investment category in the Ledger.
        </p>
      </div>
    </div>
  );
}

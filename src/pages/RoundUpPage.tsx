import { useEffect, useMemo, useState } from 'react';
import type { AppData } from './types';
import { addTransaction, updateSettings } from '../db';
import { computeRoundUpHistory } from '../lib/roundup';
import { addMonthsToMonth, formatINR, formatMonth, getCurrencySymbol } from '../lib/format';
import { useUIStore } from '../store/uiStore';

export function RoundUpPage({ data }: { data: AppData }) {
  const { transactions, categories, settings, currentMonth, today } = data;
  const privacy = settings.privacyMode;
  const pushToast = useUIStore((s) => s.pushToast);

  const [stepDraft, setStepDraft] = useState(String(settings.roundUpStep));
  useEffect(() => {
    setStepDraft(String(settings.roundUpStep));
  }, [settings.roundUpStep]);

  const commitStep = (raw: string) => {
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) {
      updateSettings({ roundUpStep: n });
    } else {
      setStepDraft(String(settings.roundUpStep));
    }
  };

  const invCats = categories.filter((c) => c.type === 'Investment' && !c.archived);

  const history = useMemo(
    () =>
      computeRoundUpHistory(
        transactions,
        settings.roundUpSinceMonth,
        currentMonth,
        settings.roundUpStep,
        settings.roundUpBoost
      ),
    [transactions, settings.roundUpSinceMonth, currentMonth, settings.roundUpStep, settings.roundUpBoost]
  );

  const toggle = async () => {
    const enabling = !settings.roundUpEnabled;
    await updateSettings({
      roundUpEnabled: enabling,
      roundUpSinceMonth: enabling
        ? settings.roundUpSinceMonth ?? addMonthsToMonth(currentMonth, -1)
        : settings.roundUpSinceMonth,
      roundUpCategory: settings.roundUpCategory || invCats[0]?.name || 'PPF Account',
    });
  };

  const sweep = async (month: string, amount: number) => {
    await addTransaction({
      date: today,
      description: `Round-up (${month})`,
      amount,
      categoryName: settings.roundUpCategory,
      verdict: null,
      source: 'roundup',
    });
    pushToast({
      text: `Swept ${formatINR(amount, { privacy })} into ${settings.roundUpCategory}!`,
      tone: 'ok',
    });
  };

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Round Up</h1>
          <p className="page-subtitle">
            Invest spare change up to the next round figure without changing any logged expense amount.
          </p>
        </div>
        <button
          className={`btn ${settings.roundUpEnabled ? '' : 'btn-primary'}`}
          onClick={toggle}
        >
          {settings.roundUpEnabled ? 'Turn off Round Up' : 'Enable Round Up'}
        </button>
      </div>

      <div className="an-split-grid">
        <div className="card card-compact">
          <div className="kpi-label">This month&apos;s jar</div>
          <div className="kpi-value text-info">{formatINR(history.current.boosted, { privacy })}</div>
          <div className="kpi-meta">{history.current.count} round-ups</div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Total swept so far</div>
          <div className="kpi-value text-ok">{formatINR(history.totalSwept, { privacy })}</div>
        </div>
        <div
          className="card card-compact"
          style={{
            gridColumn: '1 / -1',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div className="kpi-label" style={{ margin: 0 }}>Biggest round-up</div>
          <div className="kpi-value" style={{ fontSize: 18, marginTop: 0 }}>
            {formatINR(history.current.biggestSpare, { privacy })}
          </div>
        </div>
      </div>

      <div className="card stack" style={{ gap: 12 }}>
        <div className="an-split-grid" style={{ gap: 10 }}>
          <div className="field">
            <label htmlFor="roundup-step">Round up to nearest</label>
            <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }}>
              <span className="text-muted" style={{ fontSize: 14, fontWeight: 600 }}>
                {getCurrencySymbol()}
              </span>
              <input
                id="roundup-step"
                type="number"
                inputMode="decimal"
                min="0.01"
                step="any"
                className="input num"
                placeholder="e.g. 5"
                value={stepDraft}
                onChange={(e) => {
                  const v = e.target.value;
                  setStepDraft(v);
                  const n = Number(v);
                  if (Number.isFinite(n) && n > 0) {
                    updateSettings({ roundUpStep: n });
                  }
                }}
                onBlur={() => commitStep(stepDraft)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
                }}
              />
            </div>
          </div>
          <div className="field">
            <label>Boost multiplier</label>
            <select
              className="select"
              value={settings.roundUpBoost}
              onChange={(e) => updateSettings({ roundUpBoost: Number(e.target.value) as 1 | 2 | 3 })}
            >
              {[1, 2, 3].map((b) => <option key={b} value={b}>{b}×</option>)}
            </select>
          </div>
        </div>
        <div className="field">
          <label>Sweep into category</label>
          <select
            className="select"
            value={settings.roundUpCategory}
            onChange={(e) => updateSettings({ roundUpCategory: e.target.value })}
          >
            {invCats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
          </select>
        </div>
      </div>

      <div className="card">
        <div className="card-title" style={{ marginBottom: 10 }}>Month by month</div>
        {history.months.map((m) => (
          <div key={m.month} className="list-row" style={{ flexWrap: 'wrap' }}>
            <div className="row-main">
              <div className="row-title">{formatMonth(m.month)}</div>
              <div className="row-sub">
                {formatINR(m.boosted, { privacy })} from {m.count} round-ups ·{' '}
                {m.swept
                  ? `swept ${formatINR(m.sweptAmount, { privacy })}`
                  : m.isCurrent
                    ? 'filling up'
                    : 'not swept yet'}
              </div>
            </div>
            {m.readyToSweep && (
              <button
                className="btn btn-sm btn-primary"
                onClick={() => sweep(m.month, m.boosted)}
              >
                Sweep {formatINR(m.boosted, { privacy })} into {settings.roundUpCategory}
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="card card-compact stack-sm">
        <div className="card-title" style={{ fontSize: 14 }}>How Round Up works</div>
        <p className="text-muted" style={{ fontSize: 12.5, lineHeight: 1.55 }}>
          • Each eligible expense is rounded up virtually to any amount you enter (for example,
          1, 5, 10, or 100 in your currency) without changing the logged expense amount in your
          Ledger.<br />
          • The spare change is multiplied by your <strong>Boost multiplier</strong> (1×, 2×, or 3×)
          to build your monthly jar.<br />
          • Transfers like goals, promises, and previous round-ups are skipped so you never round up
          your own savings.<br />
          • Once a month ends, tap <strong>Sweep</strong> to log the jar total into your chosen
          Investment category.
        </p>
      </div>
    </div>
  );
}

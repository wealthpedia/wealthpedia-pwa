import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Zap } from 'lucide-react';
import type { AppData } from './types';
import { db, updateSettings } from '../db';
import { computeSmallLeaks } from '../lib/leaks';
import { formatINR, formatINRShort, formatMonth, formatMonthShort, getCurrencySymbol, uuid } from '../lib/format';
import { evaluateFast } from '../lib/streaks';
import { useUIStore } from '../store/uiStore';

export function SmallLeaksPage({ data }: { data: AppData }) {
  const { transactions, fasts, settings, today, currentMonth } = data;
  const privacy = settings.privacyMode;
  const pushToast = useUIStore((s) => s.pushToast);

  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [thresholdDraft, setThresholdDraft] = useState(String(settings.leaksThreshold));

  useEffect(() => {
    setThresholdDraft(String(settings.leaksThreshold));
  }, [settings.leaksThreshold]);

  const commitThreshold = (raw: string) => {
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) {
      updateSettings({ leaksThreshold: n });
    } else {
      setThresholdDraft(String(settings.leaksThreshold));
    }
  };

  const summary = useMemo(
    () =>
      computeSmallLeaks(
        transactions,
        today,
        settings.leaksThreshold,
        settings.leaksIgnoredCategories
      ),
    [transactions, today, settings.leaksThreshold, settings.leaksIgnoredCategories]
  );

  const activeMonth =
    summary.months.find((m) => m.month === selectedMonth) ?? summary.current;

  const runningFastCats = useMemo(() => {
    const set = new Set<string>();
    for (const f of fasts) {
      if (evaluateFast(f, transactions, today).state === 'running') {
        set.add(f.categoryName);
      }
    }
    return set;
  }, [fasts, transactions, today]);

  const overAvg = summary.avgTotal > 0 && summary.projectedCurrent > summary.avgTotal * 1.1;

  const startFast = async (categoryName: string) => {
    const now = Date.now();
    await db.fasts.add({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      categoryName,
      days: 7,
      startDate: today,
    });
    pushToast({ text: `Started a 7-day fast on ${categoryName}!`, tone: 'ok' });
  };

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Small leaks</h1>
          <p className="page-subtitle">Small spends that quietly add up to a yearly bill.</p>
        </div>
        <label className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }} aria-label="Small leak threshold">
          <span className="text-muted" style={{ fontSize: 12.5, whiteSpace: 'nowrap' }}>
            Under {getCurrencySymbol()}
          </span>
          <input
            type="number"
            inputMode="decimal"
            min="0.01"
            step="any"
            className="input num"
            style={{ width: 96, padding: '6px 10px', fontSize: 14 }}
            value={thresholdDraft}
            onChange={(e) => {
              const v = e.target.value;
              setThresholdDraft(v);
              const n = Number(v);
              if (Number.isFinite(n) && n > 0) {
                updateSettings({ leaksThreshold: n });
              }
            }}
            onBlur={() => commitThreshold(thresholdDraft)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
            }}
          />
        </label>
      </div>

      <div className="kpi-grid-4">
        <div className="card card-compact">
          <div className="kpi-label">This month so far</div>
          <div className={`kpi-value ${overAvg ? 'text-err' : ''}`}>
            {formatINR(summary.current.total, { privacy })}
          </div>
          <div className="kpi-meta">heading for {formatINR(summary.projectedCurrent, { privacy })}</div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">6-month average</div>
          <div className="kpi-value">{formatINR(summary.avgTotal, { privacy })}</div>
          <div className="kpi-meta">usually {summary.avgCount} spends/mo</div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">A year at this rate</div>
          <div className="kpi-value text-err">{formatINR(summary.yearlyCost, { privacy })}</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <div className="card-title">Monthly leak totals</div>
            <div className="card-desc">Tap a bar to inspect that month</div>
          </div>
        </div>
        <div style={{ width: '100%', height: 220 }}>
          <ResponsiveContainer>
            <BarChart
              data={summary.months.map((m) => ({
                month: m.month,
                label: formatMonthShort(m.month),
                total: m.total,
              }))}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
              <YAxis tickFormatter={(v) => formatINRShort(Number(v), privacy)} tick={{ fontSize: 11, fill: 'var(--muted)' }} width={54} />
              <Tooltip formatter={(v) => formatINR(Number(v), { privacy })} />
              <Bar
                dataKey="total"
                radius={[5, 5, 0, 0]}
                onClick={(entry) => {
                  const m = (entry as unknown as { month?: string })?.month;
                  if (m) setSelectedMonth(m);
                }}
                style={{ cursor: 'pointer' }}
              >
                {summary.months.map((m) => (
                  <Cell
                    key={m.month}
                    fill={m.month === activeMonth.month ? 'var(--err)' : 'var(--border-strong)'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card stack">
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div>
            <h2 className="card-title">Breakdown · {formatMonth(activeMonth.month)}</h2>
            <p className="card-desc">
              {formatINR(activeMonth.total, { privacy })} from {activeMonth.count} spends
              {activeMonth.biggerThan
                ? ` · More than your whole ${activeMonth.biggerThan.categoryName} (${formatINR(activeMonth.biggerThan.total, { privacy })})`
                : ''}
            </p>
          </div>
        </div>

        {activeMonth.categories.length === 0 ? (
          <p className="text-muted">No small leaks in this month at ≤ {getCurrencySymbol()}{settings.leaksThreshold}.</p>
        ) : (
          <div>
            {activeMonth.categories.map((c) => {
              const fastRunning = runningFastCats.has(c.categoryName);
              return (
                <div key={c.categoryName} className="list-row" style={{ flexWrap: 'wrap' }}>
                  <div className="row-main" style={{ minWidth: 220 }}>
                    <div className="row-title">
                      {c.categoryName}{' '}
                      <span className="text-muted num" style={{ fontWeight: 500 }}>
                        · {formatINR(c.total, { privacy })} ({Math.round(c.share * 100)}%, {c.count}×)
                      </span>
                    </div>
                    <div className="row-sub">
                      {c.topDescriptions
                        .map((d) => `${d.label} ×${d.count} (${formatINR(d.total, { privacy })})`)
                        .join(' · ')}
                    </div>
                  </div>
                  <div className="row-wrap">
                    <button
                      className="btn btn-sm"
                      disabled={fastRunning}
                      onClick={() => startFast(c.categoryName)}
                    >
                      <Zap size={13} /> {fastRunning ? 'Fast running' : 'Plug it: 7-day fast'}
                    </button>
                    <button
                      className="btn btn-sm btn-ghost"
                      onClick={() =>
                        updateSettings({
                          leaksIgnoredCategories: [...settings.leaksIgnoredCategories, c.categoryName],
                        })
                      }
                    >
                      Ignore
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {settings.leaksIgnoredCategories.length > 0 && (
          <div className="row-wrap">
            <span className="text-muted" style={{ fontSize: 12.5 }}>Ignored categories:</span>
            {settings.leaksIgnoredCategories.map((cat) => (
              <button
                key={cat}
                className="chip"
                onClick={() =>
                  updateSettings({
                    leaksIgnoredCategories: settings.leaksIgnoredCategories.filter((x) => x !== cat),
                  })
                }
              >
                {cat} ×
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

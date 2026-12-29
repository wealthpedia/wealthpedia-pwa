import { useEffect, useMemo, useState } from 'react';
import { Clock, Trash2, X } from 'lucide-react';
import type { AppData } from './types';
import type { JarItem } from '../types';
import { addTransaction, db, updateSettings } from '../db';
import { useUIStore } from '../store/uiStore';
import { formatCountdown, formatINR, formatINRShort, uuid } from '../lib/format';
import { computeFutureValue, formatLifeHours } from '../lib/worth';
import { defaultGoalInvestmentCategory } from '../lib/goals';

export function CoolingOffPage({ data }: { data: AppData }) {
  const { jarItems, categories, goals, settings, today, hourlyRate, retirementPlan, yearsToRetirement, retireYear } = data;
  const privacy = settings.privacyMode;
  const { openAddEntry, pushToast } = useUIStore();

  const [nowMs, setNowMs] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const [item, setItem] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [waitHours, setWaitHours] = useState<number>(settings.coolingOffDefaultHours);
  const [rescuing, setRescuing] = useState<JarItem | null>(null);
  const [rescueDest, setRescueDest] = useState('keep');

  const sortedExpenseCats = useMemo(() => {
    const exp = categories.filter((c) => c.type === 'Expense' && !c.archived);
    return [...exp].sort((a, b) => (a.head === 'Want' ? -1 : 1) - (b.head === 'Want' ? -1 : 1) || a.name.localeCompare(b.name));
  }, [categories]);

  const invCats = useMemo(
    () => categories.filter((c) => c.type === 'Investment' && !c.archived),
    [categories]
  );

  const waiting = jarItems.filter((j) => j.decision === 'waiting').sort((a, b) => a.parkedAt - b.parkedAt);
  const readyCount = waiting.filter((j) => nowMs >= j.parkedAt + j.waitHours * 3600000).length;
  const decided = jarItems.filter((j) => j.decision !== 'waiting').sort((a, b) => b.updatedAt - a.updatedAt);

  const thisYear = new Date().getFullYear();
  const rescuedThisYear = jarItems
    .filter((j) => j.decision === 'rescued' && new Date(j.parkedAt).getFullYear() === thisYear)
    .reduce((s, j) => s + j.amount, 0);
  const rescuedAllTime = jarItems
    .filter((j) => j.decision === 'rescued')
    .reduce((s, j) => s + j.amount, 0);
  const rescuedCount = decided.filter((j) => j.decision === 'rescued').length;
  const urgeFadeRate = decided.length > 0 ? Math.round((rescuedCount / decided.length) * 100) : 0;

  const numAmount = Number(amount);

  const handlePark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item.trim() || !(numAmount > 0) || !categoryName) return;
    const now = Date.now();
    await db.jarItems.add({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      item: item.trim(),
      amount: Math.round(numAmount * 100) / 100,
      categoryName,
      parkedAt: now,
      waitHours,
      decision: 'waiting',
      rescuedTo: '',
    });
    pushToast({ text: `Parked "${item.trim()}" for ${waitHours} hrs.`, tone: 'info' });
    setItem('');
    setAmount('');
  };

  const handleConfirmRescue = async () => {
    if (!rescuing) return;
    let destLabel = 'Kept';
    if (rescueDest.startsWith('goal:')) {
      const gid = rescueDest.slice(5);
      const goal = goals.find((g) => g.id === gid);
      if (goal) {
        destLabel = `Goal: ${goal.name}`;
        await db.goals.update(goal.id, { saved: goal.saved + rescuing.amount, updatedAt: Date.now() });
        await addTransaction({
          date: today,
          description: `Goal: ${goal.name}`,
          amount: rescuing.amount,
          categoryName: defaultGoalInvestmentCategory(categories),
          verdict: null,
          source: 'goal',
        });
      }
    } else if (rescueDest.startsWith('inv:')) {
      const catName = rescueDest.slice(4);
      destLabel = catName;
      await addTransaction({
        date: today,
        description: `Rescued: ${rescuing.item}`,
        amount: rescuing.amount,
        categoryName: catName,
        verdict: null,
        source: 'jar',
      });
    }
    await db.jarItems.update(rescuing.id, {
      decision: 'rescued',
      rescuedTo: destLabel,
      updatedAt: Date.now(),
    });
    pushToast({
      text: `Rescued ${formatINR(rescuing.amount, { privacy })} → ${destLabel}!`,
      tone: 'ok',
    });
    setRescuing(null);
  };

  const handleBuy = (j: JarItem) => {
    // Only marks bought AFTER entry is saved (Test 13!)
    openAddEntry({
      description: j.item,
      amount: String(j.amount),
      categoryName: j.categoryName,
      onSaved: async () => {
        await db.jarItems.update(j.id, { decision: 'bought', updatedAt: Date.now() });
      },
    });
  };

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Cooling-off jar</h1>
          <p className="page-subtitle">
            Park a Want purchase, wait it out, then decide. Skip it and rescue the money into a goal or investment.
          </p>
        </div>
      </div>

      <div className="kpi-grid-4">
        <div className="card card-compact">
          <div className="kpi-label">Rescued this year</div>
          <div className="kpi-value text-ok">{formatINR(rescuedThisYear, { privacy })}</div>
          <div className="kpi-meta">{formatLifeHours(rescuedThisYear, hourlyRate)} · {formatINRShort(computeFutureValue(rescuedThisYear, retirementPlan.preRetirementReturn, yearsToRetirement), privacy)} by {retireYear}</div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Rescued all time</div>
          <div className="kpi-value">{formatINR(rescuedAllTime, { privacy })}</div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Urge-fade rate</div>
          <div className="kpi-value">{urgeFadeRate}%</div>
          <div className="kpi-meta">Skipped {rescuedCount} of {decided.length}</div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Cooling off now</div>
          <div className="kpi-value text-info">{waiting.length}</div>
          <div className="kpi-meta">{readyCount} ready to decide</div>
        </div>
      </div>

      {/* Park form */}
      <form className="card stack" onSubmit={handlePark}>
        <div className="card-title">Park a purchase</div>
        <div className="form-grid form-grid-2">
          <div className="field">
            <label>Item</label>
            <input className="input" placeholder="e.g. Smart watch" value={item} onChange={(e) => setItem(e.target.value)} required />
          </div>
          <div className="field">
            <label>Price (₹)</label>
            <input className="input num" type="number" step="0.01" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </div>
          <div className="field">
            <label>Category</label>
            <select className="select" value={categoryName} onChange={(e) => setCategoryName(e.target.value)} required>
              <option value="">Choose category…</option>
              {sortedExpenseCats.map((c) => (
                <option key={c.id} value={c.name}>{c.name}{c.head === 'Want' ? ' (Want)' : ''}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Wait time</label>
            <select className="select" value={waitHours} onChange={(e) => setWaitHours(Number(e.target.value))}>
              {[12, 24, 48, 72, 120, 168].map((h) => (
                <option key={h} value={h}>{h} hours</option>
              ))}
            </select>
          </div>
        </div>
        {numAmount > 0 && (
          <div className="text-muted" style={{ fontSize: 13 }}>
            Cost preview: <strong>{formatLifeHours(numAmount, hourlyRate)}</strong> of work ·{' '}
            <strong>{formatINRShort(computeFutureValue(numAmount, retirementPlan.preRetirementReturn, yearsToRetirement), privacy)}</strong> by {retireYear} if invested.
          </div>
        )}
        <div>
          <button type="submit" className="btn btn-primary">
            <Clock size={16} /> Park it (nothing logged)
          </button>
        </div>
      </form>

      {/* Waiting items */}
      {waiting.length > 0 && (
        <div className="stack">
          <h2 style={{ fontSize: 16, fontWeight: 700 }}>In the jar</h2>
          {waiting.map((j) => {
            const readyAt = j.parkedAt + j.waitHours * 3600000;
            const remaining = readyAt - nowMs;
            const ready = remaining <= 0;
            const progress = Math.min(100, Math.max(0, ((nowMs - j.parkedAt) / (j.waitHours * 3600000)) * 100));
            return (
              <div key={j.id} className="card stack-sm" style={ready ? { borderColor: 'var(--accent)' } : undefined}>
                <div className="row-between" style={{ flexWrap: 'wrap' }}>
                  <div>
                    <div className="card-title">{j.item}</div>
                    <div className="card-desc">
                      {formatINR(j.amount, { privacy })} · {j.categoryName} · {formatLifeHours(j.amount, hourlyRate)} of work
                    </div>
                  </div>
                  <span className={`badge ${ready ? 'badge-accent' : 'badge-info'}`}>
                    {ready ? 'Still want it?' : formatCountdown(remaining)}
                  </span>
                </div>
                <div className="meter-track">
                  <div className={`meter-fill ${ready ? 'ok' : 'info'}`} style={{ width: `${progress}%` }} />
                </div>
                {ready && (
                  <div className="row-wrap" style={{ marginTop: 6 }}>
                    <button
                      className="btn btn-sm btn-primary"
                      onClick={() => {
                        setRescueDest('keep');
                        setRescuing(j);
                      }}
                    >
                      Skip it (rescue money)
                    </button>
                    <button className="btn btn-sm" onClick={() => handleBuy(j)}>
                      I still want it
                    </button>
                    <button
                      className="btn btn-sm btn-ghost"
                      onClick={() =>
                        db.jarItems.update(j.id, {
                          waitHours: j.waitHours + settings.coolingOffDefaultHours,
                          updatedAt: Date.now(),
                        })
                      }
                    >
                      Wait longer (+{settings.coolingOffDefaultHours}h)
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Decided list */}
      {decided.length > 0 && (
        <div className="card">
          <div className="card-title" style={{ marginBottom: 8 }}>Decided</div>
          {decided.map((j) => (
            <div key={j.id} className="list-row">
              <div className="row-main">
                <div className="row-title">{j.item}</div>
                <div className="row-sub">
                  {formatINR(j.amount, { privacy })} ·{' '}
                  {j.decision === 'rescued' ? `Rescued → ${j.rescuedTo}` : 'Bought'}
                </div>
              </div>
              <button className="icon-btn surface danger" onClick={() => db.jarItems.delete(j.id)} aria-label="Remove">
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Settings */}
      <div className="card form-grid form-grid-2">
        <div className="field">
          <label>Default wait (hours)</label>
          <select
            className="select"
            value={settings.coolingOffDefaultHours}
            onChange={(e) => updateSettings({ coolingOffDefaultHours: Number(e.target.value) as typeof settings.coolingOffDefaultHours })}
          >
            {[12, 24, 48, 72, 120, 168].map((h) => <option key={h} value={h}>{h} hours</option>)}
          </select>
        </div>
        <div className="field">
          <label>Add-entry nudge limit (₹, 0 = off)</label>
          <input
            className="input num"
            type="number"
            min={0}
            value={settings.coolingOffNudgeLimit}
            onChange={(e) => updateSettings({ coolingOffNudgeLimit: Math.max(0, Number(e.target.value) || 0) })}
          />
        </div>
      </div>

      {rescuing && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setRescuing(null)}>
          <div className="modal" role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 className="modal-title">Rescue {formatINR(rescuing.amount, { privacy })}</h2>
              <button className="icon-btn surface" onClick={() => setRescuing(null)}><X size={20} /></button>
            </div>
            <div className="field">
              <label>Where should this money go?</label>
              <select className="select" value={rescueDest} onChange={(e) => setRescueDest(e.target.value)}>
                <option value="keep">Just keep it (no ledger entry)</option>
                {goals.filter((g) => g.saved < g.target).map((g) => (
                  <option key={g.id} value={`goal:${g.id}`}>Goal: {g.name}</option>
                ))}
                {invCats.map((c) => (
                  <option key={c.id} value={`inv:${c.name}`}>Invest in {c.name}</option>
                ))}
              </select>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setRescuing(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleConfirmRescue}>Confirm rescue</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

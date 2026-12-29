import { useMemo, useState } from 'react';
import { Car, Pencil, PiggyBank, Plane, Plus, Shield, Smartphone, Trash2, Trophy, X } from 'lucide-react';
import type { AppData } from './types';
import type { Goal } from '../types';
import { addTransaction, db } from '../db';
import {
  defaultGoalInvestmentCategory,
  evaluateGoal,
  getGoalsSummary,
  suggestEmergencyFundTarget,
} from '../lib/goals';
import { formatDate, formatINR, getCurrencySymbol, uuid } from '../lib/format';
import { formatLifeHours } from '../lib/worth';
import { useUIStore } from '../store/uiStore';

function GoalIcon({ name }: { name: string }) {
  const n = name.toLowerCase();
  if (n.includes('phone')) return <Smartphone size={19} />;
  if (n.includes('vacat') || n.includes('trip') || n.includes('goa') || n.includes('flight')) return <Plane size={19} />;
  if (n.includes('car') || n.includes('bike')) return <Car size={19} />;
  if (n.includes('emerg') || n.includes('fund')) return <Shield size={19} />;
  return <PiggyBank size={19} />;
}

export function GoalsPage({ data }: { data: AppData }) {
  const { goals, categories, transactions, today, currentMonth, settings, hourlyRate } = data;
  const privacy = settings.privacyMode;
  const pushToast = useUIStore((s) => s.pushToast);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [saved, setSaved] = useState('');
  const [targetDate, setTargetDate] = useState('');

  const [moneyGoal, setMoneyGoal] = useState<Goal | null>(null);
  const [deltaAmt, setDeltaAmt] = useState('');
  const [logLedger, setLogLedger] = useState(true);
  const defaultInv = useMemo(() => defaultGoalInvestmentCategory(categories), [categories]);
  const [invCat, setInvCat] = useState(defaultInv);

  const invCats = categories.filter((c) => c.type === 'Investment' && !c.archived);

  const views = useMemo(
    () =>
      goals
        .map((g) => evaluateGoal(g, today))
        .sort((a, b) => b.percent - a.percent),
    [goals, today]
  );
  const summary = useMemo(() => getGoalsSummary(views), [views]);

  const openNew = (presetName?: string) => {
    setEditing(null);
    setName(presetName ?? '');
    setTarget(
      presetName === 'Emergency Fund'
        ? String(suggestEmergencyFundTarget(transactions, currentMonth))
        : ''
    );
    setSaved('0');
    setTargetDate('');
    setFormOpen(true);
  };

  const openEdit = (g: Goal) => {
    setEditing(g);
    setName(g.name);
    setTarget(String(g.target));
    setSaved(String(g.saved));
    setTargetDate(g.targetDate ?? '');
    setFormOpen(true);
  };

  const saveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = Number(target);
    if (!name.trim() || !(t > 0)) return;
    const now = Date.now();
    await db.goals.put({
      id: editing?.id ?? uuid(),
      createdAt: editing?.createdAt ?? now,
      updatedAt: now,
      name: name.trim(),
      target: Math.round(t * 100) / 100,
      saved: Math.max(0, Number(saved) || 0),
      targetDate: targetDate || null,
    });
    pushToast({ text: `Saved goal "${name.trim()}"`, tone: 'ok' });
    setFormOpen(false);
  };

  const applyMoney = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moneyGoal) return;
    const d = Number(deltaAmt);
    if (!d) return;
    const oldPct = moneyGoal.target > 0 ? (moneyGoal.saved / moneyGoal.target) * 100 : 0;
    const nextSaved = Math.max(0, Math.round((moneyGoal.saved + d) * 100) / 100);
    const newPct = moneyGoal.target > 0 ? (nextSaved / moneyGoal.target) * 100 : 0;
    await db.goals.update(moneyGoal.id, { saved: nextSaved, updatedAt: Date.now() });
    if (d > 0 && logLedger) {
      await addTransaction({
        date: today,
        description: `Goal: ${moneyGoal.name}`,
        amount: d,
        categoryName: invCat || defaultInv,
        verdict: null,
        source: 'goal',
      });
    }
    if (oldPct < 100 && newPct >= 100) {
      pushToast({ text: `🎉 Goal reached: ${moneyGoal.name}!`, tone: 'ok' });
    } else if ([25, 50, 75].some((m) => oldPct < m && newPct >= m)) {
      const m = [75, 50, 25].find((x) => oldPct < x && newPct >= x)!;
      pushToast({ text: `Milestone crossed! ${moneyGoal.name} reached ${m}%!`, tone: 'ok' });
    } else {
      pushToast({ text: `Updated ${moneyGoal.name}.`, tone: 'ok' });
    }
    setMoneyGoal(null);
    setDeltaAmt('');
  };

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Savings goals</h1>
          <p className="page-subtitle">Track milestones with optional automatic ledger entries.</p>
        </div>
        <button className="btn btn-primary" onClick={() => openNew()}>
          <Plus size={16} /> New goal
        </button>
      </div>

      <div className="kpi-grid-4">
        <div className="card card-compact">
          <div className="kpi-label">Saved toward goals</div>
          <div className="kpi-value text-ok">{formatINR(summary.totalSaved, { privacy })}</div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Overall progress</div>
          <div className="kpi-value">{Math.round(summary.overallPercent)}%</div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Still to save</div>
          <div className="kpi-value">{formatINR(summary.stillToSave, { privacy })}</div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Goals reached</div>
          <div className="kpi-value">{summary.reachedCount} / {summary.totalCount}</div>
        </div>
      </div>

      <div className="chip-strip">
        {['New Phone', 'Vacation', 'Car', 'Emergency Fund'].map((p) => (
          <button key={p} className="chip" onClick={() => openNew(p)}>+ {p}</button>
        ))}
      </div>

      <div className="grid-2">
        {views.map((v) => (
          <div key={v.goal.id} className="card stack-sm">
            <div className="row-between">
              <div className="row-wrap">
                <div style={{ width: 38, height: 38, borderRadius: 10, background: v.reached ? 'var(--ok-bg)' : 'var(--accent-soft)', color: v.reached ? 'var(--ok)' : 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {v.reached ? <Trophy size={19} /> : <GoalIcon name={v.goal.name} />}
                </div>
                <div>
                  <div className="card-title">{v.goal.name}</div>
                  <div className="card-desc">
                    {v.goal.targetDate ? `By ${formatDate(v.goal.targetDate)}` : 'No target date'}
                  </div>
                </div>
              </div>
              <div className="row-wrap" style={{ gap: 2 }}>
                <button className="icon-btn surface" onClick={() => openEdit(v.goal)} aria-label="Edit"><Pencil size={15} /></button>
                <button
                  className="icon-btn surface danger"
                  onClick={async () => {
                    if (confirm(`Delete goal "${v.goal.name}"? Ledger entries will not be touched.`)) {
                      await db.goals.delete(v.goal.id);
                    }
                  }}
                  aria-label="Delete"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>

            <div className="row-between" style={{ marginTop: 6 }}>
              <span className="num" style={{ fontWeight: 700, fontSize: 16 }}>
                {formatINR(v.goal.saved, { privacy })} / {formatINR(v.goal.target, { privacy })}
              </span>
              <span className={`badge ${v.reached ? 'badge-ok' : 'badge-accent'}`}>
                {v.reached ? 'Goal reached!' : `${Math.round(v.percent)}%`}
              </span>
            </div>

            <div>
              <div className="meter-track">
                <div className={`meter-fill ${v.reached ? 'ok' : ''}`} style={{ width: `${v.percent}%` }} />
              </div>
              <div className="meter-ticks"><span>0</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div>
            </div>

            <div className="text-muted" style={{ fontSize: 13 }}>
              {v.reached
                ? 'Congratulations — target met!'
                : `${formatINR(v.remaining, { privacy })} to go · ${formatLifeHours(v.remaining, hourlyRate)} of work`}
              {v.targetPassed && <div className="text-err">The target date has passed.</div>}
              {v.monthlyNeeded !== null && (
                <div>Save about <strong>{formatINR(v.monthlyNeeded, { privacy })}</strong> a month to make it on time.</div>
              )}
            </div>

            <div style={{ marginTop: 4 }}>
              <button
                className="btn btn-sm btn-primary"
                onClick={() => {
                  setMoneyGoal(v.goal);
                  setDeltaAmt('');
                  setLogLedger(true);
                  setInvCat(defaultInv);
                }}
              >
                Add / withdraw money
              </button>
            </div>
          </div>
        ))}
      </div>

      {formOpen && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setFormOpen(false)}>
          <div className="modal" role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 className="modal-title">{editing ? 'Edit goal' : 'New goal'}</h2>
              <button className="icon-btn surface" onClick={() => setFormOpen(false)}><X size={20} /></button>
            </div>
            <form className="stack" onSubmit={saveGoal}>
              <div className="field">
                <label>Goal name</label>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div className="form-grid form-grid-2">
                <div className="field">
                  <label>Target ({getCurrencySymbol()})</label>
                  <input className="input num" type="number" min="1" value={target} onChange={(e) => setTarget(e.target.value)} required />
                </div>
                <div className="field">
                  <label>Saved so far ({getCurrencySymbol()})</label>
                  <input className="input num" type="number" min="0" value={saved} onChange={(e) => setSaved(e.target.value)} />
                </div>
              </div>
              <div className="field">
                <label>Target date (optional)</label>
                <input className="input" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setFormOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save goal</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {moneyGoal && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setMoneyGoal(null)}>
          <div className="modal" role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 className="modal-title">Add money · {moneyGoal.name}</h2>
              <button className="icon-btn surface" onClick={() => setMoneyGoal(null)}><X size={20} /></button>
            </div>
            <form className="stack" onSubmit={applyMoney}>
              <div className="field">
                <label>Amount ({getCurrencySymbol()}, negative to withdraw)</label>
                <input className="input num" type="number" step="0.01" value={deltaAmt} onChange={(e) => setDeltaAmt(e.target.value)} required autoFocus />
              </div>
              <label className="checkbox-row">
                <input type="checkbox" checked={logLedger} onChange={(e) => setLogLedger(e.target.checked)} />
                <span>Also log in Ledger as {invCat || defaultInv}</span>
              </label>
              {logLedger && (
                <div className="field">
                  <label>Investment category</label>
                  <select className="select" value={invCat} onChange={(e) => setInvCat(e.target.value)}>
                    {invCats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                  </select>
                </div>
              )}
              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setMoneyGoal(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

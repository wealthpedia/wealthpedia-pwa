import { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AppData } from './types';
import type { NetWorthSnapshot } from '../types';
import { db } from '../db';
import {
  compute12MonthNetWorthChange,
  computeAllSnapshots,
  getAssetAllocation,
} from '../lib/networth';
import { formatDate, formatDateShort, formatINR, formatINRShort, uuid } from '../lib/format';
import { useUIStore } from '../store/uiStore';

const HOLDING_FIELDS: { key: keyof Omit<NetWorthSnapshot, 'id' | 'createdAt' | 'updatedAt' | 'date'>; label: string }[] = [
  { key: 'cashBank', label: 'Cash & bank (minus credit card)' },
  { key: 'fixedDeposit', label: 'Fixed deposit' },
  { key: 'stocks', label: 'Stocks' },
  { key: 'mutualFunds', label: 'Mutual funds' },
  { key: 'epf', label: 'EPF' },
  { key: 'gratuitySuper', label: 'Gratuity & superannuation' },
  { key: 'ppf', label: 'PPF' },
  { key: 'goldSilver', label: 'Gold & silver' },
  { key: 'crypto', label: 'Crypto' },
  { key: 'realEstateInvestment', label: 'Real estate (investment)' },
  { key: 'automobile', label: 'Automobile' },
  { key: 'residentialProperty', label: 'Residential property' },
  { key: 'liabilities', label: 'Liabilities' },
];

export function NetWorthPage({ data }: { data: AppData }) {
  const { netWorthSnapshots, netWorthYearly, today, settings } = data;
  const privacy = settings.privacyMode;
  const pushToast = useUIStore((s) => s.pushToast);

  const computed = useMemo(() => computeAllSnapshots(netWorthSnapshots), [netWorthSnapshots]);
  const latest = computed[computed.length - 1] ?? null;
  const yoyChange = useMemo(() => compute12MonthNetWorthChange(computed), [computed]);
  const allocation = useMemo(
    () => (latest ? getAssetAllocation(latest.snapshot) : []),
    [latest]
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<NetWorthSnapshot | null>(null);
  const [snapDate, setSnapDate] = useState(today);
  const [values, setValues] = useState<Record<string, string>>({});

  const openNew = () => {
    setEditing(null);
    setSnapDate(today);
    const pre: Record<string, string> = {};
    for (const f of HOLDING_FIELDS) {
      pre[f.key] = String(latest?.snapshot[f.key] ?? 0);
    }
    setValues(pre);
    setFormOpen(true);
  };

  const openEdit = (s: NetWorthSnapshot) => {
    setEditing(s);
    setSnapDate(s.date);
    const pre: Record<string, string> = {};
    for (const f of HOLDING_FIELDS) {
      pre[f.key] = String(s[f.key]);
    }
    setValues(pre);
    setFormOpen(true);
  };

  const saveSnap = async (e: React.FormEvent) => {
    e.preventDefault();
    const now = Date.now();
    const record: NetWorthSnapshot = {
      id: editing?.id ?? uuid(),
      createdAt: editing?.createdAt ?? now,
      updatedAt: now,
      date: snapDate,
      cashBank: Number(values.cashBank) || 0,
      fixedDeposit: Number(values.fixedDeposit) || 0,
      stocks: Number(values.stocks) || 0,
      mutualFunds: Number(values.mutualFunds) || 0,
      epf: Number(values.epf) || 0,
      gratuitySuper: Number(values.gratuitySuper) || 0,
      ppf: Number(values.ppf) || 0,
      goldSilver: Number(values.goldSilver) || 0,
      crypto: Number(values.crypto) || 0,
      realEstateInvestment: Number(values.realEstateInvestment) || 0,
      automobile: Number(values.automobile) || 0,
      residentialProperty: Number(values.residentialProperty) || 0,
      liabilities: Number(values.liabilities) || 0,
    };
    await db.netWorthSnapshots.put(record);
    pushToast({ text: `Saved snapshot for ${formatDate(snapDate)}.`, tone: 'ok' });
    setFormOpen(false);
  };

  const yearlyRows = useMemo(() => {
    const sorted = [...netWorthYearly].sort((a, b) => a.date.localeCompare(b.date));
    return sorted.map((row, idx) => {
      const prev = idx > 0 ? sorted[idx - 1].netWorth : null;
      const diff = prev !== null ? row.netWorth - prev : null;
      const pct = prev !== null && prev !== 0 ? (diff! / Math.abs(prev)) * 100 : null;
      return { ...row, diff, pct };
    });
  }, [netWorthYearly]);

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Net worth</h1>
          <p className="page-subtitle">Assets, liabilities, financial allocation, and historical trend.</p>
        </div>
        <button className="btn btn-primary" onClick={openNew}>
          <Plus size={16} /> Add snapshot
        </button>
      </div>

      <div className="kpi-grid-4">
        <div className="card card-compact">
          <div className="kpi-label">Latest net worth</div>
          <div className="kpi-value">{latest ? formatINRShort(latest.netWorth, privacy) : '—'}</div>
          <div className={`kpi-meta ${(latest?.change ?? 0) >= 0 ? 'text-ok' : 'text-err'}`}>
            {latest?.change !== null && latest?.change !== undefined
              ? `${latest.change >= 0 ? '▲' : '▼'} ${formatINRShort(Math.abs(latest.change), privacy)} vs prev`
              : '—'}
          </div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">12-month change</div>
          <div className={`kpi-value ${yoyChange.delta >= 0 ? 'text-ok' : 'text-err'}`}>
            {yoyChange.percent !== null ? `${yoyChange.percent >= 0 ? '+' : ''}${(yoyChange.percent * 100).toFixed(1)}%` : '—'}
          </div>
          <div className="kpi-meta">{formatINRShort(yoyChange.delta, privacy)}</div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Total assets</div>
          <div className="kpi-value">{latest ? formatINRShort(latest.totalAssets, privacy) : '—'}</div>
          <div className="kpi-meta">
            Invested: {latest ? formatINRShort(latest.investments, privacy) : '—'}
          </div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Liabilities</div>
          <div className="kpi-value text-err">{latest ? formatINRShort(latest.snapshot.liabilities, privacy) : '—'}</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-title" style={{ marginBottom: 10 }}>Net-worth trend</div>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <AreaChart data={computed.map((c) => ({ label: formatDateShort(c.snapshot.date), netWorth: c.netWorth }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
                <YAxis tickFormatter={(v) => formatINRShort(Number(v), privacy)} tick={{ fontSize: 11, fill: 'var(--muted)' }} width={64} />
                <Tooltip formatter={(v) => formatINR(Number(v), { privacy })} />
                <Area type="monotone" dataKey="netWorth" stroke="var(--accent)" strokeWidth={2.5} fill="var(--accent-soft)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-title" style={{ marginBottom: 10 }}>Financial asset allocation</div>
          {allocation.length === 0 ? (
            <p className="text-muted">Add a snapshot to see allocation.</p>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
              <div style={{ width: 200, height: 200 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={allocation} dataKey="value" nameKey="name" innerRadius={56} outerRadius={86} paddingAngle={2}>
                      {allocation.map((a) => <Cell key={a.name} fill={a.color} />)}
                    </Pie>
                    <Tooltip formatter={(v) => formatINR(Number(v), { privacy })} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="stack-sm" style={{ flex: 1, minWidth: 160 }}>
                {allocation.map((a) => {
                  const pct = latest && latest.investments > 0 ? (a.value / latest.investments) * 100 : 0;
                  return (
                    <div key={a.name} className="row-between" style={{ fontSize: 13 }}>
                      <span className="row-wrap" style={{ gap: 6 }}>
                        <span style={{ width: 10, height: 10, borderRadius: 3, background: a.color, display: 'inline-block' }} />
                        <span>{a.name}</span>
                      </span>
                      <strong className="num">{pct.toFixed(1)}%</strong>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {latest && (
        <div className="card">
          <div className="card-title" style={{ marginBottom: 10 }}>Where it sits · {formatDate(latest.snapshot.date)}</div>
          <div className="form-grid form-grid-3">
            {HOLDING_FIELDS.map((f) => (
              <div key={f.key} className="row-between" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 13.5 }}>
                <span className="text-muted">{f.label}</span>
                <strong className={`num ${f.key === 'liabilities' ? 'text-err' : ''}`}>
                  {formatINR(latest.snapshot[f.key], { privacy })}
                </strong>
              </div>
            ))}
          </div>
        </div>
      )}

      {yearlyRows.length > 0 && (
        <div className="card">
          <div className="card-title" style={{ marginBottom: 10 }}>Year-on-year history</div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Date</th><th className="right">Net worth</th><th className="right">Change</th><th className="right">%</th></tr>
              </thead>
              <tbody>
                {[...yearlyRows].reverse().map((y) => (
                  <tr key={y.id}>
                    <td>{formatDate(y.date)}</td>
                    <td className="right num"><strong>{formatINR(y.netWorth, { privacy })}</strong></td>
                    <td className={`right num ${(y.diff ?? 0) >= 0 ? 'text-ok' : 'text-err'}`}>
                      {y.diff !== null ? formatINR(y.diff, { privacy, signed: true }) : '—'}
                    </td>
                    <td className={`right num ${(y.pct ?? 0) >= 0 ? 'text-ok' : 'text-err'}`}>
                      {y.pct !== null ? `${y.pct >= 0 ? '+' : ''}${y.pct.toFixed(1)}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-title" style={{ marginBottom: 10 }}>Snapshots</div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Date</th><th className="right">Investments</th><th className="right">Liabilities</th><th className="right">Net worth</th><th className="right">Actions</th></tr>
            </thead>
            <tbody>
              {[...computed].reverse().map((c) => (
                <tr key={c.snapshot.id}>
                  <td>{formatDate(c.snapshot.date)}</td>
                  <td className="right num">{formatINRShort(c.investments, privacy)}</td>
                  <td className="right num text-err">{formatINRShort(c.snapshot.liabilities, privacy)}</td>
                  <td className="right num"><strong>{formatINR(c.netWorth, { privacy })}</strong></td>
                  <td className="right">
                    <button className="icon-btn surface" onClick={() => openEdit(c.snapshot)} aria-label="Edit"><Pencil size={15} /></button>
                    <button
                      className="icon-btn surface danger"
                      onClick={async () => {
                        if (confirm(`Delete snapshot from ${formatDate(c.snapshot.date)}?`)) {
                          await db.netWorthSnapshots.delete(c.snapshot.id);
                        }
                      }}
                      aria-label="Delete"
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {formOpen && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setFormOpen(false)}>
          <div className="modal" role="dialog" aria-modal="true" style={{ maxWidth: 640 }}>
            <div className="modal-header">
              <h2 className="modal-title">{editing ? 'Edit snapshot' : 'Add snapshot'}</h2>
              <button className="icon-btn surface" onClick={() => setFormOpen(false)}><X size={20} /></button>
            </div>
            <form className="stack" onSubmit={saveSnap}>
              <div className="field">
                <label>Snapshot date</label>
                <input className="input" type="date" value={snapDate} onChange={(e) => setSnapDate(e.target.value)} required />
              </div>
              <div className="form-grid form-grid-2">
                {HOLDING_FIELDS.map((f) => (
                  <div key={f.key} className="field">
                    <label>{f.label}</label>
                    <input
                      className="input num"
                      type="number"
                      step="1"
                      value={values[f.key] ?? '0'}
                      onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    />
                  </div>
                ))}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setFormOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save snapshot</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

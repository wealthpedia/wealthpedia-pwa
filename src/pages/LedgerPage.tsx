import { useMemo, useState } from 'react';
import { Pencil, Search, Trash2, Undo2, X } from 'lucide-react';
import type { AppData } from './types';
import type { Transaction, VerdictType } from '../types';
import { db } from '../db';
import { useUIStore } from '../store/uiStore';
import { formatDate, formatINR, formatINRShort, getCurrencyLocale, round2 } from '../lib/format';
import { buildQuickAddTemplates } from '../lib/ledger';

const PAGE_SIZE = 100;

export function LedgerPage({ data }: { data: AppData }) {
  const { transactions, categories, settings } = data;
  const { openAddEntry, pushToast } = useUIStore();
  const privacy = settings.privacyMode;

  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterCat, setFilterCat] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(0);
  const [ratingTxId, setRatingTxId] = useState<string | null>(null);

  const templates = useMemo(() => buildQuickAddTemplates(transactions, 8), [transactions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (q && !tx.description.toLowerCase().includes(q) && !tx.categoryName.toLowerCase().includes(q)) return false;
        if (filterType && tx.type !== filterType) return false;
        if (filterCat && tx.categoryName !== filterCat) return false;
        if (dateFrom && tx.date < dateFrom) return false;
        if (dateTo && tx.date > dateTo) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [transactions, search, filterType, filterCat, dateFrom, dateTo]);

  const totalsByType = useMemo(() => {
    let inc = 0, exp = 0, inv = 0;
    for (const tx of filtered) {
      if (tx.type === 'Income') inc += tx.amount;
      else if (tx.type === 'Expense') exp += tx.amount;
      else if (tx.type === 'Investment') inv += tx.amount;
    }
    return { inc: round2(inc), exp: round2(exp), inv: round2(inv) };
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const clearFilters = () => {
    setSearch('');
    setFilterType('');
    setFilterCat('');
    setDateFrom('');
    setDateTo('');
    setPage(0);
  };

  const handleDelete = async (tx: Transaction) => {
    if (!confirm(`Delete "${tx.description}" (${formatINR(tx.amount, { privacy })})?`)) return;
    await db.transactions.delete(tx.id);
    pushToast({
      text: `Deleted "${tx.description}"`,
      tone: 'info',
      durationMs: 10000,
      undoAction: async () => {
        await db.transactions.put(tx);
      },
    });
  };

  const handleVerdict = async (txId: string, verdict: VerdictType) => {
    await db.transactions.update(txId, { verdict, updatedAt: Date.now() });
    pushToast({ text: `Marked "${verdict}"`, tone: 'ok' });
  };

  const handleToggleVerdict = async (tx: Transaction) => {
    if (tx.verdict) {
      const prev = tx.verdict;
      await db.transactions.update(tx.id, { verdict: null, updatedAt: Date.now() });
      pushToast({
        text: `Cleared verdict on "${tx.description}"`,
        tone: 'info',
        undoAction: async () => {
          await db.transactions.update(tx.id, { verdict: prev, updatedAt: Date.now() });
        },
      });
    } else {
      await db.transactions.update(tx.id, { verdict: 'Worth it', updatedAt: Date.now() });
      pushToast({
        text: `Marked "${tx.description}" as Worth it`,
        tone: 'ok',
        undoAction: async () => {
          await db.transactions.update(tx.id, { verdict: null, updatedAt: Date.now() });
        },
      });
    }
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Ledger</h1>
          <p className="page-subtitle">
            {filtered.length.toLocaleString(getCurrencyLocale())} entries match ·{' '}
            <span className="text-ok">+{formatINRShort(totalsByType.inc, privacy)}</span> in ·{' '}
            <span>{formatINRShort(totalsByType.exp, privacy)}</span> out ·{' '}
            <span className="text-info">{formatINRShort(totalsByType.inv, privacy)}</span> invested
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => openAddEntry()}>Add entry</button>
      </div>

      {/* Filters */}
      <div className="card stack">
        <div className="form-grid form-grid-3">
          <div className="field" style={{ position: 'relative' }}>
            <label htmlFor="led-search">Search</label>
            <div style={{ position: 'relative' }}>
              <Search size={16} style={{ position: 'absolute', left: 12, top: 14, color: 'var(--muted)' }} />
              <input
                id="led-search"
                className="input"
                style={{ paddingLeft: 36 }}
                placeholder="Description or category…"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(0); }}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="led-type">Type</label>
            <select id="led-type" className="select" value={filterType} onChange={(e) => { setFilterType(e.target.value); setPage(0); }}>
              <option value="">All types</option>
              <option value="Expense">Expense</option>
              <option value="Income">Income</option>
              <option value="Investment">Investment</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="led-cat">Category</label>
            <select id="led-cat" className="select" value={filterCat} onChange={(e) => { setFilterCat(e.target.value); setPage(0); }}>
              <option value="">All categories</option>
              {categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="led-from">From</label>
            <input id="led-from" className="input" type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(0); }} />
          </div>
          <div className="field">
            <label htmlFor="led-to">To</label>
            <input id="led-to" className="input" type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(0); }} />
          </div>
        </div>
        {(search || filterType || filterCat || dateFrom || dateTo) && (
          <div>
            <button className="btn btn-sm btn-ghost" onClick={clearFilters}>
              <X size={14} /> Clear filters
            </button>
          </div>
        )}
      </div>

      {/* Quick add strip */}
      {templates.length > 0 && (
        <div className="chip-strip">
          {templates.map((t) => (
            <button
              key={`${t.description}-${t.categoryName}`}
              className="chip"
              onClick={() =>
                openAddEntry({
                  description: t.description,
                  categoryName: t.categoryName,
                  amount: String(t.amount),
                  selectAmount: true,
                })
              }
            >
              <span>+ {t.description}</span>
              <span className="text-muted num">{formatINRShort(t.amount, privacy)}</span>
            </button>
          ))}
        </div>
      )}

      {/* Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Description</th>
                <th>Category</th>
                <th>Type</th>
                <th className="right">Amount</th>
                <th className="right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--muted)' }}>
                    No entries match your filters.
                  </td>
                </tr>
              ) : (
                pageRows.map((tx) => (
                  <tr key={tx.id}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 13 }}>{formatDate(tx.date)}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{tx.description}</div>
                      {tx.type === 'Expense' && ratingTxId === tx.id ? (
                        <div className="verdict-picker" style={{ marginTop: 4 }} role="group" aria-label={`Rate ${tx.description}`}>
                          {(['Worth it', 'Meh', 'Regret'] as const).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              className={`verdict-capsule ${
                                opt === 'Worth it'
                                  ? 'verdict-worth'
                                  : opt === 'Meh'
                                    ? 'verdict-meh'
                                    : 'verdict-regret'
                              }`}
                              onClick={async () => {
                                setRatingTxId(null);
                                await handleVerdict(tx.id, opt);
                              }}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      ) : tx.verdict ? (
                        <div style={{ marginTop: 4 }}>
                          <button
                            type="button"
                            className={`verdict-capsule ${
                              tx.verdict === 'Worth it'
                                ? 'verdict-worth'
                                : tx.verdict === 'Meh'
                                  ? 'verdict-meh'
                                  : 'verdict-regret'
                            }`}
                            title="Tap to change verdict"
                            onClick={() => {
                              if (tx.type === 'Expense') setRatingTxId(tx.id);
                            }}
                          >
                            {tx.verdict}
                          </button>
                        </div>
                      ) : tx.type === 'Expense' ? (
                        <div style={{ marginTop: 4 }}>
                          <button
                            type="button"
                            className="verdict-capsule verdict-prompt"
                            aria-label={`Rate ${tx.description}`}
                            onClick={() => setRatingTxId(tx.id)}
                          >
                            Worth it?
                          </button>
                        </div>
                      ) : null}
                    </td>
                    <td>{tx.categoryName}</td>
                    <td>
                      <span
                        className={`badge ${
                          tx.type === 'Income'
                            ? 'badge-ok'
                            : tx.type === 'Investment'
                              ? 'badge-info'
                              : ''
                        }`}
                      >
                        {tx.type}
                      </span>
                    </td>
                    <td
                      className={`right num ${
                        tx.type === 'Income'
                          ? 'text-ok'
                          : tx.type === 'Investment'
                            ? 'text-info'
                            : ''
                      }`}
                      style={{ fontWeight: 700 }}
                    >
                      {tx.type === 'Income' ? '+' : ''}
                      {formatINR(tx.amount, { privacy, decimals: tx.amount % 1 !== 0 ? 2 : 0 })}
                    </td>
                    <td className="right" style={{ whiteSpace: 'nowrap' }}>
                      <button
                        className="icon-btn surface"
                        aria-label={`Edit ${tx.description}`}
                        onClick={() => openAddEntry({ editingTx: tx })}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        className="icon-btn surface danger"
                        aria-label={`Delete ${tx.description}`}
                        onClick={() => handleDelete(tx)}
                      >
                        <Trash2 size={15} />
                      </button>
                      {tx.type === 'Expense' && (
                        <button
                          className="icon-btn surface"
                          aria-label={tx.verdict ? `Clear verdict on ${tx.description}` : `Mark ${tx.description} Worth it`}
                          title={tx.verdict ? `Undo verdict (${tx.verdict})` : 'Quick mark Worth it'}
                          onClick={() => handleToggleVerdict(tx)}
                        >
                          <Undo2 size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="row-between" style={{ padding: '12px 16px', borderTop: '1px solid var(--border)' }}>
            <span className="text-muted" style={{ fontSize: 13 }}>
              Page {safePage + 1} of {totalPages}
            </span>
            <div className="row-wrap">
              <button className="btn btn-sm" disabled={safePage === 0} onClick={() => setPage((p) => p - 1)}>
                Previous
              </button>
              <button className="btn btn-sm" disabled={safePage >= totalPages - 1} onClick={() => setPage((p) => p + 1)}>
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

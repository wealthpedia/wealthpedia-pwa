import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Pencil, Search, Trash2, Undo2, X } from 'lucide-react';
import type { AppData } from './types';
import type { Transaction, VerdictType } from '../types';
import { db, ensureRefundCategory } from '../db';
import { useUIStore } from '../store/uiStore';
import { daysInMonth, formatDate, formatINR, formatINRShort, getCurrencyLocale } from '../lib/format';
import { buildQuickAddTemplates } from '../lib/ledger';

const PAGE_SIZE = 100;
type SortField = 'date' | 'amount' | 'category' | 'description' | 'type';

export function LedgerPage({ data }: { data: AppData }) {
  const { transactions, categories, settings, today } = data;
  const { openAddEntry, pushToast, ledgerPrefill, clearLedgerPrefill } = useUIStore();
  const privacy = settings.privacyMode;

  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterCat, setFilterCat] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(0);
  const [ratingTxId, setRatingTxId] = useState<string | null>(null);

  useEffect(() => {
    if (!ledgerPrefill) return;
    if (ledgerPrefill.category) {
      setFilterCat(ledgerPrefill.category);
    }
    if (ledgerPrefill.month) {
      const m = ledgerPrefill.month;
      const dim = daysInMonth(m);
      setDateFrom(`${m}-01`);
      setDateTo(`${m}-${String(dim).padStart(2, '0')}`);
    }
    setPage(0);
    clearLedgerPrefill();
  }, [ledgerPrefill, clearLedgerPrefill]);

  const templates = useMemo(() => buildQuickAddTemplates(transactions, 8), [transactions]);

  const handleSortField = (field: SortField) => {
    if (sortBy === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'date' || field === 'amount' ? 'desc' : 'asc');
    }
    setPage(0);
  };

  const sortDirLabel =
    sortBy === 'date'
      ? sortDir === 'desc'
        ? 'Newest first'
        : 'Oldest first'
      : sortBy === 'amount'
        ? sortDir === 'desc'
          ? 'High → Low'
          : 'Low → High'
        : sortDir === 'asc'
          ? 'A → Z'
          : 'Z → A';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mult = sortDir === 'asc' ? 1 : -1;
    return transactions
      .filter((tx) => {
        if (q && !tx.description.toLowerCase().includes(q) && !tx.categoryName.toLowerCase().includes(q)) return false;
        if (filterType && tx.type !== filterType) return false;
        if (filterCat && tx.categoryName !== filterCat) return false;
        if (dateFrom && tx.date < dateFrom) return false;
        if (dateTo && tx.date > dateTo) return false;
        return true;
      })
      .sort((a, b) => {
        let cmp = 0;
        switch (sortBy) {
          case 'date':
            cmp = a.date.localeCompare(b.date);
            break;
          case 'amount':
            cmp = a.amount - b.amount;
            break;
          case 'category':
            cmp = a.categoryName.localeCompare(b.categoryName);
            break;
          case 'description':
            cmp = a.description.localeCompare(b.description);
            break;
          case 'type':
            cmp = a.type.localeCompare(b.type);
            break;
        }
        if (cmp !== 0) return cmp * mult;
        // Tie-breaker: latest entry first
        return b.date.localeCompare(a.date) || b.createdAt - a.createdAt;
      });
  }, [transactions, search, filterType, filterCat, dateFrom, dateTo, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const clearFilters = () => {
    setSearch('');
    setFilterType('');
    setFilterCat('');
    setDateFrom('');
    setDateTo('');
    setSortBy('date');
    setSortDir('desc');
    setPage(0);
  };

  const renderSortHeader = (field: SortField, label: string, alignRight = false) => {
    const active = sortBy === field;
    const Icon = !active ? ArrowUpDown : sortDir === 'asc' ? ArrowUp : ArrowDown;
    return (
      <th className={alignRight ? 'right' : undefined}>
        <button
          type="button"
          onClick={() => handleSortField(field)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            background: 'none',
            border: 'none',
            padding: 0,
            font: 'inherit',
            fontWeight: 700,
            color: active ? 'var(--accent, #29B6E8)' : 'inherit',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
          aria-label={`Sort by ${label}`}
        >
          <span>{label}</span>
          <Icon size={13} style={{ opacity: active ? 1 : 0.45 }} />
        </button>
      </th>
    );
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

  const handleRefundTx = async (tx: Transaction) => {
    const refundCat = await ensureRefundCategory();
    const trimmed = tx.description.trim();
    const refundDesc = trimmed.toLowerCase().startsWith('refund')
      ? trimmed
      : `Refund: ${trimmed}`;
    openAddEntry({
      date: today,
      description: refundDesc,
      amount: String(tx.amount),
      categoryName: refundCat,
    });
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <h1 className="page-title">Ledger</h1>
          <span className="page-subtitle" style={{ margin: 0, fontWeight: 600 }}>
            {filtered.length.toLocaleString(getCurrencyLocale())} {filtered.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>
      </div>

      {/* Filters & Sorting */}
      <div className="card stack">
        <div className="form-grid form-grid-3">
          <div className="field" style={{ position: 'relative' }}>
            <div style={{ position: 'relative' }}>
              <Search size={16} style={{ position: 'absolute', left: 12, top: 14, color: 'var(--muted)' }} />
              <input
                id="led-search"
                className="input"
                aria-label="Search"
                style={{ paddingLeft: 36 }}
                placeholder="Search description or category…"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(0); }}
              />
            </div>
          </div>
          <div className="field">
            <select
              id="led-type"
              className="select"
              aria-label="Type"
              value={filterType}
              onChange={(e) => { setFilterType(e.target.value); setPage(0); }}
            >
              <option value="">All types</option>
              <option value="Expense">Expense</option>
              <option value="Income">Income</option>
              <option value="Investment">Investment</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div className="field">
            <select
              id="led-cat"
              className="select"
              aria-label="Category"
              value={filterCat}
              onChange={(e) => { setFilterCat(e.target.value); setPage(0); }}
            >
              <option value="">All categories</option>
              {categories.filter((c) => !c.archived).map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          </div>
          <div className="field">
            <div className="mc-date-field">
              <input
                id="led-from"
                className={`input ${!dateFrom ? 'is-empty' : ''}`}
                type="date"
                aria-label="From date"
                value={dateFrom}
                onChange={(e) => { setDateFrom(e.target.value); setPage(0); }}
              />
              {!dateFrom && (
                <span className="mc-date-placeholder" aria-hidden="true">
                  From date
                </span>
              )}
            </div>
          </div>
          <div className="field">
            <div className="mc-date-field">
              <input
                id="led-to"
                className={`input ${!dateTo ? 'is-empty' : ''}`}
                type="date"
                aria-label="To date"
                value={dateTo}
                onChange={(e) => { setDateTo(e.target.value); setPage(0); }}
              />
              {!dateTo && (
                <span className="mc-date-placeholder" aria-hidden="true">
                  To date
                </span>
              )}
            </div>
          </div>
          <div className="field">
            <div style={{ display: 'flex', gap: 6, minWidth: 0 }}>
              <select
                id="led-sort"
                className="select"
                aria-label="Sort by"
                style={{ flex: 1, minWidth: 0 }}
                value={sortBy}
                onChange={(e) => {
                  const next = e.target.value as SortField;
                  setSortBy(next);
                  setSortDir(next === 'date' || next === 'amount' ? 'desc' : 'asc');
                  setPage(0);
                }}
              >
                <option value="date">Sort: Date</option>
                <option value="amount">Sort: Amount</option>
                <option value="category">Sort: Category</option>
                <option value="description">Sort: Description</option>
                <option value="type">Sort: Type</option>
              </select>
              <button
                type="button"
                className="btn btn-sm"
                style={{ whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}
                onClick={() => { setSortDir((d) => (d === 'asc' ? 'desc' : 'asc')); setPage(0); }}
                aria-label="Toggle sort order"
                title={`Sorted: ${sortDirLabel}. Tap to reverse.`}
              >
                {sortDir === 'desc' ? <ArrowDown size={14} /> : <ArrowUp size={14} />}
                <span>{sortDirLabel}</span>
              </button>
            </div>
          </div>
        </div>
        {(search || filterType || filterCat || dateFrom || dateTo || sortBy !== 'date' || sortDir !== 'desc') && (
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
                {renderSortHeader('date', 'Date')}
                {renderSortHeader('description', 'Description')}
                {renderSortHeader('category', 'Category')}
                {renderSortHeader('type', 'Type')}
                {renderSortHeader('amount', 'Amount', true)}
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
                          {(['Worth it', 'Unsure', 'Regret'] as const).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              className={`verdict-capsule ${
                                opt === 'Worth it'
                                  ? 'verdict-worth'
                                  : opt === 'Unsure'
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
                                : tx.verdict === 'Unsure' || (tx.verdict as string) === 'Meh'
                                  ? 'verdict-meh'
                                  : 'verdict-regret'
                            }`}
                            title="Tap to change verdict"
                            onClick={() => {
                              if (tx.type === 'Expense') setRatingTxId(tx.id);
                            }}
                          >
                            {(tx.verdict as string) === 'Meh' ? 'Unsure' : tx.verdict}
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
                          aria-label={`Refund ${tx.description}`}
                          title="Refund entry (add as income)"
                          onClick={() => handleRefundTx(tx)}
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

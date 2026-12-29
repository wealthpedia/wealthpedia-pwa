import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { AppData } from './types';
import type { CalendarItem, CalendarKind, RepeatType, SegmentType } from '../types';
import { addTransaction, db } from '../db';
import {
  evaluateCalendarItem,
  getCalendarSummaryForMonth,
  nextDueDate,
  type CalendarItemView,
} from '../lib/calendar';
import { formatDate, formatINR, getCurrencySymbol, uuid } from '../lib/format';
import { useUIStore } from '../store/uiStore';

const QUICK_PICKS: {
  name: string;
  kind: CalendarKind;
  repeat: RepeatType;
  amountType: SegmentType;
}[] = [
  { name: 'Salary', kind: 'In', repeat: 'Monthly', amountType: 'Fixed' },
  { name: 'House Rent', kind: 'Out', repeat: 'Monthly', amountType: 'Fixed' },
  { name: 'Loan EMI', kind: 'Out', repeat: 'Monthly', amountType: 'Fixed' },
  { name: 'SIP', kind: 'Out', repeat: 'Monthly', amountType: 'Fixed' },
  { name: 'Electricity', kind: 'Out', repeat: 'Monthly', amountType: 'Variable' },
  { name: 'Health Insurance', kind: 'Out', repeat: 'Yearly', amountType: 'Fixed' },
  { name: 'Vehicle Insurance', kind: 'Out', repeat: 'Yearly', amountType: 'Fixed' },
  { name: 'School Fees', kind: 'Out', repeat: 'Quarterly', amountType: 'Fixed' },
  { name: 'Diwali', kind: 'Out', repeat: 'Yearly', amountType: 'Fixed' },
];

export function CalendarPage({ data }: { data: AppData }) {
  const { calendarItems, transactions, categories, today, currentMonth, settings } = data;
  const privacy = settings.privacyMode;
  const pushToast = useUIStore((s) => s.pushToast);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CalendarItem | null>(null);
  const [paying, setPaying] = useState<CalendarItemView | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(today);
  const [payLogLedger, setPayLogLedger] = useState(true);
  const [confirmLogAll, setConfirmLogAll] = useState(false);

  // Form fields
  const [name, setName] = useState('');
  const [kind, setKind] = useState<CalendarKind>('Out');
  const [amount, setAmount] = useState('');
  const [amountType, setAmountType] = useState<SegmentType>('Fixed');
  const [dueDate, setDueDate] = useState(today);
  const [repeat, setRepeat] = useState<RepeatType>('Monthly');
  const [endDate, setEndDate] = useState('');
  const [categoryName, setCategoryName] = useState('');

  const views = useMemo(
    () =>
      calendarItems
        .map((it) => evaluateCalendarItem(it, transactions, today))
        .sort((a, b) => a.item.dueDate.localeCompare(b.item.dueDate)),
    [calendarItems, transactions, today]
  );

  const summary = useMemo(
    () => getCalendarSummaryForMonth(views, currentMonth),
    [views, currentMonth]
  );

  const overdue = views.filter((v) => v.days < 0);
  const restOfMonth = views.filter(
    (v) => v.days >= 0 && v.item.dueDate.slice(0, 7) === currentMonth
  );
  const comingUp = views.filter((v) => v.item.dueDate.slice(0, 7) > currentMonth);

  const batchLoggable = views.filter(
    (v) => v.days <= 0 && v.item.amountType === 'Fixed' && !v.looksPaidTx
  );

  const openNew = (preset?: (typeof QUICK_PICKS)[number]) => {
    setEditing(null);
    setName(preset?.name ?? '');
    setKind(preset?.kind ?? 'Out');
    setAmount('');
    setAmountType(preset?.amountType ?? 'Fixed');
    setDueDate(today);
    setRepeat(preset?.repeat ?? 'Monthly');
    setEndDate('');
    const matchedCat = preset
      ? categories.find((c) =>
          c.name.toLowerCase().includes(preset.name.toLowerCase().split(' ')[0])
        )
      : undefined;
    setCategoryName(matchedCat?.name ?? '');
    setFormOpen(true);
  };

  const openEdit = (item: CalendarItem) => {
    setEditing(item);
    setName(item.name);
    setKind(item.kind);
    setAmount(String(item.amount));
    setAmountType(item.amountType);
    setDueDate(item.dueDate);
    setRepeat(item.repeat);
    setEndDate(item.endDate ?? '');
    setCategoryName(item.categoryName);
    setFormOpen(true);
  };

  const saveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmt = Number(amount);
    if (!name.trim() || !categoryName || !(numAmt > 0) || !dueDate) return;
    const now = Date.now();
    const record: CalendarItem = {
      id: editing?.id ?? uuid(),
      createdAt: editing?.createdAt ?? now,
      updatedAt: now,
      name: name.trim(),
      kind,
      amount: Math.round(numAmt * 100) / 100,
      amountType,
      dueDate,
      anchorDay: Number(dueDate.slice(8, 10)),
      repeat,
      endDate: endDate || null,
      categoryName,
    };
    await db.calendarItems.put(record);
    pushToast({ text: `Saved "${record.name}"`, tone: 'ok' });
    setFormOpen(false);
  };

  const confirmLooksPaid = async (item: CalendarItem) => {
    const next = nextDueDate(item);
    if (!next) await db.calendarItems.delete(item.id);
    else await db.calendarItems.update(item.id, { dueDate: next, updatedAt: Date.now() });
    pushToast({ text: `Confirmed "${item.name}".`, tone: 'ok' });
  };

  const openPayModal = (v: CalendarItemView) => {
    setPaying(v);
    setPayAmount(v.item.amountType === 'Variable' ? '' : String(v.expected));
    setPayDate(v.days < 0 ? v.item.dueDate : today);
    setPayLogLedger(true);
  };

  const handleMarkPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paying) return;
    const amt = Number(payAmount);
    if (!(amt > 0)) return;
    await db.transaction('rw', db.transactions, db.calendarItems, async () => {
      if (payLogLedger) {
        await addTransaction({
          date: payDate,
          description: paying.item.name,
          amount: amt,
          categoryName: paying.item.categoryName,
          verdict: null,
          source: 'calendar',
        });
      }
      const next = nextDueDate(paying.item);
      if (!next) {
        await db.calendarItems.delete(paying.item.id);
      } else {
        const update: Partial<CalendarItem> = {
          dueDate: next,
          updatedAt: Date.now(),
        };
        if (
          paying.item.amountType === 'Fixed' &&
          Math.abs(amt - paying.item.amount) > 0.5
        ) {
          update.amount = Math.round(amt * 100) / 100;
        }
        await db.calendarItems.update(paying.item.id, update);
      }
    });
    pushToast({
      text: `${paying.item.kind === 'In' ? 'Received' : 'Paid'} ${paying.item.name} (${formatINR(amt, { privacy })})`,
      tone: 'ok',
    });
    setPaying(null);
  };

  const handleLogAllDue = async () => {
    await db.transaction('rw', db.transactions, db.calendarItems, async () => {
      for (const v of batchLoggable) {
        await addTransaction({
          date: v.item.dueDate,
          description: v.item.name,
          amount: v.item.amount,
          categoryName: v.item.categoryName,
          verdict: null,
          source: 'calendar',
        });
        const next = nextDueDate(v.item);
        if (!next) await db.calendarItems.delete(v.item.id);
        else await db.calendarItems.update(v.item.id, { dueDate: next, updatedAt: Date.now() });
      }
    });
    pushToast({ text: `Logged ${batchLoggable.length} due items.`, tone: 'ok' });
    setConfirmLogAll(false);
  };

  const eligibleCats = categories.filter((c) =>
    !c.archived && (kind === 'In' ? c.type === 'Income' : c.type === 'Expense' || c.type === 'Investment')
  );

  const renderSection = (title: string, list: CalendarItemView[]) => {
    if (list.length === 0) return null;
    const sumIn = list.filter((v) => v.item.kind === 'In').reduce((s, v) => s + v.expected, 0);
    const sumOut = list.filter((v) => v.item.kind === 'Out').reduce((s, v) => s + v.expected, 0);
    return (
      <div className="card">
        <div className="card-header">
          <div className="card-title">{title}</div>
          <div className="text-muted num" style={{ fontSize: 13 }}>
            {sumIn > 0 ? `+${formatINR(sumIn, { privacy })} in` : ''}
            {sumIn > 0 && sumOut > 0 ? ' · ' : ''}
            {sumOut > 0 ? `${formatINR(sumOut, { privacy })} out` : ''}
          </div>
        </div>
        {list.map((v) => (
          <div key={v.item.id} className="list-row" style={{ flexWrap: 'wrap' }}>
            <div className="row-main" style={{ minWidth: 220 }}>
              <div className="row-title">
                {v.item.kind === 'In' ? (
                  <ArrowDownLeft size={15} className="text-ok" style={{ verticalAlign: -2 }} />
                ) : (
                  <ArrowUpRight size={15} className="text-err" style={{ verticalAlign: -2 }} />
                )}{' '}
                {v.item.name}{' '}
                <span className="badge" style={{ marginLeft: 4 }}>
                  {v.item.repeat}
                </span>
                {v.item.amountType === 'Variable' && (
                  <span className="badge badge-info" style={{ marginLeft: 4 }}>variable</span>
                )}
              </div>
              <div className="row-sub">
                <strong className="num">
                  {v.item.amountType === 'Variable' ? 'about ' : ''}
                  {formatINR(v.expected, { privacy })}
                </strong>{' '}
                ·{' '}
                <span
                  className={
                    v.status === 'overdue' ? 'text-err' : v.status === 'soon' ? 'text-warn' : ''
                  }
                >
                  {v.countdownLabel}
                </span>{' '}
                ({formatDate(v.item.dueDate)}) · {v.item.categoryName}
                {v.paymentsLeft !== null ? ` · ${v.paymentsLeft} payments left` : ''}
              </div>
              {v.looksPaidTx && (
                <div className="text-ok" style={{ fontSize: 12.5, marginTop: 3 }}>
                  Looks paid on {formatDate(v.looksPaidTx.date)} ({formatINR(v.looksPaidTx.amount, { privacy })}).
                </div>
              )}
              {v.item.kind === 'Out' && v.isLongCycle && v.days > 30 && (
                <div className="text-info" style={{ fontSize: 12.5, marginTop: 3 }}>
                  Set aside {formatINR(v.setAsidePerMonth, { privacy })}/month to have it ready
                  {v.steady !== null && v.setAsidePerMonth > v.steady + 1
                    ? ` (steady pace: ${formatINR(v.steady, { privacy })}/mo)`
                    : ''}
                </div>
              )}
            </div>
            <div className="row-wrap">
              {v.looksPaidTx ? (
                <button className="btn btn-sm btn-primary" onClick={() => confirmLooksPaid(v.item)}>
                  <CheckCircle2 size={14} /> Confirm
                </button>
              ) : (
                <button className="btn btn-sm btn-primary" onClick={() => openPayModal(v)}>
                  {v.item.kind === 'In' ? 'Received' : 'Mark paid'}
                </button>
              )}
              <button
                className="icon-btn surface"
                aria-label={`Edit ${v.item.name}`}
                onClick={() => openEdit(v.item)}
              >
                <Pencil size={15} />
              </button>
              <button
                className="icon-btn surface danger"
                aria-label={`Delete ${v.item.name}`}
                onClick={async () => {
                  if (confirm(`Delete "${v.item.name}"? Ledger entries will not be touched.`)) {
                    await db.calendarItems.delete(v.item.id);
                  }
                }}
              >
                <Trash2 size={15} />
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Money calendar</h1>
          <p className="page-subtitle">
            Recurring income, rent, EMIs, SIPs, utilities, and big periodic bills in one place.
          </p>
        </div>
        <div className="header-actions">
          {batchLoggable.length > 0 && (
            <button className="btn" onClick={() => setConfirmLogAll(true)}>
              Log all due ({batchLoggable.length})
            </button>
          )}
          <button className="btn btn-primary" onClick={() => openNew()}>
            <Plus size={16} /> Add item
          </button>
        </div>
      </div>

      <div className="kpi-grid-4">
        <div className="card card-compact">
          <div className="kpi-label">Still coming in</div>
          <div className="kpi-value text-ok">{formatINR(summary.stillInThisMonth, { privacy })}</div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Still going out</div>
          <div className="kpi-value">{formatINR(summary.stillOutThisMonth, { privacy })}</div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Net rest of month</div>
          <div className={`kpi-value ${summary.netThisMonth >= 0 ? 'text-ok' : 'text-err'}`}>
            {formatINR(summary.netThisMonth, { privacy, signed: true })}
          </div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Set aside this month</div>
          <div className="kpi-value text-info">{formatINR(summary.setAsideThisMonth, { privacy })}</div>
          <div className="kpi-meta">for big bills &gt; 30 days away</div>
        </div>
      </div>

      <div className="card card-compact">
        <div className="kpi-label" style={{ marginBottom: 8 }}>Quick picks</div>
        <div className="chip-strip">
          {QUICK_PICKS.map((p) => (
            <button key={p.name} className="chip" onClick={() => openNew(p)}>
              <Plus size={13} /> {p.name}
            </button>
          ))}
        </div>
      </div>

      {views.length === 0 ? (
        <div className="card empty-state">
          <p>No Money calendar items yet. Use a quick pick above to add salary, rent, or bills.</p>
        </div>
      ) : (
        <>
          {renderSection('Overdue', overdue)}
          {renderSection('Rest of this month', restOfMonth)}
          {renderSection('Coming up', comingUp)}
        </>
      )}

      {formOpen && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setFormOpen(false)}>
          <div className="modal" role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 className="modal-title">{editing ? 'Edit item' : 'Add calendar item'}</h2>
              <button className="icon-btn surface" onClick={() => setFormOpen(false)}><X size={20} /></button>
            </div>
            <form className="stack" onSubmit={saveItem}>
              <div className="form-grid form-grid-2">
                <div className="field">
                  <label>Name (ledger description)</label>
                  <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
                </div>
                <div className="field">
                  <label>Kind</label>
                  <select className="select" value={kind} onChange={(e) => setKind(e.target.value as CalendarKind)}>
                    <option value="Out">Money out</option>
                    <option value="In">Money in</option>
                  </select>
                </div>
                <div className="field">
                  <label>Amount ({getCurrencySymbol()})</label>
                  <input className="input num" type="number" step="0.01" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
                </div>
                <div className="field">
                  <label>Amount type</label>
                  <select className="select" value={amountType} onChange={(e) => setAmountType(e.target.value as SegmentType)}>
                    <option value="Fixed">Fixed</option>
                    <option value="Variable">Variable</option>
                  </select>
                </div>
                <div className="field">
                  <label>Next due date</label>
                  <input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required />
                </div>
                <div className="field">
                  <label>Repeat</label>
                  <select className="select" value={repeat} onChange={(e) => setRepeat(e.target.value as RepeatType)}>
                    {(['Monthly', 'Weekly', 'Quarterly', 'Half-yearly', 'Yearly', 'Once'] as const).map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Category</label>
                  <select className="select" value={categoryName} onChange={(e) => setCategoryName(e.target.value)} required>
                    <option value="">Choose category…</option>
                    {eligibleCats.map((c) => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>End date (optional)</label>
                  <input className="input" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setFormOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {paying && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setPaying(null)}>
          <div className="modal" role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 className="modal-title">
                {paying.item.kind === 'In' ? 'Received' : 'Mark paid'}: {paying.item.name}
              </h2>
              <button className="icon-btn surface" onClick={() => setPaying(null)}><X size={20} /></button>
            </div>
            <form className="stack" onSubmit={handleMarkPaid}>
              <div className="field">
                <label>
                  Amount ({getCurrencySymbol()})
                  {paying.item.amountType === 'Variable'
                    ? ` · usually about ${formatINR(paying.expected, { privacy })}`
                    : ''}
                </label>
                <input
                  className="input num"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <div className="field">
                <label>Date</label>
                <input className="input" type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} required />
              </div>
              <label className="checkbox-row">
                <input type="checkbox" checked={payLogLedger} onChange={(e) => setPayLogLedger(e.target.checked)} />
                <span>Log in Ledger as {paying.item.categoryName}</span>
              </label>
              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setPaying(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Confirm</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {confirmLogAll && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setConfirmLogAll(false)}>
          <div className="modal" role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 className="modal-title">Log all due fixed items</h2>
              <button className="icon-btn surface" onClick={() => setConfirmLogAll(false)}><X size={20} /></button>
            </div>
            <div className="stack-sm">
              {batchLoggable.map((v) => (
                <div key={v.item.id} className="row-between" style={{ fontSize: 14 }}>
                  <span>{v.item.name} ({formatDate(v.item.dueDate)})</span>
                  <strong className="num">{formatINR(v.item.amount, { privacy })}</strong>
                </div>
              ))}
            </div>
            <p className="text-muted" style={{ fontSize: 13 }}>
              Variable items are left for you to enter manually.
            </p>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={() => setConfirmLogAll(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleLogAllDue}>Log {batchLoggable.length} items</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

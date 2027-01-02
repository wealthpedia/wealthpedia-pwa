import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Pencil,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import type { AppData } from './types';
import type { CalendarItem, CalendarKind, RepeatType, SegmentType } from '../types';
import { addTransaction, autoPostDueFixedCalendarItems, db } from '../db';
import {
  evaluateCalendarItem,
  nextDueDate,
  type CalendarItemView,
} from '../lib/calendar';
import { resolveCategoryIcon } from '../lib/categoryIcons';
import { formatDate, formatINR, getCurrencySymbol, uuid } from '../lib/format';
import { useUIStore } from '../store/uiStore';

const REPEAT_OPTIONS: RepeatType[] = [
  'Monthly',
  'Weekly',
  'Quarterly',
  'Half-yearly',
  'Yearly',
  'Once',
];

const AMOUNT_TYPE_OPTIONS: { value: SegmentType; label: string }[] = [
  { value: 'Fixed', label: 'Fixed (same every time)' },
  { value: 'Variable', label: 'Variable (estimated)' },
];

interface DropdownOption {
  value: string;
  label: string;
}

function PlaceholderSelect({
  id,
  ariaLabel,
  placeholder,
  value,
  options,
  onChange,
}: {
  id: string;
  ariaLabel: string;
  placeholder: string;
  value: string;
  options: DropdownOption[];
  onChange: (val: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const selected = options.find((o) => o.value === value);

  return (
    <div ref={rootRef} className={`mc-dd ${open ? 'open' : ''}`}>
      <button
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`mc-dd-trigger ${!selected ? 'is-placeholder' : ''}`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="mc-dd-label">{selected ? selected.label : placeholder}</span>
        <ChevronDown size={16} className="mc-dd-chev" aria-hidden="true" />
      </button>
      {open && (
        <div className="mc-dd-menu" role="listbox" aria-label={ariaLabel}>
          {options.length === 0 ? (
            <div className="mc-dd-empty">No options</div>
          ) : (
            options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`mc-dd-option ${isSelected ? 'selected' : ''}`}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                >
                  <span>{opt.label}</span>
                  {isSelected && <Check size={14} aria-hidden="true" />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export function CalendarPage({ data }: { data: AppData }) {
  const { calendarItems, transactions, categories, today, settings } = data;
  const privacy = settings.privacyMode;
  const { goBack, pushToast } = useUIStore();
  const topRef = useRef<HTMLDivElement>(null);

  const [editing, setEditing] = useState<CalendarItem | null>(null);
  const [paying, setPaying] = useState<CalendarItemView | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(today);
  const [payLogLedger, setPayLogLedger] = useState(true);

  // Inline form fields
  const [kind, setKind] = useState<CalendarKind>('Out');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [repeat, setRepeat] = useState<RepeatType | ''>('');
  const [categoryName, setCategoryName] = useState('');
  const [amountType, setAmountType] = useState<SegmentType | ''>('');
  const [endDate, setEndDate] = useState('');
  const [formError, setFormError] = useState('');
  const [bannerText, setBannerText] = useState('');
  const bannerTimer = useRef<number | null>(null);

  const showBanner = (text: string) => {
    setBannerText(text);
    if (bannerTimer.current) window.clearTimeout(bannerTimer.current);
    bannerTimer.current = window.setTimeout(() => setBannerText(''), 3000);
  };

  useEffect(() => {
    let active = true;
    autoPostDueFixedCalendarItems(today)
      .then((res) => {
        if (active && res.postedCount > 0) {
          showBanner(
            res.postedCount === 1
              ? `Auto-posted "${res.postedItems[0].description}" to Ledger`
              : `Auto-posted ${res.postedCount} fixed items to Ledger`
          );
        }
      })
      .catch(() => {
        // Ignore transient storage errors
      });
    return () => {
      active = false;
    };
  }, [today]);

  const views = useMemo(
    () =>
      calendarItems
        .map((it) => evaluateCalendarItem(it, transactions, today))
        .sort((a, b) => a.item.dueDate.localeCompare(b.item.dueDate)),
    [calendarItems, transactions, today]
  );

  const catByName = useMemo(
    () => new Map(categories.map((c) => [c.name, c])),
    [categories]
  );

  const eligibleCats = useMemo(
    () =>
      categories.filter(
        (c) =>
          !c.archived &&
          (kind === 'In'
            ? c.type === 'Income'
            : c.type === 'Expense' || c.type === 'Investment')
      ),
    [categories, kind]
  );

  const resetForm = () => {
    setEditing(null);
    setKind('Out');
    setName('');
    setAmount('');
    setDueDate('');
    setRepeat('');
    setCategoryName('');
    setAmountType('');
    setEndDate('');
    setFormError('');
  };

  const switchDirection = (nextKind: CalendarKind) => {
    setKind(nextKind);
    setFormError('');
    if (categoryName) {
      const cat = catByName.get(categoryName);
      const valid =
        cat &&
        (nextKind === 'In'
          ? cat.type === 'Income'
          : cat.type === 'Expense' || cat.type === 'Investment');
      if (!valid) setCategoryName('');
    }
  };

  const openEdit = (item: CalendarItem) => {
    setEditing(item);
    setKind(item.kind);
    setName(item.name);
    setAmount(String(item.amount));
    setDueDate(item.dueDate);
    setRepeat(item.repeat);
    setCategoryName(item.categoryName);
    setAmountType(item.amountType);
    setEndDate(item.endDate ?? '');
    setFormError('');
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const saveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    const numAmt = Number(amount);
    if (!trimmed) {
      setFormError('Enter a name for this scheduled item.');
      return;
    }
    if (!(numAmt > 0)) {
      setFormError('Enter a valid amount greater than 0.');
      return;
    }
    if (!dueDate) {
      setFormError('Choose the next due date.');
      return;
    }
    if (!categoryName) {
      setFormError('Choose a ledger category.');
      return;
    }
    const duplicate = calendarItems.some(
      (it) =>
        it.id !== editing?.id &&
        it.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      setFormError('Each item needs a different name.');
      return;
    }

    const resolvedRepeat: RepeatType = repeat || 'Monthly';
    const resolvedAmountType: SegmentType = amountType || 'Fixed';
    const now = Date.now();
    const record: CalendarItem = {
      id: editing?.id ?? uuid(),
      createdAt: editing?.createdAt ?? now,
      updatedAt: now,
      name: trimmed,
      kind,
      amount: Math.round(numAmt * 100) / 100,
      amountType: resolvedAmountType,
      dueDate,
      anchorDay: Number(dueDate.slice(8, 10)),
      repeat: resolvedRepeat,
      endDate: endDate || null,
      categoryName,
    };
    await db.calendarItems.put(record);
    let banner = editing
      ? `Updated "${record.name}"`
      : `Added "${record.name}" to Money Calendar`;
    if (record.amountType === 'Fixed' && record.dueDate <= today) {
      const res = await autoPostDueFixedCalendarItems(today);
      if (res.postedCount === 1) {
        banner = `Auto-posted "${res.postedItems[0].description}" (${formatINR(res.postedItems[0].amount, { privacy })}) to Ledger`;
      } else if (res.postedCount > 1) {
        banner = `Saved "${record.name}" & auto-posted ${res.postedCount} due entries to Ledger`;
      } else if (res.skippedDuplicates > 0) {
        banner = `Saved "${record.name}" (matching entry already in Ledger)`;
      }
    }
    showBanner(banner);
    resetForm();
  };

  const handleDelete = async (item: CalendarItem) => {
    const snap = { ...item };
    await db.calendarItems.delete(item.id);
    if (editing?.id === item.id) resetForm();
    pushToast({
      text: `Deleted "${item.name}"`,
      tone: 'info',
      undoAction: async () => {
        await db.calendarItems.put(snap);
      },
    });
  };

  const confirmLooksPaid = async (item: CalendarItem) => {
    const next = nextDueDate(item);
    if (!next) await db.calendarItems.delete(item.id);
    else {
      await db.calendarItems.update(item.id, {
        dueDate: next,
        updatedAt: Date.now(),
      });
    }
    showBanner(`Confirmed "${item.name}"`);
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
    const resolvedType =
      catByName.get(paying.item.categoryName)?.type ??
      (paying.item.kind === 'In' ? 'Income' : 'Expense');
    await db.transaction(
      'rw',
      db.transactions,
      db.calendarItems,
      db.categories,
      async () => {
        if (payLogLedger) {
          await addTransaction({
            date: payDate,
            description: paying.item.name,
            amount: amt,
            categoryName: paying.item.categoryName,
            type: resolvedType,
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
      }
    );
    showBanner(
      `${paying.item.kind === 'In' ? 'Received' : 'Paid'} ${paying.item.name} (${formatINR(amt, { privacy })})`
    );
    setPaying(null);
  };

  const currencySymbol = getCurrencySymbol();

  return (
    <div ref={topRef} className="cat-page-inner">
      {/* Contextual Task Flow Header */}
      <div className="mc-header">
        <div className="mc-header-left">
          <button
            type="button"
            className="record-back-btn"
            aria-label="Back"
            onClick={goBack}
          >
            <ArrowLeft size={20} />
          </button>
          <h1 className="cat-title">Money Calendar</h1>
        </div>
        <span className="mc-active-count">{views.length} active</span>
      </div>

      {/* Add / Edit Form Card */}
      <section aria-label={editing ? 'Edit scheduled item' : 'Add scheduled item'}>
        <form
          className={`mc-form-card ${editing ? 'is-editing' : ''}`}
          onSubmit={saveItem}
          noValidate
        >
          {/* Money Direction */}
          <div className="mc-dir-toggle" role="radiogroup" aria-label="Money direction">
            <button
              type="button"
              role="radio"
              aria-checked={kind === 'Out'}
              className={`mc-dir-btn ${kind === 'Out' ? 'active' : ''}`}
              onClick={() => switchDirection('Out')}
            >
              Going out
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={kind === 'In'}
              className={`mc-dir-btn ${kind === 'In' ? 'active' : ''}`}
              onClick={() => switchDirection('In')}
            >
              Coming in
            </button>
          </div>

          {/* Name */}
          <div className="mc-field">
            <input
              type="text"
              className="mc-input"
              aria-label="Name"
              placeholder="Name (e.g. House Rent)"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (formError) setFormError('');
              }}
              required
            />
            <p className="mc-helper">
              Each item needs a different name. It&apos;s also the Ledger description.
            </p>
          </div>

          {/* Amount & Next date */}
          <div className="mc-grid-2">
            <input
              id="mc-amount-input"
              type="number"
              step="0.01"
              min="0.01"
              inputMode="decimal"
              aria-label="Amount"
              className="mc-input num"
              placeholder={`Amount (${currencySymbol})`}
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                if (formError) setFormError('');
              }}
              required
            />
            <div className="mc-date-field">
              <input
                id="mc-next-date-input"
                type="date"
                aria-label="Next date"
                className={`mc-input num ${!dueDate ? 'is-empty' : ''}`}
                value={dueDate}
                onChange={(e) => {
                  setDueDate(e.target.value);
                  if (formError) setFormError('');
                }}
                required
              />
              {!dueDate && (
                <span className="mc-date-placeholder" aria-hidden="true">
                  Next date
                </span>
              )}
            </div>
          </div>

          {/* Repeats & Ledger category */}
          <div className="mc-grid-2">
            <PlaceholderSelect
              id="mc-repeats-select"
              ariaLabel="Repeats"
              placeholder="Repeats"
              value={repeat}
              options={REPEAT_OPTIONS.map((r) => ({ value: r, label: r }))}
              onChange={(val) => setRepeat(val as RepeatType)}
            />
            <PlaceholderSelect
              id="mc-category-select"
              ariaLabel="Ledger category"
              placeholder="Ledger category"
              value={categoryName}
              options={eligibleCats.map((c) => ({ value: c.name, label: c.name }))}
              onChange={(val) => {
                setCategoryName(val);
                if (formError) setFormError('');
              }}
            />
          </div>

          {/* Amount type & Ends on (optional) */}
          <div className="mc-field">
            <div className="mc-grid-2">
              <PlaceholderSelect
                id="mc-amount-type-select"
                ariaLabel="Amount type"
                placeholder="Amount type"
                value={amountType}
                options={AMOUNT_TYPE_OPTIONS}
                onChange={(val) => setAmountType(val as SegmentType)}
              />
              <div className="mc-end-clear mc-date-field">
                <input
                  id="mc-ends-on-input"
                  type="date"
                  aria-label="Ends on (optional)"
                  className={`mc-input num ${!endDate ? 'is-empty' : ''}`}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
                {!endDate && (
                  <span className="mc-date-placeholder" aria-hidden="true">
                    Ends on (optional)
                  </span>
                )}
                {endDate && (
                  <button
                    type="button"
                    className="mc-end-clear-btn"
                    aria-label="Clear end date"
                    onClick={() => setEndDate('')}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>
            <p className="mc-helper">
              {amountType === 'Variable'
                ? 'Variable items wait for you to enter the actual amount.'
                : 'Fixed items auto-post to Ledger on the set date.'}
            </p>
          </div>

          {formError && <p className="mc-error" role="alert">{formError}</p>}

          {/* Form Actions */}
          <div className="mc-form-actions">
            <button type="button" className="mc-btn-cancel" onClick={resetForm}>
              Cancel
            </button>
            <button type="submit" className="mc-btn-add">
              {editing ? 'Save' : 'Add'}
            </button>
          </div>
        </form>
      </section>

      {/* Inline Feedback Banner */}
      {bannerText && (
        <div className="mc-toast-banner" role="status">
          <CheckCircle2 size={18} />
          <span>{bannerText}</span>
        </div>
      )}

      {/* Scheduled Items List */}
      <section aria-label="Scheduled items" className="stack-sm">
        <div className="mc-section-head">
          <h2 className="mc-section-label">Scheduled items</h2>
        </div>

        <div className="mc-list-card">
          {views.length === 0 ? (
            <div className="cat-empty">
              No scheduled items yet. Add salary, rent, bills, or investments above.
            </div>
          ) : (
            views.map((v) => {
              const cat = catByName.get(v.item.categoryName);
              const isIncome = v.item.kind === 'In';
              const isFixed = v.item.amountType === 'Fixed';
              const isInvestment = !isIncome && cat?.type === 'Investment';
              const tone = isIncome ? 'inc' : isInvestment ? 'inv' : 'exp';
              const Icon = resolveCategoryIcon(
                cat?.id ?? '',
                v.item.categoryName || v.item.name,
                cat?.type ?? (isIncome ? 'Income' : 'Expense')
              );
              const signedAmt = formatINR(isIncome ? v.item.amount : -v.item.amount, {
                privacy,
                signed: true,
              });
              const meta = `${v.item.repeat} · ${v.item.amountType} · ${formatDate(v.item.dueDate)}`;

              return (
                <div key={v.item.id} className="mc-row">
                  <div className="mc-row-top">
                    <div className="mc-row-left">
                      <div className={`cat-avatar cat-avatar-${tone}`}>
                        <Icon size={18} strokeWidth={2} />
                      </div>
                      <div className="mc-row-meta">
                        <span className="mc-row-title">{v.item.name}</span>
                        <span className="mc-row-sub">{meta}</span>
                      </div>
                    </div>
                    <div className="mc-row-right">
                      <span className={`mc-row-amt ${tone}`}>{signedAmt}</span>
                      <button
                        type="button"
                        className="mc-row-del"
                        aria-label={`Delete ${v.item.name}`}
                        onClick={() => handleDelete(v.item)}
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </div>

                  <div className="mc-row-foot">
                    <div className="mc-row-hints">
                      {(v.status === 'overdue' || v.status === 'soon' || v.paymentsLeft !== null) && (
                        <span
                          className={
                            v.status === 'overdue'
                              ? 'text-err'
                              : v.status === 'soon'
                              ? 'text-warn'
                              : 'text-muted'
                          }
                        >
                          {v.countdownLabel}
                          {v.paymentsLeft !== null ? ` · ${v.paymentsLeft} left` : ''}
                        </span>
                      )}
                      {!isFixed && v.looksPaidTx && (
                        <span className="text-ok">
                          Looks paid on {formatDate(v.looksPaidTx.date)} (
                          {formatINR(v.looksPaidTx.amount, { privacy })})
                        </span>
                      )}
                      {!isFixed && Math.abs(v.expected - v.item.amount) > 0.5 && (
                        <span className="text-muted">
                          Category avg ~{formatINR(v.expected, { privacy })}
                        </span>
                      )}
                      {v.item.kind === 'Out' && v.isLongCycle && v.days > 30 && (
                        <span className="text-info">
                          Set aside {formatINR(v.setAsidePerMonth, { privacy })}/mo
                        </span>
                      )}
                    </div>
                    <div className="mc-row-actions">
                      <button
                        type="button"
                        className="mc-action-pill"
                        onClick={() => openEdit(v.item)}
                      >
                        <Pencil size={12} />
                        <span>Edit</span>
                      </button>
                      {isFixed ? (
                        <span className="mc-auto-badge">
                          <Repeat size={11} />
                          <span>Auto-posts</span>
                        </span>
                      ) : v.looksPaidTx ? (
                        <button
                          type="button"
                          className="mc-action-pill primary"
                          onClick={() => confirmLooksPaid(v.item)}
                        >
                          <CheckCircle2 size={12} />
                          <span>Confirm</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="mc-action-pill primary"
                          onClick={() => openPayModal(v)}
                        >
                          {isIncome ? 'Received' : 'Mark paid'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      <div className="card stack-sm">
        <div className="card-title" style={{ fontSize: 14 }}>How Money Calendar works</div>
        <p className="text-muted" style={{ fontSize: 12.5, lineHeight: 1.55 }}>
          • Schedule recurring or one-time bills, salary, EMIs, and investments with their due date,
          repeat interval, and category. Each item&apos;s name becomes its Ledger description.<br />
          • <strong>Fixed</strong> items auto-post automatically to your Ledger on the due date
          (including catch-up if missed) and move to the next due date. One-time (<strong>Once</strong>)
          items are cleared after posting.<br />
          • <strong>Variable</strong> items appear on your Dashboard when due today or overdue—tap
          them to log the entry, or tap <strong>Mark paid</strong> / <strong>Received</strong> here.
          Matching entries show a <strong>Looks paid</strong> prompt to <strong>Confirm</strong>.<br />
          • Long-cycle bills (over 30 days, like yearly insurance) show a monthly{' '}
          <strong>Set aside</strong> hint so you can prepare ahead.
        </p>
      </div>

      {paying && (
        <div
          className="modal-backdrop"
          onClick={(e) => e.target === e.currentTarget && setPaying(null)}
        >
          <div className="modal" role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 className="modal-title">
                {paying.item.kind === 'In' ? 'Received' : 'Mark paid'}: {paying.item.name}
              </h2>
              <button className="icon-btn surface" onClick={() => setPaying(null)}>
                <X size={20} />
              </button>
            </div>
            <form className="stack" onSubmit={handleMarkPaid}>
              <div className="field">
                <label>
                  Amount ({currencySymbol})
                  {paying.item.amountType === 'Variable'
                    ? ` · usually about ${formatINR(paying.expected, { privacy })}`
                    : ''}
                </label>
                <input
                  className="input num"
                  type="number"
                  inputMode="decimal"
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
                <input
                  className="input"
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  required
                />
              </div>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={payLogLedger}
                  onChange={(e) => setPayLogLedger(e.target.checked)}
                />
                <span>Log in Ledger as {paying.item.categoryName}</span>
              </label>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setPaying(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Confirm
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

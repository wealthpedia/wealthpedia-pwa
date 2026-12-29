import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Plus,
  Repeat,
  Sparkles,
} from 'lucide-react';
import type { AppSettings, Category, CategoryType, RepeatType, Transaction } from '../types';
import { addTransaction, db } from '../db';
import { useUIStore } from '../store/uiStore';
import {
  addDays,
  addMonthsToDate,
  formatINR,
  formatINRShort,
  formatMonth,
  getCurrencySymbol,
  parseISODate,
  todayISO,
  uuid,
} from '../lib/format';
import {
  buildQuickAddTemplates,
  suggestCategoryForDescription,
} from '../lib/ledger';
import { computeFutureValue, formatLifeHours } from '../lib/worth';

interface EntryModalProps {
  categories: Category[];
  transactions: Transaction[];
  settings: AppSettings;
  hourlyRate: number;
  preRetirementReturn: number;
  yearsToRetirement: number;
  retireYear: number;
}

type RepeatInterval = 'Off' | 'Weekly' | 'Monthly' | 'Yearly';
const REPEAT_OPTIONS: RepeatInterval[] = ['Off', 'Weekly', 'Monthly', 'Yearly'];

function bubbleDotColor(type: Transaction['type']): string {
  if (type === 'Income') return 'var(--ok)';
  if (type === 'Investment') return 'var(--info)';
  if (type === 'Expense') return 'var(--err)';
  return 'var(--muted)';
}

export function EntryModal({
  categories,
  transactions,
  settings,
  hourlyRate,
  preRetirementReturn,
  yearsToRetirement,
  retireYear,
}: EntryModalProps) {
  const { entryModalOpen, entryPrefill, closeEntryModal, pushToast } = useUIStore();
  const editing = entryPrefill?.editingTx ?? null;

  const [date, setDate] = useState(todayISO());
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [suggestedCat, setSuggestedCat] = useState<string | null>(null);
  const [selectedBubbleKey, setSelectedBubbleKey] = useState<string | null>(null);
  const [repeatOpen, setRepeatOpen] = useState(false);
  const [repeatInterval, setRepeatInterval] = useState<RepeatInterval>('Off');
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Inline "Add category" mini-dialog state
  const [addCatOpen, setAddCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<CategoryType>('Expense');
  const [newCatError, setNewCatError] = useState<string | null>(null);

  const amountRef = useRef<HTMLInputElement>(null);

  const activeCategories = useMemo(
    () => categories.filter((c) => !c.archived || c.name === categoryName),
    [categories, categoryName]
  );

  const grouped = useMemo(() => {
    const groups: Record<string, Category[]> = {
      Expense: [],
      Income: [],
      Investment: [],
      Other: [],
    };
    for (const c of activeCategories) {
      groups[c.type].push(c);
    }
    return groups;
  }, [activeCategories]);

  const templates = useMemo(() => buildQuickAddTemplates(transactions, 6), [transactions]);

  useEffect(() => {
    if (!entryModalOpen) return;
    setError(null);
    setSavedBanner(null);
    setSelectedBubbleKey(null);
    setRepeatOpen(false);
    setRepeatInterval('Off');
    setAddCatOpen(false);
    setNewCatName('');
    setNewCatError(null);
    if (editing) {
      setDate(editing.date);
      setDescription(editing.description);
      setAmount(String(editing.amount));
      setCategoryName(editing.categoryName);
      setSuggestedCat(null);
    } else {
      setDate(entryPrefill?.date ?? todayISO());
      setDescription(entryPrefill?.description ?? '');
      setAmount(entryPrefill?.amount ?? '');
      setCategoryName(entryPrefill?.categoryName ?? '');
      setSuggestedCat(null);
      if (entryPrefill?.selectAmount) {
        setTimeout(() => amountRef.current?.select(), 60);
      } else {
        setTimeout(() => amountRef.current?.focus(), 60);
      }
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [entryModalOpen, entryPrefill, editing]);

  useEffect(() => {
    if (!entryModalOpen || editing || categoryName) {
      setSuggestedCat(null);
      return;
    }
    const sug = suggestCategoryForDescription(description, transactions);
    setSuggestedCat(sug);
  }, [description, categoryName, editing, entryModalOpen, transactions]);

  useEffect(() => {
    if (!entryModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (addCatOpen) setAddCatOpen(false);
        else closeEntryModal();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [entryModalOpen, addCatOpen, closeEntryModal]);

  if (!entryModalOpen) return null;

  const numAmount = Number(amount);
  const validAmount = Number.isFinite(numAmount) && numAmount > 0;
  const effectiveCatName = categoryName || suggestedCat || '';
  const chosenCat = categories.find((c) => c.name === effectiveCatName);
  const showParkNudge =
    !editing &&
    settings.coolingOffNudgeLimit > 0 &&
    validAmount &&
    chosenCat?.type === 'Expense' &&
    numAmount >= settings.coolingOffNudgeLimit;

  const scheduleRecurringIfNeeded = async (tx: Transaction, interval: RepeatInterval) => {
    if (interval === 'Off') return;
    const now = Date.now();
    const anchorDay = parseISODate(tx.date).getDate();
    const nextDue =
      interval === 'Weekly'
        ? addDays(tx.date, 7)
        : interval === 'Monthly'
          ? addMonthsToDate(tx.date, 1, anchorDay)
          : addMonthsToDate(tx.date, 12, anchorDay);
    const repeatType: RepeatType = interval;
    await db.calendarItems.put({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name: tx.description,
      kind: tx.type === 'Income' ? 'In' : 'Out',
      amount: Math.round(tx.amount * 100) / 100,
      amountType: 'Fixed',
      dueDate: nextDue,
      anchorDay,
      repeat: repeatType,
      endDate: null,
      categoryName: tx.categoryName,
    });
  };

  const handleSave = async (keepOpen: boolean) => {
    setError(null);
    setSavedBanner(null);
    if (!validAmount) {
      setError('Amount must be greater than zero.');
      return;
    }
    const finalCat = categoryName || suggestedCat || '';
    if (!finalCat) {
      setError('Please choose a category.');
      return;
    }
    const finalDesc = description.trim() || finalCat;
    setSaving(true);
    try {
      if (editing) {
        const cat = categories.find((c) => c.name === finalCat);
        const updated: Transaction = {
          ...editing,
          date,
          description: finalDesc.slice(0, 200),
          amount: Math.round(numAmount * 100) / 100,
          categoryName: finalCat,
          type: cat?.type ?? editing.type,
          updatedAt: Date.now(),
        };
        await db.transactions.put(updated);
        entryPrefill?.onSaved?.(updated);
        pushToast({ text: `Updated "${updated.description}"`, tone: 'ok' });
        closeEntryModal();
      } else {
        const saved = await addTransaction({
          date,
          description: finalDesc,
          amount: numAmount,
          categoryName: finalCat,
          verdict: null,
          source: entryPrefill?.selectAmount ? 'quick-add' : 'manual',
        });
        await scheduleRecurringIfNeeded(saved, repeatInterval);
        entryPrefill?.onSaved?.(saved);

        if (keepOpen) {
          const monthLabel = formatMonth(saved.date.slice(0, 7));
          setSavedBanner(
            repeatInterval !== 'Off'
              ? `Entry saved to ${monthLabel} ledger · Repeats ${repeatInterval.toLowerCase()}.`
              : `Entry saved to ${monthLabel} ledger.`
          );
          setAmount('');
          setCategoryName('');
          setDescription('');
          setSuggestedCat(null);
          setSelectedBubbleKey(null);
          setRepeatInterval('Off');
          setRepeatOpen(false);
          amountRef.current?.focus();
        } else {
          pushToast({
            text:
              repeatInterval !== 'Off'
                ? `Saved ${formatINR(saved.amount, { privacy: settings.privacyMode })} · Repeats ${repeatInterval.toLowerCase()}`
                : `Saved ${formatINR(saved.amount, { privacy: settings.privacyMode })} · ${saved.description}`,
            tone: 'ok',
          });
          closeEntryModal();
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const handlePark = async () => {
    if (!validAmount || !chosenCat) return;
    const now = Date.now();
    await db.jarItems.add({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      item: description.trim() || chosenCat.name,
      amount: Math.round(numAmount * 100) / 100,
      categoryName: chosenCat.name,
      parkedAt: now,
      waitHours: settings.coolingOffDefaultHours,
      decision: 'waiting',
      rescuedTo: '',
    });
    pushToast({
      text: `Parked for ${settings.coolingOffDefaultHours} hrs in Cooling-off jar.`,
      tone: 'info',
    });
    closeEntryModal();
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCatName.trim();
    if (!trimmed) {
      setNewCatError('Enter a category name.');
      return;
    }
    if (categories.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      setNewCatError('Category already exists.');
      return;
    }
    const now = Date.now();
    await db.categories.add({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name: trimmed,
      type: newCatType,
      archived: false,
    });
    setCategoryName(trimmed);
    setSuggestedCat(null);
    setAddCatOpen(false);
    setNewCatName('');
    setNewCatError(null);
    pushToast({ text: `Added category "${trimmed}"`, tone: 'ok' });
  };

  const fv = validAmount
    ? computeFutureValue(numAmount, preRetirementReturn, yearsToRetirement)
    : 0;

  return (
    <div
      className="record-page-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-entry-title"
    >
      <div className="record-page-inner">
        {/* Top Brand Bar */}
        <div className="record-brand-bar">
          <img
            src="./wealthpedia-wordmark.png"
            alt="Wealthpedia"
            className="wordmark-img"
          />
        </div>

        {/* Contextual Header */}
        <header className="record-header">
          <button
            type="button"
            className="record-back-btn"
            aria-label="Back"
            onClick={closeEntryModal}
          >
            <ArrowLeft size={20} />
          </button>
          <h1 id="record-entry-title" className="record-title">
            {editing ? 'Edit entry' : 'Record entry'}
          </h1>
          <div style={{ width: 40 }} aria-hidden="true" />
        </header>

        {/* Quick Fill Card */}
        {!editing && templates.length > 0 && (
          <section className="record-card" aria-label="Frequent transactions">
            <div className="record-quick-head">
              <h2 className="record-quick-title">Quick fill</h2>
              <span className="record-quick-sub">Tap to prefill</span>
            </div>
            <div className="record-bubbles">
              {templates.map((t) => {
                const key = `${t.description}||${t.categoryName}`;
                const active = selectedBubbleKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`record-bubble ${active ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedBubbleKey(key);
                      setAmount(String(t.amount));
                      setCategoryName(t.categoryName);
                      setDescription(t.description);
                      setSavedBanner(null);
                      setError(null);
                    }}
                  >
                    <span
                      className="record-bubble-dot"
                      style={{ background: bubbleDotColor(t.type) }}
                      aria-hidden="true"
                    />
                    <span>
                      {t.description} · {formatINRShort(t.amount, settings.privacyMode)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Recording Form Card */}
        <form
          id="record-entry-form"
          className="record-card"
          onSubmit={(e) => {
            e.preventDefault();
            handleSave(false);
          }}
        >
          {/* Amount Field + Repeat Icon Button */}
          <div className="record-amount-row">
            <div className="record-amount-wrap">
              <span className="record-currency-prefix" aria-hidden="true">
                {getCurrencySymbol()}
              </span>
              <input
                ref={amountRef}
                id="entry-amount"
                className="record-input with-prefix"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                aria-label="Amount"
                placeholder="Amount"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setSavedBanner(null);
                }}
                required
              />
            </div>
            {!editing && (
              <button
                type="button"
                id="toggle-repeat-btn"
                className={`record-repeat-btn ${repeatInterval !== 'Off' ? 'active' : ''}`}
                aria-label="Repeat transaction"
                aria-expanded={repeatOpen}
                title="Repeat interval"
                onClick={() => setRepeatOpen((v) => !v)}
              >
                <Repeat size={19} />
              </button>
            )}
          </div>

          {/* Inline Repeat Interval Selector */}
          {!editing && repeatOpen && (
            <div className="record-repeat-box">
              <span className="record-repeat-label">Repeat:</span>
              {REPEAT_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className={`record-repeat-opt ${repeatInterval === opt ? 'active' : ''}`}
                  onClick={() => setRepeatInterval(opt)}
                >
                  {opt}
                </button>
              ))}
            </div>
          )}

          {/* Description Input (directly after Amount) */}
          <input
            id="entry-desc"
            className="record-input"
            type="text"
            maxLength={200}
            aria-label="Description"
            placeholder="Description"
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              setSavedBanner(null);
            }}
          />

          {/* Category Select + Small "Add category" link directly below */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
            <select
              id="entry-cat"
              className="record-select"
              aria-label="Category"
              value={categoryName || suggestedCat || ''}
              onChange={(e) => setCategoryName(e.target.value)}
              required
            >
              <option value="">Category</option>
              {(['Expense', 'Income', 'Investment', 'Other'] as const).map((type) =>
                grouped[type].length > 0 ? (
                  <optgroup key={type} label={type}>
                    {grouped[type].map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                ) : null
              )}
            </select>

            <div className="record-add-cat-row">
              <button
                type="button"
                className="record-add-cat-link"
                onClick={() => {
                  setNewCatName('');
                  setNewCatType(chosenCat?.type ?? 'Expense');
                  setNewCatError(null);
                  setAddCatOpen(true);
                }}
              >
                <Plus size={14} strokeWidth={2.5} />
                <span>Add category</span>
              </button>

              {suggestedCat && !categoryName && (
                <button
                  type="button"
                  className="badge badge-accent"
                  style={{ border: 'none', cursor: 'pointer' }}
                  onClick={() => setCategoryName(suggestedCat)}
                >
                  <Sparkles size={11} /> {suggestedCat}
                </button>
              )}
            </div>
          </div>

          {/* Date Picker Input */}
          <div style={{ width: '100%', minWidth: 0, overflow: 'hidden' }}>
            <input
              id="entry-date"
              className="record-input num"
              type="date"
              aria-label="Date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>

          {/* Life hours & Future value insight */}
          {validAmount && (
            <div className="banner banner-info" style={{ fontSize: 12.5 }}>
              <span>
                <strong>{formatLifeHours(numAmount, hourlyRate)}</strong> of your work ·{' '}
                <strong>{formatINRShort(fv, settings.privacyMode)}</strong> by {retireYear} if invested
              </span>
            </div>
          )}

          {/* Cooling-off nudge */}
          {showParkNudge && (
            <div className="banner banner-warn">
              <span style={{ fontSize: 12.5 }}>
                <strong>{formatINR(numAmount, { privacy: settings.privacyMode })}</strong> expense.
                Haven&apos;t bought it yet? Sleep on it.
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handlePark}
              >
                <Clock size={14} /> Park {settings.coolingOffDefaultHours}h
              </button>
            </div>
          )}

          {error && (
            <div className="banner banner-err" role="alert">
              {error}
            </div>
          )}
        </form>

        {/* Save Confirmation Banner (after Save & Next) */}
        {savedBanner && (
          <div className="record-save-toast" role="status">
            <CheckCircle2 size={18} />
            <span>{savedBanner}</span>
          </div>
        )}

        {/* Action Bar: Cancel, Save & Next, Save */}
        <footer className={`record-actions ${editing ? 'two-col' : ''}`}>
          <button
            type="button"
            className="record-btn record-btn-cancel"
            onClick={closeEntryModal}
          >
            Cancel
          </button>
          {!editing && (
            <button
              type="button"
              id="save-next-btn"
              className="record-btn record-btn-next"
              disabled={saving}
              onClick={() => handleSave(true)}
            >
              Save &amp; Next
            </button>
          )}
          <button
            type="submit"
            form="record-entry-form"
            id="btn-save-entry"
            className="record-btn record-btn-save"
            disabled={saving}
          >
            Save
          </button>
        </footer>
      </div>

      {/* Inline Add Category Dialog */}
      {addCatOpen && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 110 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddCatOpen(false);
          }}
        >
          <div className="modal" role="dialog" aria-modal="true" style={{ maxWidth: 360 }}>
            <div className="modal-header">
              <h2 className="modal-title">Add category</h2>
            </div>
            <form className="stack" onSubmit={handleCreateCategory}>
              <div className="field">
                <label htmlFor="new-cat-name">Category name</label>
                <input
                  id="new-cat-name"
                  className="record-input"
                  type="text"
                  maxLength={60}
                  placeholder="e.g. Coffee, Bonus, Stocks"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  autoFocus
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="new-cat-type">Type</label>
                <select
                  id="new-cat-type"
                  className="record-select"
                  value={newCatType}
                  onChange={(e) => setNewCatType(e.target.value as CategoryType)}
                >
                  <option value="Expense">Expense</option>
                  <option value="Income">Income</option>
                  <option value="Investment">Investment</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              {newCatError && (
                <div className="banner banner-err" role="alert">
                  {newCatError}
                </div>
              )}
              <div className="record-actions two-col">
                <button
                  type="button"
                  className="record-btn record-btn-cancel"
                  onClick={() => setAddCatOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="record-btn record-btn-save">
                  Add
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

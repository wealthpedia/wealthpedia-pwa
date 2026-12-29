import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Sparkles, X } from 'lucide-react';
import type { AppSettings, Category, Transaction } from '../types';
import { addTransaction, db } from '../db';
import { useUIStore } from '../store/uiStore';
import { formatINR, formatINRShort, todayISO, uuid } from '../lib/format';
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
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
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

  const templates = useMemo(() => buildQuickAddTemplates(transactions, 8), [transactions]);

  useEffect(() => {
    if (!entryModalOpen) return;
    setError(null);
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
        setTimeout(() => amountRef.current?.select(), 40);
      }
    }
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
      if (e.key === 'Escape') closeEntryModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [entryModalOpen, closeEntryModal]);

  if (!entryModalOpen) return null;

  const numAmount = Number(amount);
  const validAmount = Number.isFinite(numAmount) && numAmount > 0;
  const chosenCat = categories.find((c) => c.name === categoryName);
  const showParkNudge =
    !editing &&
    settings.coolingOffNudgeLimit > 0 &&
    validAmount &&
    chosenCat?.type === 'Expense' &&
    chosenCat?.head === 'Want' &&
    numAmount >= settings.coolingOffNudgeLimit;

  const handleSave = async (keepOpen: boolean) => {
    setError(null);
    if (!description.trim()) {
      setError('Please enter a description.');
      return;
    }
    if (!validAmount) {
      setError('Amount must be greater than zero.');
      return;
    }
    const finalCat = categoryName || suggestedCat || '';
    if (!finalCat) {
      setError('Please choose a category.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        const cat = categories.find((c) => c.name === finalCat);
        const updated: Transaction = {
          ...editing,
          date,
          description: description.trim().slice(0, 200),
          amount: Math.round(numAmount * 100) / 100,
          categoryName: finalCat,
          type: cat?.type ?? editing.type,
          segment: cat?.segment ?? editing.segment,
          head: cat?.head ?? editing.head,
          updatedAt: Date.now(),
        };
        await db.transactions.put(updated);
        entryPrefill?.onSaved?.(updated);
        pushToast({ text: `Updated "${updated.description}"`, tone: 'ok' });
        closeEntryModal();
      } else {
        const saved = await addTransaction({
          date,
          description: description.trim(),
          amount: numAmount,
          categoryName: finalCat,
          verdict: null,
          source: entryPrefill?.selectAmount ? 'quick-add' : 'manual',
        });
        entryPrefill?.onSaved?.(saved);
        pushToast({
          text: `Saved ${formatINR(saved.amount, { privacy: settings.privacyMode })} · ${saved.description}`,
          tone: 'ok',
        });
        if (keepOpen) {
          setDescription('');
          setAmount('');
          setCategoryName('');
          setSuggestedCat(null);
          amountRef.current?.focus();
        } else {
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

  const fv = validAmount
    ? computeFutureValue(numAmount, preRetirementReturn, yearsToRetirement)
    : 0;

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeEntryModal();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="entry-modal-title">
        <div className="modal-header">
          <h2 id="entry-modal-title" className="modal-title">
            {editing ? 'Edit entry' : 'Add entry'}
          </h2>
          <button
            className="icon-btn surface"
            aria-label="Close entry form"
            onClick={closeEntryModal}
          >
            <X size={20} />
          </button>
        </div>

        {!editing && templates.length > 0 && (
          <div className="stack-sm">
            <span className="kpi-label">Quick add</span>
            <div className="chip-strip">
              {templates.map((t) => (
                <button
                  key={`${t.description}-${t.categoryName}`}
                  type="button"
                  className="chip"
                  onClick={() => {
                    setDescription(t.description);
                    setCategoryName(t.categoryName);
                    setAmount(String(t.amount));
                    setTimeout(() => amountRef.current?.select(), 20);
                  }}
                >
                  <span>{t.description}</span>
                  <span className="text-muted num">
                    {formatINRShort(t.amount, settings.privacyMode)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            handleSave(false);
          }}
        >
          <div className="form-grid form-grid-2">
            <div className="field">
              <label htmlFor="entry-date">Date</label>
              <input
                id="entry-date"
                className="input"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="entry-amount">Amount (₹)</label>
              <input
                ref={amountRef}
                id="entry-amount"
                className="input num"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                placeholder="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="entry-desc">Description</label>
            <input
              id="entry-desc"
              className="input"
              type="text"
              maxLength={200}
              placeholder="e.g. Swiggy dinner, D-Mart groceries"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <div className="row-between">
              <label htmlFor="entry-cat">Category</label>
              {suggestedCat && !categoryName && (
                <button
                  type="button"
                  className="badge badge-accent"
                  style={{ border: 'none', cursor: 'pointer' }}
                  onClick={() => setCategoryName(suggestedCat)}
                >
                  <Sparkles size={12} /> Suggested: {suggestedCat}
                </button>
              )}
            </div>
            <select
              id="entry-cat"
              className="select"
              value={categoryName || suggestedCat || ''}
              onChange={(e) => setCategoryName(e.target.value)}
              required
            >
              <option value="">Choose category…</option>
              {(['Expense', 'Income', 'Investment', 'Other'] as const).map((type) =>
                grouped[type].length > 0 ? (
                  <optgroup key={type} label={type}>
                    {grouped[type].map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                        {c.head !== 'none' ? ` · ${c.head}` : ''}
                      </option>
                    ))}
                  </optgroup>
                ) : null
              )}
            </select>
          </div>

          {validAmount && (
            <div className="banner banner-info" style={{ fontSize: 13.5 }}>
              <span>
                <strong>{formatLifeHours(numAmount, hourlyRate)}</strong> of your work ·{' '}
                <strong>{formatINRShort(fv, settings.privacyMode)}</strong> by {retireYear} if invested
              </span>
            </div>
          )}

          {showParkNudge && (
            <div className="banner banner-warn">
              <span style={{ fontSize: 13.5 }}>
                <strong>{formatINR(numAmount, { privacy: settings.privacyMode })}</strong> on a Want.
                Haven&apos;t bought it yet? Sleep on it.
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handlePark}
              >
                <Clock size={14} /> Park it for {settings.coolingOffDefaultHours} hrs
              </button>
            </div>
          )}

          {error && (
            <div className="banner banner-err" role="alert">
              {error}
            </div>
          )}

          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={closeEntryModal}>
              Cancel
            </button>
            {!editing && (
              <button
                type="button"
                className="btn"
                disabled={saving}
                onClick={() => handleSave(true)}
              >
                Save and add another
              </button>
            )}
            <button id="btn-save-entry" type="submit" className="btn btn-primary" disabled={saving}>
              {editing ? 'Save changes' : 'Save entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

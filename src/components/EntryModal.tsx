import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Plus,
  Repeat,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { AppSettings, Category, Transaction } from '../types';
import { addTransaction, db } from '../db';
import { useUIStore } from '../store/uiStore';
import {
  formatINR,
  formatINRShort,
  formatMonth,
  getCurrencySymbol,
  todayISO,
  uuid,
} from '../lib/format';
import {
  buildQuickAddTemplates,
  suggestCategoryForDescription,
} from '../lib/ledger';
import { AddCategoryPage } from './AddCategoryPage';

interface EntryModalProps {
  categories: Category[];
  transactions: Transaction[];
  settings: AppSettings;
}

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
}: EntryModalProps) {
  const { entryModalOpen, entryPrefill, closeEntryModal, setRoute, pushToast } = useUIStore();
  const editing = entryPrefill?.editingTx ?? null;

  const [date, setDate] = useState(todayISO());
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [suggestedCat, setSuggestedCat] = useState<string | null>(null);
  const [selectedBubbleKey, setSelectedBubbleKey] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Searchable category picker state
  const [catOpen, setCatOpen] = useState(false);
  const [catQuery, setCatQuery] = useState('');

  // Full-screen "Add category" page state
  const [addCatOpen, setAddCatOpen] = useState(false);

  const amountRef = useRef<HTMLInputElement>(null);
  const catWrapRef = useRef<HTMLDivElement>(null);
  const catInputRef = useRef<HTMLInputElement>(null);

  const activeCategories = useMemo(
    () => categories.filter((c) => !c.archived || c.name === categoryName),
    [categories, categoryName]
  );

  const filteredGrouped = useMemo(() => {
    const q = catQuery.trim().toLowerCase();
    const groups: Record<string, Category[]> = {
      Expense: [],
      Income: [],
      Investment: [],
      Other: [],
    };
    for (const c of activeCategories) {
      if (q && !c.name.toLowerCase().includes(q) && !c.type.toLowerCase().includes(q)) {
        continue;
      }
      groups[c.type].push(c);
    }
    return groups;
  }, [activeCategories, catQuery]);

  const hasMatchingCategories =
    filteredGrouped.Expense.length > 0 ||
    filteredGrouped.Income.length > 0 ||
    filteredGrouped.Investment.length > 0 ||
    filteredGrouped.Other.length > 0;

  const templates = useMemo(() => buildQuickAddTemplates(transactions, 6), [transactions]);

  useEffect(() => {
    if (!entryModalOpen) return;
    setError(null);
    setSavedBanner(null);
    setSelectedBubbleKey(null);
    setAddCatOpen(false);
    setCatOpen(false);
    setCatQuery('');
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
    if (!catOpen) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (catWrapRef.current && !catWrapRef.current.contains(e.target as Node)) {
        setCatOpen(false);
        setCatQuery('');
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
    };
  }, [catOpen]);

  useEffect(() => {
    if (!entryModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (addCatOpen) setAddCatOpen(false);
        else if (catOpen) {
          setCatOpen(false);
          setCatQuery('');
        } else closeEntryModal();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [entryModalOpen, addCatOpen, catOpen, closeEntryModal]);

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
        entryPrefill?.onSaved?.(saved);

        if (keepOpen) {
          const monthLabel = formatMonth(saved.date.slice(0, 7));
          setSavedBanner(`Entry saved to ${monthLabel} ledger.`);
          setAmount('');
          setCategoryName('');
          setDescription('');
          setSuggestedCat(null);
          setSelectedBubbleKey(null);
          setCatOpen(false);
          setCatQuery('');
          amountRef.current?.focus();
        } else {
          pushToast({
            text: `Saved ${formatINR(saved.amount, { privacy: settings.privacyMode })} · ${saved.description}`,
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

  return (
    <div
      className="record-page-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-entry-title"
    >
      <div className="record-page-inner">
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
                      setCatOpen(false);
                      setCatQuery('');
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
                className="record-repeat-btn"
                aria-label="Open Money Calendar to add scheduled entry"
                title="Add scheduled entry in Money Calendar"
                onClick={() => {
                  closeEntryModal();
                  setRoute('calendar');
                }}
              >
                <Repeat size={19} />
              </button>
            )}
          </div>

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

          {/* Searchable Category Picker + Small "Add category" link directly below */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
            <div className="record-cat-wrap" ref={catWrapRef}>
              <div className="record-cat-input-wrap">
                <span className="record-cat-lead" aria-hidden="true">
                  {catOpen ? (
                    <Search size={15} />
                  ) : chosenCat ? (
                    <span
                      className="record-cat-dot"
                      style={{ background: bubbleDotColor(chosenCat.type) }}
                    />
                  ) : (
                    <Search size={15} />
                  )}
                </span>
                <input
                  ref={catInputRef}
                  id="entry-cat"
                  type="text"
                  role="combobox"
                  aria-expanded={catOpen}
                  aria-autocomplete="list"
                  aria-controls="entry-cat-listbox"
                  aria-label="Category"
                  autoComplete="off"
                  className="record-input has-cat-lead has-cat-trail"
                  placeholder={
                    catOpen
                      ? effectiveCatName
                        ? `Search (${effectiveCatName})…`
                        : 'Search category…'
                      : 'Category'
                  }
                  value={catOpen ? catQuery : effectiveCatName}
                  onFocus={() => {
                    setCatOpen(true);
                    setCatQuery('');
                  }}
                  onClick={() => {
                    if (!catOpen) {
                      setCatOpen(true);
                      setCatQuery('');
                    }
                  }}
                  onChange={(e) => {
                    setCatQuery(e.target.value);
                    if (!catOpen) setCatOpen(true);
                    setError(null);
                  }}
                />
                <span className="record-cat-trail">
                  {catOpen && catQuery.length > 0 && (
                    <button
                      type="button"
                      className="record-cat-icon-btn"
                      aria-label="Clear category search"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setCatQuery('');
                        catInputRef.current?.focus();
                      }}
                    >
                      <X size={15} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="record-cat-icon-btn"
                    aria-label={catOpen ? 'Close category list' : 'Open category list'}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (catOpen) {
                        setCatOpen(false);
                        setCatQuery('');
                      } else {
                        setCatOpen(true);
                        setCatQuery('');
                        catInputRef.current?.focus();
                      }
                    }}
                  >
                    <ChevronDown
                      size={16}
                      className={`record-cat-chev ${catOpen ? 'open' : ''}`}
                    />
                  </button>
                </span>
              </div>

              {catOpen && (
                <div
                  id="entry-cat-listbox"
                  role="listbox"
                  aria-label="Categories"
                  className="record-cat-list"
                >
                  {hasMatchingCategories ? (
                    (['Expense', 'Income', 'Investment', 'Other'] as const).map((type) =>
                      filteredGrouped[type].length > 0 ? (
                        <div key={type} role="group" aria-label={type}>
                          <div className="record-cat-group-label">{type}</div>
                          {filteredGrouped[type].map((c) => {
                            const selected = c.name === effectiveCatName;
                            return (
                              <button
                                key={c.id}
                                type="button"
                                role="option"
                                aria-selected={selected}
                                className={`record-cat-option ${selected ? 'selected' : ''}`}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  setCategoryName(c.name);
                                  setSuggestedCat(null);
                                  setCatQuery('');
                                  setCatOpen(false);
                                  setError(null);
                                }}
                              >
                                <span className="record-cat-option-left">
                                  <span
                                    className="record-cat-dot"
                                    style={{ background: bubbleDotColor(c.type) }}
                                    aria-hidden="true"
                                  />
                                  <span className="record-cat-option-name">{c.name}</span>
                                </span>
                                {selected && <Check size={15} strokeWidth={2.5} />}
                              </button>
                            );
                          })}
                        </div>
                      ) : null
                    )
                  ) : (
                    <div className="record-cat-empty">No matching categories</div>
                  )}
                </div>
              )}
            </div>

            <div className="record-add-cat-row">
              <button
                type="button"
                className="record-add-cat-link"
                onClick={() => {
                  setCatOpen(false);
                  setCatQuery('');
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
                  onClick={() => {
                    setCategoryName(suggestedCat);
                    setCatOpen(false);
                    setCatQuery('');
                  }}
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

      {/* Full-screen Add Category Page */}
      {addCatOpen && (
        <AddCategoryPage
          categories={categories}
          initialType={chosenCat?.type ?? 'Expense'}
          onClose={() => setAddCatOpen(false)}
          onSaved={(cat) => {
            setCategoryName(cat.name);
            setSuggestedCat(null);
            setCatOpen(false);
            setCatQuery('');
            setError(null);
          }}
        />
      )}
    </div>
  );
}

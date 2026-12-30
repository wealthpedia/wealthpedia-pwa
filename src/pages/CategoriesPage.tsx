import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  Briefcase,
  Car,
  ChevronDown,
  ChevronUp,
  Coffee,
  HeartPulse,
  Home,
  Pencil,
  Plus,
  ShoppingBag,
  Tag,
  Trash2,
  TrendingUp,
  Undo2,
  X,
} from 'lucide-react';
import type { AppData } from './types';
import type { Category, CategoryType } from '../types';
import { db } from '../db';
import { uuid } from '../lib/format';
import { useUIStore } from '../store/uiStore';

type ActiveCatType = 'Expense' | 'Income' | 'Investment';
const ACTIVE_TYPES: ActiveCatType[] = ['Expense', 'Income', 'Investment'];

function normalizeCatType(type: CategoryType): ActiveCatType {
  if (type === 'Income' || type === 'Investment') return type;
  return 'Expense';
}

function typeClass(type: CategoryType): 'exp' | 'inc' | 'inv' {
  if (type === 'Income') return 'inc';
  if (type === 'Investment') return 'inv';
  return 'exp';
}

function pickCategoryIcon(name: string, type: CategoryType) {
  const n = name.toLowerCase();
  if (n.includes('grocer') || n.includes('shop') || n.includes('mart') || n.includes('amazon')) {
    return ShoppingBag;
  }
  if (n.includes('din') || n.includes('food') || n.includes('coffee') || n.includes('cafe') || n.includes('swiggy') || n.includes('zomato') || n.includes('eat')) {
    return Coffee;
  }
  if (n.includes('rent') || n.includes('hous') || n.includes('home') || n.includes('util') || n.includes('electr') || n.includes('bill')) {
    return Home;
  }
  if (n.includes('transp') || n.includes('travel') || n.includes('fuel') || n.includes('petrol') || n.includes('metro') || n.includes('cab') || n.includes('uber') || n.includes('car')) {
    return Car;
  }
  if (n.includes('health') || n.includes('medic') || n.includes('insur') || n.includes('gym')) {
    return HeartPulse;
  }
  if (n.includes('freelance') || n.includes('business') || n.includes('consult') || n.includes('bonus') || n.includes('work')) {
    return Briefcase;
  }
  if (type === 'Income' || n.includes('salary') || n.includes('payroll') || n.includes('dividend')) {
    return Banknote;
  }
  if (type === 'Investment' || n.includes('invest') || n.includes('fund') || n.includes('sip') || n.includes('etf') || n.includes('stock') || n.includes('mutual') || n.includes('gold')) {
    return TrendingUp;
  }
  return Tag;
}

export function CategoriesPage({ data }: { data: AppData }) {
  const { categories } = data;
  const { setRoute, goBack, pushToast } = useUIStore();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [selectedType, setSelectedType] = useState<ActiveCatType>('Expense');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const activeCategories = useMemo(
    () => categories.filter((c) => !c.archived),
    [categories]
  );
  const archivedCategories = useMemo(
    () => categories.filter((c) => c.archived),
    [categories]
  );

  const openForm = (cat: Category | null) => {
    setError(null);
    if (cat) {
      setEditing(cat);
      setName(cat.name);
      setSelectedType(normalizeCatType(cat.type));
    } else {
      setEditing(null);
      setName('');
      setSelectedType('Expense');
    }
    setFormOpen(true);
    setTimeout(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      nameInputRef.current?.focus();
    }, 40);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setName('');
    setSelectedType('Expense');
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a category name.');
      return;
    }
    const dup = categories.some(
      (c) =>
        c.name.toLowerCase() === trimmed.toLowerCase() &&
        (!editing || c.id !== editing.id)
    );
    if (dup) {
      setError('Category already exists.');
      return;
    }
    setSaving(true);
    try {
      const now = Date.now();
      if (editing) {
        await db.categories.update(editing.id, {
          name: trimmed,
          type: selectedType,
          updatedAt: now,
        });
        pushToast({ text: `Updated "${trimmed}"`, tone: 'ok' });
      } else {
        await db.categories.add({
          id: uuid(),
          createdAt: now,
          updatedAt: now,
          name: trimmed,
          type: selectedType,
          archived: false,
        });
        pushToast({ text: `Added "${trimmed}"`, tone: 'ok' });
      }
      closeForm();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cat: Category) => {
    const snap = { ...cat };
    await db.categories.delete(cat.id);
    if (editing?.id === cat.id) closeForm();
    pushToast({
      text: `Deleted "${cat.name}"`,
      tone: 'info',
      undoAction: async () => {
        await db.categories.put(snap);
      },
    });
  };

  const handleUnarchive = async (cat: Category) => {
    await db.categories.update(cat.id, { archived: false, updatedAt: Date.now() });
    pushToast({ text: `Restored "${cat.name}"`, tone: 'ok' });
  };

  return (
    <div className="cat-page-inner">
      {/* Top Brand Bar */}
      <div className="cat-brand-bar">
        <button
          type="button"
          className="wordmark-btn"
          aria-label="Wealthpedia home"
          onClick={() => setRoute('dashboard')}
        >
          <img
            src="./wealthpedia-wordmark.png"
            alt="Wealthpedia"
            className="wordmark-img"
          />
        </button>
      </div>

      {/* Contextual Task Flow Header */}
      <div className="cat-header">
        <div className="cat-header-left">
          <button
            type="button"
            className="record-back-btn"
            aria-label="Back to settings"
            onClick={goBack}
          >
            <ArrowLeft size={20} />
          </button>
          <div style={{ minWidth: 0 }}>
            <h1 className="cat-title">Categories</h1>
            <div className="cat-count">
              {activeCategories.length}{' '}
              {activeCategories.length === 1 ? 'active category' : 'active categories'}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="cat-add-btn"
          onClick={() => openForm(null)}
        >
          <Plus size={17} strokeWidth={2.5} />
          <span>Add</span>
        </button>
      </div>

      {/* Inline Add / Edit Category Form */}
      {formOpen && (
        <section aria-label="Category editor">
          <form className="cat-editor-card" onSubmit={handleSave}>
            <div className="cat-editor-head">
              <h2 className="cat-editor-title">
                {editing ? 'Edit category' : 'New category'}
              </h2>
              <button
                type="button"
                className="cat-icon-action"
                aria-label="Close editor"
                onClick={closeForm}
              >
                <X size={18} />
              </button>
            </div>

            <input
              ref={nameInputRef}
              type="text"
              className="record-input"
              maxLength={60}
              aria-label="Category name"
              placeholder="Category name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              required
            />

            <div className="cat-type-grid" role="radiogroup" aria-label="Category type">
              {ACTIVE_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`cat-type-pill ${selectedType === t ? 'active' : ''}`}
                  aria-pressed={selectedType === t}
                  onClick={() => setSelectedType(t)}
                >
                  {t}
                </button>
              ))}
            </div>

            {error && (
              <div className="banner banner-err" role="alert">
                {error}
              </div>
            )}

            <div className="cat-editor-actions">
              <button
                type="button"
                className="record-btn record-btn-cancel"
                onClick={closeForm}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="record-btn record-btn-save"
                disabled={saving}
              >
                Save
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Active Categories Grouped List */}
      <section aria-label="Active categories">
        <div className="cat-list-card">
          {activeCategories.length === 0 ? (
            <div className="cat-empty">
              No categories yet. Tap Add to create one.
            </div>
          ) : (
            activeCategories.map((cat) => {
              const Icon = pickCategoryIcon(cat.name, cat.type);
              const kind = typeClass(cat.type);
              const label = normalizeCatType(cat.type);
              return (
                <div key={cat.id} className="cat-row">
                  <div className="cat-row-left">
                    <div className={`cat-avatar cat-avatar-${kind}`} aria-hidden="true">
                      <Icon size={18} strokeWidth={2.1} />
                    </div>
                    <div className="cat-row-meta">
                      <div className="cat-row-name">{cat.name}</div>
                      <div className={`cat-row-type cat-type-${kind}`}>{label}</div>
                    </div>
                  </div>
                  <div className="cat-row-actions">
                    <button
                      type="button"
                      className="cat-icon-action"
                      aria-label={`Edit ${cat.name}`}
                      title="Edit"
                      onClick={() => openForm(cat)}
                    >
                      <Pencil size={17} />
                    </button>
                    <button
                      type="button"
                      className="cat-icon-action delete"
                      aria-label={`Delete ${cat.name}`}
                      title="Delete"
                      onClick={() => handleDelete(cat)}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Optional collapsible Archived section */}
      {archivedCategories.length > 0 && (
        <section>
          <button
            type="button"
            className="cat-archived-toggle"
            onClick={() => setShowArchived((v) => !v)}
          >
            <span>Archived ({archivedCategories.length})</span>
            {showArchived ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {showArchived && (
            <div className="cat-list-card" style={{ marginTop: 8, opacity: 0.78 }}>
              {archivedCategories.map((cat) => {
                const Icon = pickCategoryIcon(cat.name, cat.type);
                const kind = typeClass(cat.type);
                return (
                  <div key={cat.id} className="cat-row">
                    <div className="cat-row-left">
                      <div className={`cat-avatar cat-avatar-${kind}`} aria-hidden="true">
                        <Icon size={18} strokeWidth={2.1} />
                      </div>
                      <div className="cat-row-meta">
                        <div className="cat-row-name" style={{ textDecoration: 'line-through' }}>
                          {cat.name}
                        </div>
                        <div className={`cat-row-type cat-type-${kind}`}>
                          {normalizeCatType(cat.type)}
                        </div>
                      </div>
                    </div>
                    <div className="cat-row-actions">
                      <button
                        type="button"
                        className="cat-icon-action"
                        aria-label={`Restore ${cat.name}`}
                        title="Restore"
                        onClick={() => handleUnarchive(cat)}
                      >
                        <Undo2 size={16} />
                      </button>
                      <button
                        type="button"
                        className="cat-icon-action delete"
                        aria-label={`Delete ${cat.name}`}
                        title="Delete"
                        onClick={() => handleDelete(cat)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

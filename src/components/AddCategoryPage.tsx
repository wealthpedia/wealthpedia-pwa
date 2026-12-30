import { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { Category, CategoryType } from '../types';
import { db } from '../db';
import { uuid } from '../lib/format';
import {
  CATEGORY_ICONS,
  getSavedCategoryIconKey,
  inferCategoryIconKey,
  saveCategoryIconKey,
} from '../lib/categoryIcons';
import { useUIStore } from '../store/uiStore';

type ActiveCatType = 'Expense' | 'Income' | 'Investment';
const ACTIVE_TYPES: ActiveCatType[] = ['Expense', 'Income', 'Investment'];

function normalizeCatType(type?: CategoryType): ActiveCatType {
  if (type === 'Income' || type === 'Investment') return type;
  return 'Expense';
}

interface AddCategoryPageProps {
  categories: Category[];
  editing?: Category | null;
  initialType?: CategoryType;
  onClose: () => void;
  onSaved?: (category: Category) => void;
}

/**
 * Full-screen Add / Edit category page styled directly after `add_category.html`.
 * Supports choosing Category name, Type (Expense / Income / Investment), and 24-icon picker.
 */
export function AddCategoryPage({
  categories,
  editing = null,
  initialType = 'Expense',
  onClose,
  onSaved,
}: AddCategoryPageProps) {
  const pushToast = useUIStore((s) => s.pushToast);
  const nameRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(editing?.name ?? '');
  const [selectedType, setSelectedType] = useState<ActiveCatType>(
    normalizeCatType(editing?.type ?? initialType)
  );
  const [selectedIcon, setSelectedIcon] = useState<string>(() => {
    if (editing) {
      return getSavedCategoryIconKey(editing.id) ?? inferCategoryIconKey(editing.name, editing.type);
    }
    return 'shopping_bag';
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setTimeout(() => nameRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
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
        const updated: Category = {
          ...editing,
          name: trimmed,
          type: selectedType,
          updatedAt: now,
        };
        await db.categories.update(editing.id, {
          name: trimmed,
          type: selectedType,
          updatedAt: now,
        });
        saveCategoryIconKey(editing.id, selectedIcon);
        pushToast({ text: `"${trimmed}" updated.`, tone: 'ok' });
        onSaved?.(updated);
      } else {
        const created: Category = {
          id: uuid(),
          createdAt: now,
          updatedAt: now,
          name: trimmed,
          type: selectedType,
          archived: false,
        };
        await db.categories.add(created);
        saveCategoryIconKey(created.id, selectedIcon);
        pushToast({ text: `"${trimmed}" added to your categories.`, tone: 'ok' });
        onSaved?.(created);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="record-page-overlay"
      style={{ zIndex: 110 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-category-title"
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
            onClick={onClose}
          >
            <ArrowLeft size={20} />
          </button>
          <h1 id="add-category-title" className="record-title">
            {editing ? 'Edit category' : 'Add category'}
          </h1>
          <div style={{ width: 40 }} aria-hidden="true" />
        </header>

        {/* Form Card */}
        <form id="add-category-form" className="addcat-card" onSubmit={handleSubmit}>
          {/* Category Name */}
          <div className="addcat-group">
            <label htmlFor="cat-name-input" className="addcat-label">
              Category name
            </label>
            <input
              ref={nameRef}
              id="cat-name-input"
              type="text"
              className="record-input"
              maxLength={60}
              placeholder="e.g. Health & Fitness"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              required
            />
          </div>

          {/* Category Type (3 pills only: Expense, Income, Investment) */}
          <div className="addcat-group">
            <span className="addcat-label">Type</span>
            <div className="cat-type-grid" role="radiogroup" aria-label="Category type">
              {ACTIVE_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`cat-type-pill addcat-type-pill ${selectedType === t ? 'active' : ''}`}
                  aria-pressed={selectedType === t}
                  onClick={() => setSelectedType(t)}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Icon Picker (6 x 4 = 24 icons) */}
          <div className="addcat-group">
            <span className="addcat-label">Icon</span>
            <div className="addcat-icon-grid" role="radiogroup" aria-label="Category icon">
              {CATEGORY_ICONS.map((def) => {
                const Icon = def.icon;
                const active = selectedIcon === def.key;
                return (
                  <button
                    key={def.key}
                    type="button"
                    className={`addcat-icon-pick ${active ? 'active' : ''}`}
                    aria-label={def.label}
                    aria-pressed={active}
                    title={def.label}
                    onClick={() => setSelectedIcon(def.key)}
                  >
                    <Icon size={20} strokeWidth={2} />
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="banner banner-err" role="alert">
              {error}
            </div>
          )}
        </form>

        {/* Action Bar */}
        <footer className="addcat-actions">
          <button
            type="button"
            className="record-btn record-btn-cancel"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="add-category-form"
            className="record-btn record-btn-save"
            disabled={saving}
          >
            {editing ? 'Save changes' : 'Save category'}
          </button>
        </footer>
      </div>
    </div>
  );
}

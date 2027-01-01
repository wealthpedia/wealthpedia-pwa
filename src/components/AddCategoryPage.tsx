import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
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
const ICONS_PER_PAGE = 24;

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
 * Supports choosing Category name, Type (Expense / Income / Investment), and swipeable 72-icon picker.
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
  const carouselRef = useRef<HTMLDivElement>(null);

  const iconPages = useMemo(() => {
    const pages: (typeof CATEGORY_ICONS)[] = [];
    for (let i = 0; i < CATEGORY_ICONS.length; i += ICONS_PER_PAGE) {
      pages.push(CATEGORY_ICONS.slice(i, i + ICONS_PER_PAGE));
    }
    return pages;
  }, []);

  const [name, setName] = useState(editing?.name ?? '');
  const [selectedType, setSelectedType] = useState<ActiveCatType>(
    normalizeCatType(editing?.type ?? initialType)
  );
  const [selectedIcon, setSelectedIcon] = useState<string>(() => {
    if (editing) {
      return editing.iconKey ?? getSavedCategoryIconKey(editing.id) ?? inferCategoryIconKey(editing.name, editing.type);
    }
    return 'shopping_bag';
  });
  const [iconPage, setIconPage] = useState<number>(() => {
    const initialKey = editing
      ? editing.iconKey ?? getSavedCategoryIconKey(editing.id) ?? inferCategoryIconKey(editing.name, editing.type)
      : 'shopping_bag';
    const idx = CATEGORY_ICONS.findIndex((d) => d.key === initialKey);
    return idx >= 0 ? Math.floor(idx / ICONS_PER_PAGE) : 0;
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setTimeout(() => nameRef.current?.focus(), 60);
    if (iconPage > 0) {
      setTimeout(() => {
        const el = carouselRef.current;
        if (el) el.scrollTo({ left: el.clientWidth * iconPage, behavior: 'auto' });
      }, 20);
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose]);

  const goToIconPage = (nextPage: number) => {
    const clamped = Math.max(0, Math.min(iconPages.length - 1, nextPage));
    setIconPage(clamped);
    const el = carouselRef.current;
    if (el) {
      el.scrollTo({ left: el.clientWidth * clamped, behavior: 'smooth' });
    }
  };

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
          iconKey: selectedIcon,
          updatedAt: now,
        };
        await db.categories.update(editing.id, {
          name: trimmed,
          type: selectedType,
          iconKey: selectedIcon,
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
          iconKey: selectedIcon,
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

          {/* Swipeable Icon Picker (3 sets of 6 x 4 = 72 icons) */}
          <div className="addcat-group">
            <div className="addcat-icon-head">
              <span className="addcat-label">Icon</span>
              <div className="addcat-icon-pager-controls">
                <button
                  type="button"
                  className="addcat-icon-page-btn"
                  aria-label="Previous icon set"
                  disabled={iconPage === 0}
                  onClick={() => goToIconPage(iconPage - 1)}
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="addcat-icon-count">
                  {iconPage + 1} / {iconPages.length}
                </span>
                <button
                  type="button"
                  className="addcat-icon-page-btn"
                  aria-label="Next icon set"
                  disabled={iconPage >= iconPages.length - 1}
                  onClick={() => goToIconPage(iconPage + 1)}
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>

            <div
              ref={carouselRef}
              className="addcat-icon-carousel"
              role="radiogroup"
              aria-label="Category icon"
              onScroll={(e) => {
                const el = e.currentTarget;
                if (!el.clientWidth) return;
                const next = Math.round(el.scrollLeft / el.clientWidth);
                if (next !== iconPage && next >= 0 && next < iconPages.length) {
                  setIconPage(next);
                }
              }}
            >
              {iconPages.map((pageIcons, pIdx) => (
                <div key={pIdx} className="addcat-icon-page">
                  <div className="addcat-icon-grid">
                    {pageIcons.map((def) => {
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
              ))}
            </div>

            <div className="addcat-icon-dots" role="tablist" aria-label="Icon sets">
              {iconPages.map((_, pIdx) => (
                <button
                  key={pIdx}
                  type="button"
                  role="tab"
                  aria-selected={iconPage === pIdx}
                  aria-label={`Icon set ${pIdx + 1}`}
                  className={`addcat-icon-dot ${iconPage === pIdx ? 'active' : ''}`}
                  onClick={() => goToIconPage(pIdx)}
                />
              ))}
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

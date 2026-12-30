import { useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Pencil,
  Plus,
} from 'lucide-react';
import type { AppData } from './types';
import type { Category, CategoryType } from '../types';
import { db } from '../db';
import { resolveCategoryIcon } from '../lib/categoryIcons';
import { AddCategoryPage } from '../components/AddCategoryPage';
import { useUIStore } from '../store/uiStore';

type ActiveCatType = 'Expense' | 'Income' | 'Investment';

function normalizeCatType(type: CategoryType): ActiveCatType {
  if (type === 'Income' || type === 'Investment') return type;
  return 'Expense';
}

function typeClass(type: CategoryType): 'exp' | 'inc' | 'inv' {
  if (type === 'Income') return 'inc';
  if (type === 'Investment') return 'inv';
  return 'exp';
}

function protectedCategoryReason(cat: Category): string | null {
  const n = cat.name.trim().toLowerCase();
  if (cat.type === 'Income' && (n === 'refund' || n === 'refund (income)')) {
    return 'Linked to refund';
  }
  if (cat.type === 'Investment' && n === 'goal savings') {
    return 'Linked to goals';
  }
  return null;
}

export function CategoriesPage({ data }: { data: AppData }) {
  const { categories } = data;
  const { goBack, pushToast } = useUIStore();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);

  const activeCategories = useMemo(
    () => categories.filter((c) => !c.archived),
    [categories]
  );

  const openEditor = (cat: Category | null) => {
    setEditing(cat);
    setEditorOpen(true);
  };

  const handleArchive = async (cat: Category) => {
    const reason = protectedCategoryReason(cat);
    if (reason) {
      pushToast({
        text: `"${cat.name}" is ${reason.toLowerCase()} and cannot be removed.`,
        tone: 'warn',
      });
      return;
    }
    await db.categories.update(cat.id, { archived: true, updatedAt: Date.now() });
    if (editing?.id === cat.id) {
      setEditorOpen(false);
      setEditing(null);
    }
  };

  return (
    <div className="cat-page-inner">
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
          onClick={() => openEditor(null)}
        >
          <Plus size={17} strokeWidth={2.5} />
          <span>Add</span>
        </button>
      </div>

      {/* Active Categories Grouped List */}
      <section aria-label="Active categories">
        <div className="cat-list-card">
          {activeCategories.length === 0 ? (
            <div className="cat-empty">
              No categories yet. Tap Add to create one.
            </div>
          ) : (
            activeCategories.map((cat) => {
              const Icon = resolveCategoryIcon(cat.id, cat.name, cat.type);
              const kind = typeClass(cat.type);
              const label = normalizeCatType(cat.type);
              const protectedReason = protectedCategoryReason(cat);
              return (
                <div key={cat.id} className="cat-row">
                  <div className="cat-row-left">
                    <div className={`cat-avatar cat-avatar-${kind}`} aria-hidden="true">
                      <Icon size={18} strokeWidth={2.1} />
                    </div>
                    <div className="cat-row-meta">
                      <div className="cat-row-name">{cat.name}</div>
                      <div className={`cat-row-type cat-type-${kind}`}>
                        {label}
                        {protectedReason ? ` · ${protectedReason}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="cat-row-actions">
                    <button
                      type="button"
                      className="cat-icon-action"
                      aria-label={`Edit ${cat.name}`}
                      title="Edit"
                      onClick={() => openEditor(cat)}
                    >
                      <Pencil size={17} />
                    </button>
                    {!protectedReason && (
                      <button
                        type="button"
                        className="cat-icon-action delete"
                        aria-label={`Archive ${cat.name}`}
                        title="Archive (keeps past entries intact)"
                        onClick={() => handleArchive(cat)}
                      >
                        <Archive size={17} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Full-screen Add / Edit Category page */}
      {editorOpen && (
        <AddCategoryPage
          categories={categories}
          editing={editing}
          onClose={() => {
            setEditorOpen(false);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

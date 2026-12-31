import { useMemo, useState } from 'react';
import {
  Banknote,
  Briefcase,
  Car,
  Coffee,
  CreditCard,
  HeartPulse,
  Home,
  Repeat,
  ShoppingBag,
  Smartphone,
  Utensils,
  Wallet,
  Zap,
} from 'lucide-react';
import type { AppData } from './types';
import { useUIStore } from '../store/uiStore';
import { daysInMonth, formatINR, formatINRShort, formatMonthShort } from '../lib/format';
import { computeAutoBudget } from '../lib/autoBudget';
import { BudgetSummaryCard, OvershootBar } from '../components/BudgetSummaryCard';

function getCategoryIcon(name: string, type: 'Expense' | 'Income') {
  const n = name.toLowerCase();
  if (type === 'Income') {
    if (n.includes('salary')) return Banknote;
    if (n.includes('freelance') || n.includes('business')) return Briefcase;
    return Wallet;
  }
  if (n.includes('rent') || n.includes('house') || n.includes('home') || n.includes('maint')) return Home;
  if (n.includes('groc') || n.includes('shop')) return ShoppingBag;
  if (n.includes('coffee') || n.includes('cafe') || n.includes('tea')) return Coffee;
  if (n.includes('dining') || n.includes('food') || n.includes('snack')) return Utensils;
  if (n.includes('fuel') || n.includes('transport') || n.includes('travel') || n.includes('car')) return Car;
  if (n.includes('electr') || n.includes('power') || n.includes('util')) return Zap;
  if (n.includes('health') || n.includes('med') || n.includes('insur')) return HeartPulse;
  if (n.includes('emi') || n.includes('loan') || n.includes('card')) return CreditCard;
  if (n.includes('phone') || n.includes('net') || n.includes('mobile')) return Smartphone;
  if (n.includes('sub')) return Repeat;
  return ShoppingBag;
}

export function AutoBudgetPage({ data }: { data: AppData }) {
  const { transactions, currentMonth, settings, today } = data;
  const { selectedMonth, openLedger } = useUIStore();
  const privacy = settings.privacyMode;

  const [tab, setTab] = useState<'Income' | 'Expense'>('Expense');
  const [statusFilter, setStatusFilter] = useState<'all' | 'alert' | 'ok'>('all');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const summary = useMemo(
    () => computeAutoBudget(selectedMonth, transactions, currentMonth, today),
    [selectedMonth, transactions, currentMonth, today]
  );

  const isExpense = tab === 'Expense';
  const items = isExpense ? summary.expenses : summary.incomes;
  const isItemAlert = (it: typeof items[number]) => {
    if (it.monthsUsed <= 0) return false;
    const d = Math.round(it.budget) - Math.round(it.actual);
    return isExpense ? d < 0 : d > 0;
  };
  const isItemOk = (it: typeof items[number]) => {
    if (it.monthsUsed <= 0) return false;
    const d = Math.round(it.budget) - Math.round(it.actual);
    return isExpense ? d >= 0 : d <= 0;
  };
  const alertCount = items.filter(isItemAlert).length;
  const okCount = items.filter(isItemOk).length;
  const visibleItems = useMemo(() => {
    const filtered =
      statusFilter === 'alert'
        ? items.filter(isItemAlert)
        : statusFilter === 'ok'
          ? items.filter(isItemOk)
          : items;
    return [...filtered].sort((a, b) => {
      const aAlert = isItemAlert(a) ? 0 : a.monthsUsed > 0 ? 1 : 2;
      const bAlert = isItemAlert(b) ? 0 : b.monthsUsed > 0 ? 1 : 2;
      if (aAlert !== bAlert) return aAlert - bAlert;
      if (aAlert === 0) {
        const aGap = Math.abs(Math.round(a.actual) - Math.round(a.budget));
        const bGap = Math.abs(Math.round(b.actual) - Math.round(b.budget));
        if (aGap !== bGap) return bGap - aGap;
      }
      const aPct = a.pctUsed ?? 0;
      const bPct = b.pctUsed ?? 0;
      if (aPct !== bPct) return bPct - aPct;
      return b.actual - a.actual;
    });
  }, [items, statusFilter, isExpense]);
  const totalActual = isExpense ? summary.totalExpenseActual : summary.totalIncomeActual;
  const budgetedActual = isExpense
    ? summary.totalExpenseBudgetedActual
    : summary.totalIncomeBudgetedActual;
  const unbudgetedActual = isExpense
    ? summary.unbudgetedExpenseActual
    : summary.unbudgetedIncomeActual;
  const totalTarget = isExpense ? summary.totalExpenseBudget : summary.totalIncomeBudget;
  const budgetedCount = items.filter((it) => it.monthsUsed > 0).length;
  const unbudgetedCount = items.length - budgetedCount;
  const hasBudget = totalTarget > 0;
  const displayTarget = Math.round(totalTarget);
  const displayActual = Math.round(hasBudget ? budgetedActual : totalActual);
  const pct = hasBudget ? (budgetedActual / totalTarget) * 100 : 0;
  const rangeLabel = `${formatMonthShort(summary.referenceMonths[0])} – ${formatMonthShort(summary.referenceMonths[5])}`;

  const toggle = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      {/* Contextual subtitle row matching budget.html */}
      <div className="row-between" style={{ paddingTop: 2 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--muted)' }}>
          Monthly targets · {rangeLabel}
        </span>
        {summary.isCurrent && (
          <span className="status-chip status-chip-info">
            Day {summary.elapsedDays}/{summary.totalDays}
          </span>
        )}
      </div>

      {/* Income / Expenses Two-Tab Pill Switcher (exact budget.html style) */}
      <div
        role="tablist"
        aria-label="Budget type"
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 4,
          padding: 4,
          borderRadius: 9999,
          background: 'var(--surface-low, #EFF4F8)',
          border: '1px solid var(--border, #BDC8D0)',
        }}
      >
        {(['Income', 'Expense'] as const).map((t) => {
          const active = tab === t;
          return (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t)}
              style={{
                border: 'none',
                borderRadius: 9999,
                padding: '7px 10px',
                fontSize: 12.5,
                fontWeight: 600,
                background: active ? '#29B6E8' : 'transparent',
                color: active ? '#001F2A' : 'var(--muted)',
                cursor: 'pointer',
                transition: 'background 120ms ease-out, color 120ms ease-out',
              }}
            >
              {t === 'Expense' ? 'Expenses' : 'Income'}
            </button>
          );
        })}
      </div>

      {/* Overall Budget Summary Card (Option A · Two-tone overshoot bar) */}
      <section aria-label="Budget summary">
        <BudgetSummaryCard
          isExpense={isExpense}
          hasBudget={hasBudget}
          displayTarget={displayTarget}
          displayActual={displayActual}
          pct={pct}
          categoriesLabel={
            unbudgetedCount > 0
              ? `${budgetedCount} budgeted · ${unbudgetedCount} new`
              : `${items.length} ${items.length === 1 ? 'category' : 'categories'}`
          }
          privacy={privacy}
          footerNote={
            hasBudget && unbudgetedActual > 0
              ? `Total incl. new ${unbudgetedCount === 1 ? 'category' : 'categories'}: ${formatINR(Math.round(totalActual), { privacy })} (+${formatINR(Math.round(unbudgetedActual), { privacy })} with no prior history)`
              : undefined
          }
        />
      </section>

      {/* Compact filter pills (over-budget categories sorted to top automatically) */}
      {items.length > 0 && (
        <div
          role="group"
          aria-label="Filter categories by status"
          style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
        >
          {(
            [
              { id: 'all', label: `All (${items.length})` },
              {
                id: 'alert',
                label: isExpense ? `Over (${alertCount})` : `To go (${alertCount})`,
              },
              {
                id: 'ok',
                label: isExpense ? `On track (${okCount})` : `Met (${okCount})`,
              },
            ] as const
          ).map((f) => {
            const active = statusFilter === f.id;
            const activeColor = f.id === 'alert' && isExpense ? '#D92D20' : '#29B6E8';
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                style={{
                  border: `1px solid ${active ? activeColor : 'var(--border)'}`,
                  borderRadius: 9999,
                  padding: '5px 12px',
                  fontSize: 12,
                  fontWeight: 600,
                  background: active ? activeColor : 'transparent',
                  color: active ? (f.id === 'alert' && isExpense ? '#fff' : '#001F2A') : 'var(--muted)',
                  cursor: 'pointer',
                  transition: 'all 120ms ease-out',
                }}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Per-Category Budget Cards (sorted over-budget first + expandable 6-mo chips) */}
      <section aria-label="Category budgets" className="stack" style={{ gap: 10 }}>
        {visibleItems.length === 0 ? (
          <div className="card empty-state" style={{ padding: '24px 16px' }}>
            {items.length === 0
              ? `No ${tab.toLowerCase()} transactions recorded yet.`
              : `No categories match this filter.`}
          </div>
        ) : (
          visibleItems.map((item) => {
            const key = `${item.type}:${item.categoryName}`;
            const isOpen = expanded.has(key);
            const Icon = getCategoryIcon(item.categoryName, item.type);
            const itemPct = item.pctUsed ?? 0;
            const itemDiff = Math.round(item.budget) - Math.round(item.actual);

            const iconBg = isExpense ? '#FFEDEA' : '#C6FFC8';
            const iconFg = isExpense ? '#BF0715' : '#006E2D';

            let badgeText = 'No history';
            let badgeBg = 'rgba(128,128,128,0.12)';
            let badgeFg = 'var(--muted)';
            let badgeBorder = 'rgba(128,128,128,0.2)';

            if (item.monthsUsed > 0) {
              if (isExpense) {
                if (itemDiff === 0) {
                  badgeText = 'On budget';
                  badgeBg = 'rgba(0,110,45,0.12)';
                  badgeFg = '#006E2D';
                  badgeBorder = 'rgba(0,110,45,0.24)';
                } else if (itemDiff > 0) {
                  badgeText = `${formatINR(itemDiff, { privacy })} left`;
                  badgeBg = 'rgba(41,182,232,0.12)';
                  badgeFg = '#29B6E8';
                  badgeBorder = 'rgba(41,182,232,0.25)';
                } else {
                  badgeText = `${formatINR(Math.abs(itemDiff), { privacy })} over`;
                  badgeBg = 'rgba(217,45,32,0.10)';
                  badgeFg = '#D92D20';
                  badgeBorder = 'rgba(217,45,32,0.22)';
                }
              } else {
                if (itemDiff <= 0) {
                  badgeText = 'Target met';
                  badgeBg = 'rgba(0,110,45,0.12)';
                  badgeFg = '#006E2D';
                  badgeBorder = 'rgba(0,110,45,0.24)';
                } else {
                  badgeText = `${formatINR(itemDiff, { privacy })} to go`;
                  badgeBg = 'rgba(41,182,232,0.12)';
                  badgeFg = '#29B6E8';
                  badgeBorder = 'rgba(41,182,232,0.25)';
                }
              }
            }

            const basisShort =
              item.monthsUsed === 0
                ? 'No history'
                : item.monthsUsed < 6
                  ? `${item.monthsUsed}-mo avg · New`
                  : '6-mo avg';

            return (
              <article
                key={key}
                role="button"
                tabIndex={0}
                className="card"
                style={{
                  borderRadius: 12,
                  padding: 14,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  cursor: 'pointer',
                }}
                onClick={() => toggle(key)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggle(key);
                  }
                }}
              >
                <div className="row-between" style={{ gap: 8, alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 9999,
                        background: iconBg,
                        color: iconFg,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Icon size={18} strokeWidth={2} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 15,
                          fontWeight: 600,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.categoryName}
                      </div>
                      <div
                        className="num"
                        style={{ fontSize: 12, fontWeight: 500, color: 'var(--muted)' }}
                      >
                        {item.monthsUsed === 0
                          ? formatINR(item.actual, { privacy })
                          : `${formatINR(item.actual, { privacy })} of ${formatINR(item.budget, { privacy })}`}
                        {' · '}
                        {basisShort}
                      </div>
                    </div>
                  </div>
                  <span
                    className="num"
                    style={{
                      borderRadius: 9999,
                      padding: '3px 9px',
                      fontSize: 11.5,
                      fontWeight: 600,
                      background: badgeBg,
                      color: badgeFg,
                      border: `1px solid ${badgeBorder}`,
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    {badgeText}
                  </span>
                </div>

                {item.monthsUsed > 0 && (
                  <OvershootBar
                    pct={itemPct}
                    isExpense={isExpense}
                    isOver={isExpense && itemDiff < 0}
                    height={8}
                    showLabel
                  />
                )}

                {isOpen && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      paddingTop: 8,
                      borderTop: '1px solid var(--border)',
                    }}
                  >
                    <div className="row-wrap" style={{ gap: 6 }}>
                      {item.history.map((h) => (
                        <span
                          key={h.month}
                          className={`badge ${h.amount > 0 ? 'badge-info' : ''}`}
                          style={{ fontSize: 11 }}
                        >
                          {formatMonthShort(h.month)}:{' '}
                          {h.amount > 0 ? formatINRShort(h.amount, privacy) : '—'}
                        </span>
                      ))}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ fontSize: 12, padding: '4px 10px' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          openLedger({
                            category: item.categoryName,
                            dateFrom: `${summary.referenceMonths[0]}-01`,
                            dateTo: `${selectedMonth}-${String(daysInMonth(selectedMonth)).padStart(2, '0')}`,
                          });
                        }}
                      >
                        View entries →
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>

      <div className="card stack-sm">
        <div className="card-title" style={{ fontSize: 14 }}>How Budget works</div>
        <p className="text-muted" style={{ fontSize: 12.5, lineHeight: 1.55 }}>
          • Calculated automatically from the past 6 completed months (<strong>{rangeLabel}</strong>)
          for both Income and Expense categories.<br />
          • If a category started fewer than 6 months ago (e.g. 4 months), it divides by the months
          since its first entry (4). Older categories always divide by 6, including any 0-spend gap months.<br />
          • Includes all entries dated in this month (matching Dashboard). Brand-new categories with
          no prior history are shown separately from your budget total.<br />
          • Tap any category card to see its 6-month history.
        </p>
      </div>
    </div>
  );
}

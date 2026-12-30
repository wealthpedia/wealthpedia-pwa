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
import { formatINR, formatINRShort, formatMonthShort } from '../lib/format';
import { computeAutoBudget } from '../lib/autoBudget';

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
  const { selectedMonth } = useUIStore();
  const privacy = settings.privacyMode;

  const [tab, setTab] = useState<'Income' | 'Expense'>('Expense');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const summary = useMemo(
    () => computeAutoBudget(selectedMonth, transactions, currentMonth, today),
    [selectedMonth, transactions, currentMonth, today]
  );

  const isExpense = tab === 'Expense';
  const items = isExpense ? summary.expenses : summary.incomes;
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
  const diff = displayTarget - displayActual;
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

  const summaryPill = () => {
    if (!hasBudget) {
      return { text: 'No history', bg: 'var(--bg-subtle, #EAEEF3)', fg: 'var(--muted)' };
    }
    if (isExpense) {
      if (diff === 0) return { text: 'On budget', bg: '#C6FFC8', fg: '#006E2D' };
      return diff > 0
        ? { text: `${formatINR(diff, { privacy })} left`, bg: '#C6FFC8', fg: '#006E2D' }
        : { text: `${formatINR(Math.abs(diff), { privacy })} over`, bg: '#FFEDEA', fg: '#BF0715' };
    }
    return diff <= 0
      ? { text: 'Target met', bg: '#C6FFC8', fg: '#006E2D' }
      : { text: `${formatINR(diff, { privacy })} to go`, bg: '#EFF4F8', fg: '#006685' };
  };

  const pill = summaryPill();
  const summaryBarColor = isExpense
    ? diff >= 0
      ? '#29B6E8'
      : '#BF0715'
    : '#006E2D';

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

      {/* Overall Budget Summary Card (exact budget.html layout) */}
      <section aria-label="Budget summary">
        <article
          className="card"
          style={{
            borderRadius: 16,
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div className="row-between" style={{ alignItems: 'center', gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--muted)' }}>
                {!hasBudget
                  ? 'No prior history yet'
                  : `${isExpense ? 'Spent of ' : 'Earned of '}${formatINR(displayTarget, { privacy })}${isExpense ? ' budget' : ' target'}`}
              </div>
              <div
                className="num"
                style={{
                  fontSize: 22,
                  fontWeight: 700,
                  letterSpacing: '-0.2px',
                  marginTop: 2,
                }}
              >
                {formatINR(displayActual, { privacy })}
              </div>
            </div>
            <span
              className="num"
              style={{
                borderRadius: 9999,
                padding: '5px 10px',
                fontSize: 12,
                fontWeight: 600,
                background: pill.bg,
                color: pill.fg,
                whiteSpace: 'nowrap',
              }}
            >
              {pill.text}
            </span>
          </div>

          <div
            style={{
              height: 10,
              width: '100%',
              borderRadius: 9999,
              background: '#EAEEF3',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                height: '100%',
                width: `${Math.min(100, Math.max(0, pct)).toFixed(1)}%`,
                borderRadius: 9999,
                background: summaryBarColor,
                transition: 'width 200ms ease-out',
              }}
            />
          </div>

          <div className="row-between" style={{ fontSize: 12, fontWeight: 500, color: 'var(--muted)' }}>
            <span className="num">
              {pct.toFixed(1)}%{isExpense ? ' used' : ' reached'}
            </span>
            <span>
              {unbudgetedCount > 0
                ? `${budgetedCount} budgeted · ${unbudgetedCount} new`
                : `${items.length} ${items.length === 1 ? 'category' : 'categories'}`}
            </span>
          </div>

          {hasBudget && unbudgetedActual > 0 && (
            <div
              className="num"
              style={{
                fontSize: 11.5,
                color: 'var(--muted)',
                paddingTop: 6,
                borderTop: '1px solid var(--border)',
              }}
            >
              Total incl. new {unbudgetedCount === 1 ? 'category' : 'categories'}:{' '}
              <strong>{formatINR(Math.round(totalActual), { privacy })}</strong> (+
              {formatINR(Math.round(unbudgetedActual), { privacy })} with no prior history)
            </div>
          )}
        </article>
      </section>

      {/* Per-Category Budget Cards (exact budget.html layout + expandable 6-mo chips) */}
      <section aria-label="Category budgets" className="stack" style={{ gap: 10 }}>
        {items.length === 0 ? (
          <div className="card empty-state" style={{ padding: '24px 16px' }}>
            No {tab.toLowerCase()} transactions recorded yet.
          </div>
        ) : (
          items.map((item) => {
            const key = `${item.type}:${item.categoryName}`;
            const isOpen = expanded.has(key);
            const Icon = getCategoryIcon(item.categoryName, item.type);
            const itemPct = item.pctUsed ?? 0;
            const itemDiff = Math.round(item.budget) - Math.round(item.actual);

            const iconBg = isExpense ? '#FFEDEA' : '#C6FFC8';
            const iconFg = isExpense ? '#BF0715' : '#006E2D';

            let badgeText = 'No history';
            let badgeBg = '#EAEEF3';
            let badgeFg = '#3D484E';
            let barColor = '#94A3B8';

            if (item.monthsUsed > 0) {
              if (isExpense) {
                if (itemDiff === 0) {
                  badgeText = 'On budget';
                  badgeBg = '#C6FFC8';
                  badgeFg = '#006E2D';
                  barColor = '#29B6E8';
                } else if (itemDiff > 0) {
                  badgeText = `${formatINR(itemDiff, { privacy })} left`;
                  badgeBg = '#C6FFC8';
                  badgeFg = '#006E2D';
                  barColor = '#29B6E8';
                } else {
                  badgeText = `${formatINR(Math.abs(itemDiff), { privacy })} over`;
                  badgeBg = '#FFEDEA';
                  badgeFg = '#BF0715';
                  barColor = '#BF0715';
                }
              } else {
                if (itemDiff <= 0) {
                  badgeText = 'Target met';
                  badgeBg = '#C6FFC8';
                  badgeFg = '#006E2D';
                } else {
                  badgeText = `${formatINR(itemDiff, { privacy })} to go`;
                  badgeBg = '#EFF4F8';
                  badgeFg = '#006685';
                }
                barColor = '#006E2D';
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
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    {badgeText}
                  </span>
                </div>

                {item.monthsUsed > 0 && (
                  <div
                    style={{
                      height: 8,
                      width: '100%',
                      borderRadius: 9999,
                      background: '#EAEEF3',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${Math.min(100, Math.max(0, itemPct)).toFixed(1)}%`,
                        borderRadius: 9999,
                        background: barColor,
                        transition: 'width 200ms ease-out',
                      }}
                    />
                  </div>
                )}

                {isOpen && (
                  <div
                    className="row-wrap"
                    style={{
                      gap: 6,
                      paddingTop: 8,
                      borderTop: '1px solid var(--border)',
                    }}
                  >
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

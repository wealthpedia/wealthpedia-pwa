import { useMemo, useState } from 'react';
import {
  Banknote,
  Bell,
  CalendarClock,
  ChevronRight,
  Pencil,
  PiggyBank,
  Repeat,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  TrendingDown,
  TrendingUp,
  Undo2,
  Wallet,
  X,
} from 'lucide-react';
import type { AppData } from './types';
import type { Transaction, VerdictType } from '../types';
import { useUIStore } from '../store/uiStore';
import { addTransaction, db, ensureRefundCategory } from '../db';
import {
  addMonthsToMonth,
  formatDate,
  formatDateShort,
  formatINR,
  formatMonth,
  formatMonthShort,
  getCurrencyLocale,
  getCurrencySymbol,
} from '../lib/format';
import {
  countDueOccurrences,
  evaluateCalendarItem,
  nextDueDate,
  type CalendarItemView,
} from '../lib/calendar';
import { resolveCategoryIcon } from '../lib/categoryIcons';
import { computeCashFlowForecast } from '../lib/forecast';
import { computeMonthlyTotals } from '../lib/ledger';
import { computeMoneyScore } from '../lib/score';
import { getPendingCheckInItems } from '../lib/worth';
import { computeRoundUpHistory } from '../lib/roundup';
import { evaluatePromise, getPromisePenaltyPrefix } from '../lib/promises';
import { getCalendarItemsDueTomorrow, isDailyReminderDue } from '../lib/notifications';
import { computeAutoBudget } from '../lib/autoBudget';
import { BudgetSummaryCard } from '../components/BudgetSummaryCard';

function txKindClass(tx: Transaction): 'exp' | 'inc' | 'inv' {
  if (tx.type === 'Income') return 'inc';
  if (tx.type === 'Investment') return 'inv';
  return 'exp';
}

function formatActivityAmount(tx: Transaction, privacy: boolean): string {
  if (privacy) return `${getCurrencySymbol()}••••`;
  const base = formatINR(tx.amount);
  if (tx.type === 'Income') return `+${base}`;
  if (tx.type === 'Expense') return `-${base}`;
  return base;
}

export function DashboardPage({ data }: { data: AppData }) {
  const {
    today,
    currentMonth,
    windowMonths,
    categories,
    transactions,
    calendarItems,
    promises,
    settings,
  } = data;

  const {
    selectedMonth,
    setRoute,
    openAddEntry,
    skippedCheckInIds,
    skipCheckIn,
    pushToast,
  } = useUIStore();

  const privacy = settings.privacyMode;
  const isCurrentMonth = selectedMonth === currentMonth;
  const prevMonth = addMonthsToMonth(selectedMonth, -1);
  const [ratingTxId, setRatingTxId] = useState<string | null>(null);
  const [confirmDue, setConfirmDue] = useState<CalendarItemView | null>(null);
  const [confirmAmount, setConfirmAmount] = useState('');
  const [confirmDate, setConfirmDate] = useState('');
  const [showSafeBreakdown, setShowSafeBreakdown] = useState(false);

  const monthlyTotals = useMemo(
    () =>
      computeMonthlyTotals(
        transactions,
        prevMonth < windowMonths[0] ? prevMonth : windowMonths[0],
        windowMonths[windowMonths.length - 1]
      ),
    [transactions, prevMonth, windowMonths]
  );

  const selectedTotal = useMemo(
    () =>
      monthlyTotals.find((m) => m.month === selectedMonth) ?? {
        month: selectedMonth,
        income: 0,
        expense: 0,
        investment: 0,
        balance: 0,
      },
    [monthlyTotals, selectedMonth]
  );

  const prevTotal = useMemo(
    () =>
      monthlyTotals.find((m) => m.month === prevMonth) ?? {
        month: prevMonth,
        income: 0,
        expense: 0,
        investment: 0,
        balance: 0,
      },
    [monthlyTotals, prevMonth]
  );

  // Savings rate (% of income kept = (income - expense) / income)
  const savedPct =
    selectedTotal.income > 0
      ? ((selectedTotal.income - selectedTotal.expense) / selectedTotal.income) * 100
      : null;

  // Month-over-month net cashflow delta %
  const momDeltaPct =
    Math.abs(prevTotal.balance) > 0
      ? ((selectedTotal.balance - prevTotal.balance) / Math.abs(prevTotal.balance)) * 100
      : null;

  // Money score — always default to the latest completed month on Dashboard so numbers are final & real
  const scoreMonth = isCurrentMonth ? addMonthsToMonth(currentMonth, -1) : selectedMonth;
  const scorePrevMonth = addMonthsToMonth(scoreMonth, -1);
  const scoreResult = useMemo(
    () => computeMoneyScore(scoreMonth, transactions, currentMonth, today),
    [scoreMonth, transactions, currentMonth, today]
  );
  const prevScoreResult = useMemo(
    () => computeMoneyScore(scorePrevMonth, transactions, currentMonth, today),
    [scorePrevMonth, transactions, currentMonth, today]
  );
  const scoreDelta =
    !scoreResult.insufficientData && !prevScoreResult.insufficientData
      ? scoreResult.total - prevScoreResult.total
      : null;

  // Safe spend (live remaining-days forecast for the active month)
  const forecast = useMemo(
    () => computeCashFlowForecast(transactions, calendarItems, today, categories),
    [transactions, calendarItems, today, categories]
  );

  const budgetSummary = useMemo(
    () => computeAutoBudget(selectedMonth, transactions, currentMonth, today),
    [selectedMonth, transactions, currentMonth, today]
  );

  const catByName = useMemo(
    () => new Map(categories.map((c) => [c.name, c])),
    [categories]
  );

  // Variable scheduled items due today or overdue (Fixed items auto-post directly to Ledger)
  const dueTodayItems = useMemo(
    () =>
      calendarItems
        .filter((it) => it.amountType === 'Variable' && it.dueDate && it.dueDate <= today)
        .map((it) => evaluateCalendarItem(it, transactions, today))
        .sort((a, b) => a.item.dueDate.localeCompare(b.item.dueDate)),
    [calendarItems, transactions, today]
  );

  // All entries for the selected month (sorted newest first)
  const monthEntries = useMemo(
    () =>
      transactions
        .filter((tx) => tx.date.slice(0, 7) === selectedMonth)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
    [transactions, selectedMonth]
  );

  const recentEntries = monthEntries.slice(0, 10);

  // Actionable reminders (displayed cleanly below Recent activity)
  const pendingCheckIns = useMemo(
    () =>
      getPendingCheckInItems(transactions, today).filter(
        (tx) => !skippedCheckInIds.includes(tx.id)
      ),
    [transactions, today, skippedCheckInIds]
  );

  const roundUp = useMemo(
    () =>
      computeRoundUpHistory(
        transactions,
        settings.roundUpSinceMonth,
        currentMonth,
        settings.roundUpStep,
        settings.roundUpBoost
      ),
    [transactions, settings.roundUpSinceMonth, currentMonth, settings.roundUpStep, settings.roundUpBoost]
  );

  const calendarAlertsTomorrow = useMemo(
    () =>
      settings.moneyCalendarAlertsEnabled
        ? getCalendarItemsDueTomorrow(calendarItems, today)
        : [],
    [settings.moneyCalendarAlertsEnabled, calendarItems, today]
  );

  const dailyReminderDue = useMemo(
    () => isDailyReminderDue(settings, transactions, today),
    [settings, transactions, today]
  );

  const promiseViews = useMemo(
    () => promises.map((p) => evaluatePromise(p, transactions, currentMonth)),
    [promises, transactions, currentMonth]
  );
  const alertPromises = promiseViews.filter(
    (v) => v.unpaidMonths.length > 0 || (!v.currentPaid && v.currentRatio >= 0.8)
  );

  const handleDeleteTx = async (tx: Transaction) => {
    const snap = { ...tx };
    await db.transactions.delete(tx.id);
    pushToast({
      text: `Deleted "${tx.description}"`,
      tone: 'info',
      undoAction: async () => {
        await db.transactions.put(snap);
      },
    });
  };

  const handleRefundTx = async (tx: Transaction) => {
    const refundCat = await ensureRefundCategory();
    const trimmed = tx.description.trim();
    const refundDesc = trimmed.toLowerCase().startsWith('refund')
      ? trimmed
      : `Refund: ${trimmed}`;
    openAddEntry({
      date: today,
      description: refundDesc,
      amount: String(tx.amount),
      categoryName: refundCat,
    });
  };

  const handleVerdict = async (txId: string, verdict: VerdictType) => {
    await db.transactions.update(txId, { verdict, updatedAt: Date.now() });
    pushToast({ text: `Marked "${verdict}"`, tone: 'ok' });
  };

  const handlePayPromise = async (p: typeof promises[number], month: string) => {
    const desc = getPromisePenaltyPrefix(p.watchedCategory, month);
    await addTransaction({
      date: today,
      description: desc,
      amount: p.penalty,
      categoryName: p.investInCategory,
      verdict: null,
      source: 'promise',
    });
    pushToast({
      text: `Promise kept. ${formatINR(p.penalty, { privacy })} logged into ${p.investInCategory}.`,
      tone: 'ok',
    });
  };

  const handleSweepRoundUp = async (month: string, amount: number) => {
    await addTransaction({
      date: today,
      description: `Round-up (${month})`,
      amount,
      categoryName: settings.roundUpCategory,
      verdict: null,
      source: 'roundup',
    });
    pushToast({
      text: `Swept ${formatINR(amount, { privacy })} into ${settings.roundUpCategory}!`,
      tone: 'ok',
    });
  };

  const handlePostDueItem = async (
    v: CalendarItemView,
    overrideAmount?: number,
    overrideDate?: string
  ) => {
    const snapItem = { ...v.item };
    const postAmount = Math.round((overrideAmount ?? v.expected) * 100) / 100;
    const postDate = overrideDate ?? v.item.dueDate;
    const next = nextDueDate(v.item);
    const resolvedType =
      catByName.get(v.item.categoryName)?.type ??
      (v.item.kind === 'In' ? 'Income' : 'Expense');
    let postedTxId: string | null = null;
    try {
      await db.transaction(
        'rw',
        db.transactions,
        db.calendarItems,
        db.categories,
        async () => {
          const tx = await addTransaction({
            date: postDate,
            description: v.item.name,
            amount: postAmount,
            categoryName: v.item.categoryName,
            type: resolvedType,
            verdict: null,
            source: 'calendar',
          });
          postedTxId = tx.id;
          if (!next) {
            await db.calendarItems.delete(v.item.id);
          } else {
            await db.calendarItems.update(v.item.id, {
              dueDate: next,
              updatedAt: Date.now(),
            });
          }
        }
      );
      pushToast({
        text: next
          ? `Posted "${v.item.name}" (${formatINR(postAmount, { privacy })}) · Next due ${formatDate(next)}`
          : `Posted "${v.item.name}" (${formatINR(postAmount, { privacy })}) · Schedule finished`,
        tone: 'ok',
        undoAction: async () => {
          await db.transaction('rw', db.transactions, db.calendarItems, async () => {
            if (postedTxId) await db.transactions.delete(postedTxId);
            await db.calendarItems.put(snapItem);
          });
        },
      });
    } catch (err) {
      console.error('Failed to post due calendar item:', err);
      pushToast({
        text: `Could not post "${v.item.name}". Please try again.`,
        tone: 'err',
      });
    }
  };

  const handleTapDueItem = (v: CalendarItemView) => {
    if (v.item.amountType === 'Variable') {
      setConfirmDue(v);
      setConfirmAmount(v.expected > 0 ? String(v.expected) : '');
      setConfirmDate(v.item.dueDate);
      return;
    }
    void handlePostDueItem(v);
  };

  const handleConfirmDueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmDue) return;
    const amt = Number(confirmAmount);
    if (!(amt > 0)) return;
    const target = confirmDue;
    const dateToPost = confirmDate || target.item.dueDate;
    setConfirmDue(null);
    await handlePostDueItem(target, amt, dateToPost);
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      {/* 1. Balance Hero Card (matches reference design) */}
      <section className="hero-cashflow-card" aria-label="Balance summary">
        <svg
          className="hero-wave-bg"
          viewBox="0 0 240 120"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="wpHeroWaveGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1e88ff" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#1e88ff" stopOpacity="0.01" />
            </linearGradient>
          </defs>
          <path
            d="M 8 118 C 36 112, 46 86, 70 84 C 92 82, 102 60, 128 58 C 154 56, 166 44, 192 40 C 212 37, 224 18, 240 14 L 240 120 L 8 120 Z"
            fill="url(#wpHeroWaveGrad)"
          />
          <path
            d="M 8 118 C 36 112, 46 86, 70 84 C 92 82, 102 60, 128 58 C 154 56, 166 44, 192 40 C 212 37, 224 18, 240 14"
            fill="none"
            stroke="#1e88ff"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>

        <div className="hero-cashflow-top">
          <div style={{ minWidth: 0 }}>
            <div className="hero-cashflow-label">Balance</div>
            <div
              className="hero-cashflow-value"
              style={selectedTotal.balance < 0 && !privacy ? { color: 'var(--err)' } : undefined}
            >
              {formatINR(selectedTotal.balance, { privacy })}
            </div>
          </div>

          {savedPct !== null && (
            <div className="hero-pills-wrap">
              <span
                className={`status-chip ${
                  savedPct >= 0 ? 'status-chip-ok' : 'status-chip-err'
                }`}
              >
                <PiggyBank size={14} strokeWidth={2.3} />
                {privacy ? '••%' : `${savedPct.toFixed(1)}%`} Savings Rate
              </span>
            </div>
          )}
        </div>

        {momDeltaPct !== null && (
          <div className="hero-delta-row">
            <span
              className={`status-chip ${
                momDeltaPct > 0
                  ? 'status-chip-ok'
                  : momDeltaPct < 0
                    ? 'status-chip-err'
                    : 'status-chip-neutral'
              }`}
            >
              {momDeltaPct < 0 ? (
                <TrendingDown size={14} strokeWidth={2.3} />
              ) : (
                <TrendingUp size={14} strokeWidth={2.3} />
              )}
              {privacy
                ? '••%'
                : `${momDeltaPct >= 0 ? '+' : ''}${Math.min(999, Math.max(-999, momDeltaPct)).toFixed(1)}%`}{' '}
              <span style={{ fontWeight: 500, opacity: 0.85 }}>vs last month</span>
            </span>
          </div>
        )}

        <div className="flow-tiles-3">
          <div className="flow-tile">
            <div className="flow-tile-head">
              <span className="flow-icon-badge flow-icon-in" aria-hidden="true">
                <Wallet size={14} strokeWidth={2.2} />
              </span>
              <span>Income</span>
            </div>
            <div className="flow-tile-val">
              {formatINR(selectedTotal.income, { privacy })}
            </div>
          </div>

          <div className="flow-tile">
            <div className="flow-tile-head">
              <span className="flow-icon-badge flow-icon-exp" aria-hidden="true">
                {getCurrencySymbol()}
              </span>
              <span>Expenses</span>
            </div>
            <div className="flow-tile-val">
              {formatINR(selectedTotal.expense, { privacy })}
            </div>
          </div>

          <div className="flow-tile">
            <div className="flow-tile-head">
              <span className="flow-icon-badge flow-icon-inv" aria-hidden="true">
                <TrendingUp size={14} strokeWidth={2.3} />
              </span>
              <span>Invested</span>
            </div>
            <div className="flow-tile-val">
              {formatINR(selectedTotal.investment, { privacy })}
            </div>
          </div>
        </div>

        {isCurrentMonth && (
          <button
            type="button"
            className="hero-safe-spend"
            aria-label="Safe Spend — tap for breakdown"
            onClick={() => setShowSafeBreakdown(true)}
            style={{ width: '100%', textAlign: 'left', border: 'none', cursor: 'pointer' }}
          >
            <div className="hero-safe-left">
              <div className="hero-safe-icon" aria-hidden="true">
                <ShieldCheck size={24} strokeWidth={2.2} />
              </div>
              <div className="hero-safe-divider" aria-hidden="true" />
              <div style={{ minWidth: 0 }}>
                <div className="hero-safe-label">Safe Spend</div>
                <div className="hero-safe-sub">
                  {forecast.expectedIncome <= 0
                    ? 'Add income to estimate'
                    : forecast.safePerDay === null
                      ? 'Last day of month'
                      : `${forecast.daysRemaining} days left · ${formatINR(forecast.safeRemaining, { privacy })} total`}
                </div>
              </div>
            </div>

            <div
              className="hero-safe-right"
              style={
                !privacy && forecast.expectedIncome > 0
                  ? {
                      color:
                        forecast.level === 'short'
                          ? 'var(--err)'
                          : forecast.level === 'tight'
                            ? 'var(--warn)'
                            : '#15803d',
                    }
                  : undefined
              }
            >
              {forecast.expectedIncome <= 0 ? (
                <span className="hero-safe-val">—</span>
              ) : forecast.safePerDay === null ? (
                <>
                  <span className="hero-safe-val">
                    {formatINR(forecast.safeRemaining, { privacy })}
                  </span>
                  <span className="hero-safe-unit">today</span>
                </>
              ) : (
                <>
                  <span className="hero-safe-val">
                    {formatINR(forecast.safePerDay, { privacy })}
                  </span>
                  <span className="hero-safe-unit">/day</span>
                </>
              )}
              <ChevronRight
                size={18}
                strokeWidth={2.4}
                aria-hidden="true"
                style={{ color: 'var(--accent)', flexShrink: 0, marginLeft: 2 }}
              />
            </div>
          </button>
        )}
      </section>

      {settings.roundUpEnabled && roundUp.readyToSweep.length > 0 && (
        <div className="card card-compact">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <div className="row-wrap">
              <Repeat size={17} className="text-info" />
              <span style={{ fontSize: 13.5 }}>
                <strong>Round Up ready:</strong>{' '}
                {formatINR(roundUp.readyToSweep[0].boosted, { privacy })} for{' '}
                {formatMonthShort(roundUp.readyToSweep[0].month)}
              </span>
            </div>
            <button
              className="btn btn-sm btn-primary"
              onClick={() =>
                handleSweepRoundUp(
                  roundUp.readyToSweep[0].month,
                  roundUp.readyToSweep[0].boosted
                )
              }
            >
              Sweep
            </button>
          </div>
        </div>
      )}

      {/* Due today & past-due scheduled items (tap to post to Ledger & advance schedule) */}
      {dueTodayItems.length > 0 && (() => {
        const hasOverdue = dueTodayItems.some((v) => v.days < 0);
        const hasToday = dueTodayItems.some((v) => v.days === 0);
        const cardTitle =
          hasOverdue && hasToday
            ? 'Overdue & due today'
            : hasOverdue
              ? 'Overdue'
              : 'Due today';
        const totalOccurrences = dueTodayItems.reduce(
          (sum, v) => sum + countDueOccurrences(v.item, today),
          0
        );
        return (
          <section
            className={`due-today-card ${hasOverdue ? 'has-overdue' : ''}`}
            aria-label={cardTitle}
          >
            <div className="due-today-head">
              <div className="due-today-title-wrap">
                <span className="due-today-title">{cardTitle}</span>
                <span className={`due-today-count ${hasOverdue ? 'is-overdue' : ''}`}>
                  {totalOccurrences}
                </span>
              </div>
              <span className="due-today-hint">Tap to confirm &amp; post</span>
            </div>
            {dueTodayItems.map((v) => {
              const cat = catByName.get(v.item.categoryName);
              const isIncome = v.item.kind === 'In';
              const isInvestment = !isIncome && cat?.type === 'Investment';
              const isOverdue = v.days < 0;
              const tone = isIncome ? 'inc' : isInvestment ? 'inv' : 'exp';
              const Icon = resolveCategoryIcon(
                cat?.id ?? '',
                v.item.categoryName || v.item.name,
                cat?.type ?? (isIncome ? 'Income' : 'Expense')
              );
              const signedAmt = formatINR(isIncome ? v.expected : -v.expected, {
                privacy,
                signed: true,
              });
              const missedCount = countDueOccurrences(v.item, today);
              const extraLabel = missedCount > 1 ? ` (+${missedCount - 1} more)` : '';
              return (
                <button
                  key={v.item.id}
                  type="button"
                  className="due-today-row"
                  onClick={() => handleTapDueItem(v)}
                >
                  <div className="due-today-left">
                    <div className={`cat-avatar cat-avatar-${tone}`}>
                      <Icon size={18} strokeWidth={2} />
                    </div>
                    <div className="due-today-meta">
                      <span className="due-today-name">{v.item.name}</span>
                      <span className={`due-today-sub ${isOverdue ? 'is-overdue' : ''}`}>
                        {v.countdownLabel} · {formatDate(v.item.dueDate)} · {v.item.repeat}
                        {extraLabel}
                      </span>
                    </div>
                  </div>
                  <div className="due-today-right">
                    <span className={`due-today-amt ${tone}`}>{signedAmt}</span>
                    <ChevronRight size={16} className="text-muted" aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </section>
        );
      })()}

      {/* Worth it? check-in (appears above Momentum when pending) */}
      {isCurrentMonth && pendingCheckIns.length > 0 && (
        <section className="card card-compact stack-sm" aria-label="Worth it check-in">
          <div className="card-title">Worth it? check-in ({pendingCheckIns.length} waiting)</div>
          <p
            style={{
              fontSize: 13.5,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              margin: 0,
            }}
          >
            <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>
              {pendingCheckIns[0].description}
            </strong>
            <span aria-hidden="true">·</span>
            <span className="num" style={{ flexShrink: 0 }}>
              {formatINR(pendingCheckIns[0].amount, { privacy })}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-muted" style={{ flexShrink: 0 }}>
              {formatDateShort(pendingCheckIns[0].date)}
            </span>
          </p>
          <div className="row-wrap">
            <button
              className="btn btn-sm"
              style={{ color: 'var(--ok)', borderColor: 'var(--ok)' }}
              onClick={() => handleVerdict(pendingCheckIns[0].id, 'Worth it')}
            >
              Worth it
            </button>
            <button
              className="btn btn-sm"
              style={{ color: 'var(--warn)', borderColor: 'var(--warn)' }}
              onClick={() => handleVerdict(pendingCheckIns[0].id, 'Unsure')}
            >
              Unsure
            </button>
            <button
              className="btn btn-sm"
              style={{ color: 'var(--err)', borderColor: 'var(--err)' }}
              onClick={() => handleVerdict(pendingCheckIns[0].id, 'Regret')}
            >
              Regret
            </button>
            <button
              className="btn btn-sm btn-ghost"
              onClick={() => skipCheckIn(pendingCheckIns[0].id)}
            >
              Skip
            </button>
          </div>
        </section>
      )}

      {/* 2. Money score Card (matches money-score-card.html) */}
      {(() => {
        const s = scoreResult.insufficientData
          ? 0
          : Math.max(0, Math.min(100, Math.round(scoreResult.total)));
        const trend =
          scoreDelta === null
            ? ''
            : scoreDelta > 0
              ? ` · ▲ ${scoreDelta}`
              : scoreDelta < 0
                ? ` · ▼ ${Math.abs(scoreDelta)}`
                : '';
        const statusText = scoreResult.insufficientData
          ? `${formatMonthShort(scoreMonth)} · Building`
          : `${formatMonthShort(scoreMonth)} · ${scoreResult.band}${trend}`;
        return (
          <button
            type="button"
            className="dash-score-card"
            aria-label={`Money score ${s} out of 100. ${statusText}. View details`}
            onClick={() => setRoute('monthly-score')}
          >
            <svg className="dash-score-ring" width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="32" cy="32" r="27" stroke="var(--surface-3)" />
              <circle
                cx="32"
                cy="32"
                r="27"
                stroke="var(--accent)"
                strokeLinecap="round"
                pathLength={100}
                strokeDasharray={`${s} 100`}
                style={{ visibility: s ? 'visible' : 'hidden' }}
                transform="rotate(-90 32 32)"
              />
              <text x="32" y="39" textAnchor="middle">
                {scoreResult.insufficientData ? '—' : s}
              </text>
            </svg>
            <span className="dash-score-info">
              <span className="dash-score-title">Money score</span>
              <span className="dash-score-status">{statusText}</span>
            </span>
            <span className="dash-score-chevron" aria-hidden="true">
              <ChevronRight size={22} strokeWidth={2.4} />
            </span>
          </button>
        );
      })()}

      {/* 2b. Monthly Budget Summary Card (Option A · Two-tone overshoot bar) */}
      {(() => {
        const expItems = budgetSummary.expenses;
        const hasBudget = budgetSummary.totalExpenseBudget > 0;
        const displayTarget = Math.round(budgetSummary.totalExpenseBudget);
        const displayActual = Math.round(
          hasBudget ? budgetSummary.totalExpenseBudgetedActual : budgetSummary.totalExpenseActual
        );
        const pct = hasBudget
          ? (budgetSummary.totalExpenseBudgetedActual / budgetSummary.totalExpenseBudget) * 100
          : 0;
        const budgetedCount = expItems.filter((it) => it.monthsUsed > 0).length;
        const unbudgetedCount = expItems.length - budgetedCount;
        const categoriesLabel =
          unbudgetedCount > 0
            ? `${budgetedCount} budgeted · ${unbudgetedCount} new`
            : `${expItems.length} ${expItems.length === 1 ? 'category' : 'categories'}`;
        return (
          <BudgetSummaryCard
            isExpense
            hasBudget={hasBudget}
            displayTarget={displayTarget}
            displayActual={displayActual}
            pct={pct}
            categoriesLabel={categoriesLabel}
            privacy={privacy}
            onClick={() => setRoute('auto-budget')}
          />
        );
      })()}

      {isCurrentMonth && alertPromises.length > 0 && (
        <div
          className={`banner ${
            alertPromises.some((p) => p.unpaidMonths.length > 0)
              ? 'banner-err'
              : 'banner-warn'
          }`}
          style={{ flexDirection: 'column', alignItems: 'stretch' }}
        >
          <div className="row-between">
            <strong>Promises to future you</strong>
            <button className="btn btn-sm" onClick={() => setRoute('promises')}>
              Manage
            </button>
          </div>
          {alertPromises.map((pv) =>
            pv.unpaidMonths.length > 0 ? (
              <div key={pv.promise.id} className="row-between" style={{ flexWrap: 'wrap' }}>
                <span>
                  {pv.promise.watchedCategory}: broken in {pv.unpaidMonths.map(formatMonthShort).join(', ')}
                </span>
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() => handlePayPromise(pv.promise, pv.unpaidMonths[0])}
                >
                  Pay {formatINR(pv.promise.penalty, { privacy })}
                </button>
              </div>
            ) : (
              <div key={pv.promise.id}>
                {pv.promise.watchedCategory}: {formatINR(pv.currentLeft, { privacy })} left
              </div>
            )
          )}
        </div>
      )}

      {/* 3. Recent Activity Individual Cards (matches screen.png) */}
      <section aria-label="Recent activity">
        <div className="section-head-row">
          <h2 className="section-head-title">Recent activity</h2>
          <span className="section-head-count">
            {monthEntries.length > recentEntries.length
              ? `${recentEntries.length} of ${monthEntries.length} in ${formatMonthShort(selectedMonth)}`
              : `${monthEntries.length} in ${formatMonthShort(selectedMonth)}`}
          </span>
        </div>

        {recentEntries.length === 0 ? (
          <div className="card empty-state" style={{ padding: '26px 16px' }}>
            <span>No entries logged for {formatMonth(selectedMonth)} yet.</span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => openAddEntry()}
            >
              Add first entry
            </button>
          </div>
        ) : (
          <div className="activity-list">
            {recentEntries.map((tx) => {
              const kind = txKindClass(tx);
              return (
                <article key={tx.id} className="activity-card">
                  <div className="activity-main">
                    <div className={`activity-icon ${kind}`}>
                      {kind === 'inc' ? (
                        <Banknote size={20} strokeWidth={2} />
                      ) : kind === 'inv' ? (
                        <TrendingUp size={20} strokeWidth={2} />
                      ) : (
                        <ShoppingBag size={20} strokeWidth={2} />
                      )}
                    </div>

                    <div className="activity-text">
                      <div className="activity-desc">{tx.description}</div>
                      <div className="activity-meta">
                        {tx.categoryName} · {formatDateShort(tx.date)}
                      </div>
                    </div>

                    <div className={`activity-amt ${kind}`}>
                      {formatActivityAmount(tx, privacy)}
                    </div>
                  </div>

                  <div className="activity-divider" />

                  <div className="activity-actions">
                    {kind === 'exp' && ratingTxId === tx.id ? (
                      <div className="verdict-picker" role="group" aria-label={`Rate ${tx.description}`}>
                        {(['Worth it', 'Unsure', 'Regret'] as const).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            className={`verdict-capsule ${
                              opt === 'Worth it'
                                ? 'verdict-worth'
                                : opt === 'Unsure'
                                  ? 'verdict-meh'
                                  : 'verdict-regret'
                            }`}
                            onClick={async () => {
                              setRatingTxId(null);
                              await handleVerdict(tx.id, opt);
                            }}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    ) : tx.verdict ? (
                      <button
                        type="button"
                        className={`verdict-capsule ${
                          tx.verdict === 'Worth it'
                            ? 'verdict-worth'
                            : tx.verdict === 'Unsure' || (tx.verdict as string) === 'Meh'
                              ? 'verdict-meh'
                              : 'verdict-regret'
                        }`}
                        title="Tap to change verdict"
                        onClick={() => {
                          if (kind === 'exp') setRatingTxId(tx.id);
                        }}
                      >
                        {(tx.verdict as string) === 'Meh' ? 'Unsure' : tx.verdict}
                      </button>
                    ) : kind === 'exp' ? (
                      <button
                        type="button"
                        className="verdict-capsule verdict-prompt"
                        aria-label={`Rate ${tx.description}`}
                        onClick={() => setRatingTxId(tx.id)}
                      >
                        Worth it?
                      </button>
                    ) : null}
                    <div className="activity-action-icons">
                      <button
                        type="button"
                        className="activity-act-btn"
                        aria-label={`Edit ${tx.description}`}
                        title="Edit entry"
                        onClick={() => openAddEntry({ editingTx: tx })}
                      >
                        <Pencil size={16} strokeWidth={1.9} />
                      </button>
                      <button
                        type="button"
                        className="activity-act-btn danger"
                        aria-label={`Delete ${tx.description}`}
                        title="Delete entry"
                        onClick={() => handleDeleteTx(tx)}
                      >
                        <Trash2 size={16} strokeWidth={1.9} />
                      </button>
                      {kind === 'exp' && (
                        <button
                          type="button"
                          className="activity-act-btn"
                          aria-label={`Refund ${tx.description}`}
                          title="Refund entry (add as income)"
                          onClick={() => handleRefundTx(tx)}
                        >
                          <Undo2 size={16} strokeWidth={1.9} />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {monthEntries.length > recentEntries.length && (
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setRoute('ledger')}
            >
              Open full Ledger ({transactions.length.toLocaleString(getCurrencyLocale())}{' '}
              {transactions.length === 1 ? 'entry' : 'entries'})
              <ChevronRight size={15} />
            </button>
          </div>
        )}
      </section>

      {/* Actionable Reminders (below the fold) */}
      {isCurrentMonth && (
        <div className="stack" style={{ gap: 10, marginTop: 4 }}>
          {dailyReminderDue && (
            <div className="card card-compact">
              <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div className="row-wrap" style={{ gap: 8 }}>
                  <Bell size={17} style={{ color: 'var(--accent-strong)' }} />
                  <span style={{ fontSize: 13.5 }}>
                    <strong>Daily reminder:</strong> No entries logged yet today.
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => openAddEntry()}
                >
                  Add entry
                </button>
              </div>
            </div>
          )}

          {calendarAlertsTomorrow.length > 0 && (
            <div className="card card-compact">
              <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div className="row-wrap" style={{ gap: 8 }}>
                  <CalendarClock size={17} style={{ color: 'var(--accent-strong)' }} />
                  <span style={{ fontSize: 13.5 }}>
                    <strong>Due tomorrow:</strong>{' '}
                    {calendarAlertsTomorrow.length === 1
                      ? `${calendarAlertsTomorrow[0].name} (${formatINR(calendarAlertsTomorrow[0].amount, { privacy })})`
                      : `${calendarAlertsTomorrow[0].name} (${formatINR(calendarAlertsTomorrow[0].amount, { privacy })}) +${calendarAlertsTomorrow.length - 1} more`}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setRoute('calendar')}
                >
                  View
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {confirmDue && (
        <div
          className="modal-backdrop"
          onClick={(e) => e.target === e.currentTarget && setConfirmDue(null)}
        >
          <div className="modal" role="dialog" aria-modal="true">
            <div className="modal-header">
              <h2 className="modal-title">
                {confirmDue.item.kind === 'In' ? 'Confirm received' : 'Confirm amount'}:{' '}
                {confirmDue.item.name}
              </h2>
              <button
                type="button"
                className="icon-btn surface"
                aria-label="Close"
                onClick={() => setConfirmDue(null)}
              >
                <X size={20} />
              </button>
            </div>
            <form className="stack" onSubmit={handleConfirmDueSubmit}>
              <div className="field">
                <label>
                  Amount ({getCurrencySymbol()}) · usually ~
                  {formatINR(confirmDue.expected, { privacy })}
                </label>
                <input
                  className="input num"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  value={confirmAmount}
                  onChange={(e) => setConfirmAmount(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <div className="field">
                <label>Date</label>
                <input
                  className="input"
                  type="date"
                  value={confirmDate}
                  onChange={(e) => setConfirmDate(e.target.value)}
                  required
                />
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setConfirmDue(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Post to Ledger
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showSafeBreakdown && (() => {
        const investLabel =
          forecast.scheduledInvestLeft > 0 &&
          forecast.scheduledInvestLeft >= forecast.plannedInvestLeft
            ? `− Scheduled investing left${
                forecast.pendingInvestItems.length > 0
                  ? ` (${forecast.pendingInvestItems.length})`
                  : ''
              }`
            : '− Planned investing left';
        const allPending = [
          ...forecast.pendingRecurringItems.map((it) => it.name),
          ...forecast.pendingInvestItems.map((it) => it.name),
        ];
        return (
          <div
            className="modal-backdrop"
            onClick={(e) => e.target === e.currentTarget && setShowSafeBreakdown(false)}
          >
            <div className="modal" role="dialog" aria-modal="true" aria-label="Safe Spend breakdown">
              <div className="modal-header">
                <h2 className="modal-title">Safe Spend breakdown</h2>
                <button
                  type="button"
                  className="icon-btn surface"
                  aria-label="Close"
                  onClick={() => setShowSafeBreakdown(false)}
                >
                  <X size={20} />
                </button>
              </div>
              <div className="stack" style={{ gap: 10 }}>
                <div className="row-between" style={{ fontSize: 13.5 }}>
                  <span className="text-muted">Expected income</span>
                  <strong className="num">{formatINR(forecast.expectedIncome, { privacy })}</strong>
                </div>
                <div className="row-between" style={{ fontSize: 13.5 }}>
                  <span className="text-muted">− Spent so far</span>
                  <span className="num">{formatINR(forecast.currentExpense, { privacy })}</span>
                </div>
                <div className="row-between" style={{ fontSize: 13.5 }}>
                  <span className="text-muted">− Invested so far</span>
                  <span className="num">{formatINR(forecast.currentInvestment, { privacy })}</span>
                </div>
                <div className="row-between" style={{ fontSize: 13.5 }}>
                  <span className="text-muted">
                    − Scheduled bills left
                    {forecast.pendingRecurringItems.length > 0
                      ? ` (${forecast.pendingRecurringItems.length})`
                      : ''}
                  </span>
                  <span className="num">{formatINR(forecast.recurringStillDue, { privacy })}</span>
                </div>
                {forecast.plannedInvestLeft > 0 && (
                  <div className="row-between" style={{ fontSize: 13.5 }}>
                    <span className="text-muted">{investLabel}</span>
                    <span className="num">{formatINR(forecast.plannedInvestLeft, { privacy })}</span>
                  </div>
                )}
                {allPending.length > 0 && (
                  <div
                    style={{
                      fontSize: 11.5,
                      color: 'var(--muted)',
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: 'rgba(128,128,128,0.08)',
                    }}
                  >
                    Pending: {allPending.join(', ')}
                  </div>
                )}
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }} className="stack-sm">
                  <div className="row-between" style={{ fontSize: 14 }}>
                    <strong>Safe remaining</strong>
                    <strong className="num">{formatINR(forecast.safeRemaining, { privacy })}</strong>
                  </div>
                  <div className="row-between" style={{ fontSize: 13 }}>
                    <span className="text-muted">Days remaining</span>
                    <span className="num">{forecast.daysRemaining}</span>
                  </div>
                </div>
                <div
                  style={{
                    borderTop: '1px solid var(--border)',
                    paddingTop: 10,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <strong style={{ fontSize: 15 }}>
                    {forecast.safePerDay === null ? 'Safe today' : 'Daily safe limit'}
                  </strong>
                  <strong
                    className="num"
                    style={{
                      fontSize: 18,
                      color:
                        privacy
                          ? 'inherit'
                          : forecast.level === 'short'
                            ? 'var(--err)'
                            : forecast.level === 'tight'
                              ? 'var(--warn)'
                              : '#15803d',
                    }}
                  >
                    {formatINR(forecast.safePerDay ?? forecast.safeRemaining, { privacy })}
                  </strong>
                </div>
                <div className="modal-footer" style={{ paddingTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setShowSafeBreakdown(false)}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

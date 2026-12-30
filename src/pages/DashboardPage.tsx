import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  ChevronRight,
  Clock,
  Pencil,
  PiggyBank,
  Repeat,
  ShieldAlert,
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
import { addTransaction, db, ensureRefundCategory, updateSettings } from '../db';
import {
  addMonthsToMonth,
  formatCountdown,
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
import { computeLifestyleCreep } from '../lib/creep';
import { evaluatePromise, getPromisePenaltyPrefix } from '../lib/promises';
import { computeWeeklyReview } from '../lib/review';
import { exportJsonBackup } from '../lib/backup';

function bandBadgeClass(band: string): string {
  if (band === 'Exceptional' || band === 'Excellent') return 'status-chip status-chip-ok';
  if (band === 'Good') return 'status-chip status-chip-info';
  if (band === 'Fair') return 'status-chip status-chip-warn';
  if (band === 'Building') return 'status-chip status-chip-neutral';
  return 'status-chip status-chip-err';
}

function txKindClass(tx: Transaction): 'exp' | 'inc' | 'inv' {
  if (tx.type === 'Income') return 'inc';
  if (tx.type === 'Investment') return 'inv';
  return 'exp';
}

function formatActivityAmount(tx: Transaction, privacy: boolean): string {
  if (privacy) return `${getCurrencySymbol()}••••`;
  const base = formatINR(tx.amount, { decimals: tx.amount % 1 === 0 ? 2 : 2 });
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
    jarItems,
    promises,
    weeklyReviews,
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

  // Money score (Momentum) — 5-pillar transaction-driven formula (money-score-v1)
  const scoreResult = useMemo(
    () => computeMoneyScore(selectedMonth, transactions, currentMonth, today),
    [selectedMonth, transactions, currentMonth, today]
  );

  // Safe spend (live remaining-days forecast for the active month)
  const forecast = useMemo(
    () => computeCashFlowForecast(transactions, calendarItems, today),
    [transactions, calendarItems, today]
  );

  const catByName = useMemo(
    () => new Map(categories.map((c) => [c.name, c])),
    [categories]
  );

  // Scheduled items due today or overdue (tap to post to Ledger & advance schedule)
  const dueTodayItems = useMemo(
    () =>
      calendarItems
        .filter((it) => it.dueDate && it.dueDate <= today)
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

  const creep = useMemo(
    () =>
      computeLifestyleCreep(
        transactions,
        calendarItems,
        currentMonth,
        settings.creepWindowMonths,
        settings.creepIgnoredCategories
      ),
    [transactions, calendarItems, currentMonth, settings.creepWindowMonths, settings.creepIgnoredCategories]
  );

  const promiseViews = useMemo(
    () => promises.map((p) => evaluatePromise(p, transactions, currentMonth)),
    [promises, transactions, currentMonth]
  );
  const alertPromises = promiseViews.filter(
    (v) => v.unpaidMonths.length > 0 || v.currentRatio >= 0.8
  );

  const review = useMemo(
    () =>
      computeWeeklyReview(
        transactions,
        weeklyReviews,
        today,
        settings.coolingOffNudgeLimit
      ),
    [transactions, weeklyReviews, today, settings.coolingOffNudgeLimit]
  );

  const parkedJar = jarItems.filter((j) => j.decision === 'waiting');
  const readyJar = parkedJar.filter(
    (j) => Date.now() >= j.parkedAt + j.waitHours * 3600000
  );

  const daysSinceBackup = settings.lastBackupAt
    ? Math.floor((Date.now() - settings.lastBackupAt) / 86400000)
    : null;
  const showBackupBanner =
    (daysSinceBackup === null || daysSinceBackup > 30) &&
    (!settings.backupBannerDismissedAt ||
      Date.now() - settings.backupBannerDismissedAt > 7 * 86400000);

  const showCreepBanner =
    isCurrentMonth &&
    creep.enoughHistory &&
    creep.creeping.length > 0 &&
    settings.creepDismissedMonth !== currentMonth;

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

  const handlePostDueItem = async (v: CalendarItemView) => {
    const snapItem = { ...v.item };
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
            date: v.item.dueDate,
            description: v.item.name,
            amount: v.expected,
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
          ? `Posted "${v.item.name}" (${formatINR(v.expected, { privacy })}) · Next due ${formatDate(next)}`
          : `Posted "${v.item.name}" (${formatINR(v.expected, { privacy })}) · Schedule finished`,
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

  return (
    <div className="stack" style={{ gap: 14 }}>
      {/* 1. Net Cashflow Hero Card (matches screen.png) */}
      <section className="hero-cashflow-card" aria-label="Net cashflow summary">
        <div className="hero-cashflow-top">
          <div style={{ minWidth: 0 }}>
            <div className="hero-cashflow-label">Net cashflow</div>
            <div
              className="hero-cashflow-value"
              style={selectedTotal.balance < 0 && !privacy ? { color: 'var(--err)' } : undefined}
            >
              {formatINR(selectedTotal.balance, { decimals: 2, privacy })}
            </div>
          </div>

          <div className="hero-pills-wrap">
            {savedPct !== null && (
              <span
                className={`status-chip ${
                  savedPct >= 0 ? 'status-chip-ok' : 'status-chip-err'
                }`}
              >
                <PiggyBank size={12} strokeWidth={2.2} />
                {privacy ? '••%' : `${savedPct.toFixed(1)}%`} saved
              </span>
            )}
            {momDeltaPct !== null && (
              <span
                className={`status-chip ${
                  momDeltaPct > 0
                    ? 'status-chip-neutral'
                    : momDeltaPct < 0
                      ? 'status-chip-err'
                      : 'status-chip-neutral'
                }`}
              >
                {momDeltaPct < 0 ? (
                  <TrendingDown size={12} strokeWidth={2.2} />
                ) : (
                  <TrendingUp size={12} strokeWidth={2.2} />
                )}
                {privacy
                  ? '••%'
                  : `${momDeltaPct >= 0 ? '+' : ''}${Math.min(999, Math.max(-999, momDeltaPct)).toFixed(1)}%`}{' '}
                vs last month
              </span>
            )}
          </div>
        </div>

        <div className="flow-tiles-3">
          <div className="flow-tile flow-tile-in">
            <div className="flow-tile-head">
              <span className="flow-dot flow-dot-in" />
              <span>Income</span>
            </div>
            <div className="flow-tile-val">
              {formatINR(selectedTotal.income, { privacy })}
            </div>
          </div>

          <div className="flow-tile flow-tile-exp">
            <div className="flow-tile-head">
              <span className="flow-dot flow-dot-exp" />
              <span>Expense</span>
            </div>
            <div className="flow-tile-val">
              {formatINR(selectedTotal.expense, { privacy })}
            </div>
          </div>

          <div className="flow-tile flow-tile-inv">
            <div className="flow-tile-head">
              <span className="flow-dot flow-dot-inv" />
              <span>Invested</span>
            </div>
            <div className="flow-tile-val">
              {formatINR(selectedTotal.investment, { privacy })}
            </div>
          </div>
        </div>

        {isCurrentMonth && (
          <div className="hero-safe-spend" aria-label="Safe spend">
            <div className="hero-safe-left">
              <div className="hero-safe-icon" aria-hidden="true">
                <Wallet size={16} strokeWidth={2.2} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="hero-safe-label">Safe spend</div>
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
                            : 'var(--ok)',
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
            </div>
          </div>
        )}
      </section>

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
              <span className="due-today-hint">Tap to post</span>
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
                  onClick={() => handlePostDueItem(v)}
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
          <p style={{ fontSize: 13.5 }}>
            <strong>{pendingCheckIns[0].description}</strong> ·{' '}
            <span className="num">{formatINR(pendingCheckIns[0].amount, { privacy })}</span>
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
              onClick={() => handleVerdict(pendingCheckIns[0].id, 'Meh')}
            >
              Meh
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

      {/* 2. Money score (Momentum) Card */}
      <section className="momentum-card" aria-label="Money score (Momentum)">
        <div className="momentum-head">
          <h2 className="momentum-title">Money score</h2>
          <span className={bandBadgeClass(scoreResult.band)}>{scoreResult.band}</span>
        </div>

        <div className="momentum-score-row">
          <span className="momentum-score-num">
            {scoreResult.insufficientData ? '—' : scoreResult.total}
          </span>
          <span className="momentum-score-denom">/100</span>
        </div>

        <div className="momentum-divider" />

        <div className="momentum-foot">
          <span className="momentum-sub">
            {scoreResult.insufficientData
              ? 'Building your score'
              : `Momentum${scoreResult.provisional ? ' · Provisional' : ''}`}
          </span>
          <button
            type="button"
            className="momentum-link"
            onClick={() => setRoute('monthly-score')}
          >
            How it&apos;s calculated
            <ChevronRight size={15} strokeWidth={2.4} />
          </button>
        </div>
      </section>

      {/* Lifestyle creep & Cooling-off jar (above Recent activity) */}
      {isCurrentMonth && (showCreepBanner || parkedJar.length > 0) && (
        <div className="stack" style={{ gap: 10 }}>
          {showCreepBanner && (
            <div className="banner banner-warn">
              <div className="row-wrap">
                <AlertTriangle size={16} />
                <span>
                  Lifestyle creep: <strong>{creep.creeping[0].categoryName}</strong> adding{' '}
                  {formatINR(creep.totalExtraPerMonth, { privacy })}/mo.
                </span>
              </div>
              <div className="row-wrap">
                <button className="btn btn-sm" onClick={() => setRoute('insights')}>
                  See all
                </button>
                <button
                  className="icon-btn surface"
                  aria-label="Dismiss lifestyle creep alert"
                  onClick={() => updateSettings({ creepDismissedMonth: currentMonth })}
                >
                  <X size={16} />
                </button>
              </div>
            </div>
          )}

          {parkedJar.length > 0 && (
            <div className="card card-compact">
              <div className="row-between" style={{ flexWrap: 'wrap' }}>
                <div className="row-wrap">
                  <Clock size={17} className="text-info" />
                  <div>
                    <div className="card-title" style={{ fontSize: 14 }}>
                      Cooling-off jar: {parkedJar.length} parked
                    </div>
                    <div className="card-desc">
                      {readyJar[0]
                        ? `"${readyJar[0].item}" (${formatINR(readyJar[0].amount, { privacy })}) ready to decide`
                        : `${parkedJar[0].item} · ${formatCountdown(parkedJar[0].parkedAt + parkedJar[0].waitHours * 3600000 - Date.now())}`}
                    </div>
                  </div>
                </div>
                <button className="btn btn-sm" onClick={() => setRoute('cooling-off')}>
                  Open
                </button>
              </div>
            </div>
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
                        {(['Worth it', 'Meh', 'Regret'] as const).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            className={`verdict-capsule ${
                              opt === 'Worth it'
                                ? 'verdict-worth'
                                : opt === 'Meh'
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
                            : tx.verdict === 'Meh'
                              ? 'verdict-meh'
                              : 'verdict-regret'
                        }`}
                        title="Tap to change verdict"
                        onClick={() => {
                          if (kind === 'exp') setRatingTxId(tx.id);
                        }}
                      >
                        {tx.verdict}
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
          {review.showDashboardCard && (
            <div className="card card-compact" style={{ borderColor: 'var(--accent)' }}>
              <div className="row-between" style={{ flexWrap: 'wrap' }}>
                <div>
                  <div className="card-title">60-second weekly review ready</div>
                  <div className="card-desc">
                    {formatDateShort(review.weekStart)} – {formatDateShort(review.weekEnd)}
                    {review.reviewStreak > 0 ? ` · ${review.reviewStreak} weeks in a row` : ''}
                  </div>
                </div>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => setRoute('weekly-review')}
                >
                  Start review
                </button>
              </div>
            </div>
          )}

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

          {alertPromises.length > 0 && (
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

          {showBackupBanner && (
            <div className="banner banner-warn">
              <div className="row-wrap">
                <ShieldAlert size={16} />
                <span>
                  {daysSinceBackup === null
                    ? 'No backup saved yet.'
                    : `Last backup ${daysSinceBackup}d ago.`}
                </span>
              </div>
              <div className="row-wrap">
                <button
                  className="btn btn-sm btn-primary"
                  onClick={async () => {
                    const fn = await exportJsonBackup();
                    pushToast({ text: `Saved ${fn}`, tone: 'ok' });
                  }}
                >
                  Back up
                </button>
                <button
                  className="icon-btn surface"
                  aria-label="Dismiss backup reminder"
                  onClick={() => updateSettings({ backupBannerDismissedAt: Date.now() })}
                >
                  <X size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

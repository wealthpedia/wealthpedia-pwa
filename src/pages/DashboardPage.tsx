import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Droplets,
  Flame,
  Plus,
  Repeat,
  ShieldAlert,
  Table2,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AppData } from './types';
import { useUIStore } from '../store/uiStore';
import { addTransaction, db, updateSettings } from '../db';
import {
  formatCountdown,
  formatDateShort,
  formatINR,
  formatINRShort,
  formatMonth,
  formatMonthShort,
  round2,
} from '../lib/format';
import { computeMonthlyTotals } from '../lib/ledger';
import { computeAllSnapshots } from '../lib/networth';
import { computeHealthScore } from '../lib/health';
import { computeCashFlowForecast, computeSpendingAlerts } from '../lib/forecast';
import {
  computeFutureValue,
  formatFutureValueTag,
  formatLifeHours,
  getPendingCheckInItems,
} from '../lib/worth';
import { computeStreaks } from '../lib/streaks';
import { computeRoundUpHistory } from '../lib/roundup';
import {
  evaluateCalendarItem,
  getCalendarSummaryForMonth,
  nextDueDate,
} from '../lib/calendar';
import { computeSmallLeaks } from '../lib/leaks';
import { computeLifestyleCreep } from '../lib/creep';
import { evaluatePromise, getPromisePenaltyPrefix } from '../lib/promises';
import { computeWeeklyReview } from '../lib/review';
import { exportJsonBackup } from '../lib/backup';
import { ScoreRing } from '../components/ScoreRing';

export function DashboardPage({ data }: { data: AppData }) {
  const {
    today,
    currentMonth,
    windowMonths,
    transactions,
    netWorthSnapshots,
    calendarItems,
    healthProfile,
    jarItems,
    promises,
    streakCheckIns,
    weeklyReviews,
    settings,
    hourlyRate,
    yearsToRetirement,
    retireYear,
    retirementPlan,
  } = data;

  const {
    selectedMonth,
    setSelectedMonth,
    setRoute,
    openAddEntry,
    skippedCheckInIds,
    skipCheckIn,
    pushToast,
  } = useUIStore();

  const privacy = settings.privacyMode;
  const isCurrentMonth = selectedMonth === currentMonth;
  const [showMonthlyTable, setShowMonthlyTable] = useState(false);
  const [showNwTable, setShowNwTable] = useState(false);

  const monthlyTotals = useMemo(
    () =>
      computeMonthlyTotals(
        transactions,
        windowMonths[0],
        windowMonths[windowMonths.length - 1]
      ),
    [transactions, windowMonths]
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

  const nwComputed = useMemo(
    () => computeAllSnapshots(netWorthSnapshots),
    [netWorthSnapshots]
  );
  const latestNw = nwComputed[nwComputed.length - 1] ?? null;

  const health = useMemo(
    () =>
      computeHealthScore(
        healthProfile,
        latestNw?.snapshot ?? null,
        transactions,
        currentMonth
      ),
    [healthProfile, latestNw, transactions, currentMonth]
  );

  const forecast = useMemo(
    () => computeCashFlowForecast(transactions, calendarItems, today),
    [transactions, calendarItems, today]
  );

  const alerts = useMemo(
    () => computeSpendingAlerts(transactions, selectedMonth, windowMonths),
    [transactions, selectedMonth, windowMonths]
  );

  const pendingCheckIns = useMemo(
    () =>
      getPendingCheckInItems(transactions, today).filter(
        (tx) => !skippedCheckInIds.includes(tx.id)
      ),
    [transactions, today, skippedCheckInIds]
  );

  const streaks = useMemo(
    () =>
      computeStreaks(
        transactions,
        calendarItems,
        streakCheckIns,
        settings.dailyLine,
        today
      ),
    [transactions, calendarItems, streakCheckIns, settings.dailyLine, today]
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

  const calViews = useMemo(
    () =>
      calendarItems
        .map((it) => evaluateCalendarItem(it, transactions, today))
        .sort((a, b) => a.item.dueDate.localeCompare(b.item.dueDate)),
    [calendarItems, transactions, today]
  );
  const calSummary = useMemo(
    () => getCalendarSummaryForMonth(calViews, currentMonth),
    [calViews, currentMonth]
  );

  const leaks = useMemo(
    () =>
      computeSmallLeaks(
        transactions,
        today,
        settings.leaksThreshold,
        settings.leaksIgnoredCategories
      ),
    [transactions, today, settings.leaksThreshold, settings.leaksIgnoredCategories]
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

  const topCategories = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.date.slice(0, 7) !== selectedMonth || tx.type !== 'Expense') continue;
      map.set(tx.categoryName, (map.get(tx.categoryName) ?? 0) + tx.amount);
    }
    return [...map.entries()]
      .map(([name, amount]) => ({ name, amount: round2(amount) }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6);
  }, [transactions, selectedMonth]);

  const recentEntries = useMemo(
    () =>
      transactions
        .filter((tx) => tx.date.slice(0, 7) === selectedMonth)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
        .slice(0, 8),
    [transactions, selectedMonth]
  );

  // Backup reminder (>30 days)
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

  const dueSoonCal = calViews.filter((v) => v.days <= 7).slice(0, 5);
  const nextCal = calViews.find((v) => v.days > 7) ?? null;

  const showSmallLeaksCard =
    leaks.dashboardMonth.count > 0 || leaks.avgTotal > 0;

  const handleVerdict = async (txId: string, verdict: 'Worth it' | 'Meh' | 'Regret') => {
    await db.transactions.update(txId, { verdict, updatedAt: Date.now() });
    pushToast({ text: `Marked "${verdict}"`, tone: 'ok' });
  };

  const handleConfirmLooksPaid = async (item: typeof calendarItems[number]) => {
    const next = nextDueDate(item);
    if (!next) {
      await db.calendarItems.delete(item.id);
    } else {
      await db.calendarItems.update(item.id, { dueDate: next, updatedAt: Date.now() });
    }
    pushToast({ text: `Confirmed "${item.name}". Moved to next due date.`, tone: 'ok' });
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
    const fv = formatINRShort(
      computeFutureValue(p.penalty, retirementPlan.preRetirementReturn, yearsToRetirement),
      privacy
    );
    pushToast({
      text: `Promise kept. ${formatINR(p.penalty, { privacy })} logged into ${p.investInCategory}. Future you gets ${fv} by ${retireYear}.`,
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

  const expPctIncome =
    selectedTotal.income > 0
      ? Math.round((selectedTotal.expense / selectedTotal.income) * 100)
      : 0;

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">
            {formatMonth(selectedMonth)} · Everything derived live from your local ledger
          </p>
        </div>
        <div className="header-actions">
          <label className="sr-only" htmlFor="dash-month">
            Select month
          </label>
          <select
            id="dash-month"
            className="select"
            style={{ width: 'auto', minWidth: 165 }}
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
          >
            {[...windowMonths].reverse().map((m) => (
              <option key={m} value={m}>
                {formatMonth(m)}
                {m === currentMonth ? ' (Current)' : ''}
              </option>
            ))}
          </select>
          <button className="btn btn-primary" onClick={() => openAddEntry()}>
            <Plus size={16} /> Add entry
          </button>
        </div>
      </div>

      {showBackupBanner && (
        <div className="banner banner-warn">
          <div className="row-wrap">
            <ShieldAlert size={17} />
            <span>
              {daysSinceBackup === null
                ? 'No backup saved yet. Back up now to keep your offline data safe.'
                : `Last backup ${daysSinceBackup} days ago. Back up now.`}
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
              Back up now
            </button>
            <button
              className="icon-btn surface"
              aria-label="Dismiss backup reminder"
              onClick={() => updateSettings({ backupBannerDismissedAt: Date.now() })}
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {/* 5 Summary Cards */}
      <section className="kpi-grid-5" aria-label="Monthly summary">
        <button
          className="card card-compact"
          style={{ textAlign: 'left', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12 }}
          onClick={() => setRoute('health-score')}
        >
          <ScoreRing value={health.total} size={52} strokeWidth={5} label="Financial health" />
          <div style={{ minWidth: 0 }}>
            <div className="kpi-label">Financial health</div>
            <div style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>{health.rating}</div>
            <div className="kpi-meta" style={{ marginTop: 2 }}>{health.total} / 100</div>
          </div>
        </button>

        <button
          className="card card-compact"
          style={{ textAlign: 'left', cursor: 'pointer' }}
          onClick={() => setRoute('net-worth')}
        >
          <div className="kpi-label">Net worth</div>
          <div className="kpi-value">
            {latestNw ? formatINRShort(latestNw.netWorth, privacy) : '—'}
          </div>
          <div
            className={`kpi-meta ${
              latestNw?.change !== null && latestNw?.change !== undefined
                ? latestNw.change >= 0
                  ? 'text-ok'
                  : 'text-err'
                : ''
            }`}
          >
            {latestNw?.change !== null && latestNw?.change !== undefined
              ? `${latestNw.change >= 0 ? '▲' : '▼'} ${formatINRShort(Math.abs(latestNw.change), privacy)} vs prev`
              : 'Add snapshot'}
          </div>
        </button>

        <div className="card card-compact">
          <div className="kpi-label">Income</div>
          <div className="kpi-value text-ok">
            {formatINR(selectedTotal.income, { privacy })}
          </div>
          <div className="kpi-meta">{formatMonthShort(selectedMonth)}</div>
        </div>

        <div className="card card-compact">
          <div className="kpi-label">Expenses</div>
          <div className="kpi-value">{formatINR(selectedTotal.expense, { privacy })}</div>
          <div className="kpi-meta">{expPctIncome}% of income</div>
        </div>

        <div className="card card-compact">
          <div className="kpi-label">Balance</div>
          <div
            className={`kpi-value ${
              selectedTotal.balance >= 0 ? 'text-ok' : 'text-err'
            }`}
          >
            {formatINR(selectedTotal.balance, { privacy, signed: true })}
          </div>
          <div className="kpi-meta">
            after {formatINRShort(selectedTotal.investment, privacy)} invested
          </div>
        </div>
      </section>

      {/* Current-month behavioral cards */}
      {isCurrentMonth && (
        <div className="stack" style={{ gap: 14 }}>
          {review.showDashboardCard && (
            <div className="card" style={{ borderColor: 'var(--accent)' }}>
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

          {parkedJar.length > 0 && (
            <div className="card card-compact">
              <div className="row-between" style={{ flexWrap: 'wrap' }}>
                <div className="row-wrap">
                  <Clock size={18} className="text-info" />
                  <div>
                    <div className="card-title">
                      Cooling-off jar: {parkedJar.length} parked · {readyJar.length} ready to decide
                    </div>
                    <div className="card-desc">
                      {readyJar[0]
                        ? `"${readyJar[0].item}" (${formatINR(readyJar[0].amount, { privacy })}) is ready — still want it?`
                        : `${parkedJar[0].item} · ${formatCountdown(parkedJar[0].parkedAt + parkedJar[0].waitHours * 3600000 - Date.now())}`}
                    </div>
                  </div>
                </div>
                <button className="btn btn-sm" onClick={() => setRoute('cooling-off')}>
                  {readyJar.length > 0 ? 'Decide now' : 'Open jar'}
                </button>
              </div>
            </div>
          )}

          {showCreepBanner && (
            <div className="banner banner-warn">
              <div className="row-wrap">
                <AlertTriangle size={17} />
                <span>
                  Lifestyle creep: <strong>{creep.creeping[0].categoryName}</strong> grew{' '}
                  {creep.creeping[0].isNew
                    ? `new (${formatINR(creep.creeping[0].recentAvg, { privacy })}/mo)`
                    : `+${Math.round((creep.creeping[0].growth ?? 0) * 100)}%`}{' '}
                  while income grew{' '}
                  {creep.incomeGrowth !== null
                    ? `${creep.incomeGrowth >= 0 ? '+' : ''}${Math.round(creep.incomeGrowth * 100)}%`
                    : '0%'}
                  . {creep.creeping.length === 1
                    ? `That's ${formatINR(creep.totalExtraPerMonth, { privacy })} more a month.`
                    : `${creep.creeping.length} categories are creeping, adding ${formatINR(creep.totalExtraPerMonth, { privacy })} a month.`}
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
                      {pv.promise.watchedCategory}: broken in {pv.unpaidMonths.map(formatMonthShort).join(', ')} — owe{' '}
                      <strong>
                        {formatINR(pv.unpaidMonths.length * pv.promise.penalty, { privacy })}
                      </strong>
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
                    {pv.promise.watchedCategory}: Only{' '}
                    <strong>{formatINR(pv.currentLeft, { privacy })}</strong> left before you owe{' '}
                    {formatINR(pv.promise.penalty, { privacy })} to {pv.promise.investInCategory}.
                  </div>
                )
              )}
            </div>
          )}

          {pendingCheckIns.length > 0 && (
            <div className="card">
              <div className="card-header">
                <div>
                  <div className="card-title">Worth it? check-in</div>
                  <div className="card-desc">{pendingCheckIns.length} waiting</div>
                </div>
              </div>
              <p style={{ fontSize: 14.5, marginBottom: 14 }}>
                <strong>{pendingCheckIns[0].description}</strong> ·{' '}
                <span className="num">{formatINR(pendingCheckIns[0].amount, { privacy })}</span> (
                {pendingCheckIns[0].categoryName}, {formatDateShort(pendingCheckIns[0].date)}). That
                was <strong>{formatLifeHours(pendingCheckIns[0].amount, hourlyRate)}</strong> of your
                work. Was it worth it?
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
                  Skip for now
                </button>
              </div>
            </div>
          )}

          {/* Streak + Round Up side by side */}
          <div className="grid-2">
            <div className="card">
              <div className="card-header">
                <div className="row-wrap">
                  <Flame size={20} className="text-warn" />
                  <div>
                    <div className="card-title">Daily streak</div>
                    <div className="card-desc">
                      Freezes: {streaks.freezesHeld}/2 · Best: {streaks.bestStreak} days
                    </div>
                  </div>
                </div>
                <button className="btn btn-sm btn-ghost" onClick={() => setRoute('streaks')}>
                  Details
                </button>
              </div>
              <div className="kpi-value lg">{streaks.currentStreak} days</div>
              <div style={{ marginTop: 10 }}>
                <div className="row-between" style={{ fontSize: 13, marginBottom: 5 }}>
                  <span>
                    {streaks.todayLine <= 0
                      ? 'Set a daily line or log 3 months to start'
                      : streaks.todaySpent <= streaks.todayLine
                        ? `${formatINR(streaks.todayLine - streaks.todaySpent, { privacy })} left for today`
                        : `${formatINR(streaks.todaySpent - streaks.todayLine, { privacy })} over today's line${streaks.freezesHeld > 0 ? ', a freeze will cover it' : ''}`}
                  </span>
                  <span className="num text-muted">
                    {formatINR(streaks.todaySpent, { privacy })} / {formatINR(streaks.todayLine, { privacy })}
                  </span>
                </div>
                <div className="meter-track">
                  <div
                    className={`meter-fill ${
                      streaks.todaySpent <= streaks.todayLine ? 'ok' : 'warn'
                    }`}
                    style={{
                      width: `${Math.min(
                        100,
                        streaks.todayLine > 0 ? (streaks.todaySpent / streaks.todayLine) * 100 : 0
                      )}%`,
                    }}
                  />
                </div>
              </div>
              <div className="kpi-meta" style={{ marginTop: 10 }}>
                {streaks.currentStreak > 0
                  ? `${formatINR(streaks.moneyKept, { privacy })} kept · ${Math.max(0, streaks.bestStreak - streaks.currentStreak + 1)} days to beat best`
                  : streaks.avgEndedStreak > 0
                    ? `Fresh start: your average streak is ${streaks.avgEndedStreak} days`
                    : 'Stay under your daily spending line to build momentum.'}
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <div className="row-wrap">
                  <Repeat size={19} className="text-info" />
                  <div>
                    <div className="card-title">Round Up</div>
                    <div className="card-desc">
                      {settings.roundUpEnabled
                        ? `Nearest ₹${settings.roundUpStep} · ${settings.roundUpBoost}× → ${settings.roundUpCategory}`
                        : 'Automatic spare-change investing'}
                    </div>
                  </div>
                </div>
                <button className="btn btn-sm btn-ghost" onClick={() => setRoute('round-up')}>
                  Open
                </button>
              </div>
              {!settings.roundUpEnabled ? (
                <>
                  <div className="kpi-value lg">
                    {formatINR(roundUp.previewMonthlyAvg, { privacy })}
                    <span className="text-muted" style={{ fontSize: 14, fontWeight: 500 }}> / mo</span>
                  </div>
                  <div className="kpi-meta">
                    Over the last 3 months that would have been about{' '}
                    {formatINR(roundUp.previewMonthlyAvg, { privacy })} a month (
                    {formatINRShort(
                      computeFutureValue(
                        roundUp.previewMonthlyAvg * 12,
                        retirementPlan.preRetirementReturn,
                        yearsToRetirement
                      ),
                      privacy
                    )}{' '}
                    by {retireYear} from a year).
                  </div>
                </>
              ) : (
                <>
                  <div className="kpi-value lg">
                    {formatINR(roundUp.current.boosted, { privacy })}
                  </div>
                  <div className="kpi-meta">
                    {roundUp.current.count} round-ups this month · biggest{' '}
                    {formatINR(roundUp.current.biggestSpare, { privacy })} ·{' '}
                    {formatLifeHours(roundUp.current.boosted, hourlyRate)} of work
                  </div>
                  {roundUp.readyToSweep.length > 0 && (
                    <div className="row-wrap" style={{ marginTop: 10 }}>
                      <button
                        className="btn btn-sm btn-primary"
                        onClick={() =>
                          handleSweepRoundUp(
                            roundUp.readyToSweep[0].month,
                            roundUp.readyToSweep[0].boosted
                          )
                        }
                      >
                        Sweep {formatINR(roundUp.readyToSweep[0].boosted, { privacy })} (
                        {formatMonthShort(roundUp.readyToSweep[0].month)})
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Money calendar + Small leaks side by side */}
          <div className="grid-2">
            <div className={`card ${!showSmallLeaksCard ? 'span-2' : ''}`}>
              <div className="card-header">
                <div className="row-wrap">
                  <CalendarClock size={19} className="text-accent" />
                  <div>
                    <div className="card-title">Money calendar</div>
                    <div className="card-desc">
                      Still due this month: {formatINR(calSummary.stillInThisMonth, { privacy })} in ·{' '}
                      {formatINR(calSummary.stillOutThisMonth, { privacy })} out
                    </div>
                  </div>
                </div>
                <button className="btn btn-sm btn-ghost" onClick={() => setRoute('calendar')}>
                  View all
                </button>
              </div>
              {calViews.length === 0 ? (
                <div className="empty-state" style={{ padding: '14px 0' }}>
                  <span>Track salary, rent, EMIs, SIPs and annual bills in one place.</span>
                  <button className="btn btn-sm" onClick={() => setRoute('calendar')}>
                    Add your first item
                  </button>
                </div>
              ) : dueSoonCal.length > 0 ? (
                <div>
                  {dueSoonCal.map((v) => (
                    <div key={v.item.id} className="list-row">
                      <div className="row-main">
                        <div className="row-title">
                          {v.item.kind === 'In' ? (
                            <ArrowDownLeft size={14} className="text-ok" style={{ verticalAlign: -2 }} />
                          ) : (
                            <ArrowUpRight size={14} className="text-err" style={{ verticalAlign: -2 }} />
                          )}{' '}
                          {v.item.name}
                        </div>
                        <div className="row-sub">
                          <span className={v.status === 'overdue' ? 'text-err' : 'text-warn'}>
                            {v.countdownLabel}
                          </span>{' '}
                          · {formatINR(v.expected, { privacy })}
                        </div>
                      </div>
                      {v.looksPaidTx ? (
                        <button
                          className="btn btn-sm"
                          onClick={() => handleConfirmLooksPaid(v.item)}
                        >
                          <CheckCircle2 size={14} /> Confirm
                        </button>
                      ) : (
                        <button className="btn btn-sm" onClick={() => setRoute('calendar')}>
                          {v.item.kind === 'In' ? 'Received' : 'Mark paid'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted" style={{ fontSize: 13.5 }}>
                  Nothing due in the next 7 days.
                  {nextCal
                    ? ` Next: ${nextCal.item.name} (${formatINR(nextCal.expected, { privacy })}) in ${nextCal.days} days.`
                    : ''}
                </p>
              )}
            </div>

            {showSmallLeaksCard && (
              <div className="card">
                <div className="card-header">
                  <div className="row-wrap">
                    <Droplets size={19} className="text-err" />
                    <div>
                      <div className="card-title">Small leaks</div>
                      <div className="card-desc">
                        Spends ≤ ₹{settings.leaksThreshold} · {formatMonth(leaks.dashboardMonth.month)}
                      </div>
                    </div>
                  </div>
                  <button className="btn btn-sm btn-ghost" onClick={() => setRoute('small-leaks')}>
                    See breakdown
                  </button>
                </div>
                <div className="kpi-value lg">
                  {formatINR(leaks.dashboardMonth.total, { privacy })}
                  <span className="text-muted" style={{ fontSize: 14, fontWeight: 500 }}>
                    {' '}({leaks.dashboardMonth.count} spends)
                  </span>
                </div>
                {leaks.dashboardMonth.biggerThan && (
                  <p style={{ fontSize: 13.5, marginTop: 6 }}>
                    That&apos;s more than your whole{' '}
                    <strong>{leaks.dashboardMonth.biggerThan.categoryName}</strong> (
                    {formatINR(leaks.dashboardMonth.biggerThan.total, { privacy })}).
                  </p>
                )}
                <div className="kpi-meta" style={{ marginTop: 8 }}>
                  At this rate: <strong>{formatINRShort(leaks.yearlyCost, privacy)}</strong> a year ·{' '}
                  {formatLifeHours(leaks.yearlyCost, hourlyRate)} of work · worth{' '}
                  {formatINRShort(
                    computeFutureValue(leaks.yearlyCost, retirementPlan.preRetirementReturn, yearsToRetirement),
                    privacy
                  )}{' '}
                  by {retireYear}
                </div>
              </div>
            )}
          </div>

          {/* Cash-flow forecast */}
          <div className="card">
            <div className="card-header">
              <div>
                <div className="card-title">Cash-flow forecast</div>
                <div className="card-desc">Expected month-end position for {formatMonth(currentMonth)}</div>
              </div>
              <span
                className={`badge ${
                  forecast.level === 'ok'
                    ? 'badge-ok'
                    : forecast.level === 'tight'
                      ? 'badge-warn'
                      : 'badge-err'
                }`}
              >
                {forecast.level === 'ok' ? 'On track' : forecast.level === 'tight' ? 'Tight month' : 'Projected short'}
              </span>
            </div>
            <div
              className={`banner ${
                forecast.level === 'ok'
                  ? 'banner-ok'
                  : forecast.level === 'tight'
                    ? 'banner-warn'
                    : 'banner-err'
              }`}
              role={forecast.level === 'ok' ? undefined : 'alert'}
              style={{ marginBottom: 14 }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>
                  {forecast.level === 'ok'
                    ? `On track to finish ${formatMonth(currentMonth)} with about ${formatINR(forecast.projectedBalance, { privacy })} to spare`
                    : forecast.level === 'tight'
                      ? `Tight month: about ${formatINR(forecast.projectedBalance, { privacy })} left at month end`
                      : `You're on track to run short by ${formatINR(Math.abs(forecast.projectedBalance), { privacy })} this month`}
                </div>
                {forecast.safePerDay !== null && (
                  <div style={{ fontSize: 13.5, marginTop: 3 }}>
                    Safe to spend: about <strong>{formatINR(forecast.safePerDay, { privacy })}</strong> a day
                    after recurring payments and your usual investing.
                  </div>
                )}
              </div>
            </div>
            <div className="kpi-grid-3" style={{ marginBottom: 14 }}>
              <div className="card card-compact" style={{ background: 'var(--surface-2)' }}>
                <div className="kpi-label">Income</div>
                <div style={{ fontWeight: 700, fontSize: 16 }} className="num">
                  {formatINR(forecast.currentIncome, { privacy })} → {formatINR(forecast.expectedIncome, { privacy })}
                </div>
              </div>
              <div className="card card-compact" style={{ background: 'var(--surface-2)' }}>
                <div className="kpi-label">Spending</div>
                <div style={{ fontWeight: 700, fontSize: 16 }} className="num">
                  {formatINR(forecast.currentExpense, { privacy })} → {formatINR(forecast.expectedSpend, { privacy })}
                </div>
                <div className="kpi-meta">
                  Recurring due: {formatINR(forecast.recurringStillDue, { privacy })}
                </div>
              </div>
              <div className="card card-compact" style={{ background: 'var(--surface-2)' }}>
                <div className="kpi-label">Investing</div>
                <div style={{ fontWeight: 700, fontSize: 16 }} className="num">
                  {formatINR(forecast.currentInvestment, { privacy })} → {formatINR(forecast.expectedInvest, { privacy })}
                </div>
              </div>
            </div>
            <div style={{ width: '100%', height: 210 }}>
              <ResponsiveContainer>
                <LineChart data={forecast.dailySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
                  <YAxis
                    tickFormatter={(v) => formatINRShort(Number(v), privacy)}
                    tick={{ fontSize: 11, fill: 'var(--muted)' }}
                    width={62}
                  />
                  <Tooltip
                    formatter={(v) => formatINR(Number(v), { privacy })}
                    labelFormatter={(d) => `Day ${d}`}
                    contentStyle={{
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                      borderRadius: 10,
                    }}
                  />
                  <Line type="monotone" dataKey="actual" name="Actual" stroke="var(--accent)" strokeWidth={2.5} dot={false} connectNulls={false} />
                  <Line type="monotone" dataKey="projected" name="Projected" stroke="var(--warn)" strokeWidth={2} strokeDasharray="5 5" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Two main charts */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <div>
              <div className="card-title">Income vs expenses</div>
              <div className="card-desc">13-month rolling view</div>
            </div>
            <button className="btn btn-sm btn-ghost" onClick={() => setShowMonthlyTable((v) => !v)}>
              <Table2 size={14} /> {showMonthlyTable ? 'Hide table' : 'Show figures'}
            </button>
          </div>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={monthlyTotals.map((m) => ({ ...m, label: formatMonthShort(m.month) }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
                <YAxis
                  tickFormatter={(v) => formatINRShort(Number(v), privacy)}
                  tick={{ fontSize: 11, fill: 'var(--muted)' }}
                  width={58}
                />
                <Tooltip
                  formatter={(v) => formatINR(Number(v), { privacy })}
                  contentStyle={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                  }}
                />
                <Bar dataKey="income" name="Income" fill="#006E2D" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expense" name="Expenses" fill="#BF0715" radius={[4, 4, 0, 0]} />
                <Bar dataKey="investment" name="Invested" fill="#0053DB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {showMonthlyTable && (
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th className="right">Income</th>
                    <th className="right">Expenses</th>
                    <th className="right">Invested</th>
                  </tr>
                </thead>
                <tbody>
                  {[...monthlyTotals].reverse().map((m) => (
                    <tr key={m.month}>
                      <td>{formatMonthShort(m.month)}</td>
                      <td className="right num text-ok">{formatINR(m.income, { privacy })}</td>
                      <td className="right num">{formatINR(m.expense, { privacy })}</td>
                      <td className="right num text-info">{formatINR(m.investment, { privacy })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <div className="card-title">Net worth</div>
              <div className="card-desc">Last 13 snapshots</div>
            </div>
            <button className="btn btn-sm btn-ghost" onClick={() => setShowNwTable((v) => !v)}>
              <Table2 size={14} /> {showNwTable ? 'Hide table' : 'Show figures'}
            </button>
          </div>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <AreaChart
                data={nwComputed.slice(-13).map((s) => ({
                  label: formatDateShort(s.snapshot.date),
                  netWorth: s.netWorth,
                }))}
              >
                <defs>
                  <linearGradient id="nwGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#006685" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#006685" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
                <YAxis
                  tickFormatter={(v) => formatINRShort(Number(v), privacy)}
                  tick={{ fontSize: 11, fill: 'var(--muted)' }}
                  width={62}
                />
                <Tooltip
                  formatter={(v) => formatINR(Number(v), { privacy })}
                  contentStyle={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="netWorth"
                  name="Net worth"
                  stroke="#006685"
                  strokeWidth={2.5}
                  fill="url(#nwGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          {showNwTable && (
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th className="right">Net worth</th>
                    <th className="right">Change</th>
                  </tr>
                </thead>
                <tbody>
                  {[...nwComputed].slice(-13).reverse().map((s) => (
                    <tr key={s.snapshot.id}>
                      <td>{formatDateShort(s.snapshot.date)}</td>
                      <td className="right num">{formatINR(s.netWorth, { privacy })}</td>
                      <td
                        className={`right num ${
                          (s.change ?? 0) >= 0 ? 'text-ok' : 'text-err'
                        }`}
                      >
                        {s.change !== null ? formatINR(s.change, { privacy, signed: true }) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Top Spending + Alerts */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <div className="card-title">Top spending · {formatMonthShort(selectedMonth)}</div>
          </div>
          {topCategories.length === 0 ? (
            <p className="text-muted">No expenses logged for this month.</p>
          ) : (
            <div className="stack">
              {topCategories.map((c) => {
                const maxAmt = topCategories[0].amount || 1;
                return (
                  <div key={c.name} className="stack-sm">
                    <div className="row-between" style={{ fontSize: 13.5 }}>
                      <span>{c.name}</span>
                      <strong className="num">{formatINR(c.amount, { privacy })}</strong>
                    </div>
                    <div className="meter-track">
                      <div
                        className="meter-fill"
                        style={{ width: `${(c.amount / maxAmt) * 100}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div className="card-title">Spending alerts</div>
          </div>
          {alerts.length === 0 ? (
            <p className="text-muted" style={{ fontSize: 13.5 }}>
              No unusual category spikes this month.
            </p>
          ) : (
            <div>
              {alerts.map((a) => (
                <div key={a.categoryName} className="list-row">
                  <div className="row-main">
                    <div className="row-title">{a.categoryName}</div>
                    <div className="row-sub">
                      {formatINR(a.amount, { privacy })}, usually{' '}
                      {formatINR(a.usual, { privacy })}
                      {a.ratio ? ` (${a.ratio.toFixed(1)}×)` : ' (new)'}
                    </div>
                  </div>
                  <span className="badge badge-warn">
                    +{formatINRShort(a.diff, privacy)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent entries */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">Recent entries · {formatMonthShort(selectedMonth)}</div>
          <button className="btn btn-sm btn-ghost" onClick={() => setRoute('ledger')}>
            Open ledger
          </button>
        </div>
        {recentEntries.length === 0 ? (
          <p className="text-muted">No entries in this month yet.</p>
        ) : (
          <div>
            {recentEntries.map((tx) => (
              <div key={tx.id} className="list-row">
                <div className="row-main">
                  <div className="row-title">{tx.description}</div>
                  <div className="row-sub">
                    {formatDateShort(tx.date)} · {tx.categoryName}
                    {tx.type === 'Expense' && (
                      <>
                        {' · '}
                        {formatLifeHours(tx.amount, hourlyRate)} of work ·{' '}
                        {formatFutureValueTag(
                          tx.amount,
                          retirementPlan.preRetirementReturn,
                          yearsToRetirement,
                          Number(today.slice(0, 4)),
                          privacy
                        )}
                      </>
                    )}
                  </div>
                </div>
                <strong
                  className={`num ${
                    tx.type === 'Income'
                      ? 'text-ok'
                      : tx.type === 'Investment'
                        ? 'text-info'
                        : ''
                  }`}
                >
                  {tx.type === 'Income' ? '+' : ''}
                  {formatINR(tx.amount, { privacy })}
                </strong>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

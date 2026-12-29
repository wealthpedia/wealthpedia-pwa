import type { CalendarItem, FastItem, StreakCheckIn, Transaction } from '../types';
import {
  addDays,
  addMonthsToMonth,
  daysInMonth,
  diffDays,
  listMonthsBetween,
  median,
  round2,
} from './format';
import { getRecurringOutCategories, isDayToDaySpending } from './ledger';

export type DayStreakState = 'under' | 'today' | 'frozen' | 'over' | 'none';

export interface StreakDay {
  date: string;
  spent: number;
  line: number;
  usualDay: number;
  budget: number;
  state: DayStreakState;
}

export interface StreakResult {
  days: StreakDay[];
  currentStreak: number;
  bestStreak: number;
  avgEndedStreak: number;
  freezesHeld: number;
  todayLine: number;
  todaySpent: number;
  todayState: DayStreakState;
  moneyKept: number;
  usualDay: number;
  noWantStreak: number;
  bestNoWantStreak: number;
  noWantDaysThisMonth: number;
  loggingStreak: number;
  hasEntryOrCheckInToday: boolean;
  badges: { id: string; label: string; days: number; earned: boolean }[];
}

const BADGE_DEFS = [
  { id: 'warmup', label: 'Warm-up', days: 3 },
  { id: 'week', label: 'First week', days: 7 },
  { id: 'fortnight', label: 'Fortnight', days: 14 },
  { id: 'month', label: 'Month master', days: 30 },
  { id: 'twomonths', label: 'Two months strong', days: 60 },
  { id: 'century', label: 'Century', days: 100 },
];

export function computeStreaks(
  transactions: Transaction[],
  calendarItems: CalendarItem[],
  checkIns: StreakCheckIn[],
  fixedDailyLine: number | 'auto',
  today: string
): StreakResult {
  const recurringCats = getRecurringOutCategories(calendarItems);
  const startDate = addDays(today, -120);

  // Day-to-day spend map by date & by month
  const daySpend = new Map<string, number>();
  const monthDaySpend = new Map<string, number>();
  const wantSpendByDate = new Map<string, number>();
  const loggedDates = new Set<string>();

  for (const tx of transactions) {
    loggedDates.add(tx.date);
    if (tx.type === 'Expense' && tx.head === 'Want') {
      wantSpendByDate.set(tx.date, (wantSpendByDate.get(tx.date) ?? 0) + tx.amount);
    }
    if (isDayToDaySpending(tx, recurringCats)) {
      daySpend.set(tx.date, round2((daySpend.get(tx.date) ?? 0) + tx.amount));
      const m = tx.date.slice(0, 7);
      monthDaySpend.set(m, round2((monthDaySpend.get(m) ?? 0) + tx.amount));
    }
  }
  for (const ci of checkIns) {
    loggedDates.add(ci.date);
  }

  const budgetCache = new Map<string, number>();
  const getMonthlyBudget = (month: string): number => {
    const cached = budgetCache.get(month);
    if (cached !== undefined) return cached;
    const prev = listMonthsBetween(
      addMonthsToMonth(month, -3),
      addMonthsToMonth(month, -1)
    );
    const val = round2(median(prev.map((m) => monthDaySpend.get(m) ?? 0)));
    budgetCache.set(month, val);
    return val;
  };

  let streak = 0;
  let bestStreak = 0;
  let freezes = 0;
  let underSinceFreeze = 0;
  let moneyKept = 0;
  const endedStreaks: number[] = [];

  const days: StreakDay[] = [];
  const spentEarlierInMonth = new Map<string, number>();

  const totalDaysCount = diffDays(startDate, today);
  for (let i = 0; i <= totalDaysCount; i++) {
    const date = addDays(startDate, i);
    const month = date.slice(0, 7);
    const dom = Number(date.slice(8, 10));
    const dim = daysInMonth(month);
    const budget = getMonthlyBudget(month);
    const usualDay = dim > 0 ? budget / dim : 0;
    const earlier = spentEarlierInMonth.get(month) ?? 0;
    const left = dim - dom + 1;
    const rawLine = (budget - earlier) / Math.max(1, left);
    const autoLine = Math.min(1.5 * usualDay, Math.max(0.5 * usualDay, rawLine));
    const line = fixedDailyLine === 'auto' ? round2(autoLine) : fixedDailyLine;
    const spent = round2(daySpend.get(date) ?? 0);
    const isToday = date === today;

    let state: DayStreakState;
    if (fixedDailyLine === 'auto' && budget <= 0) {
      state = 'none';
    } else if (spent <= line) {
      state = isToday ? 'today' : 'under';
    } else if (freezes > 0) {
      state = 'frozen';
    } else {
      state = 'over';
    }

    days.push({
      date,
      spent,
      line,
      usualDay: round2(fixedDailyLine === 'auto' ? usualDay : fixedDailyLine),
      budget,
      state,
    });

    if (state === 'under') {
      streak += 1;
      underSinceFreeze += 1;
      moneyKept = round2(
        moneyKept + Math.max(0, (fixedDailyLine === 'auto' ? usualDay : fixedDailyLine) - spent)
      );
      if (underSinceFreeze >= 7) {
        freezes = Math.min(2, freezes + 1);
        underSinceFreeze = 0;
      }
      if (streak > bestStreak) bestStreak = streak;
    } else if (state === 'today') {
      // Today does not add or break while running
    } else if (state === 'frozen') {
      freezes -= 1;
      underSinceFreeze = 0;
    } else if (state === 'over' || state === 'none') {
      if (streak > 0) endedStreaks.push(streak);
      streak = 0;
      underSinceFreeze = 0;
      moneyKept = 0;
    }

    spentEarlierInMonth.set(month, round2(earlier + spent));
  }

  const todayEntry = days[days.length - 1];
  const avgEndedStreak =
    endedStreaks.length > 0
      ? Math.round(endedStreaks.reduce((a, b) => a + b, 0) / endedStreaks.length)
      : 0;

  // No-Want streak
  let noWantStreak = 0;
  let bestNoWantStreak = 0;
  let curNoWant = 0;
  const currentMonth = today.slice(0, 7);
  let noWantDaysThisMonth = 0;
  for (let i = 0; i <= totalDaysCount; i++) {
    const date = addDays(startDate, i);
    const hasWant = (wantSpendByDate.get(date) ?? 0) > 0;
    if (!hasWant) {
      curNoWant += 1;
      if (curNoWant > bestNoWantStreak) bestNoWantStreak = curNoWant;
      if (date.slice(0, 7) === currentMonth) noWantDaysThisMonth += 1;
    } else {
      curNoWant = 0;
    }
  }
  noWantStreak = curNoWant;

  // Logging streak (today does not break while running)
  let loggingStreak = 0;
  let cursor = loggedDates.has(today) ? today : addDays(today, -1);
  let guard = 0;
  while (loggedDates.has(cursor) && guard < 3650) {
    loggingStreak += 1;
    cursor = addDays(cursor, -1);
    guard += 1;
  }

  return {
    days,
    currentStreak: streak,
    bestStreak,
    avgEndedStreak,
    freezesHeld: freezes,
    todayLine: todayEntry?.line ?? 0,
    todaySpent: todayEntry?.spent ?? 0,
    todayState: todayEntry?.state ?? 'none',
    moneyKept,
    usualDay: todayEntry?.usualDay ?? 0,
    noWantStreak,
    bestNoWantStreak,
    noWantDaysThisMonth,
    loggingStreak,
    hasEntryOrCheckInToday: loggedDates.has(today),
    badges: BADGE_DEFS.map((b) => ({ ...b, earned: bestStreak >= b.days })),
  };
}

export interface FastStatus {
  fast: FastItem;
  state: 'running' | 'completed' | 'broken';
  daysDone: number;
  breakDate: string | null;
  moneyKept: number;
  label: string;
}

export function evaluateFast(
  fast: FastItem,
  transactions: Transaction[],
  today: string
): FastStatus {
  const breakTx = transactions
    .filter(
      (tx) =>
        tx.type === 'Expense' &&
        tx.categoryName === fast.categoryName &&
        tx.date >= fast.startDate &&
        tx.date <= today
    )
    .sort((a, b) => a.date.localeCompare(b.date))[0];

  const startMonth = fast.startDate.slice(0, 7);
  const priorMonths = listMonthsBetween(
    addMonthsToMonth(startMonth, -3),
    addMonthsToMonth(startMonth, -1)
  );
  const monthlyMed = median(
    priorMonths.map((m) =>
      transactions
        .filter(
          (tx) =>
            tx.type === 'Expense' &&
            tx.categoryName === fast.categoryName &&
            tx.date.slice(0, 7) === m
        )
        .reduce((s, tx) => s + tx.amount, 0)
    )
  );

  const endRef = breakTx ? breakTx.date : addDays(today, 1);
  const daysDone = Math.max(0, Math.min(fast.days, diffDays(fast.startDate, endRef)));
  const moneyKept = round2((monthlyMed / 30) * daysDone);

  if (breakTx) {
    return {
      fast,
      state: 'broken',
      daysDone,
      breakDate: breakTx.date,
      moneyKept,
      label: `Broken on ${breakTx.date} after ${daysDone} ${daysDone === 1 ? 'day' : 'days'}`,
    };
  }
  if (daysDone >= fast.days) {
    return {
      fast,
      state: 'completed',
      daysDone: fast.days,
      breakDate: null,
      moneyKept,
      label: `Completed (${fast.days} days)`,
    };
  }
  return {
    fast,
    state: 'running',
    daysDone,
    breakDate: null,
    moneyKept,
    label: `Day ${daysDone} of ${fast.days}`,
  };
}

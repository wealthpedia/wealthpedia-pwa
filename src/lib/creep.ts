import type { CalendarItem, Transaction } from '../types';
import { addMonthsToMonth, listMonthsBetween, round2 } from './format';
import { getLongCycleOutCategories } from './calendar';
import { isSavingsMove } from './ledger';

export interface CreepCategory {
  categoryName: string;
  earlierAvg: number;
  recentAvg: number;
  extra: number;
  growth: number | null; // null = "new"
  isNew: boolean;
}

export interface CreepResult {
  windowMonths: 3 | 6 | 12;
  enoughHistory: boolean;
  earlierStartMonth: string;
  earlierEndMonth: string;
  recentStartMonth: string;
  recentEndMonth: string;
  incomeEarlierAvg: number;
  incomeRecentAvg: number;
  incomeGrowth: number | null;
  spendEarlierAvg: number;
  spendRecentAvg: number;
  spendGrowth: number | null;
  creeping: CreepCategory[];
  comingDown: CreepCategory[];
  totalExtraPerMonth: number;
  excludedBillCategories: string[];
}

export function computeLifestyleCreep(
  transactions: Transaction[],
  calendarItems: CalendarItem[],
  currentMonth: string,
  windowMonths: 3 | 6 | 12,
  ignoredCategories: string[]
): CreepResult {
  const N = windowMonths;
  const recentEndMonth = addMonthsToMonth(currentMonth, -1);
  const recentStartMonth = addMonthsToMonth(currentMonth, -N);
  const earlierEndMonth = addMonthsToMonth(currentMonth, -N - 1);
  const earlierStartMonth = addMonthsToMonth(currentMonth, -2 * N);

  const recentSet = new Set(listMonthsBetween(recentStartMonth, recentEndMonth));
  const earlierSet = new Set(listMonthsBetween(earlierStartMonth, earlierEndMonth));
  const billCats = getLongCycleOutCategories(calendarItems);
  const ignoredSet = new Set(ignoredCategories);

  const earlierActiveMonths = new Set<string>();
  let incEarlier = 0;
  let incRecent = 0;
  let spendEarlier = 0;
  let spendRecent = 0;
  const catEarlier = new Map<string, number>();
  const catRecent = new Map<string, number>();

  for (const tx of transactions) {
    const m = tx.date.slice(0, 7);
    const inRecent = recentSet.has(m);
    const inEarlier = earlierSet.has(m);
    if (!inRecent && !inEarlier) continue;

    if (inEarlier) earlierActiveMonths.add(m);

    if (tx.type === 'Income') {
      if (inRecent) incRecent += tx.amount;
      else incEarlier += tx.amount;
      continue;
    }
    if (tx.type !== 'Expense') continue;
    if (isSavingsMove(tx)) continue;
    if (ignoredSet.has(tx.categoryName) || billCats.has(tx.categoryName)) continue;

    if (inRecent) {
      spendRecent += tx.amount;
      catRecent.set(tx.categoryName, (catRecent.get(tx.categoryName) ?? 0) + tx.amount);
    } else {
      spendEarlier += tx.amount;
      catEarlier.set(tx.categoryName, (catEarlier.get(tx.categoryName) ?? 0) + tx.amount);
    }
  }

  const enoughHistory = earlierActiveMonths.size >= Math.ceil(N / 2);
  const incomeEarlierAvg = round2(incEarlier / N);
  const incomeRecentAvg = round2(incRecent / N);
  const incomeGrowth =
    incomeEarlierAvg > 0 ? incomeRecentAvg / incomeEarlierAvg - 1 : null;
  const effectiveIncomeGrowth = incomeGrowth ?? 0;

  const spendEarlierAvg = round2(spendEarlier / N);
  const spendRecentAvg = round2(spendRecent / N);
  const spendGrowth =
    spendEarlierAvg > 0 ? spendRecentAvg / spendEarlierAvg - 1 : null;

  const allCats = new Set([...catEarlier.keys(), ...catRecent.keys()]);
  const creeping: CreepCategory[] = [];
  const comingDown: CreepCategory[] = [];

  for (const categoryName of allCats) {
    const earlierAvg = round2((catEarlier.get(categoryName) ?? 0) / N);
    const recentAvg = round2((catRecent.get(categoryName) ?? 0) / N);
    const extra = round2(recentAvg - earlierAvg);
    const isNew = earlierAvg === 0 && recentAvg > 0;
    const growth = earlierAvg > 0 ? recentAvg / earlierAvg - 1 : null;

    if (
      recentAvg >= 500 &&
      extra >= 300 &&
      (isNew || (growth !== null && growth - effectiveIncomeGrowth >= 0.1))
    ) {
      creeping.push({ categoryName, earlierAvg, recentAvg, extra, growth, isNew });
    } else if (earlierAvg >= 500 && extra <= -300) {
      comingDown.push({ categoryName, earlierAvg, recentAvg, extra, growth, isNew });
    }
  }

  creeping.sort((a, b) => b.extra - a.extra);
  comingDown.sort((a, b) => a.extra - b.extra);
  const totalExtraPerMonth = round2(creeping.reduce((s, c) => s + c.extra, 0));

  return {
    windowMonths,
    enoughHistory,
    earlierStartMonth,
    earlierEndMonth,
    recentStartMonth,
    recentEndMonth,
    incomeEarlierAvg,
    incomeRecentAvg,
    incomeGrowth,
    spendEarlierAvg,
    spendRecentAvg,
    spendGrowth,
    creeping,
    comingDown: comingDown.slice(0, 6),
    totalExtraPerMonth,
    excludedBillCategories: [...billCats].sort(),
  };
}

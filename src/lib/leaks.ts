import type { Transaction } from '../types';
import {
  addMonthsToMonth,
  daysInMonth,
  lettersOnly,
  listMonthsBetween,
  mean,
  round2,
} from './format';
import { isSmallLeakExcluded } from './ledger';

export interface LeakDescGroup {
  label: string;
  count: number;
  total: number;
}

export interface LeakCategoryBreakdown {
  categoryName: string;
  count: number;
  total: number;
  share: number;
  topDescriptions: LeakDescGroup[];
}

export interface LeakMonthResult {
  month: string;
  count: number;
  total: number;
  allSpend: number;
  categories: LeakCategoryBreakdown[];
  biggerThan: { categoryName: string; total: number } | null;
}

export interface SmallLeaksSummary {
  threshold: number;
  months: LeakMonthResult[]; // 7 months (6 prior + current)
  current: LeakMonthResult;
  avgTotal: number;
  avgCount: number;
  projectedCurrent: number;
  yearlyCost: number;
  dashboardMonth: LeakMonthResult;
}

const BILL_NAME_KEYWORDS = [
  'bill',
  'recharge',
  'rent',
  'insurance',
  'fees',
  'wifi',
  'gas',
  'electric',
];

function computeOneMonth(
  month: string,
  transactions: Transaction[],
  threshold: number,
  ignoredSet: Set<string>
): LeakMonthResult {
  let count = 0;
  let total = 0;
  let allSpend = 0;

  const catTotals = new Map<string, number>();
  const leakByCat = new Map<
    string,
    { count: number; total: number; descs: Map<string, { label: string; count: number; total: number }> }
  >();
  const catSegments = new Map<string, Transaction['segment']>();

  for (const tx of transactions) {
    if (tx.date.slice(0, 7) !== month || tx.type !== 'Expense') continue;
    if (isSmallLeakExcluded(tx)) continue;

    allSpend += tx.amount;
    catTotals.set(tx.categoryName, (catTotals.get(tx.categoryName) ?? 0) + tx.amount);
    if (!catSegments.has(tx.categoryName)) catSegments.set(tx.categoryName, tx.segment);

    if (ignoredSet.has(tx.categoryName)) continue;
    if (tx.amount > 0 && tx.amount <= threshold) {
      count += 1;
      total += tx.amount;
      let entry = leakByCat.get(tx.categoryName);
      if (!entry) {
        entry = { count: 0, total: 0, descs: new Map() };
        leakByCat.set(tx.categoryName, entry);
      }
      entry.count += 1;
      entry.total += tx.amount;
      const key = lettersOnly(tx.description) || tx.description.toLowerCase();
      const prevDesc = entry.descs.get(key);
      if (!prevDesc) {
        entry.descs.set(key, { label: tx.description, count: 1, total: tx.amount });
      } else {
        prevDesc.count += 1;
        prevDesc.total = round2(prevDesc.total + tx.amount);
      }
    }
  }

  total = round2(total);
  allSpend = round2(allSpend);

  const categories: LeakCategoryBreakdown[] = [...leakByCat.entries()]
    .map(([categoryName, v]) => ({
      categoryName,
      count: v.count,
      total: round2(v.total),
      share: total > 0 ? v.total / total : 0,
      topDescriptions: [...v.descs.values()]
        .sort((a, b) => b.total - a.total)
        .slice(0, 3),
    }))
    .sort((a, b) => b.total - a.total);

  // "Bigger than" comparison
  const qualifying = [...catTotals.entries()]
    .map(([categoryName, catTotal]) => ({
      categoryName,
      total: round2(catTotal),
      isBill:
        catSegments.get(categoryName) === 'Fixed' ||
        BILL_NAME_KEYWORDS.some((kw) => categoryName.toLowerCase().includes(kw)),
    }))
    .filter((c) => c.total >= 200 && c.total < total);

  const bills = qualifying.filter((c) => c.isBill).sort((a, b) => b.total - a.total);
  const any = qualifying.sort((a, b) => b.total - a.total);
  const picked = bills[0] ?? any[0] ?? null;

  return {
    month,
    count,
    total,
    allSpend,
    categories,
    biggerThan: picked ? { categoryName: picked.categoryName, total: picked.total } : null,
  };
}

export function computeSmallLeaks(
  transactions: Transaction[],
  today: string,
  threshold: number,
  ignoredCategories: string[]
): SmallLeaksSummary {
  const currentMonth = today.slice(0, 7);
  const dayOfMonth = Number(today.slice(8, 10));
  const dim = daysInMonth(currentMonth);
  const ignoredSet = new Set(ignoredCategories);

  const monthList = listMonthsBetween(addMonthsToMonth(currentMonth, -6), currentMonth);
  const months = monthList.map((m) =>
    computeOneMonth(m, transactions, threshold, ignoredSet)
  );
  const current = months[months.length - 1];
  const prevMonths = months.slice(0, -1).filter((m) => m.allSpend > 0);

  const avgTotal = round2(mean(prevMonths.map((m) => m.total)));
  const avgCount = Math.round(mean(prevMonths.map((m) => m.count)));

  const projectedCurrent =
    dayOfMonth >= 3 ? round2((current.total / dayOfMonth) * dim) : current.total;
  const yearlyCost = round2(Math.max(projectedCurrent, avgTotal) * 12);

  const lastMonth = months[months.length - 2];
  const dashboardMonth =
    dayOfMonth <= 9 && lastMonth && lastMonth.count > 0 ? lastMonth : current;

  return {
    threshold,
    months,
    current,
    avgTotal,
    avgCount,
    projectedCurrent,
    yearlyCost,
    dashboardMonth,
  };
}

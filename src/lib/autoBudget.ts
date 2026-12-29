import type { Transaction } from '../types';
import { addMonthsToMonth, daysInMonth, todayISO } from './format';

export interface AutoBudgetMonthBreakdown {
  month: string;
  amount: number;
}

export interface AutoBudgetItem {
  categoryName: string;
  type: 'Expense' | 'Income';
  budget: number; // average across actual months with data (up to 6 completed months)
  monthsUsed: number; // 0..6
  actual: number;
  expectedToDate: number;
  variance: number; // actual - budget
  pctUsed: number | null;
  isNewCategory: boolean; // monthsUsed > 0 && monthsUsed < 6
  status: 'on_track' | 'watch' | 'over' | 'no_history';
  history: AutoBudgetMonthBreakdown[]; // oldest -> newest (6 completed months)
}

export interface AutoBudgetSummary {
  month: string;
  referenceMonths: string[];
  isCurrent: boolean;
  elapsedDays: number;
  totalDays: number;
  expenses: AutoBudgetItem[];
  incomes: AutoBudgetItem[];
  totalExpenseBudget: number;
  totalExpenseActual: number;
  totalIncomeBudget: number;
  totalIncomeActual: number;
  plannedSavings: number;
  actualSavings: number;
}

/**
 * Computes automatic monthly budgets for every Expense and Income category
 * from the past 6 completed calendar months immediately before `month`.
 *
 * If a category is new and has fewer than 6 months with recorded data
 * (e.g. 4 months), the average is divided by the actual count of months
 * with data (4), never by 6.
 */
export function computeAutoBudget(
  month: string,
  transactions: Transaction[],
  currentMonth: string,
  today?: string
): AutoBudgetSummary {
  const isCurrent = month === currentMonth;
  const totalDays = daysInMonth(month);
  const resolvedToday = today ?? todayISO();
  const elapsedDays = isCurrent
    ? Math.max(
        1,
        Math.min(
          totalDays,
          resolvedToday.length >= 10 && resolvedToday.slice(0, 7) === month
            ? Number(resolvedToday.slice(8, 10)) || totalDays
            : totalDays
        )
      )
    : totalDays;
  const dayRatio = elapsedDays / totalDays;

  const referenceMonths = Array.from({ length: 6 }, (_, i) =>
    addMonthsToMonth(month, -(6 - i))
  );
  const refSet = new Set(referenceMonths);

  const byKey = new Map<string, { type: 'Expense' | 'Income'; categoryName: string; months: Map<string, number> }>();
  const actualByKey = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.amount <= 0) continue;
    if (tx.type !== 'Expense' && tx.type !== 'Income') continue;
    if (tx.date.length < 10) continue;

    const txMonth = tx.date.slice(0, 7);
    const key = `${tx.type}::${tx.categoryName}`;

    if (refSet.has(txMonth)) {
      let bucket = byKey.get(key);
      if (!bucket) {
        bucket = { type: tx.type, categoryName: tx.categoryName, months: new Map() };
        byKey.set(key, bucket);
      }
      bucket.months.set(txMonth, (bucket.months.get(txMonth) ?? 0) + tx.amount);
    } else if (txMonth === month) {
      if (isCurrent) {
        const d = Number(tx.date.slice(8, 10)) || 0;
        if (d > elapsedDays) continue;
      }
      if (!byKey.has(key)) {
        byKey.set(key, { type: tx.type, categoryName: tx.categoryName, months: new Map() });
      }
      actualByKey.set(key, (actualByKey.get(key) ?? 0) + tx.amount);
    }
  }

  const buildList = (type: 'Expense' | 'Income'): AutoBudgetItem[] => {
    const items: AutoBudgetItem[] = [];
    for (const [key, bucket] of byKey.entries()) {
      if (bucket.type !== type) continue;
      const history: AutoBudgetMonthBreakdown[] = referenceMonths.map((m) => ({
        month: m,
        amount: bucket.months.get(m) ?? 0,
      }));
      const activeAmounts = history.filter((h) => h.amount > 0).map((h) => h.amount);
      const monthsUsed = activeAmounts.length;
      const budget =
        monthsUsed > 0
          ? activeAmounts.reduce((a, b) => a + b, 0) / monthsUsed
          : 0;
      const actual = actualByKey.get(key) ?? 0;
      const expectedToDate = budget * dayRatio;
      const variance = actual - budget;
      const pctUsed = budget > 0 ? (actual / budget) * 100 : null;

      let status: AutoBudgetItem['status'];
      if (monthsUsed === 0 || budget <= 0) {
        status = 'no_history';
      } else if (type === 'Expense') {
        status = pctUsed! > 100 ? 'over' : pctUsed! >= 85 ? 'watch' : 'on_track';
      } else {
        status = pctUsed! >= 100 ? 'on_track' : pctUsed! >= 75 ? 'watch' : 'over';
      }

      items.push({
        categoryName: bucket.categoryName,
        type,
        budget,
        monthsUsed,
        actual,
        expectedToDate,
        variance,
        pctUsed,
        isNewCategory: monthsUsed > 0 && monthsUsed < 6,
        status,
        history,
      });
    }

    items.sort((a, b) => b.budget - a.budget || b.actual - a.actual);
    return items;
  };

  const expenses = buildList('Expense');
  const incomes = buildList('Income');
  const totalExpenseBudget = expenses.reduce((s, e) => s + e.budget, 0);
  const totalExpenseActual = expenses.reduce((s, e) => s + e.actual, 0);
  const totalIncomeBudget = incomes.reduce((s, e) => s + e.budget, 0);
  const totalIncomeActual = incomes.reduce((s, e) => s + e.actual, 0);

  return {
    month,
    referenceMonths,
    isCurrent,
    elapsedDays,
    totalDays,
    expenses,
    incomes,
    totalExpenseBudget,
    totalExpenseActual,
    totalIncomeBudget,
    totalIncomeActual,
    plannedSavings: totalIncomeBudget - totalExpenseBudget,
    actualSavings: totalIncomeActual - totalExpenseActual,
  };
}

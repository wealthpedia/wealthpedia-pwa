import type { Transaction } from '../types';
import { addMonthsToMonth, daysInMonth, round2, todayISO } from './format';

export interface AutoBudgetMonthBreakdown {
  month: string;
  amount: number;
}

export interface AutoBudgetItem {
  categoryName: string;
  type: 'Expense' | 'Income';
  budget: number; // average across months elapsed since category's first entry (up to 6 completed months)
  monthsUsed: number; // 0..6
  actual: number; // all recorded transactions in selected month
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
  totalExpenseBudgetedActual: number;
  unbudgetedExpenseActual: number;
  totalIncomeBudget: number;
  totalIncomeActual: number;
  totalIncomeBudgetedActual: number;
  unbudgetedIncomeActual: number;
  plannedSavings: number;
  actualSavings: number;
}

/**
 * Computes automatic monthly budgets for every Expense and Income category
 * from the past 6 completed calendar months immediately before `month`.
 *
 * Option A: If a category started fewer than 6 months ago (e.g. 4 months before
 * `month`), the average divides by the elapsed months since its first recorded
 * transaction (4). Older categories (>= 6 months old) always divide by 6, even
 * if some months inside the window had 0 spend.
 *
 * Selected-month actuals include all entries dated within `month` so Budget
 * stays consistent with Dashboard and Ledger.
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

  const byKey = new Map<
    string,
    {
      type: 'Expense' | 'Income';
      categoryName: string;
      months: Map<string, number>;
      earliestPriorMonth: string | null;
    }
  >();
  const actualByKey = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.amount <= 0) continue;
    if (tx.type !== 'Expense' && tx.type !== 'Income') continue;
    if (tx.date.length < 10) continue;

    const txMonth = tx.date.slice(0, 7);
    const key = `${tx.type}::${tx.categoryName}`;

    if (txMonth < month) {
      if (refSet.has(txMonth)) {
        let bucket = byKey.get(key);
        if (!bucket) {
          bucket = {
            type: tx.type,
            categoryName: tx.categoryName,
            months: new Map(),
            earliestPriorMonth: txMonth,
          };
          byKey.set(key, bucket);
        }
        if (!bucket.earliestPriorMonth || txMonth < bucket.earliestPriorMonth) {
          bucket.earliestPriorMonth = txMonth;
        }
        bucket.months.set(txMonth, (bucket.months.get(txMonth) ?? 0) + tx.amount);
      } else {
        // Track earlier history so an established category with 0-spend gap months
        // in the 6-month window still divides by 6 instead of appearing "New".
        const bucket = byKey.get(key);
        if (bucket) {
          if (!bucket.earliestPriorMonth || txMonth < bucket.earliestPriorMonth) {
            bucket.earliestPriorMonth = txMonth;
          }
        } else {
          byKey.set(key, {
            type: tx.type,
            categoryName: tx.categoryName,
            months: new Map(),
            earliestPriorMonth: txMonth,
          });
        }
      }
    } else if (txMonth === month) {
      if (!byKey.has(key)) {
        byKey.set(key, {
          type: tx.type,
          categoryName: tx.categoryName,
          months: new Map(),
          earliestPriorMonth: null,
        });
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
        amount: round2(bucket.months.get(m) ?? 0),
      }));
      const refSum = history.reduce((s, h) => s + h.amount, 0);
      const actual = round2(actualByKey.get(key) ?? 0);

      // Skip dormant old categories that have neither 6-mo history nor current-month activity.
      if (refSum <= 0 && actual <= 0) continue;

      let monthsUsed = 0;
      if (refSum > 0 && bucket.earliestPriorMonth) {
        if (bucket.earliestPriorMonth <= referenceMonths[0]) {
          monthsUsed = 6;
        } else {
          const idx = referenceMonths.indexOf(bucket.earliestPriorMonth);
          monthsUsed = idx >= 0 ? 6 - idx : 0;
        }
      }

      const budget = monthsUsed > 0 ? round2(refSum / monthsUsed) : 0;
      const expectedToDate = round2(budget * dayRatio);
      const variance = round2(actual - budget);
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
  const totalExpenseBudget = round2(expenses.reduce((s, e) => s + e.budget, 0));
  const totalExpenseActual = round2(expenses.reduce((s, e) => s + e.actual, 0));
  const totalExpenseBudgetedActual = round2(
    expenses.filter((e) => e.monthsUsed > 0).reduce((s, e) => s + e.actual, 0)
  );
  const unbudgetedExpenseActual = round2(totalExpenseActual - totalExpenseBudgetedActual);

  const totalIncomeBudget = round2(incomes.reduce((s, e) => s + e.budget, 0));
  const totalIncomeActual = round2(incomes.reduce((s, e) => s + e.actual, 0));
  const totalIncomeBudgetedActual = round2(
    incomes.filter((e) => e.monthsUsed > 0).reduce((s, e) => s + e.actual, 0)
  );
  const unbudgetedIncomeActual = round2(totalIncomeActual - totalIncomeBudgetedActual);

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
    totalExpenseBudgetedActual,
    unbudgetedExpenseActual,
    totalIncomeBudget,
    totalIncomeActual,
    totalIncomeBudgetedActual,
    unbudgetedIncomeActual,
    plannedSavings: round2(totalIncomeBudget - totalExpenseBudget),
    actualSavings: round2(totalIncomeActual - totalExpenseActual),
  };
}

import type { CalendarItem, Category, CategoryType, Transaction } from '../types';
import {
  addMonthsToMonth,
  daysInMonth,
  listMonthsBetween,
  median,
  round2,
} from './format';
import { computeExpectedAmount, nextDueDate } from './calendar';
import {
  computeMonthlyTotals,
  getRecurringOutCategories,
  isDayToDaySpending,
} from './ledger';

export interface ForecastResult {
  month: string;
  currentIncome: number;
  currentExpense: number;
  currentInvestment: number;
  usualMonthVariable: number;
  variableSoFar: number;
  usualVariableLeft: number;
  recurringStillDue: number; // Scheduled Expense bills left (excludes Investments)
  scheduledInvestLeft: number; // Scheduled Investment Out items left
  plannedInvestLeft: number; // Effective investing left: max(scheduledInvestLeft, medianInvestLeft)
  expectedIncome: number;
  expectedSpend: number;
  expectedInvest: number;
  projectedBalance: number;
  safeRemaining: number; // total remaining safe spend for the rest of the month (incl. today)
  daysRemaining: number; // remaining days in month including today
  safePerDay: number | null; // null on the last day of the month
  level: 'ok' | 'tight' | 'short';
  dailySeries: { day: number; actual: number | null; projected: number | null }[];
  pendingRecurringItems: CalendarItem[]; // Pending bill (Expense) items
  pendingInvestItems: CalendarItem[]; // Pending Investment items
}

export function computeCashFlowForecast(
  transactions: Transaction[],
  calendarItems: CalendarItem[],
  today: string,
  categories?: Category[]
): ForecastResult {
  const month = today.slice(0, 7);
  const dayOfMonth = Number(today.slice(8, 10));
  const totalDays = daysInMonth(month);
  const daysLeft = Math.max(0, totalDays - dayOfMonth);

  const fullMonths = listMonthsBetween(
    addMonthsToMonth(month, -6),
    addMonthsToMonth(month, -1)
  );
  const last3 = listMonthsBetween(
    addMonthsToMonth(month, -3),
    addMonthsToMonth(month, -1)
  );
  const fullTotals = computeMonthlyTotals(
    transactions,
    fullMonths[0],
    fullMonths[fullMonths.length - 1]
  );
  const currentTotal = computeMonthlyTotals(transactions, month, month)[0];

  const catTypeMap = new Map<string, CategoryType>();
  if (categories) {
    for (const c of categories) catTypeMap.set(c.name, c.type);
  }
  const txInvestCats = new Set<string>();
  for (const tx of transactions) {
    if (tx.type === 'Investment') txInvestCats.add(tx.categoryName);
  }
  const isInvestmentCategory = (catName: string): boolean => {
    const t = catTypeMap.get(catName);
    if (t) return t === 'Investment';
    return txInvestCats.has(catName);
  };

  const recurringCats = getRecurringOutCategories(calendarItems);

  const last3Var = last3.map((m) =>
    transactions
      .filter((tx) => tx.date.slice(0, 7) === m && isDayToDaySpending(tx, recurringCats))
      .reduce((s, tx) => s + tx.amount, 0)
  );
  const usualMonthVariable = round2(median(last3Var));

  const variableSoFar = round2(
    transactions
      .filter((tx) => tx.date.slice(0, 7) === month && isDayToDaySpending(tx, recurringCats))
      .reduce((s, tx) => s + tx.amount, 0)
  );

  // Sum every pending (unposted) Money Calendar Out occurrence due on or before month end,
  // separated into Expense bills vs Investment SIPs so investments are never mislabeled or double-counted.
  const monthEnd = `${month}-${String(totalDays).padStart(2, '0')}`;
  const pendingRecurringItems: CalendarItem[] = [];
  const pendingInvestItems: CalendarItem[] = [];
  let recurringStillDue = 0;
  let scheduledInvestLeft = 0;
  for (const item of calendarItems) {
    if (item.kind !== 'Out' || !item.dueDate) continue;
    const isInvest = isInvestmentCategory(item.categoryName);
    const expectedAmt = computeExpectedAmount(item, transactions);
    let cursor: CalendarItem | null = item;
    let count = 0;
    let included = false;
    while (cursor && cursor.dueDate <= monthEnd && count < 60) {
      if (isInvest) scheduledInvestLeft += expectedAmt;
      else recurringStillDue += expectedAmt;
      included = true;
      count += 1;
      const next = nextDueDate(cursor);
      cursor = next ? { ...cursor, dueDate: next } : null;
    }
    if (included) {
      if (isInvest) pendingInvestItems.push(item);
      else pendingRecurringItems.push(item);
    }
  }
  recurringStillDue = round2(recurringStillDue);
  scheduledInvestLeft = round2(scheduledInvestLeft);

  const usualVariableLeft = round2(Math.max(0, usualMonthVariable - variableSoFar));
  const medianIncome = median(fullTotals.map((t) => t.income));
  const medianInvest = median(fullTotals.map((t) => t.investment));
  const medianInvestLeft = round2(Math.max(0, medianInvest - currentTotal.investment));
  const plannedInvestLeft = round2(Math.max(scheduledInvestLeft, medianInvestLeft));

  const expectedIncome = round2(Math.max(currentTotal.income, medianIncome));
  const expectedSpend = round2(currentTotal.expense + recurringStillDue + usualVariableLeft);
  const expectedInvest = round2(currentTotal.investment + plannedInvestLeft);
  const projectedBalance = round2(expectedIncome - expectedSpend - expectedInvest);

  const committed = recurringStillDue + plannedInvestLeft;
  const free = expectedIncome - currentTotal.expense - committed - currentTotal.investment;
  const safeRemaining = round2(Math.max(0, free));
  const daysRemaining = daysLeft + 1;
  const safePerDay =
    dayOfMonth >= totalDays ? null : round2(safeRemaining / daysRemaining);

  const level: ForecastResult['level'] =
    projectedBalance < 0
      ? 'short'
      : projectedBalance < 0.1 * expectedIncome
        ? 'tight'
        : 'ok';

  // Build daily running balance series
  const dailyDelta = new Array<number>(totalDays + 1).fill(0);
  for (const tx of transactions) {
    if (tx.date.slice(0, 7) !== month) continue;
    const d = Number(tx.date.slice(8, 10));
    if (d < 1 || d > totalDays) continue;
    if (tx.type === 'Income') dailyDelta[d] += tx.amount;
    else if (tx.type === 'Expense' || tx.type === 'Investment') dailyDelta[d] -= tx.amount;
  }

  let running = 0;
  let todayBalance = 0;
  const dailySeries: ForecastResult['dailySeries'] = [];
  for (let d = 1; d <= totalDays; d++) {
    running = round2(running + dailyDelta[d]);
    if (d === dayOfMonth) todayBalance = running;
    dailySeries.push({
      day: d,
      actual: d <= dayOfMonth ? running : null,
      projected: null,
    });
  }
  const remainDays = totalDays - dayOfMonth;
  for (let d = dayOfMonth; d <= totalDays; d++) {
    const t = remainDays === 0 ? 1 : (d - dayOfMonth) / remainDays;
    dailySeries[d - 1].projected = round2(todayBalance + (projectedBalance - todayBalance) * t);
  }

  return {
    month,
    currentIncome: currentTotal.income,
    currentExpense: currentTotal.expense,
    currentInvestment: currentTotal.investment,
    usualMonthVariable,
    variableSoFar,
    usualVariableLeft,
    recurringStillDue,
    scheduledInvestLeft,
    plannedInvestLeft,
    expectedIncome,
    expectedSpend,
    expectedInvest,
    projectedBalance,
    safeRemaining,
    daysRemaining,
    safePerDay,
    level,
    dailySeries,
    pendingRecurringItems,
    pendingInvestItems,
  };
}

export interface SpendingAlert {
  categoryName: string;
  amount: number;
  usual: number;
  diff: number;
  ratio: number | null;
}

export function computeSpendingAlerts(
  transactions: Transaction[],
  selectedMonth: string,
  windowMonths: string[]
): SpendingAlert[] {
  const historyMonths = windowMonths.filter((m) => m < selectedMonth);
  if (historyMonths.length < 3) return [];

  const monthSpend = new Map<string, number>();
  const histSpend = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.type !== 'Expense') continue;
    const m = tx.date.slice(0, 7);
    if (m === selectedMonth) {
      monthSpend.set(tx.categoryName, (monthSpend.get(tx.categoryName) ?? 0) + tx.amount);
    } else if (historyMonths.includes(m)) {
      histSpend.set(tx.categoryName, (histSpend.get(tx.categoryName) ?? 0) + tx.amount);
    }
  }

  let totalMonthSpend = 0;
  for (const v of monthSpend.values()) totalMonthSpend += v;

  const alerts: SpendingAlert[] = [];
  for (const [categoryName, rawAmt] of monthSpend) {
    const amount = round2(rawAmt);
    const usual = round2((histSpend.get(categoryName) ?? 0) / historyMonths.length);
    const diff = round2(amount - usual);
    const isSignificantSpike =
      usual > 0
        ? amount >= 1.5 * usual
        : totalMonthSpend > 0 && amount >= 0.05 * totalMonthSpend;
    if (diff > 0 && isSignificantSpike) {
      alerts.push({
        categoryName,
        amount,
        usual,
        diff,
        ratio: usual > 0 ? amount / usual : null,
      });
    }
  }
  return alerts.sort((a, b) => b.diff - a.diff);
}

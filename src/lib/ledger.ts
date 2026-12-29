import type { CalendarItem, Transaction } from '../types';
import { addMonthsToMonth, listMonthsBetween, median, normaliseText, round2 } from './format';

export interface MonthlyTotal {
  month: string;
  income: number;
  expense: number;
  investment: number;
  balance: number;
}

export function isSavingsMove(tx: Transaction): boolean {
  if (tx.source === 'goal' || tx.source === 'roundup' || tx.source === 'promise' || tx.source === 'jar') {
    return true;
  }
  const desc = tx.description.trim();
  return (
    desc.startsWith('Goal:') ||
    desc.startsWith('Round-up (') ||
    desc.startsWith('Rescued:') ||
    desc.startsWith('Pact penalty:')
  );
}

export function isSmallLeakExcluded(tx: Transaction): boolean {
  if (isSavingsMove(tx)) return true;
  return tx.description.trim().startsWith('Bill:');
}

export function isGoalMoney(tx: Transaction): boolean {
  if (tx.type !== 'Investment') return false;
  return (
    tx.source === 'goal' ||
    tx.description.trim().startsWith('Goal:') ||
    tx.categoryName.toLowerCase().includes('goal')
  );
}

export function getMonthWindow(currentMonth: string): string[] {
  // Section 5.1: current month plus the 12 months before it (13 months total)
  return listMonthsBetween(addMonthsToMonth(currentMonth, -12), currentMonth);
}

export function computeMonthlyTotals(
  transactions: Transaction[],
  startMonth: string,
  endMonth: string
): MonthlyTotal[] {
  const months = listMonthsBetween(startMonth, endMonth);
  const map = new Map<string, MonthlyTotal>();
  for (const m of months) {
    map.set(m, { month: m, income: 0, expense: 0, investment: 0, balance: 0 });
  }
  for (const tx of transactions) {
    const m = tx.date.slice(0, 7);
    const bucket = map.get(m);
    if (!bucket) continue;
    if (tx.type === 'Income') bucket.income += tx.amount;
    else if (tx.type === 'Expense') bucket.expense += tx.amount;
    else if (tx.type === 'Investment') bucket.investment += tx.amount;
  }
  return months.map((m) => {
    const b = map.get(m)!;
    const income = round2(b.income);
    const expense = round2(b.expense);
    const investment = round2(b.investment);
    return {
      month: m,
      income,
      expense,
      investment,
      balance: round2(income - expense - investment),
    };
  });
}

export function computeUsualIncome(
  transactions: Transaction[],
  currentMonth: string
): number {
  const priorMonths = listMonthsBetween(
    addMonthsToMonth(currentMonth, -6),
    addMonthsToMonth(currentMonth, -1)
  );
  const totals = computeMonthlyTotals(transactions, priorMonths[0], priorMonths[priorMonths.length - 1]);
  const positive = totals.map((t) => t.income).filter((v) => v > 0);
  return round2(median(positive));
}

export function computeHourlyRate(
  usualIncome: number,
  workHoursPerMonth: number
): number {
  const hours = Math.min(400, Math.max(20, workHoursPerMonth || 176));
  if (usualIncome <= 0) return 0;
  return usualIncome / hours;
}

export function getRecurringOutCategories(calendarItems: CalendarItem[]): Set<string> {
  const set = new Set<string>();
  for (const item of calendarItems) {
    if (
      item.kind === 'Out' &&
      (item.repeat === 'Monthly' || item.repeat === 'Weekly')
    ) {
      set.add(item.categoryName);
    }
  }
  return set;
}

export function isDayToDaySpending(
  tx: Transaction,
  recurringOutCategories: Set<string>
): boolean {
  return (
    tx.type === 'Expense' &&
    tx.segment === 'Variable' &&
    !recurringOutCategories.has(tx.categoryName)
  );
}

export function suggestCategoryForDescription(
  description: string,
  transactions: Transaction[]
): string | null {
  const norm = normaliseText(description);
  if (norm.length < 3) return null;

  const pickTop = (matches: Transaction[]): string | null => {
    if (matches.length === 0) return null;
    const counts = new Map<string, number>();
    for (const tx of matches) {
      counts.set(tx.categoryName, (counts.get(tx.categoryName) ?? 0) + 1);
    }
    let best: string | null = null;
    let bestCount = 0;
    for (const [cat, c] of counts) {
      if (c > bestCount) {
        best = cat;
        bestCount = c;
      }
    }
    return best;
  };

  const exact = transactions.filter((t) => normaliseText(t.description) === norm);
  if (exact.length > 0) return pickTop(exact);

  const startsWith = transactions.filter((t) => normaliseText(t.description).startsWith(norm));
  if (startsWith.length > 0) return pickTop(startsWith);

  const firstWord = norm.split(' ')[0];
  if (firstWord && firstWord.length >= 3) {
    const wordMatch = transactions.filter(
      (t) => normaliseText(t.description).split(' ')[0] === firstWord
    );
    if (wordMatch.length > 0) return pickTop(wordMatch);
  }
  return null;
}

export interface QuickAddTemplate {
  description: string;
  categoryName: string;
  amount: number;
  type: Transaction['type'];
  count: number;
  latestDate: string;
}

export function buildQuickAddTemplates(transactions: Transaction[], limit = 8): QuickAddTemplate[] {
  const map = new Map<
    string,
    { count: number; latestDate: string; description: string; categoryName: string; amount: number; type: Transaction['type'] }
  >();
  for (const tx of transactions) {
    const key = `${normaliseText(tx.description)}||${tx.categoryName}`;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, {
        count: 1,
        latestDate: tx.date,
        description: tx.description,
        categoryName: tx.categoryName,
        amount: tx.amount,
        type: tx.type,
      });
    } else {
      prev.count += 1;
      if (tx.date >= prev.latestDate) {
        prev.latestDate = tx.date;
        prev.description = tx.description;
        prev.amount = tx.amount;
        prev.type = tx.type;
      }
    }
  }
  return [...map.values()]
    .filter((v) => v.count >= 2)
    .sort((a, b) => b.count - a.count || b.latestDate.localeCompare(a.latestDate))
    .slice(0, limit);
}

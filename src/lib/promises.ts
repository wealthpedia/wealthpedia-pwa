import type { PromiseItem, Transaction } from '../types';
import { addMonthsToMonth, listMonthsBetween, round2 } from './format';

export interface PromiseMonthStatus {
  month: string;
  spent: number;
  broken: boolean;
  paid: boolean;
  status: 'kept' | 'broken-paid' | 'broken-unpaid';
}

export interface PromiseView {
  promise: PromiseItem;
  currentSpent: number;
  currentRatio: number;
  currentLeft: number;
  currentBroken: boolean;
  currentPaid: boolean;
  history: PromiseMonthStatus[]; // newest first, up to 12 prior months
  unpaidMonths: string[];
  keptCount: number;
  brokenCount: number;
  keptStreak: number;
  penaltiesPaidAmount: number;
}

export function getPromisePenaltyPrefix(watchedCategory: string, month: string): string {
  return `Pact penalty: ${watchedCategory} (${month})`;
}

function monthSpentForPromise(
  transactions: Transaction[],
  watchedCategory: string,
  month: string
): number {
  return round2(
    transactions
      .filter((tx) => {
        if (tx.date.slice(0, 7) !== month || tx.type !== 'Expense') return false;
        if (watchedCategory === 'All spending') return tx.source !== 'calendar';
        return tx.categoryName === watchedCategory;
      })
      .reduce((s, tx) => s + tx.amount, 0)
  );
}

function isMonthPenaltyPaid(
  transactions: Transaction[],
  watchedCategory: string,
  month: string
): Transaction | undefined {
  const prefix = getPromisePenaltyPrefix(watchedCategory, month).toLowerCase();
  return transactions.find((tx) => tx.description.trim().toLowerCase().startsWith(prefix));
}

export function evaluatePromise(
  promise: PromiseItem,
  transactions: Transaction[],
  currentMonth: string
): PromiseView {
  const lastMonth = addMonthsToMonth(currentMonth, -1);
  const allPrior =
    promise.sinceMonth <= lastMonth
      ? listMonthsBetween(promise.sinceMonth, lastMonth).slice(-12).reverse()
      : [];

  const history: PromiseMonthStatus[] = allPrior.map((month) => {
    const spent = monthSpentForPromise(transactions, promise.watchedCategory, month);
    const broken = spent > promise.limit;
    const paid = Boolean(isMonthPenaltyPaid(transactions, promise.watchedCategory, month));
    const status: PromiseMonthStatus['status'] = !broken
      ? 'kept'
      : paid
        ? 'broken-paid'
        : 'broken-unpaid';
    return { month, spent, broken, paid, status };
  });

  const currentSpent = monthSpentForPromise(
    transactions,
    promise.watchedCategory,
    currentMonth
  );
  const currentBroken = currentSpent > promise.limit;
  const currentPaid = Boolean(
    isMonthPenaltyPaid(transactions, promise.watchedCategory, currentMonth)
  );
  const currentRatio = promise.limit > 0 ? currentSpent / promise.limit : 0;
  const currentLeft = round2(Math.max(0, promise.limit - currentSpent));

  const unpaidMonths = history
    .filter((h) => h.broken && !h.paid)
    .map((h) => h.month);
  if (currentBroken && !currentPaid) {
    unpaidMonths.unshift(currentMonth);
  }

  let keptStreak = 0;
  for (const h of history) {
    if (!h.broken) keptStreak += 1;
    else break;
  }

  const keptCount = history.filter((h) => !h.broken).length;
  const brokenCount = history.filter((h) => h.broken).length;
  const penaltiesPaidAmount = round2(
    transactions
      .filter((tx) =>
        tx.description
          .trim()
          .toLowerCase()
          .startsWith(`pact penalty: ${promise.watchedCategory}`.toLowerCase())
      )
      .reduce((s, tx) => s + tx.amount, 0)
  );

  return {
    promise,
    currentSpent,
    currentRatio,
    currentLeft,
    currentBroken,
    currentPaid,
    history,
    unpaidMonths,
    keptCount,
    brokenCount,
    keptStreak,
    penaltiesPaidAmount,
  };
}

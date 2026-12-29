import type { Transaction } from '../types';
import { addMonthsToMonth, listMonthsBetween, mean, round2 } from './format';
import { isSavingsMove } from './ledger';

export function computeSpare(amount: number, step: number): number {
  if (amount <= 0 || step <= 0) return 0;
  const ceiled = Math.ceil(amount / step) * step;
  return round2(ceiled - amount);
}

export interface RoundUpMonth {
  month: string;
  jar: number;
  boosted: number;
  count: number;
  biggestSpare: number;
  swept: boolean;
  sweptAmount: number;
  isCurrent: boolean;
  readyToSweep: boolean;
}

export function computeRoundUpMonth(
  month: string,
  transactions: Transaction[],
  step: number,
  boost: number,
  currentMonth: string
): RoundUpMonth {
  let rawJar = 0;
  let count = 0;
  let biggestSpare = 0;
  for (const tx of transactions) {
    if (tx.date.slice(0, 7) !== month) continue;
    if (tx.type !== 'Expense') continue;
    if (isSavingsMove(tx)) continue;
    const spare = computeSpare(tx.amount, step);
    if (spare > 0) {
      rawJar += spare;
      count += 1;
      if (spare > biggestSpare) biggestSpare = spare;
    }
  }
  const jar = Math.round(rawJar);
  const boosted = Math.round(jar * boost);
  const sweepDesc = `Round-up (${month})`;
  const sweepTx = transactions.find((tx) => tx.description.trim() === sweepDesc);
  const isCurrent = month === currentMonth;
  return {
    month,
    jar,
    boosted,
    count,
    biggestSpare: round2(biggestSpare),
    swept: Boolean(sweepTx),
    sweptAmount: sweepTx?.amount ?? 0,
    isCurrent,
    readyToSweep: !isCurrent && !sweepTx && boosted > 0,
  };
}

export function computeRoundUpHistory(
  transactions: Transaction[],
  sinceMonth: string | null,
  currentMonth: string,
  step: number,
  boost: number
): {
  months: RoundUpMonth[];
  current: RoundUpMonth;
  totalSwept: number;
  previewMonthlyAvg: number;
  readyToSweep: RoundUpMonth[];
} {
  const start = sinceMonth && sinceMonth <= currentMonth ? sinceMonth : currentMonth;
  const list = listMonthsBetween(start, currentMonth).reverse();
  const months = list.map((m) =>
    computeRoundUpMonth(m, transactions, step, boost, currentMonth)
  );
  const current = computeRoundUpMonth(
    currentMonth,
    transactions,
    step,
    boost,
    currentMonth
  );
  const totalSwept = round2(
    transactions
      .filter((tx) => tx.description.trim().startsWith('Round-up ('))
      .reduce((s, tx) => s + tx.amount, 0)
  );
  const last3 = listMonthsBetween(
    addMonthsToMonth(currentMonth, -3),
    addMonthsToMonth(currentMonth, -1)
  );
  const previewMonthlyAvg = Math.round(
    mean(
      last3.map(
        (m) => computeRoundUpMonth(m, transactions, 100, 1, currentMonth).jar
      )
    )
  );
  const readyToSweep = months.filter((m) => m.readyToSweep);
  return { months, current, totalSwept, previewMonthlyAvg, readyToSweep };
}

import type { Transaction } from '../types';
import { addDays, diffDays, formatINRShort, round2 } from './format';

export function computeYearsToRetirement(
  currentAge: number,
  retirementAge: number
): number {
  return Math.max(0, Math.round((retirementAge - currentAge) * 10) / 10);
}

export function computeRetireYear(
  yearsToRetirement: number,
  currentYear = new Date().getFullYear()
): number {
  return currentYear + Math.round(yearsToRetirement);
}

export function computeFutureValue(
  amount: number,
  rate: number,
  yearsToRetirement: number
): number {
  if (amount <= 0 || yearsToRetirement <= 0) return round2(Math.max(0, amount));
  return round2(amount * Math.pow(1 + rate, yearsToRetirement));
}

export function formatFutureValueTag(
  amount: number,
  rate: number,
  yearsToRetirement: number,
  currentYear = new Date().getFullYear(),
  privacy = false
): string {
  const fv = computeFutureValue(amount, rate, yearsToRetirement);
  const year = computeRetireYear(yearsToRetirement, currentYear);
  return `${formatINRShort(fv, privacy)} by ${year}`;
}

export function computeLifeHours(amount: number, hourlyRate: number): number {
  if (amount <= 0 || hourlyRate <= 0) return 0;
  return amount / hourlyRate;
}

export function formatLifeHours(amount: number, hourlyRate: number): string {
  if (hourlyRate <= 0 || amount <= 0) return '—';
  const hours = amount / hourlyRate;
  if (hours < 1) {
    const mins = Math.max(1, Math.round(hours * 60));
    return `${mins} min`;
  }
  if (hours < 10) {
    return `${hours.toFixed(1)} hrs`;
  }
  return `${Math.round(hours)} hrs`;
}

export function getPendingCheckInItems(
  transactions: Transaction[],
  today: string
): Transaction[] {
  const earliest = addDays(today, -7);
  return transactions
    .filter(
      (tx) =>
        tx.type === 'Expense' &&
        tx.source !== 'calendar' &&
        tx.verdict === null &&
        tx.date >= earliest &&
        tx.date < today
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
}

export interface RegretCategoryStat {
  categoryName: string;
  totalRated: number;
  worthItCount: number;
  mehCount: number;
  regretCount: number;
  regretAmount: number;
  regretShare: number;
}

export interface RegretInsights {
  ratedCount: number;
  regretCount: number;
  regretRate: number;
  regrettedSpend: number;
  workHoursLost: number;
  futureValueLost: number;
  categories: RegretCategoryStat[];
}

export function computeRegretInsights(
  transactions: Transaction[],
  hourlyRate: number,
  preRetirementReturn: number,
  yearsToRetirement: number
): RegretInsights {
  const rated = transactions.filter(
    (tx) => tx.type === 'Expense' && tx.verdict !== null
  );
  const regretCount = rated.filter((t) => t.verdict === 'Regret').length;
  const regrettedSpend = round2(
    rated.filter((t) => t.verdict === 'Regret').reduce((s, t) => s + t.amount, 0)
  );
  const byCat = new Map<string, RegretCategoryStat>();
  for (const tx of rated) {
    let stat = byCat.get(tx.categoryName);
    if (!stat) {
      stat = {
        categoryName: tx.categoryName,
        totalRated: 0,
        worthItCount: 0,
        mehCount: 0,
        regretCount: 0,
        regretAmount: 0,
        regretShare: 0,
      };
      byCat.set(tx.categoryName, stat);
    }
    stat.totalRated += 1;
    if (tx.verdict === 'Worth it') stat.worthItCount += 1;
    else if (tx.verdict === 'Unsure' || (tx.verdict as string) === 'Meh') stat.mehCount += 1;
    else if (tx.verdict === 'Regret') {
      stat.regretCount += 1;
      stat.regretAmount = round2(stat.regretAmount + tx.amount);
    }
  }
  const categories = [...byCat.values()]
    .map((c) => ({
      ...c,
      regretShare: c.totalRated > 0 ? c.regretCount / c.totalRated : 0,
    }))
    .sort((a, b) => b.regretShare - a.regretShare || b.totalRated - a.totalRated);

  return {
    ratedCount: rated.length,
    regretCount,
    regretRate: rated.length > 0 ? regretCount / rated.length : 0,
    regrettedSpend,
    workHoursLost: computeLifeHours(regrettedSpend, hourlyRate),
    futureValueLost: computeFutureValue(regrettedSpend, preRetirementReturn, yearsToRetirement),
    categories,
  };
}

export function daysUntilTarget(targetDate: string, today: string): number {
  return diffDays(today, targetDate);
}

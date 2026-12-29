import type { HealthProfile, Transaction } from '../types';
import { addMonthsToMonth, mean, round2 } from './format';
import { computeMonthlyTotals } from './ledger';

export interface HealthScoreItem {
  number: number;
  question: string;
  answer: string;
  ratioLabel: string;
  score: number;
  max: number;
  remark: string;
}

export interface HealthScoreResult {
  total: number;
  rating: string;
  items: HealthScoreItem[];
  topGaps: HealthScoreItem[];
  monthlyIncome: number;
  monthlyExpense: number;
}

export function getHealthRating(score: number): string {
  if (score >= 80) return 'Excellent';
  if (score >= 70) return 'Very Good';
  if (score >= 60) return 'Good';
  if (score >= 50) return 'Satisfactory';
  if (score >= 40) return 'Needs Improvement';
  return 'Needs Focus';
}

export function computeHealthScore(
  profile: HealthProfile,
  transactions: Transaction[],
  currentMonth: string
): HealthScoreResult {
  const start = addMonthsToMonth(currentMonth, -12);
  const end = addMonthsToMonth(currentMonth, -1);
  const totals = computeMonthlyTotals(transactions, start, end);
  const monthlyIncome = round2(mean(totals.map((t) => t.income)));
  const monthlyExpense = round2(mean(totals.map((t) => t.expense)));
  const savings = round2(monthlyIncome - monthlyExpense);

  const emiTotals = totals.map((t) =>
    transactions
      .filter(
        (tx) =>
          tx.type === 'Expense' &&
          tx.date.slice(0, 7) === t.month &&
          tx.categoryName.toLowerCase().includes('emi')
      )
      .reduce((s, tx) => s + tx.amount, 0)
  );
  const monthlyEmi = round2(mean(emiTotals));

  const emergencyFund = profile.emergencyFund === 'auto' ? 0 : profile.emergencyFund;

  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

  const saveRatio = monthlyIncome > 0 ? savings / monthlyIncome : 0;
  const savePts =
    monthlyIncome <= 0 ? 0 : saveRatio > 0.3 ? 15 : saveRatio > 0.2 ? 8 : saveRatio > 0.1 ? 5 : 0;

  const expRatio = monthlyIncome > 0 ? monthlyExpense / monthlyIncome : 1;
  const expPts =
    monthlyIncome <= 0
      ? 0
      : expRatio < 0.3
        ? 15
        : expRatio < 0.4
          ? 8
          : expRatio < 0.5
            ? 5
            : expRatio < 0.7
              ? 2
              : 0;

  const emiRatio = monthlyIncome > 0 ? monthlyEmi / monthlyIncome : 1;
  const emiPts =
    monthlyIncome <= 0
      ? 0
      : emiRatio < 0.1
        ? 15
        : emiRatio < 0.2
          ? 8
          : emiRatio < 0.3
            ? 5
            : emiRatio < 0.5
              ? 2
              : 0;

  const efMonths = monthlyExpense > 0 ? emergencyFund / monthlyExpense : 0;
  const efPts =
    monthlyExpense <= 0 ? 0 : efMonths > 6 ? 10 : efMonths > 4 ? 6 : efMonths > 2 ? 4 : 0;

  const lifeTarget = monthlyIncome * 12 * 10;
  const lifeRatio = lifeTarget > 0 ? profile.lifeCover / lifeTarget : 0;
  const lifePts =
    lifeTarget <= 0 ? 0 : lifeRatio > 0.8 ? 15 : lifeRatio > 0.5 ? 8 : lifeRatio > 0.25 ? 5 : 0;

  const healthTarget = monthlyIncome * 12;
  const healthRatio = healthTarget > 0 ? profile.healthCover / healthTarget : 0;
  const healthPts =
    healthTarget <= 0
      ? 0
      : healthRatio > 1
        ? 15
        : healthRatio > 0.6
          ? 8
          : healthRatio > 0.25
            ? 5
            : 0;

  const fmt = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

  const items: HealthScoreItem[] = [
    {
      number: 1,
      question: 'Monthly income',
      answer: fmt(monthlyIncome),
      ratioLabel: 'Mean of last 12 full months',
      score: 0,
      max: 0,
      remark: 'Informational baseline',
    },
    {
      number: 2,
      question: 'Savings per month',
      answer: fmt(savings),
      ratioLabel: pct(saveRatio),
      score: savePts,
      max: 15,
      remark: 'Target above 30% of income',
    },
    {
      number: 3,
      question: 'Expense per month',
      answer: fmt(monthlyExpense),
      ratioLabel: pct(expRatio),
      score: expPts,
      max: 15,
      remark: 'Target below 30% of income',
    },
    {
      number: 4,
      question: 'Tracks income and expense monthly',
      answer: profile.tracksBudget ? 'Yes' : 'No',
      ratioLabel: profile.tracksBudget ? 'Yes' : 'No',
      score: profile.tracksBudget ? 10 : 0,
      max: 10,
      remark: 'Review income and spending every month',
    },
    {
      number: 5,
      question: 'EMI per month',
      answer: fmt(monthlyEmi),
      ratioLabel: pct(emiRatio),
      score: emiPts,
      max: 15,
      remark: 'Keep EMIs below 10% of income',
    },
    {
      number: 6,
      question: 'Emergency fund',
      answer: fmt(emergencyFund),
      ratioLabel: `${efMonths.toFixed(1)} mo`,
      score: efPts,
      max: 10,
      remark: 'Hold above 6 months of expenses',
    },
    {
      number: 7,
      question: 'Life insurance cover',
      answer: fmt(profile.lifeCover),
      ratioLabel: pct(lifeRatio),
      score: lifePts,
      max: 15,
      remark: 'Insurance cover — 10 times annual income',
    },
    {
      number: 8,
      question: 'Health insurance cover',
      answer: fmt(profile.healthCover),
      ratioLabel: pct(healthRatio),
      score: healthPts,
      max: 15,
      remark: 'Health cover — at least 1× annual income',
    },
    {
      number: 9,
      question: 'Will written or family informed',
      answer: profile.hasWill ? 'Yes' : 'No',
      ratioLabel: profile.hasWill ? 'Yes' : 'No',
      score: profile.hasWill ? 5 : 0,
      max: 5,
      remark: 'Document nominees and estate plan',
    },
  ];

  const total = items.reduce((sum, i) => sum + i.score, 0);
  const topGaps = items
    .filter((i) => i.max > 0 && i.score < i.max)
    .sort((a, b) => b.max - b.score - (a.max - a.score));

  return {
    total,
    rating: getHealthRating(total),
    items,
    topGaps,
    monthlyIncome,
    monthlyExpense,
  };
}

import type { HealthProfile, NetWorthSnapshot, Transaction } from '../types';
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
  totalInvestments: number;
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
  latestSnapshot: NetWorthSnapshot | null,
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

  const s = latestSnapshot;
  // Section 11.3: includes residentialProperty in totalInvestments
  const totalInvestments = s
    ? round2(
        s.cashBank +
          s.fixedDeposit +
          s.stocks +
          s.mutualFunds +
          s.epf +
          s.ppf +
          s.gratuitySuper +
          s.goldSilver +
          s.crypto +
          s.realEstateInvestment +
          s.residentialProperty
      )
    : 0;

  const liquidCashFD = s ? s.cashBank + s.fixedDeposit : 0;
  const emergencyFund =
    profile.emergencyFund === 'auto' ? liquidCashFD : profile.emergencyFund;
  const equity = s ? s.stocks + s.mutualFunds : 0;
  const property = s ? s.realEstateInvestment + s.residentialProperty : 0;
  const govSchemes = s ? s.epf + s.ppf + s.gratuitySuper : 0;
  const goldOther = s ? s.goldSilver + s.crypto : 0;

  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

  const saveRatio = monthlyIncome > 0 ? savings / monthlyIncome : 0;
  const savePts =
    monthlyIncome <= 0 ? 0 : saveRatio > 0.3 ? 10 : saveRatio > 0.2 ? 5 : saveRatio > 0.1 ? 3 : 0;

  const expRatio = monthlyIncome > 0 ? monthlyExpense / monthlyIncome : 1;
  const expPts =
    monthlyIncome <= 0
      ? 0
      : expRatio < 0.3
        ? 10
        : expRatio < 0.4
          ? 5
          : expRatio < 0.5
            ? 3
            : expRatio < 0.7
              ? 1
              : 0;

  const emiRatio = monthlyIncome > 0 ? monthlyEmi / monthlyIncome : 1;
  const emiPts =
    monthlyIncome <= 0
      ? 0
      : emiRatio < 0.1
        ? 10
        : emiRatio < 0.2
          ? 5
          : emiRatio < 0.3
            ? 3
            : emiRatio < 0.5
              ? 1
              : 0;

  const loanRatio = totalInvestments > 0 ? profile.outstandingLoans / totalInvestments : 1;
  const loanPts =
    totalInvestments <= 0
      ? profile.outstandingLoans === 0
        ? 10
        : 0
      : loanRatio < 0.1
        ? 10
        : loanRatio < 0.2
          ? 5
          : loanRatio < 0.3
            ? 3
            : loanRatio < 0.5
              ? 1
              : 0;

  const efMonths = monthlyExpense > 0 ? emergencyFund / monthlyExpense : 0;
  const efPts =
    monthlyExpense <= 0 ? 0 : efMonths > 6 ? 5 : efMonths > 4 ? 3 : efMonths > 2 ? 2 : 0;

  const lifeTarget = monthlyIncome * 12 * 10;
  const lifeRatio = lifeTarget > 0 ? profile.lifeCover / lifeTarget : 0;
  const lifePts =
    lifeTarget <= 0 ? 0 : lifeRatio > 0.8 ? 10 : lifeRatio > 0.5 ? 5 : lifeRatio > 0.25 ? 3 : 0;

  const healthTarget = monthlyIncome * 12;
  const healthRatio = healthTarget > 0 ? profile.healthCover / healthTarget : 0;
  const healthPts =
    healthTarget <= 0
      ? 0
      : healthRatio > 1
        ? 10
        : healthRatio > 0.6
          ? 5
          : healthRatio > 0.25
            ? 3
            : 0;

  const eqRatio = totalInvestments > 0 ? equity / totalInvestments : 0;
  const eqPts =
    totalInvestments <= 0 ? 0 : eqRatio > 0.5 ? 5 : eqRatio > 0.3 ? 3 : eqRatio > 0.15 ? 2 : 0;

  const bankMonths = monthlyExpense > 0 ? liquidCashFD / monthlyExpense : 0;
  const bankPts =
    monthlyExpense <= 0 ? 0 : bankMonths > 6 ? 5 : bankMonths > 4 ? 3 : bankMonths > 2 ? 2 : 0;

  const propRatio = totalInvestments > 0 ? property / totalInvestments : 0;
  const propPts =
    totalInvestments <= 0
      ? 0
      : propRatio < 0.2
        ? 5
        : propRatio < 0.5
          ? 3
          : propRatio < 0.7
            ? 2
            : propRatio < 0.8
              ? 1
              : 0;

  const govRatio = totalInvestments > 0 ? govSchemes / totalInvestments : 0;
  const govPts =
    totalInvestments <= 0 ? 0 : govRatio < 0.2 ? 5 : govRatio < 0.5 ? 3 : govRatio < 0.7 ? 2 : 0;

  const goldRatio = totalInvestments > 0 ? goldOther / totalInvestments : 0;
  const goldPts =
    totalInvestments <= 0
      ? 0
      : goldRatio < 0.1
        ? 5
        : goldRatio < 0.2
          ? 3
          : goldRatio < 0.3
            ? 2
            : goldRatio < 0.5
              ? 1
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
      max: 10,
      remark: 'Target above 30% of income',
    },
    {
      number: 3,
      question: 'Expense per month',
      answer: fmt(monthlyExpense),
      ratioLabel: pct(expRatio),
      score: expPts,
      max: 10,
      remark: 'Target below 30% of income',
    },
    {
      number: 4,
      question: 'Tracks income and expense monthly',
      answer: profile.tracksBudget ? 'Yes' : 'No',
      ratioLabel: profile.tracksBudget ? 'Yes' : 'No',
      score: profile.tracksBudget ? 5 : 0,
      max: 5,
      remark: 'Review income and spending every month',
    },
    {
      number: 5,
      question: 'EMI per month',
      answer: fmt(monthlyEmi),
      ratioLabel: pct(emiRatio),
      score: emiPts,
      max: 10,
      remark: 'Keep EMIs below 10% of income',
    },
    {
      number: 6,
      question: 'Loans outstanding',
      answer: fmt(profile.outstandingLoans),
      ratioLabel: pct(loanRatio),
      score: loanPts,
      max: 10,
      remark: 'Keep loans below 10% of total investments',
    },
    {
      number: 7,
      question: 'Emergency fund',
      answer: fmt(emergencyFund),
      ratioLabel: `${efMonths.toFixed(1)} mo`,
      score: efPts,
      max: 5,
      remark: 'Hold above 6 months of expenses',
    },
    {
      number: 8,
      question: 'Life insurance cover',
      answer: fmt(profile.lifeCover),
      ratioLabel: pct(lifeRatio),
      score: lifePts,
      max: 10,
      remark: 'Insurance cover — 10 times annual income',
    },
    {
      number: 9,
      question: 'Health insurance cover',
      answer: fmt(profile.healthCover),
      ratioLabel: pct(healthRatio),
      score: healthPts,
      max: 10,
      remark: 'Health cover — at least 1× annual income',
    },
    {
      number: 10,
      question: 'Will written or family informed',
      answer: profile.hasWill ? 'Yes' : 'No',
      ratioLabel: profile.hasWill ? 'Yes' : 'No',
      score: profile.hasWill ? 5 : 0,
      max: 5,
      remark: 'Document nominees and estate plan',
    },
    {
      number: 11,
      question: 'Equity (stocks + mutual funds)',
      answer: fmt(equity),
      ratioLabel: pct(eqRatio),
      score: eqPts,
      max: 5,
      remark: 'Target above 50% of total investments',
    },
    {
      number: 12,
      question: 'Bank, FD and bonds',
      answer: fmt(liquidCashFD),
      ratioLabel: `${bankMonths.toFixed(1)} mo`,
      score: bankPts,
      max: 5,
      remark: 'Above 6 months of expenses',
    },
    {
      number: 13,
      question: 'Property and real estate',
      answer: fmt(property),
      ratioLabel: pct(propRatio),
      score: propPts,
      max: 5,
      remark: 'Keep below 20% for liquidity',
    },
    {
      number: 14,
      question: 'PF, PPF, NPS and govt. schemes',
      answer: fmt(govSchemes),
      ratioLabel: pct(govRatio),
      score: govPts,
      max: 5,
      remark: 'Keep below 20% for balanced growth',
    },
    {
      number: 15,
      question: 'Gold, silver and other',
      answer: fmt(goldOther),
      ratioLabel: pct(goldRatio),
      score: goldPts,
      max: 5,
      remark: 'Keep below 10% of total investments',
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
    totalInvestments,
  };
}

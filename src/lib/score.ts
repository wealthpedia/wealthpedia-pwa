import type { Transaction } from '../types';
import { clamp, round2 } from './format';
import { computeMonthlyTotals, isGoalMoney } from './ledger';

export interface ScorePart {
  key: 'savings' | 'retirement';
  label: string;
  points: number;
  max: number;
  explanation: string;
}

export interface MonthlyScoreResult {
  month: string;
  total: number;
  band: 'Excellent' | 'Strong' | 'Fair' | 'Weak' | 'At risk';
  isCurrent: boolean;
  parts: ScorePart[];
}

export function getScoreBand(score: number): MonthlyScoreResult['band'] {
  if (score >= 80) return 'Excellent';
  if (score >= 65) return 'Strong';
  if (score >= 50) return 'Fair';
  if (score >= 35) return 'Weak';
  return 'At risk';
}

export function computeMonthlyScore(
  month: string,
  transactions: Transaction[],
  monthlyInvestmentNeed: number,
  currentMonth: string
): MonthlyScoreResult {
  const mTotal = computeMonthlyTotals(transactions, month, month)[0];
  const { income, expense, investment } = mTotal;

  // 1. Savings rate (60)
  const savingsRate = income > 0 ? (income - expense) / income : 0;
  const savingsPts = income > 0 ? Math.round(60 * clamp(savingsRate / 0.4)) : 0;

  // 2. Retirement track (40)
  const goalMoney = round2(
    transactions
      .filter((tx) => tx.date.slice(0, 7) === month && isGoalMoney(tx))
      .reduce((s, tx) => s + tx.amount, 0)
  );
  const netInvest = Math.max(0, round2(investment - goalMoney));
  let retirementPts = 0;
  let retirementExpl = 'Set up your retirement plan to score this part';
  if (monthlyInvestmentNeed > 0) {
    retirementPts = Math.round(40 * clamp((investment - goalMoney) / monthlyInvestmentNeed));
    const goalNote =
      goalMoney > 0
        ? ` (₹${Math.round(goalMoney).toLocaleString('en-IN')} put towards savings goals isn't counted)`
        : '';
    retirementExpl = `Invested ₹${Math.round(netInvest).toLocaleString('en-IN')} of the ₹${Math.round(monthlyInvestmentNeed).toLocaleString('en-IN')} a month your plan needs${goalNote}`;
  } else if (monthlyInvestmentNeed === 0) {
    retirementPts = 0;
  }

  const total = savingsPts + retirementPts;

  return {
    month,
    total,
    band: getScoreBand(total),
    isCurrent: month === currentMonth,
    parts: [
      {
        key: 'savings',
        label: 'Savings rate',
        points: savingsPts,
        max: 60,
        explanation:
          income > 0
            ? `${Math.round(savingsRate * 100)}% of income kept (target 40%)`
            : 'No income logged this month',
      },
      {
        key: 'retirement',
        label: 'Retirement track',
        points: retirementPts,
        max: 40,
        explanation: retirementExpl,
      },
    ],
  };
}

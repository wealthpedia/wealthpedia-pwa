import type { RetirementPlan, Transaction } from '../types';
import { addMonthsToMonth, computeAgeFromDOB, listMonthsBetween, mean, round2, todayISO } from './format';
import { computeMonthlyTotals } from './ledger';

export interface RetirementResult {
  currentMonthlyExpense: number;
  currentAge: number;
  yearsToRetirement: number;
  expenseAfterRetirement: number;
  corpusRequired: number;
  futureValueExisting: number;
  surplusOrShortfall: number;
  monthlyInvestmentRequired: number;
  coveredPercent: number;
  yearlyProjection: { year: number; age: number; projected: number; corpus: number }[];
}

export function resolveCurrentAge(plan: RetirementPlan, asOfISO = todayISO()): number {
  if (plan.dateOfBirth) return computeAgeFromDOB(plan.dateOfBirth, asOfISO);
  return plan.currentAge;
}

export function computeRetirementPlan(
  plan: RetirementPlan,
  transactions: Transaction[],
  currentMonth: string,
  asOfISO = todayISO()
): RetirementResult {
  let currentMonthlyExpense: number;
  if (plan.currentMonthlyExpense === 'auto') {
    const start = addMonthsToMonth(currentMonth, -12);
    const end = addMonthsToMonth(currentMonth, -1);
    const totals = computeMonthlyTotals(transactions, start, end);
    currentMonthlyExpense = round2(mean(totals.map((t) => t.expense)));
  } else {
    currentMonthlyExpense = plan.currentMonthlyExpense;
  }

  const currentAge = resolveCurrentAge(plan, asOfISO);
  const n = Math.max(0, plan.retirementAge - currentAge);
  const yearsInRetirement = Math.max(0, plan.lifeExpectancy - plan.retirementAge);

  const expenseAfterRetirement =
    currentMonthlyExpense * Math.pow(1 + plan.inflation, n);
  const corpusRequired = expenseAfterRetirement * yearsInRetirement * 12;
  const futureValueExisting =
    plan.existingInvestment * Math.pow(1 + plan.preRetirementReturn, n);
  const surplusOrShortfall = futureValueExisting - corpusRequired;

  let monthlyInvestmentRequired = 0;
  if (surplusOrShortfall < 0 && n > 0) {
    const r = plan.preRetirementReturn / 12;
    const N = n * 12;
    if (r === 0) {
      monthlyInvestmentRequired = -surplusOrShortfall / N;
    } else {
      monthlyInvestmentRequired =
        (-surplusOrShortfall * r) / (Math.pow(1 + r, N) - 1);
    }
  }

  const coveredPercent =
    corpusRequired > 0 ? Math.min(100, (futureValueExisting / corpusRequired) * 100) : 100;

  const baseYear = Number(asOfISO.slice(0, 4));
  const steps = Math.max(1, Math.ceil(n));
  const yearlyProjection: RetirementResult['yearlyProjection'] = [];
  for (let i = 0; i <= steps; i++) {
    const t = Math.min(n, i);
    yearlyProjection.push({
      year: baseYear + i,
      age: Math.round((currentAge + t) * 10) / 10,
      projected: Math.round(
        plan.existingInvestment * Math.pow(1 + plan.preRetirementReturn, t)
      ),
      corpus: Math.round(corpusRequired),
    });
  }

  return {
    currentMonthlyExpense: round2(currentMonthlyExpense),
    currentAge,
    yearsToRetirement: n,
    expenseAfterRetirement: Math.round(expenseAfterRetirement),
    corpusRequired: Math.round(corpusRequired),
    futureValueExisting: Math.round(futureValueExisting),
    surplusOrShortfall: Math.round(surplusOrShortfall),
    monthlyInvestmentRequired: Math.round(monthlyInvestmentRequired),
    coveredPercent,
    yearlyProjection,
  };
}

export function getAutoMonthlyExpense(
  transactions: Transaction[],
  currentMonth: string
): number {
  const months = listMonthsBetween(
    addMonthsToMonth(currentMonth, -12),
    addMonthsToMonth(currentMonth, -1)
  );
  const totals = computeMonthlyTotals(transactions, months[0], months[months.length - 1]);
  return round2(mean(totals.map((t) => t.expense)));
}

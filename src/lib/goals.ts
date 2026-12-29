import type { Category, Goal, Transaction } from '../types';
import { addMonthsToMonth, diffDays, listMonthsBetween, mean, round2 } from './format';
import { computeMonthlyTotals } from './ledger';

export interface GoalView {
  goal: Goal;
  percent: number;
  remaining: number;
  reached: boolean;
  targetPassed: boolean;
  monthlyNeeded: number | null;
}

export function evaluateGoal(goal: Goal, today: string): GoalView {
  const percent = goal.target > 0 ? Math.min(100, (goal.saved / goal.target) * 100) : 0;
  const remaining = round2(Math.max(0, goal.target - goal.saved));
  const reached = goal.saved >= goal.target && goal.target > 0;
  let targetPassed = false;
  let monthlyNeeded: number | null = null;
  if (goal.targetDate && !reached) {
    const days = diffDays(today, goal.targetDate);
    if (days < 0) {
      targetPassed = true;
    } else {
      const monthsLeft = days / 30.44;
      monthlyNeeded = round2(remaining / Math.max(1, monthsLeft));
    }
  }
  return { goal, percent, remaining, reached, targetPassed, monthlyNeeded };
}

export function suggestEmergencyFundTarget(
  transactions: Transaction[],
  currentMonth: string
): number {
  const months = listMonthsBetween(
    addMonthsToMonth(currentMonth, -6),
    addMonthsToMonth(currentMonth, -1)
  );
  const totals = computeMonthlyTotals(transactions, months[0], months[months.length - 1]);
  const avgExp = mean(totals.map((t) => t.expense));
  return Math.max(10000, Math.round((avgExp * 6) / 1000) * 1000);
}

export function defaultGoalInvestmentCategory(categories: Category[]): string {
  const inv = categories.filter((c) => c.type === 'Investment' && !c.archived);
  const withGoal = inv.find((c) => c.name.toLowerCase().includes('goal'));
  if (withGoal) return withGoal.name;
  const exactInv = inv.find((c) => c.name.toLowerCase() === 'investment');
  if (exactInv) return exactInv.name;
  return inv[0]?.name ?? 'Investment';
}

export function getGoalsSummary(views: GoalView[]) {
  const totalSaved = round2(
    views.reduce((s, v) => s + Math.min(v.goal.saved, v.goal.target), 0)
  );
  const totalTarget = round2(views.reduce((s, v) => s + v.goal.target, 0));
  const stillToSave = round2(Math.max(0, totalTarget - totalSaved));
  const overallPercent = totalTarget > 0 ? (totalSaved / totalTarget) * 100 : 0;
  const reachedCount = views.filter((v) => v.reached).length;
  return { totalSaved, totalTarget, stillToSave, overallPercent, reachedCount, totalCount: views.length };
}

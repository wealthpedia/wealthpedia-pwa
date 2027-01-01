import type { Transaction } from '../types';
import {
  addDays,
  addMonthsToMonth,
  clamp,
  daysInMonth,
  formatMonthShort,
  listMonthsBetween,
  mean,
  todayISO,
} from './format';

/** Canonical formula identifier stored/displayed with every computed snapshot. */
export const MONEY_SCORE_FORMULA_VERSION = 'money-score-v1';

export type MoneyScoreBand =
  | 'Exceptional'
  | 'Excellent'
  | 'Good'
  | 'Fair'
  | 'Needs improvement'
  | 'Poor'
  | 'Building';

export interface MoneyScoreSubMeasure {
  key: string;
  label: string;
  points: number; // full precision inside allocated max
  max: number;
  available: boolean;
  provisional?: boolean;
  explanation: string;
}

export interface MoneyScorePillar {
  key: string;
  label: string;
  points: number; // full precision normalized to [0, max] if available
  max: number;
  available: boolean;
  provisional: boolean;
  explanation: string;
  subMeasures: MoneyScoreSubMeasure[];
}

export interface CategoryBenchmark {
  categoryName: string;
  m1Spend: number;
  m2Spend: number;
  m3Spend: number;
  avg3Month: number;
  expectedToDate: number;
  actualToDate: number;
  variancePct: number | null; // negative = below expected pace, positive = above
  scoreOutOf10: number | null;
  status: 'on_track' | 'watch' | 'over' | 'insufficient_history';
}

export interface MoneyScoreResult {
  month: string;
  formulaVersion: string;
  rawTotal: number; // full precision 0..100
  total: number; // rounded for display 0..100
  band: MoneyScoreBand;
  isCurrent: boolean;
  provisional: boolean;
  insufficientData: boolean;
  elapsedDays: number;
  totalDays: number;
  completedMonthsUsed: number;
  mainDriver: string;
  pillars: MoneyScorePillar[];
  categoryBenchmarks: CategoryBenchmark[];
}

/** Proposed bands from Wealthpedia Money Score Specification (Section 10). */
export function getMoneyScoreBand(score: number, insufficientData = false): MoneyScoreBand {
  if (insufficientData) return 'Building';
  if (score >= 90) return 'Exceptional';
  if (score >= 80) return 'Excellent';
  if (score >= 70) return 'Good';
  if (score >= 60) return 'Fair';
  if (score >= 40) return 'Needs improvement';
  return 'Poor';
}

function interpolate(x: number, knots: [number, number][]): number {
  if (knots.length === 0) return 0;
  if (x <= knots[0][0]) return knots[0][1];
  if (x >= knots[knots.length - 1][0]) return knots[knots.length - 1][1];
  for (let i = 0; i < knots.length - 1; i++) {
    const [x0, y0] = knots[i];
    const [x1, y1] = knots[i + 1];
    if (x >= x0 && x <= x1) {
      const t = x1 - x0 === 0 ? 0 : (x - x0) / (x1 - x0);
      return y0 + t * (y1 - y0);
    }
  }
  return knots[knots.length - 1][1];
}

function sumByType(
  txs: Transaction[],
  month: string,
  type: Transaction['type'],
  maxDay?: number
): number {
  let total = 0;
  for (const tx of txs) {
    if (tx.amount <= 0 || tx.type !== type) continue;
    if (tx.date.length < 10 || tx.date.slice(0, 7) !== month) continue;
    if (maxDay !== undefined) {
      const d = Number(tx.date.slice(8, 10)) || 0;
      if (d > maxDay) continue;
    }
    total += tx.amount;
  }
  return total;
}

function sumCategorySpend(
  txs: Transaction[],
  month: string,
  category: string,
  maxDay?: number
): number {
  let total = 0;
  for (const tx of txs) {
    if (tx.amount <= 0 || tx.type !== 'Expense') continue;
    if (tx.categoryName !== category) continue;
    if (tx.date.length < 10 || tx.date.slice(0, 7) !== month) continue;
    if (maxDay !== undefined) {
      const d = Number(tx.date.slice(8, 10)) || 0;
      if (d > maxDay) continue;
    }
    total += tx.amount;
  }
  return total;
}

function monthHasAnyTx(txs: Transaction[], month: string): boolean {
  return txs.some((tx) => tx.amount > 0 && tx.date.length >= 7 && tx.date.slice(0, 7) === month);
}

function popStdDev(values: number[]): number {
  if (values.length === 0) return 0;
  const avg = mean(values);
  const sq = values.reduce((s, v) => s + (v - avg) * (v - avg), 0);
  return Math.sqrt(sq / values.length);
}

function buildPillar(
  key: string,
  label: string,
  maxPts: number,
  subs: MoneyScoreSubMeasure[],
  fallbackExplanation: string
): MoneyScorePillar {
  const avail = subs.filter((s) => s.available);
  if (avail.length === 0) {
    return {
      key,
      label,
      points: 0,
      max: maxPts,
      available: false,
      provisional: false,
      explanation: fallbackExplanation,
      subMeasures: subs,
    };
  }
  const availPts = avail.reduce((s, x) => s + x.points, 0);
  const availMax = avail.reduce((s, x) => s + x.max, 0);
  const normalized = availMax > 0 ? (availPts / availMax) * maxPts : 0;
  const isProv = availMax < maxPts || avail.some((s) => Boolean(s.provisional));
  const expl =
    avail.length === 1
      ? avail[0].explanation
      : `${avail.length}/${subs.length} sub-measures active${isProv ? ' (provisional)' : ''}`;
  return {
    key,
    label,
    points: normalized,
    max: maxPts,
    available: true,
    provisional: isProv,
    explanation: expl,
    subMeasures: subs,
  };
}

/**
 * Computes the 0-100 transaction-driven Wealthpedia Money Score (Momentum).
 *
 * Five pillars totaling 100 points:
 *   1. Savings efficiency (30)
 *   2. Spending discipline (25): E/I ratio (10) + auto 3-mo prorated category adherence (10) + trend vs income (5)
 *   3. Investment discipline (25): investment rate (10) + contribution consistency (15)
 *   4. Income consistency (10): coefficient of variation across completed months
 *   5. Financial consistency (10): savings consistency (5) + investment consistency (5)
 */
export function computeMoneyScore(
  month: string,
  transactions: Transaction[],
  currentMonth: string,
  today?: string
): MoneyScoreResult {
  const isCurrent = month === currentMonth;
  const totalDays = daysInMonth(month);
  const resolvedToday = today ?? todayISO();
  const elapsedDays = isCurrent
    ? Math.max(
        1,
        Math.min(
          totalDays,
          resolvedToday.length >= 10 && resolvedToday.slice(0, 7) === month
            ? Number(resolvedToday.slice(8, 10)) || totalDays
            : totalDays
        )
      )
    : totalDays;
  const dayRatio = elapsedDays / totalDays;

  const prev1 = addMonthsToMonth(month, -1);
  const prev2 = addMonthsToMonth(month, -2);
  const prev3 = addMonthsToMonth(month, -3);
  const prevMonths3 = [prev3, prev2, prev1];
  const validPrev3 = prevMonths3.filter((m) => monthHasAnyTx(transactions, m));

  const maxDayOpt = isCurrent ? elapsedDays : undefined;
  const curInc = sumByType(transactions, month, 'Income', maxDayOpt);
  const curExp = sumByType(transactions, month, 'Expense', maxDayOpt);
  const curInv = sumByType(transactions, month, 'Investment', maxDayOpt);

  let weightedInc = 0;
  let weightedExp = 0;
  let weightedInv = 0;
  let totalWeight = 0;
  let windowLabel: string;

  if (isCurrent && validPrev3.length > 0) {
    for (const m of validPrev3) {
      weightedInc += sumByType(transactions, m, 'Income');
      weightedExp += sumByType(transactions, m, 'Expense');
      weightedInv += sumByType(transactions, m, 'Investment');
      totalWeight += 1;
    }
    if (curInc > 0 || curExp > 0 || curInv > 0) {
      weightedInc += curInc * dayRatio;
      weightedExp += curExp * dayRatio;
      weightedInv += curInv * dayRatio;
      totalWeight += dayRatio;
    }
    windowLabel = `Rolling ${validPrev3.length} completed mo + Day ${elapsedDays}/${totalDays}`;
  } else {
    weightedInc = curInc;
    weightedExp = curExp;
    weightedInv = curInv;
    totalWeight = monthHasAnyTx(transactions, month) ? 1 : 0;
    windowLabel = formatMonthShort(month);
  }

  const hasIncome = weightedInc > 0;

  // ---------------------------------------------------------------------------
  // PILLAR 1: Savings efficiency (30 pts)
  // ---------------------------------------------------------------------------
  let savingsRateSub: MoneyScoreSubMeasure;
  if (!hasIncome) {
    savingsRateSub = {
      key: 'savingsRate',
      label: 'Savings rate',
      points: 0,
      max: 30,
      available: false,
      explanation: 'No recorded income in this period',
    };
  } else {
    const savingsRate = (weightedInc - weightedExp) / weightedInc;
    const pts = interpolate(savingsRate, [
      [0.0, 0.0],
      [0.05, 5.0],
      [0.10, 10.0],
      [0.15, 15.0],
      [0.20, 20.0],
      [0.25, 25.0],
      [0.30, 30.0],
    ]);
    savingsRateSub = {
      key: 'savingsRate',
      label: 'Savings rate',
      points: pts,
      max: 30,
      available: true,
      provisional: isCurrent && validPrev3.length < 3,
      explanation: `${(savingsRate * 100).toFixed(1)}% kept after expenses (${windowLabel})`,
    };
  }
  const pillar1 = buildPillar(
    'savingsEfficiency',
    'Savings efficiency',
    30,
    [savingsRateSub],
    'Needs recorded income to measure savings efficiency'
  );

  // ---------------------------------------------------------------------------
  // PILLAR 2: Spending discipline (25 pts)
  // ---------------------------------------------------------------------------
  let expIncomeSub: MoneyScoreSubMeasure;
  if (!hasIncome) {
    expIncomeSub = {
      key: 'expenseToIncome',
      label: 'Expense-to-income ratio',
      points: 0,
      max: 10,
      available: false,
      explanation: 'No recorded income in this period',
    };
  } else {
    const expRatio = weightedExp / weightedInc;
    const pts = interpolate(expRatio, [
      [0.50, 10.0],
      [0.70, 8.0],
      [0.85, 5.0],
      [1.00, 0.0],
    ]);
    expIncomeSub = {
      key: 'expenseToIncome',
      label: 'Expense-to-income ratio',
      points: pts,
      max: 10,
      available: true,
      provisional: isCurrent && validPrev3.length < 3,
      explanation: `Expenses are ${(expRatio * 100).toFixed(1)}% of income (${windowLabel})`,
    };
  }

  const hasFull3Prev = validPrev3.length === 3;
  const catSet = new Set<string>();
  for (const tx of transactions) {
    if (tx.type !== 'Expense' || tx.amount <= 0 || tx.date.length < 7) continue;
    const m = tx.date.slice(0, 7);
    if (m === month || m === prev1 || m === prev2 || m === prev3) {
      catSet.add(tx.categoryName);
    }
  }
  const sortedCats = Array.from(catSet).sort();
  const benchmarks: CategoryBenchmark[] = [];

  for (const cat of sortedCats) {
    const m1 = sumCategorySpend(transactions, prev1, cat);
    const m2 = sumCategorySpend(transactions, prev2, cat);
    const m3 = sumCategorySpend(transactions, prev3, cat);
    const avg3 = (m1 + m2 + m3) / 3;
    const actual = sumCategorySpend(transactions, month, cat, maxDayOpt);

    if (!hasFull3Prev || avg3 <= 0) {
      benchmarks.push({
        categoryName: cat,
        m1Spend: m1,
        m2Spend: m2,
        m3Spend: m3,
        avg3Month: avg3,
        expectedToDate: 0,
        actualToDate: actual,
        variancePct: null,
        scoreOutOf10: null,
        status: 'insufficient_history',
      });
      continue;
    }

    const expected = avg3 * dayRatio;
    const varPct = expected > 0 ? ((actual - expected) / expected) * 100 : 0;
    const catScore = interpolate(varPct, [
      [0, 10],
      [10, 8.5],
      [25, 5],
      [50, 2],
      [100, 0],
    ]);
    const status: CategoryBenchmark['status'] =
      varPct <= 5 ? 'on_track' : varPct <= 20 ? 'watch' : 'over';

    benchmarks.push({
      categoryName: cat,
      m1Spend: m1,
      m2Spend: m2,
      m3Spend: m3,
      avg3Month: avg3,
      expectedToDate: expected,
      actualToDate: actual,
      variancePct: varPct,
      scoreOutOf10: catScore,
      status,
    });
  }

  benchmarks.sort((a, b) => {
    const aElig = a.status !== 'insufficient_history' ? 0 : 1;
    const bElig = b.status !== 'insufficient_history' ? 0 : 1;
    if (aElig !== bElig) return aElig - bElig;
    return b.avg3Month - a.avg3Month;
  });

  const eligibleBenchmarks = benchmarks.filter(
    (b) => b.scoreOutOf10 !== null && b.avg3Month > 0
  );
  let categoryAdherenceSub: MoneyScoreSubMeasure;
  if (eligibleBenchmarks.length === 0) {
    categoryAdherenceSub = {
      key: 'categoryAdherence',
      label: 'Category pace vs 3-mo avg',
      points: 0,
      max: 10,
      available: false,
      explanation: 'Needs 3 completed months of category history',
    };
  } else {
    // Weighted by 3-month average with 40% dominance cap per category (Section 6.3)
    const totalAvg = eligibleBenchmarks.reduce((s, b) => s + b.avg3Month, 0);
    const cap = totalAvg * 0.4;
    let weightedSum = 0;
    let weightTotal = 0;
    let onTrackCount = 0;
    for (const b of eligibleBenchmarks) {
      const w = Math.min(b.avg3Month, cap > 0 ? cap : b.avg3Month);
      weightedSum += (b.scoreOutOf10 ?? 0) * w;
      weightTotal += w;
      if (b.status === 'on_track') onTrackCount++;
    }
    const catPts = weightTotal > 0 ? weightedSum / weightTotal : 0;
    categoryAdherenceSub = {
      key: 'categoryAdherence',
      label: 'Category pace vs 3-mo avg',
      points: catPts,
      max: 10,
      available: true,
      explanation: `${onTrackCount} of ${eligibleBenchmarks.length} categories on pace (Day ${elapsedDays} of ${totalDays})`,
    };
  }

  // Current month: rolling 30 days ending today vs prior 30 days (apples-to-apples, zero Day-1 spike).
  // Past months: full selected month vs previous full month.
  const sumInRange = (startIso: string, endIso: string, type: Transaction['type']) =>
    transactions
      .filter((tx) => tx.type === type && tx.date >= startIso && tx.date <= endIso)
      .reduce((s, tx) => s + tx.amount, 0);

  let trendCurExp: number;
  let trendCurInc: number;
  let prevCompExp: number;
  let prevCompInc: number;
  let periodNote: string;
  if (isCurrent) {
    const curStart = addDays(resolvedToday, -29);
    const prevEnd = addDays(resolvedToday, -30);
    const prevStart = addDays(resolvedToday, -59);
    trendCurExp = sumInRange(curStart, resolvedToday, 'Expense');
    trendCurInc = sumInRange(curStart, resolvedToday, 'Income');
    prevCompExp = sumInRange(prevStart, prevEnd, 'Expense');
    prevCompInc = sumInRange(prevStart, prevEnd, 'Income');
    periodNote = 'Last 30d vs prior 30d';
  } else {
    const prev1Days = daysInMonth(prev1);
    trendCurExp = curExp;
    trendCurInc = curInc;
    prevCompExp = sumByType(transactions, prev1, 'Expense', prev1Days);
    prevCompInc = sumByType(transactions, prev1, 'Income', prev1Days);
    periodNote = `vs ${formatMonthShort(prev1)}`;
  }
  const fmtGrowth = (g: number) => {
    const pct = Math.round(g * 100);
    if (pct > 999) return '>+999%';
    if (pct < -999) return '<-999%';
    return `${pct >= 0 ? '+' : ''}${pct}%`;
  };
  let trendSub: MoneyScoreSubMeasure;
  if (prevCompExp <= 0 || prevCompInc <= 0 || trendCurInc <= 0) {
    trendSub = {
      key: 'spendingTrend',
      label: 'Spending trend vs income',
      points: 0,
      max: 5,
      available: false,
      explanation: isCurrent
        ? 'Needs 60 days of income and expense history'
        : 'Needs comparable income and expense in previous month',
    };
  } else {
    const expGrowth = (trendCurExp - prevCompExp) / prevCompExp;
    const incGrowth = (trendCurInc - prevCompInc) / prevCompInc;
    const spread = incGrowth - expGrowth;
    const pts = interpolate(spread, [
      [-0.25, 0.0],
      [-0.10, 1.5],
      [0.0, 3.5],
      [0.10, 5.0],
    ]);
    const expPct = fmtGrowth(expGrowth);
    const incPct = fmtGrowth(incGrowth);
    trendSub = {
      key: 'spendingTrend',
      label: 'Spending trend vs income',
      points: pts,
      max: 5,
      available: true,
      explanation: `Expense ${expPct} vs income ${incPct} (${periodNote})`,
    };
  }

  const pillar2 = buildPillar(
    'spendingDiscipline',
    'Spending discipline',
    25,
    [expIncomeSub, categoryAdherenceSub, trendSub],
    'Needs more spending and income history'
  );

  // ---------------------------------------------------------------------------
  // PILLAR 3: Investment discipline (25 pts)
  // ---------------------------------------------------------------------------
  let invRateSub: MoneyScoreSubMeasure;
  if (!hasIncome) {
    invRateSub = {
      key: 'investmentRate',
      label: 'Investment-to-income ratio',
      points: 0,
      max: 10,
      available: false,
      explanation: 'No recorded income in this period',
    };
  } else {
    const invRate = weightedInv / weightedInc;
    const pts = interpolate(invRate, [
      [0.0, 0.0],
      [0.10, 5.0],
      [0.20, 8.0],
      [0.30, 10.0],
    ]);
    invRateSub = {
      key: 'investmentRate',
      label: 'Investment-to-income ratio',
      points: pts,
      max: 10,
      available: true,
      provisional: isCurrent && validPrev3.length < 3,
      explanation: `${(invRate * 100).toFixed(1)}% of income invested (${windowLabel})`,
    };
  }

  const trailing6 = listMonthsBetween(addMonthsToMonth(month, -5), month);
  const eligible6 = trailing6.filter((m) => monthHasAnyTx(transactions, m));
  const invMonths6 = eligible6.filter((m) => sumByType(transactions, m, 'Investment') > 0).length;

  let invConsistencySub15: MoneyScoreSubMeasure;
  if (eligible6.length < 2) {
    invConsistencySub15 = {
      key: 'contributionConsistency',
      label: 'Contribution consistency',
      points: 0,
      max: 15,
      available: false,
      explanation: 'Needs at least 2 active months of history',
    };
  } else {
    invConsistencySub15 = {
      key: 'contributionConsistency',
      label: 'Contribution consistency',
      points: (invMonths6 / eligible6.length) * 15,
      max: 15,
      available: true,
      provisional: eligible6.length < 6,
      explanation: `Invested in ${invMonths6} of ${eligible6.length} active months`,
    };
  }

  const pillar3 = buildPillar(
    'investmentDiscipline',
    'Investment discipline',
    25,
    [invRateSub, invConsistencySub15],
    'Needs income and investment history'
  );

  // ---------------------------------------------------------------------------
  // PILLAR 4: Income consistency (10 pts)
  // ---------------------------------------------------------------------------
  const incWindow = isCurrent ? listMonthsBetween(addMonthsToMonth(month, -6), prev1) : trailing6;
  const validIncomes = incWindow
    .map((m) => sumByType(transactions, m, 'Income'))
    .filter((v) => v > 0);

  let incomeCvSub: MoneyScoreSubMeasure;
  if (validIncomes.length < 3) {
    incomeCvSub = {
      key: 'incomeVariability',
      label: 'Income stability (CV)',
      points: 0,
      max: 10,
      available: false,
      explanation: `Not enough history (needs 3 completed months of income; ${validIncomes.length} found)`,
    };
  } else {
    const avgInc = mean(validIncomes);
    const cv = avgInc > 0 ? popStdDev(validIncomes) / avgInc : 0;
    const pts = interpolate(cv, [
      [0.10, 10.0],
      [0.25, 7.5],
      [0.50, 4.0],
      [0.80, 2.0],
      [1.20, 1.0],
    ]);
    incomeCvSub = {
      key: 'incomeVariability',
      label: 'Income stability (CV)',
      points: pts,
      max: 10,
      available: true,
      provisional: validIncomes.length < 6,
      explanation: `Variability CV ${(cv * 100).toFixed(0)}% across ${validIncomes.length} months (neutral)`,
    };
  }
  const pillar4 = buildPillar(
    'incomeConsistency',
    'Income consistency',
    10,
    [incomeCvSub],
    'Not enough history yet (needs 3 months of income)'
  );

  // ---------------------------------------------------------------------------
  // PILLAR 5: Financial consistency (10 pts)
  // ---------------------------------------------------------------------------
  const completed6 = listMonthsBetween(addMonthsToMonth(month, -6), prev1).filter((m) =>
    monthHasAnyTx(transactions, m)
  );
  const consWindow = isCurrent && completed6.length >= 2 ? completed6 : eligible6;
  const incMonthsCons = consWindow.filter((m) => sumByType(transactions, m, 'Income') > 0);
  const posSaveMonths = incMonthsCons.filter(
    (m) => sumByType(transactions, m, 'Income') > sumByType(transactions, m, 'Expense')
  ).length;
  const invMonthsCons = consWindow.filter(
    (m) => sumByType(transactions, m, 'Investment') > 0
  ).length;

  let saveConsSub: MoneyScoreSubMeasure;
  if (incMonthsCons.length < 2) {
    saveConsSub = {
      key: 'savingsConsistency',
      label: 'Savings consistency',
      points: 0,
      max: 5,
      available: false,
      explanation: 'Needs at least 2 months with income',
    };
  } else {
    saveConsSub = {
      key: 'savingsConsistency',
      label: 'Savings consistency',
      points: (posSaveMonths / incMonthsCons.length) * 5,
      max: 5,
      available: true,
      provisional: incMonthsCons.length < 6,
      explanation: `Positive savings in ${posSaveMonths} of ${incMonthsCons.length} months`,
    };
  }

  let invConsSub5: MoneyScoreSubMeasure;
  if (consWindow.length < 2) {
    invConsSub5 = {
      key: 'investmentConsistency',
      label: 'Investment consistency',
      points: 0,
      max: 5,
      available: false,
      explanation: 'Needs at least 2 active months',
    };
  } else {
    invConsSub5 = {
      key: 'investmentConsistency',
      label: 'Investment consistency',
      points: (invMonthsCons / consWindow.length) * 5,
      max: 5,
      available: true,
      provisional: consWindow.length < 6,
      explanation: `Invested in ${invMonthsCons} of ${consWindow.length} months`,
    };
  }

  const pillar5 = buildPillar(
    'financialConsistency',
    'Financial consistency',
    10,
    [saveConsSub, invConsSub5],
    'Needs at least 2 active months'
  );

  // ---------------------------------------------------------------------------
  // Overall Money Score (normalized only over available pillars — Section 12)
  // ---------------------------------------------------------------------------
  const pillars = [pillar1, pillar2, pillar3, pillar4, pillar5];
  const availPillars = pillars.filter((p) => p.available);
  const totalAvailMax = availPillars.reduce((s, p) => s + p.max, 0);
  const sumAvailPts = availPillars.reduce((s, p) => s + p.points, 0);

  const insufficientData = totalAvailMax === 0 || totalWeight === 0;
  const rawTotal = insufficientData
    ? 0
    : clamp((sumAvailPts / totalAvailMax) * 100, 0, 100);
  const total = insufficientData ? 0 : Math.round(rawTotal);
  const provisional =
    insufficientData || totalAvailMax < 100 || pillars.some((p) => p.provisional);
  const band = getMoneyScoreBand(total, insufficientData);

  let mainDriver: string;
  if (insufficientData) {
    mainDriver = 'Log income, expenses, and investments to build your Money Score.';
  } else {
    const sortedByPct = [...availPillars].sort(
      (a, b) => b.points / b.max - a.points / a.max
    );
    const best = sortedByPct[0];
    const worst = sortedByPct[sortedByPct.length - 1];
    if (best.key === worst.key) {
      mainDriver = `Early provisional score based on ${best.label.toLowerCase()}.`;
    } else {
      mainDriver = `Strongest: ${best.label} (${Math.round((best.points / best.max) * 100)}%) · Focus: ${worst.label} (${Math.round((worst.points / worst.max) * 100)}%).`;
    }
  }

  return {
    month,
    formulaVersion: MONEY_SCORE_FORMULA_VERSION,
    rawTotal,
    total,
    band,
    isCurrent,
    provisional,
    insufficientData,
    elapsedDays,
    totalDays,
    completedMonthsUsed: validPrev3.length,
    mainDriver,
    pillars,
    categoryBenchmarks: benchmarks,
  };
}

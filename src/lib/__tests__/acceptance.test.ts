import { describe, expect, it } from 'vitest';
import { computeAutoBudget } from '../autoBudget';
import type { CalendarItem, Category, PromiseItem, RetirementPlan, Transaction } from '../../types';
import { computeSpare, computeRoundUpMonth } from '../roundup';
import { evaluatePromise } from '../promises';
import { computeFutureValue, formatLifeHours } from '../worth';
import { computeHourlyRate } from '../ledger';
import { computeMoneyScore, MONEY_SCORE_FORMULA_VERSION } from '../score';
import { computeRetirementPlan } from '../retirement';
import {
  evaluateCalendarItem,
  nextDueDate,
  countPaymentsLeft,
  planAutoPostFixedItems,
} from '../calendar';
import { computeCashFlowForecast } from '../forecast';
import { computeStreaks } from '../streaks';
import { computeLifestyleCreep } from '../creep';
import { computeSmallLeaks } from '../leaks';
import {
  computeWeeklyReview,
  getReviewWeekStart,
  shouldShowReviewCardOnDashboard,
} from '../review';
import {
  configureCurrencyForLocale,
  formatINR,
  formatINRShort,
  getCurrencyCode,
  getCurrencySymbol,
} from '../format';

function makeTx(
  overrides: Partial<Transaction> & {
    date: string;
    description: string;
    amount: number;
    categoryName: string;
  }
): Transaction {
  return {
    id: overrides.id ?? `${overrides.date}-${overrides.description}-${Math.random()}`,
    createdAt: 1,
    updatedAt: 1,
    type: overrides.type ?? 'Expense',
    verdict: overrides.verdict ?? null,
    source: overrides.source ?? 'manual',
    ...overrides,
  };
}

function makeCal(
  overrides: Partial<CalendarItem> & { name: string; amount: number; dueDate: string; categoryName: string }
): CalendarItem {
  return {
    id: overrides.id ?? overrides.name,
    createdAt: 1,
    updatedAt: 1,
    kind: overrides.kind ?? 'Out',
    amountType: overrides.amountType ?? 'Fixed',
    repeat: overrides.repeat ?? 'Monthly',
    endDate: overrides.endDate ?? null,
    ...overrides,
  };
}

describe('Section 15 Acceptance Tests', () => {
  it('Test 1: Round Up spare calculation', () => {
    expect(computeSpare(340, 100)).toBe(60);
    expect(computeSpare(500, 100)).toBe(0);
    expect(computeSpare(649.5, 10)).toBe(0.5);
  });

  it('Test 2: Round Up month with boost 2x', () => {
    const txs = [
      makeTx({ date: '2026-11-01', description: 'Groceries', amount: 340, categoryName: 'Groceries' }),
      makeTx({ date: '2026-11-02', description: 'Petrol', amount: 1270, categoryName: 'Fuel' }),
    ];
    const r = computeRoundUpMonth('2026-11', txs, 100, 2, '2026-12');
    expect(r.jar).toBe(90);
    expect(r.boosted).toBe(180);
  });

  it('Test 3: Round Up ignores Pact penalty entries', () => {
    const txs = [
      makeTx({
        date: '2026-10-20',
        description: 'Pact penalty: X (2026-10)',
        amount: 340,
        categoryName: 'Shopping',
        source: 'manual',
      }),
    ];
    const r = computeRoundUpMonth('2026-10', txs, 100, 1, '2026-12');
    expect(r.jar).toBe(0);
    expect(r.count).toBe(0);
  });

  it('Test 4: Promise tracking across Sep–Dec', () => {
    const promise: PromiseItem = {
      id: 'p1',
      createdAt: 1,
      updatedAt: 1,
      watchedCategory: 'Shopping',
      limit: 10000,
      penalty: 2000,
      investInCategory: 'PPF Account',
      sinceMonth: '2026-09',
    };
    const txs = [
      makeTx({ date: '2026-10-12', description: 'Mall', amount: 12000, categoryName: 'Shopping' }),
      makeTx({
        date: '2026-10-25',
        description: 'Pact penalty: Shopping (2026-10)',
        amount: 2000,
        categoryName: 'PPF Account',
        type: 'Investment',
        source: 'promise',
      }),
      makeTx({ date: '2026-11-15', description: 'Clothes', amount: 11000, categoryName: 'Shopping' }),
      makeTx({ date: '2026-12-03', description: 'Socks', amount: 500, categoryName: 'Shopping' }),
    ];
    const view = evaluatePromise(promise, txs, '2026-12');
    expect(view.currentBroken).toBe(false);
    expect(view.unpaidMonths).toEqual(['2026-11']);
    expect(view.keptCount).toBe(1);
    expect(view.keptStreak).toBe(0);
  });

  it('Test 5: Life hours for ₹800 with income ₹2,59,349 and 176 hours', () => {
    const hourly = computeHourlyRate(259349, 176);
    expect(formatLifeHours(800, hourly)).toBe('33 min');
  });

  it('Test 6: Future value of ₹800 at 12% for 12.2 years', () => {
    const fv = computeFutureValue(800, 0.12, 12.2);
    expect(Math.round(fv)).toBe(3188);
  });

  it('Test 7: Money score 5 pillars & Section 13 elapsed-day category benchmark', () => {
    // Section 13 example: Sep 9,000, Oct 12,000, Nov 9,000 -> avg 10,000
    // Dec 15 of 31 -> expected 10,000 * 15 / 31 = 4,838.71; actual 4,200 -> -13.2%
    const txs = [
      makeTx({ date: '2026-09-01', description: 'Salary', amount: 100000, categoryName: 'Salary', type: 'Income' }),
      makeTx({ date: '2026-09-05', description: 'Groceries', amount: 9000, categoryName: 'Groceries' }),
      makeTx({ date: '2026-09-10', description: 'SIP', amount: 25000, categoryName: 'Mutual Fund SIP', type: 'Investment' }),
      makeTx({ date: '2026-10-01', description: 'Salary', amount: 100000, categoryName: 'Salary', type: 'Income' }),
      makeTx({ date: '2026-10-05', description: 'Groceries', amount: 12000, categoryName: 'Groceries' }),
      makeTx({ date: '2026-10-10', description: 'SIP', amount: 25000, categoryName: 'Mutual Fund SIP', type: 'Investment' }),
      makeTx({ date: '2026-11-01', description: 'Salary', amount: 100000, categoryName: 'Salary', type: 'Income' }),
      makeTx({ date: '2026-11-05', description: 'Groceries', amount: 9000, categoryName: 'Groceries' }),
      makeTx({ date: '2026-11-10', description: 'SIP', amount: 25000, categoryName: 'Mutual Fund SIP', type: 'Investment' }),
      makeTx({ date: '2026-12-01', description: 'Salary', amount: 100000, categoryName: 'Salary', type: 'Income' }),
      makeTx({ date: '2026-12-10', description: 'Groceries', amount: 4200, categoryName: 'Groceries' }),
      makeTx({ date: '2026-12-12', description: 'SIP', amount: 25000, categoryName: 'Mutual Fund SIP', type: 'Investment' }),
    ];
    const res = computeMoneyScore('2026-12', txs, '2026-12', '2026-12-15');
    expect(res.formulaVersion).toBe(MONEY_SCORE_FORMULA_VERSION);
    expect(res.pillars).toHaveLength(5);
    expect(res.pillars.map((p) => p.max)).toEqual([30, 25, 25, 10, 10]);
    const groc = res.categoryBenchmarks.find((b) => b.categoryName === 'Groceries')!;
    expect(groc.avg3Month).toBe(10000);
    expect(Math.abs(groc.expectedToDate - 4838.71)).toBeLessThan(0.05);
    expect(Math.abs((groc.variancePct ?? 0) - (-13.2))).toBeLessThan(0.1);
    expect(groc.status).toBe('on_track');
    expect(res.total).toBeGreaterThanOrEqual(85);
  });

  it('Test 7b: Money score missing data returns Building without dividing by zero', () => {
    const empty = computeMoneyScore('2026-12', [], '2026-12', '2026-12-15');
    expect(empty.insufficientData).toBe(true);
    expect(empty.band).toBe('Building');
    expect(empty.total).toBe(0);
  });

  it('Test 8: Retirement plan example from Section 11.2', () => {
    const plan: RetirementPlan = {
      id: 'default',
      createdAt: 1,
      updatedAt: 1,
      currentMonthlyExpense: 133647,
      dateOfBirth: null,
      currentAge: 45.83,
      retirementAge: 58,
      lifeExpectancy: 80,
      existingInvestment: 5000000,
      inflation: 0.06,
      postRetirementReturn: 0.09,
      preRetirementReturn: 0.12,
    };
    const r = computeRetirementPlan(plan, [], '2026-11', '2026-11-25');
    // Within 0.1% due to workbook unrounded DOB age (~45.8329) vs literal 45.83
    expect(Math.abs(r.monthlyInvestmentRequired - 158281)).toBeLessThan(100);
  });

  it('Test 9: Monthly item due 31 Jan 2027 moves to 28 Feb 2027', () => {
    const item = makeCal({ name: 'Rent', amount: 15000, dueDate: '2027-01-31', categoryName: 'House Rent' });
    expect(nextDueDate(item)).toBe('2027-02-28');
    // With anchorDay preserved, the following month returns to 31 Mar 2027!
    expect(nextDueDate({ ...item, dueDate: '2027-02-28', anchorDay: 31 })).toBe('2027-03-31');
  });

  it('Test 10: Forecast expectedIncome equals income so far when above median', () => {
    const txs = [
      makeTx({ date: '2026-10-01', description: 'Sal', amount: 100000, categoryName: 'Salary', type: 'Income' }),
      makeTx({ date: '2026-11-01', description: 'Sal', amount: 100000, categoryName: 'Salary', type: 'Income' }),
      makeTx({ date: '2026-12-01', description: 'Sal+Bonus', amount: 150000, categoryName: 'Salary', type: 'Income' }),
    ];
    const f = computeCashFlowForecast(txs, [], '2026-12-10');
    expect(f.expectedIncome).toBe(150000);
  });

  it('Test 11: Streak day over the line with 1 freeze', () => {
    // 7 under days earn 1 freeze, then day 8 goes over line -> frozen, streak unchanged, freezes 0
    const txs: Transaction[] = [];
    txs.push(makeTx({ date: '2026-12-08', description: 'Splurge', amount: 500, categoryName: 'Dining' }));
    // Using fixed daily line = 100, start of 120-day window has 7+ days of 0 spend -> 2 freezes,
    // verify explicit freeze consumption logic with a controlled spend pattern:
    const res = computeStreaks(txs, [], [], 100, '2026-12-09');
    const dec8 = res.days.find((d) => d.date === '2026-12-08');
    expect(dec8?.state).toBe('frozen');
    expect(res.freezesHeld).toBe(1);
    expect(res.currentStreak).toBe(119);
  });

  it('Test 16: Yearly calendar item ₹24,000 due 10 Mar 2027 on 6 Dec 2026', () => {
    const item = makeCal({
      name: 'Insurance',
      amount: 24000,
      dueDate: '2027-03-10',
      categoryName: 'Insurance',
      repeat: 'Yearly',
    });
    const v = evaluateCalendarItem(item, [], '2026-12-06');
    expect(v.days).toBe(94);
    expect(v.countdownLabel).toBe('In 3 months');
    expect(v.setAsidePerMonth).toBe(6000);
    expect(v.steady).toBe(2000);
  });

  it('Test 17: Half-yearly item due 31 Aug 2026 moves to 28 Feb 2027', () => {
    const item = makeCal({
      name: 'Maintenance',
      amount: 12000,
      dueDate: '2026-08-31',
      categoryName: 'Maintenance',
      repeat: 'Half-yearly',
    });
    expect(nextDueDate(item)).toBe('2027-02-28');
  });

  it('Test 18 & 19: Lifestyle creep flagging rules', () => {
    const txs: Transaction[] = [];
    const earlierMonths = ['2026-06', '2026-07', '2026-08'];
    const recentMonths = ['2026-09', '2026-10', '2026-11'];
    for (const m of earlierMonths) {
      txs.push(makeTx({ date: `${m}-01`, description: 'Sal', amount: 100000, categoryName: 'Salary', type: 'Income' }));
      txs.push(makeTx({ date: `${m}-05`, description: 'Groc', amount: 10000, categoryName: 'Groceries' }));
      txs.push(makeTx({ date: `${m}-08`, description: 'Cafe', amount: 400, categoryName: 'Dining' }));
    }
    for (const m of recentMonths) {
      txs.push(makeTx({ date: `${m}-01`, description: 'Sal', amount: 105000, categoryName: 'Salary', type: 'Income' }));
      txs.push(makeTx({ date: `${m}-05`, description: 'Groc', amount: 12000, categoryName: 'Groceries' }));
      txs.push(makeTx({ date: `${m}-08`, description: 'Cafe', amount: 490, categoryName: 'Dining' }));
    }
    const c = computeLifestyleCreep(txs, [], '2026-12', 3, []);
    expect(c.creeping.map((x) => x.categoryName)).toEqual(['Groceries']);
    expect(c.creeping[0].extra).toBe(2000);
    expect(c.creeping.find((x) => x.categoryName === 'Dining')).toBeUndefined();
  });

  it('Test 20: Small leaks at ₹200 threshold', () => {
    const txs = [
      makeTx({ date: '2026-12-01', description: 'Tea', amount: 150, categoryName: 'Food' }),
      makeTx({ date: '2026-12-02', description: 'Snack', amount: 200, categoryName: 'Food' }),
      makeTx({ date: '2026-12-03', description: 'Lunch', amount: 201, categoryName: 'Food' }),
      makeTx({ date: '2026-12-04', description: 'Bill: Netflix', amount: 199, categoryName: 'Subs' }),
    ];
    const r = computeSmallLeaks(txs, '2026-12-15', 200, []);
    expect(r.current.count).toBe(2);
    expect(r.current.total).toBe(350);
  });

  it('Test 21: Weekly review window on Sunday vs Wednesday', () => {
    expect(getReviewWeekStart('2026-12-06')).toBe('2026-11-30');
    expect(shouldShowReviewCardOnDashboard('2026-12-06')).toBe(true);
    expect(shouldShowReviewCardOnDashboard('2026-12-09')).toBe(false);
  });

  it('Test 22: Weekly review win and goal choice', () => {
    const txs: Transaction[] = [
      // Prior week usual = 10000
      makeTx({ date: '2026-11-25', description: 'Spend', amount: 10000, categoryName: 'Food' }),
      // Reviewed week (30 Nov - 6 Dec) = 8000
      makeTx({ date: '2026-12-02', description: 'Spend', amount: 8000, categoryName: 'Food' }),
    ];
    const r = computeWeeklyReview(txs, [], '2026-12-06', 3000);
    expect(r.winMessage).toBe('You spent ₹2,000 less than in a usual week.');
    expect(r.choices.some((c) => c.label === 'Move ₹2,000 you kept this week into a savings goal')).toBe(true);
  });

  it('Test 23 & 24: Looks paid matching within ±20%', () => {
    const item = makeCal({ name: 'House Rent', amount: 14000, dueDate: '2026-12-05', categoryName: 'House Rent' });
    const matchTx = makeTx({ date: '2026-12-05', description: 'Rent', amount: 14000, categoryName: 'House Rent' });
    const v1 = evaluateCalendarItem(item, [matchTx], '2026-12-06');
    expect(v1.looksPaidTx?.id).toBe(matchTx.id);
    expect(nextDueDate(item)).toBe('2027-01-05');

    const smallTx = makeTx({ date: '2026-12-05', description: 'Key copy', amount: 500, categoryName: 'House Rent' });
    const v2 = evaluateCalendarItem(item, [smallTx], '2026-12-06');
    expect(v2.looksPaidTx).toBeNull();
  });

  it('Test 25: Variable calendar item expected amount = mean of 3 newest', () => {
    const item = makeCal({
      name: 'Electricity',
      amount: 2500,
      amountType: 'Variable',
      dueDate: '2026-12-15',
      categoryName: 'Electricity',
    });
    const txs = [
      makeTx({ date: '2026-08-15', description: 'EB', amount: 9000, categoryName: 'Electricity' }),
      makeTx({ date: '2026-09-15', description: 'EB', amount: 2000, categoryName: 'Electricity' }),
      makeTx({ date: '2026-10-15', description: 'EB', amount: 4000, categoryName: 'Electricity' }),
      makeTx({ date: '2026-11-15', description: 'EB', amount: 3000, categoryName: 'Electricity' }),
    ];
    expect(evaluateCalendarItem(item, txs, '2026-12-06').expected).toBe(3000);
  });

  it('Test 26: Monthly EMI payments left & end date removal', () => {
    const item = makeCal({
      name: 'EMI',
      amount: 10000,
      dueDate: '2026-12-05',
      endDate: '2027-03-05',
      categoryName: 'EMI',
    });
    expect(countPaymentsLeft(item)).toBe(4);
    expect(nextDueDate({ ...item, dueDate: '2027-03-05' })).toBeNull();
  });

  it('Once repeat guards steady division by zero', () => {
    const item = makeCal({
      name: 'Laptop',
      amount: 80000,
      dueDate: '2027-01-15',
      repeat: 'Once',
      categoryName: 'Shopping',
    });
    const v = evaluateCalendarItem(item, [], '2026-12-06');
    expect(v.steady).toBeNull();
  });

  it('Auto Budget: 6-mo avg, Option A denominator, full-month actuals & budgeted vs new totals', () => {
    const txs = [
      ...['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].map((m) =>
        makeTx({ date: `${m}-05`, description: 'Groc', amount: 10000, categoryName: 'Groceries' })
      ),
      makeTx({ date: '2026-08-05', description: 'Cafe', amount: 2000, categoryName: 'Dining Out' }),
      makeTx({ date: '2026-09-05', description: 'Cafe', amount: 4000, categoryName: 'Dining Out' }),
      makeTx({ date: '2026-10-05', description: 'Cafe', amount: 3000, categoryName: 'Dining Out' }),
      makeTx({ date: '2026-11-05', description: 'Cafe', amount: 3000, categoryName: 'Dining Out' }),
      // Older intermittent category (started Jun 2026, 0-spend gap months in Jul/Sep/Nov) -> /6 = 5,000, NOT New
      makeTx({ date: '2026-06-10', description: 'Util', amount: 10000, categoryName: 'Irregular Old' }),
      makeTx({ date: '2026-08-10', description: 'Util', amount: 10000, categoryName: 'Irregular Old' }),
      makeTx({ date: '2026-10-10', description: 'Util', amount: 10000, categoryName: 'Irregular Old' }),
      // Category started before the 6-month window with only 1 entry in Oct -> /6 = 2,000, NOT New
      makeTx({ date: '2025-11-01', description: 'Ins', amount: 12000, categoryName: 'Insurance' }),
      makeTx({ date: '2026-10-01', description: 'Ins', amount: 12000, categoryName: 'Insurance' }),
      // Dormant category (only before 6-mo window, nothing in Jun-Dec) -> omitted
      makeTx({ date: '2025-05-01', description: 'Old', amount: 500, categoryName: 'Dormant Cat' }),
      // New category with a gap month (started Aug, spent Aug & Nov only) -> /4 = 2,000
      makeTx({ date: '2026-08-12', description: 'Pet', amount: 3000, categoryName: 'Pets' }),
      makeTx({ date: '2026-11-12', description: 'Pet', amount: 5000, categoryName: 'Pets' }),
      makeTx({ date: '2026-10-10', description: 'Proj', amount: 20000, categoryName: 'Freelance', type: 'Income' }),
      makeTx({ date: '2026-11-10', description: 'Proj', amount: 30000, categoryName: 'Freelance', type: 'Income' }),
      // Current month actuals, including an entry dated after `today` (2026-12-15)
      makeTx({ date: '2026-12-10', description: 'Groc', amount: 7000, categoryName: 'Groceries' }),
      makeTx({ date: '2026-12-28', description: 'Groc late', amount: 500, categoryName: 'Groceries' }),
      makeTx({ date: '2026-12-12', description: 'NewBrand', amount: 1500, categoryName: 'Brand New Cat' }),
    ];
    const ab = computeAutoBudget('2026-12', txs, '2026-12', '2026-12-15');
    const groc = ab.expenses.find((e) => e.categoryName === 'Groceries')!;
    expect(groc.monthsUsed).toBe(6);
    expect(groc.budget).toBe(10000);
    expect(groc.actual).toBe(7500); // includes 2026-12-28 entry
    expect(groc.isNewCategory).toBe(false);

    const dining = ab.expenses.find((e) => e.categoryName === 'Dining Out')!;
    expect(dining.monthsUsed).toBe(4);
    expect(dining.budget).toBe(3000); // 12,000 / 4, NOT 12,000 / 6
    expect(dining.isNewCategory).toBe(true);

    const irregular = ab.expenses.find((e) => e.categoryName === 'Irregular Old')!;
    expect(irregular.monthsUsed).toBe(6);
    expect(irregular.budget).toBe(5000); // 30,000 / 6
    expect(irregular.isNewCategory).toBe(false);

    const ins = ab.expenses.find((e) => e.categoryName === 'Insurance')!;
    expect(ins.monthsUsed).toBe(6);
    expect(ins.budget).toBe(2000); // 12,000 / 6
    expect(ins.isNewCategory).toBe(false);

    expect(ab.expenses.find((e) => e.categoryName === 'Dormant Cat')).toBeUndefined();

    const pets = ab.expenses.find((e) => e.categoryName === 'Pets')!;
    expect(pets.monthsUsed).toBe(4); // Aug..Nov
    expect(pets.budget).toBe(2000); // 8,000 / 4
    expect(pets.isNewCategory).toBe(true);

    const brandNew = ab.expenses.find((e) => e.categoryName === 'Brand New Cat')!;
    expect(brandNew.monthsUsed).toBe(0);
    expect(brandNew.budget).toBe(0);
    expect(brandNew.status).toBe('no_history');

    // Summary separates budgeted vs unbudgeted new-category actuals
    expect(ab.totalExpenseBudget).toBe(22000); // 10k + 3k + 5k + 2k + 2k
    expect(ab.totalExpenseBudgetedActual).toBe(7500);
    expect(ab.unbudgetedExpenseActual).toBe(1500);
    expect(ab.totalExpenseActual).toBe(9000);

    const freelance = ab.incomes.find((i) => i.categoryName === 'Freelance')!;
    expect(freelance.monthsUsed).toBe(2);
    expect(freelance.budget).toBe(25000);
    expect(freelance.isNewCategory).toBe(true);
  });

  it('adapts currency symbol, grouping, and compact units to device locale', () => {
    configureCurrencyForLocale('en-US');
    expect(getCurrencyCode()).toBe('USD');
    expect(getCurrencySymbol()).toBe('$');
    expect(formatINR(125000)).toBe('$125,000');
    expect(formatINR(1000, { privacy: true })).toBe('$••••');
    expect(formatINRShort(2500000)).toBe('$2.5 M');
    expect(formatINRShort(1500000000)).toBe('$1.5 B');

    configureCurrencyForLocale('en_GB');
    expect(getCurrencyCode()).toBe('GBP');
    expect(getCurrencySymbol()).toBe('£');
    expect(formatINR(1250)).toBe('£1,250');

    configureCurrencyForLocale('de-DE');
    expect(getCurrencyCode()).toBe('EUR');
    expect(getCurrencySymbol()).toBe('€');

    configureCurrencyForLocale('ja-JP');
    expect(getCurrencyCode()).toBe('JPY');
    expect(['¥', '￥'].includes(getCurrencySymbol())).toBe(true);

    // Reset to en-IN default so other tests remain deterministic
    configureCurrencyForLocale('en-IN');
    expect(getCurrencyCode()).toBe('INR');
    expect(getCurrencySymbol()).toBe('₹');
    expect(formatINR(125000)).toBe('₹1,25,000');
    expect(formatINRShort(2500000)).toBe('₹25.0 L');
    expect(formatINRShort(15000000)).toBe('₹1.5 Cr');
  });

  it('Auto-post Fixed Money Calendar items on set date with catch-up, Once delete, and duplicate guard', () => {
    const cats: Category[] = [
      { id: 'c1', createdAt: 0, updatedAt: 0, name: 'House Rent', type: 'Expense', archived: false },
      { id: 'c2', createdAt: 0, updatedAt: 0, name: 'Salary', type: 'Income', archived: false },
      { id: 'c3', createdAt: 0, updatedAt: 0, name: 'Mutual Fund SIP', type: 'Investment', archived: false },
      { id: 'c4', createdAt: 0, updatedAt: 0, name: 'Electricity', type: 'Expense', archived: false },
    ];
    const items: CalendarItem[] = [
      // Missed 2 occurrences (Nov 1 & Dec 1); should catch up both and advance to Jan 1
      makeCal({
        id: 'rent',
        name: 'House Rent',
        kind: 'Out',
        amount: 25000,
        amountType: 'Fixed',
        dueDate: '2026-11-01',
        anchorDay: 1,
        repeat: 'Monthly',
        categoryName: 'House Rent',
      }),
      // Due today, Fixed Once; should post and delete
      makeCal({
        id: 'bonus',
        name: 'Year-end Bonus',
        kind: 'In',
        amount: 50000,
        amountType: 'Fixed',
        dueDate: '2026-12-30',
        repeat: 'Once',
        categoryName: 'Salary',
      }),
      // Investment SIP due today, endDate = today; should post and delete
      makeCal({
        id: 'sip',
        name: 'Index SIP',
        kind: 'Out',
        amount: 10000,
        amountType: 'Fixed',
        dueDate: '2026-12-30',
        repeat: 'Monthly',
        endDate: '2026-12-30',
        categoryName: 'Mutual Fund SIP',
      }),
      // Variable due today; should NOT auto-post
      makeCal({
        id: 'eb',
        name: 'Electricity Bill',
        kind: 'Out',
        amount: 3000,
        amountType: 'Variable',
        dueDate: '2026-12-30',
        repeat: 'Monthly',
        categoryName: 'Electricity',
      }),
      // Future Fixed item; should NOT auto-post
      makeCal({
        id: 'future',
        name: 'Next Month Salary',
        kind: 'In',
        amount: 100000,
        amountType: 'Fixed',
        dueDate: '2027-01-01',
        repeat: 'Monthly',
        categoryName: 'Salary',
      }),
    ];

    // Manual rent payment already logged for Nov 2 -> Nov 1 occurrence must be skipped
    const existingTxs: Transaction[] = [
      makeTx({
        id: 'manual-nov-rent',
        date: '2026-11-02',
        description: 'Rent Nov',
        amount: 25000,
        categoryName: 'House Rent',
        type: 'Expense',
        source: 'manual',
      }),
    ];

    const plan = planAutoPostFixedItems(items, existingTxs, cats, '2026-12-30', 123456);
    expect(plan.skippedDuplicates).toBe(1);
    expect(plan.toInsert.map((p) => `${p.date}:${p.description}:${p.type}:${p.amount}`)).toEqual([
      '2026-12-01:House Rent:Expense:25000',
      '2026-12-30:Year-end Bonus:Income:50000',
      '2026-12-30:Index SIP:Investment:10000',
    ]);
    expect(plan.updates.map((u) => `${u.id}:${u.dueDate}`)).toEqual(['rent:2027-01-01']);
    expect(plan.deletes.sort()).toEqual(['bonus', 'sip']);

    // Idempotent second run produces zero inserts
    const secondPlan = planAutoPostFixedItems(
      items
        .filter((i) => !plan.deletes.includes(i.id))
        .map((i) => plan.updates.find((u) => u.id === i.id) ?? i),
      [
        ...existingTxs,
        ...plan.toInsert.map((p, idx) =>
          makeTx({
            id: `posted-${idx}`,
            date: p.date,
            description: p.description,
            amount: p.amount,
            categoryName: p.categoryName,
            type: p.type,
            source: 'calendar',
          })
        ),
      ],
      cats,
      '2026-12-30',
      123457
    );
    expect(secondPlan.toInsert).toHaveLength(0);
    expect(secondPlan.updates).toHaveLength(0);
    expect(secondPlan.deletes).toHaveLength(0);
  });
});


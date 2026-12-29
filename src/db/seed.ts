import { db, makeDefaultHealthProfile, makeDefaultRetirementPlan, makeDefaultSettings } from './index';
import type {
  CalendarItem,
  Category,
  Goal,
  JarItem,
  NetWorthSnapshot,
  NetWorthYearly,
  PromiseItem,
  Transaction,
  WeeklyReview,
} from '../types';
import {
  addDays,
  addMonthsToDate,
  addMonthsToMonth,
  daysInMonth,
  listMonthsBetween,
  mondayOfWeek,
  todayISO,
  uuid,
} from '../lib/format';

const BASE_CATEGORIES: Omit<Category, 'id' | 'createdAt' | 'updatedAt' | 'archived'>[] = [
  { name: 'Salary', type: 'Income', segment: 'Fixed', head: 'none' },
  { name: 'Bonus / Dividends', type: 'Income', segment: 'Variable', head: 'none' },
  { name: 'Freelance', type: 'Income', segment: 'Variable', head: 'none' },
  { name: 'House Rent', type: 'Expense', segment: 'Fixed', head: 'Need' },
  { name: 'Loan EMI', type: 'Expense', segment: 'Fixed', head: 'Need' },
  { name: 'Electricity Bill', type: 'Expense', segment: 'Variable', head: 'Need' },
  { name: 'Mobile & WiFi', type: 'Expense', segment: 'Fixed', head: 'Need' },
  { name: 'Groceries', type: 'Expense', segment: 'Variable', head: 'Need' },
  { name: 'Vegetables & Dairy', type: 'Expense', segment: 'Variable', head: 'Need' },
  { name: 'Fuel / Petrol', type: 'Expense', segment: 'Variable', head: 'Need' },
  { name: 'Medical & Pharmacy', type: 'Expense', segment: 'Variable', head: 'Need' },
  { name: 'School Fees', type: 'Expense', segment: 'Fixed', head: 'Need' },
  { name: 'Health Insurance', type: 'Expense', segment: 'Fixed', head: 'Need' },
  { name: 'Vehicle Insurance', type: 'Expense', segment: 'Fixed', head: 'Need' },
  { name: 'Food & Snacks', type: 'Expense', segment: 'Variable', head: 'Want' },
  { name: 'Dining Out', type: 'Expense', segment: 'Variable', head: 'Want' },
  { name: 'Shopping', type: 'Expense', segment: 'Variable', head: 'Want' },
  { name: 'Travel & Commute', type: 'Expense', segment: 'Variable', head: 'Want' },
  { name: 'Entertainment', type: 'Expense', segment: 'Variable', head: 'Want' },
  { name: 'Subscriptions', type: 'Expense', segment: 'Fixed', head: 'Want' },
  { name: 'Personal Care', type: 'Expense', segment: 'Variable', head: 'Want' },
  { name: 'Festival & Gifts', type: 'Expense', segment: 'Variable', head: 'Want' },
  { name: 'Miscellaneous Expenses', type: 'Expense', segment: 'Variable', head: 'Want' },
  { name: 'PPF Account', type: 'Investment', segment: 'Variable', head: 'Saving' },
  { name: 'Mutual Fund SIP', type: 'Investment', segment: 'Fixed', head: 'Saving' },
  { name: 'Investment', type: 'Investment', segment: 'Fixed', head: 'Saving' },
  { name: 'Goal Savings', type: 'Investment', segment: 'Variable', head: 'Saving' },
  { name: 'Self Transfer', type: 'Other', segment: 'Variable', head: 'none' },
];

// Deterministic pseudo-random helper so demo data is stable & repeatable
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function loadDemoData(): Promise<void> {
  const now = Date.now();
  const today = todayISO();
  const curMonth = today.slice(0, 7);
  const startMonth = addMonthsToMonth(curMonth, -14);
  const months = listMonthsBetween(startMonth, curMonth);
  const rand = mulberry32(20261206);

  const categories: Category[] = BASE_CATEGORIES.map((c) => ({
    ...c,
    id: uuid(),
    createdAt: now,
    updatedAt: now,
    archived: false,
  }));
  const catMap = new Map(categories.map((c) => [c.name, c]));

  const transactions: Transaction[] = [];
  const pushTx = (
    date: string,
    description: string,
    amount: number,
    categoryName: string,
    verdict: Transaction['verdict'] = null,
    source: Transaction['source'] = 'manual'
  ) => {
    if (date > today) return;
    const cat = catMap.get(categoryName);
    if (!cat) return;
    transactions.push({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      date,
      description,
      amount: Math.round(amount * 100) / 100,
      categoryName,
      type: cat.type,
      segment: cat.segment,
      head: cat.head,
      verdict,
      source,
    });
  };

  months.forEach((m, idx) => {
    const dim = daysInMonth(m);
    const isRecentHalf = idx >= months.length - 7;
    const capDay = (d: number) => `${m}-${String(Math.min(d, dim)).padStart(2, '0')}`;

    // Salary & occasional bonus
    pushTx(capDay(1), 'Monthly Salary', Math.round(248000 + (rand() - 0.5) * 18000), 'Salary', null, 'calendar');
    if (idx === 3 || idx === 9) {
      pushTx(capDay(18), 'Dividend payout', 16500, 'Bonus / Dividends');
    }

    // Fixed bills & investments
    pushTx(capDay(5), 'House Rent', 28000, 'House Rent', null, 'calendar');
    pushTx(capDay(7), 'Home Loan EMI', 21500, 'Loan EMI', null, 'calendar');
    pushTx(capDay(10), 'Mutual Fund SIP', 65000, 'Mutual Fund SIP', null, 'calendar');
    pushTx(capDay(12), 'Mobile & WiFi', 1499, 'Mobile & WiFi', null, 'calendar');
    pushTx(capDay(14), 'Electricity Bill', Math.round(2100 + rand() * 1400), 'Electricity Bill', null, 'calendar');
    pushTx(capDay(15), 'PPF contribution', 12500, 'PPF Account');
    pushTx(capDay(6), 'Netflix & Spotify', 849, 'Subscriptions', null, 'calendar');

    // Periodic bills
    if (idx % 3 === 0) pushTx(capDay(8), 'School Fees', 22500, 'School Fees', null, 'calendar');
    if (idx === 2) pushTx(capDay(19), 'Health Insurance renewal', 28400, 'Health Insurance', null, 'calendar');
    if (idx === 5) pushTx(capDay(22), 'Vehicle Insurance', 11200, 'Vehicle Insurance', null, 'calendar');

    // Groceries (deliberately higher in recent half to showcase lifestyle creep!)
    const grocCount = isRecentHalf ? 5 : 4;
    for (let g = 0; g < grocCount; g++) {
      const base = isRecentHalf ? 4200 : 2850;
      pushTx(
        capDay(2 + g * 5 + Math.floor(rand() * 2)),
        g % 2 === 0 ? 'D-Mart Groceries' : 'BigBasket order',
        Math.round(base + rand() * 1600),
        'Groceries'
      );
    }

    // Small leaks & day-to-day spends
    for (let d = 1; d <= dim; d += 2) {
      if (rand() < 0.72) {
        pushTx(
          capDay(d),
          rand() < 0.5 ? 'Chai & snacks' : 'Bakery tea',
          Math.round(60 + rand() * 120),
          'Food & Snacks',
          null,
          'quick-add'
        );
      }
      if (rand() < 0.65) {
        pushTx(
          capDay(d),
          rand() < 0.6 ? 'Rickshaw fare' : 'Auto commute',
          Math.round(50 + rand() * 130),
          'Travel & Commute'
        );
      }
    }

    // Vegetables & fuel
    pushTx(capDay(4), 'Fresh veggies & milk', Math.round(920 + rand() * 350), 'Vegetables & Dairy');
    pushTx(capDay(13), 'Fresh veggies & milk', Math.round(880 + rand() * 320), 'Vegetables & Dairy');
    pushTx(capDay(9), 'Petrol refill', Math.round(2150 + rand() * 450), 'Fuel / Petrol');
    pushTx(capDay(23), 'Petrol refill', Math.round(1890 + rand() * 550), 'Fuel / Petrol');

    // Want spends (with some verdicts for regret insights)
    const dinings: { day: number; desc: string; amt: number; v: Transaction['verdict'] }[] = [
      { day: 8, desc: 'Swiggy dinner', amt: 780 + Math.round(rand() * 420), v: rand() < 0.45 ? 'Regret' : 'Worth it' },
      { day: 17, desc: 'Zomato lunch', amt: 540 + Math.round(rand() * 350), v: rand() < 0.4 ? 'Meh' : 'Worth it' },
      { day: 25, desc: 'Family restaurant', amt: 2450 + Math.round(rand() * 800), v: 'Worth it' },
    ];
    for (const dn of dinings) {
      pushTx(capDay(dn.day), dn.desc, dn.amt, 'Dining Out', idx === months.length - 1 ? null : dn.v);
    }

    const shopAmt = idx === months.length - 2 ? 12400 : idx === months.length - 3 ? 11200 : Math.round(3200 + rand() * 4500);
    pushTx(
      capDay(19),
      'Amazon shopping',
      shopAmt,
      'Shopping',
      idx === months.length - 1 ? null : rand() < 0.45 ? 'Regret' : 'Meh'
    );

    if (idx === months.length - 3) {
      pushTx(capDay(27), 'Pact penalty: Shopping (' + m + ')', 2000, 'PPF Account', null, 'promise');
    }
    if (rand() < 0.7) {
      pushTx(capDay(21), 'Movie tickets', Math.round(620 + rand() * 420), 'Entertainment', 'Worth it');
    }
    if (rand() < 0.5) {
      pushTx(capDay(16), 'Pharmacy medicines', Math.round(450 + rand() * 750), 'Medical & Pharmacy');
    }
  });

  // Add a few recent unrated Want items (1-6 days ago) so Worth It? check-in lights up!
  pushTx(addDays(today, -3), 'Swiggy dinner', 840, 'Food & Snacks', null, 'manual');
  pushTx(addDays(today, -2), 'Impulse wireless earbuds', 2499, 'Shopping', null, 'manual');
  pushTx(addDays(today, -1), 'Weekend cafe coffee', 620, 'Dining Out', null, 'manual');

  // Net worth snapshots (13 months)
  const netWorthSnapshots: NetWorthSnapshot[] = [];
  const nwMonths = listMonthsBetween(addMonthsToMonth(curMonth, -12), curMonth);
  nwMonths.forEach((m, i) => {
    const dim = daysInMonth(m);
    const snapDate = i === nwMonths.length - 1 ? today : `${m}-${String(Math.min(28, dim)).padStart(2, '0')}`;
    const grow = i * 92000;
    netWorthSnapshots.push({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      date: snapDate,
      cashBank: 380000 + i * 18000,
      fixedDeposit: 650000 + i * 12000,
      stocks: 1650000 + grow * 0.45,
      mutualFunds: 2450000 + grow * 0.55,
      epf: 1120000 + i * 18000,
      gratuitySuper: 410000 + i * 6000,
      ppf: 540000 + i * 12500,
      goldSilver: 420000 + i * 8000,
      crypto: 85000 + Math.round((rand() - 0.35) * 18000),
      realEstateInvestment: 0,
      automobile: 680000 - i * 8000,
      residentialProperty: 7500000,
      liabilities: Math.max(0, 1780000 - i * 19000),
    });
  });

  const netWorthYearly: NetWorthYearly[] = [
    { id: uuid(), createdAt: now, updatedAt: now, date: '2022-01-01', netWorth: 7850000 },
    { id: uuid(), createdAt: now, updatedAt: now, date: '2023-01-01', netWorth: 9240000 },
    { id: uuid(), createdAt: now, updatedAt: now, date: '2024-01-01', netWorth: 10980000 },
    { id: uuid(), createdAt: now, updatedAt: now, date: '2025-01-01', netWorth: 12650000 },
    { id: uuid(), createdAt: now, updatedAt: now, date: '2026-01-01', netWorth: 14120000 },
  ];

  // Money calendar items
  const nextMonthDate = (day: number) => {
    const candidate = `${curMonth}-${String(Math.min(day, daysInMonth(curMonth))).padStart(2, '0')}`;
    if (candidate >= today) return candidate;
    return addMonthsToDate(candidate, 1, day);
  };

  const calendarItems: CalendarItem[] = [
    {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name: 'Salary',
      kind: 'In',
      amount: 250000,
      amountType: 'Fixed',
      dueDate: nextMonthDate(1),
      anchorDay: 1,
      repeat: 'Monthly',
      endDate: null,
      categoryName: 'Salary',
    },
    {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name: 'House Rent',
      kind: 'Out',
      amount: 28000,
      amountType: 'Fixed',
      dueDate: nextMonthDate(5),
      anchorDay: 5,
      repeat: 'Monthly',
      endDate: null,
      categoryName: 'House Rent',
    },
    {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name: 'Home Loan EMI',
      kind: 'Out',
      amount: 21500,
      amountType: 'Fixed',
      dueDate: nextMonthDate(7),
      anchorDay: 7,
      repeat: 'Monthly',
      endDate: addMonthsToDate(today, 24, 7),
      categoryName: 'Loan EMI',
    },
    {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name: 'Mutual Fund SIP',
      kind: 'Out',
      amount: 65000,
      amountType: 'Fixed',
      dueDate: nextMonthDate(10),
      anchorDay: 10,
      repeat: 'Monthly',
      endDate: null,
      categoryName: 'Mutual Fund SIP',
    },
    {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name: 'Electricity Bill',
      kind: 'Out',
      amount: 2800,
      amountType: 'Variable',
      dueDate: nextMonthDate(14),
      anchorDay: 14,
      repeat: 'Monthly',
      endDate: null,
      categoryName: 'Electricity Bill',
    },
    {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name: 'Health Insurance',
      kind: 'Out',
      amount: 28400,
      amountType: 'Fixed',
      dueDate: addDays(today, 92),
      anchorDay: Number(addDays(today, 92).slice(8, 10)),
      repeat: 'Yearly',
      endDate: null,
      categoryName: 'Health Insurance',
    },
    {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name: 'School Fees',
      kind: 'Out',
      amount: 22500,
      amountType: 'Fixed',
      dueDate: addDays(today, 48),
      anchorDay: Number(addDays(today, 48).slice(8, 10)),
      repeat: 'Quarterly',
      endDate: null,
      categoryName: 'School Fees',
    },
  ];

  const goals: Goal[] = [
    {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name: 'Emergency Fund',
      target: 600000,
      saved: 420000,
      targetDate: addMonthsToDate(today, 6),
    },
    {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name: 'Goa Family Vacation',
      target: 120000,
      saved: 72000,
      targetDate: addMonthsToDate(today, 4),
    },
    {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name: 'New Phone',
      target: 80000,
      saved: 80000,
      targetDate: null,
    },
  ];

  const promises: PromiseItem[] = [
    {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      watchedCategory: 'Shopping',
      limit: 10000,
      penalty: 2000,
      investInCategory: 'PPF Account',
      sinceMonth: addMonthsToMonth(curMonth, -4),
    },
  ];

  const jarItems: JarItem[] = [
    {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      item: 'Mechanical keyboard',
      amount: 7999,
      categoryName: 'Shopping',
      parkedAt: now - 78 * 3600 * 1000, // ready!
      waitHours: 72,
      decision: 'waiting',
      rescuedTo: '',
    },
    {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      item: 'Noise-cancelling headphones',
      amount: 14990,
      categoryName: 'Shopping',
      parkedAt: now - 16 * 3600 * 1000, // waiting
      waitHours: 72,
      decision: 'waiting',
      rescuedTo: '',
    },
    {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      item: 'Designer sneakers',
      amount: 6499,
      categoryName: 'Shopping',
      parkedAt: now - 18 * 86400 * 1000,
      waitHours: 72,
      decision: 'rescued',
      rescuedTo: 'PPF Account',
    },
  ];

  const prevMonday = addDays(mondayOfWeek(today), -7);
  const weeklyReviews: WeeklyReview[] = [
    {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      weekStart: addDays(prevMonday, -7),
      reviewedAt: now - 9 * 86400 * 1000,
      decision: 'Park the next Want over ₹3,000 in the Cooling-off jar first',
      kept: 'yes',
    },
    {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      weekStart: prevMonday,
      reviewedAt: now - 2 * 86400 * 1000,
      decision: 'Nothing to change: this week was fine',
      kept: null,
    },
  ];

  await db.transaction(
    'rw',
    [
      db.categories,
      db.transactions,
      db.netWorthSnapshots,
      db.netWorthYearly,
      db.calendarItems,
      db.goals,
      db.promises,
      db.jarItems,
      db.weeklyReviews,
      db.streakCheckIns,
      db.fasts,
      db.settings,
      db.retirementPlan,
      db.healthProfile,
    ],
    async () => {
      await Promise.all([
        db.categories.clear(),
        db.transactions.clear(),
        db.netWorthSnapshots.clear(),
        db.netWorthYearly.clear(),
        db.calendarItems.clear(),
        db.goals.clear(),
        db.promises.clear(),
        db.jarItems.clear(),
        db.weeklyReviews.clear(),
        db.streakCheckIns.clear(),
        db.fasts.clear(),
      ]);
      await db.categories.bulkAdd(categories);
      await db.transactions.bulkAdd(transactions);
      await db.netWorthSnapshots.bulkAdd(netWorthSnapshots);
      await db.netWorthYearly.bulkAdd(netWorthYearly);
      await db.calendarItems.bulkAdd(calendarItems);
      await db.goals.bulkAdd(goals);
      await db.promises.bulkAdd(promises);
      await db.jarItems.bulkAdd(jarItems);
      await db.weeklyReviews.bulkAdd(weeklyReviews);

      const ret = makeDefaultRetirementPlan();
      ret.existingInvestment = 7200000;
      await db.retirementPlan.put(ret);

      const health = makeDefaultHealthProfile();
      health.outstandingLoans = 1550000;
      health.lifeCover = 20000000;
      health.healthCover = 1500000;
      await db.healthProfile.put(health);

      const settings = makeDefaultSettings();
      settings.onboardingDone = true;
      settings.roundUpEnabled = true;
      settings.roundUpSinceMonth = addMonthsToMonth(curMonth, -2);
      settings.roundUpCategory = 'PPF Account';
      settings.lastBackupAt = now - 35 * 86400 * 1000; // demonstrates 30-day backup reminder
      await db.settings.put(settings);
    }
  );
}

export async function seedStarterCategoriesOnly(): Promise<void> {
  const now = Date.now();
  const count = await db.categories.count();
  if (count > 0) return;
  const rows: Category[] = BASE_CATEGORIES.map((c) => ({
    ...c,
    id: uuid(),
    createdAt: now,
    updatedAt: now,
    archived: false,
  }));
  await db.categories.bulkAdd(rows);
  const s = (await db.settings.get('default')) ?? makeDefaultSettings();
  await db.settings.put({ ...s, onboardingDone: true, updatedAt: now });
}

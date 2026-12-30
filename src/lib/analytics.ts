import type { CalendarItem, Transaction } from '../types';
import {
  addMonthsToMonth,
  daysInMonth,
  formatMonth,
  listMonthsBetween,
  round2,
} from './format';

export type AnalyticsRange = '1m' | '6m' | '1y' | 'ytd';

export interface TrendBar {
  label: string;
  income: number;
  expense: number;
  invested: number;
  active?: boolean;
}

export interface CategorySlice {
  name: string;
  shortName: string;
  amount: number;
  pct: number;
}

export interface CategoryBreakdown {
  total: number;
  totalCount: number;
  topFivePct: number;
  items: CategorySlice[];
}

export interface AnalyticsSnapshot {
  range: AnalyticsRange;
  months: string[];
  stmtTitle: string;
  stmtPeriod: string;
  income: number;
  expense: number;
  invested: number;
  surplus: number;
  savedPct: number | null;
  trendSavedPct: number | null;
  bars: TrendBar[];
  expenseBreakdown: CategoryBreakdown;
  incomeBreakdown: CategoryBreakdown;
  recurringAmount: number;
  activeCalendarCount: number;
  onetimeAmount: number;
  onetimeCount: number;
  onetimeNote: string;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_INITIAL = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

function shortMonthName(ym: string): string {
  const m = Number(ym.slice(5, 7));
  return MONTH_SHORT[m - 1] ?? ym;
}

function monthInitial(ym: string): string {
  const m = Number(ym.slice(5, 7));
  return MONTH_INITIAL[m - 1] ?? '';
}

function formatRangePeriod(startMonth: string, endMonth: string, currentMonth: string, today: string): string {
  const sy = startMonth.slice(0, 4);
  const ey = endMonth.slice(0, 4);
  const endDay = endMonth === currentMonth ? Number(today.slice(8, 10)) : daysInMonth(endMonth);
  const sLabel = `${shortMonthName(startMonth)} 1`;
  const eLabel = `${shortMonthName(endMonth)} ${endDay}`;
  if (sy === ey) {
    return `${sLabel} – ${eLabel}, ${ey}`;
  }
  return `${sLabel}, ${sy} – ${eLabel}, ${ey}`;
}

function shortenCategoryName(name: string): string {
  const first = name.split(/[&/]/)[0]?.trim();
  return first && first.length >= 3 ? first : name;
}

function sumType(txs: Transaction[], type: Transaction['type']): number {
  let sum = 0;
  for (const tx of txs) {
    if (tx.type === type) sum += tx.amount;
  }
  return round2(sum);
}

function buildBreakdown(txs: Transaction[], type: 'Expense' | 'Income'): CategoryBreakdown {
  const map = new Map<string, number>();
  let total = 0;
  for (const tx of txs) {
    if (tx.type !== type) continue;
    total += tx.amount;
    map.set(tx.categoryName, (map.get(tx.categoryName) ?? 0) + tx.amount);
  }
  total = round2(total);
  const sorted = [...map.entries()]
    .map(([name, amount]) => ({ name, amount: round2(amount) }))
    .sort((a, b) => b.amount - a.amount);

  const topFive = sorted.slice(0, 5).map((entry) => ({
    name: entry.name,
    shortName: shortenCategoryName(entry.name),
    amount: entry.amount,
    pct: total > 0 ? (entry.amount / total) * 100 : 0,
  }));
  const topFivePct = topFive.reduce((s, item) => s + item.pct, 0);

  return {
    total,
    totalCount: sorted.length,
    topFivePct,
    items: topFive,
  };
}

function bucketForMonths(txs: Transaction[], months: string[], label: string, active = false): TrendBar {
  const set = new Set(months);
  let inc = 0;
  let exp = 0;
  let inv = 0;
  for (const tx of txs) {
    if (!set.has(tx.date.slice(0, 7))) continue;
    if (tx.type === 'Income') inc += tx.amount;
    else if (tx.type === 'Expense') exp += tx.amount;
    else if (tx.type === 'Investment') inv += tx.amount;
  }
  return {
    label,
    income: round2(inc),
    expense: round2(exp),
    invested: round2(inv),
    active,
  };
}

export function computeAnalyticsSnapshot(
  transactions: Transaction[],
  calendarItems: CalendarItem[],
  selectedMonth: string,
  currentMonth: string,
  today: string,
  range: AnalyticsRange
): AnalyticsSnapshot {
  const selYear = selectedMonth.slice(0, 4);
  let stmtMonths: string[];
  let stmtTitle: string;
  let periodSuffix: string;

  if (range === '6m') {
    stmtMonths = listMonthsBetween(addMonthsToMonth(selectedMonth, -5), selectedMonth);
    stmtTitle = 'Last 6 months';
    periodSuffix = '(6 mo)';
  } else if (range === '1y') {
    stmtMonths = listMonthsBetween(addMonthsToMonth(selectedMonth, -11), selectedMonth);
    stmtTitle = 'Last 12 months';
    periodSuffix = 'this year';
  } else if (range === 'ytd') {
    stmtMonths = listMonthsBetween(`${selYear}-01`, `${selYear}-12`);
    stmtTitle = `Year to date`;
    periodSuffix = `(${selYear})`;
  } else {
    stmtMonths = [selectedMonth];
    stmtTitle = formatMonth(selectedMonth);
    periodSuffix = 'this month';
  }

  const stmtSet = new Set(stmtMonths);
  const stmtTxs = transactions.filter((tx) => stmtSet.has(tx.date.slice(0, 7)));
  const income = sumType(stmtTxs, 'Income');
  const expense = sumType(stmtTxs, 'Expense');
  const invested = sumType(stmtTxs, 'Investment');
  const surplus = round2(income - expense - invested);
  const savedPct = income > 0 ? ((income - expense) / income) * 100 : null;

  let bars: TrendBar[] = [];
  if (range === '1m') {
    const selTxs = stmtTxs;
    const wkBuckets: [string, number, number][] = [
      ['Wk 1', 1, 7],
      ['Wk 2', 8, 14],
      ['Wk 3', 15, 21],
      ['Wk 4', 22, 31],
    ];
    bars = wkBuckets.map(([label, dMin, dMax], idx) => {
      let inc = 0;
      let exp = 0;
      let inv = 0;
      for (const tx of selTxs) {
        const day = Number(tx.date.slice(8, 10));
        if (day < dMin || day > dMax) continue;
        if (tx.type === 'Income') inc += tx.amount;
        else if (tx.type === 'Expense') exp += tx.amount;
        else if (tx.type === 'Investment') inv += tx.amount;
      }
      return {
        label,
        income: round2(inc),
        expense: round2(exp),
        invested: round2(inv),
        active: idx === wkBuckets.length - 1,
      };
    });
  } else if (range === '6m') {
    const sixMonths = listMonthsBetween(addMonthsToMonth(selectedMonth, -5), selectedMonth);
    bars = sixMonths.map((ym, idx) =>
      bucketForMonths(transactions, [ym], shortMonthName(ym), idx === sixMonths.length - 1)
    );
  } else if (range === '1y') {
    const twelve = listMonthsBetween(addMonthsToMonth(selectedMonth, -11), selectedMonth);
    for (let i = 0; i < twelve.length; i += 2) {
      const m1 = twelve[i];
      const m2 = twelve[i + 1];
      const pair = m2 ? [m1, m2] : [m1];
      const label = m2 ? `${monthInitial(m1)}–${monthInitial(m2)}` : shortMonthName(m1);
      bars.push(bucketForMonths(transactions, pair, label, i + 2 >= twelve.length));
    }
  } else {
    // ytd: if <= 6 months show each month; otherwise Q1..Q3 + last 3 months
    if (stmtMonths.length <= 6) {
      bars = stmtMonths.map((ym, idx) =>
        bucketForMonths(transactions, [ym], shortMonthName(ym), idx === stmtMonths.length - 1)
      );
    } else {
      const qGroups: { label: string; months: string[] }[] = [];
      const tailStart = stmtMonths.length - 3;
      const head = stmtMonths.slice(0, tailStart);
      for (const ym of head) {
        const qNum = Math.floor((Number(ym.slice(5, 7)) - 1) / 3) + 1;
        const qLabel = `Q${qNum}`;
        const existing = qGroups.find((g) => g.label === qLabel);
        if (existing) existing.months.push(ym);
        else qGroups.push({ label: qLabel, months: [ym] });
      }
      for (const g of qGroups) {
        bars.push(bucketForMonths(transactions, g.months, g.label, false));
      }
      for (let i = tailStart; i < stmtMonths.length; i++) {
        const ym = stmtMonths[i];
        bars.push(bucketForMonths(transactions, [ym], shortMonthName(ym), i === stmtMonths.length - 1));
      }
    }
  }

  const trendInc = bars.reduce((s, b) => s + b.income, 0);
  const trendExp = bars.reduce((s, b) => s + b.expense, 0);
  const trendSavedPct = trendInc > 0 ? ((trendInc - trendExp) / trendInc) * 100 : null;

  const outCalItems = calendarItems.filter((c) => c.kind === 'Out');
  const calOutNames = new Set(outCalItems.map((c) => c.name.trim().toLowerCase()));
  let recurringAmount = 0;
  let onetimeAmount = 0;
  let onetimeCount = 0;
  for (const tx of stmtTxs) {
    if (tx.type !== 'Expense') continue;
    const isRecurring =
      tx.source === 'calendar' || calOutNames.has(tx.description.trim().toLowerCase());
    if (isRecurring) {
      recurringAmount += tx.amount;
    } else {
      onetimeAmount += tx.amount;
      onetimeCount += 1;
    }
  }

  return {
    range,
    months: stmtMonths,
    stmtTitle,
    stmtPeriod:
      range === 'ytd'
        ? `Jan 1 – Dec 31, ${selYear}`
        : formatRangePeriod(stmtMonths[0], stmtMonths[stmtMonths.length - 1], currentMonth, today),
    income,
    expense,
    invested,
    surplus,
    savedPct,
    trendSavedPct,
    bars,
    expenseBreakdown: buildBreakdown(stmtTxs, 'Expense'),
    incomeBreakdown: buildBreakdown(stmtTxs, 'Income'),
    recurringAmount: round2(recurringAmount),
    activeCalendarCount: outCalItems.length,
    onetimeAmount: round2(onetimeAmount),
    onetimeCount,
    onetimeNote: `${onetimeCount} ${onetimeCount === 1 ? 'entry' : 'entries'} ${periodSuffix}`,
  };
}

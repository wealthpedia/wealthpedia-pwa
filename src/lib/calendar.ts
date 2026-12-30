import type { CalendarItem, Category, CategoryType, RepeatType, Transaction } from '../types';
import { addDays, addMonthsToDate, diffDays, mean, round2 } from './format';

export const REPEAT_PERIOD_MONTHS: Record<RepeatType, number> = {
  Weekly: 12 / 52,
  Monthly: 1,
  Quarterly: 3,
  'Half-yearly': 6,
  Yearly: 12,
  Once: 0,
};

export interface CalendarItemView {
  item: CalendarItem;
  days: number;
  expected: number;
  monthsLeft: number;
  setAsidePerMonth: number;
  steady: number | null; // null for Once (guards division by zero)
  paymentsLeft: number | null;
  status: 'overdue' | 'soon' | 'later' | 'none';
  looksPaidTx: Transaction | null;
  isLongCycle: boolean;
  countdownLabel: string;
}

export function nextDueDate(item: CalendarItem): string | null {
  if (item.repeat === 'Once') return null;
  const anchor = item.anchorDay ?? Number(item.dueDate.slice(8, 10));
  let next: string;
  if (item.repeat === 'Weekly') {
    next = addDays(item.dueDate, 7);
  } else {
    const months = REPEAT_PERIOD_MONTHS[item.repeat];
    next = addMonthsToDate(item.dueDate, months, anchor);
  }
  if (item.endDate && next > item.endDate) return null;
  return next;
}

export function countPaymentsLeft(item: CalendarItem): number | null {
  if (!item.endDate) return null;
  if (item.dueDate > item.endDate) return 0;
  if (item.repeat === 'Once') return 1;
  const anchor = item.anchorDay ?? Number(item.dueDate.slice(8, 10));
  let count = 0;
  let cursor = item.dueDate;
  while (cursor <= item.endDate && count < 600) {
    count += 1;
    if (item.repeat === 'Weekly') {
      cursor = addDays(cursor, 7);
    } else {
      cursor = addMonthsToDate(cursor, REPEAT_PERIOD_MONTHS[item.repeat], anchor);
    }
  }
  return count;
}

export function computeExpectedAmount(
  item: CalendarItem,
  transactions: Transaction[]
): number {
  if (item.amountType === 'Fixed') return item.amount;
  const matches = transactions
    .filter((tx) => {
      if (tx.categoryName !== item.categoryName) return false;
      if (item.kind === 'In') return tx.type === 'Income';
      return tx.type !== 'Income';
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .slice(0, 3);
  if (matches.length === 0) return item.amount;
  return round2(mean(matches.map((m) => m.amount)));
}

export function findLooksPaidMatch(
  item: CalendarItem,
  expected: number,
  transactions: Transaction[],
  today: string
): Transaction | null {
  const windowDays = item.repeat === 'Weekly' ? 3 : 7;
  const minDate = addDays(item.dueDate, -windowDays);
  const maxByDue = addDays(item.dueDate, windowDays);
  const maxDate = maxByDue < today ? maxByDue : today;
  if (maxDate < minDate) return null;

  const candidates = transactions
    .filter((tx) => {
      if (tx.categoryName !== item.categoryName) return false;
      if (tx.date < minDate || tx.date > maxDate) return false;
      if (item.kind === 'In' && tx.type !== 'Income') return false;
      if (item.kind === 'Out' && tx.type === 'Income') return false;
      if (item.amountType === 'Fixed') {
        if (expected <= 0) return false;
        const diff = Math.abs(tx.amount - expected) / expected;
        if (diff > 0.2) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const da = Math.abs(diffDays(item.dueDate, a.date));
      const db = Math.abs(diffDays(item.dueDate, b.date));
      return da - db || b.date.localeCompare(a.date);
    });

  return candidates[0] ?? null;
}

export function buildCountdownLabel(days: number, kind: CalendarItem['kind']): string {
  if (days < 0) {
    const abs = Math.abs(days);
    if (kind === 'In') return `${abs} ${abs === 1 ? 'day' : 'days'} late`;
    return `${abs} ${abs === 1 ? 'day' : 'days'} overdue`;
  }
  if (days === 0) return kind === 'In' ? 'Expected today' : 'Due today';
  if (days === 1) return kind === 'In' ? 'Expected tomorrow' : 'Due tomorrow';
  if (days >= 45) {
    const months = Math.round(days / 30.44);
    return `In ${months} months`;
  }
  return `In ${days} days`;
}

export function evaluateCalendarItem(
  item: CalendarItem,
  transactions: Transaction[],
  today: string
): CalendarItemView {
  const days = diffDays(today, item.dueDate);
  const expected = computeExpectedAmount(item, transactions);
  const monthsLeft = days <= 0 ? 1 : Math.max(1, Math.ceil(days / 30.44));
  const setAsidePerMonth = days <= 0 ? expected : round2(expected / monthsLeft);
  const period = REPEAT_PERIOD_MONTHS[item.repeat];
  const steady = period > 0 ? round2(expected / period) : null;
  const paymentsLeft = countPaymentsLeft(item);
  const soonWindow =
    item.repeat === 'Weekly' ? 2 : item.repeat === 'Monthly' ? 7 : 30;
  const status: CalendarItemView['status'] = !item.dueDate
    ? 'none'
    : days < 0
      ? 'overdue'
      : days <= soonWindow
        ? 'soon'
        : 'later';
  const isLongCycle =
    item.repeat === 'Quarterly' ||
    item.repeat === 'Half-yearly' ||
    item.repeat === 'Yearly' ||
    item.repeat === 'Once';
  const looksPaidTx = findLooksPaidMatch(item, expected, transactions, today);

  return {
    item,
    days,
    expected,
    monthsLeft,
    setAsidePerMonth,
    steady,
    paymentsLeft,
    status,
    looksPaidTx,
    isLongCycle,
    countdownLabel: buildCountdownLabel(days, item.kind),
  };
}

export function getLongCycleOutCategories(calendarItems: CalendarItem[]): Set<string> {
  const set = new Set<string>();
  for (const item of calendarItems) {
    if (
      item.kind === 'Out' &&
      (item.repeat === 'Quarterly' ||
        item.repeat === 'Half-yearly' ||
        item.repeat === 'Yearly' ||
        item.repeat === 'Once')
    ) {
      set.add(item.categoryName);
    }
  }
  return set;
}

export function getCalendarSummaryForMonth(
  views: CalendarItemView[],
  currentMonth: string
): {
  stillInThisMonth: number;
  stillOutThisMonth: number;
  netThisMonth: number;
  setAsideThisMonth: number;
} {
  let stillInThisMonth = 0;
  let stillOutThisMonth = 0;
  let setAsideThisMonth = 0;
  for (const v of views) {
    const dueMonth = v.item.dueDate.slice(0, 7);
    if (!v.looksPaidTx && dueMonth <= currentMonth) {
      if (v.item.kind === 'In') stillInThisMonth += v.expected;
      else stillOutThisMonth += v.expected;
    }
    if (v.item.kind === 'Out' && v.isLongCycle && v.days > 30) {
      setAsideThisMonth += v.setAsidePerMonth;
    }
  }
  return {
    stillInThisMonth: round2(stillInThisMonth),
    stillOutThisMonth: round2(stillOutThisMonth),
    netThisMonth: round2(stillInThisMonth - stillOutThisMonth),
    setAsideThisMonth: round2(setAsideThisMonth),
  };
}

export interface PlannedAutoPostTx {
  date: string;
  description: string;
  amount: number;
  categoryName: string;
  type: CategoryType;
  source: 'calendar';
}

export interface AutoPostPlan {
  toInsert: PlannedAutoPostTx[];
  updates: CalendarItem[];
  deletes: string[];
  skippedDuplicates: number;
}

const MAX_AUTO_POST_CATCHUP = 60;

/**
 * Pure planner for auto-posting Fixed Money Calendar items whose dueDate <= today.
 * - Catches up missed occurrences up to `today` (capped at MAX_AUTO_POST_CATCHUP per item).
 * - Uses `nextDueDate` so `anchorDay` and `endDate` are respected.
 * - Skips inserting a duplicate when an existing calendar entry or looks-paid match exists,
 *   tracking used transaction IDs so a single ledger row cannot satisfy two occurrences.
 * - Leaves Variable items and future items untouched.
 */
export function planAutoPostFixedItems(
  calendarItems: CalendarItem[],
  transactions: Transaction[],
  categories: Category[],
  today: string,
  now = Date.now()
): AutoPostPlan {
  const toInsert: PlannedAutoPostTx[] = [];
  const updates: CalendarItem[] = [];
  const deletes: string[] = [];
  let skippedDuplicates = 0;

  const catTypeByName = new Map<string, CategoryType>(
    categories.map((c) => [c.name, c.type])
  );
  const workingTxs: Transaction[] = [...transactions];
  const usedTxIds = new Set<string>();

  for (const item of calendarItems) {
    if (item.amountType !== 'Fixed') continue;
    if (!item.dueDate || item.dueDate > today) continue;
    if (!(item.amount > 0)) continue;

    let cursor: CalendarItem = { ...item };
    let deleted = false;
    let changed = false;
    let count = 0;
    const normName = item.name.trim().toLowerCase();

    while (cursor.dueDate <= today && count < MAX_AUTO_POST_CATCHUP) {
      if (cursor.endDate && cursor.dueDate > cursor.endDate) {
        deleted = true;
        changed = true;
        break;
      }

      count += 1;
      changed = true;

      const availableTxs = workingTxs.filter((tx) => !usedTxIds.has(tx.id));
      const exactMatch = availableTxs.find(
        (tx) =>
          tx.source === 'calendar' &&
          tx.date === cursor.dueDate &&
          tx.categoryName === cursor.categoryName &&
          tx.description.trim().toLowerCase() === normName
      );
      const existingMatch =
        exactMatch ?? findLooksPaidMatch(cursor, cursor.amount, availableTxs, today);

      if (existingMatch) {
        usedTxIds.add(existingMatch.id);
        skippedDuplicates += 1;
      } else {
        const resolvedType: CategoryType =
          catTypeByName.get(cursor.categoryName) ??
          (cursor.kind === 'In' ? 'Income' : 'Expense');
        const amount = round2(cursor.amount);
        toInsert.push({
          date: cursor.dueDate,
          description: cursor.name.trim().slice(0, 200),
          amount,
          categoryName: cursor.categoryName,
          type: resolvedType,
          source: 'calendar',
        });
        const synthId = `autopost-${item.id}-${cursor.dueDate}-${count}`;
        usedTxIds.add(synthId);
        workingTxs.push({
          id: synthId,
          createdAt: now,
          updatedAt: now,
          date: cursor.dueDate,
          description: cursor.name.trim().slice(0, 200),
          amount,
          categoryName: cursor.categoryName,
          type: resolvedType,
          verdict: null,
          source: 'calendar',
        });
      }

      const next = nextDueDate(cursor);
      if (!next) {
        deleted = true;
        break;
      }
      cursor = { ...cursor, dueDate: next, updatedAt: now };
    }

    if (deleted) {
      deletes.push(item.id);
    } else if (changed && cursor.dueDate !== item.dueDate) {
      updates.push({ ...cursor, updatedAt: now });
    }
  }

  return { toInsert, updates, deletes, skippedDuplicates };
}

/**
 * Counts how many scheduled occurrences of `item` are due on or before `today`
 * (capped at MAX_AUTO_POST_CATCHUP). Used by the Dashboard to badge missed past-due dates.
 */
export function countDueOccurrences(item: CalendarItem, today: string): number {
  if (!item.dueDate || item.dueDate > today) return 0;
  if (item.endDate && item.dueDate > item.endDate) return 0;
  if (item.repeat === 'Once') return 1;

  let count = 0;
  let cursor: CalendarItem = { ...item };
  while (cursor.dueDate <= today && count < MAX_AUTO_POST_CATCHUP) {
    if (cursor.endDate && cursor.dueDate > cursor.endDate) break;
    count += 1;
    const next = nextDueDate(cursor);
    if (!next) break;
    cursor = { ...cursor, dueDate: next };
  }
  return count;
}



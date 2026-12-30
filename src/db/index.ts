import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  CalendarItem,
  Category,
  FastItem,
  Goal,
  HealthProfile,
  JarItem,
  PromiseItem,
  RetirementPlan,
  StreakCheckIn,
  Transaction,
  WeeklyReview,
} from '../types';
import { todayISO, uuid } from '../lib/format';
import { planAutoPostFixedItems } from '../lib/calendar';

export class WealthpediaDB extends Dexie {
  categories!: Table<Category, string>;
  transactions!: Table<Transaction, string>;
  retirementPlan!: Table<RetirementPlan, string>;
  healthProfile!: Table<HealthProfile, string>;
  goals!: Table<Goal, string>;
  promises!: Table<PromiseItem, string>;
  jarItems!: Table<JarItem, string>;
  streakCheckIns!: Table<StreakCheckIn, string>;
  fasts!: Table<FastItem, string>;
  calendarItems!: Table<CalendarItem, string>;
  weeklyReviews!: Table<WeeklyReview, string>;
  settings!: Table<AppSettings, string>;

  constructor() {
    super('WealthpediaOfflineDB');
    this.version(1).stores({
      categories: 'id, &name, type, archived',
      transactions: 'id, date, categoryName, type, [date+type], source',
      retirementPlan: 'id',
      healthProfile: 'id',
      goals: 'id, &name',
      promises: 'id, &watchedCategory',
      jarItems: 'id, decision, parkedAt',
      streakCheckIns: 'id, &date',
      fasts: 'id, categoryName, startDate',
      calendarItems: 'id, &name, dueDate, kind, categoryName',
      weeklyReviews: 'id, &weekStart',
      settings: 'id',
    });
  }
}

export const db = new WealthpediaDB();

export function makeDefaultSettings(): AppSettings {
  const now = Date.now();
  return {
    id: 'default',
    createdAt: now,
    updatedAt: now,
    workHoursPerMonth: 176,
    dailyLine: 'auto',
    roundUpEnabled: false,
    roundUpStep: 100,
    roundUpBoost: 1,
    roundUpCategory: 'PPF Account',
    roundUpSinceMonth: null,
    coolingOffDefaultHours: 72,
    coolingOffNudgeLimit: 3000,
    theme: 'system',
    appLockEnabled: false,
    appLockPinHash: null,
    privacyMode: false,
    creepWindowMonths: 6,
    creepIgnoredCategories: [],
    creepDismissedMonth: null,
    leaksThreshold: 200,
    leaksIgnoredCategories: [],
    lastBackupAt: null,
    backupBannerDismissedAt: null,
    onboardingDone: false,
  };
}

export function makeDefaultRetirementPlan(): RetirementPlan {
  const now = Date.now();
  return {
    id: 'default',
    createdAt: now,
    updatedAt: now,
    currentMonthlyExpense: 'auto',
    dateOfBirth: '1981-01-30',
    currentAge: 45,
    retirementAge: 58,
    lifeExpectancy: 80,
    existingInvestment: 5000000,
    inflation: 0.06,
    postRetirementReturn: 0.09,
    preRetirementReturn: 0.12,
  };
}

export function makeDefaultHealthProfile(): HealthProfile {
  const now = Date.now();
  return {
    id: 'default',
    createdAt: now,
    updatedAt: now,
    tracksBudget: true,
    hasWill: false,
    lifeCover: 10000000,
    healthCover: 1000000,
    outstandingLoans: 1500000,
    emergencyFund: 'auto',
  };
}

export async function ensureBaseRows(): Promise<void> {
  await db.transaction('rw', db.settings, db.retirementPlan, db.healthProfile, async () => {
    if (!(await db.settings.get('default'))) {
      await db.settings.put(makeDefaultSettings());
    }
    if (!(await db.retirementPlan.get('default'))) {
      await db.retirementPlan.put(makeDefaultRetirementPlan());
    }
    if (!(await db.healthProfile.get('default'))) {
      await db.healthProfile.put(makeDefaultHealthProfile());
    }
  });

  if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
    try {
      await navigator.storage.persist();
    } catch {
      // ignore if browser denies
    }
  }
}

export async function hashPin(pin: string): Promise<string> {
  const enc = new TextEncoder().encode(`wealthpedia-v1:${pin}`);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', enc);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 0;
  for (let i = 0; i < pin.length; i++) h = (h * 31 + pin.charCodeAt(i)) | 0;
  return String(h);
}

export async function addTransaction(
  input: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt' | 'type'> & {
    type?: Transaction['type'];
  }
): Promise<Transaction> {
  const resolvedType =
    input.type ??
    (await db.categories.where('name').equals(input.categoryName).first())?.type ??
    'Expense';
  const now = Date.now();
  const tx: Transaction = {
    id: uuid(),
    createdAt: now,
    updatedAt: now,
    date: input.date,
    description: input.description.trim().slice(0, 200),
    amount: Math.round(input.amount * 100) / 100,
    categoryName: input.categoryName,
    type: resolvedType,
    verdict: input.verdict ?? null,
    source: input.source,
  };
  await db.transactions.add(tx);
  return tx;
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<void> {
  const existing = (await db.settings.get('default')) ?? makeDefaultSettings();
  await db.settings.put({
    ...existing,
    ...patch,
    id: 'default',
    updatedAt: Date.now(),
  });
}

export async function clearAllData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.categories,
      db.transactions,
      db.goals,
      db.promises,
      db.jarItems,
      db.streakCheckIns,
      db.fasts,
      db.calendarItems,
      db.weeklyReviews,
    ],
    async () => {
      await Promise.all([
        db.categories.clear(),
        db.transactions.clear(),
        db.goals.clear(),
        db.promises.clear(),
        db.jarItems.clear(),
        db.streakCheckIns.clear(),
        db.fasts.clear(),
        db.calendarItems.clear(),
        db.weeklyReviews.clear(),
      ]);
    }
  );
  await updateSettings({ onboardingDone: false });
}

export async function ensureGoalSavingsCategory(): Promise<void> {
  const exists = await db.categories.where('name').equals('Goal Savings').first();
  if (!exists) {
    const now = Date.now();
    await db.categories.add({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name: 'Goal Savings',
      type: 'Investment',
      archived: false,
    });
  }
}

export async function ensureRefundCategory(): Promise<string> {
  const all = await db.categories.toArray();
  const incomeRefund = all.find(
    (c) => c.type === 'Income' && c.name.trim().toLowerCase() === 'refund'
  );
  if (incomeRefund) {
    if (incomeRefund.archived) {
      await db.categories.update(incomeRefund.id, {
        archived: false,
        updatedAt: Date.now(),
      });
    }
    return incomeRefund.name;
  }

  const nameTaken = all.some((c) => c.name.trim().toLowerCase() === 'refund');
  const targetName = nameTaken ? 'Refund (Income)' : 'Refund';
  const existingTarget = all.find(
    (c) => c.name.trim().toLowerCase() === targetName.toLowerCase()
  );
  if (existingTarget) {
    if (existingTarget.archived) {
      await db.categories.update(existingTarget.id, {
        archived: false,
        updatedAt: Date.now(),
      });
    }
    return existingTarget.name;
  }

  const now = Date.now();
  await db.categories.add({
    id: uuid(),
    createdAt: now,
    updatedAt: now,
    name: targetName,
    type: 'Income',
    archived: false,
  });
  return targetName;
}

export interface AutoPostResult {
  postedCount: number;
  skippedDuplicates: number;
  postedItems: { description: string; amount: number; date: string }[];
}

let autoPostPromise: Promise<AutoPostResult> | null = null;

/**
 * Atomically auto-posts all due Fixed Money Calendar items (dueDate <= today)
 * into the Ledger and advances/deletes their schedule rows.
 */
export async function autoPostDueFixedCalendarItems(
  today = todayISO()
): Promise<AutoPostResult> {
  if (autoPostPromise) return autoPostPromise;

  const run = async (): Promise<AutoPostResult> => {
    const now = Date.now();
    let result: AutoPostResult = {
      postedCount: 0,
      skippedDuplicates: 0,
      postedItems: [],
    };

    await db.transaction('rw', db.calendarItems, db.transactions, db.categories, async () => {
      const [calendarItems, transactions, categories] = await Promise.all([
        db.calendarItems.toArray(),
        db.transactions.toArray(),
        db.categories.toArray(),
      ]);
      const plan = planAutoPostFixedItems(calendarItems, transactions, categories, today, now);
      if (plan.toInsert.length > 0) {
        const txRows: Transaction[] = plan.toInsert.map((p) => ({
          id: uuid(),
          createdAt: now,
          updatedAt: now,
          date: p.date,
          description: p.description,
          amount: p.amount,
          categoryName: p.categoryName,
          type: p.type,
          verdict: null,
          source: p.source,
        }));
        await db.transactions.bulkAdd(txRows);
      }
      if (plan.updates.length > 0) {
        await db.calendarItems.bulkPut(plan.updates);
      }
      if (plan.deletes.length > 0) {
        await db.calendarItems.bulkDelete(plan.deletes);
      }
      result = {
        postedCount: plan.toInsert.length,
        skippedDuplicates: plan.skippedDuplicates,
        postedItems: plan.toInsert.map((p) => ({
          description: p.description,
          amount: p.amount,
          date: p.date,
        })),
      };
    });

    return result;
  };

  autoPostPromise = run().finally(() => {
    autoPostPromise = null;
  });
  return autoPostPromise;
}


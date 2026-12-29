import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  CalendarItem,
  Category,
  FastItem,
  Goal,
  HealthProfile,
  JarItem,
  NetWorthSnapshot,
  NetWorthYearly,
  PromiseItem,
  RetirementPlan,
  StreakCheckIn,
  Transaction,
  WeeklyReview,
} from '../types';
import { uuid } from '../lib/format';

export class WealthpediaDB extends Dexie {
  categories!: Table<Category, string>;
  transactions!: Table<Transaction, string>;
  netWorthSnapshots!: Table<NetWorthSnapshot, string>;
  netWorthYearly!: Table<NetWorthYearly, string>;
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
      netWorthSnapshots: 'id, date',
      netWorthYearly: 'id, date',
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
  input: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt' | 'type' | 'segment' | 'head'> & {
    type?: Transaction['type'];
    segment?: Transaction['segment'];
    head?: Transaction['head'];
  }
): Promise<Transaction> {
  const cat = await db.categories.where('name').equals(input.categoryName).first();
  const now = Date.now();
  const tx: Transaction = {
    id: uuid(),
    createdAt: now,
    updatedAt: now,
    date: input.date,
    description: input.description.trim().slice(0, 200),
    amount: Math.round(input.amount * 100) / 100,
    categoryName: input.categoryName,
    type: input.type ?? cat?.type ?? 'Expense',
    segment: input.segment ?? cat?.segment ?? 'Variable',
    head: input.head ?? cat?.head ?? 'none',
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
      db.netWorthSnapshots,
      db.netWorthYearly,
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
        db.netWorthSnapshots.clear(),
        db.netWorthYearly.clear(),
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
      segment: 'Variable',
      head: 'Saving',
      archived: false,
    });
  }
}

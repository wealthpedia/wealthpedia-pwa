export type CategoryType = 'Income' | 'Expense' | 'Investment' | 'Other';
export type SegmentType = 'Fixed' | 'Variable';
export type HeadType = 'Need' | 'Want' | 'Saving' | 'none';
export type VerdictType = 'Worth it' | 'Meh' | 'Regret';
export type TransactionSource =
  | 'manual'
  | 'quick-add'
  | 'calendar'
  | 'goal'
  | 'promise'
  | 'roundup'
  | 'jar'
  | 'import';

export type RepeatType =
  | 'Monthly'
  | 'Weekly'
  | 'Quarterly'
  | 'Half-yearly'
  | 'Yearly'
  | 'Once';

export type CalendarKind = 'In' | 'Out';
export type JarDecision = 'waiting' | 'bought' | 'rescued';
export type ThemePreference = 'system' | 'light' | 'dark';

export interface BaseRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
}

export interface Category extends BaseRecord {
  name: string;
  type: CategoryType;
  segment: SegmentType;
  head: HeadType;
  archived: boolean;
}

export interface Transaction extends BaseRecord {
  date: string; // YYYY-MM-DD
  description: string;
  amount: number; // positive, up to 2 decimals
  categoryName: string;
  type: CategoryType;
  segment: SegmentType;
  head: HeadType;
  verdict: VerdictType | null;
  source: TransactionSource;
}

export interface NetWorthSnapshot extends BaseRecord {
  date: string; // YYYY-MM-DD
  cashBank: number;
  fixedDeposit: number;
  stocks: number;
  mutualFunds: number;
  epf: number;
  gratuitySuper: number;
  ppf: number;
  goldSilver: number;
  crypto: number;
  realEstateInvestment: number;
  automobile: number;
  residentialProperty: number;
  liabilities: number;
}

export interface NetWorthYearly extends BaseRecord {
  date: string; // YYYY-01-01
  netWorth: number;
}

export interface RetirementPlan extends BaseRecord {
  id: 'default';
  currentMonthlyExpense: number | 'auto';
  dateOfBirth: string | null; // YYYY-MM-DD
  currentAge: number;
  retirementAge: number;
  lifeExpectancy: number;
  existingInvestment: number;
  inflation: number; // decimal e.g. 0.06
  postRetirementReturn: number; // decimal e.g. 0.09 (informational)
  preRetirementReturn: number; // decimal e.g. 0.12
}

export interface HealthProfile extends BaseRecord {
  id: 'default';
  tracksBudget: boolean;
  hasWill: boolean;
  lifeCover: number;
  healthCover: number;
  outstandingLoans: number;
  emergencyFund: number | 'auto';
}

export interface Goal extends BaseRecord {
  name: string;
  target: number;
  saved: number;
  targetDate: string | null; // YYYY-MM-DD
}

export interface PromiseItem extends BaseRecord {
  watchedCategory: string; // Expense category name or "All Want spending"
  limit: number;
  penalty: number;
  investInCategory: string;
  sinceMonth: string; // YYYY-MM
}

export interface JarItem extends BaseRecord {
  item: string;
  amount: number;
  categoryName: string;
  parkedAt: number; // epoch ms
  waitHours: number;
  decision: JarDecision;
  rescuedTo: string;
}

export interface StreakCheckIn extends BaseRecord {
  date: string; // YYYY-MM-DD unique
}

export interface FastItem extends BaseRecord {
  categoryName: string;
  days: 7 | 15 | 30;
  startDate: string; // YYYY-MM-DD
}

export interface CalendarItem extends BaseRecord {
  name: string; // unique, also ledger description
  kind: CalendarKind;
  amount: number;
  amountType: SegmentType; // Fixed or Variable
  dueDate: string; // YYYY-MM-DD
  anchorDay?: number; // original day-of-month to prevent 31 -> 28 permanent drift
  repeat: RepeatType;
  endDate: string | null; // YYYY-MM-DD
  categoryName: string;
}

export interface WeeklyReview extends BaseRecord {
  weekStart: string; // Monday YYYY-MM-DD unique
  reviewedAt: number;
  decision: string | null;
  kept: 'yes' | 'no' | null;
}

export interface AppSettings extends BaseRecord {
  id: 'default';
  workHoursPerMonth: number;
  dailyLine: number | 'auto';
  roundUpEnabled: boolean;
  roundUpStep: 10 | 50 | 100 | 500;
  roundUpBoost: 1 | 2 | 3;
  roundUpCategory: string;
  roundUpSinceMonth: string | null;
  coolingOffDefaultHours: 12 | 24 | 48 | 72 | 120 | 168;
  coolingOffNudgeLimit: number;
  theme: ThemePreference;
  appLockEnabled: boolean;
  appLockPinHash: string | null;
  privacyMode: boolean;
  creepWindowMonths: 3 | 6 | 12;
  creepIgnoredCategories: string[];
  creepDismissedMonth: string | null;
  leaksThreshold: 100 | 200 | 300 | 500;
  leaksIgnoredCategories: string[];
  lastBackupAt: number | null;
  backupBannerDismissedAt: number | null;
  onboardingDone: boolean;
}

export type RouteId =
  | 'dashboard'
  | 'calendar'
  | 'insights'
  | 'weekly-review'
  | 'monthly-score'
  | 'streaks'
  | 'ledger'
  | 'small-leaks'
  | 'cooling-off'
  | 'goals'
  | 'promises'
  | 'round-up'
  | 'net-worth'
  | 'retirement'
  | 'health-score'
  | 'settings';

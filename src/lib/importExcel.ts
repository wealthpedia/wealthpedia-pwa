import { db, makeDefaultHealthProfile, makeDefaultRetirementPlan, updateSettings } from '../db';
import type {
  CalendarItem,
  Category,
  CategoryType,
  Goal,
  HeadType,
  JarItem,
  NetWorthSnapshot,
  NetWorthYearly,
  PromiseItem,
  RepeatType,
  SegmentType,
  Transaction,
  VerdictType,
} from '../types';
import { addMonthsToDate, daysInMonth, todayISO, uuid } from './format';

export interface ImportPreview {
  categories: Category[];
  transactions: Transaction[];
  calendarItems: CalendarItem[];
  netWorthSnapshots: NetWorthSnapshot[];
  netWorthYearly: NetWorthYearly[];
  goals: Goal[];
  promises: PromiseItem[];
  jarItems: JarItem[];
  skipped: { sheet: string; reason: string }[];
  counts: Record<string, number>;
}

function parseNumber(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[₹,\s]/g, '');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function parseExcelDate(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' && val > 1) {
    const utcMs = Date.UTC(1899, 11, 30) + Math.floor(val) * 86400000;
    const d = new Date(utcMs);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return `${val.getFullYear()}-${String(val.getMonth() + 1).padStart(2, '0')}-${String(val.getDate()).padStart(2, '0')}`;
  }
  if (typeof val === 'string') {
    const s = val.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
    if (dmy) {
      const dd = Number(dmy[1]);
      const mm = Number(dmy[2]);
      let yy = Number(dmy[3]);
      if (yy < 100) yy += 2000;
      if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
        return `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
      }
    }
  }
  return null;
}

function normalizeHead(val: unknown): HeadType {
  const s = String(val ?? '').trim().toLowerCase();
  if (s === 'need') return 'Need';
  if (s === 'want') return 'Want';
  if (s === 'saving' || s === 'savings') return 'Saving';
  return 'none';
}

function normalizeType(val: unknown): CategoryType {
  const s = String(val ?? '').trim().toLowerCase();
  if (s === 'income') return 'Income';
  if (s === 'investment') return 'Investment';
  if (s === 'other') return 'Other';
  return 'Expense';
}

function normalizeSegment(val: unknown): SegmentType {
  return String(val ?? '').trim().toLowerCase() === 'fixed' ? 'Fixed' : 'Variable';
}

function getCell(row: Record<string, unknown>, ...keys: string[]): unknown {
  for (const k of keys) {
    if (k in row && row[k] !== undefined && row[k] !== '') return row[k];
    const lower = k.toLowerCase();
    for (const rk of Object.keys(row)) {
      if (rk.trim().toLowerCase() === lower && row[rk] !== undefined && row[rk] !== '') {
        return row[rk];
      }
    }
  }
  return undefined;
}

export async function parseExcelWorkbook(file: File): Promise<ImportPreview> {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: false });
  const now = Date.now();
  const today = todayISO();
  const curMonth = today.slice(0, 7);

  const skipped: { sheet: string; reason: string }[] = [];
  const categories: Category[] = [];
  const catByName = new Map<string, Category>();

  const readSheet = (name: string): Record<string, unknown>[] => {
    const matched = wb.SheetNames.find(
      (s) => s.trim().toLowerCase() === name.trim().toLowerCase()
    );
    if (!matched) return [];
    const sheet = wb.Sheets[matched];
    return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  };

  // 1. Categories
  for (const row of readSheet('Category')) {
    const name = String(getCell(row, 'Category Name', 'Category', 'Name') ?? '').trim();
    if (!name) {
      skipped.push({ sheet: 'Category', reason: 'Empty category name' });
      continue;
    }
    if (catByName.has(name)) continue;
    const cat: Category = {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name,
      type: normalizeType(getCell(row, 'Type')),
      segment: normalizeSegment(getCell(row, 'Segment')),
      head: normalizeHead(getCell(row, 'Head')),
      archived: false,
    };
    categories.push(cat);
    catByName.set(name, cat);
  }

  // Ensure Goal Savings exists on import if missing
  if (!catByName.has('Goal Savings')) {
    const gs: Category = {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name: 'Goal Savings',
      type: 'Investment',
      segment: 'Variable',
      head: 'Saving',
      archived: false,
    };
    categories.push(gs);
    catByName.set(gs.name, gs);
  }

  // 2. Transactions ("Entry Log")
  const transactions: Transaction[] = [];
  for (const row of readSheet('Entry Log')) {
    const date = parseExcelDate(getCell(row, 'Date'));
    const description = String(getCell(row, 'Description', 'Desc') ?? '').trim();
    const amount = Math.abs(parseNumber(getCell(row, 'Amount')));
    const categoryName = String(getCell(row, 'Category', 'Category Name') ?? '').trim();
    if (!date || !description || amount <= 0 || !categoryName) {
      skipped.push({
        sheet: 'Entry Log',
        reason: `Missing date/description/amount/category (${description || 'blank'})`,
      });
      continue;
    }
    let cat = catByName.get(categoryName);
    if (!cat) {
      cat = {
        id: uuid(),
        createdAt: now,
        updatedAt: now,
        name: categoryName,
        type: normalizeType(getCell(row, 'Type')),
        segment: normalizeSegment(getCell(row, 'Segment')),
        head: normalizeHead(getCell(row, 'Head')),
        archived: false,
      };
      categories.push(cat);
      catByName.set(categoryName, cat);
    }
    const rawVerdict = String(getCell(row, 'Verdict') ?? '').trim();
    const verdict: VerdictType | null =
      rawVerdict === 'Worth it' || rawVerdict === 'Meh' || rawVerdict === 'Regret'
        ? rawVerdict
        : null;
    transactions.push({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      date,
      description: description.slice(0, 200),
      amount: Math.round(amount * 100) / 100,
      categoryName,
      type: cat.type,
      segment: cat.segment,
      head: cat.head,
      verdict,
      source: 'import',
    });
  }

  // 3. Recurring Entry -> calendarItems
  const calendarItems: CalendarItem[] = [];
  const calNames = new Set<string>();
  const catsLoggedThisMonth = new Set(
    transactions.filter((t) => t.date.slice(0, 7) === curMonth).map((t) => t.categoryName)
  );
  for (const row of readSheet('Recurring Entry')) {
    const name = String(getCell(row, 'Description', 'Name') ?? '').trim();
    const categoryName = String(getCell(row, 'Category') ?? '').trim();
    const amount = parseNumber(getCell(row, 'Amount'));
    const day = Math.max(1, Math.min(31, Math.round(parseNumber(getCell(row, 'Day')) || 1)));
    if (!name || !categoryName || amount <= 0 || calNames.has(name)) continue;
    const cat = catByName.get(categoryName);
    const kind = cat?.type === 'Income' ? 'In' : 'Out';
    const dim = daysInMonth(curMonth);
    let dueDate = `${curMonth}-${String(Math.min(day, dim)).padStart(2, '0')}`;
    if (catsLoggedThisMonth.has(categoryName)) {
      dueDate = addMonthsToDate(dueDate, 1, day);
    }
    calNames.add(name);
    calendarItems.push({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name,
      kind,
      amount,
      amountType: 'Fixed',
      dueDate,
      anchorDay: day,
      repeat: 'Monthly',
      endDate: null,
      categoryName,
    });
  }

  // Optional Bills sheet
  for (const row of readSheet('Bills')) {
    const name = String(getCell(row, 'Bill', 'Name') ?? '').trim();
    const categoryName = String(getCell(row, 'Category') ?? '').trim();
    const amount = parseNumber(getCell(row, 'Amount'));
    const dueDate = parseExcelDate(getCell(row, 'Due Date'));
    if (!name || !categoryName || !dueDate || calNames.has(name)) continue;
    const repeatRaw = String(getCell(row, 'Repeat') ?? 'Monthly').trim();
    const repeat: RepeatType =
      repeatRaw === 'Weekly' ||
      repeatRaw === 'Quarterly' ||
      repeatRaw === 'Half-yearly' ||
      repeatRaw === 'Yearly' ||
      repeatRaw === 'Once'
        ? repeatRaw
        : 'Monthly';
    calNames.add(name);
    calendarItems.push({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name,
      kind: String(getCell(row, 'Type') ?? 'Out').trim() === 'In' ? 'In' : 'Out',
      amount,
      amountType: normalizeSegment(getCell(row, 'Amount Type')),
      dueDate,
      anchorDay: Number(dueDate.slice(8, 10)),
      repeat,
      endDate: parseExcelDate(getCell(row, 'End Date')),
      categoryName,
    });
  }

  // 4. Net Worth Data
  const netWorthSnapshots: NetWorthSnapshot[] = [];
  for (const row of readSheet('Net Worth Data')) {
    const date = parseExcelDate(getCell(row, 'Date'));
    if (!date) {
      skipped.push({ sheet: 'Net Worth Data', reason: 'Missing snapshot date' });
      continue;
    }
    const snap: NetWorthSnapshot = {
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      date,
      cashBank: parseNumber(getCell(row, 'Cash - Credit Card', 'CashBank')),
      fixedDeposit: parseNumber(getCell(row, 'Fixed Deposit', 'FixedDeposit')),
      stocks: parseNumber(getCell(row, 'Stocks')),
      mutualFunds: parseNumber(getCell(row, 'Mutual Fund', 'Mutual Funds', 'MutualFunds')),
      epf: parseNumber(getCell(row, 'EPF')),
      gratuitySuper: parseNumber(getCell(row, 'Gratuity & Super Annuation', 'Gratuity')),
      ppf: parseNumber(getCell(row, 'PPF')),
      goldSilver: parseNumber(getCell(row, 'Gold/Silver (Investment)', 'GoldSilver')),
      crypto: parseNumber(getCell(row, 'Crypto')),
      realEstateInvestment: parseNumber(getCell(row, 'Real Estate (Investment)', 'RealEstateInvestment')),
      automobile: parseNumber(getCell(row, 'Automobile')),
      residentialProperty: parseNumber(getCell(row, 'Residential Property', 'ResidentialProperty')),
      liabilities: parseNumber(getCell(row, 'LIABILITIES', 'Liabilities')),
    };
    const nw =
      snap.cashBank +
      snap.fixedDeposit +
      snap.stocks +
      snap.mutualFunds +
      snap.epf +
      snap.gratuitySuper +
      snap.ppf +
      snap.goldSilver +
      snap.crypto +
      snap.realEstateInvestment +
      snap.automobile +
      snap.residentialProperty -
      snap.liabilities;
    if (nw === 0) {
      skipped.push({ sheet: 'Net Worth Data', reason: `Zero net worth (${date})` });
      continue;
    }
    netWorthSnapshots.push(snap);
  }

  // 5. Optional Goals / Pacts / Jar / NW_Trend
  const netWorthYearly: NetWorthYearly[] = [];
  for (const row of readSheet('PF')) {
    const date = parseExcelDate(getCell(row, 'Date'));
    const nw = parseNumber(getCell(row, 'Networth', 'Net Worth'));
    if (date && nw !== 0) {
      netWorthYearly.push({ id: uuid(), createdAt: now, updatedAt: now, date, netWorth: nw });
    }
  }

  const goals: Goal[] = [];
  for (const row of readSheet('Goals')) {
    const name = String(getCell(row, 'Name', 'Goal') ?? '').trim();
    if (!name) continue;
    goals.push({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      name,
      target: parseNumber(getCell(row, 'Target')),
      saved: parseNumber(getCell(row, 'Saved')),
      targetDate: parseExcelDate(getCell(row, 'Target Date', 'TargetDate')),
    });
  }

  const promises: PromiseItem[] = [];
  for (const row of readSheet('Pacts')) {
    const watchedCategory = String(getCell(row, 'Category', 'watchedCategory') ?? '').trim();
    if (!watchedCategory) continue;
    promises.push({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      watchedCategory,
      limit: parseNumber(getCell(row, 'Limit')),
      penalty: parseNumber(getCell(row, 'Penalty')),
      investInCategory: String(getCell(row, 'Invest In', 'investInCategory') ?? 'PPF Account'),
      sinceMonth: String(getCell(row, 'Since', 'sinceMonth') ?? curMonth).slice(0, 7),
    });
  }

  const jarItems: JarItem[] = [];
  for (const row of readSheet('Jar')) {
    const item = String(getCell(row, 'Item') ?? '').trim();
    if (!item) continue;
    jarItems.push({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      item,
      amount: parseNumber(getCell(row, 'Amount')),
      categoryName: String(getCell(row, 'Category') ?? 'Shopping'),
      parkedAt: parseNumber(getCell(row, 'Parked At', 'parkedAt')) || now,
      waitHours: parseNumber(getCell(row, 'Wait Hours', 'waitHours')) || 72,
      decision: (String(getCell(row, 'Decision') ?? 'waiting') as JarItem['decision']) || 'waiting',
      rescuedTo: String(getCell(row, 'Rescued To', 'rescuedTo') ?? ''),
    });
  }

  return {
    categories,
    transactions,
    calendarItems,
    netWorthSnapshots,
    netWorthYearly,
    goals,
    promises,
    jarItems,
    skipped,
    counts: {
      categories: categories.length,
      transactions: transactions.length,
      calendarItems: calendarItems.length,
      netWorthSnapshots: netWorthSnapshots.length,
      netWorthYearly: netWorthYearly.length,
      goals: goals.length,
      promises: promises.length,
      jarItems: jarItems.length,
    },
  };
}

export async function applyImportPreview(preview: ImportPreview): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.categories,
      db.transactions,
      db.calendarItems,
      db.netWorthSnapshots,
      db.netWorthYearly,
      db.goals,
      db.promises,
      db.jarItems,
      db.retirementPlan,
      db.healthProfile,
    ],
    async () => {
      await Promise.all([
        db.categories.clear(),
        db.transactions.clear(),
        db.calendarItems.clear(),
        db.netWorthSnapshots.clear(),
        db.netWorthYearly.clear(),
        db.goals.clear(),
        db.promises.clear(),
        db.jarItems.clear(),
      ]);
      if (preview.categories.length) await db.categories.bulkPut(preview.categories);
      if (preview.transactions.length) await db.transactions.bulkPut(preview.transactions);
      if (preview.calendarItems.length) await db.calendarItems.bulkPut(preview.calendarItems);
      if (preview.netWorthSnapshots.length) await db.netWorthSnapshots.bulkPut(preview.netWorthSnapshots);
      if (preview.netWorthYearly.length) await db.netWorthYearly.bulkPut(preview.netWorthYearly);
      if (preview.goals.length) await db.goals.bulkPut(preview.goals);
      if (preview.promises.length) await db.promises.bulkPut(preview.promises);
      if (preview.jarItems.length) await db.jarItems.bulkPut(preview.jarItems);
      if (!(await db.retirementPlan.get('default'))) {
        await db.retirementPlan.put(makeDefaultRetirementPlan());
      }
      if (!(await db.healthProfile.get('default'))) {
        await db.healthProfile.put(makeDefaultHealthProfile());
      }
    }
  );
  await updateSettings({ onboardingDone: true });
}

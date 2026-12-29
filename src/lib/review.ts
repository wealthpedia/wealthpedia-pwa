import type { Transaction, WeeklyReview } from '../types';
import {
  addDays,
  diffDays,
  formatINR,
  median,
  mondayOfWeek,
  parseISODate,
  round2,
} from './format';
import { isSavingsMove } from './ledger';

export interface WeeklyFigures {
  weekStart: string;
  weekEnd: string;
  effectiveEnd: string;
  entryCount: number;
  spent: number;
  saved: number;
  biggest: Transaction | null;
  noSpendDays: number;
  smallSpends: number;
  byCategory: Map<string, number>;
}

export interface ReviewChoiceOption {
  id: string;
  label: string;
  actionType: 'fast' | 'goal' | 'jar' | 'log' | 'none';
  categoryName?: string;
  suggestedAmount?: number;
}

export interface WeeklyReviewComputed {
  weekStart: string;
  weekEnd: string;
  showDashboardCard: boolean;
  figures: WeeklyFigures;
  usualSpent: number;
  usualSmallSpends: number;
  winMessage: string;
  choices: ReviewChoiceOption[];
  reviewStreak: number;
  previousReview: WeeklyReview | null;
}

export function getReviewWeekStart(today: string): string {
  const dow = parseISODate(today).getDay(); // 0 = Sun
  const thisMonday = mondayOfWeek(today);
  return dow === 0 ? thisMonday : addDays(thisMonday, -7);
}

export function shouldShowReviewCardOnDashboard(today: string): boolean {
  const dow = parseISODate(today).getDay(); // 0 = Sun, 1 = Mon, 2 = Tue
  return dow === 0 || dow === 1 || dow === 2;
}

export function computeWeekFigures(
  weekStart: string,
  transactions: Transaction[],
  today: string
): WeeklyFigures {
  const weekEnd = addDays(weekStart, 6);
  const effectiveEnd = weekEnd < today ? weekEnd : today;
  let entryCount = 0;
  let spent = 0;
  let saved = 0;
  let biggest: Transaction | null = null;
  let smallSpends = 0;
  const spentDays = new Set<string>();
  const byCategory = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.date < weekStart || tx.date > effectiveEnd) continue;
    entryCount += 1;
    if (tx.type === 'Investment') {
      saved += tx.amount;
      continue;
    }
    if (tx.type !== 'Expense') continue;
    if (isSavingsMove(tx)) {
      saved += tx.amount;
      continue;
    }
    spent += tx.amount;
    spentDays.add(tx.date);
    byCategory.set(tx.categoryName, (byCategory.get(tx.categoryName) ?? 0) + tx.amount);
    if (!biggest || tx.amount > biggest.amount) biggest = tx;
    if (tx.amount <= 200) smallSpends += tx.amount;
  }

  const totalDaysSoFar = Math.max(0, diffDays(weekStart, effectiveEnd) + 1);
  const noSpendDays = Math.max(0, totalDaysSoFar - spentDays.size);

  return {
    weekStart,
    weekEnd,
    effectiveEnd,
    entryCount,
    spent: round2(spent),
    saved: round2(saved),
    biggest,
    noSpendDays,
    smallSpends: round2(smallSpends),
    byCategory,
  };
}

export function computeWeeklyReview(
  transactions: Transaction[],
  reviews: WeeklyReview[],
  today: string,
  coolingOffNudgeLimit: number,
  overrideWeekStart?: string
): WeeklyReviewComputed {
  const weekStart = overrideWeekStart ?? getReviewWeekStart(today);
  const weekEnd = addDays(weekStart, 6);
  const figures = computeWeekFigures(weekStart, transactions, today);

  // Up to 8 previous weeks with any entry
  const priorWeeks: WeeklyFigures[] = [];
  for (let i = 1; i <= 24 && priorWeeks.length < 8; i++) {
    const ws = addDays(weekStart, -7 * i);
    const wf = computeWeekFigures(ws, transactions, ws === today ? today : addDays(ws, 6));
    if (wf.entryCount > 0) priorWeeks.push(wf);
  }

  const usualSpent = round2(median(priorWeeks.map((w) => w.spent)));
  const usualSmallSpends = round2(median(priorWeeks.map((w) => w.smallSpends)));

  const allCats = new Set<string>([...figures.byCategory.keys()]);
  for (const w of priorWeeks) for (const c of w.byCategory.keys()) allCats.add(c);

  const usualByCat = new Map<string, number>();
  for (const c of allCats) {
    usualByCat.set(
      c,
      round2(median(priorWeeks.map((w) => w.byCategory.get(c) ?? 0)))
    );
  }

  // Biggest category cut
  let biggestCut: { cat: string; cut: number } | null = null;
  let biggestSpike: { cat: string; diff: number; spent: number } | null = null;
  for (const c of allCats) {
    const u = usualByCat.get(c) ?? 0;
    const s = figures.byCategory.get(c) ?? 0;
    const cut = round2(u - s);
    if (u >= 300 && cut >= 200 && (!biggestCut || cut > biggestCut.cut)) {
      biggestCut = { cat: c, cut };
    }
    const diff = round2(s - u);
    if (diff >= 300 && (!biggestSpike || diff > biggestSpike.diff)) {
      biggestSpike = { cat: c, diff, spent: s };
    }
  }

  // One win (first matching rule)
  let winMessage: string;
  if (usualSpent > 0 && figures.spent < 0.9 * usualSpent) {
    winMessage = `You spent ${formatINR(usualSpent - figures.spent)} less than in a usual week.`;
  } else if (figures.saved > 0) {
    winMessage = `${formatINR(figures.saved)} went into investments and goals.`;
  } else if (figures.noSpendDays >= 2) {
    winMessage = `You had ${figures.noSpendDays} no-spend days this week.`;
  } else if (biggestCut) {
    winMessage = `${biggestCut.cat} was ${formatINR(biggestCut.cut)} lower than usual.`;
  } else if (usualSmallSpends > 0 && figures.smallSpends < usualSmallSpends) {
    winMessage = `Small spends stayed below your usual week.`;
  } else if (figures.noSpendDays === 1) {
    winMessage = `You had 1 no-spend day this week.`;
  } else if (figures.entryCount > 0) {
    winMessage = `You logged ${figures.entryCount} ${figures.entryCount === 1 ? 'entry' : 'entries'}. Keeping an eye on it is the habit that counts.`;
  } else {
    winMessage = `You showed up for your review. That's the habit that counts.`;
  }

  // One choice (at most four)
  const choices: ReviewChoiceOption[] = [];
  if (biggestSpike) {
    choices.push({
      id: 'fast',
      label: `Take a 7-day break from ${biggestSpike.cat} (${formatINR(biggestSpike.spent)} this week)`,
      actionType: 'fast',
      categoryName: biggestSpike.cat,
    });
  }
  if (usualSpent > 0 && figures.spent < usualSpent) {
    const keep = Math.max(500, Math.round((usualSpent - figures.spent) / 500) * 500);
    choices.push({
      id: 'goal',
      label: `Move ${formatINR(keep)} you kept this week into a savings goal`,
      actionType: 'goal',
      suggestedAmount: keep,
    });
  } else {
    choices.push({
      id: 'keep',
      label: `Keep next week near a usual week: about ${formatINR(usualSpent)}`,
      actionType: 'log',
    });
  }
  if (coolingOffNudgeLimit > 0 && choices.length < 3) {
    choices.push({
      id: 'jar',
      label: `Park the next impulse purchase over ${formatINR(coolingOffNudgeLimit)} in the Cooling-off jar first`,
      actionType: 'jar',
    });
  }
  if (choices.length < 3) {
    choices.push({
      id: 'log-same-day',
      label: 'Log every spend the same day next week',
      actionType: 'log',
    });
  }
  choices.push({
    id: 'none',
    label: 'Nothing to change: this week was fine',
    actionType: 'none',
  });

  const reviewedSet = new Set(reviews.map((r) => r.weekStart));
  let streakCursor = reviewedSet.has(weekStart) ? weekStart : addDays(weekStart, -7);
  let reviewStreak = 0;
  let guard = 0;
  while (reviewedSet.has(streakCursor) && guard < 260) {
    reviewStreak += 1;
    streakCursor = addDays(streakCursor, -7);
    guard += 1;
  }

  const prevWeekStart = addDays(weekStart, -7);
  const previousReview =
    reviews.find(
      (r) =>
        r.weekStart === prevWeekStart &&
        r.decision !== null &&
        r.decision !== 'Nothing to change: this week was fine'
    ) ?? null;

  return {
    weekStart,
    weekEnd,
    showDashboardCard:
      shouldShowReviewCardOnDashboard(today) && !reviewedSet.has(weekStart),
    figures,
    usualSpent,
    usualSmallSpends,
    winMessage,
    choices: choices.slice(0, 4),
    reviewStreak,
    previousReview,
  };
}

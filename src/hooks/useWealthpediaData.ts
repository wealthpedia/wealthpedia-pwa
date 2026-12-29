import { useLiveQuery } from 'dexie-react-hooks';
import {
  db,
  makeDefaultHealthProfile,
  makeDefaultRetirementPlan,
  makeDefaultSettings,
} from '../db';
import { currentMonthISO, todayISO } from '../lib/format';
import { computeHourlyRate, computeUsualIncome, getMonthWindow } from '../lib/ledger';
import { computeYearsToRetirement, computeRetireYear } from '../lib/worth';
import { resolveCurrentAge } from '../lib/retirement';

export function useWealthpediaData() {
  const data = useLiveQuery(async () => {
    const [
      categories,
      transactions,
      netWorthSnapshots,
      netWorthYearly,
      retirementPlanRow,
      healthProfileRow,
      goals,
      promises,
      jarItems,
      streakCheckIns,
      fasts,
      calendarItems,
      weeklyReviews,
      settingsRow,
    ] = await Promise.all([
      db.categories.orderBy('name').toArray(),
      db.transactions.toArray(),
      db.netWorthSnapshots.orderBy('date').toArray(),
      db.netWorthYearly.orderBy('date').toArray(),
      db.retirementPlan.get('default'),
      db.healthProfile.get('default'),
      db.goals.toArray(),
      db.promises.toArray(),
      db.jarItems.toArray(),
      db.streakCheckIns.toArray(),
      db.fasts.toArray(),
      db.calendarItems.toArray(),
      db.weeklyReviews.toArray(),
      db.settings.get('default'),
    ]);

    const today = todayISO();
    const currentMonth = currentMonthISO();
    const windowMonths = getMonthWindow(currentMonth);
    const settings = settingsRow ?? makeDefaultSettings();
    const retirementPlan = retirementPlanRow ?? makeDefaultRetirementPlan();
    const healthProfile = healthProfileRow ?? makeDefaultHealthProfile();

    const usualIncome = computeUsualIncome(transactions, currentMonth);
    const hourlyRate = computeHourlyRate(usualIncome, settings.workHoursPerMonth);
    const currentAge = resolveCurrentAge(retirementPlan, today);
    const yearsToRetirement = computeYearsToRetirement(
      currentAge,
      retirementPlan.retirementAge
    );
    const retireYear = computeRetireYear(yearsToRetirement, Number(today.slice(0, 4)));

    return {
      today,
      currentMonth,
      windowMonths,
      categories,
      transactions,
      netWorthSnapshots,
      netWorthYearly,
      retirementPlan,
      healthProfile,
      goals,
      promises,
      jarItems,
      streakCheckIns,
      fasts,
      calendarItems,
      weeklyReviews,
      settings,
      usualIncome,
      hourlyRate,
      currentAge,
      yearsToRetirement,
      retireYear,
    };
  }, []);

  return data;
}

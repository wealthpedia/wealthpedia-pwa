import type { AppSettings, CalendarItem, Transaction } from '../types';
import { nextDueDate } from './calendar';
import { formatINR, todayISO } from './format';

const STORAGE_PREFIX = 'wp_notif_';

function tomorrowISO(fromISO: string): string {
  const [y, m, d] = fromISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d + 1);
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${dt.getFullYear()}-${mm}-${dd}`;
}

function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = (hhmm || '20:00').split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return '8:00 PM';
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function wasNotified(key: string): boolean {
  try {
    return localStorage.getItem(STORAGE_PREFIX + key) === '1';
  } catch {
    return false;
  }
}

function markNotified(key: string): void {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, '1');
  } catch {
    // ignore quota / private mode
  }
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermissionIfNeeded(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'default') {
    try {
      return await Notification.requestPermission();
    } catch {
      return Notification.permission;
    }
  }
  return Notification.permission;
}

function fireBrowserNotification(title: string, body: string, tag: string): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    new Notification(title, { body, tag });
    return true;
  } catch {
    return false;
  }
}

export function getCalendarItemsDueTomorrow(
  calendarItems: CalendarItem[],
  today = todayISO()
): CalendarItem[] {
  const tomorrow = tomorrowISO(today);
  return calendarItems.filter((item) => {
    const due = nextDueDate(item);
    return due === tomorrow;
  });
}

export function isDailyReminderDue(
  settings: AppSettings,
  transactions: Transaction[],
  today = todayISO(),
  currentHHMM = nowHHMM()
): boolean {
  if (!settings.dailyEntryReminderEnabled) return false;
  const target = settings.dailyEntryReminderTime || '20:00';
  if (currentHHMM < target) return false;
  const hasTodayEntry = transactions.some((t) => t.date === today);
  return !hasTodayEntry;
}

export interface AlertDispatchResult {
  calendarDue: CalendarItem[];
  dailyDue: boolean;
  firedAny: boolean;
}

/**
 * Checks enabled alerts and dispatches deduplicated browser notifications
 * (once per item/day) when permission is granted.
 */
export function runScheduledNotificationChecks(
  settings: AppSettings,
  calendarItems: CalendarItem[],
  transactions: Transaction[],
  today = todayISO(),
  currentHHMM = nowHHMM()
): AlertDispatchResult {
  let firedAny = false;
  const calendarDue = settings.moneyCalendarAlertsEnabled
    ? getCalendarItemsDueTomorrow(calendarItems, today)
    : [];

  if (settings.moneyCalendarAlertsEnabled && calendarDue.length > 0) {
    const key = `cal_${today}_${calendarDue.map((i) => i.id).sort().join(',')}`;
    if (!wasNotified(key)) {
      const first = calendarDue[0];
      const title =
        calendarDue.length === 1
          ? `Money Calendar: ${first.name} tomorrow`
          : `${calendarDue.length} Money Calendar items due tomorrow`;
      const body =
        calendarDue.length === 1
          ? `${formatINR(first.amount)} is scheduled to post tomorrow.`
          : `Next up: ${first.name} (${formatINR(first.amount)}) and ${calendarDue.length - 1} more.`;
      if (fireBrowserNotification(title, body, `wp-cal-${today}`)) {
        markNotified(key);
        firedAny = true;
      }
    }
  }

  const dailyDue = isDailyReminderDue(settings, transactions, today, currentHHMM);
  if (dailyDue) {
    const target = settings.dailyEntryReminderTime || '20:00';
    const key = `daily_${today}_${target}`;
    if (!wasNotified(key)) {
      if (
        fireBrowserNotification(
          'Daily entry reminder',
          "You haven't logged an entry yet today. Tap to add one in Wealthpedia.",
          `wp-daily-${today}`
        )
      ) {
        markNotified(key);
        firedAny = true;
      }
    }
  }

  return { calendarDue, dailyDue, firedAny };
}

/**
 * Calendar days are `YYYY-MM-DD` strings: free of time zones, comparable
 * as plain strings, and turned into instants only where one is needed.
 */

const pad = (value: number) => String(value).padStart(2, "0");

/** Local calendar day of a date. */
export function dayOf(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Local midnight starting `day`, or the day `offset` days later. */
export function startOfDay(day: string, offset = 0): Date {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(year, month - 1, date + offset);
}

export function addDays(day: string, days: number): string {
  return dayOf(startOfDay(day, days));
}

/** Same day `months` later, clamped to shorter months (Jan 31 → Feb 28). */
export function addMonths(day: string, months: number): string {
  const date = startOfDay(day);
  const first = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const length = new Date(
    first.getFullYear(),
    first.getMonth() + 1,
    0,
  ).getDate();
  first.setDate(Math.min(date.getDate(), length));
  return dayOf(first);
}

/** First day of the month `day` is in. */
export function startOfMonth(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

/** Weekday of a day, 0 = Sunday … 6 = Saturday. */
export function weekday(day: string): number {
  return startOfDay(day).getDay();
}

/**
 * Six weeks of days around the month `day` is in, starting on `firstDay`
 * (0 = Sunday). Always six, so the calendar keeps its height.
 */
export function monthGrid(day: string, firstDay: number): string[][] {
  const first = startOfMonth(day);
  const start = addDays(first, -((weekday(first) - firstDay + 7) % 7));
  return Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, index) => addDays(start, week * 7 + index)),
  );
}

/** Keeps `day` within the optional `min` & `max` days. */
export function clampDay(day: string, min?: string, max?: string): string {
  if (min && day < min) return min;
  if (max && day > max) return max;
  return day;
}

/**
 * First day of the week in a locale (0 = Sunday), Monday where the browser
 * can't tell: most of the world starts there.
 */
export function firstDayOfWeek(locale?: string): number {
  try {
    const info = new Intl.Locale(
      locale ?? new Intl.DateTimeFormat().resolvedOptions().locale,
    ) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    // Days count from Monday = 1 to Sunday = 7; `weekInfo` is the older name
    const firstDay = (info.getWeekInfo?.() ?? info.weekInfo)?.firstDay;
    if (firstDay) return firstDay % 7;
  } catch {}
  return 1;
}

import { addBusinessDays, addDays, differenceInCalendarDays, format, isWeekend, parseISO } from 'date-fns';
import type { Day, Period } from '@/lib/types';

export function toDay(date: Date): Day {
  return format(date, 'yyyy-MM-dd');
}

export function formatDay(day: Day, pattern = 'EEE, MMM d'): string {
  return format(parseISO(day), pattern);
}

/** For the pharmacy's own deadlines. Business days skip weekends but not holidays, so a deadline is never shown later than it is. */
export function addPeriod(day: Day, { days, unit }: Period): Day {
  const date = parseISO(day);
  return toDay(unit === 'business' ? addBusinessDays(date, days) : addDays(date, days));
}

/** US federal holidays, on the day offices close for them. */
function isHoliday(date: Date): boolean {
  const [month, day, weekday] = [date.getMonth() + 1, date.getDate(), date.getDay()];
  const nth = Math.ceil(day / 7);
  if (weekday === 1 && ((month === 1 && nth === 3) || (month === 2 && nth === 3) || (month === 5 && day > 24) || (month === 9 && nth === 1) || (month === 10 && nth === 2))) return true;
  if (weekday === 4 && month === 11 && nth === 4) return true;
  const isFixed = (d: Date) => ['01-01', '06-19', '07-04', '11-11', '12-25'].includes(format(d, 'MM-dd'));
  return isFixed(date) || (weekday === 5 && isFixed(addDays(date, 1))) || (weekday === 1 && isFixed(addDays(date, -1)));
}

/** For a plan's time to answer. Business days skip federal holidays too, so a plan is never called late too early. */
export function addPeriodWithHolidays(day: Day, { days, unit }: Period): Day {
  let date = parseISO(day);
  if (unit === 'calendar') return toDay(addDays(date, days));
  for (let left = days; left > 0;) {
    date = addDays(date, 1);
    if (!isWeekend(date) && !isHoliday(date)) left--;
  }
  return toDay(date);
}

export function addDay(day: Day, count = 1): Day {
  return toDay(addDays(parseISO(day), count));
}

export function daysBetween(from: Day, to: Day): number {
  return differenceInCalendarDays(parseISO(to), parseISO(from));
}

export function periodText({ days, unit }: Period): string {
  return `${days} ${unit === 'business' ? 'business ' : ''}day${days === 1 ? '' : 's'}`;
}

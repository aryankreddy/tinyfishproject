// Fill dates and deadlines are calendar days with no time, stored as 'yyyy-MM-dd'.
// Strings in that form sort and compare correctly, and never shift with the time zone.

import { addBusinessDays, addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import type { DeadlineType } from '@/types';

export function toDay(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

export function formatDay(day: string, pattern = 'MMM d, yyyy'): string {
  return format(parseISO(day), pattern);
}

/** Business days skip weekends only. Public holidays are counted, so a deadline is never shown late. */
export function addToDay(day: string, count: number, type: DeadlineType): string {
  const date = parseISO(day);
  return toDay(type === 'business_days' ? addBusinessDays(date, count) : addDays(date, count));
}

export function daysUntil(day: string, asOf: string): number {
  return differenceInCalendarDays(parseISO(day), parseISO(asOf));
}

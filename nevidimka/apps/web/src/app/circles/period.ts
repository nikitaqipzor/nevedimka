import type { ReportDay } from "@nevidimka/db";

export type Span = "week" | "month";
const DAY = 86400000;
export const isoDay = (value: Date) => value.toISOString().slice(0, 10);
export const shift = (day: string, n: number) => isoDay(new Date(Date.parse(day) + n * DAY));
export const monthStart = (day: string) => day.slice(0, 8) + "01";
export const weekStart = (day: string) => shift(day, -(new Date(day).getUTCDay() + 6) % 7);
export function validDay(value: unknown): value is string {
  return typeof value === "string" && /^20\d\d-\d\d-\d\d$/.test(value)
    && Number.isFinite(Date.parse(value)) && isoDay(new Date(value)) === value;
}

export function bounds(day: string, span: Span, today: string) {
  const month = span === "month";
  const start = month ? monthStart(day) : weekStart(day);
  const last = month ? shift(monthStart(shift(start, 32)), -1) : shift(start, 6);
  const end = last < today ? last : today;
  const previousStart = month ? monthStart(shift(start, -1)) : shift(start, -7);
  const previousLast = shift(start, -1);
  const sameLength = shift(previousStart, (Date.parse(end) - Date.parse(start)) / DAY);
  const previousEnd = last <= today || sameLength > previousLast ? previousLast : sameLength;
  return { start, end, previousStart, previousEnd };
}

export function totals(rows: ReportDay[], first: string, last: string, memberId?: string) {
  const range = rows.filter(row => row.day >= first && row.day <= last && (!memberId || row.memberId === memberId));
  return {
    days: new Set(range.map(r => r.day)).size,
    people: new Set(range.map(r => r.memberId)).size,
    reports: range.filter(r => r.posted).length,
    steps: range.reduce((sum, r) => sum + r.steps, 0),
  };
}

// Construct an allowlist projection even when the source is a full day book.
export function comparison(rows: ReportDay[], day: string, span: Span, today: string, memberId?: string) {
  const { start, end, previousStart, previousEnd } = bounds(day, span, today);
  return {
    current: totals(rows,start,end,memberId),
    previous: totals(rows,previousStart,previousEnd,memberId),
    length: 1 + (Date.parse(end) - Date.parse(start)) / DAY,
    previousLength: 1 + (Date.parse(previousEnd) - Date.parse(previousStart)) / DAY,
  };
}

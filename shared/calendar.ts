/** US federal holidays (observed dates) used for business-day clocks. */
export const FEDERAL_HOLIDAYS = new Set([
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-05-25', '2026-06-19', '2026-07-03',
  '2026-09-07', '2026-10-12', '2026-11-11', '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-05-31', '2027-06-18', '2027-07-05',
  '2027-09-06', '2027-10-11', '2027-11-11', '2027-11-25', '2027-12-24',
  '2027-12-31', // New Year's Day 2028, observed
  '2028-01-17', '2028-02-21', '2028-05-29', '2028-06-19', '2028-07-04',
  '2028-09-04', '2028-10-09', '2028-11-10', '2028-11-23', '2028-12-25',
]);

const pad = (n: number) => String(n).padStart(2, '0');

/** Local-date ISO string (YYYY-MM-DD), never shifted by time zone. */
export const toIso = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const fromIso = (s: string): Date => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const isBusinessDay = (d: Date): boolean => d.getDay() % 6 !== 0 && !FEDERAL_HOLIDAYS.has(toIso(d));

export function addBusinessDays(from: Date | number, n: number): Date {
  const d = new Date(from);
  const step = n < 0 ? -1 : 1;
  let count = 0;
  while (count < Math.abs(n)) {
    d.setDate(d.getDate() + step);
    if (isBusinessDay(d)) count++;
  }
  return d;
}

const midnight = (d: Date | number) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

/** Signed count of business days from a (exclusive) to b (inclusive). */
export function businessDaysBetween(a: Date | number, b: Date | number): number {
  const x = midnight(a);
  const end = midnight(b);
  const step = x < end ? 1 : -1;
  let count = 0;
  while (toIso(x) !== toIso(end)) {
    x.setDate(x.getDate() + step);
    if (isBusinessDay(x)) count += step;
  }
  return count;
}

export const calendarDaysBetween = (a: Date | number, b: Date | number): number =>
  Math.round((midnight(b).getTime() - midnight(a).getTime()) / 864e5);

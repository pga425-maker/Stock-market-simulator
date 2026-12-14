// 날짜 도우미 (YYYYMMDD 문자열)
import { START_YEAR } from '../core/calendar';

export function monthKey(index: number): string {
  const y = START_YEAR + Math.floor(index / 12);
  const m = (index % 12) + 1;
  return `${y}${String(m).padStart(2, '0')}`;
}

export function monthOfDate(d: string): number {
  return (Number(d.slice(0, 4)) - START_YEAR) * 12 + Number(d.slice(4, 6)) - 1;
}

/** 그 달의 평일 (주말만 뺌) */
export function weekdaysOfMonth(index: number): string[] {
  const y = START_YEAR + Math.floor(index / 12);
  const m = index % 12;
  const out: string[] = [];
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  for (let day = 1; day <= last; day++) {
    const wd = new Date(Date.UTC(y, m, day)).getUTCDay();
    if (wd !== 0 && wd !== 6) out.push(`${y}${String(m + 1).padStart(2, '0')}${String(day).padStart(2, '0')}`);
  }
  return out;
}

/** 그 달 n번째 요일(0=일)의 날짜 */
export function nthWeekday(index: number, weekday: number, n: number): string {
  const y = START_YEAR + Math.floor(index / 12);
  const m = index % 12;
  let count = 0;
  for (let day = 1; day <= 31; day++) {
    const dt = new Date(Date.UTC(y, m, day));
    if (dt.getUTCMonth() !== m) break;
    if (dt.getUTCDay() === weekday && ++count === n)
      return `${y}${String(m + 1).padStart(2, '0')}${String(day).padStart(2, '0')}`;
  }
  return weekdaysOfMonth(index).at(-1)!;
}

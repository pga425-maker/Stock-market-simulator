// 게임 달력. 달 번호 0 = 2025년 1월, 131 = 2035년 12월

export const START_YEAR = 2025;
export const END_YEAR = 2035;
export const LAST_MONTH_INDEX = (END_YEAR - START_YEAR + 1) * 12 - 1; // 131
/** 2026년 12월까지 실제 데이터 구간 */
export const LAST_REAL_MONTH_INDEX = (2026 - START_YEAR + 1) * 12 - 1; // 23

export interface YearMonth {
  year: number;
  /** 1 ~ 12 */
  month: number;
}

export function toYearMonth(index: number): YearMonth {
  return { year: START_YEAR + Math.floor(index / 12), month: (index % 12) + 1 };
}

export function toMonthIndex(ym: YearMonth): number {
  return (ym.year - START_YEAR) * 12 + (ym.month - 1);
}

export function isRealDataMonth(index: number): boolean {
  return index <= LAST_REAL_MONTH_INDEX;
}

export function formatYearMonth(index: number): string {
  const { year, month } = toYearMonth(index);
  return `${year}년 ${month}월`;
}

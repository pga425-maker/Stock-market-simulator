// 스킬이 매매에 주는 효과 모음. 스킬트리(7단계)에서 채운다.

import type { GameState } from './state';

export interface Mods {
  /** 매매 수수료 할인 비율 (0.3 = 30% 할인) */
  feeDiscount: number;
  /** 환전 비용 할인 비율 */
  fxDiscount: number;
  /** 대출 이자 할인 비율 */
  loanRateDiscount: number;
  /** 공모주 배정 배수 (1 = 기본) */
  ipoBonus: number;
}

export const BASE_MODS: Mods = { feeDiscount: 0, fxDiscount: 0, loanRateDiscount: 0, ipoBonus: 1 };

/** 상태에 찍힌 스킬로 효과를 계산한다 (스킬 표는 7단계에서 연결) */
export function getMods(_s: GameState): Mods {
  return BASE_MODS;
}

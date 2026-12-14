// 스킬이 매매에 주는 효과 모음

import { skillLevel } from './skills';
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
  /** 이익 보고 팔 때 이익에 더 얹어 주는 비율 (0.1 = +10%) */
  profitBonus: number;
  /** 급락 방패: 10% 넘는 손실 중 돌려받는 비율 */
  crashGuard: number;
  /** 황금손 1년 사용 횟수 */
  goldenHandUses: number;
}

export const BASE_MODS: Mods = {
  feeDiscount: 0, fxDiscount: 0, loanRateDiscount: 0, ipoBonus: 1, profitBonus: 0, crashGuard: 0, goldenHandUses: 1,
};

/** 상태에 찍힌 스킬로 효과를 계산한다 */
export function getMods(s: GameState): Mods {
  const lv = (id: string) => skillLevel(s, id);
  return {
    feeDiscount: 0.15 * lv('fee_cut'),
    fxDiscount: 0.2 * lv('fx_cut'),
    loanRateDiscount: 0.1 * lv('loan_cut'),
    ipoBonus: 1 + 0.25 * lv('ipo_bonus'),
    profitBonus: 0.02 * lv('profit_boost'),
    crashGuard: 0.1 * lv('crash_guard'),
    goldenHandUses: 1 + lv('golden_hand_plus'),
  };
}

// 경험치·레벨·칭호·스킬 포인트 주기 (7단계에서 채움)

import type { AssetDef } from '../engine/types';
import type { GameState } from './state';
import type { AdvanceResult, MarketSource } from './turn';

export type PlayerAction =
  | { kind: 'buy'; assetId: string; def: AssetDef }
  | { kind: 'sell'; assetId: string; def: AssetDef; gain: number }
  | { kind: 'donate' };

export interface MonthAwards {
  monthTitles: string[];
  yearTitles: string[];
  yearPoints: number;
}

/** 매매·기부 바로 뒤에 받는 칭호 */
export function onAction(_s: GameState, _a: PlayerAction): string[] {
  return [];
}

/** 다음 달로 뒤에 경험치·칭호·스킬 포인트 */
export function afterMonth(_s: GameState, _src: MarketSource, _res: AdvanceResult): MonthAwards {
  return { monthTitles: [], yearTitles: [], yearPoints: 0 };
}

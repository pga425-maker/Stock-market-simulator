// 화면 상태 (저장하지 않음)

import type { MonthLog, YearReport } from '../core/state';
import type { Leverage } from '../core/trade';
import type { ChartRange, TradeTab } from './data';
import type { Route } from './parts';

export type Modal =
  | { kind: 'month'; log: MonthLog; newTitles: string[]; levelUp: number }
  | { kind: 'news' }
  | { kind: 'year'; report: YearReport; points: number; newTitles: string[] }
  | { kind: 'final' }
  | { kind: 'donate' }
  | { kind: 'deposit' }
  | { kind: 'loan' }
  | { kind: 'ipo'; assetId: string }
  | { kind: 'newgame' }
  | { kind: 'password' }
  | { kind: 'confirm' }
  | { kind: 'done'; title: string; lines: string[] }
  | { kind: 'help' };

export interface UiState {
  route: Route;
  tab: TradeTab;
  sector: string;
  search: string;
  sel: string | null;
  /** 폰에서 종목 상세를 보는 중 */
  phoneDetail: boolean;
  /** 사기·팔기 화면을 열었는지 (1100px 미만) */
  orderOpen: boolean;
  /** 종목 그래프 기간 */
  range: ChartRange;
  /** 숫자판이 지금 넣는 칸, 막 골랐으면 첫 숫자가 새로 씀 */
  pad: 'qty' | 'limit';
  padFresh: boolean;
  /** 폰 홈에서 총자산 그래프를 펼쳤는지 */
  assetOpen: boolean;
  side: 'buy' | 'sell';
  mode: 'now' | 'reserve';
  qty: string;
  limit: string;
  lev: Leverage;
  /** 창에 쓰는 금액·수량 입력 */
  amount: string;
  msg: { ok: boolean; text: string } | null;
  modals: Modal[];
  toast: string | null;
  /** 비밀번호 바꾸기 창에 넣은 값. 창을 닫으면 지운다 */
  pw: { cur: string; next: string; next2: string; busy: boolean };
  /** 최종 결산 기록 올리기 상태 */
  upload: 'sending' | 'sent' | 'waiting' | null;
}

export function newUi(): UiState {
  return {
    route: 'main', tab: 'kr', sector: '전체', search: '', sel: null, phoneDetail: false, assetOpen: false, orderOpen: false, range: '3m', pad: 'qty', padFresh: false,
    side: 'buy', mode: 'now', qty: '', limit: '', lev: 1, amount: '', msg: null, modals: [], toast: null, upload: null, pw: { cur: '', next: '', next2: '', busy: false },
  };
}

// 화면에 쓰는 계산 (엔진 결과에서 필요한 것만 꺼냄)

import { MARGIN } from '../core/config';
import type { GameState } from '../core/state';
import { collateralRatio, grossAssets, holdingValue, netAssets, type MarketView } from '../core/trade';
import { viewAt } from '../core/turn';
import type { MarketSim } from '../engine/market';
import type { AssetDef, Bar, MonthResult } from '../engine/types';

export interface Ctx {
  s: GameState;
  sim: MarketSim;
}

/** 지금 화면에 보이는 (지난 달) 결과. 첫 달이면 null */
export const lastResult = (c: Ctx): MonthResult | null => (c.s.monthIndex > 0 ? c.sim.get(c.s.monthIndex - 1) : null);

export const viewNow = (c: Ctx): MarketView => viewAt(c.sim, c.s.monthIndex);

/** 지난 한 달 동안 가격 변화 (첫 달이면 null) */
export function monthChange(c: Ctx, id: string): number | null {
  const m = c.s.monthIndex;
  if (m <= 0) return null;
  const a = c.sim.before(m - 1).priceKRW[id];
  const b = c.sim.before(m).priceKRW[id];
  if (!a || !b) return null;
  return b / a - 1;
}

/** 최근 몇 달 하루 캔들 (원화로 바꿔서) */
export function barsKRW(c: Ctx, id: string, months = 3): Bar[] {
  const m = c.s.monthIndex;
  const out: Bar[] = [];
  const d = c.sim.def(id);
  for (let k = Math.max(0, m - months); k < m; k++) {
    const r = c.sim.get(k);
    const bars = r.bars[id] ?? [];
    if (d?.currency === 'USD') {
      const fx = new Map(r.fx.map((x) => [x.d, x.v]));
      let last = r.fx[0]?.v ?? 1;
      for (const b of bars) {
        const v = fx.get(b.d) ?? last;
        last = v;
        out.push({ d: b.d, o: b.o * v, h: b.h * v, l: b.l * v, c: b.c * v, lim: b.lim });
      }
    } else out.push(...bars);
  }
  return out;
}

export function netNow(c: Ctx): number {
  return netAssets(c.s, viewNow(c));
}

export interface Summary {
  net: number;
  gross: number;
  invested: number;
  /** 지난 한 달 손익 */
  monthGain: number;
  monthRate: number;
  totalRate: number;
  collateral: number;
  danger: boolean;
}

export function summary(c: Ctx): Summary {
  const v = viewNow(c);
  const s = c.s;
  const net = netAssets(s, v);
  const gross = grossAssets(s, v);
  const invested = Object.entries(s.holdings).reduce((a, [id, h]) => a + holdingValue(v, id, h), 0) + s.ipo.reduce((a, x) => a + x.paid, 0);
  const h = s.assetHistory;
  const end = h.at(-1) ?? 10_000_000;
  const prev = h.length >= 2 ? h.at(-2)! : 10_000_000;
  const monthGain = h.length >= 1 ? end - prev : 0;
  const coll = collateralRatio(s, v);
  return {
    net, gross, invested,
    monthGain,
    monthRate: prev > 0 ? monthGain / prev : 0,
    totalRate: net / 10_000_000 - 1,
    collateral: coll,
    danger: s.loan > 0 && coll < MARGIN.maintenance + 0.15,
  };
}

/** 투자 탭 */
export type TradeTab = 'kr' | 'us' | 'coin' | 'gold' | 'safe' | 'etf' | 'ipo';
export const TRADE_TABS: { id: TradeTab; name: string }[] = [
  { id: 'kr', name: '국내 주식' },
  { id: 'us', name: '해외 주식' },
  { id: 'coin', name: '코인' },
  { id: 'gold', name: '금' },
  { id: 'safe', name: '예금·채권' },
  { id: 'etf', name: 'ETF' },
  { id: 'ipo', name: '공모주' },
];

export function tabOf(d: AssetDef): TradeTab {
  switch (d.kind) {
    case 'kr_stock':
    case 'theme':
      return 'kr';
    case 'us_stock':
      return 'us';
    case 'coin':
      return 'coin';
    case 'gold':
      return 'gold';
    case 'etf':
      return 'etf';
    default:
      return 'safe';
  }
}

/** 화면 목록에 보일 종목 (상장 전·폐지된 건 빼되 들고 있으면 보임) */
export function listAssets(c: Ctx, tab: TradeTab): AssetDef[] {
  const st = c.sim.before(c.s.monthIndex).status;
  return c.sim.defs.filter((d) => tabOf(d) === tab && (st[d.id] === 'active' || c.s.holdings[d.id]));
}

export const unitName = (d: AssetDef): string => (d.kind === 'coin' ? '개' : d.kind === 'gold' ? 'g' : d.kind === 'bond' ? '좌' : '주');

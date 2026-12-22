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

/** 그 달 끝에 액면분할(또는 병합)이 있었으면 그 비율, 없으면 1 */
function splitRatio(c: Ctx, id: string, month: number): number {
  return c.sim.get(month).events.reduce((a, e) => (e.kind === 'split' && e.assetId === id && e.ratio ? a * e.ratio : a), 1);
}

/** 지난 한 달 동안 가격 변화 (첫 달이면 null) */
export function monthChange(c: Ctx, id: string): number | null {
  const m = c.s.monthIndex;
  if (m <= 0) return null;
  const a = c.sim.before(m - 1).priceKRW[id];
  const b = c.sim.before(m).priceKRW[id];
  if (!a || !b) return null;
  // 분할로 1주 값이 나뉜 것은 내린 게 아니다
  return (b * splitRatio(c, id, m - 1)) / a - 1;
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

/** 하루 캔들을 지금 1주 기준으로 (분할 전 가격은 비율만큼 나눔) */
export function barsAdjusted(c: Ctx, id: string, months = 3): Bar[] {
  const m = c.s.monthIndex;
  const all = barsKRW(c, id, months);
  const splits: { after: string; ratio: number }[] = [];
  for (let k = Math.max(0, m - months); k < m; k++) {
    const ratio = splitRatio(c, id, k);
    if (ratio !== 1) splits.push({ after: c.sim.get(k).days.at(-1) ?? '', ratio });
  }
  if (!splits.length) return all;
  return all.map((b) => {
    const f = splits.reduce((a, x) => (b.d <= x.after ? a * x.ratio : a), 1);
    return f === 1 ? b : { ...b, o: b.o / f, h: b.h / f, l: b.l / f, c: b.c / f };
  });
}

export type ChartRange = '3m' | '1y' | 'all' | 'candle';

/** 선 그래프 값. 3달은 하루 단위, 1년과 처음부터는 월말 값 (오래된 하루 자료는 지워지므로) */
export function priceSeries(c: Ctx, id: string, range: ChartRange): number[] {
  if (range === '3m' || range === 'candle') return barsAdjusted(c, id, 3).map((b) => b.c);
  const m = c.s.monthIndex;
  if (m <= 0) return [];
  const first = range === '1y' ? Math.max(0, m - 12) : 0;
  const start = c.sim.before(first);
  const out: number[] = [];
  if (start.status[id] === 'active' && (start.priceKRW[id] ?? 0) > 0) out.push(start.priceKRW[id]!);
  for (let k = first; k < m; k++) {
    const r = c.sim.get(k);
    const p = r.closeKRW[id] ?? 0;
    if (r.status[id] === 'upcoming' || !(p > 0)) continue;
    const ratio = splitRatio(c, id, k);
    if (ratio !== 1) out.forEach((v, i) => (out[i] = v / ratio));
    out.push(p);
  }
  return out;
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

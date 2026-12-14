// 종목마다 다른 성질: 시장에 반응하는 정도(베타), 흔들림(변동성), 배당
// 베타와 변동성은 2025~2026년 실제 시세로 계산하고 너무 튀는 값은 범위 안으로 자른다.

import type { CatalogAsset, DailySeries } from '../data/types';
import type { AssetDef, RealData } from './types';

export interface SimParams {
  /** 시장 요인에 반응하는 정도 */
  beta: number;
  /** 섹터 요인에 반응하는 정도 */
  sectorLoad: number;
  /** 회사만의 하루 흔들림 (로그 수익률 표준편차) */
  idioVol: number;
  /** 원·달러 환율 변화에 반응 (수출주 +) */
  fxExposure: number;
  /** 유가 변화에 반응 (정유 +, 항공 -) */
  oilExposure: number;
  /** 금리 수준에 민감한 성장주 */
  growth: number;
  /** AI 관련도 (0~1) */
  ai: number;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** 연 배당수익률 대략값 (게임용). 실제 배당과 같지 않다 */
const DIVIDEND: Record<string, number> = {
  KR005930: 0.022, KR000660: 0.006, KR005380: 0.05, KR000270: 0.055, KR012330: 0.02, KR105560: 0.045,
  KR055550: 0.045, KR086790: 0.055, KR006800: 0.02, KR015760: 0.02, KR005490: 0.03, KR010950: 0.03,
  KR035420: 0.008, KR035720: 0.003, KR003490: 0.02, KR018260: 0.02, KR036570: 0.02, KR251270: 0.01,
  KR009540: 0.01, KR329180: 0.005, KR000100: 0.005, KR012450: 0.004, KR064350: 0.003, KR010120: 0.008,
  KR267260: 0.005, KR298040: 0.005, KR034020: 0.0, KR022100: 0.004, KR307950: 0.01, KR006400: 0.003,
  KR373220: 0, KR247540: 0, KR207940: 0, KR068270: 0.005, KR128940: 0.002, KR028300: 0, KR042700: 0.003,
  KR001440: 0, KR259960: 0, KR042660: 0,
  US_AAPL: 0.005, US_MSFT: 0.007, US_NVDA: 0.0003, US_AVGO: 0.012, US_QCOM: 0.022, US_INTC: 0, US_MU: 0.004,
  US_TSM: 0.012, US_AMD: 0, US_GOOGL: 0.004, US_META: 0.003, US_AMZN: 0, US_NFLX: 0, US_ORCL: 0.01,
  US_CRM: 0.006, US_JPM: 0.02, US_GS: 0.02, US_V: 0.007, US_MA: 0.005, US_JNJ: 0.03, US_LLY: 0.007,
  US_UNH: 0.025, US_XOM: 0.035, US_KO: 0.03, US_WMT: 0.01, US_COST: 0.005, US_LMT: 0.028, US_DAL: 0.01,
  US_ETN: 0.012, US_VST: 0.006, US_CEG: 0.005, US_GEV: 0.002, US_VRT: 0.001,
  E069500: 0.015, E229200: 0.003, E360750: 0.01, E133690: 0.004,
};

const QUARTERLY = new Set(['KR005930', 'KR105560', 'KR055550', 'KR086790', 'KR005490', 'KR005380', 'KR000270']);

const EXPORTERS = new Set(['반도체', '자동차', '조선·방산', '2차전지']);
const AI_LEVEL: Record<string, number> = { 반도체: 1, 'AI·소프트웨어': 0.9, 전력·원전: 0.6, 보안: 0.5, 양자: 0.7, 인터넷: 0.4 };
const GROWTH_LEVEL: Record<string, number> = {
  반도체: 1, 'AI·소프트웨어': 1.2, 인터넷: 0.9, 바이오: 1, 게임: 0.8, 보안: 1, 양자: 1.5, '2차전지': 1, 급등주: 1.2, 코인: 1.5,
};
const AIRLINES = new Set(['KR003490', 'US_DAL']);
const REFINERS = new Set(['KR010950', 'US_XOM']);

function logReturns(s: DailySeries, from = '20250101', to = '20261231'): Map<string, number> {
  const out = new Map<string, number>();
  for (let i = 1; i < s.d.length; i++) {
    const d = s.d[i]!;
    if (d < from || d > to) continue;
    out.set(d, Math.log(s.c[i]! / s.c[i - 1]!));
  }
  return out;
}

/** 큰 값에 덜 휘둘리는 표준편차 (중앙값 절대편차 × 1.4826) */
function robustStd(xs: number[]): number {
  if (xs.length < 10) return 0.02;
  const sorted = [...xs].sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length / 2)]!;
  const dev = xs.map((x) => Math.abs(x - med)).sort((a, b) => a - b);
  return dev[Math.floor(dev.length / 2)]! * 1.4826;
}

function regress(y: Map<string, number>, x: Map<string, number>): { beta: number; resid: number[] } {
  const ys: number[] = [];
  const xs: number[] = [];
  for (const [d, v] of y) {
    const m = x.get(d);
    if (m !== undefined) {
      ys.push(v);
      xs.push(m);
    }
  }
  const n = xs.length;
  if (n < 30) return { beta: 1, resid: ys };
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) ** 2;
  }
  const beta = sxx > 0 ? sxy / sxx : 1;
  return { beta, resid: ys.map((v, i) => v - my - beta * (xs[i]! - mx)) };
}

export function buildAssetDefs(real: RealData): AssetDef[] {
  return real.catalog.assets.map((a): AssetDef => toDef(a, real));
}

function toDef(a: CatalogAsset, real: RealData): AssetDef {
  const ex = real.prices.info[a.id]?.exchange;
  const exchange: 'KS' | 'KQ' | undefined =
    a.kind === 'kr_stock' ? (ex === 'KQ' ? 'KQ' : 'KS') : a.kind === 'theme' ? 'KQ' : a.kind === 'etf' ? 'KS' : undefined;
  const y = DIVIDEND[a.id] ?? 0;
  const months =
    y === 0 ? [] : a.kind === 'us_stock' || QUARTERLY.has(a.id) ? [3, 6, 9, 12] : [4];
  return {
    id: a.id,
    name: a.name,
    kind: a.kind,
    sector: a.sector,
    currency: a.kind === 'us_stock' ? 'USD' : 'KRW',
    exchange,
    priceLimit: a.kind === 'kr_stock' || a.kind === 'theme' || a.kind === 'etf',
    thin: a.kind === 'theme' || (a.kind === 'coin' && !['C_BTC', 'C_ETH', 'C_XRP', 'C_SOL'].includes(a.id)),
    virtual: !!a.virtual,
    leverage: a.leverage,
    underlying: a.underlying,
    dividendYield: y,
    dividendMonths: months,
  };
}

export function estimateParams(defs: AssetDef[], real: RealData): Record<string, SimParams> {
  const kospi = logReturns(real.indices.indices.KOSPI);
  const sp = logReturns(real.indices.indices.SP500);
  const btc = real.prices.prices.C_BTC ? logReturns(real.prices.prices.C_BTC) : new Map<string, number>();
  const out: Record<string, SimParams> = {};
  for (const d of defs) {
    const base: SimParams = {
      beta: 1, sectorLoad: 1, idioVol: 0.015, fxExposure: 0, oilExposure: 0,
      growth: GROWTH_LEVEL[d.sector] ?? 0.3, ai: AI_LEVEL[d.sector] ?? 0,
    };
    if (d.kind === 'kr_stock' && EXPORTERS.has(d.sector)) base.fxExposure = 0.3;
    if (AIRLINES.has(d.id)) base.oilExposure = -0.25;
    if (REFINERS.has(d.id)) base.oilExposure = 0.3;
    const s = real.prices.prices[d.id];
    if (s && (d.kind === 'kr_stock' || d.kind === 'us_stock' || d.kind === 'coin')) {
      const r = logReturns(s);
      const mkt = d.kind === 'kr_stock' ? kospi : d.kind === 'us_stock' ? sp : btc;
      if (d.id === 'C_BTC') {
        base.beta = 1;
        base.idioVol = 0.004;
      } else {
        const { beta, resid } = regress(r, mkt);
        const isCoin = d.kind === 'coin';
        base.beta = clamp(beta, isCoin ? 0.8 : 0.4, isCoin ? 1.8 : 1.9);
        const idio = robustStd(resid);
        base.idioVol = clamp(idio, isCoin ? 0.015 : 0.007, isCoin ? 0.045 : 0.03);
      }
    }
    if (d.kind === 'theme') {
      base.beta = 1.2;
      base.idioVol = 0.035;
      base.growth = 1.2;
    }
    if (d.kind === 'gold') {
      base.beta = 0;
      base.idioVol = 0.009;
      base.growth = -0.3;
    }
    // 섹터 요인 몫만큼 회사 고유 흔들림을 줄여 전체 흔들림이 비슷하게 유지되게 한다
    const sectorVol = 0.007;
    base.idioVol = Math.sqrt(Math.max(base.idioVol ** 2 - (d.kind === 'kr_stock' || d.kind === 'us_stock' ? sectorVol ** 2 : 0), 0.005 ** 2));
    out[d.id] = base;
  }
  return out;
}

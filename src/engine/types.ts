// 시장 엔진이 바깥(매매, 화면)에 내주는 모양

import type { Catalog, RealEvents, RealIndices, RealMacro, RealPrices } from '../data/types';

export interface RealData {
  catalog: Catalog;
  prices: RealPrices;
  indices: RealIndices;
  macro: RealMacro;
  events: RealEvents;
}

/** 하루 캔들. lim: 1 상한가, -1 하한가 */
export interface Bar {
  d: string;
  o: number;
  h: number;
  l: number;
  c: number;
  lim?: 1 | -1;
}

export type IndexId = 'KOSPI' | 'KOSDAQ' | 'SP500' | 'NASDAQ';

export type AssetStatus = 'active' | 'delisted' | 'defaulted' | 'upcoming';

export interface AssetDef {
  id: string;
  name: string;
  kind: 'kr_stock' | 'us_stock' | 'coin' | 'etf' | 'gold' | 'theme' | 'deposit' | 'bond';
  sector: string;
  /** 원화로 거래되면 KRW, 해외 주식은 USD */
  currency: 'KRW' | 'USD';
  /** 국내 거래소 (KS 코스피, KQ 코스닥). 세금 계산용 */
  exchange?: 'KS' | 'KQ';
  /** 하루 ±30% 가격제한이 있는지 */
  priceLimit: boolean;
  /** 거래가 적어 큰 주문이 가격을 움직이는 종목 (급등주, 작은 코인, 새로 상장한 회사) */
  thin: boolean;
  /** 게임이 만든 가상 종목 */
  virtual: boolean;
  /** ETF 배율 */
  leverage?: number;
  underlying?: string;
  /** 연 배당수익률 (0.02 = 2%) */
  dividendYield: number;
  /** 배당 주는 달 (1~12) */
  dividendMonths: number[];
  /** 상장한 달 (게임 중 새로 상장한 회사) */
  listedMonth?: number;
}

export type RateBank = 'FOMC' | 'BOK';

export interface RateDecisionInfo {
  bank: RateBank;
  /** YYYYMMDD */
  date: string;
  decision: '인상' | '인하' | '동결';
  /** 결정 뒤 금리 (FOMC는 상단) */
  rate: number;
  /** 시장 예상 (게임 추정) */
  expected?: RateExpectation;
}

export interface RateExpectation {
  cut: number;
  hold: number;
  hike: number;
}

export type GameEventKind =
  | 'news'
  | 'rate'
  | 'split'
  | 'delist'
  | 'default'
  | 'ipo_offer'
  | 'ipo_listing'
  | 'listing'
  | 'policy';

export interface GameEvent {
  kind: GameEventKind;
  /** YYYYMMDD (그 달 안의 날짜) */
  date: string;
  title: string;
  /** 관련 종목 */
  assetId?: string;
  /** 액면분할 배율 */
  ratio?: number;
  /** 공모가 (원) */
  offerPrice?: number;
  /** 상장폐지·부도 때 돌려받는 값 (1주당, 원) */
  recovery?: number;
  /** 큰 사건 (신문 도장) */
  big?: boolean;
  /** 신문 칸 이름 (반도체, 코인, 세계 등) */
  tag?: string;
}

export interface Rumor {
  text: string;
  /** 진짜 소문인지 (화면에는 정보 스킬이 있어야 힌트로만 보임) */
  truth: boolean;
  /** good 좋은 정보, bad 위험 경고 */
  tone: 'good' | 'bad';
  assetId?: string;
  sector?: string;
  /** 실제로 일이 생기는 달 (진짜일 때) */
  targetMonth: number;
}

export interface ScheduleItem {
  kind: 'FOMC' | 'BOK' | 'earnings' | 'ipo' | 'halving';
  date: string;
  title: string;
  expected?: RateExpectation;
}

export interface Newspaper {
  headline: string;
  lead: string;
  items: { tag: string; title: string }[];
  big: boolean;
}

export interface TaxPolicy {
  /** 증권거래세 (코스피, 코스닥) */
  txTaxKS: number;
  txTaxKQ: number;
  /** 코인 과세 시작 연도. null이면 아직 정해지지 않았거나 유예 */
  coinTaxFrom: number | null;
  coinTaxStatus: 'none' | 'deferred' | 'enacted';
  goldTaxed: boolean;
}

export interface MacroSnapshot {
  fedLower: number;
  fedUpper: number;
  bok: number;
  deposit: number;
  tb3y: number;
  cb3y: number;
  usCpiYoY: number;
  krCpiYoY: number;
  oil: number;
  fx: number;
  fearGreed: number;
  aiIndex: number;
}

export interface MonthResult {
  monthIndex: number;
  /** 이 달 거래일 (모든 종목 합친 것) */
  days: string[];
  /** 종목별 하루 캔들 (해외 주식은 달러, 나머지는 원) */
  bars: Record<string, Bar[]>;
  /** 원·달러 환율 날짜별 */
  fx: { d: string; v: number }[];
  indices: Record<IndexId, Bar[]>;
  /** 달 마지막 종가 (원화 환산) */
  closeKRW: Record<string, number>;
  /** 달 시작 직전 종가 (원화 환산) */
  openKRW: Record<string, number>;
  status: Record<string, AssetStatus>;
  macro: MacroSnapshot;
  /** AI 지수 12개월 등 그래프용: 이 달 값 */
  events: GameEvent[];
  rates: RateDecisionInfo[];
  rumors: Rumor[];
  /** 다음 달 일정 */
  schedule: ScheduleItem[];
  news: Newspaper;
  policy: TaxPolicy;
  /** 실제 데이터 구간이면 true */
  real: boolean;
}

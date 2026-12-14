// data 폴더 JSON 모양

export type AssetKind = 'kr_stock' | 'us_stock' | 'coin' | 'etf' | 'gold' | 'theme' | 'deposit' | 'bond';

export interface CatalogAsset {
  id: string;
  name: string;
  kind: AssetKind;
  sector: string;
  ticker?: string;
  /** ETF가 따라가는 지수 */
  underlying?: string;
  /** ETF 배율 (2 = 2배, -1 = 인버스) */
  leverage?: number;
  source: Record<string, string>;
  /** 실제 데이터 없이 게임이 만드는 종목 */
  virtual?: boolean;
  /** 급등주 테마 이름 */
  theme?: string;
  bond?: { type: 'gov' | 'corp'; duration: number; spreadAdd?: number; defaultPerYear?: number };
}

export interface Catalog {
  assets: CatalogAsset[];
}

/** 칸별 배열로 묶은 일별 시세 */
export interface DailySeries {
  d: string[];
  o: number[];
  h: number[];
  l: number[];
  c: number[];
  v: number[];
}

export interface RealMeta {
  fetchedAt: string;
  start: string;
  end: string;
  missing: string[];
}

export interface RealPrices {
  meta: RealMeta;
  info: Record<string, { exchange: string | null }>;
  prices: Record<string, DailySeries>;
}

export interface RealIndices {
  meta: RealMeta;
  indices: Record<'KOSPI' | 'KOSDAQ' | 'SP500' | 'NASDAQ', DailySeries>;
}

export interface MacroSeries {
  desc: string;
  src: string;
  d: string[];
  v: number[];
}

export interface RealMacro {
  meta: RealMeta;
  macro: Record<string, MacroSeries>;
}

export type RateDecision =
  | { bank: 'FOMC'; date: string; decision: '인상' | '인하' | '동결'; lower: number; upper: number }
  | { bank: 'BOK'; date: string; decision: '인상' | '인하' | '동결'; rate: number };

export interface RealNews {
  month: string;
  big: boolean;
  headline: string;
  items: string[];
}

export interface RealEvents {
  rates: RateDecision[];
  news: RealNews[];
}

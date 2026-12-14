import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Catalog, RealEvents, RealIndices, RealMacro, RealPrices, DailySeries } from '../src/data/types';

const load = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;
const catalog = load<Catalog>('data/catalog.json');
const prices = load<RealPrices>('data/real/prices.json');
const indices = load<RealIndices>('data/real/indices.json');
const macro = load<RealMacro>('data/real/macro.json');
const events = load<RealEvents>('data/real/events.json');

function checkSeries(name: string, s: DailySeries) {
  const n = s.d.length;
  for (const k of ['o', 'h', 'l', 'c', 'v'] as const) expect(s[k].length, `${name}.${k}`).toBe(n);
  for (let i = 0; i < n; i++) {
    if (i > 0) expect(s.d[i]! > s.d[i - 1]!, `${name} 날짜 순서 ${s.d[i]}`).toBe(true);
    const [o, h, l, c] = [s.o[i]!, s.h[i]!, s.l[i]!, s.c[i]!];
    expect([o, h, l, c].every(Number.isFinite), `${name} ${s.d[i]} 숫자`).toBe(true);
    expect(l > 0 && l <= Math.min(o, c) && h >= Math.max(o, c), `${name} ${s.d[i]} OHLC`).toBe(true);
  }
}

describe('실제 데이터 (2025~2026)', () => {
  it('종목 id가 겹치지 않고 약속한 개수만큼 있다', () => {
    const ids = catalog.assets.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    const count = (k: string) => catalog.assets.filter((a) => a.kind === k).length;
    expect(count('kr_stock')).toBeGreaterThanOrEqual(38);
    expect(count('us_stock')).toBeGreaterThanOrEqual(38);
    expect(count('coin')).toBe(10);
    expect(count('gold')).toBe(1);
  });

  it('모든 종목에 2025년 1월 첫 주부터 시세가 있고 값이 정상이다', () => {
    expect(prices.meta.missing).toEqual([]);
    for (const a of catalog.assets.filter((x) => !x.virtual)) {
      const s = prices.prices[a.id];
      expect(s, a.id).toBeDefined();
      expect(s!.d.some((d) => d >= '20250102' && d <= '20250106'), a.id).toBe(true);
      expect(s!.d.some((d) => d.startsWith('202612')), a.id).toBe(true);
      checkSeries(a.id, s!);
    }
  });

  it('지수 4개가 다 있다', () => {
    for (const k of ['KOSPI', 'KOSDAQ', 'SP500', 'NASDAQ'] as const) checkSeries(k, indices.indices[k]);
  });

  it('거시 지표가 다 있다', () => {
    for (const k of ['USDKRW', 'WTI', 'FED_UPPER', 'VIX', 'BOK_RATE', 'KR_TB3Y', 'KR_CB3Y', 'KR_DEPOSIT', 'KR_CPI', 'US_CPI']) {
      const m = macro.macro[k];
      expect(m, k).toBeDefined();
      expect(m!.v.every((x) => Number.isFinite(x) && x >= 0), k).toBe(true);
    }
  });

  it('금리 결정은 1년 8번씩 2년 (FOMC 16번, 한국은행 16번)', () => {
    expect(events.rates.filter((r) => r.bank === 'FOMC').length).toBe(16);
    expect(events.rates.filter((r) => r.bank === 'BOK').length).toBe(16);
  });

  it('2025년 1월부터 2026년 12월까지 매달 신문 1면이 있다', () => {
    const months = events.news.map((n) => n.month);
    for (let y = 2025; y <= 2026; y++)
      for (let m = 1; m <= 12; m++) expect(months).toContain(`${y}-${String(m).padStart(2, '0')}`);
    for (const n of events.news) {
      expect(n.headline.length).toBeGreaterThan(0);
      expect(n.items.length).toBeGreaterThan(0);
    }
  });
});

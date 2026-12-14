import { beforeAll, describe, expect, it } from 'vitest';
import { MarketSim } from '../src/engine/market';
import { buildScenario } from '../src/engine/scenario';
import { LAST_MONTH_INDEX, LAST_REAL_MONTH_INDEX } from '../src/core/calendar';
import type { MonthResult } from '../src/engine/types';
import { loadRealData } from './helpers/realData';

const SEEDS = [1, 2, 3, 4, 5, 6];
const runs = new Map<number, { sim: MarketSim; months: MonthResult[] }>();

beforeAll(() => {
  const real = loadRealData();
  for (const seed of SEEDS) {
    const sim = new MarketSim(seed, real);
    const months: MonthResult[] = [];
    for (let m = 0; m <= LAST_MONTH_INDEX; m++) months.push(sim.get(m));
    runs.set(seed, { sim, months });
  }
}, 120_000);

describe('시장 엔진', () => {
  it('같은 시드면 같은 결과, 다른 시드면 다른 결과', () => {
    const real = loadRealData();
    const a = new MarketSim(1, real);
    for (let m = 0; m <= 40; m++) a.get(m);
    const ref = runs.get(1)!.months;
    for (const m of [24, 30, 40]) expect(a.get(m).closeKRW).toEqual(ref[m]!.closeKRW);
    expect(runs.get(2)!.months[40]!.closeKRW).not.toEqual(ref[40]!.closeKRW);
  });

  it('2025년 1월부터 2035년 12월까지 숫자가 깨지지 않고 가격이 0이 되거나 폭주하지 않음', () => {
    for (const { sim, months } of runs.values()) {
      const start = months[LAST_REAL_MONTH_INDEX]!.closeKRW;
      for (const r of months) {
        for (const [id, p] of Object.entries(r.closeKRW)) {
          if (r.status[id] !== 'active') continue;
          expect(Number.isFinite(p), `${id} ${r.monthIndex}`).toBe(true);
          expect(p, `${id} ${r.monthIndex}`).toBeGreaterThan(0);
          const s0 = start[id];
          if (s0 && r.monthIndex > LAST_REAL_MONTH_INDEX && sim.def(id)?.kind !== 'theme') {
            // 분할이 있으면 가격이 줄어드니 위쪽만 본다
            expect(p / s0, `${id} ${r.monthIndex}`).toBeLessThan(200);
          }
        }
        for (const id of ['KOSPI', 'KOSDAQ', 'SP500', 'NASDAQ'] as const) {
          for (const b of r.indices[id]) expect(Number.isFinite(b.c) && b.c > 0).toBe(true);
        }
        expect(r.macro.aiIndex).toBeGreaterThanOrEqual(0);
        expect(r.macro.aiIndex).toBeLessThanOrEqual(100);
        expect(r.macro.fearGreed).toBeGreaterThanOrEqual(0);
        expect(r.macro.fearGreed).toBeLessThanOrEqual(100);
        expect(r.macro.fx).toBeGreaterThan(800);
        expect(r.macro.fx).toBeLessThan(2300);
      }
    }
  });

  it('급등주는 급등·급락을 반복해도 길게 보면 폭주하지 않음 (처음 가격의 30배 아래)', () => {
    for (const { sim, months } of runs.values()) {
      const first: Record<string, number> = {};
      for (const r of months) {
        for (const [id, p] of Object.entries(r.closeKRW)) {
          if (sim.def(id)?.kind !== 'theme' || r.status[id] !== 'active') continue;
          first[id] ??= p;
          expect(p / first[id]!, `${id} ${r.monthIndex}`).toBeLessThan(30);
        }
      }
    }
  });

  it('캔들 모양이 맞고 국내 종목 하루 변동은 ±30% 안', () => {
    for (const { sim, months } of runs.values()) {
      const lastClose: Record<string, number> = {};
      for (const r of months) {
        for (const [id, bars] of Object.entries(r.bars)) {
          const def = sim.def(id)!;
          for (const b of bars) {
            expect(b.l <= Math.min(b.o, b.c) && b.h >= Math.max(b.o, b.c), `${id} ${b.d}`).toBe(true);
            const prev = lastClose[id];
            if (prev && def.priceLimit && r.monthIndex > LAST_REAL_MONTH_INDEX) {
              expect(b.c / prev, `${id} ${b.d}`).toBeLessThanOrEqual(1.3 + 1e-9 + 1 / prev);
              expect(b.c / prev, `${id} ${b.d}`).toBeGreaterThanOrEqual(0.7 - 1e-9 - 1 / prev);
            }
            lastClose[id] = b.c;
          }
        }
        // 달 끝 분할·병합은 다음 달 첫날 비교에서 빼기
        for (const e of r.events) if (e.kind === 'split' && e.assetId && e.ratio) lastClose[e.assetId] = lastClose[e.assetId]! / e.ratio;
      }
    }
  });

  it('실제 구간은 실제 종가와 같음', () => {
    const real = loadRealData();
    const sim = new MarketSim(3, real);
    const months = Array.from({ length: 31 }, (_, m) => sim.get(m));
    const s = real.prices.prices['KR005930']!;
    const i = s.d.indexOf(months[10]!.bars['KR005930']!.at(-1)!.d);
    expect(months[10]!.bars['KR005930']!.at(-1)!.c).toBe(s.c[i]);
    expect(months[5]!.real).toBe(true);
    expect(months[30]!.real).toBe(false);
  });

  it('실제 → 가상 이음새에서 튀지 않음', () => {
    // 오래된 캔들은 40달이 넘으면 버리므로 짧게 따로 돌린다
    const real = loadRealData();
    for (const seed of SEEDS) {
      const sim = new MarketSim(seed, real);
      const months = Array.from({ length: LAST_REAL_MONTH_INDEX + 2 }, (_, m) => sim.get(m));
      const a = months[LAST_REAL_MONTH_INDEX]!;
      const b = months[LAST_REAL_MONTH_INDEX + 1]!;
      for (const id of ['KOSPI', 'SP500'] as const) {
        const r = b.indices[id][0]!.c / a.indices[id].at(-1)!.c;
        expect(Math.abs(Math.log(r))).toBeLessThan(0.08);
      }
      for (const id of ['KR005930', 'US_NVDA', 'C_BTC']) {
        const r = b.bars[id]![0]!.c / a.bars[id]!.at(-1)!.c;
        expect(Math.abs(Math.log(r))).toBeLessThan(0.3);
      }
    }
  });

  it('가상 구간 금리 회의는 해마다 미국 8번, 한국 8번', () => {
    const { months } = runs.get(4)!;
    for (let y = 2; y <= 10; y++) {
      const ms = months.slice(y * 12, y * 12 + 12);
      const rates = ms.flatMap((m) => m.rates);
      expect(rates.filter((x) => x.bank === 'FOMC').length).toBe(8);
      expect(rates.filter((x) => x.bank === 'BOK').length).toBe(8);
    }
  });

  it('지수 변동성이 실제 시장과 비슷한 크기', () => {
    for (const { months } of runs.values()) {
      for (const id of ['KOSPI', 'SP500'] as const) {
        const rs: number[] = [];
        for (const r of months.slice(LAST_REAL_MONTH_INDEX + 1)) {
          const b = r.indices[id];
          for (let i = 1; i < b.length; i++) rs.push(Math.log(b[i]!.c / b[i - 1]!.c));
        }
        const vol = Math.sqrt(rs.reduce((a, x) => a + x * x, 0) / rs.length) * Math.sqrt(252);
        expect(vol, id).toBeGreaterThan(0.1);
        expect(vol, id).toBeLessThan(0.35);
      }
    }
  });

  it('줄기 A, B, C가 모두 나옴', () => {
    const count = { A: 0, B: 0, C: 0 };
    for (let s = 1; s <= 300; s++) count[buildScenario(s, LAST_MONTH_INDEX).track]++;
    for (const k of ['A', 'B', 'C'] as const) expect(count[k]).toBeGreaterThan(30);
  });
});

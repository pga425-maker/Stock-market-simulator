import { beforeAll, describe, expect, it } from 'vitest';
import { MarketSim } from '../src/engine/market';
import { createHash } from 'node:crypto';
import { buildScenario, crashSpans, CURRENT_FLOW, TRACK_NAMES, VIRTUAL_START } from '../src/engine/scenario';
import { LAST_MONTH_INDEX, LAST_REAL_MONTH_INDEX } from '../src/core/calendar';
import type { MonthResult } from '../src/engine/types';
import { loadRealData } from './helpers/realData';

const SEEDS = [1, 2, 3, 4, 5, 6];
const runs = new Map<number, { sim: MarketSim; months: MonthResult[] }>();

beforeAll(() => {
  const real = loadRealData();
  for (const seed of SEEDS) {
    const sim = new MarketSim(seed, real, CURRENT_FLOW);
    const months: MonthResult[] = [];
    for (let m = 0; m <= LAST_MONTH_INDEX; m++) months.push(sim.get(m));
    runs.set(seed, { sim, months });
  }
}, 120_000);

describe('시장 엔진', () => {
  it('같은 시드면 같은 결과, 다른 시드면 다른 결과', () => {
    const real = loadRealData();
    const a = new MarketSim(1, real, CURRENT_FLOW);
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
    const sim = new MarketSim(3, real, CURRENT_FLOW);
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
      const sim = new MarketSim(seed, real, CURRENT_FLOW);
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

  it('흐름 1(예전에 시작한 판)의 주가는 예전과 똑같음', () => {
    // 이 값이 달라지면 하던 판의 주가가 바뀐다는 뜻이다. data/real을 새로 받았을 때 말고는 고치지 않는다
    const sim = new MarketSim(3, loadRealData(), 1);
    const h = createHash('sha256');
    for (let m = 0; m <= LAST_MONTH_INDEX; m++) h.update(JSON.stringify(sim.get(m).closeKRW));
    expect(sim.scenario.track).toBe('C');
    expect(h.digest('hex').slice(0, 16)).toBe('c3e6534a5211f9d5');
  }, 60_000);

  it('흐름 1은 A·B·C만, 흐름 2는 여덟 줄기가 고르게 나옴', () => {
    const c1: Record<string, number> = {};
    const c2: Record<string, number> = {};
    for (let s = 1; s <= 800; s++) {
      const a = buildScenario(s, LAST_MONTH_INDEX, 1).track;
      const b = buildScenario(s, LAST_MONTH_INDEX, 2).track;
      c1[a] = (c1[a] ?? 0) + 1;
      c2[b] = (c2[b] ?? 0) + 1;
    }
    expect(Object.keys(c1).sort()).toEqual(['A', 'B', 'C']);
    expect(Object.keys(c2).sort()).toEqual(Object.keys(TRACK_NAMES).sort());
    for (const n of Object.values(c2)) expect(n).toBeGreaterThan(60);
  });

  it('흐름 2의 막은 2027년 1월부터 끝까지 빈 달 없이 이어지고, 후반에도 이야기가 있음', () => {
    for (let s = 1; s <= 800; s++) {
      const { acts } = buildScenario(s, LAST_MONTH_INDEX, 2);
      expect(acts[0]!.start).toBe(VIRTUAL_START);
      expect(acts.at(-1)!.end).toBe(LAST_MONTH_INDEX);
      acts.forEach((a, i) => {
        expect(a.end, `seed ${s}`).toBeGreaterThanOrEqual(a.start);
        if (i > 0) expect([0, 1], `seed ${s}`).toContain(acts[i - 1]!.end + 1 - a.start);
      });
      // 2031년부터 끝까지 순환기 말고 다른 막이 셋 이상
      expect(acts.filter((a) => a.act !== 'rotation' && a.end >= 72).length, `seed ${s}`).toBeGreaterThanOrEqual(3);
      for (const c of crashSpans({ track: 'A', acts })) expect(c.end).toBeGreaterThanOrEqual(c.start);
    }
  });
});

import { describe, expect, it } from 'vitest';
import { MarketSim } from '../src/engine/market';
import { crashSpans, CURRENT_FLOW } from '../src/engine/scenario';
import { createNewGame, validateState } from '../src/core/state';
import { buy, depositIn, donate, maxBuyQty, netAssets, placeOrder, sell, subscribeIpo, type Leverage } from '../src/core/trade';
import { openIpoOffers, viewAt } from '../src/core/turn';
import { onAction, runMonth, toggleGoldenHand } from '../src/core/awards';
import { learnSkill, SKILL_DEFS } from '../src/core/skills';
import { MemoryStorage, loadGame, saveGame } from '../src/core/save';
import { LAST_MONTH_INDEX } from '../src/core/calendar';
import { Rng } from '../src/core/rng';
import { loadRealData } from './helpers/realData';

describe('2025년 1월 ~ 2035년 12월 끝까지 플레이', () => {
  it('아무렇게나 사고팔고 빚투·예약·청약·기부를 해도 상태가 깨지지 않음', () => {
    const real = loadRealData();
    for (const seed of [11, 12, 13]) {
      const sim = new MarketSim(seed, real, CURRENT_FLOW);
      const s = createNewGame({ nickname: '봇', tag: '0000', color: '#E8C26A', seed, seedMode: 'chosen' });
      const rng = Rng.from(seed, 'bot');
      const store = new MemoryStorage();
      const tradable = sim.defs.filter((d) => d.kind !== 'deposit').map((d) => d.id);
      while (s.phase === 'playing') {
        const m = s.monthIndex;
        const v = viewAt(sim, m);
        for (let k = 0; k < 3; k++) {
          const id = rng.pick(tradable);
          if (s.holdings[id] && rng.chance(0.4)) {
            const r = sell(s, v, id, Math.max(1, Math.floor(s.holdings[id]!.qty * rng.range(0.2, 1))));
            if (r.ok) onAction(s, { kind: 'sell', assetId: id, def: sim.def(id)!, gain: r.gain ?? 0, cost: r.cost ?? 0 });
          } else {
            const lev = (rng.chance(0.15) ? rng.pick([2, 3]) : 1) as Leverage;
            const max = maxBuyQty(s, v, id, lev);
            if (max > 0 && buy(s, v, id, Math.max(1, Math.floor(max * rng.range(0.05, 0.3))), lev).ok) onAction(s, { kind: 'buy', assetId: id, def: sim.def(id)! });
          }
        }
        if (rng.chance(0.3)) {
          const id = rng.pick(tradable);
          const p = v.priceKRW[id] ?? 0;
          if (p > 0) placeOrder(s, v, { assetId: id, side: 'buy', qty: 1, limit: Math.max(1, Math.round(p * 0.95)) });
        }
        if (rng.chance(0.1) && s.cash > 100_000) depositIn(s, Math.floor(s.cash / 10));
        if (rng.chance(0.05) && s.cash > 100_000) donate(s, 50_000);
        for (const o of openIpoOffers(sim, m)) subscribeIpo(s, o, 50);
        while (s.skillPoints > 0 && learnSkill(s, rng.pick(SKILL_DEFS).id).ok) { /* 아무 스킬이나 찍기 */ }
        if (rng.chance(0.1)) toggleGoldenHand(s);
        runMonth(s, sim, crashSpans(sim.scenario));
        expect(validateState(s), `seed ${seed} month ${m}`).toEqual([]);
        expect(Number.isFinite(netAssets(s, viewAt(sim, Math.min(s.monthIndex, LAST_MONTH_INDEX))))).toBe(true);
        if (m % 40 === 0) {
          saveGame(store, s);
          const back = loadGame(store);
          expect(back.ok).toBe(true);
          if (back.ok) expect(back.state).toEqual(s);
        }
      }
      expect(s.phase).toBe('finished');
      expect(s.assetHistory.length).toBe(LAST_MONTH_INDEX + 1);
      expect(s.yearReports.length).toBe(11);
      expect(s.level).toBeGreaterThan(5);
      expect(s.titles.length).toBeGreaterThan(3);
      console.log(`seed ${seed}: Lv.${s.level}, 칭호 ${s.titles.length}개, 스킬 ${Object.values(s.skills).reduce((a, b) => a + b, 0)}`);
    }
  }, 120_000);
});

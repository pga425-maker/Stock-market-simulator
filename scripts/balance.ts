// 균형 시험: 자동 플레이 봇 여러 종류로 여러 판을 끝까지 돌려 결과 분포를 본다.
// 실행: npx tsx scripts/balance.ts <시작 시드> <끝 시드> <결과 파일.json>
// (게임에는 들어가지 않는 개발용 스크립트)

import { readFileSync, writeFileSync } from 'node:fs';
import { runMonth } from '../src/core/awards';
import { LAST_MONTH_INDEX } from '../src/core/calendar';
import { Rng } from '../src/core/rng';
import { SKILL_DEFS } from '../src/core/skills';
import { createNewGame, type GameState } from '../src/core/state';
import { buy, depositIn, maxBuyQty, netAssets, sell, subscribeIpo, type Leverage, type MarketView } from '../src/core/trade';
import { openIpoOffers, viewAt } from '../src/core/turn';
import { MarketSim } from '../src/engine/market';
import { crashSpans, CURRENT_FLOW, type FlowVersion } from '../src/engine/scenario';
import type { RealData } from '../src/engine/types';

const load = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const real: RealData = {
  catalog: load('data/catalog.json'),
  prices: load('data/real/prices.json'),
  indices: load('data/real/indices.json'),
  macro: load('data/real/macro.json'),
  events: load('data/real/events.json'),
};

type Bot = (s: GameState, v: MarketView, sim: MarketSim, m: number, rng: Rng) => void;

/** 현금을 여러 종목에 똑같이 나눠 사기 */
function spread(s: GameState, v: MarketView, ids: string[], lev: Leverage = 1, keep = 0) {
  const live = ids.filter((id) => v.status[id] === 'active' && (v.priceKRW[id] ?? 0) > 0);
  if (!live.length) return;
  const budget = Math.max(0, s.cash - keep);
  if (budget < 200_000) return;
  const each = (budget * lev) / live.length;
  for (const id of live) {
    const p = v.priceKRW[id]!;
    const d = v.def(id)!;
    const units = d.kind === 'coin' ? 1e8 : 1;
    let q = Math.floor((each / p) * units * 0.995);
    const max = maxBuyQty(s, v, id, lev);
    q = Math.min(q, max);
    if (q > 0) buy(s, v, id, q, lev);
  }
}

const maxSkills = (s: GameState) => {
  for (const d of SKILL_DEFS) s.skills[d.id] = d.max;
};

function makeBots(sim: MarketSim): Record<string, { init?: (s: GameState) => void; act: Bot }> {
  const ids = (f: (k: string, sec: string) => boolean) => sim.defs.filter((d) => f(d.kind, d.sector)).map((d) => d.id);
  const stocks = ids((k) => k === 'kr_stock' || k === 'us_stock');
  const ai = ids((k, sec) => (k === 'kr_stock' || k === 'us_stock') && (sec === '반도체' || sec === 'AI·소프트웨어'));
  const dividend = sim.defs
    .filter((d) => (d.kind === 'kr_stock' || d.kind === 'us_stock') && d.dividendYield > 0)
    .sort((a, b) => b.dividendYield - a.dividendYield)
    .slice(0, 8)
    .map((d) => d.id);
  const tradable = sim.defs.filter((d) => d.kind !== 'deposit').map((d) => d.id);

  const randomAct: Bot = (s, v, _sim, m, rng) => {
    for (let k = 0; k < 3; k++) {
      const id = rng.pick(tradable);
      if (s.holdings[id] && rng.chance(0.4)) sell(s, v, id, Math.max(1, Math.floor(s.holdings[id]!.qty * rng.range(0.2, 1))));
      else {
        const max = maxBuyQty(s, v, id, 1);
        if (max > 0) buy(s, v, id, Math.max(1, Math.floor(max * rng.range(0.1, 0.4))), 1);
      }
    }
    if (!process.env.NOIPO) for (const o of openIpoOffers(sim, m)) if (rng.chance(0.5)) subscribeIpo(s, o, Math.floor(s.cash / o.offerPrice / 4));
  };

  return {
    nothing: { act: () => {} },
    deposit: { act: (s) => { if (s.cash > 0) depositIn(s, s.cash); } },
    index: { act: (s, v) => spread(s, v, ['E069500', 'E360750']) },
    buyhold: { act: (s, v, _sim, m) => { if (m === 0) spread(s, v, stocks); } },
    ai_allin: { act: (s, v) => spread(s, v, ai) },
    dividend: { act: (s, v) => spread(s, v, dividend) },
    random: { act: randomAct },
    random_maxskill: {
      init: maxSkills,
      act: (s, v, sim2, m, rng) => {
        randomAct(s, v, sim2, m, rng);
        if (!s.goldenHand.active && rng.chance(1 / 6) && s.goldenHand.used < 2) {
          s.goldenHand.used++;
          s.goldenHand.active = true;
        }
      },
    },
    ...(process.env.VARIANTS ? {
      r_profit: { init: (s: GameState) => { s.skills.profit_boost = 5; }, act: randomAct },
      r_cost: { init: (s: GameState) => { for (const k of ['fee_cut', 'fx_cut', 'ipo_bonus', 'loan_cut']) s.skills[k] = 3; }, act: randomAct },
      r_guard: { init: (s: GameState) => { s.skills.crash_guard = 3; }, act: randomAct },
      r_golden: {
        init: (s: GameState) => { s.skills.golden_hand_plus = 1; },
        act: (s: GameState, v: MarketView, sim2: MarketSim, m: number, rng: Rng) => {
          randomAct(s, v, sim2, m, rng);
          if (!s.goldenHand.active && rng.chance(1 / 6) && s.goldenHand.used < 2) { s.goldenHand.used++; s.goldenHand.active = true; }
        },
      },
    } : {}),
    leverage3_index: { act: (s, v) => spread(s, v, ['E069500', 'E360750'], 3) },
  };
}

const flow: FlowVersion = process.env.FLOW === '1' ? 1 : CURRENT_FLOW;
interface Row { at24: number; bot: string; seed: number; track: string; final: number; maxYearDiv: number; titles: number; level: number; forced: number; minNet: number; donTitlesPossible: number }

const [from, to, out] = [Number(process.argv[2] ?? 1), Number(process.argv[3] ?? 10), process.argv[4] ?? 'balance.json'];
const rows: Row[] = [];
const t0 = Date.now();
for (let seed = from; seed <= to; seed++) {
  const sim = new MarketSim(seed, real, flow);
  const bots = makeBots(sim);
  const spans = crashSpans(sim.scenario);
  const only = process.env.ONLY?.split(',');
  const states = Object.entries(bots).filter(([n]) => !only || only.includes(n)).map(([name, b]) => {
    const s = createNewGame({ nickname: name.slice(0, 12), tag: '0000', color: '#E8C26A', seed, seedMode: 'chosen' });
    b.init?.(s);
    return { name, b, s, rng: Rng.from(seed, 'bot', name), forced: 0, minNet: 10_000_000 };
  });
  for (let m = 0; m <= LAST_MONTH_INDEX; m++) {
    for (const x of states) {
      const v = viewAt(sim, m);
      x.b.act(x.s, v, sim, m, x.rng);
      const r = runMonth(x.s, sim, spans);
      if (r.log.forcedSale) x.forced++;
      x.minNet = Math.min(x.minNet, x.s.assetHistory.at(-1)!);
    }
    sim.dropOldBars(m - 2);
  }
  for (const x of states) {
    const final = netAssets(x.s, viewAt(sim, LAST_MONTH_INDEX + 1));
    rows.push({
      at24: x.s.assetHistory[23] ?? 0, bot: x.name, seed, track: sim.scenario.track, final,
      maxYearDiv: Math.max(0, ...x.s.yearReports.map((y) => y.ledger.dividends)),
      titles: x.s.titles.length, level: x.s.level, forced: x.forced, minNet: x.minNet, donTitlesPossible: 0,
    });
  }
  if ((seed - from) % 5 === 0) console.log(`seed ${seed} done, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
writeFileSync(out, JSON.stringify(rows));
console.log('saved', out, rows.length);

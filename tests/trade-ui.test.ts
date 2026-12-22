import { describe, expect, it } from 'vitest';
import { createNewGame } from '../src/core/state';
import { runMonth } from '../src/core/awards';
import { buy, quoteBuy, quoteSell } from '../src/core/trade';
import { MarketSim } from '../src/engine/market';
import { crashSpans, CURRENT_FLOW } from '../src/engine/scenario';
import { monthChange, priceSeries, viewNow, type Ctx } from '../src/ui/data';
import { won } from '../src/ui/format';
import { confirmInfo, orderState, priceNote, tradeScreen, typeKey } from '../src/ui/screens/trade';
import { newUi, type UiState } from '../src/ui/types';
import { loadRealData } from './helpers/realData';

const SAMSUNG = 'KR005930';
const BAD = /을\(를\)|이\(가\)|은\(는\)|undefined|NaN|\[object/;

function game(): Ctx {
  const sim = new MarketSim(7, loadRealData(), CURRENT_FLOW);
  const s = createNewGame({ nickname: '시험', tag: '0000', color: '#E8C26A', seed: 7, seedMode: 'chosen' });
  return { s, sim };
}
const ui = (p: Partial<UiState> = {}): UiState => ({ ...newUi(), route: 'trade', sel: SAMSUNG, ...p });
const next = (c: Ctx, n: number) => {
  for (let i = 0; i < n; i++) runMonth(c.s, c.sim, crashSpans(c.sim.scenario));
};

describe('투자 화면', () => {
  it('가격 안내: 보이는 가격의 달에 따라 바뀐다', () => {
    const at = (monthIndex: number, virtual = false) => priceNote({ s: { monthIndex } } as Ctx, virtual);
    expect(at(0)).toBe('실제 시세예요');
    expect(at(23)).toBe('실제 시세예요'); // 2026년 11월 가격
    expect(at(24)).toContain('12월 중순까지는 실제 시세'); // 2026년 12월 가격
    expect(at(25)).toBe('게임이 만든 가격이에요. 실제 주가가 아니에요'); // 2027년 1월 가격
    expect(at(3, true)).toContain('게임이 만든 가격');
  });

  it('숫자판: 지우기, 한 글자 지우기, 코인 소수점', () => {
    expect(typeKey('', '5', 0)).toBe('5');
    expect(typeKey('0', '5', 0)).toBe('5');
    expect(typeKey('1,000', '3', 0)).toBe('10003');
    expect(typeKey('12', 'back', 0)).toBe('1');
    expect(typeKey('12', 'clear', 0)).toBe('');
    expect(typeKey('1', '.', 0)).toBe('1');
    expect(typeKey('', '.', 8)).toBe('0.');
    expect(typeKey('0.1', '.', 8)).toBe('0.1');
    expect(typeKey('0.00000001', '2', 8)).toBe('0.00000001');
  });

  it('확인 창의 금액은 거래 계산과 1원까지 같다 (사기, 빚투, 팔기)', () => {
    const c = game();
    for (const lev of [1, 2, 3] as const) {
      const q = quoteBuy(c.s, viewNow(c), SAMSUNG, 10, lev);
      if (!q.ok) throw new Error(q.reason);
      const info = confirmInfo(c, ui({ qty: '10', lev }))!;
      expect(info.title).toBe('삼성전자 10주를 살까요?');
      expect(info.rows).toContain(won(q.fee + q.fxFee));
      expect(info.rows).toContain(won(q.cash));
      expect(info.rows.includes('빌리는 돈')).toBe(lev > 1);
      expect(info.rows).not.toMatch(BAD);
    }
    expect(buy(c.s, viewNow(c), SAMSUNG, 10, 1).ok).toBe(true);
    next(c, 2);
    const q = quoteSell(c.s, viewNow(c), SAMSUNG, 4);
    if (!q.ok) throw new Error(q.reason);
    const info = confirmInfo(c, ui({ qty: '4', side: 'sell' }))!;
    expect(info.rows).toContain(won(q.net));
    expect(info.rows).toContain(won(q.txTax));
    expect(info.title).toBe('삼성전자 4주를 팔까요?');
  });

  it('살 수 있는 것보다 많이 넣으면 알려 주고 버튼을 막는다', () => {
    const c = game();
    const o = orderState(c, ui({ qty: '999999' }), c.sim.def(SAMSUNG)!);
    expect(o.canGo).toBe(false);
    expect(o.problem).toMatch(/지금 돈으로는 [\d,]+주까지 살 수 있어요/);
    expect(confirmInfo(c, ui({ qty: '999999' }))).toBeNull();
    const none = orderState(c, ui({ qty: '1', side: 'sell' }), c.sim.def(SAMSUNG)!);
    expect(none.problem).toBe('가진 것이 없어서 팔 수 없어요');
  });

  it('폰·중간·넓은 화면에 맞춰 칸이 나뉜다', () => {
    const c = game();
    next(c, 2);
    const list = tradeScreen(c, ui(), 'phone');
    expect(list).toContain('id="stock-rows"');
    expect(list).not.toContain('class="t-stock"');
    const stock = tradeScreen(c, ui({ phoneDetail: true }), 'phone');
    expect(stock).toContain('지난달보다');
    expect(stock).not.toContain('id="stock-rows"');
    const order = tradeScreen(c, ui({ phoneDetail: true, orderOpen: true }), 'phone');
    expect(order).toContain('몇 주 살까요?');
    expect(order).toContain('class="numpad"');
    expect(order).not.toContain('<input');
    const narrow = tradeScreen(c, ui(), 'narrow');
    expect(narrow).toContain('class="trade two"');
    const wide = tradeScreen(c, ui(), 'wide');
    expect(wide).toContain('class="trade three"');
    expect(wide).toContain('id="qty"');
    for (const h of [list, stock, order, narrow, wide]) expect(h).not.toMatch(BAD);
  });

  it('액면분할은 그래프와 등락률에서 내린 것으로 보이지 않는다', () => {
    const months = [
      { closeKRW: { X: 500 }, status: { X: 'active' }, days: ['2025-01-31'], events: [] },
      { closeKRW: { X: 60 }, status: { X: 'active' }, days: ['2025-02-28'], events: [{ kind: 'split', assetId: 'X', ratio: 10 }] },
    ];
    const c = {
      s: { monthIndex: 2 },
      sim: {
        get: (k: number) => months[k],
        before: (k: number) => ({ priceKRW: { X: k === 0 ? 100 : months[k - 1]!.closeKRW.X }, status: { X: 'active' } }),
      },
    } as unknown as Ctx;
    expect(priceSeries(c, 'X', 'all')).toEqual([10, 50, 60]);
    expect(monthChange(c, 'X')).toBeCloseTo(0.2);
  });
});

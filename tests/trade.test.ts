import { describe, expect, it } from 'vitest';
import { createNewGame, validateState, type GameState } from '../src/core/state';
import { buy, depositIn, donate, maxBuyQty, placeOrder, quoteSell, sell, subscribeIpo, netAssets, type MarketView } from '../src/core/trade';
import { advanceMonth, viewAt, type MarketSource } from '../src/core/turn';
import { goldenHandLeft, onAction, runMonth, toggleGoldenHand } from '../src/core/awards';
import { getMods } from '../src/core/mods';
import { canLearn, learnSkill, rumorHint } from '../src/core/skills';
import { bigHolderTax, computeYearTax, donationCreditOf } from '../src/core/tax';
import { newLedger } from '../src/core/state';
import type { AssetDef, Bar, GameEvent, MonthResult, TaxPolicy } from '../src/engine/types';

const P2025: TaxPolicy = { txTaxKS: 0.0015, txTaxKQ: 0.0015, coinTaxFrom: null, coinTaxStatus: 'none', goldTaxed: false };
const P2026: TaxPolicy = { ...P2025, txTaxKS: 0.002, txTaxKQ: 0.002 };

const DEFS: AssetDef[] = [
  { id: 'K1', name: '국내A', kind: 'kr_stock', sector: '반도체', currency: 'KRW', exchange: 'KS', priceLimit: true, thin: false, virtual: false, dividendYield: 0.04, dividendMonths: [4] },
  { id: 'K2', name: '국내B', kind: 'kr_stock', sector: '게임', currency: 'KRW', exchange: 'KQ', priceLimit: true, thin: false, virtual: false, dividendYield: 0, dividendMonths: [] },
  { id: 'U1', name: '해외A', kind: 'us_stock', sector: '인터넷', currency: 'USD', priceLimit: false, thin: false, virtual: false, dividendYield: 0, dividendMonths: [] },
  { id: 'C1', name: '코인A', kind: 'coin', sector: '코인', currency: 'KRW', priceLimit: false, thin: false, virtual: false, dividendYield: 0, dividendMonths: [] },
  { id: 'T1', name: '가상 테마주 A', kind: 'theme', sector: '급등주', currency: 'KRW', exchange: 'KQ', priceLimit: true, thin: true, virtual: true, dividendYield: 0, dividendMonths: [] },
  { id: 'N1', name: '나스닥ETF', kind: 'etf', sector: 'ETF', currency: 'KRW', exchange: 'KS', priceLimit: true, thin: false, virtual: false, underlying: 'NASDAQ100', leverage: 1, dividendYield: 0, dividendMonths: [] },
];

/** 가짜 시장: 달마다 날짜별 종가(원 또는 달러)를 준다. 시가·고가·저가는 따로 줄 수 있다 */
interface FakeMonth {
  days: string[];
  close: Record<string, number[]>;
  bars?: Record<string, Partial<Bar>[]>;
  fx?: number;
  events?: GameEvent[];
  policy?: TaxPolicy;
  deposit?: number;
}

function fakeSource(start: Record<string, number>, months: FakeMonth[], startFx = 1400): MarketSource {
  const def = (id: string) => DEFS.find((d) => d.id === id);
  const results: MonthResult[] = [];
  let prev = { ...start };
  let prevFx = startFx;
  months.forEach((fm, m) => {
    const fx = fm.fx ?? prevFx;
    const bars: Record<string, Bar[]> = {};
    for (const [id, cs] of Object.entries(fm.close)) {
      bars[id] = cs.map((c, i) => {
        const extra = fm.bars?.[id]?.[i] ?? {};
        const o = extra.o ?? (i === 0 ? prev[id]! : cs[i - 1]!);
        return { d: fm.days[i]!, o, h: extra.h ?? Math.max(o, c), l: extra.l ?? Math.min(o, c), c };
      });
    }
    const last: Record<string, number> = { ...prev };
    for (const [id, cs] of Object.entries(fm.close)) last[id] = cs.at(-1)!;
    const toKRW = (o: Record<string, number>, f: number) =>
      Object.fromEntries(Object.entries(o).map(([id, p]) => [id, def(id)?.currency === 'USD' ? Math.round(p * f) : p]));
    results.push({
      monthIndex: m, days: fm.days, bars, fx: fm.days.map((d) => ({ d, v: fx })), indices: { KOSPI: [], KOSDAQ: [], SP500: [], NASDAQ: [] },
      closeKRW: toKRW(last, fx), openKRW: toKRW(prev, prevFx), status: Object.fromEntries(DEFS.map((d) => [d.id, 'active'])),
      macro: { deposit: fm.deposit ?? 3, fx } as MonthResult['macro'], events: fm.events ?? [], rates: [], rumors: [], schedule: [],
      news: { headline: '', lead: '', items: [], big: false }, policy: fm.policy ?? P2025, real: false,
    });
    prev = last;
    prevFx = fx;
  });
  const startKRW = Object.fromEntries(Object.entries(start).map(([id, p]) => [id, def(id)?.currency === 'USD' ? Math.round(p * startFx) : p]));
  return {
    get: (m) => results[m]!,
    def,
    before: (m) =>
      m === 0
        ? { priceKRW: startKRW, status: Object.fromEntries(DEFS.map((d) => [d.id, 'active' as const])), policy: P2025, fx: startFx }
        : { priceKRW: results[m - 1]!.closeKRW, status: results[m - 1]!.status, policy: results[m - 1]!.policy, fx: results[m - 1]!.macro.fx },
  };
}

const game = (): GameState => createNewGame({ nickname: '강민', tag: '0001', color: '#E8C26A', seed: 777, seedMode: 'chosen' });
const D = (n: number) => `202501${String(n).padStart(2, '0')}`;
const DAYS = [2, 3, 6, 7, 8].map(D);
const flat = (p: number) => DAYS.map(() => p);
const month = (close: Record<string, number[]>, extra: Partial<FakeMonth> = {}): FakeMonth => ({ days: DAYS, close, ...extra });

describe('매매', () => {
  it('국내 주식 사고팔기: 수수료 0.015%, 거래세 2025년 0.15% / 2026년 0.20%', () => {
    const s = game();
    const v: MarketView = viewAt(fakeSource({ K1: 50_000 }, [month({ K1: flat(50_000) })]), 0);
    const b = buy(s, v, 'K1', 100);
    expect(b.ok).toBe(true);
    expect(s.cash).toBe(10_000_000 - 5_000_000 - 750);
    const q = quoteSell(s, v, 'K1', 100);
    if (!q.ok) throw new Error();
    expect(q.fee).toBe(750);
    expect(q.txTax).toBe(7_500);
    const v26 = { ...v, policy: P2026 };
    const q26 = quoteSell(s, v26, 'K1', 100);
    if (!q26.ok) throw new Error();
    expect(q26.txTax).toBe(10_000);
    sell(s, v, 'K1', 100);
    expect(s.cash).toBe(10_000_000 - 750 - 750 - 7_500);
    expect(s.holdings.K1).toBeUndefined();
    expect(validateState(s)).toEqual([]);
  });

  it('해외 주식은 환전 비용이 붙고 원화 차익이 장부에 적힘', () => {
    const s = game();
    const v = viewAt(fakeSource({ U1: 100 }, [month({ U1: flat(100) })], 1400), 0);
    buy(s, v, 'U1', 10); // 140만 원
    expect(s.holdings.U1!.costBasis).toBe(1_400_000 + 3_500 + 7_000);
    const v2 = { ...v, priceKRW: { U1: 200 * 1400 } };
    sell(s, v2, 'U1', 10);
    expect(s.ledger.realized.us).toBe(2_800_000 - 7_000 - 14_000 - 1_410_500);
  });

  it('현금보다 많이 못 사고, 최대 수량은 딱 살 수 있는 만큼', () => {
    const s = game();
    const v = viewAt(fakeSource({ K1: 70_000 }, [month({ K1: flat(70_000) })]), 0);
    const n = maxBuyQty(s, v, 'K1');
    expect(buy(s, { ...v }, 'K1', n + 1).ok).toBe(false);
    expect(buy(s, v, 'K1', n).ok).toBe(true);
    expect(s.cash).toBeGreaterThanOrEqual(0);
    expect(s.cash).toBeLessThan(70_100);
  });

  it('코인은 소수 개수로 살 수 있음', () => {
    const s = game();
    const v = viewAt(fakeSource({ C1: 150_000_000 }, [month({ C1: flat(150_000_000) })]), 0);
    expect(buy(s, v, 'C1', 1_000_000).ok).toBe(true); // 0.01개
    expect(s.cash).toBe(10_000_000 - 1_500_000 - 750);
  });

  it('작은 종목을 크게 사면 가격이 불리해짐', () => {
    const s = game();
    s.cash = 1_000_000_000;
    const v = viewAt(fakeSource({ T1: 5_000, K1: 5_000 }, [month({ T1: flat(5_000), K1: flat(5_000) })]), 0);
    const small = buy(s, v, 'T1', 200);
    const big = buy(s, v, 'T1', 20_000);
    if (!small.ok || !big.ok) throw new Error();
    expect(small.amount / 200).toBeLessThan(5_010);
    expect(big.amount / 20_000).toBeGreaterThan(5_700);
    const normal = buy(s, v, 'K1', 20_000);
    if (!normal.ok) throw new Error();
    expect(normal.amount).toBe(100_000_000);
  });

  it('해외지수 ETF 차익은 팔 때 15.4% 뗌', () => {
    const s = game();
    const v = viewAt(fakeSource({ N1: 10_000 }, [month({ N1: flat(10_000) })]), 0);
    buy(s, v, 'N1', 100);
    const q = quoteSell(s, { ...v, priceKRW: { N1: 20_000 } }, 'N1', 100);
    if (!q.ok) throw new Error();
    expect(q.txTax).toBe(0);
    expect(q.withheld).toBe(Math.round(q.gain * 0.154));
  });

  it('공모주 청약: 증거금 50%, 일부만 배정', () => {
    const s = game();
    const r = subscribeIpo(s, { assetId: 'IPO_1', name: '가상로보틱스', offerPrice: 20_000 }, 1_000);
    if (!r.ok) throw new Error(r.reason);
    expect(r.allocated).toBeGreaterThan(0);
    expect(r.allocated).toBeLessThan(1_000);
    expect(s.cash).toBe(10_000_000 - r.paid);
    expect(subscribeIpo(s, { assetId: 'IPO_1', name: 'x', offerPrice: 20_000 }, 10).ok).toBe(false);
    expect(subscribeIpo(s, { assetId: 'IPO_2', name: 'x', offerPrice: 20_000 }, 100_000).ok).toBe(false);
  });
});

describe('세금 (지시서 6번 값)', () => {
  it('해외 주식: 1년 차익에서 250만 원 빼고 22%', () => {
    const l = newLedger(2026, 0);
    l.realized.us = 10_000_000;
    expect(computeYearTax(l, P2026).us).toBe(1_650_000);
    l.realized.us = 2_000_000;
    expect(computeYearTax(l, P2026).total).toBe(0);
  });

  it('국내 대주주: 3억 이하 22%, 넘는 부분 27.5%', () => {
    expect(bigHolderTax(400_000_000)).toBe(66_000_000 + 27_500_000);
    expect(bigHolderTax(100_000_000)).toBe(22_000_000);
    const l = newLedger(2026, 0);
    l.realized.kr = 402_500_000;
    expect(computeYearTax(l, P2026).kr).toBe(93_500_000);
  });

  it('코인: 2026년까지 비과세, 과세 시행되면 250만 원 넘는 부분 22%', () => {
    const l = newLedger(2026, 0);
    l.realized.coin = 12_500_000;
    expect(computeYearTax(l, P2026).coin).toBe(0);
    const l2 = { ...newLedger(2027, 0), realized: { kr: 0, us: 0, coin: 12_500_000, gold: 0 } };
    expect(computeYearTax(l2, { ...P2026, coinTaxFrom: 2027, coinTaxStatus: 'enacted' }).coin).toBe(2_200_000);
    expect(computeYearTax(l2, { ...P2026, coinTaxFrom: 2028, coinTaxStatus: 'enacted' }).coin).toBe(0);
  });

  it('금은 비과세 (정책 사건 전까지)', () => {
    const l = newLedger(2026, 0);
    l.realized.gold = 50_000_000;
    expect(computeYearTax(l, P2026).gold).toBe(0);
  });

  it('기부 세액공제: 1,000만 원 이하 15%, 넘는 부분 30%, 세금 아래로는 안 내려감', () => {
    expect(donationCreditOf(10_000_000)).toBe(1_500_000);
    expect(donationCreditOf(20_000_000)).toBe(1_500_000 + 3_000_000);
    const l = newLedger(2026, 0);
    l.realized.us = 10_000_000; // 세금 165만
    l.donated = 20_000_000; // 공제 한도 450만
    const t = computeYearTax(l, P2026);
    expect(t.pay).toBe(0);
    expect(t.refund).toBe(0);
    expect(t.donationCredit).toBe(1_650_000);
  });

  it('해외 손실은 국내 대주주 차익과 합쳐서 계산', () => {
    const l = newLedger(2026, 0);
    l.realized.kr = 100_000_000;
    l.realized.us = -40_000_000;
    expect(computeYearTax(l, P2026).kr).toBe(bigHolderTax(60_000_000 - 2_500_000));
    expect(computeYearTax(l, P2026).us).toBe(0);
  });
});

describe('한 달 진행', () => {
  it('예약 매수: 저가가 정한 값에 닿으면 체결, 시가가 더 낮으면 시가로', () => {
    const s = game();
    const src = fakeSource({ K1: 50_000, K2: 10_000 }, [
      month({ K1: [49_000, 48_000, 47_000, 48_000, 49_000], K2: [10_000, 10_000, 10_000, 10_000, 10_000] },
        { bars: { K1: [{}, {}, { o: 46_000, l: 45_500 }] } }),
    ]);
    const v = viewAt(src, 0);
    expect(placeOrder(s, v, { assetId: 'K1', side: 'buy', qty: 10, limit: 46_500 }).ok).toBe(true);
    expect(placeOrder(s, v, { assetId: 'K2', side: 'buy', qty: 10, limit: 9_000 }).ok).toBe(true);
    const { log } = advanceMonth(s, src);
    expect(s.holdings.K1!.qty).toBe(10);
    expect(s.holdings.K1!.costBasis).toBe(460_000 + 69);
    expect(s.holdings.K2).toBeUndefined();
    expect(s.orders).toEqual([]);
    expect(log.notices.some((n) => n.kind === 'cancel')).toBe(true);
    expect(s.monthIndex).toBe(1);
  });

  it('예약 매도는 갖고 있는 수량까지만', () => {
    const s = game();
    const src = fakeSource({ K1: 50_000 }, [month({ K1: flat(50_000) })]);
    const v = viewAt(src, 0);
    buy(s, v, 'K1', 10);
    expect(placeOrder(s, v, { assetId: 'K1', side: 'sell', qty: 11, limit: 60_000 }).ok).toBe(false);
    expect(placeOrder(s, v, { assetId: 'K1', side: 'sell', qty: 10, limit: 60_000 }).ok).toBe(true);
    expect(placeOrder(s, v, { assetId: 'K1', side: 'sell', qty: 1, limit: 60_000 }).ok).toBe(false);
  });

  it('빚투 3배에서 10% 떨어지면 담보 부족, 이틀 뒤 반대매매', () => {
    const s = game();
    const days = [2, 3, 6, 7, 8, 9, 10].map(D);
    const src = fakeSource({ K1: 10_000 }, [{ days, close: { K1: [10_000, 9_000, 9_000, 9_000, 9_000, 9_000, 9_000] } }]);
    const v = viewAt(src, 0);
    const n = maxBuyQty(s, v, 'K1', 3);
    expect(buy(s, v, 'K1', n, 3).ok).toBe(true);
    expect(s.loan).toBeGreaterThan(19_000_000);
    const { log } = advanceMonth(s, src);
    expect(log.notices.some((x) => x.kind === 'margin_call')).toBe(true);
    expect(log.forcedSale).toBe(true);
    expect(s.loan).toBe(0);
    expect(validateState(s)).toEqual([]);
    // 자산이 대략 1,000만 → 700만 근처로 (30% 손실 + 이자·수수료)
    expect(s.assetHistory[0]!).toBeLessThan(7_100_000);
    expect(s.assetHistory[0]!).toBeGreaterThan(6_800_000);
  });

  it('빚투 2배에서 10% 떨어지면 반대매매 없음, 대출 이자는 냄', () => {
    const s = game();
    const src = fakeSource({ K1: 10_000 }, [month({ K1: [10_000, 9_000, 9_000, 9_000, 9_000] })]);
    const v = viewAt(src, 0);
    buy(s, v, 'K1', maxBuyQty(s, v, 'K1', 2), 2);
    const loan0 = s.loan;
    const cash0 = s.cash;
    const { log } = advanceMonth(s, src);
    expect(log.forcedSale).toBe(false);
    expect(log.loanInterest).toBe(Math.round((loan0 * 0.094) / 12));
    // 남은 현금으로 이자를 내고 빚도 갚음
    expect(s.loan - s.cash).toBe(loan0 - cash0 + log.loanInterest);
  });

  it('예금 이자와 배당은 15.4% 떼고 들어옴', () => {
    const s = game();
    const months: FakeMonth[] = [0, 1, 2, 3].map(() => month({ K1: flat(100_000) }, { deposit: 3.6 }));
    const src = fakeSource({ K1: 100_000 }, months);
    buy(s, viewAt(src, 0), 'K1', 50);
    depositIn(s, 1_000_000);
    for (let i = 0; i < 4; i++) advanceMonth(s, src);
    // 4월(인덱스 3)에 배당 500만 × 4% = 20만, 세금 30,800
    expect(s.ledger.dividends).toBe(200_000);
    expect(s.ledger.interest).toBeGreaterThan(11_000);
    const interestTax = s.ledger.withheld - 30_800;
    expect(interestTax).toBeGreaterThan(Math.round(s.ledger.interest * 0.154) - 4);
    expect(interestTax).toBeLessThan(Math.round(s.ledger.interest * 0.154) + 4);
    expect(s.deposit).toBeGreaterThan(1_000_000);
  });

  it('액면분할과 상장폐지', () => {
    const s = game();
    s.cash = 100_000_000;
    const src = fakeSource({ K1: 1_000_000, T1: 5_000 }, [
      month({ K1: flat(1_000_000), T1: flat(5_000) }, {
        events: [
          { kind: 'split', date: D(8), title: '', assetId: 'K1', ratio: 5 },
          { kind: 'delist', date: D(8), title: '', assetId: 'T1', recovery: 500 },
        ],
      }),
    ]);
    const v = viewAt(src, 0);
    buy(s, v, 'K1', 10);
    buy(s, v, 'T1', 100);
    advanceMonth(s, src);
    expect(s.holdings.K1!.qty).toBe(50);
    expect(s.holdings.T1).toBeUndefined();
  });

  it('12월에 연말 결산: 해외 차익 양도세를 내고 기부 공제', () => {
    const s = game();
    const ms: FakeMonth[] = Array.from({ length: 12 }, (_, i) => month({ U1: flat(i === 0 ? 100 : 200) }));
    const src = fakeSource({ U1: 100 }, ms, 1000);
    expect(buy(s, viewAt(src, 0), 'U1', 50).ok).toBe(true); // 500만 원어치
    advanceMonth(s, src);
    advanceMonth(s, src);
    expect(sell(s, viewAt(src, 2), 'U1', 50).ok).toBe(true); // 약 1000만 원, 차익 약 485만
    donate(s, 1_000_000);
    let rep = null;
    for (let m = 2; m < 12; m++) rep = advanceMonth(s, src).yearReport ?? rep;
    expect(rep).not.toBeNull();
    const gain = rep!.ledger.realized.us;
    const tax = Math.round((gain - 2_500_000) * 0.22);
    expect(rep!.capitalGainsTax.us).toBe(tax);
    expect(rep!.donationCredit).toBe(150_000);
    expect(rep!.taxPaid).toBe(tax - 150_000);
    expect(s.ledger.year).toBe(2026);
    expect(s.donatedTotal).toBe(1_000_000);
    expect(netAssets(s, viewAt(src, 12))).toBe(s.assetHistory[11]);
  });
});

describe('스킬, 레벨, 칭호', () => {
  it('스킬 찍기: 포인트가 있어야 하고, 먼저 찍을 스킬이 있고, 끝이 있음', () => {
    const s = game();
    expect(canLearn(s, 'fee_cut').ok).toBe(false);
    s.skillPoints = 10;
    expect(learnSkill(s, 'golden_hand_plus').ok).toBe(false);
    for (let i = 0; i < 3; i++) expect(learnSkill(s, 'fee_cut').ok).toBe(true);
    expect(learnSkill(s, 'fee_cut').ok).toBe(false);
    expect(s.skillPoints).toBe(7);
    expect(getMods(s).feeDiscount).toBeCloseTo(0.45);
  });

  it('수익 감각: 이익의 2%씩 더 받음, 손해일 땐 없음', () => {
    const src = fakeSource({ K1: 10_000 }, [month({ K1: flat(10_000) })]);
    const s = game();
    s.skills.profit_boost = 5;
    buy(s, viewAt(src, 0), 'K1', 100);
    const v2 = { ...viewAt(src, 0), priceKRW: { K1: 20_000 } };
    const r = sell(s, v2, 'K1', 100);
    expect(r.ok && r.bonus).toBe(Math.round((r.ok ? r.gain! : 0) * 0.1));
  });

  it('황금손: 1년 1번 (스킬로 2번), 그 달 수익 1.5배, 끄면 돌려받음', () => {
    const src = fakeSource({ K1: 10_000 }, [month({ K1: [10_000, 10_000, 10_000, 10_000, 20_000] }), month({ K1: flat(20_000) })]);
    const s = game();
    expect(goldenHandLeft(s)).toBe(1);
    expect(toggleGoldenHand(s).ok).toBe(true);
    expect(toggleGoldenHand(s)).toEqual({ ok: true, active: false });
    expect(goldenHandLeft(s)).toBe(1);
    toggleGoldenHand(s);
    expect(toggleGoldenHand({ ...s, goldenHand: { ...s.goldenHand, active: false } }).ok).toBe(false);
    buy(s, viewAt(src, 0), 'K1', 500);
    const before = netAssets(s, viewAt(src, 0));
    const res = runMonth(s, src);
    const gainNoBonus = 500 * 10_000;
    const after = netAssets(s, viewAt(src, 1));
    expect(after - before).toBe(gainNoBonus + gainNoBonus / 2);
    expect(res.log.notices.some((n) => n.kind === 'bonus')).toBe(true);
    expect(s.goldenHand.active).toBe(false);
    expect(s.titles).toContain('golden_hand');
    s.skills.golden_hand_plus = 1;
    expect(goldenHandLeft(s)).toBe(1);
  });

  it('급락 방패: 10% 넘게 떨어진 만큼의 일부를 돌려받음', () => {
    const src = fakeSource({ K1: 10_000 }, [month({ K1: [10_000, 9_000, 8_000, 7_000, 7_000] })]);
    const s = game();
    s.skills.crash_guard = 3;
    buy(s, viewAt(src, 0), 'K1', 500);
    const cash = s.cash;
    runMonth(s, src);
    // 500만 → 350만: 10% 선(450만)을 넘은 100만 원의 30%
    expect(s.cash - cash).toBe(300_000);
  });

  it('칭호: 첫 매수·코인·첫 수익·기부 칭호, 레벨과 스킬 포인트', () => {
    const s = game();
    const k = DEFS[0]!;
    expect(onAction(s, { kind: 'buy', assetId: 'K1', def: k })).toEqual(['first_buy']);
    expect(onAction(s, { kind: 'buy', assetId: 'C1', def: DEFS[3]! })).toEqual(['coin_start']);
    expect(onAction(s, { kind: 'sell', assetId: 'K1', def: k, gain: 100, cost: 1000 })).toEqual(['first_profit']);
    s.track.averagedDown.push('K1');
    expect(onAction(s, { kind: 'sell', assetId: 'K1', def: k, gain: 9_000, cost: 1000 })).toEqual(['averaging_down', 'ten_bagger']);
    s.donatedTotal = 10_000_000;
    expect(onAction(s, { kind: 'donate' })).toEqual(['first_donation', 'don1', 'don2', 'don3']);
    expect(s.featuredTitle).toBe('first_buy');
    expect(s.level).toBeGreaterThan(1);
    expect(s.skillPoints).toBe(1 + 2 + 1 + 1); // 물타기(희귀) 1 + 텐배거(전설) 2 + 나눔 실천가(희귀) 1 + 키다리 아저씨(영웅) 1
    expect(validateState(s)).toEqual([]);
  });

  it('찌라시 감별: 스킬 없으면 힌트 없음, 같은 판이면 같은 힌트', () => {
    const s = game();
    const r = { truth: true, targetMonth: 30, text: '소문' };
    expect(rumorHint(s, r, 0)).toBeNull();
    s.skills.rumor_sense = 4;
    const h = rumorHint(s, r, 0)!;
    expect(h.accuracy).toBeLessThan(1);
    expect(rumorHint(s, r, 0)).toEqual(h);
  });
});

// 매매와 돈: 사기, 팔기, 빚투, 예금, 대출 갚기, 기부, 공모주 청약, 예약 주문 넣기
// 모든 돈은 원 단위 정수. 수량은 종목별 최소 단위의 정수 개수 (코인은 1억분의 1개).
// 함수는 먼저 검사하고, 문제가 있으면 상태를 바꾸지 않고 이유를 돌려준다.

import type { AssetDef, AssetStatus, TaxPolicy } from '../engine/types';
import { COIN_UNITS, FEES, LIQUIDITY_KRW, MARGIN, MAX_IMPACT, TAX } from './config';
import { getMods } from './mods';
import { Rng } from './rng';
import type { GameState, Holding } from './state';

/** 매매할 때 필요한 시장 정보 (그 시점의 가격, 상태, 세금 제도) */
export interface MarketView {
  def(id: string): AssetDef | undefined;
  /** 1주·1개·1g 원화 가격 */
  priceKRW: Record<string, number>;
  status: Record<string, AssetStatus>;
  policy: TaxPolicy;
}

export type Fail = { ok: false; reason: string };
export type Leverage = 1 | 2 | 3;

export const unitsOf = (d: AssetDef): number => (d.kind === 'coin' ? COIN_UNITS : 1);

/** 화면에 보여 줄 수량 (코인은 소수) */
export const displayQty = (d: AssetDef, qty: number): number => qty / unitsOf(d);

/** 빚투를 쓸 수 있는 종목 (국내·해외 주식, ETF). 급등주·코인·금·채권은 안 됨 */
export const marginEligible = (d: AssetDef): boolean =>
  d.kind === 'kr_stock' || d.kind === 'us_stock' || d.kind === 'etf';

const feeRate = (d: AssetDef): number => {
  switch (d.kind) {
    case 'us_stock': return FEES.usStock;
    case 'coin': return FEES.coin;
    case 'gold': return FEES.gold;
    case 'bond': return FEES.bond;
    default: return FEES.krStock;
  }
};

/** 작은 종목을 크게 사고팔 때 불리해지는 비율 (0 ~ MAX_IMPACT) */
export function impactOf(d: AssetDef, orderKRW: number): number {
  let liq: number | null = null;
  if (d.kind === 'theme') liq = LIQUIDITY_KRW.theme;
  else if (d.kind === 'coin' && d.thin) liq = LIQUIDITY_KRW.smallCoin;
  else if (d.kind === 'kr_stock' && d.listedMonth !== undefined) liq = LIQUIDITY_KRW.newListing;
  if (liq === null) return 0;
  return Math.min(MAX_IMPACT, (0.5 * orderKRW) / liq);
}

/** 판 차익에 바로 15.4%를 떼는 종목: 해외지수 ETF, 채권 */
const withheldOnGain = (d: AssetDef): boolean =>
  d.kind === 'bond' || (d.kind === 'etf' && (d.underlying === 'NASDAQ100' || d.underlying === 'SP500'));

const round = Math.round;

// ------------------------------------------------------------------ 총자산

export function holdingValue(view: MarketView, id: string, h: Holding): number {
  const d = view.def(id);
  if (!d) return 0;
  return round((h.qty * (view.priceKRW[id] ?? 0)) / unitsOf(d));
}

/** 빚을 빼기 전 자산 합계 (현금 + 예금 + 보유 종목 + 상장 전 공모주) */
export function grossAssets(s: GameState, view: MarketView): number {
  let t = s.cash + s.deposit;
  for (const [id, h] of Object.entries(s.holdings)) t += holdingValue(view, id, h);
  for (const a of s.ipo) t += a.paid;
  return t;
}

/** 총자산 (빚 뺀 값). 음수가 될 수도 있다 */
export function netAssets(s: GameState, view: MarketView): number {
  return grossAssets(s, view) - s.loan;
}

/** 담보 비율 (빚이 없으면 Infinity) */
export function collateralRatio(s: GameState, view: MarketView): number {
  return s.loan > 0 ? grossAssets(s, view) / s.loan : Infinity;
}

// ------------------------------------------------------------------ 사기

export interface BuyQuote {
  ok: true;
  /** 종목 값 (주문 충격 포함) */
  gross: number;
  fee: number;
  fxFee: number;
  total: number;
  /** 내 현금에서 나가는 돈 */
  cash: number;
  /** 빌리는 돈 */
  loan: number;
  impact: number;
  unitPrice: number;
}

/**
 * 사는 견적. price를 주면 그 가격(1주 원화)으로, 없으면 지금 가격으로.
 */
export function quoteBuy(s: GameState, view: MarketView, id: string, qty: number, leverage: Leverage = 1, price?: number): BuyQuote | Fail {
  const d = view.def(id);
  if (!d) return { ok: false, reason: '없는 종목이에요' };
  if (d.kind === 'deposit') return { ok: false, reason: '예금은 예금 넣기로 해 주세요' };
  if (view.status[id] !== 'active') return { ok: false, reason: '지금은 살 수 없는 종목이에요' };
  if (!Number.isSafeInteger(qty) || qty <= 0) return { ok: false, reason: '수량을 다시 확인해 주세요' };
  if (!MARGIN.leverages.includes(leverage)) return { ok: false, reason: '빚투 배수를 다시 골라 주세요' };
  if (leverage > 1 && !marginEligible(d)) return { ok: false, reason: '이 종목은 빚투(돈 빌려서 사기)로 살 수 없어요' };
  const p = price ?? view.priceKRW[id] ?? 0;
  if (!(p > 0)) return { ok: false, reason: '가격이 없어요' };
  const mods = getMods(s);
  const base = (qty * p) / unitsOf(d);
  const impact = impactOf(d, base);
  const gross = round(base * (1 + impact));
  if (gross <= 0) return { ok: false, reason: '금액이 너무 작아요' };
  const fee = round(gross * feeRate(d) * (1 - mods.feeDiscount));
  const fxFee = d.kind === 'us_stock' ? round(gross * FEES.fxSpread * (1 - mods.fxDiscount)) : 0;
  const total = gross + fee + fxFee;
  const cash = leverage === 1 ? total : Math.ceil(total / leverage);
  const loan = total - cash;
  if (cash > s.cash) return { ok: false, reason: '현금이 모자라요' };
  if (loan > 0) {
    // 사고 난 뒤 담보 비율이 기준 아래면 안 됨
    const after = grossAssets(s, view) - cash + gross; // 현금 cash 나가고 종목 gross 들어옴 (수수료는 사라짐)
    if (after / (s.loan + loan) < MARGIN.maintenance) return { ok: false, reason: '담보가 모자라서 더 빌릴 수 없어요' };
  }
  return { ok: true, gross, fee, fxFee, total, cash, loan, impact, unitPrice: p };
}

/** 이 배수로 최대 몇 개까지 살 수 있나 */
export function maxBuyQty(s: GameState, view: MarketView, id: string, leverage: Leverage = 1): number {
  const d = view.def(id);
  const p = view.priceKRW[id] ?? 0;
  if (!d || !(p > 0) || view.status[id] !== 'active') return 0;
  const u = unitsOf(d);
  // 대략 값에서 시작해 이분 탐색
  let hi = Math.max(1, Math.floor(((s.cash * leverage) / p) * u) + 1);
  let lo = 0;
  if (quoteBuy(s, view, id, 1, leverage).ok !== true) return 0;
  while (quoteBuy(s, view, id, hi, leverage).ok === true) hi *= 2;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (quoteBuy(s, view, id, mid, leverage).ok === true) lo = mid;
    else hi = mid;
  }
  return lo;
}

export interface TradeResult {
  ok: true;
  /** 이번 거래로 낸 수수료 + 환전 비용 */
  fees: number;
  /** 이번 거래로 낸 세금 (거래세 + 떼인 세금) */
  taxes: number;
  /** 판 경우 실현 손익 (세금 떼기 전) */
  gain?: number;
  /** 체결 금액 (원) */
  amount: number;
  /** 수익 감각 스킬로 더 받은 돈 */
  bonus?: number;
  /** 판 몫의 산 값 */
  cost?: number;
}

export function buy(s: GameState, view: MarketView, id: string, qty: number, leverage: Leverage = 1, price?: number): TradeResult | Fail {
  const q = quoteBuy(s, view, id, qty, leverage, price);
  if (!q.ok) return q;
  s.cash -= q.cash;
  s.loan += q.loan;
  const h = s.holdings[id];
  // 칭호 판정용 기록
  if (q.loan > 0) s.track.everLeveraged = true;
  if (h && h.qty > 0 && q.unitPrice < (h.costBasis / h.qty) * unitsOf(view.def(id)!) && !s.track.averagedDown.includes(id)) s.track.averagedDown.push(id);
  if (s.track.monthBuys.length < 60) s.track.monthBuys.push({ id, price: q.unitPrice });
  if (h) {
    h.qty += qty;
    h.costBasis += q.total;
  } else {
    s.holdings[id] = { qty, costBasis: q.total, firstBoughtMonth: s.monthIndex };
  }
  s.ledger.fees += q.fee;
  s.ledger.fxFees += q.fxFee;
  s.turnCosts.fees += q.fee + q.fxFee;
  return { ok: true, fees: q.fee + q.fxFee, taxes: 0, amount: q.gross };
}

// ------------------------------------------------------------------ 팔기

export interface SellQuote {
  ok: true;
  gross: number;
  fee: number;
  fxFee: number;
  txTax: number;
  /** 차익에서 바로 떼는 세금 (해외지수 ETF, 채권) */
  withheld: number;
  /** 손에 들어오는 돈 (빚 갚기 전) */
  net: number;
  /** 판 몫의 산 값 */
  cost: number;
  /** 실현 손익 (떼인 세금 전) */
  gain: number;
  impact: number;
}

export function quoteSell(s: GameState, view: MarketView, id: string, qty: number, price?: number): SellQuote | Fail {
  const d = view.def(id);
  const h = s.holdings[id];
  if (!d || !h) return { ok: false, reason: '갖고 있지 않은 종목이에요' };
  if (view.status[id] !== 'active') return { ok: false, reason: '지금은 팔 수 없는 종목이에요' };
  if (!Number.isSafeInteger(qty) || qty <= 0 || qty > h.qty) return { ok: false, reason: '수량을 다시 확인해 주세요' };
  const p = price ?? view.priceKRW[id] ?? 0;
  if (!(p > 0)) return { ok: false, reason: '가격이 없어요' };
  const mods = getMods(s);
  const base = (qty * p) / unitsOf(d);
  const impact = impactOf(d, base);
  const gross = round(base * (1 - impact));
  const fee = round(gross * feeRate(d) * (1 - mods.feeDiscount));
  const fxFee = d.kind === 'us_stock' ? round(gross * FEES.fxSpread * (1 - mods.fxDiscount)) : 0;
  // 증권거래세: 국내 주식(급등주 포함)만. 국내 상장 ETF는 거래세가 없다
  let txTax = 0;
  if (d.kind === 'kr_stock' || d.kind === 'theme') txTax = round(gross * (d.exchange === 'KQ' ? view.policy.txTaxKQ : view.policy.txTaxKS));
  const cost = qty === h.qty ? h.costBasis : round((h.costBasis * qty) / h.qty);
  const beforeWithheld = gross - fee - fxFee - txTax;
  const gain = beforeWithheld - cost;
  const withheld = withheldOnGain(d) && gain > 0 ? round(gain * TAX.interestDividend) : 0;
  const net = Math.max(0, beforeWithheld - withheld);
  return { ok: true, gross, fee, fxFee, txTax, withheld, net, cost, gain, impact };
}

/** 판 돈이 들어오면 빚부터 갚는다 */
function repayFromCash(s: GameState) {
  const r = Math.min(s.loan, s.cash);
  s.loan -= r;
  s.cash -= r;
}

export function sell(s: GameState, view: MarketView, id: string, qty: number, price?: number): TradeResult | Fail {
  const q = quoteSell(s, view, id, qty, price);
  if (!q.ok) return q;
  const d = view.def(id)!;
  const h = s.holdings[id]!;
  h.qty -= qty;
  h.costBasis -= q.cost;
  if (h.qty === 0) delete s.holdings[id];
  s.cash += q.net;
  // 수익 감각 스킬: 이익의 몇 %를 더 받음 (게임 보너스라 세금 없음)
  const bonus = q.gain > 0 ? Math.round(q.gain * getMods(s).profitBonus) : 0;
  s.cash += bonus;
  recordGain(s, d, id, q.gain);
  s.ledger.fees += q.fee;
  s.ledger.fxFees += q.fxFee;
  s.ledger.txTax += q.txTax;
  s.ledger.withheld += q.withheld;
  s.turnCosts.fees += q.fee + q.fxFee;
  s.turnCosts.taxes += q.txTax + q.withheld;
  repayFromCash(s);
  return { ok: true, fees: q.fee + q.fxFee, taxes: q.txTax + q.withheld, gain: q.gain, amount: q.gross, bonus, cost: q.cost };
}

/** 양도세 계산용으로 실현 손익을 장부에 적는다 */
export function recordGain(s: GameState, d: AssetDef, id: string, gain: number) {
  if (d.kind === 'us_stock') s.ledger.realized.us += gain;
  else if (d.kind === 'coin') s.ledger.realized.coin += gain;
  else if (d.kind === 'gold') s.ledger.realized.gold += gain;
  else if ((d.kind === 'kr_stock' || d.kind === 'theme') && s.bigHolders.includes(id)) s.ledger.realized.kr += gain;
}

// ------------------------------------------------------------------ 예금, 빚, 기부

const okAmount = (x: number) => Number.isSafeInteger(x) && x > 0;

export function depositIn(s: GameState, amount: number): { ok: true } | Fail {
  if (!okAmount(amount) || amount > s.cash) return { ok: false, reason: '금액을 다시 확인해 주세요' };
  s.cash -= amount;
  s.deposit += amount;
  return { ok: true };
}

export function depositOut(s: GameState, amount: number): { ok: true } | Fail {
  if (!okAmount(amount) || amount > s.deposit) return { ok: false, reason: '금액을 다시 확인해 주세요' };
  s.deposit -= amount;
  s.cash += amount;
  repayFromCash(s);
  return { ok: true };
}

export function repayLoan(s: GameState, amount: number): { ok: true } | Fail {
  if (!okAmount(amount) || amount > s.cash || amount > s.loan) return { ok: false, reason: '금액을 다시 확인해 주세요' };
  s.cash -= amount;
  s.loan -= amount;
  if (s.loan === 0) s.marginShort = null;
  return { ok: true };
}

export function donate(s: GameState, amount: number): { ok: true } | Fail {
  if (!okAmount(amount) || amount > s.cash) return { ok: false, reason: '금액을 다시 확인해 주세요' };
  s.cash -= amount;
  s.donatedTotal += amount;
  s.ledger.donated += amount;
  return { ok: true };
}

// ------------------------------------------------------------------ 공모주 청약

/** 청약 증거금 비율 (신청 금액의 50%를 먼저 낸다) */
export const IPO_DEPOSIT_RATE = 0.5;

/** 이 판에서 이 공모주의 배정 비율 (신청 수량 중 몇 %를 받나). 시드로 정해진다 */
export function ipoAllocRate(seed: number, assetId: string, bonus = 1): number {
  const r = Rng.from(seed, 'ipo-alloc', assetId);
  return Math.min(0.5, r.range(0.02, 0.2) * bonus);
}

export interface IpoOffer {
  assetId: string;
  name: string;
  offerPrice: number;
}

/** 청약 신청: 증거금 확인 → 배정 → 배정분 값만 내고 나머지는 돌려받음 (게임에서는 바로 처리) */
export function subscribeIpo(s: GameState, offer: IpoOffer, requestQty: number): { ok: true; allocated: number; paid: number } | Fail {
  if (!Number.isSafeInteger(requestQty) || requestQty <= 0) return { ok: false, reason: '수량을 다시 확인해 주세요' };
  if (s.ipo.some((a) => a.assetId === offer.assetId)) return { ok: false, reason: '이미 청약했어요' };
  const need = Math.ceil(requestQty * offer.offerPrice * IPO_DEPOSIT_RATE);
  if (need > s.cash) return { ok: false, reason: '증거금(신청할 때 먼저 내는 돈)이 모자라요' };
  const rate = ipoAllocRate(s.seed, offer.assetId, getMods(s).ipoBonus);
  const allocated = Math.floor(requestQty * rate);
  if (allocated === 0) return { ok: true, allocated: 0, paid: 0 };
  const paid = allocated * offer.offerPrice;
  if (paid > s.cash) return { ok: false, reason: '현금이 모자라요' };
  s.cash -= paid;
  s.ipo.push({ assetId: offer.assetId, name: offer.name, qty: allocated, paid, offerPrice: offer.offerPrice });
  return { ok: true, allocated, paid };
}

// ------------------------------------------------------------------ 예약 주문

export function placeOrder(
  s: GameState, view: MarketView, o: { assetId: string; side: 'buy' | 'sell'; qty: number; limit: number; leverage?: Leverage },
): { ok: true; id: number } | Fail {
  const d = view.def(o.assetId);
  if (!d || d.kind === 'deposit') return { ok: false, reason: '없는 종목이에요' };
  if (view.status[o.assetId] !== 'active') return { ok: false, reason: '지금은 주문할 수 없는 종목이에요' };
  if (!Number.isSafeInteger(o.qty) || o.qty <= 0) return { ok: false, reason: '수량을 다시 확인해 주세요' };
  if (!Number.isSafeInteger(o.limit) || o.limit <= 0) return { ok: false, reason: '가격을 다시 확인해 주세요' };
  const lev = o.leverage ?? 1;
  if (o.side === 'buy' && lev > 1 && !marginEligible(d)) return { ok: false, reason: '이 종목은 빚투(돈 빌려서 사기)로 살 수 없어요' };
  if (o.side === 'sell') {
    const already = s.orders.filter((x) => x.assetId === o.assetId && x.side === 'sell').reduce((a, x) => a + x.qty, 0);
    if ((s.holdings[o.assetId]?.qty ?? 0) < already + o.qty) return { ok: false, reason: '팔 수량이 모자라요' };
  }
  if (s.orders.length >= 30) return { ok: false, reason: '예약 주문은 30개까지예요' };
  const id = s.nextOrderId++;
  s.orders.push({ id, assetId: o.assetId, side: o.side, qty: o.qty, limit: o.limit, leverage: o.side === 'buy' ? lev : 1 });
  return { ok: true, id };
}

export function cancelOrder(s: GameState, id: number): boolean {
  const n = s.orders.length;
  s.orders = s.orders.filter((o) => o.id !== id);
  return s.orders.length < n;
}

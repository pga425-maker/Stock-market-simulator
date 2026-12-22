// "다음 달로": 한 달을 하루씩 진행하며 예약 주문, 반대매매, 공모주 상장을 처리하고
// 달 끝에 분할·상장폐지·부도, 예금 이자, 대출 이자, 배당을, 12월에는 연말 결산을 한다.
// 시장 흐름은 엔진이 미리 정해 두고, 여기서는 플레이어 계좌만 바꾼다.

import { LAST_MONTH_INDEX } from './calendar';
import { MARGIN, TAX } from './config';
import { getMods } from './mods';
import { newLedger, type GameState, type MonthLog, type MonthNotice, type YearReport } from './state';
import { computeYearTax } from './tax';
import {
  buy, collateralRatio, displayQty, holdingValue, marginEligible, netAssets, recordGain, sell, unitsOf,
  type MarketView,
} from './trade';
import type { AssetDef, AssetStatus, Bar, MonthResult, TaxPolicy } from '../engine/types';

/** 엔진에서 필요한 것만 (시험할 때 가짜로 바꿔 끼울 수 있게) */
export interface MarketSource {
  get(month: number): MonthResult;
  before(month: number): { priceKRW: Record<string, number>; status: Record<string, AssetStatus>; policy: TaxPolicy; fx: number };
  def(id: string): AssetDef | undefined;
}

/** 지금 달(아직 진행 전)의 매매용 시장 정보 */
export function viewAt(src: MarketSource, month: number): MarketView {
  const b = src.before(month);
  return { def: (id) => src.def(id), priceKRW: { ...b.priceKRW }, status: { ...b.status }, policy: b.policy };
}

const isWeekend = (d: string) => {
  const wd = new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8))).getUTCDay();
  return wd === 0 || wd === 6;
};

const won = (x: number) => `${Math.round(x).toLocaleString('ko-KR')}원`;

export interface AdvanceResult {
  log: MonthLog;
  yearReport: YearReport | null;
}

export function advanceMonth(s: GameState, src: MarketSource): AdvanceResult {
  if (s.phase === 'finished') throw new Error('끝난 판');
  const m = s.monthIndex;
  const r = src.get(m);
  const view = viewAt(src, m);
  view.policy = r.policy;
  const notices: MonthNotice[] = [];
  let forcedSale = false;
  const mods = getMods(s);

  // 하루별 원화 캔들 찾기
  const fxByDay = new Map(r.fx.map((x) => [x.d, x.v]));
  let lastFx = src.before(m).fx;
  const barIdx = new Map<string, Map<string, Bar>>();
  const barOf = (id: string, d: string): Bar | null => {
    let mp = barIdx.get(id);
    if (!mp) {
      mp = new Map((r.bars[id] ?? []).map((b) => [b.d, b]));
      barIdx.set(id, mp);
    }
    return mp.get(d) ?? null;
  };
  const toKRW = (id: string, b: Bar, fx: number): Bar => {
    const d = src.def(id);
    if (d?.currency !== 'USD') return b;
    return { d: b.d, o: Math.round(b.o * fx), h: Math.round(b.h * fx), l: Math.round(b.l * fx), c: Math.round(b.c * fx) };
  };

  const ipoListings = r.events.filter((e) => e.kind === 'ipo_listing' && e.assetId);

  for (const day of r.days) {
    const fx = fxByDay.get(day) ?? lastFx;
    lastFx = fx;
    const trading = !isWeekend(day);

    // 1) 공모주 상장일: 배정받은 주식이 계좌에 들어옴
    for (const e of ipoListings) {
      if (e.date !== day) continue;
      const id = e.assetId!;
      view.status[id] = 'active';
      const a = s.ipo.find((x) => x.assetId === id);
      if (a) {
        s.ipo = s.ipo.filter((x) => x !== a);
        s.holdings[id] = { qty: a.qty, costBasis: a.paid, firstBoughtMonth: m };
        notices.push({ kind: 'ipo', text: `${a.name} 공모주 ${a.qty}주가 상장해서 계좌에 들어왔어요`, assetId: id });
      }
    }

    // 2) 반대매매: 담보 부족이 이틀 넘게 이어지면 장 시작에 강제로 판다
    if (trading && s.marginShort && s.marginShort.days >= MARGIN.graceDays && s.loan > 0) {
      const openPrice: Record<string, number> = {};
      for (const id of Object.keys(s.holdings)) {
        const b = barOf(id, day);
        openPrice[id] = b ? toKRW(id, b, fx).o : view.priceKRW[id] ?? 0;
      }
      const sold = forceSell(s, { ...view, priceKRW: { ...view.priceKRW, ...openPrice } });
      forcedSale = true;
      notices.push({ kind: 'forced_sale', text: `담보가 모자라서 강제로 팔렸어요 (반대매매): ${sold.join(', ')}` });
      s.marginShort = null;
    }

    // 3) 예약 주문
    for (const o of [...s.orders]) {
      const b0 = barOf(o.assetId, day);
      if (!b0) continue;
      const b = toKRW(o.assetId, b0, fx);
      let fillAt: number | null = null;
      if (o.side === 'buy' && b.l <= o.limit) fillAt = Math.min(o.limit, b.o);
      if (o.side === 'sell' && b.h >= o.limit) fillAt = Math.max(o.limit, b.o);
      if (fillAt === null) continue;
      s.orders = s.orders.filter((x) => x.id !== o.id);
      const d = src.def(o.assetId)!;
      const name = d.name;
      const q = displayQty(d, o.qty);
      const res = o.side === 'buy' ? buy(s, view, o.assetId, o.qty, o.leverage, fillAt) : sell(s, view, o.assetId, Math.min(o.qty, s.holdings[o.assetId]?.qty ?? 0), fillAt);
      if (res.ok) notices.push({ kind: 'fill', text: `예약한 가격에 ${o.side === 'buy' ? '샀어요' : '팔았어요'}: ${name}, 수량 ${q}, 가격 ${won(fillAt)}`, assetId: o.assetId });
      else notices.push({ kind: 'cancel', text: `예약 ${o.side === 'buy' ? '구매' : '판매'}를 못 해서 취소됐어요: ${name} (${res.reason})`, assetId: o.assetId });
    }

    // 4) 종가로 가격 갱신
    for (const id of Object.keys(r.bars)) {
      const b = barOf(id, day);
      if (b) view.priceKRW[id] = toKRW(id, b, fx).c;
    }

    // 5) 담보 비율 확인 (장 마감 기준)
    if (trading) {
      if (s.loan > 0 && collateralRatio(s, view) < MARGIN.maintenance) {
        if (!s.marginShort) {
          s.marginShort = { since: day, days: 0 };
          const pct = Math.floor(collateralRatio(s, view) * 100);
          notices.push({ kind: 'margin_call', text: `담보 비율이 ${pct}%라서 140% 아래예요. 이틀 안에 빚을 갚지 않거나 가격이 오르지 않으면 강제로 팔려요 (반대매매)` });
        } else s.marginShort.days += 1;
      } else s.marginShort = null;
    }
  }

  // ---------------------------------------------------------------- 달 끝
  view.priceKRW = { ...r.closeKRW };
  view.status = { ...r.status };

  for (const e of r.events) {
    if (!e.assetId) continue;
    const id = e.assetId;
    const h = s.holdings[id];
    const d = src.def(id);
    if (!h || !d) continue;
    if (e.kind === 'split' && e.ratio) {
      if (e.ratio >= 1) {
        h.qty = Math.round(h.qty * e.ratio);
        notices.push({ kind: 'split', text: `${d.name} 액면분할: 1주가 ${e.ratio}주가 됐어요`, assetId: id });
      } else {
        // 병합 (10주 → 1주). 남는 주식은 병합 전 가격으로 현금 정산
        const per = Math.round(1 / e.ratio);
        const keep = Math.floor(h.qty / per);
        const rest = h.qty - keep * per;
        const restCost = Math.round((h.costBasis * rest) / h.qty);
        const restCash = Math.round((rest * (view.priceKRW[id] ?? 0)) / per);
        s.cash += restCash;
        recordGain(s, d, id, restCash - restCost);
        h.costBasis -= restCost;
        h.qty = keep;
        if (keep === 0) delete s.holdings[id];
        notices.push({ kind: 'split', text: `${d.name} 주식 병합: ${per}주가 1주가 됐어요`, assetId: id });
      }
    } else if (e.kind === 'delist' || e.kind === 'default') {
      const per = e.recovery ?? 0;
      const cash = Math.round((h.qty * per) / unitsOf(d));
      s.cash += cash;
      recordGain(s, d, id, cash - h.costBasis);
      delete s.holdings[id];
      notices.push({
        kind: e.kind,
        text: e.kind === 'delist' ? `${d.name} 상장폐지(거래가 끝남): ${won(cash)}만 돌려받았어요` : `${d.name} 부도(빚을 못 갚음): 원금 중 ${won(cash)}만 돌려받았어요`,
        assetId: id,
      });
    }
  }

  // 못 닿은 예약 주문은 취소
  for (const o of s.orders) notices.push({ kind: 'cancel', text: `예약한 가격에 닿지 않아서 취소됐어요: ${src.def(o.assetId)?.name ?? o.assetId}`, assetId: o.assetId });
  s.orders = [];

  // 예금 이자 (세금 15.4% 떼고 예금에 더함)
  let interest = 0;
  if (s.deposit > 0) {
    const gross = Math.round((s.deposit * r.macro.deposit) / 100 / 12);
    const tax = Math.round(gross * TAX.interestDividend);
    s.deposit += gross - tax;
    s.ledger.interest += gross;
    s.ledger.withheld += tax;
    s.turnCosts.taxes += tax;
    interest = gross;
    if (gross > 0) notices.push({ kind: 'interest', text: `예금 이자 ${won(gross - tax)}을 받았어요 (세금 ${won(tax)}은 뗐어요)` });
  }

  // 배당 (세금 15.4% 떼고 현금으로)
  let dividends = 0;
  const monthNo = (m % 12) + 1;
  for (const [id, h] of Object.entries(s.holdings)) {
    const d = src.def(id);
    if (!d || d.dividendYield <= 0 || !d.dividendMonths.includes(monthNo)) continue;
    const gross = Math.round((holdingValue(view, id, h) * d.dividendYield) / d.dividendMonths.length);
    if (gross <= 0) continue;
    const tax = Math.round(gross * TAX.interestDividend);
    s.cash += gross - tax;
    s.ledger.dividends += gross;
    s.ledger.withheld += tax;
    s.turnCosts.taxes += tax;
    dividends += gross;
    notices.push({ kind: 'dividend', text: `${d.name} 배당 ${won(gross - tax)}을 받았어요 (세금 ${won(tax)}은 뗐어요)`, assetId: id });
  }

  // 대출 이자 (현금으로 내고, 모자라면 빚에 더함)
  let loanInterest = 0;
  if (s.loan > 0) {
    loanInterest = Math.round((s.loan * MARGIN.yearlyRate * (1 - mods.loanRateDiscount)) / 12);
    const fromCash = Math.min(s.cash, loanInterest);
    s.cash -= fromCash;
    s.loan += loanInterest - fromCash;
    s.ledger.loanInterest += loanInterest;
    notices.push({ kind: 'loan', text: `빌린 돈 이자 ${won(loanInterest)}이 나갔어요` });
  }
  // 남는 현금으로 빚부터 갚는다
  const repay = Math.min(s.loan, s.cash);
  s.loan -= repay;
  s.cash -= repay;
  if (s.loan === 0) s.marginShort = null;

  // 연말 결산
  let yearReport: YearReport | null = null;
  if (m % 12 === 11) yearReport = closeYear(s, view, r.policy, notices);

  const net = netAssets(s, view);
  s.assetHistory.push(Math.max(0, net));

  const log: MonthLog = {
    monthIndex: m, notices, fees: s.turnCosts.fees, taxes: s.turnCosts.taxes, dividends, interest, loanInterest, forcedSale,
  };
  s.turnCosts = { fees: 0, taxes: 0 };
  s.lastMonth = log;
  s.monthIndex = m + 1;
  if (m >= LAST_MONTH_INDEX && s.phase === 'playing') s.phase = 'finished';
  return { log, yearReport };
}

/** 빚을 다 갚을 때까지 비싼 종목부터 판다 (빚투 가능한 종목 먼저). 판 종목 이름 목록 */
function forceSell(s: GameState, view: MarketView): string[] {
  const names: string[] = [];
  const order = Object.entries(s.holdings)
    .map(([id, h]) => ({ id, v: holdingValue(view, id, h), d: view.def(id)! }))
    .sort((a, b) => Number(marginEligible(b.d)) - Number(marginEligible(a.d)) || b.v - a.v);
  for (const { id, d } of order) {
    if (s.loan <= 0) break;
    const h = s.holdings[id];
    const p = view.priceKRW[id] ?? 0;
    if (!h || !(p > 0) || view.status[id] !== 'active') continue;
    const needKRW = s.loan - s.cash;
    let qty = h.qty;
    if (needKRW > 0) qty = Math.min(h.qty, Math.ceil(((needKRW * 1.01) / p) * unitsOf(d)) + 1);
    const res = sell(s, view, id, qty, p);
    if (res.ok) names.push(d.name);
  }
  return names;
}

/** 12월 말: 양도세 계산, 기부 공제, 내년 대주주 판정, 새 장부 */
function closeYear(s: GameState, view: MarketView, policy: TaxPolicy, notices: MonthNotice[]): YearReport {
  const l = s.ledger;
  const t = computeYearTax(l, policy);
  // 세금 내기 (현금이 모자라면 빚으로)
  const fromCash = Math.min(s.cash, t.pay);
  s.cash -= fromCash;
  s.loan += t.pay - fromCash;
  s.cash += t.refund;
  s.turnCosts.taxes += t.pay;
  if (t.pay > 0) notices.push({ kind: 'tax', text: `${l.year}년 양도세(팔아서 남긴 돈에 붙는 세금) ${won(t.pay)}을 냈어요` });
  if (t.donationCredit > 0) notices.push({ kind: 'tax', text: `기부 세액공제로 ${won(t.donationCredit)}을 덜 냈어요` });
  const endAssets = Math.max(0, netAssets(s, view));
  const report: YearReport = {
    year: l.year,
    startAssets: l.startAssets,
    endAssets,
    ledger: structuredClone(l),
    capitalGainsTax: { kr: t.kr, us: t.us, coin: t.coin, gold: t.gold },
    donationCredit: t.donationCredit,
    taxPaid: t.pay,
  };
  s.yearReports.push(report);
  s.lastYearReport = report;
  // 연말에 한 종목을 50억 원 넘게 들고 있으면 내년에 그 종목 차익은 대주주 양도세 대상
  s.bigHolders = Object.entries(s.holdings)
    .filter(([id, h]) => {
      const d = view.def(id);
      return (d?.kind === 'kr_stock' || d?.kind === 'theme') && holdingValue(view, id, h) >= TAX.bigHolderLine;
    })
    .map(([id]) => id);
  s.ledger = newLedger(l.year + 1, endAssets);
  return report;
}

/** 지금 청약할 수 있는 공모주 (지난 달 신문에 청약 공고가 난 것) */
export function openIpoOffers(src: MarketSource, month: number): { assetId: string; name: string; offerPrice: number }[] {
  if (month <= 0) return [];
  return src
    .get(month - 1)
    .events.filter((e) => e.kind === 'ipo_offer' && e.assetId && e.offerPrice)
    .map((e) => ({ assetId: e.assetId!, name: src.def(e.assetId!)?.name ?? e.assetId!, offerPrice: e.offerPrice! }));
}

// 연말 양도세와 기부 세액공제 (실제로는 다음 해 5월 신고지만 게임에서는 연말 결산 때 한 번에)

import type { TaxPolicy } from '../engine/types';
import { TAX } from './config';
import type { YearLedger } from './state';

export interface YearTax {
  kr: number;
  us: number;
  coin: number;
  gold: number;
  /** 양도세 합계 (공제 전) */
  total: number;
  /** 기부 세액공제로 깎인 금액 (양도세 먼저, 남으면 올해 떼인 배당·이자 세금을 돌려줌) */
  donationCredit: number;
  /** 양도세 중 실제로 내는 돈 */
  pay: number;
  /** 떼인 세금 중 돌려받는 돈 */
  refund: number;
}

/** 대주주 양도세: 과세표준 3억 이하 22%, 넘는 부분 27.5% */
export function bigHolderTax(base: number): number {
  if (base <= 0) return 0;
  const low = Math.min(base, TAX.bigHolderStep);
  return Math.round(low * TAX.bigHolderLow + (base - low) * TAX.bigHolderHigh);
}

/** 기부 세액공제 한도: 1,000만 원 이하분 15%, 넘는 부분 30% */
export function donationCreditOf(donated: number): number {
  if (donated <= 0) return 0;
  const low = Math.min(donated, TAX.donationStep);
  return Math.round(low * TAX.donationLow + (donated - low) * TAX.donationHigh);
}

export function computeYearTax(l: YearLedger, policy: TaxPolicy): YearTax {
  const { kr, us } = l.realized;
  // 국내 대주주 종목과 해외 주식은 손익을 서로 합쳐 계산하고, 기본공제 250만 원은 한 번만
  let krT = Math.max(0, kr + Math.min(0, us));
  let usT = Math.max(0, us + Math.min(0, kr));
  const dK = Math.min(krT, TAX.basicDeduction);
  const dU = Math.min(usT, TAX.basicDeduction - dK);
  krT -= dK;
  usT -= dU;
  const krTax = bigHolderTax(krT);
  const usTax = Math.round(usT * TAX.overseas);
  const coinTaxed = policy.coinTaxFrom !== null && l.year >= policy.coinTaxFrom;
  const coinTax = coinTaxed ? Math.round(Math.max(0, l.realized.coin - TAX.basicDeduction) * TAX.overseas) : 0;
  const goldTax = policy.goldTaxed ? Math.round(Math.max(0, l.realized.gold - TAX.basicDeduction) * TAX.overseas) : 0;
  const total = krTax + usTax + coinTax + goldTax;
  const limit = donationCreditOf(l.donated);
  const fromGains = Math.min(total, limit);
  const refund = Math.min(l.withheld, limit - fromGains);
  return { kr: krTax, us: usTax, coin: coinTax, gold: goldTax, total, donationCredit: fromGains + refund, pay: total - fromGains, refund };
}

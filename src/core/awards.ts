// 한 달 진행 + 스킬 효과(황금손, 급락 방패) + 경험치·레벨·칭호·스킬 포인트
// 화면과 자동 플레이 봇이 똑같이 이것을 부른다

import { toYearMonth } from './calendar';
import { getMods } from './mods';
import { levelFromXp, THRESHOLDS, titleDef, type Tier } from './progress';
import { START_CASH, type GameState, type MonthNotice } from './state';
import { holdingValue, netAssets, unitsOf } from './trade';
import { advanceMonth, viewAt, type AdvanceResult, type MarketSource } from './turn';
import type { AssetDef } from '../engine/types';

export type PlayerAction =
  | { kind: 'buy'; assetId: string; def: AssetDef }
  | { kind: 'sell'; assetId: string; def: AssetDef; gain: number; cost: number }
  | { kind: 'donate' };

const TITLE_XP: Record<Tier, number> = { common: 30, rare: 60, hero: 120, legend: 250, myth: 500 };
const TITLE_POINTS: Record<Tier, number> = { common: 0, rare: 1, hero: 1, legend: 2, myth: 2 };
/** 매달 넘길 때 기본 경험치 */
export const MONTH_XP = 20;
export const YEAR_XP = 100;

function addXp(s: GameState, n: number) {
  s.xp += Math.max(0, Math.round(n));
  s.level = Math.max(s.level, levelFromXp(s.xp));
}

/** 칭호 주기. 새로 받았으면 true (경험치와 스킬 포인트도 줌) */
export function grantTitle(s: GameState, id: string): boolean {
  const t = titleDef(id);
  if (!t || s.titles.includes(id)) return false;
  s.titles.push(id);
  addXp(s, TITLE_XP[t.tier]);
  s.skillPoints += TITLE_POINTS[t.tier];
  if (!s.featuredTitle) s.featuredTitle = id;
  return true;
}

function donationTitles(s: GameState): string[] {
  const out: string[] = [];
  THRESHOLDS.donation.forEach((v, i) => {
    if (s.donatedTotal >= v && grantTitle(s, `don${i + 1}`)) out.push(`don${i + 1}`);
  });
  return out;
}

/** 매매·기부 바로 뒤에 받는 칭호 */
export function onAction(s: GameState, a: PlayerAction): string[] {
  const got: string[] = [];
  const g = (id: string) => { if (grantTitle(s, id)) got.push(id); };
  if (a.kind === 'buy') {
    g('first_buy');
    if (a.def.kind === 'coin') g('coin_start');
    if (a.def.kind === 'gold') g('gold_start');
  } else if (a.kind === 'sell') {
    if (a.gain > 0) {
      g('first_profit');
      if (s.track.averagedDown.includes(a.assetId)) g('averaging_down');
      if (a.cost > 0 && a.gain >= 9 * a.cost) g('ten_bagger');
      if (a.def.kind === 'theme' && a.cost > 0 && a.gain >= 2 * a.cost) g('theme_hunter');
    } else if (a.gain < 0) g('first_loss');
  } else {
    g('first_donation');
    got.push(...donationTitles(s));
  }
  return got;
}

// ------------------------------------------------------------------ 황금손

export function goldenHandLeft(s: GameState): number {
  const year = toYearMonth(s.monthIndex).year;
  const used = s.goldenHand.year === year ? s.goldenHand.used : 0;
  return Math.max(0, getMods(s).goldenHandUses - used);
}

/** 황금손 켜기/끄기 (이번 달에만). 끄면 횟수를 돌려받는다 */
export function toggleGoldenHand(s: GameState): { ok: true; active: boolean } | { ok: false; reason: string } {
  if (s.phase === 'finished') return { ok: false, reason: '끝난 판이에요' };
  const year = toYearMonth(s.monthIndex).year;
  if (s.goldenHand.year !== year) s.goldenHand = { year, used: 0, active: false };
  if (s.goldenHand.active) {
    s.goldenHand.active = false;
    s.goldenHand.used = Math.max(0, s.goldenHand.used - 1);
    return { ok: true, active: false };
  }
  if (goldenHandLeft(s) <= 0) return { ok: false, reason: '올해는 다 썼어요' };
  s.goldenHand.used += 1;
  s.goldenHand.active = true;
  return { ok: true, active: true };
}

// ------------------------------------------------------------------ 한 달 진행

export interface MonthRun extends AdvanceResult {
  monthTitles: string[];
  yearTitles: string[];
  yearPoints: number;
  levelUp: number;
}

const RISKY = new Set(['kr_stock', 'us_stock', 'coin', 'etf', 'theme']);

/**
 * 다음 달로. crashSpans: 버블 조정·빚투 청산·침체 기간 (폭락장 생존자 칭호용)
 */
export function runMonth(s: GameState, src: MarketSource, crashSpans: { start: number; end: number }[] = []): MonthRun {
  const m = s.monthIndex;
  const levelBefore = s.level;
  const mods = getMods(s);
  const v0 = viewAt(src, m);
  const net0 = netAssets(s, v0);
  const risky0: Record<string, number> = {};
  for (const [id, h] of Object.entries(s.holdings)) if (RISKY.has(src.def(id)?.kind ?? '')) risky0[id] = h.qty;
  const heldAtStart = new Set(Object.keys(s.holdings));
  const ipoBefore = s.ipo.map((a) => ({ ...a }));
  const golden = s.goldenHand.active;
  const fearNow = m > 0 ? src.get(m - 1).macro.fearGreed : 50;
  if (fearNow <= 20) for (const b of s.track.monthBuys) if (s.track.fearBuys.length < 100) s.track.fearBuys.push(b);

  const res = advanceMonth(s, src);
  const r = src.get(m);
  const v1 = viewAt(src, m + 1);
  const extra: MonthNotice[] = [];
  let bonusTotal = 0;

  // 황금손: 그 달 수익 1.5배, 손실 0.8배
  let gain = netAssets(s, v1) - net0;
  if (golden) {
    const b = gain > 0 ? Math.round(gain * 0.5) : Math.round(-gain * 0.2);
    if (b > 0) {
      s.cash += b;
      bonusTotal += b;
      extra.push({ kind: 'bonus', text: gain > 0 ? `황금손! 이번 달 수익의 절반 ${b.toLocaleString('ko-KR')}원을 더 받았어요` : `황금손 덕분에 손실의 20%인 ${b.toLocaleString('ko-KR')}원을 돌려받았어요` });
    }
    s.goldenHand.active = false;
  }

  // 급락 방패: 주식·코인이 한 달에 10% 넘게 떨어지면 넘는 손실의 일부를 돌려받음
  if (mods.crashGuard > 0) {
    let a = 0;
    let b = 0;
    // 액면분할·병합이 있던 종목은 수량과 가격을 같은 기준으로 맞춘다
    const ratio: Record<string, number> = {};
    for (const e of r.events) if (e.kind === 'split' && e.assetId && e.ratio) ratio[e.assetId] = (ratio[e.assetId] ?? 1) * e.ratio;
    for (const [id, q0raw] of Object.entries(risky0)) {
      const d = src.def(id);
      const k = ratio[id] ?? 1;
      const q0 = q0raw * k;
      const q = Math.min(q0, s.holdings[id]?.qty ?? 0);
      const p0 = (v0.priceKRW[id] ?? 0) / k;
      const p1 = v1.priceKRW[id] ?? 0;
      if (!d || q <= 0 || !(p0 > 0)) continue;
      a += (q * p0) / unitsOf(d);
      b += (q * p1) / unitsOf(d);
    }
    if (a > 0 && b < a * 0.9) {
      const refund = Math.round((a * 0.9 - b) * mods.crashGuard);
      if (refund > 0) {
        s.cash += refund;
        bonusTotal += refund;
        extra.push({ kind: 'bonus', text: `급락 방패로 ${refund.toLocaleString('ko-KR')}원을 돌려받았어요` });
      }
    }
  }
  if (bonusTotal > 0 && s.assetHistory.length) s.assetHistory[s.assetHistory.length - 1]! += bonusTotal;
  gain += bonusTotal;
  const net1 = netAssets(s, v1);
  const rate = net0 > 0 ? gain / net0 : 0;

  // 경험치: 매달 + 수익
  addXp(s, MONTH_XP + Math.min(60, Math.max(0, rate) * 200));

  // ---------------------------------------------------------------- 칭호
  const got: string[] = [];
  const g = (id: string) => { if (grantTitle(s, id)) got.push(id); };
  const ids = Object.keys(s.holdings);
  if (ids.length) g('first_buy');
  if (ids.some((id) => src.def(id)?.kind === 'coin')) g('coin_start');
  if (ids.some((id) => src.def(id)?.kind === 'gold')) g('gold_start');
  if (res.log.forcedSale) g('margin_called');
  for (const a of ipoBefore) {
    if (!res.log.notices.some((n) => n.kind === 'ipo' && n.assetId === a.assetId)) continue;
    const first = r.bars[a.assetId]?.[0];
    if (first && first.c >= 2 * a.offerPrice) g('ipo_double');
  }
  for (const id of heldAtStart) {
    if (src.def(id)?.priceLimit && (r.bars[id] ?? []).some((b) => b.lim === 1)) g('limit_up');
  }
  // 인간 지표: 산 종목이 달 끝에 산 값보다 떨어진 게 10번 연속
  for (const b of s.track.monthBuys) {
    const p = v1.priceKRW[b.id] ?? 0;
    s.track.buyFallStreak = p < b.price ? s.track.buyFallStreak + 1 : 0;
    if (s.track.buyFallStreak >= 10) g('human_indicator');
  }
  s.track.monthBuys = [];
  if (s.track.fearBuys.some((b) => (v1.priceKRW[b.id] ?? 0) >= b.price * 1.5)) g('bottom_picker');
  for (const id of ids) {
    const h = s.holdings[id]!;
    const d = src.def(id);
    const val = holdingValue(v1, id, h);
    if (h.costBasis <= 0) continue;
    if (val >= 10 * h.costBasis) g('ten_bagger');
    if (d?.kind === 'theme' && val >= 3 * h.costBasis) g('theme_hunter');
    if (m + 1 - h.firstBoughtMonth >= 36 && val > h.costBasis) g('diamond_hands');
  }
  if (net1 >= 1e8) g('hundred_million');
  if (net1 >= 1e9) g('billion_club');
  if (net1 >= 1e10) g('ten_billion');
  if (net1 >= 1e11) g('yeouido');
  if (net1 >= 1e9 && !s.track.everLeveraged) g('debt_free_rich');
  if (golden && rate >= 0.3) g('golden_hand');
  for (const sp of crashSpans) {
    if (sp.end !== m) continue;
    const before = sp.start > 0 ? s.assetHistory[sp.start - 1] ?? START_CASH : START_CASH;
    if ((s.assetHistory[m] ?? 0) >= before) g('crash_survivor');
  }
  got.push(...donationTitles(s));
  for (const id of got) extra.push({ kind: 'title', text: `새 칭호: ${titleDef(id)?.name ?? id}` });

  // ---------------------------------------------------------------- 연말
  let yearPoints = 0;
  const yearTitles: string[] = [];
  const yr = res.yearReport;
  if (yr) {
    const yrate = yr.startAssets > 0 ? yr.endAssets / yr.startAssets - 1 : 0;
    yearPoints = 1 + (yrate > 0 ? 1 : 0) + (yrate >= 0.2 ? 1 : 0) + (yrate >= 0.5 ? 1 : 0);
    s.skillPoints += yearPoints;
    addXp(s, YEAR_XP);
    if (yr.ledger.dividends >= THRESHOLDS.dividendLife && grantTitle(s, 'dividend_life')) yearTitles.push('dividend_life');
    const first = (yr.year - 2025) * 12;
    let allUp = first + 11 < s.assetHistory.length;
    for (let k = first; allUp && k <= first + 11; k++) {
      const prev = k === 0 ? START_CASH : s.assetHistory[k - 1]!;
      if (!(s.assetHistory[k]! > prev)) allUp = false;
    }
    if (allUp && grantTitle(s, 'unbeaten_year')) yearTitles.push('unbeaten_year');
  }

  // 새해가 되면 황금손 횟수 초기화
  const ny = toYearMonth(s.monthIndex).year;
  if (s.goldenHand.year !== ny) s.goldenHand = { year: ny, used: 0, active: false };

  res.log.notices.push(...extra);
  return { ...res, monthTitles: got, yearTitles, yearPoints, levelUp: s.level - levelBefore };
}

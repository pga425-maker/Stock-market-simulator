// 게임 상태: 저장 파일에 들어가는 모든 것
// 돈은 전부 "원 단위 정수"로 둔다 (소수점 오차가 쌓이지 않게)

import { GAME_VERSION } from '../version';
import { CURRENT_FLOW, type FlowVersion } from '../engine/scenario';
import { isValidSeed } from './rng';
import { LAST_MONTH_INDEX } from './calendar';

/**
 * 저장 형식 번호. 저장 구조가 바뀌면 1 올리고 save.ts의 MIGRATIONS에 변환 함수를 넣는다.
 * (아직 배포 전이라 1에서 계속 고쳐도 된다. 처음 배포한 뒤부터는 반드시 올린다)
 */
export const SAVE_FORMAT_VERSION = 1;

export const START_CASH = 10_000_000;

export const PROFILE_COLORS = [
  { name: '금색', hex: '#E8C26A' },
  { name: '빨강', hex: '#E5484D' },
  { name: '주황', hex: '#F2883A' },
  { name: '노랑', hex: '#F5D547' },
  { name: '연두', hex: '#8FD14F' },
  { name: '초록', hex: '#3FB27F' },
  { name: '하늘', hex: '#4FC3E8' },
  { name: '파랑', hex: '#4C86E0' },
  { name: '남색', hex: '#3A4FB0' },
  { name: '보라', hex: '#9B6BEF' },
  { name: '분홍', hex: '#F07AB8' },
  { name: '회색', hex: '#8892AE' },
] as const;

export const NICKNAME_MAX = 12;

export interface Profile {
  nickname: string;
  /** 닉네임 뒤 #번호 4자리 */
  tag: string;
  /** #RRGGBB */
  color: string;
}

export interface Holding {
  /** 보유 수량 (종목별 최소 단위의 정수 개수) */
  qty: number;
  /** 산 금액 합계 (원, 수수료 포함) */
  costBasis: number;
  /** 처음 산 달 (칭호 "존버의 신"용) */
  firstBoughtMonth: number;
}

export type GamePhase = 'playing' | 'finished' | 'infinite';

/** 예약 주문: 다음 달 안에 정한 가격(원)에 닿으면 체결, 못 닿으면 달 끝에 취소 */
export interface ReservedOrder {
  id: number;
  assetId: string;
  side: 'buy' | 'sell';
  /** 수량 (최소 단위 개수) */
  qty: number;
  /** 정한 가격 (원, 1주·1개·1g 기준) */
  limit: number;
  /** 빚투 배수 (사기 주문만) */
  leverage: 1 | 2 | 3;
}

/** 청약해서 배정받았지만 아직 상장 전인 공모주 */
export interface IpoAllocation {
  assetId: string;
  name: string;
  qty: number;
  /** 낸 돈 (원) */
  paid: number;
  offerPrice: number;
}

/** 올해 장부 (연말 결산 때 세금 계산에 씀). 손익은 음수일 수 있다 */
export interface YearLedger {
  year: number;
  /** 연초 총자산 (원) */
  startAssets: number;
  /** 실현 손익 (원): kr = 대주주 종목만, us = 해외 주식, coin, gold */
  realized: { kr: number; us: number; coin: number; gold: number };
  /** 낸 매매 수수료 */
  fees: number;
  /** 환전 비용 */
  fxFees: number;
  /** 증권거래세 */
  txTax: number;
  /** 받을 때 떼인 세금 (배당·이자·ETF 15.4%) */
  withheld: number;
  /** 받은 배당 (세전) */
  dividends: number;
  /** 받은 예금·채권 이자 (세전) */
  interest: number;
  /** 낸 대출 이자 */
  loanInterest: number;
  /** 올해 기부 */
  donated: number;
}

/** 연말 결산 결과 (화면에 보여 줄 것) */
export interface YearReport {
  year: number;
  startAssets: number;
  endAssets: number;
  ledger: YearLedger;
  /** 양도세 (기부 공제 전) */
  capitalGainsTax: { kr: number; us: number; coin: number; gold: number };
  donationCredit: number;
  /** 실제로 낸 양도세 */
  taxPaid: number;
}

/** 지난 달에 일어난 일 (메인 화면 알림용) */
export interface MonthNotice {
  kind: 'fill' | 'cancel' | 'dividend' | 'interest' | 'loan' | 'margin_call' | 'forced_sale' | 'split' | 'delist' | 'default' | 'ipo' | 'tax' | 'bonus' | 'title';
  text: string;
  assetId?: string;
}

export interface MonthLog {
  monthIndex: number;
  notices: MonthNotice[];
  /** 이번 달 낸 수수료·환전 비용 */
  fees: number;
  /** 이번 달 낸 세금 (거래세 + 떼인 세금 + 연말 양도세) */
  taxes: number;
  dividends: number;
  interest: number;
  loanInterest: number;
  forcedSale: boolean;
}

/** 칭호 판정에 필요한 기록 */
export interface TrackStats {
  /** 빚투를 한 번이라도 했는지 */
  everLeveraged: boolean;
  /** 평균 단가보다 싸게 더 산 종목 (물타기) */
  averagedDown: string[];
  /** 이번 달 산 종목과 산 가격 (달 끝에 오르내림 판정) */
  monthBuys: { id: string; price: number }[];
  /** 산 종목이 다음 달 말에 떨어진 연속 횟수 */
  buyFallStreak: number;
  /** 공포·탐욕 20 이하일 때 산 종목과 가격 */
  fearBuys: { id: string; price: number }[];
}

export interface GoldenHand {
  /** 사용 횟수를 센 해 */
  year: number;
  used: number;
  /** 이번 달에 켜 둠 */
  active: boolean;
}

export interface GameState {
  formatVersion: number;
  /** 이 판을 시작한 게임 버전 */
  gameVersion: string;
  /** 처음 만든 시각 (ISO 문자열) */
  createdAt: string;
  seed: number;
  /** random: 무작위 판, chosen: 시드 번호를 직접 넣은 판 */
  seedMode: 'random' | 'chosen';
  profile: Profile;
  /** 지금 달. 0 = 2025년 1월 */
  monthIndex: number;
  phase: GamePhase;
  /** 현금 (원) */
  cash: number;
  /** 정기예금 (원). 달마다 이자 */
  deposit: number;
  /** 빚투 대출 잔액 (원) */
  loan: number;
  /** 담보 비율이 기준 아래로 떨어진 날(YYYYMMDD)과 그 뒤 지난 거래일 수. 괜찮으면 null */
  marginShort: { since: string; days: number } | null;
  holdings: Record<string, Holding>;
  orders: ReservedOrder[];
  nextOrderId: number;
  ipo: IpoAllocation[];
  /** 지난 연말 기준 대주주인 국내 종목 (올해 그 종목 차익에 양도세) */
  bigHolders: string[];
  ledger: YearLedger;
  lastYearReport: YearReport | null;
  yearReports: YearReport[];
  lastMonth: MonthLog | null;
  /** 이번 달(다음 달로 누르기 전)에 직접 매매하며 낸 수수료·세금. 달을 넘기면 MonthLog로 옮김 */
  turnCosts: { fees: number; taxes: number };
  /** 누적 기부액 (원) */
  donatedTotal: number;
  /** 달마다 월말 총자산 (원). [0]은 2025년 1월 말 */
  assetHistory: number[];
  xp: number;
  level: number;
  skillPoints: number;
  /** 스킬 id → 찍은 횟수 */
  skills: Record<string, number>;
  /** 받은 칭호 id */
  titles: string[];
  /** 대표 칭호 id */
  featuredTitle: string | null;
  /** 최종 결산 기록을 올릴 때 쓰는 문서 번호. 결산 때 한 번 정해지고, 있으면 이미 올리기 대기열에 넣었다는 뜻 */
  recordId?: string;
  /** 주가 흐름 버전 (scenario.ts의 FlowVersion). 없으면 1: 흐름을 늘리기 전에 시작한 판 */
  flow?: FlowVersion;
  /** 관리자 명령 중 이미 적용한 번호 (최근 50개, 두 번 적용하지 않으려고) */
  appliedCommands?: string[];
  goldenHand: GoldenHand;
  track: TrackStats;
}

export interface NewGameOptions {
  nickname: string;
  tag: string;
  color: string;
  seed: number;
  seedMode: 'random' | 'chosen';
  now?: Date;
}

export function createNewGame(opts: NewGameOptions): GameState {
  const state: GameState = {
    formatVersion: SAVE_FORMAT_VERSION,
    gameVersion: GAME_VERSION,
    createdAt: (opts.now ?? new Date()).toISOString(),
    seed: opts.seed,
    seedMode: opts.seedMode,
    flow: CURRENT_FLOW,
    profile: { nickname: opts.nickname.trim(), tag: opts.tag, color: opts.color.toUpperCase() },
    monthIndex: 0,
    phase: 'playing',
    cash: START_CASH,
    deposit: 0,
    loan: 0,
    marginShort: null,
    turnCosts: { fees: 0, taxes: 0 },
    holdings: {},
    orders: [],
    nextOrderId: 1,
    ipo: [],
    bigHolders: [],
    ledger: newLedger(2025, START_CASH),
    lastYearReport: null,
    yearReports: [],
    lastMonth: null,
    donatedTotal: 0,
    assetHistory: [],
    xp: 0,
    level: 1,
    skillPoints: 0,
    skills: {},
    titles: [],
    featuredTitle: null,
    goldenHand: { year: 2025, used: 0, active: false },
    track: newTrack(),
  };
  const problems = validateState(state);
  if (problems.length > 0) throw new Error(`새 게임 값이 잘못됨: ${problems.join(', ')}`);
  return state;
}

export function newTrack(): TrackStats {
  return { everLeveraged: false, averagedDown: [], monthBuys: [], buyFallStreak: 0, fearBuys: [] };
}

export function newLedger(year: number, startAssets: number): YearLedger {
  return {
    year, startAssets, realized: { kr: 0, us: 0, coin: 0, gold: 0 },
    fees: 0, fxFees: 0, txTax: 0, withheld: 0, dividends: 0, interest: 0, loanInterest: 0, donated: 0,
  };
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isNonNegInt = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

export function isValidNickname(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  const t = s.trim();
  return t.length >= 1 && [...t].length <= NICKNAME_MAX && t === s && !/[\u0000-\u001f<>]/.test(t);
}

/**
 * 상태에 이상한 값(NaN, 음수 현금, 음수 수량 등)이 있는지 검사.
 * 문제가 없으면 빈 배열
 */
export function validateState(s: unknown): string[] {
  const p: string[] = [];
  if (!isObj(s)) return ['상태가 객체가 아님'];
  if (s.formatVersion !== SAVE_FORMAT_VERSION) p.push('저장 형식 번호가 다름');
  if (typeof s.gameVersion !== 'string') p.push('gameVersion');
  if (typeof s.createdAt !== 'string' || Number.isNaN(Date.parse(s.createdAt))) p.push('createdAt');
  if (!isValidSeed(s.seed)) p.push('seed');
  if (s.seedMode !== 'random' && s.seedMode !== 'chosen') p.push('seedMode');

  const prof = s.profile;
  if (!isObj(prof)) p.push('profile');
  else {
    if (!isValidNickname(prof.nickname)) p.push('nickname');
    if (typeof prof.tag !== 'string' || !/^\d{4}$/.test(prof.tag)) p.push('tag');
    if (typeof prof.color !== 'string' || !/^#[0-9A-F]{6}$/.test(prof.color)) p.push('color');
  }

  if (!isNonNegInt(s.monthIndex)) p.push('monthIndex');
  if (s.phase !== 'playing' && s.phase !== 'finished' && s.phase !== 'infinite') p.push('phase');
  else if (s.phase === 'playing' && isNonNegInt(s.monthIndex) && s.monthIndex > LAST_MONTH_INDEX)
    p.push('끝난 뒤인데 playing');

  if (!isNonNegInt(s.cash)) p.push('cash (음수거나 정수가 아님)');
  if (!isNonNegInt(s.deposit)) p.push('deposit');
  if (!isNonNegInt(s.loan)) p.push('loan');
  if (s.marginShort !== null && (!isObj(s.marginShort) || typeof s.marginShort.since !== 'string' || !isNonNegInt(s.marginShort.days)))
    p.push('marginShort');
  if (!isObj(s.turnCosts) || !isNonNegInt(s.turnCosts.fees) || !isNonNegInt(s.turnCosts.taxes)) p.push('turnCosts');
  if (!Array.isArray(s.orders)) p.push('orders');
  else for (const o of s.orders) {
    if (!isObj(o) || !isNonNegInt(o.id) || typeof o.assetId !== 'string' || (o.side !== 'buy' && o.side !== 'sell')
      || !isNonNegInt(o.qty) || o.qty === 0 || !isNonNegInt(o.limit) || o.limit === 0 || ![1, 2, 3].includes(o.leverage as number))
      p.push('order');
  }
  if (!isNonNegInt(s.nextOrderId)) p.push('nextOrderId');
  if (!Array.isArray(s.ipo) || !s.ipo.every((a) => isObj(a) && typeof a.assetId === 'string' && isNonNegInt(a.qty) && isNonNegInt(a.paid)))
    p.push('ipo');
  if (!Array.isArray(s.bigHolders) || !s.bigHolders.every((x) => typeof x === 'string')) p.push('bigHolders');
  if (!isLedger(s.ledger)) p.push('ledger');
  if (!Array.isArray(s.yearReports)) p.push('yearReports');
  if (!isNonNegInt(s.donatedTotal)) p.push('donatedTotal');

  if (!isObj(s.holdings)) p.push('holdings');
  else {
    for (const [id, h] of Object.entries(s.holdings)) {
      if (!isObj(h) || !isNonNegInt(h.qty) || h.qty === 0 || !isNonNegInt(h.costBasis) || !isNonNegInt(h.firstBoughtMonth))
        p.push(`holding ${id}`);
    }
  }

  if (!Array.isArray(s.assetHistory) || !s.assetHistory.every(isNonNegInt)) p.push('assetHistory');
  if (!isNonNegInt(s.xp)) p.push('xp');
  if (!isNonNegInt(s.level) || s.level < 1) p.push('level');
  if (!isNonNegInt(s.skillPoints)) p.push('skillPoints');
  if (!isObj(s.skills) || !Object.values(s.skills).every(isNonNegInt)) p.push('skills');
  if (!Array.isArray(s.titles) || !s.titles.every((t) => typeof t === 'string')) p.push('titles');
  if (s.featuredTitle !== null && typeof s.featuredTitle !== 'string') p.push('featuredTitle');
  if (s.recordId !== undefined && (typeof s.recordId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(s.recordId))) p.push('recordId');
  if (s.appliedCommands !== undefined && (!Array.isArray(s.appliedCommands) || s.appliedCommands.length > 50 || !s.appliedCommands.every((x) => typeof x === 'string' && x.length <= 64))) p.push('appliedCommands');
  if (s.flow !== undefined && s.flow !== 1 && s.flow !== 2) p.push('flow');
  const g = s.goldenHand;
  if (!isObj(g) || !isNonNegInt(g.year) || !isNonNegInt(g.used) || typeof g.active !== 'boolean') p.push('goldenHand');
  const t = s.track;
  if (!isObj(t) || typeof t.everLeveraged !== 'boolean' || !Array.isArray(t.averagedDown) || !Array.isArray(t.monthBuys)
    || !isNonNegInt(t.buyFallStreak) || !Array.isArray(t.fearBuys)) p.push('track');
  return p;
}

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);

function isLedger(l: unknown): boolean {
  if (!isObj(l) || !isNonNegInt(l.year) || !isNonNegInt(l.startAssets) || !isObj(l.realized)) return false;
  const r = l.realized;
  if (![r.kr, r.us, r.coin, r.gold].every(isInt)) return false;
  return [l.fees, l.fxFees, l.txTax, l.withheld, l.dividends, l.interest, l.loanInterest, l.donated].every(isNonNegInt);
}

/**
 * 관리자가 보낸 돈 넣기·빼기 적용. 현금은 0 밑으로 내려가지 않는다.
 * 실제로 바뀐 금액을 돌려준다. 이미 적용한 번호면 null
 */
export function applyAdminMoney(s: GameState, commandId: string, amount: number): number | null {
  const done = s.appliedCommands ?? [];
  if (done.includes(commandId)) return null;
  const before = s.cash;
  s.cash = Math.max(0, s.cash + Math.round(amount));
  s.appliedCommands = [...done, commandId].slice(-50);
  return s.cash - before;
}

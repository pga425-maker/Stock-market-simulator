// 게임 상태: 저장 파일에 들어가는 모든 것
// 돈은 전부 "원 단위 정수"로 둔다 (소수점 오차가 쌓이지 않게)

import { GAME_VERSION } from '../version';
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
  holdings: Record<string, Holding>;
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
    profile: { nickname: opts.nickname.trim(), tag: opts.tag, color: opts.color.toUpperCase() },
    monthIndex: 0,
    phase: 'playing',
    cash: START_CASH,
    holdings: {},
    donatedTotal: 0,
    assetHistory: [],
    xp: 0,
    level: 1,
    skillPoints: 0,
    skills: {},
    titles: [],
    featuredTitle: null,
  };
  const problems = validateState(state);
  if (problems.length > 0) throw new Error(`새 게임 값이 잘못됨: ${problems.join(', ')}`);
  return state;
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
  return p;
}

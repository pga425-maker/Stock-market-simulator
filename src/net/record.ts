// 최종 결산 기록 만들기와 올리기 대기열 (인터넷이 끊겨도 기기에 보관했다가 다음에 다시 올림)
// Firebase와 상관없는 부분만 여기 둔다. 실제로 올리는 건 upload.ts

import { START_CASH, type GameState } from '../core/state';
import { GAME_VERSION } from '../version';

/** Firestore records 컬렉션에 올리는 내용 (올린 시간 createdAt은 올릴 때 서버 시간으로 붙인다) */
export interface GameRecord {
  nickname: string;
  tag: string;
  color: string;
  /** 대표 칭호 id. 없으면 빈 문자열 */
  featuredTitle: string;
  /** 받은 칭호 id 목록 */
  titles: string[];
  /** 최종 자산 (원, 정수) */
  finalAssets: number;
  /** 수익률 (0.5 = +50%) */
  returnRate: number;
  /** 기부 총액 (원, 정수) */
  donated: number;
  seed: number;
  /** 줄기 종류 A·B·C */
  track: string;
  version: string;
  /** 올린 사람의 계정 번호 (Firebase가 만든 무작위 값. 이메일이 아님) */
  uid: string;
}

export interface QueueItem {
  id: string;
  data: GameRecord;
  /** 권한 거절을 받은 횟수 (규칙이 아직 안 올라갔을 때 등) */
  denied: number;
}

export const QUEUE_KEY = 'msim.uploadQueue.v1';
/** 권한 거절이 이만큼 쌓이면 포기한다 (값이 잘못된 기록이 영원히 남지 않게) */
export const MAX_DENIED = 30;

/** 최종 결산 기록 만들기 */
export function buildRecord(s: GameState, track: string, finalAssets: number, uid: string): GameRecord {
  const fa = Math.max(0, Math.round(finalAssets));
  return {
    nickname: s.profile.nickname,
    tag: s.profile.tag,
    color: s.profile.color,
    featuredTitle: s.featuredTitle ?? '',
    titles: s.titles.slice(0, 100),
    finalAssets: fa,
    returnRate: Math.round((fa / START_CASH - 1) * 10000) / 10000,
    donated: s.donatedTotal,
    seed: s.seed,
    track,
    version: GAME_VERSION,
    uid,
  };
}

/** 문서 번호 만들기 (시드-번호-무작위 8자리). 게임 진행과 상관없는 값이라 브라우저 난수를 쓴다 */
export function newRecordId(s: GameState): string {
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  const r = Array.from(b, (x) => x.toString(36).padStart(2, '0')).join('').slice(0, 10);
  return `${s.seed}-${s.profile.tag}-${r}`;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function isItem(x: unknown): x is QueueItem {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  return typeof o.id === 'string' && typeof o.denied === 'number' && !!o.data && typeof o.data === 'object';
}

export function readQueue(st: Store | null): QueueItem[] {
  if (!st) return [];
  try {
    const v: unknown = JSON.parse(st.getItem(QUEUE_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter(isItem) : [];
  } catch {
    return [];
  }
}

export function writeQueue(st: Store | null, q: QueueItem[]): void {
  if (!st) return;
  try {
    st.setItem(QUEUE_KEY, JSON.stringify(q));
  } catch {
    /* 저장 공간이 막혀 있으면 이번 접속 동안만 기억 */
  }
}

/** 대기열에 넣기 (같은 번호가 이미 있으면 그대로) */
export function enqueue(q: QueueItem[], id: string, data: GameRecord): QueueItem[] {
  if (q.some((x) => x.id === id)) return q;
  return [...q, { id, data, denied: 0 }];
}

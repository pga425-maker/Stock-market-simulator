// 순위표: records 컬렉션에서 높은 기록부터 읽고, 한 사람당 가장 좋은 기록 하나만 남긴다
// 기록은 누구나 올릴 수 있는 값이라 모양이 이상한 문서는 버린다

import { PRACTICE } from '../practice';
import { firestore, withTimeout } from './firebase';
import { RECORDS } from './upload';

export type RankBy = 'assets' | 'donated';

export interface RankEntry {
  id: string;
  /** 로그인 기능 전에 올라간 기록은 빈 문자열 */
  uid: string;
  nickname: string;
  tag: string;
  color: string;
  featuredTitle: string;
  finalAssets: number;
  returnRate: number;
  donated: number;
}

/** 한 번에 읽는 기록 수 (읽은 문서 수만큼 무료 요금제 읽기 횟수가 든다) */
export const RANK_READ_LIMIT = 200;
/** 이 시간 안에 다시 열면 새로 읽지 않는다 */
export const RANK_CACHE_MS = 2 * 60_000;

export function parseRecord(id: string, d: Record<string, unknown>): RankEntry | null {
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const finalAssets = num(d.finalAssets);
  const returnRate = num(d.returnRate);
  const donated = num(d.donated);
  const nickname = str(d.nickname);
  if (finalAssets === null || returnRate === null || donated === null || !nickname) return null;
  const color = str(d.color);
  return {
    id, uid: str(d.uid), nickname, tag: str(d.tag),
    color: /^#[0-9A-Fa-f]{6}$/.test(color) ? color : '#8892AE',
    featuredTitle: str(d.featuredTitle), finalAssets, returnRate, donated,
  };
}

/** 한 사람(계정)당 하나만 남기고 높은 순서로. 기부왕순에는 기부한 적 있는 기록만 */
export function rankList(list: RankEntry[], by: RankBy): RankEntry[] {
  const value = (e: RankEntry) => (by === 'assets' ? e.finalAssets : e.donated);
  const other = (e: RankEntry) => (by === 'assets' ? e.donated : e.finalAssets);
  const sorted = list
    .filter((e) => by === 'assets' || e.donated > 0)
    .sort((a, b) => value(b) - value(a) || other(b) - other(a) || a.id.localeCompare(b.id));
  const seen = new Set<string>();
  return sorted.filter((e) => {
    const who = e.uid || `${e.nickname}#${e.tag}`;
    if (seen.has(who)) return false;
    seen.add(who);
    return true;
  });
}

const cache = new Map<RankBy, { at: number; list: RankEntry[] }>();

/** 내 기록을 올리거나 관리자가 지운 뒤에 부른다 */
export function clearRankingCache(): void {
  cache.clear();
}

export async function loadRanking(by: RankBy): Promise<RankEntry[]> {
  if (PRACTICE) return [];
  const hit = cache.get(by);
  if (hit && Date.now() - hit.at < RANK_CACHE_MS) return hit.list;
  const fs = await withTimeout(firestore(), 20_000);
  const q = fs.query(fs.collection(fs.db, RECORDS), fs.orderBy(by === 'assets' ? 'finalAssets' : 'donated', 'desc'), fs.limit(RANK_READ_LIMIT));
  const snap = await withTimeout(fs.getDocs(q), 15_000);
  const all = snap.docs.map((d) => parseRecord(d.id, d.data())).filter((e): e is RankEntry => e !== null);
  const list = rankList(all, by);
  cache.set(by, { at: Date.now(), list });
  return list;
}

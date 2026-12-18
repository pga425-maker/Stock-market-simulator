// 저장·불러오기 (브라우저 localStorage. 계정 저장은 net/sync.ts가 이걸 쓰고 Firestore에도 올린다)
// - 저장할 때 바로 전 저장을 예비 칸에 남겨 둔다. 본 저장이 깨지면 예비 칸에서 불러온다
// - 저장 형식 번호가 옛날 것이면 MIGRATIONS로 한 칸씩 올려서 불러온다

import { SAVE_FORMAT_VERSION, validateState, type GameState } from './state';

/** 계정 없이 하던 때의 저장 칸 (첫 로그인 때 계정으로 옮길 수 있게 남겨 둔다) */
export const SAVE_KEY = 'mojusik.save';
export const BACKUP_KEY = 'mojusik.save.prev';

/** 계정마다 따로 쓰는 저장 칸 */
export const slotKey = (uid: string) => `${SAVE_KEY}.u.${uid}`;
const backupOf = (key: string) => `${key}.prev`;

/** localStorage와 같은 모양. 시험할 때는 메모리용으로 바꿔 끼운다 */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface SaveFile {
  formatVersion: number;
  savedAt: string;
  state: unknown;
}

type Migration = (oldState: Record<string, unknown>) => Record<string, unknown>;

/**
 * MIGRATIONS[n] = 형식 n을 n+1로 바꾸는 함수.
 * 예: 형식 2를 만들 때 MIGRATIONS[1] = (s) => ({ ...s, 새필드: 기본값, formatVersion: 2 })
 */
export const MIGRATIONS: Record<number, Migration> = {};

export function migrate(
  state: Record<string, unknown>,
  migrations: Record<number, Migration> = MIGRATIONS,
  target: number = SAVE_FORMAT_VERSION,
): Record<string, unknown> {
  let cur = state;
  let v = typeof cur.formatVersion === 'number' ? cur.formatVersion : 0;
  if (v > target) throw new Error(`더 새 게임 버전에서 만든 저장 (형식 ${v})`);
  while (v < target) {
    const m = migrations[v];
    if (!m) throw new Error(`형식 ${v} → ${v + 1} 변환 함수가 없음`);
    cur = m(cur);
    v += 1;
    cur = { ...cur, formatVersion: v };
  }
  return cur;
}

export function serialize(state: GameState, now: Date = new Date()): string {
  const file: SaveFile = { formatVersion: state.formatVersion, savedAt: now.toISOString(), state };
  return JSON.stringify(file);
}

export type LoadResult =
  | { ok: true; state: GameState; fromBackup: boolean }
  | { ok: false; reason: 'empty' | 'broken'; detail?: string };

/** 저장 글을 게임 상태로 바꾼다. 깨졌거나 값이 이상하면 오류를 던진다 */
export function parseSave(raw: string): GameState {
  const file = JSON.parse(raw) as SaveFile;
  if (typeof file !== 'object' || file === null || typeof file.state !== 'object' || file.state === null)
    throw new Error('저장 파일 모양이 아님');
  const migrated = migrate(file.state as Record<string, unknown>);
  const problems = validateState(migrated);
  if (problems.length > 0) throw new Error(`잘못된 값: ${problems.join(', ')}`);
  return migrated as unknown as GameState;
}

/** 저장하고 저장한 글을 돌려준다 */
export function saveGame(storage: KeyValueStorage, state: GameState, now?: Date, key = SAVE_KEY): string {
  const problems = validateState(state);
  if (problems.length > 0) throw new Error(`잘못된 상태는 저장하지 않음: ${problems.join(', ')}`);
  const prev = storage.getItem(key);
  if (prev !== null) storage.setItem(backupOf(key), prev);
  const text = serialize(state, now);
  storage.setItem(key, text);
  return text;
}

export function loadGame(storage: KeyValueStorage, key = SAVE_KEY): LoadResult {
  const main = storage.getItem(key);
  const backup = storage.getItem(backupOf(key));
  if (main === null && backup === null) return { ok: false, reason: 'empty' };
  let detail = '';
  if (main !== null) {
    try {
      return { ok: true, state: parseSave(main), fromBackup: false };
    } catch (e) {
      detail = String(e);
    }
  }
  if (backup !== null) {
    try {
      return { ok: true, state: parseSave(backup), fromBackup: true };
    } catch (e) {
      detail += ` / 예비: ${String(e)}`;
    }
  }
  return { ok: false, reason: 'broken', detail };
}

export function deleteSave(storage: KeyValueStorage, key = SAVE_KEY): void {
  storage.removeItem(key);
  storage.removeItem(backupOf(key));
}

/** 브라우저 저장소. 막혀 있으면(사생활 보호 모드 등) null */
export function browserStorage(): KeyValueStorage | null {
  try {
    const s = globalThis.localStorage;
    const k = '__mojusik_test__';
    s.setItem(k, '1');
    s.removeItem(k);
    return s;
  } catch {
    return null;
  }
}

export class MemoryStorage implements KeyValueStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

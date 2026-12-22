// 판 저장을 계정(Firestore saves/{uid})에 올리고 불러온다.
// - 저장은 늘 이 기기에 먼저 하고, 잠깐 모았다가 계정에 올린다 (인터넷이 끊겨도 게임은 계속됨)
// - 계정에 올린 저장 시각을 기기에 적어 둔다. 기기 저장이 그보다 새것이면 아직 못 올린 것

import { deleteSave, loadGame, parseSave, saveGame, slotKey, type KeyValueStorage } from '../core/save';
import type { GameState } from '../core/state';
import { PRACTICE } from '../practice';
import { errCode, firestore, withTimeout } from './firebase';

export const SAVES = 'saves';
const syncedKey = (uid: string) => `mojusik.synced.${uid}`;
/** 마지막 저장 뒤 이만큼 지나면 계정에 올린다 */
const PUSH_DELAY = 2500;

function savedAtOf(text: string | null): string | null {
  if (!text) return null;
  try {
    const v = (JSON.parse(text) as { savedAt?: unknown }).savedAt;
    return typeof v === 'string' ? v : null;
  } catch {
    return null;
  }
}

export type CloudLoad =
  | { kind: 'found'; state: GameState }
  | { kind: 'none' }
  | { kind: 'broken'; detail: string }
  | { kind: 'error'; code: string };

/** 계정에 저장된 판 불러오기 */
export async function loadCloud(uid: string): Promise<CloudLoad> {
  if (PRACTICE) return { kind: 'none' };
  try {
    const fs = await withTimeout(firestore(), 20_000);
    const snap = await withTimeout(fs.getDoc(fs.doc(fs.db, SAVES, uid)), 15_000);
    if (!snap.exists()) return { kind: 'none' };
    const text = snap.get('state') as unknown;
    if (typeof text !== 'string') return { kind: 'broken', detail: 'state 없음' };
    try {
      return { kind: 'found', state: parseSave(text) };
    } catch (e) {
      return { kind: 'broken', detail: String(e) };
    }
  } catch (e) {
    return { kind: 'error', code: errCode(e) || 'unknown' };
  }
}

export type LocalLoad = { state: GameState; unsynced: boolean } | null;

/** 이 기기에 있는 이 계정의 저장. unsynced = 계정에 아직 못 올린 변경이 있음 */
export function loadLocal(storage: KeyValueStorage | null, uid: string): LocalLoad {
  if (!storage) return null;
  const r = loadGame(storage, slotKey(uid));
  if (!r.ok) return null;
  const at = savedAtOf(storage.getItem(slotKey(uid)));
  return { state: r.state, unsynced: r.fromBackup || at === null || at !== storage.getItem(syncedKey(uid)) };
}

/** 계정에서 받은 판을 기기에 그대로 적어 두기 (올린 것으로 표시) */
export function storeFromCloud(storage: KeyValueStorage | null, uid: string, state: GameState): void {
  if (!storage) return;
  try {
    const text = saveGame(storage, state, undefined, slotKey(uid));
    storage.setItem(syncedKey(uid), savedAtOf(text) ?? '');
  } catch {
    /* 기기 저장이 막혀도 게임은 계정 저장으로 계속 */
  }
}

/** 로그아웃할 때 이 기기에서 그 계정 저장 지우기 */
export function forgetLocal(storage: KeyValueStorage | null, uid: string): void {
  if (!storage) return;
  deleteSave(storage, slotKey(uid));
  storage.removeItem(syncedKey(uid));
}

/** 계정에 있는 판 지우기 (새 판 시작). 실패해도 새 판을 저장하면 덮어써진다 */
export async function deleteCloud(uid: string): Promise<void> {
  if (PRACTICE) return;
  try {
    const fs = await withTimeout(firestore(), 20_000);
    await withTimeout(fs.deleteDoc(fs.doc(fs.db, SAVES, uid)), 15_000);
  } catch {
    /* 인터넷이 끊겼으면 다음 저장 때 새 판으로 덮어써짐 */
  }
}

export type CloudStatus = 'saved' | 'saving' | 'offline' | 'denied';

export class SaveSync {
  status: CloudStatus = 'saved';
  private pending: { text: string; meta: Record<string, unknown> } | null = null;
  private timer = 0;
  private pushing: Promise<void> | null = null;
  private onOnline = () => this.schedule(0);
  private onHide = () => {
    if (document.visibilityState === 'hidden') void this.flush();
  };

  constructor(
    private storage: KeyValueStorage | null,
    readonly uid: string,
    private onStatus: (s: CloudStatus) => void = () => {},
  ) {
    window.addEventListener('online', this.onOnline);
    document.addEventListener('visibilitychange', this.onHide);
  }

  /** 게임을 바꿀 때마다 부른다. 기기에 바로 저장하고 계정에는 잠시 뒤 올린다. 기기 저장 실패면 false */
  save(state: GameState): boolean {
    let ok = true;
    let text: string;
    if (this.storage) {
      try {
        text = saveGame(this.storage, state, undefined, slotKey(this.uid));
      } catch {
        ok = false;
        text = JSON.stringify({ formatVersion: state.formatVersion, savedAt: new Date().toISOString(), state });
      }
    } else {
      text = JSON.stringify({ formatVersion: state.formatVersion, savedAt: new Date().toISOString(), state });
    }
    this.pending = {
      text,
      meta: {
        formatVersion: state.formatVersion,
        nickname: state.profile.nickname,
        tag: state.profile.tag,
        monthIndex: state.monthIndex,
        phase: state.phase,
      },
    };
    this.schedule(PUSH_DELAY);
    return ok;
  }

  private setStatus(s: CloudStatus): void {
    if (this.status === s) return;
    this.status = s;
    this.onStatus(s);
  }

  private schedule(ms: number): void {
    if (!this.pending) return;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.push(), ms);
  }

  private push(): Promise<void> {
    if (PRACTICE) {
      this.pending = null;
      return Promise.resolve();
    }
    this.pushing ??= (async () => {
      const item = this.pending;
      if (!item) return;
      this.setStatus('saving');
      try {
        const fs = await withTimeout(firestore(), 20_000);
        await withTimeout(
          fs.setDoc(fs.doc(fs.db, SAVES, this.uid), { state: item.text, ...item.meta, savedAt: fs.serverTimestamp() }),
          15_000,
        );
        try {
          this.storage?.setItem(syncedKey(this.uid), savedAtOf(item.text) ?? '');
        } catch {
          /* 표시를 못 남겨도 다음에 한 번 더 올릴 뿐 */
        }
        if (this.pending === item) this.pending = null;
        this.setStatus(this.pending ? 'saving' : 'saved');
      } catch (e) {
        this.setStatus(errCode(e) === 'permission-denied' ? 'denied' : 'offline');
      }
    })().finally(() => {
      this.pushing = null;
      if (this.pending && this.status === 'saving') this.schedule(0);
    });
    return this.pushing;
  }

  /** 못 올린 것을 지금 올려 본다. 다 올렸으면 true */
  async flush(): Promise<boolean> {
    clearTimeout(this.timer);
    if (this.pushing) await this.pushing;
    if (this.pending) await this.push();
    return this.pending === null;
  }

  get hasPending(): boolean {
    return this.pending !== null;
  }

  /** 새 판을 시작할 때: 못 올린 옛 판은 버린다 */
  async discard(): Promise<void> {
    this.pending = null;
    this.stop();
    if (this.pushing) await this.pushing.catch(() => undefined);
  }

  stop(): void {
    clearTimeout(this.timer);
    window.removeEventListener('online', this.onOnline);
    document.removeEventListener('visibilitychange', this.onHide);
  }
}

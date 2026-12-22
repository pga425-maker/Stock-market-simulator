// 최종 결산 기록을 Firebase Firestore(records 컬렉션)에 올린다.
// 로그인한 계정의 기록만 올린다 (다른 계정으로 바뀌면 그 계정 기록은 기다림)

import { PRACTICE } from '../practice';
import { errCode, firebaseAuth, firestore, withTimeout } from './firebase';
import { enqueue, MAX_DENIED, readQueue, writeQueue, type GameRecord, type QueueItem } from './record';

export const RECORDS = 'records';

function storage(): Storage | null {
  // 연습판은 진짜 게임의 올리기 대기열을 읽지도 쓰지도 않는다
  if (PRACTICE) return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** 저장 공간이 막혔을 때 쓰는 이번 접속용 대기열 */
let memQueue: QueueItem[] = [];
const load = () => (storage() ? readQueue(storage()) : memQueue);
const store = (q: QueueItem[]) => {
  if (storage()) writeQueue(storage(), q);
  else memQueue = q;
};

export type FlushResult = { sent: number; left: number; offline: boolean };

let flushing: Promise<FlushResult> | null = null;

/** 대기열에 있는 기록을 모두 올려 본다. 실패한 건 남겨 두고 다음에 다시 */
export function flushQueue(): Promise<FlushResult> {
  flushing ??= (async () => {
    let sent = 0;
    let offline = false;
    try {
      if (!load().length) return { sent: 0, left: 0, offline: false };
      const uid = (await withTimeout(firebaseAuth(), 20_000)).auth.currentUser?.uid;
      if (!uid) return { sent: 0, left: load().length, offline: false };
      const fs = await withTimeout(firestore(), 20_000);
      for (const item of load()) {
        // 로그인 기능이 생기기 전에 넣어 둔 기록에는 계정 번호가 없어서 지금 계정 것으로 올린다
        if (!item.data.uid) item.data = { ...item.data, uid };
        if (item.data.uid !== uid) continue;
        const ref = fs.doc(fs.db, RECORDS, item.id);
        let done = false;
        let denied = false;
        try {
          await withTimeout(fs.setDoc(ref, { ...item.data, createdAt: fs.serverTimestamp() }), 15_000);
          done = true;
        } catch (e) {
          if (errCode(e) === 'permission-denied') {
            // 이미 올라간 기록을 다시 올리면(수정으로 봄) 거절된다. 그럴 땐 올라가 있는지 확인
            try {
              const snap = await withTimeout(fs.getDoc(ref), 15_000);
              done = snap.exists();
            } catch {
              /* 읽기도 막혀 있으면 규칙이 아직 없는 것. 다음에 다시 */
            }
            denied = !done;
          } else {
            offline = true;
          }
        }
        const q = load();
        if (done) {
          sent++;
          store(q.filter((x) => x.id !== item.id));
        } else if (denied) {
          const n = item.denied + 1;
          store(n >= MAX_DENIED ? q.filter((x) => x.id !== item.id) : q.map((x) => (x.id === item.id ? { ...x, denied: n } : x)));
        }
        if (offline) break;
      }
    } catch {
      offline = true;
    }
    return { sent, left: load().length, offline };
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

/** 기록을 대기열에 넣고 바로 올려 본다 */
export function queueRecord(id: string, data: GameRecord): Promise<FlushResult> {
  if (PRACTICE) return Promise.resolve({ sent: 0, left: 0, offline: false });
  store(enqueue(load(), id, data));
  return flushQueue();
}

export const pendingCount = () => load().length;
export const pendingIds = () => load().map((x) => x.id);

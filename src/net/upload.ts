// 최종 결산 기록을 Firebase Firestore(records 컬렉션)에 올린다.
// Firebase 코드는 결산 때나 대기열이 있을 때만 불러온다 (게임 첫 화면을 무겁게 하지 않으려고)

import { enqueue, MAX_DENIED, readQueue, writeQueue, type GameRecord, type QueueItem } from './record';

export const RECORDS = 'records';

// Firebase 웹 설정 (docs/FIREBASE_CONFIG.js와 같은 값, 공개 정보)
const firebaseConfig = {
  apiKey: 'AIzaSyAR0RTR9guIFwGT_6YEbKrotG1efx3UBO8',
  authDomain: 'stock-market-simulator-63e9f.firebaseapp.com',
  projectId: 'stock-market-simulator-63e9f',
  storageBucket: 'stock-market-simulator-63e9f.firebasestorage.app',
  messagingSenderId: '95426265082',
  appId: '1:95426265082:web:43499bb5b69592e4a12e43',
};

function storage(): Storage | null {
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

let dbPromise: Promise<typeof import('firebase/firestore/lite') & { db: import('firebase/firestore/lite').Firestore }> | null = null;
function firestore() {
  dbPromise ??= (async () => {
    const [{ initializeApp }, fs] = await Promise.all([import('firebase/app'), import('firebase/firestore/lite')]);
    const app = initializeApp(firebaseConfig);
    return { ...fs, db: fs.getFirestore(app) };
  })();
  return dbPromise;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((ok, no) => {
    const t = setTimeout(() => no(Object.assign(new Error('timeout'), { code: 'timeout' })), ms);
    p.then((v) => { clearTimeout(t); ok(v); }, (e: unknown) => { clearTimeout(t); no(e); });
  });
}

export type FlushResult = { sent: number; left: number; offline: boolean };

let flushing: Promise<FlushResult> | null = null;

/** 대기열에 있는 기록을 모두 올려 본다. 실패한 건 남겨 두고 다음에 다시 */
export function flushQueue(): Promise<FlushResult> {
  flushing ??= (async () => {
    let sent = 0;
    let offline = false;
    try {
      if (!load().length) return { sent: 0, left: 0, offline: false };
      const fs = await withTimeout(firestore(), 20_000);
      for (const item of load()) {
        const ref = fs.doc(fs.db, RECORDS, item.id);
        let done = false;
        let denied = false;
        try {
          await withTimeout(fs.setDoc(ref, { ...item.data, createdAt: fs.serverTimestamp() }), 15_000);
          done = true;
        } catch (e) {
          const code = (e as { code?: string }).code;
          if (code === 'permission-denied') {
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
      dbPromise = null;
    }
    return { sent, left: load().length, offline };
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

/** 기록을 대기열에 넣고 바로 올려 본다 */
export function queueRecord(id: string, data: GameRecord): Promise<FlushResult> {
  store(enqueue(load(), id, data));
  return flushQueue();
}

export const pendingCount = () => load().length;
export const pendingIds = () => load().map((x) => x.id);

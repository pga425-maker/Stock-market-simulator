// Firebase 앱 하나를 만들어 로그인(Auth)과 Firestore가 같이 쓴다.
// 같은 앱을 써야 Firestore 요청에 로그인 정보가 붙는다.
// Firebase 코드는 처음 쓸 때 불러온다 (게임 파일을 처음부터 무겁게 하지 않으려고)

import { PRACTICE } from '../practice';
import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore/lite';

// Firebase 웹 설정 (docs/FIREBASE_CONFIG.js와 같은 값, 공개 정보)
const firebaseConfig = {
  apiKey: 'AIzaSyAR0RTR9guIFwGT_6YEbKrotG1efx3UBO8',
  authDomain: 'stock-market-simulator-63e9f.firebaseapp.com',
  projectId: 'stock-market-simulator-63e9f',
  storageBucket: 'stock-market-simulator-63e9f.firebasestorage.app',
  messagingSenderId: '95426265082',
  appId: '1:95426265082:web:43499bb5b69592e4a12e43',
};

/** 개발할 때만: VITE_FIREBASE_EMULATOR=1 로 빌드하면 내 컴퓨터의 가짜 Firebase에 붙는다 */
const EMULATOR = import.meta.env.VITE_FIREBASE_EMULATOR === '1';

type AuthMod = typeof import('firebase/auth');
type FsMod = typeof import('firebase/firestore/lite');

let authPromise: Promise<AuthMod & { auth: Auth }> | null = null;
let fsPromise: Promise<FsMod & { db: Firestore }> | null = null;
let appPromise: Promise<import('firebase/app').FirebaseApp> | null = null;

function app() {
  // 새로 만든 저장 코드가 연습판 검사를 빠뜨려도 진짜 데이터에는 닿지 않게 여기서 막는다
  if (PRACTICE) return Promise.reject(new Error('practice'));
  appPromise ??= import('firebase/app').then(({ initializeApp, getApps, getApp }) => (getApps().length ? getApp() : initializeApp(firebaseConfig)));
  return appPromise;
}

/** 로그인 기능. 로그인 상태는 이 브라우저에 기억된다 */
export function firebaseAuth() {
  authPromise ??= (async () => {
    const [a, mod] = await Promise.all([app(), import('firebase/auth')]);
    const auth = mod.initializeAuth(a, {
      persistence: [mod.indexedDBLocalPersistence, mod.browserLocalPersistence, mod.inMemoryPersistence],
    });
    auth.languageCode = 'ko';
    if (EMULATOR) mod.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    return { ...mod, auth };
  })().catch((e: unknown) => {
    authPromise = null;
    throw e;
  });
  return authPromise;
}

/** Firestore. 로그인 기능을 먼저 붙여야 요청에 로그인 정보가 실린다 */
export function firestore() {
  fsPromise ??= (async () => {
    await firebaseAuth();
    const [a, fs] = await Promise.all([app(), import('firebase/firestore/lite')]);
    const db = fs.getFirestore(a);
    if (EMULATOR) fs.connectFirestoreEmulator(db, '127.0.0.1', 8085);
    return { ...fs, db };
  })().catch((e: unknown) => {
    fsPromise = null;
    throw e;
  });
  return fsPromise;
}

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((ok, no) => {
    const t = setTimeout(() => no(Object.assign(new Error('timeout'), { code: 'timeout' })), ms);
    p.then((v) => { clearTimeout(t); ok(v); }, (e: unknown) => { clearTimeout(t); no(e); });
  });
}

export const errCode = (e: unknown): string => String((e as { code?: unknown })?.code ?? '');

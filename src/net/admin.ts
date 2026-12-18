// 관리자 기능과, 관리자가 보낸 명령을 받는 쪽
// - 관리자: admins/{내 계정} 문서가 있으면 관리자. 만들 때 보안 규칙이 비밀 코드를 확인한다
// - 명령(commands): 돈 넣기·빼기, 판 지우기. 받는 사람 게임이 읽어서 적용하고 지운다
// - 막기(bans): 막힌 계정은 판 저장과 기록 올리기가 규칙에서 거절된다

import { parseSave } from '../core/save';
import { errCode, firestore, withTimeout } from './firebase';
import { SAVES } from './sync';
import { RECORDS } from './upload';

const T = 15_000;
const fsx = () => withTimeout(firestore(), 20_000);

export type Command = { id: string; kind: 'money' | 'reset'; amount: number };

// ------------------------------------------------------------------ 받는 쪽 (모든 사람)

/** 이 계정이 막혔는지. 확인하지 못하면 null */
export async function isBanned(uid: string): Promise<boolean | null> {
  try {
    const fs = await fsx();
    return (await withTimeout(fs.getDoc(fs.doc(fs.db, 'bans', uid)), T)).exists();
  } catch {
    return null;
  }
}

/** 나에게 온 명령 (오래된 것부터). 못 읽으면 빈 목록 */
export async function myCommands(uid: string): Promise<Command[]> {
  try {
    const fs = await fsx();
    const snap = await withTimeout(fs.getDocs(fs.query(fs.collection(fs.db, 'commands'), fs.where('uid', '==', uid))), T);
    return snap.docs
      .map((d) => ({ id: d.id, kind: d.get('kind') as Command['kind'], amount: Number(d.get('amount')) || 0, at: d.get('createdAt')?.toMillis?.() ?? 0 }))
      .filter((c) => c.kind === 'money' || c.kind === 'reset')
      .sort((a, b) => a.at - b.at)
      .map(({ id, kind, amount }) => ({ id, kind, amount }));
  } catch {
    return [];
  }
}

/** 적용한 명령 지우기 (실패해도 게임 쪽에서 적용한 번호를 기억해서 두 번 적용하지 않음) */
export async function doneCommand(id: string): Promise<void> {
  try {
    const fs = await fsx();
    await withTimeout(fs.deleteDoc(fs.doc(fs.db, 'commands', id)), T);
  } catch {
    /* 다음에 다시 지움 */
  }
}

// ------------------------------------------------------------------ 관리자 되기

export async function checkAdmin(uid: string): Promise<boolean> {
  try {
    const fs = await fsx();
    return (await withTimeout(fs.getDoc(fs.doc(fs.db, 'admins', uid)), T)).exists();
  } catch {
    return false;
  }
}

/** 코드를 넣어 관리자 되기. 코드가 틀리면 규칙이 거절한다 */
export async function claimAdmin(uid: string, code: string): Promise<'ok' | 'wrong' | 'offline'> {
  try {
    const fs = await fsx();
    await withTimeout(fs.setDoc(fs.doc(fs.db, 'admins', uid), { code, at: fs.serverTimestamp() }), T);
    return 'ok';
  } catch (e) {
    return errCode(e) === 'permission-denied' ? 'wrong' : 'offline';
  }
}

export async function leaveAdmin(uid: string): Promise<void> {
  const fs = await fsx();
  await withTimeout(fs.deleteDoc(fs.doc(fs.db, 'admins', uid)), T);
}

// ------------------------------------------------------------------ 관리자 화면

export interface PlayerRow {
  uid: string;
  nickname: string;
  tag: string;
  monthIndex: number;
  phase: string;
  cash: number | null;
  savedAt: number;
  banned: boolean;
}

export interface RecordRow {
  id: string;
  nickname: string;
  tag: string;
  finalAssets: number;
  returnRate: number;
  uid: string;
}

export interface AdminData {
  players: PlayerRow[];
  records: RecordRow[];
  /** 판은 없고 막기만 된 계정 */
  bannedOnly: { uid: string; nickname: string }[];
}

export async function loadAdminData(): Promise<AdminData> {
  const fs = await fsx();
  const [saves, recs, bans] = await Promise.all([
    withTimeout(fs.getDocs(fs.collection(fs.db, SAVES)), T),
    withTimeout(fs.getDocs(fs.query(fs.collection(fs.db, RECORDS), fs.orderBy('createdAt', 'desc'), fs.limit(100))), T),
    withTimeout(fs.getDocs(fs.collection(fs.db, 'bans')), T),
  ]);
  const banned = new Map(bans.docs.map((d) => [d.id, String(d.get('nickname') ?? '')]));
  const players: PlayerRow[] = saves.docs.map((d) => {
    let cash: number | null = null;
    try {
      cash = parseSave(String(d.get('state'))).cash;
    } catch {
      /* 깨진 저장 */
    }
    return {
      uid: d.id,
      nickname: String(d.get('nickname') ?? ''),
      tag: String(d.get('tag') ?? ''),
      monthIndex: Number(d.get('monthIndex')) || 0,
      phase: String(d.get('phase') ?? ''),
      cash,
      savedAt: d.get('savedAt')?.toMillis?.() ?? 0,
      banned: banned.has(d.id),
    };
  });
  players.sort((a, b) => b.savedAt - a.savedAt);
  const records: RecordRow[] = recs.docs.map((d) => ({
    id: d.id,
    nickname: String(d.get('nickname') ?? ''),
    tag: String(d.get('tag') ?? ''),
    finalAssets: Number(d.get('finalAssets')) || 0,
    returnRate: Number(d.get('returnRate')) || 0,
    uid: String(d.get('uid') ?? ''),
  }));
  const have = new Set(players.map((p) => p.uid));
  const bannedOnly = [...banned].filter(([u]) => !have.has(u)).map(([uid, nickname]) => ({ uid, nickname }));
  return { players, records, bannedOnly };
}

export async function sendCommand(uid: string, kind: Command['kind'], amount = 0): Promise<void> {
  const fs = await fsx();
  await withTimeout(fs.addDoc(fs.collection(fs.db, 'commands'), { uid, kind, amount: Math.round(amount), createdAt: fs.serverTimestamp() }), T);
}

/** 판 지우기: 계정 저장을 지우고, 그 사람 게임에도 지우라는 명령을 남긴다 (기기에 남은 판이 다시 올라오지 않게) */
export async function resetPlayer(uid: string): Promise<void> {
  await sendCommand(uid, 'reset');
  const fs = await fsx();
  await withTimeout(fs.deleteDoc(fs.doc(fs.db, SAVES, uid)), T);
}

export async function setBan(uid: string, on: boolean, nickname = ''): Promise<void> {
  const fs = await fsx();
  const ref = fs.doc(fs.db, 'bans', uid);
  if (on) await withTimeout(fs.setDoc(ref, { nickname: nickname.slice(0, 40), at: fs.serverTimestamp() }), T);
  else await withTimeout(fs.deleteDoc(ref), T);
}

export async function deleteRecord(id: string): Promise<void> {
  const fs = await fsx();
  await withTimeout(fs.deleteDoc(fs.doc(fs.db, RECORDS, id)), T);
}

// 계정: 이메일 + 비밀번호 로그인, 가입, 비밀번호 재설정 메일, 로그아웃
// 이메일은 Firebase 로그인에만 쓴다. Firestore 문서나 다른 사람 화면에는 넣지 않는다

import { PRACTICE } from '../practice';
import { errCode, firebaseAuth, withTimeout } from './firebase';

export interface Account {
  uid: string;
  email: string;
}

/** 비밀번호 최소 길이 (Firebase 기본은 6자. 이메일을 서로 알기 때문에 조금 더 길게 받는다) */
export const PASSWORD_MIN = 8;

const toAccount = (u: { uid: string; email: string | null }): Account => ({ uid: u.uid, email: u.email ?? '' });

// 연습판의 가짜 계정. 이 창의 메모리에만 있다
const fakeAccounts = new Map<string, string>();
const fakeKey = (email: string) => email.trim().toLowerCase();
const fakeError = (code: string) => Object.assign(new Error(code), { code });
const fakeAccount = (email: string): Account => ({ uid: `practice-${fakeKey(email)}`, email: fakeKey(email) });

/** 이 브라우저에 로그인돼 있던 계정 (없으면 null) */
export async function currentAccount(): Promise<Account | null> {
  if (PRACTICE) return null;
  const { auth } = await withTimeout(firebaseAuth(), 20_000);
  await auth.authStateReady();
  return auth.currentUser ? toAccount(auth.currentUser) : null;
}

export async function signIn(email: string, password: string): Promise<Account> {
  if (PRACTICE) {
    const saved = fakeAccounts.get(fakeKey(email));
    if (saved === undefined) throw fakeError('practice/no-account');
    if (saved !== password) throw fakeError('auth/wrong-password');
    return fakeAccount(email);
  }
  const { auth, signInWithEmailAndPassword } = await firebaseAuth();
  const c = await withTimeout(signInWithEmailAndPassword(auth, email.trim(), password), 20_000);
  return toAccount(c.user);
}

export async function signUp(email: string, password: string): Promise<Account> {
  if (PRACTICE) {
    if (fakeAccounts.has(fakeKey(email))) throw fakeError('auth/email-already-in-use');
    fakeAccounts.set(fakeKey(email), password);
    return fakeAccount(email);
  }
  const { auth, createUserWithEmailAndPassword } = await firebaseAuth();
  const c = await withTimeout(createUserWithEmailAndPassword(auth, email.trim(), password), 20_000);
  return toAccount(c.user);
}

/** 지금 비밀번호를 한 번 더 확인하고 새 비밀번호로 바꾼다 (메일이 필요 없다) */
export async function changePassword(email: string, current: string, next: string): Promise<void> {
  if (PRACTICE) {
    if (fakeAccounts.get(fakeKey(email)) !== current) throw fakeError('auth/wrong-password');
    fakeAccounts.set(fakeKey(email), next);
    return;
  }
  const { auth, EmailAuthProvider, reauthenticateWithCredential, updatePassword } = await firebaseAuth();
  const user = auth.currentUser;
  if (!user?.email) throw fakeError('auth/user-token-expired');
  await withTimeout(reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, current)), 20_000);
  await withTimeout(updatePassword(user, next), 20_000);
}

/** 비밀번호를 바꾸다 난 오류. 이때 틀릴 수 있는 것은 지금 비밀번호뿐이다 */
export function passwordChangeErrorText(e: unknown): string {
  const wrong = ['auth/invalid-credential', 'auth/invalid-login-credentials', 'auth/wrong-password'];
  return wrong.includes(errCode(e)) ? '지금 비밀번호가 틀렸어요' : authErrorText(e);
}

export async function sendReset(email: string): Promise<void> {
  if (PRACTICE) throw fakeError('practice/no-mail');
  const { auth, sendPasswordResetEmail } = await firebaseAuth();
  await withTimeout(sendPasswordResetEmail(auth, email.trim()), 20_000);
}

export async function signOutNow(): Promise<void> {
  if (PRACTICE) return;
  const { auth, signOut } = await firebaseAuth();
  await signOut(auth);
}

export const looksLikeEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

/** 가입은 학교 이메일만: grhs + 입학 연도(24, 25, 26) + 학번 4자리 @sc.gyo6.net. 로그인과 비밀번호 찾기는 막지 않는다 */
export const isSchoolEmail = (v: string) => /^grhs(24|25|26)\d{4}@sc\.gyo6\.net$/.test(v.trim().toLowerCase());

/** Firebase 오류를 쉬운 말로 */
export function authErrorText(e: unknown): string {
  const c = errCode(e);
  switch (c) {
    case 'practice/no-account':
      return '연습판에는 진짜 계정이 없어요. 가입부터 해 주세요';
    case 'practice/no-mail':
      return '연습판에서는 메일을 보내지 않아요';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-login-credentials':
      return '이메일이나 비밀번호가 틀렸어요';
    case 'auth/email-already-in-use':
      return '이미 가입된 이메일이에요. 로그인하거나 비밀번호 찾기를 해 보세요';
    case 'auth/invalid-email':
    case 'auth/missing-email':
      return '이메일 모양이 아니에요';
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements':
      return `비밀번호가 너무 쉬워요 (${PASSWORD_MIN}자 이상)`;
    case 'auth/too-many-requests':
      return '너무 여러 번 시도했어요. 잠시 뒤에 다시 해 주세요';
    case 'auth/network-request-failed':
    case 'timeout':
      return '인터넷 연결을 확인해 주세요';
    case 'auth/user-token-expired':
    case 'auth/requires-recent-login':
      return '로그아웃했다가 다시 로그인한 뒤에 해 주세요';
    case 'auth/user-disabled':
      return '사용이 막힌 계정이에요';
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
    case 'auth/admin-restricted-operation':
      return '아직 로그인 기능이 켜지지 않았어요 (만든 사람이 설정해야 함)';
    default:
      return `문제가 생겼어요${c ? ` (${c})` : ''}. 잠시 뒤에 다시 해 주세요`;
  }
}

// Firestore 보안 규칙 시험 (개발용, 게임에는 안 들어감)
// 준비: 빈 폴더에서 npm i firebase-tools @firebase/rules-unit-testing firebase --legacy-peer-deps
//       이 파일, firestore.rules, firebase.json을 그 폴더에 복사
// 실행: npx firebase emulators:exec --only firestore --project demo-msim "node rules-test.mjs"
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, addDoc, serverTimestamp, Timestamp, collection, getDocs, query, where } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
const env = await initializeTestEnvironment({ projectId: 'demo-msim', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8085 } });
const anon = env.unauthenticatedContext().firestore();
const me = env.authenticatedContext('uidA').firestore();
const other = env.authenticatedContext('uidB').firestore();
const base = (uid = 'uidA') => ({ nickname: '강민', tag: '0425', color: '#E8C26A', featuredTitle: 'first_buy', titles: ['first_buy', 'don1'], finalAssets: 31_000_000, returnRate: 2.1, donated: 500_000, seed: 12345, track: 'A', version: '0.1.0', uid, createdAt: serverTimestamp() });
const save = () => ({ state: '{"formatVersion":1,"savedAt":"x","state":{}}', formatVersion: 1, nickname: '강민', tag: '0425', monthIndex: 12, phase: 'playing', savedAt: serverTimestamp() });
let n = 0, bad = 0;
async function t(name, p) { n++; try { await p; console.log('OK  ', name); } catch (e) { bad++; console.log('FAIL', name, e.message); } }

// ---- records
await t('로그인하고 자기 번호로 기록 올리기', assertSucceeds(setDoc(doc(me, 'records', 'r1'), base())));
for (const k of 'BCDEFGH') await t(`줄기 ${k} 기록 올리기`, assertSucceeds(setDoc(doc(me, 'records', 'track' + k), { ...base(), track: k })));
await t('로그인 안 하면 기록 올리기 거절', assertFails(setDoc(doc(anon, 'records', 'r0'), base())));
await t('남의 계정 번호로 올리기 거절', assertFails(setDoc(doc(me, 'records', 'r2'), base('uidB'))));
await t('계정 번호 빠지면 거절', assertFails(setDoc(doc(me, 'records', 'r3'), (({ uid, ...r }) => r)(base()))));
await t('누구나 읽기', assertSucceeds(getDoc(doc(anon, 'records', 'r1'))));
await t('목록 읽기', assertSucceeds(getDocs(collection(anon, 'records'))));
await t('같은 번호로 다시 올리기 거절', assertFails(setDoc(doc(me, 'records', 'r1'), base())));
await t('수정 거절', assertFails(updateDoc(doc(me, 'records', 'r1'), { finalAssets: 1 })));
await t('삭제 거절', assertFails(deleteDoc(doc(me, 'records', 'r1'))));
const bads = {
  '음수 자산': { finalAssets: -1 }, '너무 큰 자산': { finalAssets: 10_000_000_000_001 }, '소수 자산': { finalAssets: 1.5 },
  '너무 긴 닉네임': { nickname: 'ㄱ'.repeat(25) }, '빈 닉네임': { nickname: '' }, '번호 틀림': { tag: '12a4' }, '색 틀림': { color: 'red' },
  '줄기 틀림': { track: 'Z' }, '없는 줄기 I': { track: 'I' }, '줄기 두 글자': { track: 'AB' }, '기기 시간': { createdAt: Timestamp.now() }, '수익률 범위': { returnRate: -2 }, '시드 범위': { seed: 0 },
  '음수 기부': { donated: -5 }, '칭호 너무 많음': { titles: Array(101).fill('x') }, '숫자 닉네임': { nickname: 123 },
};
for (const [k, v] of Object.entries(bads)) await t(k + ' 거절', assertFails(setDoc(doc(me, 'records', 'b' + n), { ...base(), ...v })));
await t('필드 추가 거절', assertFails(setDoc(doc(me, 'records', 'x1'), { ...base(), email: 'a@b.c' })));
const { seed, ...noSeed } = base();
await t('필드 빠짐 거절', assertFails(setDoc(doc(me, 'records', 'x2'), noSeed)));
await t('긴 문서 번호 거절', assertFails(setDoc(doc(me, 'records', 'z'.repeat(65)), base())));
await t('최대 자산 경계 허용', assertSucceeds(setDoc(doc(me, 'records', 'edge'), { ...base(), finalAssets: 10_000_000_000_000, nickname: '🙂'.repeat(12) })));

// ---- saves
await t('내 판 저장', assertSucceeds(setDoc(doc(me, 'saves', 'uidA'), save())));
await t('내 판 덮어쓰기', assertSucceeds(setDoc(doc(me, 'saves', 'uidA'), { ...save(), monthIndex: 13 })));
await t('내 판 읽기', assertSucceeds(getDoc(doc(me, 'saves', 'uidA'))));
await t('남의 판 읽기 거절', assertFails(getDoc(doc(other, 'saves', 'uidA'))));
await t('로그인 안 하고 읽기 거절', assertFails(getDoc(doc(anon, 'saves', 'uidA'))));
await t('남의 판 쓰기 거절', assertFails(setDoc(doc(other, 'saves', 'uidA'), save())));
await t('남의 판 지우기 거절', assertFails(deleteDoc(doc(other, 'saves', 'uidA'))));
await t('판 목록 읽기 거절', assertFails(getDocs(collection(me, 'saves'))));
const badSaves = {
  '저장 글 너무 김': { state: 'x'.repeat(500_001) }, '저장 글 아님': { state: 5 }, '기기 시간': { savedAt: Timestamp.now() },
  '단계 틀림': { phase: 'hack' }, '달 음수': { monthIndex: -1 }, '번호 틀림': { tag: 'abcd' }, '이메일 넣기': { email: 'a@b.c' },
};
for (const [k, v] of Object.entries(badSaves)) await t('판 저장 ' + k + ' 거절', assertFails(setDoc(doc(me, 'saves', 'uidA'), { ...save(), ...v })));
await t('내 판 지우기', assertSucceeds(deleteDoc(doc(me, 'saves', 'uidA'))));

// ---- 관리자
await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'config', 'admin'), { code: 'right-code-123' }); });
const adm = env.authenticatedContext('uidAdmin').firestore();
await t('설정(비밀 코드) 읽기 거절', assertFails(getDoc(doc(me, 'config', 'admin'))));
await t('틀린 코드로 관리자 되기 거절', assertFails(setDoc(doc(adm, 'admins', 'uidAdmin'), { code: 'wrong', at: serverTimestamp() })));
await t('남의 계정을 관리자로 만들기 거절', assertFails(setDoc(doc(me, 'admins', 'uidAdmin'), { code: 'right-code-123', at: serverTimestamp() })));
await t('관리자 아니면 판 목록 거절', assertFails(getDocs(collection(me, 'saves'))));
await t('관리자 아니면 명령 보내기 거절', assertFails(addDoc(collection(me, 'commands'), { uid: 'uidB', kind: 'money', amount: 5, createdAt: serverTimestamp() })));
await t('관리자 아니면 막기 거절', assertFails(setDoc(doc(me, 'bans', 'uidB'), { nickname: 'x', at: serverTimestamp() })));
await t('관리자 아니면 기록 지우기 거절', assertFails(deleteDoc(doc(me, 'records', 'edge'))));
await t('맞는 코드로 관리자 되기', assertSucceeds(setDoc(doc(adm, 'admins', 'uidAdmin'), { code: 'right-code-123', at: serverTimestamp() })));
await t('관리자도 설정 읽기 거절', assertFails(getDoc(doc(adm, 'config', 'admin'))));
await setDoc(doc(other, 'saves', 'uidB'), save());
await t('관리자는 판 목록 읽기', assertSucceeds(getDocs(collection(adm, 'saves'))));
await t('관리자는 남의 판 읽기', assertSucceeds(getDoc(doc(adm, 'saves', 'uidB'))));
await t('관리자도 남의 판 고쳐 쓰기는 거절', assertFails(setDoc(doc(adm, 'saves', 'uidB'), save())));
await t('관리자는 돈 명령 보내기', assertSucceeds(setDoc(doc(adm, 'commands', 'c1'), { uid: 'uidB', kind: 'money', amount: 1_000_000, createdAt: serverTimestamp() })));
await t('명령 금액 범위 밖 거절', assertFails(setDoc(doc(adm, 'commands', 'c2'), { uid: 'uidB', kind: 'money', amount: 1_000_000_000_001, createdAt: serverTimestamp() })));
await t('명령 종류 틀림 거절', assertFails(setDoc(doc(adm, 'commands', 'c3'), { uid: 'uidB', kind: 'hack', amount: 0, createdAt: serverTimestamp() })));
await t('받는 사람은 자기 명령 읽기', assertSucceeds(getDocs(query(collection(other, 'commands'), where('uid', '==', 'uidB')))));
await t('남의 명령 읽기 거절', assertFails(getDocs(query(collection(me, 'commands'), where('uid', '==', 'uidB')))));
await t('남의 명령 지우기 거절', assertFails(deleteDoc(doc(me, 'commands', 'c1'))));
await t('받는 사람이 명령 지우기', assertSucceeds(deleteDoc(doc(other, 'commands', 'c1'))));
await t('관리자는 기록 지우기', assertSucceeds(deleteDoc(doc(adm, 'records', 'edge'))));
await t('관리자는 막기', assertSucceeds(setDoc(doc(adm, 'bans', 'uidB'), { nickname: '친구#0001', at: serverTimestamp() })));
await t('막힌 사람은 판 저장 거절', assertFails(setDoc(doc(other, 'saves', 'uidB'), save())));
await t('막힌 사람은 기록 올리기 거절', assertFails(setDoc(doc(other, 'records', 'rb'), base('uidB'))));
await t('막힌 사람은 자기 막힘 확인 가능', assertSucceeds(getDoc(doc(other, 'bans', 'uidB'))));
await t('막힌 사람도 판 읽기는 가능', assertSucceeds(getDoc(doc(other, 'saves', 'uidB'))));
await t('관리자는 남의 판 지우기', assertSucceeds(deleteDoc(doc(adm, 'saves', 'uidB'))));
await t('관리자는 막기 풀기', assertSucceeds(deleteDoc(doc(adm, 'bans', 'uidB'))));
await t('풀리면 다시 저장 가능', assertSucceeds(setDoc(doc(other, 'saves', 'uidB'), save())));
await t('관리자 그만두기', assertSucceeds(deleteDoc(doc(adm, 'admins', 'uidAdmin'))));
await t('그만두면 판 목록 거절', assertFails(getDocs(collection(adm, 'saves'))));

// ---- 나머지
await t('다른 컬렉션 쓰기 거절', assertFails(setDoc(doc(me, 'users', 'u1'), { a: 1 })));
await t('다른 컬렉션 읽기 거절', assertFails(getDoc(doc(me, 'users', 'u1'))));
await env.cleanup();
console.log(`${n - bad}/${n} 통과`);
process.exit(bad ? 1 : 0);

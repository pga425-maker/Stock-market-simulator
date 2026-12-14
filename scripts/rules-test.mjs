// Firestore 보안 규칙 시험 (개발용, 게임에는 안 들어감)
// 준비: 빈 폴더에서 npm i firebase-tools @firebase/rules-unit-testing firebase --legacy-peer-deps
//       이 파일, firestore.rules, firebase.json을 그 폴더에 복사
// 실행: npx firebase emulators:exec --only firestore --project demo-msim "node rules-test.mjs"
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, serverTimestamp, Timestamp, collection, getDocs } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
const env = await initializeTestEnvironment({ projectId: 'demo-msim', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8085 } });
const db = env.unauthenticatedContext().firestore();
const base = () => ({ nickname: '강민', tag: '0425', color: '#E8C26A', featuredTitle: 'first_buy', titles: ['first_buy', 'don1'], finalAssets: 31_000_000, returnRate: 2.1, donated: 500_000, seed: 12345, track: 'A', version: '0.1.0', createdAt: serverTimestamp() });
let n = 0, bad = 0;
async function t(name, p) { n++; try { await p; console.log('OK  ', name); } catch (e) { bad++; console.log('FAIL', name, e.message); } }
await t('정상 기록 올리기', assertSucceeds(setDoc(doc(db, 'records', 'r1'), base())));
await t('누구나 읽기', assertSucceeds(getDoc(doc(db, 'records', 'r1'))));
await t('목록 읽기', assertSucceeds(getDocs(collection(db, 'records'))));
await t('같은 번호로 다시 올리기 거절', assertFails(setDoc(doc(db, 'records', 'r1'), base())));
await t('수정 거절', assertFails(updateDoc(doc(db, 'records', 'r1'), { finalAssets: 1 })));
await t('삭제 거절', assertFails(deleteDoc(doc(db, 'records', 'r1'))));
const bads = {
  '음수 자산': { finalAssets: -1 }, '너무 큰 자산': { finalAssets: 10_000_000_000_001 }, '소수 자산': { finalAssets: 1.5 },
  '너무 긴 닉네임': { nickname: 'ㄱ'.repeat(25) }, '빈 닉네임': { nickname: '' }, '번호 틀림': { tag: '12a4' }, '색 틀림': { color: 'red' },
  '줄기 틀림': { track: 'Z' }, '기기 시간': { createdAt: Timestamp.now() }, '수익률 범위': { returnRate: -2 }, '시드 범위': { seed: 0 },
  '음수 기부': { donated: -5 }, '칭호 너무 많음': { titles: Array(101).fill('x') }, '숫자 닉네임': { nickname: 123 },
};
for (const [k, v] of Object.entries(bads)) await t(k + ' 거절', assertFails(setDoc(doc(db, 'records', 'b' + n), { ...base(), ...v })));
await t('필드 추가 거절', assertFails(setDoc(doc(db, 'records', 'x1'), { ...base(), email: 'a@b.c' })));
const { seed, ...noSeed } = base();
await t('필드 빠짐 거절', assertFails(setDoc(doc(db, 'records', 'x2'), noSeed)));
await t('다른 컬렉션 쓰기 거절', assertFails(setDoc(doc(db, 'users', 'u1'), { a: 1 })));
await t('다른 컬렉션 읽기 거절', assertFails(getDoc(doc(db, 'users', 'u1'))));
await t('긴 문서 번호 거절', assertFails(setDoc(doc(db, 'records', 'z'.repeat(65)), base())));
await t('최대 자산 경계 허용', assertSucceeds(setDoc(doc(db, 'records', 'edge'), { ...base(), finalAssets: 10_000_000_000_000, nickname: '🙂'.repeat(12) })));
await env.cleanup();
console.log(`${n - bad}/${n} 통과`);
process.exit(bad ? 1 : 0);

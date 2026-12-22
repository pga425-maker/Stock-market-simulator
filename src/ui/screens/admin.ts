// 관리자 화면: 계정 목록(돈 넣기·빼기, 판 지우기, 막기), 결산 기록 지우기

import { PRACTICE } from '../../practice';
import { formatYearMonth } from '../../core/calendar';
import type { AdminData } from '../../net/admin';
import { esc, money, pct } from '../format';

export interface AdminView {
  data: AdminData | null;
  loading: boolean;
  error: string;
  inputs: Record<string, string>;
}

const PHASE: Record<string, string> = { playing: '진행 중', finished: '끝남', infinite: '무한 모드' };

export function adminScreen(v: AdminView): string {
  const head = `<section class="card hero"><h2>관리자 화면</h2>
<span class="muted" style="font-size:13px">돈 넣기·빼기와 판 지우기는 그 친구가 다음에 게임을 열거나 다음 달로 넘길 때 적용돼요. 로그인 계정 자체를 지우는 건 Firebase 콘솔 Authentication에서 해요</span>
<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn-soft" data-action="adm-refresh"${v.loading ? ' disabled' : ''}>${v.loading ? '불러오는 중' : '새로 불러오기'}</button><button type="button" class="btn-line" data-action="go" data-arg="profile">프로필로</button></div>
${v.error ? `<div class="alert">${esc(v.error)}</div>` : ''}</section>`;
  if (!v.data) return head;
  const d = v.data;
  const rows = d.players.map((p) => {
    const id = `adm-amt-${p.uid}`;
    return `<div class="adm-row">
<div class="adm-who"><b>${esc(p.nickname)}</b> <span class="muted num">#${esc(p.tag)}</span>${p.banned ? ' <span class="adm-tag">막힘</span>' : ''}
<div class="muted" style="font-size:12px">${formatYearMonth(p.monthIndex)} · ${PHASE[p.phase] ?? esc(p.phase)} · 현금 ${p.cash === null ? '알 수 없음' : money(p.cash)}</div></div>
<div class="adm-acts"><input class="input" id="${id}" inputmode="numeric" placeholder="금액 (원)" value="${esc(v.inputs[id] ?? '')}" aria-label="${esc(p.nickname)}에게 넣거나 뺄 금액">
<button type="button" class="btn-soft" data-action="adm-give" data-arg="${p.uid}">넣기</button><button type="button" class="btn-soft" data-action="adm-take" data-arg="${p.uid}">빼기</button>
<button type="button" class="btn-line" data-action="adm-reset" data-arg="${p.uid}">판 지우기</button>
<button type="button" class="btn-line" data-action="${p.banned ? 'adm-unban' : 'adm-ban'}" data-arg="${p.uid}">${p.banned ? '막기 풀기' : '막기'}</button></div></div>`;
  }).join('');
  const bannedOnly = d.bannedOnly.map((b) => `<div class="adm-row"><div class="adm-who"><b>${esc(b.nickname || b.uid.slice(0, 8))}</b> <span class="adm-tag">막힘</span><div class="muted" style="font-size:12px">저장된 판 없음</div></div><div class="adm-acts"><button type="button" class="btn-line" data-action="adm-unban" data-arg="${b.uid}">막기 풀기</button></div></div>`).join('');
  const recs = d.records.map((r) => `<div class="adm-row"><div class="adm-who"><b>${esc(r.nickname)}</b> <span class="muted num">#${esc(r.tag)}</span><div class="muted num" style="font-size:12px">${money(r.finalAssets)} · ${pct(r.returnRate)}</div></div><div class="adm-acts"><button type="button" class="btn-line" data-action="adm-delrec" data-arg="${esc(r.id)}">기록 지우기</button></div></div>`).join('');
  return `${head}
<section class="card"><h2>계정 <span class="muted num" style="font-size:14px;font-weight:400">${d.players.length}명</span></h2>${rows || '<span class="muted">아직 저장된 판이 없어요</span>'}${bannedOnly}</section>
<section class="card"><h2>결산 기록 <span class="muted num" style="font-size:14px;font-weight:400">최근 ${d.records.length}개</span></h2>${recs || '<span class="muted">아직 올라온 기록이 없어요</span>'}</section>`;
}

/** 프로필 맨 아래 관리자 칸 */
export function adminEntry(isAdmin: boolean, input: string): string {
  if (PRACTICE) return '';
  if (isAdmin) return `<section class="card"><h2>관리자</h2><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn-soft" data-action="admin-open">관리자 화면 열기</button><button type="button" class="btn-line" data-action="admin-leave">관리자 그만두기</button></div></section>`;
  return `<details class="adm-entry"${input ? ' open' : ''}><summary>관리자</summary><div style="display:flex;gap:8px;margin-top:8px"><input class="input" id="adm-code" type="password" autocomplete="off" placeholder="관리자 코드" value="${esc(input)}" aria-label="관리자 코드"><button type="button" class="btn-soft" data-action="admin-claim">확인</button></div></details>`;
}

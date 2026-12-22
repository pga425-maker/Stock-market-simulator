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

const PHASE: Record<string, string> = { playing: '진행 중', finished: '끝난 판', infinite: '무한 모드' };

const btn = (act: string, arg: string, label: string) =>
  `<button type="button" class="btn-small" data-action="${act}" data-arg="${arg}">${label}</button>`;

export function adminScreen(v: AdminView): string {
  const head = `<h1 class="page-title">관리자 화면</h1>
<p class="sub">돈 넣기·빼기와 판 지우기는 그 친구가 다음에 게임을 열거나 다음 달로 넘길 때 적용돼요. 로그인 계정 자체를 지우는 건 Firebase 콘솔의 Authentication에서 해요</p>
<div class="row-btns"><button type="button" class="btn-small brand" data-action="adm-refresh"${v.loading ? ' disabled' : ''}>${v.loading ? '불러오는 중이에요' : '새로 불러오기'}</button><button type="button" class="btn-small" data-action="go" data-arg="profile">프로필로</button></div>
${v.error ? `<p class="problem">${esc(v.error)}</p>` : ''}`;
  if (!v.data) return `<div class="narrow-page">${head}</div>`;
  const d = v.data;
  const rows = d.players.map((p) => {
    const id = `adm-amt-${p.uid}`;
    return `<li class="adm-row">
<div class="adm-who"><b>${esc(p.nickname)}</b> <span class="sub num">#${esc(p.tag)}</span>${p.banned ? ' <span class="tag-bad">막힘</span>' : ''}
<div class="sub small">${formatYearMonth(p.monthIndex)} · ${PHASE[p.phase] ?? esc(p.phase)} · 현금 ${p.cash === null ? '알 수 없음' : money(p.cash)}</div></div>
<div class="adm-acts"><input class="input" id="${id}" inputmode="numeric" placeholder="금액 (원)" value="${esc(v.inputs[id] ?? '')}" aria-label="${esc(p.nickname)}에게 넣거나 뺄 금액">
${btn('adm-give', p.uid, '넣기')}${btn('adm-take', p.uid, '빼기')}${btn('adm-reset', p.uid, '판 지우기')}${btn(p.banned ? 'adm-unban' : 'adm-ban', p.uid, p.banned ? '막기 풀기' : '막기')}</div></li>`;
  }).join('');
  const bannedOnly = d.bannedOnly.map((b) => `<li class="adm-row"><div class="adm-who"><b>${esc(b.nickname || b.uid.slice(0, 8))}</b> <span class="tag-bad">막힘</span><div class="sub small">저장된 판이 없어요</div></div><div class="adm-acts">${btn('adm-unban', b.uid, '막기 풀기')}</div></li>`).join('');
  const recs = d.records.map((r) => `<li class="adm-row"><div class="adm-who"><b>${esc(r.nickname)}</b> <span class="sub num">#${esc(r.tag)}</span><div class="sub small num">${money(r.finalAssets)} · ${pct(r.returnRate)}</div></div><div class="adm-acts">${btn('adm-delrec', esc(r.id), '기록 지우기')}</div></li>`).join('');
  return `<div class="narrow-page">${head}
<div class="band"></div>
<section class="sect"><h2>계정 <span class="num">${d.players.length}</span>명</h2>${rows || bannedOnly ? `<ul>${rows}${bannedOnly}</ul>` : '<p class="sub">아직 저장된 판이 없어요</p>'}</section>
<div class="band"></div>
<section class="sect"><h2>결산 기록 <span class="sub num">최근 ${d.records.length}개</span></h2>${recs ? `<ul>${recs}</ul>` : '<p class="sub">아직 올라온 기록이 없어요</p>'}</section></div>`;
}

/** 프로필 맨 아래 관리자 칸 */
export function adminEntry(isAdmin: boolean, input: string): string {
  if (PRACTICE) return '';
  if (isAdmin) return `<section class="sect adm-box"><h2>관리자</h2><div class="row-btns"><button type="button" class="btn-small brand" data-action="admin-open">관리자 화면 열기</button><button type="button" class="btn-small" data-action="admin-leave">관리자 그만두기</button></div></section>`;
  return `<details class="adm-entry"${input ? ' open' : ''}><summary>관리자</summary><div class="adm-code"><input class="input" id="adm-code" type="password" autocomplete="off" placeholder="관리자 코드" value="${esc(input)}" aria-label="관리자 코드"><button type="button" class="btn-small" data-action="admin-claim">확인</button></div></details>`;
}

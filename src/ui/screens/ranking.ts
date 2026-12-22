// 순위표 화면: 1위부터 줄 목록

import type { RankBy, RankEntry } from '../../net/ranking';
import { esc, money, pct, updown } from '../format';
import { avatar, titleBadge } from '../parts';

export interface RankView {
  by: RankBy;
  /** null = 아직 읽는 중 */
  list: RankEntry[] | null;
  error: boolean;
}

// 좁은 화면에서 '원'만 다음 줄로 넘어가지 않게 앞 숫자에 붙여 둔다
const value = (e: RankEntry, by: RankBy) => money(by === 'assets' ? e.finalAssets : e.donated).replace(/ 원$/, '\u00a0원');

function row(e: RankEntry, i: number, by: RankBy, uid: string): string {
  const me = e.uid === uid;
  return `<li class="rank-row${me ? ' me' : ''}"><span class="rank-n num${i < 3 ? ' best' : ''}">${i + 1}</span>${avatar(e.color, e.nickname, 40)}
<span class="rank-who"><b>${esc(e.nickname)} <span class="sub num rank-tag">#${esc(e.tag)}</span>${me ? ' <span class="rank-me">나</span>' : ''}</b>${titleBadge(e.featuredTitle)}</span>
<span class="rank-val"><b class="num">${value(e, by)}</b><span class="num ${updown(e.returnRate)}">${pct(e.returnRate)}</span></span></li>`;
}

export function rankingScreen(v: RankView, uid: string): string {
  const tab = (by: RankBy, name: string) => `<button type="button" data-action="rank-by" data-arg="${by}" aria-pressed="${v.by === by}">${name}</button>`;
  let body: string;
  if (v.error) body = '<p>순위표를 불러오지 못했어요. 인터넷을 확인해 주세요</p><div><button type="button" class="btn-small" data-action="rank-reload">다시 시도</button></div>';
  else if (!v.list) body = '<p class="sub">불러오는 중이에요</p>';
  else if (!v.list.length) body = `<p class="sub">${v.by === 'assets' ? '아직 올라온 기록이 없어요. 2035년 12월까지 판을 끝내면 첫 기록이 돼요' : '아직 기부한 기록이 없어요'}</p>`;
  else {
    const at = v.list.findIndex((e) => e.uid === uid);
    body = `${at >= 0 ? `<p class="my-rank">지금 <b class="num">${at + 1}등</b>이에요</p>` : ''}<ol class="rank-list">${v.list.map((e, i) => row(e, i, v.by, uid)).join('')}</ol>`;
  }
  const mine = v.list?.some((e) => e.uid === uid);
  return `<div class="narrow-page"><div class="title-row spread"><h1 class="page-title">순위표</h1><div class="seg rank-seg">${tab('assets', '자산순')}${tab('donated', '기부순')}</div></div>
${body}
<p class="sub small">${v.list?.length && !mine ? '내 기록은 판을 끝내면 올라가요. ' : ''}한 사람당 가장 좋은 기록 하나만 보여요. 무한 모드 기록은 올라가지 않아요</p>
<p class="sub small">올라가는 것: 닉네임, 번호, 프로필 색, 칭호, 최종 자산, 수익률, 기부 총액, 시드 번호, 줄기, 계정 번호(이메일 아니에요). 로그인 이메일은 순위표에 안 나와요</p></div>`;
}

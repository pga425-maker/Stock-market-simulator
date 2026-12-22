// 순위표 화면: 1~3위 시상대, 4위부터 표

import type { RankBy, RankEntry } from '../../net/ranking';
import { esc, money, pct, updown } from '../format';
import { avatar, titleBadge } from '../parts';

export interface RankView {
  by: RankBy;
  /** null = 아직 읽는 중 */
  list: RankEntry[] | null;
  error: boolean;
}

const who = (e: RankEntry) => `${esc(e.nickname)}<span class="muted num rank-tag">#${esc(e.tag)}</span>`;
const meTag = '<span class="rank-me">나</span>';
// 시상대가 좁으면 '원'만 다음 줄로 넘어가서 앞 숫자에 붙여 둔다
const value = (e: RankEntry, by: RankBy) => money(by === 'assets' ? e.finalAssets : e.donated).replace(/ 원$/, '\u00a0원');

function podium(list: RankEntry[], by: RankBy, uid: string): string {
  // 2위, 1위, 3위 순서로 놓는다
  return `<div class="podium">${[1, 0, 2].map((i) => {
    const e = list[i];
    const n = i + 1;
    if (!e) return `<div class="pod p${n} empty"><span class="medal disp">${n}</span><span class="muted">빈 자리</span></div>`;
    const me = e.uid === uid;
    return `<div class="pod p${n}${me ? ' me' : ''}"><span class="medal disp">${n}</span>${avatar(e.color, e.nickname, n === 1 ? 56 : 44)}
<div class="pod-title">${titleBadge(e.featuredTitle)}</div>
<b class="pod-name">${who(e)}${me ? ` ${meTag}` : ''}</b>
<span class="pod-val disp num">${value(e, by)}</span></div>`;
  }).join('')}</div>`;
}

function table(list: RankEntry[], by: RankBy, uid: string): string {
  if (list.length <= 3) return '';
  const rows = list.slice(3).map((e, i) => {
    const me = e.uid === uid;
    return `<tr${me ? ' class="me"' : ''}><td class="rank-n disp num">${i + 4}</td>
<th scope="row"><span class="rank-name">${who(e)}${me ? ` ${meTag}` : ''}</span><span class="rank-title">${titleBadge(e.featuredTitle)}</span></th>
<td class="num${by === 'assets' ? ' main-col' : ' ph-hide'}">${money(e.finalAssets)}</td>
<td class="num ph-hide ${updown(e.returnRate)}">${pct(e.returnRate)}</td>
<td class="num${by === 'donated' ? ' main-col' : ' ph-hide'}">${money(e.donated)}</td></tr>`;
  }).join('');
  return `<section class="card rank-card"><table class="rank-table"><thead><tr><th scope="col">순위</th><th scope="col" class="l">플레이어</th>
<th scope="col"${by === 'assets' ? '' : ' class="ph-hide"'}>최종 자산</th><th scope="col" class="ph-hide">수익률</th><th scope="col"${by === 'donated' ? '' : ' class="ph-hide"'}>기부액</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

export function rankingScreen(v: RankView, uid: string): string {
  const tab = (by: RankBy, name: string) => `<button type="button" data-action="rank-by" data-arg="${by}" aria-pressed="${v.by === by}">${name}</button>`;
  let body: string;
  if (v.error) body = '<section class="card"><span>순위표를 불러오지 못했어요. 인터넷을 확인해 주세요</span><div><button type="button" class="btn-soft" data-action="rank-reload">다시 시도</button></div></section>';
  else if (!v.list) body = '<section class="card"><span class="muted">불러오는 중</span></section>';
  else if (!v.list.length) body = `<section class="card"><span>${v.by === 'assets' ? '아직 올라온 기록이 없어요. 2035년 12월까지 판을 끝내면 첫 기록이 돼요' : '아직 기부한 기록이 없어요'}</span></section>`;
  else body = podium(v.list, v.by, uid) + table(v.list, v.by, uid);
  const mine = v.list?.some((e) => e.uid === uid);
  return `<div class="rank-head"><h1 class="disp">순위표</h1><div class="seg rank-seg">${tab('assets', '자산순')}${tab('donated', '기부왕순')}</div></div>
${body}
<span class="muted" style="font-size:12px">${v.list?.length && !mine ? '내 기록은 판을 끝내면 올라감 · ' : ''}한 사람당 가장 좋은 기록 하나만 보여요. 무한 모드 기록은 올라가지 않음</span>
<span class="muted" style="font-size:12px">올라가는 것: 닉네임, 번호, 프로필 색, 칭호, 최종 자산, 수익률, 기부 총액, 시드 번호, 줄기, 계정 번호(이메일 아님). 로그인 이메일은 순위표에 안 나옴</span>`;
}

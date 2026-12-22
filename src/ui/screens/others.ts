// 스킬트리, 프로필(칭호)

import { PRACTICE } from '../../practice';
import { levelName, TITLE_DEFS, THRESHOLDS, levelProgress, type TitleDef, type Tier } from '../../core/progress';
import { BRANCH_NAMES, canLearn, SKILL_DEFS, skillDef, skillLevel, type Branch, type SkillDef } from '../../core/skills';
import type { GameState } from '../../core/state';
import type { CloudStatus } from '../../net/sync';
import { summary, type Ctx } from '../data';
import { esc, money, pct, updown } from '../format';
import { ICONS } from '../icons';
import { avatar, tierBadge, titleBadge } from '../parts';

function skillRow(s: GameState, d: SkillDef): string {
  const lv = skillLevel(s, d.id);
  const locked = !!d.needs && skillLevel(s, d.needs) < 1;
  const pips = Array.from({ length: d.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
  const side = lv >= d.max
    ? '<span class="done-mark">다 올렸어요</span>'
    : locked ? ''
      : `<button type="button" class="btn-line" data-action="learn" data-arg="${d.id}" aria-label="${esc(d.name)} 올리기"${canLearn(s, d.id).ok ? '' : ' disabled'}>올리기</button>`;
  return `<li class="skill-row${d.needs ? ' child' : ''}"><div class="skill-text"><b>${esc(d.name)}</b>
<span class="pips" role="img" aria-label="${d.max}단계 중 ${lv}단계">${pips}</span><span class="sub">${esc(d.desc)}</span>
${locked && lv < d.max ? `<span class="need">먼저 ‘${esc(skillDef(d.needs!)?.name ?? '')}’ 스킬을 올려 주세요</span>` : ''}</div>${side}</li>`;
}

export function skillsScreen(c: Ctx): string {
  const s = c.s;
  const groups = (Object.keys(BRANCH_NAMES) as Branch[]).map((b) =>
    `<section class="sect skill-group"><h2>${BRANCH_NAMES[b]}</h2><ul>${SKILL_DEFS.filter((d) => d.branch === b).map((d) => skillRow(s, d)).join('')}</ul></section>`,
  ).join('<div class="band"></div>');
  return `<h1 class="page-title">${s.skillPoints > 0 ? `스킬 포인트 <span class="num">${s.skillPoints}</span>개를 쓸 수 있어요` : '연말 결산을 하거나 칭호를 받으면 포인트가 생겨요'}</h1>
<p class="sub">황금손(그 달 이익 1.5배, 손실 0.8배)은 홈에서 1년에 1번 쓸 수 있어요</p>
<div class="band"></div>
<div class="skill-cols">${groups}</div>`;
}

const TIERS: Tier[] = ['common', 'rare', 'hero', 'legend', 'myth'];

/** 경험치 막대 (다음 레벨까지) */
function xpBar(xp: number, level: number): string {
  const p = Math.round(levelProgress(xp, level) * 100);
  return `<div class="xp"><div class="bar" role="progressbar" aria-label="경험치" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}"><div style="width:${p}%"></div></div><span class="sub num">${p}%</span></div>`;
}

const condText = (d: TitleDef): string =>
  d.donation ? `누적 기부 ${money(THRESHOLDS.donation[Number(d.id.slice(3)) - 1] ?? 0)}` : d.cond;

function titleGroups(s: GameState): string {
  const owned = new Set(s.titles);
  const sorted = [...TITLE_DEFS].sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier));
  const got = sorted.filter((d) => owned.has(d.id));
  const rest = sorted.filter((d) => !owned.has(d.id));
  const have = got.map((d) => {
    const on = s.featuredTitle === d.id;
    return `<button type="button" class="tc" data-action="feature" data-arg="${d.id}" aria-pressed="${on}">${tierBadge(d.name, d.tier)}<span class="cond">${esc(condText(d))}</span>${on ? '<span class="tc-main">대표 칭호예요</span>' : ''}</button>`;
  }).join('');
  const locked = rest.map((d) =>
    `<li class="tc lock">${ICONS.lock}<b>${esc(d.name)}</b><span class="cond">${esc(condText(d))}</span></li>`).join('');
  return `<section class="sect"><h2>얻은 칭호 <span class="num">${got.length}</span>개</h2>
${got.length ? `<p class="sub">누르면 대표 칭호가 돼서 이름 위에 붙어요</p><div class="title-grid">${have}</div>` : '<p class="sub">아직 얻은 칭호가 없어요. 첫 주식을 사면 하나 생겨요</p>'}</section>
${rest.length ? `<section class="sect"><h2>아직 못 얻은 칭호 <span class="num">${rest.length}</span>개</h2><ul class="title-grid">${locked}</ul></section>` : ''}`;
}

export function profileScreen(c: Ctx, acct: { email: string; cloud: CloudStatus }): string {
  const s = c.s;
  const sm = summary(c);
  const kv = (k: string, v: string) => `<div class="kv big"><span>${k}</span>${v}</div>`;
  return `<div class="profile">
<section class="who">${avatar(s.profile.color, s.profile.nickname, 84)}
<div class="who-text">${titleBadge(s.featuredTitle)}<h1 class="page-title">${esc(s.profile.nickname)} <span class="sub num">#${esc(s.profile.tag)}</span></h1>
<b class="num">Lv.${s.level} ${esc(levelName(s.level))}</b>${xpBar(s.xp, s.level)}</div></section>
<div class="band"></div>
<section class="sect game"><h2>이번 판</h2>
${kv('총자산', `<b class="num">${money(sm.net)}</b>`)}
${kv('수익률', `<b class="num ${updown(sm.totalRate)}">${pct(sm.totalRate)}</b>`)}
${kv('누적 기부', `<b class="num">${money(s.donatedTotal)}</b>`)}
<div class="row-btns"><button type="button" class="btn-small" data-action="donate-open">기부하기</button><button type="button" class="btn-small" data-action="newgame-open">새 판 시작</button></div></section>
<div class="band"></div>
<div class="titles">${titleGroups(s)}</div>
<div class="band"></div>
<section class="sect acct"><h2>계정</h2>
${kv('로그인', `<b class="email">${esc(acct.email)}</b>`)}
${kv('저장', `<b id="cloud-status">${cloudText(acct.cloud)}</b>`)}
<p class="sub">이메일은 나만 보여요. 다른 기기에서 같은 계정으로 로그인하면 이어서 할 수 있어요</p>
<div class="row-btns"><button type="button" class="btn-small" data-action="pw-open">비밀번호 바꾸기</button><button type="button" class="btn-small" data-action="logout">로그아웃</button></div></section>
</div>`;
}

export function cloudText(st: CloudStatus): string {
  if (PRACTICE) return '연습판이라 저장하지 않아요';
  switch (st) {
    case 'saved': return '계정에 저장했어요';
    case 'saving': return '계정에 올리는 중이에요';
    case 'offline': return '인터넷이 끊겨서 기기에만 저장했어요 (연결되면 올려요)';
    case 'denied': return '계정 저장이 거절됐어요';
  }
}

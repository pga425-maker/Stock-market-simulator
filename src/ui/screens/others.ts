// 스킬트리, 프로필(칭호 도감)

import { PRACTICE } from '../../practice';
import { levelName, TIER_NAMES, TITLE_DEFS, THRESHOLDS, type Tier, levelProgress } from '../../core/progress';
import { BRANCH_NAMES, canLearn, SKILL_DEFS, skillLevel, type Branch } from '../../core/skills';
import type { CloudStatus } from '../../net/sync';
import { summary, type Ctx } from '../data';
import { esc, money, pct } from '../format';
import { avatar, tierBadge, titleBadge } from '../parts';

export function skillsScreen(c: Ctx): string {
  const s = c.s;
  const branches = (Object.keys(BRANCH_NAMES) as Branch[]).map((b) => {
    const rows = SKILL_DEFS.filter((d) => d.branch === b).map((d) => {
      const lv = skillLevel(s, d.id);
      const can = canLearn(s, d.id);
      const pips = Array.from({ length: d.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
      const why = !can.ok && lv < d.max && s.skillPoints > 0 ? `<span class="muted" style="font-size:12px">${esc(can.reason)}</span>` : '';
      return `<div class="skill${lv >= d.max ? ' max' : ''}"><div class="kv"><b>${esc(d.name)}</b><span class="num muted">${lv}/${d.max}</span></div>
<div class="pips" aria-label="${lv}/${d.max}">${pips}</div><span style="font-size:14px;color:var(--text-2)">${esc(d.desc)}</span>${why}
<button type="button" class="btn-soft" data-action="learn" data-arg="${d.id}"${can.ok ? '' : ' disabled'}>${lv >= d.max ? '다 찍음' : '1포인트 찍기'}</button></div>`;
    }).join('');
    return `<section class="card"><h2>${BRANCH_NAMES[b]}</h2>${rows}</section>`;
  }).join('');
  return `<section class="card hero"><div class="kv" style="font-size:16px"><span>쓸 수 있는 스킬 포인트</span><span class="disp goldtext num" style="font-size:30px">${s.skillPoints}</span></div>
<span class="muted" style="font-size:13px">스킬 포인트는 연말 결산 성적과 칭호를 얻을 때 받음. 황금손(그 달 수익 1.5배, 손실 0.8배)은 메인 화면 버튼으로 1년에 1번 쓸 수 있음</span></section>
<div class="skill-grid">${branches}</div>`;
}

const TIERS: Tier[] = ['common', 'rare', 'hero', 'legend', 'myth'];

/** 경험치 막대 (다음 레벨까지) */
function xpBar(xp: number, level: number): string {
  const p = Math.round(levelProgress(xp, level) * 100);
  return `<div class="xp"><div class="bar" role="progressbar" aria-label="경험치" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}"><div style="width:${p}%"></div></div><span class="sub num">${p}%</span></div>`;
}

export function profileScreen(c: Ctx, acct: { email: string; cloud: CloudStatus }): string {
  const s = c.s;
  const sm = summary(c);
  const owned = new Set(s.titles);
  const groups = TIERS.map((t) => {
    const list = TITLE_DEFS.filter((d) => d.tier === t);
    const cards = list.map((d) => {
      const has = owned.has(d.id);
      const di = d.donation ? Number(d.id.slice(3)) - 1 : -1;
      const cond = d.donation ? `누적 기부 ${money(THRESHOLDS.donation[di] ?? 0)}` : d.cond;
      return `<button type="button" class="tc${has ? '' : ' lock'}" data-action="feature" data-arg="${d.id}"${has ? ` aria-pressed="${s.featuredTitle === d.id}"` : ' disabled'} aria-label="${esc(d.name)} ${has ? '얻음' : '아직 못 얻음'}">${tierBadge(d.name, d.tier)}<span class="cond">${esc(cond)}</span></button>`;
    }).join('');
    const got = list.filter((d) => owned.has(d.id)).length;
    return `<div style="display:flex;flex-direction:column;gap:8px"><div class="tier-lab muted">${TIER_NAMES[t]} <span class="num">${got}/${list.length}</span></div><div class="title-grid">${cards}</div></div>`;
  }).join('');
  return `<div class="row">
<section class="card hero" style="flex:1 1 360px;flex-direction:row;align-items:center;gap:18px;flex-wrap:wrap">${avatar(s.profile.color, s.profile.nickname, 84)}
<div style="display:flex;flex-direction:column;gap:6px;min-width:0">${titleBadge(s.featuredTitle)}<div style="font-size:24px;font-weight:700">${esc(s.profile.nickname)} <span class="muted num" style="font-size:16px">#${esc(s.profile.tag)}</span></div>
<span class="lvname">Lv.${s.level} ${esc(levelName(s.level))}</span>${xpBar(s.xp, s.level)}</div></section>
<section class="card" style="flex:1 1 320px"><h2>이번 판</h2>
<div class="kv"><span>총자산</span><span class="num">${money(sm.net)}</span></div>
<div class="kv"><span>수익률</span><span class="num ${sm.totalRate >= 0 ? 'up' : 'down'}">${pct(sm.totalRate)}</span></div>
<div class="kv"><span>누적 기부</span><span class="num">${money(s.donatedTotal)}</span></div>
<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn-soft" data-action="donate-open">기부하기</button><button type="button" class="btn-soft" data-action="newgame-open">새 판 시작</button></div></section></div>
<section class="card"><h2>칭호 도감 <span class="muted num" style="font-size:14px;font-weight:400">${s.titles.length}/${TITLE_DEFS.length}</span></h2>
<span class="muted" style="font-size:13px">얻은 칭호를 누르면 대표 칭호로 이름 위에 붙음</span>${groups}</section>
<section class="card"><h2>계정</h2>
<div class="kv"><span>로그인</span><span style="overflow-wrap:anywhere;text-align:right">${esc(acct.email)}</span></div>
<div class="kv"><span>저장</span><span id="cloud-status">${cloudText(acct.cloud)}</span></div>
<span class="muted" style="font-size:12px">이메일은 나만 보여요. 다른 기기에서 같은 계정으로 로그인하면 이어서 할 수 있어요</span>
<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn-soft" data-action="pw-open">비밀번호 바꾸기</button><button type="button" class="btn-line" data-action="logout">로그아웃</button></div></section>`;
}

export function cloudText(st: CloudStatus): string {
  if (PRACTICE) return '연습판이라 저장하지 않아요';
  switch (st) {
    case 'saved': return '계정에 저장됨';
    case 'saving': return '계정에 올리는 중';
    case 'offline': return '인터넷이 끊겨 기기에만 저장됨 (연결되면 올림)';
    case 'denied': return '계정 저장이 거절됨';
  }
}

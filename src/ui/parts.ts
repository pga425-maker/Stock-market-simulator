// 여러 화면에서 같이 쓰는 조각: 칭호 배지, 프로필 동그라미, 머리, 탭바

import { formatYearMonth, LAST_MONTH_INDEX, toYearMonth } from '../core/calendar';
import { levelName, levelProgress, titleDef, type Tier } from '../core/progress';
import type { GameState } from '../core/state';
import { esc } from './format';
import { CROWN, DIAMOND, ICONS, MYTH_STAR } from './icons';

export type Route = 'main' | 'trade' | 'index' | 'skills' | 'ranking' | 'profile' | 'admin';

export const ROUTES: { id: Exclude<Route, 'admin'>; name: string; short: string }[] = [
  { id: 'main', name: '메인', short: '메인' },
  { id: 'trade', name: '투자', short: '투자' },
  { id: 'index', name: '지수', short: '지수' },
  { id: 'skills', name: '스킬트리', short: '스킬' },
  { id: 'ranking', name: '순위표', short: '순위' },
  { id: 'profile', name: '프로필', short: '프로필' },
];

export function tierBadge(name: string, tier: Tier): string {
  const n = esc(name);
  switch (tier) {
    case 'common':
      return `<span class="b1">${n}</span>`;
    case 'rare':
      return `<span class="b2">${DIAMOND}${n}</span>`;
    case 'hero':
      return `<span class="b3">${n}</span>`;
    case 'legend':
      return `<span class="b4 gold">${CROWN}${n}</span>`;
    case 'myth':
      return `<span class="b5 holo-ring"><span>${MYTH_STAR}<span class="holo-text">${n}</span></span></span>`;
  }
}

export function titleBadge(id: string | null): string {
  if (!id) return '';
  const t = titleDef(id);
  return t ? tierBadge(t.name, t.tier) : '';
}

/** 글자색이 잘 보이게: 밝은 배경이면 검정, 어두우면 흰색 */
export function textOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#1A1405' : '#FFFFFF';
}

export function avatar(color: string, nickname: string, size: number): string {
  const ch = [...nickname][0] ?? '?';
  return `<div class="avatar" style="width:${size}px;height:${size}px;background:${esc(color)};color:${textOn(color)};font-size:${Math.round(size * 0.45)}px" aria-hidden="true">${esc(ch)}</div>`;
}

/** 머리에 보이는 달 (끝난 판은 마지막 달) */
export function shownMonth(s: GameState): number {
  return s.phase === 'finished' ? LAST_MONTH_INDEX : s.monthIndex;
}

function dateStamp(s: GameState): string {
  const { year, month } = toYearMonth(shownMonth(s));
  return `<div class="stamp-date" role="img" aria-label="${formatYearMonth(shownMonth(s))}"><span class="y num">${year}</span><span class="m disp">${month}월</span></div>`;
}

function lvBox(s: GameState): string {
  const p = levelProgress(s.xp, s.level);
  return `<div class="lvbox"><div class="lvrow"><span class="lvname">Lv.${s.level} ${esc(levelName(s.level))}</span><span class="muted num">${Math.round(p * 100)}%</span></div>
<div class="bar" role="progressbar" aria-label="경험치" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p * 100)}"><div style="width:${(p * 100).toFixed(1)}%"></div></div></div>`;
}

export function header(s: GameState, route: Route): string {
  const nav = ROUTES.map(
    (r) => `<button type="button" data-action="go" data-arg="${r.id}"${r.id === route ? ' aria-current="page"' : ''}>${r.name}</button>`,
  ).join('');
  const sp = `<button type="button" class="sp-pill" data-action="go" data-arg="skills">스킬 포인트 <span class="num">${s.skillPoints}</span></button>`;
  return `<header class="top"><div class="top-in">
<div class="logo disp goldtext">모의주식</div>
<nav class="pcnav" aria-label="메뉴">${nav}</nav>
<div class="status">${lvBox(s)}${sp}${dateStamp(s)}</div>
</div></header>
<header class="phonehead">${dateStamp(s)}${lvBox(s)}${sp}</header>`;
}

export function tabbar(route: Route): string {
  return `<nav class="tabbar" aria-label="메뉴">${ROUTES.map(
    (r) => `<button type="button" data-action="go" data-arg="${r.id}"${r.id === route ? ' aria-current="page"' : ''}>${ICONS[r.id]}<span>${r.short}</span></button>`,
  ).join('')}</nav>`;
}

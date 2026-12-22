// 여러 화면에서 같이 쓰는 조각: 칭호 배지, 프로필 동그라미, 종목 동그라미, 머리, 탭바

import { LAST_MONTH_INDEX } from '../core/calendar';
import { levelName, titleDef, type Tier } from '../core/progress';
import type { GameState } from '../core/state';
import { esc } from './format';
import { CROWN, ICONS, MYTH_STAR } from './icons';

export type Route = 'main' | 'trade' | 'index' | 'skills' | 'ranking' | 'profile' | 'admin';

/** 메뉴 5개. 프로필은 오른쪽 위 동그라미로 들어간다 */
export const ROUTES: { id: 'main' | 'trade' | 'index' | 'skills' | 'ranking'; name: string }[] = [
  { id: 'main', name: '홈' },
  { id: 'trade', name: '투자' },
  { id: 'index', name: '지수' },
  { id: 'skills', name: '스킬' },
  { id: 'ranking', name: '순위' },
];

export function tierBadge(name: string, tier: Tier): string {
  const icon = tier === 'legend' ? CROWN : tier === 'myth' ? MYTH_STAR : '';
  return `<span class="badge-t t-${tier}">${icon}${esc(name)}</span>`;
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
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#16191F' : '#FFFFFF';
}

export function avatar(color: string, nickname: string, size: number): string {
  const ch = [...nickname][0] ?? '?';
  return `<span class="avatar" style="width:${size}px;height:${size}px;background:${esc(color)};color:${textOn(color)};font-size:${Math.max(13, Math.round(size * 0.42))}px" aria-hidden="true">${esc(ch)}</span>`;
}

/** 종목 동그라미 색: 흰 글자가 잘 보이는 진한 색만 (대비 4.5 이상) */
export const DOT_COLORS = ['#33449B', '#3D7A1E', '#A85A0A', '#7A3DB8', '#0E6B6E', '#A8325A', '#4A5568', '#8A6100', '#B03A2E', '#1F6FA8'];

/** 종목 id로 늘 같은 색을 고른다 */
export function dotColor(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return DOT_COLORS[h % DOT_COLORS.length]!;
}

export function stockDot(id: string, name: string): string {
  return `<span class="dot" style="background:${dotColor(id)}" aria-hidden="true">${esc([...name][0] ?? '?')}</span>`;
}

/** 화면에 보이는 달 (끝난 판은 마지막 달) */
export function shownMonth(s: GameState): number {
  return s.phase === 'finished' ? LAST_MONTH_INDEX : s.monthIndex;
}

const navName = (r: (typeof ROUTES)[number], s: GameState) => (r.id === 'skills' && s.skillPoints > 0 ? `스킬 ${s.skillPoints}` : r.name);

/** PC 위쪽 메뉴 (폰에서는 숨김) */
export function header(s: GameState, route: Route): string {
  const nav = ROUTES.map(
    (r) => `<button type="button" data-action="go" data-arg="${r.id}"${r.id === route ? ' aria-current="page"' : ''}>${navName(r, s)}</button>`,
  ).join('');
  return `<header class="top"><div class="top-in">
<div class="logo">모의주식</div>
<nav class="pcnav" aria-label="메뉴">${nav}</nav>
<button type="button" class="me-btn" data-action="go" data-arg="profile" aria-label="프로필"${route === 'profile' ? ' aria-current="page"' : ''}><span>Lv.${s.level} ${esc(levelName(s.level))}</span>${avatar(s.profile.color, s.profile.nickname, 40)}</button>
</div></header>`;
}

export function tabbar(s: GameState, route: Route): string {
  return `<nav class="tabbar" aria-label="메뉴">${ROUTES.map(
    (r) => `<button type="button" data-action="go" data-arg="${r.id}"${r.id === route ? ' aria-current="page"' : ''}>${ICONS[r.id]}<span>${navName(r, s)}</span></button>`,
  ).join('')}</nav>`;
}

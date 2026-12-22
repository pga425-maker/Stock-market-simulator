// 홈: 총자산, 신문 한 줄, 내 투자, 안 쓴 돈, 이번 달에 있을 일, 다음 목표, 황금손과 넘어가기
// 폰은 한 줄로 내려가고, PC는 왼쪽(총자산·그래프·투자 표)과 오른쪽 회색 칸으로 나뉜다

import { formatYearMonth, LAST_MONTH_INDEX, toYearMonth } from '../../core/calendar';
import { goldenHandLeft } from '../../core/awards';
import { getMods } from '../../core/mods';
import { titleGoals } from '../../core/progress';
import { skillLevel } from '../../core/skills';
import { START_CASH } from '../../core/state';
import { displayQty, holdingValue } from '../../core/trade';
import { openIpoOffers } from '../../core/turn';
import type { ScheduleItem } from '../../engine/types';
import { lineChart } from '../charts';
import { lastResult, summary, unitName, viewNow, type Ctx, type Summary } from '../data';
import { esc, money, pct, price, qtyText, updown } from '../format';
import { ICONS } from '../icons';
import { avatar, shownMonth, stockDot } from '../parts';
import type { UiState } from '../types';

/** 퍼센트에서 + 부호만 뺀 모양 (금액 쪽에 이미 부호가 있을 때) */
const absPct = (x: number) => pct(Math.abs(x)).replace('+', '');
const signed = (n: number) => `${n > 0 ? '+' : ''}${money(n)}`;

/** 금액이 길어져도 한 줄에 들어가게 글자를 줄인다 */
const sizeClass = (text: string) => (text.length > 14 ? ' xlong' : text.length > 10 ? ' long' : '');

interface Holding {
  id: string;
  name: string;
  qty: string;
  price: number;
  value: number;
  rate: number;
  tag: string;
}

function holdings(c: Ctx): Holding[] {
  const v = viewNow(c);
  return Object.entries(c.s.holdings)
    .map(([id, h]) => {
      const d = c.sim.def(id)!;
      const value = holdingValue(v, id, h);
      const st = v.status[id];
      return {
        id, name: d.name, qty: qtyText(displayQty(d, h.qty), unitName(d)), price: v.priceKRW[id] ?? 0, value,
        rate: h.costBasis > 0 ? value / h.costBasis - 1 : 0,
        tag: st === 'delisted' ? '상장폐지' : st === 'defaulted' ? '부도' : '',
      };
    })
    .sort((a, b) => b.value - a.value);
}

const tag = (h: Holding) => (h.tag ? ` <span class="tag-bad">${h.tag}</span>` : '');

/** 총자산 금액 아래 줄: 지난달과 비교, 빚 안내 */
function totalNotes(c: Ctx, sm: Summary): string {
  const s = c.s;
  const change = s.assetHistory.length
    ? `<div class="delta num ${updown(sm.monthGain)}">지난달보다 ${signed(sm.monthGain)} (${absPct(sm.monthRate)})</div>`
    : '<div class="delta sub">1,000만 원으로 시작했어요</div>';
  return change + (s.loan > 0 ? `<div class="sub">빌린 돈 ${money(s.loan)}을 뺀 금액이에요</div>` : '');
}

function danger(c: Ctx, sm: Summary): string {
  const s = c.s;
  const ratio = Math.round(sm.collateral * 100);
  if (!s.marginShort && !sm.danger) return '';
  const text = s.marginShort
    ? `담보 비율이 ${ratio}%라서 140% 아래예요. 이틀 안에 채우지 못하면 강제로 팔려요 (반대매매). 빚을 갚아 주세요`
    : `담보 비율이 ${ratio}%예요. 140% 아래로 떨어지면 강제로 팔릴 수 있어요`;
  return `<div class="danger"${s.marginShort ? ' role="alert"' : ''}>${ICONS.warn}<span>${text}</span><button type="button" class="btn-small" data-action="loan-open">빚 갚기</button></div>`;
}

function assetChart(c: Ctx, w: number, h: number): string {
  const hist = [START_CASH, ...c.s.assetHistory];
  if (hist.length < 2) return '<p class="sub empty-chart">한 달이 지나면 그래프가 보여요</p>';
  return `${lineChart(hist, { w, h, label: `총자산 흐름, 지금 ${money(hist.at(-1)!)}` })}
<div class="chart-cap"><span>2025년 1월, 1,000만 원으로 시작</span><span>${formatYearMonth(c.s.assetHistory.length - 1)}</span></div>`;
}

export function newsTitle(c: Ctx): { title: string; lead: string; rumors: number } {
  const r = lastResult(c);
  if (!r) return { title: '1,000만 원 들고 2025년 1월로', lead: '처음이라면 눌러서 읽어 보세요', rumors: 0 };
  let rumors = r.rumors.length;
  if (skillLevel(c.s, 'rumor_early') > 0 && c.s.phase !== 'finished') rumors += c.sim.get(c.s.monthIndex).rumors.length;
  return { title: r.news.headline || '이번 달 소식', lead: r.news.lead, rumors: Math.min(3, rumors) };
}

const rumorTag = (n: number) => (n ? `<span class="rumor-count">소문 ${n}개</span>` : '');

function scheduleText(x: ScheduleItem): { title: string; desc: string } {
  const e = x.expected;
  const odds = e ? `그대로 ${Math.round(e.hold * 100)}%, 올림 ${Math.round(e.hike * 100)}%, 내림 ${Math.round(e.cut * 100)}%` : '';
  switch (x.kind) {
    case 'FOMC': return { title: '미국이 금리를 정해요', desc: odds };
    case 'BOK': return { title: '한국은행이 금리를 정해요', desc: odds };
    case 'earnings': return { title: '실적 발표가 시작돼요', desc: '회사들이 얼마나 벌었는지 알려요' };
    case 'halving': return { title: '비트코인 반감기가 와요', desc: '새로 캐는 양이 절반이 돼요' };
    default: return { title: x.title, desc: '새로 상장하는 날이에요' };
  }
}

const event = (box: string, title: string, desc: string, button = '') =>
  `<li class="event">${box}<div class="event-text"><b>${esc(title)}</b>${desc ? `<span class="sub">${esc(desc)}</span>` : ''}</div>${button}</li>`;
const wordBox = (word: string) => `<span class="datebox word">${word}</span>`;
const dateBox = (d: string) => `<span class="datebox"><small>${+d.slice(4, 6)}월</small><b>${+d.slice(6, 8)}</b></span>`;

function events(c: Ctx): string {
  const s = c.s;
  const out: string[] = [];
  if (s.phase !== 'finished') {
    for (const o of openIpoOffers(c.sim, s.monthIndex)) {
      if (s.ipo.some((a) => a.assetId === o.assetId)) continue;
      out.push(event(wordBox('청약'), `${o.name} 공모주`, `공모가 ${price(o.offerPrice)}. 이번 달 안에 신청해야 하고, 신청한 만큼 다 받지는 못해요`,
        `<button type="button" class="btn-small brand" data-action="ipo-open" data-arg="${esc(o.assetId)}">청약하기</button>`));
    }
  }
  for (const a of s.ipo) out.push(event(wordBox('대기'), `${a.name} 상장 대기`, `${a.qty}주, 공모가 ${price(a.offerPrice)}. 상장하면 내 투자에 들어와요`));
  for (const o of s.orders) {
    const d = c.sim.def(o.assetId)!;
    out.push(event(wordBox('예약'), `${d.name} ${qtyText(displayQty(d, o.qty), unitName(d))} ${o.side === 'buy' ? '구매' : '판매'}${o.leverage > 1 ? ` (빚투 ${o.leverage}배)` : ''}`,
      `${price(o.limit)}에 닿으면 체결되고, 못 닿으면 취소돼요`,
      `<button type="button" class="btn-small" data-action="cancel-order" data-arg="${o.id}">예약 취소</button>`));
  }
  for (const x of lastResult(c)?.schedule ?? []) {
    const t = scheduleText(x);
    out.push(event(dateBox(x.date), t.title, t.desc));
  }
  return out.length ? `<ul class="events">${out.join('')}</ul>` : '<p class="sub">이번 달엔 큰 일정이 없어요</p>';
}

function aiRow(c: Ctx): string {
  const r = lastResult(c);
  let title = 'AI 지수';
  let desc = 'AI에 돈과 관심이 얼마나 몰렸는지 보여 줘요';
  if (r) {
    const v = r.macro.aiIndex;
    title = `AI 지수 ${Math.round(v)}점`;
    if (c.s.monthIndex >= 2) {
      const diff = Math.round(v - c.sim.get(c.s.monthIndex - 2).macro.aiIndex);
      desc = diff === 0 ? '지난달과 같아요' : `지난달보다 ${Math.abs(diff)}점 ${diff > 0 ? '올랐어요' : '내렸어요'}`;
    }
  }
  return `<button type="button" class="link-row" data-action="go" data-arg="index"><span class="event-text"><b>${title}</b><span class="sub">${desc}</span></span>${ICONS.next}</button>`;
}

function goals(c: Ctx, sm: Summary): string {
  return titleGoals(c.s.titles, sm.net, c.s.donatedTotal).map((g) => {
    const goal = `${g.kind === 'donation' ? '기부 ' : ''}${money(g.goal)}`;
    const head = g.left > 0 ? `${goal}까지 ${money(g.left)} 남았어요` : `${goal}을 채웠어요`;
    const sub = g.left > 0 ? `${g.kind === 'donation' ? '다 채우면' : '다 모으면'} ‘${g.name}’ 칭호를 받아요` : `달이 지나면 ‘${g.name}’ 칭호를 받아요`;
    return `<div class="goal"><h3>${head}</h3><div class="bar" role="progressbar" aria-label="${esc(g.name)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.floor(g.frac * 100)}"><div style="width:${(g.frac * 100).toFixed(1)}%"></div></div><p class="sub">${esc(sub)}</p></div>`;
  }).join('');
}

/** 황금손 스위치와 다음 달 버튼 */
function actions(c: Ctx): string {
  const s = c.s;
  if (s.phase === 'finished') return '<button type="button" class="btn-big" data-action="final">최종 결과 보기</button>';
  const on = s.goldenHand.active;
  const left = goldenHandLeft(s);
  const used = !on && left <= 0;
  const many = getMods(s).goldenHandUses > 1;
  const desc = used ? '올해는 다 썼어요' : `이번 달 수익 1.5배, 손실 0.8배예요${many && !on ? `. 올해 ${left}번 남았어요` : ''}`;
  const next = toYearMonth(s.monthIndex + 1).month;
  const label = s.monthIndex >= LAST_MONTH_INDEX && s.phase === 'playing' ? '마지막 달 넘기기' : `${next}월로 넘어가기`;
  return `<div class="golden"><div class="event-text"><b id="golden-name">황금손 쓰기</b><span class="sub">${desc}</span></div>
<button type="button" class="switch" role="switch" aria-checked="${on}" aria-labelledby="golden-name" data-action="golden"${used ? ' disabled' : ''}><i></i></button></div>
<button type="button" class="btn-big" data-action="next">${on ? `황금손 쓰고 ${label}` : label}</button>`;
}

function cashRow(c: Ctx, phone: boolean): string {
  const s = c.s;
  const dep = s.deposit > 0 ? `<span class="sub">예금 ${money(s.deposit)}</span>` : '';
  const invest = phone ? '<button type="button" class="btn-small brand" data-action="go" data-arg="trade">투자하기</button>' : '';
  const loan = s.loan > 0
    ? `<div class="cash"><div class="event-text"><span class="sub">빌린 돈</span><b class="down">${money(s.loan)}</b></div><button type="button" class="btn-small" data-action="loan-open">빚 갚기</button></div>`
    : '';
  return `<div class="cash"><div class="event-text"><span class="sub">아직 안 쓴 돈</span><b>${money(s.cash)}</b>${dep}</div>
<div class="btns"><button type="button" class="btn-small" data-action="deposit-open">${phone ? '예금' : '예금하기'}</button>${invest}</div></div>${loan}`;
}

function emptyHoldings(c: Ctx): string {
  const first = !c.s.titles.includes('first_buy');
  return `<p class="sub">${first ? '아직 산 주식이 없어요' : '지금 가진 주식이 없어요'}</p><button type="button" class="btn-small brand" data-action="go" data-arg="trade">${first ? '첫 주식 고르기' : '주식 고르기'}</button>`;
}

const infiniteNote = (c: Ctx) => (c.s.phase === 'infinite' ? '<p class="sub note">무한 모드라서 순위표에는 안 올라가요</p>' : '');

function phoneHome(c: Ctx, ui: UiState): string {
  const s = c.s;
  const sm = summary(c);
  const amount = money(sm.net);
  const news = newsTitle(c);
  const list = holdings(c);
  const invested = list.reduce((a, h) => a + h.value, 0);
  const rows = list.map((h) => `<li><button type="button" class="stock-row" data-action="pick" data-arg="${esc(h.id)}">${stockDot(h.id, h.name)}
<span class="stock-name"><b>${esc(h.name)}${tag(h)}</b><span class="sub num">${h.qty}</span></span>
<span class="stock-val"><b class="num">${money(h.value)}</b><span class="num ${updown(h.rate)}">${pct(h.rate)}</span></span></button></li>`).join('');
  const goalHtml = goals(c, sm);
  return `<div class="home">
<header class="home-head"><h1>${formatYearMonth(shownMonth(s))}</h1><button type="button" class="me-btn" data-action="go" data-arg="profile" aria-label="프로필"><span>Lv.${s.level}</span>${avatar(s.profile.color, s.profile.nickname, 40)}</button></header>
<section class="total" aria-label="총자산"><span class="sub">내 총자산</span>
<button type="button" class="total-btn" data-action="asset-chart" aria-expanded="${ui.assetOpen}"><span class="big-money${sizeClass(amount)}">${amount}</span></button>
${totalNotes(c, sm)}${ui.assetOpen ? `<div class="total-chart">${assetChart(c, 342, 150)}</div>` : ''}${danger(c, sm)}</section>
<button type="button" class="news-row" data-action="news-open"><span class="news-ico">${ICONS.news}</span><span class="event-text"><b>${esc(news.title)}</b><span class="sub clamp">${esc(news.lead)}</span>${rumorTag(news.rumors)}</span>${ICONS.next}</button>
<div class="band"></div>
<section class="block" aria-label="내 투자"><div class="block-head"><h2>내 투자</h2><b class="num">${money(invested)}</b></div>
${list.length ? `<ul class="stock-list">${rows}</ul>` : emptyHoldings(c)}
${cashRow(c, true)}</section>
<div class="band"></div>
<section class="block" aria-label="이번 달에 있을 일"><h2>이번 달에 있을 일</h2>${events(c)}${aiRow(c)}</section>
${goalHtml ? `<div class="band"></div><section class="block" aria-label="다음 목표">${goalHtml}</section>` : ''}
${infiniteNote(c)}
<div class="dock">${actions(c)}</div>
</div>`;
}

function pcHome(c: Ctx): string {
  const s = c.s;
  const sm = summary(c);
  const amount = money(sm.net);
  const news = newsTitle(c);
  const list = holdings(c);
  const invested = list.reduce((a, h) => a + h.value, 0);
  const rows = list.map((h) => `<tr class="click" data-action="pick" data-arg="${esc(h.id)}">
<th scope="row"><button type="button" class="stock-link">${stockDot(h.id, h.name)}<span class="stock-name"><b>${esc(h.name)}${tag(h)}</b><span class="sub num">${h.qty}</span></span></button></th>
<td class="num">${price(h.price)}</td><td class="num strong">${money(h.value)}</td><td class="num strong ${updown(h.rate)}">${pct(h.rate)}</td></tr>`).join('');
  return `<div class="home-pc">
<section class="total" aria-label="총자산"><span class="sub">내 총자산</span><div class="big-money${sizeClass(amount)}">${amount}</div>
${totalNotes(c, sm)}${danger(c, sm)}<div class="total-chart">${assetChart(c, 840, 230)}</div>${infiniteNote(c)}</section>
<section class="inv" aria-label="내 투자"><div class="block-head"><h2>내 투자 <span class="num">${money(invested)}</span></h2><button type="button" class="btn-small brand" data-action="go" data-arg="trade">투자하기</button></div>
${list.length ? `<table class="holding-table"><thead><tr><th scope="col">종목</th><th scope="col">지금 가격</th><th scope="col">내 금액</th><th scope="col">수익률</th></tr></thead><tbody>${rows}</tbody></table>` : emptyHoldings(c)}</section>
<aside class="side-panel" aria-label="이번 달"><h2>${formatYearMonth(shownMonth(s))}</h2>
<div class="news-box"><b>${esc(news.title)}</b><p class="sub">${esc(news.lead)}</p><button type="button" class="text-btn" data-action="news-open">신문 더 보기</button>${rumorTag(news.rumors)}</div>
${events(c)}
${cashRow(c, false)}
${goals(c, sm)}
<div class="side-actions">${actions(c)}</div></aside>
</div>`;
}

export function mainScreen(c: Ctx, ui: UiState, phone: boolean): string {
  return phone ? phoneHome(c, ui) : pcHome(c);
}

// 투자 화면: 종목 목록, 종목 화면, 사기·팔기 화면
// 폰은 셋을 한 화면씩, 768~1099px은 목록+종목 (주문은 따로), 1100px부터는 세 칸

import { formatYearMonth, LAST_REAL_MONTH_INDEX } from '../../core/calendar';
import { MARGIN } from '../../core/config';
import { getMods } from '../../core/mods';
import {
  displayQty, holdingValue, IPO_DEPOSIT_RATE, marginEligible, maxBuyQty, quoteBuy, quoteSell, unitsOf,
  type BuyQuote, type Leverage, type SellQuote,
} from '../../core/trade';
import { openIpoOffers } from '../../core/turn';
import type { AssetDef } from '../../engine/types';
import { candleChart, lineChart } from '../charts';
import { barsAdjusted, lastResult, listAssets, monthChange, priceSeries, TRADE_TABS, unitName, viewNow, type ChartRange, type Ctx } from '../data';
import { esc, money, num, pct, price, qtyText, updown, won } from '../format';
import { ICONS } from '../icons';
import { stockDot } from '../parts';
import type { UiState } from '../types';

export type Layout = 'phone' | 'narrow' | 'wide';

/** 입력한 수량(화면 단위) → 최소 단위 정수 */
export function parseQty(d: AssetDef, text: string): number {
  const t = text.replace(/,/g, '').trim();
  if (!/^\d*(\.\d*)?$/.test(t) || t === '' || t === '.') return 0;
  const v = Number(t);
  const u = unitsOf(d);
  if (u === 1) return Number.isInteger(v) ? v : Math.floor(v);
  return Math.floor(v * u + 1e-6);
}

export const parseWon = (text: string): number => {
  const t = text.replace(/[,\s원]/g, '');
  return /^\d+$/.test(t) ? Number(t) : 0;
};

/** 숫자판에서 한 번 누른 결과. decimals는 소수점 아래 자릿수 (0이면 소수점 없음) */
export function typeKey(current: string, key: string, decimals: number): string {
  const cur = current.replace(/,/g, '');
  if (key === 'clear') return '';
  if (key === 'back') return cur.slice(0, -1);
  if (key === '.') return decimals === 0 || cur.includes('.') ? cur : `${cur || '0'}.`;
  if (!/^\d$/.test(key)) return cur;
  if (cur === '0') return key;
  const [int = '', frac] = cur.split('.');
  if (frac !== undefined) return frac.length >= decimals ? cur : cur + key;
  return int.length >= 12 ? cur : cur + key;
}

/** 쳐 넣은 그대로, 정수 부분에만 쉼표 */
function typed(text: string): string {
  const [int = '', frac] = text.replace(/,/g, '').split('.');
  const head = int === '' ? '0' : Number(int).toLocaleString('ko-KR');
  return frac === undefined ? head : `${head}.${frac}`;
}

/** 조사: 5주를, 3g을 */
const objectJosa = (unit: string) => (unit === 'g' ? '을' : '를');
export const qtyObject = (d: AssetDef, units: number) => `${qtyText(displayQty(d, units), unitName(d))}${objectJosa(unitName(d))}`;

/** 지금 보이는 가격이 실제 시세인지 (지난달 기준) */
export function priceNote(c: Ctx, virtual = false): string {
  const m = c.s.monthIndex - 1;
  if (virtual || m > LAST_REAL_MONTH_INDEX) return '게임이 만든 가격이에요. 실제 주가가 아니에요';
  if (m === LAST_REAL_MONTH_INDEX) return '12월 중순까지는 실제 시세고, 그 뒤는 게임이 만든 가격이에요';
  return '실제 시세예요';
}

const statusReason = (st: string | undefined): string =>
  st === 'delisted' ? '상장폐지된 종목이라 사고팔 수 없어요'
    : st === 'defaulted' ? '부도가 난 종목이라 사고팔 수 없어요'
      : st === 'upcoming' ? '아직 상장하기 전이에요' : '지금은 거래가 멈춰서 사고팔 수 없어요';

const hotTag = (d: AssetDef) =>
  d.kind === 'theme' ? '<span class="tag-hot">급등주</span>' : d.virtual && d.kind === 'kr_stock' ? '<span class="tag-hot">새 상장</span>' : '';

/** 지금 주문창에 넣은 값으로 계산한 것. 사기·팔기 화면, 확인 창이 같이 쓴다 */
export interface Order {
  side: 'buy' | 'sell';
  reserve: boolean;
  lev: Leverage;
  canLev: boolean;
  /** 최소 단위 수량 */
  qty: number;
  limit: number;
  price: number;
  /** 주문 값 (원). 견적이 없으면 수량×가격 */
  amount: number;
  buy?: BuyQuote;
  sell?: SellQuote;
  /** 빨갛게 알려 줄 문제 (없으면 '') */
  problem: string;
  /** 살 수 있는(가진) 수량을 넘음 */
  over: boolean;
  canGo: boolean;
}

export function orderState(c: Ctx, ui: UiState, d: AssetDef): Order {
  const v = viewNow(c);
  const s = c.s;
  const reserve = ui.mode === 'reserve';
  const canLev = marginEligible(d);
  const lev: Leverage = canLev && ui.side === 'buy' ? ui.lev : 1;
  const u = unitsOf(d);
  const qty = parseQty(d, ui.qty);
  const limit = reserve ? parseWon(ui.limit) : 0;
  const p = reserve && limit > 0 ? limit : v.priceKRW[d.id] ?? 0;
  const o: Order = { side: ui.side, reserve, lev, canLev, qty, limit, price: p, amount: Math.round((qty * p) / u), problem: '', over: false, canGo: false };
  if (v.status[d.id] !== 'active') return { ...o, problem: statusReason(v.status[d.id]) };
  const held = s.holdings[d.id]?.qty ?? 0;
  const reserved = reserve ? s.orders.filter((x) => x.assetId === d.id && x.side === 'sell').reduce((a, x) => a + x.qty, 0) : 0;
  const free = held - reserved;
  if (ui.side === 'sell' && free <= 0) return { ...o, problem: held > 0 ? '가진 수량을 모두 판매 예약해 뒀어요' : '가진 것이 없어서 팔 수 없어요' };
  if (qty <= 0) return o;
  if (reserve && !(limit > 0)) return { ...o, problem: '원하는 가격을 넣어 주세요' };
  if (ui.side === 'sell') {
    if (qty > free) return { ...o, over: true, problem: `${qtyText(displayQty(d, free), unitName(d))}까지 팔 수 있어요` };
    const q = quoteSell(s, v, d.id, qty, reserve ? limit : undefined);
    return q.ok ? { ...o, sell: q, amount: q.gross, canGo: true } : { ...o, problem: q.reason };
  }
  const q = quoteBuy(s, v, d.id, qty, lev, reserve ? limit : undefined);
  if (q.ok) return { ...o, buy: q, amount: q.gross, canGo: true };
  if (!reserve) {
    const max = maxBuyQty(s, v, d.id, lev);
    if (qty > max) {
      return { ...o, over: true, problem: max > 0 ? `지금 돈으로는 ${qtyText(displayQty(d, max), unitName(d))}까지 살 수 있어요` : `지금 돈으로는 1${unitName(d)}도 살 수 없어요` };
    }
  }
  return { ...o, problem: q.reason };
}

// ------------------------------------------------------------------ 목록
/** 목록의 종목 줄 (검색할 때는 이 부분만 다시 그린다. 한글 입력이 끊기지 않게) */
export function listRows(c: Ctx, ui: UiState, selected: string | null = ui.sel): string {
  const q = ui.search.trim().toLowerCase();
  const shown = listAssets(c, ui.tab).filter((d) => (ui.sector === '전체' || d.sector === ui.sector) && (!q || d.name.toLowerCase().includes(q)));
  if (!shown.length) return '<li class="sub list-empty">찾는 종목이 없어요</li>';
  const v = viewNow(c);
  return shown.map((d) => {
    const ch = d.kind === 'deposit' ? null : monthChange(c, d.id);
    const h = c.s.holdings[d.id];
    const held = d.kind === 'deposit' ? (c.s.deposit > 0 ? `<span class="held">${money(c.s.deposit)} 있어요</span>` : '')
      : h ? `<span class="held">${qtyText(displayQty(d, h.qty), unitName(d))} 있어요</span>` : '';
    const st = v.status[d.id] !== 'active' && d.kind !== 'deposit' ? '<span class="tag-hot">거래 정지</span>' : '';
    const value = d.kind === 'deposit' ? `연 ${num(lastResult(c)?.macro.deposit ?? 3, 2)}%` : price(v.priceKRW[d.id] ?? 0);
    return `<li><button type="button" class="stock-row" data-action="pick" data-arg="${esc(d.id)}"${d.id === selected ? ' aria-current="true"' : ''}>${stockDot(d.id, d.name)}
<span class="stock-name"><b>${esc(d.name)} ${held}${hotTag(d)}${st}</b><span class="sub">${esc(d.sector)}</span></span>
<span class="stock-val"><b class="num">${value}</b>${ch === null ? '' : `<span class="num ${updown(ch)}">${pct(ch)}</span>`}</span></button></li>`;
  }).join('');
}

const tabs = (ui: UiState) =>
  `<div class="kind-tabs" role="group" aria-label="종류" data-scroll="kinds">${TRADE_TABS.map((t) => `<button type="button" class="pill" data-action="tab" data-arg="${t.id}" aria-pressed="${ui.tab === t.id}">${t.name}</button>`).join('')}</div>`;

function listPanel(c: Ctx, ui: UiState, selected: string | null): string {
  if (ui.tab === 'ipo') return `<section class="t-list" aria-label="공모주">${tabs(ui)}${ipoList(c)}</section>`;
  const all = listAssets(c, ui.tab);
  const sectors = ['전체', ...new Set(all.map((d) => d.sector))];
  const chips = sectors.length > 2
    ? `<div class="chips" role="group" aria-label="업종" data-scroll="chips-${ui.tab}">${sectors.map((x) => `<button type="button" class="chip" data-action="sector" data-arg="${esc(x)}" aria-pressed="${ui.sector === x}">${esc(x)}</button>`).join('')}</div>`
    : '';
  const virtual = all.length > 0 && all.every((d) => d.virtual);
  const mixed = !virtual && all.some((d) => d.virtual) && c.s.monthIndex - 1 <= LAST_REAL_MONTH_INDEX;
  const note = ui.tab === 'safe' && !virtual ? '' : `${priceNote(c, virtual)}${mixed ? '. 급등주와 새 상장은 게임이 만든 가격이에요' : ''}`;
  return `<section class="t-list" aria-label="종목 목록" data-scroll="list-${ui.tab}-${esc(ui.sector)}">
<label class="sr-only" for="search">종목 검색</label><input id="search" class="input" data-input="search" type="search" placeholder="종목 이름 검색" value="${esc(ui.search)}" autocomplete="off">
${tabs(ui)}${chips}
<ul class="stock-list" id="stock-rows">${listRows(c, ui, selected)}</ul>
${note ? `<p class="price-note">${note}</p>` : ''}
</section>`;
}

function ipoList(c: Ctx): string {
  const offers = openIpoOffers(c.sim, c.s.monthIndex);
  const bonus = getMods(c.s).ipoBonus;
  const rows = offers.map((o) => {
    const done = c.s.ipo.find((a) => a.assetId === o.assetId);
    return `<li class="ipo-row">${stockDot(o.assetId, o.name)}<span class="stock-name"><b>${esc(o.name)}</b><span class="sub">공모가 ${price(o.offerPrice)}</span>${done ? `<span class="ok">${done.qty}주를 배정받았어요 (${money(done.paid)})</span>` : ''}</span>
${done ? '' : `<button type="button" class="btn-small brand" data-action="ipo-open" data-arg="${esc(o.assetId)}">청약하기</button>`}</li>`;
  }).join('');
  const waiting = c.s.ipo.filter((a) => !offers.some((o) => o.assetId === a.assetId));
  return `<h1 class="q">공모주 청약</h1>
<p class="sub">새 회사가 상장하기 전에 정해진 값(공모가)으로 신청해요. 신청할 때 금액의 ${IPO_DEPOSIT_RATE * 100}%를 먼저 내고, 신청한 만큼 다 받지는 못해요. 상장 첫날 크게 오를 수도 떨어질 수도 있어요${bonus > 1 ? `. 청약 고수 스킬로 ${Math.round((bonus - 1) * 100)}% 더 받아요` : ''}</p>
${rows ? `<ul class="stock-list">${rows}</ul>` : '<p class="sub list-empty">지금 청약할 수 있는 공모주가 없어요. 신문에 청약 공고가 나면 여기에 생겨요</p>'}
${waiting.length ? `<h2 class="sec">상장을 기다리고 있어요</h2>${waiting.map((a) => `<div class="kv big"><span>${esc(a.name)}</span><b class="num">${a.qty}주</b></div>`).join('')}` : ''}`;
}

// ------------------------------------------------------------------ 종목
const RANGES: { id: ChartRange; name: string }[] = [
  { id: '3m', name: '3달' }, { id: '1y', name: '1년' }, { id: 'all', name: '처음부터' }, { id: 'candle', name: '캔들' },
];

const back = (action: string, label = '') =>
  `<div class="sub-head"><button type="button" class="back" data-action="${action}" aria-label="뒤로">${ICONS.back}</button>${label ? `<span class="sub num">${label}</span>` : ''}</div>`;

function chart(c: Ctx, ui: UiState, d: AssetDef, w: number, h: number): string {
  const empty = '<p class="sub empty-chart">한 달이 지나면 그래프가 보여요</p>';
  if (ui.range === 'candle') {
    const bars = barsAdjusted(c, d.id, 3);
    if (!bars.length) return empty;
    return `${candleChart(bars, `${d.name} 최근 3달 캔들 차트`, w, h)}
<div class="legend"><span><i style="background:var(--up)"></i>오른 날</span><span><i style="background:var(--down)"></i>내린 날</span><span>최근 3달, 하루에 하나</span></div>`;
  }
  const values = priceSeries(c, d.id, ui.range);
  if (values.length < 2) return empty;
  const name = RANGES.find((r) => r.id === ui.range)!.name;
  return lineChart(values, { w, h, label: `${d.name} ${name} 가격 그래프` });
}

function heldBlock(c: Ctx, d: AssetDef): string {
  const h = c.s.holdings[d.id];
  if (!h) return '';
  const value = holdingValue(viewNow(c), d.id, h);
  const gain = value - h.costBasis;
  const unit = unitName(d);
  const head = gain > 0 ? `지금까지 ${money(gain)} 벌었어요` : gain < 0 ? `지금까지 ${money(-gain)} 잃었어요` : '아직 번 돈도 잃은 돈도 없어요';
  const word = d.kind === 'coin' ? '코인' : d.kind === 'gold' ? '금' : d.kind === 'bond' ? '채권' : d.kind === 'etf' ? 'ETF' : '주식';
  const per = unit === '주' ? '한 주를' : `1${unit}${objectJosa(unit)}`;
  const rate = h.costBasis > 0 ? ` (${pct(gain / h.costBasis).replace('+', '')})` : '';
  return `<div class="band"></div><section class="block held-block" aria-label="내가 가진 것"><h2>${head}</h2>
<div class="kv big"><span>가진 ${word}</span><b class="num">${qtyText(displayQty(d, h.qty), unit)}</b></div>
<div class="kv big"><span>${per} 산 평균 가격</span><b class="num">${price((h.costBasis / h.qty) * unitsOf(d))}</b></div>
<div class="kv big"><span>지금 가치</span><b class="num">${won(value)}</b></div>
<div class="kv big"><span>수익</span><b class="num ${updown(gain)}">${gain > 0 ? '+' : ''}${won(gain)}${rate}</b></div>
<p class="sub small">평균 가격에는 살 때 낸 수수료가 들어 있어요</p></section>`;
}

function reservations(c: Ctx, d: AssetDef): string {
  const list = c.s.orders.filter((o) => o.assetId === d.id);
  if (!list.length) return '';
  return `<div class="band"></div><section class="block" aria-label="예약한 주문"><h2>예약해 둔 주문</h2>${list.map((o) =>
    `<div class="reserved"><span class="event-text"><b>${qtyText(displayQty(d, o.qty), unitName(d))} ${o.side === 'buy' ? '구매' : '판매'}${o.leverage > 1 ? ` (빚투 ${o.leverage}배)` : ''}</b><span class="sub">${price(o.limit)}에 닿으면 체결돼요</span></span>
<button type="button" class="btn-small" data-action="cancel-order" data-arg="${o.id}">예약 취소</button></div>`).join('')}</section>`;
}

function news(c: Ctx, d: AssetDef): string {
  const rows: string[] = [];
  for (let k = Math.max(0, c.s.monthIndex - 6); k < c.s.monthIndex; k++) {
    for (const e of c.sim.get(k).events) if (e.assetId === d.id) rows.push(`<li><span class="sub">${formatYearMonth(k)}</span><b>${esc(e.title)}</b></li>`);
  }
  return rows.length ? `<div class="band"></div><section class="block" aria-label="관련 소식"><h2>관련 소식</h2><ul class="news-list">${rows.slice(-5).reverse().join('')}</ul></section>` : '';
}

function depositBlock(c: Ctx, d: AssetDef): string {
  return `<header class="stock-head"><h1>${esc(d.name)}</h1><div class="stock-price">연 ${num(lastResult(c)?.macro.deposit ?? 3, 2)}%</div></header>
<p class="sub">넣어 둔 돈에 매달 이자가 붙어요 (이자에서 세금 15.4%를 떼요). 언제든 뺄 수 있어요 (게임에서는 간단하게 했어요)</p>
<div class="kv big"><span>지금 예금</span><b class="num">${won(c.s.deposit)}</b></div>
<div class="kv big"><span>아직 안 쓴 돈</span><b class="num">${won(c.s.cash)}</b></div>
<button type="button" class="btn-big" data-action="deposit-open">넣기·빼기</button>`;
}

function stockPanel(c: Ctx, ui: UiState, d: AssetDef, layout: Layout): string {
  const head = layout === 'phone' ? back('back-list') : '';
  if (d.kind === 'deposit') return `<article class="t-stock">${head}${depositBlock(c, d)}</article>`;
  const v = viewNow(c);
  const p = v.priceKRW[d.id] ?? 0;
  const ch = monthChange(c, d.id);
  const limitUp = barsAdjusted(c, d.id, 1).some((b) => b.lim === 1);
  const [w, h] = layout === 'phone' ? [342, 220] : [620, 280];
  const active = v.status[d.id] === 'active';
  const div = d.dividendYield >= 0.0005
    ? `<div class="band"></div><section class="block" aria-label="배당"><h2 class="sec">${c.s.holdings[d.id] ? '배당도 받아요' : '사면 배당도 받아요'}</h2><p class="sub">1년에 약 ${num(d.dividendYield * 100, d.dividendYield < 0.01 ? 2 : 1)}% (게임에서 정한 값), ${d.dividendMonths.join('·')}월에 들어와요</p></section>`
    : '';
  let bar = '';
  if (layout !== 'wide') {
    bar = !active ? `<div class="buybar one"><p class="reason">${statusReason(v.status[d.id])}</p></div>`
      : c.s.holdings[d.id] ? '<div class="buybar"><button type="button" class="btn-sell" data-action="side" data-arg="sell">판매하기</button><button type="button" class="btn-buy" data-action="side" data-arg="buy">구매하기</button></div>'
        : '<div class="buybar one"><button type="button" class="btn-buy" data-action="side" data-arg="buy">구매하기</button></div>';
  }
  return `<article class="t-stock">${head}
<header class="stock-head"><h1>${esc(d.name)} ${hotTag(d)}${limitUp ? '<span class="tag-hot">지난달 상한가</span>' : ''}</h1>
<div class="stock-price">${price(p)}</div>
${ch === null ? '<div class="delta sub">첫 달이에요</div>' : `<div class="delta num ${updown(ch)}">지난달보다 ${pct(ch)}</div>`}</header>
<div class="chart-box">${chart(c, ui, d, w, h)}</div>
<div class="ranges" role="group" aria-label="기간">${RANGES.map((r) => `<button type="button" data-action="range" data-arg="${r.id}" aria-pressed="${ui.range === r.id}">${r.name}</button>`).join('')}</div>
${heldBlock(c, d)}${reservations(c, d)}${div}${news(c, d)}
<p class="price-note">${d.currency === 'USD' ? '달러 가격을 그때 환율로 바꾼 값이에요<br>' : ''}${priceNote(c, d.virtual)}</p>
${bar}</article>`;
}

// ------------------------------------------------------------------ 사기·팔기
const QUESTION_UNIT: Record<string, string> = { 주: '몇 주', 개: '몇 개', g: '몇 g', 좌: '몇 좌' };

function numpad(decimal: boolean): string {
  const key = (k: string, label = k, extra = '') => `<button type="button" data-action="key" data-arg="${k}"${extra}>${label}</button>`;
  return `<div class="numpad" role="group" aria-label="숫자판">${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => key(k)).join('')}${decimal ? key('.') : key('clear', '<span>지우기</span>')}${key('0')}${key('back', ICONS.back, ' aria-label="한 글자 지우기"')}</div>`;
}

function orderPanel(c: Ctx, ui: UiState, d: AssetDef, layout: Layout): string {
  if (d.kind === 'deposit') {
    return layout === 'wide' ? '' : `<section class="t-order">${back('order-back')}${depositBlock(c, d)}</section>`;
  }
  const v = viewNow(c);
  const now = v.priceKRW[d.id] ?? 0;
  const o = orderState(c, ui, d);
  const unit = unitName(d);
  const buying = o.side === 'buy';
  const verb = buying ? '구매' : '판매';
  const phone = layout === 'phone';
  const side = layout === 'wide'
    ? `<div class="sidesel" role="group" aria-label="사기 팔기"><button type="button" class="b" data-action="side" data-arg="buy" aria-pressed="${buying}">사기</button><button type="button" class="s" data-action="side" data-arg="sell" aria-pressed="${!buying}">팔기</button></div>`
    : back('order-back', `${esc(d.name)} ${price(now)}`);
  if (v.status[d.id] !== 'active') return `<section class="t-order" aria-label="주문">${side}<p class="reason">${o.problem}</p></section>`;
  const question = `${QUESTION_UNIT[unit]} ${buying ? '살까요?' : '팔까요?'}`;
  const mode = `<button type="button" class="btn-small mode-btn" data-action="mode" data-arg="${o.reserve ? 'now' : 'reserve'}">${o.reserve ? '가격 정해서 예약하기' : '지금 가격으로'}${ICONS.swap}</button>`;
  const limitField = !o.reserve ? ''
    : phone
      ? `<button type="button" class="limit-pick" data-action="pad" data-arg="limit" aria-pressed="${ui.pad === 'limit'}"><span class="sub">원하는 가격 (1${unit}에)</span><b class="num">${ui.limit ? won(parseWon(ui.limit)) : '0원'}</b></button>`
      : `<label class="field">원하는 가격 (1${unit}에, 원)<input id="limit" data-input="limit" inputmode="numeric" autocomplete="off" value="${esc(ui.limit)}" placeholder="${Math.round(now)}"></label>`;
  const qtyField = phone
    ? `<button type="button" class="big-qty${o.over ? ' over' : ''}${ui.qty ? '' : ' empty'}" data-action="pad" data-arg="qty"${o.reserve ? ` aria-pressed="${ui.pad === 'qty'}"` : ''}>${typed(ui.qty)}${unit}</button>`
    : `<label class="qty-field${o.over ? ' over' : ''}"><span class="sr-only">수량 (${unit})</span><input id="qty" data-input="qty" inputmode="decimal" autocomplete="off" value="${esc(ui.qty)}" placeholder="0"><span>${unit}</span></label>`;
  const held = c.s.holdings[d.id]?.qty ?? 0;
  const under = o.problem ? `<p class="problem" role="status">${esc(o.problem)}</p>`
    : o.qty > 0 ? `<p class="sub total-line">모두 ${won(o.amount)}이에요${o.buy && o.buy.loan > 0 ? `. 내 돈은 ${won(o.buy.cash)}이 나가요` : ''}</p>`
      : `<p class="sub total-line">${buying ? `아직 안 쓴 돈 ${money(c.s.cash)}` : `가진 수량 ${qtyText(displayQty(d, held), unit)}`}</p>`;
  const quick = `<div class="quick" role="group" aria-label="수량 빨리 넣기">${[10, 25, 50, 100].map((f) => `<button type="button" data-action="qfrac" data-arg="${f}">${f === 100 ? '최대' : `${f}%`}</button>`).join('')}</div>`;
  const moneyPick = buying && o.canLev
    ? `<div class="money-pick"><b>무슨 돈으로 살까요?</b><div class="seg" role="group" aria-label="무슨 돈으로">${([1, 2, 3] as const).map((l) => `<button type="button" data-action="lev" data-arg="${l}" aria-pressed="${o.lev === l}">${l === 1 ? '내 돈만' : `빚투 ${l}배`}</button>`).join('')}</div></div>`
    : '';
  const risk = o.lev > 1 ? '<p class="problem">돈을 빌려서 사요. 이자가 붙고, 가격이 많이 떨어지면 주식이 강제로 팔려요</p>' : '';
  const feeNote = `<p class="sub small">${buying ? '수수료는 구매하기' : '수수료와 세금은 판매하기'} 전에 한 번 더 알려 드려요</p>`;
  const label = o.qty > 0 ? `${qtyText(displayQty(d, o.qty), unit)} ` : '';
  const go = `<button type="button" class="${buying ? 'btn-buy' : 'btn-sell'} order-go" data-action="review"${o.canGo ? '' : ' disabled'}>${label}${o.reserve ? `${verb} 예약하기` : `${verb}하기`}</button>`;
  return `<section class="t-order" aria-label="주문">${side}
<h1 class="q">${question}</h1>${mode}${limitField}${qtyField}${under}${quick}${moneyPick}${risk}${feeNote}
${phone ? numpad(unitsOf(d) > 1) : ''}${go}</section>`;
}

/** 확인 창에 보여 줄 내용 (지금 주문창에 넣은 값 그대로) */
export function confirmInfo(c: Ctx, ui: UiState): { title: string; rows: string; button: string } | null {
  const d = ui.sel ? c.sim.def(ui.sel) : undefined;
  if (!d) return null;
  const o = orderState(c, ui, d);
  if (!o.canGo) return null;
  const s = c.s;
  const verb = o.side === 'buy' ? '구매' : '판매';
  const row = (k: string, val: string, cls = '') => `<div class="kv big"><span>${k}</span><b class="num ${cls}">${val}</b></div>`;
  const total = (k: string, val: string) => `<div class="kv big total-row"><span>${k}</span><b class="num">${val}</b></div>`;
  let rows = o.reserve ? row('예약 가격', `${price(o.limit)}`) : row('지금 가격', price(o.price));
  if (o.buy) {
    const q = o.buy;
    rows += row('종목 값', won(q.gross)) + row(q.fxFee ? '수수료와 환전 비용' : '수수료', won(q.fee + q.fxFee));
    if (q.impact > 0) rows += row('내 주문 때문에 비싸져요', `+${pct(q.impact, 2).slice(1)}`, 'up');
    if (q.loan > 0) rows += row(`빌리는 돈 (이자 연 ${num(MARGIN.yearlyRate * 100 * (1 - getMods(s).loanRateDiscount), 1)}%)`, won(q.loan), 'down');
    rows += total('내 돈에서 나가요', won(q.cash));
    if (q.loan > 0) rows += '<p class="problem">돈을 빌려서 사요. 이자가 붙고, 가격이 많이 떨어지면 주식이 강제로 팔려요 (반대매매)</p>';
  } else if (o.sell) {
    const q = o.sell;
    rows += row('판 값', won(q.gross)) + row(q.fxFee ? '수수료와 환전 비용' : '수수료', won(q.fee + q.fxFee));
    if (q.txTax) rows += row('증권거래세', won(q.txTax));
    if (q.withheld) rows += row('차익에 붙는 세금 15.4%', won(q.withheld));
    if (q.impact > 0) rows += row('내 주문 때문에 싸져요', `-${pct(q.impact, 2).slice(1)}`, 'down');
    rows += row('손익', `${q.gain >= 0 ? '+' : ''}${won(q.gain)}`, updown(q.gain)) + total('받는 돈', won(q.net));
    if (s.loan > 0) rows += '<p class="sub small">받은 돈으로 빌린 돈부터 갚아요</p>';
  }
  if (o.reserve) rows += '<p class="sub small">예약 가격으로 계산한 값이에요. 다음 달로 넘어갈 때 가격이 닿으면 체결되고, 못 닿으면 취소돼요. 그때 현금이 모자라도 취소돼요</p>';
  const what = qtyText(displayQty(d, o.qty), unitName(d));
  return {
    title: o.reserve ? `${d.name} ${what} ${verb}를 예약할까요?` : `${d.name} ${qtyObject(d, o.qty)} ${o.side === 'buy' ? '살까요?' : '팔까요?'}`,
    rows,
    button: `<button type="button" class="${o.side === 'buy' ? 'btn-buy' : 'btn-sell'}" data-action="exec">${o.reserve ? `${verb} 예약하기` : `${verb}하기`}</button>`,
  };
}

// ------------------------------------------------------------------ 화면
/** 폰에서 종목·주문 화면이면 아래 메뉴를 숨긴다 */
export const isSubPage = (ui: UiState, layout: Layout) => layout === 'phone' && ui.tab !== 'ipo' && (ui.phoneDetail || ui.orderOpen);

export function tradeScreen(c: Ctx, ui: UiState, layout: Layout): string {
  if (c.s.phase === 'finished') {
    return `<section class="t-list"><h1 class="q">판이 끝났어요</h1><p class="sub">홈에서 최종 결과를 보고, 무한 모드로 계속하면 다시 사고팔 수 있어요</p></section>`;
  }
  if (ui.tab === 'ipo') return `<div class="trade one">${listPanel(c, ui, null)}</div>`;
  const list = listAssets(c, ui.tab);
  if (!ui.sel || !list.some((d) => d.id === ui.sel)) {
    ui.sel = list[0]?.id ?? null;
    ui.orderOpen = false;
    ui.phoneDetail = false;
  }
  const d = ui.sel ? c.sim.def(ui.sel) : undefined;
  if (!d) return `<div class="trade one">${listPanel(c, ui, null)}</div>`;
  if (layout === 'phone') {
    if (ui.orderOpen) return orderPanel(c, ui, d, layout);
    return ui.phoneDetail ? stockPanel(c, ui, d, layout) : listPanel(c, ui, null);
  }
  if (layout === 'narrow') {
    return ui.orderOpen ? orderPanel(c, ui, d, layout) : `<div class="trade two">${listPanel(c, ui, d.id)}${stockPanel(c, ui, d, layout)}</div>`;
  }
  return `<div class="trade three">${listPanel(c, ui, d.id)}${stockPanel(c, ui, d, layout)}${orderPanel(c, ui, d, layout)}</div>`;
}

/** 수량 빨리 넣기 (10%, 25%, 50%, 최대) */
export function quickQty(c: Ctx, ui: UiState, id: string, frac: number): string {
  const d = c.sim.def(id);
  if (!d) return '';
  const v = viewNow(c);
  const lev = marginEligible(d) ? ui.lev : 1;
  let units: number;
  if (ui.side === 'buy') {
    const max = maxBuyQty(c.s, v, id, lev);
    units = Math.floor((max * frac) / 100);
  } else {
    const held = c.s.holdings[id]?.qty ?? 0;
    const reserved = ui.mode === 'reserve' ? c.s.orders.filter((o) => o.assetId === id && o.side === 'sell').reduce((a, o) => a + o.qty, 0) : 0;
    units = Math.floor(((held - reserved) * frac) / 100);
  }
  if (units <= 0) return '';
  const q = displayQty(d, units);
  return Number.isInteger(q) ? String(q) : q.toFixed(8).replace(/0+$/, '');
}

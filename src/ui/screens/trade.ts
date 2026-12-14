// 투자 화면: 탭, 섹터 필터와 검색, 종목 목록, 캔들 차트, 주문 패널

import { formatYearMonth } from '../../core/calendar';
import { MARGIN } from '../../core/config';
import {
  displayQty, IPO_DEPOSIT_RATE, marginEligible, maxBuyQty, quoteBuy, quoteSell, unitsOf,
  type Fail,
} from '../../core/trade';
import { openIpoOffers } from '../../core/turn';
import { getMods } from '../../core/mods';
import type { AssetDef } from '../../engine/types';
import { candleChart } from '../charts';
import { barsKRW, lastResult, listAssets, monthChange, TRADE_TABS, unitName, viewNow, type Ctx } from '../data';
import { esc, money, num, pct, price, qtyText, updown, won } from '../format';
import type { UiState } from '../types';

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

function listPanel(c: Ctx, ui: UiState): string {
  if (ui.tab === 'ipo') return ipoPanel(c);
  const all = listAssets(c, ui.tab);
  const sectors = ['전체', ...new Set(all.map((d) => d.sector))];
  const q = ui.search.trim().toLowerCase();
  const shown = all.filter((d) => (ui.sector === '전체' || d.sector === ui.sector) && (!q || d.name.toLowerCase().includes(q)));
  const v = viewNow(c);
  const rows = shown.map((d) => {
    const ch = monthChange(c, d.id);
    const held = c.s.holdings[d.id] ? ' <span class="tag-virtual" style="padding:0 6px">보유</span>' : '';
    const hot = d.kind === 'theme' ? '<span class="tag-hot">급등주</span>' : d.virtual && d.kind === 'kr_stock' ? '<span class="tag-hot">새 상장</span>' : '';
    const st = v.status[d.id] !== 'active' ? ' <span class="tag-hot">거래 정지</span>' : '';
    return `<tr class="click${ui.sel === d.id ? ' sel' : ''}" data-action="pick" data-arg="${esc(d.id)}"><th scope="row">${esc(d.name)}${hot}${held}${st}</th><td class="num">${d.kind === 'deposit' ? `연 ${num(lastResult(c)?.macro.deposit ?? 3, 2)}%` : price(v.priceKRW[d.id] ?? 0)}</td><td class="num ${ch === null ? 'flat' : updown(ch)}">${ch === null || d.kind === 'deposit' ? '-' : pct(ch)}</td></tr>`;
  }).join('');
  const chips = sectors.length > 2
    ? `<div class="tabs" role="group" aria-label="섹터">${sectors.map((x) => `<button type="button" class="chip" data-action="sector" data-arg="${esc(x)}" aria-pressed="${ui.sector === x}">${esc(x)}</button>`).join('')}</div>`
    : '';
  return `<section class="card list-card${ui.phoneDetail ? ' ph-hide' : ''}" aria-label="종목 목록">
<label class="sr-only" for="search">종목 검색</label><input id="search" class="input" data-input="search" placeholder="종목 이름 검색" value="${esc(ui.search)}" autocomplete="off">
${chips}
<div style="overflow-y:auto;max-height:560px"><table class="t"><thead><tr><th scope="col">종목</th><th scope="col">지금 가격</th><th scope="col">지난달</th></tr></thead><tbody>${rows || '<tr><td colspan="3" class="muted" style="text-align:center">찾는 종목이 없음</td></tr>'}</tbody></table></div>
</section>`;
}

function ipoPanel(c: Ctx): string {
  const offers = openIpoOffers(c.sim, c.s.monthIndex);
  const bonus = getMods(c.s).ipoBonus;
  const rows = offers.map((o) => {
    const done = c.s.ipo.find((a) => a.assetId === o.assetId);
    return `<div class="inset" style="display:flex;flex-direction:column;gap:8px"><h2 style="font-size:17px">${esc(o.name)}</h2>
<div class="kv"><span>공모가</span><span class="num">${price(o.offerPrice)}</span></div>
<div class="kv"><span>증거금</span><span>신청 금액의 ${IPO_DEPOSIT_RATE * 100}%</span></div>
${done ? `<div class="ok">청약 완료: ${done.qty}주 배정 (${money(done.paid)} 냄)</div>` : `<button type="button" class="btn-line" data-action="ipo-open" data-arg="${esc(o.assetId)}">청약하기</button>`}</div>`;
  }).join('');
  const waiting = c.s.ipo.filter((a) => !offers.some((o) => o.assetId === a.assetId));
  return `<section class="card list-card" aria-label="공모주"><h2>공모주 청약</h2>
<span class="muted" style="font-size:13px">새 회사가 상장하기 전에 공모가로 신청함. 신청한 수량의 일부만 배정되고, 상장 첫날 크게 오르거나 떨어질 수 있음.${bonus > 1 ? ` 청약 고수 스킬로 배정 ${Math.round((bonus - 1) * 100)}% 더 받음` : ''}</span>
${rows || '<span class="muted">지금 청약할 수 있는 공모주가 없음. 신문에 청약 공고가 나면 여기에 생김</span>'}
${waiting.length ? `<h2 style="font-size:15px">상장 기다리는 중</h2>${waiting.map((a) => `<div class="kv"><span>${esc(a.name)}</span><span class="num">${a.qty}주</span></div>`).join('')}` : ''}
</section>`;
}

function chartPanel(c: Ctx, ui: UiState, d: AssetDef): string {
  const v = viewNow(c);
  const p = v.priceKRW[d.id] ?? 0;
  const ch = monthChange(c, d.id);
  const bars = barsKRW(c, d.id, 3);
  const lastMonthBars = barsKRW(c, d.id, 1);
  const limitUp = lastMonthBars.some((b) => b.lim === 1);
  const evs: string[] = [];
  for (let k = Math.max(0, c.s.monthIndex - 6); k < c.s.monthIndex; k++) {
    for (const e of c.sim.get(k).events) if (e.assetId === d.id) evs.push(`<div class="sched"><span class="d num">${formatYearMonth(k).replace('년 ', '.').replace('월', '')}</span><span>${esc(e.title)}</span></div>`);
  }
  const h = c.s.holdings[d.id];
  const usd = d.currency === 'USD' ? `<span class="muted num" style="font-size:13px">달러 가격을 그때 환율로 바꾼 값</span>` : '';
  const info = d.kind === 'deposit'
    ? `<div class="inset">정기예금은 넣은 돈에 매달 이자가 붙음 (이자에서 15.4% 세금). 언제든 뺄 수 있음 (게임 단순화). 지금 금리 연 ${num(lastResult(c)?.macro.deposit ?? 3, 2)}%</div>`
    : `<div class="legend"><span><i style="background:var(--up)"></i>오른 날</span><span><i style="background:var(--down)"></i>내린 날</span>${d.priceLimit ? '<span><i style="background:var(--gold-light)"></i>상한가</span>' : ''}<span>최근 3달 하루 단위</span></div>`;
  return `<section class="card chart-card${ui.phoneDetail ? '' : ' ph-hide'}" aria-label="${esc(d.name)} 차트">
<button type="button" class="btn-soft only-phone" style="align-self:flex-start" data-action="back-list">← 목록</button>
<div style="display:flex;flex-wrap:wrap;gap:8px 16px;align-items:baseline"><h2 style="font-size:22px">${esc(d.name)}</h2><span class="muted">${esc(d.sector)}</span><span class="tag-virtual">가상 시세 · 실제 주가 아님</span></div>
${d.kind === 'deposit' ? '' : `<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:baseline"><span class="disp num" style="font-size:34px">${price(p)}</span><span class="num ${ch === null ? 'flat' : updown(ch)}">지난달 ${ch === null ? '-' : pct(ch)}</span>${usd}</div>`}
${limitUp ? '<div class="limit-stamp" aria-label="지난달 상한가">상한가</div>' : ''}
${d.kind === 'deposit' ? '' : candleChart(bars, `${d.name} 최근 3달 캔들 차트`)}
${info}
${h && d.kind !== 'deposit' ? `<div class="inset" style="display:flex;flex-direction:column;gap:4px"><div class="kv"><span>내가 가진 수량</span><span class="num">${qtyText(displayQty(d, h.qty), unitName(d))}</span></div><div class="kv"><span>산 금액 (수수료 포함)</span><span class="num">${won(h.costBasis)}</span></div><div class="kv"><span>평균 단가</span><span class="num">${price((h.costBasis / h.qty) * unitsOf(d))}</span></div></div>` : ''}
${d.dividendYield >= 0.0005 ? `<span class="muted" style="font-size:13px">배당: 연 약 ${num(d.dividendYield * 100, d.dividendYield < 0.01 ? 2 : 1)}% (게임 값), ${d.dividendMonths.join('·')}월에 줌</span>` : ''}
${evs.length ? `<div style="display:flex;flex-direction:column;gap:6px"><h2 style="font-size:15px">관련 소식</h2>${evs.slice(-5).join('')}</div>` : ''}
</section>`;
}

function fail(q: Fail): string {
  return `<div class="err" role="status">${esc(q.reason)}</div>`;
}

function orderPanel(c: Ctx, ui: UiState, d: AssetDef): string {
  if (d.kind === 'deposit') {
    return `<section class="card order-card${ui.phoneDetail ? '' : ' ph-hide'}" aria-label="예금"><h2>정기예금</h2>
<div class="kv"><span>지금 예금</span><span class="num">${won(c.s.deposit)}</span></div>
<div class="kv"><span>현금</span><span class="num">${won(c.s.cash)}</span></div>
<button type="button" class="btn-solid" data-action="deposit-open">넣기·빼기</button></section>`;
  }
  const v = viewNow(c);
  const s = c.s;
  const p = v.priceKRW[d.id] ?? 0;
  const u = unitsOf(d);
  const active = v.status[d.id] === 'active';
  const canLev = marginEligible(d);
  const lev = canLev ? ui.lev : 1;
  const qty = parseQty(d, ui.qty);
  const limit = ui.mode === 'reserve' ? parseWon(ui.limit) : 0;
  const atPrice = ui.mode === 'reserve' ? (limit > 0 ? limit : undefined) : undefined;
  const held = s.holdings[d.id]?.qty ?? 0;
  const reservedSell = s.orders.filter((o) => o.assetId === d.id && o.side === 'sell').reduce((a, o) => a + o.qty, 0);

  let sum = '';
  let canGo = false;
  if (!active) sum = '<div class="err">지금은 거래할 수 없는 종목</div>';
  else if (qty <= 0) sum = `<div class="muted" style="font-size:13px">수량을 넣으세요${u > 1 ? ' (소수점 8자리까지)' : ''}</div>`;
  else if (ui.mode === 'reserve' && !(limit > 0)) sum = '<div class="muted" style="font-size:13px">원하는 가격을 넣으세요</div>';
  else if (ui.side === 'buy') {
    const q = quoteBuy(s, v, d.id, qty, lev, atPrice);
    if (!q.ok) sum = fail(q);
    else {
      canGo = true;
      sum = `<div class="kv"><span>종목 값</span><span class="num">${won(q.gross)}</span></div>
<div class="kv"><span>수수료${q.fxFee ? ' + 환전 비용' : ''}</span><span class="num">${won(q.fee + q.fxFee)}</span></div>
${q.impact > 0 ? `<div class="kv"><span>내 주문 때문에 비싸짐</span><span class="num up">+${pct(q.impact, 2).slice(1)}</span></div>` : ''}
${q.loan > 0 ? `<div class="kv"><span>빌리는 돈 (연 ${num(MARGIN.yearlyRate * 100 * (1 - getMods(s).loanRateDiscount), 1)}%)</span><span class="num down">${won(q.loan)}</span></div>` : ''}
<div class="kv" style="font-weight:700"><span>내 현금에서 나감</span><span class="num">${won(q.cash)}</span></div>
${ui.mode === 'reserve' ? '<span class="muted" style="font-size:12px">체결될 때 현금이 모자라면 취소됨</span>' : ''}`;
    }
  } else {
    if (held - reservedSell < qty && ui.mode === 'reserve') sum = '<div class="err">팔 수량이 모자람 (예약해 둔 것 포함)</div>';
    else {
      const q = quoteSell(s, v, d.id, qty, atPrice);
      if (!q.ok) sum = fail(q);
      else {
        canGo = true;
        sum = `<div class="kv"><span>판 값</span><span class="num">${won(q.gross)}</span></div>
<div class="kv"><span>수수료${q.fxFee ? ' + 환전 비용' : ''}</span><span class="num">${won(q.fee + q.fxFee)}</span></div>
${q.txTax ? `<div class="kv"><span>증권거래세</span><span class="num">${won(q.txTax)}</span></div>` : ''}
${q.withheld ? `<div class="kv"><span>차익 세금 15.4%</span><span class="num">${won(q.withheld)}</span></div>` : ''}
${q.impact > 0 ? `<div class="kv"><span>내 주문 때문에 싸짐</span><span class="num down">-${pct(q.impact, 2).slice(1)}</span></div>` : ''}
<div class="kv"><span>손익</span><span class="num ${updown(q.gain)}">${q.gain >= 0 ? '+' : ''}${won(q.gain)}</span></div>
<div class="kv" style="font-weight:700"><span>받는 돈</span><span class="num">${won(q.net)}</span></div>
${s.loan > 0 ? '<span class="muted" style="font-size:12px">받은 돈으로 빚투 대출부터 갚음</span>' : ''}`;
      }
    }
  }
  const maxNote = ui.side === 'buy' ? `최대 ${qtyText(displayQty(d, maxBuyQty(s, v, d.id, lev)), unitName(d))}` : `가진 수량 ${qtyText(displayQty(d, held - (ui.mode === 'reserve' ? reservedSell : 0)), unitName(d))}`;
  const msg = ui.msg ? `<div class="${ui.msg.ok ? 'ok' : 'err'}" role="status">${esc(ui.msg.text)}</div>` : '';
  const go = ui.mode === 'reserve' ? `${ui.side === 'buy' ? '사기' : '팔기'} 예약` : ui.side === 'buy' ? '사기' : '팔기';
  return `<section class="card order-card${ui.phoneDetail ? '' : ' ph-hide'}" aria-label="주문">
<div class="sidesel" role="group" aria-label="사기 팔기"><button type="button" class="b" data-action="side" data-arg="buy" aria-pressed="${ui.side === 'buy'}">사기</button><button type="button" class="s" data-action="side" data-arg="sell" aria-pressed="${ui.side === 'sell'}">팔기</button></div>
<div class="seg" style="grid-template-columns:1fr 1fr" role="group" aria-label="주문 방식"><button type="button" data-action="mode" data-arg="now" aria-pressed="${ui.mode === 'now'}">지금 가격으로</button><button type="button" data-action="mode" data-arg="reserve" aria-pressed="${ui.mode === 'reserve'}">가격 정해 예약</button></div>
${ui.mode === 'reserve' ? `<label class="field">원하는 가격 (1${unitName(d)}당, 원)<input id="limit" data-input="limit" inputmode="numeric" autocomplete="off" value="${esc(ui.limit)}" placeholder="${Math.round(p)}"></label>` : `<div class="kv"><span>지금 가격</span><span class="num">${price(p)}</span></div>`}
<label class="field">수량 (${unitName(d)}) <span class="muted num" style="font-size:12px">${maxNote}</span><input id="qty" data-input="qty" inputmode="decimal" autocomplete="off" value="${esc(ui.qty)}" placeholder="0"></label>
<div class="seg qbtns" role="group" aria-label="수량 빨리 넣기">${[10, 25, 50, 100].map((f) => `<button type="button" data-action="qfrac" data-arg="${f}">${f === 100 ? '최대' : `${f}%`}</button>`).join('')}</div>
${ui.side === 'buy' ? (canLev ? `<div class="seg" style="grid-template-columns:repeat(3,1fr)" role="group" aria-label="빚투 배수">${([1, 2, 3] as const).map((l) => `<button type="button" data-action="lev" data-arg="${l}" aria-pressed="${lev === l}">${l === 1 ? '내 돈만' : `빚투 ${l}배`}</button>`).join('')}</div>` : '<span class="muted" style="font-size:12px">이 종목은 빚투로 살 수 없음</span>') : ''}
<div class="sum">${sum}</div>
${msg}
<button type="button" class="${ui.side === 'buy' ? 'btn-buy' : 'btn-sell'}" data-action="exec"${canGo ? '' : ' disabled'}>${go}</button>
</section>`;
}

export function tradeScreen(c: Ctx, ui: UiState): string {
  const tabs = TRADE_TABS.map((t) => `<button type="button" class="pill" data-action="tab" data-arg="${t.id}" aria-pressed="${ui.tab === t.id}">${t.name}</button>`).join('');
  let selId = ui.sel;
  const list = ui.tab === 'ipo' ? [] : listAssets(c, ui.tab);
  if (ui.tab !== 'ipo' && (!selId || !list.some((d) => d.id === selId))) selId = list[0]?.id ?? null;
  ui.sel = selId;
  const d = selId ? c.sim.def(selId) : undefined;
  if (c.s.phase === 'finished') {
    return `<div class="tabs">${tabs}<span class="tag-virtual">가상 시세 · 실제 주가 아님</span></div><section class="card"><h2>판이 끝남</h2><span class="muted">메인에서 최종 결산을 보고, 무한 모드로 계속하면 다시 거래할 수 있음</span></section>`;
  }
  return `<div class="tabs" role="group" aria-label="종류">${tabs}<span class="tag-virtual">가상 시세 · 실제 주가 아님</span></div>
<div class="trade-row">${listPanel(c, ui)}${d && ui.tab !== 'ipo' ? chartPanel(c, ui, d) + orderPanel(c, ui, d) : ''}</div>`;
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

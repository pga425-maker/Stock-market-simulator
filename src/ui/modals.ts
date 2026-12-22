// 창: 달 결과, 연말 결산, 최종 결산, 기부, 예금, 빚 갚기, 공모주 청약, 새 판

import { PASSWORD_MIN } from '../net/account';
import { PRACTICE } from '../practice';
import { formatYearMonth, LAST_REAL_MONTH_INDEX, toYearMonth } from '../core/calendar';
import { TAX } from '../core/config';
import { levelName, titleDef } from '../core/progress';
import { rumorHint, skillLevel } from '../core/skills';
import { START_CASH, type MonthNotice } from '../core/state';
import { IPO_DEPOSIT_RATE } from '../core/trade';
import { openIpoOffers } from '../core/turn';
import { TRACK_NAMES, type TrackId } from '../engine/scenario';
import type { Rumor } from '../engine/types';
import { lastResult, monthChange, summary, type Ctx } from './data';
import { esc, money, num, pct, price, updown, won } from './format';
import { ICONS } from './icons';
import { stockDot, titleBadge } from './parts';
import { confirmInfo } from './screens/trade';
import type { Modal, UiState } from './types';

const head = (title: string, closable = true) =>
  `<div class="modal-head"><h2 id="modal-title" class="disp">${esc(title)}</h2>${closable ? `<button type="button" class="x" data-action="close" aria-label="닫기">${ICONS.close}</button>` : ''}</div>`;

const titlesLine = (ids: string[]) =>
  ids.length ? `<div style="display:flex;flex-direction:column;gap:8px"><b>새 칭호</b><div style="display:flex;flex-wrap:wrap;gap:8px">${ids.map((id) => titleBadge(id)).join('')}</div></div>` : '';

/** 왼쪽 이름, 오른쪽 값 한 줄 */
const kv = (k: string, v: string, cls = '') => `<div class="kv${cls ? ` ${cls}` : ''}"><span>${k}</span>${v}</div>`;

const amountField = (ui: UiState, label: string, hint: string) =>
  `<label class="field">${esc(label)}<input id="amount" data-input="amount" inputmode="numeric" autocomplete="off" value="${esc(ui.amount)}" placeholder="0"></label>${hint ? `<span class="sub small num">${hint}</span>` : ''}`;

/** 결과 화면에서 빨간 글씨로 먼저 보여 주는 알림 */
const BAD_FIRST = new Set(['margin_call', 'forced_sale', 'delist', 'default']);

/** 지난달 동안 내가 가진 종목 중 가장 많이 오른 것과 내린 것. 오른 게 없으면 up은 비고, 내린 게 없으면 down이 빈다 */
export function movers(c: Ctx): { up: { id: string; ch: number } | null; down: { id: string; ch: number } | null; count: number } {
  const items = Object.keys(c.s.holdings)
    .map((id) => ({ id, ch: monthChange(c, id) }))
    .filter((x): x is { id: string; ch: number } => x.ch !== null)
    .sort((a, b) => b.ch - a.ch);
  const top = items[0];
  const bottom = items.at(-1);
  return { up: top && top.ch > 0 ? top : null, down: bottom && bottom.ch < 0 ? bottom : null, count: items.length };
}

function monthResult(c: Ctx, m: Extract<Modal, { kind: 'month' }>): string {
  const s = c.s;
  const l = m.log;
  const h = s.assetHistory;
  const end = h[l.monthIndex] ?? 0;
  const prev = l.monthIndex > 0 ? h[l.monthIndex - 1] ?? 0 : START_CASH;
  const gain = end - prev;
  const { year, month } = toYearMonth(l.monthIndex);
  const title = gain === 0
    ? '총자산이<br>그대로예요'
    : `<span class="count ${updown(gain)}" data-count="${Math.abs(gain)}">${money(Math.abs(gain))}</span><br>${gain > 0 ? '벌었어요' : '잃었어요'}`;

  const item = (n: MonthNotice) => `<li class="notice"><span class="k">${NOTICE_KIND[n.kind] ?? ''}</span><span>${esc(n.text)}</span></li>`;
  const bad = l.notices.filter((n) => BAD_FIRST.has(n.kind));
  // 칭호 알림은 회색 상자에서 보여 주므로 여기서는 뺀다
  const rest = l.notices.filter((n) => !BAD_FIRST.has(n.kind) && n.kind !== 'title');

  const mv = movers(c);
  const mover = (x: { id: string; ch: number }, word: string) => {
    const name = c.sim.def(x.id)?.name ?? x.id;
    return `<li class="mover">${stockDot(x.id, name)}<span>${word} <b>${esc(name)}</b></span><b class="num ${updown(x.ch)}">${pct(x.ch)}</b></li>`;
  };
  const many = mv.count > 1;
  const movs = [mv.up ? mover(mv.up, many ? '가장 많이 오른 건' : '오른 건') : '', mv.down ? mover(mv.down, many ? '가장 많이 내린 건' : '내린 건') : ''].join('');

  const titles = [...new Set([...m.newTitles, ...l.notices.filter((n) => n.kind === 'title').map((n) => n.text.replace(/^새 칭호: /, ''))])];
  const names = [...new Set(titles.map((x) => titleDef(x)?.name ?? x))];
  const rewards = [
    m.levelUp > 0 ? `<div class="kv"><span>레벨이 올랐어요</span><b>Lv.${s.level} ${esc(levelName(s.level))}</b></div>` : '',
    ...names.map((n) => `<div class="kv"><span>새 칭호를 받았어요</span><b>${esc(n)}</b></div>`),
  ].join('');

  const income = l.dividends + l.interest;
  const cost = (label: string, v: number) => `<div class="kv"><span>${label}</span><b class="num">${won(v)}</b></div>`;
  const costs = l.fees + l.taxes + l.loanInterest + income === 0
    ? `<p class="sub">${month}월엔 수수료와 세금을 내지 않았어요</p>`
    : `<div class="costs">${cost('수수료와 환전 비용', l.fees)}${cost('세금', l.taxes)}${l.loanInterest ? cost('빚투 이자', l.loanInterest) : ''}${income ? cost('받은 배당과 이자 (세금 떼기 전)', income) : ''}</div>`;

  const next = s.phase === 'finished' ? '최종 결과 보기' : month === 12 ? `${year}년 결산 보기` : `${month + 1}월 시작하기`;
  return `<div class="result-body">
<p class="sub">${year}년 ${month}월이 끝났어요</p>
<h2 id="modal-title" class="result-title">${title}</h2>
<p class="sub">총자산이 ${money(end)}이 됐어요 (${pct(prev > 0 ? gain / prev : 0)})</p>
${bad.length ? `<ul class="notices bad">${bad.map(item).join('')}</ul>` : ''}
${movs ? `<ul class="movers">${movs}</ul>` : ''}
${rewards ? `<div class="graybox">${rewards}</div>` : ''}
${rest.length ? `<ul class="notices">${rest.map(item).join('')}</ul>` : ''}
${costs}
</div>
<button type="button" class="btn-big" data-action="close">${next}</button>`;
}

/** 신문 전체 기사와 소문 */
function newsArticle(c: Ctx): string {
  const r = lastResult(c);
  const m = c.s.monthIndex;
  if (!r) {
    return `${head('모의경제신문')}<article class="article"><p class="sub">2025년 1월 창간호</p><h3>1,000만 원 들고 2025년 1월로</h3>
<p>2026년 12월 중순까지는 실제 시세고, 그 뒤는 게임이 만든 가격이에요. 투자에서 주식을 사고, 홈의 넘어가기 버튼을 누르면 한 달이 지나요.</p>
<ul class="article-items"><li>2035년 12월에 최종 결산을 해요</li><li>세금과 수수료도 진짜처럼 나가요</li><li>빚투(돈 빌려서 사기)는 많이 벌고 많이 잃어요</li></ul></article>`;
  }
  const { year, month } = toYearMonth(m - 1);
  const rumors: { r: Rumor; early: boolean }[] = r.rumors.map((x) => ({ r: x, early: false }));
  if (skillLevel(c.s, 'rumor_early') > 0 && c.s.phase !== 'finished') {
    for (const x of c.sim.get(m).rumors) rumors.push({ r: x, early: true });
  }
  const rumorBox = rumors.slice(0, 3).map(({ r: x, early }, i) => {
    const h = rumorHint(c.s, x, i);
    const hint = h ? `감: ${h.looksTrue ? '진짜 같아요' : '찌라시(헛소문) 같아요'} (맞을 확률 약 ${Math.round(h.accuracy * 100)}%)` : '진짜일 수도, 헛소문일 수도 있어요';
    return `<li class="rumor"><b>${early ? '미리 들은 소문' : '소문'}</b><span>${esc(x.text)}</span><small class="sub">${hint}</small></li>`;
  }).join('');
  return `${head('모의경제신문')}<article class="article">
<p class="sub">${year}년 ${month}월 마감호, ${m - 1 <= LAST_REAL_MONTH_INDEX ? '실제 기록 요약' : '가상 세계 뉴스'}${r.news.big ? ' <span class="tag-bad">큰 뉴스</span>' : ''}</p>
<h3>${esc(r.news.headline)}</h3><p>${esc(r.news.lead)}</p>
${r.news.items.length ? `<ul class="article-items">${r.news.items.slice(0, 3).map((it) => `<li><span class="sub">${esc(it.tag)}</span>${esc(it.title)}</li>`).join('')}</ul>` : ''}
${rumorBox ? `<ul class="rumors">${rumorBox}</ul>` : ''}
</article>`;
}

const NOTICE_KIND: Record<string, string> = {
  fill: '체결', cancel: '취소', dividend: '배당', interest: '이자', loan: '대출', margin_call: '담보 부족',
  forced_sale: '반대매매', split: '분할', delist: '상장폐지', default: '부도', ipo: '공모주', tax: '세금', bonus: '스킬', title: '칭호',
};

function body(c: Ctx, ui: UiState, m: Modal): string {
  const s = c.s;
  switch (m.kind) {
    case 'month':
      return monthResult(c, m);
    case 'news':
      return newsArticle(c);
    case 'year': {
      const r = m.report;
      const g = r.capitalGainsTax;
      const rate = r.startAssets > 0 ? r.endAssets / r.startAssets - 1 : 0;
      const l = r.ledger;
      // 기부 공제로 돌려받은 돈까지 뺀, 올해 실제로 낸 세금
      const gains = g.kr + g.us + g.coin + g.gold;
      const refund = Math.max(0, r.donationCredit - (gains - r.taxPaid));
      const taxTotal = r.taxPaid + l.withheld + l.txTax - refund;
      const title = pct(rate) === '0.0%'
        ? `${r.year}년엔 총자산이<br>그대로예요`
        : `${r.year}년에 <span class="${updown(rate)} num">${pct(Math.abs(rate)).replace('+', '')}</span><br>${rate > 0 ? '벌었어요' : '잃었어요'}`;
      return `<h2 id="modal-title" class="result-title">${title}</h2>
<p class="sub">총자산 ${money(r.startAssets)}이 ${money(r.endAssets)}이 됐어요</p>
<div class="graybox">${kv('받은 스킬 포인트', `<b class="num">+${m.points}</b>`)}</div>
${titlesLine(m.newTitles)}
${kv('올해 낸 세금', `<b class="num">${won(taxTotal)}</b>`, 'big total-row')}
<details class="tax"><summary>세금 자세히 보기</summary>
<p class="sub">실제로는 다음 해 5월에 신고하지만 게임에서는 지금 내요</p>
${g.kr ? kv('대주주 양도세 (국내)', `<span class="num">${won(g.kr)}</span>`) : ''}
${kv('해외 주식 양도세 (250만 원 공제 뒤 22%)', `<span class="num">${won(g.us)}</span>`)}
${g.coin ? kv('코인 과세', `<span class="num">${won(g.coin)}</span>`) : ''}
${g.gold ? kv('금 과세', `<span class="num">${won(g.gold)}</span>`) : ''}
${r.donationCredit ? kv('기부 세액공제', `<span class="num up">-${won(r.donationCredit)}</span>`) : ''}
${kv('낸 양도세', `<b class="num">${won(r.taxPaid)}</b>`)}
${kv(`1년 동안 떼인 세금 (배당·이자 ${TAX.interestDividend * 100}%)`, `<span class="num">${won(l.withheld)}</span>`)}
${kv('증권거래세', `<span class="num">${won(l.txTax)}</span>`)}
${refund ? kv('기부 공제로 돌려받은 세금', `<span class="num">-${won(refund)}</span>`) : ''}
${kv('수수료·환전 비용 (세금 아님)', `<span class="num">${won(l.fees + l.fxFees)}</span>`)}
${kv('받은 배당·이자', `<span class="num">${won(l.dividends + l.interest)}</span>`)}
${kv('올해 기부', `<span class="num">${won(l.donated)}</span>`)}</details>
<button type="button" class="btn-big" data-action="close">확인</button>`;
    }
    case 'final': {
      const sm = summary(c);
      const rv = c.sim.reveal();
      const acts = rv.acts.filter((a) => a.end >= 24).map((a) => `<li><span class="sub num">${formatYearMonth(a.start)}부터</span><span>${esc(a.name)}</span></li>`).join('');
      return `${head('2035년 12월 최종 결산', s.phase !== 'finished')}
<div><div class="final-money num">${money(sm.net)}</div>
<p class="sub">1,000만 원으로 시작해서 수익률 <b class="num ${updown(sm.totalRate)}">${pct(sm.totalRate)}</b></p></div>
<div class="graybox">${kv('기부 총액', `<b class="num">${money(s.donatedTotal)}</b>`)}${kv('받은 칭호', `<b class="num">${s.titles.length}개</b>`)}${kv('레벨', `<b class="num">Lv.${s.level}</b>`)}</div>
${s.featuredTitle ? `<div>${titleBadge(s.featuredTitle)}</div>` : ''}
<div class="story"><h3>이번 판의 줄기: ${esc(TRACK_NAMES[rv.track as TrackId] ?? rv.track)}</h3>${rv.twist ? `<p><b>반전: ${esc(rv.twist)}</b></p>` : ''}<ul class="acts">${acts}</ul><p class="sub">AI 지수 과열선은 ${rv.overheatLine}점이었어요</p></div>
<p class="sub">${uploadNote(ui.upload)}</p>
${s.phase === 'finished' ? `<button type="button" class="btn-big" data-action="newgame-open">새 판 시작</button><button type="button" class="btn-soft" data-action="infinite">무한 모드로 계속</button><p class="sub small">무한 모드 기록은 순위표에 올라가지 않아요</p>` : ''}`;
    }
    case 'donate':
      return `${head('얼마를 기부할까요?')}<p class="sub">기부한 돈은 자산에서 빠지지만 연말 결산 때 세금을 깎아 줘요 (1,000만 원까지 15%, 넘는 부분 30%). 기부 칭호도 있어요</p>
${amountField(ui, '기부할 금액 (원)', `현금 ${won(s.cash)} · 지금까지 기부 ${won(s.donatedTotal)}`)}
<div class="seg qbtns">${[100_000, 1_000_000, 10_000_000].map((v) => `<button type="button" data-action="amount" data-arg="${v}">${money(v)}</button>`).join('')}<button type="button" data-action="amount" data-arg="${s.cash}">전부</button></div>
${msg(ui)}<button type="button" class="btn-big" data-action="donate">기부하기</button>`;
    case 'deposit':
      return `${head('예금에 얼마를 넣거나 뺄까요?')}<p class="sub">매달 예금 금리만큼 이자가 붙어요 (이자에서 15.4% 세금). 지금 금리는 연 ${num(c.s.monthIndex > 0 ? c.sim.get(c.s.monthIndex - 1).macro.deposit : 3, 2)}%예요</p>
<div class="graybox">${kv('현금', `<b class="num">${won(s.cash)}</b>`)}${kv('예금', `<b class="num">${won(s.deposit)}</b>`)}</div>
${amountField(ui, '금액 (원)', '')}
<div class="seg two"><button type="button" data-action="amount" data-arg="${s.cash}">현금 전부</button><button type="button" data-action="amount" data-arg="${s.deposit}">예금 전부</button></div>
${msg(ui)}<div class="two-btns"><button type="button" class="btn-big" data-action="dep-in">넣기</button><button type="button" class="btn-big quiet" data-action="dep-out">빼기</button></div>`;
    case 'loan':
      return `${head('빚을 얼마 갚을까요?')}<div class="graybox">${kv('남은 빚', `<b class="num down">${won(s.loan)}</b>`)}${kv('현금', `<b class="num">${won(s.cash)}</b>`)}</div>
<p class="sub">현금이 모자라면 종목을 파세요. 판 돈으로 빚부터 자동으로 갚아요</p>
${amountField(ui, '갚을 금액 (원)', '')}
<div class="seg one"><button type="button" data-action="amount" data-arg="${Math.min(s.cash, s.loan)}">갚을 수 있는 만큼</button></div>
${msg(ui)}<button type="button" class="btn-big" data-action="repay">갚기</button>`;
    case 'ipo': {
      const o = openIpoOffers(c.sim, s.monthIndex).find((x) => x.assetId === m.assetId);
      if (!o) return `${head('공모주 청약')}<p class="sub">청약 기간이 끝났어요</p>`;
      const q = Number(ui.amount.replace(/,/g, '')) || 0;
      const maxQ = Math.floor(s.cash / (o.offerPrice * IPO_DEPOSIT_RATE));
      return `${head('몇 주 신청할까요?')}<div class="graybox">${kv('종목', `<b>${esc(o.name)}</b>`)}${kv('공모가', `<b class="num">${price(o.offerPrice)}</b>`)}</div>
<p class="sub">신청 금액의 50%를 증거금(신청할 때 먼저 내는 돈)으로 내요. 보통 신청한 것의 일부만 받고, 받은 만큼만 값을 낸 뒤 나머지는 돌려받아요</p>
${amountField(ui, '신청 수량 (주)', `최대 ${num(maxQ)}주까지 신청할 수 있어요`)}
${kv('증거금', `<b class="num">${won(Math.ceil(q * o.offerPrice * IPO_DEPOSIT_RATE))}</b>`, 'big')}
<div class="seg one"><button type="button" data-action="amount" data-arg="${maxQ}">최대</button></div>
${msg(ui)}<button type="button" class="btn-big" data-action="ipo-sub" data-arg="${esc(o.assetId)}">청약하기</button>`;
    }
    case 'password': {
      const field = (id: 'cur' | 'next' | 'next2', label: string) =>
        `<label class="field">${label}<input id="pw-${id}" data-pw="${id}" type="password" autocomplete="${id === 'cur' ? 'current-password' : 'new-password'}" value="${esc(ui.pw[id])}"></label>`;
      return `${head('비밀번호 바꾸기')}${field('cur', '지금 비밀번호')}${field('next', `새 비밀번호 (${PASSWORD_MIN}자 이상)`)}${field('next2', '새 비밀번호 한 번 더')}
<p class="sub small">지금 비밀번호를 잊었으면 로그아웃하고 로그인 화면의 '비밀번호 찾기'를 눌러 주세요</p>
${msg(ui)}<button type="button" class="btn-big" data-action="pw-change"${ui.pw.busy ? ' disabled aria-busy="true"' : ''}>${ui.pw.busy ? '바꾸는 중이에요' : '바꾸기'}</button>`;
    }
    case 'confirm': {
      const info = confirmInfo(c, ui);
      if (!info) return `${head('주문 확인')}<p class="sub">주문 내용을 다시 확인해 주세요</p>`;
      return `${head(info.title)}<div class="confirm-rows">${info.rows}</div>${msg(ui)}${info.button}<button type="button" class="btn-soft" data-action="close">취소</button>`;
    }
    case 'done':
      return `<div class="result-body done-body"><h2 id="modal-title" class="result-title">${esc(m.title)}</h2>${m.lines.map((l) => `<p class="sub">${esc(l)}</p>`).join('')}</div>
<button type="button" class="btn-big" data-action="close">확인</button>`;
    case 'newgame':
      return `${head('지금 판을 지우고 새로 시작할까요?')}<p class="sub">저장한 판이 지워지고 처음부터 시작해요. 되돌릴 수 없어요</p>
<button type="button" class="btn-sell danger-btn" data-action="newgame">지우고 새로 시작</button><button type="button" class="btn-soft" data-action="close">취소</button>`;
  }
}

const msg = (ui: UiState) => (ui.msg ? `<div class="${ui.msg.ok ? 'ok' : 'err'}" role="status">${esc(ui.msg.text)}</div>` : '');

export function modalHtml(c: Ctx, ui: UiState, enter = false): string {
  const m = ui.modals[0];
  if (!m) return '';
  const size = m.kind === 'year' || m.kind === 'final' ? ' wide' : m.kind === 'month' || m.kind === 'done' ? ' result' : '';
  return `<div class="modal-back" data-action="${m.kind === 'final' && c.s.phase === 'finished' ? '' : 'backdrop'}"><div class="modal${size}${enter ? ' enter' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title">${body(c, ui, m)}</div></div>`;
}

function uploadNote(u: UiState['upload']): string {
  if (PRACTICE) return '연습판이라 순위표에는 안 올라가요';
  if (u === 'sending') return '결산 기록을 순위표에 올리는 중이에요';
  if (u === 'sent') return '결산 기록을 올렸어요. 순위 메뉴에서 볼 수 있어요';
  if (u === 'waiting') return '지금은 기록을 못 올려서 기기에 보관했어요. 다음에 게임을 열면 자동으로 다시 올려요';
  return '기록은 판이 끝나면 자동으로 순위표에 올라가요';
}

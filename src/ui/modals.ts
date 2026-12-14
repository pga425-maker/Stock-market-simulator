// 창: 달 결과, 연말 결산, 최종 결산, 기부, 예금, 빚 갚기, 공모주 청약, 새 판

import { formatYearMonth } from '../core/calendar';
import { TAX } from '../core/config';
import { titleDef } from '../core/progress';
import { IPO_DEPOSIT_RATE } from '../core/trade';
import { openIpoOffers } from '../core/turn';
import { TRACK_NAMES, type TrackId } from '../engine/scenario';
import { summary, type Ctx } from './data';
import { esc, money, num, pct, price, updown, won } from './format';
import { ICONS } from './icons';
import { titleBadge } from './parts';
import type { Modal, UiState } from './types';

const head = (title: string, closable = true) =>
  `<div class="modal-head"><h2 id="modal-title" class="disp">${esc(title)}</h2>${closable ? `<button type="button" class="x" data-action="close" aria-label="닫기">${ICONS.close}</button>` : ''}</div>`;

const titlesLine = (ids: string[]) =>
  ids.length ? `<div style="display:flex;flex-direction:column;gap:8px"><b>새 칭호</b><div style="display:flex;flex-wrap:wrap;gap:8px">${ids.map((id) => titleBadge(id)).join('')}</div></div>` : '';

const amountField = (ui: UiState, label: string, hint: string) =>
  `<label class="field">${esc(label)}<input id="amount" data-input="amount" inputmode="numeric" autocomplete="off" value="${esc(ui.amount)}" placeholder="0"></label><span class="muted num" style="font-size:12px">${hint}</span>`;

const NOTICE_KIND: Record<string, string> = {
  fill: '체결', cancel: '취소', dividend: '배당', interest: '이자', loan: '대출', margin_call: '담보 부족',
  forced_sale: '반대매매', split: '분할', delist: '상장폐지', default: '부도', ipo: '공모주', tax: '세금', bonus: '스킬', title: '칭호',
};

function body(c: Ctx, ui: UiState, m: Modal): string {
  const s = c.s;
  switch (m.kind) {
    case 'month': {
      const l = m.log;
      const h = s.assetHistory;
      const end = h[l.monthIndex] ?? 0;
      const prev = l.monthIndex > 0 ? h[l.monthIndex - 1] ?? 0 : 10_000_000;
      const gain = end - prev;
      const bad = new Set(['margin_call', 'forced_sale', 'delist', 'default', 'cancel']);
      const notices = l.notices.map((n) => `<div class="notice${bad.has(n.kind) ? ' bad' : ''}"><span class="k">${NOTICE_KIND[n.kind] ?? ''}</span><span>${esc(n.text)}</span></div>`).join('');
      return `${head(`${formatYearMonth(l.monthIndex)} 결과`)}
<div class="disp num ${updown(gain)}" style="font-size:34px">${gain >= 0 ? '+' : ''}${money(gain)} <span style="font-size:18px">(${pct(prev > 0 ? gain / prev : 0)})</span></div>
<div class="kv"><span>달 끝 총자산</span><span class="num">${money(end)}</span></div>
${m.levelUp > 0 ? `<div class="ok">레벨 업! Lv.${s.level}</div>` : ''}
${titlesLine(m.newTitles)}
${notices ? `<div>${notices}</div>` : '<span class="muted">이번 달은 계좌에 특별한 일이 없었음</span>'}
<div class="inset" style="display:flex;flex-direction:column;gap:4px"><div class="kv"><span>수수료·환전 비용</span><span class="num">${won(l.fees)}</span></div><div class="kv"><span>세금</span><span class="num">${won(l.taxes)}</span></div>${l.loanInterest ? `<div class="kv"><span>빚투 이자</span><span class="num">${won(l.loanInterest)}</span></div>` : ''}</div>
<button type="button" class="btn-solid" data-action="close">확인</button>`;
    }
    case 'year': {
      const r = m.report;
      const g = r.capitalGainsTax;
      const rate = r.startAssets > 0 ? r.endAssets / r.startAssets - 1 : 0;
      const l = r.ledger;
      return `${head(`${r.year}년 결산`)}
<div class="disp num ${updown(rate)}" style="font-size:40px">${pct(rate)}</div>
<div class="kv"><span>연초 → 연말 총자산</span><span class="num">${money(r.startAssets)} → ${money(r.endAssets)}</span></div>
<div class="inset" style="display:flex;flex-direction:column;gap:4px">
<b style="font-size:14px">세금 (실제로는 다음 해 5월에 신고하지만 게임에서는 지금 냄)</b>
${g.kr ? `<div class="kv"><span>대주주 양도세 (국내)</span><span class="num">${won(g.kr)}</span></div>` : ''}
<div class="kv"><span>해외 주식 양도세 (250만 원 공제 뒤 22%)</span><span class="num">${won(g.us)}</span></div>
${g.coin ? `<div class="kv"><span>코인 과세</span><span class="num">${won(g.coin)}</span></div>` : ''}
${g.gold ? `<div class="kv"><span>금 과세</span><span class="num">${won(g.gold)}</span></div>` : ''}
${r.donationCredit ? `<div class="kv"><span>기부 세액공제</span><span class="num up">-${won(r.donationCredit)}</span></div>` : ''}
<div class="kv" style="font-weight:700"><span>낸 양도세</span><span class="num">${won(r.taxPaid)}</span></div>
<div class="kv"><span>1년 동안 떼인 세금 (배당·이자 ${TAX.interestDividend * 100}%)</span><span class="num">${won(l.withheld)}</span></div>
<div class="kv"><span>증권거래세</span><span class="num">${won(l.txTax)}</span></div>
<div class="kv"><span>수수료·환전 비용</span><span class="num">${won(l.fees + l.fxFees)}</span></div>
<div class="kv"><span>받은 배당·이자</span><span class="num">${won(l.dividends + l.interest)}</span></div>
<div class="kv"><span>올해 기부</span><span class="num">${won(l.donated)}</span></div></div>
<div class="kv" style="font-size:16px"><span>받은 스킬 포인트</span><span class="disp goldtext num" style="font-size:24px">+${m.points}</span></div>
${titlesLine(m.newTitles)}
<button type="button" class="btn-solid" data-action="close">확인</button>`;
    }
    case 'final': {
      const sm = summary(c);
      const rv = c.sim.reveal();
      const acts = rv.acts.filter((a) => a.end >= 24).map((a) => `<div class="sched"><span class="d num" style="width:120px">${formatYearMonth(a.start)}~</span><span>${esc(a.name)}</span></div>`).join('');
      return `${head('2035년 12월 최종 결산', s.phase !== 'finished')}
<div class="disp goldtext num" style="font-size:44px">${money(sm.net)}</div>
<div class="num ${updown(sm.totalRate)}" style="font-size:18px">1,000만 원 → 수익률 ${pct(sm.totalRate)}</div>
<div class="inset" style="display:flex;flex-direction:column;gap:4px"><div class="kv"><span>기부 총액</span><span class="num">${money(s.donatedTotal)}</span></div><div class="kv"><span>받은 칭호</span><span class="num">${s.titles.length}개</span></div><div class="kv"><span>레벨</span><span class="num">Lv.${s.level}</span></div><div class="kv"><span>시드 번호</span><span class="num">${s.seed}</span></div></div>
${titleBadge(s.featuredTitle)}
<div style="display:flex;flex-direction:column;gap:6px"><b>이번 판의 줄기: ${esc(TRACK_NAMES[rv.track as TrackId] ?? rv.track)}</b>${acts}<span class="muted" style="font-size:12px">AI 지수 과열선은 ${rv.overheatLine}였음</span></div>
<span class="muted" style="font-size:13px">${uploadNote(ui.upload)}</span>
${s.phase === 'finished' ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><button type="button" class="btn-soft" data-action="infinite">무한 모드로 계속</button><button type="button" class="btn-solid" data-action="newgame-open">새 판 시작</button></div><span class="muted" style="font-size:12px">무한 모드 기록은 순위표에 올라가지 않음</span>` : ''}`;
    }
    case 'donate':
      return `${head('기부하기')}<span style="color:var(--text-2)">기부한 돈은 자산에서 빠지지만, 연말 결산 때 세액공제를 받음 (1,000만 원까지 15%, 넘는 부분 30%). 기부 칭호도 있음</span>
${amountField(ui, '기부할 금액 (원)', `현금 ${won(s.cash)} · 지금까지 기부 ${won(s.donatedTotal)}`)}
<div class="seg qbtns">${[100_000, 1_000_000, 10_000_000].map((v) => `<button type="button" data-action="amount" data-arg="${v}">${money(v)}</button>`).join('')}<button type="button" data-action="amount" data-arg="${s.cash}">전부</button></div>
${msg(ui)}<button type="button" class="btn-solid" data-action="donate">기부하기</button>`;
    case 'deposit':
      return `${head('정기예금')}<span style="color:var(--text-2)">매달 예금 금리만큼 이자가 붙음 (이자에서 15.4% 세금). 지금 금리 연 ${num(c.s.monthIndex > 0 ? c.sim.get(c.s.monthIndex - 1).macro.deposit : 3, 2)}%</span>
<div class="kv"><span>현금</span><span class="num">${won(s.cash)}</span></div><div class="kv"><span>예금</span><span class="num">${won(s.deposit)}</span></div>
${amountField(ui, '금액 (원)', '')}
<div class="seg qbtns"><button type="button" data-action="amount" data-arg="${s.cash}">현금 전부</button><button type="button" data-action="amount" data-arg="${s.deposit}">예금 전부</button></div>
${msg(ui)}<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><button type="button" class="btn-solid" data-action="dep-in">넣기</button><button type="button" class="btn-soft" data-action="dep-out">빼기</button></div>`;
    case 'loan':
      return `${head('빚투 대출 갚기')}<div class="kv"><span>남은 대출</span><span class="num down">${won(s.loan)}</span></div><div class="kv"><span>현금</span><span class="num">${won(s.cash)}</span></div>
<span class="muted" style="font-size:13px">현금이 모자라면 종목을 팔면 자동으로 대출부터 갚음</span>
${amountField(ui, '갚을 금액 (원)', '')}
<div class="seg qbtns"><button type="button" data-action="amount" data-arg="${Math.min(s.cash, s.loan)}">갚을 수 있는 만큼</button></div>
${msg(ui)}<button type="button" class="btn-solid" data-action="repay">갚기</button>`;
    case 'ipo': {
      const o = openIpoOffers(c.sim, s.monthIndex).find((x) => x.assetId === m.assetId);
      if (!o) return `${head('공모주 청약')}<span class="muted">청약 기간이 끝남</span>`;
      const q = Number(ui.amount.replace(/,/g, '')) || 0;
      const maxQ = Math.floor(s.cash / (o.offerPrice * IPO_DEPOSIT_RATE));
      return `${head(`${o.name} 청약`)}<div class="kv"><span>공모가</span><span class="num">${price(o.offerPrice)}</span></div>
<span class="muted" style="font-size:13px">신청 금액의 50%를 증거금으로 냄. 실제로는 신청한 수량의 일부만 배정되고, 배정된 만큼 값을 내고 나머지는 돌려받음</span>
${amountField(ui, '신청 수량 (주)', `최대 ${num(maxQ)}주 신청 가능`)}
<div class="kv"><span>증거금</span><span class="num">${won(Math.ceil(q * o.offerPrice * IPO_DEPOSIT_RATE))}</span></div>
<div class="seg qbtns"><button type="button" data-action="amount" data-arg="${maxQ}">최대</button></div>
${msg(ui)}<button type="button" class="btn-solid" data-action="ipo-sub" data-arg="${esc(o.assetId)}">청약하기</button>`;
    }
    case 'newgame':
      return `${head('새 판 시작')}<span style="color:var(--text-2)">지금 판의 저장이 지워지고 처음부터 시작함. 되돌릴 수 없음</span>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><button type="button" class="btn-soft" data-action="close">취소</button><button type="button" class="btn-solid" style="background:var(--up)" data-action="newgame">지우고 새로 시작</button></div>`;
    case 'help':
      return `${head('도움말')}<span>투자 탭에서 사고팔고, 메인의 다음 달로 버튼을 누르면 한 달이 지남.</span>`;
  }
}

const msg = (ui: UiState) => (ui.msg ? `<div class="${ui.msg.ok ? 'ok' : 'err'}" role="status">${esc(ui.msg.text)}</div>` : '');

export function modalHtml(c: Ctx, ui: UiState): string {
  const m = ui.modals[0];
  if (!m) return '';
  const wide = m.kind === 'year' || m.kind === 'final';
  return `<div class="modal-back" data-action="${m.kind === 'final' && c.s.phase === 'finished' ? '' : 'backdrop'}"><div class="modal${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title">${body(c, ui, m)}</div></div>`;
}

function uploadNote(u: UiState['upload']): string {
  if (u === 'sending') return '결산 기록을 올리는 중… (순위표는 다음 업데이트에서 열림)';
  if (u === 'sent') return '결산 기록을 올렸어요 (순위표는 다음 업데이트에서 열림)';
  if (u === 'waiting') return '지금은 기록을 못 올려서 기기에 보관함. 다음에 게임을 열면 자동으로 다시 올림';
  return '기록은 판이 끝나면 자동으로 올라감 (순위표는 다음 업데이트에서 열림)';
}

/** 새 칭호 이름 (창 바깥에서도 씀) */
export const titleName = (id: string): string => titleDef(id)?.name ?? id;

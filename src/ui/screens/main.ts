// 메인 화면: 신문 1면, 총자산, AI 지수, 이벤트, 다음 달로, 그래프, 보유 종목, 일정, 칭호 막대

import { formatYearMonth, LAST_MONTH_INDEX, LAST_REAL_MONTH_INDEX, toYearMonth } from '../../core/calendar';
import { goldenHandLeft } from '../../core/awards';
import { titleGoals } from '../../core/progress';
import { rumorHint, skillLevel } from '../../core/skills';
import { START_CASH } from '../../core/state';
import { displayQty, holdingValue } from '../../core/trade';
import { openIpoOffers } from '../../core/turn';
import type { Rumor } from '../../engine/types';
import { gauge, lineChart } from '../charts';
import { lastResult, monthChange, summary, unitName, viewNow, type Ctx } from '../data';
import { dayText, esc, money, pct, price, qtyText, updown } from '../format';
import { ICONS, STAR } from '../icons';
import { tierBadge } from '../parts';

function paper(c: Ctx): string {
  const r = lastResult(c);
  const m = c.s.monthIndex;
  if (!r) {
    return `<article class="paper" aria-label="신문 1면">
<div class="mast"><div class="name">모의경제신문</div><div class="meta"><span>창간호</span><span>2025년 1월</span><span>값 1,000만 원</span></div></div>
<h1>1,000만 원 들고 2025년 1월로</h1>
<p class="lead">2026년 12월까지는 실제로 있었던 시세와 사건이 그대로 나온다. 답을 알고 해도 되는 연습 구간이다. 2027년 1월부터는 게임이 만든 가상 시세라 누구도 답을 모른다. 투자 탭에서 사고, 아래 다음 달로 버튼을 누르면 한 달이 흐른다.</p>
<div class="items">
<article><span class="tg">안내</span><h2>2035년 12월에 최종 결산</h2></article>
<article><span class="tg">안내</span><h2>세금과 수수료도 진짜처럼 나간다</h2></article>
<article><span class="tg">안내</span><h2>빚투는 많이 벌고 많이 잃는다</h2></article>
</div></article>`;
  }
  const { year, month } = toYearMonth(m - 1);
  const rumors: { r: Rumor; early: boolean }[] = r.rumors.map((x) => ({ r: x, early: false }));
  if (skillLevel(c.s, 'rumor_early') > 0 && c.s.phase !== 'finished') {
    for (const x of c.sim.get(m).rumors) rumors.push({ r: x, early: true });
  }
  const rumorBox = rumors.slice(0, 3).map(({ r: x, early }, i) => {
    const h = rumorHint(c.s, x, i);
    const hint = h ? `<small>감: ${h.looksTrue ? '진짜 같음' : '찌라시 같음'} (맞을 확률 약 ${Math.round(h.accuracy * 100)}%)</small>` : '<small>진짜일 수도, 찌라시일 수도</small>';
    return `<div class="rumor"><b>${early ? '미리 들은 소문' : '소문'}</b><span class="txt">${esc(x.text)}</span>${hint}</div>`;
  }).join('');
  return `<article class="paper" aria-label="신문 1면">
${r.news.big ? '<div class="stamp" aria-label="큰 뉴스">뉴스</div>' : ''}
<div class="mast"><div class="name">모의경제신문</div><div class="meta"><span>${year}년 ${month}월 마감호</span><span>${m - 1 <= LAST_REAL_MONTH_INDEX ? '실제 기록 요약' : '가상 세계 뉴스'}</span><span>제${m}호</span></div></div>
<h1>${esc(r.news.headline)}</h1>
<p class="lead">${esc(r.news.lead)}</p>
${r.news.items.length ? `<div class="items">${r.news.items.slice(0, 3).map((it) => `<article><span class="tg">${esc(it.tag)}</span><h2>${esc(it.title)}</h2></article>`).join('')}</div>` : ''}
${rumorBox}
</article>`;
}

function assetCard(c: Ctx): string {
  const sm = summary(c);
  const s = c.s;
  const third = s.loan > 0 ? ['빚투 대출', money(s.loan), 'down'] : ['예금', money(s.deposit), ''];
  return `<section class="card hero asset-card" aria-label="총자산">
${STAR(16, 'tw', 'top:16px;right:22px')}${STAR(10, 'tw', 'top:44px;right:56px;animation-delay:.6s')}
<span class="muted">총자산 (빚 뺀 값)</span>
<div class="big disp goldtext num">${money(sm.net)}</div>
<div class="num ${updown(sm.monthGain)}">지난달 ${sm.monthGain >= 0 ? '+' : ''}${money(sm.monthGain)} (${pct(sm.monthRate)}) · 처음보다 ${pct(sm.totalRate)}</div>
<div class="trio"><div><span>현금</span><span class="num">${money(s.cash)}</span></div><div><span>투자 중</span><span class="num">${money(sm.invested)}</span></div><div><span>${third[0]}</span><span class="num ${third[2]}">${third[1]}</span></div></div>
</section>`;
}

function aiCard(c: Ctx): string {
  const r = lastResult(c);
  const v = r?.macro.aiIndex ?? 50;
  const prev = c.s.monthIndex >= 2 ? c.sim.get(c.s.monthIndex - 2).macro.aiIndex : null;
  const diff = prev === null ? '' : `<span class="num ${updown(v - prev)}">지난달보다 ${v - prev >= 0 ? '+' : ''}${(v - prev).toFixed(0)}</span>`;
  return `<section class="card ai-card" aria-label="AI 지수">${gauge(v, 'small', `AI 지수 ${Math.round(v)}`)}
<div style="display:flex;flex-direction:column;gap:4px"><h2>AI 지수</h2>${diff}<span class="muted" style="font-size:13px">AI에 돈과 관심이 얼마나 몰렸는지 (게임 계산). 너무 높으면 과열</span>
<button type="button" class="btn-soft" data-action="go" data-arg="index">지수 탭 보기</button></div></section>`;
}

function eventCard(c: Ctx): string {
  const offers = openIpoOffers(c.sim, c.s.monthIndex).filter((o) => !c.s.ipo.some((a) => a.assetId === o.assetId));
  if (offers.length && c.s.phase !== 'finished') {
    const o = offers[0]!;
    return `<section class="card goldline" aria-label="이벤트"><span class="badge">공모주 청약</span><h2>${esc(o.name)}</h2>
<div class="kv"><span>공모가</span><span class="num">${price(o.offerPrice)}</span></div>
<span class="muted" style="font-size:13px">이번 달 안에 신청해야 함. 신청한 만큼 다 받지는 못함</span>
<button type="button" class="btn-line" data-action="ipo-open" data-arg="${esc(o.assetId)}">청약하기</button></section>`;
  }
  if (c.s.ipo.length) {
    return `<section class="card" aria-label="이벤트"><span class="badge">상장 대기</span>${c.s.ipo.map((a) => `<div class="kv"><span>${esc(a.name)}</span><span class="num">${a.qty}주 · 공모가 ${price(a.offerPrice)}</span></div>`).join('')}<span class="muted" style="font-size:13px">이번 달 상장하면 보유 종목으로 들어옴</span></section>`;
  }
  return '';
}

function goldenCard(c: Ctx): string {
  const s = c.s;
  if (s.phase === 'finished') return '';
  const on = s.goldenHand.active;
  const left = goldenHandLeft(s);
  return `<section class="card${on ? ' goldline' : ''}" aria-label="황금손" style="flex-direction:row;align-items:center;gap:14px;flex-wrap:wrap">
<div style="flex:1 1 180px;display:flex;flex-direction:column;gap:2px"><h2>${on ? '<span class="goldtext">황금손 켜짐</span>' : '황금손'}</h2><span class="muted" style="font-size:13px">쓴 달만 수익 1.5배, 손실 0.8배 · 올해 ${on ? '이번 달 사용 중' : `${left}번 남음`}</span></div>
<button type="button" class="${on ? 'btn-soft' : 'btn-line'}" data-action="golden"${!on && left <= 0 ? ' disabled' : ''} aria-pressed="${on}">${on ? '끄기' : '이번 달에 쓰기'}</button></section>`;
}

function nextButton(c: Ctx): string {
  const s = c.s;
  if (s.phase === 'finished') {
    return `<div class="next-wrap"><button type="button" class="btn-gold btn-next" data-action="final">최종 결산 보기</button></div>`;
  }
  const n = s.monthIndex + 1;
  const label = s.monthIndex >= LAST_MONTH_INDEX && s.phase === 'playing' ? '마지막 달 진행 ▶' : '다음 달로 ▶';
  return `<div class="next-wrap"><button type="button" class="btn-gold btn-next" data-action="next">${label}<small class="num" style="display:block">${formatYearMonth(s.monthIndex)}을 진행하고 ${formatYearMonth(n)}로</small></button></div>`;
}

function bestWorst(c: Ctx): string {
  const items = Object.keys(c.s.holdings)
    .map((id) => ({ id, ch: monthChange(c, id) }))
    .filter((x): x is { id: string; ch: number } => x.ch !== null);
  items.sort((a, b) => b.ch - a.ch);
  const row = (x: { id: string; ch: number } | undefined, kind: 'up' | 'down') =>
    x
      ? `<div class="best ${kind}"><div><div class="lab">${kind === 'up' ? '제일 많이 오름' : '제일 많이 내림'}</div><div class="nm">${esc(c.sim.def(x.id)?.name ?? x.id)}</div></div><div class="v disp num ${updown(x.ch)}">${pct(x.ch)}</div></div>`
      : '';
  const lm = c.s.lastMonth;
  const best = items[0];
  const worst = items.length > 1 ? items.at(-1) : undefined;
  return `<section class="card" aria-label="지난달 정리"><h2>지난달 정리</h2>
${items.length ? row(best, best && best.ch >= 0 ? 'up' : 'down') + (worst ? row(worst, worst.ch >= 0 ? 'up' : 'down') : '') : `<span class="muted">${Object.keys(c.s.holdings).length ? '한 달이 지나면 오르내림이 보임' : '들고 있는 종목이 없음'}</span>`}
<div class="inset" style="display:flex;flex-direction:column;gap:6px">
<div class="kv"><span>낸 수수료·환전 비용</span><span class="num">${money(lm?.fees ?? 0)}</span></div>
<div class="kv"><span>낸 세금</span><span class="num">${money(lm?.taxes ?? 0)}</span></div>
<div class="kv"><span>받은 배당·이자</span><span class="num ${(lm?.dividends ?? 0) + (lm?.interest ?? 0) > 0 ? 'up' : ''}">${money((lm?.dividends ?? 0) + (lm?.interest ?? 0))}</span></div>
${(c.s.turnCosts.fees + c.s.turnCosts.taxes) > 0 ? `<div class="kv"><span>이번 달 지금까지 낸 돈</span><span class="num">${money(c.s.turnCosts.fees + c.s.turnCosts.taxes)}</span></div>` : ''}
</div></section>`;
}

function holdingsTable(c: Ctx): string {
  const v = viewNow(c);
  const ids = Object.keys(c.s.holdings);
  if (!ids.length && !c.s.deposit) {
    return `<section class="card span2" aria-label="보유 종목"><h2>보유 종목</h2><span class="muted">아직 산 것이 없음. 투자 탭에서 사 보세요</span><button type="button" class="btn-solid" style="align-self:flex-start" data-action="go" data-arg="trade">투자하러 가기</button></section>`;
  }
  const rows = ids
    .map((id) => {
      const h = c.s.holdings[id]!;
      const d = c.sim.def(id)!;
      const val = holdingValue(v, id, h);
      const rate = h.costBasis > 0 ? val / h.costBasis - 1 : 0;
      const st = v.status[id];
      const tag = st === 'delisted' ? ' <span class="tag-hot">상장폐지</span>' : st === 'defaulted' ? ' <span class="tag-hot">부도</span>' : '';
      return { val, html: `<tr class="click" data-action="pick" data-arg="${esc(id)}"><th scope="row">${esc(d.name)}${tag}</th><td class="num hide-phone">${qtyText(displayQty(d, h.qty), unitName(d))}</td><td class="num hide-phone">${price(v.priceKRW[id] ?? 0)}</td><td class="num">${money(val, true)}</td><td class="num ${updown(rate)}">${pct(rate)}</td></tr>` };
    })
    .sort((a, b) => b.val - a.val)
    .map((x) => x.html)
    .join('');
  const dep = c.s.deposit ? `<tr><th scope="row">정기예금</th><td class="hide-phone"></td><td class="hide-phone"></td><td class="num">${money(c.s.deposit, true)}</td><td class="muted">이자</td></tr>` : '';
  return `<section class="card span2" aria-label="보유 종목"><h2>보유 종목</h2>
<div style="overflow-x:auto"><table class="t"><thead><tr><th scope="col">종목</th><th scope="col" class="hide-phone">수량</th><th scope="col" class="hide-phone">지금 가격</th><th scope="col">평가 금액</th><th scope="col">수익률</th></tr></thead><tbody>${rows}${dep}</tbody></table></div></section>`;
}

function ordersCard(c: Ctx): string {
  if (!c.s.orders.length) return '';
  const rows = c.s.orders.map((o) => {
    const d = c.sim.def(o.assetId)!;
    return `<tr><th scope="row">${esc(d.name)}</th><td class="${o.side === 'buy' ? 'up' : 'down'}">${o.side === 'buy' ? '사기' : '팔기'}${o.leverage > 1 ? ` ${o.leverage}배` : ''}</td><td class="num">${qtyText(displayQty(d, o.qty), unitName(d))}</td><td class="num">${price(o.limit)}</td><td><button type="button" class="chip" data-action="cancel-order" data-arg="${o.id}">취소</button></td></tr>`;
  }).join('');
  return `<section class="card span2" aria-label="예약 주문"><h2>예약 주문 <span class="muted" style="font-size:13px;font-weight:400">다음 달 안에 그 가격에 닿으면 체결, 못 닿으면 취소</span></h2>
<div style="overflow-x:auto"><table class="t"><thead><tr><th scope="col">종목</th><th scope="col">주문</th><th scope="col">수량</th><th scope="col">정한 가격</th><th scope="col"><span class="sr-only">취소</span></th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

function scheduleCard(c: Ctx): string {
  const r = lastResult(c);
  const items = (r?.schedule ?? []).map((x) => {
    const ex = x.expected ? ` <span class="muted">(게임 추정: 인하 ${Math.round(x.expected.cut * 100)}% · 동결 ${Math.round(x.expected.hold * 100)}% · 인상 ${Math.round(x.expected.hike * 100)}%)</span>` : '';
    return `<div class="sched"><span class="d num">${dayText(x.date)}</span><span>${esc(x.title)}${ex}</span></div>`;
  });
  for (const o of openIpoOffers(c.sim, c.s.monthIndex)) items.push(`<div class="sched"><span class="d">이번 달</span><span>${esc(o.name)} 공모주 청약 마감</span></div>`);
  return `<section class="card" aria-label="다가오는 일정"><h2>이번 달 일정</h2>${items.length ? items.join('') : '<span class="muted">큰 일정 없음</span>'}</section>`;
}

function goalsCard(c: Ctx): string {
  const sm = summary(c);
  const goals = titleGoals(c.s.titles, sm.net, c.s.donatedTotal);
  if (!goals.length) return '';
  return `<section class="card" aria-label="진행 중인 칭호"><h2>진행 중인 칭호</h2>${goals.map((g) => `<div class="prog"><div class="kv"><span>${tierBadge(g.name, g.tier)}</span><span class="num">${Math.floor(g.frac * 100)}%</span></div><div class="bar thick"><div style="width:${(g.frac * 100).toFixed(1)}%"></div></div><span class="muted" style="font-size:12px">${esc(g.text)}</span></div>`).join('')}</section>`;
}

function alertBanner(c: Ctx): string {
  const sm = summary(c);
  const s = c.s;
  const out: string[] = [];
  if (s.marginShort) {
    out.push(`<div class="alert" role="alert">${ICONS.warn}<span>담보 비율이 ${Math.round(sm.collateral * 100)}%로 140% 아래. 2거래일 안에 못 채우면 강제로 팔림 (반대매매). 현금을 넣거나 빚을 갚으세요.</span><button type="button" class="btn-soft" data-action="loan-open">빚 갚기</button></div>`);
  } else if (sm.danger) {
    out.push(`<div class="alert">${ICONS.warn}<span>담보 비율 ${Math.round(sm.collateral * 100)}%. 140% 아래로 떨어지면 강제로 팔릴 수 있음</span><button type="button" class="btn-soft" data-action="loan-open">빚 갚기</button></div>`);
  }
  if (s.phase === 'infinite') out.push(`<div class="alert" style="border-color:var(--gold);background:rgba(232,194,106,.08);color:var(--gold-light)">무한 모드: 이 기록은 순위표에 올라가지 않음</div>`);
  return out.join('');
}

export function mainScreen(c: Ctx): string {
  const s = c.s;
  const hist = [START_CASH, ...s.assetHistory];
  return `${alertBanner(c)}
<div class="row">${paper(c)}
<div class="side">${assetCard(c)}${aiCard(c)}${eventCard(c)}${goldenCard(c)}${nextButton(c)}</div></div>
<div class="grid3">
<section class="card span2" aria-label="총자산 흐름"><h2>총자산 흐름</h2>${lineChart(hist, { label: `총자산 흐름, 지금 ${money(hist.at(-1)!)}` })}
<div class="legend"><span>2025년 1월 1,000만 원에서 시작</span>${s.loan > 0 ? `<span>빚투 대출 ${money(s.loan)}</span>` : ''}</div></section>
${bestWorst(c)}
${holdingsTable(c)}
${scheduleCard(c)}
${ordersCard(c)}
${goalsCard(c)}
<section class="card" aria-label="돈 관리"><h2>돈 관리</h2>
<button type="button" class="btn-soft" data-action="deposit-open">정기예금 넣기·빼기</button>
${s.loan > 0 ? '<button type="button" class="btn-soft" data-action="loan-open">빚투 대출 갚기</button>' : ''}
<button type="button" class="btn-soft" data-action="donate-open">기부하기</button></section>
</div>`;
}

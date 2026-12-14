// 지수 화면: AI 지수, 다음 금리 결정 (게임 추정 확률), 실제 지수·금리·환율 카드

import { LAST_REAL_MONTH_INDEX } from '../../core/calendar';
import type { IndexId, RateExpectation } from '../../engine/types';
import { gauge, lineChart } from '../charts';
import { lastResult, type Ctx } from '../data';
import { dayText, esc, num, pct, price, updown } from '../format';

const INDEX_NAMES: Record<IndexId, string> = { KOSPI: '코스피', KOSDAQ: '코스닥', SP500: 'S&P 500', NASDAQ: '나스닥' };

function probBars(e: RateExpectation): string {
  const row = (name: string, v: number, color: string) =>
    `<div class="prog"><div class="kv"><span>${name}</span><span class="num">${Math.round(v * 100)}%</span></div><div class="bar thick"><div style="width:${(v * 100).toFixed(0)}%;background:${color}"></div></div></div>`;
  return row('인하', e.cut, 'var(--down)') + row('동결', e.hold, 'var(--muted)') + row('인상', e.hike, 'var(--up)');
}

export function indexScreen(c: Ctx): string {
  const m = c.s.monthIndex;
  const r = lastResult(c);
  if (!r) {
    return `<section class="card"><h2>지수</h2><span class="muted">첫 달이 지나면 지수와 금리, 환율이 여기에 보임. 메인에서 다음 달로를 누르세요</span></section>`;
  }
  const real = m - 1 <= LAST_REAL_MONTH_INDEX;
  const from = Math.max(0, m - 12);
  const months: number[] = [];
  for (let k = from; k < m; k++) months.push(k);
  const res = months.map((k) => c.sim.get(k));
  const ai = res.map((x) => x.macro.aiIndex);
  const mac = r.macro;
  const prevMac = m >= 2 ? c.sim.get(m - 2).macro : null;

  const meetings = r.schedule.filter((x) => (x.kind === 'FOMC' || x.kind === 'BOK') && x.expected);
  const meetHtml = meetings.length
    ? meetings.map((x) => `<section class="card"><span class="badge">${x.kind === 'FOMC' ? '미국 FOMC' : '한국은행'}</span><h2>${dayText(x.date)} 금리 결정</h2>
<span class="muted" style="font-size:13px">지금 금리 ${x.kind === 'FOMC' ? `${num(mac.fedLower, 2)}~${num(mac.fedUpper, 2)}%` : `${num(mac.bok, 2)}%`} · 시장 예상 확률 (게임 추정)</span>${probBars(x.expected!)}
<span class="muted" style="font-size:12px">예상과 다르게 나오면 시장이 더 크게 흔들림</span></section>`).join('')
    : `<section class="card"><h2>다음 달 금리 결정</h2><span class="muted">다음 달에는 미국·한국 금리 결정이 없음</span></section>`;
  const lastRates = r.rates.map((x) => `<div class="sched"><span class="d num">${dayText(x.date)}</span><span>${x.bank === 'FOMC' ? '미국' : '한국'} 금리 ${x.decision} → ${num(x.rate, 2)}%${x.expected ? ` <span class="muted">(예상: 인하 ${Math.round(x.expected.cut * 100)}%·동결 ${Math.round(x.expected.hold * 100)}%·인상 ${Math.round(x.expected.hike * 100)}%)</span>` : ''}</span></div>`).join('');

  const idxCards = (['KOSPI', 'KOSDAQ', 'SP500', 'NASDAQ'] as IndexId[]).map((id) => {
    const closes = res.map((x) => x.indices[id].at(-1)?.c ?? 0).filter((v) => v > 0);
    const last = closes.at(-1) ?? 0;
    const prev = closes.length >= 2 ? closes.at(-2)! : (r.indices[id][0]?.o ?? last);
    const ch = prev ? last / prev - 1 : 0;
    return `<section class="card"><span class="muted">${INDEX_NAMES[id]}</span><span class="v disp num">${num(last, 2)}</span><span class="num ${updown(ch)}">지난달 ${pct(ch)}</span>${lineChart(closes, { w: 240, h: 60, label: `${INDEX_NAMES[id]} 최근 1년`, stroke: 2, fill: false, dot: false })}</section>`;
  }).join('');

  const delta = (a: number, b: number | undefined, d = 2) => (b === undefined ? '' : `<span class="num ${updown(a - b)}" style="font-size:13px">지난달보다 ${a - b >= 0 ? '+' : ''}${num(a - b, d)}</span>`);
  const card = (name: string, val: string, extra = '') => `<section class="card"><span class="muted">${name}</span><span class="v disp num">${val}</span>${extra}</section>`;
  const gold = c.sim.before(m).priceKRW['GOLD'];
  const fg = mac.fearGreed;
  const fgText = fg <= 25 ? '극도의 공포' : fg <= 45 ? '공포' : fg < 55 ? '중립' : fg < 75 ? '탐욕' : '극도의 탐욕';

  return `<div class="row">
<section class="card hero" style="flex:1 1 420px;align-items:center;text-align:center"><h2>AI 지수</h2>${gauge(mac.aiIndex, 'big', `AI 지수 ${Math.round(mac.aiIndex)}`)}
<span class="muted" style="font-size:13px">AI에 돈과 관심이 얼마나 몰렸는지 0~100 (게임이 계산한 값). 오르기 시작할 때 타면 크게 벌고, 너무 높으면 과열이라 조정이 올 수 있음. 과열선은 판마다 다름 (85~95 사이)</span>
${lineChart(ai, { h: 120, label: 'AI 지수 최근 12달', fill: true })}</section>
<div class="side">${meetHtml}${lastRates ? `<section class="card"><h2>지난달 금리 결정</h2>${lastRates}</section>` : ''}</div></div>
<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h2 style="font-size:18px">시장 지표</h2><span class="badge">${real ? '실제 기록' : '가상 세계'}</span>${real ? '<span class="muted" style="font-size:13px">공포·탐욕 지수와 AI 지수는 실제 기록 구간에도 게임이 계산한 값</span>' : ''}</div>
<div class="idx-grid">${idxCards}
${card('미국 기준금리', `${num(mac.fedLower, 2)}~${num(mac.fedUpper, 2)}%`, delta(mac.fedUpper, prevMac?.fedUpper))}
${card('한국 기준금리', `${num(mac.bok, 2)}%`, delta(mac.bok, prevMac?.bok))}
${card('예금 금리', `연 ${num(mac.deposit, 2)}%`, delta(mac.deposit, prevMac?.deposit))}
${card('원·달러 환율', `${num(mac.fx, 1)}원`, delta(mac.fx, prevMac?.fx, 1))}
${card('국제 유가 (WTI)', `$${num(mac.oil, 1)}`, delta(mac.oil, prevMac?.oil, 1))}
${card('물가 상승률', `미국 ${num(mac.usCpiYoY, 1)}% · 한국 ${num(mac.krCpiYoY, 1)}%`)}
${gold ? card('금 1g', price(gold)) : ''}
<section class="card"><span class="muted">공포·탐욕 지수</span>${gauge(fg, 'small', `공포 탐욕 지수 ${Math.round(fg)}`)}<span>${esc(fgText)}</span></section>
</div>`;
}

// 지수 화면: AI 지수, 다음 금리 결정 (게임 추정 확률), 지수·금리·환율 줄 목록

import { LAST_REAL_MONTH_INDEX } from '../../core/calendar';
import type { IndexId, RateDecisionInfo, RateExpectation } from '../../engine/types';
import { lineChart } from '../charts';
import { lastResult, monthChange, type Ctx } from '../data';
import { dayText, esc, num, pct, price, updown } from '../format';

const INDEX_NAMES: Record<IndexId, string> = { KOSPI: '코스피', KOSDAQ: '코스닥', SP500: 'S&P 500', NASDAQ: '나스닥' };
const DECISION: Record<RateDecisionInfo['decision'], string> = { 인하: '내림', 동결: '그대로', 인상: '올림' };
const bankName = (bank: string) => (bank === 'FOMC' ? '미국' : '한국');

const probText = (e: RateExpectation) =>
  `내림 ${Math.round(e.cut * 100)}%, 그대로 ${Math.round(e.hold * 100)}%, 올림 ${Math.round(e.hike * 100)}%`;

/** 확률 막대 하나를 내림·그대로·올림 셋으로 나눠 그린다 */
function probBar(e: RateExpectation): string {
  const part = (v: number, color: string) => `<i style="width:${(v * 100).toFixed(1)}%;background:${color}"></i>`;
  const label = (name: string, v: number) => `<span>${name} <b class="num">${Math.round(v * 100)}%</b></span>`;
  return `<div class="prob-bar" role="img" aria-label="${probText(e)}">${part(e.cut, 'var(--down)')}${part(e.hold, 'var(--off)')}${part(e.hike, 'var(--up)')}</div>
<div class="prob-labels">${label('내림', e.cut)}${label('그대로', e.hold)}${label('올림', e.hike)}</div>`;
}

/** 지난달보다 얼마나 달라졌는지. 반올림해서 0이면 '그대로' */
function delta(a: number, b: number | undefined, digits: number, unit = ''): string {
  if (b === undefined) return '';
  const d = Number((a - b).toFixed(digits));
  if (d === 0) return '<span class="sub">지난달과 같아요</span>';
  return `<span class="${updown(d)} num">지난달보다 ${d > 0 ? '+' : ''}${num(d, digits)}${unit}</span>`;
}

const line = (name: string, value: string, change = '', extra = '') =>
  `<li class="line-row"><span class="line-name">${name}</span>${extra}<span class="line-val"><b class="num">${value}</b>${change}</span></li>`;

const group = (title: string, rows: string) => `<section class="sect"><h2>${title}</h2><ul class="lines">${rows}</ul></section>`;

export function indexScreen(c: Ctx): string {
  const m = c.s.monthIndex;
  const r = lastResult(c);
  if (!r) {
    return `<h1 class="page-title">지수</h1><p class="sub">홈에서 2월로 넘어가면 지수와 금리, 환율이 여기에 나와요</p>`;
  }
  const real = m - 1 <= LAST_REAL_MONTH_INDEX;
  const from = Math.max(0, m - 12);
  const months: number[] = [];
  for (let k = from; k < m; k++) months.push(k);
  const res = months.map((k) => c.sim.get(k));
  const ai = res.map((x) => x.macro.aiIndex);
  const mac = r.macro;
  const prev = m >= 2 ? c.sim.get(m - 2).macro : undefined;

  const aiNow = Math.max(0, Math.min(100, mac.aiIndex));
  const aiHtml = `<section class="sect" aria-label="AI 지수"><h2>AI 지수</h2>
<div class="ai-num num">${Math.round(mac.aiIndex)}<span class="sub">/100</span></div>
<div class="ai-bar" role="img" aria-label="AI 지수 100점 중 ${Math.round(mac.aiIndex)}점, 85점에서 95점 사이는 위험 구간"><i style="width:${aiNow.toFixed(1)}%"></i><em></em></div>
<div class="ai-scale num" aria-hidden="true"><span style="left:85%">85</span><span style="left:95%">95</span></div>
<p class="ai-warn">85~95 사이 어딘가를 넘으면 크게 떨어질 수 있어요. 어디인지는 판마다 달라요</p>
<p class="sub">AI에 돈과 관심이 얼마나 몰렸는지 게임이 계산한 값이에요. 오르기 시작할 때 타면 크게 벌 수 있어요</p>
${lineChart(ai, { h: 140, label: 'AI 지수 최근 12달' })}<div class="chart-cap"><span>최근 ${ai.length}달</span></div></section>`;

  const meetings = r.schedule.filter((x) => (x.kind === 'FOMC' || x.kind === 'BOK') && x.expected);
  const meetHtml = meetings.length
    ? meetings.map((x) => `<div class="meet"><h3>${dayText(x.date)} ${bankName(x.kind)} 금리 결정</h3>
<p class="sub">지금 금리 ${x.kind === 'FOMC' ? `${num(mac.fedLower, 2)}~${num(mac.fedUpper, 2)}%` : `${num(mac.bok, 2)}%`}</p>${probBar(x.expected!)}</div>`).join('')
      + '<p class="sub">확률은 게임이 추정한 값이에요. 예상과 다르게 나오면 시장이 더 크게 흔들려요</p>'
    : '<p class="sub">다음 달에는 미국과 한국의 금리 결정이 없어요</p>';
  const last = r.rates.map((x) => `<li class="line-row"><span class="line-name">${dayText(x.date)} ${bankName(x.bank)}${x.expected ? `<small class="sub">예상: ${probText(x.expected)}</small>` : ''}</span><span class="line-val"><b>${DECISION[x.decision]}</b><span class="sub num">${num(x.rate, 2)}%</span></span></li>`).join('');
  const rateHtml = `<section class="sect" aria-label="금리 결정"><h2>다음 금리 결정</h2>${meetHtml}
${last ? `<h3 class="sect-sub">지난달 금리 결정</h3><ul class="lines">${last}</ul>` : ''}</section>`;

  const indexRows = (['KOSPI', 'KOSDAQ', 'SP500', 'NASDAQ'] as IndexId[]).map((id) => {
    const closes = res.map((x) => x.indices[id].at(-1)?.c ?? 0).filter((v) => v > 0);
    const now = closes.at(-1) ?? 0;
    const before = closes.length >= 2 ? closes.at(-2)! : (r.indices[id][0]?.o ?? now);
    const ch = before ? now / before - 1 : 0;
    const spark = `<span class="spark">${lineChart(closes, { w: 80, h: 32, label: `${INDEX_NAMES[id]} 최근 1년`, stroke: 2, dot: false })}</span>`;
    return line(INDEX_NAMES[id], num(now, 2), `<span class="num ${updown(ch)}">${pct(ch)}</span>`, spark);
  }).join('');

  const rateRows = [
    line('미국 기준금리', `${num(mac.fedLower, 2)}~${num(mac.fedUpper, 2)}%`, delta(mac.fedUpper, prev?.fedUpper, 2, '%p')),
    line('한국 기준금리', `${num(mac.bok, 2)}%`, delta(mac.bok, prev?.bok, 2, '%p')),
    line('예금 금리', `연 ${num(mac.deposit, 2)}%`, delta(mac.deposit, prev?.deposit, 2, '%p')),
    line('원·달러 환율', `${num(mac.fx, 1)}원`, delta(mac.fx, prev?.fx, 1, '원')),
  ].join('');

  const gold = c.sim.before(m).priceKRW['GOLD'];
  const goldCh = monthChange(c, 'GOLD');
  const priceRows = [
    line('미국 물가 상승률', `${num(mac.usCpiYoY, 1)}%`, delta(mac.usCpiYoY, prev?.usCpiYoY, 1, '%p')),
    line('한국 물가 상승률', `${num(mac.krCpiYoY, 1)}%`, delta(mac.krCpiYoY, prev?.krCpiYoY, 1, '%p')),
    line('국제 유가 (WTI)', `$${num(mac.oil, 1)}`, delta(mac.oil, prev?.oil, 1)),
    gold ? line('금 1g', price(gold), goldCh === null ? '' : `<span class="num ${updown(goldCh)}">${pct(goldCh)}</span>`) : '',
  ].join('');

  const fg = mac.fearGreed;
  const fgText = fg <= 25 ? '극도의 공포' : fg <= 45 ? '공포' : fg < 55 ? '중립' : fg < 75 ? '탐욕' : '극도의 탐욕';
  const moodRows = line('공포·탐욕 지수<small class="sub">0에 가까우면 겁먹은 분위기, 100에 가까우면 들뜬 분위기</small>', `${Math.round(fg)} ${esc(fgText)}`, delta(fg, prev?.fearGreed, 0));

  return `<div class="title-row"><h1 class="page-title">지수</h1><span class="badge">${real ? '실제 기록' : '가상 세계'}</span></div>
${real ? '<p class="sub">AI 지수와 공포·탐욕 지수는 실제 기록 구간에서도 게임이 계산한 값이에요</p>' : ''}
<div class="two-col">${aiHtml}<div class="band"></div>${rateHtml}</div>
<div class="band"></div>
<div class="two-col">${group('주가 지수', indexRows)}<div class="band"></div>${group('금리와 환율', rateRows)}<div class="band"></div>${group('물가와 원자재', priceRows)}<div class="band"></div>${group('투자 분위기', moodRows)}</div>`;
}

// 시장 엔진
// - 2025년 1월 ~ 2026년 12월: data/real 의 실제 시세를 그대로 쓴다 (실제 데이터가 끝난 뒤 남은 날은 가상)
// - 2027년 1월부터: 시드 하나로 정해지는 가상 시세. 같은 시드면 같은 흐름
//
// 하루 움직임 = 시장 전체 흐름 × 베타 + 섹터 흐름 + 회사만의 움직임 + 사건 충격 + 막(시나리오) 기울기
// 폭주 방지: 가격이 회사 본래 가치(펀더멘털)에서 너무 멀어지면 되돌아오는 힘이 커진다.
// 플레이어 행동은 시장 흐름에 영향을 주지 않는다 (주문 충격은 매매 쪽에서 체결가로만 반영).

import { Rng } from '../core/rng';
import { LAST_MONTH_INDEX, LAST_REAL_MONTH_INDEX } from '../core/calendar';
import { monthKey, nthWeekday, weekdaysOfMonth } from './dates';
import { buildAssetDefs, estimateParams, type SimParams } from './params';
import { ACT_AI_TARGET, ACT_CRISIS, ACT_HINTS, ACT_INFLATION, ACT_NAMES, ACT_NEWS, ACT_TILT, actsAt, BAD_ACTS, buildScenario, VIRTUAL_START, type ActId, type FlowVersion, type Scenario } from './scenario';
import { EVENT_DEFS, type Effect, type EventContext, type EventOutcome } from './events';
import type {
  AssetDef, AssetStatus, Bar, GameEvent, IndexId, MacroSnapshot, MonthResult, Newspaper, RateBank,
  RateDecisionInfo, RateExpectation, RealData, Rumor, ScheduleItem, TaxPolicy,
} from './types';

const DAYS_PER_YEAR = 252;
/** 2025년 증권거래세: 코스피 0.15%(거래세 0% + 농특세 0.15%), 코스닥 0.15% */
const INITIAL_POLICY: TaxPolicy = { txTaxKS: 0.0015, txTaxKQ: 0.0015, coinTaxFrom: null, coinTaxStatus: 'none', goldTaxed: false };
const INDEX_IDS: IndexId[] = ['KOSPI', 'KOSDAQ', 'SP500', 'NASDAQ'];
const TECH = new Set(['반도체', '인터넷', 'AI·소프트웨어', '보안', '양자']);
const AIRLINES = new Set(['KR003490', 'US_DAL']);
const REFINERS = new Set(['KR010950', 'US_XOM']);
const FOMC_MONTHS = [0, 2, 3, 5, 6, 8, 9, 11];
const BOK_MONTHS = [0, 1, 3, 4, 6, 7, 9, 10];
const BASE_VOL = { KR: 0.0105, US: 0.0085, COIN: 0.03 };
const GARCH = { a: 0.08, b: 0.9 };
const FAT_NORM = Math.sqrt(0.94 + 0.06 * 2.6 * 2.6);

/** 섹터별 회사 본래 가치의 연 성장률 기본값 */
const SECTOR_GROWTH: Record<string, number> = {
  반도체: 0.09, 'AI·소프트웨어': 0.09, 전력·원전: 0.07, 자동차: 0.04, 바이오: 0.06, 게임: 0.03, 금융: 0.045,
  조선·방산: 0.05, '2차전지': 0.05, 인터넷: 0.06, 에너지·운송: 0.02, 소비재: 0.05, 보안: 0.09, 양자: 0.06, 급등주: -0.05,
};

const IPO_NAMES = [
  '가상로보틱스', '가상우주항공', '가상양자테크', '가상AI랩', '가상바이오텍', '가상배터리', '가상시큐리티', '가상게임즈',
  '가상냉각기술', '가상전력망', '가상드론', '가상반도체설계', '가상클라우드', '가상메디컬', '가상위성통신', '가상핵융합',
];
const IPO_SECTOR: Record<string, string> = {
  가상로보틱스: '자동차', 가상우주항공: '조선·방산', 가상양자테크: '양자', 가상AI랩: 'AI·소프트웨어', 가상바이오텍: '바이오',
  가상배터리: '2차전지', 가상시큐리티: '보안', 가상게임즈: '게임', 가상냉각기술: '전력·원전', 가상전력망: '전력·원전',
  가상드론: '조선·방산', 가상반도체설계: '반도체', 가상클라우드: 'AI·소프트웨어', 가상메디컬: '바이오', 가상위성통신: '인터넷', 가상핵융합: '전력·원전',
};
const THEME_NAMES = ['꿈의 신소재', '우주 여행', 'AI 로봇', '신약 기대', '초고속 열차', '인공 태양', '뇌 칩', '하늘 나는 차'];

interface ActiveEffect extends Effect {
  /** 이 달에서 터지는 날 순번 (-1이면 이미 지남) */
  startDay: number;
  daysDone: number;
  monthsLeft: number;
}

interface ThemeState {
  regime: 'calm' | 'pump' | 'dump';
  daysLeft: number;
  refPrice: number;
  /** 급락이 끝날 때 갈 가격 */
  target?: number;
  theme: string;
}

interface PendingIpo {
  id: string;
  name: string;
  sector: string;
  offerPrice: number;
  listDate: string;
  firstDayRatio: number;
}

interface ScheduledEvent {
  month: number;
  outcome: EventOutcome;
}

interface RealIndex {
  map: Map<string, number>;
  s: { d: string[]; o: number[]; h: number[]; l: number[]; c: number[] };
  last: string;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const isWeekend = (d: string) => {
  const wd = new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8))).getUTCDay();
  return wd === 0 || wd === 6;
};
const logistic = (x: number) => 1 / (1 + Math.exp(-x));
const round = (x: number, def: AssetDef) => {
  if (def.currency === 'USD') return Math.round(x * 100) / 100;
  if (def.kind === 'coin') return x >= 1000 ? Math.round(x) : Math.round(x * 100) / 100;
  if (def.kind === 'bond') return Math.round(x * 100) / 100;
  return Math.max(1, Math.round(x));
};

export class MarketSim {
  readonly seed: number;
  /** 흐름 버전 (판을 시작할 때 정해져 끝까지 같음) */
  readonly flow: FlowVersion;
  readonly scenario: Scenario;
  readonly overheatLine: number;
  readonly aiLead: number;
  defs: AssetDef[];
  params: Record<string, SimParams>;

  private real: RealData;
  private realIdx = new Map<string, RealIndex>();
  private realIndexIdx = new Map<IndexId, RealIndex>();
  private results: MonthResult[] = [];

  // 상태
  private price: Record<string, number> = {};
  private logF: Record<string, number> = {};
  private gRate: Record<string, number> = {};
  private idioVar: Record<string, number> = {};
  private recent: Record<string, number[]> = {};
  private status: Record<string, AssetStatus> = {};
  private regionVar = { KR: BASE_VOL.KR ** 2, US: BASE_VOL.US ** 2, COIN: BASE_VOL.COIN ** 2 };
  private fx = 1450;
  private fxAnchor = 1380;
  private oil = 70;
  private oilAnchor = 72;
  private idx: Record<IndexId, number> = { KOSPI: 2400, KOSDAQ: 680, SP500: 5900, NASDAQ: 19300 };
  private idxHist: Record<IndexId, number[]> = { KOSPI: [], KOSDAQ: [], SP500: [], NASDAQ: [] };
  private fedUpper = 4.5;
  private bok = 3.0;
  private tb3y = 2.6;
  private cb3y = 3.2;
  private termSpread = 0.2;
  private creditSpread = 0.6;
  private deposit = 3.0;
  private inflUS = 2.8;
  private inflKR = 2.0;
  private crisis = 0;
  private aiTrue = 50;
  private aiShown = 50;
  private aiHist: number[] = [];
  private fakeAiMonths = new Set<number>();
  private effects: ActiveEffect[] = [];
  private scheduled: ScheduledEvent[] = [];
  private quantumThreat = false;
  private theme: Record<string, ThemeState> = {};
  private themeCounter = 4;
  private nextThemeMonth = -1;
  private ipoCounter = 0;
  private pendingIpo: PendingIpo | null = null;
  private policy: TaxPolicy = { ...INITIAL_POLICY };
  private initialFx = 1450;
  private coinTaxDecisionMonth = 24;
  private expectations = new Map<string, RateExpectation>();
  private lastOilMonthStart = 70;

  constructor(seed: number, real: RealData, flow: FlowVersion) {
    this.seed = seed;
    this.flow = flow;
    this.real = real;
    this.scenario = buildScenario(seed, LAST_MONTH_INDEX, flow);
    const r = Rng.from(seed, 'game-params');
    this.overheatLine = r.int(85, 95);
    this.aiLead = r.int(0, 2);
    const fakeCount = r.int(2, 5);
    for (let i = 0; i < fakeCount; i++) this.fakeAiMonths.add(r.int(VIRTUAL_START + 2, LAST_MONTH_INDEX));
    this.defs = buildAssetDefs(real);
    this.params = estimateParams(this.defs, real);
    this.indexRealData();
    this.initState();
    this.initialKRW = this.snapshotKRW();
    this.initialStatus = { ...this.status };
  }

  /** 게임 시작 직전(2024년 12월 말) 원화 가격 */
  readonly initialKRW: Record<string, number>;
  readonly initialStatus: Record<string, AssetStatus>;

  /**
   * month 달을 시작하기 직전(앞 달 말)에 플레이어가 보는 가격·상태·세금 제도.
   * month 달 자체는 계산하지 않으므로 미래가 새지 않는다.
   */
  before(month: number): { priceKRW: Record<string, number>; status: Record<string, AssetStatus>; policy: TaxPolicy; fx: number } {
    if (month <= 0) {
      return { priceKRW: this.initialKRW, status: this.initialStatus, policy: { ...INITIAL_POLICY }, fx: this.initialFx };
    }
    const r = this.get(month - 1);
    return { priceKRW: r.closeKRW, status: r.status, policy: r.policy, fx: r.macro.fx };
  }

  // ------------------------------------------------------------------ 바깥에 주는 것
  /** 달 결과 (차례대로 계산하고 기억해 둔다) */
  get(month: number): MonthResult {
    if (month < 0) throw new Error('month < 0');
    while (this.results.length <= month) this.simulateMonth(this.results.length);
    return this.results[month]!;
  }

  def(id: string): AssetDef | undefined {
    return this.defs.find((d) => d.id === id);
  }

  /** 게임이 끝난 뒤 공개하는 줄기 */
  reveal(): { track: string; twist?: string; acts: { name: string; start: number; end: number }[]; overheatLine: number } {
    // 흐름 2는 막 순서가 판마다 달라서 'N막 ·'을 떼고, 사이사이 순환기는 뺀다
    const acts = this.flow === 1
      ? this.scenario.acts.map((a) => ({ name: ACT_NAMES[a.act], start: a.start, end: a.end }))
      : this.scenario.acts.filter((a) => a.act !== 'rotation').map((a) => ({ name: ACT_NAMES[a.act].replace(/^\d막 · /, ''), start: a.start, end: a.end }));
    return {
      track: this.scenario.track,
      ...(this.scenario.twist ? { twist: this.scenario.twist } : {}),
      acts,
      overheatLine: this.overheatLine,
    };
  }

  /** 오래된 달의 캔들은 메모리를 아끼려고 버린다 (필요하면 다시 계산) */
  dropOldBars(keepFrom: number): void {
    for (let m = 0; m < Math.min(keepFrom, this.results.length); m++) {
      const r = this.results[m]!;
      r.bars = {};
    }
  }

  // ------------------------------------------------------------------ 준비
  private indexRealData() {
    for (const [id, s] of Object.entries(this.real.prices.prices)) {
      const map = new Map<string, number>();
      s.d.forEach((d, i) => map.set(d, i));
      this.realIdx.set(id, { map, s, last: s.d.at(-1)! });
    }
    for (const id of INDEX_IDS) {
      const s = this.real.indices.indices[id];
      const map = new Map<string, number>();
      s.d.forEach((d, i) => map.set(d, i));
      this.realIndexIdx.set(id, { map, s, last: s.d.at(-1)! });
    }
  }

  private initState() {
    const r = Rng.from(this.seed, 'init');
    for (const d of this.defs) {
      this.status[d.id] = 'active';
      this.recent[d.id] = [];
      this.idioVar[d.id] = 1;
      const rd = this.realIdx.get(d.id);
      if (rd) {
        // 2024년 12월 마지막 종가
        let i = rd.s.d.findIndex((x) => x >= '20250101') - 1;
        if (i < 0) i = 0;
        this.price[d.id] = rd.s.c[i]!;
      } else if (d.kind === 'theme') {
        const p = Math.round(r.range(2000, 9000) / 10) * 10;
        this.price[d.id] = p;
        this.theme[d.id] = { regime: 'calm', daysLeft: r.int(20, 80), refPrice: p, theme: this.real.catalog.assets.find((a) => a.id === d.id)?.theme ?? '테마' };
      } else if (d.kind === 'bond') {
        this.price[d.id] = 10000;
      } else {
        this.price[d.id] = 0;
      }
      const base = SECTOR_GROWTH[d.sector] ?? 0.04;
      let g = base + r.normal() * 0.04;
      if ((d.kind === 'kr_stock' || d.kind === 'us_stock') && r.chance(0.12)) g = -r.range(0.05, 0.15); // 길게 보면 망해 가는 회사
      if (d.kind === 'coin') g = d.id === 'C_BTC' ? 0.12 : r.normal() * 0.08;
      if (d.kind === 'gold') g = 0.04;
      this.gRate[d.id] = g;
    }
    const lastBefore = (key: string) => {
      const m = this.real.macro.macro[key];
      if (!m) return null;
      let i = m.d.findIndex((x) => x >= '20250101') - 1;
      if (i < 0) i = 0;
      return m.v[i] ?? null;
    };
    this.fx = lastBefore('USDKRW') ?? this.fx;
    this.initialFx = this.fx;
    this.oil = lastBefore('WTI') ?? this.oil;
    this.lastOilMonthStart = this.oil;
    for (const id of INDEX_IDS) {
      const ri = this.realIndexIdx.get(id)!;
      const i = Math.max(0, ri.s.d.findIndex((x) => x >= '20250101') - 1);
      this.idx[id] = ri.s.c[i]!;
    }
  }

  // ------------------------------------------------------------------ 실제 데이터 도우미
  private realBar(id: string, d: string): Bar | null {
    const ri = this.realIdx.get(id);
    if (!ri) return null;
    const i = ri.map.get(d);
    if (i === undefined) return null;
    return { d, o: ri.s.o[i]!, h: ri.s.h[i]!, l: ri.s.l[i]!, c: ri.s.c[i]! };
  }

  private realIndexBar(id: IndexId, d: string): Bar | null {
    const ri = this.realIndexIdx.get(id)!;
    const i = ri.map.get(d);
    if (i === undefined) return null;
    return { d, o: ri.s.o[i]!, h: ri.s.h[i]!, l: ri.s.l[i]!, c: ri.s.c[i]! };
  }

  private macroValue(key: string, d: string): number | null {
    const m = this.real.macro.macro[key];
    if (!m) return null;
    let v: number | null = null;
    for (let i = 0; i < m.d.length; i++) {
      if (m.d[i]! <= d) v = m.v[i]!;
      else break;
    }
    return v;
  }

  private realYoY(key: string, month: number): number | null {
    const m = this.real.macro.macro[key];
    if (!m) return null;
    const ym = monthKey(month);
    let i = -1;
    for (let k = 0; k < m.d.length; k++) if (m.d[k]!.slice(0, 6) <= ym) i = k;
    if (i < 12) return null;
    return (m.v[i]! / m.v[i - 12]! - 1) * 100;
  }

  /** 이 달 거래일: 실제 데이터 날짜 + 실제 데이터가 끝난 뒤의 평일 */
  private monthDays(month: number): string[] {
    const key = monthKey(month);
    if (month > LAST_REAL_MONTH_INDEX) return weekdaysOfMonth(month);
    const set = new Set<string>();
    let minLast = '99999999';
    for (const ri of this.realIdx.values()) {
      for (const d of ri.s.d) if (d.startsWith(key)) set.add(d);
      if (ri.last < minLast) minLast = ri.last;
    }
    for (const d of weekdaysOfMonth(month)) if (d > minLast) set.add(d);
    return [...set].sort();
  }

  // ------------------------------------------------------------------ 한 달 계산
  private simulateMonth(month: number) {
    const virtual = month >= VIRTUAL_START;
    const rng = Rng.from(this.seed, 'month', month);
    const days = this.monthDays(month);
    const acts = virtual ? actsAt(this.scenario, month) : [];
    const activeActs: ActId[] = virtual ? (acts.length ? acts : ['rotation']) : [];
    const openKRW = this.snapshotKRW();
    const events: GameEvent[] = [];
    const rates: RateDecisionInfo[] = [];
    const rumors: Rumor[] = [];
    const outcomes: EventOutcome[] = [];

    // 2026년 1월부터 증권거래세 코스피·코스닥 모두 0.20% (실제 제도)
    if (month === 12) {
      this.policy.txTaxKS = 0.002;
      this.policy.txTaxKQ = 0.002;
    }

    // 새 달 시작: 지난 사건 효과는 한 달 줄어든다
    for (const e of this.effects) e.monthsLeft -= 1;
    this.effects = this.effects.filter((e) => e.monthsLeft > 0 || e.daysDone < e.jumpDays);
    for (const e of this.effects) e.startDay = -1;

    if (virtual) {
      this.monthStartMacro(month, activeActs, rng);
      this.updateAiIndex(month, activeActs, rng);
      this.policyEvents(month, rng, events);
      // 사건 뽑기 (소문으로 미리 예고된 것 포함)
      const ctx = this.eventContext(month, activeActs);
      for (const s of this.scheduled.filter((x) => x.month === month)) outcomes.push(s.outcome);
      this.scheduled = this.scheduled.filter((x) => x.month !== month);
      for (const def of EVENT_DEFS) {
        let p = def.prob(ctx);
        for (let k = 0; k < def.max && p > 0; k++) {
          if (!rng.chance(Math.min(0.95, p))) break;
          const o = def.make(ctx, rng);
          if (!o) break;
          // 일부는 소문으로 한두 달 먼저 나오고 그 뒤에 터진다
          if (o.rumor && rng.chance(0.35)) {
            const target = month + rng.int(1, 2);
            this.scheduled.push({ month: target, outcome: o });
            rumors.push({ text: o.rumor, truth: true, tone: o.tone, assetId: o.assetId, sector: o.sector, targetMonth: target });
          } else outcomes.push(o);
          p *= 0.5;
        }
      }
      // 거짓 소문 (찌라시)
      const fakeN = rng.chance(0.6) ? rng.int(1, 2) : 0;
      for (let k = 0; k < fakeN; k++) {
        const withRumor = EVENT_DEFS.filter((d) => d.prob(ctx) > 0);
        const o = rng.pick(withRumor).make(ctx, rng);
        if (o?.rumor) rumors.push({ text: o.rumor, truth: false, tone: o.tone, assetId: o.assetId, sector: o.sector, targetMonth: month + rng.int(1, 2) });
      }
      // 다음 막 힌트
      for (const a of this.scenario.acts) {
        const lead = a.start - month;
        if (lead >= 1 && lead <= 2 && rng.chance(0.7)) {
          const hint: Rumor = { text: rng.pick(ACT_HINTS[a.act]), truth: true, tone: BAD_ACTS.has(a.act) ? 'bad' : 'good', targetMonth: a.start };
          // 화면에는 소문이 앞에서 셋만 보이므로 흐름 2는 막 힌트를 맨 앞에 둔다
          if (this.flow >= 2) rumors.unshift(hint);
          else rumors.push(hint);
        }
      }
      if (this.flow >= 2) {
        // 헛다리 힌트: 오지 않을 막의 힌트가 섞인다 (힌트만 믿고 다 걸 수 없게)
        if (rng.chance(0.15)) {
          const coming = new Set(this.scenario.acts.filter((a) => a.end >= month && a.start <= month + 2).map((a) => a.act));
          const wrong = (Object.keys(ACT_HINTS) as ActId[]).filter((a) => a !== 'rotation' && !coming.has(a));
          const a = rng.pick(wrong);
          rumors.unshift({ text: rng.pick(ACT_HINTS[a]), truth: false, tone: BAD_ACTS.has(a) ? 'bad' : 'good', targetMonth: month + rng.int(1, 2) });
        }
        for (const a of this.scenario.acts) if (a.start === month) this.crisis = clamp(this.crisis + (ACT_CRISIS[a.act] ?? 0), 0, 1);
      }
      // 반감기 (약 4년마다, 2028년 4월쯤)
      if (month % 48 === 39) {
        outcomes.push({ id: 'halving', tier: 'rare', title: '비트코인 반감기, 새로 캐지는 양이 절반으로', tag: '코인', tone: 'good',
          effects: [{ target: 'coin', jump: 0.03, jumpDays: 3, drift: 0.3, months: 8 }] });
      }
      for (const o of outcomes) this.applyOutcome(o, days.length, rng, month);
      this.ipoMonthStart(month, rng, events);
    }

    // 금리 회의
    const meetings = this.meetingsOf(month);

    // 하루씩
    const bars: Record<string, Bar[]> = {};
    const idxBars: Record<IndexId, Bar[]> = { KOSPI: [], KOSDAQ: [], SP500: [], NASDAQ: [] };
    const fxSeries: { d: string; v: number }[] = [];
    for (const d of this.defs) bars[d.id] = [];
    const dayRng = Rng.from(this.seed, 'days', month);
    days.forEach((date, di) => {
      for (const mt of meetings) {
        if (mt.date === date) {
          const info = this.decideRate(mt.bank, date, month, virtual, dayRng);
          rates.push(info);
        }
      }
      this.simulateDay(date, di, month, virtual, activeActs, dayRng, bars, idxBars, fxSeries, events);
    });

    if (virtual) this.monthEndChecks(month, rng, events, bars);
    const ai = virtual ? this.aiShown : this.realAiIndex(month);
    this.aiShown = ai;
    this.aiHist.push(ai);
    if (!virtual) this.aiTrue = ai;

    const macro = this.macroSnapshot(month, days.at(-1) ?? monthKey(month) + '28', virtual);
    for (const o of outcomes) events.push({ kind: 'news', date: days[0] ?? '', title: o.title, tag: o.tag, big: o.big, assetId: o.assetId });
    const news = virtual ? this.makeNews(month, outcomes, rates, events, activeActs, openKRW) : this.realNews(month, rates);
    const schedule = this.makeSchedule(month + 1);

    const closeKRW = this.snapshotKRW();
    const status = { ...this.status };
    this.results.push({
      monthIndex: month, days, bars, fx: fxSeries, indices: idxBars, closeKRW, openKRW, status, macro,
      events, rates, rumors, schedule, news, policy: { ...this.policy }, real: !virtual && month <= LAST_REAL_MONTH_INDEX,
    });
    if (this.results.length > 40) this.dropOldBars(this.results.length - 36);
  }

  private snapshotKRW(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const d of this.defs) {
      if (d.kind === 'deposit') continue;
      const p = this.price[d.id] ?? 0;
      out[d.id] = d.currency === 'USD' ? Math.round(p * this.fx) : p;
    }
    return out;
  }

  // ------------------------------------------------------------------ 하루 계산
  private simulateDay(
    date: string, di: number, month: number, virtual: boolean, acts: ActId[], rng: Rng,
    bars: Record<string, Bar[]>, idxBars: Record<IndexId, Bar[]>, fxSeries: { d: string; v: number }[], events: GameEvent[],
  ) {
    // 가끔 큰 날(6% 확률로 2.6배). 평균 크기는 1이 되도록 나눈다 (안 그러면 변동성이 계속 커진다)
    const fat = () => ((rng.chance(0.06) ? 2.6 : 1) * rng.normal()) / FAT_NORM;
    // 시장 요인 (변동성 군집: GARCH)
    const zG = fat();
    const zKR = fat();
    const zC = fat();
    const crisisMul = 1 + this.crisis * 0.6;
    const sUS = Math.sqrt(this.regionVar.US) * crisisMul;
    const sKR = Math.sqrt(this.regionVar.KR) * crisisMul;
    const sC = Math.sqrt(this.regionVar.COIN) * (1 + this.crisis * 0.4);
    const eUS = sUS * zG;
    const eKR = sKR * (0.55 * zG + 0.835 * zKR);
    const eC = sC * (0.3 * zG + 0.954 * zC);
    // 변동성 갱신에는 위기 배수를 뺀 기본 충격만 쓴다 (배수가 쌓여 폭주하지 않게)
    const baseUS = Math.sqrt(this.regionVar.US) * zG;
    const baseKR = Math.sqrt(this.regionVar.KR) * (0.55 * zG + 0.835 * zKR);
    const baseC = Math.sqrt(this.regionVar.COIN) * (0.3 * zG + 0.954 * zC);
    const upd = (v: number, e: number, base: number) =>
      clamp(base * base * (1 - GARCH.a - GARCH.b) + GARCH.a * e * e + GARCH.b * v, (base * 0.6) ** 2, (base * 3) ** 2);

    // 섹터 요인
    const sectorShock: Record<string, number> = {};
    const sectorVol = (s: string) => (s === '반도체' || s === '양자' ? 0.01 : 0.007);

    // 사건 효과 (오늘 몫)
    const jumpToday = (target: string) => {
      let j = 0;
      for (const e of this.effects) {
        if (e.target !== target || e.startDay < 0) continue;
        if (di >= e.startDay && e.daysDone < e.jumpDays) j += e.jump / e.jumpDays;
      }
      return j;
    };
    const driftOf = (target: string) => {
      let d = 0;
      for (const e of this.effects) if (e.target === target) d += (e.drift * Math.max(0, e.monthsLeft)) / Math.max(1, e.months);
      return d / DAYS_PER_YEAR;
    };
    const tiltOf = (key: string) => {
      let t = 0;
      for (const a of acts) t += ACT_TILT[a][key] ?? 0;
      if (acts.includes('rotation')) t += this.rotationTilt(month, key);
      // 박스권은 석 달마다 주도 섹터가 바뀌고 차이도 더 크다
      if (acts.includes('sideways')) t += this.rotationTilt(month, key, 3) * 1.5;
      return t / DAYS_PER_YEAR;
    };

    // 환율·유가
    let dFx = 0;
    const fxReal = virtual ? null : this.macroValue('USDKRW', date);
    const isRealFxDay = !virtual && this.real.macro.macro.USDKRW!.d.at(-1)! >= date;
    if (isRealFxDay && fxReal) {
      dFx = Math.log(fxReal / this.fx);
      this.fx = fxReal;
    } else {
      const sigFx = 0.0045 * (1 + this.crisis * 0.6);
      const rateDiff = (this.fedUpper - 0.125 - this.bok) * 15;
      dFx = 0.004 * Math.log((this.fxAnchor + rateDiff) / this.fx) - 0.3 * sigFx * zG + sigFx * 0.95 * rng.normal() + jumpToday('fx') + driftOf('fx');
      dFx = clamp(dFx, -0.04, 0.04);
      this.fx = clamp(this.fx * Math.exp(dFx), 900, 2200);
    }
    fxSeries.push({ d: date, v: Math.round(this.fx * 10) / 10 });
    const oilReal = !virtual ? this.macroValue('WTI', date) : null;
    let dOil = 0;
    if (oilReal && this.real.macro.macro.WTI!.d.at(-1)! >= date) {
      dOil = Math.log(oilReal / this.oil);
      this.oil = oilReal;
    } else {
      dOil = 0.006 * Math.log(this.oilAnchor / this.oil) + 0.02 * rng.normal() + jumpToday('oil');
      this.oil = clamp(this.oil * Math.exp(dOil), 25, 200);
    }

    // 시장 전체 무작위 몫 (베타 1 기준). 지수 계산에 쓴다
    const mkt = { US: eUS, KR: eKR };
    // 본래 가치도 길게 보면 흔들린다 (시장 전체 몫). 이게 없으면 9년 뒤 결과가 판마다 거의 같아짐
    const fund = virtual ? { KR: 0.0055 * rng.normal(), US: 0.005 * rng.normal(), COIN: 0.012 * rng.normal() } : { KR: 0, US: 0, COIN: 0 };

    // 종목별
    const rets: Record<string, number> = {};
    const fedMid = this.fedUpper - 0.125;
    for (const d of this.defs) {
      if (d.kind === 'deposit' || d.kind === 'etf') continue;
      if (this.status[d.id] !== 'active') continue;
      const prev = this.price[d.id]!;
      const rb = this.realBar(d.id, date);
      if (rb) {
        rets[d.id] = Math.log(rb.c / prev);
        this.price[d.id] = rb.c;
        bars[d.id]!.push(rb);
        continue;
      }
      const ri = this.realIdx.get(d.id);
      if (ri && date <= ri.last) continue; // 실제 구간의 휴장일
      if (d.kind !== 'coin' && isWeekend(date)) continue; // 실제 구간에는 코인 때문에 주말 날짜가 섞여 있다
      if (d.kind === 'bond') {
        rets[d.id] = this.bondDay(d, date, virtual);
        const bp = this.price[d.id]!;
        bars[d.id]!.push({ d: date, o: bp, h: bp, l: bp, c: bp });
        continue;
      }
      const p = this.params[d.id]!;
      let mu = 0;
      let shock = 0;
      const g = this.gRate[d.id]!;
      if (d.kind === 'kr_stock' || d.kind === 'us_stock' || d.kind === 'theme') {
        const region = d.kind === 'us_stock' ? 'US' : 'KR';
        const eM = region === 'US' ? eUS : eKR;
        if (sectorShock[d.sector] === undefined) sectorShock[d.sector] = sectorVol(d.sector) * rng.normal();
        shock = p.beta * eM + p.sectorLoad * sectorShock[d.sector]!;
        mu += g / DAYS_PER_YEAR;
        mu += p.beta * (tiltOf('market:ALL') + tiltOf(`market:${region}`)) + tiltOf(d.sector);
        if (AIRLINES.has(d.id)) mu += tiltOf('airline');
        mu += p.beta * (driftOf('market:ALL') + driftOf(`market:${region}`)) + driftOf(`sector:${d.sector}`) + driftOf(`asset:${d.id}`);
        shock += p.beta * (jumpToday('market:ALL') + jumpToday(`market:${region}`)) + jumpToday(`sector:${d.sector}`) + jumpToday(`asset:${d.id}`);
        if (AIRLINES.has(d.id)) shock += jumpToday('airline');
        if (REFINERS.has(d.id)) shock += jumpToday('refiner');
        if (p.fxExposure > 0) shock += jumpToday('exporters');
        shock += p.fxExposure * dFx + p.oilExposure * dOil;
        // 금리가 높으면 성장주에 불리
        const rateRef = region === 'US' ? fedMid - 3.2 : this.bok - 2.6;
        mu -= (rateRef * 0.02 * p.growth) / DAYS_PER_YEAR;
        // AI 지수가 주가보다 먼저 움직임
        if (p.ai > 0 && virtual) mu += (p.ai * this.aiMomentum(month)) / DAYS_PER_YEAR;
      } else if (d.kind === 'coin') {
        shock = (d.id === 'C_BTC' ? 1 : p.beta) * (eC + jumpToday('coin') * (d.id === 'C_BTC' ? 1 : 1.2));
        if (d.id !== 'C_BTC') shock += jumpToday('alts');
        mu += g / DAYS_PER_YEAR + tiltOf('코인') + driftOf('coin') + (d.id === 'C_BTC' ? 0 : driftOf('alts'));
        mu -= ((fedMid - 3.2) * 0.05) / DAYS_PER_YEAR;
      } else if (d.kind === 'gold') {
        shock = dFx + jumpToday('gold');
        mu += g / DAYS_PER_YEAR + tiltOf('금') + driftOf('gold') + (this.crisis * 0.15) / DAYS_PER_YEAR - ((fedMid - 3.2) * 0.02) / DAYS_PER_YEAR;
      }
      // 회사 고유 움직임 (GARCH 비슷하게)
      const sig = p.idioVol * Math.sqrt(this.idioVar[d.id]!);
      let idio = sig * fat();
      if (d.kind === 'theme') idio += this.themeDay(d.id, rng);
      // 급등 뒤 일부 되돌림
      const rec = this.recent[d.id]!;
      const recentSum = rec.reduce((a, b) => a + b, 0);
      mu -= 0.06 * recentSum;
      // 본래 가치에서 멀어지면 되돌아오는 힘 (폭주 방지)
      const gap = this.logF[d.id] !== undefined ? this.logF[d.id]! - Math.log(prev) : 0;
      const k = Math.abs(gap) > Math.log(3) ? 4 : 1;
      if (this.logF[d.id] !== undefined) mu += (k * 0.6 * gap) / DAYS_PER_YEAR;
      let r = mu + shock + idio;
      // 가격제한 (국내 ±30%)
      let lim: 1 | -1 | undefined;
      if (d.priceLimit) {
        if (r > Math.log(1.3)) { r = Math.log(1.3); lim = 1; }
        if (r < Math.log(0.7)) { r = Math.log(0.7); lim = -1; }
      } else r = clamp(r, -0.6, 0.6);
      this.idioVar[d.id] = clamp(0.06 + 0.08 * (idio / Math.max(p.idioVol, 1e-4)) ** 2 + 0.86 * this.idioVar[d.id]!, 0.4, 6);
      rec.push(idio + (lim ? 0 : 0));
      if (rec.length > 5) rec.shift();
      const c = round(prev * Math.exp(r), d);
      const bar = this.makeBar(date, prev, c, r, sig, d, rng);
      if (lim) bar.lim = lim;
      if (d.priceLimit && lim === 1) bar.c = bar.h = round(prev * 1.3, d);
      if (d.priceLimit && lim === -1) bar.c = bar.l = round(prev * 0.7, d);
      this.price[d.id] = bar.c;
      rets[d.id] = Math.log(bar.c / prev);
      bars[d.id]!.push(bar);
      if (this.logF[d.id] !== undefined) {
        const common = d.kind === 'us_stock' ? p.beta * fund.US : d.kind === 'kr_stock' ? p.beta * fund.KR : d.kind === 'coin' ? fund.COIN : 0;
        const own = d.kind === 'gold' ? 0.003 : d.kind === 'coin' ? 0.01 : 0.008;
        this.logF[d.id]! += g / DAYS_PER_YEAR + tiltOf(d.sector) * 0.25 + common + own * rng.normal();
      }
    }

    // 상장 (공모주 첫날)
    if (this.pendingIpo && this.pendingIpo.listDate === date) this.listIpo(date, bars, events, rets);

    // 지수
    const idxRet: Partial<Record<IndexId, number>> = {};
    for (const id of INDEX_IDS) {
      const rb = this.realIndexBar(id, date);
      const prevLvl = this.idx[id];
      if (rb) {
        idxRet[id] = Math.log(rb.c / prevLvl);
        this.idx[id] = rb.c;
        idxBars[id].push(rb);
        continue;
      }
      const last = this.realIndexIdx.get(id)!.last;
      if (date <= last) continue;
      const members = this.defs.filter((d) => {
        if (rets[d.id] === undefined) return false;
        if (id === 'KOSPI') return d.kind === 'kr_stock' && d.exchange === 'KS';
        if (id === 'KOSDAQ') return (d.kind === 'kr_stock' && d.exchange === 'KQ') || d.kind === 'theme';
        if (id === 'SP500') return d.kind === 'us_stock';
        return d.kind === 'us_stock' && TECH.has(d.sector);
      });
      if (members.length === 0) continue;
      // 게임 속 종목은 기술주가 많아 그냥 평균하면 실제 지수보다 훨씬 크게 출렁인다.
      // 그래서 종목 평균에서 '평균 베타가 지수 배수와 다른 만큼'의 시장 무작위 몫만 덜어 낸다 (성장, 회복, 사건, 섹터 흐름은 그대로 남음)
      const avg = members.reduce((s, d) => s + clamp(rets[d.id]!, -0.35, 0.35), 0) / members.length;
      const avgBeta = members.reduce((s, d) => s + (this.params[d.id]?.beta ?? 1), 0) / members.length;
      const m = id === 'SP500' || id === 'NASDAQ' ? mkt.US : mkt.KR;
      const mult = id === 'NASDAQ' ? 1.25 : 1;
      let r = avg - (avgBeta - mult) * m;
      if (id === 'KOSDAQ') {
        const kospiR = idxRet.KOSPI ?? 0;
        r = 0.6 * kospiR * 1.15 + 0.4 * r;
      }
      idxRet[id] = r;
      this.idx[id] = prevLvl * Math.exp(r);
      const bar = this.makeBar(date, prevLvl, this.idx[id], r, 0.006, null, rng);
      idxBars[id].push(bar);
    }
    for (const id of INDEX_IDS) {
      this.idxHist[id].push(this.idx[id]);
      if (this.idxHist[id].length > 130) this.idxHist[id].shift();
    }

    // ETF (기초 지수 × 배율)
    for (const d of this.defs) {
      if (d.kind !== 'etf' || this.status[d.id] !== 'active') continue;
      const prev = this.price[d.id]!;
      const rb = this.realBar(d.id, date);
      if (rb) {
        this.price[d.id] = rb.c;
        bars[d.id]!.push(rb);
        continue;
      }
      const ri = this.realIdx.get(d.id);
      if (ri && date <= ri.last) continue;
      const under: IndexId = d.underlying === 'KOSDAQ150' ? 'KOSDAQ' : d.underlying === 'NASDAQ100' ? 'NASDAQ' : d.underlying === 'SP500' ? 'SP500' : 'KOSPI';
      const ur = idxRet[under];
      if (ur === undefined) continue;
      const hedged = d.name.includes('(H)') || d.name.includes('H)');
      const base = Math.exp(ur + (d.currency === 'KRW' && (under === 'NASDAQ' || under === 'SP500') && !hedged ? dFx : 0)) - 1;
      const lev = d.leverage ?? 1;
      const simple = Math.max(-0.95, lev * base - 0.006 / DAYS_PER_YEAR);
      const c = round(prev * (1 + simple), d);
      const bar = this.makeBar(date, prev, c, Math.log(c / prev), 0.004 * Math.abs(lev), d, rng);
      this.price[d.id] = bar.c;
      bars[d.id]!.push(bar);
    }

    // 금리·채권
    if (!virtual) {
      const tb = this.macroValue('KR_TB3Y', date);
      const cb = this.macroValue('KR_CB3Y', date);
      if (tb !== null) this.tb3y = tb;
      if (cb !== null) this.cb3y = cb;
    } else {
      this.termSpread += (0.25 - this.termSpread) / 60 + 0.02 * rng.normal();
      this.creditSpread += (0.6 + 1.5 * this.crisis - this.creditSpread) / 40 + 0.01 * rng.normal();
      this.termSpread = clamp(this.termSpread, -0.8, 1.5);
      this.creditSpread = clamp(this.creditSpread, 0.2, 4);
      this.tb3y = Math.max(0.05, this.bok + this.termSpread);
      this.cb3y = this.tb3y + this.creditSpread;
    }

    // 변동성 군집 갱신
    if (virtual || date > this.realIndexIdx.get('SP500')!.last) this.regionVar.US = upd(this.regionVar.US, baseUS, BASE_VOL.US);
    if (virtual || date > this.realIndexIdx.get('KOSPI')!.last) this.regionVar.KR = upd(this.regionVar.KR, baseKR, BASE_VOL.KR);
    if (virtual || date > (this.realIdx.get('C_BTC')?.last ?? '')) this.regionVar.COIN = upd(this.regionVar.COIN, baseC, BASE_VOL.COIN);

    for (const e of this.effects) if (e.startDay >= 0 && di >= e.startDay && e.daysDone < e.jumpDays) e.daysDone++;
    // 위기 정도는 천천히 가라앉는다
    this.crisis = Math.max(0, this.crisis - 0.006);
  }

  private makeBar(date: string, prev: number, c: number, r: number, sig: number, d: AssetDef | null, rng: Rng): Bar {
    const rd = (x: number) => (d ? round(x, d) : Math.round(x * 100) / 100);
    let o = rd(prev * Math.exp(r * rng.range(0, 0.5) + sig * 0.3 * rng.normal()));
    let h = rd(Math.max(o, c) * Math.exp(Math.abs(rng.normal()) * sig * 0.6));
    let l = rd(Math.min(o, c) * Math.exp(-Math.abs(rng.normal()) * sig * 0.6));
    if (d?.priceLimit) {
      const up = rd(prev * 1.3);
      const dn = rd(prev * 0.7);
      o = clamp(o, dn, up);
      h = clamp(h, dn, up);
      l = clamp(l, dn, up);
    }
    h = Math.max(h, o, c);
    l = Math.max(Math.min(l, o, c), d ? 0.01 : 0.01);
    return { d: date, o, h, l, c };
  }

  // ------------------------------------------------------------------ 급등주
  private themeDay(id: string, rng: Rng): number {
    const t = this.theme[id]!;
    t.daysLeft--;
    const p = this.price[id]!;
    if (t.daysLeft <= 0) {
      if (t.regime === 'calm') {
        t.regime = 'pump';
        t.daysLeft = rng.int(10, 35);
      } else if (t.regime === 'pump') {
        t.regime = 'dump';
        t.daysLeft = rng.int(15, 40);
        // 급락은 급등 전 가격 근처까지 (0.6~1.2배) 돌아간다. 그래야 길게 보면 제자리거나 떨어짐
        t.target = t.refPrice * rng.range(0.6, 1.2);
      } else {
        t.regime = 'calm';
        t.daysLeft = rng.int(30, 120);
        t.refPrice = p;
      }
    }
    if (t.regime === 'pump') {
      if (p > t.refPrice * 8) t.daysLeft = 0;
      return 0.07 + 0.08 * rng.normal();
    }
    if (t.regime === 'dump') {
      const target = t.target ?? t.refPrice;
      return Math.log(target / p) / Math.max(1, t.daysLeft) + 0.05 * rng.normal();
    }
    // 잠잠할 때는 조금씩 흘러내림 (실적 없는 회사)
    return -0.0008 - (0.2 * Math.log(p / t.refPrice)) / 20 + 0.02 * rng.normal();
  }

  // ------------------------------------------------------------------ 채권
  private bondDay(d: AssetDef, _date: string, _virtual: boolean): number {
    const b = this.real.catalog.assets.find((a) => a.id === d.id)?.bond;
    if (!b) return 0;
    const key = `__y_${d.id}`;
    const y = b.type === 'gov' ? this.tb3y : this.cb3y + (b.spreadAdd ?? 0) + this.crisis * (b.spreadAdd ?? 0);
    const prevY = (this as unknown as Record<string, number>)[key] ?? y;
    (this as unknown as Record<string, number>)[key] = y;
    const r = y / 100 / DAYS_PER_YEAR - (b.duration * (y - prevY)) / 100;
    const prev = this.price[d.id]!;
    this.price[d.id] = Math.round(prev * Math.exp(r) * 100) / 100;
    return r;
  }

  // ------------------------------------------------------------------ 달 시작: 물가, 유가 기준값, 가치 기준점
  private monthStartMacro(month: number, acts: ActId[], rng: Rng) {
    if (month === VIRTUAL_START) {
      // 이음새: 실제 마지막 값에서 그대로 이어 가고, 그때의 가격을 본래 가치의 출발점으로 삼는다
      for (const d of this.defs) {
        const p = this.price[d.id];
        if (p && p > 0 && (d.kind === 'kr_stock' || d.kind === 'us_stock' || d.kind === 'coin' || d.kind === 'gold')) this.logF[d.id] = Math.log(p);
      }
      this.fxAnchor = clamp(this.fx * 0.97, 1200, 1500);
      this.oilAnchor = clamp(this.oil, 60, 95);
      this.inflUS = clamp(this.realYoY('US_CPI', LAST_REAL_MONTH_INDEX) ?? 2.8, 0, 8);
      this.inflKR = clamp(this.realYoY('KR_CPI', LAST_REAL_MONTH_INDEX) ?? 2.2, 0, 8);
      // 최근 실제 변동성과 평소 값의 중간에서 시작 (이음새가 티 나지 않게)
      const rv = (id: IndexId) => {
        const h = this.real.indices.indices[id].c.slice(-21);
        const rs = h.slice(1).map((c, i) => Math.log(c / h[i]!));
        return Math.sqrt(rs.reduce((a, b) => a + b * b, 0) / Math.max(1, rs.length));
      };
      this.regionVar.KR = ((rv('KOSPI') + BASE_VOL.KR) / 2) ** 2;
      this.regionVar.US = ((rv('SP500') + BASE_VOL.US) / 2) ** 2;
    }
    const oilMom = (this.oil / this.lastOilMonthStart - 1) * 100;
    this.lastOilMonthStart = this.oil;
    const push = acts.reduce((s, a) => s + (ACT_INFLATION[a] ?? 0), 0);
    this.inflUS = clamp(this.inflUS + 0.12 * (2.4 + push - this.inflUS) + 0.015 * oilMom + 0.12 * rng.normal(), -1, 9);
    this.inflKR = clamp(this.inflKR + 0.12 * (2.1 + push - this.inflKR) + 0.012 * oilMom + 0.1 * rng.normal(), -1, 9);
    // 유가 기준값은 천천히 원래 수준(72달러)으로
    this.oilAnchor += (72 - this.oilAnchor) * 0.08;
    this.fxAnchor += (1380 - this.fxAnchor) * 0.02 + 8 * rng.normal();
    this.fxAnchor = clamp(this.fxAnchor, 1150, 1600);
    this.deposit = Math.max(0.3, this.bok + 0.35);
  }

  // ------------------------------------------------------------------ 테마 순환기
  private rotationTilt(month: number, key: string, months = 5): number {
    const block = Math.floor(month / months);
    const r = Rng.from(this.seed, 'rotation', block);
    const sectors = ['반도체', 'AI·소프트웨어', '전력·원전', '자동차', '바이오', '게임', '금융', '조선·방산', '2차전지', '인터넷', '보안', '양자', '소비재'];
    const hot = r.shuffle(sectors).slice(0, 3);
    if (key === hot[0] || key === hot[1]) return 0.3;
    if (key === hot[2]) return -0.15;
    return 0;
  }

  // ------------------------------------------------------------------ AI 지수
  private updateAiIndex(month: number, acts: ActId[], rng: Rng) {
    const target = acts.reduce((s, a) => s + ACT_AI_TARGET[a], 0) / acts.length;
    this.aiTrue = clamp(this.aiTrue + 0.3 * (target - this.aiTrue) + 4 * rng.normal(), 2, 99);
    // 가짜 신호: 보이는 지수만 튀고 주가 흐름에는 반영되지 않는다
    const fake = this.fakeAiMonths.has(month) ? rng.pick([-1, 1]) * rng.range(10, 18) : 0;
    this.aiShown = clamp(Math.round(this.aiTrue + fake), 0, 100);
    this.aiHistTrue.set(month, this.aiTrue);
  }

  /** AI 지수 변화가 aiLead 달 뒤 주가에 반영됨 (연 기울기) */
  private aiMomentum(month: number): number {
    const h = this.aiHistTrue;
    const i = month - this.aiLead;
    const a = h.get(i) ?? this.aiTrue;
    const b = h.get(i - 1) ?? a;
    return clamp((a - b) * 0.03, -0.6, 0.6);
  }

  private aiHistTrue = new Map<number, number>();

  /** 실제 구간 AI 지수: AI 관련주가 시장보다 6개월 동안 얼마나 더 올랐는지로 계산 (게임 자체 계산) */
  private realAiIndex(month: number): number {
    const end = monthKey(month);
    const start = monthKey(month - 6 < -6 ? 0 : month - 6);
    const basket = this.defs.filter((d) => (this.params[d.id]?.ai ?? 0) >= 0.9 && (d.kind === 'kr_stock' || d.kind === 'us_stock'));
    const ret = (id: string, idxSeries?: { d: string[]; c: number[] }) => {
      const s = idxSeries ?? this.real.prices.prices[id];
      if (!s) return null;
      let a: number | null = null;
      let b: number | null = null;
      for (let i = 0; i < s.d.length; i++) {
        if (s.d[i]!.slice(0, 6) <= start) a = s.c[i]!;
        if (s.d[i]!.slice(0, 6) <= end) b = s.c[i]!;
      }
      return a && b ? Math.log(b / a) : null;
    };
    const rs = basket.map((d) => ret(d.id)).filter((x): x is number => x !== null);
    const avg = rs.reduce((a, b) => a + b, 0) / Math.max(1, rs.length);
    const mkt = ((ret('', this.real.indices.indices.SP500) ?? 0) + (ret('', this.real.indices.indices.KOSPI) ?? 0)) / 2;
    const v = clamp(Math.round(55 + 40 * Math.tanh((avg - mkt + avg * 0.5) / 0.35)), 3, 98);
    this.aiHistTrue.set(month, v);
    return v;
  }

  // ------------------------------------------------------------------ 정책 (세금)
  private policyEvents(month: number, rng: Rng, events: GameEvent[]) {
    const date = weekdaysOfMonth(month)[5]!;
    if (month === this.coinTaxDecisionMonth) {
      const year = 2025 + Math.floor(month / 12);
      if (rng.chance(0.45)) {
        this.policy.coinTaxFrom = year;
        this.policy.coinTaxStatus = 'enacted';
        events.push({ kind: 'policy', date, title: `코인 과세 시행: ${year}년부터 1년 차익 250만 원 넘는 부분에 22%`, tag: '세금', big: true });
      } else {
        this.policy.coinTaxStatus = 'deferred';
        this.coinTaxDecisionMonth = month + 24;
        events.push({ kind: 'policy', date, title: '코인 과세 2년 더 미뤄져', tag: '세금' });
      }
    }
    if (month >= VIRTUAL_START && !this.policy.goldTaxed && rng.chance(0.003)) {
      this.policy.goldTaxed = true;
      events.push({ kind: 'policy', date, title: '금 현물 매매차익에도 세금 매기기로', tag: '세금' });
    }
    if (month >= VIRTUAL_START && rng.chance(0.005)) {
      const up = rng.chance(0.5);
      const ch = up ? 0.0005 : -0.0005;
      this.policy.txTaxKS = clamp(this.policy.txTaxKS + ch, 0.001, 0.003);
      this.policy.txTaxKQ = clamp(this.policy.txTaxKQ + ch, 0.001, 0.003);
      events.push({ kind: 'policy', date, title: `증권거래세 ${up ? '인상' : '인하'}: ${(this.policy.txTaxKS * 100).toFixed(2)}%`, tag: '세금' });
    }
  }

  // ------------------------------------------------------------------ 사건
  private eventContext(month: number, acts: ActId[]): EventContext {
    return {
      month, acts, starting: this.scenario.acts.filter((a) => a.start === month).map((a) => a.act), crisis: this.crisis, aiIndex: this.aiShown, overheatLine: this.overheatLine, oil: this.oil,
      earningsMonth: [0, 3, 6, 9].includes(month % 12),
      stocks: this.defs
        .filter((d) => this.status[d.id] === 'active' && (d.kind === 'kr_stock' || d.kind === 'us_stock' || d.kind === 'theme'))
        .map((d) => ({ id: d.id, name: d.name, sector: d.sector, kind: d.kind, price: this.price[d.id]! })),
      quantumThreatActive: this.quantumThreat,
    };
  }

  private applyOutcome(o: EventOutcome, nDays: number, rng: Rng, month: number) {
    const startDay = rng.int(0, Math.max(0, nDays - 3));
    for (const e of o.effects) this.effects.push({ ...e, startDay, daysDone: 0, monthsLeft: e.months });
    if (o.crisis) this.crisis = clamp(this.crisis + o.crisis, 0, 1);
    if (o.oilAnchorAdd) this.oilAnchor = clamp(this.oilAnchor + o.oilAnchorAdd, 40, 150);
    if (o.inflationAdd) {
      this.inflUS = clamp(this.inflUS + o.inflationAdd, -1, 9);
      this.inflKR = clamp(this.inflKR + o.inflationAdd * 0.8, -1, 9);
    }
    for (const e of o.effects) {
      if (e.fundamental && e.target.startsWith('asset:')) {
        const id = e.target.slice(6);
        if (this.logF[id] !== undefined) this.logF[id]! += e.fundamental;
      }
    }
    if (o.special === 'quantum_threat') this.quantumThreat = true;
    if (o.special === 'quantum_fix') this.quantumThreat = false;
    if (o.special === 'split' && o.assetId) this.pendingSplits.push({ id: o.assetId, day: startDay, month });
  }

  private pendingSplits: { id: string; day: number; month: number }[] = [];

  // ------------------------------------------------------------------ 공모주
  private ipoMonthStart(month: number, rng: Rng, events: GameEvent[]) {
    if (this.pendingIpo || !rng.chance(0.2)) return;
    const used = new Set(this.defs.map((d) => d.name));
    const names = IPO_NAMES.filter((n) => !used.has(n));
    if (names.length === 0) return;
    const name = rng.pick(names);
    const sector = IPO_SECTOR[name] ?? '인터넷';
    const offer = Math.round(rng.range(8000, 60000) / 500) * 500;
    const hot = (ACT_TILT[actsAt(this.scenario, month + 1)[0] ?? 'rotation'][sector] ?? 0) > 0.2;
    // 첫날 종가 / 공모가 (실제 규칙처럼 공모가의 60%~400% 범위)
    const ratio = clamp(Math.exp(Math.log(1.35) + (hot ? 0.3 : 0) + 0.55 * rng.normal()), 0.6, 4);
    this.ipoCounter++;
    const id = `IPO_${this.ipoCounter}`;
    const listDate = nthWeekday(month + 1, 3, 3);
    this.pendingIpo = { id, name, sector, offerPrice: offer, listDate, firstDayRatio: ratio };
    this.defs.push({
      id, name, kind: 'kr_stock', sector, currency: 'KRW', exchange: 'KQ', priceLimit: true, thin: true, virtual: true,
      dividendYield: 0, dividendMonths: [], listedMonth: month + 1,
    });
    this.params[id] = { beta: 1.3, sectorLoad: 1.2, idioVol: 0.03, fxExposure: 0, oilExposure: 0, growth: 1, ai: sector === '반도체' || sector === 'AI·소프트웨어' ? 0.8 : 0 };
    this.status[id] = 'upcoming';
    this.price[id] = offer;
    this.recent[id] = [];
    this.idioVar[id] = 1.5;
    this.gRate[id] = 0.02 + 0.1 * rng.normal();
    events.push({ kind: 'ipo_offer', date: weekdaysOfMonth(month).at(-1)!, title: `${name} 공모주 청약 (공모가 ${offer.toLocaleString('ko-KR')}원)`, assetId: id, offerPrice: offer, tag: sector });
  }

  private listIpo(date: string, bars: Record<string, Bar[]>, events: GameEvent[], rets: Record<string, number>) {
    const ipo = this.pendingIpo!;
    const d = this.def(ipo.id)!;
    const c = round(ipo.offerPrice * ipo.firstDayRatio, d);
    const o = round(ipo.offerPrice * Math.pow(ipo.firstDayRatio, 0.6), d);
    const bar: Bar = { d: date, o, h: Math.max(o, c, round(c * 1.05, d)), l: Math.min(o, c, round(Math.min(o, c) * 0.95, d)), c };
    bars[ipo.id] = [bar];
    this.price[ipo.id] = c;
    this.logF[ipo.id] = Math.log(ipo.offerPrice * 1.1);
    this.status[ipo.id] = 'active';
    rets[ipo.id] = 0;
    const pct = Math.round((ipo.firstDayRatio - 1) * 100);
    events.push({ kind: 'ipo_listing', date, title: `${ipo.name} 상장 첫날 공모가 대비 ${pct >= 0 ? '+' : ''}${pct}%`, assetId: ipo.id, offerPrice: ipo.offerPrice, ratio: ipo.firstDayRatio, tag: ipo.sector });
    this.pendingIpo = null;
  }

  // ------------------------------------------------------------------ 달 끝: 상장폐지, 부도, 분할, 새 급등주
  private monthEndChecks(month: number, rng: Rng, events: GameEvent[], bars: Record<string, Bar[]>) {
    const lastDay = weekdaysOfMonth(month).at(-1)!;
    // 액면분할
    for (const s of this.pendingSplits.filter((x) => x.month === month)) {
      const p = this.price[s.id]!;
      const ratio = p >= 1_500_000 ? 10 : 5;
      this.price[s.id] = Math.max(1, Math.round(p / ratio));
      if (this.logF[s.id] !== undefined) this.logF[s.id]! -= Math.log(ratio);
      events.push({ kind: 'split', date: lastDay, title: `${this.def(s.id)!.name} 액면분할 1주 → ${ratio}주`, assetId: s.id, ratio });
    }
    this.pendingSplits = this.pendingSplits.filter((x) => x.month !== month);
    // 너무 싸진 ETF는 병합 (10주 → 1주)
    for (const d of this.defs) {
      if (d.kind === 'etf' && this.status[d.id] === 'active' && this.price[d.id]! < 1000) {
        this.price[d.id] = this.price[d.id]! * 10;
        events.push({ kind: 'split', date: lastDay, title: `${d.name} 주식 병합 10주 → 1주`, assetId: d.id, ratio: 0.1 });
      }
    }
    // 급등주·새로 상장한 회사 상장폐지
    for (const d of this.defs) {
      if (this.status[d.id] !== 'active') continue;
      const isThin = d.kind === 'theme' || (d.listedMonth !== undefined && d.kind === 'kr_stock');
      if (!isThin) continue;
      const ref = d.kind === 'theme' ? this.theme[d.id]!.refPrice : Math.exp(this.logF[d.id] ?? Math.log(this.price[d.id]!));
      const p = this.price[d.id]!;
      const weak = p < ref * 0.3 || p < 300;
      if ((weak && rng.chance(0.12)) || (d.kind === 'theme' && rng.chance(0.003))) {
        this.status[d.id] = 'delisted';
        const recovery = Math.max(0, Math.round(p * 0.1));
        events.push({ kind: 'delist', date: lastDay, title: `${d.name} 상장폐지`, assetId: d.id, recovery, big: false, tag: d.sector });
        if (d.kind === 'theme') this.nextThemeMonth = month + rng.int(2, 5);
      }
    }
    if (month === this.nextThemeMonth) this.addTheme(month, rng, events, lastDay);
    // 회사채 부도
    for (const d of this.defs) {
      if (d.kind !== 'bond' || this.status[d.id] !== 'active') continue;
      const b = this.real.catalog.assets.find((a) => a.id === d.id)?.bond;
      if (!b?.defaultPerYear) continue;
      const hazard = (b.defaultPerYear / 12) * (1 + 4 * this.crisis);
      if (rng.chance(hazard)) {
        this.status[d.id] = 'defaulted';
        const recovery = Math.round(this.price[d.id]! * 0.3);
        events.push({ kind: 'default', date: lastDay, title: `${d.name.split(' ')[0]} 부도, 회사채 원금 일부만 돌려받아`, assetId: d.id, recovery, big: true, tag: '채권' });
      }
    }
    void bars;
    // 위기가 끝나면 부도난 회사채 대신 새 회사채가 나온다 (같은 id를 다시 쓰지 않음)
  }

  private addTheme(month: number, rng: Rng, events: GameEvent[], date: string) {
    const n = this.themeCounter;
    this.themeCounter++;
    const letter = n < 26 ? String.fromCharCode(65 + n) : String(n + 1);
    const id = `T_${letter}`;
    const p = Math.round(rng.range(2000, 9000) / 10) * 10;
    this.defs.push({ id, name: `가상 테마주 ${letter}`, kind: 'theme', sector: '급등주', currency: 'KRW', exchange: 'KQ', priceLimit: true, thin: true, virtual: true, dividendYield: 0, dividendMonths: [], listedMonth: month + 1 });
    this.params[id] = { beta: 1.2, sectorLoad: 1, idioVol: 0.035, fxExposure: 0, oilExposure: 0, growth: 1.2, ai: 0 };
    this.status[id] = 'active';
    this.price[id] = p;
    this.recent[id] = [];
    this.idioVar[id] = 1;
    this.gRate[id] = -0.05;
    this.theme[id] = { regime: 'calm', daysLeft: rng.int(10, 60), refPrice: p, theme: rng.pick(THEME_NAMES) };
    events.push({ kind: 'listing', date, title: `가상 테마주 ${letter} 새로 상장 (${this.theme[id]!.theme})`, assetId: id, tag: '급등주' });
  }

  // ------------------------------------------------------------------ 금리
  private meetingsOf(month: number): { bank: RateBank; date: string }[] {
    if (month <= LAST_REAL_MONTH_INDEX) {
      const key = monthKey(month);
      return this.real.events.rates.filter((r) => r.date.startsWith(key)).map((r) => ({ bank: r.bank, date: r.date }));
    }
    const out: { bank: RateBank; date: string }[] = [];
    if (FOMC_MONTHS.includes(month % 12)) out.push({ bank: 'FOMC', date: nthWeekday(month, 3, 3) });
    if (BOK_MONTHS.includes(month % 12)) out.push({ bank: 'BOK', date: nthWeekday(month, 4, 3) });
    return out;
  }

  /** 시장 예상 확률 (게임 추정) */
  expectation(bank: RateBank, month: number): RateExpectation {
    const growth = (id: IndexId) => {
      const h = this.idxHist[id];
      return h.length > 2 ? Math.log(h.at(-1)! / h[0]!) : 0;
    };
    let gap: number;
    if (bank === 'FOMC') {
      const infl = month <= LAST_REAL_MONTH_INDEX ? this.realYoY('US_CPI', month - 1) ?? this.inflUS : this.inflUS;
      const target = clamp(1.0 + infl + 0.5 * (infl - 2) - 2.5 * this.crisis + 1.2 * growth('SP500'), 0.25, 8);
      gap = target - (this.fedUpper - 0.125);
    } else {
      const infl = month <= LAST_REAL_MONTH_INDEX ? this.realYoY('KR_CPI', month - 1) ?? this.inflKR : this.inflKR;
      const target = clamp(0.6 + infl + 0.5 * (infl - 2) - 2 * this.crisis + 0.8 * growth('KOSPI') + 0.15 * (this.fedUpper - this.bok - 1), 0.25, 7);
      gap = target - this.bok;
    }
    const hike = 0.92 * logistic((gap - 0.45) / 0.2);
    const cut = 0.92 * logistic((-gap - 0.45) / 0.2);
    const hold = Math.max(0, 1 - hike - cut);
    const r = (x: number) => Math.round(x * 100) / 100;
    return { cut: r(cut), hold: r(hold), hike: r(1 - r(cut) - r(hold)) };
  }

  private decideRate(bank: RateBank, date: string, month: number, virtual: boolean, rng: Rng): RateDecisionInfo {
    const key = `${bank}-${month}`;
    const expected = this.expectations.get(key) ?? this.expectation(bank, month);
    if (!virtual) {
      const r = this.real.events.rates.find((x) => x.bank === bank && x.date === date)!;
      if (r.bank === 'FOMC') this.fedUpper = r.upper;
      else this.bok = r.rate;
      this.deposit = this.macroValue('KR_DEPOSIT', date) ?? this.bok + 0.3;
      return { bank, date, decision: r.decision, rate: r.bank === 'FOMC' ? r.upper : r.rate, expected };
    }
    // 그날의 실제 확률 (예상 이후 상황이 바뀌었을 수 있다)
    const now = this.expectation(bank, month);
    const u = rng.float();
    let move = u < now.cut ? -0.25 : u < now.cut + now.hold ? 0 : 0.25;
    if (move < 0 && this.crisis > 0.7 && rng.chance(0.4)) move = -0.5;
    const before = bank === 'FOMC' ? this.fedUpper : this.bok;
    const after = clamp(before + move, bank === 'FOMC' ? 0.25 : 0.5, 8);
    move = after - before;
    if (bank === 'FOMC') this.fedUpper = after;
    else this.bok = after;
    this.deposit = Math.max(0.3, this.bok + 0.35);
    // 예상과 다르면 충격이 더 크다
    const expMove = (expected.hike - expected.cut) * 0.25;
    const surprise = (move - expMove) / 0.25;
    const region = bank === 'FOMC' ? 'market:ALL' : 'market:KR';
    const size = bank === 'FOMC' ? 0.012 : 0.009;
    const push = (target: string, jump: number) =>
      this.effects.push({ target, jump, jumpDays: 1, drift: 0, months: 1, startDay: this.dayIndexOf(date, month), daysDone: 0, monthsLeft: 1 });
    push(region, -surprise * size);
    push('coin', -surprise * size * 2.5);
    push('gold', -surprise * size * 0.5);
    push('fx', bank === 'FOMC' ? surprise * 0.004 : -surprise * 0.005);
    for (const s of ['반도체', 'AI·소프트웨어', '인터넷', '바이오', '양자', '보안']) push(`sector:${s}`, -surprise * size * 0.5);
    const decision = move > 0 ? '인상' : move < 0 ? '인하' : '동결';
    return { bank, date, decision, rate: after, expected };
  }

  private dayIndexOf(date: string, month: number): number {
    return Math.max(0, this.monthDays(month).indexOf(date));
  }

  // ------------------------------------------------------------------ 달 끝 지표
  private macroSnapshot(month: number, lastDay: string, virtual: boolean): MacroSnapshot {
    if (!virtual) {
      this.deposit = this.macroValue('KR_DEPOSIT', lastDay) ?? this.deposit;
      this.inflUS = this.realYoY('US_CPI', month) ?? this.inflUS;
      this.inflKR = this.realYoY('KR_CPI', month) ?? this.inflKR;
    }
    return {
      fedLower: Math.round((this.fedUpper - 0.25) * 100) / 100,
      fedUpper: this.fedUpper,
      bok: this.bok,
      deposit: Math.round(this.deposit * 100) / 100,
      tb3y: Math.round(this.tb3y * 100) / 100,
      cb3y: Math.round(this.cb3y * 100) / 100,
      usCpiYoY: Math.round(this.inflUS * 10) / 10,
      krCpiYoY: Math.round(this.inflKR * 10) / 10,
      oil: Math.round(this.oil * 10) / 10,
      fx: Math.round(this.fx * 10) / 10,
      fearGreed: this.fearGreed(lastDay, virtual),
      aiIndex: this.aiShown,
    };
  }

  /** 공포·탐욕 지수 (게임 자체 계산): 최근 흐름이 좋고 변동성이 낮으면 탐욕 */
  private fearGreed(day: string, virtual: boolean): number {
    const mom = (id: IndexId) => {
      const h = this.idxHist[id];
      if (h.length < 20) return 0;
      const avg = h.slice(-60).reduce((a, b) => a + b, 0) / Math.min(60, h.length);
      return Math.log(h.at(-1)! / avg);
    };
    const m = (mom('SP500') + mom('KOSPI')) / 2;
    let volRatio: number;
    if (!virtual) {
      const vix = this.macroValue('VIX', day) ?? 18;
      volRatio = vix / 18;
    } else volRatio = Math.sqrt(this.regionVar.US) / BASE_VOL.US;
    const v = 50 + 32 * Math.tanh(m / 0.05) - 22 * Math.tanh((volRatio - 1) * 1.5) - 15 * this.crisis;
    return clamp(Math.round(v), 0, 100);
  }

  // ------------------------------------------------------------------ 신문
  private realNews(month: number, rates: RateDecisionInfo[]): Newspaper {
    const key = `${monthKey(month).slice(0, 4)}-${monthKey(month).slice(4)}`;
    const n = this.real.events.news.find((x) => x.month === key);
    const tagOf = (t: string) =>
      /금리|연준|FOMC|한국은행/.test(t) ? '금리' : /코인|비트코인/.test(t) ? '코인' : /유가|이란|전쟁|관세|미국/.test(t) ? '세계' : /코스피|증시|상장|ETF/.test(t) ? '증시' : '경제';
    if (!n) return { headline: '', lead: '', items: [], big: false };
    const items = n.items.slice(1).map((t) => ({ tag: tagOf(t), title: t }));
    for (const r of rates) if (!items.some((i) => i.tag === '금리')) items.push({ tag: '금리', title: `${r.bank === 'FOMC' ? '미국 연준' : '한국은행'} 기준금리 ${r.decision} (${r.rate.toFixed(2)}%)` });
    return { headline: n.headline, lead: n.items[0] ?? '', items: items.slice(0, 3), big: n.big };
  }

  private makeNews(month: number, outcomes: EventOutcome[], rates: RateDecisionInfo[], events: GameEvent[], acts: ActId[], openKRW: Record<string, number>): Newspaper {
    void openKRW;
    const pct = (id: IndexId) => {
      const h = this.idxHist[id];
      const n = Math.min(h.length - 1, this.monthDays(month).length);
      return n > 0 ? (h.at(-1)! / h.at(-1 - n)! - 1) * 100 : 0;
    };
    const kospi = pct('KOSPI');
    const nasdaq = pct('NASDAQ');
    const sign = (x: number) => `${x >= 0 ? '+' : ''}${x.toFixed(1)}%`;
    const lead = `이번 달 코스피 ${sign(kospi)}, 나스닥 ${sign(nasdaq)}. 원·달러 환율은 ${Math.round(this.fx).toLocaleString('ko-KR')}원, 국제 유가는 배럴당 ${Math.round(this.oil)}달러다.`;
    const cands: { score: number; tag: string; title: string; big: boolean }[] = [];
    for (const o of outcomes) {
      const mag = Math.max(...o.effects.map((e) => Math.abs(e.jump)), 0);
      cands.push({ score: (o.big ? 10 : 0) + (o.tier === 'rare' ? 3 : o.tier === 'sometimes' ? 1.5 : 0) + mag * 10, tag: o.tag, title: o.title, big: !!o.big });
    }
    for (const r of rates) {
      const exp = r.expected;
      const surprised = exp && ((r.decision === '인상' && exp.hike < 0.4) || (r.decision === '인하' && exp.cut < 0.4) || (r.decision === '동결' && exp.hold < 0.4));
      const who = r.bank === 'FOMC' ? '미국 FOMC' : '한국은행';
      const title = `${who} 기준금리 ${r.decision}${surprised ? ', 시장 예상 빗나가' : ''} (${r.bank === 'FOMC' ? `${(r.rate - 0.25).toFixed(2)}~${r.rate.toFixed(2)}%` : `${r.rate.toFixed(2)}%`})`;
      cands.push({ score: (r.decision !== '동결' ? 4 : 1) + (surprised ? 4 : 0), tag: '금리', title, big: !!surprised && r.decision !== '동결' });
    }
    for (const e of events) {
      if (e.kind === 'policy' || e.kind === 'default' || e.kind === 'ipo_listing') cands.push({ score: e.big ? 6 : 2, tag: e.tag ?? '경제', title: e.title, big: !!e.big });
    }
    for (const a of this.scenario.acts) {
      if (a.start === month && a.act !== 'rotation') {
        const n = ACT_NEWS[a.act];
        cands.push({ score: 5, tag: n.tag, title: n.titles[month % n.titles.length]!, big: BAD_ACTS.has(a.act) });
      }
    }
    if (Math.abs(kospi) >= 8 || Math.abs(nasdaq) >= 8) {
      cands.push({ score: 4, tag: '증시', title: `증시 ${kospi + nasdaq > 0 ? '급등' : '급락'}, 코스피 한 달 ${sign(kospi)}`, big: Math.abs(kospi) >= 12 });
    }
    cands.sort((a, b) => b.score - a.score);
    if (cands.length === 0) cands.push({ score: 0, tag: '증시', title: `코스피 한 달 ${sign(kospi)}, 조용한 한 달`, big: false });
    const top = cands[0]!;
    void acts;
    return { headline: top.title, lead, items: cands.slice(1, 4).map((c) => ({ tag: c.tag, title: c.title })), big: cands.some((c) => c.big) };
  }

  /** 다음 달 일정 (FOMC 예상 확률은 게임 추정) */
  private makeSchedule(month: number): ScheduleItem[] {
    const out: ScheduleItem[] = [];
    for (const m of this.meetingsOf(month)) {
      const expected = this.expectation(m.bank, month);
      this.expectations.set(`${m.bank}-${month}`, expected);
      out.push({ kind: m.bank, date: m.date, title: m.bank === 'FOMC' ? '미국 FOMC 금리 결정' : '한국은행 금리 결정', expected });
    }
    if ([0, 3, 6, 9].includes(month % 12)) out.push({ kind: 'earnings', date: nthWeekday(month, 4, 4), title: '실적 발표 시즌' });
    if (this.pendingIpo) out.push({ kind: 'ipo', date: this.pendingIpo.listDate, title: `${this.pendingIpo.name} 상장` });
    if (month % 48 === 39) out.push({ kind: 'halving', date: nthWeekday(month, 3, 3), title: '비트코인 반감기' });
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }
}

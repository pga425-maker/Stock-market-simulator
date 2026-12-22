// 사건(변수) 목록. 자주(매달 몇 개) / 가끔(1년에 몇 번) / 드묾(몇 년에 한 번)
// 효과는 터진 날 크게(jump) 오고, 몇 달에 걸쳐 줄어드는 흐름(drift)으로 남는다.

import type { Rng } from '../core/rng';
import type { ActId } from './scenario';

export type Tier = 'often' | 'sometimes' | 'rare';

/**
 * target 종류
 *  market:KR / market:US / market:ALL / sector:이름 / asset:id / coin(전체 코인) / alts(비트코인 뺀 코인)
 *  gold / oil / fx(원·달러 환율) / airline(항공) / refiner(정유) / exporters(국내 수출주) / growth(성장주)
 */
export interface Effect {
  target: string;
  /** 터진 날부터 jumpDays 동안 나눠서 오는 로그 수익률 합 */
  jump: number;
  jumpDays: number;
  /** 연 기준 추가 흐름 (0.2 = 연 +20% 쪽), months 동안 점점 줄어듦 */
  drift: number;
  months: number;
  /** 회사 본래 가치(펀더멘털)에 남는 몫 (주식만) */
  fundamental?: number;
}

export interface EventContext {
  month: number;
  acts: ActId[];
  /** 이번 달에 막 시작한 막 */
  starting: ActId[];
  crisis: number;
  aiIndex: number;
  overheatLine: number;
  oil: number;
  /** 이번 달이 실적 발표 달인지 (1, 4, 7, 10월) */
  earningsMonth: boolean;
  stocks: { id: string; name: string; sector: string; kind: string; price: number }[];
  quantumThreatActive: boolean;
}

export interface EventOutcome {
  id: string;
  tier: Tier;
  title: string;
  tag: string;
  effects: Effect[];
  big?: boolean;
  /** 위기 정도 더하기 (0~1) */
  crisis?: number;
  /** 유가 기준값 바꾸기 (달러) */
  oilAnchorAdd?: number;
  /** 물가 상승률 더하기 (%p) */
  inflationAdd?: number;
  /** 소문 문장 (한두 달 먼저 나올 때) */
  rumor?: string;
  tone: 'good' | 'bad';
  assetId?: string;
  sector?: string;
  /** 특수 처리 */
  special?: 'quantum_threat' | 'quantum_fix' | 'split' | 'merger';
}

export interface EventDef {
  id: string;
  tier: Tier;
  /** 이 달에 몇 번까지 일어날 수 있는지 */
  max: number;
  prob(ctx: EventContext): number;
  make(ctx: EventContext, rng: Rng): EventOutcome | null;
}

const has = (ctx: EventContext, a: ActId) => ctx.acts.includes(a);
/** 그 막일 때만 일어나는 사건의 확률: 막이 시작되는 달과 그 뒤 */
const during = (ctx: EventContext, a: ActId, atStart: number, later: number) => (ctx.starting.includes(a) ? atStart : has(ctx, a) ? later : 0);
const pickStock = (ctx: EventContext, rng: Rng, f: (s: EventContext['stocks'][number]) => boolean) => {
  const list = ctx.stocks.filter(f);
  return list.length ? rng.pick(list) : null;
};
const isRealStock = (s: EventContext['stocks'][number]) => s.kind === 'kr_stock' || s.kind === 'us_stock';

export const EVENT_DEFS: EventDef[] = [
  // ---------------- 개별 종목 (자주) ----------------
  {
    id: 'earnings_surprise', tier: 'often', max: 4,
    prob: (c) => (c.earningsMonth ? 0.95 : 0.15),
    make(c, r) {
      const s = pickStock(c, r, isRealStock);
      if (!s) return null;
      const j = r.range(0.04, 0.12);
      return { id: this.id, tier: this.tier, title: `${s.name}, 시장 예상 넘는 실적`, tag: s.sector, tone: 'good', assetId: s.id,
        effects: [{ target: `asset:${s.id}`, jump: j, jumpDays: 1, drift: 0.15, months: 2, fundamental: j * 0.6 }],
        rumor: `${s.name} 실적이 생각보다 좋다는 이야기가 돈다` };
    },
  },
  {
    id: 'earnings_shock', tier: 'often', max: 3,
    prob: (c) => (c.earningsMonth ? 0.85 : 0.12),
    make(c, r) {
      const s = pickStock(c, r, isRealStock);
      if (!s) return null;
      const j = -r.range(0.05, 0.14);
      return { id: this.id, tier: this.tier, title: `${s.name}, 실적 쇼크`, tag: s.sector, tone: 'bad', assetId: s.id,
        effects: [{ target: `asset:${s.id}`, jump: j, jumpDays: 1, drift: -0.15, months: 2, fundamental: j * 0.6 }],
        rumor: `${s.name} 실적이 크게 나쁠 거라는 말이 나온다` };
    },
  },
  {
    id: 'big_order', tier: 'often', max: 2, prob: () => 0.55,
    make(c, r) {
      const s = pickStock(c, r, (x) => isRealStock(x) && ['조선·방산', '전력·원전', '반도체', '2차전지'].includes(x.sector));
      if (!s) return null;
      const j = r.range(0.05, 0.15);
      return { id: this.id, tier: this.tier, title: `${s.name}, 대형 수주 따내`, tag: s.sector, tone: 'good', assetId: s.id,
        effects: [{ target: `asset:${s.id}`, jump: j, jumpDays: 2, drift: 0.1, months: 2, fundamental: j * 0.7 }],
        rumor: `한 ${s.sector} 회사가 대형 수주를 앞두고 있다` };
    },
  },
  {
    id: 'product_hit', tier: 'often', max: 1, prob: () => 0.35,
    make(c, r) {
      const s = pickStock(c, r, (x) => isRealStock(x) && ['인터넷', 'AI·소프트웨어', '게임', '자동차', '바이오', '소비재'].includes(x.sector));
      if (!s) return null;
      const j = r.range(0.06, 0.18);
      return { id: this.id, tier: this.tier, title: `${s.name} 신제품 대박`, tag: s.sector, tone: 'good', assetId: s.id,
        effects: [{ target: `asset:${s.id}`, jump: j, jumpDays: 2, drift: 0.12, months: 3, fundamental: j * 0.6 }],
        rumor: `${s.name}가 준비 중인 신제품 반응이 좋다는 소문` };
    },
  },
  {
    id: 'product_fail', tier: 'often', max: 1, prob: () => 0.3,
    make(c, r) {
      const s = pickStock(c, r, (x) => isRealStock(x) && ['인터넷', 'AI·소프트웨어', '게임', '자동차', '바이오', '소비재'].includes(x.sector));
      if (!s) return null;
      const j = -r.range(0.06, 0.16);
      return { id: this.id, tier: this.tier, title: `${s.name} 신제품 반응 싸늘`, tag: s.sector, tone: 'bad', assetId: s.id,
        effects: [{ target: `asset:${s.id}`, jump: j, jumpDays: 2, drift: -0.1, months: 2, fundamental: j * 0.5 }] };
    },
  },
  {
    id: 'buyback', tier: 'often', max: 2, prob: () => 0.45,
    make(c, r) {
      const s = pickStock(c, r, isRealStock);
      if (!s) return null;
      const j = r.range(0.03, 0.06);
      return { id: this.id, tier: this.tier, title: `${s.name}, 자사주 매입·배당 확대`, tag: s.sector, tone: 'good', assetId: s.id,
        effects: [{ target: `asset:${s.id}`, jump: j, jumpDays: 1, drift: 0.05, months: 3, fundamental: j * 0.8 }] };
    },
  },
  {
    id: 'rights_offering', tier: 'often', max: 1, prob: () => 0.25,
    make(c, r) {
      const s = pickStock(c, r, (x) => x.kind === 'kr_stock' || x.kind === 'theme');
      if (!s) return null;
      const j = -r.range(0.08, 0.16);
      return { id: this.id, tier: this.tier, title: `${s.name}, 유상증자 발표`, tag: s.sector, tone: 'bad', assetId: s.id,
        effects: [{ target: `asset:${s.id}`, jump: j, jumpDays: 1, drift: 0, months: 1, fundamental: j * 0.5 }],
        rumor: `${s.name}가 돈을 새로 모은다는(유상증자) 말이 돈다` };
    },
  },
  {
    id: 'ceo_change', tier: 'often', max: 1, prob: () => 0.2,
    make(c, r) {
      const s = pickStock(c, r, isRealStock);
      if (!s) return null;
      const good = r.chance(0.5);
      const j = (good ? 1 : -1) * r.range(0.02, 0.07);
      return { id: this.id, tier: this.tier, title: `${s.name} 대표 교체${good ? ', 시장은 반겨' : ', 불안감 커져'}`, tag: s.sector, tone: good ? 'good' : 'bad', assetId: s.id,
        effects: [{ target: `asset:${s.id}`, jump: j, jumpDays: 1, drift: 0, months: 1 }] };
    },
  },
  {
    id: 'lawsuit', tier: 'often', max: 1, prob: () => 0.25,
    make(c, r) {
      const s = pickStock(c, r, isRealStock);
      if (!s) return null;
      const j = -r.range(0.03, 0.1);
      return { id: this.id, tier: this.tier, title: `${s.name}, 대형 소송에 휘말려`, tag: s.sector, tone: 'bad', assetId: s.id,
        effects: [{ target: `asset:${s.id}`, jump: j, jumpDays: 1, drift: -0.05, months: 2, fundamental: j * 0.3 }] };
    },
  },
  {
    id: 'recall', tier: 'often', max: 1, prob: () => 0.15,
    make(c, r) {
      const s = pickStock(c, r, (x) => isRealStock(x) && ['자동차', '바이오', '2차전지'].includes(x.sector));
      if (!s) return null;
      const j = -r.range(0.05, 0.12);
      return { id: this.id, tier: this.tier, title: `${s.name}, 대규모 리콜`, tag: s.sector, tone: 'bad', assetId: s.id,
        effects: [{ target: `asset:${s.id}`, jump: j, jumpDays: 2, drift: -0.05, months: 2, fundamental: j * 0.4 }] };
    },
  },
  {
    id: 'factory_fire', tier: 'often', max: 1, prob: () => 0.1,
    make(c, r) {
      const s = pickStock(c, r, (x) => x.kind === 'kr_stock' && ['반도체', '2차전지', '자동차', '에너지·운송'].includes(x.sector));
      if (!s) return null;
      const j = -r.range(0.04, 0.1);
      return { id: this.id, tier: this.tier, title: `${s.name} 공장에 불, 생산 차질`, tag: s.sector, tone: 'bad', assetId: s.id,
        effects: [{ target: `asset:${s.id}`, jump: j, jumpDays: 1, drift: -0.03, months: 2, fundamental: j * 0.3 }] };
    },
  },
  {
    id: 'merger', tier: 'sometimes', max: 1, prob: () => 0.12,
    make(c, r) {
      const s = pickStock(c, r, isRealStock);
      if (!s) return null;
      const j = r.range(0.12, 0.25);
      return { id: this.id, tier: this.tier, title: `${s.name}, 큰 회사에 인수 추진`, tag: s.sector, tone: 'good', assetId: s.id, special: 'merger',
        effects: [{ target: `asset:${s.id}`, jump: j, jumpDays: 2, drift: 0, months: 1, fundamental: j }],
        rumor: `${s.name}를 사려는 회사가 있다는 소문` };
    },
  },
  {
    id: 'stock_split', tier: 'sometimes', max: 1,
    prob: (c) => (c.stocks.some((s) => s.kind === 'kr_stock' && s.price >= 500_000) ? 0.12 : 0),
    make(c, r) {
      const s = pickStock(c, r, (x) => x.kind === 'kr_stock' && x.price >= 500_000);
      if (!s) return null;
      return { id: this.id, tier: this.tier, title: `${s.name}, 액면분할 결정 (1주가 여러 주로)`, tag: s.sector, tone: 'good', assetId: s.id, special: 'split',
        effects: [{ target: `asset:${s.id}`, jump: 0.03, jumpDays: 1, drift: 0, months: 1 }] };
    },
  },
  // ---------------- 섹터 ----------------
  {
    id: 'policy_support', tier: 'often', max: 1, prob: () => 0.25,
    make(_c, r) {
      const sector = r.pick(['반도체', '전력·원전', '2차전지', '바이오', '조선·방산', '자동차', 'AI·소프트웨어', '게임']);
      return { id: this.id, tier: this.tier, title: `정부, ${sector} 지원 대책 발표`, tag: sector, tone: 'good', sector,
        effects: [{ target: `sector:${sector}`, jump: 0.03, jumpDays: 2, drift: 0.2, months: 3 }],
        rumor: `정부가 ${sector} 쪽에 큰 지원책을 준비 중이라는 말` };
    },
  },
  {
    id: 'commodity_spike', tier: 'sometimes', max: 1, prob: () => 0.12,
    make(_c, r) {
      const sector = r.pick(['2차전지', '자동차', '조선·방산']);
      return { id: this.id, tier: this.tier, title: `원자재값 급등, ${sector} 수익성 걱정`, tag: sector, tone: 'bad', sector,
        effects: [{ target: `sector:${sector}`, jump: -0.04, jumpDays: 3, drift: -0.1, months: 3 }], inflationAdd: 0.15 };
    },
  },
  {
    id: 'chip_export_control', tier: 'sometimes', max: 1, prob: () => 0.07,
    make() {
      return { id: this.id, tier: this.tier, title: '반도체 수출 규제 강화, 반도체주 급락', tag: '반도체', tone: 'bad', sector: '반도체',
        effects: [{ target: 'sector:반도체', jump: -0.09, jumpDays: 3, drift: -0.1, months: 3 }],
        rumor: '반도체 수출을 더 막는 규제가 나온다는 이야기' };
    },
  },
  {
    id: 'ai_bubble_burst', tier: 'sometimes', max: 1,
    // AI 지수가 과열선 위면 조정 확률이 커진다
    prob: (c) => (c.aiIndex > c.overheatLine ? 0.18 + (c.aiIndex - c.overheatLine) * 0.03 : 0),
    make(_c, r) {
      const s = r.range(0.12, 0.28);
      return { id: this.id, tier: this.tier, title: 'AI 과열 경고, AI 관련주 한꺼번에 급락', tag: 'AI', tone: 'bad', big: true,
        effects: [
          { target: 'sector:반도체', jump: -s, jumpDays: 5, drift: -0.2, months: 3 },
          { target: 'sector:AI·소프트웨어', jump: -s * 0.9, jumpDays: 5, drift: -0.15, months: 3 },
          { target: 'sector:전력·원전', jump: -s * 0.7, jumpDays: 5, drift: -0.1, months: 2 },
          { target: 'sector:양자', jump: -s, jumpDays: 5, drift: -0.15, months: 2 },
          { target: 'market:ALL', jump: -s * 0.25, jumpDays: 5, drift: 0, months: 1 },
        ] };
    },
  },
  // ---------------- 시장 전체 ----------------
  {
    id: 'fx_spike', tier: 'sometimes', max: 1, prob: (c) => 0.08 + c.crisis * 0.1,
    make() {
      return { id: this.id, tier: this.tier, title: '원·달러 환율 급등, 수출주는 웃고 내수주는 울상', tag: '환율', tone: 'bad',
        effects: [{ target: 'fx', jump: 0.05, jumpDays: 5, drift: 0, months: 1 }, { target: 'market:KR', jump: -0.03, jumpDays: 3, drift: 0, months: 1 }] };
    },
  },
  {
    id: 'fx_drop', tier: 'sometimes', max: 1, prob: () => 0.07,
    make() {
      return { id: this.id, tier: this.tier, title: '원화 강세, 환율 급락', tag: '환율', tone: 'good',
        effects: [{ target: 'fx', jump: -0.045, jumpDays: 5, drift: 0, months: 1 }, { target: 'market:KR', jump: 0.02, jumpDays: 3, drift: 0, months: 1 }] };
    },
  },
  {
    id: 'oil_spike', tier: 'sometimes', max: 1, prob: (c) => 0.08 + (c.acts.includes('crisis') ? 0.2 : 0),
    make() {
      return { id: this.id, tier: this.tier, title: '중동 불안에 국제 유가 급등', tag: '세계', tone: 'bad',
        effects: [{ target: 'oil', jump: 0.22, jumpDays: 5, drift: 0, months: 1 }, { target: 'market:ALL', jump: -0.025, jumpDays: 3, drift: 0, months: 1 }],
        oilAnchorAdd: 15, inflationAdd: 0.4,
        rumor: '산유국 쪽 분위기가 심상치 않다는 이야기' };
    },
  },
  {
    id: 'geopolitics', tier: 'sometimes', max: 1, prob: (c) => 0.07 + (has(c, 'crisis') ? 0.15 : 0),
    make() {
      return { id: this.id, tier: this.tier, title: '지정학 위기 고조, 안전자산으로 돈 몰려', tag: '세계', tone: 'bad',
        effects: [
          { target: 'market:ALL', jump: -0.06, jumpDays: 4, drift: -0.05, months: 2 },
          { target: 'gold', jump: 0.05, jumpDays: 4, drift: 0.1, months: 2 },
          { target: 'coin', jump: -0.08, jumpDays: 4, drift: 0, months: 1 },
          { target: 'sector:조선·방산', jump: 0.06, jumpDays: 4, drift: 0.1, months: 2 },
        ], crisis: 0.35 };
    },
  },
  {
    id: 'tariff', tier: 'sometimes', max: 1, prob: () => 0.09,
    make() {
      return { id: this.id, tier: this.tier, title: '관세 분쟁 다시 불붙어, 수출주 약세', tag: '무역', tone: 'bad',
        effects: [{ target: 'market:ALL', jump: -0.04, jumpDays: 3, drift: -0.05, months: 2 }, { target: 'exporters', jump: -0.05, jumpDays: 3, drift: -0.05, months: 2 }],
        crisis: 0.15, rumor: '새 관세 발표가 곧 나온다는 말' };
    },
  },
  {
    id: 'recession_fear', tier: 'sometimes', max: 1, prob: (c) => 0.06 + c.crisis * 0.1,
    make() {
      return { id: this.id, tier: this.tier, title: '경기침체 공포 확산, 증시 급락', tag: '경제', tone: 'bad', big: true,
        effects: [{ target: 'market:ALL', jump: -0.08, jumpDays: 6, drift: -0.12, months: 3 }, { target: 'gold', jump: 0.03, jumpDays: 4, drift: 0.05, months: 2 }],
        crisis: 0.45, inflationAdd: -0.3 };
    },
  },
  {
    id: 'election', tier: 'sometimes', max: 1, prob: (c) => (c.month % 12 === 2 || c.month % 12 === 10 ? 0.12 : 0.02),
    make(_c, r) {
      const sector = r.pick(['2차전지', '전력·원전', '바이오', '금융', '조선·방산']);
      const good = r.chance(0.55);
      return { id: this.id, tier: this.tier, title: `선거 뒤 정책 변화 예고, ${sector} ${good ? '수혜' : '타격'} 기대`, tag: '정치', tone: good ? 'good' : 'bad', sector,
        effects: [{ target: `sector:${sector}`, jump: good ? 0.05 : -0.05, jumpDays: 2, drift: good ? 0.15 : -0.12, months: 4 }] };
    },
  },
  {
    id: 'war', tier: 'rare', max: 1, prob: (c) => 0.008 + (has(c, 'crisis') ? 0.08 : 0),
    make() {
      return { id: this.id, tier: this.tier, title: '전쟁 발발, 세계 증시 폭락하고 유가·금값 치솟아', tag: '세계', tone: 'bad', big: true,
        effects: [
          { target: 'market:ALL', jump: -0.15, jumpDays: 8, drift: -0.15, months: 4 },
          { target: 'oil', jump: 0.4, jumpDays: 8, drift: 0, months: 1 },
          { target: 'gold', jump: 0.12, jumpDays: 8, drift: 0.15, months: 4 },
          { target: 'coin', jump: -0.25, jumpDays: 8, drift: -0.1, months: 2 },
          { target: 'airline', jump: -0.2, jumpDays: 8, drift: -0.2, months: 4 },
          { target: 'refiner', jump: 0.15, jumpDays: 8, drift: 0.1, months: 3 },
          { target: 'sector:조선·방산', jump: 0.12, jumpDays: 8, drift: 0.2, months: 4 },
          { target: 'fx', jump: 0.06, jumpDays: 8, drift: 0, months: 1 },
        ], crisis: 1, oilAnchorAdd: 30, inflationAdd: 1.0 };
    },
  },
  {
    id: 'pandemic', tier: 'rare', max: 1, prob: () => 0.002,
    make() {
      return { id: this.id, tier: this.tier, title: '새 전염병 세계로 퍼져, 증시 대폭락', tag: '세계', tone: 'bad', big: true,
        effects: [
          { target: 'market:ALL', jump: -0.28, jumpDays: 15, drift: 0.1, months: 8 },
          { target: 'sector:바이오', jump: 0.15, jumpDays: 10, drift: 0.2, months: 4 },
          { target: 'airline', jump: -0.3, jumpDays: 15, drift: 0, months: 1 },
          { target: 'oil', jump: -0.4, jumpDays: 15, drift: 0, months: 1 },
          { target: 'coin', jump: -0.3, jumpDays: 10, drift: 0.2, months: 6 },
          { target: 'gold', jump: 0.05, jumpDays: 10, drift: 0.1, months: 4 },
        ], crisis: 1, oilAnchorAdd: -20, inflationAdd: -1.0 };
    },
  },
  // ---------------- 코인 ----------------
  {
    id: 'coin_etf_in', tier: 'often', max: 1, prob: () => 0.22,
    make() {
      return { id: this.id, tier: this.tier, title: '비트코인 ETF로 돈 몰려', tag: '코인', tone: 'good',
        effects: [{ target: 'coin', jump: 0.07, jumpDays: 4, drift: 0.2, months: 2 }] };
    },
  },
  {
    id: 'coin_etf_out', tier: 'often', max: 1, prob: () => 0.2,
    make() {
      return { id: this.id, tier: this.tier, title: '비트코인 ETF에서 돈 빠져나가', tag: '코인', tone: 'bad',
        effects: [{ target: 'coin', jump: -0.07, jumpDays: 4, drift: -0.2, months: 2 }] };
    },
  },
  {
    id: 'coin_institution', tier: 'sometimes', max: 1, prob: () => 0.08,
    make() {
      return { id: this.id, tier: this.tier, title: '대형 기관, 비트코인 대량 매수', tag: '코인', tone: 'good',
        effects: [{ target: 'coin', jump: 0.12, jumpDays: 3, drift: 0.2, months: 2 }], rumor: '큰 기관이 코인을 사들인다는 소문' };
    },
  },
  {
    id: 'exchange_hack', tier: 'sometimes', max: 1, prob: () => 0.07,
    make() {
      return { id: this.id, tier: this.tier, title: '대형 코인 거래소 해킹, 코인 급락', tag: '코인', tone: 'bad',
        effects: [{ target: 'coin', jump: -0.14, jumpDays: 3, drift: -0.1, months: 1 }, { target: 'alts', jump: -0.08, jumpDays: 3, drift: 0, months: 1 }] };
    },
  },
  {
    id: 'ai_security_shock', tier: 'sometimes', max: 1, prob: (c) => (c.month >= 24 ? 0.05 : 0),
    make() {
      return { id: this.id, tier: this.tier, title: 'AI 해킹 공격 늘어, 코인 불안·보안주 강세', tag: '보안', tone: 'bad',
        effects: [{ target: 'coin', jump: -0.09, jumpDays: 3, drift: 0, months: 1 }, { target: 'sector:보안', jump: 0.1, jumpDays: 3, drift: 0.15, months: 2 }] };
    },
  },
  {
    id: 'coin_regulation_tight', tier: 'sometimes', max: 1, prob: () => 0.06,
    make() {
      return { id: this.id, tier: this.tier, title: '코인 규제 강화 발표', tag: '코인', tone: 'bad',
        effects: [{ target: 'coin', jump: -0.12, jumpDays: 3, drift: -0.1, months: 2 }], rumor: '코인 규제가 세질 거라는 말' };
    },
  },
  {
    id: 'coin_regulation_ease', tier: 'sometimes', max: 1, prob: () => 0.06,
    make() {
      return { id: this.id, tier: this.tier, title: '코인 규제 완화, 시장 환호', tag: '코인', tone: 'good',
        effects: [{ target: 'coin', jump: 0.12, jumpDays: 3, drift: 0.15, months: 2 }] };
    },
  },
  {
    id: 'stablecoin_incident', tier: 'rare', max: 1, prob: () => 0.015,
    make() {
      return { id: this.id, tier: this.tier, title: '스테이블코인 가격 고정 깨져, 코인 시장 충격', tag: '코인', tone: 'bad', big: true,
        effects: [{ target: 'coin', jump: -0.2, jumpDays: 5, drift: -0.15, months: 2 }, { target: 'alts', jump: -0.15, jumpDays: 5, drift: 0, months: 1 }] };
    },
  },
  {
    id: 'quantum_threat', tier: 'rare', max: 1,
    prob: (c) => (c.month < 24 || c.quantumThreatActive ? 0 : has(c, 'act5') ? 0.12 : 0.006),
    make(_c, r) {
      const s = r.range(0.25, 0.45);
      return { id: this.id, tier: this.tier, title: '양자컴퓨터가 코인 암호를 깰 수 있다는 연구 발표, 코인 폭락', tag: '코인', tone: 'bad', big: true, special: 'quantum_threat',
        effects: [{ target: 'coin', jump: -s, jumpDays: 6, drift: -0.2, months: 3 }, { target: 'alts', jump: -s * 0.4, jumpDays: 6, drift: 0, months: 1 }, { target: 'sector:양자', jump: 0.15, jumpDays: 4, drift: 0.2, months: 2 }],
        rumor: '양자컴퓨터가 코인을 위협할 수 있다는 논문이 곧 나온다는 말' };
    },
  },
  {
    id: 'quantum_fix', tier: 'rare', max: 1,
    prob: (c) => (c.quantumThreatActive ? 0.12 : 0),
    make() {
      return { id: this.id, tier: this.tier, title: '코인 양자 내성 업그레이드 성공, 가격 회복', tag: '코인', tone: 'good', special: 'quantum_fix',
        effects: [{ target: 'coin', jump: 0.25, jumpDays: 6, drift: 0.2, months: 3 }] };
    },
  },
  // ---------------- 금 ----------------
  {
    id: 'central_bank_gold', tier: 'sometimes', max: 1, prob: () => 0.1,
    make() {
      return { id: this.id, tier: this.tier, title: '각국 중앙은행 금 사들여, 금값 강세', tag: '금', tone: 'good',
        effects: [{ target: 'gold', jump: 0.04, jumpDays: 4, drift: 0.12, months: 3 }] };
    },
  },
  // ---------------- 막마다 터지는 장면 (흐름 2의 막에서만 확률이 0보다 큼) ----------------
  {
    id: 'party_start', tier: 'sometimes', max: 1, prob: (c) => during(c, 'melt', 0.9, 0.12),
    make() {
      return { id: this.id, tier: this.tier, title: '새 주식 계좌 사상 최대, 증시로 돈 쏟아져', tag: '증시', tone: 'good',
        effects: [{ target: 'market:ALL', jump: 0.05, jumpDays: 5, drift: 0.1, months: 2 }, { target: 'coin', jump: 0.12, jumpDays: 5, drift: 0.2, months: 2 }] };
    },
  },
  {
    // 잔치 중의 겁주기: 크게 빠졌다가 금세 되돌아온다
    id: 'party_scare', tier: 'sometimes', max: 1, prob: (c) => during(c, 'melt', 0, 0.16),
    make(_c, r) {
      const s = r.range(0.05, 0.09);
      return { id: this.id, tier: this.tier, title: '빚투 경고에 하루아침 급락, 잔치 끝났나', tag: '증시', tone: 'bad',
        effects: [{ target: 'market:ALL', jump: -s, jumpDays: 3, drift: s * 6, months: 3 }] };
    },
  },
  {
    id: 'margin_cascade', tier: 'rare', max: 1, prob: (c) => during(c, 'hangover', 0.9, 0.12),
    make(_c, r) {
      const s = r.range(0.08, 0.15);
      return { id: this.id, tier: this.tier, title: '빚투 반대매매 쏟아져, 증시 와르르', tag: '증시', tone: 'bad', big: true,
        effects: [
          { target: 'market:ALL', jump: -s, jumpDays: 6, drift: -0.05, months: 2 },
          { target: 'coin', jump: -s * 2, jumpDays: 6, drift: -0.1, months: 2 },
          { target: 'sector:급등주', jump: -s, jumpDays: 6, drift: 0, months: 1 },
          { target: 'gold', jump: 0.03, jumpDays: 6, drift: 0.05, months: 2 },
        ], crisis: 0.2 };
    },
  },
  {
    id: 'bank_scare', tier: 'rare', max: 1, prob: (c) => during(c, 'recession', 0.25, 0.12),
    make(_c, r) {
      const s = r.range(0.07, 0.14);
      return { id: this.id, tier: this.tier, title: '해외 은행 위기설, 돈 찾으려는 줄 길어져', tag: '금융', tone: 'bad', big: true, sector: '금융',
        effects: [
          { target: 'sector:금융', jump: -s, jumpDays: 4, drift: -0.05, months: 2 },
          { target: 'market:ALL', jump: -0.05, jumpDays: 4, drift: 0, months: 1 },
          { target: 'gold', jump: 0.05, jumpDays: 4, drift: 0.08, months: 2 },
        ], crisis: 0.3, inflationAdd: -0.2, rumor: '해외 은행 한 곳이 위험하다는 말' };
    },
  },
  {
    // 불황 한가운데서 나오는 반격
    id: 'stimulus', tier: 'sometimes', max: 1, prob: (c) => during(c, 'recession', 0, 0.16) + during(c, 'recovery', 0.35, 0),
    make() {
      return { id: this.id, tier: this.tier, title: '정부·중앙은행 돈 풀기 총력전, 증시 급반등', tag: '경제', tone: 'good', big: true,
        effects: [{ target: 'market:ALL', jump: 0.08, jumpDays: 4, drift: 0.12, months: 3 }, { target: 'coin', jump: 0.1, jumpDays: 4, drift: 0.1, months: 2 }],
        inflationAdd: 0.3, rumor: '정부가 큰 경기 대책을 준비한다는 말' };
    },
  },
  {
    id: 'cpi_shock', tier: 'sometimes', max: 1, prob: (c) => during(c, 'inflation', 0.6, 0.22),
    make(_c, r) {
      const s = r.range(0.03, 0.07);
      return { id: this.id, tier: this.tier, title: '물가 발표 충격, 예상보다 훨씬 높아', tag: '물가', tone: 'bad', big: true,
        effects: [{ target: 'market:ALL', jump: -s, jumpDays: 2, drift: 0, months: 1 }, { target: 'gold', jump: 0.03, jumpDays: 2, drift: 0.1, months: 2 }, { target: 'refiner', jump: 0.05, jumpDays: 2, drift: 0.05, months: 2 }],
        inflationAdd: 0.6 };
    },
  },
  {
    id: 'cpi_relief', tier: 'sometimes', max: 1, prob: (c) => during(c, 'inflation', 0, 0.12) + during(c, 'pivot', 0.7, 0.1),
    make() {
      return { id: this.id, tier: this.tier, title: '물가 드디어 꺾였다, 증시 안도 랠리', tag: '물가', tone: 'good',
        effects: [{ target: 'market:ALL', jump: 0.045, jumpDays: 2, drift: 0.05, months: 2 }], inflationAdd: -0.4 };
    },
  },
  {
    // 박스권 속임수: 뚫는 척하고 되돌아오거나, 무너지는 척하고 되돌아온다
    id: 'box_fakeout', tier: 'sometimes', max: 1, prob: (c) => during(c, 'sideways', 0, 0.28),
    make(_c, r) {
      const up = r.chance(0.5);
      const s = r.range(0.04, 0.08);
      return { id: this.id, tier: this.tier, title: up ? '드디어 박스권 뚫었다, 추격 매수 몰려' : '박스권 바닥 깨졌다, 투매 쏟아져', tag: '증시', tone: up ? 'good' : 'bad',
        effects: [{ target: 'market:ALL', jump: up ? s : -s, jumpDays: 4, drift: up ? -s * 6 : s * 6, months: 3 }] };
    },
  },
  {
    id: 'foreign_buy', tier: 'sometimes', max: 1, prob: (c) => during(c, 'kr_rerate', 0.8, 0.2),
    make() {
      return { id: this.id, tier: this.tier, title: '외국인, 한국 주식 쓸어 담아', tag: '증시', tone: 'good',
        effects: [{ target: 'market:KR', jump: 0.05, jumpDays: 5, drift: 0.08, months: 2 }, { target: 'fx', jump: -0.02, jumpDays: 5, drift: 0, months: 1 }] };
    },
  },
  {
    id: 'foreign_sell', tier: 'sometimes', max: 1, prob: (c) => during(c, 'kr_cool', 0.85, 0.2) + during(c, 'kr_rerate', 0, 0.08),
    make() {
      return { id: this.id, tier: this.tier, title: '외국인 한꺼번에 팔아, 코스피 털썩', tag: '증시', tone: 'bad', big: true,
        effects: [{ target: 'market:KR', jump: -0.07, jumpDays: 5, drift: -0.05, months: 2 }, { target: 'fx', jump: 0.03, jumpDays: 5, drift: 0, months: 1 }] };
    },
  },
  {
    // 신약은 한 방에 대박 아니면 쪽박
    id: 'drug_result', tier: 'sometimes', max: 2, prob: (c) => during(c, 'bio', 0.6, 0.45),
    make(c, r) {
      const s = pickStock(c, r, (x) => isRealStock(x) && x.sector === '바이오');
      if (!s) return null;
      const good = r.chance(0.55);
      const j = good ? r.range(0.18, 0.4) : -r.range(0.18, 0.35);
      return { id: this.id, tier: this.tier, title: good ? `${s.name}, 신약 마지막 시험 통과` : `${s.name}, 신약 마지막 시험 실패`, tag: '바이오', tone: good ? 'good' : 'bad', assetId: s.id,
        effects: [{ target: `asset:${s.id}`, jump: j, jumpDays: good ? 3 : 2, drift: good ? 0.1 : -0.1, months: 2, fundamental: j * 0.7 }],
        rumor: `${s.name} 신약 시험 결과가 곧 나온다는데 말이 엇갈린다` };
    },
  },
  {
    id: 'battery_leap', tier: 'sometimes', max: 1, prob: (c) => during(c, 'battery', 0.4, 0.2),
    make() {
      return { id: this.id, tier: this.tier, title: '충전 5분 새 배터리 양산 소식, 배터리주 불꽃', tag: '2차전지', tone: 'good', sector: '2차전지',
        effects: [{ target: 'sector:2차전지', jump: 0.1, jumpDays: 3, drift: 0.15, months: 2 }], rumor: '새 배터리 양산이 코앞이라는 이야기' };
    },
  },
  {
    id: 'robot_shift', tier: 'sometimes', max: 1, prob: (c) => during(c, 'robot', 0.4, 0.2),
    make() {
      return { id: this.id, tier: this.tier, title: '로봇만 일하는 공장 첫 가동, 자동차주 들썩', tag: '로봇', tone: 'good', sector: '자동차',
        effects: [{ target: 'sector:자동차', jump: 0.08, jumpDays: 3, drift: 0.15, months: 2 }], rumor: '사람 없는 공장이 곧 돌아간다는 말' };
    },
  },
  {
    // 기대작은 흥행하거나 망하거나
    id: 'game_launch', tier: 'sometimes', max: 1, prob: (c) => during(c, 'game', 0.5, 0.4),
    make(c, r) {
      const s = pickStock(c, r, (x) => isRealStock(x) && x.sector === '게임');
      if (!s) return null;
      const good = r.chance(0.6);
      const j = good ? r.range(0.15, 0.32) : -r.range(0.15, 0.28);
      return { id: this.id, tier: this.tier, title: good ? `${s.name} 새 게임, 세계 매출 1위` : `${s.name} 기대작, 출시 첫날 혹평`, tag: '게임', tone: good ? 'good' : 'bad', assetId: s.id,
        effects: [{ target: `asset:${s.id}`, jump: j, jumpDays: 3, drift: good ? 0.1 : -0.1, months: 2, fundamental: j * 0.6 }],
        rumor: `${s.name} 새 게임을 미리 해 본 사람들 평이 갈린다` };
    },
  },
];

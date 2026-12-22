// 레벨, 칭호 정의 (얻는 조건 판정은 awards.ts, 스킬은 skills.ts)

export type Tier = 'common' | 'rare' | 'hero' | 'legend' | 'myth';

export const TIER_NAMES: Record<Tier, string> = { common: '일반', rare: '희귀', hero: '영웅', legend: '전설', myth: '신화' };

export interface TitleDef {
  id: string;
  name: string;
  tier: Tier;
  /** 얻는 조건 설명 */
  cond: string;
  /** 기부 칭호면 true */
  donation?: boolean;
}

/**
 * 기부 칭호 금액 기준과 배당 생활자 기준.
 * 8단계에서 봇 8종류로 300판씩 돌려 정했다 (scripts/balance.ts).
 * - 보통 플레이 최종 자산: 중간 약 3,100만 원, 상위 10% 약 6,200만 원, 상위 1% 약 1억 1,600만 원
 * - 기부: 50만(가볍게) / 300만 / 1,000만(기부 공제 구간이 바뀌는 금액) / 5,000만(상위 10% 자산 수준) / 3억(봇 최고 기록 근처)
 * - 배당 생활자: 1년 배당 100만 원. 배당주를 모아 산 봇은 83%가 닿고, 지수·랜덤 봇은 거의 못 닿는다
 */
export const THRESHOLDS = {
  donation: [500_000, 3_000_000, 10_000_000, 50_000_000, 300_000_000],
  dividendLife: 1_000_000,
};

export const TITLE_DEFS: TitleDef[] = [
  { id: 'first_buy', name: '주린이', tier: 'common', cond: '첫 매수' },
  { id: 'first_profit', name: '첫 수익', tier: 'common', cond: '처음으로 이익 보고 팔기' },
  { id: 'first_loss', name: '손절의 아픔', tier: 'common', cond: '처음으로 손해 보고 팔기' },
  { id: 'coin_start', name: '코인 입문', tier: 'common', cond: '코인 첫 매수' },
  { id: 'gold_start', name: '금 모으기', tier: 'common', cond: '금 첫 매수' },
  { id: 'first_donation', name: '첫 기부', tier: 'common', cond: '처음으로 기부하기' },

  { id: 'limit_up', name: '상한가 맛본 자', tier: 'rare', cond: '들고 있던 종목이 상한가' },
  { id: 'ipo_double', name: '공모주 따상', tier: 'rare', cond: '청약한 주식이 첫날 2배' },
  { id: 'margin_called', name: '반대매매 당함', tier: 'rare', cond: '빚투한 주식이 강제로 팔리기' },
  { id: 'averaging_down', name: '물타기 장인', tier: 'rare', cond: '떨어진 종목을 더 사서 결국 수익' },
  { id: 'dividend_life', name: '배당 생활자', tier: 'rare', cond: '1년 배당금 기준 이상' },
  { id: 'diamond_hands', name: '존버의 신', tier: 'rare', cond: '한 종목을 3년 넘게 들고 수익' },
  { id: 'human_indicator', name: '인간 지표', tier: 'rare', cond: '산 종목이 10번 연속 떨어지기' },

  { id: 'crash_survivor', name: '폭락장 생존자', tier: 'hero', cond: '크게 무너지는 장에서 자산 지켜 내기' },
  { id: 'golden_hand', name: '황금손', tier: 'hero', cond: '황금손 쓴 달에 30% 넘게 벌기' },
  { id: 'hundred_million', name: '억대 자산가', tier: 'hero', cond: '총자산 1억 원' },
  { id: 'bottom_picker', name: '바닥 줍줍', tier: 'hero', cond: '공포·탐욕 20 아래에서 사서 50% 수익' },
  { id: 'theme_hunter', name: '급등주 사냥꾼', tier: 'hero', cond: '급등주 하나로 3배' },

  { id: 'ten_bagger', name: '텐배거', tier: 'legend', cond: '한 종목으로 10배' },
  { id: 'billion_club', name: '10억 클럽', tier: 'legend', cond: '총자산 10억 원' },
  { id: 'unbeaten_year', name: '무패 1년', tier: 'legend', cond: '1년 동안 매달 플러스' },
  { id: 'debt_free_rich', name: '빚 없는 부자', tier: 'legend', cond: '빚투 없이 10억 원' },

  { id: 'ten_billion', name: '100억 클럽', tier: 'myth', cond: '총자산 100억 원' },
  { id: 'yeouido', name: '여의도의 전설', tier: 'myth', cond: '총자산 1,000억 원' },

  { id: 'don1', name: '따뜻한 손', tier: 'common', cond: '누적 기부', donation: true },
  { id: 'don2', name: '나눔 실천가', tier: 'rare', cond: '누적 기부', donation: true },
  { id: 'don3', name: '키다리 아저씨', tier: 'hero', cond: '누적 기부', donation: true },
  { id: 'don4', name: '기부 천사', tier: 'legend', cond: '누적 기부', donation: true },
  { id: 'don5', name: '기부왕', tier: 'myth', cond: '누적 기부', donation: true },
];

export const titleDef = (id: string): TitleDef | undefined => TITLE_DEFS.find((t) => t.id === id);

// ------------------------------------------------------------------ 레벨

/** 레벨 n에서 n+1로 가는 데 필요한 경험치 */
export const xpForNext = (level: number): number => 100 + (level - 1) * 60;

/** 레벨 이름 */
export function levelName(level: number): string {
  if (level >= 18) return '전설의 투자자';
  if (level >= 14) return '큰손';
  if (level >= 10) return '고수';
  if (level >= 5) return '투자자';
  return '새내기';
}

/** 지금 레벨 안에서 경험치 비율 (0~1) */
export function levelProgress(xp: number, level: number): number {
  let need = 0;
  for (let l = 1; l < level; l++) need += xpForNext(l);
  return Math.max(0, Math.min(1, (xp - need) / xpForNext(level)));
}

/** 경험치로 레벨 계산 */
export function levelFromXp(xp: number): number {
  let l = 1;
  let need = xpForNext(1);
  let acc = 0;
  while (xp >= acc + need && l < 99) {
    acc += need;
    l++;
    need = xpForNext(l);
  }
  return l;
}

// ------------------------------------------------------------------ 진행 중인 칭호 (메인 막대)

export interface TitleGoal {
  id: string;
  name: string;
  tier: Tier;
  /** 0~1 */
  frac: number;
  text: string;
  kind: 'asset' | 'donation';
  /** 목표 금액 */
  goal: number;
  /** 목표까지 남은 금액 (0 아래로는 안 감) */
  left: number;
}

const ASSET_GOALS: [string, number][] = [
  ['hundred_million', 100_000_000],
  ['billion_club', 1_000_000_000],
  ['ten_billion', 10_000_000_000],
  ['yeouido', 100_000_000_000],
];

/** 아직 못 얻은 자산·기부 칭호 중 가까운 것 */
export function titleGoals(titles: string[], net: number, donated: number): TitleGoal[] {
  const out: TitleGoal[] = [];
  const asset = ASSET_GOALS.find(([id]) => !titles.includes(id));
  if (asset) {
    const t = titleDef(asset[0])!;
    out.push({ id: t.id, name: t.name, tier: t.tier, frac: Math.max(0, Math.min(1, net / asset[1])), text: `총자산 ${asset[1] / 1e8}억 원`, kind: 'asset', goal: asset[1], left: Math.max(0, asset[1] - net) });
  }
  const dIdx = THRESHOLDS.donation.findIndex((_, i) => !titles.includes(`don${i + 1}`));
  if (dIdx >= 0) {
    const t = titleDef(`don${dIdx + 1}`)!;
    const goal = THRESHOLDS.donation[dIdx]!;
    out.push({ id: t.id, name: t.name, tier: t.tier, frac: Math.max(0, Math.min(1, donated / goal)), text: `누적 기부 ${goal >= 1e8 ? `${goal / 1e8}억` : `${goal / 1e4}만`} 원`, kind: 'donation', goal, left: Math.max(0, goal - donated) });
  }
  return out;
}

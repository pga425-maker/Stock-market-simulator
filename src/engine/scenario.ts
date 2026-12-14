// 큰 줄기 시나리오 (2027년 1월부터)
// 지금 시장 흐름을 근거로 짠 그럴듯한 줄거리일 뿐 예측이 아니다.

import { Rng } from '../core/rng';

export type TrackId = 'A' | 'B' | 'C';
export type ActId = 'crisis' | 'act1' | 'act2' | 'act3' | 'act4' | 'act5' | 'rotation';

export const TRACK_NAMES: Record<TrackId, string> = {
  A: '순탄한 AI 성장',
  B: '버블이 일찍 터졌다가 회복',
  C: '전쟁·유가 위기가 먼저 옴',
};

export const ACT_NAMES: Record<ActId, string> = {
  crisis: '위기 (전쟁·유가)',
  act1: '1막 · AI 반도체 상승',
  act2: '2막 · 인프라 확산 (전력, 전선, 냉각, 원전)',
  act3: '3막 · 버블 논란과 조정',
  act4: '4막 · AI로 돈 버는 기업',
  act5: '5막 · 다음 테마 (양자, 우주)',
  rotation: '테마 순환기',
};

/** 막마다 섹터별 연 기대 흐름 (0.4 = 연 +40% 쪽으로 기움). 'market:KR' 등은 시장 전체 */
export const ACT_TILT: Record<ActId, Record<string, number>> = {
  crisis: {
    'market:ALL': -0.25, 에너지·운송: 0.15, 조선·방산: 0.2, 금: 0.3, 코인: -0.4, 반도체: -0.1, 'airline': -0.4,
  },
  act1: { 'market:ALL': 0.06, 반도체: 0.45, 'AI·소프트웨어': 0.15, 전력·원전: 0.12, 양자: 0.1, 코인: 0.1 },
  act2: { 'market:ALL': 0.05, 전력·원전: 0.45, 반도체: 0.1, 조선·방산: 0.1, 'AI·소프트웨어': 0.05 },
  act3: {
    'market:ALL': -0.15, 반도체: -0.45, 'AI·소프트웨어': -0.35, 전력·원전: -0.3, 양자: -0.45, 코인: -0.35, 금: 0.15, 금융: 0.03, 소비재: 0.05,
  },
  act4: { 'market:ALL': 0.07, 'AI·소프트웨어': 0.4, 보안: 0.4, 인터넷: 0.2, 자동차: 0.12, 반도체: 0.05 },
  act5: { 'market:ALL': 0.05, 양자: 0.8, 'AI·소프트웨어': 0.05, 코인: -0.05 },
  rotation: { 'market:ALL': 0.05 },
};

/** 막마다 AI 지수가 향하는 값 */
export const ACT_AI_TARGET: Record<ActId, number> = {
  crisis: 35, act1: 80, act2: 82, act3: 30, act4: 62, act5: 55, rotation: 50,
};

/** 다음 막 힌트 (한두 달 먼저 신문에 조금씩 나옴) */
export const ACT_HINTS: Record<ActId, string[]> = {
  crisis: ['중동 긴장 고조, 원유 수송로 불안', '주요국 군사 충돌 우려 커져'],
  act1: ['빅테크 AI 투자 계획 또 늘려', 'AI 서버용 메모리 주문 밀려'],
  act2: ['데이터센터 전력 부족 경고', '변압기·전선 주문 몇 년 치 밀려', '원전 다시 짓자는 나라 늘어'],
  act3: ['AI 투자 대비 수익 의문 커져', '데이터센터 공사 늦어진다는 말 돌아', 'AI 회사 실적 기대에 못 미칠 수도'],
  act4: ['AI로 비용 줄인 기업 실적 개선', '사이버 보안 수요 급증', '공장에 로봇 도입 빨라져'],
  act5: ['양자컴퓨터 성능 큰 진전 발표', '민간 우주 발사 잇따라 성공'],
  rotation: ['시장, 다음 주도주 찾기'],
};

export interface ActSpan {
  act: ActId;
  start: number;
  /** 끝나는 달 (포함) */
  end: number;
}

export interface Scenario {
  track: TrackId;
  acts: ActSpan[];
}

export const VIRTUAL_START = 24; // 2027년 1월

/**
 * 판마다 줄기 하나를 뽑고, 막 길이 3~12개월, 가끔 겹치거나 하나를 건너뛴다.
 * 마지막 막이 끝나면 2035년 12월까지 테마 순환기.
 */
export function buildScenario(seed: number, lastMonth: number): Scenario {
  const rng = Rng.from(seed, 'scenario');
  const track = rng.pick(['A', 'B', 'C'] as const);
  let order: ActId[];
  if (track === 'A') order = ['act1', 'act2', 'act3', 'act4', 'act5'];
  else if (track === 'B') order = ['act1', 'act3', 'act2', 'act4', 'act5'];
  else order = ['crisis', 'act1', 'act2', 'act3', 'act4', 'act5'];

  // 가끔 하나를 건너뜀 (2막이나 4막)
  if (rng.chance(0.2)) {
    const skip = rng.pick(['act2', 'act4'] as const);
    order = order.filter((a) => a !== skip);
  }

  const acts: ActSpan[] = [];
  let cursor = VIRTUAL_START;
  for (const act of order) {
    let len = rng.int(3, 12);
    if (track === 'B' && act === 'act1') len = rng.int(3, 5); // 버블이 일찍 터짐
    let start = cursor;
    // 가끔 앞 막과 1~2달 겹침
    if (acts.length > 0 && rng.chance(0.25)) start = Math.max(VIRTUAL_START, cursor - rng.int(1, 2));
    const end = start + len - 1;
    acts.push({ act, start, end });
    cursor = end + 1;
  }
  if (cursor <= lastMonth) acts.push({ act: 'rotation', start: cursor, end: lastMonth });
  return { track, acts };
}

export function actsAt(s: Scenario, month: number): ActId[] {
  return s.acts.filter((a) => a.start <= month && month <= a.end).map((a) => a.act);
}

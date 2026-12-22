// 큰 줄기 시나리오 (2027년 1월부터)
// 지금 시장 흐름을 근거로 짠 그럴듯한 줄거리일 뿐 예측이 아니다.

import { Rng } from '../core/rng';

export type TrackId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';
export type ActId =
  | 'crisis' | 'act1' | 'act2' | 'act3' | 'act4' | 'act5' | 'rotation'
  // 아래는 흐름 2부터
  | 'sideways' | 'melt' | 'hangover' | 'recession' | 'recovery' | 'inflation' | 'pivot'
  | 'kr_rerate' | 'kr_cool' | 'bio' | 'battery' | 'robot' | 'game';

/**
 * 흐름 버전. 시장은 저장하지 않고 시드로 다시 계산하므로, 하던 판은 시작할 때의 버전을 끝까지 쓴다.
 * 1: 줄기 A·B·C  2: 줄기 A~H, 줄기마다 반전, 후반에도 이야기가 이어짐
 */
export type FlowVersion = 1 | 2;
export const CURRENT_FLOW: FlowVersion = 2;

export const TRACK_NAMES: Record<TrackId, string> = {
  A: '순탄한 AI 성장',
  B: '버블이 일찍 터졌다가 회복',
  C: '전쟁·유가 위기가 먼저 옴',
  D: '끝이 안 보이는 박스권',
  E: '돈 잔치와 숙취',
  F: '불황에서 시작',
  G: '물가의 역습',
  H: '한국 증시 재평가',
};

export const ACT_NAMES: Record<ActId, string> = {
  crisis: '위기 (전쟁·유가)',
  act1: '1막 · AI 반도체 상승',
  act2: '2막 · 인프라 확산 (전력, 전선, 냉각, 원전)',
  act3: '3막 · 버블 논란과 조정',
  act4: '4막 · AI로 돈 버는 기업',
  act5: '5막 · 다음 테마 (양자, 우주)',
  rotation: '테마 순환기',
  sideways: '박스권 (오르지도 내리지도 않음)',
  melt: '돈 잔치 (다 오르는 장)',
  hangover: '숙취 (빚투 청산)',
  recession: '경기 침체',
  recovery: '바닥에서 반등',
  inflation: '물가 급등과 금리 인상',
  pivot: '물가 진정, 금리 인하',
  kr_rerate: '한국 증시 재평가',
  kr_cool: '외국인 이탈',
  bio: '신약 열풍',
  battery: '배터리 부활',
  robot: '로봇·자율주행 열풍',
  game: '게임 붐',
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
  // 시장은 제자리인데 주도 섹터만 빠르게 바뀐다 (market.ts의 순환 기울기가 더해짐)
  sideways: { 'market:ALL': -0.07, 금융: 0.12, 소비재: 0.12, 코인: -0.1 },
  melt: { 'market:ALL': 0.25, 코인: 0.6, 양자: 0.4, 인터넷: 0.1, 'AI·소프트웨어': 0.1, 급등주: 0.3, 금: -0.1, 소비재: -0.1 },
  hangover: { 'market:ALL': -0.28, 코인: -0.7, 양자: -0.5, 인터넷: -0.1, 'AI·소프트웨어': -0.1, 급등주: -0.4, 금: 0.12, 소비재: 0.15 },
  recession: { 'market:ALL': -0.34, 자동차: -0.15, 금융: -0.12, 반도체: -0.1, 에너지·운송: -0.15, 소비재: 0.18, 바이오: 0.12, 금: 0.15, 코인: -0.3 },
  recovery: { 'market:ALL': 0.24, 자동차: 0.15, 금융: 0.15, 반도체: 0.15, 에너지·운송: 0.1, 소비재: -0.08, 금: -0.08, 코인: 0.2 },
  inflation: { 'market:ALL': -0.08, 에너지·운송: 0.4, 금: 0.25, 금융: 0.15, 인터넷: -0.12, 바이오: -0.12, 게임: -0.1, 코인: -0.2 },
  pivot: { 'market:ALL': 0.12, 인터넷: 0.15, 바이오: 0.2, '2차전지': 0.15, 에너지·운송: -0.15, 코인: 0.25, 금: 0.05 },
  kr_rerate: { 'market:KR': 0.24, 'market:US': -0.02, 금융: 0.12, 자동차: 0.1 },
  kr_cool: { 'market:KR': -0.3, 'market:US': 0.05 },
  bio: { 'market:ALL': 0.02, 바이오: 0.5 },
  battery: { 'market:ALL': 0.02, '2차전지': 0.55, 자동차: 0.1 },
  robot: { 'market:ALL': 0.03, 자동차: 0.45, 'AI·소프트웨어': 0.12, 반도체: 0.08 },
  game: { 'market:ALL': 0.02, 게임: 0.55, 인터넷: 0.08 },
};

/** 나쁜 막 (힌트와 신문에서 경고로 다룬다) */
export const BAD_ACTS: ReadonlySet<ActId> = new Set<ActId>(['act3', 'crisis', 'hangover', 'recession', 'inflation', 'kr_cool']);
/** '폭락장 생존자' 칭호를 받을 수 있는 막 */
const CRASH_ACTS: ReadonlySet<ActId> = new Set<ActId>(['act3', 'hangover', 'recession']);

/** 막이 이어지는 동안 물가가 향하는 값에 더하는 몫 (%p) */
export const ACT_INFLATION: Partial<Record<ActId, number>> = { inflation: 3.5, melt: 0.6, recession: -0.8, hangover: -0.3, pivot: -0.3 };
/** 막이 시작될 때 더하는 위기 정도 (0~1) */
export const ACT_CRISIS: Partial<Record<ActId, number>> = { recession: 0.4, hangover: 0.4, crisis: 0.25, kr_cool: 0.1 };

/** 막마다 AI 지수가 향하는 값 */
export const ACT_AI_TARGET: Record<ActId, number> = {
  crisis: 35, act1: 80, act2: 82, act3: 30, act4: 62, act5: 55, rotation: 50,
  sideways: 50, melt: 80, hangover: 30, recession: 34, recovery: 58, inflation: 42, pivot: 60,
  kr_rerate: 55, kr_cool: 48, bio: 47, battery: 50, robot: 72, game: 50,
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
  sideways: ['거래대금 줄고 눈치 보기 길어져', '전문가들, 당분간 큰 방향 없을 듯'],
  melt: ['예금 깨서 주식 산다는 사람 늘어', '시중에 풀린 돈 갈 곳 찾는 중', '증권 계좌 새로 만드는 줄 길어져'],
  hangover: ['빚내서 산 주식 사상 최대', '택시에서도 식당에서도 온통 주식 이야기', '큰손들 조용히 현금 늘리는 중'],
  recession: ['공장 창고에 안 팔린 물건 쌓여', '기업들 신입 채용 줄줄이 줄여', '장단기 금리 뒤집혀'],
  recovery: ['재고 줄고 새 주문 조금씩 늘어', '나쁜 뉴스에도 주가가 안 빠지기 시작해'],
  inflation: ['장바구니 물가 심상치 않아', '원자재값 몇 달째 올라', '월급 인상 요구 커져'],
  pivot: ['물가 상승 속도 꺾이는 조짐', '중앙은행 말투 부드러워져'],
  kr_rerate: ['해외 큰손, 한국 주식 다시 들여다봐', '배당 늘리겠다는 상장사 줄이어'],
  kr_cool: ['외국인, 한국 주식 비중 줄일 때 됐다는 말', '원화 약세 조짐에 외국인 눈치 보기'],
  bio: ['신약 임상 결과 발표 몰려 있어', '비만약 다음 약 찾는 제약사들'],
  battery: ['배터리 재고 바닥, 주문 다시 늘어', '차세대 배터리 시제품 시험 중이라는 말'],
  robot: ['공장마다 사람 대신 로봇 들인다는 이야기', '운전대 없는 차 허가 논의 시작'],
  game: ['대작 게임 출시일 줄줄이 잡혀', '해외에서 한국 게임 사전 예약 몰려'],
};

/** 막이 시작되는 달 신문 제목. 여러 개면 달에 따라 하나를 쓴다 */
export const ACT_NEWS: Record<Exclude<ActId, 'rotation'>, { tag: string; titles: string[] }> = {
  crisis: { tag: 'AI', titles: ['위기 국면 진입, 안전자산 쏠림'] },
  act1: { tag: 'AI', titles: ['AI 반도체 투자 열풍 다시 불붙어'] },
  act2: { tag: 'AI', titles: ['AI 전력 인프라 투자 본격화'] },
  act3: { tag: 'AI', titles: ['AI 버블 논란, 기술주 조정 시작'] },
  act4: { tag: 'AI', titles: ['AI로 돈 버는 기업에 관심 이동'] },
  act5: { tag: 'AI', titles: ['양자·우주, 다음 테마로 떠올라'] },
  sideways: { tag: '증시', titles: ['지수는 제자리, 종목만 바쁘다', '사면 물리고 팔면 오른다, 답답한 장'] },
  melt: { tag: '증시', titles: ['뭘 사도 오른다, 돈 잔치 시작', '너도나도 주식, 증시로 돈 쏟아져'] },
  hangover: { tag: '증시', titles: ['잔치 끝났나, 빚투 계좌부터 무너져', '어제의 대박주가 오늘의 폭탄'] },
  recession: { tag: '경제', titles: ['경기 침체 공식화, 지갑 닫혔다', '기업 실적 줄줄이 뒷걸음'] },
  recovery: { tag: '경제', titles: ['바닥 찍었나, 증시 고개 들어', '최악은 지났다, 경기 반등 신호'] },
  inflation: { tag: '물가', titles: ['물가가 돌아왔다, 금리 인상 걱정', '자고 나면 오르는 물가, 증시 긴장'] },
  pivot: { tag: '금리', titles: ['물가 잡혔다, 금리 인하 기대 커져'] },
  kr_rerate: { tag: '증시', titles: ['한국 증시 다시 봤다, 외국인 돈 몰려', '만년 저평가 끝나나, 코스피 재평가'] },
  kr_cool: { tag: '증시', titles: ['외국인 짐 싸나, 코스피 흔들', '너무 올랐나, 한국 증시 차익 실현'] },
  bio: { tag: '바이오', titles: ['신약 기대에 바이오 후끈'] },
  battery: { tag: '2차전지', titles: ['배터리주가 돌아왔다'] },
  robot: { tag: '로봇', titles: ['로봇이 출근한다, 자동차주 질주'] },
  game: { tag: '게임', titles: ['한국 게임 세계 흥행, 게임주 활짝'] },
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
  /** 이번 판에 숨어 있던 반전 (최종 결산 때 공개) */
  twist?: string;
}

export const VIRTUAL_START = 24; // 2027년 1월

export function buildScenario(seed: number, lastMonth: number, flow: FlowVersion): Scenario {
  return flow === 1 ? buildFlow1(seed, lastMonth) : buildFlow2(seed, lastMonth);
}

/**
 * 흐름 1 (예전에 시작한 판). 여기를 바꾸면 하던 판의 주가가 달라지니 고치지 않는다.
 * 판마다 줄기 하나를 뽑고, 막 길이 3~12개월, 가끔 겹치거나 하나를 건너뛴다.
 * 마지막 막이 끝나면 2035년 12월까지 테마 순환기.
 */
function buildFlow1(seed: number, lastMonth: number): Scenario {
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

/** 막 하나와 길이 범위 (달) */
type Beat = [act: ActId, min: number, max: number];

/** 줄기별 앞부분 이야기. 같은 줄기라도 반전이 있을 때와 없을 때가 갈린다 */
function mainStory(track: TrackId, r: Rng): { beats: Beat[]; twist?: string } {
  switch (track) {
    case 'A':
      return r.chance(0.35)
        ? { beats: [['act1', 4, 9], ['act2', 4, 9], ['act4', 4, 9], ['act5', 4, 8], ['act3', 4, 8]], twist: '버블이 안 터지고 넘어가는 줄 알았는데 맨 나중에 터졌음' }
        : { beats: [['act1', 4, 10], ['act2', 4, 10], ['act3', 3, 8], ['act4', 4, 10], ['act5', 3, 8]] };
    case 'B':
      return r.chance(0.35)
        ? { beats: [['act1', 3, 5], ['act3', 3, 5], ['recovery', 2, 3], ['act3', 3, 5], ['act2', 4, 9], ['act4', 4, 9]], twist: '버블이 두 번 나눠 터졌음. 중간 반등은 가짜였음' }
        : { beats: [['act1', 3, 5], ['act3', 4, 8], ['act2', 4, 9], ['act4', 4, 10], ['act5', 3, 8]] };
    case 'C':
      return r.chance(0.35)
        ? { beats: [['crisis', 2, 3], ['melt', 4, 7], ['hangover', 3, 6], ['act2', 4, 9], ['act4', 4, 9]], twist: '위기가 금방 끝나고 오히려 돈 잔치가 벌어졌음' }
        : { beats: [['crisis', 4, 8], ['recovery', 4, 7], ['act1', 4, 9], ['act2', 4, 9], ['act3', 3, 8]] };
    case 'D':
      return r.chance(0.5)
        ? { beats: [['sideways', 10, 16], ['melt', 5, 9], ['hangover', 3, 6], ['act4', 4, 9]], twist: '긴 박스권을 위로 뚫었음' }
        : { beats: [['sideways', 10, 16], ['recession', 4, 7], ['recovery', 6, 10], ['act4', 4, 9]], twist: '긴 박스권이 아래로 무너졌음' };
    case 'E':
      return r.chance(0.4)
        ? { beats: [['melt', 5, 8], ['hangover', 2, 2], ['melt', 4, 7], ['hangover', 5, 8], ['recovery', 4, 8], ['act4', 4, 9]], twist: '첫 폭락은 속임수였고 한 번 더 오른 뒤 진짜로 무너졌음' }
        : { beats: [['melt', 7, 13], ['hangover', 4, 8], ['recovery', 4, 8], ['act4', 4, 9]] };
    case 'F':
      return r.chance(0.4)
        ? { beats: [['recession', 4, 7], ['recovery', 2, 3], ['recession', 3, 5], ['recovery', 7, 11], ['act1', 4, 9]], twist: '다 끝난 줄 알았던 불황이 한 번 더 왔음 (더블딥)' }
        : { beats: [['recession', 5, 9], ['recovery', 7, 12], ['act1', 4, 10], ['act3', 3, 6]] };
    case 'G':
      return r.chance(0.5)
        ? { beats: [['inflation', 8, 14], ['pivot', 6, 10], ['act2', 4, 9], ['act4', 4, 9]], twist: '불황 없이 물가만 잡혔음 (연착륙)' }
        : { beats: [['inflation', 8, 13], ['recession', 4, 7], ['pivot', 5, 9], ['act2', 4, 9]], twist: '금리를 너무 올려 불황까지 왔음 (경착륙)' };
    case 'H':
      return r.chance(0.5)
        ? { beats: [['kr_rerate', 7, 12], ['kr_cool', 3, 5], ['kr_rerate', 5, 9], ['act4', 4, 9]], twist: '외국인이 떠난 줄 알았는데 다시 돌아왔음' }
        : { beats: [['kr_rerate', 8, 14], ['kr_cool', 4, 8], ['act1', 4, 9], ['act4', 4, 9]], twist: '한국 증시 재평가는 반짝하고 끝났음' };
  }
}

/** 후반에 끼어드는 큰 장. 앞 이야기에 이미 나온 막으로 시작하는 건 뺀다 */
const BIG_CHAPTERS: Beat[][] = [
  [['melt', 5, 9], ['hangover', 3, 6]],
  [['recession', 4, 7], ['recovery', 5, 8]],
  [['inflation', 6, 10], ['pivot', 4, 7]],
  [['kr_rerate', 6, 10], ['kr_cool', 3, 5]],
  [['crisis', 3, 5], ['recovery', 3, 6]],
  [['sideways', 7, 11]],
];
/** 후반에 끼어드는 작은 테마 장 */
const THEME_CHAPTERS: Beat[][] = [[['bio', 4, 8]], [['battery', 4, 8]], [['robot', 4, 8]], [['game', 4, 7]], [['act5', 4, 7]]];

/** 흐름 2: 줄기 이야기 → (테마 순환기 3~7달 → 새 장)을 끝까지 되풀이. 큰 장과 테마 장이 번갈아 나온다 */
function buildFlow2(seed: number, lastMonth: number): Scenario {
  const r = Rng.from(seed, 'scenario2');
  const track = r.pick(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const);
  const { beats, twist } = mainStory(track, r);
  const acts: ActSpan[] = [];
  let cursor = VIRTUAL_START;
  const add = (bs: Beat[], overlap: boolean) => {
    bs.forEach(([act, min, max], i) => {
      if (cursor > lastMonth) return;
      // 가끔 앞 막과 한 달 겹침
      const start = overlap && i > 0 && r.chance(0.2) ? cursor - 1 : cursor;
      const end = Math.min(lastMonth, start + r.int(min, max) - 1);
      acts.push({ act, start, end });
      cursor = end + 1;
    });
  };
  add(beats, true);

  const seen = new Set(beats.map((b) => b[0]));
  const big = r.shuffle(BIG_CHAPTERS.filter((c) => !seen.has(c[0]![0])));
  const small = r.shuffle(THEME_CHAPTERS.filter((c) => !seen.has(c[0]![0])));
  let themeTurn = r.chance(0.5);
  while (cursor <= lastMonth) {
    add([['rotation', 3, 7]], false);
    // 끝까지 석 달도 안 남았으면 새 장을 열지 않고 순환기로 마무리
    const next = lastMonth - cursor >= 2 ? (themeTurn ? small.shift() ?? big.shift() : big.shift() ?? small.shift()) : undefined;
    if (next) add(next, false);
    else if (cursor <= lastMonth) add([['rotation', lastMonth - cursor + 1, lastMonth - cursor + 1]], false);
    themeTurn = !themeTurn;
  }
  return { track, acts, twist };
}

/** '폭락장 생존자' 칭호를 볼 기간 */
export function crashSpans(s: Scenario): { start: number; end: number }[] {
  return s.acts.filter((a) => CRASH_ACTS.has(a.act)).map((a) => ({ start: a.start, end: a.end }));
}

export function actsAt(s: Scenario, month: number): ActId[] {
  return s.acts.filter((a) => a.start <= month && month <= a.end).map((a) => a.act);
}

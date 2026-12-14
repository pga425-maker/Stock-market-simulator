// 시드로 움직이는 무작위 함수 (자바스크립트 기본 무작위 함수는 쓰지 않는다)
// 알고리즘: sfc32 (32비트 4칸 상태). 시드와 이름표(문자열)를 섞어서 시작 상태를 만든다
//
// 같은 시드 + 같은 이름표 → 늘 같은 숫자 줄.
// 이름표를 나눠 쓰면(예: "market", 2027, 3) 한쪽에서 무작위를 더 뽑아도 다른 쪽 흐름이 바뀌지 않는다.
// 그래서 플레이어가 무엇을 사고팔든 같은 시드면 시장 흐름이 같다.

export type RngState = [number, number, number, number];

/** 문자열을 32비트 해시 4개로 바꾼다 (cyrb128) */
function cyrb128(str: string): RngState {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

export class Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  constructor(state: RngState) {
    [this.a, this.b, this.c, this.d] = state;
    // 상태가 모두 0이면 계속 0만 나오므로 막는다
    if ((this.a | this.b | this.c | this.d) === 0) this.d = 1;
    // 처음 몇 번은 버려서 잘 섞이게 한다
    for (let i = 0; i < 15; i++) this.nextUint32();
  }

  /** 시드와 이름표로 새 무작위 줄을 만든다 */
  static from(seed: number, ...labels: (string | number)[]): Rng {
    return new Rng(cyrb128(`${seed >>> 0}|${labels.join('|')}`));
  }

  /** 지금 상태 (저장용) */
  getState(): RngState {
    return [this.a, this.b, this.c, this.d];
  }

  /** 저장한 상태에서 그대로 이어 가기 (섞기 없이) */
  static restore(state: RngState): Rng {
    const r = Object.create(Rng.prototype) as Rng;
    [r.a, r.b, r.c, r.d] = state;
    return r;
  }

  /** 0 이상 2^32 미만 정수 */
  nextUint32(): number {
    this.a >>>= 0;
    this.b >>>= 0;
    this.c >>>= 0;
    this.d >>>= 0;
    let t = (this.a + this.b) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.d = (this.d + 1) | 0;
    t = (t + this.d) | 0;
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }

  /** 0 이상 1 미만 실수 */
  float(): number {
    return this.nextUint32() / 4294967296;
  }

  /** min 이상 max 미만 실수 */
  range(min: number, max: number): number {
    return min + (max - min) * this.float();
  }

  /** min 이상 max 이하 정수 */
  int(min: number, max: number): number {
    if (max < min) throw new Error('int: max < min');
    return min + Math.floor(this.float() * (max - min + 1));
  }

  /** 확률 p로 참 */
  chance(p: number): boolean {
    return this.float() < p;
  }

  /** 표준정규분포 (평균 0, 표준편차 1). Box-Muller */
  normal(): number {
    let u = 0;
    while (u === 0) u = this.float();
    const v = this.float();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /** 꼬리가 두꺼운 분포 (자유도 df인 t분포). 가끔 큰 움직임이 나오게 할 때 쓴다 */
  studentT(df: number): number {
    let chi = 0;
    for (let i = 0; i < df; i++) {
      const z = this.normal();
      chi += z * z;
    }
    return this.normal() / Math.sqrt(chi / df);
  }

  /** 배열에서 하나 고르기 */
  pick<T>(arr: readonly T[]): T {
    if (arr.length === 0) throw new Error('pick: 빈 배열');
    return arr[Math.floor(this.float() * arr.length)] as T;
  }

  /** 가중치에 따라 하나 고르기 */
  weighted<T>(items: readonly { item: T; weight: number }[]): T {
    const total = items.reduce((s, x) => s + Math.max(0, x.weight), 0);
    if (total <= 0) throw new Error('weighted: 가중치 합이 0');
    let r = this.float() * total;
    for (const x of items) {
      r -= Math.max(0, x.weight);
      if (r < 0) return x.item;
    }
    return items[items.length - 1]!.item;
  }

  /** 섞은 새 배열 */
  shuffle<T>(arr: readonly T[]): T[] {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.float() * (i + 1));
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    return out;
  }
}

export const SEED_MIN = 1;
export const SEED_MAX = 99_999_999;

/** 시드 번호가 올바른지 (1 ~ 99,999,999 정수) */
export function isValidSeed(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= SEED_MIN && n <= SEED_MAX;
}

/**
 * 판을 고를 때 쓰는 새 시드. 게임 안의 무작위가 아니라 "어떤 판을 할지" 정하는 값이라
 * 브라우저의 암호용 난수(crypto)를 쓴다
 */
export function makeRandomSeed(): number {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return SEED_MIN + (buf[0]! % (SEED_MAX - SEED_MIN + 1));
}

/** 닉네임 뒤 #번호 (0000~9999) */
export function makeRandomTag(): string {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return String(buf[0]! % 10000).padStart(4, '0');
}

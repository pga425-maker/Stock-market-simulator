import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Rng, isValidSeed, makeRandomSeed, makeRandomTag } from '../src/core/rng';

const take = (r: Rng, n: number) => Array.from({ length: n }, () => r.nextUint32());

describe('시드 무작위 함수', () => {
  it('같은 시드와 이름표면 같은 숫자 줄', () => {
    expect(take(Rng.from(1234, 'market', 2027), 50)).toEqual(take(Rng.from(1234, 'market', 2027), 50));
  });

  it('시드나 이름표가 다르면 다른 숫자 줄', () => {
    const a = take(Rng.from(1234, 'market'), 10);
    expect(take(Rng.from(1235, 'market'), 10)).not.toEqual(a);
    expect(take(Rng.from(1234, 'events'), 10)).not.toEqual(a);
  });

  it('한 줄에서 더 뽑아도 다른 이름표 줄은 그대로', () => {
    const before = take(Rng.from(7, 'b'), 20);
    const a = Rng.from(7, 'a');
    take(a, 1000);
    expect(take(Rng.from(7, 'b'), 20)).toEqual(before);
  });

  it('저장한 상태에서 이어 가면 같은 숫자', () => {
    const r = Rng.from(99, 'x');
    take(r, 7);
    const saved = r.getState();
    const next = take(r, 20);
    expect(take(Rng.restore(saved), 20)).toEqual(next);
  });

  it('float은 0 이상 1 미만이고 평균이 0.5 근처', () => {
    const r = Rng.from(42);
    let sum = 0;
    const n = 100_000;
    for (let i = 0; i < n; i++) {
      const x = r.float();
      expect(x >= 0 && x < 1).toBe(true);
      sum += x;
    }
    expect(Math.abs(sum / n - 0.5)).toBeLessThan(0.01);
  });

  it('normal은 평균 0, 표준편차 1 근처', () => {
    const r = Rng.from(42, 'n');
    const n = 100_000;
    let s = 0;
    let s2 = 0;
    for (let i = 0; i < n; i++) {
      const z = r.normal();
      expect(Number.isFinite(z)).toBe(true);
      s += z;
      s2 += z * z;
    }
    const mean = s / n;
    expect(Math.abs(mean)).toBeLessThan(0.02);
    expect(Math.abs(Math.sqrt(s2 / n - mean * mean) - 1)).toBeLessThan(0.02);
  });

  it('int는 양 끝을 포함해 고르게 나온다', () => {
    const r = Rng.from(5);
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 60_000; i++) counts[r.int(1, 6) - 1]!++;
    for (const c of counts) expect(Math.abs(c - 10_000)).toBeLessThan(500);
  });

  it('weighted는 가중치 비율대로 고른다', () => {
    const r = Rng.from(5, 'w');
    let a = 0;
    for (let i = 0; i < 40_000; i++) if (r.weighted([{ item: 'a', weight: 3 }, { item: 'b', weight: 1 }]) === 'a') a++;
    expect(Math.abs(a / 40_000 - 0.75)).toBeLessThan(0.01);
  });

  it('shuffle은 원소를 잃지 않는다', () => {
    const arr = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(Rng.from(3).shuffle(arr).sort((x, y) => x - y)).toEqual(arr);
  });

  it('새 시드와 번호표 모양', () => {
    for (let i = 0; i < 100; i++) {
      expect(isValidSeed(makeRandomSeed())).toBe(true);
      expect(makeRandomTag()).toMatch(/^\d{4}$/);
    }
    expect(isValidSeed(0)).toBe(false);
    expect(isValidSeed(1.5)).toBe(false);
    expect(isValidSeed(100_000_000)).toBe(false);
  });

  it('게임 코드 어디에도 Math.random이 없다', () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|js)$/.test(f)) files.push(p);
      }
    };
    walk(join(process.cwd(), 'src'));
    for (const f of files) expect(readFileSync(f, 'utf8').includes('Math.random'), f).toBe(false);
  });
});

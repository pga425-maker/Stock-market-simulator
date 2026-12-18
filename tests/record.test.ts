import { describe, expect, it } from 'vitest';
import { createNewGame } from '../src/core/state';
import { validateState } from '../src/core/state';
import { buildRecord, enqueue, newRecordId, QUEUE_KEY, readQueue, writeQueue } from '../src/net/record';

const game = () => createNewGame({ nickname: '강민', tag: '0425', color: '#E8C26A', seed: 777, seedMode: 'chosen' });

class Mem {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

describe('결산 기록 올리기', () => {
  it('기록 내용: 규칙이 받는 필드만, 정수 자산과 수익률', () => {
    const s = game();
    s.titles = ['first_buy', 'don1'];
    s.featuredTitle = 'don1';
    s.donatedTotal = 500_000;
    const r = buildRecord(s, 'B', 31_234_567.6, 'uid123');
    expect(Object.keys(r).sort()).toEqual(['color', 'donated', 'featuredTitle', 'finalAssets', 'nickname', 'returnRate', 'seed', 'tag', 'titles', 'track', 'version', 'uid'].sort());
    expect(r.finalAssets).toBe(31_234_568);
    expect(r.returnRate).toBe(2.1235);
    expect(r.track).toBe('B');
    expect(buildRecord(game(), 'A', -5, 'u').finalAssets).toBe(0);
    expect(buildRecord(game(), 'A', 0, 'u').featuredTitle).toBe('');
  });

  it('문서 번호와 저장 형식 검사', () => {
    const s = game();
    const id = newRecordId(s);
    expect(id).toMatch(/^777-0425-[a-z0-9]{8,10}$/);
    s.recordId = id;
    expect(validateState(s)).toEqual([]);
    s.recordId = 'a/b';
    expect(validateState(s)).toContain('recordId');
  });

  it('대기열: 같은 번호는 한 번만, 저장했다가 다시 읽기, 깨진 값은 무시', () => {
    const st = new Mem();
    const r = buildRecord(game(), 'A', 1e7, 'u');
    let q = enqueue([], 'id1', r);
    q = enqueue(q, 'id1', r);
    q = enqueue(q, 'id2', r);
    expect(q.map((x) => x.id)).toEqual(['id1', 'id2']);
    writeQueue(st, q);
    expect(readQueue(st)).toEqual(q);
    st.setItem(QUEUE_KEY, '{망가짐');
    expect(readQueue(st)).toEqual([]);
    st.setItem(QUEUE_KEY, JSON.stringify([{ id: 1 }, q[0]]));
    expect(readQueue(st).length).toBe(1);
    expect(readQueue(null)).toEqual([]);
  });
});

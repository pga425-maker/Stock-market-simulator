import { describe, expect, it } from 'vitest';
import { MemoryStorage, saveGame, slotKey } from '../src/core/save';
import { createNewGame } from '../src/core/state';
import { forgetLocal, loadLocal, storeFromCloud } from '../src/net/sync';

const game = () => createNewGame({ nickname: '강민', tag: '0425', color: '#E8C26A', seed: 777, seedMode: 'random' });

describe('계정별 기기 저장', () => {
  it('계정에서 받은 판은 올린 것으로 표시, 그 뒤 바꾸면 못 올린 것으로', () => {
    const st = new MemoryStorage();
    expect(loadLocal(st, 'A')).toBeNull();
    const s = game();
    storeFromCloud(st, 'A', s);
    expect(loadLocal(st, 'A')).toEqual({ state: s, unsynced: false });
    s.cash -= 1000;
    saveGame(st, s, new Date(Date.now() + 1000), slotKey('A'));
    expect(loadLocal(st, 'A')?.unsynced).toBe(true);
  });

  it('계정마다 칸이 따로, 로그아웃하면 그 계정 것만 지움', () => {
    const st = new MemoryStorage();
    storeFromCloud(st, 'A', game());
    storeFromCloud(st, 'B', { ...game(), cash: 5 });
    expect(loadLocal(st, 'B')?.state.cash).toBe(5);
    forgetLocal(st, 'A');
    expect(loadLocal(st, 'A')).toBeNull();
    expect(loadLocal(st, 'B')).not.toBeNull();
  });

  it('저장이 막힌 브라우저에서는 기기 저장 없음', () => {
    expect(loadLocal(null, 'A')).toBeNull();
    expect(() => storeFromCloud(null, 'A', game())).not.toThrow();
  });
});

describe('관리자 돈 넣기·빼기', () => {
  it('넣고 빼기, 현금은 0 밑으로 안 감, 같은 명령은 한 번만', async () => {
    const { applyAdminMoney, validateState } = await import('../src/core/state');
    const s = game();
    const c0 = s.cash;
    expect(applyAdminMoney(s, 'c1', 5_000_000)).toBe(5_000_000);
    expect(s.cash).toBe(c0 + 5_000_000);
    expect(applyAdminMoney(s, 'c1', 5_000_000)).toBeNull();
    expect(applyAdminMoney(s, 'c2', -1e12)).toBe(-(c0 + 5_000_000));
    expect(s.cash).toBe(0);
    for (let i = 0; i < 60; i++) applyAdminMoney(s, `x${i}`, 1);
    expect(s.appliedCommands!.length).toBe(50);
    expect(validateState(s)).toEqual([]);
  });
});

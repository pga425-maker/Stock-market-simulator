import { describe, expect, it } from 'vitest';
import { createNewGame, validateState, START_CASH, type GameState } from '../src/core/state';
import {
  BACKUP_KEY,
  MemoryStorage,
  SAVE_KEY,
  deleteSave,
  loadGame,
  migrate,
  saveGame,
} from '../src/core/save';
import { toYearMonth, toMonthIndex, LAST_MONTH_INDEX, formatYearMonth } from '../src/core/calendar';

const newGame = (): GameState =>
  createNewGame({ nickname: '강민', tag: '4821', color: '#e8c26a', seed: 12345, seedMode: 'chosen', now: new Date('2026-12-14T00:00:00Z') });

describe('게임 상태', () => {
  it('새 게임은 2025년 1월, 현금 1,000만 원', () => {
    const s = newGame();
    expect(s.monthIndex).toBe(0);
    expect(toYearMonth(s.monthIndex)).toEqual({ year: 2025, month: 1 });
    expect(s.cash).toBe(START_CASH);
    expect(s.profile.color).toBe('#E8C26A');
    expect(validateState(s)).toEqual([]);
  });

  it('잘못된 닉네임이나 시드는 거부', () => {
    expect(() => createNewGame({ nickname: '', tag: '0001', color: '#E8C26A', seed: 1, seedMode: 'random' })).toThrow();
    expect(() => createNewGame({ nickname: '가'.repeat(13), tag: '0001', color: '#E8C26A', seed: 1, seedMode: 'random' })).toThrow();
    expect(() => createNewGame({ nickname: '강민', tag: '0001', color: '#E8C26A', seed: 0, seedMode: 'random' })).toThrow();
    expect(() => createNewGame({ nickname: '<b>', tag: '0001', color: '#E8C26A', seed: 1, seedMode: 'random' })).toThrow();
  });

  it('NaN, 음수 현금, 음수 수량, 소수 현금을 잡아낸다', () => {
    const bad = (patch: Partial<GameState>) => validateState({ ...newGame(), ...patch }).length > 0;
    expect(bad({ cash: NaN })).toBe(true);
    expect(bad({ cash: -1 })).toBe(true);
    expect(bad({ cash: 100.5 })).toBe(true);
    expect(bad({ holdings: { X: { qty: -3, costBasis: 100, firstBoughtMonth: 0 } } })).toBe(true);
    expect(bad({ holdings: { X: { qty: 3, costBasis: Infinity, firstBoughtMonth: 0 } } })).toBe(true);
    expect(bad({ assetHistory: [1, NaN] })).toBe(true);
    expect(bad({ holdings: { X: { qty: 3, costBasis: 100, firstBoughtMonth: 0 } } })).toBe(false);
  });

  it('달력: 0 = 2025년 1월, 131 = 2035년 12월', () => {
    expect(LAST_MONTH_INDEX).toBe(131);
    expect(toYearMonth(131)).toEqual({ year: 2035, month: 12 });
    expect(toMonthIndex({ year: 2027, month: 1 })).toBe(24);
    expect(formatYearMonth(23)).toBe('2026년 12월');
  });
});

describe('저장·불러오기', () => {
  it('저장한 그대로 불러온다', () => {
    const st = new MemoryStorage();
    const s = newGame();
    s.cash = 9_123_456;
    s.holdings['KR_SAMSUNG'] = { qty: 10, costBasis: 876_544, firstBoughtMonth: 0 };
    s.monthIndex = 5;
    s.assetHistory = [10_000_000, 10_100_000, 9_900_000, 10_050_000, 10_200_000];
    saveGame(st, s);
    const r = loadGame(st);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.state).toEqual(s);
      expect(r.fromBackup).toBe(false);
    }
  });

  it('저장이 없으면 empty', () => {
    expect(loadGame(new MemoryStorage())).toEqual({ ok: false, reason: 'empty' });
  });

  it('본 저장이 깨지면 예비 칸(바로 전 저장)에서 불러온다', () => {
    const st = new MemoryStorage();
    const s = newGame();
    saveGame(st, s);
    s.monthIndex = 1;
    saveGame(st, s);
    st.setItem(SAVE_KEY, '{망가진 json');
    const r = loadGame(st);
    expect(r.ok && r.fromBackup && r.state.monthIndex === 0).toBe(true);
  });

  it('둘 다 깨지면 broken (지우지 않고 남겨 둔다)', () => {
    const st = new MemoryStorage();
    st.setItem(SAVE_KEY, 'x');
    st.setItem(BACKUP_KEY, 'y');
    const r = loadGame(st);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('broken');
    expect(st.getItem(SAVE_KEY)).toBe('x');
  });

  it('값이 이상한 저장(음수 현금)은 불러오지 않는다', () => {
    const st = new MemoryStorage();
    const s = newGame();
    st.setItem(SAVE_KEY, JSON.stringify({ formatVersion: 1, savedAt: '', state: { ...s, cash: -5 } }));
    expect(loadGame(st).ok).toBe(false);
  });

  it('잘못된 상태는 저장 자체를 거부', () => {
    const st = new MemoryStorage();
    expect(() => saveGame(st, { ...newGame(), cash: NaN })).toThrow();
    expect(st.getItem(SAVE_KEY)).toBeNull();
  });

  it('옛 형식 저장은 변환 함수로 한 칸씩 올린다', () => {
    const migrations = {
      1: (s: Record<string, unknown>) => ({ ...s, newField: 'a' }),
      2: (s: Record<string, unknown>) => ({ ...s, newField: `${String(s.newField)}b`, other: 1 }),
    };
    const out = migrate({ formatVersion: 1, cash: 5 }, migrations, 3);
    expect(out).toEqual({ formatVersion: 3, cash: 5, newField: 'ab', other: 1 });
    expect(() => migrate({ formatVersion: 4 }, migrations, 3)).toThrow();
    expect(() => migrate({ formatVersion: 0 }, migrations, 3)).toThrow();
  });

  it('지우기', () => {
    const st = new MemoryStorage();
    saveGame(st, newGame());
    saveGame(st, newGame());
    deleteSave(st);
    expect(loadGame(st)).toEqual({ ok: false, reason: 'empty' });
  });
});

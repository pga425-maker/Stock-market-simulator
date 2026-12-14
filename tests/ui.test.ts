import { describe, expect, it } from 'vitest';
import { money, pct, esc } from '../src/ui/format';
import { hexToHsv, hsvToHex } from '../src/ui/onboarding';
import { parseQty, parseWon } from '../src/ui/screens/trade';
import type { AssetDef } from '../src/engine/types';

const coin = { kind: 'coin' } as AssetDef;
const stock = { kind: 'kr_stock' } as AssetDef;

describe('화면 글자', () => {
  it('돈과 퍼센트 모양', () => {
    expect(money(48_120_000)).toBe('4,812만 원');
    expect(money(123_450_000)).toBe('1억 2,345만 원');
    expect(money(5000)).toBe('5,000원');
    expect(pct(-0.0001)).toBe('0.0%');
    expect(pct(0.069)).toBe('+6.9%');
    expect(esc('<b>"')).toBe('&lt;b&gt;&quot;');
  });
  it('색 바꾸기가 왕복해도 같음', () => {
    for (const hex of ['#E8C26A', '#4C86E0', '#000000', '#FFFFFF', '#9B6BEF']) {
      const h = hexToHsv(hex);
      expect(hsvToHex(h.h, h.s, h.v)).toBe(hex);
    }
  });
  it('수량·금액 읽기', () => {
    expect(parseQty(stock, '12')).toBe(12);
    expect(parseQty(stock, '1,200')).toBe(1200);
    expect(parseQty(stock, 'abc')).toBe(0);
    expect(parseQty(coin, '0.5')).toBe(50_000_000);
    expect(parseQty(coin, '0.00000001')).toBe(1);
    expect(parseWon('1,000,000원')).toBe(1_000_000);
    expect(parseWon('-5')).toBe(0);
  });
});

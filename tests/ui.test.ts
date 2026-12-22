import { describe, expect, it } from 'vitest';
import { money, pct, esc } from '../src/ui/format';
import { hexToHsv, hsvToHex } from '../src/ui/onboarding';
import { parseQty, parseWon } from '../src/ui/screens/trade';
import type { AssetDef } from '../src/engine/types';
import { MarketSim } from '../src/engine/market';
import { crashSpans, CURRENT_FLOW } from '../src/engine/scenario';
import { createNewGame } from '../src/core/state';
import { runMonth, toggleGoldenHand } from '../src/core/awards';
import { buy, placeOrder } from '../src/core/trade';
import { viewAt } from '../src/core/turn';
import type { Ctx } from '../src/ui/data';
import { modalHtml, movers } from '../src/ui/modals';
import { mainScreen } from '../src/ui/screens/main';
import { newUi, type Modal } from '../src/ui/types';
import { loadRealData } from './helpers/realData';
import { computeYearTax } from '../src/core/tax';
import { authErrorText, isSchoolEmail, passwordChangeErrorText } from '../src/net/account';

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

function game(): Ctx {
  const sim = new MarketSim(7, loadRealData(), CURRENT_FLOW);
  const s = createNewGame({ nickname: '시험', tag: '0000', color: '#E8C26A', seed: 7, seedMode: 'chosen' });
  return { s, sim };
}
const BAD_WORDS = /을\(를\)|이\(가\)|은\(는\)|undefined|NaN|\[object/;
const nextMonth = (c: Ctx) => {
  const res = runMonth(c.s, c.sim, crashSpans(c.sim.scenario));
  return { kind: 'month' as const, log: res.log, newTitles: res.monthTitles, levelUp: res.levelUp };
};
const show = (c: Ctx, m: Modal) => modalHtml(c, { ...newUi(), modals: [m] });

describe('홈과 지난달 결과 화면', () => {
  it('첫 달 홈은 첫 주식을 고르라고 안내한다 (폰, PC)', () => {
    const c = game();
    const phone = mainScreen(c, newUi(), true);
    const pc = mainScreen(c, newUi(), false);
    for (const html of [phone, pc]) {
      expect(html).toContain('아직 산 주식이 없어요');
      expect(html).toContain('data-action="next"');
      expect(html).toContain('2월로 넘어가기');
      expect(html).not.toMatch(BAD_WORDS);
    }
  });

  it('황금손, 무한 모드, 끝난 판에 맞춰 아래 버튼과 안내가 바뀐다', () => {
    const c = game();
    toggleGoldenHand(c.s);
    expect(mainScreen(c, newUi(), true)).toContain('황금손 쓰고 2월로 넘어가기');
    c.s.phase = 'infinite';
    expect(mainScreen(c, newUi(), true)).toContain('무한 모드라서 순위표에는 안 올라가요');
    c.s.phase = 'finished';
    const done = mainScreen(c, newUi(), true);
    expect(done).toContain('최종 결과 보기');
    expect(done).not.toContain('data-action="next"');
  });

  it('예약한 주문은 이번 달에 있을 일에 예약 취소와 함께 나온다', () => {
    const c = game();
    expect(placeOrder(c.s, viewAt(c.sim, 0), { assetId: 'KR005930', side: 'buy', qty: 1, limit: 1000 }).ok).toBe(true);
    const html = mainScreen(c, newUi(), true);
    expect(html).toContain('data-action="cancel-order"');
    expect(html).toContain('삼성전자');
  });

  it('담보가 모자라면 총자산 바로 아래에 경고와 빚 갚기가 나온다', () => {
    const c = game();
    c.s.loan = 5_000_000;
    c.s.marginShort = { since: '20250102', days: 0 };
    const html = mainScreen(c, newUi(), true);
    expect(html).toContain('class="danger"');
    expect(html).toContain('data-action="loan-open"');
    expect(html.indexOf('class="danger"')).toBeLessThan(html.indexOf('class="news-row"'));
  });

  it('지난달 결과: 벌면 벌었어요, 가진 것 중에서만 오른 것과 내린 것을 고른다', () => {
    const c = game();
    buy(c.s, viewAt(c.sim, 0), 'KR005930', 10, 1);
    const m = nextMonth(c);
    const html = show(c, m);
    expect(html).toContain('2025년 1월이 끝났어요');
    expect(html).toMatch(/벌었어요|잃었어요/);
    expect(html).toContain('2월 시작하기');
    expect(html).toContain('삼성전자');
    expect(movers(c).count).toBe(1);
    expect(html).not.toContain('가장 많이');
    expect(html).not.toMatch(BAD_WORDS);
  });

  it('지난달 결과: 아무것도 없으면 그대로이고 종목 줄이 없다', () => {
    const c = game();
    const html = show(c, nextMonth(c));
    expect(html).toContain('총자산이<br>그대로예요');
    expect(html).not.toContain('class="mover"');
    expect(html).toContain('1월엔 수수료와 세금을 내지 않았어요');
  });

  it('지난달 결과: 강제로 팔린 알림은 보상보다 위에 빨갛게', () => {
    const c = game();
    const m = nextMonth(c);
    m.log.notices.push({ kind: 'forced_sale', text: '담보가 모자라서 강제로 팔렸어요' });
    m.levelUp = 1;
    const html = show(c, m);
    expect(html).toContain('notices bad');
    expect(html.indexOf('notices bad')).toBeLessThan(html.indexOf('레벨이 올랐어요'));
  });

  it('신문 창에는 기사 전체와 닫기 버튼이 있다', () => {
    const c = game();
    expect(show(c, { kind: 'news' })).toContain('1,000만 원 들고 2025년 1월로');
    nextMonth(c);
    const html = show(c, { kind: 'news' });
    expect(html).toContain('모의경제신문');
    expect(html).toContain('data-action="close"');
    expect(html).not.toMatch(BAD_WORDS);
  });
});

describe('연말 결산의 올해 낸 세금', () => {
  it('양도세에 떼인 세금과 거래세를 더하고 기부로 돌려받은 돈을 뺀다', () => {
    const c = game();
    const ledger = { ...c.s.ledger, realized: { kr: 0, us: 5_000_000, coin: 0, gold: 0 }, donated: 5_000_000, withheld: 100_000, txTax: 20_000 };
    const t = computeYearTax(ledger, viewAt(c.sim, 0).policy);
    expect([t.pay, t.refund]).toEqual([0, 100_000]);
    const report = {
      year: ledger.year, startAssets: 10_000_000, endAssets: 11_000_000, ledger,
      capitalGainsTax: { kr: t.kr, us: t.us, coin: t.coin, gold: t.gold }, donationCredit: t.donationCredit, taxPaid: t.pay,
    };
    const html = show(c, { kind: 'year', report, points: 1, newTitles: [] });
    // 0 + 100,000 + 20,000 - 100,000
    expect(html).toMatch(/올해 낸 세금<\/[a-z]+>\s*<b class="num">20,000원<\/b>/);
    expect(html).toContain('<summary>세금 자세히 보기</summary>');
    expect(html).not.toMatch(BAD_WORDS);
  });
});

describe('가입 이메일', () => {
  it('24, 25, 26학번 학교 이메일만 받는다', () => {
    for (const ok of ['grhs240101@sc.gyo6.net', 'grhs250000@sc.gyo6.net', ' GRHS261234@SC.GYO6.NET ']) expect(isSchoolEmail(ok)).toBe(true);
    for (const no of ['grhs230101@sc.gyo6.net', 'grhs270101@sc.gyo6.net', 'grhs26123@sc.gyo6.net', 'grhs2612345@sc.gyo6.net',
      'abcd261234@sc.gyo6.net', 'grhs261234@gmail.com', 'grhs261234@scxgyo6.net', 'grhs261234@sc.gyo6.net.com', 'xgrhs261234@sc.gyo6.net']) {
      expect(isSchoolEmail(no)).toBe(false);
    }
  });
});

describe('로그인 오류 안내', () => {
  // 진짜 서버는 비밀번호가 틀리면 auth/invalid-credential 을 준다 (에뮬레이터는 다른 코드를 줌)
  it('진짜 게임에서 비밀번호가 틀리면 틀렸다고 한다', () => {
    for (const code of ['auth/invalid-credential', 'auth/invalid-login-credentials', 'auth/wrong-password', 'auth/user-not-found']) {
      expect(authErrorText({ code })).toBe('이메일이나 비밀번호가 틀렸어요');
    }
  });

  it('비밀번호를 바꿀 때 틀리면 지금 비밀번호가 틀렸다고 한다', () => {
    expect(passwordChangeErrorText({ code: 'auth/invalid-credential' })).toBe('지금 비밀번호가 틀렸어요');
    expect(passwordChangeErrorText({ code: 'auth/too-many-requests' })).toContain('너무 여러 번');
  });
});

import { describe, expect, it } from 'vitest';
import { parseRecord, rankList, type RankEntry } from '../src/net/ranking';
import { rankingScreen } from '../src/ui/screens/ranking';

const e = (id: string, uid: string, finalAssets: number, donated = 0, nickname = id): RankEntry =>
  ({ id, uid, nickname, tag: '0001', color: '#E8C26A', featuredTitle: '', finalAssets, returnRate: finalAssets / 1e7 - 1, donated });

describe('순위표', () => {
  it('한 계정은 가장 좋은 기록 하나만, 탭마다 따로 고름', () => {
    const list = [e('a', 'u1', 100, 50), e('b', 'u1', 300, 0), e('c', 'u2', 200, 10)];
    expect(rankList(list, 'assets').map((x) => x.id)).toEqual(['b', 'c']);
    expect(rankList(list, 'donated').map((x) => x.id)).toEqual(['a', 'c']);
  });

  it('계정 번호 없는 예전 기록은 닉네임#번호로 묶고, 기부 0원은 기부왕순에서 뺌', () => {
    const list = [e('a', '', 100, 0, '철수'), e('b', '', 200, 0, '철수'), e('c', '', 50, 0, '영희')];
    expect(rankList(list, 'assets').map((x) => x.id)).toEqual(['b', 'c']);
    expect(rankList(list, 'donated')).toEqual([]);
  });

  it('모양이 이상한 문서는 버리고, 색이 이상하면 기본색', () => {
    expect(parseRecord('x', { nickname: 'a', finalAssets: '1', returnRate: 0, donated: 0 })).toBeNull();
    expect(parseRecord('x', { finalAssets: 1, returnRate: 0, donated: 0 })).toBeNull();
    expect(parseRecord('x', { nickname: 'a', finalAssets: 1, returnRate: 0, donated: 0, color: 'red;x' })?.color).toBe('#8892AE');
  });

  it('남이 올린 글자는 그대로 태그가 되지 않고, 내 줄에만 "나"', () => {
    const list = [e('a', 'u1', 5, 0, '<img>'), e('b', 'u2', 4), e('c', 'u3', 3), e('d', 'me', 2), e('f', 'u5', 1)];
    const html = rankingScreen({ by: 'assets', list, error: false }, 'me');
    expect(html).not.toContain('<img>');
    expect(html).toContain('&lt;img&gt;');
    expect(html.match(/class="rank-me"/g)).toHaveLength(1);
    expect(html).toContain('<li class="rank-row me">');
  });

  it('비었을 때, 읽는 중, 실패를 각각 알려 줌', () => {
    expect(rankingScreen({ by: 'assets', list: [], error: false }, 'me')).toContain('아직 올라온 기록이 없어요');
    expect(rankingScreen({ by: 'assets', list: null, error: false }, 'me')).toContain('불러오는 중');
    expect(rankingScreen({ by: 'assets', list: null, error: true }, 'me')).toContain('rank-reload');
  });
});

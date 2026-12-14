import { describe, expect, it } from 'vitest';
import { GAME_VERSION } from '../src/version';

describe('프로젝트 뼈대', () => {
  it('게임 버전이 x.y.z 형식이다', () => {
    expect(GAME_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

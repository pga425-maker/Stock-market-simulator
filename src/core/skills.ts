// 스킬트리 정의와 찍기. 효과 계산은 mods.ts(비용), turn.ts(수익·위험), 소문 화면(정보)에서 쓴다

import { Rng } from './rng';
import type { GameState } from './state';

export type Branch = 'profit' | 'info' | 'cost' | 'risk';

export const BRANCH_NAMES: Record<Branch, string> = {
  profit: '수익',
  info: '정보',
  cost: '비용',
  risk: '위험 관리',
};

export interface SkillDef {
  id: string;
  branch: Branch;
  name: string;
  max: number;
  /** 한 번 찍을 때마다 붙는 설명 */
  desc: string;
  /** 먼저 찍어야 하는 스킬 */
  needs?: string;
}

export const SKILL_DEFS: SkillDef[] = [
  { id: 'profit_boost', branch: 'profit', name: '수익 감각', max: 5, desc: '이익을 보고 팔면 이익의 2%를 더 받아요 (최대 +10%)' },
  { id: 'golden_hand_plus', branch: 'profit', name: '황금손 한 번 더', max: 1, desc: '황금손을 1년에 2번 쓸 수 있어요', needs: 'profit_boost' },

  { id: 'rumor_early', branch: 'info', name: '귀가 밝음', max: 1, desc: '다음 달 소문을 한 달 먼저 봐요' },
  { id: 'rumor_sense', branch: 'info', name: '찌라시 감별', max: 4, desc: '소문이 맞을지 감으로 알려 줘요. 올릴수록 잘 맞지만 100%는 아니에요', needs: 'rumor_early' },

  { id: 'fee_cut', branch: 'cost', name: '수수료 할인', max: 3, desc: '사고팔 때 내는 수수료를 15%씩 깎아 줘요' },
  { id: 'fx_cut', branch: 'cost', name: '환전 우대', max: 3, desc: '환전 비용을 20%씩 깎아 줘요' },
  { id: 'ipo_bonus', branch: 'cost', name: '청약 고수', max: 3, desc: '공모주를 25%씩 더 받아요' },
  { id: 'loan_cut', branch: 'cost', name: '대출 금리 협상', max: 3, desc: '빚투 이자를 10%씩 깎아 줘요' },

  { id: 'crash_guard', branch: 'risk', name: '급락 방패', max: 3, desc: '한 달에 주식·코인이 10% 넘게 떨어지면, 10%를 넘은 손실의 10%씩 돌려받아요' },
];

export const skillDef = (id: string): SkillDef | undefined => SKILL_DEFS.find((s) => s.id === id);

export const skillLevel = (s: GameState, id: string): number => s.skills[id] ?? 0;

export function canLearn(s: GameState, id: string): { ok: true } | { ok: false; reason: string } {
  const d = skillDef(id);
  if (!d) return { ok: false, reason: '없는 스킬이에요' };
  if (s.skillPoints < 1) return { ok: false, reason: '스킬 포인트가 없어요' };
  if (skillLevel(s, id) >= d.max) return { ok: false, reason: '이미 다 올렸어요' };
  if (d.needs && skillLevel(s, d.needs) < 1) return { ok: false, reason: `먼저 ‘${skillDef(d.needs)?.name ?? d.needs}’ 스킬을 올려 주세요` };
  return { ok: true };
}

export function learnSkill(s: GameState, id: string): { ok: true } | { ok: false; reason: string } {
  const c = canLearn(s, id);
  if (!c.ok) return c;
  s.skills[id] = skillLevel(s, id) + 1;
  s.skillPoints -= 1;
  return { ok: true };
}

/**
 * 찌라시 감별: 소문이 진짜 같은지 감으로 알려 준다. 맞을 확률 55% + 찍은 만큼 8%씩 (최대 87%, 100%는 아님).
 * 판마다 같은 결과가 나오게 시드로 정한다. 스킬이 없으면 null
 */
export function rumorHint(s: GameState, rumor: { truth: boolean; targetMonth: number; text: string }, idx: number): { looksTrue: boolean; accuracy: number } | null {
  const lv = skillLevel(s, 'rumor_sense');
  if (lv <= 0) return null;
  const accuracy = rumorAccuracy(lv);
  const r = Rng.from(s.seed, 'rumor-hint', rumor.targetMonth, idx, rumor.text);
  const right = r.float() < accuracy;
  return { looksTrue: right ? rumor.truth : !rumor.truth, accuracy };
}

export const rumorAccuracy = (lv: number): number => Math.min(0.87, 0.55 + 0.08 * lv);

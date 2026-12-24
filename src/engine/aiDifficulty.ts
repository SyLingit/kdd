import { estimateShanten, type AiPersonalityId } from './aiBaseline.ts';
import type { AiView } from './aiView.ts';
import { countTiles, getTilePoints } from './tiles.ts';
import type { ClaimDecision } from './types.ts';

export const AI_DIFFICULTIES = { casual: '休闲', advanced: '进阶', expert: '高手' } as const;
export type AiDifficulty = keyof typeof AI_DIFFICULTIES;
export const DEFAULT_AI_DIFFICULTY: AiDifficulty = 'advanced';

export function normalizeAiDifficulty(value: unknown): AiDifficulty {
  return value === 'casual' || value === 'advanced' || value === 'expert' ? value : DEFAULT_AI_DIFFICULTY;
}

/** 休闲只看成刻前后的结构。真正轮到自己时，仍由引擎列出所有合法扣法。 */
export function casualClaim(view: AiView, role: AiPersonalityId): ClaimDecision {
  const { self, claim } = view;
  if (!claim) return { type: 'pass' };
  const { kind, options } = claim;
  if (options.includes('hu')) return { type: 'hu' };
  const hand = countTiles(self.hand);
  const before = estimateShanten(hand, self.melds.length);
  if (options.includes('exposed_kong')) {
    const after = hand.slice();
    after[kind]! -= 3;
    if (self.isTing || estimateShanten(after, self.melds.length + 1) <= before) {
      return { type: 'exposed_kong' };
    }
  }
  if (options.includes('pong')) {
    if (role === 'big_hand' && !self.melds.length &&
        hand.reduce((n, copies) => n + Math.floor(copies / 2), 0) >= 5) return { type: 'pass' };
    hand[kind]! -= 2;
    const after = estimateShanten(hand, self.melds.length + 1);
    if (after < before || (role === 'aggressive' && after === before && getTilePoints(kind) >= 6)) {
      return { type: 'pong' };
    }
  }
  return { type: 'pass' };
}

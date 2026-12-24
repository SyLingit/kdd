import type { AiOptions, GameState } from '../../engine/index.ts';

// 难度选择和三位对手的策略同时切换。关闭时沿用旧策略。
export const AI_DIFFICULTY_ENABLED = true;

/** 从本场配置读取，续局不受大厅开局偏好或出牌速度影响。 */
export function opponentAi(state: GameState): AiOptions {
  return AI_DIFFICULTY_ENABLED ? { difficulty: state.config.aiDifficulty } : { strategy: 'baseline' };
}

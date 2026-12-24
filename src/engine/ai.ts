import { applyTurnAction, submitClaimDecision } from './game.ts';
import { createAiView, type AiView } from './aiView.ts';
import { advancedClaim, advancedTurn, type Experiment, type RankedChoice } from './aiAdvanced.ts';
import { normalizeAiDifficulty, type AiDifficulty } from './aiDifficulty.ts';
import {
  AI_SEAT_PERSONALITIES,
  evaluateBaselineClaim,
  evaluateBaselineTurn,
  type AiPersonalityId,
} from './aiBaseline.ts';
import { getTileName, tileKindOf } from './tiles.ts';
import type { ClaimDecision, GameState, SeatIndex, TileKind, TurnAction } from './types.ts';

export { createAiView, type AiView } from './aiView.ts';
export { AI_DIFFICULTIES, DEFAULT_AI_DIFFICULTY, normalizeAiDifficulty, type AiDifficulty } from './aiDifficulty.ts';
export {
  AI_SEAT_PERSONALITIES,
  estimateShanten,
  estimateStandardShanten,
  type AiCandidate,
  type AiPersonalityId,
  type AiPersonalityProfile,
} from './aiBaseline.ts';

export type AiStrategy = 'baseline' | 'candidate' | Experiment;

export interface AiDecisionLog {
  round: number;
  turn: number;
  seat: SeatIndex;
  personality: AiPersonalityId;
  strategy: AiStrategy;
  difficulty?: AiDifficulty;
  normalDraws: number;
  threats: SeatIndex[];
  action: TurnAction['type'] | ClaimDecision['type'];
  kind?: TileKind;
  declareTing: boolean;
  reason: string;
  /** 按得分降序排列，同分保留原顺序。 */
  candidates: RankedChoice[];
  ruleRemaining: number[];
  strategyRemaining: number[];
}

/** 每次运行单独传入，不改全局配置、存档或游戏界面。 */
export interface AiOptions {
  /** 难度只控制决策深度。显式试验策略和单席对照优先，未指定任何选项时保留旧版。 */
  difficulty?: AiDifficulty;
  strategy?: AiStrategy;
  bySeat?: Partial<Record<SeatIndex, AiStrategy>>;
  /** 仅供 personalized 在同一局面互换角色，默认按座位。 */
  personality?: AiPersonalityId;
  onDecision?: (entry: AiDecisionLog) => void;
}

function policyFor(options: AiOptions | undefined, seat: SeatIndex) {
  const strategy = options?.bySeat?.[seat] ?? options?.strategy ??
    (options?.difficulty !== undefined ? 'personalized' : 'baseline');
  const difficulty = strategy === 'personalized' ? normalizeAiDifficulty(options?.difficulty) : undefined;
  const personality = strategy === 'personalized' && options?.personality
    ? options.personality : AI_SEAT_PERSONALITIES[seat].id;
  return { strategy, personality, difficulty };
}

function describeChoice(choice: RankedChoice) {
  const tile = getTileName(choice.kind);
  switch (choice.action) {
    case 'pass': return '过';
    case 'ting_auto_pass': return '摸打' + tile;
    case 'pong': return '碰后打' + getTileName(choice.afterPongDiscard!);
    case 'added_kong': return '补杠' + tile;
    case 'exposed_kong': return '明杠' + tile;
    case 'concealed_kong': return '暗杠' + tile;
    default: return tile;
  }
}

function logDecision(
  view: AiView,
  { strategy, personality, difficulty }: ReturnType<typeof policyFor>,
  action: TurnAction | ClaimDecision,
  candidates: RankedChoice[] = []
): AiDecisionLog {
  const { seat, normalDraws, roundNumber, turnCount, players, ruleRemaining, strategyRemaining } = view;
  const declareTing = action.type === 'discard' && !!action.declareTing;
  const kind = action.type === 'discard' ? tileKindOf(action.tileId)
    : 'kind' in action ? action.kind
    : action.type === 'ting_auto_pass' && view.self.drawnTileId !== null
      ? tileKindOf(view.self.drawnTileId) : view.claim?.kind;
  candidates.sort((a, b) => b.score - a.score);
  const top = candidates[0];
  const next = candidates[1];
  let reason = {
    self_draw_hu: '可自摸，优先胡牌',
    hu: view.claim?.robKong ? '可以抢杠胡' : '可以接炮',
    ting_auto_pass: '报听锁手，摸打',
    added_kong: '有符合当前攻守条件的补杠',
    concealed_kong: view.self.isTing ? '听后允许暗杠' : '暗杠不增加向听数',
    exposed_kong: view.self.isTing ? '听后允许明杠' : '明杠后的向听变化在角色容许范围内',
    pong: '碰后可报听、改善向听或符合抢碰条件',
    pass: '没有符合当前策略的响应',
    discard: declareTing ? '优先报听，按听口评分选扣牌' : '比较向听、进张、危险度和牌型偏好',
  }[action.type];
  if (difficulty === 'casual' && (action.type === 'pass' || action.type === 'pong' || action.type === 'exposed_kong')) {
    reason = '按成刻前后的结构向听和角色偏好决定碰杠或放过';
  } else if (top?.action) {
    if (top.afterPongDiscard !== undefined || candidates.some(c => c.action === 'pong')) {
      reason = '比较碰后必打的牌、报听机会与保留原牌型的价值';
    } else if (top.action !== 'discard' || next?.kongGain !== undefined) {
      reason = '比较开杠收益、剩余摸牌机会与听口变化';
    } else if (declareTing) {
      reason = `扣牌后有 ${top.liveCopies} 张未知胡牌，其中 ${top.ronCopies} 张可接炮`;
    } else if (difficulty === 'casual') {
      reason = '比较结构向听、基础进张和直接点炮门槛';
    } else if (top.steps === 1) {
      reason = `下一摸有 ${top.tingCopies} 张未知牌可进听`;
    }
    if (top.action === 'discard' && top.reserveBonus) reason += '，无人报听，优先处理单张高点牌';
    if (top.action === 'discard' && top.isolationBonus) reason += '，该单张组牌余地较小';
    if (top.endCost) reason += '，已计入荒庄退杠的代价';
    if (top.nextWaitValue !== undefined) {
      reason += `，按进张余量加权的后续听口评分为 ${top.nextWaitValue.toFixed(1)}`;
    }
  }
  let comparison = '';
  if (top && next) {
    if (top.styleDelta !== next.styleDelta) {
      const focus = { balanced: '', conservative: '包赔风险', big_hand: '大牌收益', aggressive: '进听速度与听口宽度' };
      reason += '，侧重' + focus[personality];
    }
    comparison = top.score === next.score
      ? `，${describeChoice(top)}与${describeChoice(next)}同分，保留候选顺序`
      : `，${describeChoice(top)}比${describeChoice(next)}高 ${(top.score - next.score).toFixed(1)} 分`;
  }
  return {
    round: roundNumber, turn: turnCount, seat, strategy, difficulty, normalDraws, personality,
    threats: players.filter(p => p.seat !== seat && p.isTing).map(p => p.seat),
    action: action.type, kind, declareTing, reason: reason + comparison,
    candidates, ruleRemaining, strategyRemaining,
  };
}

export function chooseAiTurnAction(
  state: GameState,
  seat: SeatIndex,
  options?: AiOptions
): TurnAction {
  const view = createAiView(state, seat);
  const policy = policyFor(options, seat);
  const { strategy } = policy;
  // 阶段 A 的试验开关只切换估值使用的余张。合法动作始终由引擎生成。
  const remaining = strategy === 'baseline' ? view.ruleRemaining : view.strategyRemaining;
  const candidates: RankedChoice[] | undefined = options?.onDecision ? [] : undefined;
  const action = strategy === 'baseline' || strategy === 'candidate'
    ? evaluateBaselineTurn(view, remaining, candidates)
    : advancedTurn(view, strategy, candidates, policy.personality, policy.difficulty);
  options?.onDecision?.(logDecision(view, policy, action, candidates));
  return action;
}

export function chooseAiClaimAction(
  state: GameState,
  seat: SeatIndex,
  options?: AiOptions
): ClaimDecision {
  const view = createAiView(state, seat);
  const policy = policyFor(options, seat);
  const { strategy } = policy;
  const candidates: RankedChoice[] | undefined = options?.onDecision ? [] : undefined;
  const action = strategy === 'baseline' || strategy === 'candidate'
    ? evaluateBaselineClaim(view)
    : advancedClaim(view, strategy, candidates, policy.personality, policy.difficulty);
  options?.onDecision?.(logDecision(view, policy, action, candidates));
  return action;
}

/**
 * 推进单步 AI 决策（供全 AI 压测或 UI 定时器逐帧驱动）
 */
export function runAiStep(state: GameState, options?: AiOptions): boolean {
  if (state.phase === 'awaiting_turn_action') {
    const seat = state.currentTurnSeat;
    if (state.players[seat]!.isHuman) return false;
    const action = chooseAiTurnAction(state, seat, options);
    applyTurnAction(state, seat, action);
    return true;
  }

  const pending = state.pendingClaim ?? state.pendingRobKong;
  if (pending && (state.phase === 'awaiting_claim' || state.phase === 'awaiting_rob_kong')) {
    const seat = pending.eligibleSeats.find(s => pending.decisions[s] === undefined);
    if (seat === undefined || state.players[seat].isHuman) return false;
    submitClaimDecision(state, seat, chooseAiClaimAction(state, seat, options));
    return true;
  }

  return false;
}

/**
 * 用 AI 跑完当前单局，返回执行步数
 */
export function runFullRoundWithAi(
  state: GameState,
  maxSteps = 1000,
  options?: AiOptions
): number {
  let steps = 0;
  while (state.phase !== 'round_over' && state.phase !== 'match_over') {
    if (steps >= maxSteps) {
      throw new Error(`单局超过最大步数上限 ${maxSteps}，疑似死循环 (phase=${state.phase})`);
    }
    const progressed = runAiStep(state, options);
    if (!progressed) {
      throw new Error(`AI 无法推进状态 (phase=${state.phase}, turn=${state.currentTurnSeat})`);
    }
    steps++;
  }
  return steps;
}

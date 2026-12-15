import {
  applyTurnAction,
  getLegalTurnActions,
  getRemainingTileCountsForSeat,
  submitClaimDecision,
} from './game.ts';
import { getTingAnalysis } from './rules.ts';
import {
  THIRTEEN_ORPHAN_KINDS,
  TOTAL_TILE_KINDS,
  countTiles,
  getTilePoints,
  tileKindOf,
} from './tiles.ts';
import type {
  ClaimDecision,
  GameState,
  SeatIndex,
  TileKind,
  TurnAction,
} from './types.ts';

export type AiPersonalityId = 'balanced' | 'conservative' | 'big_hand' | 'aggressive';

export interface AiPersonalityProfile {
  id: AiPersonalityId;
  label: string;
  description: string;
  /** 防守危险牌惩罚倍率（越高越怕点炮一包三） */
  dangerScale: number;
  /** 清一色保留同花色加成 */
  suitRetentionBonus: number;
  /** 七对子保留对子加成 */
  pairRetentionBonus: number;
  /** 碰牌倾向加成（>0 更敢在平向听/进听时积极碰牌） */
  pongAggression: number;
  /** 开杠积极度 */
  kongAggression: number;
}

export const AI_SEAT_PERSONALITIES: Record<SeatIndex, AiPersonalityProfile> = {
  0: {
    id: 'balanced',
    label: '主家本人',
    description: '由玩家亲自掌控牌局节奏',
    dangerScale: 1.0,
    suitRetentionBonus: 18,
    pairRetentionBonus: 10,
    pongAggression: 0,
    kongAggression: 0,
  },
  1: {
    id: 'conservative',
    label: '稳健守听',
    description: '注重防炮安全张，逆风不轻易冒险开杠',
    dangerScale: 1.45,
    suitRetentionBonus: 14,
    pairRetentionBonus: 8,
    pongAggression: -1,
    kongAggression: -1,
  },
  2: {
    id: 'big_hand',
    label: '偏爱清七',
    description: '擅长做清一色与七小对大牌型',
    dangerScale: 1.05,
    suitRetentionBonus: 36,
    pairRetentionBonus: 26,
    pongAggression: -1,
    kongAggression: 0,
  },
  3: {
    id: 'aggressive',
    label: '凌厉快听',
    description: '敢碰敢杠抢先报听，压迫感十足',
    dangerScale: 0.78,
    suitRetentionBonus: 12,
    pairRetentionBonus: 6,
    pongAggression: 1,
    kongAggression: 1,
  },
};

const suitMeldCache = new Map<number, Array<[number, number]>>();

/**
 * 评估手牌中某一组数牌（9张长度）能提取的 (面子数, 搭子数) 最优组合（带轻量缓存）
 */
function bestSuitMeldsAndTaatsu(
  counts: readonly number[],
  base: number
): Array<[number, number]> {
  let key = 0;
  for (let i = 0; i < 9; i++) {
    key = key * 5 + (counts[base + i] ?? 0);
  }
  const cached = suitMeldCache.get(key);
  if (cached !== undefined) return cached;

  const slice = counts.slice(base, base + 9);
  const bestMap = new Map<number, number>(); // melds -> max taatsu

  function dfs(idx: number, melds: number, taatsu: number): void {
    while (idx < 9 && (slice[idx] ?? 0) === 0) {
      idx++;
    }
    if (idx >= 9) {
      const prev = bestMap.get(melds);
      if (prev === undefined || taatsu > prev) {
        bestMap.set(melds, taatsu);
      }
      return;
    }

    const c = slice[idx]!;

    // 1. 刻子
    if (c >= 3) {
      slice[idx]! -= 3;
      dfs(idx, melds + 1, taatsu);
      slice[idx]! += 3;
    }

    // 2. 顺子
    if (idx <= 6 && (slice[idx + 1] ?? 0) > 0 && (slice[idx + 2] ?? 0) > 0) {
      slice[idx]! -= 1;
      slice[idx + 1]! -= 1;
      slice[idx + 2]! -= 1;
      dfs(idx, melds + 1, taatsu);
      slice[idx]! += 1;
      slice[idx + 1]! += 1;
      slice[idx + 2]! += 1;
    }

    // 3. 对子搭子
    if (c >= 2) {
      slice[idx]! -= 2;
      dfs(idx, melds, taatsu + 1);
      slice[idx]! += 2;
    }

    // 4. 两面/边张搭子 (idx, idx+1)
    if (idx <= 7 && (slice[idx + 1] ?? 0) > 0) {
      slice[idx]! -= 1;
      slice[idx + 1]! -= 1;
      dfs(idx, melds, taatsu + 1);
      slice[idx]! += 1;
      slice[idx + 1]! += 1;
    }

    // 5. 嵌张搭子 (idx, idx+2)
    if (idx <= 6 && (slice[idx + 2] ?? 0) > 0) {
      slice[idx]! -= 1;
      slice[idx + 2]! -= 1;
      dfs(idx, melds, taatsu + 1);
      slice[idx]! += 1;
      slice[idx + 2]! += 1;
    }

    // 6. 跳过当前这张作为孤张
    slice[idx]! -= 1;
    dfs(idx, melds, taatsu);
    slice[idx]! += 1;
  }

  dfs(0, 0, 0);
  const result = Array.from(bestMap.entries());
  if (suitMeldCache.size < 20000) {
    suitMeldCache.set(key, result);
  }
  return result;
}

function standardShantenNoPair(
  counts: readonly number[],
  existingMelds: number
): number {
  const maxGroups = 4 - existingMelds;
  const wan = bestSuitMeldsAndTaatsu(counts, 0);
  const tong = bestSuitMeldsAndTaatsu(counts, 9);
  const tiao = bestSuitMeldsAndTaatsu(counts, 18);

  let honorMelds = 0;
  let honorTaatsu = 0;
  for (let k = 27; k < 34; k++) {
    const c = counts[k] ?? 0;
    if (c >= 3) honorMelds++;
    else if (c === 2) honorTaatsu++;
  }

  let bestScore = 0;
  for (const [m1, t1] of wan) {
    for (const [m2, t2] of tong) {
      for (const [m3, t3] of tiao) {
        const m = m1 + m2 + m3 + honorMelds;
        const t = Math.min(t1 + t2 + t3 + honorTaatsu, Math.max(0, maxGroups - m));
        const score = 2 * m + t;
        if (score > bestScore) bestScore = score;
      }
    }
  }
  return 2 * maxGroups - bestScore;
}

export function estimateStandardShanten(
  counts: readonly number[],
  existingMelds: number
): number {
  const work = counts.slice();
  let best = standardShantenNoPair(work, existingMelds);

  for (let k = 0; k < TOTAL_TILE_KINDS; k++) {
    if ((work[k] ?? 0) >= 2) {
      work[k]! -= 2;
      const s = standardShantenNoPair(work, existingMelds) - 1;
      if (s < best) best = s;
      work[k]! += 2;
    }
  }
  return best;
}

export function estimateShanten(
  counts: readonly number[],
  existingMelds: number
): number {
  let best = estimateStandardShanten(counts, existingMelds);

  if (existingMelds === 0) {
    // 七小对向听（四张可算两对）
    let pairCount = 0;
    for (let k = 0; k < TOTAL_TILE_KINDS; k++) {
      pairCount += Math.floor((counts[k] ?? 0) / 2);
    }
    const sevenPairs = 6 - pairCount;
    if (sevenPairs < best) best = sevenPairs;

    // 十三幺向听
    let uniqueOrphans = 0;
    let hasPair = 0;
    for (const k of THIRTEEN_ORPHAN_KINDS) {
      const c = counts[k] ?? 0;
      if (c >= 1) uniqueOrphans++;
      if (c >= 2) hasPair = 1;
    }
    const orphans = 13 - uniqueOrphans - hasPair;
    if (orphans < best) best = orphans;
  }

  return best;
}

function evaluateTingWaitQuality(
  waitsDiscard: readonly TileKind[],
  waitsSelfDraw: readonly TileKind[],
  remaining: readonly number[]
): number {
  let score = 0;
  for (const k of waitsDiscard) {
    const rem = remaining[k] ?? 0;
    const pts = getTilePoints(k);
    score += rem * (12 + pts * 0.8);
  }
  for (const k of waitsSelfDraw) {
    if (waitsDiscard.includes(k)) continue;
    const rem = remaining[k] ?? 0;
    const pts = getTilePoints(k);
    score += rem * (3 + pts * 0.2);
  }
  return score;
}

export function chooseAiTurnAction(
  state: GameState,
  seat: SeatIndex
): TurnAction {
  const player = state.players[seat]!;
  const legal = getLegalTurnActions(state, seat);

  // 已报听且刚摸牌时：先看能否自摸，其次检查允许的补杠/暗杠，否则过牌打出
  if (player.isTing) {
    if (legal.canSelfDrawHu) {
      return { type: 'self_draw_hu' };
    }
    if (legal.canAddedKongKinds.length > 0) {
      return { type: 'added_kong', kind: legal.canAddedKongKinds[0]! };
    }
    if (legal.canConcealedKongKinds.length > 0) {
      return { type: 'concealed_kong', kind: legal.canConcealedKongKinds[0]! };
    }
    return { type: 'ting_auto_pass' };
  }

  const remaining = getRemainingTileCountsForSeat(state, seat);

  // 1. 若存在合法报听扣牌选项，优先选听口质量最高的牌报听
  if (legal.tingDiscardOptions.length > 0) {
    let bestOpt = legal.tingDiscardOptions[0]!;
    let bestScore = -Infinity;
    for (const opt of legal.tingDiscardOptions) {
      const s = evaluateTingWaitQuality(
        opt.analysis.discardWaits,
        opt.analysis.selfDrawWaits,
        remaining
      );
      if (s > bestScore) {
        bestScore = s;
        bestOpt = opt;
      }
    }
    const tileId = player.hand.find(
      (id) => tileKindOf(id) === bestOpt.discardKind
    )!;
    return { type: 'discard', tileId, declareTing: true };
  }

  const personality = AI_SEAT_PERSONALITIES[seat];
  const counts = countTiles(player.hand);
  const currentShanten = estimateShanten(counts, player.melds.length);
  const anyOpponentTing = state.players.some(
    (p) => p.seat !== seat && p.isTing
  );

  // 2. 考虑补杠（稳健型有报听对手时更谨慎）
  if (legal.canAddedKongKinds.length > 0) {
    const safeAdded = legal.canAddedKongKinds.find((k) => {
      if (!anyOpponentTing) return true;
      if (personality.kongAggression > 0) return true;
      return getTilePoints(k) < 6;
    });
    if (safeAdded !== undefined) {
      return { type: 'added_kong', kind: safeAdded };
    }
  }

  // 3. 考虑暗杠（确保不退步向听）
  for (const kind of legal.canConcealedKongKinds) {
    const after = counts.slice();
    after[kind] = 0;
    const newShanten = estimateShanten(after, player.melds.length + 1);
    if (newShanten <= currentShanten) {
      return { type: 'concealed_kong', kind };
    }
  }

  // 4. 评估每一张候选舍牌
  const seenKinds = new Set<TileKind>();
  let bestTileId = legal.canDiscardTileIds[0]!;
  let bestUtility = -Infinity;

  // 清一色与七对子潜力估算
  const suitCounts = [0, 0, 0, 0];
  let pairCount = 0;
  for (let k = 0; k < TOTAL_TILE_KINDS; k++) {
    const c = counts[k] ?? 0;
    if (c === 0) continue;
    const s = k < 9 ? 0 : k < 18 ? 1 : k < 27 ? 2 : 3;
    suitCounts[s]! += c;
    if (c >= 2) pairCount++;
  }

  for (const tileId of legal.canDiscardTileIds) {
    const kind = tileKindOf(tileId);
    if (seenKinds.has(kind)) continue;
    seenKinds.add(kind);

    const beforeKindCount = counts[kind] ?? 0;
    counts[kind]! -= 1;
    const shanten13 = estimateShanten(counts, player.melds.length);

    let utility = -shanten13 * 1000;

    // 仅对相关进张计算进张效率（当前已有、或同花色相邻 ±1/±2）
    let ukeire = 0;
    for (let w = 0; w < TOTAL_TILE_KINDS; w++) {
      const rem = remaining[w] ?? 0;
      if (rem <= 0) continue;
      const c = counts[w] ?? 0;
      const near =
        c > 0 ||
        (w < 27 &&
          ((w % 9 > 0 && (counts[w - 1] ?? 0) > 0) ||
            (w % 9 < 8 && (counts[w + 1] ?? 0) > 0) ||
            (w % 9 > 1 && (counts[w - 2] ?? 0) > 0) ||
            (w % 9 < 7 && (counts[w + 2] ?? 0) > 0)));
      if (!near) continue;
      counts[w]! += 1;
      const nextS = estimateShanten(counts, player.melds.length);
      counts[w]! -= 1;
      if (nextS < shanten13) {
        const pts = getTilePoints(w);
        const weight = pts >= 6 ? 1.5 : pts >= 3 ? 0.85 : 0.3;
        ukeire += rem * weight;
      }
    }
    utility += ukeire * 8;

    // 扣点偏好：丢弃 1-2 点废张加分，丢弃 >=6 点牌轻微减分
    const pts = getTilePoints(kind);
    if (pts <= 2) utility += 14;
    else if (pts <= 5) utility += 4;
    else utility -= 5;

    // 若场上有已报听玩家且自己未报听，规避 >=6 点生张（防一包三）
    if (anyOpponentTing && pts >= 6) {
      const rem = remaining[kind] ?? 0;
      if (rem >= 3) utility -= Math.round(45 * personality.dangerScale);
      else if (rem === 2) utility -= Math.round(20 * personality.dangerScale);
    }

    // 保留清一色倾向
    const s = kind < 9 ? 0 : kind < 18 ? 1 : kind < 27 ? 2 : 3;
    if (s < 3 && (suitCounts[s] ?? 0) >= 8) {
      utility -= personality.suitRetentionBonus;
    }

    // 保留七对子对子倾向（无副露且已有 >=4 对）
    if (player.melds.length === 0 && pairCount >= 4 && beforeKindCount === 2) {
      utility -= personality.pairRetentionBonus;
    }

    counts[kind]! += 1;

    if (utility > bestUtility) {
      bestUtility = utility;
      bestTileId = tileId;
    }
  }

  return { type: 'discard', tileId: bestTileId };
}

export function chooseAiClaimAction(
  state: GameState,
  seat: SeatIndex
): ClaimDecision {
  if (state.phase === 'awaiting_rob_kong' && state.pendingRobKong) {
    // AI 有胡必胡
    return { type: 'hu' };
  }

  const pending = state.pendingClaim;
  if (!pending) return { type: 'pass' };

  const opts = pending.optionsBySeat[seat] ?? [];
  // 1. 有胡必胡
  if (opts.includes('hu')) {
    return { type: 'hu' };
  }

  const player = state.players[seat]!;
  const personality = AI_SEAT_PERSONALITIES[seat];
  // 2. 明杠（若已报听则已通过子集约束校验；未报听仅在不显著恶化向听时杠）
  if (opts.includes('exposed_kong')) {
    if (player.isTing) {
      return { type: 'exposed_kong' };
    }
    const counts = countTiles(player.hand);
    const before = estimateShanten(counts, player.melds.length);
    const afterCounts = counts.slice();
    afterCounts[pending.kind] = Math.max(0, (afterCounts[pending.kind] ?? 0) - 3);
    const after = estimateShanten(afterCounts, player.melds.length + 1);
    const maxAllowedDelta = personality.kongAggression < 0 ? 0 : 1;
    if (after <= before + maxAllowedDelta) {
      return { type: 'exposed_kong' };
    }
  }

  // 3. 碰牌（未报听）
  if (opts.includes('pong')) {
    const counts = countTiles(player.hand);
    const before = estimateShanten(counts, player.melds.length);
    const afterCounts = counts.slice();
    afterCounts[pending.kind]! -= 2;
    const after = estimateShanten(afterCounts, player.melds.length + 1);
    const remaining = getRemainingTileCountsForSeat(state, seat);

    // 碰牌后若能直接报听，或向听数严格降低，或激进型遇到 >=6 点成刻不退步向听时可碰
    const canTingDirectly = (() => {
      for (let k = 0; k < TOTAL_TILE_KINDS; k++) {
        if ((afterCounts[k] ?? 0) <= 0) continue;
        afterCounts[k]! -= 1;
        const ok = getTingAnalysis(
          afterCounts,
          [
            ...player.melds,
            { type: 'pong', kind: pending.kind, tileIds: [], fromSeat: pending.discarderSeat },
          ],
          remaining
        ).canDeclareTing;
        afterCounts[k]! += 1;
        if (ok) return true;
      }
      return false;
    })();

    const aggressiveHighPong =
      personality.pongAggression > 0 &&
      getTilePoints(pending.kind) >= 6 &&
      after <= before;

    if (canTingDirectly || after < before || aggressiveHighPong) {
      return { type: 'pong' };
    }
  }

  return { type: 'pass' };
}

/**
 * 推进单步 AI 决策（供全 AI 压测或 UI 定时器逐帧驱动）
 */
export function runAiStep(state: GameState): boolean {
  if (state.phase === 'awaiting_turn_action') {
    const seat = state.currentTurnSeat;
    if (state.players[seat]!.isHuman) return false;
    const action = chooseAiTurnAction(state, seat);
    applyTurnAction(state, seat, action);
    return true;
  }

  if (state.phase === 'awaiting_claim' && state.pendingClaim) {
    const pendingSeat = state.pendingClaim.eligibleSeats.find(
      (s) => state.pendingClaim!.decisions[s] === undefined
    );
    if (pendingSeat === undefined) return false;
    if (state.players[pendingSeat]!.isHuman) return false;
    const decision = chooseAiClaimAction(state, pendingSeat);
    submitClaimDecision(state, pendingSeat, decision);
    return true;
  }

  if (state.phase === 'awaiting_rob_kong' && state.pendingRobKong) {
    const pendingSeat = state.pendingRobKong.eligibleSeats.find(
      (s) => state.pendingRobKong!.decisions[s] === undefined
    );
    if (pendingSeat === undefined) return false;
    if (state.players[pendingSeat]!.isHuman) return false;
    submitClaimDecision(state, pendingSeat, { type: 'hu' });
    return true;
  }

  return false;
}

/**
 * 用 AI 跑完当前单局，返回执行步数
 */
export function runFullRoundWithAi(
  state: GameState,
  maxSteps = 1000
): number {
  let steps = 0;
  while (state.phase !== 'round_over' && state.phase !== 'match_over') {
    if (steps >= maxSteps) {
      throw new Error(`单局超过最大步数上限 ${maxSteps}，疑似死循环 (phase=${state.phase})`);
    }
    const progressed = runAiStep(state);
    if (!progressed) {
      throw new Error(`AI 无法推进状态 (phase=${state.phase}, turn=${state.currentTurnSeat})`);
    }
    steps++;
  }
  return steps;
}

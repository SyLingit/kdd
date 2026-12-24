import { calculateAdditiveBonusPoints } from './scoring.ts';
import {
  THIRTEEN_ORPHAN_KINDS,
  TOTAL_TILE_KINDS,
  canWinByDiscard,
  canWinBySelfDraw,
  getTilePoints,
  getTileSuitIndex,
} from './tiles.ts';
import type {
  MatchRulesConfig,
  Meld,
  MeldType,
  PatternKey,
  TileKind,
  TingAnalysis,
  TingDiscardOption,
  WinEvaluation,
} from './types.ts';

function cloneCounts(counts: readonly number[]): number[] {
  return counts.slice();
}

function sumCounts(counts: readonly number[]): number {
  let total = 0;
  for (let i = 0; i < TOTAL_TILE_KINDS; i++) {
    total += counts[i] ?? 0;
  }
  return total;
}

function getMeldCountMap(melds: readonly Meld[]): number[] {
  const map = new Array<number>(TOTAL_TILE_KINDS).fill(0);
  for (const m of melds) {
    const add = m.type === 'pong' ? 3 : 4;
    map[m.kind] = (map[m.kind] ?? 0) + add;
  }
  return map;
}

function canFormMeldsOnly(counts: number[], remainingMelds: number): boolean {
  if (remainingMelds === 0) {
    for (let i = 0; i < TOTAL_TILE_KINDS; i++) {
      if ((counts[i] ?? 0) !== 0) return false;
    }
    return true;
  }

  let first = -1;
  for (let i = 0; i < TOTAL_TILE_KINDS; i++) {
    if ((counts[i] ?? 0) > 0) {
      first = i;
      break;
    }
  }
  if (first === -1) return false;

  // 尝试刻子
  if ((counts[first] ?? 0) >= 3) {
    counts[first]! -= 3;
    if (canFormMeldsOnly(counts, remainingMelds - 1)) {
      counts[first]! += 3;
      return true;
    }
    counts[first]! += 3;
  }

  // 尝试顺子（仅万/筒/条，且面子起点 <= 6）
  if (first < 27 && first % 9 <= 6) {
    if ((counts[first + 1] ?? 0) > 0 && (counts[first + 2] ?? 0) > 0) {
      counts[first]! -= 1;
      counts[first + 1]! -= 1;
      counts[first + 2]! -= 1;
      if (canFormMeldsOnly(counts, remainingMelds - 1)) {
        counts[first]! += 1;
        counts[first + 1]! += 1;
        counts[first + 2]! += 1;
        return true;
      }
      counts[first]! += 1;
      counts[first + 1]! += 1;
      counts[first + 2]! += 1;
    }
  }

  return false;
}

/**
 * 判定 counts 是否可拆解为 neededMelds 副面子 + 1 对将牌
 */
export function canFormStandardMeldsAndPair(
  counts: readonly number[],
  neededMelds: number
): boolean {
  const expectedTiles = neededMelds * 3 + 2;
  if (sumCounts(counts) !== expectedTiles) return false;

  const work = cloneCounts(counts);
  for (let i = 0; i < TOTAL_TILE_KINDS; i++) {
    if ((work[i] ?? 0) >= 2) {
      work[i]! -= 2;
      if (canFormMeldsOnly(work, neededMelds)) {
        return true;
      }
      work[i]! += 2;
    }
  }
  return false;
}

/**
 * 十三幺判定：无副露、13 种幺九字牌各至少 1 张且恰有其中 1 种为 2 张
 */
export function isThirteenOrphans(
  counts: readonly number[],
  melds: readonly Meld[]
): boolean {
  if (melds.length !== 0) return false;
  if (sumCounts(counts) !== 14) return false;

  let pairCount = 0;
  for (const kind of THIRTEEN_ORPHAN_KINDS) {
    const c = counts[kind] ?? 0;
    if (c === 0) return false;
    if (c === 2) {
      pairCount++;
    } else if (c !== 1) {
      return false;
    }
  }
  return pairCount === 1;
}

/**
 * 七小对家族判定（含普通七对 ×2、豪华七对 ×4、双豪华 ×8、三豪华 ×12）
 */
export function evaluateSevenPairsBase(
  counts: readonly number[],
  melds: readonly Meld[]
): { pattern: PatternKey; multiplier: number } | null {
  if (melds.length !== 0) return null;
  if (sumCounts(counts) !== 14) return null;

  let quadCount = 0;
  for (let i = 0; i < TOTAL_TILE_KINDS; i++) {
    const c = counts[i] ?? 0;
    if (c === 0) continue;
    if (c === 2) continue;
    if (c === 4) {
      quadCount++;
      continue;
    }
    return null;
  }

  if (quadCount === 0) return { pattern: 'seven_pairs', multiplier: 2 };
  if (quadCount === 1) return { pattern: 'luxury_seven_pairs', multiplier: 4 };
  if (quadCount === 2) return { pattern: 'double_luxury_seven_pairs', multiplier: 8 };
  return { pattern: 'triple_luxury_seven_pairs', multiplier: 12 };
}

/**
 * 清一色判定：所有手牌与副露均属于同一花色数牌（不含字牌）
 */
export function isPureSuit(
  counts: readonly number[],
  melds: readonly Meld[]
): boolean {
  let suitIndex: number | null = null;

  for (let i = 0; i < TOTAL_TILE_KINDS; i++) {
    if ((counts[i] ?? 0) > 0) {
      const s = getTileSuitIndex(i);
      if (s === 3) return false;
      if (suitIndex === null) suitIndex = s;
      else if (suitIndex !== s) return false;
    }
  }

  for (const m of melds) {
    const s = getTileSuitIndex(m.kind);
    if (s === 3) return false;
    if (suitIndex === null) suitIndex = s;
    else if (suitIndex !== s) return false;
  }

  return suitIndex !== null;
}

/**
 * 一条龙判定：同一花色 1-9 全部齐全（手牌中组成 123+456+789 三副顺子），
 * 且其余手牌与副露可构成 1 副面子 + 1 对将
 */
export function hasPureStraight(
  counts: readonly number[],
  melds: readonly Meld[]
): boolean {
  if (melds.length > 1) return false;
  const neededRemainingMelds = 4 - melds.length - 3;
  if (neededRemainingMelds < 0) return false;

  for (let suit = 0; suit < 3; suit++) {
    const base = suit * 9;
    let hasAllNine = true;
    for (let r = 0; r < 9; r++) {
      if ((counts[base + r] ?? 0) < 1) {
        hasAllNine = false;
        break;
      }
    }
    if (!hasAllNine) continue;

    const rest = cloneCounts(counts);
    for (let r = 0; r < 9; r++) {
      rest[base + r]! -= 1;
    }
    if (canFormStandardMeldsAndPair(rest, neededRemainingMelds)) {
      return true;
    }
  }

  return false;
}

/**
 * 仅检查是否满足结构成胡（不考虑扣点门槛）
 */
export function isStructuralWin(
  counts14: readonly number[],
  melds: readonly Meld[]
): boolean {
  const neededMelds = 4 - melds.length;
  if (neededMelds < 0) return false;
  if (isThirteenOrphans(counts14, melds)) return true;
  if (evaluateSevenPairsBase(counts14, melds) !== null) return true;
  return canFormStandardMeldsAndPair(counts14, neededMelds);
}

/**
 * 按本房总倍数或总加点选择胡法。同分沿用候选顺序，缺省沿用翻倍制。
 */
export function evaluateWin(
  counts14: readonly number[],
  melds: readonly Meld[],
  winTile: TileKind,
  isSelfDraw: boolean,
  rules?: Pick<MatchRulesConfig, 'scoringMode' | 'additiveBonuses'>
): WinEvaluation | null {
  const allowedByPoints = isSelfDraw
    ? canWinBySelfDraw(winTile)
    : canWinByDiscard(winTile);
  if (!allowedByPoints) return null;

  const candidates: Array<{ patterns: PatternKey[]; multiplier: number }> = [];

  if (isThirteenOrphans(counts14, melds)) {
    candidates.push({
      patterns: ['thirteen_orphans'],
      multiplier: 4,
    });
  }

  const pureSuit = isPureSuit(counts14, melds);

  const sevenPairs = evaluateSevenPairsBase(counts14, melds);
  if (sevenPairs !== null) {
    const patterns: PatternKey[] = [sevenPairs.pattern];
    let multiplier = sevenPairs.multiplier;
    if (pureSuit) {
      patterns.push('pure_suit');
      multiplier *= 2;
    }
    candidates.push({ patterns, multiplier });
  }

  const neededMelds = 4 - melds.length;
  if (neededMelds >= 0 && canFormStandardMeldsAndPair(counts14, neededMelds)) {
    const straight = hasPureStraight(counts14, melds);
    const patterns: PatternKey[] = [];
    let multiplier = 1;
    if (pureSuit) {
      patterns.push('pure_suit');
      multiplier *= 2;
    }
    if (straight) {
      patterns.push('pure_straight');
      multiplier *= 2;
    }
    if (patterns.length === 0) {
      patterns.push('ping_hu');
    }
    candidates.push({ patterns, multiplier });
  }

  if (candidates.length === 0) return null;

  const value = (candidate: (typeof candidates)[number]) =>
    rules?.scoringMode === 'additive'
      ? calculateAdditiveBonusPoints(candidate.patterns, rules.additiveBonuses)
      : candidate.multiplier;
  const best = candidates.reduce((a, b) => value(b) > value(a) ? b : a);

  return {
    patterns: best.patterns,
    multiplier: best.multiplier,
    winTile,
    tilePoints: getTilePoints(winTile),
    isSelfDraw,
  };
}

/**
 * 分析当前 13 张等效手牌（手牌 + 副露面子数*3 = 13）的听牌情况
 * 若传入 visibleRemaining，则要求至少有一张 >= 6 点的听口在桌面可见视角仍有余张（> 0）才允许报听。
 */
export function getTingAnalysis(
  counts13: readonly number[],
  melds: readonly Meld[],
  visibleRemaining?: readonly number[]
): TingAnalysis {
  const structuralWaits: TileKind[] = [];
  const selfDrawWaits: TileKind[] = [];
  const discardWaits: TileKind[] = [];

  const meldTileCounts = getMeldCountMap(melds);
  const work = cloneCounts(counts13);

  for (let kind = 0; kind < TOTAL_TILE_KINDS; kind++) {
    const usedBySelf = (work[kind] ?? 0) + (meldTileCounts[kind] ?? 0);
    if (usedBySelf >= 4) continue;

    work[kind] = (work[kind] ?? 0) + 1;
    if (isStructuralWin(work, melds)) {
      structuralWaits.push(kind);
      if (canWinBySelfDraw(kind)) {
        selfDrawWaits.push(kind);
      }
      if (canWinByDiscard(kind)) {
        discardWaits.push(kind);
      }
    }
    work[kind]! -= 1;
  }

  const canDeclareTing = visibleRemaining
    ? discardWaits.some((kind) => (visibleRemaining[kind] ?? 0) > 0)
    : discardWaits.length > 0;

  return {
    structuralWaits,
    selfDrawWaits,
    discardWaits,
    canDeclareTing,
  };
}

/**
 * 枚举 14 张等效手牌中所有打出一张后可报听的方案
 */
export function getTingDiscardOptions(
  counts14: readonly number[],
  melds: readonly Meld[],
  visibleRemaining?: readonly number[]
): TingDiscardOption[] {
  const options: TingDiscardOption[] = [];
  const work = cloneCounts(counts14);

  for (let kind = 0; kind < TOTAL_TILE_KINDS; kind++) {
    if ((work[kind] ?? 0) <= 0) continue;
    work[kind]! -= 1;
    const analysis = getTingAnalysis(work, melds, visibleRemaining);
    if (analysis.canDeclareTing) {
      options.push({
        discardKind: kind,
        analysis,
      });
    }
    work[kind]! += 1;
  }

  return options;
}

export interface KongAfterTingCheckResult {
  allowed: boolean;
  nextAnalysis?: TingAnalysis;
}

/**
 * 报听后杠的严格子集校验：
 * 1. 杠后仍能维持听牌；
 * 2. 新的结构听口集合必须被包含在原听口集合内 (new_waits ⊆ old_waits)；
 * 3. 新听口中至少仍有一张 >= 6 点的有效胡口 (canDeclareTing === true)。
 *
 * 注：
 * - exposed_kong：传当前 13 张等效手牌 counts；
 * - concealed_kong / added_kong：传摸牌后的 14 张等效手牌 counts，且 kongKind 必须等于刚摸到的牌 drawnKind。
 */
export function canKongAfterTing(params: {
  counts: readonly number[];
  melds: readonly Meld[];
  oldAnalysis: TingAnalysis;
  kongType: Extract<MeldType, 'exposed_kong' | 'concealed_kong' | 'added_kong'>;
  kongKind: TileKind;
  drawnKind?: TileKind;
  visibleRemaining?: readonly number[];
}): KongAfterTingCheckResult {
  const { counts, melds, oldAnalysis, kongType, kongKind, drawnKind, visibleRemaining } = params;
  const newCounts = cloneCounts(counts);
  const newMelds = melds.map((m) => ({ ...m, tileIds: [...m.tileIds] }));

  if (kongType === 'exposed_kong') {
    if ((newCounts[kongKind] ?? 0) < 3) return { allowed: false };
    newCounts[kongKind]! -= 3;
    newMelds.push({
      type: 'exposed_kong',
      kind: kongKind,
      tileIds: [],
      fromSeat: null,
    });
  } else if (kongType === 'concealed_kong') {
    if (drawnKind !== undefined && kongKind !== drawnKind) {
      return { allowed: false };
    }
    if ((newCounts[kongKind] ?? 0) < 4) return { allowed: false };
    newCounts[kongKind]! -= 4;
    newMelds.push({
      type: 'concealed_kong',
      kind: kongKind,
      tileIds: [],
      fromSeat: null,
    });
  } else {
    if (drawnKind !== undefined && kongKind !== drawnKind) {
      return { allowed: false };
    }
    const pongIndex = newMelds.findIndex(
      (m) => m.type === 'pong' && m.kind === kongKind
    );
    if (pongIndex === -1 || (newCounts[kongKind] ?? 0) < 1) {
      return { allowed: false };
    }
    newCounts[kongKind]! -= 1;
    newMelds[pongIndex] = {
      ...newMelds[pongIndex]!,
      type: 'added_kong',
    };
  }

  const nextAnalysis = getTingAnalysis(newCounts, newMelds, visibleRemaining);
  if (!nextAnalysis.canDeclareTing || nextAnalysis.structuralWaits.length === 0) {
    return { allowed: false };
  }

  const oldWaitSet = new Set(oldAnalysis.structuralWaits);
  for (const w of nextAnalysis.structuralWaits) {
    if (!oldWaitSet.has(w)) {
      return { allowed: false };
    }
  }

  return {
    allowed: true,
    nextAnalysis,
  };
}

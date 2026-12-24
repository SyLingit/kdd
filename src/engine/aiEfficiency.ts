import { estimateShanten } from './aiBaseline.ts';
import { getTingAnalysis } from './rules.ts';
import { getTilePoints, TOTAL_TILE_KINDS } from './tiles.ts';
import type { Meld, TileKind, TingAnalysis } from './types.ts';
import type { AiView } from './aiView.ts';

type Availability = Pick<AiView, 'ruleRemaining' | 'strategyRemaining'>;

export interface Progress {
  shanten: number;
  /** 结构零向听但还不能扣牌时，至少再需一次摸打。 */
  steps: number;
  improving: number;
  weightedDraws: number;
  tingDraws: TileKind[];
  tingCopies: number;
  liveTingCopies: number;
}

// 进阶只需确认存在活口，高手对重点进张比较所有扣法的收益。评分时 counts 已移除扣牌。
export function bestTingAfterDraw(
  counts: number[], melds: readonly Meld[], rules: readonly number[],
  score: (waits: TingAnalysis) => number, limit = Infinity
): number {
  let result = 0;
  for (let drop = 0; drop < TOTAL_TILE_KINDS; drop++) {
    if (!counts[drop]) continue;
    counts[drop]!--;
    // 扣出的牌已从余张剔除。结构筛选只省去不可能成听的拆牌。
    if (estimateShanten(counts, melds.length) === 0) {
      const waits = getTingAnalysis(counts, melds, rules);
      if (waits.canDeclareTing) result = Math.max(result, score(waits));
    }
    counts[drop]!++;
    if (result >= limit) break;
  }
  return result;
}

/** 出牌后的 13 张等效手牌。规则判断与进张机会使用不同的余张。 */
export function analyzeProgress(
  hand: readonly number[], melds: readonly Meld[], view: Availability, checkNextTing = true
): Progress {
  const counts = hand.slice();
  const shanten = estimateShanten(counts, melds.length);
  const rules = view.ruleRemaining.slice();
  const tingDraws: number[] = [];
  let tingCopies = 0, liveTingCopies = 0, improving = 0, weightedDraws = 0;
  for (let k = 0; k < TOTAL_TILE_KINDS; k++) {
    const copies = view.strategyRemaining[k]!;
    if (copies <= 0) continue;
    counts[k]!++;
    const after = estimateShanten(counts, melds.length);
    if (after < shanten) {
      improving += copies;
      const points = getTilePoints(k);
      weightedDraws += copies * (points >= 6 ? 1.15 : points >= 3 ? 1 : 0.8);
    }
    if (checkNextTing && shanten <= 1 && after <= 0) {
      // 0 不可报听，1 仅规则允许，2 还有可接炮的未知牌。
      rules[k]!--;
      const status = bestTingAfterDraw(counts, melds, rules, waits =>
        waits.discardWaits.some(w => view.strategyRemaining[w]! > Number(w === k)) ? 2 : 1, 2);
      rules[k]!++;
      if (status) {
        tingDraws.push(k);
        tingCopies += copies;
        if (status === 2) liveTingCopies += copies;
      }
    }
    counts[k]!--;
  }
  // 只用在本手不能立即报听的分支。不把普通牌型零向听误判为已能听。
  const steps = checkNextTing && shanten <= 1 ? (tingCopies ? 1 : 2) : Math.max(1, shanten);
  return { shanten, steps, improving, weightedDraws, tingDraws, tingCopies, liveTingCopies };
}

import type { RankedChoice } from './aiAdvanced.ts';
import { bestTingAfterDraw } from './aiEfficiency.ts';
import { valueWaits } from './aiValue.ts';
import type { AiView } from './aiView.ts';
import type { Meld } from './types.ts';

/** 单张最多有三条成顺路径。已有搭子无需再摸，缺张按未知余张折算。
 * 各路径可能共用牌，只衡量组牌余地，不表示成牌概率。 */
export function shapeBonus(kind: number, hand: readonly number[], remaining: readonly number[], steps: number) {
  if (hand[kind] !== 1) return 0;
  let paths = 0;
  if (kind < 27) {
    const base = kind - kind % 9;
    for (let start = Math.max(base, kind - 2); start <= Math.min(kind, base + 6); start++) {
      let weight = 1;
      for (let k = start; k < start + 3; k++) {
        if (k !== kind && !hand[k]) weight *= remaining[k]! / 4;
      }
      paths += weight;
    }
  }
  // 字牌只能靠同张成对。三张都未知时给留对子的机会，避免过早打出生张。
  const isolation = kind >= 27 ? (remaining[kind] === 3 ? 7 : 10) : Math.max(0, 9 - 3.5 * paths);
  return isolation * (steps > 1 ? 1 : 0.12);
}

/**
 * 一种进张只算一次，取摸到以后可选的最佳合法听口。只修改本次计算的副本。
 * 当前舍出的牌已计入已知牌，不重复扣减。新摸牌须从两份余张中各减一。
 */
export function nextWaitValue(
  hand: readonly number[], melds: readonly Meld[], draws: readonly number[], view: AiView
) {
  const counts = hand.slice();
  const ruleRemaining = view.ruleRemaining.slice();
  const strategyRemaining = view.strategyRemaining.slice();
  const next = { ...view, ruleRemaining, strategyRemaining };
  let total = 0, copies = 0;
  for (const draw of draws) {
    const available = strategyRemaining[draw]!;
    if (!available) continue;
    counts[draw]!++;
    ruleRemaining[draw]!--;
    strategyRemaining[draw]!--;
    const best = bestTingAfterDraw(counts, melds, ruleRemaining,
      waits => valueWaits(counts, melds, waits, next).score);
    strategyRemaining[draw]!++;
    ruleRemaining[draw]!++;
    counts[draw]!--;
    copies += available;
    total += available * best;
  }
  return copies ? total / copies : 0;
}

const MAX_PATH_BONUS = 18;

/** 进阶分已包含进听张数。高手另看进听后能胡多少、值多少，少量进张降低权重。 */
export function priceNextWait(c: RankedChoice, hand: number[], melds: Meld[], view: AiView) {
  if (!c.tingDraws?.length) return;
  c.nextWaitValue = nextWaitValue(hand, melds, c.tingDraws, view);
  c.pathBonus = Math.min(MAX_PATH_BONUS, c.nextWaitValue * Math.min(1, c.tingCopies! / 10));
  c.score += c.pathBonus;
}

/** 只扩展有希望改变排序的前三个候选。所有其他舍牌仍参加最终排序。 */
export function refineDiscards(choices: RankedChoice[], hand: number[], melds: Meld[], view: AiView) {
  if (view.normalDraws < 4) return;
  const best = Math.max(...choices.map(c => c.score));
  const close = choices.filter(c => c.tingDraws?.length && c.score >= best - MAX_PATH_BONUS)
    .sort((a, b) => b.score - a.score).slice(0, 3);
  for (const c of close) {
    hand[c.kind]!--;
    priceNextWait(c, hand, melds, view);
    hand[c.kind]!++;
  }
}

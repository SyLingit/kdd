import type { AiView } from './aiView.ts';
import { evaluateWin } from './rules.ts';
import { calculateAdditiveBonusPoints, calculateHuSettlement } from './scoring.ts';
import { getTilePoints, getTileSuitIndex, THIRTEEN_ORPHAN_KINDS } from './tiles.ts';
import type { Meld, PatternKey, TingAnalysis } from './types.ts';

/** 枚举每种可能的胡牌结算。机会权重只用来排序，不能当成实际概率或净分。 */
export function valueWaits(
  hand: readonly number[], melds: readonly Meld[], waits: TingAnalysis, view: AiView,
  useRoomRules = true
) {
  const work = hand.slice();
  const { seat, dealerSeat, rules, strategyRemaining } = view;
  let score = 0, liveCopies = 0, ronCopies = 0, specialScore = 0;
  for (const kind of waits.selfDrawWaits) {
    const copies = strategyRemaining[kind]!;
    if (!copies) continue;
    work[kind]!++;
    // 门槛由听口分析确定。相同牌种的牌型、庄家及房规不随自摸或接炮改变。
    const win = evaluateWin(work, melds, kind, true, rules);
    work[kind]!--;
    if (!win) continue;
    const canRon = waits.discardWaits.includes(kind);
    const selfGain = useRoomRules ? calculateHuSettlement({
      winnerSeat: seat, dealerSeat, winTile: kind, multiplier: win.multiplier,
      patterns: win.patterns, isSelfDraw: true, discardSeat: null, discarderWasTing: false,
      scoringMode: rules.scoringMode, additiveBonuses: rules.additiveBonuses,
    }).deltas[seat] : 6 * getTilePoints(kind);
    liveCopies += copies;
    if (canRon) ronCopies += copies;
    // 自摸收益为同牌接炮的两倍，另外三席均可能放铳。合并为一个权重，余张只计一次。
    const opportunities = canRon ? 1 + 3 * 0.5 : 1;
    const value = copies * opportunities * Math.pow(selfGain / 48, 0.8);
    score += value;
    if (win.multiplier > 1) specialScore += value;
  }
  const valuePerHit = score / Math.max(1, liveCopies + 1.5 * ronCopies);
  return { score, liveCopies, ronCopies, specialScore, valuePerHit };
}

function premium(view: AiView, pattern: PatternKey, room: boolean) {
  if (room && view.rules.scoringMode === 'additive') {
    const bonus = calculateAdditiveBonusPoints([pattern], view.rules.additiveBonuses);
    return Math.sqrt(bonus / 12);
  }
  return pattern === 'thirteen_orphans' || pattern === 'luxury_seven_pairs' ? 1.65 : 1;
}

/** 先保留有余张、尚能完成的路线，最终是否成牌由规则引擎判定。 */
export function routeValue(
  counts: readonly number[], melds: readonly Meld[], view: AiView, room = true
) {
  const remaining = view.strategyRemaining;
  let straight = 0, flush = 0, pairs = 0, orphans = 0;
  for (let suit = 0; suit < 3; suit++) {
    let coverage = 0, suited = 0, missingLive = true, supply = 0;
    for (let k = suit * 9; k < suit * 9 + 9; k++) {
      const n = counts[k]!;
      if (n) coverage++;
      else if (!remaining[k]) missingLive = false;
      suited += n;
      supply += remaining[k]!;
    }
    if (coverage >= 6 && melds.length <= 1 && missingLive) {
      straight = Math.max(straight, (coverage - 5) * 7 * premium(view, 'pure_straight', room));
    }
    if (melds.every(m => getTileSuitIndex(m.kind) === suit)) {
      const total = suited + 3 * melds.length;
      if (total >= 9 && total + supply >= 14) {
        flush = Math.max(flush, (total - 8) * 7 * premium(view, 'pure_suit', room));
      }
    }
  }
  if (!melds.length) {
    let made = 0, liveSingles = 0, quad = false;
    for (let k = 0; k < counts.length; k++) {
      const n = counts[k]!;
      made += Math.floor(n / 2);
      if (n % 2 && remaining[k]) liveSingles++;
      if (n === 4) quad = true;
    }
    if (made >= 4 && made + liveSingles >= 7) {
      pairs = (made - 3) * 10 * premium(view, quad ? 'luxury_seven_pairs' : 'seven_pairs', room);
    }
    let unique = 0, pair = false, available = true;
    for (const k of THIRTEEN_ORPHAN_KINDS) {
      if (counts[k]) unique++;
      else if (!remaining[k]) available = false;
      if (counts[k]! >= 2) pair = true;
    }
    if (available && unique >= 9) {
      orphans = (unique - 8 + Number(pair)) * 9 * premium(view, 'thirteen_orphans', room);
    }
  }
  // 七对与一条龙互斥。末盘逐步放弃远期奖励。
  const potential = Math.max(orphans, flush + Math.max(pairs, straight));
  return { straight, flush, pairs, orphans, score: potential * Math.min(1, view.normalDraws / 22) };
}

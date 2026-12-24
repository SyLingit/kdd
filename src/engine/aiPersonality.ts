import type { RankedChoice } from './aiAdvanced.ts';
import type { AiPersonalityId } from './aiBaseline.ts';

interface Situation {
  personality: AiPersonalityId;
  threats: number;
  normalDraws: number;
  kongLoss: number;
}

// 听口宽度和单次胡牌的收益分开比较，窄听的大牌也可能值得选。
// 杠另有补摸和结算，不能拿杠前的普通进张直接淘汰它。
function dominates(a: RankedChoice, b: RankedChoice) {
  if (a.kongGain !== undefined || b.kongGain !== undefined || a.steps !== b.steps) return false;
  const risk = (a.dangerPenalty ?? 0) - (b.dangerPenalty ?? 0);
  if (risk > 0) return false;
  if ((a.nextWaitValue ?? 0) < (b.nextWaitValue ?? 0)) return false;
  if (a.steps === 0) {
    const live = a.liveCopies! - b.liveCopies!;
    const ron = a.ronCopies! - b.ronCopies!;
    const gain = a.valuePerHit! - b.valuePerHit!;
    return live >= 0 && ron >= 0 && gain >= 0 && (live > 0 || ron > 0 || gain > 0 || risk < 0);
  }
  // 碰后必打一张且失去门清，沿用共同策略的开门成本。
  const route = a.routeBonus! - b.routeBonus! - (a.openCost ?? 0) + (b.openCost ?? 0);
  const speed = a.weightedDraws! - b.weightedDraws!;
  const ting = a.tingCopies! - b.tingCopies!;
  const live = a.liveTingCopies! - b.liveTingCopies!;
  return route >= 0 && speed >= 0 && ting >= 0 && live >= 0 &&
    (route > 0 || speed > 0 || ting > 0 || live > 0 || risk < 0);
}

function styleDelta(c: RankedChoice, before: RankedChoice | undefined, s: Situation) {
  const { threats, normalDraws, kongLoss } = s;
  // 被碰不等于点炮。老左只略微加重潜在点杠，白掌柜按必打牌的放铳风险收手。
  const risk = c.ronRisk ?? 0;
  const route = c.routeBonus ?? 0;
  const live = c.liveTingCopies ?? 0;
  const urgent = threats > 1 || normalDraws <= 18 || kongLoss >= 30;
  switch (s.personality) {
    case 'conservative': {
      // 老左在多家听、临近荒庄或可能退杠时更看重安全。可扣牌时风险为零。
      if (c.action === 'pong' && c.steps === 0 && threats && c.ronCopies) {
        return Math.min(24, 6 * threats + kongLoss / 4);
      }
      const pressure = (urgent ? 0.85 : 0.45) + (c.steps! > 1 ? 0.2 : 0);
      const close = !urgent && live >= 8;
      return -(risk * pressure * (close ? 0.35 : 1) + 0.2 * (c.kongCost ?? 0));
    }
    case 'big_hand': {
      // 玉兰只奖励有实际收益的听口。未听路线沿用牌型可行性和房规估值。
      if (c.steps === 0) return 0.23 * (c.specialScore ?? 0);
      if (normalDraws <= 14) return -0.75 * route;
      const time = Math.min(1, (normalDraws - 14) / 24);
      return Math.min(42, route * 0.95) * time / (1 + threats);
    }
    case 'aggressive': {
      // 白掌柜偏爱能接炮的宽听。短进张、危险必打和被抢杠都不给抢碰奖励。
      if (c.steps === 0) {
        const width = c.liveCopies! + 1.5 * c.ronCopies!;
        const immediate = c.action === 'pong' && c.liveCopies! >= 3 && c.ronCopies! > 0;
        return 0.38 * width + (immediate ? 20 : 0);
      }
      // 有人听后，明打回到共同攻防权重。碰后舍牌的预选也遵循这个条件。
      if (threats && c.action === 'discard') return 0;
      const delta = Math.min(20, live * 1.2 + c.weightedDraws! * 0.24) - 0.45 * route;
      if (c.action === 'added_kong' && risk > 0) return Math.min(0, delta);
      if (before && (c.action === 'pong' || c.action === 'exposed_kong')) {
        if (risk > 8 || c.afterDraws === 0) return Math.min(0, delta);
        const faster = c.steps! < before.steps! || (c.steps === before.steps &&
          (live >= before.liveTingCopies! + 2 || c.weightedDraws! >= before.weightedDraws! + 4));
        if (faster) return delta + 8;
      }
      return delta;
    }
    case 'balanced': return 0;
  }
}

/** 碰后预选舍牌和真正轮到出牌使用同一排序。再次比较碰和过时只调整一次。 */
export function rankChoices(choices: RankedChoice[], situation: Situation) {
  if (situation.personality !== 'balanced' && choices.length > 1) {
    const before = choices.find(c => c.action === 'pass');
    choices = choices.filter(c => !choices.some(other => other !== c && dominates(other, c)));
    for (const c of choices) {
      const delta = styleDelta(c, before, situation);
      c.score += delta;
      c.styleDelta = delta;
    }
  }
  return choices.sort((a, b) => b.score - a.score);
}

/** 先按实际出牌逻辑选出碰后的舍牌，动作之间比较时只带入基础分。 */
export function bestAfterPong(choices: RankedChoice[], situation: Situation) {
  const { styleDelta = 0, ...best } = rankChoices(choices, situation)[0]!;
  return { ...best, score: best.score - styleDelta };
}

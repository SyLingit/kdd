import { evaluateBaselineClaim, evaluateBaselineTurn, type AiCandidate, type AiPersonalityId } from './aiBaseline.ts';
import { analyzeProgress } from './aiEfficiency.ts';
import { casualClaim, type AiDifficulty } from './aiDifficulty.ts';
import { priceNextWait, refineDiscards, shapeBonus } from './aiExpert.ts';
import { bestAfterPong, rankChoices } from './aiPersonality.ts';
import { casualDanger, claimRisk, discardDanger, kongExposure } from './aiRisk.ts';
import { routeValue, valueWaits } from './aiValue.ts';
import type { AiView } from './aiView.ts';
import { getTingAnalysis, getTingDiscardOptions } from './rules.ts';
import { calculateKongSettlement } from './scoring.ts';
import { countTiles, getTilePoints, tileKindOf } from './tiles.ts';
import type { ClaimDecision, Meld, TingDiscardOption, TurnAction } from './types.ts';

/** 这些开关用于逐项对照，和玩家选择的难度无关。 */
export const experiments = {
  efficiency: { routes: false, defense: false, melds: false, room: false },
  routes:     { routes: true,  defense: false, melds: false, room: false },
  defense:    { routes: true,  defense: true,  melds: false, room: false },
  melds:      { routes: true,  defense: true,  melds: true,  room: false },
  advanced:   { routes: true,  defense: true,  melds: true,  room: true },
  personalized: { routes: true, defense: true, melds: true, room: true },
};
export type Experiment = keyof typeof experiments;

export interface RankedChoice extends AiCandidate {
  action?: 'discard' | 'pong' | 'pass' | 'added_kong' | 'exposed_kong' | 'concealed_kong' | 'ting_auto_pass';
  steps?: number;
  tingDraws?: number[];
  tingCopies?: number;
  liveTingCopies?: number;
  nextWaitValue?: number;
  pathBonus?: number;
  liveCopies?: number;
  ronCopies?: number;
  specialScore?: number;
  valuePerHit?: number;
  styleDelta?: number;
  openCost?: number;
  routeBonus?: number;
  reserveBonus?: number;
  isolationBonus?: number;
  /** 总危险分用于舍牌排序，性格权重分别看点炮、碰、点明杠。 */
  ronRisk?: number;
  pongCost?: number;
  kongCost?: number;
  endCost?: number;
  kongLoss?: number;
  kongGain?: number;
  afterDraws?: number;
  afterPongDiscard?: number;
}

type Context = ReturnType<typeof context>;

function context(view: AiView, strategy: Experiment, role: AiPersonalityId, difficulty?: AiDifficulty) {
  const casual = difficulty === 'casual';
  const expert = difficulty === 'expert';
  const features = casual ? { ...experiments[strategy], room: false } : experiments[strategy];
  const threats = view.players.filter(p => p.seat !== view.seat && p.isTing).length;
  const exposure = casual ? { loss: 0, pending: 0 } : kongExposure(view);
  const personality = strategy === 'personalized' ? role : 'balanced';
  const situation = { personality, threats, normalDraws: view.normalDraws, kongLoss: exposure.loss };
  // 阶段 B 的分项实验保持固定权重，进阶和高手按牌局进度估值。
  const advanced = difficulty === 'advanced';
  return { view, features, threat: threats > 0, exposure, situation, casual, advanced, expert };
}

function danger(kind: number, steps: number, ctx: Context) {
  if (!ctx.features.defense || !ctx.threat) return 0;
  if (ctx.casual) return casualDanger(kind, ctx.view);
  return discardDanger(kind, steps, ctx.view, ctx.view.self.isTing ? 0 : ctx.exposure.loss, ctx.expert);
}

// 进度、牌型和风险都转换到同一套排序分。实际结算分仅作估值输入。
function progressScore(counts: number[], melds: Meld[], ctx: Context) {
  const { view, features } = ctx;
  const progress = analyzeProgress(counts, melds, view, !ctx.casual);
  const route = features.routes ? routeValue(counts, melds, view, features.room).score : 0;
  const routeBonus = ctx.casual ? route * 0.4 : route;
  const { steps, tingCopies, liveTingCopies, weightedDraws } = progress;
  const speed = !ctx.casual && steps === 1
    ? 3 * liveTingCopies + tingCopies + 0.2 * weightedDraws
    : weightedDraws * 1.65;
  return { ...progress, routeBonus, score: -125 * steps + Math.min(108, speed) + routeBonus };
}

function compareDiscards(
  counts: number[], melds: Meld[], options: TingDiscardOption[], ctx: Context
): RankedChoice[] {
  const { view, features, exposure } = ctx;
  const ranked: RankedChoice[] = [];
  if (options.length) {
    // 所有可扣方案都要比较。扣牌不会引发碰、杠、胡。
    for (const { discardKind: kind, analysis } of options) {
      counts[kind]!--;
      const waits = valueWaits(counts, melds, analysis, view, features.room);
      counts[kind]!++;
      ranked.push({ action: 'discard', kind, ...waits, steps: 0,
        selfDrawWaits: analysis.selfDrawWaits, discardWaits: analysis.discardWaits });
    }
  } else {
    // 无人报听时，牌效接近才倾向先处理单张高点牌，留低点牌应对后续报听。
    const reserve = ctx.expert && !ctx.threat;
    const lowCopies = reserve ? counts.reduce((n, c, k) => n + (getTilePoints(k) < 6 ? c : 0), 0) : 0;
    for (let kind = 0; kind < counts.length; kind++) {
      if (!counts[kind]) continue;
      counts[kind]!--;
      const progress = progressScore(counts, melds, ctx);
      counts[kind]!++;
      const points = getTilePoints(kind);
      // 快听但可进活口的张数少时，不轻易冒一包三的风险。
      const pushCost = ctx.expert && progress.steps === 1
        ? (progress.liveTingCopies <= 5 ? 1.85 : 1.3) : 1;
      const ronRisk = danger(kind, progress.steps, ctx) * pushCost;
      const { pongCost, kongCost } = features.defense && !ctx.casual
        ? claimRisk(kind, view, ctx.advanced || ctx.expert) : { pongCost: 0, kongCost: 0 };
      const dangerPenalty = ronRisk + pongCost + kongCost;
      const preference = points <= 2 ? 3 : points <= 5 ? 1 : 0;
      const reserveBonus = reserve && points >= 6 && counts[kind] === 1 &&
        (progress.steps > 1 || lowCopies <= 2) ? (kind >= 27 ? 8 : 6) : 0;
      const looseHonor = !ctx.threat && counts[kind] === 1 && kind >= 27 && progress.steps > 1;
      const isolationBonus = ctx.expert ? shapeBonus(kind, counts, view.strategyRemaining, progress.steps)
        : ctx.advanced && looseHonor ? 5 : 0;
      ranked.push({ action: 'discard', kind, ...progress, dangerPenalty, kongLoss: exposure.loss,
        ronRisk, pongCost, kongCost, reserveBonus, isolationBonus,
        score: progress.score + preference - dangerPenalty + reserveBonus + isolationBonus });
    }
    if (ctx.expert) refineDiscards(ranked, counts, melds, view);
  }
  return ranked;
}

type Kong = 'exposed_kong' | 'added_kong' | 'concealed_kong';

// 把杠的增量换算成听口评分。直接报听、碰听和听后杠均沿用原始听口价值。
const POINTS_PER_WAIT_UNIT = 8;

export function normalDrawsAfterKong(normalDraws: number, tailDraws: number) {
  return Math.max(0, normalDraws - (tailDraws % 2 === 0 ? 2 : 0));
}

function kongChoice(
  type: Kong, kind: number, hand: number[], ctx: Context
): RankedChoice {
  const { view, exposure, features } = ctx;
  const { self, seat, claim, normalDraws, tailDraws } = view;
  const after = hand.slice();
  after[kind]! -= type === 'added_kong' ? 1 : type === 'concealed_kong' ? 4 : 3;
  const from = type === 'exposed_kong' ? claim!.discarderSeat : null;
  const melds: Meld[] = type === 'added_kong'
    ? self.melds.map(m => m.type === 'pong' && m.kind === kind ? { ...m, type } : m)
    : [...self.melds, { type, kind, fromSeat: from, tileIds: [] }];
  const afterDraws = normalDrawsAfterKong(normalDraws, tailDraws);
  const kongGain = calculateKongSettlement(seat, kind, type, from).deltas[seat];
  // 荒庄时暂计杠分全部取消。即使下次正常摸牌前会荒庄，本次补摸仍可自胡。
  const survival = afterDraws === 0 ? 0 : Math.min(1, 0.35 + afterDraws / 20);
  const bonus = (features.room ? kongGain * 1.9 : 22) * survival;
  const endCost = !afterDraws && normalDraws ? Math.max(0, exposure.pending) : 0;
  if (self.isTing) {
    // 这里只接收引擎已核准的杠，保留听后杠子集校验的唯一入口。
    const waits = getTingAnalysis(after, melds, view.ruleRemaining);
    const value = valueWaits(after, melds, waits, view, features.room);
    const replacement = value.liveCopies * 1.5;
    const robbery = type === 'added_kong' ? danger(kind, 0, ctx) : 0;
    // 听后只在听口之间比较。将额外收益与风险折算到听口评分的尺度。
    return { action: type, kind, kongGain, afterDraws, ...value, steps: 0, endCost,
      ronRisk: robbery / POINTS_PER_WAIT_UNIT, dangerPenalty: robbery / POINTS_PER_WAIT_UNIT,
      score: value.score + (replacement + bonus - robbery - endCost) / POINTS_PER_WAIT_UNIT };
  }
  const progress = progressScore(after, melds, ctx);
  const robbery = type === 'added_kong' ? danger(kind, progress.steps, ctx) : 0;
  const choice: RankedChoice = { action: type, kind, kongGain, afterDraws, ...progress,
    endCost, ronRisk: robbery, dangerPenalty: robbery,
    score: progress.score + bonus + (afterDraws ? 8 : -10) - robbery - endCost };
  if (ctx.expert && afterDraws > 0) priceNextWait(choice, after, melds, view);
  return choice;
}

function lockedValue(view: AiView, hand: number[], room: boolean) {
  const original = hand.slice();
  if (!view.claim && view.self.drawnTileId !== null) original[tileKindOf(view.self.drawnTileId)]!--;
  const value = valueWaits(original, view.self.melds, view.self.tingAnalysis!, view, room);
  return { ...value, steps: 0 };
}

export function advancedTurn(
  view: AiView, strategy: Experiment, log?: RankedChoice[], role: AiPersonalityId = 'balanced',
  difficulty?: AiDifficulty
): TurnAction {
  const { legal, self } = view;
  if (legal.canSelfDrawHu) return { type: 'self_draw_hu' };
  const hasKong = legal.canAddedKongKinds.length + legal.canConcealedKongKinds.length > 0;
  if (self.isTing && !hasKong) return { type: 'ting_auto_pass' };
  const ctx = context(view, strategy, role, difficulty);
  if (hasKong && !ctx.features.melds && !legal.tingDiscardOptions.length) {
    const old = evaluateBaselineTurn(view, view.strategyRemaining);
    if (old.type !== 'discard') return old;
  }
  const counts = countTiles(self.hand);
  const ranked: RankedChoice[] = self.isTing
    ? [{ action: 'ting_auto_pass', kind: tileKindOf(self.drawnTileId!), ...lockedValue(view, counts, ctx.features.room) }]
    : compareDiscards(counts, self.melds, legal.tingDiscardOptions, ctx);
  if (ctx.features.melds && !legal.tingDiscardOptions.length) {
    for (const k of legal.canAddedKongKinds) ranked.push(kongChoice('added_kong', k, counts, ctx));
    for (const k of legal.canConcealedKongKinds) ranked.push(kongChoice('concealed_kong', k, counts, ctx));
  }
  const choices = rankChoices(ranked, ctx.situation);
  log?.push(...choices);
  const best = choices[0]!;
  if (best.action === 'ting_auto_pass') return { type: 'ting_auto_pass' };
  if (best.action === 'added_kong' || best.action === 'concealed_kong') {
    return { type: best.action, kind: best.kind };
  }
  const tileId = self.hand.find(id => tileKindOf(id) === best.kind)!;
  return legal.tingDiscardOptions.length ? { type: 'discard', tileId, declareTing: true } : { type: 'discard', tileId };
}

export function advancedClaim(
  view: AiView, strategy: Experiment, log?: RankedChoice[], role: AiPersonalityId = 'balanced',
  difficulty?: AiDifficulty
): ClaimDecision {
  const { self, claim } = view;
  if (!claim) return { type: 'pass' };
  if (claim.options.includes('hu')) return { type: 'hu' };
  if (difficulty === 'casual') return casualClaim(view, role);
  if (!experiments[strategy].melds) return evaluateBaselineClaim(view);
  const ctx = context(view, strategy, role, difficulty);
  const counts = countTiles(self.hand);
  const kind = claim.kind;
  const pass = self.isTing ? lockedValue(view, counts, ctx.features.room)
    : progressScore(counts, self.melds, ctx);
  const skip: RankedChoice = { action: 'pass', kind, ...pass };
  const untilDraw = (view.seat - claim.discarderSeat + 4) % 4;
  if (ctx.expert && view.normalDraws >= untilDraw) priceNextWait(skip, counts, self.melds, view);
  const choices: RankedChoice[] = [skip];
  if (claim.options.includes('exposed_kong')) {
    choices.push(kongChoice('exposed_kong', kind, counts, ctx));
  }
  if (claim.options.includes('pong')) {
    const melds: Meld[] = [...self.melds, { type: 'pong', kind, fromSeat: claim.discarderSeat, tileIds: [] }];
    const before = ctx.features.routes ? routeValue(counts, self.melds, view, ctx.features.room) : null;
    counts[kind]! -= 2;
    // 两张来自自己手中，一张弃牌已计入牌河，均不再扣余张。
    const legal = getTingDiscardOptions(counts, melds, view.ruleRemaining);
    const after = bestAfterPong(compareDiscards(counts, melds, legal, ctx), ctx.situation);
    const weakWait = legal.length && (after.liveCopies! <= 1 || !after.ronCopies);
    const preserve = weakWait && !ctx.threat && view.normalDraws > 28 && before
      ? Math.max(before.pairs, before.orphans) * 3 : 0;
    const openCost = 5 + preserve;
    choices.push({ ...after, action: 'pong', kind, afterPongDiscard: after.kind, openCost,
      score: after.score - openCost });
  }
  const ranked = rankChoices(choices, ctx.situation);
  log?.push(...ranked);
  const best = ranked[0]!;
  return best.action === 'exposed_kong' || best.action === 'pong' ? { type: best.action } : { type: 'pass' };
}

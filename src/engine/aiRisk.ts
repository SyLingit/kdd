import type { AiView } from './aiView.ts';
import { calculateKongSettlement, reconcileKongSettlementForBao } from './scoring.ts';
import { getTilePoints, getTileRank, getTileSuitIndex } from './tiles.ts';
import type { ScoreEvent, SeatIndex } from './types.ts';

/** 仅用公开副露和被认领的弃牌复原正常杠分，再与自己包赔的情形比较。 */
export function kongExposure(view: AiView) {
  const events: ScoreEvent[] = [];
  const net: [number, number, number, number] = [0, 0, 0, 0];
  for (const p of view.players) {
    for (const m of p.melds) {
      if (m.type === 'pong') continue;
      let payer: SeatIndex | null = null;
      if (m.type === 'exposed_kong' && view.rules.baoExposedKongBeforeTing && m.fromSeat !== null) {
        const river = view.players[m.fromSeat]!.discards;
        const claimed = river.findIndex(d => d.kind === m.kind && d.claimed);
        const ting = river.findIndex(d => d.isTingDiscard);
        if (ting < 0 || (claimed >= 0 && claimed < ting)) payer = m.fromSeat;
      }
      const { event, deltas } = calculateKongSettlement(p.seat, m.kind, m.type, m.fromSeat, payer);
      events.push(event);
      for (let i = 0; i < 4; i++) net[i]! += deltas[i]!;
    }
  }
  const bao = reconcileKongSettlementForBao(events, view.seat, net);
  return { pending: net[view.seat], loss: -bao.adjustmentDeltas[view.seat] || 0 };
}

export function claimRisk(kind: number, view: AiView, scaleByPhase = false) {
  const unknown = view.strategyRemaining[kind]!;
  const canPong = unknown >= 2 && view.players.some(p => p.seat !== view.seat && !p.isTing);
  const canKong = unknown >= 3;
  const liable = canKong && view.rules.baoExposedKongBeforeTing && !view.self.isTing;
  // 未见的三张牌未必都在同一家。早期少压制生张，临近末盘再提高包杠代价。
  const baoWeight = scaleByPhase ? (view.normalDraws > 28 ? 0.6 : 0.95) : 1.4;
  const pongCost = canPong ? 1.5 : 0;
  const kongCost = canKong ? getTilePoints(kind) * (liable ? baoWeight : 0.35) : 0;
  return { canPong, canKong, liable, pongCost, kongCost, penalty: pongCost + kongCost };
}

// 邻牌仍可能组成顺子时，最后一张高点牌也可能点炮。字牌与数牌分开看。
function shapeThreat(kind: number, remaining: readonly number[]) {
  const rank = getTileRank(kind);
  const copies = remaining[kind]!;
  let runs = 0;
  if (rank) {
    for (let offset = -2; offset <= 0; offset++) {
      if (rank + offset < 1 || rank + offset > 7) continue;
      let possible = true;
      for (let i = kind + offset; i <= kind + offset + 2; i++) {
        if (i !== kind && !remaining[i]) possible = false;
      }
      if (possible) runs++;
    }
  }
  // 已见其余三张的字牌仍可能打进十三幺。顺子通道多时逐步收窄增幅。
  if (!rank && !copies) return 0.02;
  const weight = 0.12 + 0.23 * copies + 0.3 * runs;
  return weight <= 1 ? weight : 1 + 0.35 * (weight - 1);
}

/** 平胡时放铳者承担的胡分。庄家自付或收取的每份多 5 分。 */
export function discardLiability(points: number, winner: SeatIndex, view: AiView, exposure: number) {
  if (view.self.isTing) return points + (winner === view.dealerSeat || view.seat === view.dealerSeat ? 5 : 0);
  return points * 3 + (winner === view.dealerSeat ? 15 : 5) + exposure;
}

/** 休闲只跟最近一张明打，且要在所有威胁者报听之后。 */
export function casualDanger(kind: number, view: AiView) {
  if (getTilePoints(kind) < 6) return 0;
  const last = view.lastPassed[kind];
  if (!last || last !== view.turnCount) return 30;
  for (const p of view.players) {
    if (p.seat === view.seat || !p.isTing) continue;
    const turn = p.discards.find(d => d.isTingDiscard)?.turn;
    if (!turn || turn >= last) return 30;
  }
  return 10;
}

/** 危险分是决策用的相对权重，同一张牌最多一人截胡。 */
export function discardDanger(
  kind: number, steps: number, view: AiView, exposure: number, considerFlush = false
): number {
  const points = getTilePoints(kind);
  if (points < 6) return 0;
  const shape = shapeThreat(kind, view.strategyRemaining);
  const suit = getTileSuitIndex(kind);
  const premium = view.rules.scoringMode === 'additive' ? view.rules.additiveBonuses.pureSuit / 80 : 0.35;
  let worst = 0, others = 0;
  for (const p of view.players) {
    if (!p.isTing || p.seat === view.seat) continue;
    const since = p.discards.findIndex(d => d.isTingDiscard);
    const declared = p.discards[since]?.turn;
    // 旧档只使用同一人的牌河顺序。每家报听时刻独立，真人也可以过胡。
    const passed = since >= 0 && (p.discards.some((d, i) => i > since && d.kind === kind) ||
      (declared !== undefined && view.lastPassed[kind]! > declared));
    const loss = discardLiability(points, p.seat, view, exposure) / 30;
    // 两组同色副露是清一色的线索。只提高该席同花色的风险，不能据此断定听口。
    const flush = considerFlush && suit < 3 && p.melds.length >= 2 &&
      p.melds.every(m => getTileSuitIndex(m.kind) === suit);
    const risk = shape * loss * (passed ? 0.12 : 1) * (flush ? 1 + premium : 1);
    others += Math.min(risk, worst);
    worst = Math.max(worst, risk);
  }
  // 用 700 个配对起局比较四档压力。临近报听时留出继续进攻的余地。
  const pressure = (steps > 1 ? 65 : 22) + (view.normalDraws <= 18 ? 45 : 0);
  return (worst + 0.38 * others) * pressure;
}

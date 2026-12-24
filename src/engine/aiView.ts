import { getLegalTurnActions, getRemainingTileCountsForSeat } from './game.ts';
import { getReservedWallCount } from './tiles.ts';
import type { ClaimDecision, GameState, SeatIndex, TileKind } from './types.ts';

interface AiClaim {
  kind: TileKind;
  discarderSeat: SeatIndex;
  options: ClaimDecision['type'][];
  robKong: boolean;
}

function ownClaim(state: GameState, seat: SeatIndex): AiClaim | null {
  const rob = state.pendingRobKong;
  if (state.phase === 'awaiting_rob_kong' && rob?.eligibleSeats.includes(seat)) {
    return { kind: rob.kind, discarderSeat: rob.kongSeat, options: ['hu', 'pass'], robKong: true };
  }
  const claim = state.pendingClaim;
  const options = claim?.optionsBySeat[seat];
  if (state.phase !== 'awaiting_claim' || !claim || !options) return null;
  return { kind: claim.kind, discarderSeat: claim.discarderSeat, options: [...options], robKong: false };
}

/** 引擎在这里生成本席快照。策略不能访问完整牌局或未公开的响应。 */
export function createAiView(state: GameState, seat: SeatIndex) {
  const self = state.players[seat];
  const ruleRemaining = getRemainingTileCountsForSeat(state, seat);
  const strategyRemaining = ruleRemaining.slice();
  const players = state.players.map(p => ({
    seat: p.seat,
    isTing: p.isTing,
    handSize: p.hand.length,
    discards: p.discards.map(d => ({
      turn: d.turn,
      kind: d.isTingDiscard && p.seat !== seat ? null : d.kind,
      isTingDiscard: d.isTingDiscard,
      claimed: d.claimed,
    })),
    melds: p.melds.map(({ type, kind, fromSeat }) => {
      // 本地玩法亮出他家暗杠牌种。只调整可能进张，报听和听后杠按原规则。
      if (type === 'concealed_kong' && p.seat !== seat) strategyRemaining[kind] = 0;
      return { type, kind, fromSeat };
    }),
  }));
  // 只记录已经通过响应窗口的公开舍牌。扣牌即使是自己的也不能作为跟打依据。
  const lastPassed = Array<number>(34).fill(0);
  for (const p of players) {
    for (const d of p.discards) {
      if (d.kind === null || d.isTingDiscard || !d.turn) continue;
      if (state.pendingClaim && d.turn === state.turnCount) continue;
      lastPassed[d.kind] = Math.max(lastPassed[d.kind]!, d.turn);
    }
  }
  const { scoringMode, additiveBonuses, allowDealerStreak, baoExposedKongBeforeTing } = state.config.rules;
  const waits = self.tingAnalysis;
  return {
    seat,
    dealerSeat: state.dealerSeat,
    roundNumber: state.roundNumber,
    turnCount: state.turnCount,
    normalDraws: Math.max(0, state.wall.length - getReservedWallCount(state.wallTailDrawnCount)),
    tailDraws: state.wallTailDrawnCount,
    rules: { scoringMode, additiveBonuses: { ...additiveBonuses }, allowDealerStreak, baoExposedKongBeforeTing },
    players,
    lastPassed,
    self: {
      // 只有本席保留手牌实体编号，用于选择实际打出的牌。
      hand: [...self.hand],
      drawnTileId: self.drawnTileId,
      isTing: self.isTing,
      melds: self.melds.map(({ type, kind, fromSeat }) => ({ type, kind, fromSeat, tileIds: [] })),
      tingAnalysis: waits && {
        structuralWaits: [...waits.structuralWaits],
        selfDrawWaits: [...waits.selfDrawWaits],
        discardWaits: [...waits.discardWaits],
        canDeclareTing: waits.canDeclareTing,
      },
    },
    legal: getLegalTurnActions(state, seat),
    claim: ownClaim(state, seat),
    ruleRemaining,
    strategyRemaining,
  };
}

export type AiView = ReturnType<typeof createAiView>;

import { normalizeAiDifficulty } from './aiDifficulty.ts';
import {
  canKongAfterTing,
  evaluateWin,
  getTingAnalysis,
  getTingDiscardOptions,
} from './rules.ts';
import {
  calculateHuSettlement,
  calculateKongSettlement,
  reconcileKongSettlementForBao,
} from './scoring.ts';
import {
  canWinByDiscard,
  canWinBySelfDraw,
  countTiles,
  createRng,
  createShuffledDeck,
  getReservedWallCount,
  sortTileIds,
  tileKindOf,
} from './tiles.ts';
import {
  type ClaimDecision,
  createDefaultMatchRules,
  type GameState,
  type LegalTurnActions,
  type MatchConfig,
  type MatchRulesConfig,
  type PendingClaim,
  type PendingRobKong,
  type PlayerState,
  type RoundResult,
  type ScoreEvent,
  type SeatIndex,
  type TileId,
  type TileKind,
  type TurnAction,
  type Wind,
} from './types.ts';

const WINDS_ORDER: readonly Wind[] = ['east', 'north', 'west', 'south'];

function nextSeatCCW(seat: SeatIndex): SeatIndex {
  return ((seat + 1) % 4) as SeatIndex;
}

function ccwDistance(fromSeat: SeatIndex, toSeat: SeatIndex): number {
  return (toSeat - fromSeat + 4) % 4;
}

function emptyDeltas(): [number, number, number, number] {
  return [0, 0, 0, 0];
}

function addDeltas(
  target: [number, number, number, number],
  delta: readonly [number, number, number, number]
): void {
  for (let i = 0; i < 4; i++) {
    target[i] = (target[i] ?? 0) + (delta[i] ?? 0);
  }
}

function normalizeMatchRules(
  input?: MatchConfig['rules']
): MatchRulesConfig {
  const def = createDefaultMatchRules();
  if (!input) return def;
  return {
    scoringMode: input.scoringMode ?? def.scoringMode,
    additiveBonuses: {
      ...def.additiveBonuses,
      ...(input.additiveBonuses ?? {}),
    },
    allowDealerStreak: input.allowDealerStreak ?? def.allowDealerStreak,
    baoExposedKongBeforeTing:
      input.baoExposedKongBeforeTing ?? def.baoExposedKongBeforeTing,
  };
}

export function createMatch(config: MatchConfig): GameState {
  const seed = config.seed ?? ((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0);
  const humanSeat = config.humanSeat === undefined ? 0 : config.humanSeat;
  const rng = createRng(seed);
  const initialEastSeat = rng.nextInt(4) as SeatIndex;
  const rules = normalizeMatchRules(config.rules);
  const initialScores = config.initialScores ?? [0, 0, 0, 0];

  const players: [PlayerState, PlayerState, PlayerState, PlayerState] = [
    createEmptyPlayer(0, initialEastSeat, humanSeat, initialScores[0]),
    createEmptyPlayer(1, initialEastSeat, humanSeat, initialScores[1]),
    createEmptyPlayer(2, initialEastSeat, humanSeat, initialScores[2]),
    createEmptyPlayer(3, initialEastSeat, humanSeat, initialScores[3]),
  ];

  const state: GameState = {
    config: {
      aiDifficulty: normalizeAiDifficulty(config.aiDifficulty),
      targetCircles: config.targetCircles,
      seed,
      humanSeat,
      autoStepTing: config.autoStepTing ?? true,
      rules,
    },
    rngState: rng.getState(),
    roundNumber: 0,
    initialEastSeat,
    dealerSeat: initialEastSeat,
    dealerRotations: 0,
    circleNumber: 1,
    circleRotationProgress: 0,
    phase: 'round_over',
    currentTurnSeat: initialEastSeat,
    wall: [],
    initialWallLength: 0,
    wallHeadDrawnCount: 0,
    wallTailDrawnCount: 0,
    players,
    pendingClaim: null,
    pendingRobKong: null,
    roundHadKong: false,
    roundKongDeltas: emptyDeltas(),
    scoreEvents: [],
    roundResult: null,
    roundHistory: [],
    turnCount: 0,
    lastDiscard: null,
  };

  startNextRound(state);
  return state;
}

function createEmptyPlayer(
  seat: SeatIndex,
  initialEastSeat: SeatIndex,
  humanSeat: SeatIndex | null,
  initialScore = 0
): PlayerState {
  const dist = ccwDistance(initialEastSeat, seat);
  return {
    seat,
    wind: WINDS_ORDER[dist]!,
    isHuman: humanSeat === seat,
    hand: [],
    melds: [],
    discards: [],
    isTing: false,
    tingAnalysis: null,
    drawnTileId: null,
    score: initialScore,
    roundKongScore: 0,
  };
}

export function startNextRound(state: GameState): void {
  if (state.phase === 'match_over') {
    throw new Error('比赛已结束，无法开启新一局');
  }

  const rng = createRng(state.rngState);
  const deck = createShuffledDeck(rng);
  state.rngState = rng.getState();

  state.roundNumber += 1;
  state.phase = 'awaiting_turn_action';
  state.currentTurnSeat = state.dealerSeat;
  state.pendingClaim = null;
  state.pendingRobKong = null;
  state.roundHadKong = false;
  state.roundKongDeltas = emptyDeltas();
  state.scoreEvents = [];
  state.roundResult = null;
  state.turnCount = 0;
  state.lastDiscard = null;

  for (const p of state.players) {
    p.hand = [];
    p.melds = [];
    p.discards = [];
    p.isTing = false;
    p.tingAnalysis = null;
    p.drawnTileId = null;
    p.roundKongScore = 0;
  }

  // 发牌：按逆时针顺序每人 13 张，庄家再多发第 14 张
  let cursor = 0;
  for (let i = 0; i < 13; i++) {
    for (let offset = 0; offset < 4; offset++) {
      const seat = ((state.dealerSeat + offset) % 4) as SeatIndex;
      state.players[seat]!.hand.push(deck[cursor++]!);
    }
  }
  const dealerDrawn = deck[cursor++]!;
  const dealer = state.players[state.dealerSeat]!;
  dealer.hand = sortTileIds(dealer.hand);
  dealer.hand.push(dealerDrawn);
  dealer.drawnTileId = dealerDrawn;

  for (let s = 0; s < 4; s++) {
    if (s !== state.dealerSeat) {
      state.players[s]!.hand = sortTileIds(state.players[s]!.hand);
    }
  }

  state.wall = deck.slice(cursor);
  state.initialWallLength = state.wall.length;
  state.wallHeadDrawnCount = 0;
  state.wallTailDrawnCount = 0;
}

/**
 * 获取指定座位在 awaiting_turn_action 阶段的合法操作
 */
export function getLegalTurnActions(
  state: GameState,
  seat: SeatIndex
): LegalTurnActions {
  const empty: LegalTurnActions = {
    canDiscardTileIds: [],
    tingDiscardOptions: [],
    canConcealedKongKinds: [],
    canAddedKongKinds: [],
    canSelfDrawHu: false,
    mustChooseTingAutoPass: false,
  };
  if (state.phase !== 'awaiting_turn_action' || state.currentTurnSeat !== seat) {
    return empty;
  }

  const player = state.players[seat]!;
  const counts = countTiles(player.hand);
  const canKongFromWall = state.wall.length > 0;
  const visibleRemaining = getRemainingTileCountsForSeat(state, seat);

  if (player.isTing) {
    const drawnId = player.drawnTileId;
    if (drawnId === null || !player.tingAnalysis) {
      return empty;
    }
    const drawnKind = tileKindOf(drawnId);
    const canConcealedKongKinds: TileKind[] = [];
    const canAddedKongKinds: TileKind[] = [];

    if (canKongFromWall) {
      if ((counts[drawnKind] ?? 0) === 4) {
        const res = canKongAfterTing({
          counts,
          melds: player.melds,
          oldAnalysis: player.tingAnalysis,
          kongType: 'concealed_kong',
          kongKind: drawnKind,
          drawnKind,
          visibleRemaining,
        });
        if (res.allowed) {
          canConcealedKongKinds.push(drawnKind);
        }
      }
      if (player.melds.some((m) => m.type === 'pong' && m.kind === drawnKind)) {
        const res = canKongAfterTing({
          counts,
          melds: player.melds,
          oldAnalysis: player.tingAnalysis,
          kongType: 'added_kong',
          kongKind: drawnKind,
          drawnKind,
          visibleRemaining,
        });
        if (res.allowed) {
          canAddedKongKinds.push(drawnKind);
        }
      }
    }

    const canSelfDrawHu =
      canWinBySelfDraw(drawnKind) &&
      evaluateWin(counts, player.melds, drawnKind, true, state.config.rules) !== null;

    return {
      canDiscardTileIds: [drawnId],
      tingDiscardOptions: [],
      canConcealedKongKinds,
      canAddedKongKinds,
      canSelfDrawHu,
      mustChooseTingAutoPass: true,
    };
  }

  // 未报听状态
  const tingDiscardOptions = getTingDiscardOptions(
    counts,
    player.melds,
    visibleRemaining
  );
  const canConcealedKongKinds: TileKind[] = [];
  const canAddedKongKinds: TileKind[] = [];

  if (canKongFromWall) {
    for (let k = 0; k < 34; k++) {
      if ((counts[k] ?? 0) === 4) {
        canConcealedKongKinds.push(k);
      }
    }
    for (const m of player.melds) {
      if (m.type === 'pong' && (counts[m.kind] ?? 0) >= 1) {
        canAddedKongKinds.push(m.kind);
      }
    }
  }

  return {
    canDiscardTileIds: [...player.hand],
    tingDiscardOptions,
    canConcealedKongKinds,
    canAddedKongKinds,
    canSelfDrawHu: false,
    mustChooseTingAutoPass: false,
  };
}

export function applyTurnAction(
  state: GameState,
  seat: SeatIndex,
  action: TurnAction
): void {
  if (state.phase !== 'awaiting_turn_action' || state.currentTurnSeat !== seat) {
    throw new Error(`当前不可由座位 ${seat} 执行出牌动作 (phase=${state.phase}, turn=${state.currentTurnSeat})`);
  }

  const player = state.players[seat]!;

  if (action.type === 'self_draw_hu') {
    if (!player.isTing || player.drawnTileId === null) {
      throw new Error('仅已报听且刚摸牌时可执行 self_draw_hu');
    }
    const legal = getLegalTurnActions(state, seat);
    if (!legal.canSelfDrawHu) {
      throw new Error('当前摸到的牌不满足自摸胡牌条件');
    }
    finishRoundByHu(state, {
      winnerSeat: seat,
      winTile: tileKindOf(player.drawnTileId),
      isSelfDraw: true,
      discardSeat: null,
      isRobKong: false,
    });
    return;
  }

  if (action.type === 'ting_auto_pass') {
    if (!player.isTing || player.drawnTileId === null) {
      throw new Error('仅已报听且刚摸牌时可执行 ting_auto_pass');
    }
    executeDiscard(state, seat, player.drawnTileId, false);
    runAutoAdvanceLoop(state);
    return;
  }

  if (action.type === 'discard') {
    if (player.isTing) {
      if (player.drawnTileId === null || action.tileId !== player.drawnTileId) {
        throw new Error('报听后锁定手牌，只能打出刚摸到的牌');
      }
      if (action.declareTing) {
        throw new Error('不可重复报听');
      }
      executeDiscard(state, seat, action.tileId, false);
      runAutoAdvanceLoop(state);
      return;
    }

    const idx = player.hand.indexOf(action.tileId);
    if (idx === -1) {
      throw new Error(`手牌中不存在牌 ${action.tileId}`);
    }
    executeDiscard(state, seat, action.tileId, Boolean(action.declareTing));
    runAutoAdvanceLoop(state);
    return;
  }

  if (action.type === 'concealed_kong') {
    const legal = getLegalTurnActions(state, seat);
    if (!legal.canConcealedKongKinds.includes(action.kind)) {
      throw new Error(`当前不允许暗杠牌种 ${action.kind}`);
    }
    executeConcealedKong(state, seat, action.kind);
    runAutoAdvanceLoop(state);
    return;
  }

  if (action.type === 'added_kong') {
    const legal = getLegalTurnActions(state, seat);
    if (!legal.canAddedKongKinds.includes(action.kind)) {
      throw new Error(`当前不允许补杠牌种 ${action.kind}`);
    }
    executeAddedKongAttempt(state, seat, action.kind);
    runAutoAdvanceLoop(state);
  }
}

export function submitClaimDecision(
  state: GameState,
  seat: SeatIndex,
  decision: ClaimDecision
): void {
  if (state.phase === 'awaiting_claim') {
    const pending = state.pendingClaim;
    if (!pending || !pending.eligibleSeats.includes(seat)) {
      throw new Error(`座位 ${seat} 不在可响应列表中`);
    }
    const allowed = pending.optionsBySeat[seat] ?? [];
    if (!allowed.includes(decision.type)) {
      throw new Error(`座位 ${seat} 不支持响应类型 ${decision.type}`);
    }
    pending.decisions[seat] = decision;

    if (canResolvePendingClaimNow(pending)) {
      resolvePendingClaim(state);
      runAutoAdvanceLoop(state);
    }
    return;
  }

  if (state.phase === 'awaiting_rob_kong') {
    const pending = state.pendingRobKong;
    if (!pending || !pending.eligibleSeats.includes(seat)) {
      throw new Error(`座位 ${seat} 不在抢杠列表中`);
    }
    if (decision.type !== 'hu' && decision.type !== 'pass') {
      throw new Error(`抢杠阶段仅允许 hu 或 pass，收到 ${decision.type}`);
    }
    pending.decisions[seat] = decision.type;

    if (canResolvePendingRobKongNow(pending)) {
      resolvePendingRobKong(state);
      runAutoAdvanceLoop(state);
    }
    return;
  }

  throw new Error(`当前阶段 ${state.phase} 不接受响应决策`);
}

/**
 * 判断待响应窗口是否已满足“必胜先决”条件，可立即按 胡 > 杠 > 碰 及逆时针近者优先截断结算，
 * 避免较高优先级已定局时仍等待低优先级玩家（如 胡 等 碰/过）。
 */
function canResolvePendingClaimNow(pending: PendingClaim): boolean {
  if (pending.eligibleSeats.every((s) => pending.decisions[s] !== undefined)) {
    return true;
  }

  const seats = pending.eligibleSeats;

  // 1. 若已有玩家选胡，且其逆时针前方不存在“未决策且可胡”的玩家，则胡牌立即成立
  const decidedHuIdx = seats.findIndex((s) => pending.decisions[s]?.type === 'hu');
  if (decidedHuIdx !== -1) {
    const blockedByEarlierHu = seats
      .slice(0, decidedHuIdx)
      .some(
        (s) =>
          pending.decisions[s] === undefined &&
          (pending.optionsBySeat[s]?.includes('hu') ?? false)
      );
    if (!blockedByEarlierHu) return true;
  }

  // 2. 若已有玩家选明杠，且所有未决策席位均不能胡、前方未决策席位不能明杠，则立即成立
  const decidedKongIdx = seats.findIndex(
    (s) => pending.decisions[s]?.type === 'exposed_kong'
  );
  if (decidedKongIdx !== -1) {
    const anyUndecidedHu = seats.some(
      (s) =>
        pending.decisions[s] === undefined &&
        (pending.optionsBySeat[s]?.includes('hu') ?? false)
    );
    const blockedByEarlierKong = seats
      .slice(0, decidedKongIdx)
      .some(
        (s) =>
          pending.decisions[s] === undefined &&
          (pending.optionsBySeat[s]?.includes('exposed_kong') ?? false)
      );
    if (!anyUndecidedHu && !blockedByEarlierKong) return true;
  }

  // 3. 若已有玩家选碰，且所有未决策席位均不能胡或杠、前方未决策席位不能碰，则立即成立
  const decidedPongIdx = seats.findIndex((s) => pending.decisions[s]?.type === 'pong');
  if (decidedPongIdx !== -1) {
    const anyUndecidedHigher = seats.some((s) => {
      if (pending.decisions[s] !== undefined) return false;
      const opts = pending.optionsBySeat[s] ?? [];
      return opts.includes('hu') || opts.includes('exposed_kong');
    });
    const blockedByEarlierPong = seats
      .slice(0, decidedPongIdx)
      .some(
        (s) =>
          pending.decisions[s] === undefined &&
          (pending.optionsBySeat[s]?.includes('pong') ?? false)
      );
    if (!anyUndecidedHigher && !blockedByEarlierPong) return true;
  }

  return false;
}

function canResolvePendingRobKongNow(pending: PendingRobKong): boolean {
  if (pending.eligibleSeats.every((s) => pending.decisions[s] !== undefined)) {
    return true;
  }
  const huIdx = pending.eligibleSeats.findIndex(
    (s) => pending.decisions[s] === 'hu'
  );
  if (huIdx === -1) return false;
  return pending.eligibleSeats
    .slice(0, huIdx)
    .every((s) => pending.decisions[s] !== undefined);
}

function executeDiscard(
  state: GameState,
  seat: SeatIndex,
  tileId: TileId,
  declareTing: boolean
): void {
  const player = state.players[seat]!;
  const idx = player.hand.indexOf(tileId);
  if (idx === -1) {
    throw new Error(`出牌失败：手牌中无牌 ${tileId}`);
  }
  // 先基于当前完整状态计算可见余张（即将扣出的这张牌本就在 viewer.hand 中已计入扣减）
  const visibleRemaining = declareTing
    ? getRemainingTileCountsForSeat(state, seat)
    : undefined;
  player.hand.splice(idx, 1);
  player.hand = sortTileIds(player.hand);
  player.drawnTileId = null;
  state.turnCount += 1;

  const kind = tileKindOf(tileId);

  if (declareTing) {
    const counts = countTiles(player.hand);
    const analysis = getTingAnalysis(counts, player.melds, visibleRemaining);
    if (!analysis.canDeclareTing) {
      throw new Error(
        `打出 ${kind} 后不满足报听条件（需至少有一张 >=6 点且可见余张 > 0 的有效胡口）`
      );
    }
    player.isTing = true;
    player.tingAnalysis = analysis;
    player.discards.push({
      turn: state.turnCount,
      tileId,
      kind,
      isTingDiscard: true,
      claimed: false,
    });
    state.lastDiscard = { seat, tileId, kind, isTingDiscard: true };
    // 报听扣牌不可被其他玩家碰、杠、胡，直接进入下家摸牌
    prepareNextNormalDraw(state, seat);
    return;
  }

  player.discards.push({
    turn: state.turnCount,
    tileId,
    kind,
    isTingDiscard: false,
    claimed: false,
  });
  state.lastDiscard = { seat, tileId, kind, isTingDiscard: false };

  openClaimWindowOrAdvance(state, seat, tileId, kind);
}

function openClaimWindowOrAdvance(
  state: GameState,
  discarderSeat: SeatIndex,
  tileId: TileId,
  kind: TileKind
): void {
  const eligibleSeats: SeatIndex[] = [];
  const optionsBySeat: Record<number, ClaimDecision['type'][]> = {};

  for (let offset = 1; offset <= 3; offset++) {
    const s = ((discarderSeat + offset) % 4) as SeatIndex;
    const p = state.players[s]!;
    const counts = countTiles(p.hand);
    const opts: ClaimDecision['type'][] = [];

    // 1. 点炮胡（必须已报听且牌点 >= 6）
    if (p.isTing && canWinByDiscard(kind)) {
      const testCounts = counts.slice();
      testCounts[kind] = (testCounts[kind] ?? 0) + 1;
      if (evaluateWin(testCounts, p.melds, kind, false, state.config.rules) !== null) {
        opts.push('hu');
      }
    }

    // 2. 明杠（需牌墙仍有牌可补）
    if ((counts[kind] ?? 0) >= 3 && state.wall.length > 0) {
      if (p.isTing) {
        if (
          p.tingAnalysis &&
          canKongAfterTing({
            counts,
            melds: p.melds,
            oldAnalysis: p.tingAnalysis,
            kongType: 'exposed_kong',
            kongKind: kind,
            visibleRemaining: getRemainingTileCountsForSeat(state, s),
          }).allowed
        ) {
          opts.push('exposed_kong');
        }
      } else {
        opts.push('exposed_kong');
      }
    }

    // 3. 碰牌（报听后不能碰）
    if (!p.isTing && (counts[kind] ?? 0) >= 2) {
      opts.push('pong');
    }

    if (opts.length > 0) {
      opts.push('pass');
      eligibleSeats.push(s);
      optionsBySeat[s] = opts;
    }
  }

  if (eligibleSeats.length > 0) {
    state.phase = 'awaiting_claim';
    state.pendingClaim = {
      discarderSeat,
      tileId,
      kind,
      eligibleSeats,
      optionsBySeat,
      decisions: {},
    };
    return;
  }

  prepareNextNormalDraw(state, discarderSeat);
}

function resolvePendingClaim(state: GameState): void {
  const pending = state.pendingClaim!;
  state.pendingClaim = null;

  // 1. 优先胡牌，逆时针离点炮者最近的一位胜出（不支持一炮多响）
  for (const s of pending.eligibleSeats) {
    if (pending.decisions[s]?.type === 'hu') {
      markLastDiscardClaimed(state, pending.discarderSeat);
      finishRoundByHu(state, {
        winnerSeat: s,
        winTile: pending.kind,
        isSelfDraw: false,
        discardSeat: pending.discarderSeat,
        isRobKong: false,
      });
      return;
    }
  }

  // 2. 其次明杠
  for (const s of pending.eligibleSeats) {
    if (pending.decisions[s]?.type === 'exposed_kong') {
      markLastDiscardClaimed(state, pending.discarderSeat);
      executeExposedKong(state, s, pending.discarderSeat, pending.tileId, pending.kind);
      return;
    }
  }

  // 3. 其次碰牌
  for (const s of pending.eligibleSeats) {
    if (pending.decisions[s]?.type === 'pong') {
      markLastDiscardClaimed(state, pending.discarderSeat);
      executePong(state, s, pending.discarderSeat, pending.tileId, pending.kind);
      return;
    }
  }

  // 4. 全部过，轮到下一位正常摸牌
  prepareNextNormalDraw(state, pending.discarderSeat);
}

function markLastDiscardClaimed(state: GameState, discarderSeat: SeatIndex): void {
  const discards = state.players[discarderSeat]!.discards;
  const last = discards[discards.length - 1];
  if (last) {
    last.claimed = true;
  }
}

function executePong(
  state: GameState,
  seat: SeatIndex,
  fromSeat: SeatIndex,
  claimedTileId: TileId,
  kind: TileKind
): void {
  const player = state.players[seat]!;
  const removed: TileId[] = [];
  for (let i = player.hand.length - 1; i >= 0 && removed.length < 2; i--) {
    if (tileKindOf(player.hand[i]!) === kind) {
      removed.push(player.hand.splice(i, 1)[0]!);
    }
  }
  if (removed.length !== 2) {
    throw new Error('碰牌失败：手牌不足两张');
  }
  player.hand = sortTileIds(player.hand);
  player.drawnTileId = null;
  player.melds.push({
    type: 'pong',
    kind,
    tileIds: sortTileIds([...removed, claimedTileId]),
    fromSeat,
  });

  state.currentTurnSeat = seat;
  state.phase = 'awaiting_turn_action';
}

function executeExposedKong(
  state: GameState,
  seat: SeatIndex,
  fromSeat: SeatIndex,
  claimedTileId: TileId,
  kind: TileKind
): void {
  const player = state.players[seat]!;
  const countsBefore = countTiles(player.hand);

  if (player.isTing && player.tingAnalysis) {
    const check = canKongAfterTing({
      counts: countsBefore,
      melds: player.melds,
      oldAnalysis: player.tingAnalysis,
      kongType: 'exposed_kong',
      kongKind: kind,
      visibleRemaining: getRemainingTileCountsForSeat(state, seat),
    });
    if (!check.allowed || !check.nextAnalysis) {
      throw new Error('报听后明杠校验失败');
    }
    player.tingAnalysis = check.nextAnalysis;
  }

  const removed: TileId[] = [];
  for (let i = player.hand.length - 1; i >= 0 && removed.length < 3; i--) {
    if (tileKindOf(player.hand[i]!) === kind) {
      removed.push(player.hand.splice(i, 1)[0]!);
    }
  }
  if (removed.length !== 3) {
    throw new Error('明杠失败：手牌不足三张');
  }
  player.hand = sortTileIds(player.hand);
  player.drawnTileId = null;
  player.melds.push({
    type: 'exposed_kong',
    kind,
    tileIds: sortTileIds([...removed, claimedTileId]),
    fromSeat,
  });

  const baoPayerSeat =
    state.config.rules.baoExposedKongBeforeTing &&
    !state.players[fromSeat]!.isTing
      ? fromSeat
      : null;

  applyKongScore(state, seat, kind, 'exposed_kong', fromSeat, baoPayerSeat);
  drawKongReplacement(state, seat);
}

function executeConcealedKong(
  state: GameState,
  seat: SeatIndex,
  kind: TileKind
): void {
  const player = state.players[seat]!;
  const countsBefore = countTiles(player.hand);

  if (player.isTing && player.tingAnalysis) {
    const drawnKind =
      player.drawnTileId !== null ? tileKindOf(player.drawnTileId) : undefined;
    const check = canKongAfterTing({
      counts: countsBefore,
      melds: player.melds,
      oldAnalysis: player.tingAnalysis,
      kongType: 'concealed_kong',
      kongKind: kind,
      drawnKind,
      visibleRemaining: getRemainingTileCountsForSeat(state, seat),
    });
    if (!check.allowed || !check.nextAnalysis) {
      throw new Error('报听后暗杠校验失败');
    }
    player.tingAnalysis = check.nextAnalysis;
  }

  const removed: TileId[] = [];
  for (let i = player.hand.length - 1; i >= 0 && removed.length < 4; i--) {
    if (tileKindOf(player.hand[i]!) === kind) {
      removed.push(player.hand.splice(i, 1)[0]!);
    }
  }
  if (removed.length !== 4) {
    throw new Error('暗杠失败：手牌不足四张');
  }
  player.hand = sortTileIds(player.hand);
  player.drawnTileId = null;
  player.melds.push({
    type: 'concealed_kong',
    kind,
    tileIds: sortTileIds(removed),
    fromSeat: null,
  });

  applyKongScore(state, seat, kind, 'concealed_kong', null);
  drawKongReplacement(state, seat);
}

function executeAddedKongAttempt(
  state: GameState,
  seat: SeatIndex,
  kind: TileKind
): void {
  const player = state.players[seat]!;
  let removeIdx = -1;
  if (player.drawnTileId !== null && tileKindOf(player.drawnTileId) === kind) {
    removeIdx = player.hand.indexOf(player.drawnTileId);
  } else {
    removeIdx = player.hand.findIndex((id) => tileKindOf(id) === kind);
  }
  if (removeIdx === -1) {
    throw new Error('补杠失败：手中无对应牌');
  }
  const tileId = player.hand.splice(removeIdx, 1)[0]!;
  player.hand = sortTileIds(player.hand);
  player.drawnTileId = null;

  // 检查已报听他家是否可以抢杠胡（点数需 >= 6）
  const eligibleSeats: SeatIndex[] = [];
  if (canWinByDiscard(kind)) {
    for (let offset = 1; offset <= 3; offset++) {
      const s = ((seat + offset) % 4) as SeatIndex;
      const p = state.players[s]!;
      if (!p.isTing) continue;
      const counts = countTiles(p.hand);
      counts[kind] = (counts[kind] ?? 0) + 1;
      if (evaluateWin(counts, p.melds, kind, false, state.config.rules) !== null) {
        eligibleSeats.push(s);
      }
    }
  }

  if (eligibleSeats.length > 0) {
    state.phase = 'awaiting_rob_kong';
    state.pendingRobKong = {
      kongSeat: seat,
      kind,
      tileId,
      eligibleSeats,
      decisions: {},
    };
    return;
  }

  finalizeAddedKong(state, seat, kind, tileId);
}

function resolvePendingRobKong(state: GameState): void {
  const pending = state.pendingRobKong!;
  state.pendingRobKong = null;

  for (const s of pending.eligibleSeats) {
    if (pending.decisions[s] === 'hu') {
      // 被抢杠胡：本次补杠不成立，不结算杠分，按点炮处理
      finishRoundByHu(state, {
        winnerSeat: s,
        winTile: pending.kind,
        isSelfDraw: false,
        discardSeat: pending.kongSeat,
        isRobKong: true,
      });
      return;
    }
  }

  // 无人抢杠，正式成立补杠并结杠分、补牌
  finalizeAddedKong(state, pending.kongSeat, pending.kind, pending.tileId);
}

function finalizeAddedKong(
  state: GameState,
  seat: SeatIndex,
  kind: TileKind,
  tileId: TileId
): void {
  const player = state.players[seat]!;
  const meld = player.melds.find((m) => m.type === 'pong' && m.kind === kind);
  if (!meld) {
    throw new Error(`补杠失败：未找到牌种 ${kind} 的碰牌副露`);
  }

  meld.type = 'added_kong';
  meld.tileIds = sortTileIds([...meld.tileIds, tileId]);

  if (player.isTing && player.tingAnalysis) {
    // 此时手牌已经去掉了那张补杠牌，且副露已更新为 added_kong
    const countsAfter = countTiles(player.hand);
    const visibleRemaining = getRemainingTileCountsForSeat(state, seat);
    player.tingAnalysis = getTingAnalysis(
      countsAfter,
      player.melds,
      visibleRemaining
    );
  }

  applyKongScore(state, seat, kind, 'added_kong', meld.fromSeat);
  drawKongReplacement(state, seat);
}

function applyKongScore(
  state: GameState,
  kongSeat: SeatIndex,
  kind: TileKind,
  kongType: 'exposed_kong' | 'added_kong' | 'concealed_kong',
  sourceSeat: SeatIndex | null,
  baoPayerSeat: SeatIndex | null = null
): void {
  state.roundHadKong = true;
  const { deltas, event } = calculateKongSettlement(
    kongSeat,
    kind,
    kongType,
    sourceSeat,
    baoPayerSeat
  );
  addDeltas(state.roundKongDeltas, deltas);
  for (let s = 0; s < 4; s++) {
    state.players[s]!.roundKongScore += deltas[s]!;
  }
  state.scoreEvents.push(event);
}

function drawKongReplacement(state: GameState, seat: SeatIndex): void {
  if (state.wall.length === 0) {
    throw new Error('牌墙为空，无法杠后补牌');
  }
  const repId = state.wall.pop()!;
  state.wallTailDrawnCount += 1;
  giveDrawnTileAndCheckAutoHu(state, seat, repId);
}

function prepareNextNormalDraw(state: GameState, fromSeat: SeatIndex): void {
  const nextSeat = nextSeatCCW(fromSeat);
  if (state.wall.length <= getReservedWallCount(state.wallTailDrawnCount)) {
    finishRoundByDraw(state);
    return;
  }
  const drawnId = state.wall.shift()!;
  state.wallHeadDrawnCount += 1;
  giveDrawnTileAndCheckAutoHu(state, nextSeat, drawnId);
}

function giveDrawnTileAndCheckAutoHu(
  state: GameState,
  seat: SeatIndex,
  tileId: TileId
): void {
  const player = state.players[seat]!;
  player.hand = sortTileIds(player.hand);
  player.hand.push(tileId);
  player.drawnTileId = tileId;
  state.currentTurnSeat = seat;
  state.phase = 'awaiting_turn_action';

  if (player.isTing && !player.isHuman) {
    const kind = tileKindOf(tileId);
    if (canWinBySelfDraw(kind)) {
      const counts = countTiles(player.hand);
      const winEval = evaluateWin(counts, player.melds, kind, true, state.config.rules);
      if (winEval !== null) {
        finishRoundByHu(state, {
          winnerSeat: seat,
          winTile: kind,
          isSelfDraw: true,
          discardSeat: null,
          isRobKong: false,
        });
        return;
      }
    }
  }
}

/**
 * 在已报听且无可自摸胡/杠选项时，自动打出刚摸到的牌（使用循环防止深递归）
 */
function runAutoAdvanceLoop(state: GameState): void {
  if (!state.config.autoStepTing) return;
  while (state.phase === 'awaiting_turn_action') {
    const seat = state.currentTurnSeat;
    const player = state.players[seat]!;
    if (!player.isTing) break;

    const legal = getLegalTurnActions(state, seat);
    if (
      legal.canSelfDrawHu ||
      legal.canConcealedKongKinds.length > 0 ||
      legal.canAddedKongKinds.length > 0
    ) {
      // 报听后遇到可自摸胡或可杠牌，暂停等待人类或 AI 选择胡/杠/过
      break;
    }

    if (player.drawnTileId === null) break;
    executeDiscard(state, seat, player.drawnTileId, false);
  }
}

function finishRoundByHu(
  state: GameState,
  params: {
    winnerSeat: SeatIndex;
    winTile: TileKind;
    isSelfDraw: boolean;
    discardSeat: SeatIndex | null;
    isRobKong: boolean;
  }
): void {
  const { winnerSeat, winTile, isSelfDraw, discardSeat, isRobKong } = params;
  const winner = state.players[winnerSeat]!;

  const counts = countTiles(winner.hand);
  if (!isSelfDraw) {
    counts[winTile] = (counts[winTile] ?? 0) + 1;
  }

  const winEval = evaluateWin(counts, winner.melds, winTile, isSelfDraw, state.config.rules);
  if (!winEval) {
    throw new Error('结算胡牌时未通过牌型或扣点校验');
  }

  const discarderWasTing =
    !isSelfDraw && discardSeat !== null ? state.players[discardSeat]!.isTing : false;

  const settlement = calculateHuSettlement({
    winnerSeat,
    dealerSeat: state.dealerSeat,
    winTile,
    multiplier: winEval.multiplier,
    patterns: winEval.patterns,
    isSelfDraw,
    discardSeat,
    discarderWasTing,
    isRobKong,
    scoringMode: state.config.rules.scoringMode,
    additiveBonuses: state.config.rules.additiveBonuses,
  });

  // 未报听点炮“一包三（包胡包杠）”：点炮者包赔他家本局全部杠分，且自己本局杠分作废退回
  if (!isSelfDraw && discardSeat !== null && !discarderWasTing) {
    const roundKongEvents = state.scoreEvents.filter((e) => e.type === 'kong');
    if (roundKongEvents.length > 0) {
      const { finalKongDeltas } = reconcileKongSettlementForBao(
        roundKongEvents,
        discardSeat,
        state.roundKongDeltas
      );
      for (let s = 0; s < 4; s++) {
        state.players[s]!.roundKongScore = finalKongDeltas[s]!;
      }
      state.roundKongDeltas = finalKongDeltas;
    }
  }

  state.scoreEvents.push(settlement.event);

  const totalRoundDeltas = emptyDeltas();
  addDeltas(totalRoundDeltas, state.roundKongDeltas);
  addDeltas(totalRoundDeltas, settlement.deltas);

  // 杠分与胡牌分在单局结束时统一结算到总分
  for (let s = 0; s < 4; s++) {
    state.players[s]!.score += totalRoundDeltas[s]!;
  }

  const dealerRotated = state.config.rules.allowDealerStreak
    ? winnerSeat !== state.dealerSeat
    : true;
  const currentDealer = state.dealerSeat;
  const currentCircle = state.circleNumber;

  if (dealerRotated) {
    state.dealerSeat = nextSeatCCW(state.dealerSeat);
    state.dealerRotations += 1;
  }

  const matchFinished =
    state.config.targetCircles !== null &&
    state.dealerRotations >= state.config.targetCircles * 4;

  state.circleNumber = Math.floor(state.dealerRotations / 4) + 1;
  state.circleRotationProgress = state.dealerRotations % 4;
  state.phase = matchFinished ? 'match_over' : 'round_over';

  const result: RoundResult = {
    roundNumber: state.roundNumber,
    circleNumber: currentCircle,
    dealerSeat: currentDealer,
    outcome: 'hu',
    winnerSeat,
    loserSeat: isSelfDraw ? null : discardSeat,
    isSelfDraw,
    isRobKong,
    discarderWasTing,
    winTile,
    winEvaluation: winEval,
    scoringMode: settlement.scoringMode,
    additiveBonusPoints: settlement.additiveBonusPoints,
    huDeltas: settlement.deltas,
    kongDeltas: [...state.roundKongDeltas] as [number, number, number, number],
    totalRoundDeltas,
    roundHadKong: state.roundHadKong,
    nextDealerSeat: state.dealerSeat,
    dealerRotated,
    matchFinishedAfterRound: matchFinished,
  };

  state.roundResult = result;
  state.roundHistory.push(result);
}

function finishRoundByDraw(state: GameState): void {
  // 荒庄时本局已经产生的杠分全部作废（不计分）
  for (let s = 0; s < 4; s++) {
    state.players[s]!.roundKongScore = 0;
  }
  state.roundKongDeltas = emptyDeltas();

  const dealerRotated = state.config.rules.allowDealerStreak
    ? state.roundHadKong
    : true;
  const currentDealer = state.dealerSeat;
  const currentCircle = state.circleNumber;

  if (dealerRotated) {
    state.dealerSeat = nextSeatCCW(state.dealerSeat);
    state.dealerRotations += 1;
  }

  const matchFinished =
    state.config.targetCircles !== null &&
    state.dealerRotations >= state.config.targetCircles * 4;

  state.circleNumber = Math.floor(state.dealerRotations / 4) + 1;
  state.circleRotationProgress = state.dealerRotations % 4;
  state.phase = matchFinished ? 'match_over' : 'round_over';

  const result: RoundResult = {
    roundNumber: state.roundNumber,
    circleNumber: currentCircle,
    dealerSeat: currentDealer,
    outcome: 'draw',
    winnerSeat: null,
    loserSeat: null,
    isSelfDraw: false,
    isRobKong: false,
    discarderWasTing: false,
    winTile: null,
    winEvaluation: null,
    scoringMode: state.config.rules.scoringMode,
    additiveBonusPoints: 0,
    huDeltas: emptyDeltas(),
    kongDeltas: emptyDeltas(),
    totalRoundDeltas: emptyDeltas(),
    roundHadKong: state.roundHadKong,
    nextDealerSeat: state.dealerSeat,
    dealerRotated,
    matchFinishedAfterRound: matchFinished,
  };

  state.roundResult = result;
  state.roundHistory.push(result);
}

export function getRemainingTileCountsForSeat(
  state: GameState,
  viewerSeat: SeatIndex
): number[] {
  const remaining = new Array<number>(34).fill(4);
  const viewer = state.players[viewerSeat]!;

  for (const id of viewer.hand) {
    const k = tileKindOf(id);
    remaining[k] = Math.max(0, (remaining[k] ?? 0) - 1);
  }

  for (const p of state.players) {
    for (const d of p.discards) {
      // 已被碰/明杠认领的弃牌已归入下方的副露扣减，不能重复扣减
      if (d.claimed) continue;
      // 注意：报听倒扣牌对其他玩家不可见，只有出牌者自己知道（他人视角不计入可见余张）
      if (d.isTingDiscard && p.seat !== viewerSeat) continue;
      remaining[d.kind] = Math.max(0, (remaining[d.kind] ?? 0) - 1);
    }
    for (const m of p.melds) {
      // 他家暗杠的亮牌只供打法参考，报听和听后杠仍按本地规则保留余张。
      if (m.type === 'concealed_kong' && p.seat !== viewerSeat) continue;
      const dec = m.type === 'pong' ? 3 : 4;
      remaining[m.kind] = Math.max(0, (remaining[m.kind] ?? 0) - dec);
    }
  }

  return remaining;
}

export function serializeEventsSummary(events: readonly ScoreEvent[]): string {
  return events.map((e) => `${e.type}:${e.subType}:${e.actorSeat}`).join(',');
}

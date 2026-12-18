import { describe, expect, it } from 'vitest';
import {
  applyTurnAction,
  createMatch,
  getLegalTurnActions,
  getRemainingTileCountsForSeat,
  getReservedWallCount,
  startNextRound,
  submitClaimDecision,
  tileKindOf,
} from '../src/engine/index.ts';
import type { GameState, SeatIndex, TileId } from '../src/engine/index.ts';

function pickIds(kinds: number[], used = new Set<TileId>()): TileId[] {
  const result: TileId[] = [];
  for (const k of kinds) {
    let found: TileId | undefined;
    for (let copy = 0; copy < 4; copy++) {
      const id = k * 4 + copy;
      if (!used.has(id)) {
        found = id;
        used.add(id);
        break;
      }
    }
    if (found === undefined) {
      throw new Error(`找不到足够的牌种 ${k}`);
    }
    result.push(found);
  }
  return result;
}

const W = (n: number) => n - 1;
const P = (n: number) => 9 + n - 1;
const S = (n: number) => 18 + n - 1;
const EAST = 27;
const SOUTH = 28;
const WEST = 29;
const NORTH = 30;
const ZHONG = 31;
const BAI = 33;

function setupCustomRound(params: {
  targetCircles?: 1 | 2 | 4 | null;
  dealerSeat?: SeatIndex;
  hands: [number[], number[], number[], number[]];
  wallTailToHead?: number[];
}): GameState {
  const state = createMatch({
    targetCircles: params.targetCircles ?? 2,
    seed: 12345,
    humanSeat: 0,
  });
  const dealer = params.dealerSeat ?? state.dealerSeat;
  state.dealerSeat = dealer;
  state.currentTurnSeat = dealer;
  state.phase = 'awaiting_turn_action';

  const used = new Set<TileId>();
  for (let s = 0; s < 4; s++) {
    const p = state.players[s]!;
    p.hand = pickIds(params.hands[s]!, used);
    p.melds = [];
    p.discards = [];
    p.isTing = false;
    p.tingAnalysis = null;
    p.drawnTileId = s === dealer ? p.hand[p.hand.length - 1]! : null;
    p.isHuman = true;
  }

  const remainingWall: TileId[] = [];
  if (params.wallTailToHead) {
    for (const id of pickIds(params.wallTailToHead, used)) {
      remainingWall.push(id);
    }
  }
  for (let id = 0; id < 136; id++) {
    if (!used.has(id)) remainingWall.push(id);
  }
  state.wall = remainingWall;
  return state;
}

describe('对局状态机核心规则验证', () => {
  it('固定风位 东→北→西→南 逆时针排列，轮庄不改变风位', () => {
    const state = createMatch({ targetCircles: 2, seed: 42, humanSeat: 0 });
    const east = state.initialEastSeat;
    expect(state.players[east]!.wind).toBe('east');
    expect(state.players[((east + 1) % 4) as SeatIndex]!.wind).toBe('north');
    expect(state.players[((east + 2) % 4) as SeatIndex]!.wind).toBe('west');
    expect(state.players[((east + 3) % 4) as SeatIndex]!.wind).toBe('south');

    const snapshotWinds = state.players.map((p) => p.wind);
    // 模拟闲家胡牌轮庄
    state.dealerSeat = ((east + 1) % 4) as SeatIndex;
    startNextRound(state);
    expect(state.players.map((p) => p.wind)).toEqual(snapshotWinds);
  });

  it('起手无天胡：庄家即使起手14张已成胡，仍必须先扣牌报听后才能胡', () => {
    // 庄家手牌 14 张已经成平胡，但未报听
    const dealerHand = [
      W(1), W(2), W(3),
      P(4), P(5), P(6),
      S(7), S(8), S(9),
      EAST, EAST, EAST,
      S(9), S(9),
    ];
    const state = setupCustomRound({
      dealerSeat: 0,
      hands: [
        dealerHand,
        [W(4), W(5), W(6), P(1), P(2), P(3), S(1), S(2), S(3), SOUTH, SOUTH, SOUTH, WEST],
        [W(7), W(8), W(9), P(7), P(8), P(9), S(4), S(5), S(6), NORTH, NORTH, NORTH, ZHONG],
        [W(1), W(1), W(2), W(2), P(4), P(5), S(7), S(8), SOUTH, WEST, NORTH, ZHONG, ZHONG],
      ],
    });
    // 开局直接处于 awaiting_turn_action，不能直接胡
    expect(state.phase).toBe('awaiting_turn_action');
    const legal = getLegalTurnActions(state, 0);
    // 可以选择打 9条 报听（听 9条）
    expect(legal.tingDiscardOptions.some((o) => o.discardKind === S(9))).toBe(true);
  });

  it('报听扣牌不可被其他玩家碰、杠、胡', () => {
    // 玩家 0 报听打出 9条，玩家 1 手里有 3张 9条 且如果能胡也监听 9条
    const state = setupCustomRound({
      dealerSeat: 0,
      hands: [
        // 玩家0 打掉多余的 9条 后听 8条(其实79卡8)
        [W(1), W(2), W(3), P(4), P(5), P(6), S(1), S(2), S(3), EAST, EAST, S(7), S(9), S(9)],
        // 玩家1 已听 9条 且手里有两张 9条/或三张 9条
        [W(4), W(5), W(6), P(1), P(2), P(3), S(4), S(5), S(6), SOUTH, SOUTH, S(9), S(9)],
        [W(7), W(8), W(9), P(7), P(8), P(9), S(1), S(2), S(3), NORTH, NORTH, NORTH, WEST],
        [W(1), W(2), W(3), P(1), P(2), P(3), S(4), S(5), S(6), WEST, WEST, ZHONG, ZHONG],
      ],
    });
    // 让玩家1处于已报听状态（听 9条）
    state.players[1]!.isTing = true;
    state.players[1]!.tingAnalysis = {
      structuralWaits: [S(9), SOUTH],
      selfDrawWaits: [S(9), SOUTH],
      discardWaits: [S(9), SOUTH],
      canDeclareTing: true,
    };

    const s9Id = state.players[0]!.hand.find((id) => tileKindOf(id) === S(9))!;
    applyTurnAction(state, 0, { type: 'discard', tileId: s9Id, declareTing: true });

    // 玩家 0 的扣牌标记 isTingDiscard=true，且没有触发 awaiting_claim，玩家 1 无法胡/碰
    expect(state.players[0]!.discards[0]?.isTingDiscard).toBe(true);
    expect(state.phase).not.toBe('awaiting_claim');
  });

  it('不支持一炮多响：多家同时胡牌时，逆时针离点炮者最近者胜出', () => {
    const state = setupCustomRound({
      dealerSeat: 0,
      hands: [
        // 玩家0 打出 9条（未报听）
        [W(1), W(2), W(3), P(4), P(5), P(6), S(1), S(2), S(3), EAST, EAST, SOUTH, WEST, S(9)],
        // 玩家1 未听
        [W(4), W(5), W(6), P(1), P(2), P(3), S(4), S(5), S(6), SOUTH, SOUTH, NORTH, NORTH],
        // 玩家2 听 9条 (逆时针距离 2)
        [W(7), W(8), W(9), P(7), P(8), P(9), S(1), S(2), S(3), WEST, WEST, WEST, S(9)],
        // 玩家3 也听 9条 (逆时针距离 3)
        [W(1), W(2), W(3), P(1), P(2), P(3), S(4), S(5), S(6), ZHONG, ZHONG, ZHONG, S(9)],
      ],
    });
    state.players[2]!.isTing = true;
    state.players[3]!.isTing = true;

    const s9Id = state.players[0]!.hand.find((id) => tileKindOf(id) === S(9))!;
    applyTurnAction(state, 0, { type: 'discard', tileId: s9Id });

    expect(state.phase).toBe('awaiting_claim');
    expect(state.pendingClaim?.eligibleSeats).toEqual([2, 3]);

    // 两家都选胡
    submitClaimDecision(state, 3, { type: 'hu' });
    submitClaimDecision(state, 2, { type: 'hu' });

    expect(state.phase).toBe('round_over');
    // 玩家2离0更近，胜出；0未报听一包三
    expect(state.roundResult?.winnerSeat).toBe(2);
    expect(state.roundResult?.loserSeat).toBe(0);
    // 庄家0付14，闲1付9，闲3付9 -> 0全包 32
    expect(state.roundResult?.huDeltas).toEqual([-32, 0, 32, 0]);
  });

  it('补杠被抢杠胡时，不结算本次补杠杠分，且按补杠者是否报听决定三家付或一包三', () => {
    const state = setupCustomRound({
      dealerSeat: 0,
      hands: [
        // 玩家0 已碰 8条，手里还有第4张 8条，准备补杠（未报听）
        [W(1), W(2), W(3), P(4), P(5), P(6), S(1), S(2), S(3), EAST, S(8)],
        // 玩家1 已报听，听 8条
        [W(4), W(5), W(6), P(1), P(2), P(3), S(4), S(5), S(6), SOUTH, SOUTH, SOUTH, S(8)],
        [W(7), W(8), W(9), P(7), P(8), P(9), S(1), S(2), S(3), WEST, WEST, WEST, NORTH],
        [W(1), W(2), W(3), P(1), P(2), P(3), S(4), S(5), S(6), ZHONG, ZHONG, ZHONG, NORTH],
      ],
    });
    state.players[0]!.melds.push({
      type: 'pong',
      kind: S(8),
      tileIds: [S(8) * 4, S(8) * 4 + 1, S(8) * 4 + 2],
      fromSeat: 2,
    });
    state.players[1]!.isTing = true;

    applyTurnAction(state, 0, { type: 'added_kong', kind: S(8) });
    expect(state.phase).toBe('awaiting_rob_kong');
    // 此时尚未结算杠分
    expect(state.roundHadKong).toBe(false);
    expect(state.roundKongDeltas).toEqual([0, 0, 0, 0]);

    submitClaimDecision(state, 1, { type: 'hu' });
    expect(state.phase).toBe('round_over');
    expect(state.roundResult?.isRobKong).toBe(true);
    expect(state.roundResult?.kongDeltas).toEqual([0, 0, 0, 0]);
    expect(state.roundResult?.roundHadKong).toBe(false);
    // 玩家0未报听，一包三：庄0份 8+5=13，闲2份 8，闲3份 8 => 29
    expect(state.roundResult?.huDeltas).toEqual([-29, 29, 0, 0]);
  });

  it('人类过胡后无“只能自摸”限制，后续仍可接炮', () => {
    const state = setupCustomRound({
      dealerSeat: 1,
      hands: [
        // 玩家0（人类）已听 9条
        [W(1), W(2), W(3), P(4), P(5), P(6), S(1), S(2), S(3), EAST, EAST, EAST, S(9)],
        // 玩家1 打 9条，再留一张 2万
        [W(4), W(5), W(6), P(1), P(2), P(3), S(4), S(5), S(6), SOUTH, SOUTH, SOUTH, WEST, S(9)],
        // 玩家2 摸打后打出 9条
        [W(7), W(8), W(9), P(7), P(8), P(9), S(4), S(5), S(6), NORTH, NORTH, NORTH, S(9)],
        [W(1), W(2), W(3), P(1), P(2), P(3), S(7), S(8), S(9), ZHONG, ZHONG, ZHONG, NORTH],
      ],
      wallTailToHead: [W(1), W(2), W(3), W(4)],
    });
    state.players[0]!.isTing = true;
    state.players[0]!.tingAnalysis = {
      structuralWaits: [S(9)],
      selfDrawWaits: [S(9)],
      discardWaits: [S(9)],
      canDeclareTing: true,
    };

    const s9from1 = state.players[1]!.hand.find((id) => tileKindOf(id) === S(9))!;
    applyTurnAction(state, 1, { type: 'discard', tileId: s9from1 });
    expect(state.phase).toBe('awaiting_claim');
    // 人类选择过胡
    submitClaimDecision(state, 0, { type: 'pass' });

    // 现在轮到玩家2摸牌并出 9条
    expect(state.phase).toBe('awaiting_turn_action');
    expect(state.currentTurnSeat).toBe(2);
    const s9from2 = state.players[2]!.hand.find((id) => tileKindOf(id) === S(9))!;
    applyTurnAction(state, 2, { type: 'discard', tileId: s9from2 });

    expect(state.phase).toBe('awaiting_claim');
    expect(state.pendingClaim?.optionsBySeat[0]).toContain('hu');
    submitClaimDecision(state, 0, { type: 'hu' });
    expect(state.phase).toBe('round_over');
    expect(state.roundResult?.winnerSeat).toBe(0);
  });

  it('7墩(14张)荒庄本局杠分作废退回；荒庄无杠连庄，荒庄有杠轮庄；B方案转满4位算1圈', () => {
    const state = createMatch({ targetCircles: 1, seed: 99, humanSeat: 0 });
    const startDealer = state.dealerSeat;

    // 场景A：牌墙剩14张，无人杠 -> 荒庄且连庄，不推进圈数
    state.wall = state.wall.slice(0, 14);
    state.roundHadKong = false;
    state.players[startDealer]!.isHuman = true;
    const discardA = state.players[startDealer]!.hand[0]!;
    applyTurnAction(state, startDealer, { type: 'discard', tileId: discardA });
    // 若触发他家碰/杠，这里全 pass 直到结算
    while (state.phase === 'awaiting_claim' && state.pendingClaim) {
      for (const s of state.pendingClaim.eligibleSeats) {
        if (!state.pendingClaim.decisions[s]) {
          submitClaimDecision(state, s, { type: 'pass' });
        }
      }
    }
    expect(state.phase).toBe('round_over');
    expect(state.roundResult?.outcome).toBe('draw');
    expect(state.roundResult?.dealerRotated).toBe(false);
    expect(state.dealerRotations).toBe(0);
    expect(state.dealerSeat).toBe(startDealer);

    // 场景B：下一局出现杠且荒庄 -> 本局杠分作废退回、仍轮庄 +1
    startNextRound(state);
    state.wall = state.wall.slice(0, 14);
    // 构造玩家暗杠（只要牌墙 > 0 仍可杠并补1张 -> 13张，再出牌后下家摸牌前 <=14 荒庄）
    const dSeat = state.dealerSeat;
    const p = state.players[dSeat]!;
    const used = new Set<TileId>();
    p.hand = pickIds([EAST, EAST, EAST, EAST, W(1), W(2), W(3), P(4), P(5), P(6), S(7), S(8), S(9), W(5)], used);
    p.melds = [];
    p.drawnTileId = p.hand[13]!;
    state.wall = pickIds([W(6), W(7), W(8), W(9), P(1), P(2), P(3), P(7), P(8), P(9), S(1), S(2), S(3), S(4)], used);

    applyTurnAction(state, dSeat, { type: 'concealed_kong', kind: EAST });
    expect(state.roundHadKong).toBe(true);
    expect(state.players[dSeat]!.score).toBe(0); // 局中暂不立即结算杠分到总分
    expect(state.players[dSeat]!.roundKongScore).toBe(60); // 暗杠东风待结算 +60
    expect(state.wall.length).toBe(13);

    // 补牌后打出一张，触发下一家摸牌前牌墙<=14荒庄
    const drop = state.players[dSeat]!.hand[0]!;
    applyTurnAction(state, dSeat, { type: 'discard', tileId: drop });
    while (state.phase === 'awaiting_claim' && state.pendingClaim) {
      for (const s of state.pendingClaim.eligibleSeats) {
        if (!state.pendingClaim.decisions[s]) {
          submitClaimDecision(state, s, { type: 'pass' });
        }
      }
    }

    expect(state.phase).toBe('round_over');
    expect(state.roundResult?.outcome).toBe('draw');
    expect(state.roundResult?.roundHadKong).toBe(true);
    expect(state.roundResult?.kongDeltas).toEqual([0, 0, 0, 0]);
    expect(state.roundResult?.totalRoundDeltas).toEqual([0, 0, 0, 0]);
    expect(state.players.map((pl) => pl.score)).toEqual([0, 0, 0, 0]); // 荒庄本局杠分作废退回
    expect(state.dealerRotations).toBe(1);
    expect(state.dealerSeat).toBe((dSeat + 1) % 4);
  });

  it('B 方案圈数制：连庄不推圈，累计 4 次换庄完成 1 圈并结束比赛', () => {
    const state = createMatch({ targetCircles: 1, seed: 777, humanSeat: null });
    // 通过第1局庄胡连庄、其余4次闲胡轮庄验证
    expect(state.circleNumber).toBe(1);
    expect(state.dealerRotations).toBe(0);

    // 手动连续 4 次换庄验证
    for (let i = 1; i <= 4; i++) {
      // 直接将当前庄家下家设为可抢/可胡，简化通过公开 API 触发：用第1局牌墙14+杠触发荒庄轮庄
      const d = state.dealerSeat;
      const p = state.players[d]!;
      const used = new Set<TileId>();
      p.hand = pickIds([EAST, EAST, EAST, EAST, W(1), W(2), W(3), P(4), P(5), P(6), S(7), S(8), S(9), W(5)], used);
      p.melds = [];
      p.drawnTileId = p.hand[13]!;
      for (let s = 0; s < 4; s++) {
        if (s !== d) {
          state.players[s]!.hand = pickIds([W(1), W(2), W(3), P(1), P(2), P(3), S(1), S(2), S(3), SOUTH, WEST, NORTH, BAI], used);
          state.players[s]!.melds = [];
        }
      }
      state.wall = pickIds([W(6), W(7), W(8), W(9), P(4), P(5), P(6), P(7), P(8), P(9), S(4), S(5), S(6), ZHONG], used);
      applyTurnAction(state, d, { type: 'concealed_kong', kind: EAST });
      const drop = state.players[d]!.hand.find((id) => tileKindOf(id) === W(5))!;
      applyTurnAction(state, d, { type: 'discard', tileId: drop });

      expect(state.dealerRotations).toBe(i);
      if (i < 4) {
        expect(state.phase).toBe('round_over');
        startNextRound(state);
      } else {
        expect(state.phase).toBe('match_over');
        expect(state.roundResult?.matchFinishedAfterRound).toBe(true);
      }
    }
  });

  it('autoStepTing: false 模式下报听下家不会在同帧吞掉玩家 lastDiscard，且自摸仍立即自动胡牌', () => {
    const state = setupCustomRound({
      dealerSeat: 0,
      hands: [
        [W(1), W(2), W(3), P(4), P(5), P(6), S(1), S(2), S(3), EAST, EAST, EAST, SOUTH, WEST],
        [W(4), W(5), W(6), P(1), P(2), P(3), S(4), S(5), S(6), SOUTH, SOUTH, SOUTH, S(9)],
        [W(7), W(8), W(9), P(7), P(8), P(9), S(4), S(5), S(6), NORTH, NORTH, NORTH, ZHONG],
        [W(1), W(2), W(3), P(1), P(2), P(3), S(7), S(8), S(9), BAI, BAI, BAI, NORTH],
      ],
      wallTailToHead: [W(5), S(9)],
    });
    state.config.autoStepTing = false;
    // 座位 1 为 AI 对手，已报听，听 9条
    state.players[1]!.isHuman = false;
    state.players[1]!.isTing = true;
    state.players[1]!.tingAnalysis = {
      structuralWaits: [S(9)],
      selfDrawWaits: [S(9)],
      discardWaits: [S(9)],
      canDeclareTing: true,
    };

    const westId = state.players[0]!.hand.find((id) => tileKindOf(id) === WEST)!;
    applyTurnAction(state, 0, { type: 'discard', tileId: westId });

    // 关键断言：lastDiscard 严格保留玩家0打出的西风，不会同帧被座位1覆盖
    expect(state.lastDiscard?.seat).toBe(0);
    expect(state.lastDiscard?.kind).toBe(WEST);
    expect(state.phase).toBe('awaiting_turn_action');
    expect(state.currentTurnSeat).toBe(1);

    // 座位 1 摸到了 W(5) 未胡，手动步进 ting_auto_pass 后才会轮转到座位 2
    applyTurnAction(state, 1, { type: 'ting_auto_pass' });
    expect(state.lastDiscard?.seat).toBe(1);
    expect(state.lastDiscard?.kind).toBe(W(5));
    expect(state.currentTurnSeat).toBe(2);

    // 下一轮玩家 1 若摸到自摸口 S(9)，仍立即自动自摸胡牌
    const p1 = state.players[1]!;
    state.currentTurnSeat = 0;
    state.phase = 'awaiting_turn_action';
    const s9WallIdx = state.wall.findIndex((id) => tileKindOf(id) === S(9));
    expect(s9WallIdx).toBeGreaterThanOrEqual(0);
    const s9Tile = state.wall.splice(s9WallIdx, 1)[0]!;
    state.wall.unshift(s9Tile);
    const eastId = state.players[0]!.hand.find((id) => tileKindOf(id) === EAST)!;
    // 玩家0随便从牌墙尾部补1张保证14张再出牌
    state.players[0]!.hand.push(state.wall.pop()!);
    applyTurnAction(state, 0, { type: 'discard', tileId: eastId });
    expect(state.phase).toBe('round_over');
    expect(state.roundResult?.winnerSeat).toBe(1);
    expect(state.roundResult?.isSelfDraw).toBe(true);
    expect(p1.score).toBeGreaterThan(0);
  });

  it('实体麻将“留七整墩”规则：1次杠留15张荒庄，2次杠拿走残张恢复留14张', () => {
    expect(getReservedWallCount(0)).toBe(14);
    expect(getReservedWallCount(1)).toBe(15);
    expect(getReservedWallCount(2)).toBe(14);
    expect(getReservedWallCount(3)).toBe(15);

    // 场景1：1次杠后剩15张 -> 单张不算墩，正常摸牌前直接荒庄
    const state1 = createMatch({ targetCircles: 2, seed: 303, humanSeat: 0 });
    const d1 = state1.dealerSeat;
    const p1 = state1.players[d1]!;
    const used1 = new Set<TileId>();
    p1.hand = pickIds([EAST, EAST, EAST, EAST, W(1), W(2), W(3), P(4), P(5), P(6), S(7), S(8), S(9), W(5)], used1);
    p1.melds = [];
    p1.drawnTileId = p1.hand[13]!;
    for (let s = 0; s < 4; s++) {
      if (s !== d1) {
        state1.players[s]!.hand = pickIds([W(1), W(2), W(3), P(1), P(2), P(3), S(1), S(2), S(3), SOUTH, WEST, NORTH, BAI], used1);
      }
    }
    // 置入 16 张牌墙 -> 杠完从尾摸1张后剩 15 张，wallTailDrawnCount=1 -> 留15张 -> 出牌后立即荒庄
    state1.wall = pickIds([W(4), W(6), W(7), W(8), W(9), P(4), P(5), P(6), P(7), P(8), P(9), S(4), S(5), S(6), ZHONG, ZHONG], used1);
    state1.initialWallLength = state1.wall.length;

    applyTurnAction(state1, d1, { type: 'concealed_kong', kind: EAST });
    expect(state1.wallTailDrawnCount).toBe(1);
    expect(state1.wall.length).toBe(15);

    const drop1 = state1.players[d1]!.hand.find((id) => tileKindOf(id) === W(5))!;
    applyTurnAction(state1, d1, { type: 'discard', tileId: drop1 });
    expect(state1.phase).toBe('round_over');
    expect(state1.roundResult?.outcome).toBe('draw');

    // 场景2：2次杠后剩15张 -> 残张已被拿走，剩7整墩(14张)，第15张仍可摸牌，摸完剩14张才荒庄
    const state2 = createMatch({ targetCircles: 2, seed: 404, humanSeat: 0 });
    const d2 = state2.dealerSeat;
    const p2 = state2.players[d2]!;
    const used2 = new Set<TileId>();
    p2.hand = pickIds([EAST, EAST, EAST, EAST, SOUTH, SOUTH, SOUTH, SOUTH, W(1), W(2), W(3), P(4), P(5), P(6)], used2);
    p2.melds = [];
    p2.drawnTileId = p2.hand[13]!;
    for (let s = 0; s < 4; s++) {
      if (s !== d2) {
        state2.players[s]!.hand = pickIds([W(1), W(2), W(3), P(1), P(2), P(3), S(1), S(2), S(3), WEST, NORTH, ZHONG, BAI], used2);
      }
    }
    // 置入 17 张牌墙 -> 连续2次暗杠从尾拿2张后剩 15 张，wallTailDrawnCount=2 -> 留14张 -> 下一家还能正常摸第15张！
    state2.wall = pickIds([W(4), W(6), W(7), W(8), W(9), P(7), P(8), P(9), S(4), S(5), S(6), S(7), S(8), S(9), W(5), W(5), W(5)], used2);
    state2.initialWallLength = state2.wall.length;

    applyTurnAction(state2, d2, { type: 'concealed_kong', kind: EAST });
    applyTurnAction(state2, d2, { type: 'concealed_kong', kind: SOUTH });
    expect(state2.wallTailDrawnCount).toBe(2);
    expect(state2.wall.length).toBe(15);

    const drop2 = state2.players[d2]!.hand.find((id) => tileKindOf(id) === P(6))!;
    applyTurnAction(state2, d2, { type: 'discard', tileId: drop2 });
    // 下家正常摸到第15张，牌墙剩14张，游戏继续，没有荒庄！
    expect(state2.phase).toBe('awaiting_turn_action');
    expect(state2.wallHeadDrawnCount).toBe(1);
    expect(state2.wall.length).toBe(14);
  });

  it('未报听点炮一包三（包胡包杠）：包赔他家全部杠分且自己本局杠作废退回，对比已报听点炮不重算', () => {
    // 场景A：座位1暗杠5万(+30)，座位3暗杠东风(+60)，随后座位3未报听点炮7条给已听座位2（庄为座位1）
    const stateBao = setupCustomRound({
      dealerSeat: 1,
      hands: [
        [W(1), W(2), W(3), P(1), P(2), P(3), S(1), S(2), S(3), SOUTH, SOUTH, WEST, NORTH],
        [W(5), W(5), W(5), W(5), W(4), W(6), P(1), P(2), P(3), S(1), S(2), S(3), WEST, BAI],
        [P(4), P(5), P(6), P(7), P(8), P(9), S(4), S(5), S(6), ZHONG, ZHONG, ZHONG, S(7)],
        [EAST, EAST, EAST, EAST, W(7), W(8), W(9), P(1), P(2), P(3), S(8), S(9), S(7)],
      ],
      wallTailToHead: [W(9), NORTH],
    });

    // 座位1暗杠5万 (局内暂存杠分 +30，总分暂不动)
    applyTurnAction(stateBao, 1, { type: 'concealed_kong', kind: W(5) });
    expect(stateBao.players.map((p) => p.score)).toEqual([0, 0, 0, 0]);
    expect(stateBao.roundKongDeltas).toEqual([-10, 30, -10, -10]);
    const baiId = stateBao.players[1]!.hand.find((id) => tileKindOf(id) === BAI)!;
    applyTurnAction(stateBao, 1, { type: 'discard', tileId: baiId });

    // 座位2摸到 W(9)，扣 W(9) 报听（单听 S(7)）
    expect(stateBao.currentTurnSeat).toBe(2);
    const w9Id = stateBao.players[2]!.hand.find((id) => tileKindOf(id) === W(9))!;
    applyTurnAction(stateBao, 2, { type: 'discard', tileId: w9Id, declareTing: true });
    expect(stateBao.players[2]!.isTing).toBe(true);

    // 座位3（未报听）暗杠东风 (局内暂存杠分累计 [-30, 10, -30, 50])，随后打 7条 点炮
    expect(stateBao.currentTurnSeat).toBe(3);
    applyTurnAction(stateBao, 3, { type: 'concealed_kong', kind: EAST });
    expect(stateBao.players.map((p) => p.score)).toEqual([0, 0, 0, 0]);
    expect(stateBao.roundKongDeltas).toEqual([-30, 10, -30, 50]);

    const s7Id = stateBao.players[3]!.hand.find((id) => tileKindOf(id) === S(7))!;
    applyTurnAction(stateBao, 3, { type: 'discard', tileId: s7Id });
    expect(stateBao.phase).toBe('awaiting_claim');
    submitClaimDecision(stateBao, 2, { type: 'hu' });

    expect(stateBao.phase).toBe('round_over');
    expect(stateBao.roundResult?.discarderWasTing).toBe(false);
    // 座位3自己东风暗杠作废，座位1五万暗杠 +30 由座位3一人全包
    expect(stateBao.roundResult?.kongDeltas).toEqual([0, 30, 0, -30]);
    // 闲家座位2胡 7条，庄在座位1：0份7 + 1份(7+5) + 3份7 = 26
    expect(stateBao.roundResult?.huDeltas).toEqual([0, 0, 26, -26]);
    expect(stateBao.roundResult?.totalRoundDeltas).toEqual([0, 30, 26, -56]);
    expect(stateBao.players.map((p) => p.score)).toEqual([0, 30, 26, -56]);

    // 场景B（对比）：座位3已经报听，同样发生暗杠并点炮 7条 -> 不触发一包三，各付各杠分与胡牌分
    const stateTing = setupCustomRound({
      dealerSeat: 1,
      hands: [
        [W(1), W(2), W(3), P(1), P(2), P(3), S(1), S(2), S(3), WEST, WEST, NORTH, NORTH],
        [W(5), W(5), W(5), W(5), W(4), W(6), P(1), P(2), P(3), S(1), S(2), S(3), WEST, BAI],
        [P(4), P(5), P(6), P(7), P(8), P(9), S(4), S(5), S(6), ZHONG, ZHONG, ZHONG, S(7)],
        [EAST, EAST, EAST, W(1), W(2), W(3), P(4), P(5), P(6), SOUTH, SOUTH, SOUTH, W(8)],
      ],
      wallTailToHead: [W(9), EAST],
    });
    // 把最后两张牌尾确定下来：倒数第1张用于座位1暗杠补牌，倒数第2张 S(7) 用于座位3暗杠补牌并自动打出
    const tailFor1 = stateTing.wall.findIndex((id) => tileKindOf(id) === W(7));
    const tail1Tile = stateTing.wall.splice(tailFor1, 1)[0]!;
    const tailFor3 = stateTing.wall.findIndex((id) => tileKindOf(id) === S(7));
    const tail3Tile = stateTing.wall.splice(tailFor3, 1)[0]!;
    stateTing.wall.push(tail3Tile, tail1Tile);

    // 先预设座位3已报听（单听 W(8)）
    stateTing.players[3]!.isTing = true;
    stateTing.players[3]!.tingAnalysis = {
      structuralWaits: [W(8)],
      selfDrawWaits: [W(8)],
      discardWaits: [W(8)],
      canDeclareTing: true,
    };

    applyTurnAction(stateTing, 1, { type: 'concealed_kong', kind: W(5) });
    const baiId2 = stateTing.players[1]!.hand.find((id) => tileKindOf(id) === BAI)!;
    applyTurnAction(stateTing, 1, { type: 'discard', tileId: baiId2 });

    const w9Id2 = stateTing.players[2]!.hand.find((id) => tileKindOf(id) === W(9))!;
    applyTurnAction(stateTing, 2, { type: 'discard', tileId: w9Id2, declareTing: true });

    // 座位3在已报听状态下摸进第4张 EAST 并暗杠 -> 补牌摸到 S(7) 自动打出点炮
    expect(stateTing.currentTurnSeat).toBe(3);
    applyTurnAction(stateTing, 3, { type: 'concealed_kong', kind: EAST });
    expect(stateTing.phase).toBe('awaiting_claim');
    submitClaimDecision(stateTing, 2, { type: 'hu' });

    expect(stateTing.phase).toBe('round_over');
    expect(stateTing.roundResult?.discarderWasTing).toBe(true);
    // 已报听点炮：各自杠分保留 [-30, 10, -30, 50]，胡牌分三家各付 [-7, -12, 26, -7]
    expect(stateTing.roundResult?.kongDeltas).toEqual([-30, 10, -30, 50]);
    expect(stateTing.roundResult?.huDeltas).toEqual([-7, -12, 26, -7]);
    expect(stateTing.roundResult?.totalRoundDeltas).toEqual([-37, -2, -4, 43]);
    expect(stateTing.players.map((p) => p.score)).toEqual([-37, -2, -4, 43]);
  });

  it('胡优先于碰直接截断：当他家选胡且无更近胡家时，立即结算胡牌，无需等待可碰玩家点过', () => {
    const state = setupCustomRound({
      dealerSeat: 3,
      hands: [
        // 座位0 手里有两张 7条，未报听（可碰）
        [W(1), W(2), W(3), P(1), P(2), P(3), S(1), S(2), S(3), SOUTH, SOUTH, S(7), S(7)],
        [W(4), W(5), W(6), P(4), P(5), P(6), S(4), S(5), S(6), WEST, WEST, WEST, NORTH],
        // 座位2 已报听，单听 7条（可胡）
        [W(7), W(8), W(9), P(7), P(8), P(9), S(4), S(5), S(6), ZHONG, ZHONG, ZHONG, S(7)],
        // 座位3 打出 7条
        [W(1), W(2), W(3), P(1), P(2), P(3), S(1), S(2), S(3), EAST, EAST, EAST, BAI, S(7)],
      ],
    });
    state.players[2]!.isTing = true;
    state.players[2]!.tingAnalysis = {
      structuralWaits: [S(7)],
      selfDrawWaits: [S(7)],
      discardWaits: [S(7)],
      canDeclareTing: true,
    };

    const s7Id = state.players[3]!.hand.find((id) => tileKindOf(id) === S(7))!;
    applyTurnAction(state, 3, { type: 'discard', tileId: s7Id });

    expect(state.phase).toBe('awaiting_claim');
    expect(state.pendingClaim?.eligibleSeats).toEqual([0, 2]);
    expect(state.pendingClaim?.optionsBySeat[0]).toEqual(['pong', 'pass']);
    expect(state.pendingClaim?.optionsBySeat[2]).toEqual(['hu', 'pass']);

    // 即使座位0尚未提交碰/过决策，座位2一旦选胡立刻截断结算
    submitClaimDecision(state, 2, { type: 'hu' });
    expect(state.phase).toBe('round_over');
    expect(state.roundResult?.winnerSeat).toBe(2);
    expect(state.pendingClaim).toBeNull();
  });

  it('多人可胡时，逆时针最近的可胡玩家一旦选胡立即截胡结算，无需等待更远家', () => {
    const state = setupCustomRound({
      dealerSeat: 0,
      hands: [
        [W(1), W(2), W(3), P(4), P(5), P(6), S(1), S(2), S(3), EAST, EAST, SOUTH, WEST, S(9)],
        [W(4), W(5), W(6), P(1), P(2), P(3), S(4), S(5), S(6), SOUTH, SOUTH, NORTH, NORTH],
        [W(7), W(8), W(9), P(7), P(8), P(9), S(1), S(2), S(3), WEST, WEST, WEST, S(9)],
        [W(1), W(2), W(3), P(1), P(2), P(3), S(4), S(5), S(6), ZHONG, ZHONG, ZHONG, S(9)],
      ],
    });
    state.players[2]!.isTing = true;
    state.players[3]!.isTing = true;

    const s9Id = state.players[0]!.hand.find((id) => tileKindOf(id) === S(9))!;
    applyTurnAction(state, 0, { type: 'discard', tileId: s9Id });
    expect(state.pendingClaim?.eligibleSeats).toEqual([2, 3]);

    // 较近的座位2率先选胡 -> 无需等待座位3，直接结算
    submitClaimDecision(state, 2, { type: 'hu' });
    expect(state.phase).toBe('round_over');
    expect(state.roundResult?.winnerSeat).toBe(2);
  });

  it('人类玩家报听后摸到自摸牌可选择「过」继续摸打，后续再摸可自摸牌可手动点「自摸」胡牌', () => {
    const state = setupCustomRound({
      dealerSeat: 3,
      hands: [
        // 人类座位0 已听 4条(自摸4点) 和 7条(7点)：[W1..3, P1..3, EAST*3, ZHONG*2, S5, S6] 缺 S4/S7
        [W(1), W(2), W(3), P(1), P(2), P(3), EAST, EAST, EAST, ZHONG, ZHONG, S(5), S(6)],
        [W(4), W(5), W(6), P(4), P(5), P(6), S(1), S(2), S(3), SOUTH, SOUTH, SOUTH, WEST],
        [W(7), W(8), W(9), P(7), P(8), P(9), S(4), S(5), S(6), NORTH, NORTH, NORTH, ZHONG],
        [W(1), W(2), W(3), P(1), P(2), P(3), S(7), S(8), S(9), BAI, BAI, BAI, NORTH, W(9)],
      ],
      wallTailToHead: [S(4), W(8), P(8), S(8), S(7)],
    });
    state.players[0]!.isHuman = true;
    state.players[0]!.isTing = true;
    state.players[0]!.tingAnalysis = {
      structuralWaits: [S(4), S(7)],
      selfDrawWaits: [S(4), S(7)],
      discardWaits: [S(7)],
      canDeclareTing: true,
    };
    state.config.autoStepTing = false;

    // 座位3打出 W(9)，轮到人类座位0摸牌：摸到 S(4)（4点可自摸）
    const w9Id = state.players[3]!.hand.find((id) => tileKindOf(id) === W(9))!;
    applyTurnAction(state, 3, { type: 'discard', tileId: w9Id });

    // 关键断言：人类摸到 S(4) 不会直接自摸结束，而是停在 awaiting_turn_action 等待选择「自摸」或「过」
    expect(state.phase).toBe('awaiting_turn_action');
    expect(state.currentTurnSeat).toBe(0);
    expect(tileKindOf(state.players[0]!.drawnTileId!)).toBe(S(4));
    const legal1 = getLegalTurnActions(state, 0);
    expect(legal1.canSelfDrawHu).toBe(true);
    expect(legal1.mustChooseTingAutoPass).toBe(true);

    // 人类选择「过」(ting_auto_pass)，不胡 4条，打出 4条 继续
    applyTurnAction(state, 0, { type: 'ting_auto_pass' });
    expect(state.phase).toBe('awaiting_turn_action');
    expect(state.lastDiscard?.seat).toBe(0);
    expect(state.lastDiscard?.kind).toBe(S(4));
    expect(state.players[0]!.isTing).toBe(true);

    // AI 三家各出1张无人响应，轮回人类摸到 S(7)
    for (const s of [1, 2, 3] as const) {
      const dropId = state.players[s]!.drawnTileId!;
      applyTurnAction(state, s, { type: 'discard', tileId: dropId });
      while (state.phase === 'awaiting_claim' && state.pendingClaim) {
        for (const es of state.pendingClaim.eligibleSeats) {
          if (!state.pendingClaim.decisions[es]) {
            submitClaimDecision(state, es, { type: 'pass' });
          }
        }
      }
    }

    expect(state.phase).toBe('awaiting_turn_action');
    expect(state.currentTurnSeat).toBe(0);
    expect(tileKindOf(state.players[0]!.drawnTileId!)).toBe(S(7));
    expect(getLegalTurnActions(state, 0).canSelfDrawHu).toBe(true);

    // 人类点击「自摸」胡牌！
    applyTurnAction(state, 0, { type: 'self_draw_hu' });
    expect(state.phase).toBe('round_over');
    expect(state.roundResult?.winnerSeat).toBe(0);
    expect(state.roundResult?.isSelfDraw).toBe(true);
    expect(state.roundResult?.winTile).toBe(S(7));
  });

  it('2.0 关闭庄家连庄（allowDealerStreak: false）：庄胡或荒庄无杠也固定每局轮庄，1圈严格4局', () => {
    const state = createMatch({
      targetCircles: 1,
      seed: 2026,
      humanSeat: null,
      rules: { allowDealerStreak: false },
    });
    expect(state.dealerRotations).toBe(0);

    for (let round = 1; round <= 4; round++) {
      const startDealer = state.dealerSeat;
      // 置空成牌墙<=14 直接制造“荒庄无杠”
      state.wall = state.wall.slice(0, 14);
      state.roundHadKong = false;
      const dId = state.players[startDealer]!.hand[0]!;
      applyTurnAction(state, startDealer, { type: 'discard', tileId: dId });
      while (state.phase === 'awaiting_claim' && state.pendingClaim) {
        for (const es of state.pendingClaim.eligibleSeats) {
          if (!state.pendingClaim.decisions[es]) {
            submitClaimDecision(state, es, { type: 'pass' });
          }
        }
      }
      expect(state.roundResult?.outcome).toBe('draw');
      expect(state.roundResult?.dealerRotated).toBe(true);
      expect(state.dealerRotations).toBe(round);
      expect(state.dealerSeat).toBe((startDealer + 1) % 4);

      if (round < 4) {
        expect(state.phase).toBe('round_over');
        startNextRound(state);
      } else {
        expect(state.phase).toBe('match_over');
        expect(state.roundResult?.matchFinishedAfterRound).toBe(true);
      }
    }
  });

  it('2.0 听前点杠包杠 + 持久初始积分：未听点杠一人包，后若未报听点炮一包三则包杠改由炮家赔', () => {
    const state = setupCustomRound({
      dealerSeat: 0,
      hands: [
        // 座位0（未报听）打出 W(4) 给座位1明杠
        [W(1), W(2), W(3), P(1), P(2), P(3), S(1), S(2), S(3), SOUTH, SOUTH, WEST, NORTH, W(4)],
        // 座位1 持有3张 W(4)
        [W(4), W(4), W(4), W(7), W(8), P(4), P(5), P(6), S(4), S(5), S(6), WEST, WEST],
        // 座位2 已听 S(7)
        [P(7), P(8), P(9), S(4), S(5), S(6), EAST, EAST, EAST, ZHONG, ZHONG, ZHONG, S(7)],
        // 座位3（未报听）等会打出 S(7) 点炮一包三
        [W(7), W(8), W(9), P(1), P(2), P(3), S(8), S(9), BAI, BAI, NORTH, NORTH, S(7)],
      ],
      wallTailToHead: [EAST, NORTH],
    });
    state.config.rules.baoExposedKongBeforeTing = true;
    state.players[0]!.score = 200;
    state.players[1]!.score = 350;
    state.players[2]!.score = 120;
    state.players[3]!.score = -40;
    const initialSum = 200 + 350 + 120 - 40;

    state.players[2]!.isTing = true;
    state.players[2]!.tingAnalysis = {
      structuralWaits: [S(7)],
      selfDrawWaits: [S(7)],
      discardWaits: [S(7)],
      canDeclareTing: true,
    };

    // 1. 座位0（未报听）打出 W(4) -> 座位1明杠 -> 待结算杠分座位0独担 -12，总分待局末统一计算
    const w4Id = state.players[0]!.hand.find((id) => tileKindOf(id) === W(4))!;
    applyTurnAction(state, 0, { type: 'discard', tileId: w4Id });
    expect(state.phase).toBe('awaiting_claim');
    submitClaimDecision(state, 1, { type: 'exposed_kong' });

    expect(state.players.map((p) => p.score)).toEqual([200, 350, 120, -40]);
    expect(state.roundKongDeltas).toEqual([-12, 12, 0, 0]);
    expect(state.players.reduce((a, p) => a + p.score, 0)).toBe(initialSum);

    // 座位1打一张安全牌 NORTH，座位2摸走 EAST 自动打 EAST，轮到座位3摸 NORTH 后打 S(7) 点炮一包三
    const northFrom1 = state.players[1]!.drawnTileId!;
    applyTurnAction(state, 1, { type: 'discard', tileId: northFrom1 });
    while (state.phase === 'awaiting_claim' && state.pendingClaim) {
      for (const es of state.pendingClaim.eligibleSeats) {
        if (!state.pendingClaim.decisions[es]) {
          submitClaimDecision(state, es, { type: 'pass' });
        }
      }
    }
    // 座位2是人类/isHuman=true不会在autoStep自动过? 这里若停在座位2则帮点 ting_auto_pass
    if (state.phase === 'awaiting_turn_action' && state.currentTurnSeat === 2) {
      applyTurnAction(state, 2, { type: 'ting_auto_pass' });
      while (state.pendingClaim !== null) {
        for (const es of state.pendingClaim.eligibleSeats) {
          if (!state.pendingClaim.decisions[es]) {
            submitClaimDecision(state, es, { type: 'pass' });
          }
        }
      }
    }

    expect(state.currentTurnSeat).toBe(3);
    const s7From3 = state.players[3]!.hand.find((id) => tileKindOf(id) === S(7))!;
    applyTurnAction(state, 3, { type: 'discard', tileId: s7From3 });
    expect(state.phase).toBe('awaiting_claim');
    submitClaimDecision(state, 2, { type: 'hu' });

    expect(state.phase).toBe('round_over');
    // 座位3未报听点炮一包三：座位0之前包的 -12 全额退回，改由座位3包赔给座位1（+12）
    expect(state.roundResult?.kongDeltas).toEqual([0, 12, 0, -12]);
    // 座位2闲家胡 7条，庄在座位0：庄12 + 闲1(7) + 闲3(7) = 26，由座位3全包
    expect(state.roundResult?.huDeltas).toEqual([0, 0, 26, -26]);
    expect(state.roundResult?.totalRoundDeltas).toEqual([0, 12, 26, -38]);
    expect(state.players.map((p) => p.score)).toEqual([200, 362, 146, -78]);
    expect(state.players.reduce((a, p) => a + p.score, 0)).toBe(initialSum);
  });

  it('可见余0禁止报听、他家暗杠视为未知余4仍可报听、claimed弃牌不重复扣减余张', () => {
    // 场景1：听 3万/6万，场上6万已明杠4张（余0）-> 不可扣白板报听
    const stateExposed = createMatch({ targetCircles: 1, seed: 801, humanSeat: 0 });
    const used1 = new Set<TileId>();
    const p0Exposed = stateExposed.players[0]!;
    p0Exposed.hand = pickIds(
      [W(1), W(2), W(3), W(4), W(5), P(1), P(2), P(3), S(1), S(2), S(3), SOUTH, SOUTH, BAI],
      used1
    );
    p0Exposed.drawnTileId = p0Exposed.hand[13]!;
    p0Exposed.melds = [];
    stateExposed.players[1]!.melds = [
      {
        type: 'exposed_kong',
        kind: W(6),
        tileIds: pickIds([W(6), W(6), W(6), W(6)], used1),
        fromSeat: 2,
      },
    ];
    stateExposed.players[2]!.discards.push({
      tileId: stateExposed.players[1]!.melds[0]!.tileIds[3]!,
      kind: W(6),
      isTingDiscard: false,
      claimed: true,
    });
    stateExposed.currentTurnSeat = 0;
    stateExposed.phase = 'awaiting_turn_action';

    expect(getRemainingTileCountsForSeat(stateExposed, 0)[W(6)]).toBe(0);
    const legal1 = getLegalTurnActions(stateExposed, 0);
    expect(legal1.tingDiscardOptions.some((o) => o.discardKind === BAI)).toBe(false);
    const baiId1 = p0Exposed.hand[13]!;
    expect(() =>
      applyTurnAction(stateExposed, 0, { type: 'discard', tileId: baiId1, declareTing: true })
    ).toThrow();

    // 场景2：同样听 3万/6万，他家暗杠 6万 -> 己方视角仍显示 6万 余4，可以正常报听
    const stateConcealed = createMatch({ targetCircles: 1, seed: 802, humanSeat: 0 });
    const used2 = new Set<TileId>();
    const p0Concealed = stateConcealed.players[0]!;
    p0Concealed.hand = pickIds(
      [W(1), W(2), W(3), W(4), W(5), P(1), P(2), P(3), S(1), S(2), S(3), SOUTH, SOUTH, BAI],
      used2
    );
    p0Concealed.drawnTileId = p0Concealed.hand[13]!;
    p0Concealed.melds = [];
    stateConcealed.players[1]!.melds = [
      {
        type: 'concealed_kong',
        kind: W(6),
        tileIds: pickIds([W(6), W(6), W(6), W(6)], used2),
        fromSeat: null,
      },
    ];
    stateConcealed.currentTurnSeat = 0;
    stateConcealed.phase = 'awaiting_turn_action';

    expect(getRemainingTileCountsForSeat(stateConcealed, 0)[W(6)]).toBe(4);
    const legal2 = getLegalTurnActions(stateConcealed, 0);
    expect(legal2.tingDiscardOptions.some((o) => o.discardKind === BAI)).toBe(true);
    const baiId2 = p0Concealed.hand[13]!;
    applyTurnAction(stateConcealed, 0, { type: 'discard', tileId: baiId2, declareTing: true });
    expect(p0Concealed.isTing).toBe(true);
    expect(p0Concealed.tingAnalysis?.discardWaits).toContain(W(6));

    // 场景3：claimed=true 的弃牌已被碰牌副露计入 3 张，不能重复扣减成余 0
    const statePong = createMatch({ targetCircles: 1, seed: 803, humanSeat: 0 });
    const used3 = new Set<TileId>();
    statePong.players[0]!.hand = pickIds(
      [W(1), W(2), W(3), P(1), P(2), P(3), S(1), S(2), S(3), SOUTH, SOUTH, WEST, NORTH],
      used3
    );
    statePong.players[0]!.melds = [];
    const pongIds = pickIds([W(6), W(6), W(6)], used3);
    statePong.players[1]!.melds = [
      {
        type: 'pong',
        kind: W(6),
        tileIds: pongIds,
        fromSeat: 2,
      },
    ];
    statePong.players[2]!.discards = [
      {
        tileId: pongIds[2]!,
        kind: W(6),
        isTingDiscard: false,
        claimed: true,
      },
    ];
    expect(getRemainingTileCountsForSeat(statePong, 0)[W(6)]).toBe(1);
  });
});

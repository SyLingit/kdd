import { describe, expect, it } from 'vitest';
import {
  applyTurnAction, chooseAiClaimAction, chooseAiTurnAction, createAiView, createMatch,
  countTiles, getLegalTurnActions, getTingAnalysis, runAiStep, runFullRoundWithAi, submitClaimDecision, tileKindOf,
  type AiDecisionLog, type AiDifficulty, type AiPersonalityId, type GameState, type SeatIndex,
} from '../src/engine/index.ts';

const W6 = 5;
const BAI = 33;
const single = [0, 1, 2, 3, 4, 9, 10, 11, 18, 19, 20, 28, 28, BAI];
const twoChoices = [3, 4, 4, 9, 10, 11, 18, 19, 20, 24, 25, 26, 27, 27];

function kongFixture(
  hand = single,
  type: 'concealed_kong' | 'exposed_kong' = 'concealed_kong',
  opponent?: { hand: number[]; sealed: number }
) {
  const state = createMatch({ targetCircles: null, humanSeat: null, seed: 802, autoStepTing: false });
  state.currentTurnSeat = 0;
  const deck = Array.from({ length: 136 }, (_, i) => i);
  function take(kind: number) {
    const i = deck.findIndex(id => tileKindOf(id) === kind);
    if (i < 0) throw Error('牌例重复用牌');
    return deck.splice(i, 1)[0]!;
  }
  const me = state.players[0];
  me.hand = hand.map(take);
  me.drawnTileId = me.hand.at(-1)!;
  const tileIds = [W6, W6, W6, W6].map(take);
  state.players[1].melds = [{ type, kind: W6, tileIds, fromSeat: type === 'exposed_kong' ? 2 : null }];
  if (type === 'exposed_kong') {
    state.players[2].discards.push({ tileId: tileIds[0]!, kind: W6, claimed: true, isTingDiscard: false });
  }
  if (opponent) {
    const p = state.players[2];
    p.hand = opponent.hand.map(take);
    p.drawnTileId = null;
    p.isTing = true;
    p.tingAnalysis = getTingAnalysis(countTiles(p.hand), []);
    expect(p.tingAnalysis.canDeclareTing).toBe(true);
    const id = take(opponent.sealed);
    p.discards.push({ kind: opponent.sealed, tileId: id, isTingDiscard: true, claimed: false });
  }
  for (const p of state.players.slice(1)) {
    if (p.seat === 2 && opponent) continue;
    p.hand = deck.splice(0, p.seat === 1 ? 10 : 13);
    p.drawnTileId = null;
  }
  state.wall = deck;
  return state;
}

describe('AI 对照开关', () => {
  it('默认沿用旧策略，按席位覆盖整桌参数且不污染下一次选择', () => {
    const state = kongFixture(twoChoices);
    const original = structuredClone(state);
    const oldAction = { type: 'discard', tileId: state.players[0].hand[1], declareTing: true };
    const candidate = { type: 'discard', tileId: state.players[0].hand[0], declareTing: true };
    expect(chooseAiTurnAction(state, 0)).toEqual(oldAction);
    expect(chooseAiTurnAction(state, 0, { strategy: 'candidate' })).toEqual(candidate);
    expect(chooseAiTurnAction(state, 0, { strategy: 'candidate', bySeat: { 0: 'baseline' } })).toEqual(oldAction);
    expect(chooseAiTurnAction(state, 0)).toEqual(oldAction);
    expect(state).toEqual(original);
    runAiStep(state, { bySeat: { 0: 'candidate' } });
    expect(state.players[0].discards[0]).toMatchObject({ kind: 3, isTingDiscard: true });
  });

  it('整局推进传递席位配置，默认首局与旧版一致', () => {
    const state = createMatch({ targetCircles: null, seed: 20261214, humanSeat: null, autoStepTing: false });
    const other = structuredClone(state);
    runFullRoundWithAi(state);
    expect(state.roundResult?.totalRoundDeltas).toEqual([35, 54, -89, 0]);
    const logs: AiDecisionLog[] = [];
    const steps = runFullRoundWithAi(other, 1000, {
      bySeat: { 2: 'candidate' },
      onDecision: entry => logs.push(entry),
    });
    expect(logs).toHaveLength(steps);
    expect(logs.some(e => e.seat === 2)).toBe(true);
    for (const e of logs) expect(e.strategy).toBe(e.seat === 2 ? 'candidate' : 'baseline');
  });
});

describe('本席信息与本地暗杠玩法', () => {
  it('暗杠六万允许扣白报听三六万，明杠则不允许', () => {
    const state = kongFixture();
    const legal = getLegalTurnActions(state, 0);
    const view = createAiView(state, 0);
    expect(view.ruleRemaining[W6]).toBe(4);
    expect(view.strategyRemaining[W6]).toBe(0);
    expect(view.legal).toEqual(legal);
    const owner = createAiView(state, 1);
    expect(owner.ruleRemaining[W6]).toBe(0);
    expect(owner.strategyRemaining[W6]).toBe(0);
    const action = chooseAiTurnAction(state, 0, { strategy: 'candidate' });
    expect(action).toMatchObject({ type: 'discard', declareTing: true });
    expect(getLegalTurnActions(state, 0)).toEqual(legal);
    applyTurnAction(state, 0, action);
    expect(state.players[0].tingAnalysis).toMatchObject({ discardWaits: [W6], selfDrawWaits: [2, W6] });
    const exposed = createAiView(kongFixture(single, 'exposed_kong'), 0);
    expect(exposed.ruleRemaining[W6]).toBe(0);
    expect(exposed.strategyRemaining[W6]).toBe(0);
    expect(exposed.legal.tingDiscardOptions).toHaveLength(0);
  });

  it('AI 只使用自己的手牌和听口，公开副露不带实体编号，修改快照不会改牌局', () => {
    const state = kongFixture(twoChoices);
    const me = state.players[0];
    const hidden = state.players[2];
    hidden.isTing = true;
    const id = state.wall.pop()!;
    hidden.discards.push({ kind: tileKindOf(id), tileId: id, isTingDiscard: true, claimed: false });
    const original = structuredClone(state);
    const view = createAiView(state, 0);
    expect(view.self.hand).toEqual(me.hand);
    expect(view.players[1]?.melds).toEqual([{ type: 'concealed_kong', kind: W6, fromSeat: null }]);
    expect(view.players[2]?.discards).toEqual([{ kind: null, isTingDiscard: true, claimed: false }]);
    expect(createAiView(state, 2).players[2]?.discards[0]?.kind).toBe(tileKindOf(id));
    for (const key of ['wall', 'config', 'rngState', 'scoreEvents', 'lastDiscard', 'roundHistory']) {
      expect(view).not.toHaveProperty(key);
    }
    for (const p of view.players) {
      expect(p).not.toHaveProperty('hand');
      expect(p).not.toHaveProperty('tingAnalysis');
    }
    view.self.hand.pop();
    view.players[1]!.melds[0]!.kind = 0;
    view.legal.canDiscardTileIds.length = 0;
    view.rules.additiveBonuses.sevenPairs = 80;
    view.strategyRemaining[W6] = 1;
    expect(view.ruleRemaining[W6]).toBe(4);
    expect(state).toEqual(original);
  });

  it('已报听后再遇暗杠，不撤听，仍可自摸三万', () => {
    const state = kongFixture();
    const p = state.players[0];
    // 下家持三张六万，报听后摸到第四张并暗杠。本席下次正常摸到三万。
    const next = state.players[1];
    const tiles = next.melds.pop()!.tileIds;
    const threeIndex = next.hand.findIndex(id => tileKindOf(id) === 2);
    expect(threeIndex).toBeGreaterThanOrEqual(0);
    [next.hand[threeIndex], state.wall[2]] = [state.wall[2]!, next.hand[threeIndex]!];
    next.hand.push(...tiles.slice(0, 3));
    state.wall.unshift(tiles[3]!);
    applyTurnAction(state, 0, chooseAiTurnAction(state, 0));
    applyTurnAction(state, 1, { type: 'concealed_kong', kind: W6 });
    const view = createAiView(state, 0);
    expect(view.self.tingAnalysis?.discardWaits).toEqual([W6]);
    expect(view.strategyRemaining[W6]).toBe(0);
    for (const seat of [1, 2, 3] as const) {
      applyTurnAction(state, seat, { type: 'discard', tileId: state.players[seat].drawnTileId! });
      while (state.pendingClaim) {
        const w = state.pendingClaim;
        const responder = w.eligibleSeats.find(i => !w.decisions[i])!;
        submitClaimDecision(state, responder, { type: 'pass' });
      }
    }
    expect(p.isTing).toBe(true);
    expect(state.roundResult).toMatchObject({ winnerSeat: 0, isSelfDraw: true, winTile: 2 });
  });

  it('听后杠的合法性仍用规则余张，不能因为策略上六万已尽而禁杠', () => {
    // 四五万、两副顺子、南南、中中中听三六万，摸到第四张红中。
    const state = kongFixture([3, 4, 9, 10, 11, 18, 19, 20, 28, 28, 31, 31, 31, 31]);
    const p = state.players[0];
    p.isTing = true;
    p.tingAnalysis = getTingAnalysis(countTiles(p.hand.slice(0, -1)), []);
    const view = createAiView(state, 0);
    expect(view.strategyRemaining[W6]).toBe(0);
    expect(view.legal.canConcealedKongKinds).toContain(31);
    applyTurnAction(state, 0, { type: 'concealed_kong', kind: 31 });
    expect(p.tingAnalysis).toMatchObject({ canDeclareTing: true, discardWaits: [W6] });
  });

  it('还不能报听时可降低四五万优先级，保留更好的搭子', () => {
    const state = kongFixture([3, 4, 11, 12, 21, 22, 27, 27, 31, 31, 31, 33, 33, 33]);
    expect(getLegalTurnActions(state, 0).tingDiscardOptions).toHaveLength(0);
    expect(chooseAiTurnAction(state, 0)).toEqual({ type: 'discard', tileId: state.players[0].hand[2] });
    expect(chooseAiTurnAction(state, 0, { strategy: 'candidate' })).toEqual({
      type: 'discard', tileId: state.players[0].hand[0],
    });
  });
});

function observe(
  state: GameState, seat: SeatIndex, strategy: 'candidate' | 'advanced' | 'personalized' = 'candidate',
  personality?: AiPersonalityId, difficulty?: AiDifficulty
) {
  const logs: AiDecisionLog[] = [];
  const choose = state.phase === 'awaiting_turn_action' ? chooseAiTurnAction : chooseAiClaimAction;
  const action = choose(state, seat, { strategy, personality, difficulty, onDecision: e => logs.push(e) });
  return { view: createAiView(state, seat), action, logs };
}

describe('决策记录与信息隔离', () => {
  it('换掉别家的手牌、听口、扣牌、牌墙与随机状态，候选、动作和日志一致', () => {
    const common = [0, 1, 2, 12, 13, 14, 21, 22, 23, 28, 28];
    const state = kongFixture(twoChoices, 'concealed_kong', { hand: [...common, 6, 7], sealed: 30 });
    const other = kongFixture(twoChoices, 'concealed_kong', { hand: [...common, 15, 16], sealed: 32 });
    expect(state.players[2].tingAnalysis).not.toEqual(other.players[2].tingAnalysis);
    other.wall.reverse();
    other.rngState++;
    other.config.seed++;

    const a = observe(state, 0);
    expect(observe(other, 0)).toEqual(a);
    expect(observe(other, 0, 'advanced')).toEqual(observe(state, 0, 'advanced'));
    for (const role of ['conservative', 'big_hand', 'aggressive'] as const) {
      for (const level of ['casual', 'advanced', 'expert'] as const) {
        expect(observe(other, 0, 'personalized', role, level)).toEqual(observe(state, 0, 'personalized', role, level));
      }
    }
    const log = a.logs[0]!;
    expect(log).toMatchObject({ threats: [2], kind: 3, declareTing: true, strategy: 'candidate' });
    expect(log.candidates.map(c => c.kind)).toEqual([3, 4]);
    expect(log.candidates[0]?.score).toBeCloseTo(48);
    expect(log.candidates[1]?.score).toBeCloseTo(14.4);
    expect(log.candidates[1]?.discardWaits).toEqual([W6]);
    expect(log.reason).toContain('四万');
    expect(log.ruleRemaining[W6]).toBe(4);
    expect(log.strategyRemaining[W6]).toBe(0);
  });

  it('响应只看本席选项，其他人的响应资格与未公开选择不进快照或日志', () => {
    const state = kongFixture(twoChoices);
    state.wall.push(state.players[0].hand.shift()!);
    state.players[0].drawnTileId = null;
    state.phase = 'awaiting_claim';
    state.currentTurnSeat = 3;
    const id = state.wall.find(t => tileKindOf(t) === 27)!;
    state.wall.splice(state.wall.indexOf(id), 1);
    state.players[3].discards.push({ kind: 27, tileId: id, isTingDiscard: false, claimed: false });
    state.pendingClaim = {
      kind: 27, tileId: id, discarderSeat: 3, eligibleSeats: [0],
      optionsBySeat: { 0: ['pong', 'pass'] }, decisions: {},
    };
    const other = structuredClone(state);
    other.pendingClaim!.eligibleSeats.push(2);
    other.pendingClaim!.optionsBySeat[2] = ['hu', 'pass'];
    other.pendingClaim!.decisions[2] = { type: 'pass' };
    const a = observe(state, 0);
    expect(a.view.claim).toEqual({ kind: 27, discarderSeat: 3, options: ['pong', 'pass'], robKong: false });
    expect(observe(other, 0)).toEqual(a);
    expect(observe(other, 0, 'advanced')).toEqual(observe(state, 0, 'advanced'));
    for (const role of ['conservative', 'big_hand', 'aggressive'] as const) {
      for (const level of ['casual', 'advanced', 'expert'] as const) {
        expect(observe(other, 0, 'personalized', role, level)).toEqual(observe(state, 0, 'personalized', role, level));
      }
    }
    expect(a.logs).toHaveLength(1);
    expect(a.action.type).toMatch(/^(pong|pass)$/);
  });

  it('抢杠只给具备资格的座位提供胡牌选项', () => {
    const state = kongFixture();
    state.phase = 'awaiting_rob_kong';
    state.pendingRobKong = { kongSeat: 3, tileId: 32, kind: 8, eligibleSeats: [0, 2], decisions: {} };
    expect(observe(state, 0).action.type).toBe('hu');
    expect(createAiView(state, 1).claim).toBeNull();
    const other = structuredClone(state);
    other.pendingRobKong!.decisions[2] = 'pass';
    expect(observe(other, 0)).toEqual(observe(state, 0));
  });
});

describe('房规选型与真实结算', () => {
  it.each([
    ['multiplier', 0, 288],
    ['additive', 100, 672],
  ] as const)('七小对兼清一色，%s 模式按房规结算', (mode, bonus, gross) => {
    const state = createMatch({ seed: 37, humanSeat: 0, targetCircles: null, rules: {
      scoringMode: mode, additiveBonuses: { sevenPairs: 80, pureSuit: 20 },
    } });
    const p = state.players[0];
    state.dealerSeat = state.currentTurnSeat = 0;
    // 11223344556677 万可同时按普通面子或七小对拆牌，庄家自摸七万。
    p.hand = [0, 1, 4, 5, 8, 9, 12, 13, 16, 17, 20, 21, 24, 25];
    p.drawnTileId = 25;
    p.isTing = true;
    p.tingAnalysis = getTingAnalysis(countTiles(p.hand.slice(0, -1)), []);
    const deck = Array.from({ length: 136 }, (_, i) => i).filter(id => !p.hand.includes(id));
    for (const opponent of state.players.slice(1)) {
      opponent.hand = deck.splice(0, 13);
      opponent.drawnTileId = null;
    }
    state.wall = deck;
    const action = chooseAiTurnAction(state, 0);
    expect(action.type).toBe('self_draw_hu');
    applyTurnAction(state, 0, action);
    expect(state.roundResult).toMatchObject({
      winEvaluation: { patterns: ['seven_pairs', 'pure_suit'], multiplier: 4 },
      additiveBonusPoints: bonus, huDeltas: [gross, -gross / 3, -gross / 3, -gross / 3],
    });
    expect(p.score).toBe(gross);
  });
});

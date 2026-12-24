import { describe, expect, it } from 'vitest';
import {
  applyTurnAction, chooseAiClaimAction, chooseAiTurnAction, createAiView, createMatch, getLegalTurnActions,
  runAiStep, submitClaimDecision, type AiDecisionLog, type AiDifficulty, type GameState,
} from '../src/engine/index.ts';
import { casualDanger, discardDanger, discardLiability } from '../src/engine/aiRisk.ts';
import { shapeBonus } from '../src/engine/aiExpert.ts';
import { response, table } from './aiFixtures.ts';

function decide(g: GameState, difficulty: AiDifficulty = 'expert') {
  let log!: AiDecisionLog;
  chooseAiTurnAction(g, 0, { difficulty, onDecision: l => { log = l; } });
  return log;
}

describe('公开舍牌顺序', () => {
  it('连续出牌含扣牌、被碰走的牌都有独立序号，续局后保持次序', () => {
    let g = createMatch({ seed: 991118, targetCircles: null, humanSeat: null, autoStepTing: false });
    let saved = false;
    for (let step = 0; g.phase !== 'round_over'; step++) {
      if (step >= 1000) throw Error('对局未结束');
      expect(runAiStep(g, { difficulty: 'advanced' })).toBe(true);
      if (!saved && g.turnCount > 10) {
        g = JSON.parse(JSON.stringify(g));
        saved = true;
      }
    }
    const river = g.players.flatMap(p => p.discards);
    expect(river.map(d => d.turn).sort((a, b) => a! - b!)).toEqual(
      Array.from({ length: g.turnCount }, (_, i) => i + 1));
    expect(river.some(d => d.claimed)).toBe(true);
    expect(river.some(d => d.isTingDiscard)).toBe(true);
  });

  it('上家九万只通过先听的人，后听的人仍然危险，缺失次序时不猜', () => {
    const g = table([0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 22, 23, 31, 32]);
    g.players[1].isTing = true;
    g.players[1].discards.push({ turn: 12, kind: 9, tileId: 36, isTingDiscard: true, claimed: false });
    g.players[2].discards.push({ turn: 13, kind: 8, tileId: 33, isTingDiscard: false, claimed: false });
    g.turnCount = 13;
    const risk = () => discardDanger(8, 2, createAiView(g, 0), 0, true);
    const low = risk();
    expect(low).toBeGreaterThan(0);
    const original = createAiView(g, 0);
    expect(original.lastPassed[9]).toBe(0);
    expect(casualDanger(8, original)).toBeLessThan(30);
    g.turnCount++;
    expect(casualDanger(8, createAiView(g, 0))).toBe(30);
    expect(risk()).toBe(low);
    expect(original.players[1]!.discards[0]!.kind).toBeNull();
    g.players[1].discards[0]!.turn = 14;
    const high = risk();
    expect(high).toBeGreaterThan(low);
    delete g.players[1].discards[0]!.turn;
    expect(risk()).toBe(high);
    g.players[1].discards[0]!.turn = 12;
    g.players[3].isTing = true;
    g.players[3].discards.push({ turn: 14, kind: 10, tileId: 40, isTingDiscard: true, claimed: false });
    expect(risk()).toBeGreaterThan(low * 3);
  });

  it('本次还在等响应的牌不能提供已经过胡的证据', () => {
    const g = table([0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 22, 23, 31, 32]);
    const tileId = g.players[0].hand.at(-1)!;
    const kind = 32;
    for (const id of [129, 130]) {
      const i = g.wall.indexOf(id);
      expect(i).toBeGreaterThanOrEqual(0);
      g.wall[i] = g.players[1].hand.pop()!;
    }
    // 从牌墙换入对子，维持 136 张牌守恒。
    g.players[1].hand.push(129, 130);
    applyTurnAction(g, 0, { type: 'discard', tileId });
    expect(g.phase).toBe('awaiting_claim');
    expect(createAiView(g, 1).lastPassed[kind]).toBe(0);
  });
});

describe('碰杠与点炮分开估值', () => {
  it('同样缺两张的顺子机会受亮出的暗杠影响，不跨花色，不鼓励拆对', () => {
    const hand = Array<number>(34).fill(0);
    const live = Array<number>(34).fill(4);
    hand[8] = 1;
    const normal = shapeBonus(8, hand, live, 2);
    live[9] = 0;
    expect(shapeBonus(8, hand, live, 2)).toBe(normal);
    live[7] = 0;
    expect(shapeBonus(8, hand, live, 2)).toBeGreaterThan(normal);
    const early = shapeBonus(8, hand, live, 2);
    expect(shapeBonus(8, hand, live, 1)).toBeLessThan(early);
    hand[8] = 2;
    expect(shapeBonus(8, hand, live, 2)).toBe(0);
  });

  it('已见其余三张的字牌只保留很小的风险，不把数牌也视为绝对安全', () => {
    const g = table([0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 22, 23, 31, 32]);
    g.players[1].isTing = true;
    const v = createAiView(g, 0);
    v.strategyRemaining[32] = v.strategyRemaining[8] = 0;
    const honor = discardDanger(32, 2, v, 0);
    expect(honor).toBeGreaterThan(0);
    expect(honor).toBeLessThan(discardDanger(8, 2, v, 0));
  });

  it('未报听的生张可能点明杠，但不会凭空产生点炮风险', () => {
    const g = table([1, 1, 7, 7, 12, 14, 14, 15, 17, 18, 21, 26, 27, 28]);
    g.config.rules.baoExposedKongBeforeTing = true;
    const east = decide(g).candidates.find(c => c.kind === 27);
    expect(east).toMatchObject({ ronRisk: 0, pongCost: 1.5, kongCost: 6, dangerPenalty: 7.5 });
    expect(getLegalTurnActions(g, 0).tingDiscardOptions).toHaveLength(0);
  });

  it('补杠被抢，未听包三份并退杠，已听按庄闲支付自己的一份', () => {
    const v = createAiView(table([0, 2, 5, 9, 11, 15, 18, 20, 23, 28, 30, 31, 32, 33]), 0);
    v.dealerSeat = 1;
    expect(discardLiability(8, 1, v, 60)).toBe(8 * 3 + 15 + 60);
    expect(discardLiability(8, 2, v, 60)).toBe(8 * 3 + 5 + 60);
    v.self.isTing = true;
    expect(discardLiability(8, 1, v, 60)).toBe(13);
    expect(discardLiability(8, 2, v, 60)).toBe(8);
    v.dealerSeat = 0;
    expect(discardLiability(8, 2, v, 60)).toBe(13);
  });

  it('未听补杠的风险跟随真实进度，不把三向听按一向听算', () => {
    const g = table([0, 2, 5, 7, 9, 11, 14, 19, 21, 23, 27]);
    g.players[0].melds = [{ type: 'pong', kind: 27, tileIds: [109, 110, 111], fromSeat: 2 }];
    g.wall = g.wall.filter(id => id < 109 || id > 111);
    g.players[3].isTing = true;
    const kong = decide(g, 'advanced').candidates.find(c => c.action === 'added_kong')!;
    const view = createAiView(g, 0);
    expect(kong.steps).toBe(3);
    expect(kong.ronRisk).toBeCloseTo(discardDanger(27, 3, view, 0));
    expect(kong.ronRisk).toBeGreaterThan(discardDanger(27, 1, view, 0));
  });

  it('一条龙有机会时玉兰留牌，白掌柜碰听八筒，轮到自己出牌均先听', () => {
    const g = table([5, 5, 5, 16, 18, 18, 19, 20, 21, 22, 24, 25, 26]);
    g.config.rules.scoringMode = 'additive';
    response(g, 18, 'pong');
    g.wall.length = 43;
    const difficulty = 'advanced';
    expect(chooseAiClaimAction(g, 0, { difficulty, personality: 'big_hand' }).type).toBe('pass');
    expect(chooseAiClaimAction(g, 0, { difficulty, personality: 'aggressive' }).type).toBe('pong');
    submitClaimDecision(g, 0, { type: 'pong' });
    for (const personality of ['big_hand', 'aggressive'] as const) {
      const action = chooseAiTurnAction(g, 0, { difficulty, personality });
      expect(action).toMatchObject({ type: 'discard', declareTing: true });
    }
    expect(decide(g, difficulty).candidates[0]?.discardWaits).toEqual([16]);
  });

  it('末盘未听开杠耗尽正常摸牌机会会考虑已有杠分，残墩转整墩例外', () => {
    const g = table([0, 3, 7, 10, 13, 16, 20, 29, 29, 29, 29]);
    g.players[0].melds = [{ type: 'concealed_kong', kind: 27, tileIds: [108, 109, 110, 111], fromSeat: null }];
    g.wall.length = 16;
    const kong = () => decide(g).candidates.find(c => c.action === 'concealed_kong');
    expect(kong()).toMatchObject({ endCost: 60, afterDraws: 0 });
    g.wallTailDrawnCount = 1;
    expect(kong()).toMatchObject({ endCost: 0, afterDraws: 1 });
  });
});

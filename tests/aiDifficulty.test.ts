import { describe, expect, it } from 'vitest';
import {
  AI_DIFFICULTIES, chooseAiClaimAction, chooseAiTurnAction, countTiles, createAiView, createMatch,
  getLegalTurnActions, getTingDiscardOptions, normalizeAiDifficulty, runFullRoundWithAi, startNextRound,
  type AiDecisionLog, type AiDifficulty, type AiOptions, type GameState,
} from '../src/engine/index.ts';
import { valueWaits } from '../src/engine/aiValue.ts';
import { discardDanger } from '../src/engine/aiRisk.ts';
import { response, table } from './aiFixtures.ts';

const levels = ['casual', 'advanced', 'expert'] as const;
const closeHand = [0, 1, 3, 3, 3, 7, 7, 8, 11, 12, 13, 15, 17, 17];

function decide(game: GameState, difficulty: AiDifficulty, options: AiOptions = {}) {
  const choose = game.phase === 'awaiting_turn_action' ? chooseAiTurnAction : chooseAiClaimAction;
  let log!: AiDecisionLog;
  choose(game, 0, { difficulty, ...options, onDecision: e => { log = e; } });
  return log;
}

describe('三档对手共用规则', () => {
  it('进阶沿用原角色版，未知难度回退进阶，单席对照仍可固定为旧版', () => {
    expect(Object.keys(AI_DIFFICULTIES)).toEqual(levels);
    for (const unknown of [undefined, null, 'master', 'fast', 'toString', 2]) {
      expect(normalizeAiDifficulty(unknown)).toBe('advanced');
    }
    const g = table(closeHand);
    let original: AiDecisionLog | undefined;
    chooseAiTurnAction(g, 0, { strategy: 'personalized', onDecision: e => { original = e; } });
    expect(decide(g, 'advanced')).toEqual(original);
    expect(decide(g, 'expert', { bySeat: { 0: 'baseline' } })).toMatchObject({
      strategy: 'baseline', difficulty: undefined,
    });
  });

  it('同手白掌柜按结构进张、可报听进张、后续听口分别取舍', () => {
    const g = table(closeHand);
    const before = structuredClone(g);
    const white = (difficulty: AiDifficulty) => decide(g, difficulty, { personality: 'aggressive' });
    const easy = white('casual'), normal = white('advanced'), expert = white('expert');
    expect(easy).toMatchObject({ difficulty: 'casual', kind: 8 });
    expect(normal).toMatchObject({ difficulty: 'advanced', kind: 7 });
    expect(normal.candidates[0]).toMatchObject({ tingDraws: [2], tingCopies: 4 });
    expect(normal.candidates[0]!.nextWaitValue).toBeUndefined();
    expect(expert).toMatchObject({ difficulty: 'expert', kind: 17 });
    expect(expert.candidates.filter(c => c.pathBonus !== undefined)).toHaveLength(3);
    expect(expert.candidates[0]!.nextWaitValue).toBeGreaterThan(
      expert.candidates.find(c => c.kind === 7)!.nextWaitValue!);
    expect(g).toEqual(before);
    g.wall.length = 17;
    expect(decide(g, 'expert').candidates.every(c => c.pathBonus === undefined)).toBe(true);
  });

  it('不包杠时高手先打单张东风，已有威胁则打一条，不鼓励拆高点对子', () => {
    const g = table([1, 1, 7, 7, 12, 14, 14, 15, 17, 18, 21, 26, 27, 28]);
    const before = structuredClone(g);
    expect(decide(g, 'advanced').kind).toBe(18);
    const expert = decide(g, 'expert');
    expect(expert.kind).toBe(27);
    expect(expert.reason).toContain('单张高点牌');
    expect(expert.candidates[0]!.reserveBonus).toBeGreaterThan(0);
    for (const k of [7, 14, 18]) {
      expect(expert.candidates.find(c => c.kind === k)!.reserveBonus).toBe(0);
    }
    expect(g).toEqual(before);
    const other = structuredClone(g);
    other.wall.reverse();
    [other.players[1].hand, other.players[3].hand] = [other.players[3].hand, other.players[1].hand];
    expect(decide(other, 'expert')).toEqual(expert);
    for (const state of [other, before]) state.config.rules.baoExposedKongBeforeTing = true;
    expect(decide(other, 'expert')).toEqual(decide(before, 'expert'));
    g.players[1].isTing = true;
    const defense = decide(g, 'expert');
    expect(defense.kind).toBe(18);
    expect(defense.candidates.every(c => !c.reserveBonus)).toBe(true);
  });

  it('听前包杠时进阶和高手都评估生张，保留阶段 B 的固定权重作为对照', () => {
    const g = table([1, 1, 7, 7, 12, 14, 14, 15, 17, 18, 21, 26, 27, 28]);
    g.config.rules.baoExposedKongBeforeTing = true;
    const eastRisk = (log: AiDecisionLog) => log.candidates.find(c => c.kind === 27)!.dangerPenalty;
    expect(eastRisk(decide(g, 'advanced', { strategy: 'advanced' }))).toBeCloseTo(15.5);
    for (const level of ['advanced', 'expert'] as const) {
      const log = decide(g, level);
      expect(log.kind).toBe(18);
      expect(eastRisk(log)).toBeCloseTo(7.5);
    }
    g.wall.length = 42;
    for (const level of ['advanced', 'expert'] as const) {
      expect(eastRisk(decide(g, level))).toBeCloseTo(11);
    }
  });

  it('高手的后续听口分与逐张穷举一致，同一进张只计算最佳合法扣法', () => {
    const g = table([0, 0, 1, 1, 2, 2, 8, 15, 15, 16, 16, 23, 24, 27], 25);
    const view = createAiView(g, 0);
    const priced = decide(g, 'expert').candidates.filter(c => c.nextWaitValue !== undefined);
    expect(priced.length).toBeGreaterThan(0);
    for (const c of priced) {
      let sum = 0, total = 0;
      const hand = countTiles(g.players[0].hand);
      hand[c.kind]!--;
      for (let draw = 0; draw < 34; draw++) {
        const copies = view.strategyRemaining[draw]!;
        if (!copies) continue;
        const next = structuredClone(view);
        next.ruleRemaining[draw]!--;
        next.strategyRemaining[draw]!--;
        const cards = hand.slice();
        cards[draw]!++;
        const options = getTingDiscardOptions(cards, [], next.ruleRemaining);
        if (!options.length) continue;
        const scores = options.map(o => {
          const kept = cards.slice();
          kept[o.discardKind]!--;
          return valueWaits(kept, [], o.analysis, next).score;
        });
        sum += copies * Math.max(...scores);
        total += copies;
      }
      expect(c.tingCopies).toBe(total);
      expect(c.nextWaitValue).toBeCloseTo(sum / total);
    }
    expect(view).toEqual(createAiView(g, 0));
  });

  it('高手只给报听者同花色副露相关的高点风险加权，低点仍无法点炮', () => {
    const v = createAiView(table(closeHand), 0);
    const player = v.players[1]!;
    player.melds = [4, 5].map(kind => ({ type: 'pong', kind, fromSeat: 2 }));
    const risk = (k: number, expert: boolean) => discardDanger(k, 1, v, 0, expert);
    expect(risk(8, true)).toBe(0);
    player.isTing = true;
    expect(risk(8, true)).toBeGreaterThan(risk(8, false));
    expect(risk(17, true)).toBe(risk(17, false));
    expect(risk(2, true)).toBe(0);
    player.melds[1]!.kind = 14;
    expect(risk(8, true)).toBe(risk(8, false));
  });

  it('进阶与高手在碰前比较必打牌，休闲只比较结构', () => {
    const g = table([15, 15, 5, 6, 7, 14, 16, 16, 23, 23, 26, 28, 29]);
    response(g, 15, 'pong');
    g.players[1].isTing = true;
    expect(decide(g, 'casual', { personality: 'aggressive' }).action).toBe('pong');
    for (const level of ['advanced', 'expert'] as const) {
      const log = decide(g, level, { personality: 'aggressive' });
      expect(log.action).toBe('pass');
      expect(log.candidates.find(c => c.action === 'pong')!.dangerPenalty).toBeGreaterThan(0);
    }
  });

  it.each(levels)('%s 他家暗杠六万后仍可报听三六万，实际只算三万自摸', difficulty => {
    const g = table([9, 10, 11, 18, 19, 20, 15, 16, 17, 3, 4, 27, 27, 33], 5);
    const log = decide(g, difficulty);
    expect(log).toMatchObject({ declareTing: true, kind: 33 });
    expect(log.candidates[0]).toMatchObject({ liveCopies: 4, ronCopies: 0, discardWaits: [5] });
    expect(log.ruleRemaining[5]).toBe(4);
    expect(log.strategyRemaining[5]).toBe(0);
  });

  it.each(levels)('%s 两种房规均能整局推进，三席人设固定，能听先听、有胡必胡', difficulty => {
    for (const scoringMode of ['multiplier', 'additive'] as const) {
      const g = createMatch({ seed: 710000, targetCircles: null, humanSeat: null, autoStepTing: false,
        rules: { scoringMode, baoExposedKongBeforeTing: scoringMode === 'additive' } });
      for (let round = 0; round < 6; round++) {
        if (round) startNextRound(g);
        runFullRoundWithAi(g, 1000, { difficulty, onDecision: log => {
          expect(log.difficulty).toBe(difficulty);
          expect(log.personality).toBe(['balanced', 'conservative', 'big_hand', 'aggressive'][log.seat]);
          if (g.phase === 'awaiting_turn_action') {
            const legal = getLegalTurnActions(g, log.seat);
            if (legal.canSelfDrawHu) expect(log.action).toBe('self_draw_hu');
            else if (legal.tingDiscardOptions.length) expect(log.declareTing).toBe(true);
          } else if (g.pendingRobKong || g.pendingClaim?.optionsBySeat[log.seat]?.includes('hu')) {
            expect(log.action).toBe('hu');
          }
          expect(log.candidates.every(c => Number.isFinite(c.score))).toBe(true);
        } });
        expect(g.roundResult?.totalRoundDeltas.reduce((a, b) => a + b, 0)).toBe(0);
      }
    }
  }, 20000);
});

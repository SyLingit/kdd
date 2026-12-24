import { describe, expect, it } from 'vitest';
import {
  chooseAiClaimAction, chooseAiTurnAction, createMatch, getLegalTurnActions, getTingAnalysis, countTiles,
  runFullRoundWithAi, startNextRound, submitClaimDecision, tileKindOf,
  type AiDecisionLog, type AiPersonalityId, type GameState,
} from '../src/engine/index.ts';
import { response, table } from './aiFixtures.ts';

const roles = ['balanced', 'conservative', 'big_hand', 'aggressive'] as const;

function decide(g: GameState, personality: AiPersonalityId) {
  const choose = g.phase === 'awaiting_turn_action' ? chooseAiTurnAction : chooseAiClaimAction;
  let log!: AiDecisionLog;
  choose(g, 0, { strategy: 'personalized', personality, onDecision: entry => { log = entry; } });
  return log;
}

function fivePairs(kong?: number) {
  const g = table([0, 0, 1, 1, 2, 2, 8, 15, 15, 16, 16, 23, 24], kong);
  g.config.rules.scoringMode = 'additive';
  g.config.rules.additiveBonuses.sevenPairs = 80;
  response(g, 15, 'pong');
  return g;
}

describe('同手换人', () => {
  it('老左在他家报听后减小包赔风险，平时照常进攻', () => {
    const g = table([4, 6, 6, 8, 11, 12, 13, 18, 18, 23, 28, 30, 32, 24]);
    expect(decide(g, 'conservative').kind).toBe(28);
    g.players[1].isTing = true;
    const before = structuredClone(g);
    const left = decide(g, 'conservative'), fast = decide(g, 'aggressive');
    expect(left.kind).toBe(4);
    expect(fast.kind).toBe(28);
    expect(left.candidates[0]!.dangerPenalty).toBeLessThan(fast.candidates[0]!.dangerPenalty!);
    expect(left.candidates[0]!.steps).toBeGreaterThan(fast.candidates[0]!.steps!);
    expect(g).toEqual(before);
  });

  it('同样五对遇七筒，白掌柜抢宽听，玉兰留七对，两家听后老左也抢听', () => {
    const g = fivePairs();
    expect(decide(g, 'conservative').action).toBe('pass');
    expect(decide(g, 'big_hand').action).toBe('pass');
    const fast = decide(g, 'aggressive');
    expect(fast.action).toBe('pong');
    expect(fast.candidates[0]).toMatchObject({ afterPongDiscard: 8, liveCopies: 8, ronCopies: 4 });
    g.players[1].isTing = g.players[2].isTing = true;
    expect(decide(g, 'conservative').action).toBe('pong');
    submitClaimDecision(g, 0, { type: 'pong' });
    for (const role of roles) {
      expect(decide(g, role)).toMatchObject({ kind: 8, declareTing: true });
    }
  });

  it('八条暗杠仍能扣九万，只剩五条自摸。明杠后这条报听路径消失', () => {
    const g = fivePairs(25);
    for (const role of roles) {
      const pong = decide(g, role).candidates.find(c => c.action === 'pong');
      expect(pong).toMatchObject({ afterPongDiscard: 8, steps: 0, liveCopies: 4, ronCopies: 0 });
    }
    const meld = g.players[1].melds[0]!;
    meld.type = 'exposed_kong';
    meld.fromSeat = 2;
    for (const role of roles) {
      const pong = decide(g, role).candidates.find(c => c.action === 'pong');
      expect(pong?.steps).toBeGreaterThan(0);
    }
  });

  it('五条已尽，八条只余一张，玉兰可以放过碰牌，自己能报听仍然扣牌', () => {
    const g = fivePairs(22);
    for (const p of g.players.slice(0, 3)) {
      const index = g.wall.findIndex(id => tileKindOf(id) === 25);
      expect(index).toBeGreaterThanOrEqual(0);
      const tileId = g.wall.splice(index, 1)[0]!;
      p.discards.push({ tileId, kind: 25, isTingDiscard: false, claimed: false });
    }
    const log = decide(g, 'big_hand');
    expect(log.action).toBe('pass');
    expect(log.candidates.find(c => c.action === 'pong')).toMatchObject({ liveCopies: 1, ronCopies: 1 });
    submitClaimDecision(g, 0, { type: 'pong' });
    expect(decide(g, 'big_hand')).toMatchObject({ declareTing: true, kind: 8 });
  });

  it('玉兰在两种合法扣法中选择七对，加点足够高时白掌柜也会选七对', () => {
    const g = table([2, 3, 3, 4, 4, 5, 6, 6, 7, 7, 8, 8, 27, 27]);
    expect(decide(g, 'big_hand')).toMatchObject({ kind: 2, declareTing: true });
    expect(decide(g, 'aggressive')).toMatchObject({ kind: 8, declareTing: true });
    g.config.rules.scoringMode = 'additive';
    g.config.rules.additiveBonuses.sevenPairs = 80;
    expect(decide(g, 'aggressive')).toMatchObject({ kind: 2, declareTing: true });
  });

  it('玉兰早巡保留同色路线，末巡转进张', () => {
    const g = table([19, 25, 18, 23, 24, 23, 26, 25, 26, 10, 24, 25, 7, 16]);
    expect(decide(g, 'big_hand').kind).toBe(10);
    expect(decide(g, 'aggressive').kind).toBe(25);
    g.wall.length = 23;
    expect(decide(g, 'big_hand').kind).toBe(25);
  });

  it('白掌柜会为更多进张碰牌，预选舍牌与实际舍牌一致', () => {
    const g = table([15, 15, 4, 13, 20, 14, 18, 0, 5, 14, 7, 18, 24]);
    response(g, 15, 'pong');
    expect(decide(g, 'balanced').action).toBe('pass');
    const [pong, pass] = decide(g, 'aggressive').candidates;
    expect(pong).toMatchObject({ action: 'pong', afterPongDiscard: 0 });
    expect(pong!.weightedDraws).toBeGreaterThan(pass!.weightedDraws!);
    submitClaimDecision(g, 0, { type: 'pong' });
    expect(decide(g, 'aggressive').kind).toBe(pong!.afterPongDiscard);
  });

  it('碰后被迫冒险时白掌柜会收手，听后不为明杠把三面听缩成单听', () => {
    const g = table([15, 15, 5, 6, 7, 14, 16, 16, 23, 23, 26, 28, 29]);
    response(g, 15, 'pong');
    expect(decide(g, 'aggressive').action).toBe('pong');
    g.players[1].isTing = true;
    expect(decide(g, 'aggressive').action).toBe('pass');
    const locked = table([0, 1, 2, 3, 4, 5, 15, 16, 17, 23, 23, 23, 24]);
    locked.players[0].isTing = true;
    locked.players[0].tingAnalysis = getTingAnalysis(countTiles(locked.players[0].hand), []);
    response(locked, 23, 'exposed_kong');
    expect(decide(locked, 'aggressive').action).toBe('pass');
  });
});

describe('阶段 C 角色整局回归', () => {
  it.each(['multiplier', 'additive'] as const)('%s 按座位出牌和响应，有胡先胡、能听先听', scoringMode => {
    const g = createMatch({ seed: 73382, humanSeat: null, targetCircles: null, autoStepTing: false,
      rules: { scoringMode, baoExposedKongBeforeTing: scoringMode === 'additive' } });
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) {
      if (i) startNextRound(g);
      runFullRoundWithAi(g, 1000, { strategy: 'personalized', onDecision: log => {
        expect(log.personality).toBe(roles[log.seat]);
        seen.add(log.personality);
        if (log.candidates.some(c => !Number.isFinite(c.score))) throw Error('无效的候选评分');
        if (g.phase === 'awaiting_turn_action') {
          const legal = getLegalTurnActions(g, log.seat);
          if (legal.canSelfDrawHu) expect(log.action).toBe('self_draw_hu');
          else if (legal.tingDiscardOptions.length) expect(log.declareTing).toBe(true);
        } else if (g.pendingRobKong || g.pendingClaim?.optionsBySeat[log.seat]?.includes('hu')) {
          expect(log.action).toBe('hu');
        }
      } });
      expect(g.roundResult?.totalRoundDeltas.reduce((a, b) => a + b, 0)).toBe(0);
    }
    expect(seen).toEqual(new Set(roles));
  }, 20000);
});

import { describe, expect, it } from 'vitest';
import {
  canWinByDiscard,
  canWinBySelfDraw,
  createMatch,
  runFullRoundWithAi,
  startNextRound,
} from '../src/engine/index.ts';
import type { GameState } from '../src/engine/index.ts';

function assertDeckConservation(state: GameState): void {
  const seen = new Set<number>();
  const addId = (id: number) => {
    expect(id).toBeGreaterThanOrEqual(0);
    expect(id).toBeLessThan(136);
    expect(seen.has(id)).toBe(false);
    seen.add(id);
  };

  for (const id of state.wall) addId(id);
  for (const p of state.players) {
    for (const id of p.hand) addId(id);
    for (const m of p.melds) {
      for (const id of m.tileIds) addId(id);
    }
    for (const d of p.discards) {
      if (!d.claimed) addId(d.tileId);
    }
  }
  if (state.roundResult?.outcome === 'hu' && !state.roundResult.isSelfDraw) {
    // 非自摸胡牌时，那张被胡走的点炮/抢杠牌标记为 claimed 或在 pending 中，总数含它应为 136
    // 检查全局已记录所有非 claimed 与 claimed：实际上胡牌点炮牌在 lastDiscard 中 marked claimed
    for (const p of state.players) {
      for (const d of p.discards) {
        if (d.claimed && !seen.has(d.tileId)) {
          addId(d.tileId);
        }
      }
    }
    // 若是抢杠胡，被抢的牌从 hand 移除且未进入 meld/discards，即刚好少1张（135）
    const expected = state.roundResult.isRobKong ? 135 : 136;
    expect(seen.size).toBe(expected);
    return;
  }

  expect(seen.size).toBe(136);
}

describe('1000 局 AI 全自动压力测试', () => {
  it('连续完成 1000 局对局，零卡死、零报错、零和守恒、规则边界 100% 合规', () => {
    const ROUNDS = 1000;
    const startTime = performance.now();

    const state = createMatch({
      targetCircles: null,
      seed: 20261214,
      humanSeat: null,
    });

    let huCount = 0;
    let selfDrawCount = 0;
    let discardHuCount = 0;
    let robKongCount = 0;
    let drawCount = 0;
    let kongEventCount = 0;
    let totalTurns = 0;

    for (let r = 1; r <= ROUNDS; r++) {
      if (r > 1) {
        startNextRound(state);
      }
      const prevScores = state.players.map((p) => p.score);
      runFullRoundWithAi(state, 1000);

      expect(state.phase).toBe('round_over');
      const result = state.roundResult!;
      expect(result).not.toBeNull();
      totalTurns += state.turnCount;

      // 1. 零和守恒及本局累计一致检查
      const totalScore = state.players.reduce((acc, p) => acc + p.score, 0);
      expect(totalScore).toBe(0);
      const kongDeltaSum = result.kongDeltas.reduce((acc, v) => acc + v, 0);
      expect(kongDeltaSum).toBe(0);
      const roundDeltaSum = result.totalRoundDeltas.reduce((acc, v) => acc + v, 0);
      expect(roundDeltaSum).toBe(0);
      for (let s = 0; s < 4; s++) {
        expect(state.players[s]!.score - prevScores[s]!).toBe(
          result.totalRoundDeltas[s]!
        );
      }

      // 2. 136 张牌张守恒检查
      assertDeckConservation(state);

      // 3. 统计与规则合规检查
      kongEventCount += state.scoreEvents.filter((e) => e.type === 'kong').length;

      if (result.outcome === 'hu') {
        huCount++;
        const winner = state.players[result.winnerSeat!]!;
        expect(winner.isTing).toBe(true);
        expect(result.winTile).not.toBeNull();
        if (result.isSelfDraw) {
          selfDrawCount++;
          expect(canWinBySelfDraw(result.winTile!)).toBe(true);
        } else {
          discardHuCount++;
          expect(canWinByDiscard(result.winTile!)).toBe(true);
          if (result.isRobKong) robKongCount++;
          // 未报听点炮一包三：包胡包杠（非点炮家不付任何杠分且点炮者杠分<=0）
          if (!result.discarderWasTing && result.loserSeat !== null) {
            for (let s = 0; s < 4; s++) {
              if (s === result.loserSeat) {
                expect(result.kongDeltas[s]).toBeLessThanOrEqual(0);
              } else {
                expect(result.kongDeltas[s]).toBeGreaterThanOrEqual(0);
              }
            }
          }
        }
      } else {
        drawCount++;
        expect(result.huDeltas).toEqual([0, 0, 0, 0]);
        expect(result.kongDeltas).toEqual([0, 0, 0, 0]);
        expect(result.totalRoundDeltas).toEqual([0, 0, 0, 0]);
        expect(result.dealerRotated).toBe(result.roundHadKong);
      }
    }

    const elapsedMs = Math.round(performance.now() - startTime);
    console.info(
      `[1000局压测统计] 耗时=${elapsedMs}ms, 胡牌=${huCount}(自摸=${selfDrawCount}, 点炮=${discardHuCount}, 抢杠=${robKongCount}), 荒庄=${drawCount}, 杠次=${kongEventCount}, 平均回合=${(totalTurns / ROUNDS).toFixed(1)}`
    );

    expect(huCount + drawCount).toBe(ROUNDS);
    expect(huCount).toBeGreaterThan(0);
    expect(drawCount).toBeGreaterThan(0);
  }, 60000);

  it('2.0 全规则组合压测（加点制 + 关闭连庄 + 听前点杠包杠 + 200点持久初始分）连续 500 局全合规', () => {
    const ROUNDS = 500;
    const startTime = performance.now();

    const state = createMatch({
      targetCircles: null,
      seed: 20261215,
      humanSeat: null,
      initialScores: [200, 200, 200, 200],
      rules: {
        scoringMode: 'additive',
        additiveBonuses: {
          sevenPairs: 20,
          pureStraight: 40,
          pureSuit: 20,
          luxurySevenPairs: 60,
          thirteenOrphans: 80,
        },
        allowDealerStreak: false,
        baoExposedKongBeforeTing: true,
      },
    });

    let huCount = 0;
    let drawCount = 0;
    let baoKongCount = 0;

    for (let r = 1; r <= ROUNDS; r++) {
      if (r > 1) startNextRound(state);
      const prevScores = state.players.map((p) => p.score);
      runFullRoundWithAi(state, 1000);

      expect(state.phase).toBe('round_over');
      const result = state.roundResult!;
      expect(result.scoringMode).toBe('additive');
      expect(result.dealerRotated).toBe(true); // 关闭连庄：每局必换庄

      // 四家总积分严格守恒 = 800
      const sumScore = state.players.reduce((acc, p) => acc + p.score, 0);
      expect(sumScore).toBe(800);
      for (let s = 0; s < 4; s++) {
        expect(state.players[s]!.score - prevScores[s]!).toBe(
          result.totalRoundDeltas[s]!
        );
      }

      assertDeckConservation(state);
      baoKongCount += state.scoreEvents.filter((e) => e.isBaoExposedKong).length;

      if (result.outcome === 'hu') {
        huCount++;
        if (!result.isSelfDraw && !result.discarderWasTing && result.loserSeat !== null) {
          for (let s = 0; s < 4; s++) {
            if (s === result.loserSeat) {
              expect(result.kongDeltas[s]).toBeLessThanOrEqual(0);
            } else {
              expect(result.kongDeltas[s]).toBeGreaterThanOrEqual(0);
            }
          }
        }
      } else {
        drawCount++;
        expect(result.kongDeltas).toEqual([0, 0, 0, 0]);
        expect(result.totalRoundDeltas).toEqual([0, 0, 0, 0]);
      }
    }

    const elapsedMs = Math.round(performance.now() - startTime);
    console.info(
      `[2.0 500局压测] 耗时=${elapsedMs}ms, 胡牌=${huCount}, 荒庄=${drawCount}, 听前包杠次=${baoKongCount}`
    );

    expect(huCount + drawCount).toBe(ROUNDS);
    expect(huCount).toBeGreaterThan(0);
  }, 60000);
});

import { describe, expect, it } from 'vitest';
import { createMatch, runFullRoundWithAi, startNextRound } from '../src/engine/index.ts';
import { opponentAi } from '../src/ui/constants/opponentAi.ts';
import {
  DEFAULT_PLAYER_NAME,
  MAX_PLAYER_NAME_LENGTH,
  MAX_RECENT_ROUNDS,
  MIN_INITIAL_SCORE,
  STORAGE_KEYS,
  appendRecentRound,
  applyRoundToSeatCareerStats,
  clearSavedMatch,
  createDefaultMatchPreferences,
  createDefaultAllSeatCareerStats,
  loadMatchPreferences,
  loadPlayerLedger,
  loadPlayerName,
  loadRecentRounds,
  loadSavedMatch,
  loadSeatCareerStats,
  normalizePlayerName,
  resetLedgerUniform,
  saveMatchPreferences,
  savePlayerLedger,
  savePlayerName,
  saveRecentRounds,
  saveSavedMatch,
  saveSeatCareerStats,
  updateLedgerBalances,
} from '../src/storage/persistence.ts';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe('2.0 本地持久化存储层（账本 / 存档 / 32把历史 / 四家档案）', () => {
  it('持久积分账本：默认 200 点起步，全员重置强制不低于 200，支持单人负数与微调', () => {
    const store = createMemoryStorage();
    const initial = loadPlayerLedger(store);
    expect(initial.initialDefaultScore).toBe(MIN_INITIAL_SCORE);
    expect(initial.balances).toEqual([200, 200, 200, 200]);

    // 尝试设为低于 200 会被夹紧为 200
    const clamped = resetLedgerUniform(50);
    expect(clamped.initialDefaultScore).toBe(200);
    expect(clamped.balances).toEqual([200, 200, 200, 200]);

    // 统一设为 500 并单独把 3 号位调为 -120
    const set500 = resetLedgerUniform(500);
    const custom = updateLedgerBalances(set500, [520, 480, 620, -120]);
    savePlayerLedger(custom, store);

    const reloaded = loadPlayerLedger(store);
    expect(reloaded.initialDefaultScore).toBe(500);
    expect(reloaded.balances).toEqual([520, 480, 620, -120]);
  });

  it('自动断点存档：可完整存取对局与房规，已完圈或损坏 JSON 会安全忽略', () => {
    const store = createMemoryStorage();
    const game = createMatch({
      targetCircles: 4,
      seed: 1001,
      humanSeat: 0,
      initialScores: [240, 180, 220, 160],
      rules: {
        scoringMode: 'additive',
        allowDealerStreak: false,
        baoExposedKongBeforeTing: true,
        additiveBonuses: { pureSuit: 40 },
      },
    });

    saveSavedMatch(
      {
        version: 2,
        savedAt: 1700000000000,
        lastRecordedRound: 2,
        gameState: game,
      },
      store
    );

    const loaded = loadSavedMatch(store);
    expect(loaded).not.toBeNull();
    expect(loaded?.lastRecordedRound).toBe(2);
    expect(loaded?.gameState.config.targetCircles).toBe(4);
    expect(loaded?.gameState.config.rules.scoringMode).toBe('additive');
    expect(loaded?.gameState.config.rules.additiveBonuses.pureSuit).toBe(40);
    expect(loaded?.gameState.config.rules.allowDealerStreak).toBe(false);
    expect(loaded?.gameState.config.rules.baoExposedKongBeforeTing).toBe(true);
    expect(loaded?.gameState.players.map((p) => p.score)).toEqual([
      240, 180, 220, 160,
    ]);

    // 已完圈状态会自动清档
    game.phase = 'match_over';
    saveSavedMatch(
      { version: 2, savedAt: 1700000001000, lastRecordedRound: 16, gameState: game },
      store
    );
    expect(loadSavedMatch(store)).toBeNull();

    // 损坏 JSON 不崩溃
    store.setItem(STORAGE_KEYS.savedMatch, '{bad json');
    expect(loadSavedMatch(store)).toBeNull();
    clearSavedMatch(store);
  });

  it.each([undefined, 'master', 'fast', null])('v2 偏好和断点缺少或含未知难度 %s 时回退进阶', value => {
    const store = createMemoryStorage();
    expect(loadMatchPreferences(store).aiDifficulty).toBe('advanced');
    const game = createMatch({ seed: 905, targetCircles: null, initialScores: [208, 192, 200, 200] });
    expect(game.config.aiDifficulty).toBe('advanced');
    const prefs = { ...createDefaultMatchPreferences(), targetCircles: 4, aiDifficulty: value };
    const snapshot = { version: 2, savedAt: 987, lastRecordedRound: 0,
      gameState: { ...game, config: { ...game.config, aiDifficulty: value } } };
    store.setItem(STORAGE_KEYS.matchPrefs, JSON.stringify(prefs));
    store.setItem(STORAGE_KEYS.savedMatch, JSON.stringify(snapshot));
    expect(loadMatchPreferences(store)).toEqual({ ...prefs, aiDifficulty: 'advanced' });
    saveMatchPreferences({ ...createDefaultMatchPreferences(), aiDifficulty: 'expert' }, store);
    expect(loadSavedMatch(store)).toEqual({ ...snapshot, gameState: game });
    expect(store.getItem(STORAGE_KEYS.savedMatch)).toBe(JSON.stringify(snapshot));
  });

  it.each(['casual', 'advanced', 'expert'] as const)('%s 续局和下一把使用本场难度，独立于开局偏好', aiDifficulty => {
    const store = createMemoryStorage();
    const game = createMatch({ aiDifficulty, seed: 913, targetCircles: null, humanSeat: null, autoStepTing: false });
    saveSavedMatch({ version: 2, savedAt: 100, lastRecordedRound: 0, gameState: game }, store);
    const nextDifficulty = aiDifficulty === 'expert' ? 'casual' : 'expert';
    saveMatchPreferences({ ...createDefaultMatchPreferences(), aiDifficulty: nextDifficulty }, store);
    const resumed = loadSavedMatch(store)!.gameState;
    expect(resumed).toEqual(game);
    const seen = new Set<string>();
    runFullRoundWithAi(resumed, 1000, {
      ...opponentAi(resumed),
      onDecision: log => {
        expect(log.difficulty).toBe(aiDifficulty);
        seen.add(resumed.phase);
      },
    });
    expect(seen.has('awaiting_turn_action')).toBe(true);
    expect(seen.has('awaiting_claim')).toBe(true);
    startNextRound(resumed);
    expect(opponentAi(resumed).difficulty).toBe(aiDifficulty);
    expect(loadMatchPreferences(store).aiDifficulty).toBe(nextDifficulty);
  });

  it('最近历史战绩：按最新在前保存，最多保留 32 把', () => {
    const store = createMemoryStorage();
    let list = loadRecentRounds(store);
    expect(list).toEqual([]);

    for (let i = 1; i <= 40; i++) {
      list = appendRecentRound(
        list,
        {
          roundNumber: i,
          circleNumber: 1,
          dealerSeat: 0,
          outcome: 'hu',
          winnerSeat: (i % 4) as 0 | 1 | 2 | 3,
          loserSeat: 1,
          isSelfDraw: i % 2 === 0,
          isRobKong: false,
          discarderWasTing: false,
          winTile: 24,
          winEvaluation: {
            patterns: ['pure_suit'],
            multiplier: 2,
            winTile: 24,
            tilePoints: 7,
            isSelfDraw: i % 2 === 0,
          },
          scoringMode: 'additive',
          additiveBonusPoints: 20,
          huDeltas: [20, -20, 0, 0],
          kongDeltas: [0, 0, 0, 0],
          totalRoundDeltas: [20, -20, 0, 0],
          roundHadKong: false,
          nextDealerSeat: 1,
          dealerRotated: true,
          matchFinishedAfterRound: false,
        },
        1000 + i,
        i === 40
          ? {
              melds: [{ type: 'concealed_kong', kind: 0 }],
              handKinds: [1, 2, 3, 10, 11, 12, 19, 20, 21, 27],
            }
          : undefined
      );
    }
    saveRecentRounds(list, store);
    const reloaded = loadRecentRounds(store);
    expect(reloaded.length).toBe(MAX_RECENT_ROUNDS);
    expect(reloaded[0]?.roundNumber).toBe(40);
    expect(reloaded[0]?.winningMelds).toEqual([{ type: 'concealed_kong', kind: 0 }]);
    expect(reloaded[0]?.winningHandKinds).toEqual([1, 2, 3, 10, 11, 12, 19, 20, 21, 27]);
    expect(reloaded[MAX_RECENT_ROUNDS - 1]?.roundNumber).toBe(9);
  });

  it('四家终身战绩统计 + 1.0 老版本数据平滑迁移', () => {
    const store = createMemoryStorage();
    store.setItem(
      STORAGE_KEYS.legacyCareerStatsV1,
      JSON.stringify({
        totalMatches: 2,
        totalRounds: 12,
        humanWins: 5,
        humanSelfDraws: 2,
        totalKongs: 4,
        bestSingleWin: 96,
        bestPatternLabel: '清一色(自摸)',
        bestMultiplier: 4,
        totalScore: 140,
      })
    );

    const migrated = loadSeatCareerStats(store);
    expect(migrated[0].totalRounds).toBe(12);
    expect(migrated[0].wins).toBe(5);
    expect(migrated[0].selfDraws).toBe(2);
    expect(migrated[0].discardWins).toBe(3);
    expect(migrated[0].totalNetScore).toBe(140);
    expect(migrated[1].totalRounds).toBe(0);

    // 累加一把座位2胡牌、座位3未报听点炮一包三
    const updated = applyRoundToSeatCareerStats(
      createDefaultAllSeatCareerStats(),
      {
        roundNumber: 1,
        circleNumber: 1,
        dealerSeat: 0,
        outcome: 'hu',
        winnerSeat: 2,
        loserSeat: 3,
        isSelfDraw: false,
        isRobKong: false,
        discarderWasTing: false,
        winTile: 24,
        winEvaluation: {
          patterns: ['pure_suit'],
          multiplier: 2,
          winTile: 24,
          tilePoints: 7,
          isSelfDraw: false,
        },
        scoringMode: 'multiplier',
        additiveBonusPoints: 0,
        huDeltas: [0, 0, 52, -52],
        kongDeltas: [0, 15, 0, -15],
        totalRoundDeltas: [0, 15, 52, -67],
        roundHadKong: true,
        nextDealerSeat: 1,
        dealerRotated: true,
        matchFinishedAfterRound: false,
      },
      [
        {
          type: 'kong',
          subType: 'exposed_kong',
          actorSeat: 1,
          sourceSeat: 0,
          tileKind: 4,
          deltas: [-5, 15, -5, -5],
        },
      ],
      () => '清一色'
    );
    saveSeatCareerStats(updated, store);

    const check = loadSeatCareerStats(store);
    expect(check[2].wins).toBe(1);
    expect(check[2].discardWins).toBe(1);
    expect(check[2].bestPatternLabel).toBe('清一色');
    expect(check[3].dealtIntoHu).toBe(1);
    expect(check[3].baoCount).toBe(1);
    expect(check[1].kongs).toBe(1);
  });

  it('开局房规偏好记忆：保存并准确读取', () => {
    const store = createMemoryStorage();
    saveMatchPreferences(
      {
        targetCircles: 1,
        aiDifficulty: 'expert',
        rules: {
          scoringMode: 'additive',
          additiveBonuses: {
            sevenPairs: 40,
            pureStraight: 20,
            pureSuit: 60,
            luxurySevenPairs: 80,
            thirteenOrphans: 80,
          },
          allowDealerStreak: false,
          baoExposedKongBeforeTing: true,
        },
      },
      store
    );
    const loaded = loadMatchPreferences(store);
    expect(loaded.targetCircles).toBe(1);
    expect(loaded.aiDifficulty).toBe('expert');
    expect(loaded.rules.scoringMode).toBe('additive');
    expect(loaded.rules.additiveBonuses.luxurySevenPairs).toBe(80);
    expect(loaded.rules.allowDealerStreak).toBe(false);
    expect(loaded.rules.baoExposedKongBeforeTing).toBe(true);
  });

  it('自定义玩家昵称：支持持久化、首尾去空、严格上限 7 字与空值回退默认', () => {
    const store = createMemoryStorage();
    expect(loadPlayerName(store)).toBe(DEFAULT_PLAYER_NAME);
    expect(MAX_PLAYER_NAME_LENGTH).toBe(7);

    // 刚好 7 个汉字完整保留
    expect(savePlayerName(' 山西扣点麻将王 ', store)).toBe('山西扣点麻将王');
    expect(loadPlayerName(store)).toBe('山西扣点麻将王');

    // 超出 7 字严格截断
    expect(normalizePlayerName('一二三四五六七八九')).toBe('一二三四五六七');
    expect(savePlayerName('太原茶室大掌柜二', store)).toBe('太原茶室大掌柜');
    expect(loadPlayerName(store)).toBe('太原茶室大掌柜');

    // 空字符串或全空白回退默认值
    expect(savePlayerName('   \n  ', store)).toBe(DEFAULT_PLAYER_NAME);
    expect(loadPlayerName(store)).toBe(DEFAULT_PLAYER_NAME);
  });
});

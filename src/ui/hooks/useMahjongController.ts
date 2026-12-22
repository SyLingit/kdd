import { useCallback, useEffect, useRef, useState } from 'react';
import { audioManager } from '../../audio/audioManager.ts';
import {
  applyTurnAction,
  chooseAiClaimAction,
  chooseAiTurnAction,
  createMatch,
  getLegalTurnActions,
  getRemainingTileCountsForSeat,
  getTileName,
  startNextRound,
  submitClaimDecision,
  tileKindOf,
} from '../../engine/index.ts';
import type {
  ClaimDecision,
  GameState,
  LegalTurnActions,
  MatchRulesConfig,
  PatternKey,
  SeatIndex,
  TileId,
  TileKind,
  TurnAction,
} from '../../engine/index.ts';
import type { CameraPreset } from '../../scene3d/MahjongScene3D.ts';
import type { DealContext } from '../../scene3d/SceneAnimationDirector.ts';
import {
  type AllSeatCareerStats,
  type MatchPreferences,
  type PlayerLedger,
  type RoundHistoryEntry,
  type SavedMatchSnapshot,
  appendRecentRound,
  applyRoundToSeatCareerStats,
  clearSavedMatch,
  createDefaultAllSeatCareerStats,
  loadMatchPreferences,
  loadPlayerLedger,
  loadPlayerName,
  loadRecentRounds,
  loadSavedMatch,
  loadSeatCareerStats,
  normalizeRulesConfig,
  resetLedgerUniform,
  saveMatchPreferences,
  savePlayerLedger,
  savePlayerName,
  saveRecentRounds,
  saveSavedMatch,
  saveSeatCareerStats,
  updateLedgerBalances,
} from '../../storage/persistence.ts';
import type { EffectKind, TableEffectEvent } from '../components/EffectOverlay.tsx';
import type { FloatingScoreDelta } from '../components/PlayerSeat.tsx';
import {
  PATTERN_LABELS,
  SEAT_PROFILES,
  setHumanDisplayName,
} from '../constants/players.ts';

export type PlaySpeed = 'slow' | 'normal' | 'fast';

export interface CareerStats {
  totalMatches: number;
  totalRounds: number;
  humanWins: number;
  humanSelfDraws: number;
  totalKongs: number;
  bestSingleWin: number;
  bestPatternLabel: string;
  bestMultiplier: number;
  totalScore: number;
}

const SPEED_DELAY_MS: Record<PlaySpeed, number> = {
  slow: 640,
  normal: 430,
  fast: 160,
};

const TING_AUTO_DELAY_MS: Record<PlaySpeed, number> = {
  slow: 660,
  normal: 460,
  fast: 240,
};

const STATS_KEY = 'kdd_career_stats_v1';
const SPEED_KEY = 'kdd_play_speed_v1';
const CAMERA_KEY = 'kdd_camera_preset_v1';

const DEFAULT_STATS: CareerStats = {
  totalMatches: 0,
  totalRounds: 0,
  humanWins: 0,
  humanSelfDraws: 0,
  totalKongs: 0,
  bestSingleWin: 0,
  bestPatternLabel: '',
  bestMultiplier: 0,
  totalScore: 0,
};

function loadStats(): CareerStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return DEFAULT_STATS;
    return { ...DEFAULT_STATS, ...(JSON.parse(raw) as Partial<CareerStats>) };
  } catch {
    return DEFAULT_STATS;
  }
}

function saveStats(stats: CareerStats): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // 忽略隐私模式存储限制
  }
}

function loadSpeed(): PlaySpeed {
  try {
    const raw = localStorage.getItem(SPEED_KEY);
    if (raw === 'slow' || raw === 'normal' || raw === 'fast') return raw;
  } catch {
    // ignore
  }
  return 'normal';
}

function loadCameraPreset(): CameraPreset {
  try {
    const raw = localStorage.getItem(CAMERA_KEY);
    if (raw === 'classic3d' || raw === 'high3d') return raw;
  } catch {
    // ignore
  }
  return 'classic3d';
}

function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

const CLAIM_PRIORITY: Record<ClaimDecision['type'], number> = {
  hu: 3,
  exposed_kong: 2,
  pong: 1,
  pass: 0,
};

/**
 * 计算人类（Seat 0）当前应当展示的可响应按钮：
 * 若场上已有更高优先级的未决策 AI（如 AI 可点炮胡而人类仅能碰/明杠，
 * 或更靠近点炮者/补杠者的上家 AI 可截胡），则先屏蔽人类的低优先级/必然被截胡提示，
 * 让 AI 直接按优先级结算胡牌。
 */
function computeHumanClaimOptions(
  state: GameState | null
): ClaimDecision['type'][] {
  if (!state) return [];

  if (
    state.phase === 'awaiting_claim' &&
    state.pendingClaim &&
    state.pendingClaim.eligibleSeats.includes(0) &&
    state.pendingClaim.decisions[0] === undefined
  ) {
    const pending = state.pendingClaim;
    const opts = pending.optionsBySeat[0] ?? [];
    const humanPriority = Math.max(
      0,
      ...opts.map((o) => CLAIM_PRIORITY[o] ?? 0)
    );
    const humanIdx = pending.eligibleSeats.indexOf(0);

    const blockedByHigherPendingAi = pending.eligibleSeats.some((s, idx) => {
      if (s === 0 || state.players[s]!.isHuman) return false;
      if (pending.decisions[s] !== undefined) return false;
      const aiCanHu = pending.optionsBySeat[s]?.includes('hu') ?? false;
      if (!aiCanHu) return false;
      return humanPriority < CLAIM_PRIORITY.hu || idx < humanIdx;
    });

    return blockedByHigherPendingAi ? [] : opts;
  }

  if (
    state.phase === 'awaiting_rob_kong' &&
    state.pendingRobKong &&
    state.pendingRobKong.eligibleSeats.includes(0) &&
    state.pendingRobKong.decisions[0] === undefined
  ) {
    const pending = state.pendingRobKong;
    const humanIdx = pending.eligibleSeats.indexOf(0);
    const blockedByCloserAi = pending.eligibleSeats
      .slice(0, humanIdx)
      .some((s) => !state.players[s]!.isHuman && pending.decisions[s] === undefined);
    return blockedByCloserAi ? [] : ['hu', 'pass'];
  }

  return [];
}

interface StateSnapshot {
  roundNumber: number;
  phase: GameState['phase'];
  lastDiscardTileId: TileId | null;
  scoreEventCount: number;
  pongCounts: [number, number, number, number];
  humanDrawnId: TileId | null;
}

export function useMahjongController() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [speed, setSpeedState] = useState<PlaySpeed>(loadSpeed);
  const [cameraPreset, setCameraPresetState] =
    useState<CameraPreset>(loadCameraPreset);
  const [selectedTileId, setSelectedTileId] = useState<TileId | null>(null);
  const [isTingSelectMode, setIsTingSelectMode] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [careerStats, setCareerStats] = useState<CareerStats>(loadStats);
  const [matchPrefs, setMatchPrefs] = useState<MatchPreferences>(() =>
    loadMatchPreferences()
  );
  const [playerLedger, setPlayerLedger] = useState<PlayerLedger>(() =>
    loadPlayerLedger()
  );
  const [humanName, setHumanNameState] = useState<string>(() =>
    setHumanDisplayName(loadPlayerName())
  );
  const [seatCareerStats, setSeatCareerStats] = useState<AllSeatCareerStats>(
    () => loadSeatCareerStats()
  );
  const [recentRounds, setRecentRounds] = useState<RoundHistoryEntry[]>(() =>
    loadRecentRounds()
  );
  const [savedMatch, setSavedMatch] = useState<SavedMatchSnapshot | null>(() =>
    loadSavedMatch()
  );
  const [latestEffect, setLatestEffect] = useState<TableEffectEvent | null>(
    null
  );
  const [shakeToken, setShakeToken] = useState<{
    id: number;
    intensity: number;
  } | null>(null);
  const [seatFloatingDeltas, setSeatFloatingDeltas] = useState<
    Record<number, FloatingScoreDelta | null>
  >({});
  const [dealContext, setDealContext] = useState<DealContext | null>(null);
  const [isDealing, setIsDealing] = useState(false);

  const dealRoundSeqRef = useRef<number>(0);
  const dealFallbackTimerRef = useRef<number | null>(null);
  const recordedRoundRef = useRef<number>(0);
  const recordedMatchDoneRef = useRef<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);
  const effectSeqRef = useRef<number>(0);
  const prevSnapshotRef = useRef<StateSnapshot | null>(null);

  const showToast = useCallback((msg: string) => {
    setActionToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setActionToast(null);
    }, 2200);
  }, []);

  const triggerEffect = useCallback(
    (
      kind: EffectKind,
      title: string,
      subtitle?: string,
      shakeIntensity = 0,
      meta?: {
        seat?: SeatIndex;
        kongSubType?: 'exposed_kong' | 'concealed_kong' | 'added_kong';
        patterns?: PatternKey[];
      }
    ) => {
      const id = ++effectSeqRef.current;
      setLatestEffect({
        id,
        kind,
        title,
        subtitle,
        seat: meta?.seat,
        kongSubType: meta?.kongSubType,
        patterns: meta?.patterns,
      });
      if (shakeIntensity > 0) {
        setShakeToken({ id, intensity: shakeIntensity });
      }
    },
    []
  );

  const triggerScoreDeltas = useCallback(
    (deltas: readonly [number, number, number, number]) => {
      const id = ++effectSeqRef.current;
      const next: Record<number, FloatingScoreDelta | null> = {};
      for (let s = 0; s < 4; s++) {
        if (deltas[s] !== 0) {
          next[s] = { id, value: deltas[s]! };
        }
      }
      setSeatFloatingDeltas(next);
    },
    []
  );

  const setSpeed = useCallback((next: PlaySpeed) => {
    setSpeedState(next);
    try {
      localStorage.setItem(SPEED_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const setCameraPreset = useCallback((next: CameraPreset) => {
    setCameraPresetState(next);
    try {
      localStorage.setItem(CAMERA_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const saveMatchPrefs = useCallback((next: MatchPreferences) => {
    const normalized: MatchPreferences = {
      targetCircles: next.targetCircles,
      rules: normalizeRulesConfig(next.rules),
    };
    setMatchPrefs(normalized);
    saveMatchPreferences(normalized);
  }, []);

  const completeDealing = useCallback(() => {
    if (dealFallbackTimerRef.current !== null) {
      window.clearTimeout(dealFallbackTimerRef.current);
      dealFallbackTimerRef.current = null;
    }
    setIsDealing(false);
  }, []);

  const launchRoundDeal = useCallback(
    (dealerSeat: SeatIndex, skipAnimation: boolean) => {
      const d1 = 1 + Math.floor(Math.random() * 6);
      const d2 = 1 + Math.floor(Math.random() * 6);
      const roundKey = ++dealRoundSeqRef.current;
      setDealContext({
        roundKey,
        dealerSeat,
        d1,
        d2,
        skipAnimation,
      });
      if (dealFallbackTimerRef.current !== null) {
        window.clearTimeout(dealFallbackTimerRef.current);
        dealFallbackTimerRef.current = null;
      }
      if (skipAnimation) {
        setIsDealing(false);
      } else {
        setIsDealing(true);
        // 防切后台卡死兜底
        dealFallbackTimerRef.current = window.setTimeout(() => {
          setIsDealing(false);
          dealFallbackTimerRef.current = null;
        }, 7500);
      }
    },
    []
  );

  const startMatch = useCallback(
    (
      targetCircles: 1 | 2 | 4 | null,
      rulesOverride?: Partial<MatchRulesConfig>
    ) => {
      audioManager.playUiClick();
      const nextRules = normalizeRulesConfig(rulesOverride ?? matchPrefs.rules);
      const nextPrefs: MatchPreferences = { targetCircles, rules: nextRules };
      setMatchPrefs(nextPrefs);
      saveMatchPreferences(nextPrefs);

      clearSavedMatch();
      setSavedMatch(null);

      const latestLedger = loadPlayerLedger();
      setPlayerLedger(latestLedger);

      const fresh = createMatch({
        targetCircles,
        humanSeat: 0,
        autoStepTing: false,
        rules: nextRules,
        initialScores: [...latestLedger.balances] as [
          number,
          number,
          number,
          number,
        ],
      });
      recordedRoundRef.current = 0;
      recordedMatchDoneRef.current = false;
      prevSnapshotRef.current = null;
      setSelectedTileId(null);
      setIsTingSelectMode(false);
      setLatestEffect(null);
      setSeatFloatingDeltas({});
      launchRoundDeal(fresh.dealerSeat, false);
      setGameState(fresh);
      showToast(`开局！${SEAT_PROFILES[fresh.dealerSeat].name} 坐庄`);
    },
    [matchPrefs.rules, showToast, launchRoundDeal]
  );

  const resumeSavedMatch = useCallback(() => {
    const snap = savedMatch ?? loadSavedMatch();
    if (!snap) return;
    audioManager.playUiClick();
    recordedRoundRef.current = snap.lastRecordedRound;
    recordedMatchDoneRef.current = false;
    prevSnapshotRef.current = null;
    setSelectedTileId(null);
    setIsTingSelectMode(false);
    setLatestEffect(null);
    setSeatFloatingDeltas({});
    launchRoundDeal(snap.gameState.dealerSeat, true);
    setGameState(cloneState(snap.gameState));
    showToast(
      `继续第 ${snap.gameState.circleNumber} 圈 · 第 ${snap.gameState.roundNumber} 局`
    );
  }, [savedMatch, showToast, launchRoundDeal]);

  const exitToLobby = useCallback(() => {
    audioManager.playUiClick();
    if (gameState?.phase === 'match_over') {
      clearSavedMatch();
      setSavedMatch(null);
    }
    if (dealFallbackTimerRef.current !== null) {
      window.clearTimeout(dealFallbackTimerRef.current);
      dealFallbackTimerRef.current = null;
    }
    prevSnapshotRef.current = null;
    setDealContext(null);
    setIsDealing(false);
    setGameState(null);
    setSelectedTileId(null);
    setIsTingSelectMode(false);
    setActionToast(null);
    setLatestEffect(null);
    setSeatFloatingDeltas({});
  }, [gameState?.phase]);

  const nextRound = useCallback(() => {
    audioManager.playUiClick();
    setLatestEffect(null);
    setSeatFloatingDeltas({});
    setGameState((prev) => {
      if (!prev || prev.phase !== 'round_over') return prev;
      const next = cloneState(prev);
      startNextRound(next);
      launchRoundDeal(next.dealerSeat, false);
      return next;
    });
    setSelectedTileId(null);
    setIsTingSelectMode(false);
  }, [launchRoundDeal]);

  // 监听状态跃迁统一触发音效、离线中文语音、粒子特效与积分跳字（避免 StrictMode 重复触发）
  useEffect(() => {
    if (!gameState) {
      prevSnapshotRef.current = null;
      return;
    }

    const prev = prevSnapshotRef.current;
    const pongCounts: [number, number, number, number] = [
      gameState.players[0].melds.filter((m) => m.type === 'pong').length,
      gameState.players[1].melds.filter((m) => m.type === 'pong').length,
      gameState.players[2].melds.filter((m) => m.type === 'pong').length,
      gameState.players[3].melds.filter((m) => m.type === 'pong').length,
    ];
    const currentSnap: StateSnapshot = {
      roundNumber: gameState.roundNumber,
      phase: gameState.phase,
      lastDiscardTileId: gameState.lastDiscard?.tileId ?? null,
      scoreEventCount: gameState.scoreEvents.length,
      pongCounts,
      humanDrawnId: gameState.players[0].drawnTileId,
    };
    prevSnapshotRef.current = currentSnap;

    if (!prev || gameState.roundNumber !== prev.roundNumber) {
      audioManager.playDealShuffle();
      return;
    }

    // 1. 积分事件（杠牌 / 胡牌）
    let handledActionAudio = false;
    if (gameState.scoreEvents.length > prev.scoreEventCount) {
      const newEvents = gameState.scoreEvents.slice(prev.scoreEventCount);
      const lastEv = newEvents[newEvents.length - 1]!;

      if (lastEv.type === 'kong') {
        handledActionAudio = true;
        const kongSub = lastEv.subType as 'exposed_kong' | 'concealed_kong' | 'added_kong';
        audioManager.playKong(kongSub, lastEv.actorSeat);
        triggerEffect('kong', '杠', undefined, 0, {
          seat: lastEv.actorSeat,
          kongSubType: kongSub,
        });
      } else if (lastEv.type === 'hu') {
        handledActionAudio = true;
        const roundDeltas = gameState.roundResult?.totalRoundDeltas ?? lastEv.deltas;
        triggerScoreDeltas(roundDeltas);
        const isSelfDraw = lastEv.subType === 'self_draw';
        const isRobKong = Boolean(lastEv.isRobKong);
        audioManager.playHu(isSelfDraw, isRobKong, lastEv.actorSeat);
        // 按拍板：特效主视觉移除「抢杠胡」与「一包三」，抢杠胡统一复用「胡」
        const title = isSelfDraw ? '自摸' : '胡';
        const kind: EffectKind = isSelfDraw ? 'self_draw' : 'hu';
        const actorNet = roundDeltas[lastEv.actorSeat];
        triggerEffect(
          kind,
          title,
          `${SEAT_PROFILES[lastEv.actorSeat].name} · ${actorNet >= 0 ? '+' : ''}${actorNet}`,
          1.2,
          {
            seat: lastEv.actorSeat,
            patterns: gameState.roundResult?.winEvaluation?.patterns ?? [],
          }
        );
      }
    }

    // 2. 荒庄流局
    if (
      !handledActionAudio &&
      prev.phase !== gameState.phase &&
      (gameState.phase === 'round_over' || gameState.phase === 'match_over') &&
      gameState.roundResult?.outcome === 'draw'
    ) {
      handledActionAudio = true;
      audioManager.playDrawRound();
      triggerEffect('draw', '荒庄', undefined, 0.4);
    }

    // 3. 碰牌事件
    if (!handledActionAudio) {
      for (let s = 0; s < 4; s++) {
        if (pongCounts[s]! > prev.pongCounts[s]!) {
          handledActionAudio = true;
          audioManager.playPong(s as SeatIndex);
          triggerEffect('pong', '碰', undefined, 0, {
            seat: s as SeatIndex,
          });
          break;
        }
      }
    }

    // 4. 出牌 / 报听扣牌事件
    if (
      !handledActionAudio &&
      gameState.lastDiscard &&
      gameState.lastDiscard.tileId !== prev.lastDiscardTileId
    ) {
      const d = gameState.lastDiscard;
      audioManager.playDiscard(d.kind, d.isTingDiscard, d.seat);
      if (d.isTingDiscard) {
        triggerEffect('ting', '听', SEAT_PROFILES[d.seat].name, 0.7, {
          seat: d.seat,
        });
      }
      return;
    }

    // 5. 人类摸牌音效
    if (
      !handledActionAudio &&
      currentSnap.humanDrawnId !== null &&
      currentSnap.humanDrawnId !== prev.humanDrawnId
    ) {
      audioManager.playTileDraw();
    }
  }, [gameState, triggerEffect, triggerScoreDeltas]);

  // 记录单局结束后的持久账本、四家战绩档案与最近 32 把简要记录
  useEffect(() => {
    if (!gameState) return;
    if (
      (gameState.phase === 'round_over' || gameState.phase === 'match_over') &&
      gameState.roundResult &&
      recordedRoundRef.current !== gameState.roundNumber
    ) {
      recordedRoundRef.current = gameState.roundNumber;
      const r = gameState.roundResult;
      const humanGain = r.totalRoundDeltas[0];
      const humanKongsInRound = gameState.scoreEvents.filter(
        (e) => e.type === 'kong' && e.actorSeat === 0
      ).length;

      // 1. 同步四家持久化账户余额
      const syncedBalances: [number, number, number, number] = [
        gameState.players[0].score,
        gameState.players[1].score,
        gameState.players[2].score,
        gameState.players[3].score,
      ];
      setPlayerLedger((prev) => {
        const nextLedger = updateLedgerBalances(prev, syncedBalances);
        savePlayerLedger(nextLedger);
        return nextLedger;
      });

      // 2. 更新四家终身战绩档案（支撑头像胜率卡片与数据总览）
      setSeatCareerStats((prev) => {
        const nextProfiles = applyRoundToSeatCareerStats(
          prev,
          r,
          gameState.scoreEvents,
          (patterns, isSelfDraw) =>
            patterns.map((p) => PATTERN_LABELS[p].name).join('·') +
            (isSelfDraw ? '(自摸)' : '')
        );
        saveSeatCareerStats(nextProfiles);
        return nextProfiles;
      });

      // 3. 追加最近 32 把简要战绩列表（含 14 张胡牌牌型示意图）
      let winningHandSnapshot:
        | {
            melds: Array<{
              type: 'pong' | 'exposed_kong' | 'concealed_kong' | 'added_kong';
              kind: number;
            }>;
            handKinds: number[];
          }
        | undefined;
      if (r.outcome === 'hu' && r.winnerSeat !== null) {
        const winner = gameState.players[r.winnerSeat];
        const melds = winner.melds.map((m) => ({
          type: m.type,
          kind: m.kind,
        }));
        let standingIds = winner.hand;
        if (r.isSelfDraw) {
          if (winner.drawnTileId !== null) {
            standingIds = winner.hand.filter((id) => id !== winner.drawnTileId);
          } else if (r.winTile !== null) {
            let skipped = false;
            standingIds = winner.hand.filter((id) => {
              if (!skipped && Math.floor(id / 4) === r.winTile) {
                skipped = true;
                return false;
              }
              return true;
            });
          }
        }
        const handKinds = standingIds
          .map((id) => Math.floor(id / 4))
          .sort((a, b) => a - b);
        winningHandSnapshot = { melds, handKinds };
      }

      setRecentRounds((prev) => {
        const nextList = appendRecentRound(
          prev,
          r,
          Date.now(),
          winningHandSnapshot
        );
        saveRecentRounds(nextList);
        return nextList;
      });

      // 4. 兼容维护人类总览指标
      setCareerStats((prev) => {
        let bestPatternLabel = prev.bestPatternLabel;
        let bestMultiplier = prev.bestMultiplier;
        if (r.winnerSeat === 0 && r.winEvaluation) {
          const effMult =
            r.winEvaluation.multiplier * (r.isSelfDraw ? 2 : 1);
          if (effMult > bestMultiplier) {
            bestMultiplier = effMult;
            bestPatternLabel =
              r.winEvaluation.patterns
                .map((p) => PATTERN_LABELS[p].name)
                .join('·') + (r.isSelfDraw ? '(自摸)' : '');
          }
        }

        const next: CareerStats = {
          totalMatches:
            gameState.phase === 'match_over' && !recordedMatchDoneRef.current
              ? prev.totalMatches + 1
              : prev.totalMatches,
          totalRounds: prev.totalRounds + 1,
          humanWins: prev.humanWins + (r.winnerSeat === 0 ? 1 : 0),
          humanSelfDraws:
            prev.humanSelfDraws + (r.winnerSeat === 0 && r.isSelfDraw ? 1 : 0),
          totalKongs: prev.totalKongs + humanKongsInRound,
          bestSingleWin: Math.max(prev.bestSingleWin, humanGain),
          bestPatternLabel,
          bestMultiplier,
          totalScore: prev.totalScore + humanGain,
        };
        if (gameState.phase === 'match_over') {
          recordedMatchDoneRef.current = true;
        }
        saveStats(next);
        return next;
      });
    }
  }, [gameState]);

  // 每次状态跃迁静默自动存档（不进入 3D 渲染循环，零性能影响）；完圈后自动清档
  useEffect(() => {
    if (!gameState) return;
    if (gameState.phase === 'match_over') {
      clearSavedMatch();
      setSavedMatch(null);
      return;
    }
    const snapshot: SavedMatchSnapshot = {
      version: 2,
      savedAt: Date.now(),
      lastRecordedRound: recordedRoundRef.current,
      gameState,
    };
    saveSavedMatch(snapshot);
    setSavedMatch(snapshot);
  }, [gameState]);

  // 自动驱动 AI 出牌、人类报听后自动摸打及 AI 响应（发牌动画期间锁定暂停）
  useEffect(() => {
    if (!gameState || isDealing) return;
    const delay = SPEED_DELAY_MS[speed];
    const tingDelay = TING_AUTO_DELAY_MS[speed];

    if (gameState.phase === 'awaiting_turn_action') {
      const turnSeat = gameState.currentTurnSeat;
      const turnPlayer = gameState.players[turnSeat]!;

      // 人类玩家已报听时：若无可自摸胡且无可杠牌则按自然节奏自动打出摸到的牌
      if (turnPlayer.isHuman) {
        if (!turnPlayer.isTing) return;
        const legal = getLegalTurnActions(gameState, 0);
        if (
          legal.canSelfDrawHu ||
          legal.canConcealedKongKinds.length > 0 ||
          legal.canAddedKongKinds.length > 0
        ) {
          return;
        }
        const timer = window.setTimeout(() => {
          setGameState((prev) => {
            if (
              !prev ||
              prev.phase !== 'awaiting_turn_action' ||
              prev.currentTurnSeat !== 0 ||
              !prev.players[0].isTing
            ) {
              return prev;
            }
            const next = cloneState(prev);
            applyTurnAction(next, 0, { type: 'ting_auto_pass' });
            return next;
          });
        }, tingDelay);
        return () => window.clearTimeout(timer);
      }

      const aiDelay = turnPlayer.isTing ? tingDelay : delay;
      const timer = window.setTimeout(() => {
        setGameState((prev) => {
          if (
            !prev ||
            prev.phase !== 'awaiting_turn_action' ||
            prev.players[prev.currentTurnSeat]!.isHuman
          ) {
            return prev;
          }
          const next = cloneState(prev);
          const seat = next.currentTurnSeat;
          const action = chooseAiTurnAction(next, seat);
          const actorName = SEAT_PROFILES[seat].name;
          if (action.type === 'discard') {
            const tileName = getTileName(tileKindOf(action.tileId));
            showToast(
              action.declareTing
                ? `${actorName} 扣牌报听！`
                : `${actorName} 打出 ${tileName}`
            );
          } else if (
            action.type === 'ting_auto_pass' &&
            next.players[seat]!.drawnTileId !== null
          ) {
            const tileName = getTileName(
              tileKindOf(next.players[seat]!.drawnTileId!)
            );
            showToast(`${actorName} 打出 ${tileName}`);
          } else if (action.type === 'concealed_kong') {
            showToast(`${actorName} 暗杠 ${getTileName(action.kind)}`);
          } else if (action.type === 'added_kong') {
            showToast(`${actorName} 补杠 ${getTileName(action.kind)}`);
          }
          applyTurnAction(next, seat, action);
          return next;
        });
      }, aiDelay);
      return () => window.clearTimeout(timer);
    }

    if (gameState.phase === 'awaiting_claim' && gameState.pendingClaim) {
      const pending = gameState.pendingClaim;
      const aiPendingSeats = pending.eligibleSeats.filter(
        (s) => !gameState.players[s]!.isHuman && pending.decisions[s] === undefined
      );
      if (aiPendingSeats.length === 0) return;

      const humanHasVisiblePrompt = computeHumanClaimOptions(gameState).length > 0;
      const timer = window.setTimeout(
        () => {
          setGameState((prev) => {
            if (!prev || prev.phase !== 'awaiting_claim' || !prev.pendingClaim) {
              return prev;
            }
            const next = cloneState(prev);
            const p = next.pendingClaim!;
            const claimKind = p.kind;
            for (const s of p.eligibleSeats) {
              if (!next.players[s]!.isHuman && p.decisions[s] === undefined) {
                const dec = chooseAiClaimAction(next, s);
                submitClaimDecision(next, s, dec);
                if (next.phase !== 'awaiting_claim') {
                  if (dec.type === 'hu' && next.roundResult?.winnerSeat === s) {
                    showToast(`${SEAT_PROFILES[s].name} 胡牌！`);
                  } else if (
                    dec.type === 'exposed_kong' &&
                    next.currentTurnSeat === s
                  ) {
                    showToast(`${SEAT_PROFILES[s].name} 明杠 ${getTileName(claimKind)}`);
                  } else if (dec.type === 'pong' && next.currentTurnSeat === s) {
                    showToast(`${SEAT_PROFILES[s].name} 碰 ${getTileName(claimKind)}`);
                  }
                  break;
                }
              }
            }
            return next;
          });
        },
        humanHasVisiblePrompt ? 50 : Math.min(delay, 350)
      );
      return () => window.clearTimeout(timer);
    }

    if (gameState.phase === 'awaiting_rob_kong' && gameState.pendingRobKong) {
      const pending = gameState.pendingRobKong;
      const aiSeats = pending.eligibleSeats.filter(
        (s) => !gameState.players[s]!.isHuman && pending.decisions[s] === undefined
      );
      if (aiSeats.length === 0) return;

      const humanHasVisiblePrompt = computeHumanClaimOptions(gameState).length > 0;
      const timer = window.setTimeout(
        () => {
          setGameState((prev) => {
            if (!prev || prev.phase !== 'awaiting_rob_kong' || !prev.pendingRobKong) {
              return prev;
            }
            const next = cloneState(prev);
            const p = next.pendingRobKong!;
            for (const s of p.eligibleSeats) {
              if (!next.players[s]!.isHuman && p.decisions[s] === undefined) {
                submitClaimDecision(next, s, { type: 'hu' });
                if (next.phase !== 'awaiting_rob_kong') {
                  if (next.roundResult?.winnerSeat === s) {
                    showToast(`${SEAT_PROFILES[s].name} 抢杠胡！`);
                  }
                  break;
                }
              }
            }
            return next;
          });
        },
        humanHasVisiblePrompt ? 50 : Math.min(delay, 350)
      );
      return () => window.clearTimeout(timer);
    }
  }, [gameState, speed, showToast, isDealing]);

  const executeHumanTurnAction = useCallback(
    (action: TurnAction) => {
      if (isDealing) return;
      setGameState((prev) => {
        if (!prev || prev.phase !== 'awaiting_turn_action' || prev.currentTurnSeat !== 0) {
          return prev;
        }
        const next = cloneState(prev);
        if (action.type === 'discard' && action.declareTing) {
          showToast('你 扣牌报听！');
        } else if (action.type === 'concealed_kong') {
          showToast(`你 暗杠 ${getTileName(action.kind)}`);
        } else if (action.type === 'added_kong') {
          showToast(`你 补杠 ${getTileName(action.kind)}`);
        } else if (action.type === 'self_draw_hu') {
          showToast('自摸胡牌！');
        }
        applyTurnAction(next, 0, action);
        return next;
      });
      setSelectedTileId(null);
      setIsTingSelectMode(false);
    },
    [showToast, isDealing]
  );

  const executeHumanClaim = useCallback(
    (decision: ClaimDecision) => {
      if (isDealing) return;
      if (decision.type === 'pass') {
        audioManager.playUiClick();
      }
      setGameState((prev) => {
        if (!prev) return prev;
        if (prev.phase !== 'awaiting_claim' && prev.phase !== 'awaiting_rob_kong') {
          return prev;
        }
        const next = cloneState(prev);
        if (decision.type === 'hu') {
          showToast(prev.phase === 'awaiting_rob_kong' ? '抢杠胡！' : '胡牌！');
        } else if (decision.type === 'exposed_kong' && next.pendingClaim) {
          showToast(`你 明杠 ${getTileName(next.pendingClaim.kind)}`);
        } else if (decision.type === 'pong' && next.pendingClaim) {
          showToast(`你 碰 ${getTileName(next.pendingClaim.kind)}`);
        }
        submitClaimDecision(next, 0, decision);
        return next;
      });
    },
    [showToast, isDealing]
  );

  const humanLegalActions: LegalTurnActions | null =
    !isDealing &&
    gameState &&
    gameState.phase === 'awaiting_turn_action' &&
    gameState.currentTurnSeat === 0
      ? getLegalTurnActions(gameState, 0)
      : null;

  const remainingCounts: number[] = gameState
    ? getRemainingTileCountsForSeat(gameState, 0)
    : new Array<number>(34).fill(4);

  const humanClaimOptions: ClaimDecision['type'][] =
    computeHumanClaimOptions(gameState);

  const handleHumanTileClick = useCallback(
    (tileId: TileId) => {
      if (isDealing || !gameState || !humanLegalActions) return;
      const human = gameState.players[0];
      if (human.isTing) return;

      const kind = tileKindOf(tileId);

      if (isTingSelectMode) {
        const isTingCandidate = humanLegalActions.tingDiscardOptions.some(
          (o) => o.discardKind === kind
        );
        if (!isTingCandidate) return;

        if (selectedTileId === tileId) {
          executeHumanTurnAction({ type: 'discard', tileId, declareTing: true });
        } else {
          audioManager.playTileSelect();
          setSelectedTileId(tileId);
        }
        return;
      }

      if (selectedTileId === tileId) {
        executeHumanTurnAction({ type: 'discard', tileId, declareTing: false });
      } else {
        audioManager.playTileSelect();
        setSelectedTileId(tileId);
      }
    },
    [gameState, humanLegalActions, isTingSelectMode, selectedTileId, executeHumanTurnAction, isDealing]
  );

  const handleHumanTileSwipe = useCallback(
    (tileId: TileId) => {
      if (isDealing || !gameState || !humanLegalActions) return;
      const human = gameState.players[0];
      if (human.isTing) return;
      const kind = tileKindOf(tileId);

      if (isTingSelectMode) {
        const isTingCandidate = humanLegalActions.tingDiscardOptions.some(
          (o) => o.discardKind === kind
        );
        if (isTingCandidate) {
          executeHumanTurnAction({ type: 'discard', tileId, declareTing: true });
        }
        return;
      }

      executeHumanTurnAction({ type: 'discard', tileId, declareTing: false });
    },
    [gameState, humanLegalActions, isTingSelectMode, executeHumanTurnAction, isDealing]
  );

  const selectedTingOption = (() => {
    if (!humanLegalActions || selectedTileId === null) return null;
    const kind = tileKindOf(selectedTileId);
    return (
      humanLegalActions.tingDiscardOptions.find((o) => o.discardKind === kind) ??
      null
    );
  })();

  const confirmTingSelection = useCallback(() => {
    if (selectedTileId === null || !selectedTingOption) return;
    executeHumanTurnAction({
      type: 'discard',
      tileId: selectedTileId,
      declareTing: true,
    });
  }, [selectedTileId, selectedTingOption, executeHumanTurnAction]);

  const applyLedgerAdjustment = useCallback(
    (nextLedger: PlayerLedger, prevBalances: readonly [number, number, number, number]) => {
      savePlayerLedger(nextLedger);
      setPlayerLedger(nextLedger);

      // 若存在未完场存档，按差额同步修正存档余额
      const existingSnap = loadSavedMatch();
      if (existingSnap) {
        const cloned = cloneState(existingSnap.gameState);
        for (let s = 0; s < 4; s++) {
          const delta = nextLedger.balances[s]! - prevBalances[s]!;
          cloned.players[s]!.score += delta;
        }
        const updatedSnap: SavedMatchSnapshot = {
          ...existingSnap,
          savedAt: Date.now(),
          gameState: cloned,
        };
        saveSavedMatch(updatedSnap);
        setSavedMatch(updatedSnap);
      }
    },
    []
  );

  const resetAllScores = useCallback(
    (initialAmount: number) => {
      audioManager.playUiClick();
      const prevBalances = [...playerLedger.balances] as [
        number,
        number,
        number,
        number,
      ];
      const nextLedger = resetLedgerUniform(initialAmount);
      applyLedgerAdjustment(nextLedger, prevBalances);
    },
    [playerLedger.balances, applyLedgerAdjustment]
  );

  const setPlayerBalances = useCallback(
    (
      balances: readonly [number, number, number, number],
      nextInitialDefault?: number
    ) => {
      audioManager.playUiClick();
      const prevBalances = [...playerLedger.balances] as [
        number,
        number,
        number,
        number,
      ];
      const nextLedger = updateLedgerBalances(
        playerLedger,
        balances,
        nextInitialDefault
      );
      applyLedgerAdjustment(nextLedger, prevBalances);
    },
    [playerLedger, applyLedgerAdjustment]
  );

  const updateHumanName = useCallback((rawName: string): string => {
    audioManager.playUiClick();
    const saved = savePlayerName(rawName);
    setHumanDisplayName(saved);
    setHumanNameState(saved);
    return saved;
  }, []);

  const resetCareerStats = useCallback(() => {
    audioManager.playUiClick();
    setCareerStats(DEFAULT_STATS);
    saveStats(DEFAULT_STATS);
    const emptyProfiles = createDefaultAllSeatCareerStats();
    setSeatCareerStats(emptyProfiles);
    saveSeatCareerStats(emptyProfiles);
    setRecentRounds([]);
    saveRecentRounds([]);
  }, []);

  return {
    gameState,
    speed,
    setSpeed,
    cameraPreset,
    setCameraPreset,
    selectedTileId,
    setSelectedTileId,
    isTingSelectMode,
    setIsTingSelectMode,
    actionToast,
    latestEffect,
    shakeToken,
    seatFloatingDeltas,
    dealContext,
    isDealing,
    completeDealing,
    careerStats,
    matchPrefs,
    saveMatchPrefs,
    playerLedger,
    humanName,
    updateHumanName,
    resetAllScores,
    setPlayerBalances,
    seatCareerStats,
    recentRounds,
    savedMatch,
    hasSavedMatch: savedMatch !== null,
    resetCareerStats,
    startMatch,
    resumeSavedMatch,
    exitToLobby,
    nextRound,
    humanLegalActions,
    humanClaimOptions,
    remainingCounts,
    selectedTingOption,
    handleHumanTileClick,
    handleHumanTileSwipe,
    confirmTingSelection,
    executeHumanTurnAction,
    executeHumanClaim,
  };
}

export type MahjongController = ReturnType<typeof useMahjongController>;
export type { SeatIndex, TileKind };

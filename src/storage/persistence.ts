import {
  DEFAULT_AI_DIFFICULTY,
  normalizeAiDifficulty,
  type AiDifficulty,
  type GameState,
  type MatchRulesConfig,
  type PatternKey,
  type RoundResult,
  type ScoreEvent,
  type ScoringMode,
  type SeatIndex,
  type TileKind,
  createDefaultMatchRules,
} from '../engine/index.ts';

export const MIN_INITIAL_SCORE = 200;
export const MAX_RECENT_ROUNDS = 32;
export const MAX_PLAYER_NAME_LENGTH = 7;
export const DEFAULT_PLAYER_NAME = '你（主家）';

export const STORAGE_KEYS = {
  matchPrefs: 'kdd_match_prefs_v2',
  savedMatch: 'kdd_saved_match_v2',
  playerLedger: 'kdd_player_ledger_v2',
  careerProfiles: 'kdd_career_profiles_v2',
  recentRounds: 'kdd_recent_rounds_v2',
  playerName: 'kdd_player_name_v2',
  legacyCareerStatsV1: 'kdd_career_stats_v1',
} as const;

export interface MatchPreferences {
  targetCircles: 1 | 2 | 4 | null;
  aiDifficulty: AiDifficulty;
  rules: MatchRulesConfig;
}

export interface PlayerLedger {
  initialDefaultScore: number;
  balances: [number, number, number, number];
  updatedAt: number;
}

export interface SeatCareerStats {
  seat: SeatIndex;
  totalRounds: number;
  wins: number;
  selfDraws: number;
  discardWins: number;
  robKongWins: number;
  dealtIntoHu: number;
  baoCount: number;
  kongs: number;
  bestSingleWin: number;
  bestPatternLabel: string;
  bestPatternScore: number;
  totalNetScore: number;
  /** 预留扩展字段（未来可存放成就徽章、连胜记录、近期走势等） */
  ext?: Record<string, unknown>;
}

export type AllSeatCareerStats = Record<SeatIndex, SeatCareerStats>;

export interface HistoryMeldSnapshot {
  type: 'pong' | 'exposed_kong' | 'concealed_kong' | 'added_kong';
  kind: TileKind;
}

export interface WinningHandSnapshot {
  melds: HistoryMeldSnapshot[];
  handKinds: TileKind[];
}

export interface RoundHistoryEntry {
  id: string;
  timestamp: number;
  roundNumber: number;
  circleNumber: number;
  outcome: 'hu' | 'draw';
  winnerSeat: SeatIndex | null;
  loserSeat: SeatIndex | null;
  isSelfDraw: boolean;
  isRobKong: boolean;
  discarderWasTing: boolean;
  winTile: TileKind | null;
  patterns: PatternKey[];
  scoringMode: ScoringMode;
  multiplier: number;
  additiveBonusPoints: number;
  humanDelta: number;
  winnerDelta: number;
  totalRoundDeltas: [number, number, number, number];
  winningMelds?: HistoryMeldSnapshot[];
  winningHandKinds?: TileKind[];
}

export interface SavedMatchSnapshot {
  version: 2;
  savedAt: number;
  lastRecordedRound: number;
  gameState: GameState;
}

interface LegacyCareerStatsV1 {
  totalMatches?: number;
  totalRounds?: number;
  humanWins?: number;
  humanSelfDraws?: number;
  totalKongs?: number;
  bestSingleWin?: number;
  bestPatternLabel?: string;
  bestMultiplier?: number;
  totalScore?: number;
}

function resolveStorage(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage;
  try {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

function safeReadJson<T>(key: string, storage?: Storage | null): T | null {
  const s = resolveStorage(storage);
  if (!s) return null;
  try {
    const raw = s.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown, storage?: Storage | null): void {
  const s = resolveStorage(storage);
  if (!s) return;
  try {
    s.setItem(key, JSON.stringify(value));
  } catch {
    // 忽略存储配额或隐私模式异常
  }
}

function safeRemove(key: string, storage?: Storage | null): void {
  const s = resolveStorage(storage);
  if (!s) return;
  try {
    s.removeItem(key);
  } catch {
    // ignore
  }
}

function normalizeBonusValue(v: unknown, fallback: 20 | 40 | 60 | 80): 20 | 40 | 60 | 80 {
  return v === 20 || v === 40 || v === 60 || v === 80 ? v : fallback;
}

export function normalizeRulesConfig(input?: Partial<MatchRulesConfig> | null): MatchRulesConfig {
  const def = createDefaultMatchRules();
  if (!input) return def;
  const b = input.additiveBonuses;
  return {
    scoringMode: input.scoringMode === 'additive' ? 'additive' : 'multiplier',
    additiveBonuses: {
      sevenPairs: normalizeBonusValue(b?.sevenPairs, def.additiveBonuses.sevenPairs),
      pureStraight: normalizeBonusValue(b?.pureStraight, def.additiveBonuses.pureStraight),
      pureSuit: normalizeBonusValue(b?.pureSuit, def.additiveBonuses.pureSuit),
      luxurySevenPairs: normalizeBonusValue(b?.luxurySevenPairs, def.additiveBonuses.luxurySevenPairs),
      thirteenOrphans: normalizeBonusValue(b?.thirteenOrphans, def.additiveBonuses.thirteenOrphans),
    },
    allowDealerStreak:
      typeof input.allowDealerStreak === 'boolean'
        ? input.allowDealerStreak
        : def.allowDealerStreak,
    baoExposedKongBeforeTing:
      typeof input.baoExposedKongBeforeTing === 'boolean'
        ? input.baoExposedKongBeforeTing
        : def.baoExposedKongBeforeTing,
  };
}

// ---------------------------------------------------------------------------
// 1. 开局房规偏好记忆 (kdd_match_prefs_v2)
// ---------------------------------------------------------------------------

export function createDefaultMatchPreferences(): MatchPreferences {
  return {
    targetCircles: 2,
    aiDifficulty: DEFAULT_AI_DIFFICULTY,
    rules: createDefaultMatchRules(),
  };
}

export function loadMatchPreferences(storage?: Storage | null): MatchPreferences {
  const raw = safeReadJson<Partial<MatchPreferences>>(STORAGE_KEYS.matchPrefs, storage);
  const def = createDefaultMatchPreferences();
  if (!raw) return def;
  const tc =
    raw.targetCircles === 1 ||
    raw.targetCircles === 2 ||
    raw.targetCircles === 4 ||
    raw.targetCircles === null
      ? raw.targetCircles
      : def.targetCircles;
  return {
    targetCircles: tc,
    aiDifficulty: normalizeAiDifficulty(raw.aiDifficulty),
    rules: normalizeRulesConfig(raw.rules),
  };
}

export function saveMatchPreferences(
  prefs: MatchPreferences,
  storage?: Storage | null
): void {
  safeWriteJson(STORAGE_KEYS.matchPrefs, prefs, storage);
}

// ---------------------------------------------------------------------------
// 2. 四家持久积分账本 (kdd_player_ledger_v2)
// ---------------------------------------------------------------------------

export function createDefaultPlayerLedger(initialScore = MIN_INITIAL_SCORE): PlayerLedger {
  const safeScore = Math.max(MIN_INITIAL_SCORE, Math.round(initialScore));
  return {
    initialDefaultScore: safeScore,
    balances: [safeScore, safeScore, safeScore, safeScore],
    updatedAt: Date.now(),
  };
}

export function loadPlayerLedger(storage?: Storage | null): PlayerLedger {
  const raw = safeReadJson<Partial<PlayerLedger>>(STORAGE_KEYS.playerLedger, storage);
  if (
    !raw ||
    !Array.isArray(raw.balances) ||
    raw.balances.length !== 4 ||
    raw.balances.some((n) => typeof n !== 'number' || !Number.isFinite(n))
  ) {
    return createDefaultPlayerLedger(MIN_INITIAL_SCORE);
  }
  const initialDefaultScore =
    typeof raw.initialDefaultScore === 'number' && Number.isFinite(raw.initialDefaultScore)
      ? Math.max(MIN_INITIAL_SCORE, Math.round(raw.initialDefaultScore))
      : MIN_INITIAL_SCORE;
  return {
    initialDefaultScore,
    balances: [
      Math.round(raw.balances[0]!),
      Math.round(raw.balances[1]!),
      Math.round(raw.balances[2]!),
      Math.round(raw.balances[3]!),
    ],
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
  };
}

export function savePlayerLedger(ledger: PlayerLedger, storage?: Storage | null): void {
  safeWriteJson(STORAGE_KEYS.playerLedger, ledger, storage);
}

/**
 * 统一将四家积分重置为指定的初始金额（强制不低于 200 点）
 */
export function resetLedgerUniform(initialAmount: number): PlayerLedger {
  const safe = Math.max(MIN_INITIAL_SCORE, Math.round(initialAmount));
  return {
    initialDefaultScore: safe,
    balances: [safe, safe, safe, safe],
    updatedAt: Date.now(),
  };
}

export function updateLedgerBalances(
  ledger: PlayerLedger,
  balances: readonly [number, number, number, number],
  nextInitialDefault?: number
): PlayerLedger {
  const initialDefaultScore =
    nextInitialDefault !== undefined
      ? Math.max(MIN_INITIAL_SCORE, Math.round(nextInitialDefault))
      : ledger.initialDefaultScore;
  return {
    initialDefaultScore,
    balances: [
      Math.round(balances[0]),
      Math.round(balances[1]),
      Math.round(balances[2]),
      Math.round(balances[3]),
    ],
    updatedAt: Date.now(),
  };
}

// ---------------------------------------------------------------------------
// 3. 四家各自终身战绩档案 (kdd_career_profiles_v2)
// ---------------------------------------------------------------------------

export function createEmptySeatCareerStats(seat: SeatIndex): SeatCareerStats {
  return {
    seat,
    totalRounds: 0,
    wins: 0,
    selfDraws: 0,
    discardWins: 0,
    robKongWins: 0,
    dealtIntoHu: 0,
    baoCount: 0,
    kongs: 0,
    bestSingleWin: 0,
    bestPatternLabel: '',
    bestPatternScore: 0,
    totalNetScore: 0,
    ext: {},
  };
}

export function createDefaultAllSeatCareerStats(): AllSeatCareerStats {
  return {
    0: createEmptySeatCareerStats(0),
    1: createEmptySeatCareerStats(1),
    2: createEmptySeatCareerStats(2),
    3: createEmptySeatCareerStats(3),
  };
}

function normalizeSeatStats(
  seat: SeatIndex,
  raw?: Partial<SeatCareerStats> | null
): SeatCareerStats {
  const def = createEmptySeatCareerStats(seat);
  if (!raw) return def;
  const num = (v: unknown, fb = 0) =>
    typeof v === 'number' && Number.isFinite(v) ? v : fb;
  return {
    seat,
    totalRounds: Math.max(0, num(raw.totalRounds)),
    wins: Math.max(0, num(raw.wins)),
    selfDraws: Math.max(0, num(raw.selfDraws)),
    discardWins: Math.max(0, num(raw.discardWins)),
    robKongWins: Math.max(0, num(raw.robKongWins)),
    dealtIntoHu: Math.max(0, num(raw.dealtIntoHu)),
    baoCount: Math.max(0, num(raw.baoCount)),
    kongs: Math.max(0, num(raw.kongs)),
    bestSingleWin: Math.max(0, num(raw.bestSingleWin)),
    bestPatternLabel: typeof raw.bestPatternLabel === 'string' ? raw.bestPatternLabel : '',
    bestPatternScore: Math.max(0, num(raw.bestPatternScore)),
    totalNetScore: num(raw.totalNetScore),
    ext: raw.ext && typeof raw.ext === 'object' ? raw.ext : {},
  };
}

export function loadSeatCareerStats(storage?: Storage | null): AllSeatCareerStats {
  const rawV2 = safeReadJson<Partial<Record<SeatIndex, Partial<SeatCareerStats>>>>(
    STORAGE_KEYS.careerProfiles,
    storage
  );
  if (rawV2) {
    return {
      0: normalizeSeatStats(0, rawV2[0]),
      1: normalizeSeatStats(1, rawV2[1]),
      2: normalizeSeatStats(2, rawV2[2]),
      3: normalizeSeatStats(3, rawV2[3]),
    };
  }

  // 平滑迁移 1.0 人类玩家历史战绩到 Seat 0
  const base = createDefaultAllSeatCareerStats();
  const legacy = safeReadJson<LegacyCareerStatsV1>(
    STORAGE_KEYS.legacyCareerStatsV1,
    storage
  );
  if (legacy && typeof legacy.totalRounds === 'number' && legacy.totalRounds > 0) {
    base[0] = {
      ...base[0],
      totalRounds: Math.max(0, legacy.totalRounds),
      wins: Math.max(0, legacy.humanWins ?? 0),
      selfDraws: Math.max(0, legacy.humanSelfDraws ?? 0),
      discardWins: Math.max(
        0,
        (legacy.humanWins ?? 0) - (legacy.humanSelfDraws ?? 0)
      ),
      kongs: Math.max(0, legacy.totalKongs ?? 0),
      bestSingleWin: Math.max(0, legacy.bestSingleWin ?? 0),
      bestPatternLabel: legacy.bestPatternLabel ?? '',
      bestPatternScore: Math.max(0, legacy.bestMultiplier ?? 0),
      totalNetScore: legacy.totalScore ?? 0,
    };
  }
  return base;
}

export function saveSeatCareerStats(
  stats: AllSeatCareerStats,
  storage?: Storage | null
): void {
  safeWriteJson(STORAGE_KEYS.careerProfiles, stats, storage);
}

export function applyRoundToSeatCareerStats(
  current: AllSeatCareerStats,
  result: RoundResult,
  scoreEvents: readonly ScoreEvent[],
  formatPatternLabel: (patterns: readonly PatternKey[], isSelfDraw: boolean) => string
): AllSeatCareerStats {
  const next: AllSeatCareerStats = {
    0: { ...current[0] },
    1: { ...current[1] },
    2: { ...current[2] },
    3: { ...current[3] },
  };

  for (const s of [0, 1, 2, 3] as const) {
    const cur = next[s];
    const delta = result.totalRoundDeltas[s] ?? 0;
    const kongsInRound = scoreEvents.filter(
      (e) => e.type === 'kong' && e.actorSeat === s
    ).length;

    const isWinner = result.outcome === 'hu' && result.winnerSeat === s;
    const isLoser =
      result.outcome === 'hu' && !result.isSelfDraw && result.loserSeat === s;

    let bestPatternLabel = cur.bestPatternLabel;
    let bestPatternScore = cur.bestPatternScore;
    if (isWinner && result.winEvaluation) {
      const roundGain = Math.max(0, result.totalRoundDeltas[s] ?? 0);
      const effRank =
        result.scoringMode === 'additive'
          ? roundGain
          : result.winEvaluation.multiplier * (result.isSelfDraw ? 2 : 1) * 100 +
            roundGain;
      if (effRank >= bestPatternScore) {
        bestPatternScore = effRank;
        bestPatternLabel = formatPatternLabel(
          result.winEvaluation.patterns,
          result.isSelfDraw
        );
      }
    }

    next[s] = {
      ...cur,
      totalRounds: cur.totalRounds + 1,
      wins: cur.wins + (isWinner ? 1 : 0),
      selfDraws: cur.selfDraws + (isWinner && result.isSelfDraw ? 1 : 0),
      discardWins:
        cur.discardWins + (isWinner && !result.isSelfDraw && !result.isRobKong ? 1 : 0),
      robKongWins: cur.robKongWins + (isWinner && result.isRobKong ? 1 : 0),
      dealtIntoHu: cur.dealtIntoHu + (isLoser ? 1 : 0),
      baoCount: cur.baoCount + (isLoser && !result.discarderWasTing ? 1 : 0),
      kongs: cur.kongs + kongsInRound,
      bestSingleWin: Math.max(cur.bestSingleWin, delta),
      bestPatternLabel,
      bestPatternScore,
      totalNetScore: cur.totalNetScore + delta,
    };
  }

  return next;
}

// ---------------------------------------------------------------------------
// 4. 最近 32 把简要历史战绩 (kdd_recent_rounds_v2)
// ---------------------------------------------------------------------------

export function loadRecentRounds(storage?: Storage | null): RoundHistoryEntry[] {
  const raw = safeReadJson<RoundHistoryEntry[]>(STORAGE_KEYS.recentRounds, storage);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item.id === 'string' && Array.isArray(item.totalRoundDeltas))
    .slice(0, MAX_RECENT_ROUNDS);
}

export function saveRecentRounds(
  entries: readonly RoundHistoryEntry[],
  storage?: Storage | null
): void {
  safeWriteJson(STORAGE_KEYS.recentRounds, entries.slice(0, MAX_RECENT_ROUNDS), storage);
}

export function appendRecentRound(
  current: readonly RoundHistoryEntry[],
  result: RoundResult,
  timestamp = Date.now(),
  winningHand?: WinningHandSnapshot
): RoundHistoryEntry[] {
  const entry: RoundHistoryEntry = {
    id: `${timestamp}-${result.circleNumber}-${result.roundNumber}`,
    timestamp,
    roundNumber: result.roundNumber,
    circleNumber: result.circleNumber,
    outcome: result.outcome,
    winnerSeat: result.winnerSeat,
    loserSeat: result.loserSeat,
    isSelfDraw: result.isSelfDraw,
    isRobKong: result.isRobKong,
    discarderWasTing: result.discarderWasTing,
    winTile: result.winTile,
    patterns: result.winEvaluation ? [...result.winEvaluation.patterns] : [],
    scoringMode: result.scoringMode,
    multiplier: result.winEvaluation?.multiplier ?? 1,
    additiveBonusPoints: result.additiveBonusPoints,
    humanDelta: result.totalRoundDeltas[0],
    winnerDelta:
      result.winnerSeat !== null ? result.totalRoundDeltas[result.winnerSeat] ?? 0 : 0,
    totalRoundDeltas: [...result.totalRoundDeltas] as [number, number, number, number],
    ...(winningHand
      ? {
          winningMelds: winningHand.melds.map((m) => ({ ...m })),
          winningHandKinds: [...winningHand.handKinds],
        }
      : {}),
  };

  return [entry, ...current].slice(0, MAX_RECENT_ROUNDS);
}

// ---------------------------------------------------------------------------
// 5. 「继续游戏」自动断点存档 (kdd_saved_match_v2)
// ---------------------------------------------------------------------------

export function loadSavedMatch(storage?: Storage | null): SavedMatchSnapshot | null {
  const raw = safeReadJson<Partial<SavedMatchSnapshot>>(STORAGE_KEYS.savedMatch, storage);
  if (!raw || raw.version !== 2 || !raw.gameState) return null;

  const gs = raw.gameState;
  if (
    !Array.isArray(gs.players) ||
    gs.players.length !== 4 ||
    !Array.isArray(gs.wall) ||
    gs.phase === 'match_over'
  ) {
    return null;
  }

  // 本场难度独立于下次开局偏好，旧断点缺字段时按进阶恢复。
  const normalizedState: GameState = {
    ...gs,
    config: {
      ...gs.config,
      aiDifficulty: normalizeAiDifficulty(gs.config?.aiDifficulty),
      rules: normalizeRulesConfig(gs.config?.rules),
    },
  };

  return {
    version: 2,
    savedAt: typeof raw.savedAt === 'number' ? raw.savedAt : Date.now(),
    lastRecordedRound:
      typeof raw.lastRecordedRound === 'number' ? raw.lastRecordedRound : 0,
    gameState: normalizedState,
  };
}

export function saveSavedMatch(
  snapshot: SavedMatchSnapshot,
  storage?: Storage | null
): void {
  if (snapshot.gameState.phase === 'match_over') {
    clearSavedMatch(storage);
    return;
  }
  safeWriteJson(STORAGE_KEYS.savedMatch, snapshot, storage);
}

export function clearSavedMatch(storage?: Storage | null): void {
  safeRemove(STORAGE_KEYS.savedMatch, storage);
}

// ---------------------------------------------------------------------------
// 6. 自定义玩家昵称 / ID (kdd_player_name_v2)
// ---------------------------------------------------------------------------

/**
 * 规范化玩家自定义 ID：去除首尾空白与换行，按 Unicode 码点截断至最多 7 字，空值回退默认名称。
 */
export function normalizePlayerName(raw: string): string {
  const cleaned = raw.trim().replace(/[\r\n]+/g, '');
  if (!cleaned) return DEFAULT_PLAYER_NAME;
  return Array.from(cleaned).slice(0, MAX_PLAYER_NAME_LENGTH).join('');
}

export function loadPlayerName(storage?: Storage | null): string {
  const raw = safeReadJson<string>(STORAGE_KEYS.playerName, storage);
  if (typeof raw !== 'string') return DEFAULT_PLAYER_NAME;
  return normalizePlayerName(raw);
}

export function savePlayerName(name: string, storage?: Storage | null): string {
  const normalized = normalizePlayerName(name);
  safeWriteJson(STORAGE_KEYS.playerName, normalized, storage);
  return normalized;
}

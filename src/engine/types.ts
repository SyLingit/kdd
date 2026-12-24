import type { AiDifficulty } from './aiDifficulty.ts';

/** 牌种编号：0-8 万，9-17 筒，18-26 条，27-33 东/南/西/北/中/发/白 */
export type TileKind = number;

/** 唯一牌张编号：0..135，kind = Math.floor(id / 4) */
export type TileId = number;

export type Suit = 'wan' | 'tong' | 'tiao' | 'honor';

/** 座位索引：0=下(玩家), 1=右(下家), 2=上(对家), 3=左(上家)，逆时针行牌 */
export type SeatIndex = 0 | 1 | 2 | 3;

/** 固定风位：按逆时针顺序固定为 东 -> 北 -> 西 -> 南 */
export type Wind = 'east' | 'north' | 'west' | 'south';

export type MeldType =
  | 'pong'
  | 'exposed_kong'
  | 'added_kong'
  | 'concealed_kong';

export interface Meld {
  type: MeldType;
  kind: TileKind;
  tileIds: TileId[];
  fromSeat: SeatIndex | null;
}

export interface DiscardRecord {
  /** 本局第几次舍牌。旧断点中缺失时不推测跨席先后。 */
  turn?: number;
  tileId: TileId;
  kind: TileKind;
  /** 报听时打出的扣牌，倒扣在牌河，不可被他家碰、杠、胡 */
  isTingDiscard: boolean;
  /** 是否已被他家碰/明杠/胡走 */
  claimed: boolean;
}

export type PatternKey =
  | 'ping_hu'
  | 'pure_suit'
  | 'pure_straight'
  | 'seven_pairs'
  | 'luxury_seven_pairs'
  | 'double_luxury_seven_pairs'
  | 'triple_luxury_seven_pairs'
  | 'thirteen_orphans';

export interface TingAnalysis {
  /** 所有满足结构成胡（平胡/七对/十三幺）的牌种，含 1-2 点 */
  structuralWaits: TileKind[];
  /** 满足点数 >= 3 的有效自摸胡口 */
  selfDrawWaits: TileKind[];
  /** 满足点数 >= 6 的有效点炮胡口 */
  discardWaits: TileKind[];
  /** 是否满足报听要求（至少包含一张 >= 6 点的有效胡口） */
  canDeclareTing: boolean;
}

export interface TingDiscardOption {
  discardKind: TileKind;
  analysis: TingAnalysis;
}

export interface WinEvaluation {
  patterns: PatternKey[];
  multiplier: number;
  winTile: TileKind;
  tilePoints: number;
  isSelfDraw: boolean;
}

export type ScoringMode = 'multiplier' | 'additive';
export type AdditiveBonusValue = 20 | 40 | 60 | 80;

export interface AdditiveBonusConfig {
  sevenPairs: AdditiveBonusValue;
  pureStraight: AdditiveBonusValue;
  pureSuit: AdditiveBonusValue;
  luxurySevenPairs: AdditiveBonusValue;
  thirteenOrphans: AdditiveBonusValue;
}

export interface MatchRulesConfig {
  scoringMode: ScoringMode;
  additiveBonuses: AdditiveBonusConfig;
  allowDealerStreak: boolean;
  baoExposedKongBeforeTing: boolean;
}

export const DEFAULT_ADDITIVE_BONUSES: AdditiveBonusConfig = {
  sevenPairs: 20,
  pureStraight: 20,
  pureSuit: 20,
  luxurySevenPairs: 40,
  thirteenOrphans: 80,
};

export function createDefaultMatchRules(): MatchRulesConfig {
  return {
    scoringMode: 'multiplier',
    additiveBonuses: { ...DEFAULT_ADDITIVE_BONUSES },
    allowDealerStreak: true,
    baoExposedKongBeforeTing: false,
  };
}

export interface ScoreEvent {
  type: 'kong' | 'hu';
  subType:
    | 'exposed_kong'
    | 'added_kong'
    | 'concealed_kong'
    | 'self_draw'
    | 'discard_ting'
    | 'discard_bao';
  actorSeat: SeatIndex;
  sourceSeat: SeatIndex | null;
  tileKind: TileKind;
  /** 四家本笔净变化，总和严格为 0 */
  deltas: [number, number, number, number];
  patterns?: PatternKey[];
  multiplier?: number;
  scoringMode?: ScoringMode;
  additiveBonusPoints?: number;
  isBaoExposedKong?: boolean;
  isRobKong?: boolean;
}

export interface RoundResult {
  roundNumber: number;
  circleNumber: number;
  dealerSeat: SeatIndex;
  outcome: 'hu' | 'draw';
  winnerSeat: SeatIndex | null;
  loserSeat: SeatIndex | null;
  isSelfDraw: boolean;
  isRobKong: boolean;
  discarderWasTing: boolean;
  winTile: TileKind | null;
  winEvaluation: WinEvaluation | null;
  scoringMode: ScoringMode;
  additiveBonusPoints: number;
  huDeltas: [number, number, number, number];
  kongDeltas: [number, number, number, number];
  totalRoundDeltas: [number, number, number, number];
  roundHadKong: boolean;
  nextDealerSeat: SeatIndex;
  dealerRotated: boolean;
  matchFinishedAfterRound: boolean;
}

export interface MatchConfig {
  /** 同一场三名对手共用，出牌速度由界面单独管理。 */
  aiDifficulty?: AiDifficulty;
  /** 目标圈数：1/2/4 圈，null 表示无限局 */
  targetCircles: 1 | 2 | 4 | null;
  seed?: number;
  /** 人类玩家座位，null 表示全 AI 自动对局（用于压测） */
  humanSeat?: SeatIndex | null;
  /** 是否在一次调用内自动连步推进所有已报听玩家摸打（默认 true；UI 设 false 以逐拍展示音效与飞牌） */
  autoStepTing?: boolean;
  /** 2.0 自定义房规（缺省则沿用 1.0 默认翻倍/连庄/不包杠） */
  rules?: Partial<Omit<MatchRulesConfig, 'additiveBonuses'>> & {
    additiveBonuses?: Partial<AdditiveBonusConfig>;
  };
  /** 2.0 四家起始持久化余额（默认 [0, 0, 0, 0]） */
  initialScores?: [number, number, number, number];
}

export interface PlayerState {
  seat: SeatIndex;
  wind: Wind;
  isHuman: boolean;
  hand: TileId[];
  melds: Meld[];
  discards: DiscardRecord[];
  isTing: boolean;
  tingAnalysis: TingAnalysis | null;
  /** 刚摸进来的牌（用于手牌分离展示、报听自动摸打及暗杠约束） */
  drawnTileId: TileId | null;
  score: number;
  roundKongScore: number;
}

export type GamePhase =
  | 'awaiting_turn_action'
  | 'awaiting_claim'
  | 'awaiting_rob_kong'
  | 'round_over'
  | 'match_over';

export type TurnAction =
  | { type: 'discard'; tileId: TileId; declareTing?: boolean }
  | { type: 'concealed_kong'; kind: TileKind }
  | { type: 'added_kong'; kind: TileKind }
  | { type: 'self_draw_hu' }
  | { type: 'ting_auto_pass' };

export type ClaimDecision =
  | { type: 'hu' }
  | { type: 'exposed_kong' }
  | { type: 'pong' }
  | { type: 'pass' };

export interface PendingClaim {
  discarderSeat: SeatIndex;
  tileId: TileId;
  kind: TileKind;
  eligibleSeats: SeatIndex[];
  optionsBySeat: Record<number, ClaimDecision['type'][]>;
  decisions: Record<number, ClaimDecision>;
}

export interface PendingRobKong {
  kongSeat: SeatIndex;
  kind: TileKind;
  tileId: TileId;
  eligibleSeats: SeatIndex[];
  decisions: Record<number, 'hu' | 'pass'>;
}

export interface LegalTurnActions {
  canDiscardTileIds: TileId[];
  tingDiscardOptions: TingDiscardOption[];
  canConcealedKongKinds: TileKind[];
  canAddedKongKinds: TileKind[];
  /** 已报听玩家刚摸到可自摸胡的牌 */
  canSelfDrawHu: boolean;
  /** 已报听玩家刚摸牌后是否需要选择胡/杠或过 */
  mustChooseTingAutoPass: boolean;
}

export interface GameState {
  config: {
    aiDifficulty: AiDifficulty;
    targetCircles: 1 | 2 | 4 | null;
    seed: number;
    humanSeat: SeatIndex | null;
    autoStepTing: boolean;
    rules: MatchRulesConfig;
  };
  rngState: number;
  roundNumber: number;
  initialEastSeat: SeatIndex;
  dealerSeat: SeatIndex;
  /** 累计换庄次数，每满 4 次推进 1 圈 */
  dealerRotations: number;
  circleNumber: number;
  circleRotationProgress: number;
  phase: GamePhase;
  currentTurnSeat: SeatIndex;
  /** 当前牌墙（从头部 index 0 摸牌，从尾部 pop() 杠后补牌） */
  wall: TileId[];
  /** 发牌后初始牌墙长度（常规 83 张） */
  initialWallLength: number;
  /** 本局正常摸牌从牌头摸走的张数 */
  wallHeadDrawnCount: number;
  /** 本局杠后补牌从牌尾摸走的张数 */
  wallTailDrawnCount: number;
  players: [PlayerState, PlayerState, PlayerState, PlayerState];
  pendingClaim: PendingClaim | null;
  pendingRobKong: PendingRobKong | null;
  roundHadKong: boolean;
  roundKongDeltas: [number, number, number, number];
  scoreEvents: ScoreEvent[];
  roundResult: RoundResult | null;
  roundHistory: RoundResult[];
  turnCount: number;
  /** 本局最后一次出牌信息 */
  lastDiscard: { seat: SeatIndex; tileId: TileId; kind: TileKind; isTingDiscard: boolean } | null;
}

import { getTilePoints } from './tiles.ts';
import {
  type AdditiveBonusConfig,
  DEFAULT_ADDITIVE_BONUSES,
  type MeldType,
  type PatternKey,
  type ScoreEvent,
  type ScoringMode,
  type SeatIndex,
  type TileKind,
} from './types.ts';

export interface HuSettlementParams {
  winnerSeat: SeatIndex;
  dealerSeat: SeatIndex;
  winTile: TileKind;
  multiplier: number;
  patterns: PatternKey[];
  isSelfDraw: boolean;
  discardSeat: SeatIndex | null;
  discarderWasTing: boolean;
  isRobKong?: boolean;
  scoringMode?: ScoringMode;
  additiveBonuses?: AdditiveBonusConfig;
}

export interface HuSettlementResult {
  /** 其余各家理论上各自应付的一份金额（索引对应座位，赢家位为 0） */
  shares: [number, number, number, number];
  /** 实际净分变动（点炮未报听时由点炮者一包三），总和严格为 0 */
  deltas: [number, number, number, number];
  scoringMode: ScoringMode;
  additiveBonusPoints: number;
  event: ScoreEvent;
}

/**
 * 计算 2.0 加点模式下本次命中牌型的总加点数：
 * - 平胡 +0
 * - 七小对 / 一条龙 / 清一色 / 豪华七对 / 十三幺 按配置值相加
 * - 双豪华七对按 豪七 × 2，三豪华七对按 豪七 × 3 自动叠加
 */
export function calculateAdditiveBonusPoints(
  patterns: readonly PatternKey[],
  config: AdditiveBonusConfig = DEFAULT_ADDITIVE_BONUSES
): number {
  let total = 0;
  for (const p of patterns) {
    switch (p) {
      case 'seven_pairs':
        total += config.sevenPairs;
        break;
      case 'pure_straight':
        total += config.pureStraight;
        break;
      case 'pure_suit':
        total += config.pureSuit;
        break;
      case 'luxury_seven_pairs':
        total += config.luxurySevenPairs;
        break;
      case 'double_luxury_seven_pairs':
        total += config.luxurySevenPairs * 2;
        break;
      case 'triple_luxury_seven_pairs':
        total += config.luxurySevenPairs * 3;
        break;
      case 'thirteen_orphans':
        total += config.thirteenOrphans;
        break;
      case 'ping_hu':
      default:
        break;
    }
  }
  return total;
}

/**
 * 计算胡牌计分：
 * - 翻倍模式：单份 = (胡牌牌点 + 庄家加成5?) × 牌型总倍数 × (自摸 ? 2 : 1)
 * - 加点模式：单份 = (胡牌牌点 + 庄家加成5? + 特殊牌型加点总和) × (自摸 ? 2 : 1)
 * - 赢家是庄家：三家都 +5；赢家是闲家：仅庄家那一份 +5
 * - 自摸或点炮者已报听：三家各付各的份额；点炮者未报听：点炮者一人全包三家份额（一包三）
 */
export function calculateHuSettlement(
  params: HuSettlementParams
): HuSettlementResult {
  const {
    winnerSeat,
    dealerSeat,
    winTile,
    multiplier,
    patterns,
    isSelfDraw,
    discardSeat,
    discarderWasTing,
    isRobKong = false,
    scoringMode = 'multiplier',
    additiveBonuses = DEFAULT_ADDITIVE_BONUSES,
  } = params;

  const tilePoints = getTilePoints(winTile);
  const additiveBonusPoints =
    scoringMode === 'additive'
      ? calculateAdditiveBonusPoints(patterns, additiveBonuses)
      : 0;
  const shares: [number, number, number, number] = [0, 0, 0, 0];

  for (let s = 0; s < 4; s++) {
    if (s === winnerSeat) continue;
    const dealerBonus = winnerSeat === dealerSeat || s === dealerSeat ? 5 : 0;
    const base =
      scoringMode === 'additive'
        ? tilePoints + dealerBonus + additiveBonusPoints
        : (tilePoints + dealerBonus) * multiplier;
    shares[s] = isSelfDraw ? base * 2 : base;
  }

  const deltas: [number, number, number, number] = [0, 0, 0, 0];
  let totalWin = 0;

  if (isSelfDraw || discarderWasTing) {
    for (let s = 0; s < 4; s++) {
      if (s === winnerSeat) continue;
      const pay = shares[s]!;
      deltas[s] = -pay;
      totalWin += pay;
    }
  } else {
    if (discardSeat === null || discardSeat === winnerSeat) {
      throw new Error('点炮结算缺少有效的点炮玩家座位');
    }
    for (let s = 0; s < 4; s++) {
      if (s === winnerSeat) continue;
      totalWin += shares[s]!;
    }
    deltas[discardSeat] = -totalWin;
  }

  deltas[winnerSeat] = totalWin;
  assertZeroSum(deltas);

  const subType: ScoreEvent['subType'] = isSelfDraw
    ? 'self_draw'
    : discarderWasTing
      ? 'discard_ting'
      : 'discard_bao';

  return {
    shares,
    deltas,
    scoringMode,
    additiveBonusPoints,
    event: {
      type: 'hu',
      subType,
      actorSeat: winnerSeat,
      sourceSeat: discardSeat,
      tileKind: winTile,
      deltas: [...deltas] as [number, number, number, number],
      patterns: [...patterns],
      multiplier,
      scoringMode,
      additiveBonusPoints,
      isRobKong,
    },
  };
}

/**
 * 计算杠分即时结算（不带庄）：
 * - 明杠（普通三家摊）/补杠：其余三家各付牌点，杠家共收 牌点 × 3
 * - 听前点杠包杠（baoPayerSeat !== null）：点杠者一人付 牌点 × 3，其余两家 0
 * - 暗杠：其余三家各付牌点 × 2，杠家共收 牌点 × 6
 * 注：对局中即时结算；若本局最终发生未报听点炮“一包三”，胡牌结算时会通过
 * `reconcileKongSettlementForBao` 将杠分重算为包赔者一包三（且点炮者自己杠作废）；
 * 若本局最终荒庄，所有已结杠分作废退回。
 */
export function calculateKongSettlement(
  kongSeat: SeatIndex,
  kind: TileKind,
  kongType: Extract<MeldType, 'exposed_kong' | 'added_kong' | 'concealed_kong'>,
  sourceSeat: SeatIndex | null = null,
  baoPayerSeat: SeatIndex | null = null
): { deltas: [number, number, number, number]; event: ScoreEvent } {
  const points = getTilePoints(kind);
  const isBaoExposedKong =
    kongType === 'exposed_kong' &&
    baoPayerSeat !== null &&
    baoPayerSeat !== kongSeat;
  const deltas: [number, number, number, number] = [0, 0, 0, 0];

  if (isBaoExposedKong) {
    deltas[kongSeat] = points * 3;
    deltas[baoPayerSeat] = -points * 3;
  } else {
    const perPayer = kongType === 'concealed_kong' ? points * 2 : points;
    for (let s = 0; s < 4; s++) {
      if (s === kongSeat) {
        deltas[s] = perPayer * 3;
      } else {
        deltas[s] = -perPayer;
      }
    }
  }

  assertZeroSum(deltas);

  return {
    deltas,
    event: {
      type: 'kong',
      subType: kongType,
      actorSeat: kongSeat,
      sourceSeat,
      tileKind: kind,
      deltas: [...deltas] as [number, number, number, number],
      isBaoExposedKong,
    },
  };
}

export interface BaoKongReconciliationResult {
  finalKongDeltas: [number, number, number, number];
  adjustmentDeltas: [number, number, number, number];
}

/**
 * 未报听点炮“一包三（包胡包杠）”时的本局杠分清算：
 * - 点炮者自己本局的杠全部作废（0 分，此前已收的他家杠分全额退回）；
 * - 其他各家本局的杠分保持原总额（+3×点数 或 +6×点数），全部由点炮者一人包赔，
 *   其余非点炮家在本局不支付任何杠分。
 */
export function reconcileKongSettlementForBao(
  kongEvents: readonly ScoreEvent[],
  baoSeat: SeatIndex,
  currentKongDeltas: readonly [number, number, number, number]
): BaoKongReconciliationResult {
  const finalKongDeltas: [number, number, number, number] = [0, 0, 0, 0];

  for (const ev of kongEvents) {
    if (ev.type !== 'kong') continue;
    if (ev.actorSeat === baoSeat) continue;

    const gain = ev.deltas[ev.actorSeat] ?? 0;
    finalKongDeltas[ev.actorSeat] = (finalKongDeltas[ev.actorSeat] ?? 0) + gain;
    finalKongDeltas[baoSeat] = (finalKongDeltas[baoSeat] ?? 0) - gain;
  }

  const adjustmentDeltas: [number, number, number, number] = [
    finalKongDeltas[0] - currentKongDeltas[0],
    finalKongDeltas[1] - currentKongDeltas[1],
    finalKongDeltas[2] - currentKongDeltas[2],
    finalKongDeltas[3] - currentKongDeltas[3],
  ];

  assertZeroSum(finalKongDeltas);
  assertZeroSum(adjustmentDeltas);

  return {
    finalKongDeltas,
    adjustmentDeltas,
  };
}

function assertZeroSum(deltas: readonly number[]): void {
  const sum = deltas.reduce((acc, v) => acc + v, 0);
  if (sum !== 0) {
    throw new Error(`结算破坏零和守恒: deltas=${JSON.stringify(deltas)}`);
  }
}

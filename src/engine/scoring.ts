import { getTilePoints } from './tiles.ts';
import type { MeldType, PatternKey, SeatIndex, ScoreEvent, TileKind } from './types.ts';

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
}

export interface HuSettlementResult {
  /** 其余各家理论上各自应付的一份金额（索引对应座位，赢家位为 0） */
  shares: [number, number, number, number];
  /** 实际净分变动（点炮未报听时由点炮者一包三），总和严格为 0 */
  deltas: [number, number, number, number];
  event: ScoreEvent;
}

/**
 * 计算胡牌计分：
 * 单份 = (胡牌牌点 + 庄家加成5?) × 牌型总倍数
 * 自摸时单份再 ×2
 * - 赢家是庄家：三家都 +5
 * - 赢家是闲家：仅庄家那一份 +5
 * - 自摸或点炮者已报听：三家各付各的份额
 * - 点炮者未报听：点炮者一人全包三家份额总和（一包三）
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
  } = params;

  const tilePoints = getTilePoints(winTile);
  const shares: [number, number, number, number] = [0, 0, 0, 0];

  for (let s = 0; s < 4; s++) {
    if (s === winnerSeat) continue;
    const dealerBonus = winnerSeat === dealerSeat || s === dealerSeat ? 5 : 0;
    const base = (tilePoints + dealerBonus) * multiplier;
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
    event: {
      type: 'hu',
      subType,
      actorSeat: winnerSeat,
      sourceSeat: discardSeat,
      tileKind: winTile,
      deltas: [...deltas] as [number, number, number, number],
      patterns: [...patterns],
      multiplier,
      isRobKong,
    },
  };
}

/**
 * 计算杠分即时结算（不带庄）：
 * - 明杠/补杠：其余三家各付牌点，杠家共收 牌点 × 3
 * - 暗杠：其余三家各付牌点 × 2，杠家共收 牌点 × 6
 * 注：对局中即时结算；若本局最终发生未报听点炮“一包三”，胡牌结算时会通过
 * `reconcileKongSettlementForBao` 将杠分重算为包赔者一包三（且点炮者自己杠作废）。
 */
export function calculateKongSettlement(
  kongSeat: SeatIndex,
  kind: TileKind,
  kongType: Extract<MeldType, 'exposed_kong' | 'added_kong' | 'concealed_kong'>,
  sourceSeat: SeatIndex | null = null
): { deltas: [number, number, number, number]; event: ScoreEvent } {
  const points = getTilePoints(kind);
  const perPayer = kongType === 'concealed_kong' ? points * 2 : points;
  const deltas: [number, number, number, number] = [0, 0, 0, 0];

  for (let s = 0; s < 4; s++) {
    if (s === kongSeat) {
      deltas[s] = perPayer * 3;
    } else {
      deltas[s] = -perPayer;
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

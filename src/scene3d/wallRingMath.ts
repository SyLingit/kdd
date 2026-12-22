import type { SeatIndex } from '../engine/types.ts';
import { TILE_D, TILE_W } from './tileGeometry.ts';

/** 标准 136 张麻将牌墙共 68 墩（每家面前 17 墩） */
export const WALL_RING_STACKS = 68;
export const WALL_STACKS_PER_SIDE = 17;
export const TOTAL_WALL_TILES = 136;

/**
 * 顺时针环形牌墙起始墩索引（面对该面牌墙从右往左为顺时针递增）：
 * - seat 0（下/玩家）：0..16（右→左，+X→-X）
 * - seat 3（左/上家）：17..33（下→上，+Z→-Z）
 * - seat 2（上/对家）：34..50（左→右，-X→+X）
 * - seat 1（右/下家）：51..67（上→下，-Z→+Z）
 */
export const SEAT_WALL_START: Record<SeatIndex, number> = {
  0: 0,
  3: 17,
  2: 34,
  1: 51,
};

export interface DiceOpeningResult {
  dealerSeat: SeatIndex;
  d1: number;
  d2: number;
  sum: number;
  leaveStacks: number;
  openSeat: SeatIndex;
  headStartRingIdx: number;
  tailStartRingIdx: number;
}

export interface WallRingTransform {
  x: number;
  z: number;
  rotY: number;
  sideSeat: SeatIndex;
  posInSide: number;
}

/**
 * 掷双骰定门与留墩（规则乙）：
 * - 从庄家本家算 1，按逆时针（0→1→2→3）数 d1+d2 确定开门方位 openSeat；
 * - 面对该面墙从右往左（顺时针）留出 min(d1, d2) 墩归入牌尾；
 * - 抓牌与摸牌从 headStartRingIdx 起顺时针推进；杠补从 tailStartRingIdx 起逆时针倒向推进。
 */
export function computeDiceOpening(
  dealerSeat: SeatIndex,
  d1: number,
  d2: number
): DiceOpeningResult {
  const safeD1 = Math.max(1, Math.min(6, Math.round(d1)));
  const safeD2 = Math.max(1, Math.min(6, Math.round(d2)));
  const sum = safeD1 + safeD2;
  const leaveStacks = Math.min(safeD1, safeD2);
  const openSeat = ((dealerSeat + sum - 1) % 4) as SeatIndex;
  const headStartRingIdx =
    (SEAT_WALL_START[openSeat] + leaveStacks) % WALL_RING_STACKS;
  const tailStartRingIdx =
    (headStartRingIdx - 1 + WALL_RING_STACKS) % WALL_RING_STACKS;

  return {
    dealerSeat,
    d1: safeD1,
    d2: safeD2,
    sum,
    leaveStacks,
    openSeat,
    headStartRingIdx,
    tailStartRingIdx,
  };
}

export interface WallStackCountsResult {
  /** 每墩剩余张数（0 / 1 / 2），索引为顺时针环形墩号 0..67 */
  counts: number[];
  /** 是否属于「留七整墩」保留区（杠补尾端 + 残张不算墩再向牌头留满 7 整墩） */
  reserved: boolean[];
  /** 下一次从牌头摸牌将拿走的环形墩号与层级（无牌则为 null） */
  nextHead: { ringIdx: number; layer: 0 | 1 } | null;
  /** 下一次从牌尾杠补将拿走的环形墩号与层级（无牌则为 null） */
  nextTail: { ringIdx: number; layer: 0 | 1 } | null;
}

/**
 * 计算 68 墩环形牌墙在给定牌头/牌尾扣减数下的精确每墩余张与保留区。
 * - headTaken：自 headStartRingIdx 起顺时针递增（+1 mod 68）逐张先上后下扣减；
 * - tailTaken：自 tailStartRingIdx 起逆时针递减（-1 mod 68）逐张先上后下扣减。
 */
export function computeWallStackCounts(
  headTaken: number,
  tailTaken: number,
  headStartRingIdx: number
): WallStackCountsResult {
  const counts = new Array<number>(WALL_RING_STACKS).fill(2);
  const reserved = new Array<boolean>(WALL_RING_STACKS).fill(false);

  const safeHeadStart =
    ((headStartRingIdx % WALL_RING_STACKS) + WALL_RING_STACKS) %
    WALL_RING_STACKS;
  const tailStart =
    (safeHeadStart - 1 + WALL_RING_STACKS) % WALL_RING_STACKS;

  // 1. 扣减牌头（顺时针）
  let remHead = Math.max(0, Math.round(headTaken));
  for (let offset = 0; offset < WALL_RING_STACKS && remHead > 0; offset++) {
    const ringIdx = (safeHeadStart + offset) % WALL_RING_STACKS;
    const take = Math.min(counts[ringIdx]!, remHead);
    counts[ringIdx]! -= take;
    remHead -= take;
  }

  // 2. 扣减牌尾（逆时针）
  let remTail = Math.max(0, Math.round(tailTaken));
  for (let offset = 0; offset < WALL_RING_STACKS && remTail > 0; offset++) {
    const ringIdx = (tailStart - offset + WALL_RING_STACKS) % WALL_RING_STACKS;
    const take = Math.min(counts[ringIdx]!, remTail);
    counts[ringIdx]! -= take;
    remTail -= take;
  }

  // 3. 标记「留七整墩」保留区（与 engine getReservedWallCount 公式严格一致）
  const safeTail = Math.max(0, Math.round(tailTaken));
  const reservedCutoff = Math.floor(safeTail / 2) + (safeTail % 2) + 7;
  for (let offset = 0; offset < reservedCutoff && offset < WALL_RING_STACKS; offset++) {
    const ringIdx = (tailStart - offset + WALL_RING_STACKS) % WALL_RING_STACKS;
    reserved[ringIdx] = true;
  }

  // 4. 定位下一次牌头 / 牌尾待取牌位
  let nextHead: { ringIdx: number; layer: 0 | 1 } | null = null;
  for (let offset = 0; offset < WALL_RING_STACKS; offset++) {
    const ringIdx = (safeHeadStart + offset) % WALL_RING_STACKS;
    const c = counts[ringIdx]!;
    if (c > 0) {
      nextHead = { ringIdx, layer: (c - 1) as 0 | 1 };
      break;
    }
  }

  let nextTail: { ringIdx: number; layer: 0 | 1 } | null = null;
  for (let offset = 0; offset < WALL_RING_STACKS; offset++) {
    const ringIdx = (tailStart - offset + WALL_RING_STACKS) % WALL_RING_STACKS;
    const c = counts[ringIdx]!;
    if (c > 0) {
      nextTail = { ringIdx, layer: (c - 1) as 0 | 1 };
      break;
    }
  }

  return { counts, reserved, nextHead, nextTail };
}

/**
 * 获取顺时针第 ringIdx 墩在桌面上的水平坐标与朝向。
 * 与 2.5D 底图绿绒内沿对齐（radius = 6.28，wallScale = 0.56）。
 */
export function getWallRingTransform(
  ringIdx: number,
  wallScale = 0.56
): WallRingTransform {
  const idx =
    ((ringIdx % WALL_RING_STACKS) + WALL_RING_STACKS) % WALL_RING_STACKS;
  const sideIdx = Math.floor(idx / WALL_STACKS_PER_SIDE);
  const posInSide = idx % WALL_STACKS_PER_SIDE;
  const step = TILE_W * wallScale + 0.02;
  const radius = 6.28;
  const half = (WALL_STACKS_PER_SIDE - 1) / 2; // 8

  // 0: seat 0（下墙，右→左）; 1: seat 3（左墙，下→上）; 2: seat 2（上墙，左→右）; 3: seat 1（右墙，上→下）
  if (sideIdx === 0) {
    return {
      x: (half - posInSide) * step,
      z: radius,
      rotY: 0,
      sideSeat: 0,
      posInSide,
    };
  }
  if (sideIdx === 1) {
    return {
      x: -radius,
      z: (half - posInSide) * step,
      rotY: -Math.PI / 2,
      sideSeat: 3,
      posInSide,
    };
  }
  if (sideIdx === 2) {
    return {
      x: (posInSide - half) * step,
      z: -radius,
      rotY: Math.PI,
      sideSeat: 2,
      posInSide,
    };
  }
  return {
    x: radius,
    z: (posInSide - half) * step,
    rotY: Math.PI / 2,
    sideSeat: 1,
    posInSide,
  };
}

/**
 * 获取顺时针第 ringIdx 墩第 layer 层（0=底层，1=上层）的世界 3D 坐标。
 */
export function getWallTileWorldPos(
  ringIdx: number,
  layer: 0 | 1,
  wallScale = 0.56
): { x: number; y: number; z: number; rotY: number } {
  const tf = getWallRingTransform(ringIdx, wallScale);
  return {
    x: tf.x,
    y: TILE_D * wallScale * (0.5 + layer),
    z: tf.z,
    rotY: tf.rotY,
  };
}

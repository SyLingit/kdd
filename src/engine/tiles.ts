import type { Suit, TileId, TileKind } from './types.ts';

export const TOTAL_TILE_KINDS = 34;
export const TOTAL_TILE_COUNT = 136;
export const DEAD_WALL_COUNT = 14;

/**
 * 实体麻将“留七整墩”保留张数：
 * - 偶数次杠尾摸牌（0/2/4...）：保留完整 7 墩 = 14 张
 * - 奇数次杠尾摸牌（1/3/5...）：最后一墩被摸走上面 1 张成残墩不算墩，须保留 1 残张 + 7 整墩 = 15 张
 */
export function getReservedWallCount(wallTailDrawnCount: number): number {
  return DEAD_WALL_COUNT + (wallTailDrawnCount % 2);
}

export const THIRTEEN_ORPHAN_KINDS: readonly TileKind[] = [
  0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33,
];

const SUIT_LABELS = ['万', '筒', '条'] as const;
const NUM_LABELS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'] as const;
const HONOR_LABELS = ['东风', '南风', '西风', '北风', '红中', '发财', '白板'] as const;
const HONOR_SHORT_LABELS = ['东', '南', '西', '北', '中', '发', '白'] as const;

export function tileKindOf(id: TileId): TileKind {
  return Math.floor(id / 4);
}

export function getTileSuit(kind: TileKind): Suit {
  if (kind < 9) return 'wan';
  if (kind < 18) return 'tong';
  if (kind < 27) return 'tiao';
  return 'honor';
}

/** 获取花色索引：0=万, 1=筒, 2=条, 3=字 */
export function getTileSuitIndex(kind: TileKind): number {
  if (kind < 9) return 0;
  if (kind < 18) return 1;
  if (kind < 27) return 2;
  return 3;
}

/** 数牌返回 1..9，字牌返回 0 */
export function getTileRank(kind: TileKind): number {
  if (kind >= 27) return 0;
  return (kind % 9) + 1;
}

/**
 * 获取扣点麻将的牌张点数：
 * - 万/筒/条 1-9 为 1-9 点
 * - 东/南/西/北/中/发/白 统一为 10 点
 */
export function getTilePoints(kind: TileKind): number {
  if (kind >= 27) return 10;
  return (kind % 9) + 1;
}

export function getTileName(kind: TileKind): string {
  if (kind >= 27) {
    return HONOR_LABELS[kind - 27] ?? '未知';
  }
  const suit = SUIT_LABELS[Math.floor(kind / 9)] ?? '';
  const num = NUM_LABELS[kind % 9] ?? '';
  return `${num}${suit}`;
}

export function getTileShortName(kind: TileKind): string {
  if (kind >= 27) {
    return HONOR_SHORT_LABELS[kind - 27] ?? '?';
  }
  const suit = SUIT_LABELS[Math.floor(kind / 9)] ?? '';
  return `${(kind % 9) + 1}${suit}`;
}

export function canWinBySelfDraw(kind: TileKind): boolean {
  return getTilePoints(kind) >= 3;
}

export function canWinByDiscard(kind: TileKind): boolean {
  return getTilePoints(kind) >= 6;
}

/**
 * Mulberry32 确定性伪随机数生成器，返回 [0, 1) 与当前内部状态
 */
export interface SeededRng {
  next(): number;
  nextInt(maxExclusive: number): number;
  getState(): number;
}

export function createRng(seed: number): SeededRng {
  let state = seed >>> 0;
  return {
    next(): number {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    nextInt(maxExclusive: number): number {
      return Math.floor(this.next() * maxExclusive);
    },
    getState(): number {
      return state >>> 0;
    },
  };
}

export function createShuffledDeck(rng: SeededRng): TileId[] {
  const deck: TileId[] = Array.from({ length: TOTAL_TILE_COUNT }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    const tmp = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = tmp;
  }
  return deck;
}

export function countTiles(tileIds: readonly TileId[]): number[] {
  const counts = new Array<number>(TOTAL_TILE_KINDS).fill(0);
  for (const id of tileIds) {
    const k = tileKindOf(id);
    counts[k] = (counts[k] ?? 0) + 1;
  }
  return counts;
}

export function sortTileIds(tileIds: readonly TileId[]): TileId[] {
  return [...tileIds].sort((a, b) => a - b);
}

export function isTerminalOrHonor(kind: TileKind): boolean {
  if (kind >= 27) return true;
  const r = kind % 9;
  return r === 0 || r === 8;
}

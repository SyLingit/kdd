import { describe, expect, it } from 'vitest';
import { getReservedWallCount } from '../src/engine/tiles.ts';
import type { SeatIndex } from '../src/engine/types.ts';
import {
  TOTAL_WALL_TILES,
  WALL_RING_STACKS,
  computeDiceOpening,
  computeWallStackCounts,
  getWallRingTransform,
} from '../src/scene3d/wallRingMath.ts';

describe('2.5.1 环形牌墙与掷骰定门数学模型（规则乙）', () => {
  it('computeDiceOpening：遍历全部 6×6 骰子组合，校验逆时针开门方位与 min(d1, d2) 留墩归尾', () => {
    for (const dealer of [0, 1, 2, 3] as SeatIndex[]) {
      for (let d1 = 1; d1 <= 6; d1++) {
        for (let d2 = 1; d2 <= 6; d2++) {
          const res = computeDiceOpening(dealer, d1, d2);
          expect(res.sum).toBe(d1 + d2);
          expect(res.leaveStacks).toBe(Math.min(d1, d2));
          expect(res.leaveStacks).toBeGreaterThanOrEqual(1);
          expect(res.leaveStacks).toBeLessThanOrEqual(6);
          expect(res.openSeat).toBe((dealer + d1 + d2 - 1) % 4);
          // 留墩紧贴切口左侧作为牌尾起始
          expect((res.tailStartRingIdx + 1) % WALL_RING_STACKS).toBe(
            res.headStartRingIdx
          );
        }
      }
    }

    // 抽样核对庄家 0 号时的经典点数
    expect(computeDiceOpening(0, 1, 1).openSeat).toBe(1); // sum=2 → 下家
    expect(computeDiceOpening(0, 2, 3).openSeat).toBe(0); // sum=5 → 本家
    expect(computeDiceOpening(0, 3, 4).openSeat).toBe(2); // sum=7 → 对家
    expect(computeDiceOpening(0, 4, 4).openSeat).toBe(3); // sum=8 → 上家
    expect(computeDiceOpening(0, 2, 5).leaveStacks).toBe(2);
    expect(computeDiceOpening(0, 6, 4).leaveStacks).toBe(4);
  });

  it('computeWallStackCounts：136 满墙、抓完 53 张余 83 张及留七整墩边界校验', () => {
    const opening = computeDiceOpening(0, 2, 5); // 对家墙留 2 墩
    const full = computeWallStackCounts(0, 0, opening.headStartRingIdx);
    expect(full.counts.reduce((a, b) => a + b, 0)).toBe(TOTAL_WALL_TILES);
    expect(full.nextHead?.ringIdx).toBe(opening.headStartRingIdx);
    expect(full.nextHead?.layer).toBe(1);
    expect(full.nextTail?.ringIdx).toBe(opening.tailStartRingIdx);

    // 开局抓取 53 张（3轮×4×4 + 庄2 + 三家×1）
    const afterDeal = computeWallStackCounts(53, 0, opening.headStartRingIdx);
    expect(afterDeal.counts.reduce((a, b) => a + b, 0)).toBe(83);
    // 53 张 = 26 整墩 + 1 张（当前牌头墩剩底层 layer=0）
    expect(afterDeal.nextHead?.layer).toBe(0);
    expect(afterDeal.nextHead?.ringIdx).toBe(
      (opening.headStartRingIdx + 26) % WALL_RING_STACKS
    );

    // 校验留七整墩：0 次杠留 14 张，1 次杠留 15 张，2 次杠留 14 张
    for (const tailDrawn of [0, 1, 2, 3, 4]) {
      const st = computeWallStackCounts(60, tailDrawn, opening.headStartRingIdx);
      const totalRemain = st.counts.reduce((a, b) => a + b, 0);
      expect(totalRemain).toBe(TOTAL_WALL_TILES - 60 - tailDrawn);

      let reservedTiles = 0;
      for (let i = 0; i < WALL_RING_STACKS; i++) {
        if (st.reserved[i]) reservedTiles += st.counts[i]!;
      }
      expect(reservedTiles).toBe(getReservedWallCount(tailDrawn));
    }
  });

  it('getWallRingTransform：四面墙首尾坐标顺时针闭合连续', () => {
    expect(getWallRingTransform(0).sideSeat).toBe(0);
    expect(getWallRingTransform(0).x).toBeGreaterThan(0);
    expect(getWallRingTransform(16).x).toBeLessThan(0);

    expect(getWallRingTransform(17).sideSeat).toBe(3);
    expect(getWallRingTransform(17).z).toBeGreaterThan(0);
    expect(getWallRingTransform(33).z).toBeLessThan(0);

    expect(getWallRingTransform(34).sideSeat).toBe(2);
    expect(getWallRingTransform(34).x).toBeLessThan(0);
    expect(getWallRingTransform(50).x).toBeGreaterThan(0);

    expect(getWallRingTransform(51).sideSeat).toBe(1);
    expect(getWallRingTransform(51).z).toBeLessThan(0);
    expect(getWallRingTransform(67).z).toBeGreaterThan(0);
  });
});

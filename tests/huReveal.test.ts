import { describe, expect, it } from 'vitest';
import { evaluateHuReveal } from '../src/scene3d/huRevealMath.ts';

describe('2.5.1 胡牌 4 拍定格与推牌亮牌节奏', () => {
  it('自摸胡牌：Beat1 悬停拍落 → Beat2 赢家先倒 → Beat3 其余三家逆时针错峰倒 → Beat4 完成', () => {
    const cfg = {
      outcome: 'hu' as const,
      winnerSeat: 1 as const,
      dealerSeat: 0 as const,
      isSelfDraw: true,
    };

    const t0 = evaluateHuReveal(cfg, 0.2, 'normal');
    expect(t0.vignetteActive).toBe(true);
    expect(t0.winTilePhase).toBe('freeze_hover');
    expect(t0.seatRevealProgress).toEqual([0, 0, 0, 0]);

    const tSlam = evaluateHuReveal(cfg, 0.45, 'normal');
    expect(tSlam.winTilePhase).toBe('slamming');
    expect(tSlam.seatRevealProgress[1]).toBe(0);

    const tWinner = evaluateHuReveal(cfg, 0.95, 'normal');
    expect(tWinner.winTilePhase).toBe('landed');
    expect(tWinner.seatRevealProgress[1]).toBe(1);
    expect(tWinner.seatRevealProgress[2]).toBe(0);
    expect(tWinner.seatRevealProgress[3]).toBe(0);
    expect(tWinner.seatRevealProgress[0]).toBe(0);

    const tStagger = evaluateHuReveal(cfg, 1.22, 'normal');
    // 赢家已完，2 号已开始，3 号刚开始，0 号尚未开始
    expect(tStagger.seatRevealProgress[2]).toBeGreaterThan(
      tStagger.seatRevealProgress[3]
    );
    expect(tStagger.seatRevealProgress[3]).toBeGreaterThan(0);
    expect(tStagger.seatRevealProgress[0]).toBe(0);

    const tDone = evaluateHuReveal(cfg, 2.25, 'normal');
    expect(tDone.isCompleted).toBe(true);
    expect(tDone.isActive).toBe(false);
    expect(tDone.vignetteActive).toBe(false);
    expect(tDone.seatRevealProgress).toEqual([1, 1, 1, 1]);
  });

  it('点炮胡牌：Beat1 抬升定格后飞向赢家', () => {
    const cfg = {
      outcome: 'hu' as const,
      winnerSeat: 0 as const,
      dealerSeat: 2 as const,
      isSelfDraw: false,
    };

    expect(evaluateHuReveal(cfg, 0.1, 'normal').winTilePhase).toBe(
      'freeze_hover'
    );
    const mid = evaluateHuReveal(cfg, 0.35, 'normal');
    expect(mid.winTilePhase).toBe('flying');
    expect(mid.winTileProgress).toBeGreaterThan(0);
    expect(mid.winTileProgress).toBeLessThan(1);
    expect(evaluateHuReveal(cfg, 0.6, 'normal').winTilePhase).toBe('landed');
  });

  it('荒庄与倍速缩放：无暗角、从庄家起逆时针错峰倒下且 fast 早于 normal 结束', () => {
    const drawCfg = {
      outcome: 'draw' as const,
      winnerSeat: null,
      dealerSeat: 2 as const,
      isSelfDraw: false,
    };

    const mid = evaluateHuReveal(drawCfg, 0.32, 'normal');
    expect(mid.vignetteActive).toBe(false);
    expect(mid.winTilePhase).toBe('idle');
    expect(mid.seatRevealProgress[2]).toBeGreaterThan(
      mid.seatRevealProgress[3]
    );
    expect(mid.seatRevealProgress[0]).toBe(0);

    const fastEnd = evaluateHuReveal(drawCfg, 1.0, 'fast');
    const normalMid = evaluateHuReveal(drawCfg, 1.0, 'normal');
    expect(fastEnd.isCompleted).toBe(true);
    expect(normalMid.isCompleted).toBe(false);
  });
});

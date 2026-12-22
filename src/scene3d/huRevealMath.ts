import type { SeatIndex } from '../engine/types.ts';
import type { PlaySpeedKey } from './SceneAnimationDirector.ts';

export interface HuRevealConfig {
  outcome: 'hu' | 'draw';
  winnerSeat: SeatIndex | null;
  dealerSeat: SeatIndex;
  isSelfDraw: boolean;
}

export type WinTileRevealPhase =
  | 'idle'
  | 'freeze_hover'
  | 'flying'
  | 'slamming'
  | 'landed';

export interface HuRevealSnapshot {
  isActive: boolean;
  isCompleted: boolean;
  vignetteActive: boolean;
  winTilePhase: WinTileRevealPhase;
  /** 胡牌张在当前阶段内的插值进度 (0..1) */
  winTileProgress: number;
  /** 四家手牌 3D 推倒亮牌进度 (0=立起, 1=完全摊平) */
  seatRevealProgress: [number, number, number, number];
  /** 缩放后的总时长（秒） */
  totalDuration: number;
}

const REVEAL_SPEED_SCALE: Record<PlaySpeedKey, number> = {
  fast: 0.78,
  normal: 1.0,
  slow: 1.18,
};

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const u = clamp01(t);
  return 1 - Math.pow(1 - u, 3);
}

/**
 * 计算终局 4 拍定格与推牌亮牌进度（纯函数，方便单元测试验证节奏）：
 *
 * 胡牌（基准 2.20s）：
 * - 第 1 拍 (0.00–0.55s)：暖茶暗角聚光；点炮/抢杠抬升定格并飞向赢家第 14 张位，自摸半空悬停定格后拍落；
 * - 第 2 拍 (0.55–1.05s)：赢家率先 3D 推倒亮牌；
 * - 第 3 拍 (1.05–1.58s)：其余三家按逆时针错峰 0.12s 依次平滑推倒，暗角 1.30s 后柔和淡出；
 * - 第 4 拍 (1.58–2.20s)：全景留白展示，2.20s 结束并弹出结算。
 *
 * 荒庄（基准 1.25s）：
 * - 无暗角、无胡牌张飞拍；从庄家起逆时针错峰 0.10s 依次平稳推倒，1.25s 结束。
 */
export function evaluateHuReveal(
  config: HuRevealConfig,
  elapsedSec: number,
  speed: PlaySpeedKey
): HuRevealSnapshot {
  const scale = REVEAL_SPEED_SCALE[speed];
  const safeElapsed = Math.max(0, elapsedSec);

  if (config.outcome === 'draw' || config.winnerSeat === null) {
    const baseTotal = 1.25;
    const totalDuration = baseTotal * scale;
    const baseT = safeElapsed / scale;
    const seatRevealProgress: [number, number, number, number] = [0, 0, 0, 0];

    for (let i = 0; i < 4; i++) {
      const seat = ((config.dealerSeat + i) % 4) as SeatIndex;
      const start = 0.15 + i * 0.1;
      seatRevealProgress[seat] = easeOutCubic((baseT - start) / 0.28);
    }

    const isCompleted = baseT >= baseTotal;
    return {
      isActive: !isCompleted,
      isCompleted,
      vignetteActive: false,
      winTilePhase: 'idle',
      winTileProgress: 0,
      seatRevealProgress: isCompleted ? [1, 1, 1, 1] : seatRevealProgress,
      totalDuration,
    };
  }

  const baseTotal = 2.2;
  const totalDuration = baseTotal * scale;
  const baseT = safeElapsed / scale;
  const winner = config.winnerSeat;

  // 第 1 拍：胡牌张定格 / 牵引飞行 / 拍落
  let winTilePhase: WinTileRevealPhase = 'landed';
  let winTileProgress = 1;
  if (config.isSelfDraw) {
    if (baseT < 0.36) {
      winTilePhase = 'freeze_hover';
      winTileProgress = clamp01(baseT / 0.36);
    } else if (baseT < 0.54) {
      winTilePhase = 'slamming';
      winTileProgress = clamp01((baseT - 0.36) / 0.18);
    } else {
      winTilePhase = 'landed';
      winTileProgress = 1;
    }
  } else {
    if (baseT < 0.16) {
      winTilePhase = 'freeze_hover';
      winTileProgress = clamp01(baseT / 0.16);
    } else if (baseT < 0.54) {
      winTilePhase = 'flying';
      winTileProgress = clamp01((baseT - 0.16) / 0.38);
    } else {
      winTilePhase = 'landed';
      winTileProgress = 1;
    }
  }

  // 第 2 拍：赢家率先推倒亮牌 (0.55–0.90s)；第 3 拍：其余三家逆时针错峰 0.12s (1.05 / 1.17 / 1.29)
  const seatRevealProgress: [number, number, number, number] = [0, 0, 0, 0];
  seatRevealProgress[winner] = easeOutCubic((baseT - 0.55) / 0.35);

  for (let i = 1; i <= 3; i++) {
    const seat = ((winner + i) % 4) as SeatIndex;
    const start = 1.05 + (i - 1) * 0.12;
    seatRevealProgress[seat] = easeOutCubic((baseT - start) / 0.28);
  }

  const isCompleted = baseT >= baseTotal;
  return {
    isActive: !isCompleted,
    isCompleted,
    vignetteActive: baseT < 1.3 && !isCompleted,
    winTilePhase,
    winTileProgress,
    seatRevealProgress: isCompleted ? [1, 1, 1, 1] : seatRevealProgress,
    totalDuration,
  };
}

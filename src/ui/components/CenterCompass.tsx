import { DEAD_WALL_COUNT } from '../../engine/tiles.ts';
import type { GameState, SeatIndex } from '../../engine/types.ts';
import { WIND_LABELS } from '../constants/players.ts';

interface CenterCompassProps {
  gameState: GameState;
}

export function CenterCompass({ gameState }: CenterCompassProps) {
  const activeSeat: SeatIndex | null =
    gameState.phase === 'awaiting_turn_action'
      ? gameState.currentTurnSeat
      : gameState.phase === 'awaiting_claim' && gameState.pendingClaim
        ? gameState.pendingClaim.discarderSeat
        : gameState.phase === 'awaiting_rob_kong' && gameState.pendingRobKong
          ? gameState.pendingRobKong.kongSeat
          : null;

  const playableRemaining = Math.max(0, gameState.wall.length - DEAD_WALL_COUNT);
  const lowWall = playableRemaining <= 10;

  return (
    <div className="relative w-[clamp(114px,min(20vw,28vh),150px)] h-[clamp(114px,min(20vw,28vh),150px)] rounded-2xl mahjong-wood-frame border border-amber-400/55 flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.65)] shrink-0">
      {/* 四个方位风位高亮 */}
      <span
        className={`absolute top-[3px] left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded text-[10px] leading-none font-black transition-all ${
          activeSeat === 2
            ? 'bg-amber-400 text-amber-950 shadow-[0_0_10px_#fcd34d]'
            : 'text-amber-200/75'
        }`}
      >
        {WIND_LABELS[gameState.players[2].wind]}
      </span>
      <span
        className={`absolute bottom-[3px] left-1/2 -translate-x-1/2 px-1.5 py-[1px] rounded text-[10px] leading-none font-black transition-all ${
          activeSeat === 0
            ? 'bg-amber-400 text-amber-950 shadow-[0_0_10px_#fcd34d]'
            : 'text-amber-200/75'
        }`}
      >
        {WIND_LABELS[gameState.players[0].wind]}
      </span>
      <span
        className={`absolute left-[3px] top-1/2 -translate-y-1/2 px-1 py-1 rounded text-[10px] leading-none font-black transition-all ${
          activeSeat === 3
            ? 'bg-amber-400 text-amber-950 shadow-[0_0_10px_#fcd34d]'
            : 'text-amber-200/75'
        }`}
      >
        {WIND_LABELS[gameState.players[3].wind]}
      </span>
      <span
        className={`absolute right-[3px] top-1/2 -translate-y-1/2 px-1 py-1 rounded text-[10px] leading-none font-black transition-all ${
          activeSeat === 1
            ? 'bg-amber-400 text-amber-950 shadow-[0_0_10px_#fcd34d]'
            : 'text-amber-200/75'
        }`}
      >
        {WIND_LABELS[gameState.players[1].wind]}
      </span>

      {/* 中央数字信息盘 */}
      <div className="w-[74px] h-[68px] sm:w-[92px] sm:h-[82px] rounded-xl bg-emerald-950/95 border border-amber-400/40 flex flex-col items-center justify-center text-center px-1 shadow-inner overflow-hidden">
        <div className="text-[9px] sm:text-[10px] text-amber-200/85 font-semibold leading-tight whitespace-nowrap">
          第{gameState.circleNumber}圈
          {gameState.config.targetCircles
            ? `/${gameState.config.targetCircles}`
            : ''}
        </div>
        <div className="text-[9px] sm:text-[10px] text-emerald-300/85 leading-tight whitespace-nowrap">
          {gameState.roundNumber}局 · 庄{gameState.circleRotationProgress}/4
        </div>
        <div
          className={`mt-0.5 text-[11px] sm:text-xs font-black tracking-tight whitespace-nowrap ${
            lowWall ? 'text-rose-300 animate-pulse' : 'text-amber-300'
          }`}
        >
          余 {playableRemaining} 张
        </div>
        <div className="text-[8px] sm:text-[9px] text-emerald-200/65 leading-none whitespace-nowrap">
          墙{gameState.wall.length}(留14)
        </div>
      </div>
    </div>
  );
}

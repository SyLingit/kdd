import type { PlayerState, SeatIndex } from '../../engine/types.ts';
import { SEAT_PROFILES, WIND_LABELS } from '../constants/players.ts';

export interface FloatingScoreDelta {
  id: number;
  value: number;
}

interface PlayerSeatProps {
  player: PlayerState;
  isDealer: boolean;
  isActiveTurn: boolean;
  compact?: boolean;
  floatingDelta?: FloatingScoreDelta | null;
  onClick?: () => void;
}

export function PlayerSeat({
  player,
  isDealer,
  isActiveTurn,
  compact = false,
  floatingDelta = null,
  onClick,
}: PlayerSeatProps) {
  const profile = SEAT_PROFILES[player.seat as SeatIndex];
  const windLabel = WIND_LABELS[player.wind];

  return (
    <button
      type="button"
      onClick={onClick}
      title={`查看 ${profile.name} 战绩`}
      className={`relative flex items-center gap-2 rounded-xl px-2 py-1.5 transition-all text-left cursor-pointer hover:border-amber-300/75 ${
        isActiveTurn
          ? 'bg-emerald-950/90 ring-2 ring-amber-300 shadow-[0_0_16px_rgba(252,211,77,0.45)]'
          : 'bg-emerald-950/75 border border-amber-400/30 shadow-md'
      } ${compact ? 'min-w-[112px]' : 'min-w-[132px]'}`}
    >
      {/* 头像 */}
      <div className="relative shrink-0">
        <img
          src={profile.avatar}
          alt={profile.name}
          className={`${
            compact ? 'w-9 h-9' : 'w-10 h-10 sm:w-11 sm:h-11'
          } rounded-lg object-cover border border-amber-300/60`}
        />
        {/* 固定风位角标 */}
        <span className="absolute -bottom-1 -left-1 w-4 h-4 rounded-full bg-emerald-900 border border-amber-300/70 text-[9px] font-black text-amber-200 flex items-center justify-center shadow">
          {windLabel}
        </span>
        {/* 庄家金章 */}
        {isDealer && (
          <span className="absolute -top-1.5 -right-1.5 px-1 py-[1px] rounded bg-gradient-to-b from-amber-300 to-amber-600 text-[9px] font-black text-amber-950 border border-amber-100 shadow leading-none">
            庄
          </span>
        )}
      </div>

      {/* 名称、积分、报听标识 */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1">
          <span className="text-[11px] sm:text-xs font-bold text-amber-50 truncate max-w-[74px]">
            {profile.name}
          </span>
          {player.isTing && (
            <span className="px-1 py-[1px] rounded bg-gradient-to-r from-red-600 to-amber-600 text-[9px] font-black text-white border border-amber-200/70 leading-none shrink-0">
              听
            </span>
          )}
        </div>
        <div
          className={`text-xs sm:text-sm font-black tabular-nums leading-tight mt-0.5 ${
            player.score > 0
              ? 'text-amber-300'
              : player.score < 0
                ? 'text-rose-300'
                : 'text-emerald-100/90'
          }`}
        >
          {player.score}
        </div>
      </div>

      {/* 实时积分跳字动效 */}
      {floatingDelta && floatingDelta.value !== 0 && (
        <div
          key={floatingDelta.id}
          className={`pointer-events-none absolute -top-5 right-1 px-2 py-0.5 rounded-full text-xs sm:text-sm font-black tabular-nums shadow-lg animate-float-delta ${
            floatingDelta.value > 0
              ? 'bg-amber-400 text-amber-950 border border-amber-100'
              : 'bg-rose-700 text-rose-50 border border-rose-300/70'
          }`}
        >
          {floatingDelta.value > 0
            ? `+${floatingDelta.value}`
            : floatingDelta.value}
        </div>
      )}
    </button>
  );
}

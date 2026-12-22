import { useId } from 'react';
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
  layout?: 'horizontal' | 'vertical';
  floatingDelta?: FloatingScoreDelta | null;
  onClick?: () => void;
}

function ScoreText({ score, vertical = false }: { score: number; vertical?: boolean }) {
  return (
    <div
      className={`${
        vertical
          ? 'text-[11px] lg:text-sm [@media(max-height:500px)]:text-[11px]'
          : 'text-xs sm:text-sm'
      } font-black tabular-nums leading-tight ${
        score > 0
          ? 'text-[#9e5508]'
          : score < 0
            ? 'text-[#be123c]'
            : 'text-[#5c452b]'
      }`}
    >
      {score}
    </div>
  );
}

export function PlayerSeat({
  player,
  isDealer,
  isActiveTurn,
  compact = false,
  layout = 'horizontal',
  floatingDelta = null,
  onClick,
}: PlayerSeatProps) {
  const uid = useId().replace(/:/g, '');
  const profile = SEAT_PROFILES[player.seat as SeatIndex];
  const windLabel = WIND_LABELS[player.wind];
  const isLongName = Array.from(profile.name).length >= 5;

  if (layout === 'vertical') {
    return (
      <button
        type="button"
        onClick={onClick}
        title={`查看 ${profile.name} 战绩`}
        className="relative flex flex-col items-center cursor-pointer select-none group transition-transform hover:scale-[1.03] active:scale-[0.98]"
      >
        {/* 圆形双金边肖像 */}
        <div
          className={`relative w-10 h-10 lg:w-[52px] lg:h-[52px] [@media(max-height:500px)]:w-9 [@media(max-height:500px)]:h-9 rounded-full p-[2px] shadow-lg transition-all ${
            isActiveTurn
              ? 'ring-2 ring-[#fcd34d] shadow-[0_0_18px_rgba(251,191,36,0.75)]'
              : ''
          }`}
          style={{
            background: 'linear-gradient(180deg, #fae8b4 0%, #b8842e 100%)',
            border: '1.5px solid #8c5e18',
          }}
        >
          <img
            src={profile.avatar}
            alt={profile.name}
            className="w-full h-full rounded-full object-cover border border-[#fffbeb]"
          />
          <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 lg:w-[18px] lg:h-[18px] rounded-full bg-[#1f7a55] border border-[#f5dfa1] text-[8px] lg:text-[9px] font-black text-[#fffbeb] flex items-center justify-center shadow">
            {windLabel}
          </span>
          {isDealer && (
            <span className="absolute -top-1 -left-1 px-1 py-[1px] rounded-full bg-gradient-to-b from-amber-300 to-amber-600 text-[8px] lg:text-[9px] font-black text-amber-950 border border-amber-100 shadow leading-none">
              庄
            </span>
          )}
          {player.isTing && (
            <span className="absolute -top-1 -right-1 px-1 py-[1px] rounded-full bg-gradient-to-r from-red-600 to-amber-600 text-[8px] lg:text-[9px] font-black text-white border border-amber-200/80 leading-none shadow">
              听
            </span>
          )}
        </div>

        {/* 下挂中式尖角牌匾姓名积分卡 */}
        <div
          className={`relative mt-1 min-w-[68px] lg:min-w-[86px] [@media(max-height:500px)]:min-w-[64px] ${
            isLongName ? 'px-3 lg:px-3.5' : 'px-2.5 lg:px-3'
          } py-0.5 lg:py-1 text-center drop-shadow-[0_3px_6px_rgba(58,36,12,0.28)]`}
        >
          <svg
            viewBox="0 0 120 48"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 w-full h-full"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={`vp-${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fffdf7" />
                <stop offset="100%" stopColor="#efe1c2" />
              </linearGradient>
            </defs>
            <path
              d="M9 4 H111 L117 24 L111 44 H9 L3 24 Z"
              fill={`url(#vp-${uid})`}
              stroke={isActiveTurn ? '#d99b26' : '#c29e5a'}
              strokeWidth="2.2"
            />
            <path
              d="M12 8 H108 L113 24 L108 40 H12 L7 24 Z"
              fill="none"
              stroke="#fffdf5"
              strokeWidth="1"
              opacity="0.85"
            />
          </svg>
          <div className="relative z-10 leading-tight">
            <div
              className={`font-bold text-[#3b2713] whitespace-nowrap mx-auto ${
                isLongName
                  ? 'text-[9px] lg:text-[10px] [@media(max-height:500px)]:text-[8.5px] tracking-[-0.03em]'
                  : 'text-[10px] lg:text-[11px] [@media(max-height:500px)]:text-[9.5px]'
              }`}
            >
              {profile.name}
            </div>
            <ScoreText score={player.score} vertical />
          </div>
        </div>

        {floatingDelta && floatingDelta.value !== 0 && (
          <div
            key={floatingDelta.id}
            className={`pointer-events-none absolute -top-4 right-0 px-2 py-0.5 rounded-full text-xs font-black tabular-nums shadow-lg animate-float-delta ${
              floatingDelta.value > 0
                ? 'bg-amber-400 text-amber-950 border border-amber-100'
                : 'bg-rose-700 text-rose-50 border border-rose-300/70'
            }`}
          >
            {floatingDelta.value > 0 ? `+${floatingDelta.value}` : floatingDelta.value}
          </div>
        )}
      </button>
    );
  }

  // horizontal 布局（顶部对家 & 左下自己）：左探出圆形双金边肖像 + 右暖玉牌匾胶囊
  return (
    <button
      type="button"
      onClick={onClick}
      title={`查看 ${profile.name} 战绩`}
      className={`relative flex items-center cursor-pointer select-none text-left transition-all hover:brightness-105 active:scale-[0.99] pl-9 sm:pl-10 pr-3.5 py-1 sm:py-1.5 [@media(max-height:500px)]:py-0.5 [@media(max-height:500px)]:pl-8 [@media(max-height:500px)]:pr-2.5 rounded-full ${
        compact
          ? 'min-w-[120px] [@media(max-height:500px)]:min-w-[104px]'
          : 'min-w-[140px]'
      }`}
      style={{
        background:
          'linear-gradient(180deg, #fffdf7 0%, #f6ebd4 60%, #e9d7b4 100%)',
        border: isActiveTurn ? '2px solid #d99b26' : '1.5px solid #c29e5a',
        boxShadow: isActiveTurn
          ? '0 0 18px rgba(218, 162, 48, 0.55), inset 0 0 0 1.5px rgba(255, 251, 240, 0.9)'
          : '0 4px 12px rgba(68, 44, 14, 0.22), inset 0 0 0 1.5px rgba(255, 251, 240, 0.85)',
      }}
    >
      {/* 左侧圆形双金边头像 */}
      <div
        className="absolute left-0 top-1/2 -translate-y-1/2 w-10 h-10 sm:w-12 sm:h-12 [@media(max-height:500px)]:w-8 [@media(max-height:500px)]:h-8 rounded-full p-[2px] shadow-md"
        style={{
          background: 'linear-gradient(180deg, #fae8b4 0%, #b8842e 100%)',
          border: '1.5px solid #8c5e18',
        }}
      >
        <img
          src={profile.avatar}
          alt={profile.name}
          className="w-full h-full rounded-full object-cover border border-[#fffbeb]"
        />
        <span className="absolute -bottom-0.5 -left-0.5 w-4 h-4 rounded-full bg-[#1f7a55] border border-[#f5dfa1] text-[9px] font-black text-[#fffbeb] flex items-center justify-center shadow">
          {windLabel}
        </span>
        {isDealer && (
          <span className="absolute -top-1 -right-1 px-1 py-[1px] rounded-full bg-gradient-to-b from-amber-300 to-amber-600 text-[9px] font-black text-amber-950 border border-amber-100 shadow leading-none">
            庄
          </span>
        )}
      </div>

      {/* 名称、积分、报听标识 */}
      <div className="min-w-0 flex-1 pl-2">
        <div className="flex items-center gap-1">
          <span className="text-[11px] sm:text-xs font-bold text-[#3b2713] truncate max-w-[98px]">
            {profile.name}
          </span>
          {player.isTing && (
            <span className="px-1 py-[1px] rounded-full bg-gradient-to-r from-red-600 to-amber-600 text-[9px] font-black text-white border border-amber-200/70 leading-none shrink-0">
              听
            </span>
          )}
        </div>
        <ScoreText score={player.score} />
      </div>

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

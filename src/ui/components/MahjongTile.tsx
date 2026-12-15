import { useRef } from 'react';
import { TileFaceSvg } from '../../assets/tiles/TileFaceSvg.tsx';
import { getTileName } from '../../engine/tiles.ts';
import type { TileKind } from '../../engine/types.ts';

export type TileVariant =
  | 'hand'
  | 'river'
  | 'meld'
  | 'mini'
  | 'opponent-top'
  | 'opponent-side';

interface MahjongTileProps {
  kind?: TileKind;
  variant: TileVariant;
  faceDown?: boolean;
  /** 仅自己暗杠时在牌背显示淡淡提示标记 */
  concealedHintKind?: TileKind;
  selected?: boolean;
  isDrawn?: boolean;
  isTingCandidate?: boolean;
  isLastDiscard?: boolean;
  isTingDiscard?: boolean;
  disabled?: boolean;
  highlightWin?: boolean;
  onClick?: () => void;
  onSwipeDiscard?: () => void;
  className?: string;
}

const SIZE_CLASSES: Record<TileVariant, string> = {
  hand: 'w-[clamp(28px,min(4.6vw,9.8vh),52px)] h-[clamp(39px,min(6.4vw,13.4vh),71px)] rounded-[5px]',
  river: 'w-[clamp(20px,min(2.7vw,5.4vh),31px)] h-[clamp(27px,min(3.6vw,7.4vh),42px)] rounded-[3px]',
  meld: 'w-[clamp(20px,min(2.6vw,5.4vh),30px)] h-[clamp(28px,min(3.6vw,7.3vh),41px)] rounded-[3px]',
  mini: 'w-[26px] h-[36px] rounded-[3px]',
  'opponent-top': 'w-[clamp(16px,min(2.2vw,4.5vh),25px)] h-[clamp(23px,min(3.1vw,6.2vh),34px)] rounded-[3px]',
  'opponent-side': 'w-[clamp(18px,min(2.5vw,5vh),28px)] h-[clamp(11px,min(1.6vw,3.1vh),18px)] rounded-[2px]',
};

export function MahjongTile({
  kind = 0,
  variant,
  faceDown = false,
  concealedHintKind,
  selected = false,
  isDrawn = false,
  isTingCandidate = false,
  isLastDiscard = false,
  isTingDiscard = false,
  disabled = false,
  highlightWin = false,
  onClick,
  onSwipeDiscard,
  className = '',
}: MahjongTileProps) {
  const touchStartY = useRef<number | null>(null);

  if (variant === 'opponent-top') {
    return (
      <div
        className={`${SIZE_CLASSES['opponent-top']} relative shrink-0 border border-emerald-950/90 shadow-md ${className}`}
        style={{
          background:
            'linear-gradient(180deg, #169d70 0%, var(--theme-tile-back-dark) 82%, #053827 100%)',
          boxShadow: '0 2px 4px rgba(0,0,0,0.45), inset 0 1px 1px rgba(255,255,255,0.28)',
        }}
      >
        <div className="absolute inset-x-0 top-0 h-[3px] rounded-t-[2px] bg-[#efe7d4]/85" />
      </div>
    );
  }

  if (variant === 'opponent-side') {
    return (
      <div
        className={`${SIZE_CLASSES['opponent-side']} relative shrink-0 border border-emerald-950/90 ${className}`}
        style={{
          background:
            'linear-gradient(90deg, var(--theme-tile-back-light) 0%, var(--theme-tile-back-dark) 80%, #053827 100%)',
          boxShadow: '0 1.5px 3px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.22)',
        }}
      />
    );
  }

  const interactive = variant === 'hand' && !disabled && Boolean(onClick);
  const label = faceDown ? '扣牌' : getTileName(kind);

  return (
    <button
      type="button"
      disabled={!interactive}
      aria-label={label}
      onClick={interactive ? onClick : undefined}
      onPointerDown={(e) => {
        if (interactive && onSwipeDiscard) {
          touchStartY.current = e.clientY;
        }
      }}
      onPointerUp={(e) => {
        if (interactive && onSwipeDiscard && touchStartY.current !== null) {
          const dy = touchStartY.current - e.clientY;
          touchStartY.current = null;
          if (dy > 32) {
            onSwipeDiscard();
          }
        }
      }}
      className={`${SIZE_CLASSES[variant]} relative shrink-0 select-none transition-transform duration-150 ${
        interactive ? 'cursor-pointer hover:-translate-y-1' : 'cursor-default'
      } ${selected ? '-translate-y-3 ring-2 ring-amber-300 shadow-[0_10px_20px_rgba(0,0,0,0.65)]' : ''} ${
        isDrawn && !selected ? 'ring-1 ring-amber-200/75' : ''
      } ${
        highlightWin ? 'ring-2 ring-amber-300 shadow-[0_0_16px_rgba(252,211,77,0.8)]' : ''
      } ${isLastDiscard ? 'ring-2 ring-amber-300 animate-pulse-glow' : ''} ${
        disabled && variant === 'hand' ? 'opacity-80' : ''
      } ${className}`}
      style={
        faceDown
          ? {
              background:
                'linear-gradient(180deg, var(--theme-tile-back-light) 0%, var(--theme-tile-back-dark) 85%, #063d2a 100%)',
              border: '1px solid rgba(5, 46, 32, 0.95)',
              boxShadow:
                '0 3px 0 #043222, 0 4px 8px rgba(0,0,0,0.45), inset 0 1px 1px rgba(255,255,255,0.28)',
            }
          : {
              background:
                'linear-gradient(180deg, var(--theme-tile-face-top) 0%, var(--theme-tile-face-bottom) 100%)',
              border: '1px solid var(--theme-tile-border)',
              boxShadow:
                variant === 'hand'
                  ? '0 4px 0 var(--theme-tile-side), 0 6px 10px rgba(0,0,0,0.52), inset 0 1px 0 #ffffff'
                  : '0 2.5px 0 var(--theme-tile-side), 0 3px 6px rgba(0,0,0,0.42), inset 0 1px 0 #ffffff',
            }
      }
    >
      {/* 牌顶微弱翡翠玉边高光，模拟立体麻将厚度 */}
      {!faceDown && variant === 'hand' && (
        <span className="pointer-events-none absolute inset-x-0 -top-[2px] h-[3px] rounded-t-[4px] bg-emerald-600/85 border-t border-emerald-300/40" />
      )}

      {faceDown ? (
        <div className="w-full h-full flex items-center justify-center relative">
          <div className="w-[65%] h-[68%] rounded-[2px] border border-emerald-300/25 flex items-center justify-center">
            {isTingDiscard && (
              <span className="text-[9px] font-black text-amber-300 drop-shadow">
                听
              </span>
            )}
            {!isTingDiscard && concealedHintKind !== undefined && (
              <span className="text-[8px] font-bold text-emerald-100/75 leading-none">
                暗
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="w-full h-full p-[2px] flex items-center justify-center">
          <TileFaceSvg kind={kind} className="w-full h-full" />
        </div>
      )}

      {/* 可直接报听的牌角标 */}
      {isTingCandidate && !faceDown && (
        <span className="pointer-events-none absolute -top-1.5 -right-1 px-1 py-[1px] rounded-full bg-gradient-to-b from-amber-300 to-amber-600 text-[9px] font-black text-amber-950 shadow border border-amber-100 leading-none">
          听
        </span>
      )}

      {/* 最近打出的牌上方浮动箭头 */}
      {isLastDiscard && (
        <span className="pointer-events-none absolute -top-3.5 left-1/2 -translate-x-1/2 text-amber-300 text-xs drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] animate-float-marker">
          ▼
        </span>
      )}
    </button>
  );
}

import { getTileName, getTilePoints } from '../../engine/tiles.ts';
import type { TingAnalysis } from '../../engine/types.ts';
import { MahjongTile } from './MahjongTile.tsx';

interface TingTooltipProps {
  title?: string;
  analysis: TingAnalysis;
  remainingCounts: readonly number[];
  compact?: boolean;
  minimal?: boolean;
}

export function TingTooltip({
  title,
  analysis,
  remainingCounts,
  compact = false,
  minimal = false,
}: TingTooltipProps) {
  // 1 点、2 点牌规则不可胡，不在听口提示中展示
  const playableWaits = analysis.structuralWaits.filter(
    (kind) => getTilePoints(kind) >= 3
  );
  if (playableWaits.length === 0) return null;

  if (minimal) {
    return (
      <div className="tea-modal-panel rounded-xl px-2 py-1.5 flex items-center gap-1.5 flex-wrap max-w-[min(78vw,340px)] shadow-xl animate-modal-pop">
        {playableWaits.map((kind) => {
          const rem = remainingCounts[kind] ?? 0;
          const remClass = rem === 0 ? 'text-[#9a8468]' : 'text-[#b45309]';

          return (
            <div
              key={kind}
              className="flex items-center gap-1 bg-[#f4ebd9] border border-[#c8ab76]/60 rounded-lg px-1.5 py-0.5"
            >
              <MahjongTile kind={kind} variant="mini" />
              <span className={`text-[11px] font-bold tabular-nums ${remClass}`}>
                余{rem}
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className={`tea-modal-panel rounded-xl px-3 py-2 flex items-center gap-2.5 flex-wrap max-w-[92vw] animate-modal-pop ${
        compact ? 'py-1 px-2.5 text-[11px]' : ''
      }`}
    >
      {title && (
        <span className="text-xs font-black text-[#8a5514] shrink-0">{title}</span>
      )}
      <div className="flex items-center gap-2 flex-wrap">
        {playableWaits.map((kind) => {
          const rem = remainingCounts[kind] ?? 0;

          return (
            <div
              key={kind}
              className="flex items-center gap-1.5 bg-[#f4ebd9] border border-[#c8ab76]/60 rounded-lg px-1.5 py-1"
            >
              <MahjongTile kind={kind} variant="mini" />
              <div className="text-[11px] font-bold text-[#3b2713] leading-tight">
                {getTileName(kind)}
                <span
                  className={`ml-1 tabular-nums ${
                    rem === 0 ? 'text-[#9a8468]' : 'text-[#b45309]'
                  }`}
                >
                  余{rem}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

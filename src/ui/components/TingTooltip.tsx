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
  if (analysis.structuralWaits.length === 0) return null;

  if (minimal) {
    return (
      <div className="tea-modal-panel rounded-xl px-2 py-1.5 flex items-center gap-1.5 flex-wrap max-w-[min(78vw,340px)] shadow-xl animate-modal-pop">
        {analysis.structuralWaits.map((kind) => {
          const pts = getTilePoints(kind);
          const rem = remainingCounts[kind] ?? 0;
          const remClass =
            rem === 0
              ? 'text-[#9a8468]'
              : pts < 3
                ? 'text-[#be123c]'
                : 'text-[#b45309]';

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
        {analysis.structuralWaits.map((kind) => {
          const pts = getTilePoints(kind);
          const rem = remainingCounts[kind] ?? 0;
          const tag =
            pts >= 6
              ? { text: `${pts}点·可胡炮`, cls: 'text-[#15803d]' }
              : pts >= 3
                ? { text: `${pts}点·仅自摸`, cls: 'text-[#b45309]' }
                : { text: `${pts}点·禁胡`, cls: 'text-[#be123c]' };

          return (
            <div
              key={kind}
              className="flex items-center gap-1.5 bg-[#f4ebd9] border border-[#c8ab76]/60 rounded-lg px-1.5 py-1"
            >
              <MahjongTile kind={kind} variant="mini" />
              <div className="leading-tight">
                <div className="text-[11px] font-bold text-[#3b2713]">
                  {getTileName(kind)}
                  <span
                    className={`ml-1 ${
                      rem === 0 ? 'text-[#9a8468]' : 'text-[#b45309]'
                    }`}
                  >
                    余{rem}
                  </span>
                </div>
                <div className={`text-[10px] font-semibold ${tag.cls}`}>
                  {tag.text}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

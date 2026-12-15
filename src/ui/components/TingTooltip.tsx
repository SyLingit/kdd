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
      <div className="glass-panel rounded-xl px-2 py-1.5 flex items-center gap-1.5 flex-wrap max-w-[min(78vw,340px)] shadow-xl animate-modal-pop">
        {analysis.structuralWaits.map((kind) => {
          const pts = getTilePoints(kind);
          const rem = remainingCounts[kind] ?? 0;
          const remClass =
            rem === 0
              ? 'text-emerald-200/45'
              : pts < 3
                ? 'text-rose-300'
                : 'text-amber-300';

          return (
            <div
              key={kind}
              className="flex items-center gap-1 bg-emerald-950/85 border border-amber-400/25 rounded-lg px-1.5 py-0.5"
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
      className={`glass-panel rounded-xl px-3 py-2 flex items-center gap-2.5 flex-wrap max-w-[92vw] animate-modal-pop ${
        compact ? 'py-1 px-2.5 text-[11px]' : ''
      }`}
    >
      {title && (
        <span className="text-xs font-black text-amber-300 shrink-0">{title}</span>
      )}
      <div className="flex items-center gap-2 flex-wrap">
        {analysis.structuralWaits.map((kind) => {
          const pts = getTilePoints(kind);
          const rem = remainingCounts[kind] ?? 0;
          const tag =
            pts >= 6
              ? { text: `${pts}点·可胡炮`, cls: 'text-emerald-300' }
              : pts >= 3
                ? { text: `${pts}点·仅自摸`, cls: 'text-amber-300' }
                : { text: `${pts}点·禁胡`, cls: 'text-rose-400' };

          return (
            <div
              key={kind}
              className="flex items-center gap-1.5 bg-emerald-950/85 border border-amber-400/25 rounded-lg px-1.5 py-1"
            >
              <MahjongTile kind={kind} variant="mini" />
              <div className="leading-tight">
                <div className="text-[11px] font-bold text-amber-50">
                  {getTileName(kind)}
                  <span
                    className={`ml-1 ${
                      rem === 0 ? 'text-emerald-200/45' : 'text-amber-300'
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

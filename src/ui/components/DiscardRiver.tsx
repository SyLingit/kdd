import type { DiscardRecord, SeatIndex } from '../../engine/types.ts';
import { MahjongTile } from './MahjongTile.tsx';

interface DiscardRiverProps {
  seat: SeatIndex;
  discards: readonly DiscardRecord[];
  lastDiscardTileId: number | null;
}

export function DiscardRiver({
  seat,
  discards,
  lastDiscardTileId,
}: DiscardRiverProps) {
  const visible = discards.filter((d) => !d.claimed);

  // 为保证 4 个方向紧凑不重叠，桌面用高清晰平铺网格（每排 6-8 张）
  const gridColsClass =
    seat === 0 || seat === 2
      ? 'grid-cols-8 sm:grid-cols-9'
      : 'grid-cols-5 sm:grid-cols-6';

  return (
    <div className={`grid ${gridColsClass} gap-[2px] content-start justify-center`}>
      {visible.map((record) => (
        <MahjongTile
          key={record.tileId}
          kind={record.kind}
          variant="river"
          faceDown={record.isTingDiscard}
          isTingDiscard={record.isTingDiscard}
          isLastDiscard={record.tileId === lastDiscardTileId}
        />
      ))}
    </div>
  );
}

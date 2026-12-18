import type { TileKind } from '../../engine/types.ts';
import { getTileSvgUrl } from './tileSvgAssets.ts';

interface TileFaceSvgProps {
  kind: TileKind;
  className?: string;
}

export function TileFaceSvg({ kind, className = 'w-full h-full' }: TileFaceSvgProps) {
  return (
    <img
      src={getTileSvgUrl(kind)}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`object-contain pointer-events-none select-none ${className}`}
    />
  );
}

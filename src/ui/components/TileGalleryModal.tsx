import { useEffect, useRef, useState } from 'react';
import { getTileName } from '../../engine/tiles.ts';
import type { TileKind } from '../../engine/types.ts';
import {
  preloadTileFaceAssets,
  renderTileFaceToCanvas,
} from '../../scene3d/tileTextures.ts';

interface TileGalleryModalProps {
  onClose: () => void;
}

interface TileGroup {
  title: string;
  kinds: TileKind[];
}

const TILE_GROUPS: readonly TileGroup[] = [
  {
    title: '万子',
    kinds: [0, 1, 2, 3, 4, 5, 6, 7, 8],
  },
  {
    title: '条子',
    kinds: [18, 19, 20, 21, 22, 23, 24, 25, 26],
  },
  {
    title: '字牌',
    kinds: [27, 28, 29, 30, 31, 32, 33],
  },
  {
    title: '筒子',
    kinds: [9, 10, 11, 12, 13, 14, 15, 16, 17],
  },
];

function TileCanvasCard({
  kind,
  fontTick,
}: {
  kind: TileKind;
  fontTick: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderTileFaceToCanvas(canvas, kind);
  }, [kind, fontTick]);

  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className="relative w-12 h-[64px] sm:w-14 sm:h-[74px] rounded-[7px] p-[2px] bg-gradient-to-b from-[#fffef8] to-[#e9dec6] border border-[#d7ccb2] overflow-hidden"
        style={{
          boxShadow:
            '0 4px 0 #117553, 0 6px 12px rgba(0, 0, 0, 0.55), inset 0 1px 0 #ffffff',
        }}
      >
        <span className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-emerald-600/85 border-t border-emerald-300/45 rounded-t-[6px]" />
        <canvas
          ref={canvasRef}
          className="w-full h-full rounded-[5px] block mt-[1px]"
        />
      </div>
      <span className="text-[10px] sm:text-[11px] font-bold text-amber-100/90 leading-none">
        {getTileName(kind)}
      </span>
    </div>
  );
}

export function TileGalleryModal({ onClose }: TileGalleryModalProps) {
  const [fontTick, setFontTick] = useState(0);

  useEffect(() => {
    let active = true;
    void preloadTileFaceAssets().then(() => {
      if (active) setFontTick((t) => t + 1);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-panel rounded-2xl w-full max-w-4xl max-h-[92dvh] flex flex-col overflow-hidden animate-modal-pop">
        <div className="shrink-0 px-5 py-3 border-b border-amber-400/30 flex items-center justify-between mahjong-wood-frame">
          <h2 className="text-base sm:text-lg font-black text-amber-200">
            牌面预览
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-lg bg-emerald-950/80 border border-amber-400/40 text-xs font-bold text-amber-200 cursor-pointer hover:bg-emerald-900"
          >
            关闭
          </button>
        </div>

        <div className="flex-1 min-h-0 p-3.5 sm:p-5 overflow-y-auto space-y-4">
          {TILE_GROUPS.map((group) => (
            <section
              key={group.title}
              className="rounded-xl bg-emerald-950/45 border border-amber-400/20 p-3 sm:p-3.5 space-y-2.5"
            >
              <h3 className="text-xs sm:text-sm font-black text-amber-200">
                {group.title}
              </h3>
              <div className="flex items-center flex-wrap gap-2.5 sm:gap-3.5">
                {group.kinds.map((kind) => (
                  <TileCanvasCard key={kind} kind={kind} fontTick={fontTick} />
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

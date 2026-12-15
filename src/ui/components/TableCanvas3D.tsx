import { useEffect, useRef } from 'react';
import type { GameState, TileId, TileKind } from '../../engine/types.ts';
import {
  type CameraPreset,
  MahjongScene3D,
} from '../../scene3d/MahjongScene3D.ts';

interface TableCanvas3DProps {
  gameState: GameState;
  selectedTileId: TileId | null;
  isTingSelectMode: boolean;
  tingCandidateKinds: Set<TileKind>;
  cameraPreset: CameraPreset;
  shakeToken: { id: number; intensity: number } | null;
  onTileClick: (tileId: TileId) => void;
  onTileSwipeDiscard: (tileId: TileId) => void;
}

export function TableCanvas3D({
  gameState,
  selectedTileId,
  isTingSelectMode,
  tingCandidateKinds,
  cameraPreset,
  shakeToken,
  onTileClick,
  onTileSwipeDiscard,
}: TableCanvas3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<MahjongScene3D | null>(null);
  const callbacksRef = useRef({ onTileClick, onTileSwipeDiscard });
  callbacksRef.current = { onTileClick, onTileSwipeDiscard };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const scene = new MahjongScene3D(el, {
      onTileClick: (id) => callbacksRef.current.onTileClick(id),
      onTileSwipeDiscard: (id) => callbacksRef.current.onTileSwipeDiscard(id),
    });
    sceneRef.current = scene;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        scene.resize(width, height);
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setCameraPreset(cameraPreset);
  }, [cameraPreset]);

  useEffect(() => {
    if (shakeToken) {
      sceneRef.current?.triggerCameraShake(shakeToken.intensity);
    }
  }, [shakeToken]);

  useEffect(() => {
    sceneRef.current?.syncState(gameState, {
      selectedTileId,
      isTingSelectMode,
      tingCandidateKinds,
    });
  }, [gameState, selectedTileId, isTingSelectMode, tingCandidateKinds]);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 w-full h-full overflow-hidden"
    />
  );
}

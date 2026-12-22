import { useEffect, useRef } from 'react';
import { audioManager } from '../../audio/audioManager.ts';
import type { GameState, TileId, TileKind } from '../../engine/types.ts';
import {
  type CameraPreset,
  MahjongScene3D,
  type SeatScreenAnchors,
} from '../../scene3d/MahjongScene3D.ts';
import type {
  DealContext,
  PlaySpeedKey,
} from '../../scene3d/SceneAnimationDirector.ts';

interface TableCanvas3DProps {
  gameState: GameState;
  speed: PlaySpeedKey;
  selectedTileId: TileId | null;
  isTingSelectMode: boolean;
  tingCandidateKinds: Set<TileKind>;
  cameraPreset: CameraPreset;
  shakeToken: { id: number; intensity: number } | null;
  skipRevealToken?: number;
  dealContext: DealContext | null;
  onDealComplete: () => void;
  onRevealVignetteChange?: (active: boolean) => void;
  onRevealWinSlam?: () => void;
  onRevealComplete?: () => void;
  onSeatAnchorsUpdate?: (anchors: SeatScreenAnchors) => void;
  onTileClick: (tileId: TileId) => void;
  onTileSwipeDiscard: (tileId: TileId) => void;
}

export function TableCanvas3D({
  gameState,
  speed,
  selectedTileId,
  isTingSelectMode,
  tingCandidateKinds,
  cameraPreset,
  shakeToken,
  skipRevealToken = 0,
  dealContext,
  onDealComplete,
  onRevealVignetteChange,
  onRevealWinSlam,
  onRevealComplete,
  onSeatAnchorsUpdate,
  onTileClick,
  onTileSwipeDiscard,
}: TableCanvas3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<MahjongScene3D | null>(null);
  const callbacksRef = useRef({
    onTileClick,
    onTileSwipeDiscard,
    onDealComplete,
    onRevealVignetteChange,
    onRevealWinSlam,
    onRevealComplete,
    onSeatAnchorsUpdate,
  });
  callbacksRef.current = {
    onTileClick,
    onTileSwipeDiscard,
    onDealComplete,
    onRevealVignetteChange,
    onRevealWinSlam,
    onRevealComplete,
    onSeatAnchorsUpdate,
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const scene = new MahjongScene3D(el, {
      onTileClick: (id) => callbacksRef.current.onTileClick(id),
      onTileSwipeDiscard: (id) => callbacksRef.current.onTileSwipeDiscard(id),
      onDealComplete: () => callbacksRef.current.onDealComplete(),
      onDealBatchSound: () => audioManager.playTileDraw(),
      onDealSortSound: () => audioManager.playDealShuffle(),
      onRevealVignetteChange: (active) =>
        callbacksRef.current.onRevealVignetteChange?.(active),
      onRevealWinSlam: () => callbacksRef.current.onRevealWinSlam?.(),
      onRevealComplete: () => callbacksRef.current.onRevealComplete?.(),
      onSeatAnchorsUpdate: (anchors) =>
        callbacksRef.current.onSeatAnchorsUpdate?.(anchors),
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
    sceneRef.current?.setPlaySpeed(speed);
  }, [speed]);

  useEffect(() => {
    if (shakeToken) {
      sceneRef.current?.triggerCameraShake(shakeToken.intensity);
    }
  }, [shakeToken]);

  useEffect(() => {
    if (skipRevealToken > 0) {
      sceneRef.current?.skipReveal();
    }
  }, [skipRevealToken]);

  useEffect(() => {
    sceneRef.current?.syncState(gameState, {
      selectedTileId,
      isTingSelectMode,
      tingCandidateKinds,
      dealContext,
    });
  }, [gameState, selectedTileId, isTingSelectMode, tingCandidateKinds, dealContext]);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 w-full h-full overflow-hidden"
    />
  );
}

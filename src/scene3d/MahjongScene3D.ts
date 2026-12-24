import * as THREE from 'three';
import { audioManager } from '../audio/audioManager.ts';
import {
  sortTileIds,
  tileKindOf,
} from '../engine/tiles.ts';
import type {
  GameState,
  SeatIndex,
  TileId,
  TileKind,
  Wind,
} from '../engine/types.ts';
import {
  type DealContext,
  type DealingFrameSnapshot,
  type PlaySpeedKey,
  SceneAnimationDirector,
  buildUnsortedDealKinds,
} from './SceneAnimationDirector.ts';
import {
  TILE_D,
  TILE_H,
  TILE_W,
  attachSameTileGlowOverlay,
  createTileMesh,
  disposeSharedTileResources,
} from './tileGeometry.ts';
import { drawCompassCanvas } from './tileTextures.ts';
import {
  WALL_RING_STACKS,
  type DiceOpeningResult,
  computeDiceOpening,
  computeWallStackCounts,
  getWallRingTransform,
} from './wallRingMath.ts';

export type CameraPreset = 'classic3d' | 'high3d';

// 与 table-bg.jpg (1664×936) 翡翠绒布四角透视严格对齐的相机标定参数
const TABLE_BG_ASPECT = 1664 / 936;
const CALIBRATED_FOV_DEG = 30.01;
const CALIBRATED_CAM_POS = new THREE.Vector3(0, 21.845, 25.713);
const CALIBRATED_CAM_TARGET = new THREE.Vector3(0, 0, 0.37);

interface HandTileEntry {
  tileId: TileId;
  mesh: THREE.Group;
  hitMesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  targetY: number;
  targetZ: number;
  targetRotX: number;
  disabled: boolean;
}

interface FlyingDiscardAnim {
  holder: THREE.Group;
  innerMesh: THREE.Group;
  startPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  isTingDiscard: boolean;
  startTime: number;
  duration: number;
}

interface RevealTileEntry {
  seat: SeatIndex;
  holder: THREE.Group;
  innerMesh: THREE.Group;
  standY: number;
  flatY: number;
  standZ: number;
  flatZ: number;
  standRotX: number;
  flatRotX: number;
  isWinTile: boolean;
  isSelfDrawWin: boolean;
  winRing: THREE.Mesh | null;
}

interface PublicHighlightEntry {
  kind: TileKind;
  overlay: THREE.Mesh;
  holder: THREE.Object3D;
  baseY: number;
}

export type SeatScreenAnchors = Record<SeatIndex, { x: number; y: number }>;

const SEAT_ANCHOR_WORLD: Record<SeatIndex, THREE.Vector3> = {
  0: new THREE.Vector3(0, 0.9, 5.2),
  1: new THREE.Vector3(5.1, 0.9, 0),
  2: new THREE.Vector3(0, 0.9, -4.9),
  3: new THREE.Vector3(-5.1, 0.9, 0),
};

export interface MahjongSceneCallbacks {
  onTileClick: (tileId: TileId) => void;
  onTileSwipeDiscard: (tileId: TileId) => void;
  onDealComplete?: () => void;
  onDealBatchSound?: () => void;
  onDealSortSound?: () => void;
  onRevealVignetteChange?: (active: boolean) => void;
  onRevealWinSlam?: () => void;
  onRevealComplete?: () => void;
  onSeatAnchorsUpdate?: (anchors: SeatScreenAnchors) => void;
}

export class MahjongScene3D {
  private container: HTMLElement;
  private callbacks: MahjongSceneCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private maxAnisotropy: number;

  private compassCanvas: HTMLCanvasElement;
  private compassTexture: THREE.CanvasTexture;
  private lastCompassSignature = '';

  // 动态牌局分组
  private wallGroup = new THREE.Group();
  private riversGroup = new THREE.Group();
  private opponentsGroup = new THREE.Group();
  private humanMeldsGroup = new THREE.Group();
  private humanHandGroup = new THREE.Group();

  // 最新出牌指示标
  private lastDiscardMarker: THREE.Group;
  private lastDiscardTargetPos: THREE.Vector3 | null = null;

  // 交互手牌映射
  private handEntries: HandTileEntry[] = [];
  private hitMeshes: THREE.Mesh[] = [];
  private hitGeo = new THREE.BoxGeometry(TILE_W * 1.15, TILE_H * 1.24, TILE_D * 1.2);
  private hitMat = new THREE.MeshBasicMaterial({ visible: false });
  private winRingGeo = new THREE.RingGeometry(0.46, 0.56, 28);
  private winRingMat = new THREE.MeshBasicMaterial({
    color: 0xfcd34d,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
  });
  private selectedTileId: TileId | null = null;
  private inspectTileKind: TileKind | null = null;
  private lastHighlightedKind: TileKind | null = null;
  private riverHighlightEntries: PublicHighlightEntry[] = [];
  private opponentMeldHighlightEntries: PublicHighlightEntry[] = [];
  private humanMeldHighlightEntries: PublicHighlightEntry[] = [];
  private hoveredTileId: TileId | null = null;

  // 相机控制（锁定与 table-bg.jpg object-cover 一致的透视标定）
  private baseCameraPos = CALIBRATED_CAM_POS.clone();
  private baseCameraTarget = CALIBRATED_CAM_TARGET.clone();
  private currentCameraPos = CALIBRATED_CAM_POS.clone();
  private currentCameraTarget = CALIBRATED_CAM_TARGET.clone();

  // 指针交互
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerDownPos: {
    x: number;
    y: number;
    tileId: TileId | null;
    inspectTileId: TileId | null;
  } | null = null;

  private rafId = 0;
  private clock = new THREE.Clock();
  private disposed = false;

  // 3D 动效导演与脏检查签名
  private director: SceneAnimationDirector;
  private latestGameState: GameState | null = null;
  private lastDealRoundKey = -1;
  private currentOpening: DiceOpeningResult | null = null;
  private prevHeadDrawn = 0;
  private prevTailDrawn = 0;
  private lastWallSig = '';
  private lastRiversSig = '';
  private lastOpponentsSig = '';
  private lastHumanMeldsSig = '__dirty__';
  private lastHumanHandLayoutSig = '';
  private lastHandXMap = new Map<TileId, number>();
  private lastDealingWallHead = -1;
  private lastDealingOpponentsKey = '';
  private lastDealingHumanKey = '';
  private lastSeenDiscardId: TileId | null = null;
  private lastKnownDiscardPos: THREE.Vector3 | null = null;
  private lastRevealRoundKey = -1;
  private revealEntries: RevealTileEntry[] = [];
  private activeWinRings: THREE.Mesh[] = [];
  private unsubscribeAiHuCue: (() => void) | null = null;
  private flyingDiscard: FlyingDiscardAnim | null = null;
  private shakeStart = -10;
  private shakeIntensity = 0;
  private currentDealOptions: {
    selectedTileId: TileId | null;
    isTingSelectMode: boolean;
    tingCandidateKinds: Set<TileKind>;
  } = {
    selectedTileId: null,
    isTingSelectMode: false,
    tingCandidateKinds: new Set<TileKind>(),
  };

  constructor(container: HTMLElement, callbacks: MahjongSceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    this.maxAnisotropy = Math.min(
      16,
      this.renderer.capabilities.getMaxAnisotropy()
    );

    this.scene = new THREE.Scene();
    this.scene.background = null;

    this.camera = new THREE.PerspectiveCamera(CALIBRATED_FOV_DEG, TABLE_BG_ASPECT, 0.5, 90);

    // 初始化 1024×1024 高清罗盘纹理
    this.compassCanvas = document.createElement('canvas');
    this.compassCanvas.width = 1024;
    this.compassCanvas.height = 1024;
    this.compassTexture = new THREE.CanvasTexture(this.compassCanvas);
    this.compassTexture.colorSpace = THREE.SRGBColorSpace;
    this.compassTexture.minFilter = THREE.LinearMipmapLinearFilter;
    this.compassTexture.magFilter = THREE.LinearFilter;
    this.compassTexture.generateMipmaps = true;
    this.compassTexture.anisotropy = this.maxAnisotropy;

    this.lastDiscardMarker = this.buildLastDiscardMarker();
    this.lastDiscardMarker.visible = false;
    this.scene.add(this.lastDiscardMarker);

    this.setupLights();
    this.setupTableAndCompass();

    this.director = new SceneAnimationDirector(this.maxAnisotropy, {
      onDiceRoll: (speed, progress) => audioManager.playDiceRoll(speed, progress),
      onDiceStop: () => audioManager.stopDiceRoll(),
      onDealBatchTake: () => {
        this.callbacks.onDealBatchSound?.();
      },
      onDealSortStart: () => {
        this.callbacks.onDealSortSound?.();
      },
      onDealComplete: () => {
        this.lastWallSig = '';
        this.lastOpponentsSig = '';
        this.lastHumanMeldsSig = '__dirty__';
        this.lastHumanHandLayoutSig = '';
        if (this.latestGameState) {
          this.syncCompass(this.latestGameState, null);
          this.syncWall(this.latestGameState, null);
          this.syncOpponents(this.latestGameState, null);
          this.syncHumanMelds(this.latestGameState);
          this.syncHumanHand(this.latestGameState, this.currentDealOptions, null);
        }
        this.callbacks.onDealComplete?.();
      },
      onRevealVignetteChange: (active) => {
        this.callbacks.onRevealVignetteChange?.(active);
      },
      onRevealWinSlam: () => {
        this.callbacks.onRevealWinSlam?.();
      },
      onRevealComplete: () => {
        this.settleRevealPose();
        this.callbacks.onRevealComplete?.();
      },
    });

    this.scene.add(this.wallGroup);
    this.scene.add(this.riversGroup);
    this.scene.add(this.opponentsGroup);
    this.scene.add(this.humanMeldsGroup);
    this.scene.add(this.humanHandGroup);
    this.scene.add(this.director.diceGroup);
    this.scene.add(this.director.flyingGroup);
    this.scene.add(this.director.revealGroup);

    this.bindEvents();
    this.resize(container.clientWidth || 1280, container.clientHeight || 720);
    this.currentCameraPos.copy(this.baseCameraPos);
    this.currentCameraTarget.copy(this.baseCameraTarget);
    this.camera.position.copy(this.currentCameraPos);
    this.camera.lookAt(this.currentCameraTarget);

    this.animate();
  }

  private setupLights(): void {
    // 贴合 table-bg.jpg 右上午后斜射窗光的真实天光与绿绒漫反射
    const hemi = new THREE.HemisphereLight(0xfffaf0, 0x165b3e, 1.15);
    this.scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xfff6e2, 1.55);
    dirLight.position.set(9.5, 19.5, 5.5);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 4;
    dirLight.shadow.camera.far = 42;
    const d = 12.5;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    dirLight.shadow.bias = -0.0006;
    this.scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(0xd1fae5, 0.28);
    rimLight.position.set(-10, 9, -10);
    this.scene.add(rimLight);

    const centerLight = new THREE.PointLight(0xffe9b0, 0.45, 18, 1.5);
    centerLight.position.set(0, 5.5, 0);
    this.scene.add(centerLight);
  }

  private setupTableAndCompass(): void {
    const bowlRadius = 0.94;
    const wellBottomY = -0.38;
    const consoleTopY = 0.034;

    const createRectWithCircleHole = (size: number, holeR: number): THREE.ShapeGeometry => {
      const hs = size / 2;
      const shape = new THREE.Shape();
      shape.moveTo(-hs, -hs);
      shape.lineTo(hs, -hs);
      shape.lineTo(hs, hs);
      shape.lineTo(-hs, hs);
      shape.closePath();
      const hole = new THREE.Path();
      hole.absarc(0, 0, holeR, 0, Math.PI * 2, true);
      shape.holes.push(hole);
      return new THREE.ShapeGeometry(shape, 48);
    };

    // 1. 透明接影层（中央挖孔且 depthWrite=false，绝不遮挡下沉骰槽）
    const shadowCatcher = new THREE.Mesh(
      createRectWithCircleHole(18.6, bowlRadius),
      new THREE.ShadowMaterial({ color: 0x041a10, opacity: 0.34, depthWrite: false })
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = 0.002;
    shadowCatcher.receiveShadow = true;
    this.scene.add(shadowCatcher);

    // 2. 现实全自动麻将机齐平嵌入式中央方盘（中央真实开孔）
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xd9b35e,
      roughness: 0.26,
      metalness: 0.78,
    });
    const compassGroup = new THREE.Group();
    const seamMat = new THREE.MeshStandardMaterial({
      color: 0x1b2421,
      roughness: 0.45,
      metalness: 0.35,
    });

    const outerSeam = new THREE.Mesh(
      createRectWithCircleHole(4.46, bowlRadius),
      seamMat
    );
    outerSeam.rotation.x = -Math.PI / 2;
    outerSeam.position.y = 0.014;
    outerSeam.receiveShadow = true;
    compassGroup.add(outerSeam);

    const goldBezel = new THREE.Mesh(
      createRectWithCircleHole(4.32, bowlRadius),
      goldMat
    );
    goldBezel.rotation.x = -Math.PI / 2;
    goldBezel.position.y = 0.024;
    compassGroup.add(goldBezel);

    const compassFace = new THREE.Mesh(
      new THREE.PlaneGeometry(4.14, 4.14),
      new THREE.MeshStandardMaterial({
        map: this.compassTexture,
        roughness: 0.28,
        metalness: 0.14,
        transparent: true,
        alphaTest: 0.02,
      })
    );
    compassFace.rotation.x = -Math.PI / 2;
    compassFace.position.y = consoleTopY;
    compassFace.receiveShadow = true;
    compassGroup.add(compassFace);

    // 3. 真 3D 下沉式骰盅凹槽（从 y=-0.30 向上到齐平盘面 y=0.034）
    const wellFloor = new THREE.Mesh(
      new THREE.CircleGeometry(bowlRadius, 48),
      new THREE.MeshStandardMaterial({
        color: 0x0f2f24,
        roughness: 0.88,
        metalness: 0.06,
      })
    );
    wellFloor.rotation.x = -Math.PI / 2;
    wellFloor.position.y = wellBottomY;
    wellFloor.receiveShadow = true;
    compassGroup.add(wellFloor);

    const wellWallHeight = consoleTopY - wellBottomY;
    const wellWall = new THREE.Mesh(
      new THREE.CylinderGeometry(bowlRadius, bowlRadius, wellWallHeight, 48, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x1a2823,
        roughness: 0.48,
        metalness: 0.35,
        side: THREE.BackSide,
      })
    );
    wellWall.position.y = (wellBottomY + consoleTopY) / 2;
    wellWall.receiveShadow = true;
    compassGroup.add(wellWall);

    // 4. 齐平内嵌透明玻璃窗（紧贴盘面 y=0.038，彻底告别凸起感）
    const glassTexCanvas = document.createElement('canvas');
    glassTexCanvas.width = 512;
    glassTexCanvas.height = 512;
    const gctx = glassTexCanvas.getContext('2d')!;
    gctx.clearRect(0, 0, 512, 512);

    // 极通透微青平面玻璃光泽
    const tint = gctx.createRadialGradient(200, 175, 24, 256, 256, 250);
    tint.addColorStop(0, 'rgba(255, 255, 255, 0.20)');
    tint.addColorStop(0.55, 'rgba(210, 242, 235, 0.05)');
    tint.addColorStop(1, 'rgba(180, 225, 215, 0.12)');
    gctx.fillStyle = tint;
    gctx.beginPath();
    gctx.arc(256, 256, 250, 0, Math.PI * 2);
    gctx.fill();

    // 柔和斜向玻璃高光带（通透不挡骰子）
    gctx.save();
    gctx.beginPath();
    gctx.arc(256, 256, 248, 0, Math.PI * 2);
    gctx.clip();
    gctx.translate(256, 256);
    gctx.rotate(-Math.PI / 5);
    const sheen1 = gctx.createLinearGradient(0, -190, 0, -40);
    sheen1.addColorStop(0, 'rgba(255, 255, 255, 0)');
    sheen1.addColorStop(0.45, 'rgba(255, 255, 255, 0.30)');
    sheen1.addColorStop(0.6, 'rgba(255, 255, 255, 0.14)');
    sheen1.addColorStop(1, 'rgba(255, 255, 255, 0)');
    gctx.fillStyle = sheen1;
    gctx.fillRect(-300, -190, 600, 150);

    const sheen2 = gctx.createLinearGradient(0, 75, 0, 125);
    sheen2.addColorStop(0, 'rgba(255, 255, 255, 0)');
    sheen2.addColorStop(0.5, 'rgba(255, 255, 255, 0.14)');
    sheen2.addColorStop(1, 'rgba(255, 255, 255, 0)');
    gctx.fillStyle = sheen2;
    gctx.fillRect(-300, 75, 600, 50);
    gctx.restore();

    // 极细玻璃边缘折射亮圈
    gctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    gctx.lineWidth = 4;
    gctx.beginPath();
    gctx.arc(256, 256, 247, 0, Math.PI * 2);
    gctx.stroke();

    const glassTex = new THREE.CanvasTexture(glassTexCanvas);
    glassTex.colorSpace = THREE.SRGBColorSpace;
    glassTex.anisotropy = this.maxAnisotropy;

    const glassCap = new THREE.Mesh(
      new THREE.CircleGeometry(bowlRadius, 48),
      new THREE.MeshStandardMaterial({
        map: glassTex,
        transparent: true,
        opacity: 0.72,
        roughness: 0.05,
        metalness: 0.18,
        depthWrite: false,
      })
    );
    glassCap.rotation.x = -Math.PI / 2;
    glassCap.position.y = consoleTopY + 0.004;
    glassCap.renderOrder = 5;
    compassGroup.add(glassCap);

    // 齐平极细香槟金压环
    const bezelRing = new THREE.Mesh(
      new THREE.RingGeometry(bowlRadius - 0.025, bowlRadius + 0.04, 48),
      new THREE.MeshStandardMaterial({
        color: 0xe3c278,
        roughness: 0.24,
        metalness: 0.85,
      })
    );
    bezelRing.rotation.x = -Math.PI / 2;
    bezelRing.position.y = consoleTopY + 0.006;
    compassGroup.add(bezelRing);

    this.scene.add(compassGroup);
  }

  private buildLastDiscardMarker(): THREE.Group {
    const g = new THREE.Group();

    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.18, 0),
      new THREE.MeshStandardMaterial({
        color: 0xffdf6b,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.85,
        roughness: 0.15,
        metalness: 0.85,
      })
    );
    gem.scale.set(0.85, 1.35, 0.85);
    gem.position.y = 0.9;
    g.add(gem);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.5, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfcd34d,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.025;
    g.add(ring);

    return g;
  }

  public setCameraPreset(_preset: CameraPreset): void {
    this.updateCameraFraming();
  }

  public setPlaySpeed(speed: PlaySpeedKey): void {
    this.director.setSpeed(speed, this.clock.elapsedTime);
  }

  public skipDealing(): void {
    this.director.skipDealing();
  }

  public skipReveal(): void {
    audioManager.cancelPendingAiHuCue();
    if (this.unsubscribeAiHuCue) {
      this.unsubscribeAiHuCue();
      this.unsubscribeAiHuCue = null;
    }
    this.director.skipHuReveal();
  }

  private settleRevealPose(): void {
    for (const r of this.revealEntries) {
      r.holder.visible = true;
      r.innerMesh.position.y = 0;
      if (r.seat === 0) {
        r.holder.position.y = r.flatY;
        r.holder.position.z = r.flatZ;
        r.holder.rotation.x = r.flatRotX;
      } else {
        r.holder.position.y = r.flatY;
        r.innerMesh.rotation.x = r.flatRotX;
      }
      if (r.winRing) {
        r.winRing.visible = true;
      }
    }
  }

  public triggerCameraShake(intensity = 1): void {
    this.shakeStart = this.clock.elapsedTime;
    this.shakeIntensity = Math.min(2.2, Math.max(0.3, intensity));
  }

  public resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.updateCameraFraming();
    if (this.latestGameState && !this.director.isDealing()) {
      this.lastHumanMeldsSig = '__dirty__';
      this.lastHumanHandLayoutSig = '__dirty__';
      this.syncHumanMelds(this.latestGameState);
      this.syncHumanHand(this.latestGameState, this.currentDealOptions, null);
    }
  }

  private emitSeatAnchors(): void {
    if (!this.callbacks.onSeatAnchorsUpdate) return;
    this.camera.updateMatrixWorld();
    const out = {} as SeatScreenAnchors;
    for (const s of [0, 1, 2, 3] as SeatIndex[]) {
      const p = SEAT_ANCHOR_WORLD[s].clone().project(this.camera);
      out[s] = {
        x: Math.min(0.88, Math.max(0.12, p.x * 0.5 + 0.5)),
        y: Math.min(0.82, Math.max(0.16, -p.y * 0.5 + 0.5)),
      };
    }
    this.callbacks.onSeatAnchorsUpdate(out);
  }

  /**
   * 数学锁定 CSS object-cover object-center：
   * aspect <= 16:9 时保持垂直 FOV 让左右对称裁切（与底图完全同步）；
   * aspect > 16:9（如 iPhone 19.5:9 横屏）时自动缩窄垂直 FOV 保持水平宽度不变，实现全比例零错位贴合。
   */
  private updateCameraFraming(): void {
    const aspect = this.camera.aspect || TABLE_BG_ASPECT;
    if (aspect <= TABLE_BG_ASPECT) {
      this.camera.fov = CALIBRATED_FOV_DEG;
    } else {
      const baseHalfRad = THREE.MathUtils.degToRad(CALIBRATED_FOV_DEG) / 2;
      const adjustedHalfRad = Math.atan(
        Math.tan(baseHalfRad) * (TABLE_BG_ASPECT / aspect)
      );
      this.camera.fov = THREE.MathUtils.radToDeg(adjustedHalfRad * 2);
    }
    this.camera.updateProjectionMatrix();
    this.baseCameraPos.copy(CALIBRATED_CAM_POS);
    this.baseCameraTarget.copy(CALIBRATED_CAM_TARGET);
    this.camera.position.copy(this.baseCameraPos);
    this.camera.lookAt(this.baseCameraTarget);
    this.emitSeatAnchors();
  }

  public syncState(
    gameState: GameState,
    options: {
      selectedTileId: TileId | null;
      isTingSelectMode: boolean;
      tingCandidateKinds: Set<TileKind>;
      dealContext?: DealContext | null;
    }
  ): void {
    this.latestGameState = gameState;
    this.selectedTileId = options.selectedTileId;
    if (options.selectedTileId !== null) {
      this.inspectTileKind = null;
    }
    this.currentDealOptions = {
      selectedTileId: options.selectedTileId,
      isTingSelectMode: options.isTingSelectMode,
      tingCandidateKinds: options.tingCandidateKinds,
    };
    const now = this.clock.elapsedTime;
    const dealCtx = options.dealContext ?? null;

    // 新开局或读档切换：初始化骰子开门与发牌导演
    const isNewDealContext =
      dealCtx !== null && dealCtx.roundKey !== this.lastDealRoundKey;
    if (isNewDealContext && dealCtx) {
      this.lastDealRoundKey = dealCtx.roundKey;
      const opening = computeDiceOpening(dealCtx.dealerSeat, dealCtx.d1, dealCtx.d2);
      this.currentOpening = opening;
      this.prevHeadDrawn = gameState.wallHeadDrawnCount;
      this.prevTailDrawn = gameState.wallTailDrawnCount;
      this.lastSeenDiscardId = gameState.lastDiscard?.tileId ?? null;
      this.lastKnownDiscardPos = null;
      this.lastRevealRoundKey = -1;
      this.revealEntries = [];
      this.activeWinRings = [];
      if (this.unsubscribeAiHuCue) {
        this.unsubscribeAiHuCue();
        this.unsubscribeAiHuCue = null;
      }
      this.director.clearReveal();
      this.flyingDiscard = null;
      this.lastWallSig = '';
      this.lastRiversSig = '';
      this.lastOpponentsSig = '';
      this.humanMeldsGroup.clear();
      this.riverHighlightEntries = [];
      this.opponentMeldHighlightEntries = [];
      this.humanMeldHighlightEntries = [];
      this.inspectTileKind = null;
      this.lastHighlightedKind = null;
      this.lastHumanMeldsSig = '__dirty__';
      this.lastHumanHandLayoutSig = '';
      this.lastDealingWallHead = -1;
      this.lastDealingOpponentsKey = '';
      this.lastDealingHumanKey = '';
      this.lastHandXMap.clear();

      if (dealCtx.skipAnimation) {
        this.director.clearFlyingTiles();
        this.director.settleDice(opening);
      } else {
        const unsortedKinds = buildUnsortedDealKinds(
          gameState.players[0].hand,
          gameState.players[0].drawnTileId,
          gameState.roundNumber * 97 + dealCtx.d1 * 13 + dealCtx.d2 * 7
        );
        this.director.startDealing(opening, gameState, unsortedKinds, now);
      }
    } else if (!this.currentOpening) {
      this.currentOpening = computeDiceOpening(gameState.dealerSeat, 2, 5);
      this.director.settleDice(this.currentOpening);
      this.prevHeadDrawn = gameState.wallHeadDrawnCount;
      this.prevTailDrawn = gameState.wallTailDrawnCount;
    }

    // 发牌期间仅更新牌河/副露基础结构与罗盘，抓牌节奏由 animate() 中的导演快照驱动
    if (this.director.isDealing()) {
      this.syncRivers(gameState, null, now);
      this.syncHumanMelds(gameState);
      return;
    }

    // 日常回合：检测牌头摸牌 / 牌尾杠补，从真实 3D 牌墙位置飞入玩家手牌右侧
    if (!isNewDealContext && this.currentOpening) {
      const headDelta = gameState.wallHeadDrawnCount - this.prevHeadDrawn;
      const tailDelta = gameState.wallTailDrawnCount - this.prevTailDrawn;
      if (headDelta > 0 || tailDelta > 0) {
        const isTail = tailDelta > 0;
        const dealtOffset = Math.max(0, 136 - (gameState.initialWallLength || 83));
        const prevWall = computeWallStackCounts(
          dealtOffset + this.prevHeadDrawn,
          this.prevTailDrawn,
          this.currentOpening.headStartRingIdx
        );
        const src = isTail ? prevWall.nextTail : prevWall.nextHead;
        const turnSeat = gameState.currentTurnSeat;
        const drawnId = gameState.players[turnSeat]?.drawnTileId ?? null;
        if (src) {
          const targetPos = this.getSeatDrawnTargetPos(gameState, turnSeat);
          const kind = drawnId !== null ? tileKindOf(drawnId) : 0;
          this.director.spawnDrawFlight(
            turnSeat,
            src.ringIdx,
            src.layer,
            targetPos,
            kind,
            now
          );
        }
      }
    }
    this.prevHeadDrawn = gameState.wallHeadDrawnCount;
    this.prevTailDrawn = gameState.wallTailDrawnCount;

    const latestDiscard = gameState.lastDiscard;
    const animateNewDiscardId =
      latestDiscard && latestDiscard.tileId !== this.lastSeenDiscardId
        ? latestDiscard.tileId
        : null;
    this.lastSeenDiscardId = latestDiscard?.tileId ?? null;

    const isRoundEnded =
      gameState.phase === 'round_over' || gameState.phase === 'match_over';
    if (!isRoundEnded) {
      this.lastRevealRoundKey = -1;
      this.revealEntries = [];
      this.activeWinRings = [];
      if (this.director.isRevealing()) {
        this.director.clearReveal();
      }
    }

    this.syncCompass(gameState, null);
    this.syncWall(gameState, null);
    this.syncRivers(gameState, animateNewDiscardId, now);
    this.syncOpponents(gameState, null);
    this.syncHumanMelds(gameState);
    this.syncHumanHand(gameState, options, null);
    if (isRoundEnded) {
      this.inspectTileKind = null;
    }
    this.updateSameTileHighlights(false);

    // 进入终局且本局尚未播过演出时，启动 4 拍定格与推牌亮牌（回到牌桌绝不重播）
    if (isRoundEnded && gameState.roundNumber !== this.lastRevealRoundKey) {
      this.lastRevealRoundKey = gameState.roundNumber;
      const rr = gameState.roundResult;
      if (rr) {
        const isHu = rr.outcome === 'hu' && rr.winnerSeat !== null;
        const winSeat = rr.winnerSeat;
        const winEntry =
          isHu && winSeat !== null
            ? this.revealEntries.find((e) => e.seat === winSeat && e.isWinTile)
            : undefined;
        let targetPos: THREE.Vector3 | null = null;
        let targetRotY = 0;
        let targetScale = 0.92;
        if (winEntry) {
          targetPos = winEntry.holder.position.clone();
          targetPos.y = winEntry.flatY;
          if (winEntry.seat === 0) {
            targetPos.z = winEntry.flatZ;
            targetRotY = 0;
            targetScale = winEntry.innerMesh.scale.x;
          } else {
            targetRotY = winEntry.holder.rotation.y;
            targetScale = 0.92;
          }
        }
        const startPos =
          isHu && !rr.isSelfDraw && this.lastKnownDiscardPos
            ? this.lastKnownDiscardPos.clone()
            : isHu && !rr.isSelfDraw
              ? new THREE.Vector3(0, 0.28, 0)
              : null;

        if (this.unsubscribeAiHuCue) {
          this.unsubscribeAiHuCue();
          this.unsubscribeAiHuCue = null;
        }
        const waitForAiHuVoice = isHu && winSeat !== null && winSeat !== 0;

        this.director.startHuReveal(
          {
            outcome: rr.outcome,
            winnerSeat: rr.winnerSeat,
            dealerSeat: gameState.dealerSeat,
            isSelfDraw: rr.isSelfDraw,
          },
          {
            startPos,
            targetPos,
            winTileKind: rr.winTile,
            targetRotY,
            targetScale,
          },
          now,
          waitForAiHuVoice
        );

        if (waitForAiHuVoice) {
          this.unsubscribeAiHuCue = audioManager.subscribeAiHuRevealCue(() => {
            if (this.unsubscribeAiHuCue) {
              this.unsubscribeAiHuCue();
              this.unsubscribeAiHuCue = null;
            }
            this.director.releaseHuReveal(this.clock.elapsedTime);
          });
        }
      }
    }
  }

  private getVisibleHalfXAt(z: number, y: number): number {
    const aspect = this.camera.aspect || TABLE_BG_ASPECT;
    const f = CALIBRATED_CAM_TARGET.clone().sub(CALIBRATED_CAM_POS).normalize();
    const vx = -CALIBRATED_CAM_POS.x;
    const vy = y - CALIBRATED_CAM_POS.y;
    const vz = z - CALIBRATED_CAM_POS.z;
    const cz = vx * f.x + vy * f.y + vz * f.z;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    return cz * tanHalf * aspect;
  }

  private computeHumanRowLayout(
    p0: GameState['players'][0],
    handCount: number,
    hasDrawnGap: boolean
  ): {
    handScale: number;
    meldScale: number;
    meldStartX: number;
    handStartX: number;
    handStep: number;
    drawnGap: number;
    meldTileStep: number;
    meldGroupGap: number;
    rowZ: number;
  } {
    const baseHandScale = 1.2;
    const baseMeldScale = 0.88;
    const meldTileGap = 0.02;
    const baseMeldGroupGap = 0.24;
    const sectionGap = p0.melds.length > 0 ? 0.44 : 0;
    const handTileGap = 0.03;
    const baseDrawnGap = hasDrawnGap ? 0.38 : 0;
    const rowZ = 7.85;

    let rawMeldsW = 0;
    p0.melds.forEach((meld, idx) => {
      const mCount = meld.type === 'pong' ? 3 : 4;
      rawMeldsW += mCount * (TILE_W * baseMeldScale) + (mCount - 1) * meldTileGap;
      if (idx > 0) rawMeldsW += baseMeldGroupGap;
    });

    const rawHandW =
      handCount > 0
        ? handCount * (TILE_W * baseHandScale) +
          Math.max(0, handCount - 1) * handTileGap +
          baseDrawnGap
        : 0;
    const rawTotal = rawMeldsW + sectionGap + rawHandW;

    const visHalfX = this.getVisibleHalfXAt(rowZ, 0.74);
    const maxAllowed = Math.min(16.2, visHalfX * 2 * 0.92);
    const shrink = rawTotal > 0 ? Math.min(1, maxAllowed / rawTotal) : 1;

    const handScale = baseHandScale * shrink;
    const meldScale = baseMeldScale * shrink;
    const meldStartX = -(rawTotal * shrink) / 2;
    const handStartX =
      meldStartX + (rawMeldsW + sectionGap) * shrink + (TILE_W * handScale) / 2;

    return {
      handScale,
      meldScale,
      meldStartX,
      handStartX,
      handStep: (TILE_W * baseHandScale + handTileGap) * shrink,
      drawnGap: baseDrawnGap * shrink,
      meldTileStep: (TILE_W * baseMeldScale + meldTileGap) * shrink,
      meldGroupGap: baseMeldGroupGap * shrink,
      rowZ,
    };
  }

  private computeOpponentRowLayout(
    handCount: number,
    melds: GameState['players'][0]['melds'],
    hasExtra: boolean,
    isRevealed: boolean
  ): {
    handScale: number;
    meldScale: number;
    handStartAlong: number;
    handStep: number;
    extraGap: number;
    meldStartAlong: number;
    meldTileStep: number;
    meldGroupGap: number;
  } {
    const baseHandScale = isRevealed ? 0.92 : 0.88;
    const baseMeldScale = 0.8;
    const handTileGap = 0.03;
    const baseExtraGap = hasExtra ? 0.28 : 0;
    const sectionGap = melds.length > 0 ? 0.42 : 0;
    const meldTileGap = 0.02;
    const baseMeldGroupGap = 0.18;

    const rawHandW =
      handCount > 0
        ? handCount * (TILE_W * baseHandScale) +
          Math.max(0, handCount - 1) * handTileGap +
          baseExtraGap
        : 0;
    let rawMeldsW = 0;
    melds.forEach((meld, idx) => {
      const mCount = meld.type === 'pong' ? 3 : 4;
      rawMeldsW += mCount * (TILE_W * baseMeldScale) + (mCount - 1) * meldTileGap;
      if (idx > 0) rawMeldsW += baseMeldGroupGap;
    });

    const rawTotal = rawHandW + sectionGap + rawMeldsW;
    const shrink = rawTotal > 0 ? Math.min(1, 15.2 / rawTotal) : 1;
    const handScale = baseHandScale * shrink;
    const meldScale = baseMeldScale * shrink;
    const leftEdge = -(rawTotal * shrink) / 2;

    return {
      handScale,
      meldScale,
      handStartAlong: leftEdge + (TILE_W * handScale) / 2,
      handStep: (TILE_W * baseHandScale + handTileGap) * shrink,
      extraGap: baseExtraGap * shrink,
      meldStartAlong: leftEdge + (rawHandW + sectionGap) * shrink,
      meldTileStep: (TILE_W * baseMeldScale + meldTileGap) * shrink,
      meldGroupGap: baseMeldGroupGap * shrink,
    };
  }

  private getSeatDrawnTargetPos(
    state: GameState,
    seat: SeatIndex
  ): THREE.Vector3 {
    if (seat === 0) {
      const p0 = state.players[0];
      const count = p0.hand.length;
      const layout = this.computeHumanRowLayout(p0, count, count > 0);
      const x =
        layout.handStartX +
        Math.max(0, count - 1) * layout.handStep +
        layout.drawnGap;
      return new THREE.Vector3(x, 0.74, layout.rowZ);
    }
    const p = state.players[seat]!;
    const count = p.hand.length;
    const layout = this.computeOpponentRowLayout(count, p.melds, true, false);
    const along =
      layout.handStartAlong +
      Math.max(0, count - 1) * layout.handStep +
      layout.extraGap;
    const y = (TILE_H * layout.handScale) / 2;
    const dist = 7.75;
    if (seat === 2) return new THREE.Vector3(-along, y, -dist);
    if (seat === 1) return new THREE.Vector3(dist, y, -along);
    return new THREE.Vector3(-dist, y, along);
  }

  private syncCompass(
    state: GameState,
    overrideActiveSeat: SeatIndex | null
  ): void {
    const activeSeat: SeatIndex | null =
      overrideActiveSeat !== null
        ? overrideActiveSeat
        : this.director.isDealing()
          ? null
          : state.phase === 'awaiting_turn_action'
            ? state.currentTurnSeat
            : state.phase === 'awaiting_claim' && state.pendingClaim
              ? state.pendingClaim.discarderSeat
              : state.phase === 'awaiting_rob_kong' && state.pendingRobKong
                ? state.pendingRobKong.kongSeat
                : null;

    const winds: [Wind, Wind, Wind, Wind] = [
      state.players[0].wind,
      state.players[1].wind,
      state.players[2].wind,
      state.players[3].wind,
    ];

    const sig = `${activeSeat}:${winds.join(',')}`;
    if (sig === this.lastCompassSignature) return;
    this.lastCompassSignature = sig;

    drawCompassCanvas(this.compassCanvas, {
      circleNumber: state.circleNumber,
      targetCircles: state.config.targetCircles,
      roundNumber: state.roundNumber,
      circleRotationProgress: state.circleRotationProgress,
      wallCount: state.wall.length,
      wallTailDrawnCount: state.wallTailDrawnCount,
      winds,
      activeSeat,
    });
    this.compassTexture.needsUpdate = true;
  }

  private syncWall(
    state: GameState,
    dealHeadTakenOverride: number | null
  ): void {
    const opening =
      this.currentOpening ?? computeDiceOpening(state.dealerSeat, 2, 5);
    const dealtOffset = Math.max(0, 136 - (state.initialWallLength || 83));
    const headTaken =
      dealHeadTakenOverride !== null
        ? dealHeadTakenOverride
        : dealtOffset + state.wallHeadDrawnCount;
    const tailTaken =
      dealHeadTakenOverride !== null ? 0 : state.wallTailDrawnCount;

    const sig = `${opening.headStartRingIdx}:${headTaken}:${tailTaken}`;
    if (sig === this.lastWallSig) return;
    this.lastWallSig = sig;

    this.wallGroup.clear();
    const { counts } = computeWallStackCounts(
      headTaken,
      tailTaken,
      opening.headStartRingIdx
    );

    const wallScale = 0.56;
    for (let ringIdx = 0; ringIdx < WALL_RING_STACKS; ringIdx++) {
      const count = counts[ringIdx]!;
      if (count <= 0) continue;

      const tf = getWallRingTransform(ringIdx, wallScale);

      for (let layer = 0; layer < count; layer++) {
        const mesh = createTileMesh(0, {
          showFace: false,
          isTingSeal: false,
          dimmed: false,
          anisotropy: this.maxAnisotropy,
          castShadow: layer === count - 1,
        });
        mesh.scale.setScalar(wallScale);
        mesh.rotation.set(Math.PI / 2, 0, 0);

        const holder = new THREE.Group();
        holder.position.set(
          tf.x,
          TILE_D * wallScale * (0.5 + layer),
          tf.z
        );
        holder.rotation.y = tf.rotY;
        holder.add(mesh);
        this.wallGroup.add(holder);
      }
    }
  }

  private syncRivers(
    state: GameState,
    animateNewDiscardId: TileId | null,
    now: number
  ): void {
    const riverSig = state.players
      .map((p) =>
        p.discards
          .filter((d) => !d.claimed)
          .map((d) => `${d.tileId}${d.isTingDiscard ? 't' : ''}`)
          .join(',')
      )
      .join('|') + `#${state.lastDiscard?.tileId ?? -1}`;
    if (riverSig === this.lastRiversSig && animateNewDiscardId === null) {
      return;
    }
    this.lastRiversSig = riverSig;

    this.riversGroup.clear();
    this.riverHighlightEntries = [];
    this.lastDiscardTargetPos = null;
    this.flyingDiscard = null;

    const riverScale = 0.94;
    const stepX = TILE_W * riverScale + 0.022;
    const stepZ = TILE_H * riverScale + 0.03;
    const perRow = 6;
    const lastId = state.lastDiscard?.tileId ?? null;

    const seatLaunchOrigin: Record<SeatIndex, THREE.Vector3> = {
      0: new THREE.Vector3(0, 1.45, 7.1),
      1: new THREE.Vector3(6.8, 1.35, 0),
      2: new THREE.Vector3(0, 1.35, -6.8),
      3: new THREE.Vector3(-6.8, 1.35, 0),
    };

    for (let s = 0; s < 4; s++) {
      const discards = state.players[s]!.discards.filter((d) => !d.claimed);
      for (let i = 0; i < discards.length; i++) {
        const rec = discards[i]!;
        // 超过 18 张（第 3 排）后沿第 3 排向右延展，不另起第 4 排避免穿透牌墙
        const row = Math.min(2, Math.floor(i / perRow));
        const col = row < 2 ? i % perRow : i - 2 * perRow;
        const offsetAlong = (col - (perRow - 1) / 2) * stepX;
        const distFromCenter = 3.04 + row * stepZ;

        const mesh = createTileMesh(rec.kind, {
          showFace: !rec.isTingDiscard,
          isTingSeal: rec.isTingDiscard,
          anisotropy: this.maxAnisotropy,
        });
        mesh.scale.setScalar(riverScale);
        mesh.rotation.x = rec.isTingDiscard ? Math.PI / 2 : -Math.PI / 2;

        const holder = new THREE.Group();
        if (s === 0) {
          holder.position.set(offsetAlong, TILE_D * riverScale * 0.5, distFromCenter);
          holder.rotation.y = 0;
        } else if (s === 1) {
          holder.position.set(distFromCenter, TILE_D * riverScale * 0.5, -offsetAlong);
          holder.rotation.y = Math.PI / 2;
        } else if (s === 2) {
          holder.position.set(-offsetAlong, TILE_D * riverScale * 0.5, -distFromCenter);
          holder.rotation.y = Math.PI;
        } else {
          holder.position.set(-distFromCenter, TILE_D * riverScale * 0.5, offsetAlong);
          holder.rotation.y = -Math.PI / 2;
        }

        holder.add(mesh);
        this.riversGroup.add(holder);

        if (!rec.isTingDiscard) {
          const overlay = attachSameTileGlowOverlay(mesh);
          this.riverHighlightEntries.push({
            kind: rec.kind,
            overlay,
            holder,
            baseY: TILE_D * riverScale * 0.5,
          });
        }

        if (rec.tileId === animateNewDiscardId) {
          const targetPos = holder.position.clone();
          const startPos = seatLaunchOrigin[s as SeatIndex].clone();
          holder.position.copy(startPos);
          if (rec.isTingDiscard) {
            mesh.rotation.x = -Math.PI / 2;
          }
          this.flyingDiscard = {
            holder,
            innerMesh: mesh,
            startPos,
            targetPos,
            isTingDiscard: rec.isTingDiscard,
            startTime: now,
            duration: 0.22,
          };
        }

        if (rec.tileId === lastId) {
          this.lastDiscardTargetPos =
            rec.tileId === animateNewDiscardId && this.flyingDiscard
              ? this.flyingDiscard.targetPos.clone()
              : holder.position.clone();
          this.lastKnownDiscardPos = this.lastDiscardTargetPos.clone();
        }
      }
    }

    if (this.lastDiscardTargetPos) {
      this.lastDiscardMarker.visible = animateNewDiscardId === null;
      this.lastDiscardMarker.position.set(
        this.lastDiscardTargetPos.x,
        0,
        this.lastDiscardTargetPos.z
      );
    } else {
      this.lastDiscardMarker.visible = false;
    }
    this.updateSameTileHighlights(true);
  }

  private syncOpponents(
    state: GameState,
    dealSettledCounts: [number, number, number, number] | null
  ): void {
    const isRevealed =
      dealSettledCounts === null &&
      (state.phase === 'round_over' || state.phase === 'match_over');
    const sig =
      dealSettledCounts !== null
        ? `deal:${dealSettledCounts[1]},${dealSettledCounts[2]},${dealSettledCounts[3]}`
        : `${isRevealed ? 'rev' : 'hid'}:${state.roundResult?.winnerSeat ?? -1}:` +
          ([1, 2, 3] as const)
            .map((s) => {
              const p = state.players[s]!;
              return `${p.hand.length}:${p.drawnTileId ?? -1}:${p.melds.map((m) => `${m.type}${m.kind}`).join(',')}`;
            })
            .join('|');
    if (sig === this.lastOpponentsSig) return;
    this.lastOpponentsSig = sig;

    this.opponentsGroup.clear();
    this.opponentMeldHighlightEntries = [];
    this.revealEntries = this.revealEntries.filter((e) => e.seat === 0);
    this.activeWinRings = this.activeWinRings.filter((r) =>
      this.humanHandGroup.children.includes(r)
    );

    const roundRes = state.roundResult;

    const placeSeatTransform = (
      seat: 1 | 2 | 3,
      along: number,
      y: number,
      dist: number
    ): { x: number; y: number; z: number; rotY: number } => {
      if (seat === 2) {
        return { x: -along, y, z: -dist, rotY: Math.PI };
      }
      if (seat === 1) {
        return { x: dist, y, z: -along, rotY: Math.PI / 2 };
      }
      return { x: -dist, y, z: along, rotY: -Math.PI / 2 };
    };

    // 1=右家, 2=对家, 3=左家
    for (const s of [1, 2, 3] as const) {
      const p = state.players[s]!;
      const isWinner = isRevealed && roundRes?.winnerSeat === s;

      const items: Array<{ kind: TileKind; isExtra: boolean; isWin: boolean }> = [];
      if (isRevealed) {
        const normalIds =
          p.drawnTileId !== null
            ? sortTileIds(p.hand.filter((id) => id !== p.drawnTileId))
            : sortTileIds(p.hand);
        for (const id of normalIds) {
          items.push({ kind: tileKindOf(id), isExtra: false, isWin: false });
        }
        if (p.drawnTileId !== null) {
          items.push({
            kind: tileKindOf(p.drawnTileId),
            isExtra: true,
            isWin: Boolean(isWinner && roundRes?.isSelfDraw),
          });
        } else if (isWinner && roundRes && !roundRes.isSelfDraw && roundRes.winTile !== null) {
          items.push({
            kind: roundRes.winTile,
            isExtra: true,
            isWin: true,
          });
        }
      } else {
        const count =
          dealSettledCounts !== null
            ? Math.min(p.hand.length, dealSettledCounts[s]!)
            : p.hand.length;
        const drawnPresent = p.drawnTileId !== null && count === p.hand.length && count > 0;
        for (let i = 0; i < count; i++) {
          items.push({
            kind: 0,
            isExtra: drawnPresent && i === count - 1,
            isWin: false,
          });
        }
      }

      const hasExtra = items.some((it) => it.isExtra);
      const oppLayout = this.computeOpponentRowLayout(
        items.length,
        p.melds,
        hasExtra,
        isRevealed
      );

      for (let i = 0; i < items.length; i++) {
        const it = items[i]!;
        const along =
          oppLayout.handStartAlong +
          i * oppLayout.handStep +
          (it.isExtra ? oppLayout.extraGap : 0);

        const mesh = createTileMesh(it.kind, {
          showFace: isRevealed,
          anisotropy: this.maxAnisotropy,
        });
        mesh.scale.setScalar(oppLayout.handScale);
        if (isRevealed) {
          mesh.rotation.x = -Math.PI / 2;
        }

        const y = isRevealed
          ? TILE_D * oppLayout.handScale * 0.5 + (it.isWin ? 0.08 : 0)
          : (TILE_H * oppLayout.handScale) / 2;
        const tf = placeSeatTransform(s, along, y, 7.75);

        const holder = new THREE.Group();
        holder.position.set(tf.x, tf.y, tf.z);
        holder.rotation.y = tf.rotY;
        holder.add(mesh);

        let winRingMesh: THREE.Mesh | null = null;
        if (it.isWin) {
          const ring = new THREE.Mesh(this.winRingGeo, this.winRingMat);
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = -tf.y + 0.03;
          holder.add(ring);
          winRingMesh = ring;
          this.activeWinRings.push(ring);
        }

        if (isRevealed) {
          const standY = (TILE_H * oppLayout.handScale) / 2;
          const flatY = TILE_D * oppLayout.handScale * 0.5 + (it.isWin ? 0.08 : 0);
          this.revealEntries.push({
            seat: s,
            holder,
            innerMesh: mesh,
            standY,
            flatY,
            standZ: tf.z,
            flatZ: tf.z,
            standRotX: 0,
            flatRotX: -Math.PI / 2,
            isWinTile: it.isWin,
            isSelfDrawWin: Boolean(it.isWin && roundRes?.isSelfDraw),
            winRing: winRingMesh,
          });
        }

        this.opponentsGroup.add(holder);
      }

      // 对手副露：紧接手牌右侧整体动态居中平铺（极端 4 杠也不出木框）
      let meldCursor = oppLayout.meldStartAlong;
      for (const meld of p.melds) {
        const mCount = meld.type === 'pong' ? 3 : 4;
        for (let m = 0; m < mCount; m++) {
          const isConcealed = meld.type === 'concealed_kong';
          const faceDown = isConcealed && (m === 0 || m === 3);
          const tileMesh = createTileMesh(meld.kind, {
            showFace: !faceDown,
            isTingSeal: false,
            anisotropy: this.maxAnisotropy,
          });
          tileMesh.scale.setScalar(oppLayout.meldScale);
          tileMesh.rotation.x = faceDown ? Math.PI / 2 : -Math.PI / 2;

          const y = TILE_D * oppLayout.meldScale * 0.5;
          const pos =
            meldCursor +
            (TILE_W * oppLayout.meldScale) / 2 +
            m * oppLayout.meldTileStep;
          const tf = placeSeatTransform(s, pos, y, 7.75);

          const holder = new THREE.Group();
          holder.position.set(tf.x, tf.y, tf.z);
          holder.rotation.y = tf.rotY;
          holder.add(tileMesh);
          this.opponentsGroup.add(holder);

          // 公平信息边界：仅高亮对手公开明副露（碰/明杠/补杠），不高亮对手暗杠
          if (!isConcealed) {
            const overlay = attachSameTileGlowOverlay(tileMesh);
            this.opponentMeldHighlightEntries.push({
              kind: meld.kind,
              overlay,
              holder,
              baseY: y,
            });
          }
        }
        meldCursor +=
          (mCount - 1) * oppLayout.meldTileStep +
          TILE_W * oppLayout.meldScale +
          oppLayout.meldGroupGap;
      }
    }
    this.updateSameTileHighlights(true);
  }

  private syncHumanMelds(state: GameState): void {
    const p0 = state.players[0];
    const aspectKey = Math.round((this.camera.aspect || TABLE_BG_ASPECT) * 100);
    const isRevealed =
      state.phase === 'round_over' || state.phase === 'match_over';
    const isHumanWinner =
      isRevealed && state.roundResult?.winnerSeat === 0;
    const hasExtraWinTile = Boolean(
      isHumanWinner &&
        state.roundResult &&
        !state.roundResult.isSelfDraw &&
        state.roundResult.winTile !== null &&
        p0.drawnTileId === null
    );
    const handCount = p0.hand.length + (hasExtraWinTile ? 1 : 0);
    const hasDrawnGap = p0.drawnTileId !== null || hasExtraWinTile;

    const sig = `${aspectKey}:${handCount}:${hasDrawnGap ? 1 : 0}:${p0.melds.map((m) => `${m.type}${m.kind}`).join(',')}`;
    if (sig === this.lastHumanMeldsSig) return;
    this.lastHumanMeldsSig = sig;

    this.humanMeldsGroup.clear();
    this.humanMeldHighlightEntries = [];
    if (p0.melds.length === 0) return;

    const layout = this.computeHumanRowLayout(p0, handCount, hasDrawnGap);
    let cursorX = layout.meldStartX;
    const y = TILE_D * layout.meldScale * 0.5;

    for (const meld of p0.melds) {
      const mCount = meld.type === 'pong' ? 3 : 4;
      for (let i = 0; i < mCount; i++) {
        const isConcealed = meld.type === 'concealed_kong';
        const faceDown = isConcealed && (i === 0 || i === 3);
        const mesh = createTileMesh(meld.kind, {
          showFace: !faceDown,
          anisotropy: this.maxAnisotropy,
        });
        mesh.scale.setScalar(layout.meldScale);
        mesh.rotation.x = faceDown ? Math.PI / 2 : -Math.PI / 2;
        mesh.position.set(
          cursorX + (TILE_W * layout.meldScale) / 2 + i * layout.meldTileStep,
          y,
          layout.rowZ
        );
        this.humanMeldsGroup.add(mesh);

        if (!faceDown) {
          const overlay = attachSameTileGlowOverlay(mesh);
          this.humanMeldHighlightEntries.push({
            kind: meld.kind,
            overlay,
            holder: mesh,
            baseY: y,
          });
        }
      }
      cursorX +=
        (mCount - 1) * layout.meldTileStep +
        TILE_W * layout.meldScale +
        layout.meldGroupGap;
    }
    this.updateSameTileHighlights(true);
  }

  private updateSameTileHighlights(force = false): void {
    const isEnded =
      this.latestGameState?.phase === 'round_over' ||
      this.latestGameState?.phase === 'match_over';
    const targetKind: TileKind | null =
      isEnded || this.director.isDealing()
        ? null
        : this.selectedTileId !== null
          ? tileKindOf(this.selectedTileId)
          : this.inspectTileKind;

    if (!force && targetKind === this.lastHighlightedKind) return;
    this.lastHighlightedKind = targetKind;

    const applyList = (list: PublicHighlightEntry[]) => {
      for (const entry of list) {
        const match = targetKind !== null && entry.kind === targetKind;
        entry.overlay.visible = match;
        entry.holder.position.y = entry.baseY + (match ? 0.035 : 0);
      }
    };
    applyList(this.riverHighlightEntries);
    applyList(this.opponentMeldHighlightEntries);
    applyList(this.humanMeldHighlightEntries);
  }

  private syncHumanHand(
    state: GameState,
    options: {
      selectedTileId: TileId | null;
      isTingSelectMode: boolean;
      tingCandidateKinds: Set<TileKind>;
    },
    dealSnap: DealingFrameSnapshot | null
  ): void {
    const p0 = state.players[0];
    const isRevealed =
      dealSnap === null &&
      (state.phase === 'round_over' || state.phase === 'match_over');
    const roundRes = state.roundResult;
    const isHumanWinner = isRevealed && roundRes?.winnerSeat === 0;
    const isHumanTurn =
      dealSnap === null &&
      state.phase === 'awaiting_turn_action' &&
      state.currentTurnSeat === 0;

    // 发牌阶段按确定性乱序序列“边抓边翻面立起”，扣倒中点切换为标准花色点数排序
    const isUnsortedDeal =
      dealSnap !== null &&
      (dealSnap.humanPhase === 'dealing_unsorted' ||
        dealSnap.humanPhase === 'flip_down');
    const visibleCount =
      dealSnap !== null && dealSnap.humanPhase === 'dealing_unsorted'
        ? Math.min(p0.hand.length, dealSnap.settledCounts[0])
        : p0.hand.length;

    const aspectKey = Math.round((this.camera.aspect || TABLE_BG_ASPECT) * 100);
    const meldsKey = p0.melds.map((m) => m.type).join(',');
    const layoutSig =
      dealSnap !== null
        ? `deal:${aspectKey}:${isUnsortedDeal ? 'u' : 's'}:${visibleCount}`
        : `${aspectKey}:${isRevealed ? 'rev' : 'play'}:${isHumanWinner ? 'w' : 'n'}:${isHumanTurn ? 't' : 'i'}:${p0.isTing ? 'tg' : 'nt'}:${p0.hand.join(',')}:${p0.drawnTileId ?? -1}:${meldsKey}:${options.isTingSelectMode ? 'tm' : 'nm'}:${Array.from(options.tingCandidateKinds).sort((a, b) => a - b).join(',')}`;

    // 脏检查：仅 selectedTileId 改变时不重建任何 3D Mesh
    if (layoutSig === this.lastHumanHandLayoutSig && this.handEntries.length > 0) {
      for (const entry of this.handEntries) {
        const isSelected = !isRevealed && options.selectedTileId === entry.tileId;
        entry.targetY = entry.baseY + (isSelected ? 0.44 : 0);
        entry.targetZ = entry.baseZ + (isSelected ? -0.18 : 0);
        entry.targetRotX = isSelected ? -0.26 : -0.36;
      }
      return;
    }
    this.lastHumanHandLayoutSig = layoutSig;

    // 记录旧位置，供出牌/副露后其余手牌平滑合拢
    const prevXSnapshot = new Map<TileId, number>(this.lastHandXMap);

    this.humanHandGroup.clear();
    this.handEntries = [];
    this.hitMeshes = [];
    this.revealEntries = this.revealEntries.filter((e) => e.seat !== 0);
    this.activeWinRings = this.activeWinRings.filter((r) => !r.userData.isHumanWinRing);

    const normalTiles =
      p0.drawnTileId !== null
        ? p0.hand.filter((id) => id !== p0.drawnTileId)
        : p0.hand;

    let ordered: Array<{
      id: TileId;
      kind: TileKind;
      isDrawn: boolean;
      isWin: boolean;
    }>;

    if (isUnsortedDeal) {
      const arr = [...normalTiles];
      let seed =
        (state.roundNumber * 97 +
          (this.currentOpening?.d1 ?? 2) * 13 +
          (this.currentOpening?.d2 ?? 5) * 7) >>>
        0;
      for (let i = arr.length - 1; i > 0; i--) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const j = seed % (i + 1);
        const tmp = arr[i]!;
        arr[i] = arr[j]!;
        arr[j] = tmp;
      }
      ordered = arr.map((id) => ({
        id,
        kind: tileKindOf(id),
        isDrawn: false,
        isWin: false,
      }));
      if (p0.drawnTileId !== null) {
        ordered.push({
          id: p0.drawnTileId,
          kind: tileKindOf(p0.drawnTileId),
          isDrawn: true,
          isWin: false,
        });
      }
      ordered = ordered.slice(0, visibleCount);
    } else {
      ordered = normalTiles.map((id) => ({
        id,
        kind: tileKindOf(id),
        isDrawn: false,
        isWin: false,
      }));
      if (p0.drawnTileId !== null) {
        ordered.push({
          id: p0.drawnTileId,
          kind: tileKindOf(p0.drawnTileId),
          isDrawn: true,
          isWin: Boolean(isHumanWinner && roundRes?.isSelfDraw),
        });
      } else if (
        isHumanWinner &&
        roundRes &&
        !roundRes.isSelfDraw &&
        roundRes.winTile !== null
      ) {
        ordered.push({
          id: -999,
          kind: roundRes.winTile,
          isDrawn: true,
          isWin: true,
        });
      }
    }

    const fullCount = dealSnap !== null ? p0.hand.length : ordered.length;
    const hasDrawnGap =
      dealSnap !== null
        ? p0.drawnTileId !== null
        : ordered.some((o) => o.isDrawn);
    const layout = this.computeHumanRowLayout(p0, fullCount, hasDrawnGap);
    const scale = layout.handScale;
    const step = layout.handStep;
    const drawnGap = layout.drawnGap;
    const startX = layout.handStartX;

    const nextXMap = new Map<TileId, number>();

    ordered.forEach(({ id, kind, isDrawn, isWin }, idx) => {
      const isCandidate =
        isHumanTurn && !p0.isTing && options.tingCandidateKinds.has(kind);
      const disabled =
        dealSnap !== null ||
        isRevealed ||
        !isHumanTurn ||
        p0.isTing ||
        (options.isTingSelectMode && !isCandidate);

      const mesh = createTileMesh(kind, {
        showFace: true,
        dimmed:
          !isRevealed &&
          disabled &&
          options.isTingSelectMode &&
          dealSnap === null,
        tingBadge: isCandidate,
        anisotropy: this.maxAnisotropy,
      });
      mesh.scale.setScalar(scale);

      const x = startX + idx * step + (isDrawn ? drawnGap : 0);
      nextXMap.set(id, x);
      const initialX =
        dealSnap === null && prevXSnapshot.has(id)
          ? prevXSnapshot.get(id)!
          : x;

      const baseY = 0.74 + (isWin ? 0.24 : 0);
      const baseZ = layout.rowZ;
      const isSelected =
        dealSnap === null && !isRevealed && options.selectedTileId === id;

      if (isRevealed) {
        mesh.position.set(x, TILE_D * scale * 0.5 + (isWin ? 0.1 : 0), baseZ - 0.15);
        mesh.rotation.x = -Math.PI / 2;
      } else {
        mesh.position.set(
          initialX,
          baseY + (isSelected ? 0.44 : 0),
          baseZ + (isSelected ? -0.18 : 0)
        );
        mesh.rotation.x = isSelected ? -0.26 : -0.36;
      }

      let winRingMesh: THREE.Mesh | null = null;
      if (isWin) {
        const ring = new THREE.Mesh(this.winRingGeo, this.winRingMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(x, 0.03, baseZ - 0.15);
        ring.userData.isHumanWinRing = true;
        this.humanHandGroup.add(ring);
        winRingMesh = ring;
        this.activeWinRings.push(ring);
      }

      if (isRevealed) {
        this.revealEntries.push({
          seat: 0,
          holder: mesh,
          innerMesh: mesh,
          standY: baseY,
          flatY: TILE_D * scale * 0.5 + (isWin ? 0.1 : 0),
          standZ: baseZ,
          flatZ: baseZ - 0.15,
          standRotX: -0.36,
          flatRotX: -Math.PI / 2,
          isWinTile: isWin,
          isSelfDrawWin: Boolean(isWin && roundRes?.isSelfDraw),
          winRing: winRingMesh,
        });
      }

      // 不可见拾取碰撞盒，挂 tileId
      const hitMesh = new THREE.Mesh(this.hitGeo, this.hitMat);
      hitMesh.scale.setScalar(layout.handScale / 1.2);
      hitMesh.position.copy(mesh.position);
      hitMesh.rotation.copy(mesh.rotation);
      hitMesh.userData.tileId = id;
      hitMesh.userData.disabled = disabled;

      this.humanHandGroup.add(mesh);
      this.humanHandGroup.add(hitMesh);

      if (!isRevealed) {
        this.handEntries.push({
          tileId: id,
          mesh,
          hitMesh,
          baseX: x,
          baseY,
          baseZ,
          targetY: baseY + (isSelected ? 0.44 : 0),
          targetZ: baseZ + (isSelected ? -0.18 : 0),
          targetRotX: isSelected ? -0.26 : -0.36,
          disabled,
        });
      }
      this.hitMeshes.push(hitMesh);
    });

    if (dealSnap === null) {
      this.lastHandXMap = nextXMap;
    }
  }

  private updatePointerNdc(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  private pickHandTile(clientX: number, clientY: number): HandTileEntry | null {
    if (this.hitMeshes.length === 0) return null;
    this.updatePointerNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    if (hits.length === 0) return null;

    const hitObj = hits[0]!.object;
    const tileId = hitObj.userData.tileId as TileId | undefined;
    if (tileId === undefined) return null;
    return this.handEntries.find((e) => e.tileId === tileId) ?? null;
  }

  private onPointerMove = (e: PointerEvent): void => {
    const picked = this.pickHandTile(e.clientX, e.clientY);
    if (picked && !picked.disabled) {
      this.hoveredTileId = picked.tileId;
      this.renderer.domElement.style.cursor = 'pointer';
    } else {
      this.hoveredTileId = null;
      this.renderer.domElement.style.cursor = 'default';
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    const picked = this.pickHandTile(e.clientX, e.clientY);
    this.pointerDownPos = {
      x: e.clientX,
      y: e.clientY,
      tileId: picked && !picked.disabled ? picked.tileId : null,
      inspectTileId: picked && picked.disabled ? picked.tileId : null,
    };
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.pointerDownPos) return;
    const down = this.pointerDownPos;
    this.pointerDownPos = null;

    if (down.tileId !== null) {
      const dy = down.y - e.clientY;
      const dx = Math.abs(e.clientX - down.x);
      if (dy > 26 && dx < 60) {
        this.callbacks.onTileSwipeDiscard(down.tileId);
        return;
      }

      const picked = this.pickHandTile(e.clientX, e.clientY);
      if (picked && picked.tileId === down.tileId && !picked.disabled) {
        this.callbacks.onTileClick(down.tileId);
      }
      return;
    }

    // 非自己回合轻点手牌：临时查同张高亮（不影响出牌）；点空桌面取消
    if (down.inspectTileId !== null) {
      const picked = this.pickHandTile(e.clientX, e.clientY);
      if (picked && picked.tileId === down.inspectTileId) {
        const k = tileKindOf(down.inspectTileId);
        this.inspectTileKind = this.inspectTileKind === k ? null : k;
        this.updateSameTileHighlights(false);
      }
      return;
    }

    if (this.inspectTileKind !== null) {
      this.inspectTileKind = null;
      this.updateSameTileHighlights(false);
    }
  };

  private onPointerCancel = (): void => {
    this.pointerDownPos = null;
    this.hoveredTileId = null;
  };

  private bindEvents(): void {
    const el = this.renderer.domElement;
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerCancel);
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;
    const lerpFactor = Math.min(1, dt * 14);

    // 相机平滑插值 + 阻尼微震
    this.currentCameraPos.lerp(this.baseCameraPos, Math.min(1, dt * 8));
    this.currentCameraTarget.lerp(this.baseCameraTarget, Math.min(1, dt * 8));
    this.camera.position.copy(this.currentCameraPos);

    const shakeElapsed = elapsed - this.shakeStart;
    if (shakeElapsed >= 0 && shakeElapsed < 0.28) {
      const decay = 1 - shakeElapsed / 0.28;
      const amp = decay * decay * this.shakeIntensity * 0.14;
      this.camera.position.x += Math.sin(shakeElapsed * 56) * amp;
      this.camera.position.y += Math.cos(shakeElapsed * 68) * amp * 0.75;
    }
    this.camera.lookAt(this.currentCameraTarget);

    // 3D 抛物线飞牌落桌 + 报听 180° 空中翻扣
    if (this.flyingDiscard) {
      const fd = this.flyingDiscard;
      const u = Math.min(1, Math.max(0, (elapsed - fd.startTime) / fd.duration));
      const ease = 1 - Math.pow(1 - u, 3);
      fd.holder.position.lerpVectors(fd.startPos, fd.targetPos, ease);
      fd.holder.position.y += Math.sin(u * Math.PI) * 1.15;

      if (fd.isTingDiscard) {
        const flipEase = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        fd.innerMesh.rotation.x = -Math.PI / 2 + Math.PI * flipEase;
      }

      if (u >= 0.85 && this.lastDiscardTargetPos) {
        this.lastDiscardMarker.visible = true;
      }
      if (u >= 1) {
        fd.holder.position.copy(fd.targetPos);
        fd.innerMesh.rotation.x = fd.isTingDiscard ? Math.PI / 2 : -Math.PI / 2;
        this.flyingDiscard = null;
      }
    }

    // 最新出牌指示标浮动与旋转
    if (this.lastDiscardMarker.visible) {
      const gem = this.lastDiscardMarker.children[0];
      if (gem) {
        gem.position.y = 0.92 + Math.sin(elapsed * 4.2) * 0.12;
        gem.rotation.y = elapsed * 2.2;
      }
    }

    // 推进 3D 动效导演（双骰翻滚 / 开局抓牌与理牌 / 日常摸牌飞入）
    const dealSnap = this.director.update(elapsed);
    if (dealSnap.isActive && this.latestGameState) {
      this.syncCompass(this.latestGameState, dealSnap.compassHighlightSeat);
      if (dealSnap.headTaken !== this.lastDealingWallHead) {
        this.lastDealingWallHead = dealSnap.headTaken;
        this.syncWall(this.latestGameState, dealSnap.headTaken);
      }
      const oppKey = `${dealSnap.settledCounts[1]},${dealSnap.settledCounts[2]},${dealSnap.settledCounts[3]}`;
      if (oppKey !== this.lastDealingOpponentsKey) {
        this.lastDealingOpponentsKey = oppKey;
        this.syncOpponents(this.latestGameState, dealSnap.settledCounts);
      }
      const humKey = `${dealSnap.humanPhase}:${dealSnap.settledCounts[0]}`;
      if (humKey !== this.lastDealingHumanKey) {
        this.lastDealingHumanKey = humKey;
        this.syncHumanHand(this.latestGameState, this.currentDealOptions, dealSnap);
      }
    }

    // 玩家手牌平滑合拢 / 扣倒理顺 / 选中上浮动画（彻底告别“从桌底钻出”）
    const nEntries = this.handEntries.length;
    for (let idx = 0; idx < nEntries; idx++) {
      const entry = this.handEntries[idx]!;
      const isSelected = !dealSnap.isActive && this.selectedTileId === entry.tileId;
      const isHover = !dealSnap.isActive && !entry.disabled && this.hoveredTileId === entry.tileId;

      if (dealSnap.isActive && dealSnap.humanPhase === 'flip_down') {
        const u = Math.min(1, Math.max(0, dealSnap.humanFlipProgress));
        const ease = u * u;
        entry.targetY = entry.baseY + (0.34 - entry.baseY) * ease;
        entry.targetZ = entry.baseZ + 0.14 * ease;
        entry.targetRotX = -0.36 + (Math.PI / 2 - -0.36) * ease;
        entry.mesh.position.x = entry.baseX;
        entry.mesh.position.y = entry.targetY;
        entry.mesh.position.z = entry.targetZ;
        entry.mesh.rotation.x = entry.targetRotX;
      } else if (dealSnap.isActive && dealSnap.humanPhase === 'flip_up') {
        const stagger = nEntries > 1 ? (idx / (nEntries - 1)) * 0.35 : 0;
        const localU = Math.min(
          1,
          Math.max(0, (dealSnap.humanFlipProgress - stagger) / (1 - stagger + 0.001))
        );
        const ease = 1 - Math.pow(1 - localU, 3);
        entry.targetY = 0.34 + (entry.baseY - 0.34) * ease;
        entry.targetZ = entry.baseZ + 0.14 * (1 - ease);
        entry.targetRotX = Math.PI / 2 + (-0.36 - Math.PI / 2) * ease;
        entry.mesh.position.x = entry.baseX;
        entry.mesh.position.y = entry.targetY;
        entry.mesh.position.z = entry.targetZ;
        entry.mesh.rotation.x = entry.targetRotX;
      } else {
        entry.targetY = entry.baseY + (isSelected ? 0.44 : isHover ? 0.16 : 0);
        entry.targetZ = entry.baseZ + (isSelected ? -0.18 : isHover ? -0.06 : 0);
        entry.targetRotX = isSelected ? -0.26 : -0.36;

        entry.mesh.position.x += (entry.baseX - entry.mesh.position.x) * lerpFactor;
        entry.mesh.position.y += (entry.targetY - entry.mesh.position.y) * lerpFactor;
        entry.mesh.position.z += (entry.targetZ - entry.mesh.position.z) * lerpFactor;
        entry.mesh.rotation.x += (entry.targetRotX - entry.mesh.rotation.x) * lerpFactor;
      }

      entry.hitMesh.position.x = entry.mesh.position.x;
      entry.hitMesh.position.y = entry.mesh.position.y;
      entry.hitMesh.position.z = entry.mesh.position.z;
      entry.hitMesh.rotation.x = entry.mesh.rotation.x;
    }

    // 推进终局 4 拍胡牌定格 / 点炮牵引飞行 / 错峰推牌亮牌节奏
    const revealSnap = this.director.updateReveal(elapsed);
    if (revealSnap && !revealSnap.isCompleted) {
      for (const r of this.revealEntries) {
        const p = revealSnap.seatRevealProgress[r.seat]!;
        // 点炮/抢杠胡牌张在飞抵前隐藏静态占位，由飞行张接管
        if (r.isWinTile && !r.isSelfDrawWin && revealSnap.winTilePhase !== 'landed') {
          r.holder.visible = false;
          if (r.winRing) r.winRing.visible = false;
          continue;
        }
        r.holder.visible = true;

        let selfDrawLift = 0;
        let extraStandTilt = 0;
        if (r.isWinTile && r.isSelfDrawWin) {
          if (revealSnap.winTilePhase === 'freeze_hover') {
            const ease = 1 - Math.pow(1 - revealSnap.winTileProgress, 3);
            selfDrawLift = 0.62 * ease;
            extraStandTilt = 0.18 * ease;
          } else if (revealSnap.winTilePhase === 'slamming') {
            const u = revealSnap.winTileProgress;
            const slamEase = 1 - u * u;
            selfDrawLift = 0.62 * slamEase;
            extraStandTilt = 0.18 * slamEase;
          }
        }

        if (r.seat === 0) {
          r.holder.position.y =
            r.standY + (r.flatY - r.standY) * p + selfDrawLift;
          r.holder.position.z = r.standZ + (r.flatZ - r.standZ) * p;
          r.holder.rotation.x =
            r.standRotX + (r.flatRotX - r.standRotX) * p + extraStandTilt;
        } else {
          r.holder.position.y =
            r.standY + (r.flatY - r.standY) * p + selfDrawLift;
          r.innerMesh.rotation.x =
            r.standRotX + (r.flatRotX - r.standRotX) * p;
        }
        if (r.winRing) {
          r.winRing.visible = p >= 0.45 || revealSnap.winTilePhase === 'landed';
        }
      }
    }

    // 胡牌底部金环细腻呼吸脉冲
    if (this.activeWinRings.length > 0) {
      const pulse = 1 + Math.sin(elapsed * 4.5) * 0.08;
      this.winRingMat.opacity = 0.72 + Math.sin(elapsed * 4.5) * 0.2;
      for (const ring of this.activeWinRings) {
        if (ring.visible) {
          ring.scale.setScalar(pulse);
        }
      }
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    if (this.unsubscribeAiHuCue) {
      this.unsubscribeAiHuCue();
      this.unsubscribeAiHuCue = null;
    }

    const el = this.renderer.domElement;
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerCancel);

    this.riverHighlightEntries = [];
    this.opponentMeldHighlightEntries = [];
    this.humanMeldHighlightEntries = [];
    this.director.dispose();
    this.compassTexture.dispose();
    this.hitGeo.dispose();
    this.hitMat.dispose();
    this.winRingGeo.dispose();
    this.winRingMat.dispose();
    disposeSharedTileResources();
    this.renderer.dispose();

    if (el.parentElement === this.container) {
      this.container.removeChild(el);
    }
  }
}

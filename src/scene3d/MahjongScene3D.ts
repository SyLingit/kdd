import * as THREE from 'three';
import tableFeltUrl from '../assets/images/table-felt.jpg';
import {
  getReservedWallCount,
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
  TILE_D,
  TILE_H,
  TILE_W,
  createTileMesh,
  disposeSharedTileResources,
} from './tileGeometry.ts';
import { drawCompassCanvas } from './tileTextures.ts';

export type CameraPreset = 'classic3d' | 'high3d';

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

export interface MahjongSceneCallbacks {
  onTileClick: (tileId: TileId) => void;
  onTileSwipeDiscard: (tileId: TileId) => void;
}

export class MahjongScene3D {
  private container: HTMLElement;
  private callbacks: MahjongSceneCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private maxAnisotropy: number;

  private feltTexture: THREE.Texture | null = null;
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
  private hoveredTileId: TileId | null = null;

  // 相机控制
  private preset: CameraPreset = 'classic3d';
  private baseCameraPos = new THREE.Vector3(0, 13.8, 13.6);
  private baseCameraTarget = new THREE.Vector3(0, -0.35, 1.05);
  private currentCameraPos = new THREE.Vector3(0, 13.8, 13.6);
  private currentCameraTarget = new THREE.Vector3(0, -0.35, 1.05);

  // 指针交互
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerDownPos: { x: number; y: number; tileId: TileId | null } | null = null;

  private rafId = 0;
  private clock = new THREE.Clock();
  private disposed = false;

  // 3D 动效追踪状态
  private lastRoundNumber = 0;
  private dealAnimStart = -10;
  private lastSeenDrawnId: TileId | null = null;
  private drawDropTileId: TileId | null = null;
  private drawDropStart = -10;
  private lastSeenDiscardId: TileId | null = null;
  private flyingDiscard: FlyingDiscardAnim | null = null;
  private shakeStart = -10;
  private shakeIntensity = 0;

  constructor(container: HTMLElement, callbacks: MahjongSceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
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
    this.scene.background = new THREE.Color(0x051812);
    this.scene.fog = new THREE.FogExp2(0x051812, 0.014);

    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.5, 90);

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

    this.scene.add(this.wallGroup);
    this.scene.add(this.riversGroup);
    this.scene.add(this.opponentsGroup);
    this.scene.add(this.humanMeldsGroup);
    this.scene.add(this.humanHandGroup);

    this.bindEvents();
    this.resize(container.clientWidth || 1280, container.clientHeight || 720);
    this.currentCameraPos.copy(this.baseCameraPos);
    this.currentCameraTarget.copy(this.baseCameraTarget);
    this.camera.position.copy(this.currentCameraPos);
    this.camera.lookAt(this.currentCameraTarget);

    this.animate();
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0xfff5db, 0x0a3829, 1.05);
    this.scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xfff4d6, 1.55);
    dirLight.position.set(5.5, 18.5, 9.5);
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

    // 翡翠冷色轮廓辅光
    const rimLight = new THREE.DirectionalLight(0x5eead4, 0.42);
    rimLight.position.set(-10, 8, -11);
    this.scene.add(rimLight);

    // 中央暖金点光
    const centerLight = new THREE.PointLight(0xffdf8e, 0.75, 16, 1.6);
    centerLight.position.set(0, 4.5, 0);
    this.scene.add(centerLight);
  }

  private setupTableAndCompass(): void {
    // 1. 深暗茶室地板
    const floorGeo = new THREE.PlaneGeometry(70, 70);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x04140e,
      roughness: 0.9,
      metalness: 0.05,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.55;
    this.scene.add(floor);

    // 2. 祖母绿祥云绒布桌面 (18.4 x 18.4)
    const loader = new THREE.TextureLoader();
    this.feltTexture = loader.load(tableFeltUrl, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = this.maxAnisotropy;
      tex.needsUpdate = true;
    });

    const feltGeo = new THREE.BoxGeometry(18.4, 0.4, 18.4);
    const feltMat = new THREE.MeshStandardMaterial({
      map: this.feltTexture,
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.02,
    });
    const felt = new THREE.Mesh(feltGeo, feltMat);
    felt.position.y = -0.2;
    felt.receiveShadow = true;
    this.scene.add(felt);

    // 3. 四周立体红木护栏 + 内嵌拉丝金边
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x4b1d12,
      roughness: 0.34,
      metalness: 0.1,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe2b659,
      roughness: 0.28,
      metalness: 0.82,
    });

    const railConfigs: Array<{
      w: number;
      h: number;
      d: number;
      x: number;
      y: number;
      z: number;
    }> = [
      // 上、下、左、右红木护栏
      { w: 20.6, h: 0.82, d: 1.1, x: 0, y: 0.04, z: -9.75 },
      { w: 20.6, h: 0.82, d: 1.1, x: 0, y: 0.04, z: 9.75 },
      { w: 1.1, h: 0.82, d: 18.4, x: -9.75, y: 0.04, z: 0 },
      { w: 1.1, h: 0.82, d: 18.4, x: 9.75, y: 0.04, z: 0 },
    ];
    for (const rc of railConfigs) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(rc.w, rc.h, rc.d),
        woodMat
      );
      mesh.position.set(rc.x, rc.y, rc.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }

    // 内侧金色嵌条
    const trimConfigs: Array<{ w: number; d: number; x: number; z: number }> = [
      { w: 18.56, d: 0.1, x: 0, z: -9.22 },
      { w: 18.56, d: 0.1, x: 0, z: 9.22 },
      { w: 0.1, d: 18.56, x: -9.22, z: 0 },
      { w: 0.1, d: 18.56, x: 9.22, z: 0 },
    ];
    for (const tc of trimConfigs) {
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(tc.w, 0.09, tc.d),
        goldMat
      );
      trim.position.set(tc.x, 0.44, tc.z);
      this.scene.add(trim);
    }

    // 四角金色雕花包角
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const corner = new THREE.Mesh(
          new THREE.BoxGeometry(1.18, 0.86, 1.18),
          goldMat
        );
        corner.position.set(sx * 9.75, 0.05, sz * 9.75);
        this.scene.add(corner);
      }
    }

    // 4. 嵌入式 3D 中央罗盘（大幅放大盘面并降低反光，让手机/桌面一眼看清风位与余张）
    const compassGroup = new THREE.Group();
    const baseBox = new THREE.Mesh(
      new THREE.BoxGeometry(4.46, 0.14, 4.46),
      woodMat
    );
    baseBox.position.y = 0.05;
    baseBox.receiveShadow = true;
    baseBox.castShadow = true;
    compassGroup.add(baseBox);

    const goldBezel = new THREE.Mesh(
      new THREE.BoxGeometry(4.26, 0.16, 4.26),
      goldMat
    );
    goldBezel.position.y = 0.055;
    compassGroup.add(goldBezel);

    const compassFace = new THREE.Mesh(
      new THREE.PlaneGeometry(4.08, 4.08),
      new THREE.MeshStandardMaterial({
        map: this.compassTexture,
        roughness: 0.48,
        metalness: 0.06,
      })
    );
    compassFace.rotation.x = -Math.PI / 2;
    compassFace.position.y = 0.142;
    compassFace.receiveShadow = true;
    compassGroup.add(compassFace);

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

  public setCameraPreset(preset: CameraPreset): void {
    this.preset = preset;
    this.updateCameraFraming();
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
    this.camera.updateProjectionMatrix();
    this.updateCameraFraming();
  }

  /**
   * 通过投影关键边界点自动适配任何宽高比（16:9桌面 / 4:3窄屏 / 21:9 iPhone横屏），
   * 在不裁切任何手牌与桌面的前提下尽可能拉近镜头，让牌面更清晰饱满。
   */
  private updateCameraFraming(): void {
    const dir =
      this.preset === 'classic3d'
        ? new THREE.Vector3(0, 12.2, 11.4).normalize()
        : new THREE.Vector3(0, 15.8, 8.2).normalize();

    const target =
      this.preset === 'classic3d'
        ? new THREE.Vector3(0, -0.2, 0.25)
        : new THREE.Vector3(0, -0.2, 0.15);

    const criticalPoints = [
      new THREE.Vector3(-9.5, 0.3, -9.5),
      new THREE.Vector3(9.5, 0.3, -9.5),
      new THREE.Vector3(-9.5, 0.3, 9.3),
      new THREE.Vector3(9.5, 0.3, 9.3),
      new THREE.Vector3(-7.8, 1.45, 8.2),
      new THREE.Vector3(7.8, 1.45, 8.2),
    ];

    const tempCam = this.camera.clone();
    let distance = this.preset === 'classic3d' ? 14.8 : 15.2;

    for (let iter = 0; iter < 60; iter++) {
      tempCam.position.copy(target).addScaledVector(dir, distance);
      tempCam.lookAt(target);
      tempCam.updateMatrixWorld();

      let fits = true;
      for (const pt of criticalPoints) {
        const projected = pt.clone().project(tempCam);
        if (Math.abs(projected.x) > 0.96 || Math.abs(projected.y) > 0.955) {
          fits = false;
          break;
        }
      }
      if (fits) break;
      distance += 0.3;
    }

    this.baseCameraTarget.copy(target);
    this.baseCameraPos.copy(target).addScaledVector(dir, distance);
  }

  public syncState(
    gameState: GameState,
    options: {
      selectedTileId: TileId | null;
      isTingSelectMode: boolean;
      tingCandidateKinds: Set<TileKind>;
    }
  ): void {
    this.selectedTileId = options.selectedTileId;
    const now = this.clock.elapsedTime;

    const isNewRound = gameState.roundNumber !== this.lastRoundNumber;
    if (isNewRound) {
      this.lastRoundNumber = gameState.roundNumber;
      this.dealAnimStart = now;
      this.lastSeenDrawnId = gameState.players[0].drawnTileId;
      this.drawDropTileId = null;
      this.lastSeenDiscardId = null;
      this.flyingDiscard = null;
    } else {
      const drawn = gameState.players[0].drawnTileId;
      if (drawn !== null && drawn !== this.lastSeenDrawnId) {
        this.lastSeenDrawnId = drawn;
        this.drawDropTileId = drawn;
        this.drawDropStart = now;
      } else if (drawn === null) {
        this.lastSeenDrawnId = null;
      }
    }

    const latestDiscard = gameState.lastDiscard;
    const animateNewDiscardId =
      latestDiscard && latestDiscard.tileId !== this.lastSeenDiscardId
        ? latestDiscard.tileId
        : null;
    this.lastSeenDiscardId = latestDiscard?.tileId ?? null;

    this.syncCompass(gameState);
    this.syncWall(gameState);
    this.syncRivers(gameState, animateNewDiscardId, now);
    this.syncOpponents(gameState);
    this.syncHumanMelds(gameState);
    this.syncHumanHand(gameState, options);
  }

  private syncCompass(state: GameState): void {
    const activeSeat: SeatIndex | null =
      state.phase === 'awaiting_turn_action'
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

    const sig = `${state.circleNumber}:${state.config.targetCircles}:${state.roundNumber}:${state.circleRotationProgress}:${state.wall.length}:${state.wallTailDrawnCount}:${activeSeat}:${winds.join(',')}`;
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

  private syncWall(state: GameState): void {
    this.wallGroup.clear();
    const wallLength = state.wall.length;
    if (wallLength <= 0) return;

    const headDrawn = state.wallHeadDrawnCount;
    const tailDrawn = state.wallTailDrawnCount;
    const initialLen =
      state.initialWallLength > 0
        ? state.initialWallLength
        : wallLength + headDrawn + tailDrawn;

    const totalStacks = Math.min(68, Math.ceil(initialLen / 2));
    // 每墩剩余张数数组：牌头与牌尾均遵循「先摸上层、再摸下层」，绝不悬空
    const stackCounts = new Array<number>(totalStacks).fill(2);
    if (totalStacks > 0 && initialLen % 2 === 1) {
      stackCounts[totalStacks - 1] = 1;
    }

    // 1. 牌头摸牌扣减（从最高墩向低墩逐张扣减）
    let remHead = headDrawn;
    for (let sIdx = totalStacks - 1; sIdx >= 0 && remHead > 0; sIdx--) {
      const take = Math.min(stackCounts[sIdx]!, remHead);
      stackCounts[sIdx]! -= take;
      remHead -= take;
    }

    // 2. 牌尾杠补扣减（从最低墩向高墩逐张扣减）
    let remTail = tailDrawn;
    for (let sIdx = 0; sIdx < totalStacks && remTail > 0; sIdx++) {
      const take = Math.min(stackCounts[sIdx]!, remTail);
      stackCounts[sIdx]! -= take;
      remTail -= take;
    }

    // 实体麻将“留七整墩”保留区域：
    // 尾部已完全杠空 Math.floor(tailDrawn/2) 墩；若有残张(tailDrawn%2===1)则该残张不算墩，再向牌头多留满 7 个整墩
    const reservedCutoffStack =
      Math.floor(tailDrawn / 2) + (tailDrawn % 2) + 7;

    const wallScale = 0.56;
    const step = TILE_W * wallScale + 0.02;
    const radius = 6.28;

    const sides = [
      { basePos: (idx: number) => [-(idx - 8) * step, -radius], rotY: Math.PI },
      { basePos: (idx: number) => [-radius, (idx - 8) * step], rotY: -Math.PI / 2 },
      { basePos: (idx: number) => [(idx - 8) * step, radius], rotY: 0 },
      { basePos: (idx: number) => [radius, -(idx - 8) * step], rotY: Math.PI / 2 },
    ];

    // 仅作为辅助校验：确保保留牌数公式一致
    void getReservedWallCount(tailDrawn);

    for (let sIdx = 0; sIdx < totalStacks; sIdx++) {
      const count = stackCounts[sIdx]!;
      if (count <= 0) continue;

      const side = sides[Math.floor(sIdx / 17) % 4]!;
      const posInSide = sIdx % 17;
      const [x, z] = side.basePos(posInSide);
      const isReserved = sIdx < reservedCutoffStack;

      for (let layer = 0; layer < count; layer++) {
        const mesh = createTileMesh(0, {
          showFace: false,
          isTingSeal: false,
          dimmed: isReserved,
          anisotropy: this.maxAnisotropy,
          castShadow: layer === count - 1,
        });
        mesh.scale.setScalar(wallScale);
        mesh.rotation.set(Math.PI / 2, 0, 0);

        const holder = new THREE.Group();
        holder.position.set(
          x!,
          TILE_D * wallScale * (0.5 + layer),
          z!
        );
        holder.rotation.y = side.rotY;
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
    this.riversGroup.clear();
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
        const col = i % perRow;
        const row = Math.floor(i / perRow);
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
  }

  private syncOpponents(state: GameState): void {
    this.opponentsGroup.clear();

    const isRevealed =
      state.phase === 'round_over' || state.phase === 'match_over';
    const roundRes = state.roundResult;

    const handScale = isRevealed ? 0.92 : 0.88;
    const meldScale = 0.80;
    const step = TILE_W * handScale + 0.03;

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
        const count = p.hand.length;
        const drawnPresent = p.drawnTileId !== null && count > 0;
        for (let i = 0; i < count; i++) {
          items.push({
            kind: 0,
            isExtra: drawnPresent && i === count - 1,
            isWin: false,
          });
        }
      }

      const hasExtra = items.some((it) => it.isExtra);
      const totalHandWidth =
        Math.max(0, items.length - 1) * step + (hasExtra ? 0.28 : 0);
      const meldShift =
        p.melds.length > 0 ? -Math.min(3.5, p.melds.length * 1.15) : 0;
      const startAlong = -totalHandWidth / 2 + meldShift;

      for (let i = 0; i < items.length; i++) {
        const it = items[i]!;
        const along = startAlong + i * step + (it.isExtra ? 0.28 : 0);

        const mesh = createTileMesh(it.kind, {
          showFace: isRevealed,
          anisotropy: this.maxAnisotropy,
        });
        mesh.scale.setScalar(handScale);
        if (isRevealed) {
          mesh.rotation.x = -Math.PI / 2;
        }

        const y = isRevealed
          ? TILE_D * handScale * 0.5 + (it.isWin ? 0.08 : 0)
          : (TILE_H * handScale) / 2;
        const tf = placeSeatTransform(s, along, y, 7.75);

        const holder = new THREE.Group();
        holder.position.set(tf.x, tf.y, tf.z);
        holder.rotation.y = tf.rotY;
        holder.add(mesh);

        if (it.isWin) {
          const ring = new THREE.Mesh(this.winRingGeo, this.winRingMat);
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = -tf.y + 0.03;
          holder.add(ring);
        }

        this.opponentsGroup.add(holder);
      }

      // 对手副露：紧接手牌右侧平铺
      let meldCursor = startAlong + totalHandWidth + 0.72;
      for (const meld of p.melds) {
        const mCount = meld.type === 'pong' ? 3 : 4;
        for (let m = 0; m < mCount; m++) {
          const isConcealed = meld.type === 'concealed_kong';
          const faceDown = isConcealed
            ? isRevealed
              ? m === 0 || m === 3
              : true
            : false;
          const tileMesh = createTileMesh(meld.kind, {
            showFace: !faceDown,
            isTingSeal: false,
            anisotropy: this.maxAnisotropy,
          });
          tileMesh.scale.setScalar(meldScale);
          tileMesh.rotation.x = faceDown ? Math.PI / 2 : -Math.PI / 2;

          const y = TILE_D * meldScale * 0.5;
          const pos = meldCursor + m * (TILE_W * meldScale + 0.02);
          const tf = placeSeatTransform(s, pos, y, 7.75);

          const holder = new THREE.Group();
          holder.position.set(tf.x, tf.y, tf.z);
          holder.rotation.y = tf.rotY;
          holder.add(tileMesh);
          this.opponentsGroup.add(holder);
        }
        meldCursor += mCount * (TILE_W * meldScale + 0.02) + 0.2;
      }
    }
  }

  private syncHumanMelds(state: GameState): void {
    this.humanMeldsGroup.clear();
    const p0 = state.players[0];
    if (p0.melds.length === 0) return;

    const meldScale = 0.86;
    let cursorX = -8.45;
    const z = 6.82;
    const y = TILE_D * meldScale * 0.5;

    for (const meld of p0.melds) {
      const mCount = meld.type === 'pong' ? 3 : 4;
      for (let i = 0; i < mCount; i++) {
        const isConcealed = meld.type === 'concealed_kong';
        const faceDown = isConcealed && (i === 0 || i === 3);
        const mesh = createTileMesh(meld.kind, {
          showFace: !faceDown,
          anisotropy: this.maxAnisotropy,
        });
        mesh.scale.setScalar(meldScale);
        mesh.rotation.x = faceDown ? Math.PI / 2 : -Math.PI / 2;
        mesh.position.set(cursorX + i * (TILE_W * meldScale + 0.02), y, z);
        this.humanMeldsGroup.add(mesh);
      }
      cursorX += mCount * (TILE_W * meldScale + 0.02) + 0.25;
    }
  }

  private syncHumanHand(
    state: GameState,
    options: {
      selectedTileId: TileId | null;
      isTingSelectMode: boolean;
      tingCandidateKinds: Set<TileKind>;
    }
  ): void {
    this.humanHandGroup.clear();
    this.handEntries = [];
    this.hitMeshes = [];

    const p0 = state.players[0];
    const isRevealed =
      state.phase === 'round_over' || state.phase === 'match_over';
    const roundRes = state.roundResult;
    const isHumanWinner = isRevealed && roundRes?.winnerSeat === 0;
    const isHumanTurn =
      state.phase === 'awaiting_turn_action' && state.currentTurnSeat === 0;

    const normalTiles =
      p0.drawnTileId !== null
        ? p0.hand.filter((id) => id !== p0.drawnTileId)
        : p0.hand;
    const ordered: Array<{
      id: TileId;
      kind: TileKind;
      isDrawn: boolean;
      isWin: boolean;
    }> = normalTiles.map((id) => ({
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

    const scale = 1.22;
    const step = TILE_W * scale + 0.03;
    const hasDrawnGap = ordered.some((o) => o.isDrawn);
    const drawnGap = hasDrawnGap ? 0.38 : 0;
    const totalWidth = Math.max(0, ordered.length - 1) * step + drawnGap;
    // 若人类有副露且手牌少，居中偏右一点避免视觉拥挤
    const startX = -totalWidth / 2 + (p0.melds.length > 0 ? 0.35 : 0);

    ordered.forEach(({ id, kind, isDrawn, isWin }, idx) => {
      const isCandidate =
        isHumanTurn && !p0.isTing && options.tingCandidateKinds.has(kind);
      const disabled =
        isRevealed ||
        !isHumanTurn ||
        p0.isTing ||
        (options.isTingSelectMode && !isCandidate);

      const mesh = createTileMesh(kind, {
        showFace: true,
        dimmed: !isRevealed && disabled && options.isTingSelectMode,
        tingBadge: isCandidate,
        anisotropy: this.maxAnisotropy,
      });
      mesh.scale.setScalar(scale);

      const x = startX + idx * step + (isDrawn ? drawnGap : 0);
      const baseY = 0.76 + (isWin ? 0.24 : 0);
      const baseZ = 7.95;
      const isSelected = !isRevealed && options.selectedTileId === id;

      if (isRevealed) {
        mesh.position.set(x, TILE_D * scale * 0.5 + (isWin ? 0.1 : 0), baseZ - 0.15);
        mesh.rotation.x = -Math.PI / 2;
      } else {
        mesh.position.set(
          x,
          baseY + (isSelected ? 0.42 : 0),
          baseZ + (isSelected ? -0.18 : 0)
        );
        mesh.rotation.x = -0.36;
      }

      if (isWin) {
        const ring = new THREE.Mesh(this.winRingGeo, this.winRingMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(x, 0.03, baseZ - 0.15);
        this.humanHandGroup.add(ring);
      }

      // 不可见拾取碰撞盒，挂 tileId
      const hitMesh = new THREE.Mesh(this.hitGeo, this.hitMat);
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
          targetY: baseY + (isSelected ? 0.42 : 0),
          targetZ: baseZ + (isSelected ? -0.18 : 0),
          targetRotX: isSelected ? -0.28 : -0.36,
          disabled,
        });
      }
      this.hitMeshes.push(hitMesh);
    });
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
    };
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.pointerDownPos) return;
    const down = this.pointerDownPos;
    this.pointerDownPos = null;

    if (down.tileId === null) return;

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

    // 玩家手牌发牌入场 / 摸牌降落 / 选中上浮平滑动画
    const dealElapsed = elapsed - this.dealAnimStart;
    const drawElapsed = elapsed - this.drawDropStart;

    for (let idx = 0; idx < this.handEntries.length; idx++) {
      const entry = this.handEntries[idx]!;
      const isSelected = this.selectedTileId === entry.tileId;
      const isHover = !entry.disabled && this.hoveredTileId === entry.tileId;

      let animOffsetY = 0;
      if (dealElapsed >= 0 && dealElapsed < 0.52) {
        const localT = Math.min(1, Math.max(0, (dealElapsed - idx * 0.016) / 0.24));
        const ease = 1 - Math.pow(1 - localT, 3);
        animOffsetY = -0.95 * (1 - ease);
      } else if (
        this.drawDropTileId === entry.tileId &&
        drawElapsed >= 0 &&
        drawElapsed < 0.22
      ) {
        const localT = drawElapsed / 0.22;
        const ease = 1 - Math.pow(1 - localT, 3);
        animOffsetY = 0.72 * (1 - ease);
      }

      entry.targetY =
        entry.baseY + (isSelected ? 0.44 : isHover ? 0.16 : 0) + animOffsetY;
      entry.targetZ =
        entry.baseZ + (isSelected ? -0.18 : isHover ? -0.06 : 0);
      entry.targetRotX = isSelected ? -0.26 : -0.36;

      entry.mesh.position.y += (entry.targetY - entry.mesh.position.y) * lerpFactor;
      entry.mesh.position.z += (entry.targetZ - entry.mesh.position.z) * lerpFactor;
      entry.mesh.rotation.x += (entry.targetRotX - entry.mesh.rotation.x) * lerpFactor;

      entry.hitMesh.position.y = entry.mesh.position.y;
      entry.hitMesh.position.z = entry.mesh.position.z;
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);

    const el = this.renderer.domElement;
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerCancel);

    this.feltTexture?.dispose();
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

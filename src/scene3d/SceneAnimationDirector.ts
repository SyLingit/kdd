import * as THREE from 'three';
import type { GameState, SeatIndex, TileKind } from '../engine/types.ts';
import { tileKindOf } from '../engine/tiles.ts';
import { TILE_H, TILE_W, createTileMesh } from './tileGeometry.ts';
import {
  type HuRevealConfig,
  type HuRevealSnapshot,
  evaluateHuReveal,
} from './huRevealMath.ts';
import {
  WALL_RING_STACKS,
  type DiceOpeningResult,
  getWallTileWorldPos,
} from './wallRingMath.ts';

export type PlaySpeedKey = 'slow' | 'normal' | 'fast';

export interface DealContext {
  roundKey: number;
  dealerSeat: SeatIndex;
  d1: number;
  d2: number;
  skipAnimation: boolean;
}

const SPEED_TIME_SCALE: Record<PlaySpeedKey, number> = {
  fast: 0.72,
  normal: 1.0,
  slow: 1.25,
};

const DIE_SIZE = 0.30;
const DICE_WELL_BOTTOM_Y = -0.38;
const DICE_BASE_Y = DICE_WELL_BOTTOM_Y + DIE_SIZE / 2;

// BoxGeometry 材质顺序: 0:+X(3), 1:-X(4), 2:+Y(1), 3:-Y(6), 4:+Z(2), 5:-Z(5)
const DICE_FACE_VALUES = [3, 4, 1, 6, 2, 5] as const;

// 使点数 v 严格朝上 (+Y) 的欧拉角
const DICE_TOP_EULER: Record<number, [number, number, number]> = {
  1: [0, 0, 0],
  2: [-Math.PI / 2, 0, 0],
  3: [0, 0, Math.PI / 2],
  4: [0, 0, -Math.PI / 2],
  5: [Math.PI / 2, 0, 0],
  6: [Math.PI, 0, 0],
};

function createDiceFaceTexture(value: number): THREE.CanvasTexture {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  // 温润象牙瓷白底色
  const bg = ctx.createRadialGradient(S * 0.42, S * 0.36, 16, S / 2, S / 2, S * 0.72);
  bg.addColorStop(0, '#fffdf8');
  bg.addColorStop(0.75, '#f4ebd6');
  bg.addColorStop(1, '#dfd2b5');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  // 极细倒角高光框
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, S - 10, S - 10);
  ctx.strokeStyle = 'rgba(130, 108, 72, 0.25)';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, S - 24, S - 24);

  const isRed = value === 1 || value === 4;
  const pipColor = isRed ? '#c81e1e' : '#17233b';
  const pipRadius = value === 1 ? 44 : 28;

  const coords: Record<number, Array<[number, number]>> = {
    1: [[0.5, 0.5]],
    2: [
      [0.28, 0.28],
      [0.72, 0.72],
    ],
    3: [
      [0.26, 0.26],
      [0.5, 0.5],
      [0.74, 0.74],
    ],
    4: [
      [0.28, 0.28],
      [0.72, 0.28],
      [0.28, 0.72],
      [0.72, 0.72],
    ],
    5: [
      [0.27, 0.27],
      [0.73, 0.27],
      [0.5, 0.5],
      [0.27, 0.73],
      [0.73, 0.73],
    ],
    6: [
      [0.28, 0.23],
      [0.72, 0.23],
      [0.28, 0.5],
      [0.72, 0.5],
      [0.28, 0.77],
      [0.72, 0.77],
    ],
  };

  for (const [nx, ny] of coords[value] ?? []) {
    const cx = nx * S;
    const cy = ny * S;
    // 内凹阴影
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    ctx.beginPath();
    ctx.arc(cx, cy + 2, pipRadius + 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pipColor;
    ctx.beginPath();
    ctx.arc(cx, cy, pipRadius, 0, Math.PI * 2);
    ctx.fill();

    // 釉面微高光
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.beginPath();
    ctx.arc(cx - pipRadius * 0.25, cy - pipRadius * 0.25, pipRadius * 0.32, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

interface DealBatchStep {
  beatIndex: number;
  seat: SeatIndex;
  count: 4 | 2 | 1;
  startHeadOffset: number;
  startTime: number; // 基础时间（未乘倍速系数）
  duration: number;
  triggered: boolean;
  landed: boolean;
}

interface FlyingTileAnim {
  holder: THREE.Group;
  innerMesh: THREE.Group;
  startPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  startRotX: number;
  targetRotX: number;
  startScale: number;
  targetScale: number;
  arcHeight: number;
  startTime: number;
  duration: number;
  seat: SeatIndex;
  isDealBatch: boolean;
}

export interface DealingFrameSnapshot {
  isActive: boolean;
  /** 发牌期间当前已从牌头扣减的张数（0..53） */
  headTaken: number;
  /** 罗盘当前应高亮的座位（掷骰与定门期间高亮开门方位，否则 null） */
  compassHighlightSeat: SeatIndex | null;
  /** 发牌期间各家已“落位”的牌数 */
  settledCounts: [number, number, number, number];
  /** 人类玩家当前处于“边抓边翻面乱序态”还是“已理顺排序态” */
  humanPhase: 'dealing_unsorted' | 'flip_down' | 'flip_up' | 'done';
  /** 人类扣倒/立起进度（0..1） */
  humanFlipProgress: number;
}

export interface DirectorCallbacks {
  onDiceRoll: (speed: PlaySpeedKey, progress: number) => void;
  onDiceStop: () => void;
  onDealBatchTake: (seat: SeatIndex, count: number) => void;
  onDealSortStart: () => void;
  onDealComplete: () => void;
  onRevealVignetteChange?: (active: boolean) => void;
  onRevealWinSlam?: () => void;
  onRevealComplete?: () => void;
}

/**
 * 3D 动效导演模块：
 * 1) 中央电动骰盘双骰翻滚与静置；
 * 2) 开局 136 满墙 4-4-4-1（庄跳抓2）抓牌飞入 + 玩家扣倒理顺立起；
 * 3) 日常回合从牌头/牌尾真实 3D 坐标飞入手牌；
 * 4) 终局 4 拍胡牌定格 / 点炮牵引飞行 / 错峰推牌亮牌节奏。
 */
export class SceneAnimationDirector {
  public readonly diceGroup = new THREE.Group();
  public readonly flyingGroup = new THREE.Group();
  public readonly revealGroup = new THREE.Group();

  private dieGeo: THREE.BoxGeometry;
  private dieMaterials: THREE.MeshStandardMaterial[] = [];
  private dieTextures: THREE.CanvasTexture[] = [];
  private diceHolders: [THREE.Group, THREE.Group];
  private diceMeshes: [THREE.Mesh, THREE.Mesh];

  private speedKey: PlaySpeedKey = 'normal';
  private maxAnisotropy: number;
  private callbacks: DirectorCallbacks;

  // 开局抓牌状态
  private dealingActive = false;
  private dealStartElapsed = 0;
  private rollingSpeed: PlaySpeedKey | null = null;
  private dealOpening: DiceOpeningResult | null = null;
  private dealSteps: DealBatchStep[] = [];
  private dealHumanKinds: TileKind[] = [];
  private dealSortFired = false;
  private settledCounts: [number, number, number, number] = [0, 0, 0, 0];
  private headTaken = 0;
  private diceLandedPos: [THREE.Vector3, THREE.Vector3] = [
    new THREE.Vector3(-0.34, 0.24, 0.14),
    new THREE.Vector3(0.36, 0.24, -0.14),
  ];
  private diceFinalYaw: [number, number] = [0.28, -0.46];
  private lastDiceValues: [number, number] = [1, 1];

  // 飞行中的 3D 麻将牌（发牌飞抓 + 日常摸牌/杠补）
  private flyingTiles: FlyingTileAnim[] = [];

  // 终局 4 拍胡牌定格与推牌演出状态
  private revealActive = false;
  private revealHolding = false;
  private revealHoldStartedAt = 0;
  private revealConfig: HuRevealConfig | null = null;
  private revealStartElapsed = 0;
  private revealLastVignette = false;
  private revealWinSlamFired = false;
  private revealWinHolder: THREE.Group | null = null;
  private revealWinMesh: THREE.Group | null = null;
  private revealWinTrail: THREE.Line | null = null;
  private revealWinStartPos = new THREE.Vector3();
  private revealWinTargetPos = new THREE.Vector3();
  private revealWinTargetScale = 0.92;
  private revealWinTargetRotY = 0;
  private revealWinRing: THREE.Mesh | null = null;
  private revealRingGeo = new THREE.RingGeometry(0.42, 0.58, 32);
  private revealRingMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
  });
  private revealTrailMat = new THREE.LineBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.72,
  });

  constructor(maxAnisotropy: number, callbacks: DirectorCallbacks) {
    this.maxAnisotropy = maxAnisotropy;
    this.callbacks = callbacks;

    this.dieGeo = new THREE.BoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE);
    for (const v of DICE_FACE_VALUES) {
      const tex = createDiceFaceTexture(v);
      this.dieTextures.push(tex);
      this.dieMaterials.push(
        new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.22,
          metalness: 0.04,
        })
      );
    }

    const holder0 = new THREE.Group();
    const mesh0 = new THREE.Mesh(this.dieGeo, this.dieMaterials);
    mesh0.castShadow = true;
    mesh0.receiveShadow = true;
    holder0.add(mesh0);

    const holder1 = new THREE.Group();
    const mesh1 = new THREE.Mesh(this.dieGeo, this.dieMaterials);
    mesh1.castShadow = true;
    mesh1.receiveShadow = true;
    holder1.add(mesh1);

    this.diceHolders = [holder0, holder1];
    this.diceMeshes = [mesh0, mesh1];
    this.diceGroup.add(holder0, holder1);
    this.diceGroup.visible = false;
  }

  public setSpeed(speed: PlaySpeedKey, nowElapsed: number): void {
    if (speed === this.speedKey) return;
    if (this.dealingActive) {
      // 保留当前开局进度，切速只影响此后的时间，避免倒退重播或跳过落骰。
      const progress = (nowElapsed - this.dealStartElapsed) / SPEED_TIME_SCALE[this.speedKey];
      this.dealStartElapsed = nowElapsed - progress * SPEED_TIME_SCALE[speed];
    }
    this.speedKey = speed;
  }

  private stopDiceRoll(): void {
    if (!this.rollingSpeed) return;
    this.rollingSpeed = null;
    this.callbacks.onDiceStop();
  }

  public isDealing(): boolean {
    return this.dealingActive;
  }

  public getOpening(): DiceOpeningResult | null {
    return this.dealOpening;
  }

  /**
   * 立即静置双骰到目标点数（用于读档跳过开局动画或跳过抓牌）
   */
  public settleDice(opening: DiceOpeningResult): void {
    this.dealOpening = opening;
    this.lastDiceValues = [opening.d1, opening.d2];
    this.diceGroup.visible = true;
    for (let i = 0; i < 2; i++) {
      const val = i === 0 ? opening.d1 : opening.d2;
      const [rx, ry, rz] = DICE_TOP_EULER[val] ?? [0, 0, 0];
      const holder = this.diceHolders[i]!;
      const mesh = this.diceMeshes[i]!;
      holder.position.set(
        this.diceLandedPos[i]!.x,
        DICE_BASE_Y,
        this.diceLandedPos[i]!.z
      );
      holder.rotation.set(0, this.diceFinalYaw[i]!, 0);
      mesh.rotation.set(rx, ry, rz);
    }
  }

  /**
   * 启动开局 16 拍抓牌与掷骰定门时间轴
   */
  public startDealing(
    opening: DiceOpeningResult,
    gameState: GameState,
    humanUnsortedKinds: TileKind[],
    nowElapsed: number
  ): void {
    this.stopDiceRoll();
    this.clearFlyingTiles();
    this.dealOpening = opening;
    this.lastDiceValues = [opening.d1, opening.d2];
    this.dealingActive = true;
    this.dealStartElapsed = nowElapsed;
    this.dealSortFired = false;
    this.settledCounts = [0, 0, 0, 0];
    this.headTaken = 0;
    this.dealHumanKinds = [...humanUnsortedKinds];
    this.diceGroup.visible = true;

    // 计算略微随机化但严格落在透明玻璃骰盘内的停落坐标
    const seed = opening.d1 * 7 + opening.d2 * 13 + gameState.roundNumber * 5;
    const angle0 = ((seed % 360) * Math.PI) / 180;
    const r0 = 0.31 + ((seed % 7) * 0.012);
    const angle1 = angle0 + Math.PI * (0.85 + ((seed % 7) * 0.05));
    const r1 = 0.33 + (((seed + 3) % 6) * 0.012);
    this.diceLandedPos = [
      new THREE.Vector3(Math.cos(angle0) * r0, DICE_BASE_Y, Math.sin(angle0) * r0),
      new THREE.Vector3(Math.cos(angle1) * r1, DICE_BASE_Y, Math.sin(angle1) * r1),
    ];
    this.diceFinalYaw = [((seed % 19) - 9) * 0.08, (((seed + 5) % 19) - 9) * 0.09];

    // 生成 16 拍逆时针抓牌步骤（放慢节拍让“4-4-4-1/2”逐墩飞抓清晰爽快）
    const steps: DealBatchStep[] = [];
    let offset = 0;
    let t = 1.05; // 0..0.15满墙亮相，0.15..0.90掷骰，0.90..1.05定门
    let beat = 0;

    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 4; i++) {
        const seat = ((opening.dealerSeat + i) % 4) as SeatIndex;
        steps.push({
          beatIndex: beat++,
          seat,
          count: 4,
          startHeadOffset: offset,
          startTime: t,
          duration: 0.30,
          triggered: false,
          landed: false,
        });
        offset += 4;
        t += 0.15;
      }
    }

    // 第 4 轮：庄家跳抓 2 张，其余三家逆时针各抓 1 张
    for (let i = 0; i < 4; i++) {
      const seat = ((opening.dealerSeat + i) % 4) as SeatIndex;
      const count: 2 | 1 = i === 0 ? 2 : 1;
      steps.push({
        beatIndex: beat++,
        seat,
        count,
        startHeadOffset: offset,
        startTime: t,
        duration: 0.28,
        triggered: false,
        landed: false,
      });
      offset += count;
      t += 0.135;
    }

    this.dealSteps = steps;
  }

  public skipDealing(): void {
    if (!this.dealingActive) return;
    this.stopDiceRoll();
    this.dealingActive = false;
    this.clearFlyingTiles();
    this.headTaken = 53;
    if (this.dealOpening) {
      this.settleDice(this.dealOpening);
    }
    this.callbacks.onDealComplete();
  }

  /**
   * 回合中触发 1 张牌从牌头/牌尾飞向玩家手牌最右侧
   */
  public spawnDrawFlight(
    seat: SeatIndex,
    sourceRingIdx: number,
    sourceLayer: 0 | 1,
    targetPos: THREE.Vector3,
    kind: TileKind,
    nowElapsed: number
  ): void {
    const startRaw = getWallTileWorldPos(sourceRingIdx, sourceLayer, 0.56);
    const showFace = seat === 0;
    const mesh = createTileMesh(kind, {
      showFace,
      anisotropy: this.maxAnisotropy,
      castShadow: true,
    });
    const startScale = 0.56;
    const targetScale = seat === 0 ? 1.2 : 0.88;
    const startRotX = Math.PI / 2;
    const targetRotX = seat === 0 ? -0.36 : 0;

    mesh.scale.setScalar(startScale);
    mesh.rotation.x = startRotX;

    const holder = new THREE.Group();
    holder.position.set(startRaw.x, startRaw.y, startRaw.z);
    holder.rotation.y = startRaw.rotY;
    holder.add(mesh);
    this.flyingGroup.add(holder);

    this.flyingTiles.push({
      holder,
      innerMesh: mesh,
      startPos: holder.position.clone(),
      targetPos: targetPos.clone(),
      startRotX,
      targetRotX,
      startScale,
      targetScale,
      arcHeight: 1.45,
      startTime: nowElapsed,
      duration: 0.2 * SPEED_TIME_SCALE[this.speedKey],
      seat,
      isDealBatch: false,
    });
  }

  /**
   * 返回玩家座位抓牌飞落的目标槽位（供开局 4-4-4-1/2 飞行使用）
   */
  private getSeatDealTarget(seat: SeatIndex, slotIdx: number): {
    pos: THREE.Vector3;
    rotY: number;
    rotX: number;
    scale: number;
  } {
    const isDealerSeat = this.dealOpening?.dealerSeat === seat;
    const totalCount = isDealerSeat ? 14 : 13;
    const isDrawnSlot = isDealerSeat && slotIdx === 13;

    if (seat === 0) {
      const scale = 1.2;
      const step = TILE_W * scale + 0.03;
      const drawnGap = isDealerSeat ? 0.38 : 0;
      const totalWidth = (totalCount - 1) * step + drawnGap;
      const startX = -totalWidth / 2;
      const x = startX + slotIdx * step + (isDrawnSlot ? drawnGap : 0);
      return {
        pos: new THREE.Vector3(x, 0.74, 7.85),
        rotY: 0,
        rotX: -0.36,
        scale,
      };
    }

    const scale = 0.88;
    const step = TILE_W * scale + 0.03;
    const drawnGap = isDealerSeat ? 0.28 : 0;
    const totalWidth = (totalCount - 1) * step + drawnGap;
    const along = -totalWidth / 2 + slotIdx * step + (isDrawnSlot ? drawnGap : 0);
    const y = (TILE_H * scale) / 2;
    const dist = 7.75;
    if (seat === 2) {
      return { pos: new THREE.Vector3(-along, y, -dist), rotY: Math.PI, rotX: 0, scale };
    }
    if (seat === 1) {
      return { pos: new THREE.Vector3(dist, y, -along), rotY: Math.PI / 2, rotX: 0, scale };
    }
    return { pos: new THREE.Vector3(-dist, y, along), rotY: -Math.PI / 2, rotX: 0, scale };
  }

  private spawnDealBatch(step: DealBatchStep, nowElapsed: number): void {
    if (!this.dealOpening) return;
    const scaleTime = SPEED_TIME_SCALE[this.speedKey];
    const startSlot = this.settledCounts[step.seat]!;

    for (let i = 0; i < step.count; i++) {
      const globalOffset = step.startHeadOffset + i;
      const ringIdx =
        (this.dealOpening.headStartRingIdx + Math.floor(globalOffset / 2)) %
        WALL_RING_STACKS;
      const layer: 0 | 1 = globalOffset % 2 === 0 ? 1 : 0;
      const src = getWallTileWorldPos(ringIdx, layer, 0.56);
      const slotIdx = startSlot + i;
      const dst = this.getSeatDealTarget(step.seat, slotIdx);
      const showFace = step.seat === 0;
      const kind =
        step.seat === 0 ? (this.dealHumanKinds[slotIdx] ?? 0) : 0;

      const mesh = createTileMesh(kind, {
        showFace,
        anisotropy: this.maxAnisotropy,
        castShadow: true,
      });
      const startScale = 0.56;
      const startRotX = Math.PI / 2;
      mesh.scale.setScalar(startScale);
      mesh.rotation.x = startRotX;

      const holder = new THREE.Group();
      holder.position.set(src.x, src.y, src.z);
      holder.rotation.y = src.rotY;
      holder.add(mesh);
      this.flyingGroup.add(holder);

      this.flyingTiles.push({
        holder,
        innerMesh: mesh,
        startPos: holder.position.clone(),
        targetPos: dst.pos,
        startRotX,
        targetRotX: dst.rotX,
        startScale,
        targetScale: dst.scale,
        arcHeight: 1.5 + i * 0.08,
        startTime: nowElapsed + i * 0.014 * scaleTime,
        duration: step.duration * scaleTime,
        seat: step.seat,
        isDealBatch: true,
      });
    }
  }

  public clearFlyingTiles(): void {
    this.flyingGroup.clear();
    this.flyingTiles = [];
  }

  public isRevealing(): boolean {
    return this.revealActive;
  }

  public clearReveal(): void {
    this.revealActive = false;
    this.revealHolding = false;
    this.revealConfig = null;
    if (this.revealWinTrail) {
      this.revealWinTrail.geometry.dispose();
      this.revealWinTrail = null;
    }
    this.revealWinHolder = null;
    this.revealWinMesh = null;
    this.revealWinRing = null;
    this.revealGroup.clear();
    if (this.revealLastVignette) {
      this.revealLastVignette = false;
      this.callbacks.onRevealVignetteChange?.(false);
    }
  }

  /**
   * 启动终局 4 拍胡牌定格 / 点炮牵引飞行 / 错峰推牌节奏
   */
  public startHuReveal(
    config: HuRevealConfig,
    options: {
      startPos: THREE.Vector3 | null;
      targetPos: THREE.Vector3 | null;
      winTileKind: TileKind | null;
      targetRotY: number;
      targetScale: number;
    },
    nowElapsed: number,
    holdForCue = false
  ): void {
    this.clearReveal();
    this.revealActive = true;
    this.revealHolding = holdForCue;
    this.revealHoldStartedAt = nowElapsed;
    this.revealConfig = config;
    this.revealStartElapsed = nowElapsed;
    this.revealWinSlamFired = false;

    // 点炮/抢杠胡：构建从牌河牵引飞向赢家第 14 张位的 3D 胡牌张与暖金轨迹光弧
    if (
      config.outcome === 'hu' &&
      !config.isSelfDraw &&
      options.startPos &&
      options.targetPos &&
      options.winTileKind !== null
    ) {
      this.revealWinStartPos.copy(options.startPos);
      this.revealWinTargetPos.copy(options.targetPos);
      this.revealWinTargetScale = options.targetScale;
      this.revealWinTargetRotY = options.targetRotY;

      const mesh = createTileMesh(options.winTileKind, {
        showFace: true,
        anisotropy: this.maxAnisotropy,
        castShadow: true,
      });
      mesh.scale.setScalar(0.94);
      mesh.rotation.x = -Math.PI / 2;

      const holder = new THREE.Group();
      holder.position.copy(this.revealWinStartPos);
      holder.add(mesh);
      this.revealGroup.add(holder);
      this.revealWinHolder = holder;
      this.revealWinMesh = mesh;

      // 暖金弧线轨迹
      const mid = new THREE.Vector3()
        .addVectors(this.revealWinStartPos, this.revealWinTargetPos)
        .multiplyScalar(0.5);
      mid.y += 2.25;
      const curve = new THREE.QuadraticBezierCurve3(
        this.revealWinStartPos,
        mid,
        this.revealWinTargetPos
      );
      const pts = curve.getPoints(28);
      const trailGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(trailGeo, this.revealTrailMat);
      this.revealGroup.add(line);
      this.revealWinTrail = line;

      // 起飞处聚光金环
      const ring = new THREE.Mesh(this.revealRingGeo, this.revealRingMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(
        this.revealWinStartPos.x,
        0.04,
        this.revealWinStartPos.z
      );
      this.revealGroup.add(ring);
      this.revealWinRing = ring;
    }
  }

  public releaseHuReveal(nowElapsed: number): void {
    if (!this.revealActive || !this.revealHolding) return;
    this.revealHolding = false;
    this.revealStartElapsed = nowElapsed;
  }

  /**
   * 轻点屏幕立即跳过终局定格与推牌动画，直达摊牌终态与结算面板
   */
  public skipHuReveal(): void {
    if (!this.revealActive) return;
    this.clearReveal();
    this.callbacks.onRevealComplete?.();
  }

  /**
   * 每帧推进终局 4 拍演出并返回当前快照
   */
  public updateReveal(nowElapsed: number): HuRevealSnapshot | null {
    if (!this.revealActive || !this.revealConfig) return null;

    if (this.revealHolding) {
      if (nowElapsed - this.revealHoldStartedAt > 4.0) {
        this.revealHolding = false;
        this.revealStartElapsed = nowElapsed;
      } else {
        const holdSnap = evaluateHuReveal(
          this.revealConfig,
          0.08,
          this.speedKey
        );
        if (holdSnap.vignetteActive !== this.revealLastVignette) {
          this.revealLastVignette = holdSnap.vignetteActive;
          this.callbacks.onRevealVignetteChange?.(holdSnap.vignetteActive);
        }
        return holdSnap;
      }
    }

    const snap = evaluateHuReveal(
      this.revealConfig,
      nowElapsed - this.revealStartElapsed,
      this.speedKey
    );

    if (snap.vignetteActive !== this.revealLastVignette) {
      this.revealLastVignette = snap.vignetteActive;
      this.callbacks.onRevealVignetteChange?.(snap.vignetteActive);
    }

    // 驱动点炮牵引飞行张
    if (this.revealWinHolder && this.revealWinMesh) {
      if (snap.winTilePhase === 'freeze_hover') {
        const u = snap.winTileProgress;
        const ease = 1 - Math.pow(1 - u, 3);
        this.revealWinHolder.position.copy(this.revealWinStartPos);
        this.revealWinHolder.position.y += 0.95 * ease;
        this.revealWinMesh.scale.setScalar(0.94 + 0.24 * ease);
        if (this.revealWinRing) {
          this.revealWinRing.scale.setScalar(1 + 0.45 * ease);
        }
      } else if (snap.winTilePhase === 'flying') {
        const u = snap.winTileProgress;
        const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        const startHover = this.revealWinStartPos.clone();
        startHover.y += 0.95;
        this.revealWinHolder.position.lerpVectors(
          startHover,
          this.revealWinTargetPos,
          ease
        );
        this.revealWinHolder.position.y += Math.sin(u * Math.PI) * 1.4;
        const s = 1.18 + (this.revealWinTargetScale - 1.18) * ease;
        this.revealWinMesh.scale.setScalar(s);
        this.revealWinHolder.rotation.y = this.revealWinTargetRotY * ease;
        if (this.revealWinRing) {
          this.revealWinRing.position.set(
            this.revealWinHolder.position.x,
            0.04,
            this.revealWinHolder.position.z
          );
          this.revealWinRing.scale.setScalar(1.3 - 0.3 * ease);
        }
      } else if (snap.winTilePhase === 'landed') {
        this.revealWinHolder.visible = false;
        if (this.revealWinTrail) this.revealWinTrail.visible = false;
        if (this.revealWinRing) this.revealWinRing.visible = false;
      }
    }

    if (snap.winTilePhase === 'landed' && !this.revealWinSlamFired) {
      this.revealWinSlamFired = true;
      this.callbacks.onRevealWinSlam?.();
    }

    if (snap.isCompleted) {
      this.clearReveal();
      this.callbacks.onRevealComplete?.();
      return snap;
    }

    return snap;
  }

  /**
   * 每帧推进时间轴与飞行牌，并返回当前发牌帧快照供 MahjongScene3D 渲染
   */
  public update(nowElapsed: number): DealingFrameSnapshot {
    // 1. 更新飞行中的 3D 牌
    for (let i = this.flyingTiles.length - 1; i >= 0; i--) {
      const f = this.flyingTiles[i]!;
      const u = (nowElapsed - f.startTime) / f.duration;
      if (u < 0) continue;
      if (u >= 1) {
        this.flyingGroup.remove(f.holder);
        this.flyingTiles.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - u, 3);
      f.holder.position.lerpVectors(f.startPos, f.targetPos, ease);
      f.holder.position.y += Math.sin(u * Math.PI) * f.arcHeight;
      const s = f.startScale + (f.targetScale - f.startScale) * ease;
      f.innerMesh.scale.setScalar(s);
      f.innerMesh.rotation.x =
        f.startRotX + (f.targetRotX - f.startRotX) * ease;

      // 让飞行的牌在空中平滑转成目标座位朝向
      const dstRotY = f.seat === 0 ? 0 : f.seat === 1 ? Math.PI / 2 : f.seat === 2 ? Math.PI : -Math.PI / 2;
      let deltaY = dstRotY - f.holder.rotation.y;
      while (deltaY > Math.PI) deltaY -= Math.PI * 2;
      while (deltaY < -Math.PI) deltaY += Math.PI * 2;
      f.holder.rotation.y += deltaY * Math.min(1, ease * 1.15);
    }

    if (!this.dealingActive || !this.dealOpening) {
      return {
        isActive: false,
        headTaken: this.headTaken,
        compassHighlightSeat: null,
        settledCounts: [14, 14, 14, 14],
        humanPhase: 'done',
        humanFlipProgress: 1,
      };
    }

    const scaleTime = SPEED_TIME_SCALE[this.speedKey];
    const baseT = (nowElapsed - this.dealStartElapsed) / scaleTime;

    // 2. 更新中央透明玻璃骰盘内的双骰动画（0.15s..0.90s，全程封在玻璃盖 y=0.48 以下）
    if (baseT < 0.15) {
      this.settleDice(this.dealOpening);
    } else if (baseT < 0.90) {
      const du = (baseT - 0.15) / 0.75;
      if (this.rollingSpeed !== this.speedKey) {
        this.rollingSpeed = this.speedKey;
        this.callbacks.onDiceRoll(this.speedKey, du);
      }
      for (let i = 0; i < 2; i++) {
        const val = this.lastDiceValues[i]!;
        const [rx, ry, rz] = DICE_TOP_EULER[val] ?? [0, 0, 0];
        const holder = this.diceHolders[i]!;
        const mesh = this.diceMeshes[i]!;

        // 凹槽内克制弹跳（静置 y=-0.19，峰值 y=-0.05，完全封闭在齐平玻璃 y=0.038 下方）
        const bounce =
          du < 0.55
            ? Math.sin((du / 0.55) * Math.PI) * 0.13
            : Math.sin(((du - 0.55) / 0.45) * Math.PI) * 0.05 * (1 - du * 0.35);
        const orbitAngle =
          (i === 0 ? 0 : Math.PI) + du * Math.PI * 3.4;
        const orbitRadius = (1 - du * du) * 0.44;

        const targetX = this.diceLandedPos[i]!.x;
        const targetZ = this.diceLandedPos[i]!.z;
        holder.position.set(
          targetX * du + Math.cos(orbitAngle) * orbitRadius * (1 - du * 0.6),
          DICE_BASE_Y + bounce,
          targetZ * du + Math.sin(orbitAngle) * orbitRadius * (1 - du * 0.6)
        );
        holder.rotation.set(0, this.diceFinalYaw[i]! + (1 - du) * Math.PI * 4, 0);

        const spinDecay = Math.pow(1 - du, 2);
        mesh.rotation.set(
          rx + spinDecay * (i === 0 ? 14 : 11),
          ry + spinDecay * (i === 0 ? 8 : -10),
          rz + spinDecay * (i === 0 ? -9 : 13)
        );
      }
    } else {
      this.stopDiceRoll();
      this.settleDice(this.dealOpening);
    }

    // 3. 推进 16 拍抓牌
    let compassHighlightSeat: SeatIndex | null =
      baseT >= 0.45 && baseT < 1.25 ? this.dealOpening.openSeat : null;

    for (const step of this.dealSteps) {
      if (!step.triggered && baseT >= step.startTime) {
        step.triggered = true;
        this.headTaken = Math.min(53, step.startHeadOffset + step.count);
        this.spawnDealBatch(step, nowElapsed);
        this.callbacks.onDealBatchTake(step.seat, step.count);
      }
      if (!step.landed && baseT >= step.startTime + step.duration) {
        step.landed = true;
        this.settledCounts[step.seat]! += step.count;
      }
    }

    // 4. 扣倒理顺 → 唰地立起（第 16 拍完成后 0.08s 触发）
    const lastStep = this.dealSteps[this.dealSteps.length - 1];
    const sortStart = lastStep ? lastStep.startTime + lastStep.duration + 0.08 : 3.65;
    const flipDownDur = 0.20;
    const flipUpDur = 0.34;

    let humanPhase: DealingFrameSnapshot['humanPhase'] = 'dealing_unsorted';
    let humanFlipProgress = 0;

    if (baseT < sortStart) {
      humanPhase = 'dealing_unsorted';
      humanFlipProgress = 0;
    } else if (baseT < sortStart + flipDownDur) {
      humanPhase = 'flip_down';
      humanFlipProgress = (baseT - sortStart) / flipDownDur;
      if (!this.dealSortFired) {
        this.dealSortFired = true;
        this.callbacks.onDealSortStart();
      }
    } else if (baseT < sortStart + flipDownDur + flipUpDur) {
      humanPhase = 'flip_up';
      humanFlipProgress = (baseT - sortStart - flipDownDur) / flipUpDur;
    } else {
      humanPhase = 'done';
      humanFlipProgress = 1;
      compassHighlightSeat = null;
      this.dealingActive = false;
      this.clearFlyingTiles();
      this.headTaken = 53;
      this.callbacks.onDealComplete();
    }

    return {
      isActive: this.dealingActive,
      headTaken: this.headTaken,
      compassHighlightSeat,
      settledCounts: [...this.settledCounts] as [number, number, number, number],
      humanPhase,
      humanFlipProgress,
    };
  }

  public dispose(): void {
    this.stopDiceRoll();
    this.clearFlyingTiles();
    this.clearReveal();
    this.revealRingGeo.dispose();
    this.revealRingMat.dispose();
    this.revealTrailMat.dispose();
    this.dieGeo.dispose();
    for (const m of this.dieMaterials) m.dispose();
    for (const t of this.dieTextures) t.dispose();
  }
}

/**
 * 辅助：提取人类开局手牌的「伪乱序」抓牌序列（基于庄家与本局手牌，保证 100% 与真实手牌一一对应）
 */
export function buildUnsortedDealKinds(
  handIds: readonly number[],
  drawnTileId: number | null,
  seed: number
): TileKind[] {
  const normal =
    drawnTileId !== null ? handIds.filter((id) => id !== drawnTileId) : [...handIds];
  const arr = [...normal];
  // 确定性 Fisher-Yates 洗乱前 13 张，让“扣倒理顺”视觉反差鲜明
  let s = (seed * 1664525 + 1013904223) >>> 0;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  const kinds = arr.map((id) => tileKindOf(id));
  if (drawnTileId !== null) {
    kinds.push(tileKindOf(drawnTileId));
  }
  return kinds;
}

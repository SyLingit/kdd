import * as THREE from 'three';
import { getTileSvgUrl, TILE_SVG_URLS } from '../assets/tiles/tileSvgAssets.ts';
import type { SeatIndex, TileKind, Wind } from '../engine/types.ts';
import { WIND_LABELS } from '../ui/constants/players.ts';

const TEX_W = 256;
const TEX_H = 340;
const TEX_SCALE = 2; // 512×680 高清纹理

const faceCache = new Map<TileKind, THREE.CanvasTexture>();
const svgImageCache = new Map<TileKind, HTMLImageElement>();
const svgLoadMap = new Map<TileKind, Promise<void>>();
let jadeBackNormal: THREE.CanvasTexture | null = null;
let jadeBackTing: THREE.CanvasTexture | null = null;
let tingBadgeTex: THREE.CanvasTexture | null = null;
let tatamiParlorTex: THREE.CanvasTexture | null = null;
let woodRailTex: THREE.CanvasTexture | null = null;
let preloadPromise: Promise<void> | null = null;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法创建 2D Canvas 上下文');
  }
  return [canvas, ctx];
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawTileSubstrate(ctx: CanvasRenderingContext2D): void {
  // 温润象牙瓷白底面（带柔和渐变与四角压边）
  const grad = ctx.createLinearGradient(0, 0, 0, TEX_H);
  grad.addColorStop(0, '#fffef9');
  grad.addColorStop(0.55, '#faf4e8');
  grad.addColorStop(1, '#f1e6d2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, TEX_W, TEX_H);

  // 左上微弱反光亮斑
  const sheen = ctx.createRadialGradient(
    TEX_W * 0.25,
    TEX_H * 0.16,
    10,
    TEX_W * 0.35,
    TEX_H * 0.25,
    TEX_H * 0.65
  );
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.48)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, TEX_W, TEX_H);

  // 压模内倒角刻线（高光 + 淡阴影双线）
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 3;
  drawRoundedRectPath(ctx, 12, 12, TEX_W - 24, TEX_H - 24, 13);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(182, 162, 125, 0.28)';
  ctx.lineWidth = 3;
  drawRoundedRectPath(ctx, 9.5, 9.5, TEX_W - 19, TEX_H - 19, 14);
  ctx.stroke();
}

function refreshSingleTileTexture(kind: TileKind): void {
  const tex = faceCache.get(kind);
  if (!tex) return;
  const img = tex.image as HTMLCanvasElement | undefined;
  if (!img) return;
  renderTileFaceToCanvas(img, kind);
  tex.needsUpdate = true;
}

function loadSvgImage(kind: TileKind): Promise<void> {
  if (typeof Image === 'undefined') return Promise.resolve();
  const cached = svgImageCache.get(kind);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve();
  }
  const inflight = svgLoadMap.get(kind);
  if (inflight) return inflight;

  const task = new Promise<void>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      svgImageCache.set(kind, img);
      refreshSingleTileTexture(kind);
      svgLoadMap.delete(kind);
      resolve();
    };
    img.onerror = () => {
      svgLoadMap.delete(kind);
      resolve();
    };
    img.src = getTileSvgUrl(kind);
  });

  svgLoadMap.set(kind, task);
  return task;
}

export function renderTileFaceToCanvas(
  canvas: HTMLCanvasElement,
  kind: TileKind
): void {
  const targetW = TEX_W * TEX_SCALE;
  const targetH = TEX_H * TEX_SCALE;
  if (canvas.width !== targetW) canvas.width = targetW;
  if (canvas.height !== targetH) canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.clearRect(0, 0, targetW, targetH);
  ctx.scale(TEX_SCALE, TEX_SCALE);
  drawTileSubstrate(ctx);

  const svgImg = svgImageCache.get(kind);
  if (svgImg && svgImg.complete && svgImg.naturalWidth > 0) {
    ctx.save();
    // 极轻微的凹凸嵌入式阴影，让开源精绘 SVG 自然嵌在瓷白牌面上
    ctx.shadowColor = 'rgba(20, 15, 10, 0.14)';
    ctx.shadowBlur = 2.5;
    ctx.shadowOffsetX = -1;
    ctx.shadowOffsetY = -1;
    ctx.drawImage(svgImg, 17, 18, 222, 304);
    ctx.restore();
  } else {
    void loadSvgImage(kind);
  }
  ctx.restore();
}

export function refreshTileFaceTextures(): void {
  for (const kind of faceCache.keys()) {
    refreshSingleTileTexture(kind);
  }
}

export function preloadTileFaceAssets(): Promise<void> {
  if (typeof Image === 'undefined') {
    return Promise.resolve();
  }
  if (!preloadPromise) {
    preloadPromise = Promise.all(
      TILE_SVG_URLS.map((_, idx) => loadSvgImage(idx as TileKind))
    ).then(() => {
      refreshTileFaceTextures();
    });
  }
  return preloadPromise;
}

export function getTileFaceTexture(
  kind: TileKind,
  anisotropy = 16
): THREE.CanvasTexture {
  void preloadTileFaceAssets();

  const existing = faceCache.get(kind);
  if (existing) return existing;

  const [canvas] = makeCanvas(TEX_W * TEX_SCALE, TEX_H * TEX_SCALE);
  renderTileFaceToCanvas(canvas, kind);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  faceCache.set(kind, tex);
  return tex;
}

export function getJadeBackTexture(
  isTingSeal: boolean,
  anisotropy = 16
): THREE.CanvasTexture {
  if (isTingSeal && jadeBackTing) return jadeBackTing;
  if (!isTingSeal && jadeBackNormal) return jadeBackNormal;

  const [canvas, ctx] = makeCanvas(TEX_W * TEX_SCALE, TEX_H * TEX_SCALE);
  ctx.save();
  ctx.scale(TEX_SCALE, TEX_SCALE);
  const grad = ctx.createLinearGradient(0, 0, TEX_W, TEX_H);
  grad.addColorStop(0, '#189c6d');
  grad.addColorStop(0.5, '#0f7853');
  grad.addColorStop(1, '#095239');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, TEX_W, TEX_H);

  ctx.strokeStyle = isTingSeal
    ? 'rgba(255, 224, 130, 0.72)'
    : 'rgba(167, 243, 208, 0.35)';
  ctx.lineWidth = 6;
  drawRoundedRectPath(ctx, 22, 24, TEX_W - 44, TEX_H - 48, 16);
  ctx.stroke();

  if (isTingSeal) {
    // 报听扣牌金色“听”印章
    ctx.fillStyle = 'rgba(120, 40, 10, 0.35)';
    ctx.beginPath();
    ctx.arc(TEX_W / 2, TEX_H / 2, 66, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ffd978';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(TEX_W / 2, TEX_H / 2, 62, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffe9a3';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = "900 84px 'Songti SC', 'STSong', 'Noto Serif CJK SC', serif";
    ctx.fillText('听', TEX_W / 2, TEX_H / 2 + 4);
  } else {
    // 淡淡玉雕菱纹
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(TEX_W / 2, 95);
    ctx.lineTo(TEX_W - 70, TEX_H / 2);
    ctx.lineTo(TEX_W / 2, TEX_H - 95);
    ctx.lineTo(70, TEX_H / 2);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;

  if (isTingSeal) jadeBackTing = tex;
  else jadeBackNormal = tex;

  return tex;
}

export function getTingBadgeTexture(): THREE.CanvasTexture {
  if (tingBadgeTex) return tingBadgeTex;

  const [canvas, ctx] = makeCanvas(96, 96);
  const grad = ctx.createLinearGradient(0, 0, 0, 96);
  grad.addColorStop(0, '#fde047');
  grad.addColorStop(1, '#d97706');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(48, 48, 42, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#fffbeb';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(48, 48, 40, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#451a03';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = "900 50px 'PingFang SC', sans-serif";
  ctx.fillText('听', 48, 51);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  tingBadgeTex = tex;
  return tex;
}

/**
 * 温润编织竹席茶室地面纹理 (2048×2048)：
 * 外圈暖釉实木边地板 + 多拼竹席纹路 + 织锦收边 + 午后右侧窗格斜射日光影
 */
export function getTatamiParlorTexture(anisotropy = 16): THREE.CanvasTexture {
  if (tatamiParlorTex) return tatamiParlorTex;

  const SIZE = 2048;
  const [canvas, ctx] = makeCanvas(SIZE, SIZE);

  // 1. 外围暖木地板基色
  const woodGrad = ctx.createLinearGradient(0, 0, SIZE, SIZE);
  woodGrad.addColorStop(0, '#7c522d');
  woodGrad.addColorStop(0.5, '#6b4423');
  woodGrad.addColorStop(1, '#583519');
  ctx.fillStyle = woodGrad;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // 细木地板拼接缝与木纹
  ctx.strokeStyle = 'rgba(38, 20, 7, 0.34)';
  ctx.lineWidth = 3;
  for (let y = 0; y <= SIZE; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(SIZE, y);
    ctx.stroke();
  }
  for (let i = 0; i < 420; i++) {
    const y = (i * 53) % SIZE;
    const x = (i * 197) % SIZE;
    const len = 140 + (i % 5) * 70;
    ctx.strokeStyle =
      i % 2 === 0 ? 'rgba(255, 224, 178, 0.06)' : 'rgba(42, 22, 8, 0.1)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + ((i % 3) - 1) * 3);
    ctx.stroke();
  }

  // 2. 中央榻榻米竹席雅间区块（占中心 82% 区域，留出周围暖木走廊边）
  const pad = 184;
  const inner = SIZE - pad * 2;

  ctx.save();
  ctx.shadowColor = 'rgba(24, 14, 5, 0.42)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#cfbc93';
  ctx.fillRect(pad, pad, inner, inner);
  ctx.restore();

  // 围绕麻将桌排列的竹席分区（每块带精致编织纹理与深棕织锦边）
  const mid = SIZE / 2;
  const half = inner / 2;
  const rects: Array<{
    x: number;
    y: number;
    w: number;
    h: number;
    horizontal: boolean;
  }> = [
    { x: pad, y: pad, w: half, h: half * 0.68, horizontal: true },
    { x: mid, y: pad, w: half, h: half * 0.68, horizontal: true },
    { x: pad, y: pad + half * 0.68, w: half * 0.68, h: inner - half * 0.68, horizontal: false },
    { x: mid + half * 0.32, y: pad + half * 0.68, w: half * 0.68, h: inner - half * 0.68, horizontal: false },
    { x: pad + half * 0.68, y: pad + half * 0.68, w: half * 0.64, h: half * 0.64, horizontal: true },
    { x: pad + half * 0.68, y: pad + half * 1.32, w: half * 0.64, h: inner - half * 1.32, horizontal: true },
  ];

  for (let rIdx = 0; rIdx < rects.length; rIdx++) {
    const r = rects[rIdx]!;
    const matGrad = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
    if (rIdx % 2 === 0) {
      matGrad.addColorStop(0, '#d7c6a0');
      matGrad.addColorStop(1, '#c5b186');
    } else {
      matGrad.addColorStop(0, '#cbb78d');
      matGrad.addColorStop(1, '#dac9a2');
    }
    ctx.fillStyle = matGrad;
    ctx.fillRect(r.x, r.y, r.w, r.h);

    // 细腻竹席苇草编织纹理
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();

    const step = 7;
    if (r.horizontal) {
      for (let y = r.y; y < r.y + r.h; y += step) {
        ctx.fillStyle =
          Math.floor(y / step) % 2 === 0
            ? 'rgba(130, 102, 58, 0.14)'
            : 'rgba(255, 248, 228, 0.16)';
        ctx.fillRect(r.x, y, r.w, 2.5);
      }
      for (let x = r.x; x < r.x + r.w; x += 48) {
        ctx.fillStyle = 'rgba(105, 82, 46, 0.09)';
        ctx.fillRect(x, r.y, 2, r.h);
      }
    } else {
      for (let x = r.x; x < r.x + r.w; x += step) {
        ctx.fillStyle =
          Math.floor(x / step) % 2 === 0
            ? 'rgba(130, 102, 58, 0.14)'
            : 'rgba(255, 248, 228, 0.16)';
        ctx.fillRect(x, r.y, 2.5, r.h);
      }
      for (let y = r.y; y < r.y + r.h; y += 48) {
        ctx.fillStyle = 'rgba(105, 82, 46, 0.09)';
        ctx.fillRect(r.x, y, r.w, 2);
      }
    }
    ctx.restore();

    // 榻榻米暗橄榄金边布条（heri）
    ctx.strokeStyle = '#5a4931';
    ctx.lineWidth = 10;
    ctx.strokeRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
    ctx.strokeStyle = 'rgba(218, 192, 134, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(r.x + 8, r.y + 8, r.w - 16, r.h - 16);
  }

  // 外缘精致双木压条
  ctx.strokeStyle = '#472c14';
  ctx.lineWidth = 14;
  ctx.strokeRect(pad - 6, pad - 6, inner + 12, inner + 12);

  // 3. 右侧与右上午后暖阳木格窗光影投影（彻底打破平铺感）
  ctx.save();
  const sunGlow = ctx.createRadialGradient(
    SIZE * 0.86,
    SIZE * 0.24,
    60,
    SIZE * 0.65,
    SIZE * 0.45,
    SIZE * 0.72
  );
  sunGlow.addColorStop(0, 'rgba(255, 247, 214, 0.34)');
  sunGlow.addColorStop(0.55, 'rgba(255, 243, 198, 0.12)');
  sunGlow.addColorStop(1, 'rgba(255, 243, 198, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // 柔和斜向木窗格阴影
  ctx.translate(SIZE * 0.78, SIZE * 0.48);
  ctx.rotate(-0.42);
  ctx.filter = 'blur(8px)';
  ctx.fillStyle = 'rgba(54, 34, 14, 0.17)';
  for (let gx = -520; gx <= 520; gx += 160) {
    ctx.fillRect(gx, -760, 22, 1520);
  }
  for (let gy = -640; gy <= 640; gy += 190) {
    ctx.fillRect(-620, gy, 1240, 24);
  }
  ctx.filter = 'none';
  ctx.restore();

  // 4. 牌桌底投影与四角柔和环境暗角（突出中央麻将桌）
  const tableShadow = ctx.createRadialGradient(
    SIZE / 2,
    SIZE / 2,
    380,
    SIZE / 2,
    SIZE / 2,
    760
  );
  tableShadow.addColorStop(0, 'rgba(24, 16, 6, 0.38)');
  tableShadow.addColorStop(0.7, 'rgba(24, 16, 6, 0.14)');
  tableShadow.addColorStop(1, 'rgba(24, 16, 6, 0)');
  ctx.fillStyle = tableShadow;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  tatamiParlorTex = tex;
  return tex;
}

/**
 * 麻将桌暖柚木边框细木纹纹理
 */
export function getWoodRailTexture(anisotropy = 16): THREE.CanvasTexture {
  if (woodRailTex) return woodRailTex;

  const S = 512;
  const [canvas, ctx] = makeCanvas(S, S);
  const grad = ctx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, '#8f592d');
  grad.addColorStop(0.5, '#784620');
  grad.addColorStop(1, '#5d3415');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 160; i++) {
    const y = (i * 3.2) % S;
    ctx.strokeStyle =
      i % 3 === 0 ? 'rgba(255, 214, 156, 0.12)' : 'rgba(42, 20, 6, 0.16)';
    ctx.lineWidth = 1.4 + (i % 3) * 0.8;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(
      S * 0.33,
      y + Math.sin(i) * 5,
      S * 0.66,
      y - Math.cos(i) * 5,
      S,
      y
    );
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  woodRailTex = tex;
  return tex;
}

export interface CompassDrawState {
  circleNumber: number;
  targetCircles: 1 | 2 | 4 | null;
  roundNumber: number;
  circleRotationProgress: number;
  wallCount: number;
  wallTailDrawnCount: number;
  winds: [Wind, Wind, Wind, Wind];
  activeSeat: SeatIndex | null;
}

/**
 * 保留原版经典方形盘面布局，材质质感升级为“现实全自动麻将机嵌入式操作升降盘”
 */
export function drawCompassCanvas(
  canvas: HTMLCanvasElement,
  data: CompassDrawState
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const S = 512;
  const scaleFactor = canvas.width / S;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.scale(scaleFactor, scaleFactor);

  // 1. 现实全自动麻将机黑曜灰拉丝亚克力升降面板
  const panelGrad = ctx.createLinearGradient(0, 0, S, S);
  panelGrad.addColorStop(0, '#1f2825');
  panelGrad.addColorStop(0.5, '#131a18');
  panelGrad.addColorStop(1, '#0c1110');
  ctx.fillStyle = panelGrad;
  ctx.fillRect(0, 0, S, S);

  // 外缘精致金属导角压边
  ctx.strokeStyle = 'rgba(218, 185, 114, 0.72)';
  ctx.lineWidth = 6;
  drawRoundedRectPath(ctx, 10, 10, S - 20, S - 20, 26);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 2;
  drawRoundedRectPath(ctx, 18, 18, S - 36, S - 36, 20);
  ctx.stroke();

  // 2. 四角实体机升降/掷骰微缩金属按键点缀（极克制暗铜质感，绝不喧宾夺主）
  const cornerBtns: Array<[number, number]> = [
    [52, 52],
    [S - 52, 52],
    [52, S - 52],
    [S - 52, S - 52],
  ];
  for (const [bx, by] of cornerBtns) {
    ctx.fillStyle = '#090e0c';
    ctx.beginPath();
    ctx.arc(bx, by, 14, 0, Math.PI * 2);
    ctx.fill();

    const capGrad = ctx.createRadialGradient(bx - 2, by - 2, 1, bx, by, 10);
    capGrad.addColorStop(0, '#4d5d56');
    capGrad.addColorStop(1, '#1d2622');
    ctx.fillStyle = capGrad;
    ctx.beginPath();
    ctx.arc(bx, by, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(214, 180, 110, 0.4)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  // 3. 中央嵌入式墨黑钢化底板 + 圆形内凹电动骰盅盘（方案 B：圈局余牌常驻顶栏左上）
  const screenGrad = ctx.createLinearGradient(88, 88, S - 88, S - 88);
  screenGrad.addColorStop(0, '#0a1914');
  screenGrad.addColorStop(1, '#040a08');
  ctx.fillStyle = screenGrad;
  drawRoundedRectPath(ctx, 90, 90, S - 180, S - 180, 20);
  ctx.fill();
  ctx.strokeStyle = 'rgba(214, 180, 110, 0.48)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // 镂空中央圆形骰盅窗（由 3D 真下沉凹槽与齐平透明玻璃窗承接）
  const bowlR = 116;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, bowlR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 圆孔外缘齐平双金线边框与 12 刻度暗金微点
  ctx.strokeStyle = 'rgba(218, 185, 114, 0.72)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, bowlR + 2, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(218, 185, 114, 0.30)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, bowlR + 12, 0, Math.PI * 2);
  ctx.stroke();

  // 12 刻度暗金微点（绕齐平金环外沿点缀）
  for (let i = 0; i < 12; i++) {
    const ang = (i * Math.PI * 2) / 12;
    const isCardinal = i % 3 === 0;
    const tx = S / 2 + Math.cos(ang) * (bowlR + 20);
    const ty = S / 2 + Math.sin(ang) * (bowlR + 20);
    ctx.fillStyle = isCardinal
      ? 'rgba(253, 224, 71, 0.6)'
      : 'rgba(218, 185, 114, 0.3)';
    ctx.beginPath();
    ctx.arc(tx, ty, isCardinal ? 3.2 : 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. 四个方向实体背光风位指示灯按钮（0=下，1=右，2=上，3=左）
  const positions: Array<{ seat: SeatIndex; x: number; y: number }> = [
    { seat: 2, x: S / 2, y: 46 },
    { seat: 0, x: S / 2, y: S - 46 },
    { seat: 3, x: 46, y: S / 2 },
    { seat: 1, x: S - 46, y: S / 2 },
  ];

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const pos of positions) {
    const isActive = data.activeSeat === pos.seat;
    const label = WIND_LABELS[data.winds[pos.seat]!];
    ctx.save();
    ctx.translate(pos.x, pos.y);
    if (isActive) {
      ctx.fillStyle = '#f59e0b';
      ctx.shadowColor = 'rgba(251, 191, 36, 0.9)';
      ctx.shadowBlur = 16;
      drawRoundedRectPath(ctx, -46, -28, 92, 56, 12);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#381602';
    } else {
      ctx.fillStyle = '#18221e';
      drawRoundedRectPath(ctx, -42, -26, 84, 52, 10);
      ctx.fill();
      ctx.strokeStyle = 'rgba(214, 180, 110, 0.32)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#e7d5a8';
    }
    ctx.font = "900 48px 'PingFang SC', sans-serif";
    ctx.fillText(label, 0, 2);
    ctx.restore();
  }

  // 钢化玻璃微弱斜角高光
  ctx.save();
  drawRoundedRectPath(ctx, 90, 90, S - 180, S - 180, 20);
  ctx.clip();
  const glassSheen = ctx.createLinearGradient(90, 90, 310, 310);
  glassSheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  glassSheen.addColorStop(0.45, 'rgba(255, 255, 255, 0.02)');
  glassSheen.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glassSheen;
  ctx.fillRect(90, 90, S - 180, S - 180);
  ctx.restore();

  ctx.restore();
}
